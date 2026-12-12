import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { BackingPill, RoutePill } from "@/components/ui";
import type { Verdict } from "@/components/journey/reaction-form";
import type { Opportunity } from "@/lib/types";
import {
  CANT_SAY_YET,
  CARD_TITLES,
  CHECK_FIRST,
  INCOME_KIND_LABEL,
  NEW_CATEGORY_PILL,
  RULES,
  SAME_MECHANISM_NOTE,
  pathTitle,
} from "@/lib/vocab";
import { CardFooter } from "./card-footer";
import { AwayMeter, LaneMark, StateMark } from "./marks";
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

/** One opportunity on the Opportunities page: what it is, the path, how it fits, and the reaction. */
export function OpportunityCard({
  opportunity: o,
  sameMechanism,
  goal,
  rules = [],
  say = null,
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
}) {
  const { card } = o;
  const href = `/opportunities/${o.id}`;
  const keep = card.keep;
  const away = card.away;
  const fit = rulesOf(o);
  const kind = [o.mechanism, o.industry].filter(Boolean).join(", ");

  return (
    <article className="@container overflow-hidden rounded-2xl border border-line bg-s1">
      <header className="flex flex-col gap-4 px-5 pt-5 pb-6 @3xl:px-8 @3xl:pt-7">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <LaneMark lane={o.lead.lane} />
          {/* On a phone "New" stays on the first row, next to the lane. */}
          {o.seen_at ? null : (
            <span className="ml-auto inline-flex items-center gap-1.5 text-[13px] leading-5 font-semibold text-brandtx @3xl:order-last">
              <i className="h-[7px] w-[7px] rounded-full bg-brand" aria-hidden />
              New
            </span>
          )}
          {kind ? (
            <span className="basis-full text-[13px] leading-5 text-tx3 @3xl:basis-auto">{kind}</span>
          ) : null}
          {o.new_mechanism ? (
            <span className="text-[13px] leading-5 font-medium text-brandtx">{NEW_CATEGORY_PILL}</span>
          ) : null}
        </div>

        <h2 className="m-0 max-w-[37em] text-[22px] leading-[29px] font-[650] tracking-[-0.016em] text-balance @3xl:text-[25px] @3xl:leading-[32px]">
          <Link href={href} className="text-tx hover:text-tx">
            {o.title}
          </Link>
        </h2>

        <div className="flex max-w-[46em] flex-col gap-1">
          <h3 className="cap">{CARD_TITLES.you_would}</h3>
          <p className="m-0 text-[16px] leading-[25px] break-words">{card.you_would || NOT_KNOWN}</p>
        </div>
        {sameMechanism ? <p className="sm">{SAME_MECHANISM_NOTE}</p> : null}
      </header>

      <div className="grid gap-x-8 gap-y-6 px-5 pb-6 @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] @3xl:px-8 @3xl:pb-7">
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
              <p className="m-0 text-[17.5px] leading-[28px] break-words text-tx2">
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
            <h3 className="cap">{CARD_TITLES.away}</h3>
            {awayUnknown(away) ? (
              <p className="m-0 text-[14px] leading-5 text-tx3">Not known yet.</p>
            ) : (
              <>
                <AwayMeter verdict={away.verdict} />
                {away.text ? (
                  <p className="m-0 text-[13.5px] leading-5 break-words text-tx2">{away.text}</p>
                ) : null}
                <div>
                  <BackingPill backing={away.backing} />
                </div>
              </>
            )}
          </section>

          {fit.assessed ? (
            <section className="flex flex-col gap-2.5 py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="cap">{RULES.title}</h3>
                <span
                  className="text-[13px] leading-[18px] font-semibold"
                  style={{
                    color:
                      fit.breaks.length > 0
                        ? "var(--color-bad)"
                        : fit.bends.length > 0
                          ? "var(--color-warn)"
                          : "var(--color-ok)",
                  }}
                >
                  {fit.breaks.length > 0
                    ? "Breaks a deal-breaker"
                    : fit.bends.length > 0
                      ? RULES.bends(fit.bends.length)
                      : RULES.fits}
                </span>
              </div>
              {fit.breaks.length + fit.bends.length > 0 ? (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {fit.breaks.map((item, i) => (
                    <RuleLine key={`x${i}`} item={item} known={rules} tone="var(--color-bad)" />
                  ))}
                  {fit.bends.map((item, i) => (
                    <RuleLine key={`b${i}`} item={item} known={rules} tone="var(--color-warn)" />
                  ))}
                </ul>
              ) : null}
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

      <div className="grid gap-x-8 gap-y-5 border-t border-line px-5 py-6 @3xl:grid-cols-3 @3xl:px-8">
        <Note title={CARD_TITLES.why_it_pays}>{card.why_it_pays || NOT_KNOWN}</Note>
        <Note title={CARD_TITLES.main_difficulty}>{card.main_difficulty || NOT_KNOWN}</Note>
        <Note title={CARD_TITLES.next_step}>
          {card.next_step.text ? <span className="text-tx">{card.next_step.text}</span> : NOT_KNOWN}
          {card.next_step.text || o.contact_kit ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {card.next_step.text ? <RoutePill route={card.next_step.route} /> : null}
              {o.contact_kit ? (
                <span className="ev" style={{ background: "#0F1A28", color: "#4DA3FF" }}>
                  Contact ready
                </span>
              ) : null}
            </div>
          ) : null}
        </Note>
      </div>

      <CardFooter id={o.id} note={CHECK_FIRST[card.uncertain.check_first]} initial={say} />
    </article>
  );
}
