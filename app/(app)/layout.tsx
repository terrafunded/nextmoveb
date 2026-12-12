import { after } from "next/server";
import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { requireMember } from "@/lib/auth";
import { config } from "@/lib/config";
import { dayIn } from "@/lib/days";
import {
  countOpportunities,
  countWaiting,
  getEngineGlance,
  getJourney,
  recordVisit,
} from "@/lib/db";
import { viewJourney } from "@/lib/journey";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const member = await requireMember();
  // The Report page shows which days each member came in. Not part of the response.
  after(async () => {
    try {
      await recordVisit(member.id, dayIn(new Date(), config.timezone));
    } catch (error) {
      console.error("record visit failed", error instanceof Error ? error.message : error);
    }
  });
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
