import "server-only";
import {
  addEvent,
  finishExpansion,
  applyWebResult,
  countReactions,
  getJourney,
  getOpportunity,
  getProfile,
  getQuestion,
  getSettings,
  insertQuestions,
  listOpportunities,
  listQuestions,
  listReactions,
  removeCoverImage,
  saveCoverImage,
  savePortrait,
  toOpportunity,
  updateOpportunity,
  type OpportunityPatch,
} from "@/lib/db";
import { viewJourney } from "@/lib/journey";
import { config } from "@/lib/config";
import { firstSentence } from "@/lib/cover";
import {
  type ContactKit,
  type Cover,
  type Job,
  type Question,
} from "@/lib/types";
import { STOP_RULE_NIGHTS, stopRuleText } from "@/lib/vocab";
import { runSession, urlsIn } from "./anthropic";
import { engineContext, learningSnapshot } from "./context";
import { runScout, retryLane } from "./scout";
import { buildSupply } from "./supply";
import { scoutSlot } from "./round";
import { repeatsWork } from "./review";
import { previewLead, withPreviewLeads } from "./preview";
import { makePhotograph } from "./images";
import {
  contactPrompt,
  coverPrompt,
  dossierPrompt,
  launchPrompt,
  portraitPrompt,
  questionPrompt,
  refreshPrompt,
  systemPrompt,
} from "./prompts";
import { enqueueContactKit, enqueueCover, enqueueDossierRefresh } from "./queue";
import {
  ANSWER_TOOL,
  CONTACT_TOOL,
  COVER_TOOL,
  DOSSIER_TOOL,
  LAUNCH_TOOL,
  PORTRAIT_TOOL,
  REFRESH_TOOL,
  breakReason,
  dossierProblems,
  parseAnswer,
  parseContact,
  parseCover,
  parseDossier,
  parseLaunchPlan,
  parsePortrait,
  parseRefresh,
} from "./schemas";
import {
  clearQuestions,
  listKnowledgeNotes,
  listOpportunityBriefs,
  listRoundJobs,
  nightOf,
} from "./store";

/**
 * One handler per kind of job. Each returns a small summary that is stored in
 * nm_jobs.result. Anything thrown is stored in nm_jobs.error by the worker.
 */

export type JobResult = Record<string, unknown>;

const nowIso = () => new Date().toISOString();

const SEARCHES = { dossier: 8, question: 4 } as const;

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

// ---------- dossier: first build ----------

