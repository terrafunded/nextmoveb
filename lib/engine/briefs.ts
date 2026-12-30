import { currentFeedback } from "@/lib/feedback";
import { isSourceUrl } from "@/lib/source-url";
import { CardSchema, LANES, type Lane, type Reaction } from "@/lib/types";
import type { ScoutLead } from "./schemas";
import type { OpportunityBrief } from "./store";

export type StoredBrief = {
  id: string;
  lane: Lane;
  candidate: ScoutLead;
  verified_at: string;
};
export type Attempt = { lane: Lane; reason: string };

export function asHistory(row: StoredBrief): OpportunityBrief {
  const { title, mechanism, industry, lead } = row.candidate;
  return {
    id: row.id,
    lane: row.lane,
    title,
    mechanism,
    industry,
    work: lead.you_would,
    buyer: lead.client_pays_for,
    payment: lead.you_get_paid,
    acquisition: lead.acquisition,
    advantage: lead.advantage,
    growth: lead.growth,
    kept: false,
    status: "researching",
    origin: "engine",
    set_aside_reason: null,
    rejected_reason: null,
    created_at: row.verified_at,
  };
}

// Prefer evidence of work the member has enjoyed. Reactions affect ordering
// only. An undone decision or a shared sales channel never vetoes an idea.
function terms(text: string) {
  return new Set(
    text
      .toLowerCase()
      .match(/[a-z]{4,}/g)
      ?.filter(
        (t) =>
          !/^(with|from|that|would|them|their|they|this|your|before|after|each|which|when|client|clients|take|work|same|into|have|then|what|about|week|could|make|team|first|only|owner|offer|using|paid|help|those|some|will|business)$/.test(
            t,
          ),
      ) ?? [],
  );
}

function overlap(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const word of a) if (b.has(word)) n++;
  return n / Math.max(a.size, b.size);
}

export function rankBriefs(rows: StoredBrief[], history: OpportunityBrief[], reactions: Reaction[]) {
  const byId = new Map(history.map((item) => [item.id, item]));
  const recent = currentFeedback(reactions, history, null)
    .filter((r) => r.opportunity_id && (r.kind === "keep" || r.kind === "pass" || r.kind === "finalist"))
    .slice(0, 40);
  const weights = rows.map((row) => {
    const { lead, industry } = row.candidate;
    const task = terms(lead.you_would);
    const skills = terms(
      [lead.you_would, lead.growth, lead.advantage, lead.you_get_paid, lead.pitch].join(" "),
    );
    let relevance = 0;
    for (const [i, r] of recent.entries()) {
      const item = byId.get(r.opportunity_id!);
      if (!item) continue;
      const interest =
        r.kind === "pass"
          ? -1
          : r.kind === "finalist" || r.interest === "love"
            ? 2
            : r.interest === "partial"
              ? 0.4
              : 1;
      const sameSector = row.lane === "contrast" ? 0 : overlap(terms(item.industry), terms(industry));
      const reasons = overlap(terms(r.reasons.join(" ")), skills);
      relevance +=
        (interest * (overlap(terms(item.work ?? ""), task) + 0.25 * sameSector + reasons) -
          overlap(terms((r.concerns ?? []).join(" ")), skills)) /
        (1 + i / 10);
    }
    return { row, relevance };
  });
  return weights
    .sort((a, b) => b.relevance - a.relevance || a.row.verified_at.localeCompare(b.row.verified_at))
    .map((it) => it.row.id);
}

// Refill thin lanes first. A lane with repeated misses cannot monopolize
// the allowance. All choices still have to pass their own lane review.
export function nextSupplyLane(rows: StoredBrief[], attempts: Attempt[], delivered: Lane[], day: string) {
  const start = Math.floor(Date.parse(day) / 86400000) % LANES.length;
  const order = [...LANES.slice(start), ...LANES.slice(0, start)];
  const need = (lane: Lane) => {
    const inStock = rows.filter((r) => r.lane === lane).length;
    const turns = attempts.filter((t) => t.lane === lane).length;
    return (
      inStock + (delivered.includes(lane) ? 1 : 0) + turns * 0.35 + (attempts[0]?.lane === lane ? 0.7 : 0)
    );
  };
  return order.sort((a, b) => need(a) - need(b))[0];
}

export function briefCard(candidate: ScoutLead) {
  const { lead } = candidate;
  const b = lead.first_buyer;
  if (
    !b ||
    !b.role ||
    !b.trigger ||
    !b.test ||
    !b.signal ||
    !b.route ||
    !b.source.title ||
    !isSourceUrl(b.source.url) ||
    !lead.sources.some((s) => s.title && isSourceUrl(s.url)) ||
    !lead.you_would ||
    !lead.unknown ||
    !lead.first_evidence ||
    !lead.client_pays_for ||
    !lead.pitch ||
    !lead.you_get_paid ||
    !lead.why_it_pays
  )
    return null;
  return CardSchema.parse({
    you_would: lead.you_would,
    why_it_pays: lead.why_it_pays,
    keep: {
      amount: null,
      text: "Owner income has not been checked.",
      backing: "open_question",
      role: "none",
    },
    main_difficulty: lead.unknown,
    away: { verdict: "unknown", text: "Coverage needs investigation.", backing: "open_question" },
    next_step: { text: b.test, route: "commercial" },
    uncertain: {
      access: { state: "partly_backed", note: "Public route found. Willingness to pay is untested." },
      money: { state: "open", note: lead.unknown },
      check_first: "money",
    },
  });
}
