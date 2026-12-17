import type { Visit } from "@/lib/db";
import { nameOf } from "@/lib/cover";
import { dayIn, timeIn } from "@/lib/days";
import { INTEREST_LABEL, JOURNEY } from "@/lib/vocab";
import type { Interest, Member, Opportunity, Reaction } from "@/lib/types";

/**
 * The figures of the Report page, worked out from what is already stored: the
 * days members came in, and every reaction. Nothing here is a score.
 */

export type ReportCard = {
  id: string;
  name: string;
  title: string;
  verdict: "keep" | "pass";
  interest: Interest | null;
  reasons: string[];
  concerns: string[];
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
  /** The latest explicit label per card. Legacy saves and direct decisions remain separate. */
  interestCounts: Record<Interest, number>;
  unlabeled: number;
  concerns: { reason: string; count: number }[];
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
  const decisions = new Map<string, Reaction>();
  const spoke = new Set<string>();
  for (const reaction of oldestFirst) {
    const id = reaction.opportunity_id;
    if (!id) continue;
    if (reaction.line.trim()) spoke.add(id);
    if (!VERDICT_KINDS.has(reaction.kind)) continue;
    if (reaction.kind === "keep" || reaction.kind === "pass") decisions.set(id, reaction);
    if (!first.has(id)) first.set(id, reaction);
    latest.set(id, reaction);
  }

  const cards: ReportCard[] = [...latest.entries()]
    .filter(([id]) => byId.has(id))
    .map(([id, reaction]) => {
      const o = byId.get(id) as Opportunity;
      // A later promotion preserves the saved reaction. A direct promotion after
      // a pass has no such reaction, so leave the interest level unspecified.
      const decision = decisions.get(id);
      const said = decision?.kind === "keep" ? decision : reaction;
      return {
        id,
        name: nameOf(o),
        title: o.title,
        verdict: reaction.kind === "pass" ? ("pass" as const) : ("keep" as const),
        interest: said.interest ?? null,
        reasons: said.reasons,
        concerns: said.concerns ?? [],
        line: said.line,
        at: said.created_at,
        day: said.day,
        finalist: o.status === "working",
      };
    })
    .sort((a, b) => b.at.localeCompare(a.at));
  const kept = cards.filter((c) => c.verdict === "keep");
  const passed = cards.filter((c) => c.verdict === "pass");
  const interestCounts: Record<Interest, number> = { love: 0, interesting: 0, partial: 0, pass: 0 };
  let unlabeled = 0;
  for (const card of cards) {
    if (card.interest) interestCounts[card.interest]++;
    else unlabeled++;
  }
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
    interestCounts,
    unlabeled,
    concerns: tally(kept.map((c) => c.concerns)),
    passReasons: tally(passed.map((c) => c.reasons)),
    keepReasons: tally(kept.map((c) => c.reasons)),
    answers: input.reactions.filter((r) => r.kind === "answer").length,
    corrections: input.reactions.filter((r) => r.kind === "correction").length,
    trend,
  };
}

// ---------- activity log ----------

export type LogKind =
  | "visit"
  | "keep"
  | "pass"
  | "finalist"
  | "chosen"
  | "note"
  | "answer"
  | "correction"
  | "clock"
  | "opened"
  | "engine";

export type LogEntry = {
  key: string;
  at: string;
  /** The calendar day and the time of day, both in the workspace's time zone. */
  day: string;
  time: string;
  kind: LogKind;
  /** First name of who did it. Null when it is not recorded, or it was the engine. */
  who: string | null;
  /** True for what an admin did, so the page can show the member alone. */
  admin: boolean;
  /** What happened, written to follow the name: "kept", "came in". */
  did: string;
  card: { id: string; name: string } | null;
  reasons: string[];
  concerns: string[];
  quote: string;
  /** A second line: the question that was answered, or when they were last seen. */
  note: string;
  /** For a visit: the time of day they were last seen. */
  until: string | null;
};

const DID: Record<string, string> = {
  keep: "kept",
  pass: "passed on",
  finalist: "made a finalist of",
  chosen: "picked",
  note: "wrote about",
  answer: "answered a question",
  correction: `corrected “${JOURNEY.portrait_title}”`,
};

