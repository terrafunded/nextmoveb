import Link from "next/link";
import type { ReactNode } from "react";
import { toggleMilestoneAction, workOnAction } from "@/app/(app)/actions";
import {
  actionDoneAction,
  actionNotDoneAction,
  reopenChoiceAction,
  setActionAction,
} from "@/app/(app)/journey-actions";
import { SetAsideControl, SubmitButton } from "@/components/dossier/controls";
import { CoverHero, CoverThumb } from "@/components/opportunity/cover";
import { LINK_BUTTON } from "@/components/dossier/shared";
import { Pill, RoutePill, VerdictPill } from "@/components/ui";
import { hasOwnName, nameOf } from "@/lib/cover";
import { JOURNEY_DAYS } from "@/lib/journey";
import { nextStepOf } from "@/lib/next-step";
import {
  CHECK_KEYS,
  WORKING_LIMIT,
  type Journey,
  type Opportunity,
  type Question,
  type Reaction,
} from "@/lib/types";
import { ACTIONS, CHECK_QUESTIONS, CONTACT_KIT, INTEREST_LABEL, JOURNEY, MILESTONES } from "@/lib/vocab";
import { FeedbackTags } from "./said";
import { AutoRefresh } from "./auto-refresh";
import { ChooseControl, NoteControl } from "./controls";

/** Lists of the 90 days: what the member kept, their finalists, and the one they picked. */

/** Promoting a card should leave the original reaction and reservations visible. */
function Why({ reactions, id }: { reactions: Reaction[]; id: string }) {
  const latest = reactions.find(r => r.opportunity_id === id && (r.kind === "keep" || r.kind === "pass"));
  const saved = latest?.kind === "keep" ? latest : null;
  const decision = reactions.find(r => r.opportunity_id === id &&
    (r.kind === "chosen" || r.kind === "finalist" || r.kind === "keep" || r.kind === "pass"));
  const extra = decision?.kind === "chosen" || decision?.kind === "finalist" ? decision.line : "";
  if (!saved && !extra) return null;
  return (
    <div className="flex flex-col gap-1.5 text-[13px] leading-[18px] text-tx2">
      {saved ? (
        <>
          <span className="font-semibold">{saved.interest ? INTEREST_LABEL[saved.interest] : "Saved"}</span>
          <FeedbackTags reasons={saved.reasons} concerns={saved.concerns} />
          {saved.line ? <span className="min-w-0 break-words">“{saved.line}”</span> : null}
        </>
      ) : null}
      {extra && extra !== saved?.line ? <span className="min-w-0 break-words">“{extra}”</span> : null}
    </div>
  );
}

/** A row's picture, its short name, and the full sentence under it. */
function Named({ o, pill }: { o: Opportunity; pill?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-4">
      <CoverThumb opportunity={o} className="h-[62px] w-[88px]" />
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={`/opportunities/${o.id}`}
            className="text-[16px] leading-[22px] font-semibold break-words text-tx hover:text-brandtx"
          >
            {nameOf(o)}
          </Link>
          {pill}
        </div>
        {hasOwnName(o) ? (
          <span className="line-clamp-2 text-[13px] leading-[18px] break-words text-tx2">{o.title}</span>
        ) : null}
      </div>
    </div>
  );
}

// ---------- your list ----------

