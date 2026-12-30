"use client";

import { Check, ChevronDown, CircleX, Heart, Lightbulb, Puzzle } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { reactAction } from "@/app/(app)/actions";
import { SubmitButton } from "@/components/dossier/form-bits";
import type { Interest } from "@/lib/types";
import { INTEREST_LABEL, KEEP_REASONS, NOT_FOR_ME_REASONS, PART_REASONS } from "@/lib/vocab";

export type Verdict = Interest;

const CHOICES = [
  { value: "love", icon: Heart, color: "text-rose-500 fill-current" },
  { value: "interesting", icon: Lightbulb, color: "text-ok" },
  { value: "partial", icon: Puzzle, color: "text-warn" },
  { value: "pass", icon: CircleX, color: "text-bad" },
] as const;

const SAVE_ERROR = {
  invalid: "Check your selection and try again.",
  stale: "This idea has changed. Refresh the page to see its current status.",
  failed: "We couldn’t save your reaction. Your choices are still here. Try again.",
};

const COPY = {
  love: {
    ask: "What would you love to do here?",
    foot: "Save it for a closer look. You can decide later if it belongs among your finalists.",
  },
  interesting: {
    ask: "What makes you curious?",
    foot: "Save this idea to revisit. Curiosity leaves your other options open.",
  },
  partial: {
    ask: "Which part would you take into another business?",
    foot: "Save the parts that fit. You can revisit the whole idea on your list.",
  },
  pass: {
    ask: "What puts you off?",
    foot: "This idea goes to Set aside. You can bring it back later.",
  },
};

function Reasons({
  options, negative = false, selected, onChange,
}: {
  options: readonly string[];
  negative?: boolean;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((reason) => {
        const on = selected.includes(reason);
        return (
          <button
            key={reason}
            type="button"
            className={`chip min-h-11 max-w-full py-1.5 text-left leading-[18px] whitespace-normal hover:border-line3 ${
              on ? negative ? "border-warn bg-warn/10 text-tx" : "border-brand bg-brandsoft text-tx" : ""
            }`}
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter(r => r !== reason) : [...selected, reason])}
          >
            {on ? <Check size={15} className="shrink-0" aria-hidden /> : null}
            {reason}
          </button>
        );
      })}
    </div>
  );
}

/** A disclosure keeps the first tap short, especially on a phone. */
function More({ label, count, children }: { label: string; count: number; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[14px] font-semibold text-tx2 [&::-webkit-details-marker]:hidden">
        <ChevronDown size={16} className="shrink-0 group-open:rotate-180" aria-hidden />
        {label}
        {count > 0 ? <span className="pill bg-brandsoft text-brandtx">{count}</span> : null}
      </summary>
      {children}
    </details>
  );
}

function Feedback({
  id, verdict, onClose, next, error,
}: {
  id: string;
  verdict: Verdict;
  onClose: () => void;
  next?: string;
  error: string;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [concerns, setConcerns] = useState<string[]>([]);
  const [line, setLine] = useState("");
  const pass = verdict === "pass";
  const required = pass || verdict === "partial";
  const ready = !required || picked.length > 0 || line.trim().length > 0;
  const copy = COPY[verdict];
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "nearest",
    });
  }, []);

  return (
    <div ref={panel} className="flex min-w-0 scroll-mt-20 flex-col gap-3 rounded-xl border border-line bg-s1 p-4 text-left">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="verdict" value={verdict} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {picked.map(reason => <input key={reason} type="hidden" name="reason" value={reason} />)}
      {concerns.map(reason => <input key={reason} type="hidden" name="concern" value={reason} />)}
      <fieldset className="min-w-0">
        <legend className="mb-2 text-[15px] leading-[22px] font-semibold">{copy.ask}</legend>
        <Reasons
          options={pass ? NOT_FOR_ME_REASONS : PART_REASONS}
          negative={pass}
          selected={picked}
          onChange={setPicked}
        />
        {pass ? null : (
          <div className="mt-3 divide-y divide-line border-y border-line">
            <More label="Other things I like" count={KEEP_REASONS.filter(r => picked.includes(r)).length}>
              <Reasons options={KEEP_REASONS} selected={picked} onChange={setPicked} />
            </More>
            <More label="What gives me pause" count={concerns.length}>
              <Reasons options={NOT_FOR_ME_REASONS} negative selected={concerns} onChange={setConcerns} />
            </More>
          </div>
        )}
      </fieldset>

      <label className="flex flex-col gap-1.5">
        <span className="cap">In your own words{required && !picked.length ? "" : " (optional)"}</span>
        <textarea
          className="field min-w-0 resize-y"
          name="line"
          rows={2}
          maxLength={400}
          value={line}
          onChange={(event) => setLine(event.target.value)}
          placeholder={pass ? picked.includes("Doesn't excite me")
            ? "Which part of the work would you rather avoid?"
            : "What would need to change?" : "Which part would you enjoy doing each week?"}
        />
      </label>
      <p className="sm">{copy.foot}</p>
      {error ? <p className="m-0 text-[14px] text-bad" role="alert">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton className={pass ? "btn bs" : "btn bp"} disabled={!ready} pendingLabel="Saving">
          {pass ? "Set aside" : "Save reaction"}
        </SubmitButton>
        <button type="button" className="btn bg" onClick={onClose}>Cancel</button>
        {!ready ? <span className="sm">{pass ? "Choose a reason or write a line." : "Choose a part you like or write a line."}</span> : null}
      </div>
    </div>
  );
}

/** The first tap opens a draft. Only submitting saves a reaction. */
export function ReactionForm({
  id, verdict, onChange, dossier = false,
}: {
  id: string;
  verdict: Verdict | null;
  onChange: (next: Verdict | null) => void;
  dossier?: boolean;
}) {
  const panelId = useId();
  const [error, setError] = useState("");
  const change = (next: Verdict | null) => {
    setError("");
    onChange(next);
  };
  const [, save, pending] = useActionState(async (_: null, data: FormData) => {
    const result = await reactAction(data);
    if (result === "saved") change(null);
    else setError(SAVE_ERROR[result]);
    return null;
  }, null);
  return (
    <form className="@container w-full min-w-0" action={save}>
      <fieldset disabled={pending} className="min-w-0">
        <legend className="sr-only">How do you feel about this idea?</legend>
        <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
          {CHOICES.map(({ value, icon: Icon, color }) => {
            const active = verdict === value;
            return (
              <button
                key={value}
                type="button"
                className={`btn min-h-12 min-w-0 px-2 py-2 text-[14px] leading-[18px] whitespace-normal transition-colors ${
                  active ? "border-brand bg-brandsoft text-tx ring-1 ring-brand" : "bs"
                }`}
                aria-expanded={active}
                aria-controls={panelId}
                onClick={() => change(active ? null : value)}
              >
                <Icon size={18} className={`shrink-0 ${color}`} aria-hidden />
                {INTEREST_LABEL[value]}
              </button>
            );
          })}
        </div>
        <div id={panelId} className="mt-3 empty:hidden">
          {verdict ? (
            <Feedback
              key={verdict === "pass" ? "pass" : "save"}
              id={id}
              verdict={verdict}
              error={pending ? "" : error}
              onClose={() => change(null)}
              next={dossier ? verdict === "pass" ? "/opportunities" : `/opportunities/${id}` : undefined}
            />
          ) : null}
        </div>
      </fieldset>
    </form>
  );
}
