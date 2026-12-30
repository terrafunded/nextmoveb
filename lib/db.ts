import "server-only";
import { db, must } from "./supabase";
import { ExperimentSchema, type Experiment } from "./experiments";
import {
  CardSchema,
  CommercialCheckSchema,
  ContactKitSchema,
  CoverSchema,
  DossierSchema,
  JourneySchema,
  LaunchPlanSchema,
  LeadSchema,
  MilestonesSchema,
  PortraitSchema,
  ProfileSchema,
  REACTION_KINDS,
  INTERESTS,
  type Interest,
  SourceSchema,
  type Backing,
  type EventKind,
  type EventRow,
  type Job,
  type JobKind,
  type Journey,
  type Note,
  type Opportunity,
  type Portrait,
  type Profile,
  type Question,
  type Reaction,
  type ReactionKind,
  type Route,
  type Status,
  type UsageRow,
} from "./types";

/**
 * The only place that names tables and columns for the screens.
 * Column names come from the files in sql/.
 */

const nowIso = () => new Date().toISOString();

// ---------- opportunities ----------

const OPPORTUNITY_COLUMNS =
  "id, title, mechanism, industry, new_mechanism, origin, status, stage, lead, card, dossier, " +
  "contact_kit, contact_sent_at, commercial_check, milestones, set_aside_reason, set_aside_at, " +
  "new_evidence_note, rejected_reason, ready_at, working_since, seen_at, kept_at, launch_plan, cover, " +
  "created_at, updated_at";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function toOpportunity(row: any): Opportunity {
  return {
    ...row,
    lead: LeadSchema.parse(row.lead ?? {}),
    card: CardSchema.parse(row.card ?? {}),
    dossier: DossierSchema.parse(row.dossier ?? {}),
    contact_kit: row.contact_kit ? ContactKitSchema.parse(row.contact_kit) : null,
    commercial_check: CommercialCheckSchema.parse(row.commercial_check ?? {}),
    milestones: MilestonesSchema.parse(row.milestones ?? []),
    kept_at: row.kept_at ?? null,
    launch_plan: row.launch_plan ? LaunchPlanSchema.parse(row.launch_plan) : null,
    cover: row.cover ? CoverSchema.parse(row.cover) : null,
  } as Opportunity;
}

function toQuestion(row: any): Question {
  return {
    ...row,
    answer_sources: SourceSchema.array().catch([]).parse(row.answer_sources ?? []),
  } as Question;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function listOpportunities(statuses: Status[]): Promise<Opportunity[]> {
  const rows = must(
    await db()
      .from("nm_opportunities")
      .select(OPPORTUNITY_COLUMNS)
      .in("status", statuses)
      .order("created_at", { ascending: false }),
    "list opportunities",
  );
  return (rows ?? []).map(toOpportunity);
}

export async function getOpportunity(id: string): Promise<Opportunity | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = must(
    await db().from("nm_opportunities").select(OPPORTUNITY_COLUMNS).eq("id", id).maybeSingle(),
    "read opportunity",
  );
  return row ? toOpportunity(row) : null;
}

export type OpportunityCounts = Record<Status, number>;

export async function countOpportunities(): Promise<OpportunityCounts> {
  const rows = must(await db().from("nm_opportunities").select("status"), "count opportunities");
  const counts: OpportunityCounts = {
    researching: 0,
    ready: 0,
    working: 0,
    set_aside: 0,
    rejected: 0,
  };
  for (const row of rows ?? []) counts[row.status as Status] += 1;
  return counts;
}

/** Opportunities that are ready and that the member has not kept or passed on yet. */
export async function countWaiting(): Promise<number> {
  const result = await db()
    .from("nm_opportunities")
    .select("id", { count: "exact", head: true })
    .eq("status", "ready")
    .is("kept_at", null);
  if (result.error) throw new Error(`count waiting: ${result.error.message}`);
  return result.count ?? 0;
}

/** Fields a screen or the engine may change. JSON fields are stored as given. */
export type OpportunityPatch = Partial<
  Pick<
    Opportunity,
    | "title"
    | "mechanism"
    | "industry"
    | "new_mechanism"
    | "status"
    | "stage"
    | "lead"
    | "card"
    | "dossier"
    | "contact_kit"
    | "contact_sent_at"
    | "commercial_check"
    | "milestones"
    | "set_aside_reason"
    | "set_aside_at"
    | "new_evidence_note"
    | "rejected_reason"
    | "ready_at"
    | "working_since"
    | "seen_at"
    | "kept_at"
    | "launch_plan"
    | "cover"
  >
