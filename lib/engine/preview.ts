import "server-only";
import { parseLeads } from "./schemas";
import { scoutSlot } from "./round";
import type { OpportunityBrief, RoundJob } from "./store";

/** Only a server-queued dossier can use an unpublished lead. */
export function previewLead(job: Pick<RoundJob, "kind" | "payload" | "opportunity_id">) {
  const slot = scoutSlot(job.payload);
  if (!slot?.holdForReview || job.kind !== "dossier" || job.opportunity_id || job.payload.own) return null;
  const raw = job.payload.candidate as Record<string, unknown> | undefined;
  if (!raw || !raw.lead || typeof raw.lead !== "object") return null;
  const [candidate] = parseLeads({ leads: [{ ...raw, ...raw.lead }] });
  return candidate?.lead.lane === slot.lane ? candidate : null;
}

/** Give later searches the same comparisons as a published set, including
 * unsuccessful drafts, without adding any of them to the member's list. */
export function withPreviewLeads(published: OpportunityBrief[], jobs: RoundJob[]) {
  const ideas = [...published];
  for (const job of jobs) {
    const candidate = previewLead(job);
    if (!candidate || ideas.some(o => o.id === job.id)) continue;
    const { lead, title, mechanism, industry } = candidate;
    const rejected = job.result?.outcome === "reject";
    const draft = job.result?.draft as { title?: string; card?: { you_would?: string } } | undefined;
    ideas.push({
      id: job.id, title: draft?.title || title, mechanism, industry, work: draft?.card?.you_would || lead.you_would,
      payment: lead.you_get_paid, buyer: lead.client_pays_for, acquisition: lead.acquisition,
      growth: lead.growth, advantage: lead.advantage, lane: lead.lane, origin: "engine",
      status: rejected ? "rejected" : "researching", kept: false, set_aside_reason: null,
      rejected_reason: rejected ? String(job.result?.reason ?? "") : null, created_at: "",
    });
  }
  return ideas;
}
