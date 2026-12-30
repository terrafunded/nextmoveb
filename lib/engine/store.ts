import "server-only";
import { db, must } from "@/lib/supabase";
import { LANES, type Job, type JobKind, type Lane, type Status } from "@/lib/types";
import type { ScoutSlot } from "./queue";
import { parsePossibilities } from "./selection";

/**
 * Queries only the engine needs. Column names come from the files in sql/.
 */

/** The "night" a piece of work belongs to: the UTC date, YYYY-MM-DD. */
export function nightOf(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export type ActiveJob = {
  id: string;
  kind: JobKind;
  opportunity_id: string | null;
  question_id: string | null;
  payload: Record<string, unknown>;
  status: "queued" | "running";
};

/** Jobs that are waiting or running right now. */
export async function listActiveJobs(): Promise<ActiveJob[]> {
  const rows = must(
    await db()
      .from("nm_jobs")
      .select("id, kind, opportunity_id, question_id, payload, status")
      .in("status", ["queued", "running"])
      .limit(500),
    "list active jobs",
  );
  return (rows ?? []) as unknown as ActiveJob[];
}

/** Two workers can pass the idle check together. After claiming, yield to
 * any other running scout so reviewers never approve against parallel drafts. */
export async function deferOverlappingScout(job: Job): Promise<boolean> {
  const jobs = await listActiveJobs();
  if (!jobs.some(j => j.id !== job.id && j.kind === "scout" && j.status === "running")) return false;
  must(
    await db().from("nm_jobs").update({
      status: "queued", started_at: null, attempts: Math.max(0, job.attempts - 1),
      run_after: new Date(Date.now() + 15_000).toISOString(),
    }).eq("id", job.id).eq("status", "running"),
    "defer simultaneous scout",
  );
  return true;
}

export type RoundJob = Pick<Job, "id" | "kind" | "payload" | "opportunity_id" | "status" | "result" | "attempts">;

/** The worker replaces result on completion. Keep the shared plan on the
 * owning scout, guarded against writes from a previous claim. */
export async function saveDiscovery(job: Job, discovery: unknown): Promise<void> {
  const row = must(
    await db().from("nm_jobs").update({ payload: { ...job.payload, discovery } })
      .eq("id", job.id).eq("kind", "scout").eq("status", "running").eq("attempts", job.attempts)
      .select("id").maybeSingle(),
    "save discovery",
  );
  if (!row) throw new Error("The scout no longer owns this search.");
}

/** Include closed jobs so a second planner cannot buy a second batch on the same UTC date. */
export async function listRoundJobs(night: string, auditOnly = false, auditRevision?: string): Promise<RoundJob[]> {
  const rows = must(
    await db().from("nm_jobs").select("id, kind, payload, opportunity_id, status, result, attempts")
      .in("kind", ["scout", "dossier"]).eq("night", night).limit(500),
    "list research round",
  );
  return ((rows ?? []) as unknown as RoundJob[]).filter(j => !j.payload.supply && !j.payload.expand && (j.payload.auditOnly === true) === auditOnly
    && (!auditOnly || j.payload.auditRevision === auditRevision));
}

/** Rotation hints for discovery only. A plan can contain unsearched options,
 * so these titles are neither search failures nor feedback from the member. */
export async function listRecentDiscoveryTitles(night: string, slot: ScoutSlot): Promise<string[]> {
  const since = nightOf(new Date(Date.parse(night) - 3 * 86_400_000));
  const query = db().from("nm_jobs").select("possibilities:payload->discovery->possibilities")
    .eq("kind", "scout").eq("status", "done").gte("night", since).lt("night", night)
    .eq("payload->discovery->>version", "1").in("payload->discovery->>status", ["ready", "partial"]);

  // Production, held previews and each audit revision own separate plans.
  if (slot.holdForReview || slot.auditOnly) query.eq("payload->>holdForReview", "true");
  else query.is("payload->>holdForReview", null);
  if (slot.auditOnly) query.eq("payload->>auditOnly", "true");
  else query.is("payload->>auditOnly", null);
  if (slot.auditOnly && slot.auditRevision) query.eq("payload->>auditRevision", slot.auditRevision);
  else query.is("payload->>auditRevision", null);

  // At most three plans of 24 validated titles. Share no other fields.
  const plans = must(await query.order("night", { ascending: false }).limit(3), "recent discovery titles");
  const titles = new Map<string, string>();
  for (const plan of plans ?? []) {
    for (const item of parsePossibilities(plan)) {
      const title = item.title.replace(/\s+/g, " ");
      const key = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (!title.includes("@") && !titles.has(key)) titles.set(key, title);
    }
  }
  return [...titles.values()];
}

// These are search dead ends, never preferences or member decisions. A short
// window avoids buying the same search again and lets new evidence age in.
export async function listScoutMisses(night: string, auditOnly = false, auditRevision?: string): Promise<string[]> {
  const since = new Date(Date.parse(night) - 13 * 86_400_000).toISOString().slice(0, 10);
  const query = db().from("nm_jobs").select("misses:result->dismissed")
    .eq("kind", "scout").eq("status", "done").gte("night", since).lte("night", night)
    .not("result->dismissed", "is", null);
  if (auditOnly) {
    query.eq("payload->>auditOnly", "true");
    if (auditRevision) query.eq("payload->>auditRevision", auditRevision);
    else query.is("payload->>auditRevision", null);
  } else query.is("payload->>holdForReview", null);
  const rows = must(await query.order("created_at", { ascending: false }).limit(20),
    "recent search misses");
  return ((rows ?? []) as unknown as { misses: unknown }[])
    .flatMap(row => Array.isArray(row.misses) ? row.misses : [])
    .filter((entry): entry is string => typeof entry === "string").slice(0, 12).map(x => x.slice(0, 450));
}

export type FailedBuilds = {
  /** First builds that failed for good. */
  jobs: number;
  /** Of those, the ones that failed after being tried more than once. */
  retried: number;
};

/** How the first build of each dossier has failed so far. */
export async function failedDossierBuilds(opportunityIds: string[]): Promise<Map<string, FailedBuilds>> {
  const failed = new Map<string, FailedBuilds>();
  if (opportunityIds.length === 0) return failed;
  const rows = must(
    await db()
      .from("nm_jobs")
      .select("opportunity_id, payload, attempts")
      .eq("kind", "dossier")
      .eq("status", "failed")
      .in("opportunity_id", opportunityIds)
      .limit(1000),
    "list failed dossier jobs",
  );
  for (const row of rows ?? []) {
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    if (payload.refresh === true || !row.opportunity_id) continue;
    const entry = failed.get(row.opportunity_id) ?? { jobs: 0, retried: 0 };
    entry.jobs += 1;
    if (Number(row.attempts) >= 2) entry.retried += 1;
    failed.set(row.opportunity_id, entry);
  }
  return failed;
}

export type OpportunityBrief = {
  id: string;
  title: string;
  mechanism: string;
  industry: string;
  work?: string;
  payment?: string;
  buyer?: string;
  acquisition?: string;
  growth?: string;
  advantage?: string;
  /** The lane stored with the lead. Null when it was never placed. */
  lane: Lane | null;
  status: Status;
  origin: "engine" | "member";
  /** True when the member said "Keep it". */
  kept: boolean;
  set_aside_reason: string | null;
  rejected_reason: string | null;
  created_at: string;
};

/** Every opportunity the engine has ever brought, so it does not bring one twice. */
export async function listOpportunityBriefs(): Promise<OpportunityBrief[]> {
  const rows = must(
    await db()
      .from("nm_opportunities")
      .select(
        "id, title, mechanism, industry, status, origin, kept_at, set_aside_reason, rejected_reason, created_at, lane:lead->>lane, work:lead->>you_would, payment:lead->>you_get_paid, buyer:lead->>client_pays_for, acquisition:lead->>acquisition, growth:lead->>growth, advantage:lead->>advantage, actual_work:card->>you_would",
      )
      .order("created_at", { ascending: true })
      .limit(1000),
    "list opportunity briefs",
  );
  type Row = Omit<OpportunityBrief, "lane" | "kept"> & { lane: unknown; kept_at: string | null; actual_work?: string };
  return ((rows ?? []) as unknown as Row[]).map(({ kept_at, actual_work, ...row }) => ({
    ...row,
    work: actual_work || row.work || "",
    kept: Boolean(kept_at),
    lane: (LANES as readonly unknown[]).includes(row.lane) ? (row.lane as Lane) : null,
  }));
}

/** What the member wrote under "I know this business". */
export async function listKnowledgeNotes(opportunityId: string): Promise<string[]> {
  const rows = must(
    await db()
      .from("nm_notes")
      .select("body, created_at")
      .eq("opportunity_id", opportunityId)
      .eq("kind", "knowledge")
      .order("created_at", { ascending: true })
      .limit(50),
    "list knowledge notes",
  );
  return (rows ?? []).map((row) => String(row.body ?? "").trim()).filter(Boolean);
}

/** Removes the questions of an opportunity whose first dossier is being rebuilt. */
export async function clearQuestions(opportunityId: string): Promise<void> {
  must(
    await db().from("nm_questions").delete().eq("opportunity_id", opportunityId),
    "clear questions",
  );
}

/** The job the worker would take next, without taking it. */
export async function peekNextJob(): Promise<{ kind: JobKind; payload: Record<string, unknown> } | null> {
  const row = must(
    await db()
      .from("nm_jobs")
      .select("kind, payload")
      .eq("status", "queued")
      .lte("run_after", new Date().toISOString())
      .order("run_after", { ascending: true })
      .limit(1)
      .maybeSingle(),
    "peek next job",
  );
  if (!row) return null;
  return { kind: row.kind as JobKind, payload: (row.payload ?? {}) as Record<string, unknown> };
}

/** Jobs that could run right now. */
export async function countDueJobs(): Promise<number> {
  const result = await db()
    .from("nm_jobs")
    .select("id", { count: "exact", head: true })
    .eq("status", "queued")
    .lte("run_after", new Date().toISOString());
  if (result.error) throw new Error(`count due jobs: ${result.error.message}`);
  return result.count ?? 0;
}

/** True when a job started running within the last minutes: another worker is busy. */
export async function workerIsBusy(withinMinutes = 6): Promise<boolean> {
  const cutoff = new Date(Date.now() - withinMinutes * 60 * 1000).toISOString();
  const rows = must(
    await db().from("nm_jobs").select("id").eq("status", "running").gte("started_at", cutoff).limit(1),
    "find running job",
  );
  return (rows ?? []).length > 0;
}

/** True when the engine already left a note today (UTC), so it says a thing once a day. */
export async function hasEngineNoteToday(): Promise<boolean> {
  const rows = must(
    await db()
      .from("nm_events")
      .select("id")
      .eq("kind", "engine_note")
      .gte("created_at", `${nightOf()}T00:00:00.000Z`)
      .limit(1),
    "find engine note",
  );
  return (rows ?? []).length > 0;
}
