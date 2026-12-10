"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { getProfile, getSettings, saveProfile, setSetting } from "@/lib/db";
import { startResearch } from "@/lib/engine";
import { ProfileSchema, type Profile } from "@/lib/types";
import { REASON_TO_RULE } from "@/lib/vocab";
import { knownReason } from "./data";
import type { SaveState } from "./state";
import { listChanges, summarize } from "./summary";

const MAX_CONTACTS = 30;
/** Each list of rules or answers: at most this many entries, of this many characters. */
const MAX_LIST = 20;
const MAX_ENTRY = 120;

const lower = (s: string) => s.trim().toLowerCase();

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

/** Trims, drops blanks and repeats (whatever the capitals), and caps the length. */
function tidy(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const item = raw.trim().slice(0, MAX_ENTRY).trim();
    const key = item.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length === MAX_LIST) break;
  }
  return out;
}

const BIG = 1_000_000_000;

function build(formData: FormData): Profile {
  const profile = ProfileSchema.parse({
    annual_income_goal: amount(formData, "annual_income_goal", BIG),
    enough_income: amount(formData, "enough_income", BIG),
    goal_basis: text(formData, "goal_basis", 40),
    location: text(formData, "location", 120),

    capital: amount(formData, "capital", BIG),
    max_debt: amount(formData, "max_debt", BIG),
    months_without_pay: amount(formData, "months_without_pay", 120),
    hours_per_week: amount(formData, "hours_per_week", 168),
    research_budget: amount(formData, "research_budget", BIG),

    deal_breakers: json(formData, "deal_breakers"),
    preferences: json(formData, "preferences"),

    business_name: text(formData, "business_name", 160),
    business_description: text(formData, "business_description", 600),
    business_confirmed: formData.get("business_confirmed") === "on",
    business_income: amount(formData, "business_income", BIG),
    business_plan: text(formData, "business_plan", 40),
    keep: json(formData, "keep"),

    strengths: json(formData, "strengths"),
    enjoys: json(formData, "enjoys"),
    contacts: json(formData, "contacts"),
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
      who: c.who.slice(0, MAX_ENTRY),
      relation: c.relation.slice(0, MAX_ENTRY),
      confirmed: c.confirmed,
    }))
    .filter((c) => {
      const key = c.who.toLowerCase();
      if (!key || seenContacts.has(key)) return false;
      seenContacts.add(key);
      return true;
    })
    .slice(0, MAX_CONTACTS);

  return {
    ...profile,
    contacts,
    deal_breakers: tidy(profile.deal_breakers),
    preferences: tidy(profile.preferences),
    keep: tidy(profile.keep),
    strengths: tidy(profile.strengths),
    enjoys: tidy(profile.enjoys),
  };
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

// ---------- what your answers suggest ----------

/**
 * "Add as a deal-breaker": turns a reason the member keeps giving into a rule.
 * Only reasons that have a rule in REASON_TO_RULE are accepted.
 */
export async function addSuggestedRuleAction(reason: string): Promise<SaveState> {
  await requireMember();
  const known = knownReason(String(reason ?? ""));
  if (!known) return { error: "That suggestion is no longer there." };
  const rule = REASON_TO_RULE[known];

  try {
    const stored = await getProfile();
    if (!stored.completed_at) return { error: "Save your profile first." };
    const has = stored.profile.deal_breakers.some((item) => lower(item) === lower(rule));
    if (!has) {
      if (stored.profile.deal_breakers.length >= MAX_LIST) {
        return { error: "The list of deal-breakers is full. Remove one first." };
      }
      await saveProfile(
        { ...stored.profile, deal_breakers: [...stored.profile.deal_breakers, rule] },
        `Added a deal-breaker from your answers: "${rule}"`,
      );
    }
  } catch (error) {
    console.error("add suggested rule failed", error instanceof Error ? error.message : error);
    return { error: "It could not be added. Nothing was changed. Try again in a moment." };
  }

  revalidatePath("/", "layout");
  return {};
}

/** "Not now": the suggestion for this reason is not shown again. */
export async function dismissSuggestionAction(reason: string): Promise<SaveState> {
  await requireMember();
  const known = knownReason(String(reason ?? ""));
  if (!known) return {};

  try {
    const settings = await getSettings();
    const current = Array.isArray(settings.dismissed_suggestions)
      ? settings.dismissed_suggestions.filter((item): item is string => typeof item === "string")
      : [];
    if (!current.some((item) => lower(item) === lower(known))) {
      await setSetting("dismissed_suggestions", [...current, known].slice(-50));
    }
  } catch (error) {
    console.error("dismiss suggestion failed", error instanceof Error ? error.message : error);
    return { error: "It could not be saved. Try again in a moment." };
  }

  revalidatePath("/", "layout");
  return {};
}
