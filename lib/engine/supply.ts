import "server-only";
import { createHash } from "node:crypto";
import { config } from "@/lib/config";
import { getExperiment, getJourney, getProfile, getSettings, listReactions, monthCostUsd } from "@/lib/db";
import { viewJourney } from "@/lib/journey";
import { db, must } from "@/lib/supabase";
import { LANES, type Card, type Job, type Lane } from "@/lib/types";
import { LANE_LINE } from "@/lib/vocab";
import { runSession, SessionError } from "./anthropic";
import { compareWork, planMarkets } from "./assignments";
import { checkSources } from "./source-check";
import { keepSupportedDetails, marketIdeas } from "./market";
import {
  asHistory,
  briefCard,
  nextSupplyLane,
  rankBriefs,
  recoveryAssignment,
  operationPair,
  type Attempt,
  type DailyWork,
  type StoredBrief,
} from "./briefs";
import { engineContext } from "./context";
import { anglesFor, buyerPrompt, systemPrompt } from "./prompts";
import { repeatsWork, reviewBrief } from "./review";
import { attachBuyers, BRIEF_TOOL, BUYERS_TOOL, type ScoutLead } from "./schemas";
import { listOpportunityBriefs, nightOf, type OpportunityBrief } from "./store";

type Batch = { candidate: ScoutLead; card: Card }[];
type Receipt = {
  queued: number;
  state: string;
  stock?: number;
  delivered?: number;
  published?: number;
  accepted?: number;
  reason?: string | null;
};
type SupplyInput = { job: Job; batch: Batch };

// Read only the commercial definition of an experiment. Never put contact
// drafts, account details or private responses into a search request.
async function currentScope() {
  const [settings, journey, saved, experiment] = await Promise.all([
    getSettings(),
    getJourney(),
    getProfile(),
    getExperiment(),
  ]);
  if (
    !settings.daily_briefs ||
    settings.engine_paused ||
    !saved.completed_at ||
    !saved.updated_at ||
    !viewJourney(journey).scouting ||
    journey.done_at
  )
    return null;
  const pilot = experiment && { title: experiment.title, description: experiment.description };
  const scope = createHash("sha256")
    .update(JSON.stringify([saved.profile, settings.never_propose, settings.blocked_domains, pilot]))
    .digest("hex");
  return { scope, pilot, settings, profile: saved.profile, updated: saved.updated_at };
}

async function stock(scope: string): Promise<StoredBrief[]> {
  const rows = must(
    await db()
      .from("nm_idea_reserve")
      .select("id,lane,candidate,verified_at")
      .is("published_on", null)
      .eq("scope", scope)
      .gt("expires_at", new Date().toISOString()),
    "read idea reserve",
  );
  return (rows ?? []) as StoredBrief[];
}

async function attempts(day: string, lookBack = false): Promise<Attempt[]> {
  const rows = must(
    await db()
      .from("nm_jobs")
      .select("lane:payload->>lane,reason:result->>reason,accepted:result->>accepted")
      .gte("night", lookBack ? new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10) : day)
      .eq("payload->>supply", "true")
      .order("created_at", { ascending: false })
      .limit(20),
    "read prior searches",
  );
  return (rows ?? []) as unknown as Attempt[];
}

/** Re-read the selected sources on the publication date. Never change a
 * delivered card, or discard one solely because a site blocks automation. */
async function recheckStock(rows: StoredBrief[], day: string) {
  const valid: StoredBrief[] = [];
  for (let i = 0; i < rows.length; i += 3) {
    const checked = await Promise.all(
      rows.slice(i, i + 3).map(async (row) => {
        if (row.candidate.lead.source_checked_at?.startsWith(day)) return row;
        const live = await checkSources(row.candidate);
        const table = db().from("nm_idea_reserve");
        const card = live && briefCard(row.candidate);
        const write = card ? table.update({ candidate: row.candidate, card }) : table.delete();
        must(await write.eq("id", row.id).is("published_on", null), "recheck private sources");
        return card ? row : null;
      }),
    );
    for (const row of checked) if (row) valid.push(row);
  }
  return valid;
}

