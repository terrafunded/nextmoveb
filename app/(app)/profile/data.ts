import "server-only";
import { db, must } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { REASON_TO_RULE, SUGGEST_AFTER } from "@/lib/vocab";
import type { Suggestion } from "./state";

/** What only the profile screen reads. Columns from sql/001_nm_schema.sql. */

const lower = (s: string) => s.trim().toLowerCase();

/** The reason of every opportunity that is set aside right now. */
async function setAsideReasons(): Promise<string[]> {
  const rows = must(
    await db()
      .from("nm_opportunities")
      .select("set_aside_reason")
      .eq("status", "set_aside")
      .limit(1000),
    "read set-aside reasons",
  );
  return (rows ?? []).map((row) => String(row.set_aside_reason ?? "").trim()).filter(Boolean);
}

/** The reason as it is written in REASON_TO_RULE, or null when it has no rule. */
export function knownReason(reason: string): string | null {
  const wanted = lower(reason);
  return Object.keys(REASON_TO_RULE).find((key) => lower(key) === wanted) ?? null;
}

/**
 * Rules worth offering: a reason that set aside several opportunities, that has
 * a rule, that is not a deal-breaker yet, and that was not answered "Not now".
 */
export async function suggestedRules(profile: Profile, dismissed: string[]): Promise<Suggestion[]> {
  const counts = new Map<string, number>();
  for (const raw of await setAsideReasons()) {
    const reason = knownReason(raw);
    if (reason) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  const have = new Set(profile.deal_breakers.map(lower));
  const skipped = new Set(dismissed.map(lower));
  return [...counts.entries()]
    .filter(([reason, count]) => {
      const rule = REASON_TO_RULE[reason];
      return count >= SUGGEST_AFTER && !have.has(lower(rule)) && !skipped.has(lower(reason));
    })
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([reason, count]) => ({ reason, rule: REASON_TO_RULE[reason], count }));
}