/** What the member kept, with the finalists first. */
export function KeptList({
  kept,
  finalists,
  showFinalists = true,
  reactions,
  sub,
}: {
  /** Kept and not a finalist. */
  kept: Opportunity[];
  finalists: Opportunity[];
  showFinalists?: boolean;
  /** Newest first. */
  reactions: Reaction[];
  sub: string;
}) {
  const full = finalists.length >= WORKING_LIMIT;
  const visibleFinalists = showFinalists ? finalists : [];
  const total = kept.length + visibleFinalists.length;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="h3">
          {JOURNEY.list_title} <span className="num font-medium text-tx2">· {total}</span>
        </h2>
        <p className="sm">{sub}</p>
      </div>

      {total === 0 ? (
        <div className="card px-5 py-5">
          <p className="sm">
            Saved ideas will appear here with what you liked and what gave you pause.
          </p>
        </div>
      ) : (
        <ul className="card m-0 flex list-none flex-col p-0">
          {visibleFinalists.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line px-5 py-4 last:border-b-0"
            >
              <div className="flex min-w-0 flex-col gap-2.5" style={{ flex: "1 1 340px" }}>
                <Named o={o} pill={<Pill tone="green">Finalist</Pill>} />
                <Why reactions={reactions} id={o.id} />
              </div>
              <Link href={`/opportunities/${o.id}`} className="btn bs" style={{ fontSize: 13 }}>
                {ACTIONS.open_dossier}
              </Link>
            </li>
          ))}
          {kept.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-b border-line px-5 py-4 last:border-b-0"
            >
              <div className="flex min-w-0 flex-col gap-2.5" style={{ flex: "1 1 340px" }}>
                <Named o={o} />
                <Why reactions={reactions} id={o.id} />
              </div>
              <div className="flex flex-wrap items-start gap-2">
                {o.stage === "lead" ? <Link href={"/opportunities/"+o.id} className="btn bs">View research</Link> : <form action={workOnAction}>
                  <input type="hidden" name="id" value={o.id} />
                  <input type="hidden" name="next" value="/opportunities" />
                  <SubmitButton
                    className="btn bs"
                    style={{ fontSize: 13 }}
                    disabled={full}
                    pendingLabel="Saving"
                  >
                    {ACTIONS.work}
                  </SubmitButton>
                </form>}
                <SetAsideControl id={o.id} label="Drop it" />
              </div>
            </li>
          ))}
        </ul>
      )}
      {full && kept.length > 0 ? (
        <p className="sm">
          You have {WORKING_LIMIT} finalists. To add another, set one aside in Finalists.
        </p>
      ) : null}
    </section>
  );
}

// ---------- finalists ----------

/** A finalist with the one thing to do on it today, and the choice. */
export function FinalistCard({
  opportunity: o,
  questions,
  reactions,
  canChoose,
}: {
  opportunity: Opportunity;
  questions: Question[];
  reactions: Reaction[];
  /** True once the clock runs and nothing is picked yet. */
  canChoose: boolean;
}) {
  const step = nextStepOf(o, questions);
  const notes = reactions.filter((r) => r.opportunity_id === o.id && r.kind === "note").slice(0, 2);
  return (
    <article className="card @container flex flex-col overflow-hidden">
      <CoverHero opportunity={o} className="aspect-[2/1] @xl:aspect-[3/1]">
        <h3 className="display text-[28px] leading-[1.04] @xl:text-[34px]">
          <Link href={`/opportunities/${o.id}`} className="text-white hover:text-white">
            {nameOf(o)}
          </Link>
        </h3>
      </CoverHero>
      <div className="flex flex-col gap-4 p-5 md:p-6">
      <div className="flex flex-col gap-1.5">
        {hasOwnName(o) ? (
          <p className="m-0 text-[15px] leading-[22px] break-words text-tx2">{o.title}</p>
        ) : null}
        <Why reactions={reactions} id={o.id} />
      </div>

      <div className="flex flex-col gap-1.5 rounded-xl bg-s2 p-4">
        <p className="cap">Today</p>
        <p className="m-0 text-[15px] leading-[22px] font-semibold">{step.label}</p>
        <p className="m-0 text-[14px] leading-[21px] break-words text-tx2">
          {step.text}
          {step.intro_ask ? (
            <span className="mt-1 block text-[13px] leading-[19px] text-tx3">
              {CONTACT_KIT.intro_ask}: “{step.intro_ask}”
            </span>
          ) : null}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Link href={step.path} className="btn bs" style={{ fontSize: 13, minHeight: 36 }}>
            {ACTIONS.open_dossier}
          </Link>
          {o.card.next_step.text ? <RoutePill route={o.card.next_step.route} /> : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {CHECK_KEYS.map((key) => (
          <span key={key} className="inline-flex items-center gap-2 text-[13px] leading-[18px] text-tx2">
            {CHECK_QUESTIONS[key].name}
            <VerdictPill verdict={o.commercial_check[key].verdict} />
          </span>
        ))}
      </div>

      <div className="flex flex-col gap-2.5 border-t border-line pt-4">
        {notes.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {notes.map((note) => (
              <li key={note.id} className="text-[13.5px] leading-5 break-words text-tx2">
                <span className="num text-tx3">{note.day ? `Day ${note.day}: ` : ""}</span>“{note.line}”
              </li>
            ))}
          </ul>
        ) : null}
        <NoteControl id={o.id} />
      </div>

      {canChoose ? (
        <div>
          <ChooseControl id={o.id} className="btn bs" />
        </div>
      ) : null}
      </div>
    </article>
  );
}

