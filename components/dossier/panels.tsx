import Link from "next/link";
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import {
  addNoteAction,
  markContactSentAction,
  startCheckAction,
  toggleMilestoneAction,
} from "@/app/(app)/actions";
import { LocalTime } from "@/components/local-time";
import { BackingPill, Pill, RoutePill, RuleOutPill, VerdictPill } from "@/components/ui";
import {
  CHECK_KEYS,
  WORKING_LIMIT,
  type Backing,
  type Note,
  type Opportunity,
  type Question,
  type Source,
} from "@/lib/types";
import {
  ACTIONS,
  BACKING_LABEL,
  CHECK_QUESTIONS,
  CHECK_RESULT_TAG,
  CHECK_SEPARATE_RESULTS,
  CONTACT_KIT,
  MILESTONES,
} from "@/lib/vocab";
import { CloseCheck, VerdictEditor } from "./check-controls";
import { AnswerControl, CopyButton, DossierActionsBar, SubmitButton } from "./controls";
import { NoteItem } from "./note-item";
import { LINK_BUTTON } from "./shared";

/**
 * The parts of a dossier a member can act on. Each one is its own card, except
 * DossierActions, which is the row of buttons under the title.
 */

const SECTION = "card flex flex-col gap-4 p-5 md:p-6";
const NUM =
  "num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brandsoft " +
  "text-[12px] font-bold text-brandtx";
const BODY = "m-0 text-[14px] leading-5";

function isBacking(value: string | null): value is Backing {
  return value != null && value in BACKING_LABEL;
}

function linkable(sources: Source[]): Source[] {
  return sources.filter((s) => /^https?:\/\//i.test(s.url));
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Source";
  }
}

// ---------- header actions ----------

export function DossierActions({
  opportunity,
  workingCount,
  chosenId,
  canChoose,
}: {
  opportunity: Opportunity;
  workingCount: number;
  chosenId: string | null;
  /** True when the clock runs and nothing is picked yet. */
  canChoose: boolean;
}) {
  return (
    <DossierActionsBar
      key={`${opportunity.id}:${opportunity.status}:${chosenId}`}
      id={opportunity.id}
      chosenId={chosenId}
      status={opportunity.status}
      stage={opportunity.stage}
      kept={Boolean(opportunity.kept_at)}
      full={workingCount >= WORKING_LIMIT && opportunity.status !== "working"}
      canChoose={canChoose}
      reviewAgain={Boolean(opportunity.new_evidence_note)}
    />
  );
}

// ---------- open questions ----------

function nights(n: number): string {
  return n === 1 ? "Searched 1 night" : `Searched ${n} nights`;
}