async function runDossierBuild(job: Job, budgetMs: number): Promise<JobResult> {
  const staged = previewLead(job);
  if (job.payload.holdForReview === true && !staged) return { skipped: "Invalid review draft." };
  const opportunity = staged
    ? toOpportunity({ ...staged, id: job.id, status: "researching", origin: "engine" })
    : job.opportunity_id ? await getOpportunity(job.opportunity_id) : null;
  if (!opportunity) return { skipped: "The opportunity no longer exists." };
  const expanding = job.payload.expand === true && !staged && opportunity.origin === "engine"
    && opportunity.status === "ready" && opportunity.stage === "lead" && !!opportunity.ready_at;
  if (!expanding && opportunity.status !== "researching") {
    return { skipped: `Its dossier is already built (status ${opportunity.status}).` };
  }
  const [{ profile }, settings] = await Promise.all([getProfile(), getSettings()]);
  const own = opportunity.origin === "member" || job.payload.own === true;
  const checkBuyer = !own && !!(opportunity.lead.first_buyer || opportunity.lead.test_plan);

  if (!own && scoutSlot(job.payload) && !viewJourney(await getJourney()).scouting) {
    return { skipped: "Exploration ended." };
  }
  const session = await runSession({
    kind: "dossier",
    jobId: job.id,
    night: job.night ?? nightOf(),
    system: systemPrompt(profile, await engineContext()),
    user: dossierPrompt({ opportunity, own }),
    tool: DOSSIER_TOOL,
    maxSearches: SEARCHES.dossier,
    maxTokens: 48000,
    blockedDomains: settings.blocked_domains,
    // A scout's price summary and links are leads, not dossier evidence.
    knownUrls: checkBuyer ? [] : urlsIn(opportunity.lead),
    budgetMs,
    validate: (output) => {
      const parsed = parseDossier(output);
      // One broken deal-breaker drops the lead, whatever the outcome says.
      if (parsed.dossier.rules.breaks.length > 0) return [];
      if (parsed.outcome === "reject") {
        return parsed.reject_reason ? [] : ["reject_reason is empty. Say why in one sentence."];
      }
      const problems = dossierProblems(parsed, { needsQuestions: true, profile });
      if (expanding && parsed.questions.length < 3) problems.push("Include at least three open questions.");
      if (own && (!parsed.title || !parsed.mechanism)) {
        problems.push("title and mechanism are required for a lead the member typed in.");
      }
      return problems;
    },
  });

  const parsed = parseDossier(session.output);
  const usage = { searches: session.searches, cost_usd: session.cost_usd };

  // The dossier may place a lead that had no lane (one the member typed in).
  const lead =
    !opportunity.lead.lane && parsed.lane ? { ...opportunity.lead, lane: parsed.lane } : null;

  const breaks = parsed.dossier.rules.breaks;
  // A public listing can be checked by research, but the member has not
  // run the proposed test. Only a later update can establish that it worked.
  const access = parsed.card.uncertain.access;
  const lostRoute = checkBuyer && (access.state === "open" || !access.note.trim());
  if (checkBuyer && access.state === "backed") {
    parsed.card.uncertain.access = {
      state: "partly_backed",
      note: "There is a public route to buyers. You still need to test whether they will pay.",
    };
  }
  // Research can sharpen the title and the weekly task after the first review.
  const history = staged
    ? withPreviewLeads(await listOpportunityBriefs(), await listRoundJobs(
      job.night ?? nightOf(), job.payload.auditOnly === true, scoutSlot(job.payload)?.auditRevision))
    : !own && parsed.outcome === "ready" && !breaks.length ? await listOpportunityBriefs() : [];
  const duplicate = !own && parsed.outcome === "ready" && !breaks.length && repeatsWork(
    parsed.title || opportunity.title, parsed.card.you_would,
    history.filter(o => o.id !== opportunity.id),
  );
  if (parsed.outcome === "reject" || breaks.length > 0 || duplicate || lostRoute) {
    const reason =
      (duplicate ? "The finished card repeats a previous title or weekly role." : "") ||
      (breaks.length > 0 ? breakReason(breaks) : "") ||
      parsed.reject_reason ||
      (lostRoute ? "The dossier did not establish a usable route to a first buyer." : "") ||
      "The research did not hold up.";
    if (expanding) {
      await finishExpansion(opportunity.id, {outcome:"reject",reason});
      return {outcome:"reject",reason,...usage};
    }
    if (!staged) await updateOpportunity(opportunity.id, {
      status: "rejected",
      rejected_reason: reason,
      ...(own && parsed.title ? { title: parsed.title } : {}),
      ...(lead ? { lead } : {}),
    });
    const retry = !own && await retryLane(job, opportunity.title + ". " + reason);
    return { outcome: "reject", reason, retry, broke_rule: breaks.length > 0, ...usage };
  }

  if (expanding) {
    if (parsed.questions.length < 3) throw new Error("Incomplete investigation questions.");
    const saved = await finishExpansion(opportunity.id, parsed);
    if (!saved) return {skipped:"The member moved this idea during research.",...usage};
    try { await enqueueCover(opportunity.id); } catch { /* The nightly cover check will retry. */ }
    return {outcome:"expanded",questions:parsed.questions.length,...usage};
  }
  // Reviewed batches stay in the private job queue, including questions and
  // contact drafts. Do not publish or notify while the set is incomplete.
  if (staged) return { outcome: "review", draft: parsed, removed_urls: session.blanked_urls, ...usage };

  if (!own && scoutSlot(job.payload) && !viewJourney(await getJourney()).scouting) {
    return { skipped: "Exploration ended during research.", ...usage };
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
    ...(lead ? { lead } : {}),
    ...(kit ? { contact_kit: kit, contact_sent_at: null } : {}),
  };
  await updateOpportunity(opportunity.id, patch);
  // Its name and its photograph come next, ahead of the night's other research.
  try {
    await enqueueCover(opportunity.id);
  } catch (error) {
    console.error("engine: could not queue the cover", error instanceof Error ? error.message : error);
  }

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
    bends: parsed.dossier.rules.bends.length,
    away: parsed.card.away.verdict,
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
    system: systemPrompt(profile, await engineContext()),
    user: refreshPrompt({ opportunity, questions, knowledge }),
    tool: REFRESH_TOOL,
    maxSearches: 0,
    maxTokens: 32000,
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
        { needsQuestions: false, profile },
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
    before.keep.amount !== after.keep.amount ||
    before.away.verdict !== after.away.verdict;

  // A refresh never drops an opportunity by itself. When the new answers show it
  // now breaks a deal-breaker, it says so and the member decides.
  const breaks = parsed.dossier.rules.breaks;
  const nowBreaks = breaks.length > 0 && opportunity.dossier.rules.breaks.length === 0;
  const note = nowBreaks
    ? breakReason(breaks).replace("Breaks a deal-breaker:", "This now breaks one of your deal-breakers:")
    : opportunity.status === "set_aside" && stateChanged
      ? parsed.what_changed ||
        "New information changed what is known about the money, the access or running without you."
      : "";

  if (note) {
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
    now_breaks_rule: nowBreaks,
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
    system: systemPrompt(profile, await engineContext()),
    user: questionPrompt({ opportunity, question }),
    tool: ANSWER_TOOL,
    maxSearches: SEARCHES.question,
    maxTokens: 12000,
    blockedDomains: settings.blocked_domains,
    budgetMs,
  });

  const parsed = parseAnswer(session.output);
  const pages = parsed.sources.filter((s) => s.url);
  // An answer counts only when a page from this session stands behind it.
  const found = parsed.found && parsed.answer.length > 0 && pages.length > 0;
  const searched = { last_searched_at: nowIso(), web_attempts: question.web_attempts + 1 };
  const usage = { searches: session.searches, cost_usd: session.cost_usd };
  const stale = { skipped: "The question changed during the search.", ...usage };

  if (found) {
    const applied = await applyWebResult(question, {
      ...searched,
      status: "answered",
      answer: parsed.answer,
      answer_backing: parsed.backing,
      answer_sources: pages,
      answered_by: "engine",
      answered_at: nowIso(),
    });
    if (!applied) return stale;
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
    const applied = await applyWebResult(question, { ...searched, nights_without_news: nights });
    if (!applied) return stale;
    return { found: false, nights_without_news: nights, ...usage };
  }

  // Two nights with nothing new: stop searching and move it to who can answer.
  const moved = stopRuleText(parsed.next_route);
  const applied = await applyWebResult(question, {
    ...searched,
    nights_without_news: nights,
    route: parsed.next_route,
    moved_note: moved,
  });
  if (!applied) return stale;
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
    system: systemPrompt(profile, await engineContext()),
    user: contactPrompt({
      opportunity,
      question: target,
      otherOpen: questions.filter((q) => q.status === "open" && q.id !== target.id),
    }),
    tool: CONTACT_TOOL,
    maxSearches: 0,
    maxTokens: 10000,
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

