import "server-only";
import { createHash } from "node:crypto";
import { enqueueJob } from "@/lib/db";
import { db, must } from "@/lib/supabase";
import type { Lane } from "@/lib/types";
import { listActiveJobs } from "./store";

/**
 * Adds work to the queue without duplicates. Each function answers whether it
 * added a job. None of them starts the worker.
 */

/** First build of a dossier. Skipped while one is waiting or running. */
export async function enqueueDossierBuild(
  opportunityId: string,
  options: { night?: string | null; own?: boolean; slot?: ScoutSlot } = {},
): Promise<boolean> {
  const active = await listActiveJobs();
  const duplicate = active.some(
    (job) =>
      job.kind === "dossier" && job.opportunity_id === opportunityId && job.payload.refresh !== true,
  );
  if (duplicate) return false;
  await enqueueJob({
    kind: "dossier",
    opportunity_id: opportunityId,
    payload: options.own ? { own: true } : { ...options.slot },
    night: options.night ?? null,
  });
  return true;
}

/**
 * Re-reads a dossier without searching. Skipped while a first build is waiting or
 * running, or while another refresh is waiting. A refresh that is already running
 * read its inputs before the new answer existed, so a new one is queued behind it.
 */
export async function enqueueDossierRefresh(opportunityId: string): Promise<boolean> {
  const active = await listActiveJobs();
  const duplicate = active.some(
    (job) =>
      job.kind === "dossier" &&
      job.opportunity_id === opportunityId &&
      (job.payload.refresh !== true || job.status === "queued"),
  );
  if (duplicate) return false;
  await enqueueJob({ kind: "dossier", opportunity_id: opportunityId, payload: { refresh: true } });
  return true;
}

export async function enqueueContactKit(opportunityId: string): Promise<boolean> {
  const active = await listActiveJobs();
  const duplicate = active.some(
    (job) => job.kind === "contact_kit" && job.opportunity_id === opportunityId,
  );
  if (duplicate) return false;
  await enqueueJob({ kind: "contact_kit", opportunity_id: opportunityId });
  return true;
}

export async function enqueueQuestion(
  question: { id: string; opportunity_id: string },
  night: string | null,
): Promise<boolean> {
  const active = await listActiveJobs();
  const duplicate = active.some((job) => job.kind === "question" && job.question_id === question.id);
  if (duplicate) return false;
  await enqueueJob({
    kind: "question",
    opportunity_id: question.opportunity_id,
    question_id: question.id,
    night,
  });
  return true;
}

export type ScoutSlot = { lane: Lane; pass: 1 | 2 | 3; holdForReview?: true; auditOnly?: true; auditRevision?: string };

/** Each slot has one stable UUID. A cron and a manual run can safely race.
 * PostgreSQL ignores collisions on the existing PK, even after a job finishes. */
export async function enqueueScout(night: string, slot: ScoutSlot, reason?: string): Promise<boolean> {
  if (slot.auditOnly && !slot.holdForReview) return false;
  if (slot.pass === 3 && slot.holdForReview) return false;
  const prefix = slot.auditOnly ? (slot.auditRevision ? "nm:audit:" + slot.auditRevision : "nm:audit")
    : slot.holdForReview ? "nm:preview" : "nm:scout";
  // One final search for the entire date, even if two workers race.
  const key = slot.pass === 3 ? `nm:recovery:${night}` : `${prefix}:${night}:${slot.lane}:${slot.pass}`;
  const id = createHash("sha256").update(key).digest("hex").slice(0, 32);
  const payload = { ...slot, ...(reason ? { retryReason: reason.slice(0, 550) } : {}) };
  const rows = must(
    await db().from("nm_jobs").upsert({ id, kind: "scout", night, payload },
      { onConflict: "id", ignoreDuplicates: true }).select("id"),
    "schedule lane search",
  );
  return (rows ?? []).length > 0;
}

/** Jobs the member is waiting for go ahead of the night's research. */
function ahead(): string {
  return new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
}

/** Writes the portrait again from the member's reactions. Skipped while one is waiting. */
export async function enqueuePortrait(): Promise<boolean> {
  const active = await listActiveJobs();
  if (active.some((job) => job.kind === "portrait" && job.status === "queued")) return false;
  await enqueueJob({ kind: "portrait", run_after: ahead() });
  return true;
}

/**
 * The short name and the photograph of an opportunity. `redo` asks for another
 * picture of one that already has one. Skipped while one is waiting or running.
 */
export async function enqueueCover(opportunityId: string, options: { redo?: boolean } = {}): Promise<boolean> {
  const active = await listActiveJobs();
  if (active.some((job) => job.kind === "cover" && job.opportunity_id === opportunityId)) return false;
  await enqueueJob({
    kind: "cover",
    opportunity_id: opportunityId,
    payload: options.redo ? { redo: true } : {},
    run_after: ahead(),
  });
  return true;
}

/** Writes the first weeks of the opportunity the member picked. */
export async function enqueueLaunchPlan(opportunityId: string): Promise<boolean> {
  const active = await listActiveJobs();
  const duplicate = active.some(
    (job) => job.kind === "launch_plan" && job.opportunity_id === opportunityId,
  );
  if (duplicate) return false;
  await enqueueJob({ kind: "launch_plan", opportunity_id: opportunityId, run_after: ahead() });
  return true;
}