// ---------- the one ----------

function PlanList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="cap">{title}</h3>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((item, i) => (
          <li key={i} className="flex items-start gap-3 text-[15px] leading-[23px]">
            <span className="num mt-px inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brandsoft text-[12px] font-bold text-brandtx">
              {i + 1}
            </span>
            <span className="min-w-0 break-words">{item}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The opportunity the member picked, with its first weeks and the end of the 90 days. */
export function TheOne({
  opportunity: o,
  journey,
  reactions,
  writing,
  done,
}: {
  opportunity: Opportunity;
  journey: Journey;
  reactions: Reaction[];
  /** True while the engine is writing the plan. */
  writing: boolean;
  done: boolean;
}) {
  const plan = o.launch_plan;
  const milestonesDone = o.milestones.filter((m) => m.done_at).length;
  const canToggle = o.stage === "in_market" || o.stage === "paid";
  return (
    <section className="@container overflow-hidden rounded-[20px] border border-line bg-s1 shadow-[0_28px_60px_-36px_rgba(14,28,48,.5)]">
      <AutoRefresh active={writing && !plan} />
      <CoverHero
        opportunity={o}
        eager
        className="aspect-[5/4] @md:aspect-[16/10] @2xl:aspect-[2/1] @3xl:aspect-[12/5] @5xl:aspect-[13/5]"
        top={
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] leading-5 font-semibold text-night">
            <i className="h-[7px] w-[7px] rounded-full bg-ok" aria-hidden />
            {done ? "You are taking action on" : "The one you picked"}
          </span>
        }
      >
        <h2 className="display max-w-[16em] text-[34px] leading-[1.02] @2xl:text-[46px] @4xl:text-[60px]">
          <Link href={`/opportunities/${o.id}`} className="text-white hover:text-white">
            {nameOf(o)}
          </Link>
        </h2>
      </CoverHero>
      <header className="flex flex-col gap-2 px-5 pt-6 pb-5 @3xl:px-9">
        {hasOwnName(o) ? (
          <p className="m-0 max-w-[40em] text-[18px] leading-[27px] text-pretty break-words @3xl:text-[20px] @3xl:leading-[30px]">
            {o.title}
          </p>
        ) : null}
        <Why reactions={reactions} id={o.id} />
      </header>

      <div className="grid gap-x-8 gap-y-6 px-5 pb-6 @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] @3xl:px-8">
        <div className="flex flex-col gap-5 rounded-xl bg-s2 p-5 @3xl:p-6">
          {plan ? (
            <>
              <PlanList title="This week" items={plan.this_week} />
              {plan.weeks.map((block, i) => (
                <div key={i} className="flex flex-col gap-1.5 border-t border-line2 pt-4">
                  <h3 className="cap num">{block.label}</h3>
                  {block.focus ? (
                    <p className="m-0 text-[14.5px] leading-[22px] font-semibold break-words">
                      {block.focus}
                    </p>
                  ) : null}
                  <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[14px] leading-[21px] text-tx2">
                    {block.actions.map((action, n) => (
                      <li key={n} className="break-words">
                        {action}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </>
          ) : (
            <p className="m-0 text-[14.5px] leading-[22px] text-tx2">
              {writing
                ? "The engine is writing your first weeks from the dossier and from what you said. It shows up here in a minute or two."
                : "Your first weeks are written tonight, from the dossier and from what you said."}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col divide-y divide-line">
          <div className="flex flex-col gap-1.5 pb-5">
            <h3 className="cap">By day {JOURNEY_DAYS}, taking action means</h3>
            <p className="m-0 text-[15px] leading-[22px] font-semibold break-words">
              {journey.action || "Not said yet."}
            </p>
            {done ? null : (
              <details>
                <summary
                  className={`${LINK_BUTTON} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
                >
                  Reword it
                </summary>
                <form action={setActionAction} className="mt-2 flex flex-wrap gap-2">
                  <label className="min-w-0 flex-1 basis-[200px]">
                    <span className="sr-only">What taking action means</span>
                    <input
                      className="field"
                      name="action"
                      maxLength={300}
                      required
                      autoComplete="off"
                      defaultValue={journey.action}
                    />
                  </label>
                  <SubmitButton className="btn bs" pendingLabel="Saving">
                    Save
                  </SubmitButton>
                </form>
              </details>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              {done ? (
                <form id="choice" className="scroll-mt-24" action={actionNotDoneAction}>
                  <SubmitButton className={LINK_BUTTON}>Undo</SubmitButton>
                </form>
              ) : (
                <form action={actionDoneAction}>
                  <SubmitButton className="btn bp" pendingLabel="Saving">
                    {JOURNEY.done}
                  </SubmitButton>
                </form>
              )}
            </div>
          </div>

          {plan?.first_payment ? (
            <div className="flex flex-col gap-1.5 py-5">
              <h3 className="cap">The first payment</h3>
              <p className="m-0 text-[14px] leading-[21px] break-words text-tx2">{plan.first_payment}</p>
            </div>
          ) : null}

          <div className="flex flex-col gap-2 py-5">
            <h3 className="cap">
              Milestones <span className="num">· {milestonesDone} of 4</span>
            </h3>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {MILESTONES.map((label, i) => {
                const doneAt = o.milestones.find((m) => m.n === i + 1)?.done_at;
                return (
                  <li key={label} className="flex items-center justify-between gap-3 text-[14px] leading-5">
                    <span style={{ color: doneAt ? "var(--color-ok)" : "var(--color-tx2)" }}>
                      {i + 1}. {label}
                    </span>
                    {canToggle ? (
                      <form action={toggleMilestoneAction}>
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="n" value={i + 1} />
                        <SubmitButton className={LINK_BUTTON}>{doneAt ? "Undo" : "Mark done"}</SubmitButton>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {canToggle ? null : (
              <p className="sm">They open when the commercial check in the dossier is all Yes.</p>
            )}
          </div>

          {plan && plan.stop_if.length > 0 ? (
            <div className="flex flex-col gap-2 pt-5">
              <h3 className="cap">Stop and go back to your finalists if</h3>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {plan.stop_if.map((sign, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[14px] leading-[21px]">
                    <i className="mt-[8px] h-[6px] w-[6px] shrink-0 rounded-full bg-warn" aria-hidden />
                    <span className="min-w-0 break-words text-tx2">{sign}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line px-5 py-4 @3xl:px-8">
        <div className="min-w-0 flex-1 basis-[340px]">
          <NoteControl id={o.id} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/opportunities/${o.id}`} className="btn bs">
            {ACTIONS.open_dossier}
          </Link>
          {done ? null : (
            <form id="choice" className="scroll-mt-24" action={reopenChoiceAction}>
              <SubmitButton className={LINK_BUTTON}>Change my mind</SubmitButton>
            </form>
          )}
        </div>
      </footer>
    </section>
  );
}
