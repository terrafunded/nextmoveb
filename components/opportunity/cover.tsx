import type { ReactNode } from "react";
import { Briefcase, Laptop, Shuffle } from "lucide-react";
import { firstSentence, nameOf } from "@/lib/cover";
import type { Lane, Opportunity } from "@/lib/types";
import { LANE_LABEL } from "@/lib/vocab";
import { CoverPhoto } from "./cover-photo";

/**
 * The face of an opportunity: its photograph with its name over it. Until the
 * photograph exists, a colored ground with the sign of its lane stands in.
 */

const LANE_ICON = { known: Briefcase, digital: Laptop, contrast: Shuffle } as const;

/** One ground per lane, so three cards in a row do not look the same without their pictures. */
const GROUND: Record<Lane | "none", string> = {
  known: "linear-gradient(135deg, #0f3558 0%, #1b5f86 55%, #4c9aa6 100%)",
  digital: "linear-gradient(135deg, #1a2560 0%, #3346a4 55%, #7a8fe0 100%)",
  contrast: "linear-gradient(135deg, #4a2448 0%, #a04a44 55%, #dc9a4c 100%)",
  none: "linear-gradient(135deg, #12263f 0%, #2a4a6e 100%)",
};

type Shown = Pick<Opportunity, "cover" | "industry" | "mechanism" | "title" | "lead">;

function altOf(o: Shown): string {
  return o.cover?.scene ? firstSentence(o.cover.scene).slice(0, 160) : `A photograph for ${nameOf(o)}`;
}

/** Where the lead comes from, readable over a photograph. */
export function LaneChip({ lane }: { lane: Lane | null }) {
  if (!lane) return null;
  const Icon = LANE_ICON[lane];
  return (
    <span className="inline-flex h-8 items-center gap-2 rounded-full bg-night/60 px-3 text-[13px] leading-5 font-semibold text-white backdrop-blur-md">
      <Icon size={14} strokeWidth={2} aria-hidden />
      {LANE_LABEL[lane]}
    </span>
  );
}

/**
 * The wide picture at the top of a card or a dossier. `top` sits over its upper
 * edge, `children` over its lower one, where the picture is darkened for them.
 */
export function CoverHero({
  opportunity: o,
  className = "",
  eager = false,
  top,
  children,
}: {
  opportunity: Shown;
  /** The proportions, which differ between a card and a page. */
  className?: string;
  eager?: boolean;
  top?: ReactNode;
  children?: ReactNode;
}) {
  const lane = o.lead.lane;
  const Icon = lane ? LANE_ICON[lane] : null;
  return (
    <div
      className={`relative isolate flex flex-col justify-between overflow-hidden text-white ${className}`}
      style={{ background: GROUND[lane ?? "none"] }}
    >
      {Icon ? (
        <Icon
          aria-hidden
          strokeWidth={1}
          className="absolute top-1/2 right-[6%] -z-10 h-[62%] w-auto -translate-y-1/2 opacity-[0.14]"
        />
      ) : null}
      {o.cover?.image ? <CoverPhoto src={o.cover.image} alt={altOf(o)} eager={eager} /> : null}
      <div
        aria-hidden
        className="absolute inset-0 -z-10"
        style={{
          background:
            "linear-gradient(to top, rgba(8,17,30,.88) 0%, rgba(8,17,30,.5) 26%, rgba(8,17,30,0) 58%), linear-gradient(to bottom, rgba(8,17,30,.34) 0%, rgba(8,17,30,0) 26%)",
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 p-4 @3xl:p-5">{top}</div>
      <div className="flex flex-col gap-2 p-5 @3xl:px-9 @3xl:pb-8">{children}</div>
    </div>
  );
}

/** The same picture, small, for a row in a list. */
export function CoverThumb({ opportunity: o, className = "" }: { opportunity: Shown; className?: string }) {
  const lane = o.lead.lane;
  const Icon = lane ? LANE_ICON[lane] : null;
  return (
    <span
      aria-hidden={o.cover?.image ? undefined : true}
      className={`relative isolate grid shrink-0 place-items-center overflow-hidden rounded-lg text-white ${className}`}
      style={{ background: GROUND[lane ?? "none"] }}
    >
      {o.cover?.image ? (
        <CoverPhoto src={o.cover.image} alt="" />
      ) : Icon ? (
        <Icon size={22} strokeWidth={1.5} className="opacity-70" aria-hidden />
      ) : null}
    </span>
  );
}
