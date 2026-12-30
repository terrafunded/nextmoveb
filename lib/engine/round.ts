import "server-only";
import { LANES, type Lane } from "@/lib/types";
import type { ScoutSlot } from "./queue";
import type { OpportunityBrief, RoundJob } from "./store";

export function asLane(value: unknown): Lane | null {
  return LANES.find((key) => key === value) ?? null;
}

export const SEARCHES_PER_SCOUT = 4;

/** Only pool unused searches after a complete, fruitless public round.
 * An incomplete handoff, a retry with uncertain spend or any live job
 * makes the count unreliable. Never guess that it is safe to spend. */
export function recoveryLane(jobs: RoundJob[], night: string): Lane | null {
  const day = Math.floor(Date.parse(night) / 86_400_000);
  if (!Number.isFinite(day)) return null;
  const round = jobs.filter(j => !j.payload.auditOnly && !j.payload.holdForReview &&
    !j.payload.own && !j.payload.refresh);
  const scouts = round.filter(j => j.kind === "scout");
  const builds = round.filter(j => j.kind === "dossier");
  if (scouts.length !== LANES.length * 2 ||
      builds.some(j => j.status !== "done" || j.result?.outcome !== "reject")) return null;

  let spare = 0;
  for (const lane of LANES) {
    for (const pass of [1, 2]) {
      const scout = scouts.find(j => j.payload.lane === lane && j.payload.pass === pass);
      if (!scout || scout.status !== "done" || scout.attempts !== 1) return null;
      const result = scout.result;
      const used = result?.searches;
      if (typeof used !== "number" || !Number.isInteger(used) || used < 0 || used > SEARCHES_PER_SCOUT ||
          typeof result?.accepted !== "boolean") return null;
      if (result.accepted && (!result.opportunity_id ||
          !builds.some(j => j.opportunity_id === result.opportunity_id))) return null;
      spare += SEARCHES_PER_SCOUT - used;
    }
  }
  return spare >= SEARCHES_PER_SCOUT ? LANES[day % LANES.length] : null;
}

/**
 * Count daily places, including pending dossiers. A member's own idea or a
 * refresh never takes a place. If a dossier rules an idea out, its lane can
 * use its one replacement. Earlier jobs did not label their lane.
 */
export function roundPlaces(jobs: RoundJob[], ideas: OpportunityBrief[], limit: number) {
  const filled = new Set<Lane>();
  const searched = new Set<Lane>();
  const drafts = new Set<string>();
  let taken = 0;
  let building = 0;
  for (const job of jobs) {
    const lane = asLane(job.payload.lane);
    if (job.kind === "scout") {
      if (lane) searched.add(lane);
      continue;
    }
    if (job.kind !== "dossier" || job.payload.own || job.payload.refresh) continue;
    const idea = ideas.find((o) => o.id === job.opportunity_id);
    if (idea?.origin === "member") continue;
    // A failed handoff never reserves a place. Preserve a published idea
    // if only the final bookkeeping (for example its event) failed.
    if (job.status === "failed" && (!idea || idea.status === "researching")) continue;
    if (job.result?.skipped && (!idea || idea.status === "researching")) continue;
    const category = lane ?? idea?.lane;
    if (job.result?.outcome === "reject" || idea?.status === "rejected") continue;
    if (job.opportunity_id) {
      if (drafts.has(job.opportunity_id)) continue;
      drafts.add(job.opportunity_id);
    }
    if (category) filled.add(category);
    taken++;
    if (job.status === "queued" || job.status === "running") building++;
  }
  const left = Math.max(0, Math.min(LANES.length, Math.floor(limit)) - taken);
  return { filled, searched, left, building };
}

/** Reserve one rotating place on a short night. If the least represented
 * lane repeatedly finds nothing, it must not monopolize a one-place queue. */
export function nextLanes(
  jobs: RoundJob[], ideas: OpportunityBrief[], limit: number, room: number, night?: string,
): Lane[] {
  const { filled, searched, left, building } = roundPlaces(jobs, ideas, limit);
  const pending = new Set(jobs.filter(j => j.kind === "scout" && ["running", "queued"].includes(j.status))
    .map(j => asLane(j.payload.lane)).filter((l): l is Lane => l !== null && !filled.has(l)));
  const slots = Math.min(left, room - building) - pending.size;
  if (slots <= 0) return [];
  const frequency = (lane: Lane) => ideas.filter(o =>
    o.origin === "engine" && o.lane === lane && o.status !== "rejected").length;
  const choices = LANES.filter(lane => !filled.has(lane) && !searched.has(lane));
  // Rotate over eligible lanes in stable order, independent of how many
  // cards each has produced. Replanning the same UTC date has no side effects.
  const day = night ? Math.floor(Date.parse(night) / 86_400_000) : NaN;
  const first = slots < choices.length && Number.isFinite(day)
    ? choices.splice(day % choices.length, 1)
    : [];
  return [...first, ...choices.sort((a, b) => frequency(a) - frequency(b))].slice(0, slots);
}

export function scoutSlot(payload: Record<string, unknown>): ScoutSlot | null {
  if (payload.supply === true) return null;
  const lane = asLane(payload.lane);
  return lane ? {
    lane, pass: payload.pass === 3 ? 3 : payload.pass === 2 ? 2 : 1,
    ...(payload.holdForReview === true ? { holdForReview: true } : {}),
    ...(payload.auditOnly === true ? { auditOnly: true, holdForReview: true } : {}),
    ...(payload.auditOnly === true && typeof payload.auditRevision === "string" &&
      /^[0-9a-f]{40}$/.test(payload.auditRevision) ? { auditRevision: payload.auditRevision } : {}),
  } : null;
}
