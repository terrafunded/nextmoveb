import "server-only";
import {
  addEvent,
  createOpportunity,
  getOpportunity,
  getProfile,
  getQuestion,
  getSettings,
  insertQuestions,
  listQuestions,
  updateOpportunity,
  updateQuestion,
  type OpportunityPatch,
} from "@/lib/db";
import type { ContactKit, Job, Opportunity, Question } from "@/lib/types";
import { STOP_RULE_NIGHTS, stopRuleText } from "@/lib/vocab";
import { runSession, urlsIn } from "./anthropic";
import {
  contactPrompt,
  dossierPrompt,
  questionPrompt,
  refreshPrompt,
  scoutPrompt,
  systemPrompt,
} from "./prompts";
import { enqueueContactKit, enqueueDossierBuild, enqueueDossierRefresh } from "./queue";
import {
  ANSWER_TOOL,
  CONTACT_TOOL,
  DOSSIER_TOOL,
  REFRESH_TOOL,
  SCOUT_TOOL,
  dossierProblems,
  parseAnswer,
  parseContact,
  parseDossier,
  parseLeads,
  parseRefresh,
} from "./schemas";
import {
  clearQuestions,
  countDossierBuilds,
  listKnowledgeNotes,
  listOpportunityBriefs,
  nightOf,
} from "./store";

/**
 * One handler per kind of job. Each returns a small summary that is stored in
 * nm_jobs.result. Anything thrown is stored in nm_jobs.error by the worker.
 */

export type JobResult = Record<string, unknown>;

const nowIso = () => new Date().toISOString();

const SEARCHES = { scout: 6, dossier: 8, question: 4 } as const;

function sameTitle(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return norm(a) === norm(b);
}

/**
 * The open question a contact should answer. Questions that need an outsider
 * (operator, commercial) come before the ones only the member can answer; inside
 * each group, the ones that could rule the opportunity out go first.
 */
function contactTarget(questions: Question[]): Question | null {
  const candidates = questions
    .filter((q) => q.status === "open" && q.route !== "web")
    .sort(
      (a, b) =>
        Number(a.route === "you") - Number(b.route === "you") ||
        Number(b.could_rule_out) - Number(a.could_rule_out) ||
        a.position - b.position,
    );
  return candidates[0] ?? null;
}

function contactEventBody(kit: ContactKit): string {
  const n = kit.what_to_ask.length;
  const asked = `${n} question${n === 1 ? "" : "s"} written, message drafted.`;
  return [kit.who.replace(/\.*$/, "."), asked, kit.moves_forward].filter(Boolean).join(" ").trim();
}

// ---------- scout ----------

async function runScout(job: Job, budgetMs: number): Promise<JobResult> {
  const [{ profile }, settings, existing] = await Promise.all([
    getProfile(),
    getSettings(),
    listOpportunityBriefs(),
  ]);
  const wanted = Math.min(Math.max(Number(job.payload.count) || 3, 1), 5);
  const night = job.night ?? nightOf();

  const session = await runSession({
    kind: "scout",
    jobId: job.id,
    night,
    system: systemPrompt(profile),
    user: scoutPrompt({ count: wanted, existing }),
    tool: SCOUT_TOOL,
    maxSearches: SEARCHES.scout,
    maxTokens: 6000,
    blockedDomains: settings.blocked_domains,
    budgetMs,
  });

  const leads = parseLeads(session.output)
    .filter((lead) => !existing.some((o) => sameTitle(o.title, lead.title)))
    .filter((lead, i, all) => all.findIndex((other) => sameTitle(other.title, lead.title)) === i)
    .slice(0, wanted);

  const created: Opportunity[] = [];
  for (const lead of leads) {
    created.push(
      await createOpportunity({
        title: lead.title,
        mechanism: lead.mechanism,
        industry: lead.industry,
        new_mechanism: lead.new_mechanism,
        origin: "engine",
        lead: lead.lead,
      }),
    );
  }

  // The first leads get their dossier tonight, within the nightly limit.
  let room = Math.max(settings.dossiers_per_night - (await countDossierBuilds(night)), 0);
  let dossiers = 0;
  for (const opportunity of created) {
    if (room <= 0) break;
    if (await enqueueDossierBuild(opportunity.id, { night })) {
      room -= 1;
      dossiers += 1;
    }
  }

  return {
    leads: created.length,
    dossiers_queued: dossiers,
    searches: session.searches,
    cost_usd: session.cost_usd,
  };
}

