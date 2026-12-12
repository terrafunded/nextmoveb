import "server-only";
import { db, must } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { REASON_TO_RULE, SUGGEST_AFTER } from "@/lib/vocab";
import type { Suggestion } from "./state";

/** What only the profile screen reads. Columns from the files in sql/. */

const lower = (s: string) => s.trim().toLowerCase();

/**
 * The reasons of every opportunity that is set aside right now: the ones the
 * member tapped when they passed on it, or the stored text for one set aside
 * before reasons were kept one by one. Each opportunity counts a reason once.
 */
async function setAsideReasons(): Promise<string[]> {
  const rows = must(
    await db()
      .from("nm_opportunities")
      .select("id, set_aside_reason")
      .eq("status", "set_aside")
      .limit(1000),
    "read set-aside reasons",
  );
  const setAside = rows ?? [];
  if (setAside.length === 0) return [];
  const passes = must(
    await db()
      .from("nm_reactions")
      .select("opportunity_id, reasons, created_at")
      .eq("kind", "pass")
      .in(
        "opportunity_id",
        setAside.map((row) => row.id),
      )
      .order("created_at", { ascending: false })
      .limit(2000),
    "read pass reactions",
  );
  // The latest pass of each opportunity is the one that counts.
  const tapped = new Map<string, string[]>();
  for (const pass of passes ?? []) {
    if (!pass.opportunity_id || tapped.has(pass.opportunity_id)) continue;
    const reasons = Array.isArray(pass.reasons)
      ? pass.reasons.filter((item: unknown): item is string => typeof item === "string")
      : [];
    tapped.set(pass.opportunity_id, reasons);
  }
  const all: string[] = [];
  for (const row of setAside) {
    const reasons = tapped.get(row.id);
    if (reasons && reasons.length > 0) all.push(...new Set(reasons.map((r) => r.trim())));
    else if (row.set_aside_reason) all.push(String(row.set_aside_reason).trim());
  }
  return all.filter(Boolean);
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
