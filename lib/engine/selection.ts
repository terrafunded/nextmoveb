import "server-only";
import { z } from "zod";
import { LANES, type Lane } from "@/lib/types";
import type { SubmitTool } from "./anthropic";
import type { OpportunityBrief } from "./store";

const PER_LANE = 8;
const TOTAL = PER_LANE * LANES.length;
const field = (description: string, length = 160) => z.string().trim().min(1).max(length).describe(description);

// Hypotheses only. No source, payout, score or evidence field can be passed
// through this boundary. Each selected possibility still needs a fresh search.
const possibility = z.object({
  lane: z.enum(LANES),
  title: field("One specific service or product and problem. Start with a verb.", 120),
  buyer: field("Who would control this budget?", 90),
  work: field("What the owner would personally do in a normal week. Start with an action.", 220),
  industry: field("Short industry name.", 75),
  revenue: field("How a buyer might pay. Name the mechanism, without prices.", 90),
  access: field("A concrete route to the first buyer to investigate."),
  scale: field("How capacity could grow without matching growth in owner hours. Name the bottleneck.", 200),
  query: field("A short search query to check demand or spending. No URLs or private details."),
});

export type Possibility = z.infer<typeof possibility>;

const schema = z.toJSONSchema(z.object({ possibilities: z.array(possibility).length(TOTAL) }));
export const DISCOVERY_TOOL: SubmitTool = {
  name: "submit_possibilities",
  description: "Submit 24 distinct hypotheses, eight per lane, strongest first in each lane. No searching or citations.",
  input_schema: { type: "object", properties: schema.properties, required: schema.required, additionalProperties: false },
};

/** Salvage complete rows independently without making up missing fields or lanes. */
export function parsePossibilities(output: unknown): Possibility[] {
  if (!output || typeof output !== "object" || !("possibilities" in output) || !Array.isArray(output.possibilities)) return [];
  const counts = { known: 0, digital: 0, contrast: 0 };
  const rows: Possibility[] = [];
  for (const raw of output.possibilities.slice(0, TOTAL * 2)) {
    const row = possibility.safeParse(raw);
    if (!row.success || counts[row.data.lane] >= PER_LANE) continue;
    if (Object.values(row.data).some(value => !/[\p{L}\p{N}]/u.test(value) || /(?:https?:\/\/|www\.)/i.test(value))) continue;
    rows.push(row.data);
    counts[row.data.lane]++;
  }
  return rows;
}

function key(text?: string | null) {
  return (text ?? "").normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function terms(text?: string) {
  return new Set(key(text).split(" ").filter(t => t && !/^(a|an|and|at|by|for|in|of|on|the|to|with|would|you|your)$/.test(t)));
}

function similar(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return false;
  let common = 0;
  for (const word of a) if (b.has(word)) common++;
  return common / Math.max(a.size, b.size) >= 0.6;
}

function signature(p: Pick<Possibility, "title"> & Partial<Possibility>) {
  const work = terms(p.work);
  return {
    title: key(p.title),
    task: work.size ? [...work].sort().join(" ") : key(p.work),
    work, industry: terms(p.industry), buyer: terms(p.buyer), revenue: terms(p.revenue), access: terms(p.access),
  };
}

type Signature = ReturnType<typeof signature>;

function repeats(a: Signature, b: Signature) {
  return a.title === b.title || (!!a.task && a.task === b.task);
}

// The owner's week matters most. Other shared attributes can move an idea
// down the list but never rule it out on their own. Semantic review follows.
function overlap(a: Signature, b: Signature) {
  return (similar(a.work, b.work) ? 4 : 0) + Number(similar(a.industry, b.industry))
    + Number(similar(a.buyer, b.buyer)) + Number(similar(a.revenue, b.revenue))
    + Number(similar(a.access, b.access));
}

type Entry = { idea: Possibility; signature: Signature; rank: number; closest: number };

/** Jointly choose one per lane at a time. At most 9³ combinations, including
 * empty lanes. A duplicate across lanes should go to the lane with no alternative.
 * Original order breaks ties. Internal comparisons never reach a card. */
function nextGroup(pool: Entry[]): Entry[] {
  const choices = LANES.map(lane => [...pool.filter(x => x.idea.lane === lane), undefined]);
  let best: Entry[] = [];
  let minimum = Infinity;
  for (const a of choices[0]) for (const b of choices[1]) for (const c of choices[2]) {
    const group = [a, b, c].filter((x): x is Entry => !!x);
    if (group.length < best.length) continue;
    let cost = 0;
    for (const [index, item] of group.entries()) {
      cost += item.rank + 2 * item.closest;
      for (const earlier of group.slice(0, index)) {
        if (repeats(item.signature, earlier.signature)) cost = Infinity;
        else cost += 2 * overlap(item.signature, earlier.signature);
      }
    }
    if (Number.isFinite(cost) && (group.length > best.length || cost < minimum)) {
      best = group;
      minimum = cost;
    }
  }
  return best;
}

export function selectPossibilities(
  output: unknown, history: OpportunityBrief[], pilot: { title: string; description: string } | null,
): Record<Lane, Possibility[]> {
  const prior = history.map(o => signature({
    title: o.title, work: o.work, buyer: o.buyer, industry: o.industry, revenue: o.mechanism, access: o.acquisition,
  }));
  if (pilot) prior.push(signature({ title: pilot.title, work: pilot.description }));
  const result: Record<Lane, Possibility[]> = { known: [], digital: [], contrast: [] };
  const rank = { known: 0, digital: 0, contrast: 0 };
  let pool = parsePossibilities(output).map(idea => ({
    idea, signature: signature(idea), rank: rank[idea.lane]++, closest: 0,
  }));
  let comparisons = prior;
  while (pool.length) {
    pool = pool.filter(item => {
      for (const other of comparisons) {
        if (repeats(item.signature, other)) return false;
        item.closest = Math.max(item.closest, overlap(item.signature, other));
      }
      return true;
    });
    const chosen = nextGroup(pool);
    if (!chosen.length) break;
    for (const { idea } of chosen) result[idea.lane].push(idea);
    comparisons = chosen.map(item => item.signature);
  }
  return result;
}