// ---------- dossier: first build ----------

async function runDossierBuild(job: Job, budgetMs: number): Promise<JobResult> {
  const opportunity = job.opportunity_id ? await getOpportunity(job.opportunity_id) : null;
  if (!opportunity) return { skipped: "The opportunity no longer exists." };
  if (opportunity.status !== "researching") {
    return { skipped: `Its dossier is already built (status ${opportunity.status}).` };
  }
  const [{ profile }, settings] = await Promise.all([getProfile(), getSettings()]);
  const own = opportunity.origin === "member" || job.payload.own === true;

  const session = await runSession({
    kind: "dossier",
    jobId: job.id,
    night: job.night ?? nightOf(),
    system: systemPrompt(profile),
    user: dossierPrompt({ opportunity, own }),
    tool: DOSSIER_TOOL,
    maxSearches: SEARCHES.dossier,
    maxTokens: 14000,
    blockedDomains: settings.blocked_domains,
    knownUrls: urlsIn(opportunity.lead),
    budgetMs,
    validate: (output) => {
      const parsed = parseDossier(output);
      if (parsed.outcome === "reject") {
        return parsed.reject_reason ? [] : ["reject_reason is empty. Say why in one sentence."];
      }
      const problems = dossierProblems(parsed, { needsQuestions: true });
      if (own && (!parsed.title || !parsed.mechanism)) {
        problems.push("title and mechanism are required for a lead the member typed in.");
      }
      return problems;
    },
  });

  const parsed = parseDossier(session.output);
  const usage = { searches: session.searches, cost_usd: session.cost_usd };

  if (parsed.outcome === "reject") {
    await updateOpportunity(opportunity.id, {
      status: "rejected",
      rejected_reason: parsed.reject_reason,
      ...(own && parsed.title ? { title: parsed.title } : {}),
    });
    return { outcome: "reject", reason: parsed.reject_reason, ...usage };
  }

  // A retry of this job starts from a clean list of questions.
  await clearQuestions(opportunity.id);
  const questions = await insertQuestions(opportunity.id, parsed.questions);
  const target = contactTarget(questions);
  // The model wrote its contact for the first question that needs an outsider.
  const kit: ContactKit | null =
    parsed.contact_kit && target && target.route !== "you"
      ? { ...parsed.contact_kit, question_id: target.id }
      : null;
  const title = parsed.title || opportunity.title;

  const patch: OpportunityPatch = {
    title,
    mechanism: parsed.mechanism || opportunity.mechanism,
    industry: parsed.industry || opportunity.industry,
    new_mechanism: parsed.mechanism ? parsed.new_mechanism : opportunity.new_mechanism,
    card: parsed.card,
    dossier: parsed.dossier,
    status: "ready",
    stage: "dossier",
    ready_at: nowIso(),
    ...(kit ? { contact_kit: kit, contact_sent_at: null } : {}),
  };
  await updateOpportunity(opportunity.id, patch);

  await addEvent({
    kind: "opportunity_ready",
    title,
    body: parsed.card.you_would,
    opportunity_id: opportunity.id,
  });
  if (kit) {
    await addEvent({
      kind: "contact_ready",
      title,
      body: contactEventBody(kit),
      opportunity_id: opportunity.id,
      question_id: target?.id ?? null,
    });
  }

  return {
    outcome: "ready",
    questions: questions.length,
    contact_kit: Boolean(kit),
    removed_urls: session.blanked_urls,
    ...usage,
  };
}

// ---------- dossier: refresh without searching ----------

