import "server-only";
import { config } from "@/lib/config";
import { getSettings, monthCostUsd, type listResearchBuilds } from "@/lib/db";
import { engineBudget, type EngineBudget } from "@/lib/engine";
import { db, must } from "@/lib/supabase";
import {
  CommercialCheckSchema,
  LANES,
  LeadSchema,
  ROUTES,
  type Lane,
  type Question,
  type Route,
  type Stage,
  type Status,
  type UsageRow,
} from "@/lib/types";

/** Reads and sums that only the Engine screen needs. Columns from sql/001_nm_schema.sql. */

export type EngineOpportunity = {
  id: string;
  title: string;
  mechanism: string;
  industry: string;
  new_mechanism: boolean;
  origin: "engine" | "member";
  /** Where the lead comes from. Null until the engine places it. */
  lane: Lane | null;
  status: Status;
  stage: Stage;
  check_finished: boolean;
  check_started: boolean;
  saved: boolean;
  ready_at: string | null;
  working_since: string | null;
  rejected_reason: string | null;
  created_at: string;
};

export async function listEngineOpportunities(): Promise<EngineOpportunity[]> {
  const rows = must(
    await db()
      .from("nm_opportunities")
      .select(
        "id, title, mechanism, industry, new_mechanism, origin, status, stage, lead, commercial_check, ready_at, kept_at, working_since, rejected_reason, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(2000),
    "list opportunities for the engine view",
  );
  return (rows ?? []).map((row) => ({
    id: row.id,
    title: row.title ?? "",
    mechanism: (row.mechanism ?? "").trim(),
    industry: (row.industry ?? "").trim(),
    new_mechanism: Boolean(row.new_mechanism),
    origin: row.origin === "member" ? "member" : "engine",
    lane: LeadSchema.parse(row.lead ?? {}).lane,
    status: row.status as Status,
    stage: row.stage as Stage,
    saved: Boolean(row.kept_at),
    check_started: Boolean(CommercialCheckSchema.parse(row.commercial_check ?? {}).started_at),
    check_finished: Boolean(CommercialCheckSchema.parse(row.commercial_check ?? {}).finished_at),
    ready_at: row.ready_at ?? null,
    working_since: row.working_since ?? null,
    rejected_reason: row.rejected_reason ?? null,
    created_at: row.created_at,
  }));
}

/** What the engine writes first in rejected_reason when a lead breaks one of the member's rules. */
const BROKEN_RULE_PREFIX = "Breaks a deal-breaker";

export type DroppedByRule = { id: string; title: string; reason: string; created_at: string };

/** Leads the engine dropped because they break a deal-breaker, newest first. */
export async function listDroppedByRules(
  limit = 20,
): Promise<{ rows: DroppedByRule[]; total: number }> {
  const result = await db()
    .from("nm_opportunities")
    .select("id, title, rejected_reason, created_at", { count: "exact" })
    .eq("status", "rejected")
    .ilike("rejected_reason", `${BROKEN_RULE_PREFIX}%`)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (result.error) throw new Error(`list dropped by rules: ${result.error.message}`);
  const rows = (result.data ?? []).map((row) => ({
    id: row.id,
    title: row.title ?? "",
    reason: row.rejected_reason ?? "",
    created_at: row.created_at,
  }));
  return { rows, total: result.count ?? rows.length };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The moment `days` days ago, as an ISO date. */
export function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

/** Questions the stop rule moved to another route since a date, answered or not. */
export async function countMovedOffWeb(sinceIso: string): Promise<number> {
  const result = await db()
    .from("nm_questions")
    .select("id", { count: "exact", head: true })
    .not("moved_note", "is", null)
    .gte("last_searched_at", sinceIso);
  if (result.error) throw new Error(`count moved questions: ${result.error.message}`);
  return result.count ?? 0;
}

/** The month's spending. Falls back to the usage table when the engine cannot say. */
export async function readBudget(): Promise<EngineBudget> {
  try {
    const budget = await engineBudget();
    if (budget.cap > 0) return budget;
  } catch (error) {
    console.error("engine budget failed", error instanceof Error ? error.message : error);
  }
  const [spent, settings] = await Promise.all([monthCostUsd(), getSettings()]);
  const cap = config.monthlyCapUsd;
  return { spent, cap, left: Math.max(0, cap - spent), paused: settings.engine_paused };
}

// ---------- sums ----------

export type Funnel = {
  leads: number;
  dossiers: number;
  worked: number;
  checks: number;
  market: number;
  paid: number;
};

export function funnelOf(opportunities: EngineOpportunity[]): Funnel {
  const shown = opportunities.filter((o) => o.status !== "rejected");
  return {
    leads: shown.length,
    dossiers: shown.filter((o) => o.ready_at && o.stage !== "lead").length,
    worked: shown.filter((o) => o.working_since).length,
    checks: shown.filter((o) => o.check_finished).length,
    market: shown.filter((o) => o.stage === "in_market" || o.stage === "paid").length,
    paid: shown.filter((o) => o.stage === "paid").length,
  };
}

export type LaneCounts = Record<Lane, number> & { unplaced: number };

/** How many live opportunities each lane has. Rejected ones do not count. */
export function lanesOf(opportunities: EngineOpportunity[]): LaneCounts {
  const counts = { ...Object.fromEntries(LANES.map((l) => [l, 0])), unplaced: 0 } as LaneCounts;
  for (const o of opportunities) {
    if (o.status === "rejected") continue;
    if (o.lane) counts[o.lane] += 1;
    else counts.unplaced += 1;
  }
  return counts;
}

export type MechanismRow = {
  name: string;
  found_by_engine: boolean;
  industries: number;
  models: number;
  dossiers: number;
  worked: number;
};

export function mechanismsOf(opportunities: EngineOpportunity[]): MechanismRow[] {
  const groups = new Map<string, EngineOpportunity[]>();
  for (const o of opportunities) {
    if (o.status === "rejected") continue;
    const key = o.mechanism || "";
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  return [...groups.entries()]
    .map(([name, rows]) => ({
      name,
      found_by_engine: rows.some((r) => r.new_mechanism),
      industries: new Set(rows.map((r) => r.industry.toLowerCase()).filter(Boolean)).size,
      models: rows.length,
      dossiers: rows.filter((r) => r.ready_at).length,
      worked: rows.filter((r) => r.working_since).length,
    }))
    .sort((a, b) => {
      // Leads that have no mechanism yet go last.
      if (!a.name !== !b.name) return a.name ? -1 : 1;
      return b.models - a.models || a.name.localeCompare(b.name);
    });
}

export function questionsByRoute(
  questions: Question[],
  opportunities: EngineOpportunity[],
): Record<Route, number> {
  // Only questions of opportunities that are still being pursued.
  const live = new Set(
    opportunities
      .filter((o) => o.status === "researching" || o.status === "ready" || o.status === "working")
      .map((o) => o.id),
  );
  const counts = Object.fromEntries(ROUTES.map((r) => [r, 0])) as Record<Route, number>;
  for (const q of questions) {
    if (live.has(q.opportunity_id) && q.route in counts) counts[q.route] += 1;
  }
  return counts;
}

export type RunRow = {
  /** UTC date of the night, YYYY-MM-DD. */
  night: string;
  searches: number;
  leads: number | null;
  published: number | null;
  cost: number;
};

export function lastRuns(
  usage: UsageRow[],
  builds: Awaited<ReturnType<typeof listResearchBuilds>> | null,
  limit = 5,
): RunRow[] {
  const nights = new Map<string, RunRow>();
  for (const row of usage) {
    const night = row.night ?? row.created_at.slice(0, 10);
    const run = nights.get(night) ?? { night, searches: 0, leads: null, published: null, cost: 0 };
    run.searches += row.searches;
    run.cost += row.cost_usd;
    nights.set(night, run);
  }
  // A successful API call can still rule out the lead. Count a publication
  // only once, when the worker confirms it wrote the card.
  for (const build of builds ?? []) {
    if ("publishedFromReserve" in build && !nights.has(build.night)) nights.set(build.night,
      {night:build.night,searches:0,leads:null,published:null,cost:0});
  }
  if (builds) for (const run of nights.values()) {
    const rows = builds.filter(b => b.night === run.night);
    run.leads = new Set(rows.map(b => b.opportunity_id)).size;
    run.published = new Set(rows.filter(b => b.outcome === "ready").map(b => b.opportunity_id)).size;
  }
  return [...nights.values()].sort((a, b) => b.night.localeCompare(a.night)).slice(0, limit);
}

/** "2026-12-09" → "Dec 9", without shifting the day by time zone. */
export function nightLabel(night: string): string {
  const date = new Date(`${night}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return night;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}


/** The current day can still recover. Compare completed delivery days only,
 * with an independent count of automatic cards that actually became visible. */
export function deliveryStats(
  history: NonNullable<Awaited<ReturnType<typeof import("@/lib/db").deliveryWindow>>>,
  opportunities: EngineOpportunity[],
  today = new Date().toISOString().slice(0, 10),
) {
  const closed = history.days.filter(d => d.day < today && d.state !== "scheduled");
  const dates = new Set(closed.map(d => d.day));
  const byId = new Map(opportunities.map(o => [o.id,o]));
  const published = new Set<string>();
  const counts = new Map<string,number>();
  let saved = 0;
  let tested = 0;
  let duplicates = 0;
  for (const receipt of history.publications) {
    if (!dates.has(receipt.published_on)) continue;
    const item = byId.get(receipt.opportunity_id);
    if (!item || item.origin !== "engine" || !item.ready_at?.startsWith(receipt.published_on)) continue;
    if (published.has(item.id)) { duplicates++; continue; }
    published.add(item.id);
    counts.set(receipt.published_on,(counts.get(receipt.published_on) ?? 0) + 1);
    if (item.saved) saved++;
    if (item.check_started) tested++;
  }
  const spend = history.costs.filter(j=>dates.has(j.night))
    .flatMap(j=>j.nm_usage).reduce((n,u)=>n+Number(u.cost_usd),0);
  return {
    days: closed.length,
    full: closed.filter(d=>(counts.get(d.day) ?? 0) >= d.target).length,
    zero: closed.filter(d=>!d.delivered).length,
    other: closed.reduce((n,d)=>n+Math.max(0,d.delivered-(counts.get(d.day) ?? 0)),0),
    automatic: published.size, saved, tested, duplicates, spend,
    perIdea: published.size ? spend/published.size : null,
  };
}
