import { requireMember } from "@/lib/auth";
import { emailEnabled } from "@/lib/config";
import { getProfile, getSettings, listProfileVersions } from "@/lib/db";
import type { Profile } from "@/lib/types";
import { suggestedRules } from "./data";
import { ProfileForm, type Version } from "./profile-form";
import type { Suggestion } from "./state";

export const metadata = { title: "My profile" };

const VERSIONS_SHOWN = 6;

function hasAnyValue(profile: Profile): boolean {
  return (
    [
      profile.annual_income_goal,
      profile.enough_income,
      profile.capital,
      profile.max_debt,
      profile.months_without_pay,
      profile.hours_per_week,
      profile.research_budget,
      profile.business_income,
    ].some((n) => n != null) ||
    [profile.location, profile.business_name, profile.business_description, profile.more].some(
      (s) => s.length > 0,
    ) ||
    [
      profile.contacts,
      profile.deal_breakers,
      profile.preferences,
      profile.keep,
      profile.strengths,
      profile.enjoys,
    ].some((list) => list.length > 0)
  );
}

/** Suggested rules need the set-aside reasons; a failed read must not take the page down. */
async function readSuggestions(profile: Profile): Promise<Suggestion[]> {
  try {
    const settings = await getSettings();
    const dismissed = Array.isArray(settings.dismissed_suggestions)
      ? settings.dismissed_suggestions.filter((item): item is string => typeof item === "string")
      : [];
    return await suggestedRules(profile, dismissed);
  } catch (error) {
    console.error("profile page: suggestions failed", error instanceof Error ? error.message : error);
    return [];
  }
}

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireMember();
  const [{ saved }, stored, allVersions] = await Promise.all([
    searchParams,
    getProfile(),
    listProfileVersions(200),
  ]);

  const suggestions = stored.completed_at ? await readSuggestions(stored.profile) : [];

  // Newest first; the oldest one is version 1.
  const versions: Version[] = allVersions
    .map((v, index) => ({ ...v, n: allVersions.length - index }))
    .slice(0, VERSIONS_SHOWN);

  return (
    <div className="page">
      <ProfileForm
        // A save changes updated_at, so the form starts again from what was stored.
        key={stored.updated_at ?? "new"}
        profile={stored.profile}
        completed={Boolean(stored.completed_at)}
        hasValues={hasAnyValue(stored.profile)}
        saved={saved === "1"}
        emailOn={emailEnabled()}
        versions={versions}
        suggestions={suggestions}
      />
    </div>
  );
}
