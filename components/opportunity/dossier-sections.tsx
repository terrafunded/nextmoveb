import type { CSSProperties, ReactNode } from "react";
import { BackingPill, LadderIcon, StatePill } from "@/components/ui";
import type { Card, Dossier, InputOrigin, LadderState, Lead, RoleTag } from "@/lib/types";
import {
  CANT_SAY_YET,
  CARD_TITLES,
  CHECK_FIRST,
  EFFORT_LABELS,
  FIRST_BUYER,
  INCOME_KIND_LABEL,
  INPUT_ORIGIN_LABEL,
  LADDER_RUNGS,
  LADDER_STATE_LABEL,
  LANE_LABEL,
  LANE_LINE,
  OUTLOOK_LABELS,
  ROLE_TAG_LABEL,
  RULES,
  SCENARIO_FOOTER,
  SIX_QUESTIONS,
  TRY_LABELS,
  WHO_DOES_WHAT,
  WORK_LABELS,
  shortMoney,
} from "@/lib/vocab";
import { AwayPill, RulesPill, awayUnknown, type RulesFit } from "./pills";
import { SourceLink, SourceLinks, hostOf, isLink } from "./source-link";

/** Read-only parts of a dossier. The interactive panels live in components/dossier. */

const NOT_KNOWN = "Not known";