/**
 * Everything that happened, newest first: who came in, what they kept and
 * passed on and why, what they wrote, the steps of the clock, and what the
 * engine brought.
 */
export function buildLog(input: {
  reactions: Reaction[];
  opportunities: Opportunity[];
  visits: Visit[];
  members: Member[];
  journey: { started_at: string | null; finalists_at: string | null; chosen_at: string | null; done_at: string | null; chosen_id: string | null };
  portrait: { approved_at: string | null };
  timeZone: string;
  limit?: number;
}): LogEntry[] {
  const { timeZone } = input;
  const byId = new Map(input.opportunities.map((o) => [o.id, o]));
  const memberOf = new Map(input.members.map((m) => [m.id, m]));
  const cardOf = (id: string | null) => {
    const o = id ? byId.get(id) : undefined;
    return o ? { id: o.id, name: nameOf(o) } : null;
  };
  const entries: LogEntry[] = [];
  const add = (
    entry: Omit<LogEntry, "day" | "time" | "reasons" | "concerns" | "quote" | "note" | "until" | "card" | "admin"> &
      Partial<LogEntry>,
  ) =>
    entries.push({
      reasons: [],
      concerns: [],
      quote: "",
      note: "",
      until: null,
      card: null,
      admin: false,
      ...entry,
      day: dayIn(entry.at, timeZone),
      time: timeIn(entry.at, timeZone),
    });

  for (const visit of input.visits) {
    const member = memberOf.get(visit.member_id);
    const long = new Date(visit.last_at).getTime() - new Date(visit.first_at).getTime() > 5 * 60 * 1000;
    add({
      key: `v-${visit.member_id}-${visit.day}`,
      at: visit.first_at,
      kind: "visit",
      who: firstName(member),
      admin: member?.role === "admin",
      did: "came in",
      until: long ? timeIn(visit.last_at, timeZone) : null,
    });
  }

  for (const reaction of input.reactions) {
    const member = reaction.member_id ? memberOf.get(reaction.member_id) : undefined;
    const card = cardOf(reaction.opportunity_id);
    // A reaction to an opportunity that no longer exists says nothing useful.
    if (reaction.opportunity_id && !card) continue;
    add({
      key: `r-${reaction.id}`,
      at: reaction.created_at,
      kind: reaction.kind as LogKind,
      who: member ? firstName(member) : null,
      admin: member?.role === "admin",
      did: reaction.interest ? `chose “${INTEREST_LABEL[reaction.interest]}” for` : DID[reaction.kind] ?? reaction.kind,
      card,
      reasons: reaction.reasons,
      concerns: reaction.concerns ?? [],
      quote: reaction.line,
      note: reaction.kind === "answer" && reaction.question ? reaction.question : "",
    });
  }

  const { journey } = input;
  const steps: [string | null, string, string | null][] = [
    [journey.started_at, "The 90 days started", null],
    [journey.finalists_at, "The finalists were confirmed. No new ideas from here", null],
    [journey.chosen_at, "One was picked", journey.chosen_id],
    [journey.done_at, "Taking action. The clock stopped", null],
    [input.portrait.approved_at, `The member confirmed “${JOURNEY.portrait_title}”`, null],
  ];
  steps.forEach(([at, did, id], i) => {
    if (at) add({ key: `c-${i}`, at, kind: "clock", who: null, did, card: cardOf(id) });
  });

  for (const o of input.opportunities) {
    if (o.ready_at && o.origin === "engine") {
      add({ key: `e-${o.id}`, at: o.ready_at, kind: "engine", who: null, did: "The engine brought", card: cardOf(o.id) });
    }
    if (o.seen_at) {
      add({ key: `o-${o.id}`, at: o.seen_at, kind: "opened", who: null, did: "The dossier was opened for the first time:", card: cardOf(o.id) });
    }
  }

  return entries.sort((a, b) => b.at.localeCompare(a.at)).slice(0, input.limit ?? 250);
}
