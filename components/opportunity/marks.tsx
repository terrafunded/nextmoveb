import { Briefcase, Laptop, Shuffle } from "lucide-react";
import type { AwayVerdict, Lane, UncertainState } from "@/lib/types";
import { AWAY_LABEL, LANE_LABEL, UNCERTAIN_LABEL } from "@/lib/vocab";

/** Small marks for the card of the Opportunities page: lane, two weeks away, evidence. */

const LANE_ICON = { known: Briefcase, digital: Laptop, contrast: Shuffle } as const;

/** Where the lead comes from: a small tile with the lane's sign, and its name. */
export function LaneMark({ lane }: { lane: Lane | null }) {
  if (!lane) return null;
  const Icon = LANE_ICON[lane];
  return (
    <span className="inline-flex items-center gap-2.5 text-[13px] leading-5 font-semibold text-tx">
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-s3 text-brandtx">
        <Icon size={15} strokeWidth={1.9} aria-hidden />
      </span>
      {LANE_LABEL[lane]}
    </span>
  );
}

const AWAY_TONE: Record<AwayVerdict, { color: string; lit: number }> = {
  keeps_running: { color: "var(--color-ok)", lit: 3 },
  slows: { color: "var(--color-warn)", lit: 2 },
  stops: { color: "var(--color-bad)", lit: 1 },
  unknown: { color: "var(--color-tx3)", lit: 0 },
};

/** Three bars: all lit when the business keeps running, one when it stops. */
export function AwayMeter({ verdict }: { verdict: AwayVerdict }) {
  const tone = AWAY_TONE[verdict];
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="inline-flex gap-[3px]" aria-hidden>
        {[0, 1, 2].map((i) => (
          <i
            key={i}
            className="h-[14px] w-[5px] rounded-full"
            style={{ background: i < tone.lit ? tone.color : "var(--color-line3)" }}
          />
        ))}
      </span>
      <span className="text-[15px] leading-[22px] font-semibold" style={{ color: tone.color }}>
        {AWAY_LABEL[verdict]}
      </span>
    </span>
  );
}

const STATE_TONE: Record<UncertainState, { color: string; hollow?: boolean }> = {
  open: { color: "var(--color-warn)" },
  to_confirm: { color: "var(--color-warn)", hollow: true },
  partly_backed: { color: "var(--color-brandtx)" },
  backed: { color: "var(--color-ok)" },
};

/** State of "The money" or "Your access": a dot and the word, without a pill around it. */
export function StateMark({ state }: { state: UncertainState }) {
  const tone = STATE_TONE[state];
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-semibold whitespace-nowrap"
      style={{ color: tone.color }}
    >
      <i
        className="h-[7px] w-[7px] rounded-full"
        style={
          tone.hollow
            ? { boxShadow: `inset 0 0 0 1.5px ${tone.color}` }
            : { background: tone.color }
        }
        aria-hidden
      />
      {UNCERTAIN_LABEL[state]}
    </span>
  );
}
