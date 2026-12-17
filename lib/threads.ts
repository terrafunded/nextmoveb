import { nameOf } from "./cover";
import { currentFeedback } from "./feedback";
import type { Opportunity, Portrait, Reaction } from "./types";
import { INTEREST_LABEL, KEEP_REASONS, NOT_FOR_ME_REASONS, PART_REASONS, REASON_SHORT } from "./vocab";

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
  /** A legacy keep says nothing about the strength of interest. */
  reaction: string | null;
  /** True for one that arrived in the last day and has no reaction yet. */
  fresh: boolean;
  /** Where a click goes: the card for one that waits, the dossier for the rest. */
  href: string;
};

export type ThreadReason = {
  key: string;
  label: string;
  tone: "pull" | "concern";
  /** How many opportunities carry it now. Only show reasons that were used. */
  count: number;
};

export type ThreadLink = { idea: string; reason: string; tone: ThreadReason["tone"]; strong: boolean };

export type ThreadPattern = {
  text: string;
  /** How many opportunities stand behind it. */
  weight: number;
  /** The tapped reasons it rests on. */
  reasons: string[];
  /** Only these ideas contributed the cited reasons to this pattern. */
  via: string[];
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
const pulls = new Set<string>([...PART_REASONS, ...KEEP_REASONS]);
const concerns = new Set<string>(NOT_FOR_ME_REASONS);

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
  const latest = currentFeedback(
    [...input.reactions].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    input.opportunities.map(o => ({ id: o.id, status: o.status, kept: Boolean(o.kept_at) })),
    input.chosenId,
  );

  // The latest keep or pass on each opportunity is the one that counts.
  const verdict = new Map<string, Reaction>();
  for (const reaction of latest) {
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
    const interest = verdict.get(o.id)?.interest;
    return {
      id: o.id,
      name: nameOf(o),
      state,
      reaction: state !== "wait" && interest ? INTEREST_LABEL[interest] : null,
      fresh: state === "wait" && now - time(o.ready_at) < DAY_MS,
      href: state === "wait" ? `/opportunities?card=${o.id}#next` : `/opportunities/${o.id}`,
    };
  });
  const stateOf = new Map(ideas.map((idea) => [idea.id, idea.state]));

  const links: ThreadLink[] = [];
  const counts = new Map<string, number>();
  for (const idea of ideas) {
    const said = verdict.get(idea.id);
    if (!said || idea.state === "wait") continue;
    // A saved idea can have both an appealing task and a serious drawback.
    const groups = [
      { tone: "pull", allowed: pulls, picked: said.kind === "keep" ? said.reasons : [] },
      { tone: "concern", allowed: concerns, picked: said.kind === "pass" ? said.reasons : said.concerns },
    ] as const;
    for (const { tone, allowed, picked } of groups) {
      for (const reason of new Set(picked)) {
        if (!allowed.has(reason)) continue;
        counts.set(reason, (counts.get(reason) ?? 0) + 1);
        links.push({
          idea: idea.id,
          reason,
          tone,
          strong: idea.state === "fin" || idea.state === "chosen",
        });
      }
    }
  }

  const reasons: ThreadReason[] = [
    ...Array.from(pulls, (key) => ({ key, tone: "pull" as const })),
    ...Array.from(concerns, (key) => ({ key, tone: "concern" as const })),
  ].filter(({ key }) => counts.has(key))
    .map(({ key, tone }) => ({ key, tone, label: REASON_SHORT[key] ?? key, count: counts.get(key)! }));

  const patterns: ThreadPattern[] = input.portrait.text
    ? input.portrait.signals
        .map((signal) => {
          const from = new Set(signal.ideas.filter((id) => stateOf.has(id) && stateOf.get(id) !== "wait"));
          // A missing reference must never fall back to every idea with a similar reason.
          const cited = links.filter((l) => from.has(l.idea) && signal.reasons.includes(l.reason));
          const via = new Set(cited.map((l) => l.idea));
          const direct = [...from].filter((id) => !via.has(id) && verdict.get(id)?.line?.trim());
          return {
            text: signal.short || shorten(signal.pattern),
            weight: via.size + direct.length,
            reasons: [...new Set(cited.map((l) => l.reason))],
            via: [...via],
            direct,
          };
        })
        .filter((pattern) => pattern.weight > 0)
        .filter((pattern, i, list) => pattern.text && list.findIndex((p) => p.text === pattern.text) === i)
    : [];

  return { ideas, reasons, links, patterns, reacted: verdict.size, hidden: dropped.size };
}