export function QuestionsPanel({
  opportunity,
  questions,
}: {
  opportunity: Opportunity;
  questions: Question[];
}) {
  const open = questions.filter((q) => q.status !== "answered");
  const answered = questions.filter((q) => q.status === "answered");
  const kitQuestionId = opportunity.contact_kit?.question_id ?? null;

  return (
    <section className={SECTION} style={{ gap: 4 }}>
      <div className="mb-1">
        <h2 className="h3">Open questions, in order</h2>
        <p className="sm">
          What could rule it out goes first. Each one says how it can be answered.
        </p>
      </div>

      {open.length === 0 ? <p className="sm py-2">No open questions.</p> : null}

      {open.length > 0 ? (
        <ol className="m-0 list-none p-0">
          {open.map((q, i) => (
            <li
              key={q.id}
              className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0 last:pb-0"
            >
              <div className="flex items-start gap-3 text-[14px] leading-5">
                <span className={NUM}>{i + 1}</span>
                <span className="min-w-0 flex-1 font-semibold break-words">{q.text}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pl-9">
                {q.could_rule_out ? <RuleOutPill /> : null}
                <RoutePill route={q.route} />
                {q.route === "web" ? (
                  <span className="ev" style={{ background: "var(--color-brandsoft)", color: "var(--color-brandtx)" }}>
                    {q.web_attempts > 0 ? nights(q.web_attempts) : "Searching tonight"}
                  </span>
                ) : null}
                {(q.route === "operator" || q.route === "commercial") &&
                kitQuestionId === q.id ? (
                  <a href="#contact" className="ml-1 text-[12px] font-semibold">
                    Contact ready
                  </a>
                ) : null}
              </div>
              {q.moved_note ? (
                <p className="sm ml-9 rounded-lg bg-s2 px-3 py-2.5">{q.moved_note}</p>
              ) : null}
              <div className="pl-9">
                <AnswerControl
                  opportunityId={opportunity.id}
                  questionId={q.id}
                  primary={q.route === "you"}
                />
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      {answered.length > 0 ? (
        <>
          <p className="lbl mt-4">Answered</p>
          <ul className="m-0 list-none p-0">
            {answered.map((q) => {
              const sources = linkable(q.answer_sources);
              return (
                <li
                  key={q.id}
                  className="flex flex-col gap-1.5 border-b border-line py-3 last:border-b-0 last:pb-0"
                >
                  <p className="m-0 text-[13px] leading-[18px] font-semibold break-words text-tx2">
                    {q.text}
                  </p>
                  <p className={`${BODY} break-words whitespace-pre-wrap`}>
                    {q.answer || "Answered, with no text saved."}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    {isBacking(q.answer_backing) ? (
                      <BackingPill backing={q.answer_backing} />
                    ) : null}
                    <span className="sm">
                      {q.answered_by === "member" ? "Answered by you" : "Found by the engine"}
                      {q.answered_at ? (
                        <>
                          {" · "}
                          <LocalTime iso={q.answered_at} mode="date" />
                        </>
                      ) : null}
                    </span>
                    {sources.map((s, n) => (
                      <a
                        key={`${s.url}-${n}`}
                        href={s.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="max-w-full truncate text-[13px] leading-[18px] font-semibold"
                      >
                        {s.title || hostOf(s.url)}
                      </a>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </section>
  );
}

// ---------- your next contact ----------

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="lbl">{label}</p>
      {children}
    </div>
  );
}

export function ContactPanel({ opportunity }: { opportunity: Opportunity }) {
  const kit = opportunity.contact_kit;
  const asks = (kit?.what_to_ask ?? []).filter((line) => line.length > 0);
  const hasKit = Boolean(kit && (kit.who || kit.message_draft || asks.length > 0));
  const sentAt = opportunity.contact_sent_at;

  if (!kit || !hasKit) {
    return (
      <section id="contact" className={SECTION} style={{ borderColor: "var(--color-brand)" }}>
        <h2 className="h3">{CONTACT_KIT.title}</h2>
        <p className="sm">
          {opportunity.status === "working"
            ? "The engine is preparing your next contact. It will be here shortly."
            : "Your next contact is prepared when you make this a finalist."}
        </p>
      </section>
    );
  }

  return (
    <section id="contact" className={SECTION} style={{ borderColor: "var(--color-brand)" }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="h3">{CONTACT_KIT.title}</h2>
        {sentAt ? (
          <Pill tone="green">
            Sent · <LocalTime iso={sentAt} mode="date" />
          </Pill>
        ) : (
          <Pill tone="blue">Ready to send</Pill>
        )}
      </div>

      {kit.who ? (
        <Field label={CONTACT_KIT.who}>
          <p className={`${BODY} break-words`}>{kit.who}</p>
        </Field>
      ) : null}

      {asks.length > 0 ? (
        <Field label={CONTACT_KIT.what_to_ask}>
          <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-[14px] leading-5">
            {asks.map((line, i) => (
              <li key={i} className="break-words">
                {line}
              </li>
            ))}
          </ol>
        </Field>
      ) : null}

      {kit.message_draft ? (
        <Field label={CONTACT_KIT.message_draft}>
          <blockquote
            className={`${BODY} mt-0.5 rounded-lg bg-s2 p-3 break-words whitespace-pre-wrap`}
          >
            {kit.message_draft}
          </blockquote>
        </Field>
      ) : null}

      {kit.moves_forward ? (
        <Field label={CONTACT_KIT.moves_forward}>
          <p className={`${BODY} break-words`}>{kit.moves_forward}</p>
        </Field>
      ) : null}

      {kit.intro_ask ? (
        <Field label={CONTACT_KIT.intro_ask}>
          <p className="sm">A warm introduction gets answered more often than a cold message.</p>
          <blockquote
            className={`${BODY} mt-0.5 rounded-lg border border-line2 p-3 break-words whitespace-pre-wrap`}
          >
            {kit.intro_ask}
          </blockquote>
          <div className="mt-1">
            <CopyButton text={kit.intro_ask} label="Copy the ask" />
          </div>
        </Field>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {kit.message_draft ? <CopyButton text={kit.message_draft} /> : null}
        <form action={markContactSentAction} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={opportunity.id} />
          {sentAt ? (
            <SubmitButton className={LINK_BUTTON}>Undo</SubmitButton>
          ) : (
            <SubmitButton className="btn bg" pendingLabel="Saving">
              {CONTACT_KIT.mark_sent}
            </SubmitButton>
          )}
        </form>
      </div>
    </section>
  );
}

// ---------- commercial check ----------

export function CheckPanel({
  opportunity,
  chosenId,
}: {
  opportunity: Opportunity;
  chosenId: string | null;
}) {
  const check = opportunity.commercial_check;
  const working = opportunity.status === "working" && (!chosenId || chosenId === opportunity.id);
  const closed = Boolean(check.result.tag);
  const allYes = CHECK_KEYS.every((key) => check[key].verdict === "yes");
  const started = Boolean(check.started_at);
  const editable = working && !closed;

  return (
    <section className={SECTION}>
      <div>
        <h2 className="h3">Commercial check</h2>
        <p className="sm">Each question is separate and has its own answer.</p>
      </div>

      <ol className="m-0 flex list-none flex-col gap-3.5 p-0">
        {CHECK_KEYS.map((key, i) => {
          const line = check[key];
          const { name, question } = CHECK_QUESTIONS[key];
          return (
            <li key={key} className="flex flex-col gap-1.5">
              <div className="flex items-start gap-3 text-[14px] leading-5">
                <span className={NUM}>{i + 1}</span>
                <p className="m-0 min-w-0 flex-1">
                  <b>{name}:</b> <span className="text-tx2">{question}</span>
                </p>
                <VerdictPill verdict={line.verdict} />
              </div>
              {line.note ? <p className="sm pl-9 break-words">{line.note}</p> : null}
              {editable ? (
                <div className="pl-9">
                  <VerdictEditor
                    id={opportunity.id}
                    checkKey={key}
                    name={name}
                    verdict={line.verdict}
                    note={line.note}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <p className="sm rounded-lg bg-s2 px-3 py-2.5" style={{ color: "var(--color-tx)" }}>
        {CHECK_SEPARATE_RESULTS}
      </p>

      {closed && check.result.tag ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line2 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <Pill tone={check.result.tag === "dropped" ? "red" : "green"}>
              {CHECK_RESULT_TAG[check.result.tag]}
            </Pill>
            {check.finished_at ? (
              <span className="sm num">
                <LocalTime iso={check.finished_at} mode="date" />
              </span>
            ) : null}
          </div>
          {check.result.line ? (
            <p className={`${BODY} break-words`}>{check.result.line}</p>
          ) : null}
          {working ? (
            <form action={startCheckAction} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="id" value={opportunity.id} />
              <SubmitButton className="btn bs" style={{ fontSize: 13 }} pendingLabel="Starting">
                {ACTIONS.start_check}
              </SubmitButton>
              <span className="sm">This check is closed. Start another to run it again.</span>
            </form>
          ) : null}
        </div>
      ) : null}

      {!closed && allYes ? (
        <p className="sm" style={{ color: "var(--color-ok)" }}>
          Every answer is Yes. The milestones are open.
        </p>
      ) : null}

      {editable && started && check.started_at && !allYes ? (
        <p className="sm num">
          Check started <LocalTime iso={check.started_at} mode="date" />
        </p>
      ) : null}

      {editable && started && !allYes ? (
        <CloseCheck key={chosenId ?? "open"} id={opportunity.id} canDrop={!chosenId} />
      ) : null}

      {!working && !chosenId ? (
        <p className="sm">
          {opportunity.status === "set_aside"
            ? "Bring it back to run the check."
            : "Make it a finalist to run the check."}
        </p>
      ) : null}
    </section>
  );
}

// ---------- milestones ----------

function MilestoneMark({ n, done, bare }: { n: number; done: boolean; bare?: boolean }) {
  return done ? (
    <span
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
      style={{ background: "color-mix(in srgb, var(--color-ok) 12%, transparent)", color: "var(--color-ok)" }}
    >
      <Check size={14} strokeWidth={2.25} aria-hidden />
    </span>
  ) : (
    <span
      className="num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-tx2"
      style={{ border: "1.5px dashed var(--color-line3)" }}
    >
      {bare ? null : n}
    </span>
  );
}

function MilestoneToggle({ id, n, done }: { id: string; n: number; done: boolean }) {
  return (
    <form action={toggleMilestoneAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="n" value={n} />
      {done ? (
        <SubmitButton className={LINK_BUTTON}>Undo</SubmitButton>
      ) : (
        <SubmitButton className="btn bs" style={{ fontSize: 13 }} pendingLabel="Saving">
          Mark done
        </SubmitButton>
      )}
    </form>
  );
}

/**
 * The four milestones up to a first payment. `variant="market"` is the wider
 * card used on Finalists, headed by the opportunity itself.
 */
export function MilestonesPanel({
  opportunity,
  variant = "dossier",
}: {
  opportunity: Opportunity;
  variant?: "dossier" | "market";
}) {
  const canToggle =
    opportunity.status === "working" &&
    (opportunity.stage === "in_market" || opportunity.stage === "paid");
  const rows = MILESTONES.map((label, i) => {
    const n = i + 1;
    const done_at = opportunity.milestones.find((m) => m.n === n)?.done_at ?? null;
    return { n, label, done_at };
  });
  const doneCount = rows.filter((r) => r.done_at).length;

  if (variant === "market") {
    return (
      <div className="card flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <Link
            href={`/opportunities/${opportunity.id}`}
            className="min-w-0 text-[15px] leading-[22px] font-semibold break-words"
            style={{ color: "var(--color-tx)" }}
          >
            {opportunity.title}
          </Link>
          <span className="sm num">{doneCount} of 4 milestones</span>
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))" }}>
          {rows.map((r) => (
            <div
              key={r.n}
              className="flex flex-col gap-2 rounded-lg border px-4 py-3.5"
              style={{ borderColor: r.done_at ? "color-mix(in srgb, var(--color-ok) 45%, transparent)" : "var(--color-line2)" }}
            >
              <div className="flex items-start gap-2.5">
                <MilestoneMark n={r.n} done={Boolean(r.done_at)} bare />
                <div className="min-w-0">
                  <div className="text-[14px] leading-5 font-semibold">
                    {r.n}. {r.label}
                  </div>
                  <p className="sm num">
                    {r.done_at ? (
                      <>
                        Done · <LocalTime iso={r.done_at} mode="date" />
                      </>
                    ) : (
                      "Pending"
                    )}
                  </p>
                </div>
              </div>
              {canToggle ? (
                <MilestoneToggle id={opportunity.id} n={r.n} done={Boolean(r.done_at)} />
              ) : null}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className={SECTION}>
      <div>
        <h2 className="h3">Milestones</h2>
        <p className="sm">
          {canToggle
            ? "They record what happened in the market, up to a first payment."
            : "They start after the commercial check."}
        </p>
      </div>
      <ol className="m-0 flex list-none flex-col gap-2.5 p-0 text-[14px] leading-5">
        {rows.map((r) => (
          <li key={r.n} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <MilestoneMark n={r.n} done={Boolean(r.done_at)} />
            <span className={`min-w-0 flex-1 ${r.done_at ? "text-tx" : "text-tx2"}`}>{r.label}</span>
            <span className="num text-[12px] font-semibold text-tx2">
              {r.done_at ? (
                <>
                  Done · <LocalTime iso={r.done_at} mode="date" />
                </>
              ) : (
                "Pending"
              )}
            </span>
            {canToggle ? (
              <MilestoneToggle id={opportunity.id} n={r.n} done={Boolean(r.done_at)} />
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------- notes ----------

export function NotesPanel({ opportunity, notes }: { opportunity: Opportunity; notes: Note[] }) {
  return (
    <section className={SECTION}>
      <div>
        <h2 className="h3">Notes</h2>
        <p className="sm">Yours. What you write under I know this business shows up here too.</p>
      </div>

      {notes.length > 0 ? (
        <ul className="m-0 list-none p-0">
          {notes.map((note) => (
            <NoteItem
              key={note.id}
              opportunityId={opportunity.id}
              note={{
                id: note.id,
                kind: note.kind,
                body: note.body,
                pinned: note.pinned,
                created_at: note.created_at,
              }}
            />
          ))}
        </ul>
      ) : (
        <p className="sm">No notes yet.</p>
      )}

      <form action={addNoteAction} className="flex flex-col gap-2">
        <input type="hidden" name="id" value={opportunity.id} />
        <label className="flex flex-col gap-1.5">
          <span className="lbl">Add a note</span>
          <textarea
            className="field"
            name="body"
            rows={2}
            maxLength={4000}
            required
            placeholder="Something you heard, a name, a number."
          />
        </label>
        <div>
          <SubmitButton className="btn bs" style={{ fontSize: 13 }} pendingLabel="Saving">
            Add note
          </SubmitButton>
        </div>
      </form>
    </section>
  );
}
