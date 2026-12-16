"use client";

import { useEffect, useRef, useState } from "react";
import {
  answerQuestionAction,
  bringBackAction,
  iKnowThisAction,
  setAsideAction,
  startCheckAction,
  workOnAction,
} from "@/app/(app)/actions";
import { ChooseControl } from "@/components/journey/controls";
import { ReactionForm } from "@/components/journey/reaction-form";
import type { Stage, Status } from "@/lib/types";
import { ACTIONS, CONTACT_KIT, NOT_FOR_ME_REASONS } from "@/lib/vocab";
import { SubmitButton, afterAction } from "./form-bits";
import { LIMIT_LINE, LINK_BUTTON } from "./shared";

export { SubmitButton, afterAction };

/** Small interactive pieces shared by the dossier panels and the cards. */

// ---------- set aside ----------

/** The reasons for "Not for me" and "Set aside": one tap, or a few words of your own. */
export function SetAsideForm({ id, onClose }: { id: string; onClose: () => void }) {
  const send = afterAction(setAsideAction, onClose);
  return (
    <div className="flex w-full flex-col gap-3 rounded-lg border border-line2 bg-s2 p-3 text-left">
      <p className="m-0 text-[14px] leading-5 font-semibold">What is the reason?</p>
      {/* One column where it is narrow (a card, a phone), up to three across in the dossier. */}
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
        {NOT_FOR_ME_REASONS.map((reason) => (
          <form key={reason} action={send}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="reason" value={reason} />
            <SubmitButton
              className="chip w-full"
              style={{ minHeight: 44, justifyContent: "flex-start", whiteSpace: "normal", textAlign: "left" }}
            >
              {reason}
            </SubmitButton>
          </form>
        ))}
      </div>
      <form action={send} className="flex flex-col gap-2">
        <input type="hidden" name="id" value={id} />
        <label className="flex flex-col gap-1.5">
          <span className="cap">Another reason</span>
          <input
            className="field"
            name="other"
            maxLength={300}
            required
            placeholder="In a few words"
            autoComplete="off"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <SubmitButton className="btn bs" pendingLabel="Setting aside">
            {ACTIONS.set_aside}
          </SubmitButton>
          <button type="button" className="btn bg" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
      <p className="sm">The reason stays with it. You can bring it back later.</p>
    </div>
  );
}