async function runDossierRefresh(job: Job, budgetMs: number): Promise<JobResult> {
  const opportunity = job.opportunity_id ? await getOpportunity(job.opportunity_id) : null;
  if (!opportunity) return { skipped: "The opportunity no longer exists." };
  if (opportunity.status === "researching" || opportunity.status === "rejected") {
    return { skipped: `There is no dossier to update (status ${opportunity.status}).` };
  }
  const [{ profile }, questions, knowledge] = await Promise.all([
    getProfile(),
    listQuestions(opportunity.id),
    listKnowledgeNotes(opportunity.id),
  ]);

  const session = await runSession({
    kind: "dossier_refresh",
    jobId: job.id,
    night: job.night ?? nightOf(),
    system: systemPrompt(profile),
    user: refreshPrompt({ opportunity, questions, knowledge }),
    tool: REFRESH_TOOL,
    maxSearches: 0,
    maxTokens: 12000,
    knownUrls: urlsIn([
      opportunity.lead,
      opportunity.card,
      opportunity.dossier,
      questions.map((q) => q.answer_sources),
    ]),
    budgetMs,
    validate: (output) => {
      const parsed = parseRefresh(output);
      return dossierProblems(
        { card: parsed.card, dossier: parsed.dossier, questions: parsed.new_questions },
        { needsQuestions: false },
      );
    },
  });

  const parsed = parseRefresh(session.output);
  const patch: OpportunityPatch = { card: parsed.card, dossier: parsed.dossier };

  const fresh = parsed.new_questions.filter(
    (q) => !questions.some((existing) => sameTitle(existing.text, q.text)),
  );
  if (fresh.length > 0) {
    const next = questions.reduce((max, q) => Math.max(max, q.position), -1) + 1;
    await insertQuestions(opportunity.id, fresh, next);
  }

  const before = opportunity.card;
  const after = parsed.card;
  const stateChanged =
    before.uncertain.money.state !== after.uncertain.money.state ||
    before.uncertain.access.state !== after.uncertain.access.state ||
    before.keep.amount !== after.keep.amount;

  if (opportunity.status === "set_aside" && stateChanged) {
    const note = parsed.what_changed || "New information changed what is known about the money or the access.";
    patch.new_evidence_note = note;
    await updateOpportunity(opportunity.id, patch);
    await addEvent({
      kind: "new_evidence",
      title: opportunity.title,
      body: note,
      opportunity_id: opportunity.id,
    });
  } else {
    await updateOpportunity(opportunity.id, patch);
  }

  // In work: make sure the prepared contact still points at an open question.
  if (opportunity.status === "working") await enqueueContactKit(opportunity.id);

  return {
    refreshed: true,
    state_changed: stateChanged,
    new_questions: fresh.length,
    cost_usd: session.cost_usd,
  };
}

// ---------- question ----------