>;

export async function updateOpportunity(id: string, patch: OpportunityPatch): Promise<void> {
  must(
    await db()
      .from("nm_opportunities")
      .update({ ...patch, updated_at: nowIso() })
      .eq("id", id),
    "update opportunity",
  );
}

export async function createOpportunity(input: {
  title: string;
  mechanism?: string;
  industry?: string;
  new_mechanism?: boolean;
  origin?: "engine" | "member";
  lead?: unknown;
}): Promise<Opportunity> {
  const row = must(
    await db()
      .from("nm_opportunities")
      .insert({
        title: input.title,
        mechanism: input.mechanism ?? "",
        industry: input.industry ?? "",
        new_mechanism: input.new_mechanism ?? false,
        origin: input.origin ?? "engine",
        lead: input.lead ?? {},
      })
      .select(OPPORTUNITY_COLUMNS)
      .single(),
    "create opportunity",
  );
  return toOpportunity(row);
}

// ---------- questions ----------

const QUESTION_COLUMNS =
  "id, opportunity_id, position, text, route, could_rule_out, status, answer, answer_backing, " +
  "answer_sources, answered_by, answered_at, web_attempts, nights_without_news, " +
  "last_searched_at, moved_note, created_at";

export async function listQuestions(opportunityId: string): Promise<Question[]> {
  const rows = must(
    await db()
      .from("nm_questions")
      .select(QUESTION_COLUMNS)
      .eq("opportunity_id", opportunityId)
      .order("position", { ascending: true }),
    "list questions",
  );
  return (rows ?? []).map(toQuestion);
}

/** Open questions across every opportunity, for the engine and the Engine screen. */
export async function listOpenQuestions(): Promise<Question[]> {
  const rows = must(
    await db()
      .from("nm_questions")
      .select(QUESTION_COLUMNS)
      .eq("status", "open")
      .order("created_at", { ascending: true }),
    "list open questions",
  );
  return (rows ?? []).map(toQuestion);
}

export async function getQuestion(id: string): Promise<Question | null> {
  const row = must(
    await db().from("nm_questions").select(QUESTION_COLUMNS).eq("id", id).maybeSingle(),
    "read question",
  );
  return row ? toQuestion(row) : null;
}

export async function insertQuestions(
  opportunityId: string,
  questions: { text: string; route: Route; could_rule_out: boolean }[],
  startAt = 0,
): Promise<Question[]> {
  if (questions.length === 0) return [];
  const rows = must(
    await db()
      .from("nm_questions")
      .insert(
        questions.map((q, i) => ({
          opportunity_id: opportunityId,
          position: startAt + i,
          text: q.text,
          route: q.route,
          could_rule_out: q.could_rule_out,
        })),
      )
      .select(QUESTION_COLUMNS),
    "insert questions",
  );
  return (rows ?? []).map(toQuestion);
}

export type QuestionPatch = Partial<
  Pick<
    Question,
    | "route"
    | "status"
    | "answer"
    | "answer_backing"
    | "answer_sources"
    | "answered_by"
    | "answered_at"
    | "web_attempts"
    | "nights_without_news"
    | "last_searched_at"
    | "moved_note"
    | "position"
    | "could_rule_out"
  >
>;

/** The web search may finish after a member answered or another search won.
 * Match the original state in the write itself, before emitting any events. */
export async function applyWebResult(
  question: Pick<Question, "id" | "web_attempts">,
  patch: QuestionPatch,
): Promise<boolean> {
  const rows = must(
    await db()
      .from("nm_questions")
      .update(patch)
      .eq("id", question.id)
      .eq("status", "open")
      .eq("route", "web")
      .eq("web_attempts", question.web_attempts)
      .select("id"),
    "apply web result",
  );
  return rows?.length === 1;
}

