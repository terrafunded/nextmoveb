"use client";

import { Check, ChevronDown, PencilLine } from "lucide-react";
import { useId, useState } from "react";
import {
  answerPortraitAction,
  approvePortraitAction,
  correctPortraitAction,
} from "@/app/(app)/journey-actions";
import { SubmitButton } from "@/components/dossier/form-bits";
import { LocalTime } from "@/components/local-time";
import type { Portrait } from "@/lib/types";
import { JOURNEY } from "@/lib/vocab";
import { AutoRefresh } from "./auto-refresh";

/** Keep the interpretation and its correction in sight, with supporting evidence on demand. */
export function PortraitBlock({
  portrait,
  total,
  writing,
  openQuestion = false,
}: {
  portrait: Portrait;
  total: number;
  writing: boolean;
  openQuestion?: boolean;
}) {
  const title = useId();
  const [fixing, setFixing] = useState(false);
  const [line, setLine] = useState("");
  const paragraphs = portrait.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const has = paragraphs.length > 0;

  async function correct(data: FormData) {
    if (!line.trim()) return;
    await correctPortraitAction(data);
    setLine("");
    setFixing(false);
  }

  return (
    <section className="card flex min-w-0 flex-col gap-3 p-4 md:px-6 md:py-5" aria-labelledby={title}>
      <AutoRefresh active={writing} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id={title} className="h3">{JOURNEY.portrait_title}</h2>
        {writing ? (
          <span role="status" className="pill bg-brandsoft text-brandtx">
            <i className="h-1.5 w-1.5 rounded-full bg-brand motion-safe:animate-pulse" aria-hidden />
            {has ? "Updating your summary" : "Writing your summary"}
          </span>
        ) : has ? (
          <span className="sm num">
            {portrait.reactions} {portrait.reactions === 1 ? "reaction" : "reactions"}
            {portrait.updated_at ? (
              <>
                {" "}· <LocalTime iso={portrait.updated_at} mode="relative" />
              </>
            ) : null}
          </span>
        ) : null}
      </div>

      {!has ? (
        <p className="sm">
          {writing
            ? "Your first summary will appear here shortly."
            : total < 2
              ? "React to two opportunities to see what your choices say about the work you enjoy."
              : "Your next reaction will help shape this summary."}
        </p>
      ) : (
        <>
          <div className="flex max-w-[75ch] flex-col gap-2 text-[15px] leading-[23px] md:text-[16px] md:leading-6">
            {paragraphs.map((paragraph, i) => (
              <p key={i} className="m-0 break-words">{paragraph}</p>
            ))}
          </div>

          {fixing ? (
            <form action={correct} className="flex flex-col gap-2 rounded-lg bg-s2 p-3">
              <input type="hidden" name="updated_at" value={portrait.updated_at ?? ""} />
              <label className="flex flex-col gap-1.5">
                <span className="text-[14px] font-semibold">What should we change?</span>
                <textarea
                  className="field text-base"
                  name="line"
                  value={line}
                  onChange={(event) => setLine(event.target.value)}
                  maxLength={400}
                  rows={2}
                  required
                  autoFocus
                  placeholder="What did we miss or misunderstand?"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <SubmitButton className="btn bp" pendingLabel="Saving" disabled={!line.trim()}>
                  Save correction
                </SubmitButton>
                <button type="button" className="btn bg" onClick={() => { setFixing(false); setLine(""); }}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {portrait.approved_at ? (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-ok">
                  <Check size={16} aria-hidden />
                  Confirmed <LocalTime iso={portrait.approved_at} mode="date" />
                </span>
              ) : !writing ? (
                <form action={approvePortraitAction}>
                  <input type="hidden" name="updated_at" value={portrait.updated_at ?? ""} />
                  <SubmitButton className="btn bs px-3 text-sm" pendingLabel="Saving">
                    <Check size={16} aria-hidden />
                    {JOURNEY.portrait_yes}
                  </SubmitButton>
                </form>
              ) : null}
              <button
                type="button"
                className="btn bg px-2 text-sm text-brandtx"
                onClick={() => setFixing(true)}
              >
                <PencilLine size={15} aria-hidden />
                {JOURNEY.portrait_no}
              </button>
            </div>
          )}

          {portrait.signals.length > 0 ? (
            <details className="group border-t border-line">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-tx2 [&::-webkit-details-marker]:hidden">
                <ChevronDown size={16} className="group-open:rotate-180" aria-hidden />
                How we got here
              </summary>
              <p className="sm mb-3">{JOURNEY.portrait_sub}</p>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {portrait.signals.map((signal, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <i className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                    <span className="min-w-0 text-sm break-words">
                      {signal.pattern}
                      {signal.evidence ? <span className="sm block">{signal.evidence}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}

      {portrait.question ? (
        <details
          key={portrait.question}
          id="question"
          open={openQuestion}
          className="group scroll-mt-20 rounded-lg bg-brandsoft px-3"
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-brandtx [&::-webkit-details-marker]:hidden">
            <ChevronDown size={16} className="group-open:rotate-180" aria-hidden />
            One question for you
          </summary>
          <form action={answerPortraitAction} className="flex flex-wrap items-end gap-2 pb-3">
            <input type="hidden" name="question" value={portrait.question} />
            <label className="flex min-w-0 flex-1 basis-[260px] flex-col gap-2 break-words">
              {portrait.question}
              <input
                className="field text-base"
                name="line"
                maxLength={400}
                required
                pattern=".*\S.*"
                autoComplete="off"
                placeholder="One line is enough"
              />
            </label>
            <SubmitButton className="btn bp" pendingLabel="Saving">
              Answer
            </SubmitButton>
          </form>
        </details>
      ) : null}
    </section>
  );
}
