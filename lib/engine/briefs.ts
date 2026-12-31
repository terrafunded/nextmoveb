import { currentFeedback } from "@/lib/feedback";
import { isSourceUrl } from "@/lib/source-url";
import { CardSchema, LANES, TestPlanSchema, type Lane, type Reaction } from "@/lib/types";
import type { ScoutLead } from "./schemas";
import type { OpportunityBrief } from "./store";

export type StoredBrief = {
  id: string;
  lane: Lane;
  candidate: ScoutLead;
  verified_at: string;
};
export type Attempt = { lane: Lane; reason: string; accepted?: string | null };

// If several assignments have missed, rotate the actual decision and what
// changes hands. Keep the member's fit, exclusions and evidence requirements.
const operations = [
  "publish a regularly updated benchmark that buyers use to make a decision",
  "design and run a competition or selection process with entry fees",
  "schedule and fill scarce appointment capacity for a buyer",
  "produce repeatable content sold with reproduction rights",
  "administer a paid membership benefit or group purchasing program",
  "fill paid placements for sponsors by developing an audience",
  "resell or license access to a specialized digital resource",
  "reconcile recurring transactions and resolve exceptions directly",
  "organize and manage a recurring event with admission revenue",
  "deliver a specific submission tied to an application deadline",
  "interview customers and turn recordings into reusable sales material",
  "operate a recurring outsourced customer support function",
  "set rates and allocate inventory for another operator",
  "clear rights or obtain permissions to complete a transaction",
  "maintain a curated searchable catalog with paid listings",
  "process recurring requests for buyers under a per-unit contract",
  "negotiate and manage ongoing distribution rights for a producer",
  "assemble a recurring digest of leads filtered by a purchasing trigger",
  "produce a self-service calculator or planning resource sold per user",
];
export function operationPair(day: string, turn: number) {
  const offset = (Math.floor(Date.parse(day) / 86400000) * 7 + (turn - 1) * 2) % operations.length;
  return [operations[offset], operations[(offset + 1) % operations.length]];
}
export function recoveryAssignment(day: string, turn: number, prior: Attempt[]) {
  const completed = prior.filter((a) => a.accepted != null).slice(0, 4);
  if (completed.length < 2 || completed.filter((a) => Number(a.accepted) > 0).length >= 2) return "";
  const pair = operationPair(day, turn);
  return [
    "Try different buyers and work where YOU operate or produce the result. Reuse a strength in a fresh activity. These search directions are optional.",
    "Use these separate operations as search directions, one per query, selecting a buyer compatible with this lane. If one cannot fit, substitute another operating role. " +
      pair.join(" / "),
    "Choose real offers to identifiable organizations. Public rates and directories help but are optional. Show what gets made, allocated or delivered and who pays. No unsupported demand or referral assumptions.",
  ].join("\n");
}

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

// Compare the work and purchase across categories. A different industry
// can still leave the member doing the same thing all week.
export type DailyWork = { lane: Lane; work?: string; purchase?: string; payment?: string };

function activity(row: DailyWork) {
  const purchase = row.purchase ?? "";
  const payment = row.payment ?? "";
  const formats: [string, RegExp][] = [
    ["assessment", /\b(audit|review|assessment|diagnostic|analysis|report)s?\b/i],
    ["instruction", /\b(training|workshop|course|lesson|coaching|class|seminar)s?\b/i],
    ["access", /\b(subscription|license|membership)s?\b/i],
    ["listing", /\b(director(?:y|ies)|listings?)\b/i],
    ["introduction", /\b(introduction|referral|placement)s?\b/i],
  ];
  const format = formats.find(([, pattern]) => pattern.test(purchase))?.[0];
  const billing = /\b(month|monthly|annual|annually|subscription|retainer|recurring)\b/i.test(payment)
    ? "recurring"
    : /\b(commission|share|contingent|performance|success)\b/i.test(payment)
      ? "contingent"
      : /\b(fixed|flat|project|milestone)\b/i.test(payment)
        ? "project"
        : null;
  return { lane: row.lane, work: terms(row.work ?? ""), purchase: terms(purchase), format, billing };
}