// ---------- portrait ----------

/** The engine reads this many reactions for the portrait, newest first. */
const PORTRAIT_READS = 120;

async function runPortrait(job: Job, budgetMs: number): Promise<JobResult> {
  const [{ profile }, { reactions, current, total, titles, context }] = await Promise.all([
    getProfile(),
    learningSnapshot(PORTRAIT_READS),
  ]);
  if (reactions.length === 0) {
    // Reversing the last decision removes the evidence. Record the log position
    // so the nightly planner does not buy the same empty rewrite again.
    if (total > 0) await savePortrait({
      ...current, text: "", signals: [], question: null, approved_at: null, reactions: total, updated_at: nowIso(),
    }, current.updated_at);
    return { skipped: "There are no current reactions." };
  }

  // Each opportunity the member reacted to gets a short reference, so a pattern
  // can say which ones it comes from and the map can draw that thread.
  const refs = new Map<string, string>();
  for (const reaction of [...reactions].reverse()) {
    const id = reaction.opportunity_id;
    if (id && !refs.has(id)) refs.set(id, `I${refs.size + 1}`);
  }
  const idOf = new Map([...refs.entries()].map(([id, ref]) => [ref, id]));
  for (const [id, ref] of refs) titles.set(id, `${ref}: ${titles.get(id) ?? "Unknown opportunity"}`);
  const answered = reactions
    .filter((r) => r.kind === "answer" && r.question)
    .map((r) => r.question as string);
  const asked = [...answered, ...(current.question ? [current.question] : [])];

  const session = await runSession({
    kind: "portrait",
    jobId: job.id,
    night: job.night ?? nightOf(),
    // The reactions are in the task itself, so the context block would only repeat them.
    system: systemPrompt(profile, { ...context, learned: "" }),
    user: portraitPrompt({ reactions, titles, current, asked: [...new Set(asked)] }),
    tool: PORTRAIT_TOOL,
    maxSearches: 0,
    maxTokens: 12000,
    budgetMs,
    validate: (output) => {
      const parsed = parsePortrait(output);
      const problems: string[] = [];
      if (!parsed.text) problems.push("text is empty.");
      if (refs.size && parsed.signals.length === 0) problems.push("signals needs at least one pattern.");
      return problems;
    },
  });

  const parsed = parsePortrait(session.output);
  const stale = { skipped: "Feedback changed during the rewrite.", cost_usd: session.cost_usd };
  if (await countReactions() !== total) return stale;
  const sameText = parsed.text.trim() === current.text.trim();
  // A new question replaces the one that is waiting. Without a new one, the one
  // that is waiting stays until the member answers it. Nothing is asked twice.
  const fresh =
    parsed.question && !asked.some((q) => sameTitle(q, parsed.question ?? "")) ? parsed.question : null;
  const waiting =
    current.question && !answered.some((q) => sameTitle(q, current.question ?? ""))
      ? current.question
      : null;
  const signals = parsed.signals.flatMap(signal => {
    const ids = signal.ideas.map(ref => idOf.get(ref)).filter((id): id is string => Boolean(id));
    const cited = reactions.filter(r => r.opportunity_id && ids.includes(r.opportunity_id));
    const reasons = new Set(cited.flatMap(r => [...r.reasons, ...(r.concerns ?? [])]));
    if (!ids.length || signal.reasons.some(reason => !reasons.has(reason))) return [];
    return [{ ...signal, ideas: ids }];
  });
  const saved = await savePortrait({
    text: parsed.text,
    signals,
    question: fresh ?? waiting,
    reactions: total,
    updated_at: nowIso(),
    // A "yes" covers the text it was given for. New text needs a new one.
    approved_at: sameText ? current.approved_at : null,
  }, current.updated_at);
  if (saved === false) return stale;
  return { written: true, reactions: total, signals: signals.length, cost_usd: session.cost_usd };
}

