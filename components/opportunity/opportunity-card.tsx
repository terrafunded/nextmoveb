import Link from "next/link";
import type { ReactNode } from "react";
import { CardActions } from "@/components/dossier/card-actions";
import { BackingPill, Pill, RoutePill, StatePill } from "@/components/ui";
import type { Opportunity } from "@/lib/types";
import {
  CANT_SAY_YET,
  CARD_LABELS,
  CHECK_FIRST,
  INCOME_KIND_LABEL,
  NEW_CATEGORY_PILL,
  RULES,
  SAME_MECHANISM_NOTE,
  SCENARIO_PREFIX,
  pathLabel,
} from "@/lib/vocab";
import {
  AwayPill,
  IndustryPill,
  LanePill,
  NewPill,
  RulesPill,
  awayUnknown,
  rulesOf,
} from "./pills";

export { IndustryPill, NewPill } from "./pills";

/** Label in a fixed column on wide cards, above the text on narrow ones. */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 @md:grid-cols-[170px_minmax(0,1fr)] @md:gap-4">
      <dt className="lbl @md:pt-0.5">{label}</dt>
      <dd className="m-0 min-w-0 break-words">{children}</dd>
    </div>
  );
}

const NOT_KNOWN = <span className="text-tx3">Not known</span>;

/** The text sits on its own row under the figure, so it should not open with a comma. */
function tidy(text: string): string {
  const trimmed = text.replace(/^[\s,.;:]+/, "");
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function UncertainRow({
  label,
  state,
  note,
}: {
  label: string;
  state: Opportunity["card"]["uncertain"]["money"]["state"];
  note: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-[13px] leading-[18px] font-semibold">
        <span>{label}</span>
        <StatePill state={state} />
      </div>
      {note ? <p className="sm text-[12px] leading-4">{note}</p> : null}
    </div>
  );
}

/** One opportunity on the Opportunities page: six lines, what is uncertain, three actions. */
export function OpportunityCard({
  opportunity: o,
  workingCount,
  sameMechanism,
  goal,
}: {
  opportunity: Opportunity;
  workingCount: number;
  /** True when an earlier card on the page already has this mechanism. */
  sameMechanism: boolean;
  /** What the member wants to clear in a year, when the profile has it. */
  goal: number | null;
}) {
  const { card } = o;
  const href = `/opportunities/${o.id}`;
  const keep = card.keep;
  const away = card.away;
  const fit = rulesOf(o);

  return (
    <article className="card flex flex-wrap items-start gap-6 p-4 md:p-5">
      <div className="@container flex min-w-0 flex-col gap-3.5" style={{ flex: "999 1 560px" }}>
        <div className="flex flex-wrap items-center gap-2">
          <LanePill lane={o.lead.lane} />
          {o.mechanism ? <Pill tone="dim">{o.mechanism}</Pill> : null}
          {o.industry ? <IndustryPill>{o.industry}</IndustryPill> : null}
          {o.seen_at ? null : <NewPill />}
          {o.new_mechanism ? <Pill tone="blueLine">{NEW_CATEGORY_PILL}</Pill> : null}
          {sameMechanism ? (
            <span className="text-[12px] leading-4 text-tx2">{SAME_MECHANISM_NOTE}</span>
          ) : null}
        </div>

        <h2 className="h3">
          <Link href={href} style={{ color: "#F2F4F7" }}>
            {o.title}
          </Link>
        </h2>

        <dl className="m-0 flex flex-col gap-3 text-[14px] leading-5 @md:gap-2.5">
          <Line label={CARD_LABELS.you_would}>{card.you_would || NOT_KNOWN}</Line>
          <Line label={CARD_LABELS.why_it_pays}>{card.why_it_pays || NOT_KNOWN}</Line>
          <Line label={pathLabel(goal)}>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <b className="num">{keep.amount ?? `${CANT_SAY_YET}.`}</b>
              {fit.assessed ? (
                <span className="text-[12px] leading-4 font-medium text-tx3">
                  {INCOME_KIND_LABEL[card.income_kind]}
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 text-tx2">
              {keep.text ? <>{tidy(keep.text)} </> : null}
              <span className="inline-flex max-w-full align-middle">
                <BackingPill backing={keep.backing} role={keep.role} />
              </span>
            </div>
            {keep.warning ? (
              <p className="mt-1.5 mb-0 text-[13px] leading-[18px] font-semibold text-warn">
                {keep.warning}
              </p>
            ) : null}
            {keep.scenario ? (
              <div className="mt-2 rounded-lg bg-s2 px-3 py-2 text-[13px] leading-[18px] text-tx2">
                <b className="text-tx">{SCENARIO_PREFIX}</b> {keep.scenario}
              </div>
            ) : null}
          </Line>
          <Line label={CARD_LABELS.away}>
            {awayUnknown(away) ? (
              <span className="text-tx3">Not known yet.</span>
            ) : (
              <>
                <span className="mr-1.5 inline-flex align-middle">
                  <AwayPill verdict={away.verdict} size="ev" />
                </span>
                {away.text ? (
                  <>
                    {away.text}{" "}
                    <span className="ml-1 inline-flex max-w-full align-middle">
                      <BackingPill backing={away.backing} />
                    </span>
                  </>
                ) : null}
              </>
            )}
          </Line>
          <Line label={CARD_LABELS.main_difficulty}>{card.main_difficulty || NOT_KNOWN}</Line>
          <Line label={CARD_LABELS.next_step}>
            {card.next_step.text ? (
              <>
                {card.next_step.text}{" "}
                <span className="ml-1 inline-flex align-middle">
                  <RoutePill route={card.next_step.route} />
                </span>
              </>
            ) : (
              NOT_KNOWN
            )}
            {o.contact_kit ? (
              <>
                {" "}
                <span className="ev align-middle" style={{ background: "#0F1A28", color: "#4DA3FF" }}>
                  Contact ready
                </span>
              </>
            ) : null}
          </Line>
        </dl>
      </div>

      <div className="flex min-w-0 flex-col gap-2" style={{ flex: "1 1 264px" }}>
        <div className="flex flex-col gap-2 rounded-lg bg-s2 p-3.5">
          <p className="lbl" style={{ color: "#A9B2BF" }}>
            What&apos;s uncertain
          </p>
          <UncertainRow
            label="The money"
            state={card.uncertain.money.state}
            note={card.uncertain.money.note}
          />
          <UncertainRow
            label="Your access"
            state={card.uncertain.access.state}
            note={card.uncertain.access.note}
          />
          <p className="mt-1 mb-0 border-t border-line2 pt-2 text-[13px] leading-[18px] font-semibold">
            {CHECK_FIRST[card.uncertain.check_first]}
          </p>
          {fit.assessed ? (
            <div className="mt-1 flex flex-col gap-1 border-t border-line2 pt-2.5">
              <div className="flex items-center justify-between gap-2 text-[13px] leading-[18px] font-semibold">
                <span>{RULES.title}</span>
                <RulesPill fit={fit} />
              </div>
              {[...fit.breaks, ...fit.bends].map((item, i) => (
                <p key={i} className="sm text-[12px] leading-4 break-words">
                  {item}
                </p>
              ))}
            </div>
          ) : null}
        </div>
        <CardActions opportunity={o} workingCount={workingCount} />
      </div>
    </article>
  );
}