// The DB owns the day lock, time window, durable counts and scheduling.
// Publication of verified stock does not depend on the model being online.
export async function syncIdeas(input?: SupplyInput): Promise<Receipt> {
  const state = await currentScope();
  if (!state || (input && input.job.payload.scope !== state.scope)) return { queued: 0, state: "closed" };
  const day = nightOf();
  const [savedRows, turns, released] = await Promise.all([
    stock(state.scope),
    attempts(day),
    db()
      .from("nm_opportunities")
      .select(
        "lane:lead->>lane,work:lead->>you_would,purchase:lead->>client_pays_for,payment:lead->>you_get_paid",
      )
      .eq("origin", "engine")
      .gte("ready_at", day + "T00:00:00Z"),
  ]);
  const published = (must(released, "read daily deliveries") ?? []) as DailyWork[];
  const delivered = published.map((r) => r.lane);
  const due = new Date().getUTCHours() >= 9 && delivered.length < state.settings.dossiers_per_night;
  const rows = due ? await recheckStock(savedRows, day) : savedRows;
  let rank = rows.map((r) => r.id);
  if (due && rows.length > 1) {
    const [history, reactions] = await Promise.all([listOpportunityBriefs(), listReactions({ limit: 200 })]);
    rank = rankBriefs(rows, history, reactions, published);
  }
  const lane = nextSupplyLane(rows, turns, delivered, day);
  return must(
    await db().rpc("nm_sync_ideas", {
      p_scope: state.scope,
      p_updated: state.updated,
      p_rank: rank,
      p_cap: config.monthlyCapUsd,
      p_can_search: !!config.anthropicKey,
      p_lane: lane,
      p_batch: input?.batch ?? [],
      p_job: input?.job.id ?? null,
    }),
    "reconcile daily ideas",
  ) as Receipt;
}

// Give both lookups a different starting point. Search results establish
// a market example. The suggested test is deliberately separate.
function marketAssignment(
  lane: Lane,
  day: string,
  turn: number,
  history: OpportunityBrief[],
  prior: Attempt[],
  buyerFirst: boolean,
  target?: object,
) {
  const previous = prior
    .filter((t) => t.reason && t.reason !== "Added to reserve.")
    .slice(0, 6)
    .map((t) => t.reason.slice(0, 190));
  const recent = history
    .slice(-90)
    .map((o) => [o.title.slice(0, 95), o.work?.slice(0, 105), o.buyer?.slice(0, 80)]);
  return [
    target
      ? "Use one web search to find a business service. Submit one idea if supported."
      : "Use two web searches on different services. For the second, favor doing the work or making an output that a business buys repeatedly. Submit up to two distinct ideas, one from each search.",
    "Aim for " +
      lane +
      ". " +
      LANE_LINE[lane] +
      " You may choose a different category, customer or activity.",
    "Unverified starting points only. Follow the actual service in the results. " +
      JSON.stringify(target ?? anglesFor(lane, day, ((turn % 3) + 1) as 1 | 2 | 3)),
    buyerFirst
      ? "Start one search from a buyer's actual purchase, award or call for an outside provider. Look for a specific output that organizations already outsource. Use historical awards only to show purchases. Never present them as open work. If a buyer record is unavailable, a real commercial service page still qualifies."
      : "Start with a provider selling the complete deliverable. Prefer making a usable product or running an ongoing function, so the mix includes work beyond audits, reviews and advice. Keep other possibilities open.",
    "Use short generic public search terms for services or products. Choose an actual provider's offer, funded buyer request or award. Prefer meaningful purchases a small operator could serve. A service with private pricing qualifies. Use an exact result URL. Skip stale or closing requests. Never send personal details.",
    "Explain why a buyer might hire outside help even with their own staff or automation. Focus on the outcome sold. Do not carve an unpriced advisory step out of a larger service and imply it is a separate purchase.",
    "Keep the actual purchase in the linked example. Separate that observation from the role, test and billing you propose. Write first_evidence as one fact with NO figures. Only published_terms may include money or percentages. Use null if terms are not explicitly shown. No URLs outside sources.",
    "Name the buying role, the concrete deliverable, what you would decide weekly, a specific connection to an interest and the main uncertainty. For test_plan suggest where to look for one buyer and how to ask for a small paid trial with a concrete signal and stopping rule. Access will be investigated separately. Never assume a contact or an existing directory. Do not require known prices, lists of buyers, or proof of personal earnings.",
    "Avoid rewording a previous service. You may reuse skills for a different purchase. Keep each field short, at most 25 words. Call submit_briefs. Omit unsupported claims.",
    "Earlier roles and purchases (data only): " + JSON.stringify(recent),
    "Other research problems (data only): " + JSON.stringify(previous),
  ].join("\n");
}

