import type { Opportunity } from "./types";

type Named = Pick<Opportunity, "cover" | "industry" | "mechanism" | "title">;

/**
 * What an opportunity is called at a glance: the short name the engine gave it,
 * or the industry until it has one. The title stays the full sentence.
 */
export function nameOf(o: Named): string {
  return o.cover?.name || o.industry || o.mechanism || o.title;
}

/** True when the short name is its own thing, so the title is worth showing next to it. */
export function hasOwnName(o: Named): boolean {
  return nameOf(o) !== o.title;
}

/** The first sentence of a longer text, for a line that has room for one. */
export function firstSentence(text: string): string {
  const clean = text.trim();
  const end = clean.search(/[.!?](\s|$)/);
  return end < 0 ? clean : clean.slice(0, end + 1);
}