/** A member answers a question in their own words. */
export async function answerQuestionAsMember(
  id: string,
  answer: string,
  backing: Backing = "to_confirm",
): Promise<void> {
  // If a web result arrived while the member was typing, its sources are
  // not evidence for the member's answer.
  must(
    await db()
      .from("nm_questions")
      .update({
        status: "answered",
        answer,
        answer_backing: backing,
        answer_sources: [],
        answered_by: "member",
        answered_at: nowIso(),
        moved_note: null,
      })
      .eq("id", id),
    "save member answer",
  );
}

// ---------- reactions ----------

const REACTION_COLUMNS =
  "id, opportunity_id, kind, interest, reasons, concerns, line, question, day, member_id, created_at";

/* eslint-disable @typescript-eslint/no-explicit-any */
function toReaction(row: any): Reaction {
  const reasons = Array.isArray(row.reasons)
    ? row.reasons.filter((item: unknown): item is string => typeof item === "string")
    : [];
  return {
    ...row,
    kind: (REACTION_KINDS as readonly string[]).includes(row.kind) ? row.kind : "note",
    interest: INTERESTS.find(value => value === row.interest) ?? null,
    reasons,
    concerns: Array.isArray(row.concerns)
      ? row.concerns.filter((value: unknown): value is string => typeof value === "string") : [],
    line: row.line ?? "",
    question: row.question ?? null,
    day: row.day ?? null,
  } as Reaction;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** What the member said about something they saw. The engine learns from these. */
export async function addReaction(input: {
  kind: ReactionKind;
  opportunity_id?: string | null;
  reasons?: string[];
  line?: string;
  question?: string | null;
  day?: number | null;
  member_id?: string | null;
}): Promise<void> {
  must(
    await db().from("nm_reactions").insert({
      kind: input.kind,
      opportunity_id: input.opportunity_id ?? null,
      reasons: input.reasons ?? [],
      line: input.line ?? "",
      question: input.question ?? null,
      day: input.day ?? null,
      member_id: input.member_id ?? null,
    }),
    "add reaction",
  );
}

/** Reactions, newest first. */
export async function listReactions(
  options: { limit?: number; opportunityId?: string; kinds?: ReactionKind[] } = {},
): Promise<Reaction[]> {
  let query = db()
    .from("nm_reactions")
    .select(REACTION_COLUMNS)
    .order("created_at", { ascending: false });
  if (options.opportunityId) query = query.eq("opportunity_id", options.opportunityId);
  if (options.kinds) query = query.in("kind", options.kinds);
  const rows = must(await query.limit(options.limit ?? 300), "list reactions");
  return (rows ?? []).map(toReaction);
}

/**
 * Undoes every reaction: nothing is kept, nothing is a finalist, nothing is set
 * aside, and the list of reactions is empty. For rehearsing before the member
 * starts for real. Dossiers, questions and notes are left as they are.
 */
export async function clearAllReactions(): Promise<void> {
  must(await db().from("nm_reactions").delete().not("id", "is", null), "clear reactions");
  must(
    await db()
      .from("nm_opportunities")
      .update({
        status: "ready",
        kept_at: null,
        launch_plan: null,
        working_since: null,
        set_aside_reason: null,
        set_aside_at: null,
        new_evidence_note: null,
        updated_at: nowIso(),
      })
      .in("status", ["working", "set_aside"]),
    "reset opportunities",
  );
  // Everything is new again for whoever reacts next.
  must(
    await db()
      .from("nm_opportunities")
      .update({ kept_at: null, launch_plan: null, seen_at: null, updated_at: nowIso() })
      .eq("status", "ready"),
    "reset ready opportunities",
  );
}

export async function countReactions(): Promise<number> {
  const result = await db().from("nm_reactions").select("id", { count: "exact", head: true });
  if (result.error) throw new Error(`count reactions: ${result.error.message}`);
  return result.count ?? 0;
}

// ---------- notes ----------

const NOTE_COLUMNS = "id, opportunity_id, kind, body, pinned, author_id, created_at, updated_at";

export async function listNotes(opportunityId: string): Promise<Note[]> {
  const rows = must(
    await db()
      .from("nm_notes")
      .select(NOTE_COLUMNS)
      .eq("opportunity_id", opportunityId)
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false }),
    "list notes",
  );
  return (rows ?? []) as Note[];
}

