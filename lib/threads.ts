import { nameOf } from "./cover";
import type { Opportunity, Portrait, Reaction } from "./types";
import { KEEP_REASONS, NOT_FOR_ME_REASONS, REASON_SHORT } from "./vocab";

/**
 * The map of threads on the home page, worked out from what is stored and
 * nothing else: every opportunity the member has seen, the reasons they tapped
 * on each, and the patterns the engine wrote from those reasons. A thread is
 * only here when a reaction backs it.
 */

export type IdeaState = "wait" | "keep" | "fin" | "chosen" | "pass";

export type ThreadIdea = {
  id: string;
  name: string;
  state: IdeaState;
  /** True for one that arrived in the last day and has no reaction yet. */
  fresh: boolean;
  /** Where a click goes: the card for one that waits, the dossier for the rest. */
  href: string;
};

export type ThreadReason = {
  key: string;
  label: string;
  tone: "keep" | "pass";
  /** How many opportunities carry it now. Zero means nobody tapped it yet. */
  count: number;
};

export type ThreadLink = { idea: string; reason: string; verdict: "keep" | "pass"; strong: boolean };

export type ThreadPattern = {
  text: string;
  /** How many opportunities stand behind it. */
  weight: number;
  /** The tapped reasons it rests on. */
  reasons: string[];
  /** Opportunities tied to it by the member's own words and not by a tapped reason. */
  direct: string[];
};

export type Threads = {
  ideas: ThreadIdea[];
  reasons: ThreadReason[];
  links: ThreadLink[];
  patterns: ThreadPattern[];
  /** Opportunities with a keep or a pass. */
  reacted: number;
  /** Older passes left off the map so it stays readable. */
  hidden: number;
};

/** The most opportunities the map draws. Past it, the oldest passes step aside. */
export const THREADS_LIMIT = 28;

const DAY_MS = 24 * 60 * 60 * 1000;
const time = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);

/** The first words of a sentence, for a pattern written before patterns had a short form. */
function shorten(sentence: string): string {
  const words = sentence.replace(/[.\s]+$/, "").split(/\s+/);
  return words.length <= 8 ? words.join(" ") : `${words.slice(0, 8).join(" ")}…`;
}

export function buildThreads(input: {
  /** Ready, finalists and set aside. Leads still in research are not on the map. */
  opportunities: Opportunity[];
  /** Any order. */
  reactions: Reaction[];
  portrait: Portrait;
  chosenId: string | null;
  now?: Date;
}): Threads {
  const now = (input.now ?? new Date()).getTime();
  const oldestFirst = [...input.reactions].sort((a, b) => a.created_at.localeCompare(b.created_at));

  // The latest keep or pass on each opportunity is the one that counts.
  const verdict = new Map<string, Reaction>();
  for (const reaction of oldestFirst) {
    if (reaction.opportunity_id && (reaction.kind === "keep" || reaction.kind === "pass")) {
      verdict.set(reaction.opportunity_id, reaction);
    }
  }

  const seen = input.opportunities.filter(
    (o) => o.status === "ready" || o.status === "working" || (o.status === "set_aside" && verdict.has(o.id)),
  );
  // When there are too many to read, the oldest passes are the first to go.
  const extra = Math.max(0, seen.length - THREADS_LIMIT);
  const dropped = new Set(
    seen
      .filter((o) => o.status === "set_aside" && o.id !== input.chosenId)
      .sort((a, b) => time(a.set_aside_at) - time(b.set_aside_at))
      .slice(0, extra)
      .map((o) => o.id),
  );
  // What is still in play keeps its place, in the order it arrived, so a dot does
  // not move when the member keeps it. What they passed on sinks to the bottom,
  // next to the reasons for passing, which keeps the two halves of the map apart.
  const gone = (o: Opportunity) => (o.status === "set_aside" ? 1 : 0);
  const shown = seen
    .filter((o) => !dropped.has(o.id))
    .sort(
      (a, b) =>
        gone(a) - gone(b) ||
        (gone(a)
          ? time(a.set_aside_at) - time(b.set_aside_at)
          : time(a.ready_at ?? a.created_at) - time(b.ready_at ?? b.created_at)) ||
        a.id.localeCompare(b.id),
    );

  const ideas: ThreadIdea[] = shown.map((o) => {
    const state: IdeaState =
      o.id === input.chosenId
        ? "chosen"
        : o.status === "working"
          ? "fin"
          : o.status === "set_aside"
            ? "pass"
            : o.kept_at
              ? "keep"
              : "wait";
    return {
      id: o.id,
      name: nameOf(o),
      state,
      fresh: state === "wait" && now - time(o.ready_at) < DAY_MS,
      href: state === "wait" ? `/opportunities?card=${o.id}#next` : `/opportunities/${o.id}`,
    };
  });
  const stateOf = new Map(ideas.map((idea) => [idea.id, idea.state]));

  const links: ThreadLink[] = [];
  const counts = new Map<string, number>();
  for (const idea of ideas) {
    const said = verdict.get(idea.id);
    if (!said) continue;
    for (const reason of new Set(said.reasons)) {
      if (!(reason in REASON_SHORT)) continue;
      counts.set(reason, (counts.get(reason) ?? 0) + 1);
      links.push({
        idea: idea.id,
        reason,
        verdict: said.kind === "pass" ? "pass" : "keep",
        strong: idea.state === "fin" || idea.state === "chosen",
      });
    }
  }

  const reasons: ThreadReason[] = [
    ...KEEP_REASONS.map((key) => ({ key, tone: "keep" as const })),
    ...NOT_FOR_ME_REASONS.map((key) => ({ key, tone: "pass" as const })),
  ].map(({ key, tone }) => ({ key, tone, label: REASON_SHORT[key] ?? key, count: counts.get(key) ?? 0 }));

  const patterns: ThreadPattern[] = input.portrait.text
    ? input.portrait.signals
        .map((signal) => {
          const from = signal.ideas.filter((id) => stateOf.has(id));
          // A reason is tied to a pattern only when the member tapped it on one of
          // the opportunities the pattern comes from. Anything else is not drawn.
          const backing = (reason: string) =>
            links.filter((l) => l.reason === reason && (from.length === 0 || from.includes(l.idea)));
          const tied = [...new Set(signal.reasons)].filter((reason) => backing(reason).length > 0);
          const viaReasons = new Set(tied.flatMap((reason) => backing(reason).map((l) => l.idea)));
          const direct = from.filter((id) => !viaReasons.has(id));
          return {
            text: signal.short || shorten(signal.pattern),
            weight: new Set([...viaReasons, ...direct]).size,
            reasons: tied,
            direct,
          };
        })
        .filter((pattern, i, list) => pattern.text && list.findIndex((p) => p.text === pattern.text) === i)
    : [];

  return { ideas, reasons, links, patterns, reacted: verdict.size, hidden: dropped.size };
}
