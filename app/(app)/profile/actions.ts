"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { getProfile, saveProfile } from "@/lib/db";
import { startResearch } from "@/lib/engine";
import { ProfileSchema, type Profile } from "@/lib/types";
import type { SaveState } from "./state";
import { listChanges, summarize } from "./summary";

const MAX_ITEMS = 30;

function text(formData: FormData, key: string, max = 200): string {
  return String(formData.get(key) ?? "")
    .trim()
    .slice(0, max);
}

/** "$25,000" → 25000. Empty or unreadable → null (not set). */
function amount(formData: FormData, key: string, max: number): number | null {
  const cleaned = String(formData.get(key) ?? "").replace(/[^0-9.]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(Math.round(n * 100) / 100, max);
}

function json(formData: FormData, key: string): unknown {
  try {
    return JSON.parse(String(formData.get(key) ?? "[]"));
  } catch {
    return [];
  }
}

function build(formData: FormData): Profile {
  const profile = ProfileSchema.parse({
    annual_income_goal: amount(formData, "annual_income_goal", 1_000_000_000),
    min_keep_per_deal: amount(formData, "min_keep_per_deal", 1_000_000_000),
    months_without_pay: amount(formData, "months_without_pay", 120),
    capital: amount(formData, "capital", 1_000_000_000),
    research_budget: amount(formData, "research_budget", 1_000_000_000),
    hours_per_week: amount(formData, "hours_per_week", 168),
    location: text(formData, "location", 120),
    business_name: text(formData, "business_name", 160),
    business_description: text(formData, "business_description", 600),
    business_confirmed: formData.get("business_confirmed") === "on",
    contacts: json(formData, "contacts"),
    stop_doing: json(formData, "stop_doing"),
    learn_specialty: formData.get("learn_specialty") === "on",
    partner_up: formData.get("partner_up") === "on",
    more: text(formData, "more", 4000),
    email_opportunity: formData.get("email_opportunity") === "on",
    email_contact: formData.get("email_contact") === "on",
    email_sunday: formData.get("email_sunday") === "on",
  });

  // Lists arrive as JSON from the browser: trim, drop blanks and repeats, cap the length.
  const seenContacts = new Set<string>();
  const contacts = profile.contacts
    .map((c) => ({
      who: c.who.slice(0, 120),
      relation: c.relation.slice(0, 120),
      confirmed: c.confirmed,
    }))
    .filter((c) => {
      const key = c.who.toLowerCase();
      if (!key || seenContacts.has(key)) return false;
      seenContacts.add(key);
      return true;
    })
    .slice(0, MAX_ITEMS);

  const seenStop = new Set<string>();
  const stop_doing = profile.stop_doing
    .map((item) => item.slice(0, 120))
    .filter((item) => {
      const key = item.toLowerCase();
      if (!key || seenStop.has(key)) return false;
      seenStop.add(key);
      return true;
    })
    .slice(0, MAX_ITEMS);

  return { ...profile, contacts, stop_doing };
}

/** Saves the profile as a new version. The first save is what starts the research. */
export async function saveProfileAction(_prev: SaveState, formData: FormData): Promise<SaveState> {
  await requireMember();

  let firstSave = false;
  try {
    const stored = await getProfile();
    firstSave = !stored.completed_at;
    const profile = build(formData);
    const changes = listChanges(stored.profile, profile);
    if (firstSave || changes.length > 0) {
      await saveProfile(profile, summarize(changes, firstSave));
    }
  } catch (error) {
    console.error("save profile failed", error instanceof Error ? error.message : error);
    return { error: "It could not be saved. Nothing was changed. Try again in a moment." };
  }

  if (firstSave) {
    try {
      await startResearch("profile_saved");
    } catch (error) {
      // The profile is saved either way; the nightly run picks it up.
      console.error("start research failed", error instanceof Error ? error.message : error);
    }
  }

  revalidatePath("/", "layout");
  redirect(firstSave ? "/opportunities" : "/profile?saved=1");
}
