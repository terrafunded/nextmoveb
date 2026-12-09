import { requireMember } from "@/lib/auth";
import { emailEnabled } from "@/lib/config";
import { getProfile, listProfileVersions } from "@/lib/db";
import type { Profile } from "@/lib/types";
import { ProfileForm, type Version } from "./profile-form";

export const metadata = { title: "My profile" };

const VERSIONS_SHOWN = 6;

function hasAnyValue(profile: Profile): boolean {
  return (
    [
      profile.annual_income_goal,
      profile.min_keep_per_deal,
      profile.months_without_pay,
      profile.capital,
      profile.research_budget,
      profile.hours_per_week,
    ].some((n) => n != null) ||
    [profile.location, profile.business_name, profile.business_description, profile.more].some(
      (s) => s.length > 0,
    ) ||
    profile.contacts.length > 0 ||
    profile.stop_doing.length > 0
  );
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
      />
    </div>
  );
}
