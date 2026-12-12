import type { CSSProperties, ReactNode } from "react";
import type { Backing, LadderState, RoleTag, Route, UncertainState, Verdict } from "@/lib/types";
import {
  BACKING_LABEL,
  COULD_RULE_OUT,
  LADDER_STATE_LABEL,
  ROLE_TAG_LABEL,
  ROUTE_LABEL,
  UNCERTAIN_LABEL,
  VERDICT_LABEL,
} from "@/lib/vocab";

/** Small shared pieces. Colors follow the design files exactly. */

const AMBER_SOFT: CSSProperties = { background: "color-mix(in srgb, var(--color-warn) 12%, transparent)", color: "var(--color-warn)" };
const AMBER_LINE: CSSProperties = { border: "1px solid var(--color-warn)", color: "var(--color-warn)" };
const BLUE_SOFT: CSSProperties = { background: "var(--color-brandsoft)", color: "var(--color-brandtx)" };
const GREEN_SOFT: CSSProperties = { background: "color-mix(in srgb, var(--color-ok) 12%, transparent)", color: "var(--color-ok)" };
const GRAY_DASHED: CSSProperties = {
  background: "var(--color-s2)",
  color: "var(--color-tx2)",
  border: "1px dashed var(--color-line3)",
};

const BACKING_STYLE: Record<Backing, CSSProperties> = {
  documented_deal: GREEN_SOFT,
  operator_statement: BLUE_SOFT,
  assumption: AMBER_SOFT,
  open_question: GRAY_DASHED,
  to_confirm: AMBER_LINE,
  scenario_input: AMBER_SOFT,
};

/** What backs a figure or an answer, with whose role it is when that matters. */
export function BackingPill({ backing, role }: { backing: Backing; role?: RoleTag }) {
  const tag = role && role !== "none" ? ` · ${ROLE_TAG_LABEL[role]}` : "";
  return (
    <span className="ev" style={BACKING_STYLE[backing]}>
      {BACKING_LABEL[backing]}
      {tag}
    </span>
  );
}

const STATE_STYLE: Record<UncertainState, CSSProperties> = {
  open: AMBER_SOFT,
  to_confirm: AMBER_LINE,
  partly_backed: BLUE_SOFT,
  backed: GREEN_SOFT,
};

/** State of "The money" or "Your access". */
export function StatePill({ state }: { state: UncertainState }) {
  return (
    <span className="pill" style={STATE_STYLE[state]}>
      {UNCERTAIN_LABEL[state]}
    </span>
  );
}

/** The way an open question can be answered. */
export function RoutePill({ route }: { route: Route }) {
  return (
    <span
      className="ev"
      style={{ background: "var(--color-s2)", color: "var(--color-tx2)", border: "1px solid var(--color-line2)" }}
    >
      {ROUTE_LABEL[route]}
    </span>
  );
}

export function RuleOutPill() {
  return (
    <span className="ev" style={{ border: "1px solid var(--color-bad)", color: "var(--color-bad)" }}>
      {COULD_RULE_OUT}
    </span>
  );
}

const VERDICT_STYLE: Record<Verdict, CSSProperties> = {
  yes: GREEN_SOFT,
  not_yet: AMBER_SOFT,
  no: { background: "color-mix(in srgb, var(--color-bad) 12%, transparent)", color: "var(--color-bad)" },
  not_checked: { color: "var(--color-tx3)", border: "1px dashed var(--color-line3)" },
};

export function VerdictPill({ verdict }: { verdict: Verdict }) {
  return (
    <span className="pill" style={VERDICT_STYLE[verdict]}>
      {VERDICT_LABEL[verdict]}
    </span>
  );
}

export type Tone = "gray" | "dim" | "blue" | "blueLine" | "green" | "amber" | "amberLine" | "red";

const TONE_STYLE: Record<Tone, CSSProperties> = {
  gray: { background: "var(--color-s3)", color: "var(--color-tx)" },
  dim: { background: "var(--color-s2)", color: "var(--color-tx2)" },
  blue: BLUE_SOFT,
  blueLine: { border: "1px solid var(--color-brand)", color: "var(--color-brandtx)" },
  green: GREEN_SOFT,
  amber: AMBER_SOFT,
  amberLine: AMBER_LINE,
  red: { background: "color-mix(in srgb, var(--color-bad) 12%, transparent)", color: "var(--color-bad)" },
};

export function Pill({ tone = "dim", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="pill" style={TONE_STYLE[tone]}>
      {children}
    </span>
  );
}

/** Rung state on the evidence ladder: check, ring, or dashed ring. */
export function LadderIcon({ state }: { state: LadderState }) {
  const common = {
    viewBox: "0 0 24 24",
    role: "img" as const,
    "aria-label": LADDER_STATE_LABEL[state],
    width: 16,
    height: 16,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    style: { flexShrink: 0 },
  };
  if (state === "proven") {
    return (
      <svg {...common} style={{ ...common.style, color: "var(--color-ok)" }}>
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }
  if (state === "claimed") {
    return (
      <svg {...common} style={{ ...common.style, color: "var(--color-brandtx)" }}>
        <circle cx="12" cy="12" r="9" />
      </svg>
    );
  }
  return (
    <svg {...common} strokeDasharray="3 3" style={{ ...common.style, color: "var(--color-tx3)" }}>
      <circle cx="12" cy="12" r="9" />
    </svg>
  );
}

export function PageHeader({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="m-0 text-[26px] leading-8 font-bold tracking-[-0.01em]">{title}</h1>
        {sub ? <p className="mt-1.5 mb-0 text-[15px] leading-[22px] text-tx2">{sub}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

/** A quiet block for "nothing here yet", with the reason and what happens next. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card px-6 py-10 text-center">
      <p className="h3">{title}</p>
      {children ? (
        <div className="mx-auto mt-2 max-w-[520px] text-[15px] leading-[22px] text-tx2">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** Label and value stacked, for the small figures at the top of a page. */
export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card flex min-w-[220px] flex-1 flex-col gap-1 p-4">
      <p className="lbl">{label}</p>
      <p className="num m-0 text-[20px] leading-7 font-bold">{value}</p>
      {sub ? <p className="sm">{sub}</p> : null}
    </div>
  );
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const usdCents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const money = (n: number | null | undefined) => (n == null ? "" : usd.format(n));
export const moneyCents = (n: number | null | undefined) => (n == null ? "" : usdCents.format(n));
