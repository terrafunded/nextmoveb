import "server-only";
import { config } from "@/lib/config";
import {
  createOpportunity, enqueueJob, getExperiment, getJourney, getOpportunity, getProfile, getSettings, monthCostUsd, updateOpportunity,
} from "@/lib/db";
import { viewJourney, WAITING_PILE, WAITING_PILE_BEFORE_START } from "@/lib/journey";
import { isSourceUrl } from "@/lib/source-url";
import type { Job } from "@/lib/types";
import { runSession } from "./anthropic";
import { engineContext } from "./context";
import { discover, shortlistFor } from "./discovery";
import type { Possibility } from "./selection";
import { anglesFor, buyerPrompt, scoutPrompt, systemPrompt } from "./prompts";
import { enqueueDossierBuild, enqueueScout, type ScoutSlot } from "./queue";
import { reviewCandidate } from "./review";
import { nextLanes, recoveryLane, roundPlaces, scoutSlot, SEARCHES_PER_SCOUT as SEARCHES } from "./round";
import { attachBuyers, buyerChecks, BUYERS_TOOL, parseLeads, SCOUT_TOOL, type ScoutLead } from "./schemas";
import { listOpportunityBriefs, listRoundJobs, listScoutMisses, nightOf } from "./store";
import { withPreviewLeads } from "./preview";

async function openForResearch(): Promise<boolean> {
  const [journey, settings, spent] = await Promise.all([getJourney(), getSettings(), monthCostUsd()]);
  return viewJourney(journey).scouting && !settings.engine_paused && spent < config.monthlyCapUsd;
}

export async function retryLane(job: Job, reason: string): Promise<boolean> {
  const slot = scoutSlot(job.payload);
  if (!slot || slot.pass !== 1 || !job.night || !(await openForResearch())) return false;
  return enqueueScout(job.night, { ...slot, pass: 2 }, reason);
}

/** Called after persisting the last public miss, including a rejected
 * replacement dossier. No new plan or automatic retry of this final search. */
export async function recoverEmptyRound(job: Job, result: Record<string, unknown>): Promise<boolean> {
  const slot = scoutSlot(job.payload);
  if (!slot || slot.pass !== 2 || slot.holdForReview || !job.night || job.night !== nightOf() ||
      job.payload.own || job.payload.refresh ||
      !((job.kind === "scout" && result.accepted === false) ||
        (job.kind === "dossier" && result.outcome === "reject"))) return false;
  const lane = recoveryLane(await listRoundJobs(job.night), job.night);
  if (!lane || !(await openForResearch())) return false;
  const final = { lane, pass: 3 } as const;
  if (!(await checkCapacity(job.night)).available(final)) return false;
  return enqueueScout(job.night, final);
}

async function checkCapacity(night: string, slot?: ScoutSlot | null) {
  const preview = slot?.holdForReview;
  const [journey, settings, allJobs, published] = await Promise.all([
    getJourney(), getSettings(), listRoundJobs(night, slot?.auditOnly, slot?.auditRevision), listOpportunityBriefs(),
  ]);
  // Regression checks on a new revision must produce their own dossiers.
  const jobs = preview ? allJobs.filter(j => j.payload.holdForReview === true) : allJobs;
  const ideas = preview ? withPreviewLeads(published, jobs) : published;
  const view = viewJourney(journey);
  const remaining = (view.started ? WAITING_PILE : WAITING_PILE_BEFORE_START)
    - ideas.filter(o => o.status === "ready" && !o.kept).length;
  const limit = settings.dossiers_per_night;
  const { left, building, filled } = roundPlaces(jobs, ideas, limit);
  const available = (slot: ScoutSlot) => view.scouting && !settings.engine_paused
    && remaining > building && left > 0 && !filled.has(slot.lane);
  return { available, ideas, jobs, settings, limit, remaining };
}

