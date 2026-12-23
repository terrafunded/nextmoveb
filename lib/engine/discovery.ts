import "server-only";
import { LANES, type Job, type Lane } from "@/lib/types";
import { runSession, SessionError } from "./anthropic";
import { discoveryPrompt } from "./prompts";
import type { ScoutSlot } from "./queue";
import { DISCOVERY_TOOL, parsePossibilities, selectPossibilities, type Possibility } from "./selection";
import { listRecentDiscoveryTitles, saveDiscovery, type OpportunityBrief, type RoundJob } from "./store";

type Plan = {
  version: 1;
  generated: number;
  possibilities: Possibility[];
  status: "started" | "ready" | "partial" | "unavailable";
};

type Input = {
  job: Job;
  night: string;
  slot: ScoutSlot;
  history: OpportunityBrief[];
  jobs: RoundJob[];
  pilot: { title: string; description: string } | null;
  misses: string[];
  system: string;
  budgetMs: number;
};

function previousPlan(input: Input) {
  const { jobs, slot } = input;
  for (const j of jobs) {
    if (j.kind !== "scout" || !!j.payload.holdForReview !== !!slot.holdForReview ||
        !!j.payload.auditOnly !== !!slot.auditOnly || j.payload.auditRevision !== slot.auditRevision) continue;
    const raw = j.payload.discovery as Partial<Plan> | undefined;
    if (!raw || raw.version !== 1) continue;
    return {
      owner: j.id, cost: 0, status: raw.status ?? "unavailable",
      possibilities: parsePossibilities(raw), generated: Number(raw.generated) || 0,
    };
  }
  return null;
}

/** Freeze one ranking for the date. A second scout may follow a failed
 * search or dossier. It must not purchase another generation or re-rank a
 * used option into a later pass. The queue serializes running scouts. */
export async function discover(input: Input) {
  const frozen = previousPlan(input);
  if (frozen) return frozen;
  // Replacement of a legacy lead or an interrupted handoff before rollout.
  if (input.slot.pass !== 1) return null;
  const { job, night, history, misses, pilot } = input;
  const recent = await listRecentDiscoveryTitles(night, input.slot);
  const plan: Plan = { version: 1, generated: 0, possibilities: [], status: "started" };
  await saveDiscovery(job, { ...plan });
  let cost = 0;
  const consider = (output: unknown) => {
    const generated = parsePossibilities(output).length;
    const ranked = selectPossibilities(output, history, pilot);
    const rows = LANES.flatMap(lane => ranked[lane]);
    if (rows.length > plan.possibilities.length) {
      plan.generated = generated;
      plan.possibilities = rows;
    }
    // A usable 20 to 23 already supplies all three lanes. Buying a rewrite
    // of the entire batch for one missing row can consume the search window.
    if (rows.length >= 20) return [];
    const missing = LANES.filter(lane => ranked[lane].length < 8);
    return [
      "Return all 24 complete entries. Include eight different roles in each lane, replace duplicates and avoid prior work. Check these lanes: " + missing.join(", "),
    ];
  };
  try {
    const session = await runSession({
      kind: "discovery", jobId: job.id, night, system: input.system,
      user: discoveryPrompt(night, history, misses, recent), tool: DISCOVERY_TOOL,
      maxSearches: 0, maxTokens: 24000, budgetMs: Math.max(1, Math.floor(input.budgetMs * 0.44)),
      validate: consider,
    });
    cost = session.cost_usd;
    if (!plan.possibilities.length) consider(session.output);
  } catch (error) {
    // Keep valid rows from a partial submission. Only use the existing search
    // as a fallback after a recoverable error. A closed budget always wins.
    if (!(error instanceof SessionError) || error.failure === "closed" || error.failure === "fatal") throw error;
    cost = error.cost_usd;
  }
  plan.status = plan.possibilities.length === 24 ? "ready" : plan.possibilities.length ? "partial" : "unavailable";
  await saveDiscovery(job, plan);
  return { owner: job.id, cost, ...plan };
}

/** Assign each option once. A complete lane has four starting choices and
 * two pairs in reserve. Keep a reserve even for an incomplete list. */
export function shortlistFor(rows: Possibility[], lane: Lane, pass: 1 | 2, index: number) {
  const own = rows.filter(p => p.lane === lane);
  const first = Math.ceil(own.length / 2);
  const middle = first + Math.ceil((own.length - first) / 2);
  if (pass === 1) return own.slice(0, first);
  return index === 0 ? own.slice(first, middle) : own.slice(middle);
}
