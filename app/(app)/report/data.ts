import type { Visit } from "@/lib/db";
import { nameOf } from "@/lib/cover";
import { dayIn } from "@/lib/days";
import type { Member, Opportunity, Reaction } from "@/lib/types";

/**
 * The figures of the Report page, worked out from what is already stored: the
 * days members came in, and every reaction. Nothing here is a score.
 */

export type ReportCard = {
  id: string;
  name: string;
  title: string;
  verdict: "keep" | "pass";
  reasons: string[];
  line: string;
  at: string;
  day: number | null;
  finalist: boolean;
};

export type ReportDay = {
  day: string;
  /** First names of the members who came in, the member before the admins. */
  cameIn: string[];
  reacted: number;
  kept: number;
  passed: number;
  lines: number;
  answers: number;
};

export type Report = {
  /** Days a member who is not an admin came in, and the last moment they were seen. */
  visitDays: number;
  lastVisit: string | null;
  shown: number;
  reacted: number;
  waiting: number;
  kept: ReportCard[];
  passed: ReportCard[];
  /** Opportunities the member said something about in their own words. */
  withLine: number;
  finalists: number;
  days: ReportDay[];
  passReasons: { reason: string; count: number }[];
  keepReasons: { reason: string; count: number }[];
  answers: number;
  corrections: number;
  /** Kept among the first and the latest cards reacted to. Null until there are enough. */
  trend: { size: number; early: number; late: number } | null;
};

/** Reactions needed before the first cards can be compared with the latest. */
export const TREND_FROM = 8;

const VERDICT_KINDS = new Set(["keep", "pass", "finalist", "chosen"]);
const firstName = (member: Member | undefined) =>
  (member?.name || member?.email || "Someone").trim().split(/\s+/)[0];

function tally(lists: string[][]): { reason: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const reasons of lists) for (const reason of reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

export function buildReport(input: {
  reactions: Reaction[];
  opportunities: Opportunity[];
  visits: Visit[];
  members: Member[];
  timeZone: string;
}): Report {
  const { opportunities, visits, members, timeZone } = input;
  const byId = new Map(opportunities.map((o) => [o.id, o]));
  const memberOf = new Map(members.map((m) => [m.id, m]));
  const oldestFirst = [...input.reactions].sort((a, b) => a.created_at.localeCompare(b.created_at));

  // The first and the latest verdict on each opportunity.
  const first = new Map<string, Reaction>();
  const latest = new Map<string, Reaction>();
  const spoke = new Set<string>();
  for (const reaction of oldestFirst) {
    const id = reaction.opportunity_id;
    if (!id) continue;
    if (reaction.line.trim()) spoke.add(id);
    if (!VERDICT_KINDS.has(reaction.kind)) continue;
    if (!first.has(id)) first.set(id, reaction);
    latest.set(id, reaction);
  }

  const cards: ReportCard[] = [...latest.entries()]
    .filter(([id]) => byId.has(id))
    .map(([id, reaction]) => {
      const o = byId.get(id) as Opportunity;
      // The reasons and the line come from the keep or the pass itself, not from "make it a finalist".
      const said =
        [...oldestFirst]
          .reverse()
          .find((r) => r.opportunity_id === id && (r.kind === "keep" || r.kind === "pass")) ?? reaction;
      return {
        id,
        name: nameOf(o),
        title: o.title,
        verdict: reaction.kind === "pass" ? ("pass" as const) : ("keep" as const),
        reasons: said.reasons,
        line: said.line,
        at: reaction.created_at,
        day: reaction.day,
        finalist: o.status === "working",
      };
    })
    .sort((a, b) => b.at.localeCompare(a.at));
  const kept = cards.filter((c) => c.verdict === "keep");
  const passed = cards.filter((c) => c.verdict === "pass");
  const waiting = opportunities.filter(
    (o) => o.status === "ready" && !o.kept_at && !latest.has(o.id),
  ).length;

  // Day by day: who came in, and what was said.
  const days = new Map<string, ReportDay>();
  const dayOf = (key: string): ReportDay => {
    let row = days.get(key);
    if (!row) {
      row = { day: key, cameIn: [], reacted: 0, kept: 0, passed: 0, lines: 0, answers: 0 };
      days.set(key, row);
    }
    return row;
  };
  const guests = visits.filter((v) => memberOf.get(v.member_id)?.role !== "admin");
  for (const visit of [...guests, ...visits.filter((v) => !guests.includes(v))]) {
    const name = firstName(memberOf.get(visit.member_id));
    const row = dayOf(visit.day);
    if (!row.cameIn.includes(name)) row.cameIn.push(name);
  }
  for (const reaction of oldestFirst) {
    const row = dayOf(dayIn(reaction.created_at, timeZone));
    if (reaction.kind === "keep" || reaction.kind === "pass") {
      row.reacted += 1;
      if (reaction.kind === "keep") row.kept += 1;
      else row.passed += 1;
    }
    if (reaction.kind === "answer" || reaction.kind === "correction") row.answers += 1;
    if (reaction.line.trim()) row.lines += 1;
  }

  // Are the latest cards kept more often than the first ones?
  const order = [...first.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const size = Math.min(Math.floor(order.length / 2), 5);
  const keptOf = (list: Reaction[]) => list.filter((r) => r.kind !== "pass").length;
  const trend =
    order.length >= TREND_FROM
      ? { size, early: keptOf(order.slice(0, size)), late: keptOf(order.slice(-size)) }
      : null;

  return {
    visitDays: new Set(guests.map((v) => v.day)).size,
    lastVisit: guests.map((v) => v.last_at).sort().pop() ?? null,
    shown: cards.length + waiting,
    reacted: cards.length,
    waiting,
    kept,
    passed,
    withLine: cards.filter((c) => spoke.has(c.id)).length,
    finalists: opportunities.filter((o) => o.status === "working").length,
    days: [...days.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 45),
    passReasons: tally(passed.map((c) => c.reasons)),
    keepReasons: tally(kept.map((c) => c.reasons)),
    answers: input.reactions.filter((r) => r.kind === "answer").length,
    corrections: input.reactions.filter((r) => r.kind === "correction").length,
    trend,
  };
}
