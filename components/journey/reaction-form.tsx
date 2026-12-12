"use client";

import { useEffect, useRef, useState } from "react";
import { reactAction } from "@/app/(app)/actions";
import { SubmitButton, afterAction } from "@/components/dossier/form-bits";
import { KEEP_REASONS, NOT_FOR_ME_REASONS } from "@/lib/vocab";

export type Verdict = "keep" | "pass";

const COPY: Record<
  Verdict,
  { ask: string; line: string; submit: string; pending: string; foot: string }
> = {
  keep: {
    ask: "What pulls you to it?",
    line: "In your words (optional)",
    submit: "Keep it",
    pending: "Keeping it",
    foot: "It goes to your list. Your reasons shape what the engine looks for next.",
  },
  pass: {
    ask: "What puts you off?",
    line: "In your words (optional)",
    submit: "Pass on it",
    pending: "Setting it aside",
    foot: "The reason stays with it. You can bring it back later.",
  },
};

/**
 * Why the member keeps an opportunity or passes on it: reasons to tap, more than
 * one allowed, and a line of their own. A pass needs at least one of the two.
 */
export function ReactionForm({
  id,
  verdict,
  onClose,
  next,
}: {
  id: string;
  verdict: Verdict;
  onClose: () => void;
  /** Where to go after it is saved. Stays on the page when empty. */
  next?: string;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [line, setLine] = useState("");
  const copy = COPY[verdict];
  const reasons: readonly string[] = verdict === "keep" ? KEEP_REASONS : NOT_FOR_ME_REASONS;
  const send = afterAction(reactAction, onClose);
  const toggle = (reason: string) =>
    setPicked((current) =>
      current.includes(reason) ? current.filter((r) => r !== reason) : [...current, reason],
    );
  const ready = verdict === "keep" || picked.length > 0 || line.trim().length > 0;

  // The reasons open under the buttons, which are often at the foot of the screen.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  return (
    <form
      ref={form}
      action={send}
      className="flex w-full flex-col gap-3 rounded-xl border border-line2 bg-s2 p-4 text-left"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="verdict" value={verdict} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {picked.map((reason) => (
        <input key={reason} type="hidden" name="reason" value={reason} />
      ))}

      <p className="m-0 text-[15px] leading-[22px] font-semibold">{copy.ask}</p>
      <div className="flex flex-wrap gap-2">
        {reasons.map((reason) => {
          const on = picked.includes(reason);
          return (
            <button
              key={reason}
              type="button"
              className="chip"
              aria-pressed={on}
              onClick={() => toggle(reason)}
              style={{
                minHeight: 40,
                whiteSpace: "normal",
                textAlign: "left",
                ...(on
                  ? verdict === "keep"
                    ? { background: "var(--color-brandsoft)", borderColor: "var(--color-brand)", color: "var(--color-tx)" }
                    : { background: "color-mix(in srgb, var(--color-warn) 12%, transparent)", borderColor: "var(--color-warn)", color: "var(--color-tx)" }
                  : {}),
              }}
            >
              {reason}
            </button>
          );
        })}
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="cap">{copy.line}</span>
        <input
          className="field"
          name="line"
          maxLength={400}
          value={line}
          onChange={(event) => setLine(event.target.value)}
          placeholder={
            verdict === "keep"
              ? "What you like about it, in a line"
              : "What would have to be different, in a line"
          }
          autoComplete="off"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton
          className={verdict === "keep" ? "btn bp" : "btn bs"}
          disabled={!ready}
          pendingLabel={copy.pending}
        >
          {copy.submit}
        </SubmitButton>
        <button type="button" className="btn bg" onClick={onClose}>
          Cancel
        </button>
        {!ready ? <span className="sm">Tap a reason or write a line.</span> : null}
      </div>
      <p className="sm">{copy.foot}</p>
    </form>
  );
}
