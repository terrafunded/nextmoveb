import type { Lane, Opportunity, Reaction } from "./types";

/**
 * The turn of the lanes. It opens with the one furthest from the member's own
 * trade, so the first thing they see is not more of what they already do.
 */
const TURN: (Lane | null)[] = ["contrast", "digital", "known", null];

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);

/**
 * The order the member reacts in: the newest first inside each lane, because
 * the engine found it knowing more about what the member wants, and the
 * lanes take turns, so two in a row are not the same kind of thing when it can
 * be avoided. The first card is from the lane least like their own trade, and
 * after that the turn starts away from the lane they reacted to last.
 * The screen and the daily email both use it, so they name the same card.
 */
export function orderForReacting(
  waiting: Opportunity[],
  reactions: Reaction[],
  laneOf: Map<string, Lane | null>,
): Opportunity[] {
  const lanes = TURN;
  const groups = new Map<Lane | null, Opportunity[]>(
    lanes.map((lane) => [
      lane,
      waiting
        .filter((o) => o.lead.lane === lane)
        .sort((a, b) => time(b.ready_at ?? b.created_at) - time(a.ready_at ?? a.created_at)),
    ]),
  );
  const last = reactions.find((r) => (r.kind === "keep" || r.kind === "pass") && r.opportunity_id);
  const lastLane = last?.opportunity_id ? (laneOf.get(last.opportunity_id) ?? null) : undefined;
  const start = lastLane === undefined ? 0 : (lanes.indexOf(lastLane) + 1) % lanes.length;
  const turn = [...lanes.slice(start), ...lanes.slice(0, start)];
  const ordered: Opportunity[] = [];
  while (ordered.length < waiting.length) {
    for (const lane of turn) {
      const next = groups.get(lane)?.shift();
      if (next) ordered.push(next);
    }
  }
  return ordered;
}
