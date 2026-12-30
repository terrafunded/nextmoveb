import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { LocalTime } from "@/components/local-time";
import { moneyCents, PageHeader, Pill, Stat, type Tone } from "@/components/ui";
import { listMembers, requireMember } from "@/lib/auth";
import { config, emailEnabled, imagesEnabled } from "@/lib/config";
import { nameOf } from "@/lib/cover";
import {
  countReactions,
  getEngineGlance,
  getJourney,
  deliveryWindow,
  getProfile,
  getSettings,
  listJobs,
  listOpenQuestions,
  listOpportunities,
  listResearchBuilds,
  listUsageSince,
} from "@/lib/db";
import { viewJourney } from "@/lib/journey";
import {
  LANES,
  ROUTES,
  type Job,
  type JobKind,
  type Member,
  type Opportunity,
  type Route,
} from "@/lib/types";
import { ENGINE_ACTIVITY, JOURNEY, LANE_LABEL, LANE_LINE, ROUTE_LABEL } from "@/lib/vocab";
import { Access } from "./access";
import { ClearRehearsal, EmailStatus, OutOfScope, Pictures } from "./admin-tools";
import { Controls } from "./controls";
import {
  countMovedOffWeb,
  daysAgoIso,
  deliveryStats,
  funnelOf,
  lanesOf,
  lastRuns,
  listDroppedByRules,
  listEngineOpportunities,
  mechanismsOf,
  nightLabel,
  questionsByRoute,
  readBudget,
  type DroppedByRule,
  type EngineOpportunity,
} from "./data";
import { BlockedSources, OwnLeadForm } from "./forms";
import type { MemberRow } from "./state";

export const metadata = { title: "Engine" };

const ROUTE_LINE: Record<Route, string> = {
  web: "Published terms and public records.",
  operator: "The contact is prepared for you.",
  you: "Only you know it.",
  commercial: "Answered in the market.",
};

