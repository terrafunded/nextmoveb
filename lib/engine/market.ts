import "server-only";
import { isSourceUrl } from "@/lib/source-url";
import { TestPlanSchema } from "@/lib/types";
import { amounts } from "./source-check";
import { parseLeads, type ScoutLead } from "./schemas";

// A fact about a real service is mandatory. The separate hypothesis can
// only propose a test. Links in prose and unconfirmed amounts never belong
// in that hypothesis, even when a model puts them in the wrong field.
function includesClaim(lines: (string | undefined)[]) {
  const copy = lines.filter(Boolean).join(" ");
  return /https?:\/\/|www\.|[^\s]+@[^\s]+|[$£€%]/i.test(copy) || amounts(copy).length > 0;
}

export function marketIdeas(output: unknown) {
  return parseLeads(output)
    .filter((candidate) => {
      const { lead } = candidate;
      // Trust buyer URLs only from the separate buyer session, and price
      // matches only from the public page reader.
      delete lead.first_buyer;
      delete lead.price_check;
      delete lead.market_kind;
      delete lead.source_checked_at;
      const [page] = lead.sources;
      if (!page?.title || !isSourceUrl(page.url) || !lead.first_evidence || !lead.lane) return false;
      lead.sources = [page];
      const plan = TestPlanSchema.safeParse(lead.test_plan);
      if (!plan.success) return false;
      lead.test_plan = plan.data;
      lead.acquisition = plan.data.route;
      if (
        includesClaim([
          candidate.title,
          candidate.industry,
          candidate.mechanism,
          lead.first_evidence,
          lead.pitch,
          lead.you_would,
          lead.partner_would,
          lead.client_pays_for,
          lead.you_get_paid,
          lead.growth,
          lead.advantage,
          lead.why_it_pays,
          lead.unknown,
          ...Object.values(plan.data),
        ])
      )
        return false;
      if (
        !lead.published_terms ||
        amounts(lead.published_terms).length !== 1 ||
        /https?:\/\/|www\.|@/i.test(lead.published_terms)
      )
        delete lead.published_terms;
      return true;
    })
    .slice(0, 2);
}

/** Drop an unsupported detail without inventing a replacement or losing
 * the independently reviewed commercial example and test. */
export function keepSupportedDetails(candidate: ScoutLead, useRoute: boolean, useTerms: boolean) {
  const { lead } = candidate;
  const { first_buyer: buyer } = lead;
  if (
    !useRoute ||
    !buyer ||
    !isSourceUrl(buyer.source.url) ||
    includesClaim([buyer.role, buyer.trigger, buyer.route, buyer.test, buyer.signal])
  ) {
    delete lead.first_buyer;
    lead.acquisition = lead.test_plan?.route;
  }
  if (!useTerms || lead.price_check !== "matched" || !lead.published_terms) {
    delete lead.published_terms;
    lead.price_check = "search";
  }
}