export function Section({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: string;
  children: ReactNode;
}) {
  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <div>
        <h2 className="h3">{title}</h2>
        {sub ? <p className="sm mt-0.5">{sub}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Tile({ children }: { children: ReactNode }) {
  return <div className="flex flex-col items-start gap-1.5 rounded-lg bg-s2 p-3">{children}</div>;
}

function Value({ text }: { text: string }) {
  return text ? (
    <span className="text-[14px] leading-5 break-words">{text}</span>
  ) : (
    <span className="text-[14px] leading-5 text-tx3">{NOT_KNOWN}</span>
  );
}

// ---------- lead (before the dossier is ready) ----------

export function LeadBlock({ lead }: { lead: Lead }) {
  // Keep unverified pricing out of view while the dossier checks the work.
  const rows: [string, string][] = lead.first_buyer ? [
    [WHO_DOES_WHAT.you_would, lead.you_would],
  ] : [
    ["The idea", lead.pitch],
    [WHO_DOES_WHAT.you_would, lead.you_would],
    ["Why it pays", lead.why_it_pays],
    ["First evidence", lead.first_evidence],
    ["Still unknown", lead.unknown],
  ];
  const shown = rows.filter(([, text]) => text);
  const sources = lead.first_buyer ? [] : lead.sources.filter(isLink);
  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <p
        className="m-0 rounded-lg px-3 py-2.5 text-[14px] leading-5 font-semibold"
        style={{ background: "var(--color-brandsoft)", color: "var(--color-brandtx)" }}
      >
        The dossier is being researched. It will be complete here when it is ready.
      </p>
      {lead.lane ? (
        <p className="sm break-words">
          <b className="text-tx">{LANE_LABEL[lead.lane]}.</b> {LANE_LINE[lead.lane]}
        </p>
      ) : null}
      {shown.length > 0 ? (
        <dl className="@container m-0 flex flex-col gap-3 text-[14px] leading-5">
          {shown.map(([label, text]) => (
            <div
              key={label}
              className="grid grid-cols-1 gap-1 @md:grid-cols-[170px_minmax(0,1fr)] @md:gap-4"
            >
              <dt className="lbl @md:pt-0.5">{label}</dt>
              <dd className="m-0 min-w-0 break-words">{text}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="sm">Nothing has been written down about this lead yet.</p>
      )}
      {sources.length > 0 ? <SourceList sources={sources} /> : null}
    </section>
  );
}

// ---------- who does what ----------

export function WhoDoesWhat({ who }: { who: Dossier["who_does_what"] }) {
  return (
    <Section
      title="Who does what"
      sub="Your role comes first. Every figure below is read against it."
    >
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))" }}
      >
        <Tile>
          <span className="lbl" style={{ color: "var(--color-brandtx)" }}>
            {WHO_DOES_WHAT.you_would}
          </span>
          <Value text={who.you_would} />
        </Tile>
        <Tile>
          <span className="lbl" style={{ color: "var(--color-tx2)" }}>
            {WHO_DOES_WHAT.partner_would}
          </span>
          <Value text={who.partner_would} />
          {who.partner_kind ? (
            <span className="text-[12px] leading-4 text-tx2">{who.partner_kind}</span>
          ) : null}
        </Tile>
        <Tile>
          <span className="lbl" style={{ color: "var(--color-tx2)" }}>
            {WHO_DOES_WHAT.client_pays_for}
          </span>
          <Value text={who.client_pays_for} />
        </Tile>
        <Tile>
          <span className="lbl" style={{ color: "var(--color-ok)" }}>
            {WHO_DOES_WHAT.you_get_paid}
          </span>
          <Value text={who.you_get_paid} />
        </Tile>
      </div>
    </Section>
  );
}

/** Only a complete, sourced proposal belongs here. Access follows the
 * current dossier, even if newer evidence has changed its status. */
export function FirstBuyer({
  buyer,
  access,
}: {
  buyer: Lead["first_buyer"];
  access: Card["uncertain"]["access"]["state"];
}) {
  if (!buyer || !isLink(buyer.source)) return null;
  const details = ["role", "trigger", "route"] as const;
  const trial = ["test", "signal"] as const;
  if (![...details, ...trial].every(key => buyer[key]?.trim())) return null;

  return (
    <section className="card @container flex flex-col gap-4 p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="h3">{FIRST_BUYER.title}</h2>
        <div className="sm flex items-center gap-2">
          {CARD_TITLES.access}
          <StatePill state={access} />
        </div>
      </div>
      <dl className="m-0 grid grid-cols-1 gap-4 text-[14px] leading-5 @2xl:grid-cols-3">
        {details.map(key => (
          <div key={key} className="min-w-0">
            <dt className="lbl">{FIRST_BUYER[key]}</dt>
            <dd className="m-0 mt-1 wrap-anywhere">
              {buyer[key]}
              {key === "route" ? (
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                  <SourceLink source={buyer.source} label={FIRST_BUYER.source} />
                  <span className="sm">{hostOf(buyer.source.url)}</span>
                </div>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      <dl className="m-0 grid grid-cols-1 gap-3 rounded-lg bg-s2 p-3 text-[14px] leading-5 @lg:grid-cols-2">
        {trial.map(key => (
          <div key={key} className="min-w-0">
            <dt className="lbl text-brandtx">{FIRST_BUYER[key]}</dt>
            <dd className="m-0 mt-1 wrap-anywhere">{buyer[key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ---------- the six questions ----------

export function SixQuestions({ answers }: { answers: Dossier["six_questions"] }) {
  return (
    <Section
      title="The six questions"
      sub="Every dossier answers these. Each answer shows what backs it."
    >
      <ol className="m-0 flex list-none flex-col gap-4 p-0">
        {SIX_QUESTIONS.map((question, i) => {
          const entry = answers[i];
          const answered = Boolean(entry?.answer);
          return (
            <li key={question} className="flex items-start gap-3 text-[14px] leading-5">
              <span
                className="num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold"
                style={{ background: "var(--color-brandsoft)", color: "var(--color-brandtx)" }}
              >
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                  <b>{question}</b>
                  <BackingPill backing={answered ? entry.backing : "open_question"} />
                </div>
                <p className="sm break-words">
                  {answered ? entry.answer : "Not answered yet."}
                </p>
                {answered ? <SourceLinks sources={entry.sources} /> : null}
              </div>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

// ---------- the money ----------

const ORIGIN_STYLE: Record<InputOrigin, CSSProperties> = {
  your_profile: { background: "var(--color-s3)", color: "var(--color-tx)" },
  operator_statement: { background: "var(--color-brandsoft)", color: "var(--color-brandtx)" },
  documented_deal: { background: "color-mix(in srgb, var(--color-ok) 12%, transparent)", color: "var(--color-ok)" },
  scenario_input: { background: "color-mix(in srgb, var(--color-warn) 12%, transparent)", color: "var(--color-warn)" },
  not_known: { background: "var(--color-s2)", color: "var(--color-tx2)", border: "1px dashed var(--color-line3)" },
};

function RoleLine({ role }: { role: RoleTag }) {
  if (role === "none") return null;
  return (
    <span
      className="text-[11px] leading-[14px] font-semibold"
      style={{ color: role === "your_role" ? "var(--color-ok)" : "var(--color-tx2)" }}
    >
      {ROLE_TAG_LABEL[role]}
    </span>
  );
}

const FOUND_COLUMNS =
  "@min-[520px]:grid-cols-[minmax(0,1.05fr)_86px_minmax(0,1.45fr)_150px] @min-[520px]:gap-3";

export function Money({
  money: m,
  goal,
}: {
  money: Dossier["money"];
  /** What the member wants to clear in a year, when the profile has it. */
  goal: number | null;
}) {
  const hasScenario = Boolean(m.scenario.text);
  const scenarioTitle =
    goal != null && goal > 0
      ? `What it would take to reach ${shortMoney(goal)} a year`
      : "What it would take";
  return (
    <Section
      title="The money"
      sub="Every figure says what it is and whose it is. What you keep gets a number only when it is backed for your role."
    >
      <div className="@container">
        <p className="lbl mb-1">What we found</p>
        {m.found.length === 0 ? (
          <p className="sm py-2">No figures found yet.</p>
        ) : (
          <>
            <div
              className={`hidden border-b border-line py-3 text-[14px] leading-5 @min-[520px]:grid ${FOUND_COLUMNS}`}
            >
              <span className="lbl">What it is</span>
              <span className="lbl">Whose it is</span>
              <span className="lbl">What we know</span>
              <span className="lbl">Backed by</span>
            </div>
            {m.found.map((row, i) => {
              const yours = /^(yours?|you)\b/i.test(row.whose);
              return (
                <div
                  key={`${row.what}-${i}`}
                  className={`grid grid-cols-1 items-start gap-1.5 py-3 text-[14px] leading-5 ${FOUND_COLUMNS} ${
                    i === m.found.length - 1 ? "pb-0" : "border-b border-line"
                  }`}
                >
                  <span className="font-semibold break-words">{row.what || NOT_KNOWN}</span>
                  <span
                    className="break-words"
                    style={
                      yours ? { color: "var(--color-ok)", fontWeight: 600 } : { color: "var(--color-tx2)" }
                    }
                  >
                    <span className="font-normal text-tx3 @min-[520px]:hidden">Whose it is: </span>
                    {row.whose || NOT_KNOWN}
                  </span>
                  <span className="break-words text-tx2">{row.known || NOT_KNOWN}</span>
                  <span className="flex flex-row flex-wrap items-center gap-x-3 gap-y-1 @min-[520px]:flex-col @min-[520px]:items-start">
                    <BackingPill backing={row.backing} />
                    <RoleLine role={row.role} />
                    <SourceLink source={row.source} />
                  </span>
                </div>
              );
            })}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-s2 px-4 py-3.5">
        <div className="flex flex-col gap-1">
          <p className="lbl" style={{ color: "var(--color-tx2)" }}>
            What you keep
          </p>
          <div className="num text-[20px] leading-7 font-bold">{m.keep.amount ?? CANT_SAY_YET}</div>
          {m.keep.amount ? (
            <span className="inline-flex">
              <BackingPill backing={m.keep.backing} role={m.keep.role} />
            </span>
          ) : null}
        </div>
        {m.keep.reason ? (
          <div className="flex max-w-[300px] flex-col gap-1">
            <span className="sm break-words">{m.keep.reason}</span>
          </div>
        ) : null}
      </div>

      {hasScenario ? (
        <div
          className="flex flex-col gap-3 rounded-lg p-4"
          style={{ border: "1px solid var(--color-warn)", background: "color-mix(in srgb, var(--color-warn) 6%, transparent)" }}
        >
          <p className="lbl" style={{ color: "var(--color-warn)" }}>
            {scenarioTitle}
          </p>
          <p className="num m-0 text-[14px] leading-5 break-words">{m.scenario.text}</p>
          {m.scenario.inputs.length > 0 ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[14px] leading-5">
              {m.scenario.inputs.map((input, i) => (
                <li
                  key={`${input.label}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
                >
                  <span className="num min-w-0 break-words">{input.label || NOT_KNOWN}</span>
                  <span className="ev" style={ORIGIN_STYLE[input.origin]}>
                    {INPUT_ORIGIN_LABEL[input.origin]}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="sm">{SCENARIO_FOOTER}</p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 text-[14px] leading-5">
        <span className="lbl">Kind of income</span>
        <span className="font-semibold">{INCOME_KIND_LABEL[m.kind_of_income]}</span>
      </div>
    </Section>
  );
}

// ---------- your work, and what it costs to try ----------

/** Label in a fixed column on wide cards, above the text on narrow ones. */
function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="@container m-0 flex flex-col gap-3 text-[14px] leading-5">
      {rows.map(([label, text]) => (
        <div
          key={label}
          className="grid grid-cols-1 gap-1 @md:grid-cols-[190px_minmax(0,1fr)] @md:gap-4"
        >
          <dt className="lbl @md:pt-0.5">{label}</dt>
          <dd className="m-0 min-w-0 break-words whitespace-pre-line">
            {text ? text : <span className="text-tx3">{NOT_KNOWN}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Outlook({ outlook }: { outlook: NonNullable<Dossier["work"]["outlook"]> }) {
  const findings = ["advantage", "technology", "scale"] as const;
  const stages = ["start", "month_6", "year_1", "year_3", "year_5"] as const;
  return (
    <Section title={OUTLOOK_LABELS.title}>
      <dl className="m-0 flex flex-col gap-4">
        {findings.map((key) => {
          const item = outlook[key];
          return (
            <div key={key} className="flex flex-col gap-1.5">
              <dt className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-[14px]">{OUTLOOK_LABELS[key]}</b>
                <BackingPill backing={item.backing} />
              </dt>
              <dd className="sm m-0 break-words">
                {item.text} <SourceLink source={item.source} />
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="flex flex-col gap-3 rounded-lg bg-s2 p-4">
        <div>
          <h3 className="m-0 text-[15px] font-semibold">{OUTLOOK_LABELS.path}</h3>
          <p className="sm mt-0.5">{OUTLOOK_LABELS.scenario}</p>
        </div>
        <Rows rows={stages.map((key) => [OUTLOOK_LABELS[key], outlook.path[key]])} />
      </div>
    </Section>
  );
}

export function Work({ work }: { work: Dossier["work"] }) {
  const keys = ["to_start", "normal_week", "when_it_breaks", "two_weeks_away", "to_grow"] as const;
  return (
    <>
      <Section
        title="Your work"
        sub="What you would actually do, and what goes on without you."
      >
        <Rows rows={keys.map((key) => [WORK_LABELS[key], work[key]])} />
      </Section>
      {work.outlook ? <Outlook outlook={work.outlook} /> : null}
    </>
  );
}

export function TryCost({ cost }: { cost: Dossier["try_cost"] }) {
  const keys = ["to_test", "most_you_can_lose", "first_signal", "if_it_fails", "depends_on"] as const;
  return (
    <Section
      title="What it costs to try"
      sub="What a first test takes, and what stays with you if it does not work."
    >
      <Rows rows={keys.map((key) => [TRY_LABELS[key], cost[key]])} />
    </Section>
  );
}

// ---------- effort ----------

export function Effort({ effort }: { effort: Dossier["effort"] }) {
  const keys = ["conversations", "proposals", "months", "fall_through"] as const;
  return (
    <Section
      title="Effort to get paid once"
      sub="Conversations, proposals, months and failed deals behind a single payment."
    >
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}
      >
        {keys.map((key) => (
          <Tile key={key}>
            <span className="lbl" style={{ color: "var(--color-tx2)" }}>
              {EFFORT_LABELS[key]}
            </span>
            <span className="num text-[17px] leading-6 font-bold break-words">
              {effort[key].value || NOT_KNOWN}
            </span>
            <BackingPill backing={effort[key].value ? effort[key].backing : "open_question"} />
          </Tile>
        ))}
      </div>
    </Section>
  );
}

// ---------- who tried ----------

export function WhoTried({ attempts }: { attempts: Dossier["who_tried"] }) {
  const shown = attempts.filter((a) => a.text);
  return (
    <Section title="Who tried and it didn't work" sub="Failed attempts count as evidence too.">
      {shown.length === 0 ? (
        <p className="sm">No failed attempts found yet. The engine keeps looking.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {shown.map((attempt, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-lg bg-s2 p-3">
              <span className="text-[14px] leading-5 break-words">{attempt.text}</span>
              <div className="flex flex-wrap items-center gap-3">
                <BackingPill backing={attempt.backing} />
                <SourceLink source={attempt.source} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

// ---------- rules and sources ----------

export function RulesToCheck({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <Section title="Licences and rules to check">
      <p className="m-0 text-[14px] leading-5 break-words whitespace-pre-line">{text}</p>
    </Section>
  );
}

function SourceList({ sources }: { sources: Dossier["sources"] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[14px] leading-5">
      {sources.map((source, i) => (
        <li key={`${source.url}-${i}`} className="flex min-w-0 flex-col">
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold break-words"
          >
            {source.title || hostOf(source.url)}
          </a>
          {source.title ? (
            <span className="text-[12px] leading-4 text-tx3">{hostOf(source.url)}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function Sources({ sources }: { sources: Dossier["sources"] }) {
  const seen = new Set<string>();
  const valid = sources.filter(isLink).filter((s) => {
    if (seen.has(s.url)) return false;
    seen.add(s.url);
    return true;
  });
  if (valid.length === 0) return null;
  return (
    <Section title="Sources" sub="Pages the engine read for this dossier.">
      <SourceList sources={valid} />
    </Section>
  );
}

// ---------- what's uncertain and the evidence ladder ----------

const LADDER_COLOR: Record<LadderState, string> = {
  proven: "var(--color-ok)",
  claimed: "var(--color-brandtx)",
  not_yet: "var(--color-tx2)",
};

function LadderBars({ states }: { states: LadderState[] }) {
  const count = (s: LadderState) => states.filter((x) => x === s).length;
  return (
    <div
      role="img"
      aria-label={`Evidence: ${count("proven")} proven, ${count("claimed")} claimed, ${count("not_yet")} not yet`}
      className="flex gap-1"
    >
      {states.map((state, i) => (
        <i
          key={i}
          className="h-1.5 flex-1 rounded-[3px]"
          style={
            state === "proven"
              ? { background: "var(--color-ok)" }
              : state === "claimed"
                ? { border: "1.5px solid var(--color-brandtx)" }
                : { border: "1.5px dashed var(--color-line3)" }
          }
        />
      ))}
    </div>
  );
}

function UncertainRow({
  label,
  line,
}: {
  label: string;
  line: Card["uncertain"]["money"];
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <b className="text-[14px] leading-5">{label}</b>
        {line.note ? <p className="sm break-words">{line.note}</p> : null}
      </div>
      <StatePill state={line.state} />
    </div>
  );
}

export function UncertainAndLadder({
  uncertain,
  away,
  fit,
  ladder,
}: {
  uncertain: Card["uncertain"];
  away: Card["away"];
  fit: RulesFit;
  ladder: Dossier["evidence_ladder"];
}) {
  const rules = [...fit.breaks, ...fit.bends];
  const rungs = LADDER_RUNGS.map((label, i) => ({
    label,
    state: (ladder[i]?.state ?? "not_yet") as LadderState,
    note: ladder[i]?.note ?? "",
    source: ladder[i]?.source ?? null,
  }));
  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <h2 className="h3">What&apos;s uncertain</h2>
      <div className="flex flex-col gap-3">
        <UncertainRow label="The money" line={uncertain.money} />
        <UncertainRow label="Your access" line={uncertain.access} />
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col items-start gap-1">
            <b className="text-[14px] leading-5">If you leave for two weeks</b>
            {awayUnknown(away) ? (
              <p className="sm">Not known yet.</p>
            ) : away.text ? (
              <>
                <p className="sm break-words">{away.text}</p>
                <BackingPill backing={away.backing} />
              </>
            ) : null}
          </div>
          <AwayPill verdict={away.verdict} />
        </div>
        {fit.assessed ? (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <b className="text-[14px] leading-5">{RULES.title}</b>
              {rules.map((item, i) => (
                <p key={i} className="sm break-words">
                  {item}
                </p>
              ))}
            </div>
            <RulesPill fit={fit} />
          </div>
        ) : null}
      </div>
      <div className="rounded-lg bg-s2 px-3 py-2.5 text-[14px] leading-5 font-semibold">
        {CHECK_FIRST[uncertain.check_first]}
      </div>
      <div className="h-px bg-line" />
      <div className="flex flex-col gap-2">
        <p className="lbl">Evidence ladder</p>
        <LadderBars states={rungs.map((r) => r.state)} />
      </div>
      <ol className="m-0 flex list-none flex-col gap-2.5 p-0 text-[13px] leading-[18px]">
        {rungs.map((rung, i) => (
          <li key={rung.label} className="flex flex-col gap-0.5">
            <div
              className="flex items-center gap-2.5"
              style={rung.state === "not_yet" ? { color: "var(--color-tx2)" } : undefined}
            >
              <LadderIcon state={rung.state} />
              <span
                className="min-w-0 flex-1"
                style={rung.state === "not_yet" ? undefined : { fontWeight: 600 }}
              >
                {i + 1}. {rung.label}
              </span>
              <SourceLink source={rung.source} />
              <span
                className="w-[52px] text-right text-[12px] font-semibold"
                style={{ color: LADDER_COLOR[rung.state] }}
              >
                {LADDER_STATE_LABEL[rung.state]}
              </span>
            </div>
            {rung.note ? (
              <p className="m-0 pl-[26px] text-[12px] leading-4 break-words text-tx2">{rung.note}</p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
