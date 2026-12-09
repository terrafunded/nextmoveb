import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { requireMember } from "@/lib/auth";
import { countOpportunities, getEngineGlance } from "@/lib/db";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const member = await requireMember();
  const [counts, glance] = await Promise.all([countOpportunities(), getEngineGlance()]);
  return (
    <Shell member={member} counts={counts} glance={glance}>
      {children}
    </Shell>
  );
}
