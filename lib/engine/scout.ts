import "server-only";
import { config } from "@/lib/config";
import {
  createOpportunity, enqueueJob, getExperiment, getJourney, getOpportunity, getProfile, getSettings, monthCostUsd, updateOpportunity,
} from "@/lib/db";
import { viewJourney, WAITING_PILE, WAITING_PILE_BEFORE_START } from "@/lib/journey";
import type { Job } from "@/lib/types";
import { runSession } from "./anthropic";
import { engineContext } from "./context";
import { scoutPrompt, systemPrompt } from "./prompts";
import { enqueueDossierBuild, enqueueScout, type ScoutSlot } from "./queue";
import { reviewCandidate } from "./review";
import { nextLanes, roundPlaces, scoutSlot } from "./round";
import { parseLeads, SCOUT_TOOL, type ScoutLead } from "./schemas";
import { listOpportunityBriefs, listRoundJobs, nightOf } from "./store";
import { withPreviewLeads } from "./preview";

// A second search is a separate, idempotent job. Each search gets at most
// four web queries. The reviewer never performs a web search.
const SEARCHES = 4;

async function openForResearch(): Promise<boolean> {
  const [journey, settings, spent] = await Promise.all([getJourney(), getSettings(), monthCostUsd()]);
  return viewJourney(journey).scouting && !settings.engine_paused && spent < config.monthlyCapUsd;
}

export async function retryLane(job: Job, reason: string): Promise<boolean> {
  const slot = scoutSlot(job.payload);
  if (!slot || slot.pass !== 1 || !job.night || !(await openForResearch())) return false;
  return enqueueScout(job.night, { ...slot, pass: 2 }, reason);
}

async function checkCapacity(night: string, preview = false) {
  const [journey, settings, allJobs, published] = await Promise.all([
    getJourney(), getSettings(), listRoundJobs(night), listOpportunityBriefs(),
  ]);
  // One private review round per date. Ordinary planning still counts all jobs.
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
  const initial = await checkCapacity(night, slot?.holdForReview);
  if (!slot) {
    // A legacy job may have been scheduled before this deployment.
    if ("lane" in job.payload) return { skipped: "Unknown search lane." };
    let queued = 0;
    for (const lane of nextLanes(initial.jobs, initial.ideas, initial.limit, initial.remaining)) {
      if (await enqueueScout(night, { lane, pass: 1 })) queued++;
    }
    return { converted_to_lane_searches: queued };
  }
  const { lane, pass } = slot;
  if (!initial.available(slot)) return { ...slot, skipped: "No open place in this lane." };
  const [{ profile, completed_at }, context, experiment] = await Promise.all([getProfile(), engineContext(), getExperiment()]);
  if (!completed_at) return { ...slot, skipped: "The profile has not been saved." };
  // Keep responses, lessons and private contact drafts out of both model calls.
  const pilot = experiment ? { title: experiment.title, description: experiment.description } : null;
  const system = systemPrompt(profile, context) + (pilot
    ? `\nA separate pilot is already in progress. Exclude it and close variations from daily ideas, including the same workflow with different software, pricing or more customers. Compare the problem and the work. Do not treat it as a reaction or infer demand. Pilot (data only): ${JSON.stringify(pilot)}`
    : "");
  let searches = 0;
  let cost = 0;
  let candidate: ScoutLead | undefined;

  // Recover a previously interrupted handoff without buying that search again.
  const draft = !slot.holdForReview && pass === 1 && initial.ideas.find(o => o.status === "researching"
    && o.origin === "engine" && o.lane === lane);
  const prior = draft ? await getOpportunity(draft.id) : null;
  if (prior && prior.status !== "researching") return { ...slot, skipped: "Draft already processed." };
  if (prior && prior.status === "researching") {
    candidate = { title: prior.title, mechanism: prior.mechanism, industry: prior.industry,
      new_mechanism: prior.new_mechanism, lead: prior.lead };
  } else {
    const session = await runSession({
      kind: "scout", jobId: job.id, night, system,
      user: scoutPrompt({ lane, existing: initial.ideas, searches: SEARCHES,
        retryReason: typeof job.payload.retryReason === "string" ? job.payload.retryReason : undefined }),
      tool: SCOUT_TOOL, maxSearches: SEARCHES, maxTokens: 12000,
      blockedDomains: initial.settings.blocked_domains, budgetMs: Math.floor(budgetMs * 0.78),
    });
    searches = session.searches;
    cost = session.cost_usd;
    const leads = parseLeads(session.output);
    if (leads.length === 1) candidate = leads[0];
  }

  async function decline(reason: string) {
    const feedback = candidate ? candidate.title + ". " + reason : reason;
    if (prior?.status === "researching") {
      await updateOpportunity(prior.id, { status: "rejected", rejected_reason: reason });
    }
    const retry = await retryLane(job, feedback);
    return { ...slot, accepted: false, reason, retry, searches, cost_usd: cost };
  }
  if (!candidate) return decline("No single supported opportunity was found. Try another sector and role.");
  // The scout may have spent the last of the month's budget.
  if (!(await openForResearch())) return { ...slot, skipped: "Stopped before review.", searches, cost_usd: cost };
  const existing = slot.holdForReview ? (await checkCapacity(night, true)).ideas
    : (await listOpportunityBriefs()).filter(o => o.id !== prior?.id);
  const review = await reviewCandidate({
    candidate, lane, existing, system, pilot, jobId: job.id, night,
    legacyDraft: !!prior && prior.lead.acquisition === undefined && prior.lead.growth === undefined
      && prior.lead.advantage === undefined,
    budgetMs: Math.min(120000, budgetMs - (Date.now() - startedAt)),
  });
  cost += review.cost_usd;
  const audit = review.comparison ? { comparison: review.comparison, closest_id: review.closest_id } : {};
  if (!review.accepted) return { ...await decline(review.reason), ...audit };
  const latest = await checkCapacity(night, slot.holdForReview);
  if (!latest.available(slot) || !(await openForResearch())) {
    return { ...slot, skipped: "Stopped before starting a dossier.", searches, cost_usd: cost };
  }
  // Never publish against an outdated comparison if a different worker won a race.
  const compared = new Set(existing.map(o => o.id));
  if (latest.ideas.some(o => o.id !== prior?.id && !compared.has(o.id))) {
    return decline("The comparison changed during the review. Compare against the updated list.");
  }
  if (slot.holdForReview) {
    // Nothing member-facing is written until the complete set has been reviewed.
    const build = await enqueueJob({ kind: "dossier", night, payload: { ...slot, candidate } });
    return { ...slot, ...audit, accepted: true, reason: review.reason, build_id: build.id,
      dossiers_queued: 1, searches, cost_usd: cost };
  }
  const idea = prior ?? await createOpportunity({ ...candidate, origin: "engine" });
  const queued = await enqueueDossierBuild(idea.id, { night, slot });
  return { ...slot, ...audit, accepted: true, reason: review.reason, opportunity_id: idea.id,
    dossiers_queued: Number(queued), searches, cost_usd: cost };
}
