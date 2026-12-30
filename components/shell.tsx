import Link from "next/link";
import type { ReactNode } from "react";
import { Activity, ClipboardList, Database, Inbox, Lightbulb, LogOut, User } from "lucide-react";
import { signOutAction } from "@/app/actions";
import type { EngineGlance, OpportunityCounts } from "@/lib/db";
import { JOURNEY_DAYS, PHASE_LABEL, type JourneyView } from "@/lib/journey";
import type { Member } from "@/lib/types";
import { ENGINE_ACTIVITY, NAV } from "@/lib/vocab";
import { LocalTime } from "./local-time";
import { NavLink } from "./nav-link";

const ICON = { size: 18, strokeWidth: 1.75, "aria-hidden": true } as const;

/**
 * The brand's horizontal lockup. The files in /public/brand are the drawings
 * themselves: they are shown as images and never recolored or rebuilt with a font.
 */
export function Logo({ href = "/opportunities", height = 28 }: { href?: string; height?: number }) {
  const width = Math.round((height * 1017.07) / 200);
  return (
    <Link href={href} aria-label="Next Move B" className="inline-flex items-center px-2 py-1">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/nextmoveb-lockup-horizontal-on-dark.svg"
        alt="Next Move B"
        width={width}
        height={height}
        style={{ display: "block", width, height }}
      />
    </Link>
  );
}

/** The stacked lockup, for the sign-in screens. */
export function LogoStacked({ width = 176 }: { width?: number }) {
  const height = Math.round((width * 461.62) / 610.53);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/nextmoveb-lockup-stacked-on-dark.svg"
      alt="Next Move B"
      width={width}
      height={height}
      className="mx-auto"
      style={{ display: "block", width, height }}
    />
  );
}

function EngineLine({ glance }: { glance: EngineGlance }) {
  const dot =
    glance.state === "paused"
      ? { background: "var(--color-warn)", boxShadow: "0 0 0 3px color-mix(in srgb, var(--color-warn) 20%, transparent)" }
      : glance.state === "working"
        ? { background: "var(--color-brandtx)", boxShadow: "0 0 0 3px color-mix(in srgb, var(--color-brandtx) 20%, transparent)" }
        : glance.state === "never"
          ? { background: "var(--color-tx3)", boxShadow: "0 0 0 3px color-mix(in srgb, var(--color-tx3) 20%, transparent)" }
          : { background: "var(--color-ok)", boxShadow: "0 0 0 3px color-mix(in srgb, var(--color-ok) 20%, transparent)" };
  return (
    <span className="inline-flex items-center gap-2 text-[13px] leading-[18px] font-medium text-tx2">
      <i className="h-2 w-2 shrink-0 rounded-full" style={dot} />
      {glance.state === "paused" ? "Research paused" : null}
      {glance.state === "working" ? "Researching now" : null}
      {glance.state === "never" ? "No research yet" : null}
      {glance.state === "idle" ? (
        <span>
          {ENGINE_ACTIVITY.last} · <LocalTime iso={glance.last_run_at} mode="relative" />
        </span>
      ) : null}
    </span>
  );
}

function Count({ n, strong }: { n: number; strong?: boolean }) {
  if (n <= 0) return null;
  return (
    <span
      className="pill num ml-auto"
      style={{
        height: 20,
        padding: "0 6px",
        background: strong ? "var(--color-brandsoft)" : "var(--color-s2)",
        color: strong ? "var(--color-brandtx)" : "var(--color-tx2)",
      }}
    >
      {n}
    </span>
  );
}

/** One line on where the 90 days stand, for the small clock in the sidebar. */
function clockLine(clock: JourneyView): string {
  if (clock.phase === "done") return "Taking action";
  if (clock.phase === "explore" || clock.phase === "test" || clock.phase === "commit") {
    const stage = PHASE_LABEL[clock.phase];
    if (!clock.gate) return stage;
    return clock.late ? `${stage} · past day ${clock.gate.day}` : `${stage} · due day ${clock.gate.day}`;
  }
  return "";
}

/** The 90 days at a glance. It links to the page where the clock lives. */
function Clock({ clock }: { clock: JourneyView }) {
  const share = clock.started ? Math.min(clock.day / JOURNEY_DAYS, 1) : 0;
  const color =
    clock.phase === "done" ? "var(--color-ok)" : clock.late ? "var(--color-warn)" : "var(--color-brand)";
  return (
    <Link
      href="/opportunities#plan"
      className="mx-1 flex flex-col gap-2 rounded-xl border border-line px-3 py-3 hover:border-line2"
      aria-label="Your 90 days"
    >
      {clock.started ? (
        <>
          <span className="flex items-baseline justify-between gap-2">
            <b className="num text-[15px] leading-5 font-semibold text-tx">
              Day {clock.day}
              <span className="font-medium text-tx3"> of {JOURNEY_DAYS}</span>
            </b>
            {clock.phase === "done" ? null : (
              <span className="num text-[12px] leading-4 text-tx3">{clock.daysLeft} left</span>
            )}
          </span>
          <span className="block h-1 overflow-hidden rounded-full bg-s3">
            <span
              className="block h-full rounded-full"
              style={{ width: `${Math.round(share * 100)}%`, background: color }}
            />
          </span>
          <span className="text-[12px] leading-4 text-tx3">{clockLine(clock)}</span>
        </>
      ) : (
        <>
          <b className="text-[14px] leading-5 font-semibold text-tx">{JOURNEY_DAYS} days</b>
          <span className="text-[12px] leading-4 text-tx3">The clock has not started</span>
        </>
      )}
    </Link>
  );
}