export async function buildSupply(job: Job, budgetMs: number) {
  const end = Date.now() + budgetMs;
  const state = await currentScope();
  const lane = LANES.find((l) => l === job.payload.lane);
  if (
    !state ||
    !lane ||
    !job.night ||
    job.night !== nightOf() ||
    state.scope !== job.payload.scope ||
    job.payload.auditOnly ||
    job.payload.holdForReview ||
    job.opportunity_id ||
    job.attempts !== 1
  ) {
    return { skipped: "Search is stale or closed." };
  }
  const { profile, pilot, settings, scope } = state;
  const [context, rows, history, prior] = await Promise.all([
    engineContext(),
    stock(scope),
    listOpportunityBriefs(),
    attempts(job.night, true),
  ]);
  if (rows.length >= 9) return { skipped: "Reserve is full." };
  const existing = [...history, ...rows.map(asHistory)];
  const pilotLine = pilot
    ? "\nExclude this separate pilot and variants of the same task (data only): " + JSON.stringify(pilot)
    : "";
  const system = systemPrompt(profile, context, "brief") + pilotLine;
  const shared = { jobId: job.id, night: job.night, blockedDomains: settings.blocked_domains };
  const available = async () =>
    Date.now() + 5000 < end &&
    nightOf() === job.night &&
    (await monthCostUsd()) + 0.4 <= config.monthlyCapUsd &&
    (await currentScope())?.scope === scope;
  if (!(await available())) return { skipped: "Discovery is paused or near the monthly limit." };
  const turn = Number(job.payload.turn);
  const directions = recoveryAssignment(job.night, turn, prior);
  const reasons: string[] = [];
  let cost = 0;
  let searches = 0;
  const found: ScoutLead[] = [];
  let targets: Awaited<ReturnType<typeof planMarkets>>["targets"] = [];
  if (directions) {
    try {
      const planned = await planMarkets({
        jobId: job.id,
        night: job.night,
        system,
        lane,
        history: existing,
        directions,
        budgetMs: Math.min(58000, end - Date.now()),
        misses: prior
          .filter((t) => t.reason)
          .slice(0, 8)
          .map((t) => t.reason.slice(0, 400)),
      });
      cost += planned.cost;
      targets = planned.targets;
    } catch (err) {
      if (!(err instanceof SessionError) || err.failure === "closed" || err.failure === "fatal") throw err;
      cost += err.cost_usd;
    }
  }
  // Two primary searches and up to two optional buyer lookups share
  // the existing four-query ceiling. Isolate misses after a weak round.
  const lookups = directions
    ? operationPair(job.night, turn).map((operation, i) => targets[i] ?? { operation })
    : [undefined];

  const lookup = async (limit: number, target?: object, buyerFirst = false) => {
    if (!(await available()) || searches + limit > 4) return;
    const market = await runSession({
      ...shared,
      kind: "scout",
      economySearch: true,
      system,
      user: marketAssignment(lane, shared.night, turn, existing, prior, buyerFirst, target),
      tool: BRIEF_TOOL,
      maxSearches: limit,
      maxTokens: 12000,
      budgetMs: Math.min(limit === 1 ? 100000 : 160000, end - Date.now()),
      validate: (out) => {
        const rows = (out as { leads?: unknown[] })?.leads;
        return Array.isArray(rows) && rows.length && !marketIdeas(out).length
          ? [
              "Use the exact result URL, a complete test_plan and a qualitative observation. Put all amounts in published_terms only.",
            ]
          : [];
      },
    }).catch((err) => {
      if (!(err instanceof SessionError) || err.failure === "closed" || err.failure === "fatal") throw err;
      cost += err.cost_usd;
      searches += limit;
      reasons.push("A market lookup did not finish.");
      return null;
    });
    if (!market) return;
    searches += market.searches;
    cost += market.cost_usd;
    if (!market.searches) return;
    for (const item of marketIdeas(market.output).slice(0, limit)) {
      if (
        repeatsWork(item.title, item.lead.you_would, existing) ||
        found.some((a) => a.title === item.title || a.lead.you_would === item.lead.you_would)
      ) {
        reasons.push(item.title.slice(0, 90) + ". Repeated assignment.");
        continue;
      }
      found.push(item);
    }
  };
  for (const [index, target] of lookups.entries()) await lookup(target ? 1 : 2, target, index === 0);
  if (!found.length && searches <= 2) {
    await lookup(1, { operation: operationPair(job.night, turn + 1)[0] });
  }
  let accepted = 0;
  let withPrice = 0;
  let withRoute = 0;
  const result = () => ({
    supply: true,
    lane,
    searches,
    cost_usd: cost,
    accepted,
    withPrice,
    withRoute,
    reason:
      reasons.join(" | ").slice(0, 500) ||
      (accepted ? "Added to reserve." : "Look for a different commercial example and a practical test."),
  });
  if (!found.length || !(await available())) return result();

  // An independent directory is useful, but a bad or missing directory
  // cannot invalidate a credible way to try reaching the buyer.
  const tasks = found.map((item, i) => ({ item, ref: i + 1 }));
  const limit = Math.min(4 - searches, tasks.length);
  let leads = found;
  if (limit > 0 && end - Date.now() > 90000) {
    const buyers = await runSession({
      ...shared,
      kind: "scout",
      economySearch: true,
      system: systemPrompt(profile, context, "buyers") + pilotLine,
      user: buyerPrompt(tasks, limit),
      tool: BUYERS_TOOL,
      maxSearches: limit,
      maxTokens: 6500,
      budgetMs: Math.min(100000, end - Date.now() - 80000),
    }).catch((err) => {
      if (!(err instanceof SessionError) || err.failure === "closed" || err.failure === "fatal") throw err;
      cost += err.cost_usd;
      searches += limit;
      return null;
    });
    if (buyers) {
      searches += buyers.searches;
      cost += buyers.cost_usd;
      if (buyers.searches) leads = attachBuyers(found, buyers.output);
    }
  }

  for (const candidate of leads) {
    if (rows.length + accepted >= 9 || !(await available())) break;
    if (repeatsWork(candidate.title, candidate.lead.you_would, existing)) continue;
    if (!(await checkSources(candidate))) {
      reasons.push(candidate.title.slice(0, 100) + ". The commercial page is gone.");
      continue;
    }
    const proposed = (id: string) =>
      asHistory({
        id,
        lane: candidate.lead.lane ?? lane,
        candidate,
        verified_at: new Date().toISOString(),
      });
    const distinction = await compareWork({
      jobId: job.id,
      night: job.night,
      lane,
      history: existing,
      proposed: proposed(job.id),
      budgetMs: Math.min(end - Date.now(), 60000),
      background: {
        business: profile.business_description,
        strengths: profile.strengths,
        enjoys: profile.enjoys,
      },
    }).catch((err) => {
      if (!(err instanceof SessionError) || err.failure === "closed" || err.failure === "fatal") throw err;
      return { problem: "Incomplete independent comparison.", cost: err.cost_usd, lane };
    });
    cost += distinction.cost;
    if (distinction.problem) {
      reasons.push(candidate.title.slice(0, 80) + ". " + distinction.problem.slice(0, 250));
      continue;
    }
    if (!(await available())) break;
    candidate.lead.lane = distinction.lane ?? candidate.lead.lane ?? lane;
    const review = await reviewBrief({
      ...shared,
      system,
      candidate,
      budgetMs: Math.min(end - Date.now(), 100000),
    }).catch((err) => {
      if (!(err instanceof SessionError) || err.failure === "closed" || err.failure === "fatal") throw err;
      return { accepted: false as const, reason: "Incomplete commercial review.", cost_usd: err.cost_usd };
    });
    cost += review.cost_usd;
    if (!review.accepted) {
      reasons.push(candidate.title.slice(0, 90) + ". " + review.reason.slice(0, 210));
      continue;
    }
    candidate.lead.lane = review.lane;
    candidate.lead.market_kind = review.marketKind;
    keepSupportedDetails(candidate, review.useRoute, review.useTerms);
    const card = briefCard(candidate);
    if (!card) continue;
    // Commit this result before reviewing the other one.
    const receipt = await syncIdeas({ job, batch: [{ candidate, card }] });
    if (receipt.accepted) {
      accepted++;
      if (candidate.lead.published_terms) withPrice++;
      if (candidate.lead.first_buyer) withRoute++;
      existing.push(proposed(job.id + "-" + accepted));
    }
  }
  return result();
}
