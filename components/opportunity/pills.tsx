import type { CSSProperties, ReactNode } from "react";
import type { AwayVerdict, Lane, Opportunity } from "@/lib/types";
import { AWAY_LABEL, LANE_LABEL, RULES } from "@/lib/vocab";

/** Small pieces shared by the card on Opportunities and by the dossier. */

/** Industry sits next to the mechanism, a step quieter. */
export function IndustryPill({ children }: { children: ReactNode }) {
  return (
    <span className="pill" style={{ border: "1px solid #2A323E", color: "#A9B2BF" }}>
      {children}
    </span>
  );
}

export function NewPill() {
  return (
    <span className="pill" style={{ background: "#0F1A28", color: "#4DA3FF" }}>
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: "#208EFF" }} />
      New
    </span>
  );
}

/** Where the lead comes from. Nothing when it has not been placed yet. */
export function LanePill({ lane }: { lane: Lane | null }) {
  if (!lane) return null;
  return (
    <span className="pill" style={{ background: "#1E2530", color: "#F2F4F7" }}>
      {LANE_LABEL[lane]}
    </span>
  );
}

const AWAY_STYLE: Record<AwayVerdict, CSSProperties> = {
  keeps_running: { background: "rgba(60,203,127,.12)", color: "#3CCB7F" },
  slows: { background: "rgba(240,180,76,.12)", color: "#F0B44C" },
  stops: { background: "rgba(242,109,109,.12)", color: "#F26D6D" },
  unknown: { background: "#171C24", color: "#A9B2BF", border: "1px dashed #3A4453" },
};

/** What happens to the business when the owner steps away for two weeks. */
export function AwayPill({
  verdict,
  size = "pill",
}: {
  verdict: AwayVerdict;
  /** "ev" is the small size that sits inside a line of text. */
  size?: "pill" | "ev";
}) {
  return (
    <span className={size} style={AWAY_STYLE[verdict]}>
      {AWAY_LABEL[verdict]}
    </span>
  );
}

/** True when nothing is known yet about stepping away. */
export function awayUnknown(away: Opportunity["card"]["away"]): boolean {
  return !away.text && away.verdict === "unknown";
}

export type RulesFit = {
  /** False for an opportunity written before rules were checked: say nothing about it. */
  assessed: boolean;
  /** Deal-breakers it breaks. The engine drops these, so this is normally empty. */
  breaks: string[];
  /** Preferences it bends, each with the reason. */
  bends: string[];
};

/** How an opportunity stands against the member's own rules. */
export function rulesOf(o: Pick<Opportunity, "card" | "dossier" | "lead">): RulesFit {
  const clean = (items: string[]) => items.map((item) => item.trim()).filter(Boolean);
  const breaks = clean(o.dossier.rules.breaks);
  const fromDossier = clean(o.dossier.rules.bends);
  const bends = fromDossier.length > 0 ? fromDossier : clean(o.card.rules.bends);
  const work = o.dossier.work;
  const assessed =
    breaks.length > 0 ||
    bends.length > 0 ||
    Boolean(o.lead.lane) ||
    !awayUnknown(o.card.away) ||
    Boolean(
      work.to_start ||
        work.normal_week ||
        work.when_it_breaks ||
        work.two_weeks_away ||
        work.to_grow,
    );
  return { assessed, breaks, bends };
}

export function RulesPill({ fit }: { fit: RulesFit }) {
  if (fit.breaks.length > 0) {
    return (
      <span className="pill" style={{ background: "rgba(242,109,109,.12)", color: "#F26D6D" }}>
        Breaks a deal-breaker
      </span>
    );
  }
  if (fit.bends.length > 0) {
    return (
      <span className="pill" style={{ background: "rgba(240,180,76,.12)", color: "#F0B44C" }}>
        {RULES.bends(fit.bends.length)}
      </span>
    );
  }
  return (
    <span className="pill" style={{ background: "rgba(60,203,127,.12)", color: "#3CCB7F" }}>
      {RULES.fits}
    </span>
  );
}
