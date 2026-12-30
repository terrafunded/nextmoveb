import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { BackingPill, RoutePill } from "@/components/ui";
import type { Verdict } from "@/components/journey/reaction-form";
import { firstSentence, hasOwnName, nameOf } from "@/lib/cover";
import type { Opportunity } from "@/lib/types";
import {
  CANT_SAY_YET,
  CARD_TITLES,
  CHECK_FIRST,
  GLANCE,
  INCOME_KIND_LABEL,
  RULES,
  SAME_MECHANISM_NOTE,
  pathTitle,
} from "@/lib/vocab";
import { IdeaBrief } from "./brief";
import { CardFooter } from "./card-footer";
import { CoverHero, LaneChip } from "./cover";
import { AwayMeter, StateMark } from "./marks";
import { awayUnknown, rulesOf } from "./pills";

export { IndustryPill, NewPill } from "./pills";

const NOT_KNOWN = <span className="text-tx3">Not known</span>;

/** The text sits on its own row under the figure, so it should not open with a comma. */
function tidy(text: string): string {
  const trimmed = text.replace(/^[\s,.;:]+/, "");
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

const FIGURE = /(\$?\d+(?:,\d{3})*(?:\.\d+)?[KMB]?%?)/g;

/** A sentence of arithmetic with its numbers lit, so the sum can be read at a glance. */
function Figures({ text }: { text: string }) {
  return (
    <>
      {text.split(FIGURE).map((part, i) =>
        i % 2 === 1 ? (
          <b key={i} className="num font-semibold text-tx">
            {part}
          </b>
        ) : (
          part
        ),
      )}
    </>
  );
}

/**
 * "Systems can run it without me: it slows when you step away" → the rule and the reason.
 * The rule is matched against the member's own list, because a rule can hold a colon itself.
 */
function splitRule(item: string, known: string[]): { rule: string; reason: string } {
  const lower = item.toLowerCase();
  const match = known
    .filter((rule) => rule && lower.startsWith(`${rule.toLowerCase()}:`))
    .sort((a, b) => b.length - a.length)[0];
  const cut = match ? match.length : item.indexOf(": ");
  if (cut < 0) return { rule: item, reason: "" };
  const rule = item.slice(0, cut).split(":")[0].trim();
  return { rule, reason: tidy(item.slice(cut + 1)) };
}

function RuleLine({ item, known, tone }: { item: string; known: string[]; tone: string }) {
  const { rule, reason } = splitRule(item, known);
  const mark = <i className="mt-[7px] h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: tone }} aria-hidden />;
  if (!reason) {
    return (
      <li className="flex items-start gap-2.5 text-[14px] leading-5">
        {mark}
        <span className="min-w-0 break-words">{rule}</span>
      </li>
    );
  }
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-start gap-2.5 text-[14px] leading-5 [&::-webkit-details-marker]:hidden">
          {mark}
          <span className="min-w-0 flex-1 break-words">{rule}</span>
          <ChevronRight
            size={15}
            className="mt-[3px] shrink-0 text-tx3 transition-transform group-open:rotate-90"
            aria-hidden
          />
        </summary>
        <p className="mt-1 mb-0 pl-[16px] text-[13px] leading-[19px] break-words text-tx2">{reason}</p>
      </details>
    </li>
  );
}

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <h3 className="cap">{title}</h3>
      <div className="min-w-0 text-[14px] leading-[21px] break-words text-tx2">{children}</div>
    </div>
  );
}

/** One thing worth knowing before reading on, under its label. */
function Fact({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <dt className="cap">{title}</dt>
      <dd className="m-0 flex min-w-0 flex-col gap-1 text-[15.5px] leading-[23px] break-words">{children}</dd>
    </div>
  );
}

/**
 * One opportunity on the Opportunities page. The photograph and the name come
 * first, then one sentence and three facts. The arithmetic, the hard part and
 * the next step wait behind one line, for whoever wants them before reacting.
 */