export async function addNote(input: {
  opportunity_id: string;
  body: string;
  kind?: "note" | "knowledge";
  author_id?: string | null;
}): Promise<void> {
  must(
    await db().from("nm_notes").insert({
      opportunity_id: input.opportunity_id,
      body: input.body,
      kind: input.kind ?? "note",
      author_id: input.author_id ?? null,
    }),
    "add note",
  );
}

export async function updateNote(
  id: string,
  patch: Partial<Pick<Note, "body" | "pinned">>,
): Promise<void> {
  must(
    await db()
      .from("nm_notes")
      .update({ ...patch, updated_at: nowIso() })
      .eq("id", id),
    "update note",
  );
}

export async function deleteNote(id: string): Promise<void> {
  must(await db().from("nm_notes").delete().eq("id", id), "delete note");
}

// ---------- profile ----------

export type StoredProfile = { profile: Profile; completed_at: string | null; updated_at: string | null };

export async function getProfile(): Promise<StoredProfile> {
  const row = must(
    await db().from("nm_profile").select("data, completed_at, updated_at").eq("id", 1).maybeSingle(),
    "read profile",
  );
  return {
    profile: ProfileSchema.parse(row?.data ?? {}),
    completed_at: row?.completed_at ?? null,
    updated_at: row?.updated_at ?? null,
  };
}

/** Saves the profile and keeps a version with a one-line summary of what changed. */
export async function saveProfile(profile: Profile, summary: string): Promise<void> {
  const current = await getProfile();
  must(
    await db()
      .from("nm_profile")
      .upsert({
        id: 1,
        data: profile,
        completed_at: current.completed_at ?? nowIso(),
        updated_at: nowIso(),
      }),
    "save profile",
  );
  must(
    await db().from("nm_profile_versions").insert({ summary, data: profile }),
    "save profile version",
  );
}

export async function listProfileVersions(
  limit = 5,
): Promise<{ id: string; summary: string; created_at: string }[]> {
  const rows = must(
    await db()
      .from("nm_profile_versions")
      .select("id, summary, created_at")
      .order("created_at", { ascending: false })
      .limit(limit),
    "list profile versions",
  );
  return rows ?? [];
}

// ---------- jobs ----------

const JOB_COLUMNS =
  "id, kind, opportunity_id, question_id, payload, status, attempts, run_after, started_at, " +
  "finished_at, error, result, night, created_at";

export async function enqueueJob(input: {
  kind: JobKind;
  opportunity_id?: string | null;
  question_id?: string | null;
  payload?: Record<string, unknown>;
  night?: string | null;
  run_after?: string;
}): Promise<Job> {
  const row = must(
    await db()
      .from("nm_jobs")
      .insert({
        kind: input.kind,
        opportunity_id: input.opportunity_id ?? null,
        question_id: input.question_id ?? null,
        payload: input.payload ?? {},
        night: input.night ?? null,
        run_after: input.run_after ?? nowIso(),
      })
      .select(JOB_COLUMNS)
      .single(),
    "enqueue job",
  );
  return row as unknown as Job;
}

export async function listJobs(options: { statuses?: Job["status"][]; limit?: number } = {}) {
  let query = db().from("nm_jobs").select(JOB_COLUMNS)
    .is("payload->>holdForReview", null).order("created_at", { ascending: false });
  if (options.statuses) query = query.in("status", options.statuses);
  const rows = must(await query.limit(options.limit ?? 50), "list jobs");
  return (rows ?? []) as unknown as Job[];
}

/** First dossier jobs in regular rounds. Do not load private drafts or prompts. */
export async function listResearchBuilds(sinceIso: string, includeBriefs = false) {
  const rows = must(
    await db().from("nm_jobs").select("night, opportunity_id, outcome:result->>outcome")
      .eq("kind", "dossier").gte("night", sinceIso.slice(0, 10))
      .is("payload->>holdForReview", null).is("payload->>auditOnly", null)
      .is("payload->>own", null).is("payload->>refresh", null).is("payload->>expand", null)
      .not("opportunity_id", "is", null).order("night", { ascending: false }).limit(500),
    "list research builds",
  );
  const builds = (rows ?? []) as unknown as { night: string; opportunity_id: string; outcome: string | null }[];
  if (!includeBriefs) return builds;
  const released = must(await db().from("nm_idea_reserve").select("published_on, opportunity_id")
    .gte("published_on", sinceIso.slice(0, 10)), "list brief publications");
  return [...builds, ...(released ?? []).map(row => ({
    night: row.published_on as string, opportunity_id: row.opportunity_id as string, outcome: "ready", publishedFromReserve:true,
  }))];
}