// ---------- launch plan ----------

async function runLaunchPlan(job: Job, budgetMs: number): Promise<JobResult> {
  const opportunity = job.opportunity_id ? await getOpportunity(job.opportunity_id) : null;
  if (!opportunity) return { skipped: "The opportunity no longer exists." };
  const journey = await getJourney();
  if (journey.chosen_id !== opportunity.id) {
    return { skipped: "This is no longer the one the member picked." };
  }
  const [{ profile }, questions, knowledge, reactions, context] = await Promise.all([
    getProfile(),
    listQuestions(opportunity.id),
    listKnowledgeNotes(opportunity.id),
    listReactions({ opportunityId: opportunity.id, limit: 60 }),
    engineContext(),
  ]);

  const session = await runSession({
    kind: "launch_plan",
    jobId: job.id,
    night: job.night ?? nightOf(),
    system: systemPrompt(profile, context),
    user: launchPrompt({
      opportunity,
      questions,
      knowledge,
      reactions,
      journey,
      view: viewJourney(journey),
    }),
    tool: LAUNCH_TOOL,
    maxSearches: 0,
    maxTokens: 14000,
    budgetMs,
    validate: (output) => {
      const plan = parseLaunchPlan(output);
      const problems: string[] = [];
      if (plan.this_week.length < 3) problems.push("this_week needs three to five actions.");
      if (plan.weeks.length === 0) problems.push("weeks needs at least one block after the first week.");
      if (!plan.first_payment) problems.push("first_payment is empty.");
      if (plan.stop_if.length === 0) problems.push("stop_if needs at least one sign.");
      return problems;
    },
  });

  const plan = { ...parseLaunchPlan(session.output), written_at: nowIso() };
  await updateOpportunity(opportunity.id, { launch_plan: plan });
  return { written: true, actions: plan.this_week.length, cost_usd: session.cost_usd };
}

// ---------- entry ----------

// ---------- cover ----------

const NO_COVER: Cover = { name: "", scene: "", image: null, image_at: null, model: null };

/**
 * Gives an opportunity its short name and its photograph. The words are saved
 * before the picture is asked for, so a picture that fails does not lose them.
 * Without an image key it stops after the words and says so.
 */
