import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { requireMember } from "@/lib/auth";
import { countOpportunities, countWaiting, getEngineGlance, getJourney } from "@/lib/db";
import { viewJourney } from "@/lib/journey";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const member = await requireMember();
  const [counts, waiting, glance, journey] = await Promise.all([
    countOpportunities(),
    countWaiting(),
    getEngineGlance(),
    getJourney(),
  ]);
  return (
    <Shell
      member={member}
      counts={counts}
      waiting={waiting}
      glance={glance}
      clock={viewJourney(journey)}
    >
      {children}
    </Shell>
  );
}