async function runQuestion(job: Job, budgetMs: number): Promise<JobResult> {
  const question = job.question_id ? await getQuestion(job.question_id) : null;
  if (!question) return { skipped: "The question no longer exists." };
  if (question.status !== "open" || question.route !== "web") {
    return { skipped: "The question is no longer open on the web route." };
  }
  const opportunity = await getOpportunity(question.opportunity_id);
  if (!opportunity) return { skipped: "The opportunity no longer exists." };
  if (opportunity.status !== "working" && opportunity.status !== "ready") {
    return { skipped: `The opportunity is not active (status ${opportunity.status}).` };
  }
  const [{ profile }, settings] = await Promise.all([getProfile(), getSettings()]);

  const session = await runSession({
    kind: "question",
    jobId: job.id,
    night: job.night ?? nightOf(),
    system: systemPrompt(profile),
    user: questionPrompt({ opportunity, question }),
    tool: ANSWER_TOOL,
    maxSearches: SEARCHES.question,
    maxTokens: 3000,
    blockedDomains: settings.blocked_domains,
    budgetMs,
  });

  const parsed = parseAnswer(session.output);
  const pages = parsed.sources.filter((s) => s.url);
  // An answer counts only when a page from this session stands behind it.
  const found = parsed.found && parsed.answer.length > 0 && pages.length > 0;
  const searched = { last_searched_at: nowIso(), web_attempts: question.web_attempts + 1 };
  const usage = { searches: session.searches, cost_usd: session.cost_usd };

  if (found) {
    await updateQuestion(question.id, {
      ...searched,
      status: "answered",
      answer: parsed.answer,
      answer_backing: parsed.backing,
      answer_sources: pages,
      answered_by: "engine",
      answered_at: nowIso(),
    });
    await addEvent({
      kind: "question_answered",
      title: question.text,
      body: parsed.answer,
      opportunity_id: opportunity.id,
      question_id: question.id,
    });
    await enqueueDossierRefresh(opportunity.id);
    return { found: true, ...usage };
  }

  const nights = question.nights_without_news + 1;
  if (nights < STOP_RULE_NIGHTS) {
    await updateQuestion(question.id, { ...searched, nights_without_news: nights });
    return { found: false, nights_without_news: nights, ...usage };
  }

  // Two nights with nothing new: stop searching and move it to who can answer.
  const moved = stopRuleText(parsed.next_route);
  await updateQuestion(question.id, {
    ...searched,
    nights_without_news: nights,
    route: parsed.next_route,
    moved_note: moved,
  });
  await addEvent({
    kind: "question_moved",
    title: question.text,
    body: moved,
    opportunity_id: opportunity.id,
    question_id: question.id,
  });
  if (opportunity.status === "working") await enqueueContactKit(opportunity.id);
  return { found: false, moved_to: parsed.next_route, ...usage };
}

// ---------- contact kit ----------

async function runContactKit(job: Job, budgetMs: number): Promise<JobResult> {
  const opportunity = job.opportunity_id ? await getOpportunity(job.opportunity_id) : null;
  if (!opportunity) return { skipped: "The opportunity no longer exists." };
  if (opportunity.status === "researching" || opportunity.status === "rejected") {
    return { skipped: `There is no dossier yet (status ${opportunity.status}).` };
  }
  const questions = await listQuestions(opportunity.id);
  const target = contactTarget(questions);
  if (!target) return { skipped: "No open question needs a contact." };
  if (opportunity.contact_kit?.question_id === target.id) {
    return { skipped: "The prepared contact already covers this question." };
  }
  const { profile } = await getProfile();

  const session = await runSession({
    kind: "contact_kit",
    jobId: job.id,
    night: job.night ?? nightOf(),
    system: systemPrompt(profile),
    user: contactPrompt({
      opportunity,
      question: target,
      otherOpen: questions.filter((q) => q.status === "open" && q.id !== target.id),
    }),
    tool: CONTACT_TOOL,
    maxSearches: 0,
    maxTokens: 2500,
    budgetMs,
    validate: (output) => {
      const kit = parseContact(output);
      const problems: string[] = [];
      if (!kit.who) problems.push("who is empty.");
      if (kit.what_to_ask.length === 0) problems.push("what_to_ask needs at least one question.");
      if (!kit.message_draft) problems.push("message_draft is empty.");
      if (!kit.moves_forward) problems.push("moves_forward is empty.");
      return problems;
    },
  });

  const kit: ContactKit = { ...parseContact(session.output), question_id: target.id };
  await updateOpportunity(opportunity.id, { contact_kit: kit, contact_sent_at: null });
  await addEvent({
    kind: "contact_ready",
    title: opportunity.title,
    body: contactEventBody(kit),
    opportunity_id: opportunity.id,
    question_id: target.id,
  });
  return { contact_kit: true, question_id: target.id, cost_usd: session.cost_usd };
}

// ---------- entry ----------

export async function runJob(job: Job, budgetMs: number): Promise<JobResult> {
  switch (job.kind) {
    case "scout":
      return runScout(job, budgetMs);
    case "dossier":
      return job.payload.refresh === true
        ? runDossierRefresh(job, budgetMs)
        : runDossierBuild(job, budgetMs);
    case "question":
      return runQuestion(job, budgetMs);
    case "contact_kit":
      return runContactKit(job, budgetMs);
    default:
      throw new Error(`Unknown kind of job: ${String(job.kind)}`);
  }
}
