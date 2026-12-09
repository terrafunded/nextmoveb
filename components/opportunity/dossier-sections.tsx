import type { CSSProperties, ReactNode } from "react";
import { BackingPill, LadderIcon, StatePill, money } from "@/components/ui";
import type { Card, Dossier, InputOrigin, LadderState, Lead, RoleTag } from "@/lib/types";
import {
  CANT_SAY_YET,
  CHECK_FIRST,
  EFFORT_LABELS,
  INCOME_KIND_LABEL,
  INPUT_ORIGIN_LABEL,
  LADDER_RUNGS,
  LADDER_STATE_LABEL,
  ROLE_TAG_LABEL,
  SCENARIO_FOOTER,
  SIX_QUESTIONS,
  WHO_DOES_WHAT,
} from "@/lib/vocab";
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
  const rows: [string, string][] = [
    ["The idea", lead.pitch],
    [WHO_DOES_WHAT.you_would, lead.you_would],
    ["Why it pays", lead.why_it_pays],
    ["First evidence", lead.first_evidence],
    ["Still unknown", lead.unknown],
  ];
  const shown = rows.filter(([, text]) => text);
  const sources = lead.sources.filter(isLink);
  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <p
        className="m-0 rounded-lg px-3 py-2.5 text-[14px] leading-5 font-semibold"
        style={{ background: "#0F1A28", color: "#4DA3FF" }}
      >
        The dossier is being researched. It will be complete here when it is ready.
      </p>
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
          <span className="lbl" style={{ color: "#4DA3FF" }}>
            {WHO_DOES_WHAT.you_would}
          </span>
          <Value text={who.you_would} />
        </Tile>
        <Tile>
          <span className="lbl" style={{ color: "#A9B2BF" }}>
            {WHO_DOES_WHAT.partner_would}
          </span>
          <Value text={who.partner_would} />
          {who.partner_kind ? (
            <span className="text-[12px] leading-4 text-tx2">{who.partner_kind}</span>
          ) : null}
        </Tile>
        <Tile>
          <span className="lbl" style={{ color: "#A9B2BF" }}>
            {WHO_DOES_WHAT.client_pays_for}
          </span>
          <Value text={who.client_pays_for} />
        </Tile>
        <Tile>
          <span className="lbl" style={{ color: "#3CCB7F" }}>
            {WHO_DOES_WHAT.you_get_paid}
          </span>
          <Value text={who.you_get_paid} />
        </Tile>
      </div>
    </Section>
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
                style={{ background: "#0F1A28", color: "#4DA3FF" }}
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
  your_profile: { background: "#1E2530", color: "#F2F4F7" },
  operator_statement: { background: "#0F1A28", color: "#4DA3FF" },
  documented_deal: { background: "rgba(60,203,127,.12)", color: "#3CCB7F" },
  scenario_input: { background: "rgba(240,180,76,.12)", color: "#F0B44C" },
  not_known: { background: "#171C24", color: "#A9B2BF", border: "1px dashed #3A4453" },
};

function RoleLine({ role }: { role: RoleTag }) {
  if (role === "none") return null;
  return (
    <span
      className="text-[11px] leading-[14px] font-semibold"
      style={{ color: role === "your_role" ? "#3CCB7F" : "#A9B2BF" }}
    >
      {ROLE_TAG_LABEL[role]}
    </span>
  );
}

const FOUND_COLUMNS =
  "@min-[520px]:grid-cols-[minmax(0,1.05fr)_86px_minmax(0,1.45fr)_150px] @min-[520px]:gap-3";

export function Money({
  money: m,
  minimum,
}: {
  money: Dossier["money"];
  /** The member's least to keep per deal, when the profile has it. */
  minimum: number | null;
}) {
  const hasScenario = Boolean(m.scenario.text);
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
                      yours ? { color: "#3CCB7F", fontWeight: 600 } : { color: "#A9B2BF" }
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
          <p className="lbl" style={{ color: "#A9B2BF" }}>
            What you keep
          </p>
          <div className="num text-[20px] leading-7 font-bold">{m.keep.amount ?? CANT_SAY_YET}</div>
          {m.keep.amount ? (
            <span className="inline-flex">
              <BackingPill backing={m.keep.backing} role={m.keep.role} />
            </span>
          ) : null}
        </div>
        <div className="flex max-w-[300px] flex-col gap-1">
          {m.keep.reason ? <span className="sm">{m.keep.reason}</span> : null}
          {minimum != null ? (
            <span className="sm num text-[12px] leading-4">
              Your minimum: {money(minimum)} per deal.
            </span>
          ) : null}
        </div>
      </div>

      {hasScenario ? (
        <div
          className="flex flex-col gap-3 rounded-lg p-4"
          style={{ border: "1px solid #F0B44C", background: "rgba(240,180,76,.06)" }}
        >
          <p className="lbl" style={{ color: "#F0B44C" }}>
            What it would take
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
            <span className="lbl" style={{ color: "#A9B2BF" }}>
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
  proven: "#3CCB7F",
  claimed: "#4DA3FF",
  not_yet: "#A9B2BF",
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
              ? { background: "#3CCB7F" }
              : state === "claimed"
                ? { border: "1.5px solid #4DA3FF" }
                : { border: "1.5px dashed #3A4453" }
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
  ladder,
}: {
  uncertain: Card["uncertain"];
  ladder: Dossier["evidence_ladder"];
}) {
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
              style={rung.state === "not_yet" ? { color: "#A9B2BF" } : undefined}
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
