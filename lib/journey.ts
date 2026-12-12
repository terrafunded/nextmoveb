import { WORKING_LIMIT, type Journey } from "./types";

/**
 * The 90 days: explore, test, start. No database and no server-only code here,
 * so screens, emails and the engine all read the clock the same way.
 */

export const JOURNEY_DAYS = 90;
/** The day the search for new ideas ends, unless the member asks for more time. */
export const EXPLORE_DAYS = 30;
/** The day by which one finalist should be left. */
export const TEST_ENDS_DAY = 60;
/** "Keep looking": how many days each press adds, and the last day it can reach. */
export const EXTEND_BY_DAYS = 10;
/**
 * The engine stops bringing new opportunities when this many are waiting for
 * the member's reaction, so nothing piles up. The pile is larger before the
 * clock starts, so the first session has enough to react to.
 */
export const WAITING_PILE = 5;
export const WAITING_PILE_BEFORE_START = 8;
export const MAX_EXPLORE_DAYS = 50;

const DAY_MS = 24 * 60 * 60 * 1000;

export type Phase = "not_started" | "explore" | "test" | "commit" | "done";

export type Gate = {
  /** The day it is due. */
  day: number;
  /** Days until then. Negative when it is overdue. */
  inDays: number;
  /** What has to be true by then, as a short sentence. */
  text: string;
};

export type JourneyView = {
  phase: Phase;
  started: boolean;
  /** Day of the 90, starting at 1. Zero before the clock starts. */
  day: number;
  daysLeft: number;
  /** The last day, as an ISO date. Null before the clock starts. */
  endsAt: string | null;
  /** The day the search for new ideas ends. */
  exploreDays: number;
  /** True while the engine may bring new ideas. */
  scouting: boolean;
  /** True when the current stage is past its day. */
  late: boolean;
  /** What is due next. Null before the start and after the end. */
  gate: Gate | null;
  /** True when "Keep looking" can still add days. */
  canExtend: boolean;
};

function dayOf(startedAt: string, now: Date): number {
  const started = new Date(startedAt).getTime();
  if (!Number.isFinite(started)) return 0;
  return Math.max(1, Math.floor((now.getTime() - started) / DAY_MS) + 1);
}

/** The date a given day of the 90 falls on. */
export function dateOfDay(journey: Journey, day: number): Date | null {
  if (!journey.started_at) return null;
  const started = new Date(journey.started_at).getTime();
  if (!Number.isFinite(started)) return null;
  return new Date(started + (day - 1) * DAY_MS);
}

export function viewJourney(journey: Journey, now = new Date()): JourneyView {
  const exploreDays = Math.min(Math.max(journey.explore_days, EXPLORE_DAYS), MAX_EXPLORE_DAYS);
  if (!journey.started_at) {
    return {
      phase: "not_started",
      started: false,
      day: 0,
      daysLeft: JOURNEY_DAYS,
      endsAt: null,
      exploreDays,
      scouting: true,
      late: false,
      gate: null,
      canExtend: false,
    };
  }

  // Once the member is taking action the clock stops on that day.
  const clock = journey.done_at ? new Date(journey.done_at) : now;
  const day = dayOf(journey.started_at, clock);
  const daysLeft = Math.max(0, JOURNEY_DAYS - day);
  const endsAt = dateOfDay(journey, JOURNEY_DAYS)?.toISOString() ?? null;
  const base = { started: true, day, daysLeft, endsAt, exploreDays };

  if (journey.done_at) {
    return { ...base, phase: "done", scouting: false, late: false, gate: null, canExtend: false };
  }
  if (journey.chosen_id) {
    return {
      ...base,
      phase: "commit",
      scouting: false,
      late: day > JOURNEY_DAYS,
      gate: {
        day: JOURNEY_DAYS,
        inDays: JOURNEY_DAYS - day,
        text: "Be taking action on the one you picked.",
      },
      canExtend: false,
    };
  }
  if (journey.finalists_at) {
    return {
      ...base,
      phase: "test",
      scouting: false,
      late: day > TEST_ENDS_DAY,
      gate: { day: TEST_ENDS_DAY, inDays: TEST_ENDS_DAY - day, text: "Pick the one." },
      canExtend: false,
    };
  }
  return {
    ...base,
    phase: "explore",
    scouting: day <= exploreDays,
    late: day > exploreDays,
    gate: {
      day: exploreDays,
      inDays: exploreDays - day,
      text: "Choose up to 3 finalists from your list.",
    },
    canExtend: exploreDays < MAX_EXPLORE_DAYS,
  };
}

export const PHASE_LABEL: Record<Exclude<Phase, "not_started" | "done">, string> = {
  explore: "Explore",
  test: "Test",
  commit: "Start",
};

/** One line on what each stage is for. */
export const PHASE_LINE: Record<Exclude<Phase, "not_started" | "done">, string> = {
  explore: "React to one opportunity a day. Keep what pulls you, pass on the rest and say why.",
  test: "No new ideas. Talk to an operator and to possible clients of each finalist.",
  commit: "One left. Take the first step that costs real money or a real commitment.",
};

/** "in 18 days", "today", "5 days ago". */
export function inDaysText(inDays: number): string {
  if (inDays === 0) return "today";
  const n = Math.abs(inDays);
  const unit = n === 1 ? "day" : "days";
  return inDays > 0 ? `in ${n} ${unit}` : `${n} ${unit} ago`;
}

/** What is due next and when, as one sentence for an email. Empty when nothing is due. */
export function dueSentence(view: JourneyView): string {
  if (!view.gate) return "";
  const what =
    view.phase === "explore"
      ? `Up to ${WORKING_LIMIT} finalists are due`
      : view.phase === "test"
        ? "The one you pick is due"
        : "Taking action is due";
  return `${what} by day ${view.gate.day} (${inDaysText(view.gate.inDays)}).`;
}
