import "server-only";
import { config, imagesEnabled } from "@/lib/config";
import {
  addEvent,
  countReactions,
  createOpportunity,
  getJourney,
  getPortrait,
  getProfile,
  getSettings,
  listOpenQuestions,
  listOpportunities,
  monthCostUsd,
  updateOpportunity,
} from "@/lib/db";
import { WAITING_PILE, WAITING_PILE_BEFORE_START, viewJourney } from "@/lib/journey";
import {
  enqueueContactKit,
  enqueueCover,
  enqueueDossierBuild,
  enqueueDossierRefresh,
  enqueueLaunchPlan,
  enqueuePortrait,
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
/**
 * The engine stops building dossiers when this many opportunities are waiting
 * for the member's reaction. They react to about one a day, so more than this
 * is research nobody has asked for yet. Before the clock starts the pile is
 * larger, so the first session has enough to react to.
 */
const WAITING_BUFFER = WAITING_PILE;
const WAITING_BUFFER_BEFORE_START = WAITING_PILE_BEFORE_START;
/** The portrait is first written from this many reactions. */
const PORTRAIT_FROM = 2;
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
  const journeyData = await getJourney();
  if (journeyData.done_at) {
    return { queued: 0, note: "The 90 days are closed. Research has stopped." };
  }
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
  const journey = viewJourney(journeyData);
  let dossiers = 0;
  let questions = 0;
  let scouts = 0;
  let other = 0;

  // 0. The portrait, when the member reacted since it was written. And the plan
  //    of the one they picked, if it is still missing.
  try {
    const [total, portrait] = await Promise.all([countReactions(), getPortrait()]);
    if (total >= PORTRAIT_FROM && total > portrait.reactions && (await enqueuePortrait())) other += 1;
  } catch (error) {
    console.error("engine: portrait check failed", error instanceof Error ? error.message : error);
  }

  // 1. Dossiers for leads that have none, oldest first. While the member is
  //    exploring, the engine keeps a small pile waiting for them and no more.
  //    Once they have finalists, no new idea is researched: a lead they typed
  //    in themselves is the only exception.
  const [researching, shown] = await Promise.all([
    listOpportunities(["researching"]),
    listOpportunities(["ready", "working"]),
  ]);
  researching.sort((a, b) => a.created_at.localeCompare(b.created_at));
  const waitingForMember = shown.filter((o) => o.status === "ready" && !o.kept_at).length;
  const buffer = journey.started ? WAITING_BUFFER : WAITING_BUFFER_BEFORE_START;
  const failed = await failedDossierBuilds(researching.map((o) => o.id));
  let room = journey.scouting
    ? Math.max(
        Math.min(
          settings.dossiers_per_night - (await countDossierBuilds(night)),
          buffer - waitingForMember,
        ),
        0,
      )
    : 0;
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

  // 2. A scout when few leads would be left waiting, only while exploring and
  //    only while the pile for the member is not full.
  if (
    journey.scouting &&
    waiting < MIN_BACKLOG &&
    waitingForMember + dossiers + waiting < buffer &&
    (await enqueueScout(SCOUT_COUNT, night))
  ) {
    scouts += 1;
  }

  // 3. Open questions the web could answer, not searched today. With finalists,
  //    only theirs. With one picked, only that one's.
  const active = shown.filter((o) =>
    journey.phase === "commit"
      ? o.id === journeyData.chosen_id
      : journey.phase === "test"
        ? o.status === "working"
        : true,
  );
  const open = (await listOpenQuestions()).filter(
    (q) => q.route === "web" && (q.last_searched_at ?? "").slice(0, 10) !== night,
  );
  if (open.length > 0 && active.length > 0) {
    const statusOf = new Map(active.map((o) => [o.id, o]));
    const rank = (id: string) => {
      const o = statusOf.get(id);
      return o?.status === "working" ? 0 : o?.kept_at ? 1 : 2;
    };
    const ordered = open
      .filter((q) => statusOf.has(q.opportunity_id))
      .sort(
        (a, b) =>
          rank(a.opportunity_id) - rank(b.opportunity_id) ||
          Number(b.could_rule_out) - Number(a.could_rule_out) ||
          a.position - b.position,
      );
    for (const question of ordered) {
      if (questions >= settings.questions_per_night) break;
      if (await enqueueQuestion(question, night)) questions += 1;
    }
  }

  // 3b. A name and a photograph for every opportunity on screen that lacks one.
  for (const opportunity of shown) {
    if (needsCover(opportunity) && (await enqueueCover(opportunity.id))) other += 1;
  }

  // 4. The first weeks of the one the member picked.
  if (journey.phase === "commit" && journeyData.chosen_id) {
    const chosen = shown.find((o) => o.id === journeyData.chosen_id);
    if (chosen && !chosen.launch_plan && (await enqueueLaunchPlan(chosen.id))) other += 1;
  }

  const queued = dossiers + questions + scouts + other;
  await kickWorker();

  if (queued === 0) {
    if (!journey.scouting && journey.started) {
      return { queued, note: "The search for new ideas is over. Nothing else to research right now." };
    }
    if (journey.scouting && waitingForMember >= buffer) {
      return {
        queued,
        note: `${waitingForMember} opportunities are waiting for your reaction. The engine looks for more when you get through them.`,
      };
    }
    return { queued, note: "Nothing new to research right now." };
  }
  const parts = [
    scouts > 0 ? "a search for new leads" : "",
    dossiers > 0 ? plural(dossiers, "dossier", "dossiers") : "",
    questions > 0 ? plural(questions, "open question", "open questions") : "",
    other > 0 ? "names, pictures and what your reactions show" : "",
  ].filter(Boolean);
  return { queued, note: `Research started: ${parts.join(", ")}.` };
}

