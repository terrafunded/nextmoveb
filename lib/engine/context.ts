import "server-only";
import { getJourney, getPortrait, getSettings, listReactions } from "@/lib/db";
import { viewJourney } from "@/lib/journey";
import { journeyBlock, learnedBlock, type EngineContext } from "./prompts";
import { listOpportunityBriefs } from "./store";

/** The engine reads this many reactions, newest first. */
const REACTIONS_READ = 60;

/**
 * What every research session is told besides the profile: what this workspace
 * never brings, what the member's reactions show, and where they are in their 90 days.
 */
export async function engineContext(): Promise<EngineContext> {
  const [settings, journey, portrait, reactions, briefs] = await Promise.all([
    getSettings(),
    getJourney(),
    getPortrait(),
    listReactions({ limit: REACTIONS_READ }),
    listOpportunityBriefs(),
  ]);
  const neverPropose = Array.isArray(settings.never_propose)
    ? settings.never_propose.filter((item): item is string => typeof item === "string")
    : [];
  const titles = new Map(briefs.map((o) => [o.id, o.title]));
  const view = viewJourney(journey);
  return {
    neverPropose,
    learned: learnedBlock({ portrait, reactions, titles }),
    journey: journeyBlock({
      journey,
      view,
      finalists: briefs.filter((o) => o.status === "working").map((o) => o.title),
      chosen: journey.chosen_id ? (titles.get(journey.chosen_id) ?? null) : null,
    }),
  };
}
