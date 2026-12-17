import Link from "next/link";
import type { ReactNode } from "react";
import { FeedbackTags } from "@/components/journey/said";
import { LocalTime } from "@/components/local-time";
import { Empty, PageHeader, Stat } from "@/components/ui";
import { listMembers, requireAdmin } from "@/lib/auth";
import { config } from "@/lib/config";
import { dayLabel, zoneLabel } from "@/lib/days";
import {
  getJourney,
  getPortrait,
  listOpportunities,
  listReactions,
  listVisits,
} from "@/lib/db";
import { JOURNEY_DAYS, PHASE_LABEL, viewJourney } from "@/lib/journey";
import { INTERESTS, WORKING_LIMIT } from "@/lib/types";
import { INTEREST_LABEL, JOURNEY, NAV } from "@/lib/vocab";
import { TREND_FROM, buildLog, buildReport, type LogEntry, type LogKind, type ReportCard } from "./data";

export const metadata = { title: "Report" };

function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="h3">{title}</h2>
        {sub ? <p className="sm">{sub}</p> : null}
      </div>
      {children}
    </section>
  );
}

const count = (n: number) => (n === 0 ? <span className="text-tx3">0</span> : n);

/** The color of the mark in front of each line of the log. */
const LOG_TONE: Record<LogKind, string> = {
  visit: "var(--color-tx3)",
  keep: "var(--color-ok)",
  finalist: "var(--color-ok)",
  chosen: "var(--color-ok)",
  pass: "var(--color-warn)",
  note: "var(--color-brand)",
  answer: "var(--color-brand)",
  correction: "var(--color-brand)",
  clock: "var(--color-tx)",
  opened: "var(--color-tx3)",
  engine: "var(--color-line3)",
};

function LogLine({ entry }: { entry: LogEntry }) {
  const quiet = entry.kind === "engine" || entry.kind === "opened";
  return (
    <li className="grid grid-cols-[64px_14px_minmax(0,1fr)] items-start gap-x-3 py-2">
      <span className="num pt-px text-right text-[13px] leading-[21px] text-tx3">
        {entry.time}
      </span>
      <i
        aria-hidden
        className="mt-[6px] h-[10px] w-[10px] rounded-full"
        style={
          entry.kind === "visit" || quiet
            ? { boxShadow: `inset 0 0 0 2px ${LOG_TONE[entry.kind]}` }
            : { background: LOG_TONE[entry.kind] }
        }
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p className={`m-0 text-[14.5px] leading-[21px] break-words ${quiet ? "text-tx2" : ""}`}>
          {entry.who ? <b className="font-semibold">{entry.who} </b> : null}
          {entry.did}
          {entry.card ? (
            <>
              {" "}
              <Link href={`/opportunities/${entry.card.id}`} className="font-semibold">
                {entry.card.name}
              </Link>
            </>
          ) : null}
          {entry.until ? (
            <span className="text-tx3">
              {" "}
              · last seen {entry.until}
            </span>
          ) : null}
        </p>
        {entry.note ? <p className="sm break-words">{entry.note}</p> : null}
        <FeedbackTags reasons={entry.reasons} concerns={entry.concerns} passed={entry.kind === "pass"} />
        {entry.quote ? (
          <p className="m-0 text-[14px] leading-[21px] break-words text-tx2">“{entry.quote}”</p>
        ) : null}
      </div>
    </li>
  );
}