function similarWork(a: ReturnType<typeof activity>, b: ReturnType<typeof activity>) {
  // Cap the penalty so format alone cannot outweigh strong evidence or
  // a clear preference. Generic wording is common in the short fields.
  return Math.min(
    0.3,
    0.45 * overlap(a.work, b.work) +
      0.3 * overlap(a.purchase, b.purchase) +
      (a.format && a.format === b.format ? 0.12 : 0) +
      (a.billing && a.billing === b.billing ? 0.04 : 0),
  );
}

export function rankBriefs(
  rows: StoredBrief[],
  history: OpportunityBrief[],
  reactions: Reaction[],
  published: DailyWork[] = [],
) {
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
    // A buyer selecting or seeking outside help is stronger evidence
    // than an advertised service. A listing alone never proves a sale.
    if (lead.market_kind === "award") relevance += 0.44;
    if (lead.market_kind === "request") relevance += 0.3;
    // Better evidence breaks near ties. A missing directory or a provider
    // who quotes privately can never disqualify a workable test.
    if (lead.first_buyer) relevance += 0.12;
    if (lead.price_check === "matched") relevance += 0.2;
    const job = activity({
      lane: row.lane,
      work: lead.you_would,
      purchase: lead.client_pays_for,
      payment: lead.you_get_paid,
    });
    return { row, relevance, job };
  });
  // Match the two passes of the publication transaction. Prefer a different
  // job and way to earn beside the earlier picks. No candidate is removed.
  const picked = published.map(activity);
  const order: string[] = [];
  weights.sort((a, b) => b.relevance - a.relevance || a.row.verified_at.localeCompare(b.row.verified_at));
  while (picked.length < 3 && weights.length) {
    const missing = weights.filter((candidate) => !picked.some((p) => p.lane === candidate.row.lane));
    const choices = missing.length ? missing : weights;
    const adjusted = (item: (typeof weights)[number]) =>
      item.relevance - picked.reduce((sum, p) => sum + similarWork(p, item.job), 0);
    const best = choices.reduce((a, b) => (adjusted(b) > adjusted(a) ? b : a));
    order.push(best.row.id);
    picked.push(best.job);
    weights.splice(weights.indexOf(best), 1);
  }
  return [...order, ...weights.map((item) => item.row.id)];
}

// Refill thin lanes first. A lane with repeated misses cannot monopolize
// the allowance. The assignment is a starting point, not a quota.
export function nextSupplyLane(rows: StoredBrief[], attempts: Attempt[], delivered: Lane[], day: string) {
  const start = Math.floor(Date.parse(day) / 86400000) % LANES.length;
  const order = [...LANES.slice(start), ...LANES.slice(0, start)];
  const need = (lane: Lane) => {
    const inStock = rows.filter((r) => r.lane === lane).length;
    const turns = attempts.filter((t) => t.lane === lane).length;
    return (
      inStock + (delivered.includes(lane) ? 1 : 0) + turns * 0.55 + (attempts[0]?.lane === lane ? 0.7 : 0)
    );
  };
  return order.sort((a, b) => need(a) - need(b))[0];
}

export function briefCard(candidate: ScoutLead) {
  const { lead } = candidate;
  const plan = TestPlanSchema.safeParse(lead.test_plan);
  const b = lead.first_buyer ?? (plan.success ? plan.data : undefined);
  if (
    !b ||
    !b.role ||
    !b.trigger ||
    !b.test ||
    !b.signal ||
    !b.route ||
    (lead.first_buyer && (!lead.first_buyer.source?.title || !isSourceUrl(lead.first_buyer.source.url))) ||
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
      access: lead.first_buyer
        ? { state: "partly_backed", note: "Public route found. Willingness to pay is untested." }
        : { state: "open", note: "The route to buyers and willingness to pay still need testing." },
      money: { state: "open", note: lead.unknown },
      check_first: lead.first_buyer ? "money" : "access",
    },
  });
}
