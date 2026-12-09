import "server-only";

/**
 * Public surface of the research engine. Screens and server actions import
 * from here and nowhere else inside lib/engine.
 */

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

/**
 * Plans a round of research and starts the worker: a scout when more leads are
 * needed, dossiers for leads that have none, and open questions on the web route.
 * Does nothing when the engine is paused, the profile is not saved yet, or the
 * monthly cap is reached; the note says which.
 */
export async function startResearch(
  reason: "profile_saved" | "manual" | "nightly",
): Promise<StartResult> {
  void reason;
  return { queued: 0, note: "The engine is not installed yet." };
}

/**
 * Builds the dossier of an opportunity, or re-reads it without new searches
 * (`refresh`) after the member answered a question or added what they know.
 */
export async function requestDossier(
  opportunityId: string,
  options: { refresh?: boolean } = {},
): Promise<void> {
  void opportunityId;
  void options;
}

/** Prepares "Your next contact" for an opportunity. Uses no web searches. */
export async function requestContactKit(opportunityId: string): Promise<void> {
  void opportunityId;
}

/** A lead the member typed in. Creates the opportunity in research and returns its id. */
export async function researchOwnLead(text: string): Promise<string> {
  void text;
  throw new Error("The engine is not installed yet.");
}

/** Starts the worker now instead of waiting for the next cron tick. Never throws. */
export async function kickWorker(): Promise<void> {}

export async function engineBudget(): Promise<EngineBudget> {
  return { spent: 0, cap: 0, left: 0, paused: false };
}
