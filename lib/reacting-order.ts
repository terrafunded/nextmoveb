import type { Lane, Opportunity, Reaction } from "./types";

/**
 * The turn of the lanes. It opens with the one furthest from the member's own
 * trade, so the first thing they see is not more of what they already do.
 */
const TURN: (Lane | null)[] = ["contrast", "digital", "known", null];

const WEEK_MS = 7 * 86_400_000;
const time = (o: Opportunity) => Date.parse(o.ready_at ?? o.created_at) || 0;

/** Use the latest arrival as the clock so email and screen agree. Let the
 * oldest cards go first once a week of newer ideas has passed them by. */
function sortByArrival(group: Opportunity[]): void {
  if (group.length < 2) return;
  const cutoff = Math.max(...group.map(time)) - WEEK_MS;
  group.sort((a, b) => {
    const left = time(a);
    const right = time(b);
    return left <= cutoff || right <= cutoff ? left - right : right - left;
  });
}

/**
 * The order the member reacts in: newer cards usually come first because
 * the engine found them knowing more about what the member wants. The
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
  const groups = new Map<Lane | null, Opportunity[]>(lanes.map(lane => [lane, []]));
  for (const o of waiting) {
    // A legacy lane must still belong to a group or the loop cannot finish.
    const lane = lanes.includes(o.lead.lane) ? o.lead.lane : null;
    groups.get(lane)?.push(o);
  }
  for (const group of groups.values()) sortByArrival(group);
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
