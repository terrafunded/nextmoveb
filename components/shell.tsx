import Link from "next/link";
import type { ReactNode } from "react";
import { ClipboardList, Database, Inbox, LogOut, User } from "lucide-react";
import { signOutAction } from "@/app/actions";
import type { EngineGlance, OpportunityCounts } from "@/lib/db";
import type { Member } from "@/lib/types";
import { NAV } from "@/lib/vocab";
import { LocalTime } from "./local-time";
import { NavLink } from "./nav-link";

const ICON = { size: 18, strokeWidth: 1.75, "aria-hidden": true } as const;

export function Logo({ href = "/opportunities" }: { href?: string }) {
  return (
    <Link
      href={href}
      aria-label="Next Move B, go to Opportunities"
      className="flex items-center gap-2.5 px-2 py-1"
    >
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="#208EFF"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
      </svg>
      <span className="flex items-baseline gap-[5px]">
        <span className="text-[15px] text-brand">Next</span>
        <span className="text-[12px] font-light tracking-[0.12em] text-tx">MOVE</span>
        <span className="text-[12px] font-semibold text-brand">B</span>
      </span>
    </Link>
  );
}

function EngineLine({ glance }: { glance: EngineGlance }) {
  const dot =
    glance.state === "paused"
      ? { background: "#F0B44C", boxShadow: "0 0 0 3px rgba(240,180,76,.2)" }
      : glance.state === "working"
        ? { background: "#4DA3FF", boxShadow: "0 0 0 3px rgba(77,163,255,.2)" }
        : glance.state === "never"
          ? { background: "#7C8796", boxShadow: "0 0 0 3px rgba(124,135,150,.2)" }
          : { background: "#3CCB7F", boxShadow: "0 0 0 3px rgba(60,203,127,.2)" };
  return (
    <span className="inline-flex items-center gap-2 text-[13px] leading-[18px] font-medium text-tx2">
      <i className="h-2 w-2 shrink-0 rounded-full" style={dot} />
      {glance.state === "paused" ? "Research paused" : null}
      {glance.state === "working" ? "Researching now" : null}
      {glance.state === "never" ? "No research yet" : null}
      {glance.state === "idle" ? (
        <span>
          Up to date · <LocalTime iso={glance.last_run_at} mode="relative" />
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
        background: strong ? "#0F1A28" : "#171C24",
        color: strong ? "#4DA3FF" : "#A9B2BF",
      }}
    >
      {n}
    </span>
  );
}

/** Sidebar on desktop, top bar and tab bar on a phone. */
export function Shell({
  member,
  counts,
  glance,
  children,
}: {
  member: Member;
  counts: OpportunityCounts;
  glance: EngineGlance;
  children: ReactNode;
}) {
  const firstName = member.name.trim().split(/\s+/)[0] || member.email;
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col gap-8 border-r border-line px-4 py-6 md:flex">
        <Logo />
        <nav aria-label="Sections" className="flex flex-col gap-1">
          <NavLink href="/opportunities" className="nav shell-nav">
            <Inbox {...ICON} />
            <span>{NAV.opportunities}</span>
            <Count n={counts.ready} strong />
          </NavLink>
          <NavLink href="/working" className="nav shell-nav">
            <ClipboardList {...ICON} />
            <span>{NAV.working}</span>
            <Count n={counts.working} />
          </NavLink>
          <NavLink href="/profile" className="nav shell-nav">
            <User {...ICON} />
            <span>{NAV.profile}</span>
          </NavLink>
        </nav>
        <div className="mt-auto flex flex-col gap-3 px-2">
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
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-bg/95 px-3 py-2 backdrop-blur md:hidden">
        <Logo />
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
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-line bg-s1/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <NavLink href="/opportunities" className="tab" activeClassName="on">
          <Inbox {...ICON} />
          <span>{NAV.opportunities}</span>
        </NavLink>
        <NavLink href="/working" className="tab" activeClassName="on">
          <ClipboardList {...ICON} />
          <span>{NAV.working}</span>
        </NavLink>
        <NavLink href="/profile" className="tab" activeClassName="on">
          <User {...ICON} />
          <span>{NAV.profile}</span>
        </NavLink>
      </nav>
    </div>
  );
}
