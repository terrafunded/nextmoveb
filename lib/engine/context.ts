import "server-only";
import { countReactions, getJourney, getPortrait, getSettings, listReactions } from "@/lib/db";
import { currentFeedback } from "@/lib/feedback";
import { viewJourney } from "@/lib/journey";
import { journeyBlock, learnedBlock, type EngineContext } from "./prompts";
import { listOpportunityBriefs } from "./store";

/** Direct answers and corrections have a separate window. A run of ordinary
 * reactions must not silently remove them from the next search or portrait. */
async function feedbackRows(limit: number) {
  const recent = await listReactions({ limit });
  if (recent.length < limit) return recent;
  const ids = new Set(recent.map(r => r.id));
  const explicit = await listReactions({ kinds: ["correction", "answer"], limit: 120 });
  return [...recent, ...explicit.filter(r => !ids.has(r.id))]
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/**
 * What every research session is told besides the profile: what this workspace
 * never brings, what the member's reactions show, and where they are in their 90 days.
 */
export async function learningSnapshot(limit: number) {
  const [settings, journey, portrait, rows, briefs, total] = await Promise.all([
    getSettings(),
    getJourney(),
    getPortrait(),
    feedbackRows(limit),
    listOpportunityBriefs(),
    countReactions(),
  ]);
  const neverPropose = Array.isArray(settings.never_propose)
    ? settings.never_propose.filter((item): item is string => typeof item === "string")
    : [];
  const reactions = currentFeedback(rows, briefs, journey.chosen_id);
  const titles = new Map(briefs.map(o => [o.id,
    o.work ? `${o.title} (proposed work: ${o.work.slice(0, 180)})` : o.title,
  ]));
  // Only a portrait that already reflects the newest input can inform a search.
  // This also prevents old inferences being fed back into a corrected portrait.
  const stale = total !== portrait.reactions;
  const current = stale ? { ...portrait, text: "", approved_at: null } : portrait;
  const view = viewJourney(journey);
  const context: EngineContext = {
    neverPropose,
    learned: learnedBlock({ portrait: current, reactions, titles }),
    journey: journeyBlock({
      journey,
      view,
      finalists: briefs.filter((o) => o.status === "working").map((o) => o.title),
      chosen: journey.chosen_id ? (titles.get(journey.chosen_id) ?? null) : null,
    }),
  };
  return { context, reactions, titles, current, total };
}

export async function engineContext(): Promise<EngineContext> {
  return (await learningSnapshot(60)).context;
}
