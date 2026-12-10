/** What the save action hands back to the form when it does not navigate away. */
export type SaveState = { error?: string };

/** A rule the member's own answers point to. */
export type Suggestion = {
  /** The reason several opportunities were set aside for. */
  reason: string;
  /** The deal-breaker it would become. */
  rule: string;
  /** How many are set aside for that reason. */
  count: number;
};
