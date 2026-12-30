import "server-only";
import { config } from "@/lib/config";
import { claimNextJob, failJob, finishJob, getJourney, getSettings, monthCostUsd, releaseStuckJobs } from "@/lib/db";
import { sendPendingEmails } from "@/lib/email/notify";
import { SessionError } from "./anthropic";
import { runJob } from "./jobs";
import { recoverEmptyRound, retryLane } from "./scout";
import { scoutSlot } from "./round";
import { countDueJobs, deferOverlappingScout, peekNextJob, workerIsBusy } from "./store";
import { kickWorker } from "./kick";
import { syncIdeas } from "./supply";

/**
 * Takes jobs from the queue, one at a time, for as long as one invocation allows.
 */

/** Seconds a route may run on the host. The routes export the same number. */
export const MAX_DURATION_S = 800;
const MARGIN_MS = 30_000;
/** A research session may take this long. Dossiers with many searches need the room. */
const MAX_SESSION_MS = 540_000;
/** No job is started with less than this left. */
const MIN_START_MS = 150_000;
/** A job that searches the web is only started with room for a whole session. */
const MIN_START_SEARCH_MS = MAX_SESSION_MS + 10_000;
const RETRY_DELAY_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 3;
/** A session that timed out or came back incomplete costs money, so it gets one more try, not two. */
const MAX_ATTEMPTS_COSTLY = 2;

export type WorkerSummary = {
  ran: { id: string; kind: string; ok: boolean; note?: string }[];
  stopped: string;
  due_left: number;
  kicked: boolean;
};

async function stopReason(): Promise<string | null> {
  const [settings, journey] = await Promise.all([getSettings(), getJourney()]);
  if (journey.done_at) return "The 90 days are closed.";
  if (settings.engine_paused) return "Research is paused.";
  const spent = await monthCostUsd();
  if (spent >= config.monthlyCapUsd || (settings.daily_briefs && spent + 0.40 > config.monthlyCapUsd)) return "The monthly budget is used up.";
  return null;
}

export async function runWorker(startedAt = Date.now()): Promise<WorkerSummary> {
  const summary: WorkerSummary = { ran: [], stopped: "", due_left: 0, kicked: false };
  const limit = startedAt + MAX_DURATION_S * 1000 - MARGIN_MS;

  // Both windows are longer than the longest session, so a slow job is not mistaken for a dead one.
  await releaseStuckJobs(14);
  const daily = (await getSettings()).daily_briefs;
  // A separate recurring heartbeat repairs a missed planner, including
  // when paid research is blocked or an investigation is still running.
  async function checkDelivery() {
    if (!daily) return;
    try { await syncIdeas(); }
    catch (error) { console.error("engine: daily delivery check failed",error instanceof Error ? error.message : error); }
  }
  await checkDelivery();
  if (await workerIsBusy(10)) {
    summary.stopped = "Another worker is running a job.";
    return summary;
  }

  let blocked = false;
  for (;;) {
    const remaining = limit - Date.now();
    if (remaining < MIN_START_MS) {
      summary.stopped = "Out of time for another job in this run.";
      break;
    }
    const reason = await stopReason();
    if (reason) {
      // Leave queued jobs intact for Undo. Never chain while blocked.
      blocked = true;
      summary.stopped = reason;
      break;
    }
    const next = await peekNextJob();
    if (!next) {
      summary.stopped = "The queue is empty.";
      break;
    }
    const searches =
      next.kind === "scout" ||
      next.kind === "question" ||
      (next.kind === "dossier" && next.payload.refresh !== true);
    if (searches && remaining < MIN_START_SEARCH_MS) {
      summary.stopped = "Out of time for another job in this run.";
      break;
    }
    const job = await claimNextJob(daily);
    if (!job) {
      summary.stopped = "The queue is empty.";
      break;
    }

    try {
      if (job.kind === "scout" && await deferOverlappingScout(job)) {
        summary.stopped = "Another search is running.";
        break;
      }
      const result = await runJob(job, Math.min(MAX_SESSION_MS, remaining - 10_000)).catch((error) => {
        if (error instanceof SessionError && error.failure === "closed") return { skipped: error.message };
        throw error;
      });
      await finishJob(job.id, result);
      summary.ran.push({ id: job.id, kind: job.kind, ok: true });
      // A scheduling error must never turn a finished job into a failed one.
      try {
        await recoverEmptyRound(job, result);
      } catch (error) {
        console.error("engine: could not check for an empty round", error);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const failure = error instanceof SessionError ? error.failure : "fatal";
      // A lane gets one replacement across both research and review errors.
      // Keep the existing transport retries for long dossiers and other work.
      const laneSearch = job.kind === "scout" && (job.payload.supply === true || scoutSlot(job.payload));
      const recoverable = failure === "transient" || failure === "not_ready" || failure === "timeout";
      const retry = !laneSearch && recoverable &&
        job.attempts < (failure === "transient" ? MAX_ATTEMPTS : MAX_ATTEMPTS_COSTLY);
      try {
        await failJob(
          job.id,
          message,
          retry ? new Date(Date.now() + RETRY_DELAY_MS).toISOString() : undefined,
        );
        if (!retry && recoverable && (laneSearch || job.kind === "dossier")) {
          await retryLane(job, "A previous attempt was interrupted. Check the evidence and the role again.");
        }
      } catch (writeError) {
        console.error("engine: could not record or reschedule a failed job", writeError);
      }
      console.error(`engine: job ${job.kind} ${job.id} failed: ${message}`);
      summary.ran.push({ id: job.id, kind: job.kind, ok: false, note: message.slice(0, 300) });
    }

    if (job.payload?.supply === true) await checkDelivery();
    try {
      if (job.payload?.supply !== true && job.payload?.holdForReview !== true && job.payload?.auditOnly !== true) await sendPendingEmails();
    } catch (error) {
      console.error("engine: email failed", error instanceof Error ? error.message : error);
    }
  }

  // Keep the queue moving without waiting for the next cron tick, but only when
  // this run got something done, so a failing job cannot chain forever.
  try {
    summary.due_left = await countDueJobs();
    if (summary.due_left > 0 && !blocked && summary.ran.some((job) => job.ok)) {
      await kickWorker();
      summary.kicked = true;
    }
  } catch (error) {
    console.error("engine: could not check the queue", error instanceof Error ? error.message : error);
  }
  return summary;
}