/** Sidebar on desktop, top bar and tab bar on a phone. */
export function Shell({
  member,
  counts,
  waiting,
  glance,
  clock,
  children,
}: {
  member: Member;
  counts: OpportunityCounts;
  /** Opportunities the member has not reacted to yet. */
  waiting: number;
  glance: EngineGlance;
  clock: JourneyView;
  children: ReactNode;
}) {
  const firstName = member.name.trim().split(/\s+/)[0] || member.email;
  return (
    <div className="min-h-screen md:flex">
      <aside className="night sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col gap-6 overflow-y-auto px-4 py-6 md:flex">
        <Logo />
        <Clock clock={clock} />
        <nav aria-label="Sections" className="flex flex-col gap-1">
          <NavLink href="/opportunities" className="nav shell-nav">
            <Inbox {...ICON} />
            <span>{NAV.opportunities}</span>
            <Count n={waiting} strong />
          </NavLink>
          <NavLink href="/working" className="nav shell-nav">
            <ClipboardList {...ICON} />
            <span>{NAV.working}</span>
            <Count n={counts.working} />
          </NavLink>
          <NavLink href="/about" className="nav shell-nav">
            <Lightbulb {...ICON} />
            <span>{NAV.about}</span>
          </NavLink>
          <NavLink href="/profile" className="nav shell-nav">
            <User {...ICON} />
            <span>{NAV.profile}</span>
          </NavLink>
        </nav>
        <div className="mt-auto flex flex-col gap-3 px-2">
          {member.role === "admin" ? (
            <NavLink
              href="/report"
              className="nav shell-nav"
              style={{ fontSize: 13, margin: "0 -8px -8px" }}
            >
              <Activity size={16} strokeWidth={1.75} aria-hidden />
              <span>{NAV.report}</span>
            </NavLink>
          ) : null}
          <NavLink href="/engine" className="nav shell-nav" style={{ fontSize: 13, margin: "0 -8px" }}>
            <Database size={16} strokeWidth={1.75} aria-hidden />
            <span>{NAV.engine}</span>
          </NavLink>
          <EngineLine glance={glance} />
          <span className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-s3 text-[12px] font-semibold">
              {firstName.charAt(0).toUpperCase()}
            </span>
            <span className="truncate text-[13px] font-medium text-tx2">{firstName}</span>
          </span>
          <form action={signOutAction}>
            <button
              type="submit"
              className="btn bg"
              style={{
                minHeight: 36,
                fontSize: 13,
                justifyContent: "flex-start",
                padding: "0 8px",
                marginLeft: -8,
              }}
            >
              <LogOut size={16} strokeWidth={1.75} aria-hidden />
              Exit
            </button>
          </form>
        </div>
      </aside>

      <header className="night sticky top-0 z-20 flex items-center justify-between px-3 py-2 md:hidden">
        <Logo height={24} />
        {clock.started ? (
          <Link
            href="/opportunities#plan"
            className="num rounded-full border border-line2 px-2.5 py-1 text-[12px] leading-4 font-semibold text-tx2"
          >
            Day {clock.day} of {JOURNEY_DAYS}
          </Link>
        ) : null}
        <form action={signOutAction} className="ml-auto">
          <button className="inline-flex size-10 items-center justify-center text-tx2" aria-label="Exit" type="submit">
            <LogOut {...ICON} />
          </button>
        </form>
        <NavLink
          href="/engine"
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-tx2"
          activeClassName="text-tx"
        >
          <Database size={16} strokeWidth={1.75} aria-hidden />
          {NAV.engine}
        </NavLink>
      </header>

      <main className="min-w-0 flex-1">{children}</main>

      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-[1.25fr_1fr_1fr_1fr] border-t border-line bg-s1/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <NavLink href="/opportunities" className="tab" activeClassName="on">
          <Inbox {...ICON} />
          <span>{NAV.opportunities}</span>
        </NavLink>
        <NavLink href="/working" className="tab" activeClassName="on">
          <ClipboardList {...ICON} />
          <span>{NAV.working}</span>
        </NavLink>
        <NavLink href="/about" className="tab" activeClassName="on">
          <Lightbulb {...ICON} />
          <span>{NAV.about}</span>
        </NavLink>
        <NavLink href="/profile" className="tab" activeClassName="on">
          <User {...ICON} />
          <span>{NAV.profile}</span>
        </NavLink>
      </nav>
    </div>
  );
}