const JOB_KIND_LABEL: Record<JobKind, string> = {
  scout: "Scout for leads",
  dossier: "Dossier",
  question: "Open question",
  contact_kit: "Contact kit",
  portrait: JOURNEY.portrait_title,
  launch_plan: "First weeks of the one picked",
  cover: "Name and picture",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Section({
  title,
  sub,
  aside,
  children,
}: {
  title: string;
  sub?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 className="h3">{title}</h2>
          {sub ? <p className="sm mt-0.5">{sub}</p> : null}
        </div>
        {aside ? <p className="sm num">{aside}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Step({
  n,
  label,
  line,
  quiet,
  wide,
}: {
  n: number;
  label: string;
  line?: string;
  /** The last step, shown hollow until something reaches it. */
  quiet?: boolean;
  wide?: boolean;
}) {
  const style: CSSProperties = quiet
    ? { border: "1px dashed var(--color-line3)", flexBasis: wide ? 200 : 120 }
    : { background: "var(--color-s2)", flexBasis: wide ? 200 : 120 };
  return (
    <li className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg px-4 py-3.5" style={style}>
      <b
        className="num text-[28px] leading-[34px] font-bold"
        style={quiet ? { color: "var(--color-tx2)" } : undefined}
      >
        {n}
      </b>
      <span
        className={
          line
            ? "text-[13px] leading-[18px] font-semibold text-tx"
            : "text-[13px] leading-[18px] text-tx2"
        }
      >
        {label}
      </span>
      {line ? <span className="text-[13px] leading-[18px] text-tx2">{line}</span> : null}
    </li>
  );
}

const Arrow = () => (
  <li className="hidden items-center text-tx3 md:flex" aria-hidden="true">
    <ChevronRight size={16} strokeWidth={1.75} />
  </li>
);

/** One cell of the mechanisms table: right-aligned on desktop, "label · value" on a phone. */
function Cell({ label, value }: { label: string; value: number | null }) {
  return (
    <span className="flex items-baseline justify-between gap-3 md:block md:text-right">
      <span className="sm md:hidden">{label}</span>
      <span className="num" style={value === 0 ? { color: "var(--color-tx2)" } : undefined}>
        {value ?? ""}
      </span>
    </span>
  );
}

const MECH_GRID =
  "md:grid md:grid-cols-[minmax(220px,2.4fr)_repeat(4,minmax(88px,1fr))] md:items-center md:gap-4";

function ownLeadState(o: EngineOpportunity): { tone: Tone; label: string } {
  if (o.status === "rejected") return { tone: "dim", label: "Dropped by the engine" };
  if (o.status === "researching") return { tone: "blue", label: "In research" };
  if (o.status === "set_aside") return { tone: "dim", label: "Set aside" };
  return { tone: "green", label: "Dossier ready" };
}

function jobState(job: Job): { tone: Tone; label: string } {
  if (job.status === "failed") return { tone: "red", label: "Failed" };
  if (job.status === "running") return { tone: "blue", label: "Running" };
  if (job.status === "done") return { tone: "green", label: "Done" };
  return job.error ? { tone: "amber", label: "Will retry" } : { tone: "dim", label: "Queued" };
}

function Queue({ jobs, titles }: { jobs: Job[]; titles: Map<string, string> }) {
  if (jobs.length === 0) return <p className="sm">Nothing has been queued yet.</p>;
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {jobs.map((job) => {
        const state = jobState(job);
        const title = job.opportunity_id ? titles.get(job.opportunity_id) : undefined;
        const lane = LANES.find(key => job.payload.lane === key);
        const reason = job.kind === "scout" && (job.result?.reason ?? job.result?.skipped);
        const discovery = job.kind === "scout" ? job.result?.discovery as
          { owner?: string; generated?: number; eligible?: number; assigned?: number[] } | undefined : undefined;
        return (
          <li
            key={job.id}
            className="flex flex-col gap-2 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <div className="min-w-0 flex-1 basis-[220px]">
                <div className="text-[14px] leading-5 font-semibold">
                  {JOB_KIND_LABEL[job.kind] ?? job.kind}
                  {lane ? ` · ${LANE_LABEL[lane]}` : ""}
                  {lane && job.payload.pass === 2 ? " · Second search" : ""}
                  {lane && job.payload.pass === 3 ? ` · ${ENGINE_ACTIVITY.final}` : ""}
                </div>
                {title ? <p className="sm break-words">{title}</p> : null}
                {discovery?.owner === job.id && typeof discovery.generated === "number" ? (
                  <p className="sm">
                    {discovery.generated} possibilities considered across all groups · {discovery.eligible} after filtering
                  </p>
                ) : null}
                {discovery?.assigned?.length ? (
                  <p className="sm">{plural(discovery.assigned.length, "option", "options")} shortlisted for this search</p>
                ) : null}
                {typeof reason === "string" ? <p className="sm break-words">{reason}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Pill tone={state.tone}>{state.label}</Pill>
                <span className="sm num">{plural(job.attempts, "try", "tries")}</span>
                <span className="sm num">
                  <LocalTime
                    iso={job.finished_at ?? job.started_at ?? job.created_at}
                    mode="datetime"
                  />
                </span>
              </div>
            </div>
            {job.error ? (
              <p
                className="m-0 rounded-lg px-3 py-2 text-[13px] leading-[18px] break-words whitespace-pre-wrap"
                style={{ background: "color-mix(in srgb, var(--color-bad) 8%, transparent)", color: "var(--color-bad)" }}
              >
                {job.error}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** A read that failed must not take the page down with it. */
async function safe<T>(what: string, read: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    console.error(`engine page: ${what} failed`, error instanceof Error ? error.message : error);
    return fallback;
  }
}

export default async function EnginePage() {
  const member = await requireMember();
  const isAdmin = member.role === "admin";

  const [
    opportunities,
    dropped,
    usage,
    builds,
    openQuestions,
    moved,
    budget,
    glance,
    stored,
    settings,
    journey,
    reactionCount,
  ] = await Promise.all([
    safe("opportunities", listEngineOpportunities, [] as EngineOpportunity[]),
    safe("dropped by rules", () => listDroppedByRules(20), {
      rows: [] as DroppedByRule[],
      total: 0,
    }),
    safe("usage", () => listUsageSince(daysAgoIso(30)), []),
    safe("research builds", () => listResearchBuilds(daysAgoIso(30), true), null),
    safe("open questions", listOpenQuestions, []),
    safe("moved questions", () => countMovedOffWeb(daysAgoIso(7)), 0),
    readBudget(),
    getEngineGlance(),
    getProfile(),
    getSettings(),
    getJourney(),
    safe("reactions", countReactions, 0),
  ]);
  const view = viewJourney(journey);
  const [jobs, members, shown] = isAdmin
    ? await Promise.all([
        safe("jobs", () => listJobs({ limit: 20 }), [] as Job[]),
        safe("members", listMembers, [] as Member[]),
        safe("shown", () => listOpportunities(["ready", "working"]), [] as Opportunity[]),
      ])
    : [[] as Job[], [] as Member[], [] as Opportunity[]];

  const history = settings.daily_briefs && isAdmin ? await safe("delivery",deliveryWindow,null) : null;
  const delivery = history?.days[0];
  const stats = history ? deliveryStats(history,opportunities) : null;
  const daily = settings.daily_briefs && view.scouting;
  const funnel = funnelOf(opportunities);
  const lanes = lanesOf(opportunities);
  const mechanisms = mechanismsOf(opportunities);
  const named = mechanisms.filter((m) => m.name);
  const foundByEngine = named.filter((m) => m.found_by_engine).length;
  const routes = questionsByRoute(openQuestions, opportunities);
  const openTotal = ROUTES.reduce((sum, r) => sum + routes[r], 0);
  const runs = lastRuns(usage, builds);
  const ownLeads = opportunities.filter((o) => o.origin === "member");
  const titles = new Map(opportunities.map((o) => [o.id, o.title]));

  const paused = settings.engine_paused || budget.paused;
  const profileSaved = Boolean(stored.completed_at);
  const capReached = budget.cap > 0 && budget.spent >= budget.cap;
  const nearCap = budget.cap > 0 && budget.spent / budget.cap > 0.8;

  const closed = view.phase === "done";
  const line: ReactNode = closed ? (
    <>Research has stopped. To resume, select Undo in <Link href="/opportunities">Opportunities</Link>.</>
  ) : !profileSaved ? (
    <>
      Research starts when the profile is saved. <Link href="/profile">Open My profile</Link>
    </>
  ) : paused ? (
    "Research is paused. Nothing runs until you resume it."
  ) : capReached ? (
    daily ? "Paid research is on hold. Verified ideas in reserve can still be delivered." : "This month's budget is used up. Research starts again next month."
  ) : glance.state === "working" ? (
    "A round is running now."
  ) : view.phase === "test" ? (
    "No new ideas now. Each night it searches the open questions of your finalists and prepares your contacts."
  ) : view.phase === "commit" ? (
    "It works only on the one you picked."
  ) : view.phase === "explore" && !view.scouting ? (
    `The search for new ideas ended on day ${view.exploreDays}. It starts again only if you keep looking.`
  ) : (
    daily ? "It checks delivery every five minutes. Saving an idea starts its full report." :
    "It runs every night. It keeps a few opportunities waiting for your reaction and looks for more as you react."
  );

  const memberRows: MemberRow[] = members.map((m) => ({
    id: m.id,
    name: m.name,
    email: m.email,
    role: m.role,
    receives_email: m.receives_email,
  }));

  return (
    <div className="page">
      <PageHeader title="Engine" sub="How the research runs. You don't need this page to decide." />

      <div className="flex flex-wrap gap-4">
        <Stat
          label="Coverage"
          value={`${plural(funnel.leads, "model", "models")} · ${plural(named.length, "mechanism", "mechanisms")}`}
          sub={
            foundByEngine > 0
              ? `${plural(foundByEngine, "mechanism", "mechanisms")} found by the engine.`
              : "Every niche the engine has looked at."
          }
        />
        <Stat
          label="This month"
          value={
            <span style={nearCap ? { color: "var(--color-warn)" } : undefined}>
              {moneyCents(budget.spent)} of {moneyCents(budget.cap).replace(/\.00$/, "")}
            </span>
          }
          sub={
            closed
              ? "The 90 days are closed."
              : capReached
                ? "The cap is reached. Research starts again next month."
                : "The research stops if the cap is reached."
          }
        />
        <Stat
          label="Last run"
          value={
            glance.last_run_at ? <LocalTime iso={glance.last_run_at} mode="relative" /> : "Not yet"
          }
          sub={closed ? "Research has stopped." : daily ? "Daily publication starts at 09:00 UTC." : "It runs every night. An opportunity shows up when its dossier is ready."}
        />
      </div>

      {daily && isAdmin ? (
        <Section title="Daily ideas" sub="Verified ideas stay private until publication. Below six, the engine works towards nine within the budget.">
          {delivery ? (
            <div className="flex flex-col gap-2">
              <p className="num font-semibold">
                {delivery.day} UTC · {delivery.delivered} of {delivery.target} published · {delivery.stock} in reserve
              </p>
              <p className="sm">Last checked <LocalTime iso={delivery.checked_at} mode="relative" /> · {delivery.attempts} searches scheduled</p>
              {delivery.state === "short" ? <p role="alert">Some ideas are missing. Delivery checks continue today.</p> : null}
              {delivery.reason ? <p className="sm">{delivery.reason}</p> : null}
              {stats && stats.days > 0 ? (
                <div className="mt-2 border-t border-line pt-3">
                  <p className="cap">Last {plural(stats.days,"completed delivery day","completed delivery days")}</p>
                  <p className="sm mt-2">
                    {stats.full} reached the automatic target · {stats.zero} with no ideas · {stats.duplicates} duplicate releases
                  </p>
                  <p className="sm">
                    {stats.automatic} automatic · {stats.saved} still saved · {stats.tested} commercial checks started · {stats.other} published separately
                  </p>
                  <p className="sm">
                    {moneyCents(stats.spend)} spent on discovery, including misses and reserve
                    {stats.perIdea != null ? " · " + moneyCents(stats.perIdea) + " per automatic release" : ""}
                  </p>
                </div>
              ) : null}
            </div>
          ) : <p className="sm">Waiting for the first delivery check.</p>}
        </Section>
      ) : null}
      <Section
        title="Where the leads come from"
        sub="The engine checks who pays, which prices have evidence and how your week would differ from earlier ideas."
      >
        <ul className="m-0 flex list-none flex-wrap items-stretch gap-2 p-0">
          {LANES.map((lane) => (
            <Step key={lane} n={lanes[lane]} label={LANE_LABEL[lane]} line={LANE_LINE[lane]} wide />
          ))}
        </ul>
        {lanes.unplaced > 0 ? (
          <p className="sm">
            <b className="num text-tx">{lanes.unplaced}</b> not placed yet. A lead you typed in is
            placed when its dossier is ready.
          </p>
        ) : null}
      </Section>

      {closed ? (
        <p className="sm">{line}</p>
      ) : (
        <Controls paused={paused} canRun={profileSaved && !paused && !capReached} line={line} />
      )}

      <Section
        title="From story to evidence"
        sub="The measure that matters: how many stories turn into evidence, and then into a payment."
      >
        <ol className="m-0 flex list-none flex-wrap items-stretch gap-2 p-0">
          <Step n={funnel.leads} label="Leads found" />
          <Arrow />
          <Step n={funnel.dossiers} label="Dossiers ready" />
          <Arrow />
          <Step n={funnel.worked} label="Worked on" />
          <Arrow />
          <Step n={funnel.checks} label="Checks finished" />
          <Arrow />
          <Step n={funnel.market} label="In the market" />
          <Arrow />
          <Step n={funnel.paid} label="Paid" quiet={funnel.paid === 0} />
        </ol>
      </Section>

      <Section
        title="Open questions by route"
        sub="Each open question goes to the place that can actually answer it."
        aside={`${openTotal} open`}
      >
        <ul className="m-0 flex list-none flex-wrap items-stretch gap-2 p-0">
          {ROUTES.map((route) => (
            <Step
              key={route}
              n={routes[route]}
              label={ROUTE_LABEL[route]}
              line={ROUTE_LINE[route]}
              wide
            />
          ))}
        </ul>
        <p className="sm border-t border-line pt-3">
          Moved off the web this week: <b className="num text-tx">{moved}</b>. Two nights with
          nothing new is the limit. Questions that could rule an opportunity out go first.
        </p>
      </Section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="h3">Mechanisms</h2>
          <p className="sm">How the money is made. The industry is tracked apart.</p>
        </div>
        {mechanisms.length === 0 ? (
          <div className="card px-5 py-6">
            <p className="sm">No mechanisms yet. They appear with the first leads.</p>
          </div>
        ) : (
          <div className="card overflow-hidden text-[14px] leading-5">
            <div className={`hidden border-b border-line px-5 py-3 ${MECH_GRID}`}>
              <span className="lbl">Mechanism</span>
              <span className="lbl text-right">Industries seen</span>
              <span className="lbl text-right">Models researched</span>
              <span className="lbl text-right">Dossiers ready</span>
              <span className="lbl text-right">Worked on</span>
            </div>
            {mechanisms.map((m) => (
              <div
                key={m.name || "none"}
                className={`flex flex-col gap-1.5 border-b border-line px-5 py-3 ${MECH_GRID}`}
              >
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-semibold">
                  {m.name || <span className="text-tx2">Not classified yet</span>}
                  {m.found_by_engine ? (
                    <Pill tone="blueLine">New · found by the engine</Pill>
                  ) : null}
                </span>
                <Cell label="Industries seen" value={m.industries} />
                <Cell label="Models researched" value={m.models} />
                <Cell label="Dossiers ready" value={m.dossiers} />
                <Cell label="Worked on" value={m.worked} />
              </div>
            ))}
            <div className={`flex flex-col gap-1.5 bg-s2 px-5 py-3 font-bold ${MECH_GRID}`}>
              <span>Total</span>
              <span className="hidden md:block" />
              <Cell label="Models researched" value={funnel.leads} />
              <Cell label="Dossiers ready" value={funnel.dossiers} />
              <Cell label="Worked on" value={funnel.worked} />
            </div>
          </div>
        )}
        <p className="sm">
          An open list. The engine adds a mechanism when it finds one that fits none of these.
          Variety is a preference, not a rule.
        </p>
      </section>

      <div
        className="grid items-start gap-6"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))" }}
      >
        <Section title="Last 5 runs" sub={ENGINE_ACTIVITY.coverage}>
          {runs.length === 0 ? (
            <p className="sm">No runs yet.</p>
          ) : (
            <div className="text-[14px] leading-5">
              <div className="grid grid-cols-[minmax(0,.9fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,1.3fr)_minmax(0,.9fr)] items-end gap-2 border-b border-line pb-2.5 md:gap-3">
                <span className="lbl">Night</span>
                <span className="lbl text-right">Searches</span>
                <span className="lbl text-right">Leads</span>
                <span className="lbl text-right">{ENGINE_ACTIVITY.published}</span>
                <span className="lbl text-right">Cost</span>
              </div>
              {runs.map((run) => (
                <div
                  key={run.night}
                  className="num grid grid-cols-[minmax(0,.9fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,1.3fr)_minmax(0,.9fr)] items-end gap-2 border-b border-line py-2.5 last:border-b-0 last:pb-0 md:gap-3"
                >
                  <span>{nightLabel(run.night)}</span>
                  <span className="text-right">{run.searches}</span>
                  <span className="text-right">{run.leads ?? ENGINE_ACTIVITY.unavailable}</span>
                  <span className="text-right">{run.published ?? ENGINE_ACTIVITY.unavailable}</span>
                  <span className="text-right">{moneyCents(run.cost)}</span>
                </div>
              ))}
            </div>
          )}
        </Section>

        <section className="card flex flex-col gap-4 p-5 md:p-6">
          <div>
            <h2 className="h3">Blocked sources</h2>
            <p className="sm mt-0.5">
              Courses and &quot;50 ideas&quot; lists. They inflate the numbers.
            </p>
          </div>
          <BlockedSources domains={settings.blocked_domains} />

          <div className="h-px bg-line" />

          <div>
            <h2 className="h3">Your own leads</h2>
            {!closed && (
              <p className="sm mt-0.5">
                Heard about a business? Paste a link or describe it. It gets the same six questions as
                everything else.
              </p>
            )}
          </div>
          {!closed && <OwnLeadForm />}
          {ownLeads.length > 0 ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {ownLeads.map((lead) => {
                const state = ownLeadState(lead);
                const open = lead.status === "ready" || lead.status === "working";
                return (
                  <li key={lead.id} className="flex flex-col gap-1.5 rounded-lg bg-s2 px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                      <span className="min-w-0 flex-1 basis-[180px] text-[14px] leading-5 break-words">
                        {open ? (
                          <Link href={`/opportunities/${lead.id}`}>{lead.title}</Link>
                        ) : (
                          lead.title
                        )}
                      </span>
                      <Pill tone={state.tone}>{state.label}</Pill>
                    </div>
                    {lead.status === "rejected" && lead.rejected_reason ? (
                      <p className="sm break-words">{lead.rejected_reason}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      </div>

      <Section
        title={`Dropped by your rules · ${dropped.total}`}
        sub="The engine drops these before you see them. If one looks wrong, change the rule in My profile."
      >
        {dropped.rows.length === 0 ? (
          <p className="sm">Nothing dropped yet.</p>
        ) : (
          <>
            <ul className="m-0 flex list-none flex-col p-0">
              {dropped.rows.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1 basis-[240px]">
                    <div className="text-[14px] leading-5 font-semibold break-words">
                      {row.title || "Untitled lead"}
                    </div>
                    <p className="sm break-words">{row.reason}</p>
                  </div>
                  <span className="sm num shrink-0">
                    <LocalTime iso={row.created_at} mode="date" />
                  </span>
                </li>
              ))}
            </ul>
            {dropped.total > dropped.rows.length ? (
              <p className="sm">Showing the latest {dropped.rows.length}.</p>
            ) : null}
          </>
        )}
      </Section>

      {isAdmin ? (
        <>
          <div className="flex items-center gap-3 pt-2">
            <p className="lbl">For the admin</p>
            <div className="h-px flex-1 bg-line" />
            <Link href="/report" className="text-[13px] font-semibold">
              Open the report
            </Link>
          </div>

          <Section
            title="Queue"
            sub="The last 20 jobs. When a job fails, the reason is written under it."
          >
            <Queue jobs={jobs} titles={titles} />
          </Section>

          <Section title="Access" sub="Who can enter, and who gets the emails.">
            <Access members={memberRows} selfId={member.id} />
          </Section>

          <Section title="Email" sub="The daily email and the Sunday summary.">
            <EmailStatus
              connected={emailEnabled()}
              from={config.emailFrom}
              recipients={members
                .filter((m) => m.receives_email && m.email.includes("@"))
                .map((m) => m.name || m.email)}
            />
          </Section>

          {!closed && (
            <Section
              title="Pictures"
              sub="The photograph on each opportunity. Ask for another when one does not show the business well."
            >
              <Pictures
                connected={imagesEnabled()}
                person={settings.picture_person}
                rows={shown.filter(o => o.stage !== "lead").map((o) => ({
                  id: o.id,
                  name: nameOf(o),
                  image: o.cover?.image ?? null,
                  making: jobs.some(
                    (job) =>
                      job.kind === "cover" &&
                      job.opportunity_id === o.id &&
                      (job.status === "queued" || job.status === "running"),
                  ),
                }))}
              />
            </Section>
          )}

          <Section
            title="Out of scope"
            sub="Kinds of business the engine never brings on its own. The member does not see this list. A lead they type in themselves is still researched."
          >
            <OutOfScope items={settings.never_propose} />
          </Section>

          <Section
            title="Rehearsal"
            sub="Try the whole flow before the member starts, then clear it so they begin clean."
          >
            <ClearRehearsal reactions={reactionCount} started={view.started} />
          </Section>
        </>
      ) : null}
    </div>
  );
}