/** The log, one block per day, newest first. */
function Log({ entries }: { entries: LogEntry[] }) {
  if (entries.length === 0) return <p className="sm">Nothing has happened yet.</p>;
  const days: { day: string; rows: LogEntry[] }[] = [];
  for (const entry of entries) {
    const last = days[days.length - 1];
    if (last && last.day === entry.day) last.rows.push(entry);
    else days.push({ day: entry.day, rows: [entry] });
  }
  return (
    <div className="flex flex-col gap-5">
      {days.map((group) => (
        <div key={group.day} className="flex flex-col gap-1">
          <h3 className="m-0 border-b border-line pb-2 text-[14px] leading-5 font-semibold">{dayLabel(group.day)}</h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {group.rows.map((entry) => (
              <LogLine key={entry.key} entry={entry} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Cards({ cards, empty }: { cards: ReportCard[]; empty: string }) {
  if (cards.length === 0) return <p className="sm">{empty}</p>;
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {cards.map((card) => (
        <li key={card.id} className="flex flex-col gap-1.5 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Link href={`/opportunities/${card.id}`} className="text-[15px] leading-[22px] font-semibold text-tx hover:text-brandtx">
              {card.name}
            </Link>
            {card.interest ? (
              <span className="text-[13px] font-semibold text-tx2">{INTEREST_LABEL[card.interest]}</span>
            ) : null}
            {card.finalist ? <span className="text-[13px] font-semibold text-ok">Finalist</span> : null}
            <span className="num text-[13px] leading-[18px] text-tx3">
              {card.day ? `Day ${card.day} · ` : ""}
              <LocalTime iso={card.at} mode="date" />
            </span>
          </div>
          <FeedbackTags reasons={card.reasons} concerns={card.concerns} passed={card.verdict === "pass"} />
          {card.line ? (
            <p className="m-0 text-[14px] leading-[21px] break-words text-tx2">“{card.line}”</p>
          ) : !card.reasons.length && !card.concerns.length ? (
            <p className="sm">No reason given.</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Reasons({ title, rows }: { title: string; rows: { reason: string; count: number }[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2" style={{ flex: "1 1 260px" }}>
      <h3 className="cap">{title}</h3>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {rows.slice(0, 6).map((row) => (
          <li key={row.reason} className="flex items-baseline justify-between gap-3 text-[14px] leading-5">
            <span className="min-w-0 break-words">{row.reason}</span>
            <b className="num font-semibold">{row.count}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ log?: string }>;
}) {
  await requireAdmin();
  const { log: logFilter } = await searchParams;
  const [reactions, opportunities, visits, members, portrait, journey] = await Promise.all([
    listReactions({ limit: 2000 }),
    listOpportunities(["ready", "working", "set_aside"]),
    listVisits(),
    listMembers(),
    getPortrait(),
    getJourney(),
  ]);
  const view = viewJourney(journey);
  const report = buildReport({ reactions, opportunities, visits, members, timeZone: config.timezone });
  const everything = buildLog({ reactions, opportunities, visits, members, journey, portrait, timeZone: config.timezone });
  // "Only the member" leaves out the engine and what an admin did.
  const memberOnly = logFilter === "member";
  const log = memberOnly ? everything.filter((e) => e.kind !== "engine" && !e.admin) : everything;
  const zone = zoneLabel(config.timezone);
  const stage =
    view.phase === "explore" || view.phase === "test" || view.phase === "commit"
      ? PHASE_LABEL[view.phase]
      : view.phase === "done"
        ? "Taking action"
        : "";

  return (
    <div className="page">
      <PageHeader
        title={NAV.report}
        sub={`What the member did, day by day, and what the engine learned from it. Only admins see this page. Days and times are in ${zone}.`}
      />

      <div className="flex flex-wrap gap-3">
        <Stat
          label="Came in"
          value={`${report.visitDays} ${report.visitDays === 1 ? "day" : "days"}`}
          sub={
            report.lastVisit ? (
              <>
                Last seen <LocalTime iso={report.lastVisit} mode="datetime" />
              </>
            ) : (
              "Not yet. Visits are counted from the day this page was added."
            )
          }
        />
        <Stat
          label="Reacted to"
          value={`${report.reacted} of ${report.shown}`}
          sub={`${report.waiting} waiting for a reaction`}
        />
        <Stat
          label="Saved"
          value={report.kept.length}
          sub={`${report.finalists} of ${WORKING_LIMIT} finalists`}
        />
        <Stat label="Passed on" value={report.passed.length} />
        <Stat
          label="Said why in their own words"
          value={`${report.withLine} of ${report.reacted}`}
          sub="The rest only tapped a reason, or gave none"
        />
        <Stat
          label="The 90 days"
          value={view.started ? `Day ${view.day} of ${JOURNEY_DAYS}` : "Not started"}
          sub={stage || undefined}
        />
      </div>

      {report.reacted > 0 ? (
        <Section title="How they reacted" sub="Each idea counts once, using the latest reaction.">
          <dl className="m-0 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {INTERESTS.map(key => (
              <div key={key} className="flex flex-col gap-1 rounded-lg bg-s2 px-4 py-3">
                <dt className="text-[14px] font-medium text-tx2">{INTEREST_LABEL[key]}</dt>
                <dd className="num m-0 text-[22px] font-semibold">{report.interestCounts[key]}</dd>
              </div>
            ))}
          </dl>
          {report.unlabeled > 0 ? (
            <p className="sm">
              {report.unlabeled} {report.unlabeled === 1 ? "other decision has" : "other decisions have"} no reaction label.
            </p>
          ) : null}
        </Section>
      ) : null}

      <Section
        title="Activity log"
        sub="Everything that happened, newest first: who came in, what they kept or passed on and why, and what the engine brought."
      >
        <div className="flex flex-wrap gap-2">
          <Link
            href="/report"
            className="chip"
            style={memberOnly ? undefined : { background: "var(--color-brandsoft)", borderColor: "var(--color-brand)", color: "var(--color-tx)" }}
            aria-current={memberOnly ? undefined : "true"}
          >
            Everything
          </Link>
          <Link
            href="/report?log=member"
            className="chip"
            style={memberOnly ? { background: "var(--color-brandsoft)", borderColor: "var(--color-brand)", color: "var(--color-tx)" } : undefined}
            aria-current={memberOnly ? "true" : undefined}
          >
            Only the member
          </Link>
        </div>
        <Log entries={log} />
      </Section>

      <Section title="Day by day" sub="The days someone came in or said something, newest first.">
        {report.days.length === 0 ? (
          <p className="sm">Nothing yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[560px] border-collapse text-left text-[14px] leading-5">
              <thead>
                <tr className="border-b border-line2">
                  {["Day", "Came in", "Reacted", "Saved", "Passed", "Own words", "Answers"].map((head, i) => (
                    <th key={head} className={`cap py-2 pr-4 font-semibold ${i > 1 ? "text-right" : ""}`}>
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.days.map((row) => (
                  <tr key={row.day} className="border-b border-line last:border-b-0">
                    <td className="py-2.5 pr-4 font-semibold whitespace-nowrap">{dayLabel(row.day)}</td>
                    <td className="py-2.5 pr-4">
                      {row.cameIn.length > 0 ? row.cameIn.join(", ") : <span className="text-tx3">Not recorded</span>}
                    </td>
                    <td className="py-2.5 pr-4 text-right">{count(row.reacted)}</td>
                    <td className="py-2.5 pr-4 text-right">{count(row.kept)}</td>
                    <td className="py-2.5 pr-4 text-right">{count(row.passed)}</td>
                    <td className="py-2.5 pr-4 text-right">{count(row.lines)}</td>
                    <td className="py-2.5 pr-4 text-right">{count(row.answers)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="How well the engine knows them"
        sub="What the member confirmed, what they saved and what gave them pause."
      >
        <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3">
            <p className="m-0 text-[15px] leading-[23px]">
              {portrait.text ? (
                <>
                  “{JOURNEY.portrait_title}” draws on <b className="num">{portrait.reactions}</b>{" "}
                  {portrait.reactions === 1 ? "reaction" : "reactions"}.{" "}
                  {portrait.approved_at ? (
                    <span className="font-semibold text-ok">
                      The member said it sounds like them, <LocalTime iso={portrait.approved_at} mode="date" />.
                    </span>
                  ) : (
                    <span className="font-semibold text-warn">The member has not confirmed it yet.</span>
                  )}
                </>
              ) : (
                `“${JOURNEY.portrait_title}” appears after two reactions.`
              )}
            </p>
            {portrait.text ? (
              <p className="m-0 rounded-xl bg-s2 p-4 text-[14.5px] leading-[23px] break-words whitespace-pre-line">{portrait.text}</p>
            ) : null}
            {portrait.question ? (
              <p className="sm">
                <b className="text-tx">Waiting for an answer:</b> {portrait.question}
              </p>
            ) : null}
            <p className="sm num">
              Questions answered: <b className="text-tx">{report.answers}</b> · Corrections made:{" "}
              <b className="text-tx">{report.corrections}</b>
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <h3 className="cap">How often did they save a card?</h3>
              {report.trend ? (
                <p className="m-0 text-[15px] leading-[23px]">
                  Of the first <span className="num">{report.trend.size}</span> cards, the member saved{" "}
                  <b className="num">{report.trend.early}</b>. Of the latest{" "}
                  <span className="num">{report.trend.size}</span>, they saved <b className="num">{report.trend.late}</b>.{" "}
                  This includes cards where only part of the idea appealed.
                </p>
              ) : (
                <p className="sm">
                  Too early to say. It takes {TREND_FROM} cards reacted to before the first ones can be
                  compared with the latest. There {report.reacted === 1 ? "is" : "are"} {report.reacted}.
                </p>
              )}
            </div>
            {portrait.signals.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                <h3 className="cap">What it has picked up</h3>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {portrait.signals.map((signal, i) => (
                    <li key={i} className="text-[14px] leading-[21px] break-words">
                      {signal.pattern}
                      {signal.evidence ? <span className="block text-[13px] leading-[18px] text-tx3">{signal.evidence}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
        {report.keepReasons.length + report.passReasons.length + report.concerns.length > 0 ? (
          <div className="flex flex-wrap gap-x-10 gap-y-5 border-t border-line pt-4">
            <Reasons title="What appealed" rows={report.keepReasons} />
            <Reasons title="Concerns about saved ideas" rows={report.concerns} />
            <Reasons title="Why they pass" rows={report.passReasons} />
          </div>
        ) : null}
      </Section>

      {report.reacted === 0 ? (
        <Empty title="No reactions yet">
          When the member keeps or passes on an opportunity, it shows up here with the reasons they gave.
        </Empty>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Section title={`Saved · ${report.kept.length}`}>
            <Cards cards={report.kept} empty="Nothing saved yet." />
          </Section>
          <Section title={`Passed on · ${report.passed.length}`}>
            <Cards cards={report.passed} empty="Nothing passed on yet." />
          </Section>
        </div>
      )}
    </div>
  );
}