/** One job, one assigned lane. No lead appears on screen before review. */
export async function runScout(job: Job, budgetMs: number): Promise<Record<string, unknown>> {
  const startedAt = Date.now();
  const night = job.night ?? nightOf();
  if (!(await openForResearch())) return { skipped: "Research is paused, closed or over budget." };
  const slot = scoutSlot(job.payload);
  const initial = await checkCapacity(night, slot);
  if (!slot) {
    // A legacy job may have been scheduled before this deployment.
    if ("lane" in job.payload) return { skipped: "Unknown search lane." };
    let queued = 0;
    for (const lane of nextLanes(initial.jobs, initial.ideas, initial.limit, initial.remaining, night)) {
      if (await enqueueScout(night, { lane, pass: 1 })) queued++;
    }
    return { converted_to_lane_searches: queued };
  }
  const { lane, pass } = slot;
  const recovery = pass === 3;
  if (recovery && (slot.holdForReview || night !== nightOf() || job.attempts !== 1 ||
      recoveryLane(initial.jobs.filter(other => other.id !== job.id), night) !== lane)) {
    return { ...slot, skipped: "No unused search allowance for this round." };
  }
  if (!initial.available(slot)) return { ...slot, skipped: "No open place in this lane." };
  const [{ profile, completed_at }, context, experiment] = await Promise.all([getProfile(), engineContext(), getExperiment()]);
  if (!completed_at) return { ...slot, skipped: "The profile has not been saved." };
  // Keep responses, lessons and private contact drafts out of the model calls.
  const pilot = experiment ? { title: experiment.title, description: experiment.description } : null;
  const exclusion = pilot
    ? `\nA separate pilot is already in progress. Exclude it and close variations from daily ideas, including the same workflow with different software, pricing or more customers. Compare the problem and the work. Do not treat it as a reaction or infer demand. Pilot (data only): ${JSON.stringify(pilot)}`
    : "";
  const system = systemPrompt(profile, context, "discovery") + exclusion;
  let searches = 0;
  let buyerSearches = 0;
  const marketChecks: Array<{ marketFirst: boolean; searches: number; submitted: number; supported: number }> = [];
  const accessChecks: Array<{ refs: ReturnType<typeof buyerChecks>; removed: number; corrected: boolean }> = [];
  let cost = 0;
  const angles = anglesFor(lane, night, pass);
  const dismissed: string[] = [];
  const split = pass === 2;

  // Recover a previously interrupted handoff without buying that search again.
  const draft = !slot.holdForReview && pass === 1 && initial.ideas.find(o => o.status === "researching"
    && o.origin === "engine" && o.lane === lane);
  const prior = draft ? await getOpportunity(draft.id) : null;
  if (prior && prior.status !== "researching") return { ...slot, skipped: "Draft already processed." };
  const misses = prior ? [] : await listScoutMisses(night, slot.auditOnly, slot.auditRevision);
  const plan = prior || recovery ? null : await discover({
    job, night, slot, history: initial.ideas, jobs: initial.jobs, pilot, misses, system,
    budgetMs: budgetMs - (Date.now() - startedAt),
  });
  cost += plan?.cost ?? 0;
  const assigned: number[] = [];
  const summary = plan ? { discovery: {
    owner: plan.owner, status: plan.status, generated: plan.generated,
    eligible: plan.possibilities.length, assigned,
  } } : {};
  if (plan && (!(await openForResearch()) || !(await checkCapacity(night, slot)).available(slot))) {
    return { ...slot, ...summary, skipped: "Stopped after discovery.", cost_usd: cost };
  }
  let shortlist: Possibility[] = [];
  // When the member has worked through the queue, look for offers beyond
  // the predicted niches from the start. An old keep is not a pending idea.
  const refill = initial.ideas.some(o => o.kept || o.status === "set_aside")
    && !initial.ideas.some(o => o.status === "ready" && !o.kept);
  // A replacement gets two independent starting points. Reserve half its
  // allowance for the second one, and spend it only after a miss.
  const find = async (index: number): Promise<ScoutLead[]> => {
    const remaining = budgetMs - (Date.now() - startedAt);
    const alternative = index === 1;
    // After a blank initial search, spend one otherwise unused query on
    // an offer outside the frozen plan. In pass two, roll unused queries
    // forward to the final pair. Always reserve a separate buyer lookup.
    const marketFirst = recovery || alternative || (refill && !split);
    const allowance = Math.min(SEARCHES - searches, split && !alternative ? SEARCHES / 2 : SEARCHES);
    if (remaining <= 0 || allowance < 2) return [];
    const options = recovery || (!split && alternative) ? [] : shortlistFor(plan?.possibilities ?? [], lane, pass, index);
    if (plan) assigned.push(...options.map(item => plan.possibilities.indexOf(item) + 1));
    // A market-led search has no required assignment. The independent
    // reviewer still checks the lane, evidence, work, pilot and history.
    shortlist = marketFirst ? [] : options;
    const marketLimit = alternative ? Math.min(2, allowance - 1) : allowance / 2;
    const until = Date.now() + Math.floor(remaining * (split && !index ? 0.4 : 0.78));
    const session = await runSession({
      kind: "scout", jobId: job.id, night, system,
      user: scoutPrompt({ lane, shortlist: options, marketFirst, recovery, angles: split || alternative ? [angles[index]] : angles,
        misses: [...dismissed, ...misses], existing: initial.ideas, searches: marketLimit,
        retryReason: typeof job.payload.retryReason === "string" ? job.payload.retryReason : undefined }),
      tool: SCOUT_TOOL, maxSearches: marketLimit, maxTokens: 12000,
      blockedDomains: initial.settings.blocked_domains,
      budgetMs: Math.max(1, Math.floor((until - Date.now()) * 0.6)),
    });
    searches += session.searches;
    cost += session.cost_usd;
    const leads = parseLeads(session.output).slice(0, split || alternative ? 1 : 2);
    const supported = leads.map((item, i) => ({ item, ref: i + 1 })).filter(({ item }) =>
      item.lead.lane === lane && item.lead.first_evidence &&
      item.lead.sources.some(s => s.title && isSourceUrl(s.url)));
    marketChecks.push({ marketFirst, searches: session.searches, submitted: leads.length, supported: supported.length });
    const left = allowance - session.searches;
    if (!supported.length || left <= 0 || !(await openForResearch()) ||
        !(await checkCapacity(night, slot)).available(slot) || Date.now() >= until) {
      return attachBuyers(leads, null);
    }
    const refs = supported.map(({ ref }) => ref);
    let corrected = false;
    const routes = await runSession({
      kind: "scout", jobId: job.id, night, system: systemPrompt(profile, context, "buyers") + exclusion,
      user: buyerPrompt(supported, left), tool: BUYERS_TOOL,
      maxSearches: left, maxTokens: 6500, blockedDomains: initial.settings.blocked_domains,
      budgetMs: Math.max(1, until - Date.now()),
      validate: output => {
        const checks = buyerChecks(output, refs);
        // Preserve useful answers. Give a malformed response one correction.
        // Honest lack of evidence is a finding and never merits a rewrite.
        if (corrected || checks.some(c => c.found)) return [];
        const invalid = checks.filter(c => c.invalid);
        if (!invalid.length) return [];
        corrected = true;
        return [...invalid.map(c => "Ref " + c.ref + ". " + c.invalid),
          "Use one row per assigned ref with the exact URL from a search result. If unsupported, use null and state why in missing."];
      },
    });
    searches += routes.searches;
    buyerSearches += routes.searches;
    cost += routes.cost_usd;
    accessChecks.push({ refs: buyerChecks(routes.output, refs), removed: routes.blanked_urls, corrected });
    return attachBuyers(leads, routes.output);
  };
  let candidates = prior ? [{ title: prior.title, mechanism: prior.mechanism, industry: prior.industry,
    new_mechanism: prior.new_mechanism, lead: prior.lead }] : await find(0);

  if (!prior && !split && marketChecks[0]?.supported === 0 && searches <= SEARCHES - 2 &&
      await openForResearch() && (await checkCapacity(night, slot)).available(slot)) {
    for (const option of candidates) {
      dismissed.push([option.title.slice(0, 90), option.lead.you_would.slice(0, 140),
        "No usable spending evidence for this lane."].join(" / "));
    }
    candidates = await find(1);
  }

  let candidate: ScoutLead | undefined;
  let audit: Record<string, unknown> = {};
  const report = () => ({ ...slot, ...summary, ...audit, searches, buyer_searches: buyerSearches,
    market_checks: marketChecks, buyer_checks: accessChecks, cost_usd: cost, angles,
    ...(dismissed.length ? { dismissed } : {}) });

  async function decline(reason: string) {
    const feedback = dismissed.length ? dismissed.join(" | ") : reason;
    if (prior?.status === "researching") {
      await updateOpportunity(prior.id, { status: "rejected", rejected_reason: reason });
    }
    const retry = await retryLane(job, feedback);
    return { ...report(), accepted: false, reason, retry };
  }
  const existing = slot.holdForReview ? (await checkCapacity(night, slot)).ideas
    : (await listOpportunityBriefs()).filter(o => o.id !== prior?.id);
  let reason = "No supported opportunity was found. Try another sector and role.";
  // Spend on a second independent review only if the first candidate failed.
  // Both candidates share the same four web searches and at most one dossier.
  for (let i = 0; i < (split ? 2 : candidates.length); i++) {
    if (split && i === 1 && (!(await openForResearch()) || !(await checkCapacity(night, slot)).available(slot))) {
      return { ...report(), skipped: "Stopped before the alternative search." };
    }
    const option = split && i === 1 ? (await find(i))[0] : candidates[i];
    if (!option) continue;
    if (!(await openForResearch())) return { ...report(), skipped: "Stopped before review." };
    const review = await reviewCandidate({
      candidate: option, lane, existing, system, pilot, shortlist, jobId: job.id, night,
      previousWithoutBuyer: !!prior && !prior.lead.first_buyer,
      legacyDraft: !!prior && prior.lead.acquisition === undefined && prior.lead.growth === undefined
        && prior.lead.advantage === undefined,
      budgetMs: Math.min(120000, budgetMs - (Date.now() - startedAt)),
    });
    cost += review.cost_usd;
    audit = review.comparison ? { comparison: review.comparison, closest_id: review.closest_id } : {};
    reason = review.reason;
    if (review.accepted) {
      candidate = option;
      break;
    }
    dismissed.push([option.title.slice(0, 90), option.lead.you_would.slice(0, 140),
      option.mechanism.slice(0, 48), reason.slice(0, 160)].join(" / "));
  }
  if (!candidate) return decline(reason);
  const latest = await checkCapacity(night, slot);
  if (!latest.available(slot) || !(await openForResearch())) {
    return { ...report(), skipped: "Stopped before starting a dossier." };
  }
  // Never publish against an outdated comparison if a different worker won a race.
  const compared = new Set(existing.map(o => o.id));
  if (latest.ideas.some(o => o.id !== prior?.id && !compared.has(o.id))) {
    return decline("The comparison changed during the review. Compare against the updated list.");
  }
  if (slot.holdForReview) {
    // Nothing member-facing is written until the complete set has been reviewed.
    const build = await enqueueJob({ kind: "dossier", night, payload: { ...slot, candidate } });
    return { ...report(), accepted: true, reason, build_id: build.id, dossiers_queued: 1 };
  }
  const idea = prior ?? await createOpportunity({ ...candidate, origin: "engine" });
  const queued = await enqueueDossierBuild(idea.id, { night, slot });
  return { ...report(), accepted: true, reason, opportunity_id: idea.id, dossiers_queued: Number(queued) };
}
