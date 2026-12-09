import "server-only";
import { config } from "@/lib/config";
import {
  addEvent,
  createOpportunity,
  getProfile,
  getSettings,
  listOpenQuestions,
  listOpportunities,
  monthCostUsd,
  updateOpportunity,
} from "@/lib/db";
import {
  enqueueContactKit,
  enqueueDossierBuild,
  enqueueDossierRefresh,
  enqueueQuestion,
  enqueueScout,
} from "./queue";
import { countDossierBuilds, failedDossierBuilds, hasEngineNoteToday, nightOf } from "./store";
import { kickWorker } from "./kick";

/**
 * Public surface of the research engine. Screens and server actions import
 * from here and nowhere else inside lib/engine.
 */

export { kickWorker };

export type EngineBudget = {
  /** Spent this calendar month (UTC), in dollars. */
  spent: number;
  cap: number;
  left: number;
  paused: boolean;
};

export type StartResult = {
  /** Jobs added to the queue. */
  queued: number;
  /** One plain sentence about what happened, safe to show on screen. */
  note: string;
};

const SCOUT_COUNT = 3;
/** A scout runs when fewer leads than this would be left waiting for a dossier. */
const MIN_BACKLOG = 2;
/** A lead whose dossier failed this many separate times is dropped instead of tried forever. */
const MAX_FAILED_BUILDS = 3;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Plans a round of research and starts the worker: a scout when more leads are
 * needed, dossiers for leads that have none, and open questions on the web route.
 * Does nothing when the engine is paused, the profile is not saved yet, or the
 * monthly cap is reached; the note says which.
 */
export async function startResearch(
  reason: "profile_saved" | "manual" | "nightly",
): Promise<StartResult> {
  const [settings, stored, spent] = await Promise.all([getSettings(), getProfile(), monthCostUsd()]);

  if (settings.engine_paused) {
    return { queued: 0, note: "Research is paused. Nothing was started." };
  }
  if (!stored.completed_at) {
    return { queued: 0, note: "Research starts when the profile is saved. Nothing was started." };
  }
  if (!config.anthropicKey) {
    return { queued: 0, note: "The research key is not set. Nothing was started." };
  }
  if (spent >= config.monthlyCapUsd) {
    const note = `This month's research budget is used up (${usd.format(spent)} of ${usd.format(config.monthlyCapUsd)}). Research starts again next month.`;
    if (reason === "nightly" && !(await hasEngineNoteToday())) {
      await addEvent({ kind: "engine_note", title: "Research stopped for the month", body: note });
    }
    return { queued: 0, note };
  }

  const night = nightOf();
  let dossiers = 0;
  let questions = 0;
  let scouts = 0;

  // 1. Dossiers for leads that have none, oldest first, within the nightly limit.
  const researching = (await listOpportunities(["researching"])).sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const failed = await failedDossierBuilds(researching.map((o) => o.id));
  let room = Math.max(settings.dossiers_per_night - (await countDossierBuilds(night)), 0);
  let waiting = 0;
  for (const opportunity of researching) {
    // A build that failed even after its retries (it timed out or stayed incomplete)
    // is not worth another paid session. A build that failed at once (a setup or
    // billing problem) is tried again on later nights, up to a limit.
    const failures = failed.get(opportunity.id);
    if (failures && (failures.retried >= 1 || failures.jobs >= MAX_FAILED_BUILDS)) {
      await updateOpportunity(opportunity.id, {
        status: "rejected",
        rejected_reason: "The engine could not complete this dossier.",
      });
      continue;
    }
    const own = opportunity.origin === "member";
    if (!own && room <= 0) {
      waiting += 1;
      continue;
    }
    if (await enqueueDossierBuild(opportunity.id, { night, own })) {
      dossiers += 1;
      if (!own) room -= 1;
    }
  }

  // 2. A scout when few leads would be left waiting.
  if (waiting < MIN_BACKLOG && (await enqueueScout(SCOUT_COUNT, night))) scouts += 1;

  // 3. Open questions the web could answer, not searched today.
  const open = (await listOpenQuestions()).filter(
    (q) => q.route === "web" && (q.last_searched_at ?? "").slice(0, 10) !== night,
  );
  if (open.length > 0) {
    const active = await listOpportunities(["working", "ready"]);
    const statusOf = new Map(active.map((o) => [o.id, o.status]));
    const ordered = open
      .filter((q) => statusOf.has(q.opportunity_id))
      .sort(
        (a, b) =>
          Number(statusOf.get(b.opportunity_id) === "working") -
            Number(statusOf.get(a.opportunity_id) === "working") ||
          Number(b.could_rule_out) - Number(a.could_rule_out) ||
          a.position - b.position,
      );
    for (const question of ordered) {
      if (questions >= settings.questions_per_night) break;
      if (await enqueueQuestion(question, night)) questions += 1;
    }
  }

  const queued = dossiers + questions + scouts;
  await kickWorker();

  if (queued === 0) return { queued, note: "Nothing new to research right now." };
  const parts = [
    scouts > 0 ? "a search for new leads" : "",
    dossiers > 0 ? plural(dossiers, "dossier", "dossiers") : "",
    questions > 0 ? plural(questions, "open question", "open questions") : "",
  ].filter(Boolean);
  return { queued, note: `Research started: ${parts.join(", ")}.` };
}

/**
 * Builds the dossier of an opportunity, or re-reads it without new searches
 * (`refresh`) after the member answered a question or added what they know.
 */
export async function requestDossier(
  opportunityId: string,
  options: { refresh?: boolean } = {},
): Promise<void> {
  if (options.refresh) await enqueueDossierRefresh(opportunityId);
  else await enqueueDossierBuild(opportunityId, { night: nightOf() });
}

/** Prepares "Your next contact" for an opportunity. Uses no web searches. */
export async function requestContactKit(opportunityId: string): Promise<void> {
  await enqueueContactKit(opportunityId);
}

/** A lead the member typed in. Creates the opportunity in research and returns its id. */
export async function researchOwnLead(text: string): Promise<string> {
  const pitch = text.trim().slice(0, 4000);
  if (!pitch) throw new Error("Write the lead first.");
  const opportunity = await createOpportunity({
    title: pitch.replace(/\s+/g, " ").slice(0, 120),
    origin: "member",
    lead: { pitch },
  });
  await enqueueDossierBuild(opportunity.id, { night: nightOf(), own: true });
  await kickWorker();
  return opportunity.id;
}

export async function engineBudget(): Promise<EngineBudget> {
  const [settings, spent] = await Promise.all([getSettings(), monthCostUsd()]);
  const cap = config.monthlyCapUsd;
  return { spent, cap, left: Math.max(cap - spent, 0), paused: settings.engine_paused };
}