/**
 * Takes the oldest job that is due. The conditional update makes the claim safe
 * when two workers run at once: only one of them gets a row back.
 */
export async function claimNextJob(serial = false): Promise<Job | null> {
  if (serial) {
    const rows = must(await db().rpc("nm_claim_worker_job"), "claim single worker job");
    return (rows?.[0] as Job | undefined) ?? null;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const candidate = must(
      await db()
        .from("nm_jobs")
        .select("id, attempts")
        .eq("status", "queued")
        .lte("run_after", nowIso())
        .order("run_after", { ascending: true })
        .limit(1)
        .maybeSingle(),
      "find job",
    );
    if (!candidate) return null;
    const claimed = must(
      await db()
        .from("nm_jobs")
        .update({ status: "running", started_at: nowIso(), attempts: candidate.attempts + 1 })
        .eq("id", candidate.id)
        .eq("status", "queued")
        .select(JOB_COLUMNS),
      "claim job",
    );
    if (claimed && claimed.length > 0) return claimed[0] as unknown as Job;
  }
  return null;
}

export async function finishJob(id: string, result: Record<string, unknown> = {}): Promise<void> {
  must(
    await db()
      .from("nm_jobs")
      .update({ status: "done", finished_at: nowIso(), result, error: null })
      .eq("id", id),
    "finish job",
  );
}

/** Marks a job failed, or puts it back in the queue to try again later. */
export async function failJob(id: string, error: string, retryAt?: string): Promise<void> {
  must(
    await db()
      .from("nm_jobs")
      .update(
        retryAt
          ? { status: "queued", run_after: retryAt, error: error.slice(0, 2000) }
          : { status: "failed", finished_at: nowIso(), error: error.slice(0, 2000) },
      )
      .eq("id", id),
    "fail job",
  );
}

/** Jobs stuck in "running" (a function that timed out) go back to the queue or fail. */
export async function releaseStuckJobs(olderThanMinutes = 12, maxAttempts = 3): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000).toISOString();
  const stuck = must(
    await db().from("nm_jobs").select("id, attempts").eq("status", "running").lt("started_at", cutoff),
    "find stuck jobs",
  );
  for (const job of stuck ?? []) {
    await failJob(
      job.id,
      "Timed out while running.",
      job.attempts < maxAttempts ? nowIso() : undefined,
    );
  }
  return stuck?.length ?? 0;
}

// ---------- usage and cost ----------

export async function recordUsage(input: Omit<UsageRow, "id" | "created_at">): Promise<void> {
  must(await db().from("nm_usage").insert(input), "record usage");
}

export async function listUsageSince(sinceIso: string): Promise<UsageRow[]> {
  const rows = must(
    await db()
      .from("nm_usage")
      .select(
        "id, job_id, kind, model, input_tokens, output_tokens, cache_read_tokens, " +
          "cache_write_tokens, searches, cost_usd, duration_ms, ok, error, night, created_at",
      )
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(5000),
    "list usage",
  );
  return ((rows ?? []) as unknown as UsageRow[]).map((r) => ({ ...r, cost_usd: Number(r.cost_usd) }));
}