/**
 * Called after the member reacts. Queues the portrait whenever a reaction is
 * new, from the second one on, so the map of threads on the home page follows
 * every keep and every pass. An answer or a correction queues it at once. Answers
 * whether it queued one, so the caller can start the worker. It does not start it.
 */
export async function reactionsChanged(urgent = false): Promise<boolean> {
  try {
    const [settings, stored, total, portrait, spent, journey] = await Promise.all([
      getSettings(),
      getProfile(),
      countReactions(),
      getPortrait(),
      monthCostUsd(),
      getJourney(),
    ]);
    if (journey.done_at || settings.engine_paused || !stored.completed_at || !config.anthropicKey) return false;
    if (spent >= config.monthlyCapUsd) return false;
    const fresh = total - portrait.reactions;
    const due = fresh >= 1 && (urgent || total >= PORTRAIT_FROM);
    return due ? await enqueuePortrait() : false;
  } catch (error) {
    console.error("engine: reactions hook failed", error instanceof Error ? error.message : error);
    return false;
  }
}

/** True while an opportunity has no name, or has no photograph and one can be made. */
function needsCover(opportunity: { cover: { name: string; image: string | null } | null }): boolean {
  return !opportunity.cover?.name || (!opportunity.cover.image && imagesEnabled());
}

/** Queues what is missing for every opportunity on screen, and starts the worker. Answers how many. */
export async function requestMissingCovers(): Promise<number> {
  if ((await getJourney()).done_at) return 0;
  const shown = await listOpportunities(["ready", "working"]);
  let queued = 0;
  for (const opportunity of shown) {
    if (needsCover(opportunity) && (await enqueueCover(opportunity.id))) queued += 1;
  }
  if (queued > 0) await kickWorker();
  return queued;
}

/** Another photograph for one opportunity. The name stays. */
export async function requestNewCover(opportunityId: string): Promise<boolean> {
  if ((await getJourney()).done_at) return false;
  const queued = await enqueueCover(opportunityId, { redo: true });
  if (queued) await kickWorker();
  return queued;
}

/** Writes the first weeks of the opportunity the member picked. Uses no web searches. */
export async function requestLaunchPlan(opportunityId: string): Promise<void> {
  if (await enqueueLaunchPlan(opportunityId)) await kickWorker();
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
  if ((await getJourney()).done_at) throw new Error("The 90 days are closed.");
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