async function runCover(job: Job, budgetMs: number): Promise<JobResult> {
  const opportunity = job.opportunity_id ? await getOpportunity(job.opportunity_id) : null;
  if (!opportunity) return { skipped: "The opportunity no longer exists." };
  if (opportunity.status === "researching" || opportunity.status === "rejected") {
    return { skipped: `There is no dossier yet (status ${opportunity.status}).` };
  }
  const startedAt = Date.now();
  const night = job.night ?? nightOf();
  const redo = job.payload.redo === true;
  let cover: Cover = opportunity.cover ?? NO_COVER;
  let cost = 0;

  if (redo || !cover.name || !cover.scene) {
    const [{ profile }, settings, shown] = await Promise.all([
      getProfile(),
      getSettings(),
      listOpportunities(["ready", "working"]),
    ]);
    const others = shown
      .filter((o) => o.id !== opportunity.id && o.cover?.scene)
      .slice(0, 8)
      .map((o) => `${o.cover?.name}: ${firstSentence(o.cover?.scene ?? "")}`);
    const session = await runSession({
      kind: "cover",
      jobId: job.id,
      night,
      system: systemPrompt(profile),
      user: coverPrompt({
        opportunity,
        previous: redo ? cover.scene : "",
        person: settings.picture_person.trim().slice(0, 160),
        others,
      }),
      tool: COVER_TOOL,
      maxSearches: 0,
      maxTokens: 6000,
      budgetMs,
      validate: (output) => {
        const parsed = parseCover(output);
        const problems: string[] = [];
        if (!parsed.name) problems.push("name is empty.");
        if (parsed.name.split(/\s+/).length > 5) problems.push("name is longer than four words.");
        if (parsed.scene.length < 120) problems.push("scene is too short to make a photograph from.");
        return problems;
      },
    });
    const parsed = parseCover(session.output);
    // Another picture keeps the name the member already knows it by.
    cover = { ...cover, name: cover.name || parsed.name, scene: parsed.scene };
    cost += session.cost_usd;
    await updateOpportunity(opportunity.id, { cover });
  }

  if (!config.openaiKey) {
    return { cover: true, image: false, note: "The image key is not set.", cost_usd: cost };
  }
  if (cover.image && !redo) {
    return { cover: true, image: true, note: "It already has a photograph.", cost_usd: cost };
  }

  const photo = await makePhotograph({
    scene: cover.scene,
    jobId: job.id,
    night,
    budgetMs: budgetMs - (Date.now() - startedAt),
  });
  const replaced = cover.image;
  const address = await saveCoverImage(opportunity.id, photo.bytes);
  cover = { ...cover, image: address, image_at: nowIso(), model: photo.model };
  await updateOpportunity(opportunity.id, { cover });
  if (replaced) {
    try {
      await removeCoverImage(replaced);
    } catch (error) {
      console.error("engine: could not remove the old photograph", error instanceof Error ? error.message : error);
    }
  }
  return { cover: true, image: true, model: photo.model, cost_usd: cost + photo.cost_usd };
}

export async function runJob(job: Job, budgetMs: number): Promise<JobResult> {
  // An audit uses the same paid path, but cannot dispatch a production job.
  if (job.payload?.auditOnly === true && (job.payload.holdForReview !== true ||
    !scoutSlot(job.payload) || job.opportunity_id || job.payload.refresh || job.payload.own ||
    (job.kind !== "scout" && job.kind !== "dossier"))) {
    return { skipped: "Invalid audit job." };
  }
  // The member may have closed the journey while the worker claimed this job.
  if ((await getJourney()).done_at) return { skipped: "The 90 days are closed." };
  switch (job.kind) {
    case "scout":
      return job.payload.supply === true ? buildSupply(job, budgetMs) : runScout(job, budgetMs);
    case "dossier":
      return job.payload.refresh === true
        ? runDossierRefresh(job, budgetMs)
        : runDossierBuild(job, budgetMs);
    case "question":
      return runQuestion(job, budgetMs);
    case "contact_kit":
      return runContactKit(job, budgetMs);
    case "portrait":
      return runPortrait(job, budgetMs);
    case "launch_plan":
      return runLaunchPlan(job, budgetMs);
    case "cover":
      return runCover(job, budgetMs);
    default:
      throw new Error(`Unknown kind of job: ${String(job.kind)}`);
  }
}