export function OpportunityCard({
  opportunity: o,
  sameMechanism,
  goal,
  rules = [],
  say = null,
  eager = false,
}: {
  opportunity: Opportunity;
  /** True when an earlier card on the page already has this mechanism. */
  sameMechanism: boolean;
  /** What the member wants to clear in a year, when the profile has it. */
  goal: number | null;
  /** The member's own deal-breakers and preferences, to name the ones a card bends. */
  rules?: string[];
  /** Opens the reasons at once, for a link that already says keep or pass. */
  say?: Verdict | null;
  /** True for the first card of the page, whose picture should not wait. */
  eager?: boolean;
}) {
  if (o.stage === "lead" && o.origin === "engine" && o.ready_at) return <IdeaBrief o={o} say={say} />;
  const { card } = o;
  const href = `/opportunities/${o.id}`;
  const keep = card.keep;
  const away = card.away;
  const fit = rulesOf(o);
  const paid = firstSentence(o.dossier.who_does_what.you_get_paid || o.lead.you_get_paid);
  const touched = [...fit.breaks, ...fit.bends].map((item) => splitRule(item, rules).rule);
  const fitTone =
    fit.breaks.length > 0 ? "var(--color-bad)" : fit.bends.length > 0 ? "var(--color-warn)" : "var(--color-ok)";

  return (
    <article className="@container flex flex-col overflow-hidden rounded-[20px] border border-line bg-s1 shadow-[0_28px_60px_-36px_rgba(14,28,48,.5)]">
      {/* Wide cards keep the facts next to the picture. In a single column
          the same reaction form follows the description, before the facts. */}
      <div className="contents @4xl:grid @4xl:grid-cols-[minmax(0,44fr)_minmax(0,56fr)]">
        <CoverHero
          opportunity={o}
          eager={eager}
          className="aspect-[5/4] @md:aspect-[16/10] @2xl:aspect-[2/1] @3xl:aspect-[12/5] @4xl:aspect-auto @4xl:min-h-[330px]"
          top={
            <>
              <LaneChip lane={o.lead.lane} />
              {o.seen_at ? null : (
                <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] leading-5 font-semibold text-night">
                  <i className="h-[7px] w-[7px] rounded-full bg-brand" aria-hidden />
                  New
                </span>
              )}
            </>
          }
        >
          <h2 className="display max-w-[16em] text-[34px] leading-[1.02] @2xl:text-[46px] @4xl:text-[40px]">
            <Link href={href} className="text-white hover:text-white">
              {nameOf(o)}
            </Link>
          </h2>
        </CoverHero>

        <div className="contents @4xl:flex @4xl:flex-col @4xl:justify-center @4xl:gap-6 @4xl:px-8 @4xl:py-7">
          {hasOwnName(o) || sameMechanism ? (
            <div className="flex flex-col gap-3 px-5 py-5 @3xl:px-9 @4xl:p-0">
              {hasOwnName(o) ? (
                <p className="m-0 max-w-[40em] text-[18px] leading-[27px] text-pretty break-words @3xl:text-[20px] @3xl:leading-[30px] @4xl:text-[18px] @4xl:leading-[27px]">
                  {o.title}
                </p>
              ) : null}
              {sameMechanism ? <p className="sm">{SAME_MECHANISM_NOTE}</p> : null}
            </div>
          ) : null}

          <dl className="order-1 m-0 grid gap-x-8 gap-y-5 border-t border-line px-5 py-6 @2xl:grid-cols-3 @3xl:px-9 @4xl:grid-cols-1 @4xl:gap-y-4 @4xl:border-0 @4xl:p-0 @6xl:grid-cols-3">
            <Fact title={GLANCE.paid}>
              {paid || NOT_KNOWN}
              {fit.assessed ? (
                <span className="text-[13px] leading-[18px] text-tx3">{INCOME_KIND_LABEL[card.income_kind]}</span>
              ) : null}
            </Fact>
            <Fact title={CARD_TITLES.away}>
              {awayUnknown(away) ? <span className="text-tx3">Not known yet</span> : <AwayMeter verdict={away.verdict} />}
            </Fact>
            {fit.assessed ? (
              <Fact title={RULES.title}>
                <span className="font-semibold" style={{ color: fitTone }}>
                  {fit.breaks.length > 0
                    ? "Breaks a deal-breaker"
                    : fit.bends.length > 0
                      ? RULES.bends(fit.bends.length)
                      : RULES.fits}
                </span>
                {touched.length > 0 ? (
                  <span className="line-clamp-2 text-[13px] leading-[18px] text-tx3">{touched.join(", ")}</span>
                ) : null}
              </Fact>
            ) : null}
          </dl>
        </div>
      </div>

      <CardFooter id={o.id} note={CHECK_FIRST[card.uncertain.check_first]} initial={say} />

      <details className="group/more order-2 border-t border-line">
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-5 text-[14px] leading-5 font-semibold text-tx2 hover:text-tx @3xl:px-9 [&::-webkit-details-marker]:hidden">
          <span className="group-open/more:hidden">{GLANCE.more}</span>
          <span className="hidden group-open/more:inline">{GLANCE.less}</span>
          <ChevronDown
            size={18}
            className="shrink-0 text-tx3 transition-transform group-open/more:rotate-180"
            aria-hidden
          />
        </summary>

        <div className="grid gap-x-8 gap-y-6 px-5 pt-1 pb-6 @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] @3xl:px-9 @3xl:pb-7">
          <section className="flex flex-col gap-4 rounded-xl bg-s2 p-5 @3xl:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="cap">{pathTitle(goal)}</h3>
              {fit.assessed ? (
                <span className="text-[12.5px] leading-4 text-tx3">{INCOME_KIND_LABEL[card.income_kind]}</span>
              ) : null}
            </div>

            {keep.amount ? (
              <p className="num m-0 text-[28px] leading-[34px] font-[650] tracking-[-0.02em] break-words">
                {keep.amount}
              </p>
            ) : null}

            {keep.scenario ? (
              <div className="flex flex-col gap-1.5">
                {keep.amount ? <h4 className="cap">{CARD_TITLES.what_it_takes}</h4> : null}
                <p className="m-0 text-[16.5px] leading-[27px] break-words text-tx2">
                  <Figures text={keep.scenario} />
                </p>
              </div>
            ) : null}

            {keep.warning ? (
              <p className="m-0 border-l-2 border-warn pl-3 text-[14px] leading-[21px] font-medium break-words text-warn">
                {keep.warning}
              </p>
            ) : null}

            <div className="mt-auto flex flex-col gap-2 border-t border-line2 pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[14px] leading-5">
                {keep.amount ? (
                  <span className="text-tx3">{CARD_TITLES.money}</span>
                ) : (
                  <span>
                    <span className="text-tx3">{CARD_TITLES.keeps}: </span>
                    <b className="font-semibold">{CANT_SAY_YET}</b>
                  </span>
                )}
                <StateMark state={card.uncertain.money.state} />
              </div>
              {keep.text || card.uncertain.money.note ? (
                <p className="m-0 text-[13px] leading-[19px] break-words text-tx2">
                  {tidy(keep.text || card.uncertain.money.note)}
                </p>
              ) : null}
              <div>
                <BackingPill backing={keep.backing} role={keep.role} />
              </div>
            </div>
          </section>

          <div className="flex min-w-0 flex-col divide-y divide-line">
            <section className="flex flex-col gap-2 pb-5">
              <h3 className="cap">{CARD_TITLES.you_would}</h3>
              <p className="m-0 text-[14px] leading-[21px] break-words">{card.you_would || NOT_KNOWN}</p>
            </section>

            {awayUnknown(away) || !away.text ? null : (
              <section className="flex flex-col gap-2 py-5">
                <h3 className="cap">{CARD_TITLES.away}</h3>
                <p className="m-0 text-[13.5px] leading-5 break-words text-tx2">{away.text}</p>
                <div>
                  <BackingPill backing={away.backing} />
                </div>
              </section>
            )}

            {fit.assessed && fit.breaks.length + fit.bends.length > 0 ? (
              <section className="flex flex-col gap-2.5 py-5">
                <h3 className="cap">{RULES.title}</h3>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {fit.breaks.map((item, i) => (
                    <RuleLine key={`x${i}`} item={item} known={rules} tone="var(--color-bad)" />
                  ))}
                  {fit.bends.map((item, i) => (
                    <RuleLine key={`b${i}`} item={item} known={rules} tone="var(--color-warn)" />
                  ))}
                </ul>
              </section>
            ) : null}

            <section className="flex flex-col gap-2 pt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="cap">{CARD_TITLES.access}</h3>
                <StateMark state={card.uncertain.access.state} />
              </div>
              {card.uncertain.access.note ? (
                <p className="m-0 text-[13.5px] leading-5 break-words text-tx2">
                  {tidy(card.uncertain.access.note)}
                </p>
              ) : null}
            </section>
          </div>
        </div>

        <div className="grid gap-x-8 gap-y-5 border-t border-line px-5 py-6 @3xl:grid-cols-3 @3xl:px-9">
          <Note title={CARD_TITLES.why_it_pays}>{card.why_it_pays || NOT_KNOWN}</Note>
          <Note title={CARD_TITLES.main_difficulty}>{card.main_difficulty || NOT_KNOWN}</Note>
          <Note title={CARD_TITLES.next_step}>
            {card.next_step.text ? <span className="text-tx">{card.next_step.text}</span> : NOT_KNOWN}
            {card.next_step.text || o.contact_kit ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {card.next_step.text ? <RoutePill route={card.next_step.route} /> : null}
                {o.contact_kit ? (
                  <span className="ev" style={{ background: "var(--color-brandsoft)", color: "var(--color-brandtx)" }}>
                    Contact ready
                  </span>
                ) : null}
              </div>
            ) : null}
          </Note>
        </div>
      </details>
    </article>
  );
}
