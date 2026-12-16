"use client";

import { useState } from "react";
import { finishCheckAction, setVerdictAction } from "@/app/(app)/actions";
import type { CheckKey, Verdict } from "@/lib/types";
import { CHECK_RESULT_TAG, VERDICT_LABEL } from "@/lib/vocab";
import { SubmitButton, afterAction } from "./controls";
import { LINK_BUTTON } from "./shared";

const VERDICT_ORDER: Verdict[] = ["yes", "not_yet", "no", "not_checked"];

const CHOICE =
  "inline-flex min-h-[44px] items-center justify-center rounded-lg border px-3 text-[13px] font-semibold";
const CHOICE_OFF = `${CHOICE} border-line2 bg-transparent text-tx2 hover:bg-s2 hover:text-tx`;
const CHOICE_ON = `${CHOICE} border-brand bg-brandsoft text-tx`;

/** Sets the verdict of one question of the commercial check, with what backs it. */
export function VerdictEditor({
  id,
  checkKey,
  name,
  verdict,
  note,
}: {
  id: string;
  checkKey: CheckKey;
  /** The question's name from CHECK_QUESTIONS, such as "Economics", for screen readers. */
  name: string;
  verdict: Verdict;
  note: string;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Verdict>(verdict);
  const send = afterAction(setVerdictAction, () => setOpen(false));

  if (!open) {
    return (
      <button
        type="button"
        className={LINK_BUTTON}
        aria-label={`${verdict === "not_checked" ? "Set the answer" : "Change the answer"}: ${name}`}
        onClick={() => {
          setChoice(verdict);
          setOpen(true);
        }}
      >
        {verdict === "not_checked" ? "Set the answer" : "Change"}
      </button>
    );
  }

  return (
    <form action={send} className="flex flex-col gap-2 rounded-lg bg-s2 p-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="key" value={checkKey} />
      <input type="hidden" name="verdict" value={choice} />
      <div role="group" aria-label={`Answer: ${name}`} className="flex flex-wrap gap-2">
        {VERDICT_ORDER.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={choice === v}
            className={choice === v ? CHOICE_ON : CHOICE_OFF}
            onClick={() => setChoice(v)}
          >
            {VERDICT_LABEL[v]}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="lbl">What backs it</span>
        <input
          className="field"
          name="note"
          maxLength={600}
          defaultValue={note}
          placeholder="One line. Optional."
          autoComplete="off"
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

/** Closes a check where not every answer is "Yes": worth another one, or dropped. */
export function CloseCheck({ id, canDrop }: { id: string; canDrop: boolean }) {
  const [open, setOpen] = useState(false);
  const [tag, setTag] = useState<"worth_another_check" | "dropped">("worth_another_check");
  const send = afterAction(finishCheckAction, () => setOpen(false));

  if (!open) {
    return (
      <div>
        <button
          type="button"
          className="btn bs"
          style={{ fontSize: 13 }}
          onClick={() => setOpen(true)}
        >
          Close this check
        </button>
      </div>
    );
  }

  return (
    <form action={send} className="flex flex-col gap-3 rounded-lg border border-line2 bg-s2 p-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="tag" value={tag} />
      <p className="m-0 text-[14px] leading-5 font-semibold">
        {canDrop ? "How did this check end?" : CHECK_RESULT_TAG.worth_another_check}
      </p>
      {canDrop ? (
        <div role="group" aria-label="Result of the check" className="flex flex-wrap gap-2">
          {(["worth_another_check", "dropped"] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tag === t}
              className={tag === t ? CHOICE_ON : CHOICE_OFF}
              onClick={() => setTag(t)}
            >
              {CHECK_RESULT_TAG[t]}
            </button>
          ))}
        </div>
      ) : null}
      <label className="flex flex-col gap-1.5">
        <span className="lbl">The reason, in one sentence</span>
        <input
          className="field"
          name="line"
          maxLength={400}
          required
          autoComplete="off"
          placeholder={
            tag === "dropped"
              ? "The math does not reach your yearly goal."
              : "You can take part. Not shown yet that it can reach your goal."
          }
        />
      </label>
      <p className="sm">
        {tag === "dropped"
          ? "Dropped sets it aside with this reason. You can bring it back later."
          : "It stays a finalist. You can start another check when you have more to test."}
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton className="btn bp" style={{ fontSize: 13 }} pendingLabel="Closing">
          Close the check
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
