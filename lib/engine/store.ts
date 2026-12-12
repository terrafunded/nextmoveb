import "server-only";
import { db, must } from "@/lib/supabase";
import { LANES, type JobKind, type Lane, type Status } from "@/lib/types";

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

/** First builds of a dossier planned for a night. Refreshes and the member's own leads do not count. */
export async function countDossierBuilds(night: string): Promise<number> {
  const rows = must(
    await db().from("nm_jobs").select("id, payload").eq("kind", "dossier").eq("night", night).limit(500),
    "count dossier jobs",
  );
  return (rows ?? []).filter((row) => {
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    return payload.refresh !== true && payload.own !== true;
  }).length;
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
        "id, title, mechanism, industry, status, origin, kept_at, set_aside_reason, rejected_reason, created_at, lane:lead->>lane",
      )
      .order("created_at", { ascending: true })
      .limit(1000),
    "list opportunity briefs",
  );
  type Row = Omit<OpportunityBrief, "lane" | "kept"> & { lane: unknown; kept_at: string | null };
  return ((rows ?? []) as unknown as Row[]).map(({ kept_at, ...row }) => ({
    ...row,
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
