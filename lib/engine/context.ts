import "server-only";
import { getSettings } from "@/lib/db";
import type { EngineContext } from "./prompts";

/**
 * What every research session is told besides the profile: what this workspace
 * never brings, what the member's reactions show, and where they are in their 90 days.
 */
export async function engineContext(): Promise<EngineContext> {
  const settings = await getSettings();
  const neverPropose = Array.isArray(settings.never_propose)
    ? settings.never_propose.filter((item): item is string => typeof item === "string")
    : [];
  return { neverPropose, learned: "", journey: "" };
}
