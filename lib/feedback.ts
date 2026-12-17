import { INTERESTS, type Interest, type Reaction, type Status } from "./types";
import { KEEP_REASONS, NOT_FOR_ME_REASONS, PART_REASONS } from "./vocab";

export function reactionChoice(value: unknown): Interest | null {
  // A link from the old daily email may have opened the generic keep form.
  if (value === "keep") return "interesting";
  return INTERESTS.find(interest => value === interest) ?? null;
}

function picks(form: FormData, name: string, allowed: readonly string[]) {
  const choices = new Set(form.getAll(name));
  return allowed.filter(reason => choices.has(reason));
}

/** Only a reason on the appropriate side counts. A concern alone cannot say what someone liked. */
export function parseReaction(form: FormData) {
  const interest = reactionChoice(form.get("verdict"));
  const line = form.get("line");
  const ownWords = typeof line === "string" ? line.trim().slice(0, 400) : "";
  if (!interest || !form.get("id")) return null;
  const reasons = picks(form, "reason",
    interest === "pass" ? NOT_FOR_ME_REASONS : [...PART_REASONS, ...KEEP_REASONS]);
  const concerns = interest === "pass" ? [] : picks(form, "concern", NOT_FOR_ME_REASONS);
  if ((interest === "partial" || interest === "pass") && !reasons.length && !ownWords) return null;
  return { interest, reasons, concerns, line: ownWords };
}

/** The log is permanent. Only current decisions are evidence for the map and the engine.
 * Rows must be newest first. Bring back, drop and undo can change state without a new row. */
export function currentFeedback(
  rows: Reaction[],
  ideas: { id: string; status: Status; kept: boolean }[],
  chosenId: string | null,
): Reaction[] {
  const byId = new Map(ideas.map(o => [o.id, o]));
  const seen = new Set<string>();
  return rows.filter(row => {
    const id = row.opportunity_id;
    if (!id || row.kind === "correction" || row.kind === "answer" || row.kind === "note") return true;
    const idea = byId.get(id);
    if (!idea) return false;
    const key = (row.kind === "keep" || row.kind === "pass" ? "choice" : row.kind) + id;
    if (seen.has(key)) return false;
    seen.add(key);
    if (row.kind === "chosen") return chosenId === id;
    if (row.kind === "finalist") return idea.status === "working";
    if (row.kind === "pass") return idea.status === "set_aside" && !idea.kept;
    return idea.kept;
  });
}