export function monthStartIso(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export async function monthCostUsd(): Promise<number> {
  const start = monthStartIso();
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const pageSize = 1000;
  let offset = 0;
  let units = 0;
  for (;;) {
    // A server can return fewer rows than requested even in the middle
    // of the ledger. An exact count avoids an extra request for small months.
    const page = await db().from("nm_usage").select("cost_usd", { count: "exact" })
      .gte("created_at", start).lt("created_at", end.toISOString())
      .order("created_at").order("id").range(offset, offset + pageSize - 1);
    const rows = must(page, "month cost");
    const { count } = page;
    if (!rows || count == null || !Number.isSafeInteger(count) || offset + rows.length > count ||
      (rows.length === 0 && offset < count)) {
      throw new Error("month cost: incomplete usage ledger");
    }
    for (const row of rows) {
      // Match numeric(10,4) so a sum at the cap never rounds below it.
      if (!/^\d+(?:\.\d{1,4})?$/.test(String(row.cost_usd))) {
        throw new Error("month cost: invalid usage amount");
      }
      units += Math.round(Number(row.cost_usd) * 10_000);
    }
    if (!Number.isSafeInteger(units)) throw new Error("month cost: invalid usage total");
    offset += rows.length;
    if (offset === count) return units / 10_000;
  }
}

/** One look at the engine for the sidebar: is it working, paused, or up to date. */
export type EngineGlance = {
  state: "paused" | "working" | "idle" | "never";
  last_run_at: string | null;
};

export async function getEngineGlance(): Promise<EngineGlance> {
  const [paused, last, active] = await Promise.all([
    db().from("nm_settings").select("value").eq("key", "engine_paused").maybeSingle(),
    db()
      .from("nm_usage")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db()
      .from("nm_jobs")
      .select("id", { count: "exact", head: true })
      .is("payload->>holdForReview", null)
      .in("status", ["queued", "running"]),
  ]);
  const last_run_at = last.data?.created_at ?? null;
  if (paused.data?.value === true) return { state: "paused", last_run_at };
  if ((active.count ?? 0) > 0) return { state: "working", last_run_at };
  return { state: last_run_at ? "idle" : "never", last_run_at };
}

// ---------- events ----------

const EVENT_COLUMNS = "id, kind, opportunity_id, question_id, title, body, emailed_at, created_at";

export async function addEvent(input: {
  kind: EventKind;
  title: string;
  body?: string;
  opportunity_id?: string | null;
  question_id?: string | null;
}): Promise<void> {
  must(
    await db().from("nm_events").insert({
      kind: input.kind,
      title: input.title,
      body: input.body ?? "",
      opportunity_id: input.opportunity_id ?? null,
      question_id: input.question_id ?? null,
    }),
    "add event",
  );
}

export async function listEvents(
  options: { sinceIso?: string; unsentOnly?: boolean; limit?: number } = {},
): Promise<EventRow[]> {
  let query = db().from("nm_events").select(EVENT_COLUMNS).order("created_at", { ascending: false });
  if (options.sinceIso) query = query.gte("created_at", options.sinceIso);
  if (options.unsentOnly) query = query.is("emailed_at", null);
  const rows = must(await query.limit(options.limit ?? 100), "list events");
  return (rows ?? []) as EventRow[];
}

export async function markEventsEmailed(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  must(
    await db().from("nm_events").update({ emailed_at: nowIso() }).in("id", ids),
    "mark events emailed",
  );
}

// ---------- visits ----------

export type Visit = { member_id: string; day: string; first_at: string; last_at: string };

/** Notes that a member was here on a day. The first time creates the row, later ones move its end. */
export async function recordVisit(memberId: string, day: string): Promise<void> {
  const now = nowIso();
  const { error } = await db()
    .from("nm_visits")
    .insert({ member_id: memberId, day, first_at: now, last_at: now });
  if (!error) return;
  if (error.code !== "23505") throw new Error(`record visit: ${error.message}`);
  must(
    await db().from("nm_visits").update({ last_at: now }).eq("member_id", memberId).eq("day", day),
    "record visit",
  );
}

/** The latest days anyone came in, newest first. */
export async function listVisits(limit = 400): Promise<Visit[]> {
  const rows = must(
    await db()
      .from("nm_visits")
      .select("member_id, day, first_at, last_at")
      .order("day", { ascending: false })
      .limit(limit),
    "list visits",
  );
  return (rows ?? []) as Visit[];
}

// ---------- photographs ----------

/** The bucket of sql/004_covers.sql. Anyone with the address can read a file; only this server writes. */
const COVER_BUCKET = "nm-covers";

/** Stores a photograph and returns its public address. */
export async function saveCoverImage(opportunityId: string, bytes: Buffer): Promise<string> {
  const path = `${opportunityId}/${Date.now()}.jpg`;
  const bucket = db().storage.from(COVER_BUCKET);
  const { error } = await bucket.upload(path, bytes, {
    contentType: "image/jpeg",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw new Error(`store the photograph: ${error.message}`);
  return bucket.getPublicUrl(path).data.publicUrl;
}

/** Removes a photograph that was replaced. Does nothing for an address that is not from the bucket. */
export async function removeCoverImage(address: string): Promise<void> {
  const marker = `/object/public/${COVER_BUCKET}/`;
  const at = address.indexOf(marker);
  if (at < 0) return;
  const path = decodeURIComponent(address.slice(at + marker.length).split("?")[0]);
  await db().storage.from(COVER_BUCKET).remove([path]);
}

// ---------- settings ----------

export type Settings = {
  daily_briefs: boolean;
  /** True stops all research until someone turns it back on. */
  engine_paused: boolean;
  /** Domains the engine never searches. */
  blocked_domains: string[];
  /** Dossiers the engine may build in one night. */
  dossiers_per_night: number;
  /** Open questions the engine may search in one night. */
  questions_per_night: number;
  /** Suggested rules the member answered "Not now" to. */
  dismissed_suggestions: string[];
  /** Kinds of business the engine never brings on its own. Only an admin changes it. */
  never_propose: string[];
  /** Who stands in a photograph when someone is in it, in a few words. Only an admin changes it. */
  picture_person: string;
};

// ---------- the 90 days ----------

async function readSetting(key: string): Promise<unknown> {
  const row = must(
    await db().from("nm_settings").select("value").eq("key", key).maybeSingle(),
    `read ${key}`,
  );
  return row?.value ?? null;
}

async function writeSetting(key: string, value: unknown): Promise<void> {
  must(
    await db().from("nm_settings").upsert({ key, value, updated_at: nowIso() }),
    `save ${key}`,
  );
}

/** A private pilot runs independently of the research queue and the 90-day clock. */
export async function getExperiment(): Promise<Experiment | null> {
  const record = ExperimentSchema.safeParse(await readSetting("pilot_experiment"));
  return record.success ? record.data : null;
}

/** Only the observations are editable. Reject stale writes, including racing first saves. */
export async function saveExperiment(
  input: Pick<Experiment, "spoke" | "response" | "learned">,
  expectedUpdatedAt: string | null,
): Promise<boolean> {
  const current = await getExperiment();
  if (!current || current.updated_at !== expectedUpdatedAt) return false;
  const updated_at = new Date(Math.max(Date.now(), expectedUpdatedAt ? Date.parse(expectedUpdatedAt) + 1 : 0)).toISOString();
  const { spoke, response, learned } = input;
  const value = ExperimentSchema.parse({ ...current, spoke, response, learned, updated_at });
  const update = db().from("nm_settings").update({ value, updated_at }).eq("key", "pilot_experiment");
  const guarded = expectedUpdatedAt === null
    ? update.is("value->>updated_at", null)
    : update.eq("value->>updated_at", expectedUpdatedAt);
  return !!must(await guarded.select("key").maybeSingle(), "save experiment");
}

/** The clock of the 90 days. An empty one before the member starts it. */
export async function getJourney(): Promise<Journey> {
  return JourneySchema.parse((await readSetting("journey")) ?? {});
}

export async function saveJourney(journey: Journey): Promise<void> {
  await writeSetting("journey", journey);
}

/** What the member's reactions show about what they want. Empty until the engine writes it. */
export async function getPortrait(): Promise<Portrait> {
  return PortraitSchema.parse((await readSetting("portrait")) ?? {});
}

/** A response or an old model run must never replace a more recent portrait. */
export async function savePortrait(portrait: Portrait, expectedUpdatedAt?: string | null): Promise<boolean> {
  if (expectedUpdatedAt === undefined) {
    await writeSetting("portrait", portrait);
    return true;
  }
  const next = { value: portrait, updated_at: nowIso() };
  const update = db().from("nm_settings").update(next).eq("key", "portrait");
  const guarded = expectedUpdatedAt === null
    ? update.is("value->>updated_at", null)
    : update.eq("value->>updated_at", expectedUpdatedAt);
  if (must(await guarded.select("key").maybeSingle(), "update portrait")) return true;
  if (expectedUpdatedAt !== null) return false;
  // First write when no setting exists. A concurrent creator wins.
  return !!must(await db().from("nm_settings").upsert({ key: "portrait", ...next },
    { onConflict: "key", ignoreDuplicates: true }).select("key").maybeSingle(), "first portrait");
}

/** An undo can change what counts as evidence without inserting a reaction. */
export async function invalidatePortrait(): Promise<void> {
  await savePortrait(PortraitSchema.parse({ updated_at: nowIso() }));
}

/** The last daily email: the date it went out (UTC) and what it carried. */
export type DailyMark = { date: string; opportunity_id: string | null };

export async function getDailyMark(): Promise<DailyMark | null> {
  const value = (await readSetting("daily")) as Partial<DailyMark> | null;
  if (!value || typeof value.date !== "string") return null;
  return {
    date: value.date,
    opportunity_id: typeof value.opportunity_id === "string" ? value.opportunity_id : null,
  };
}

export async function saveDailyMark(mark: DailyMark): Promise<void> {
  await writeSetting("daily", mark);
}

export const DEFAULT_SETTINGS: Settings = {
  daily_briefs: false,
  engine_paused: false,
  blocked_domains: [],
  dossiers_per_night: 3,
  questions_per_night: 6,
  dismissed_suggestions: [],
  never_propose: [],
  picture_person: "",
};

export async function getSettings(): Promise<Settings> {
  const rows = must(await db().from("nm_settings").select("key, value"), "read settings");
  const settings: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows ?? []) {
    if (row.key in DEFAULT_SETTINGS) settings[row.key] = row.value;
  }
  return settings as Settings;
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  must(
    await db().from("nm_settings").upsert({ key, value, updated_at: nowIso() }),
    "save setting",
  );
}

/** Locks the shared journey while applying the change, including any reaction. */
export async function changeFinalists(
  action: "keep" | "pass" | "aside" | "drop" | "bring_back" | "finalist" | "check" |
    "choose" | "reopen" | "done" | "undo_done",
  id: string,
  details: {
    member_id?: string; day?: number | null; line?: string; reasons?: string[]; reason?: string;
    interest?: Interest; concerns?: string[];
  } = {},
): Promise<"ok" | "stale" | "full" | "chosen" | "closed"> {
  return must(
    await db().rpc("nm_change_finalists", { p_action: action, p_id: id, p_details: details }),
    "change finalists",
  );
}

export type DeliveryDay = {
  day: string; target: number; delivered: number; stock: number; refilling: boolean;
  state: string; reason: string | null; checked_at: string; attempts: number;
};

/** Publication receipts never include on-demand reports or private review drafts.
 * Count the cost of the entire search pool, including misses and work in reserve. */
export async function deliveryWindow() {
  const days = must(await db().from("nm_delivery_days")
    .select("day,target,delivered,stock,refilling,state,reason,checked_at,attempts")
    .order("day",{ ascending:false }).limit(14), "read delivery history") as DeliveryDay[];
  if (!days.length) return null;
  const start = days[days.length - 1].day;
  const [releases, searches] = await Promise.all([
    db().from("nm_idea_reserve").select("published_on,opportunity_id")
      .gte("published_on",start),
    db().from("nm_jobs").select("night,nm_usage(cost_usd)").gte("night",start)
      .eq("payload->>supply","true"),
  ]);
  const publications = (must(releases,"read delivered ideas") ?? []) as {
    published_on:string; opportunity_id:string;
  }[];
  const costs = (must(searches,"read discovery spending") ?? []) as unknown as {
    night:string; nm_usage:{cost_usd:number|string}[];
  }[];
  return {days,publications,costs};
}

export async function requestExpansion(id: string) {
  return must(await db().rpc("nm_expand_idea",{ p_id:id }),"request a full report") === true;
}

export async function finishExpansion(id: string, report: unknown) {
  return must(await db().rpc("nm_finish_expansion",{ p_id:id,p_report:report }),"finish full report") === true;
}

export async function expansionState(id: string) {
  const row = must(await db().from("nm_jobs").select("status, result, created_at")
    .eq("kind","dossier").eq("opportunity_id",id).eq("payload->>expand","true")
    .order("created_at",{ascending:false}).limit(1).maybeSingle(),"check full report");
  if (row?.result?.outcome === "reject") return {status:"reject",reason:String(row.result.reason)};
  if (row?.status === "running" || row?.status === "queued") return {status:"processing"};
  if (row?.status === "failed" && Date.now()-Date.parse(row.created_at)<6*3600000) return {status:"failed"};
  return {status:"available"};
}