/** A button that opens the reasons right under it. Used on the cards of the list. */
export function SetAsideControl({
  id,
  label,
  triggerClassName = "btn bg",
}: {
  id: string;
  label: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className={triggerClassName}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
      </button>
      {open ? <SetAsideForm id={id} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

// ---------- header actions of the dossier ----------

function KnowForm({ id, onSent, onClose }: { id: string; onSent: () => void; onClose: () => void }) {
  const send = afterAction(iKnowThisAction, onSent);
  return (
    <form
      action={send}
      className="flex w-full flex-col gap-3 rounded-lg border border-line2 bg-s2 p-3"
    >
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] leading-5 font-semibold">Tell us what you know</span>
        <textarea
          className="field"
          name="body"
          rows={4}
          maxLength={4000}
          required
          autoFocus
          placeholder="Who pays, what it really leaves, how deals are found, who you know in it."
        />
      </label>
      <p className="sm">This does not reject it. What you write goes into the dossier.</p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton className="btn bp" pendingLabel="Sending">
          Send
        </SubmitButton>
        <button type="button" className="btn bg" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function DossierActionsBar({
  id,
  status,
  stage,
  kept,
  full,
  chosenId,
  canChoose,
  reviewAgain,
}: {
  id: string;
  status: Status;
  stage: Stage;
  /** True when the member already said "Keep it". */
  kept: boolean;
  /** True when three are already finalists and this one is not among them. */
  full: boolean;
  chosenId: string | null;
  /** True when the clock runs, this is a finalist and nothing is picked yet. */
  canChoose: boolean;
  reviewAgain: boolean;
}) {
  const [open, setOpen] = useState<"keep" | "aside" | "know" | null>(null);
  const [sent, setSent] = useState(false);
  const here = `/opportunities/${id}`;
  const canStartCheck = (!chosenId || chosenId === id) && (stage === "lead" || stage === "dossier");
  const canKeep = !chosenId && status === "ready" && !kept;
  const canSetAside = !chosenId && (status === "ready" || status === "working");
  const toggle = (panel: "keep" | "aside" | "know") => {
    setSent(false);
    setOpen((current) => (current === panel ? null : panel));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {canKeep ? (
          <button
            type="button"
            className="btn bp"
            aria-expanded={open === "keep"}
            onClick={() => toggle("keep")}
          >
            {ACTIONS.keep}
          </button>
        ) : null}

        {!chosenId && status === "ready" ? (
          <form action={workOnAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="next" value={here} />
            <SubmitButton className={kept ? "btn bp" : "btn bs"} disabled={full} pendingLabel="Saving">
              {ACTIONS.work}
            </SubmitButton>
          </form>
        ) : null}

        {status === "working" && canStartCheck ? (
          <form action={startCheckAction}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton className="btn bp" pendingLabel="Starting">
              {ACTIONS.start_check}
            </SubmitButton>
          </form>
        ) : null}

        {!chosenId && status === "set_aside" ? (
          <form action={bringBackAction}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton className="btn bp" pendingLabel="Bringing it back">
              {reviewAgain ? ACTIONS.review_again : ACTIONS.bring_back}
            </SubmitButton>
          </form>
        ) : null}

        {canSetAside ? (
          <button
            type="button"
            className="btn bg"
            aria-expanded={open === "aside"}
            onClick={() => toggle("aside")}
          >
            {status === "ready" && !kept ? ACTIONS.not_for_me : ACTIONS.set_aside}
          </button>
        ) : null}

        <button
          type="button"
          className={`${LINK_BUTTON} px-1`}
          aria-expanded={open === "know"}
          onClick={() => toggle("know")}
        >
          {ACTIONS.know_this}
        </button>
      </div>

      {status === "working" && canChoose ? <ChooseControl id={id} className="btn bs" /> : null}
      {!chosenId && full && status === "ready" ? <p className="sm">{LIMIT_LINE}</p> : null}
      {canKeep && open === "keep" ? (
        <ReactionForm id={id} verdict="keep" next={here} onClose={() => setOpen(null)} />
      ) : null}
      {canSetAside && open === "aside" ? (
        status === "ready" && !kept ? (
          <ReactionForm id={id} verdict="pass" next="/opportunities" onClose={() => setOpen(null)} />
        ) : (
          <SetAsideForm id={id} onClose={() => setOpen(null)} />
        )
      ) : null}
      {open === "know" ? (
        <KnowForm
          id={id}
          onClose={() => setOpen(null)}
          onSent={() => {
            setOpen(null);
            setSent(true);
          }}
        />
      ) : null}
      {sent ? (
        <p className="sm" role="status">
          Saved in the notes. The dossier is being read again with what you wrote.
        </p>
      ) : null}
    </div>
  );
}

// ---------- questions ----------

/** "Answer" (or the quieter "I have the answer") that opens a short form in place. */
export function AnswerControl({
  opportunityId,
  questionId,
  primary,
}: {
  opportunityId: string;
  questionId: string;
  primary: boolean;
}) {
  const [open, setOpen] = useState(false);
  const send = afterAction(answerQuestionAction, () => setOpen(false));

  if (!open) {
    return primary ? (
      <button
        type="button"
        className="btn bs"
        style={{ fontSize: 13 }}
        onClick={() => setOpen(true)}
      >
        Answer
      </button>
    ) : (
      <button type="button" className={LINK_BUTTON} onClick={() => setOpen(true)}>
        I have the answer
      </button>
    );
  }
  return (
    <form action={send} className="flex w-full flex-col gap-2">
      <input type="hidden" name="id" value={opportunityId} />
      <input type="hidden" name="question_id" value={questionId} />
      <label className="flex flex-col gap-1.5">
        <span className="lbl">Your answer</span>
        <textarea
          className="field"
          name="answer"
          rows={3}
          maxLength={2000}
          required
          autoFocus
          placeholder="What you know, and how you know it."
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <SubmitButton className="btn bp" style={{ fontSize: 13 }} pendingLabel="Saving">
          Save
        </SubmitButton>
        <button
          type="button"
          className="btn bg"
          style={{ fontSize: 13 }}
          onClick={() => setOpen(false)}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

// ---------- contact ----------

function legacyCopy(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(area);
  return ok;
}

/** "Copy message". Says "Copied" for two seconds. */
export function CopyButton({ text, label = CONTACT_KIT.copy }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = legacyCopy(text);
    }
    setState(ok ? "copied" : "failed");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  };

  return (
    <button type="button" className="btn bs" onClick={copy}>
      <span aria-live="polite">
        {state === "copied"
          ? "Copied"
          : state === "failed"
            ? "Select the text to copy it"
            : label}
      </span>
    </button>
  );
}
