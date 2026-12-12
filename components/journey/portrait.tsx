"use client";

import { useState } from "react";
import {
  answerPortraitAction,
  approvePortraitAction,
  correctPortraitAction,
} from "@/app/(app)/journey-actions";
import { SubmitButton, afterAction } from "@/components/dossier/form-bits";
import { LocalTime } from "@/components/local-time";
import type { Portrait } from "@/lib/types";
import { JOURNEY } from "@/lib/vocab";
import { AutoRefresh } from "./auto-refresh";

/**
 * "What you want": a paragraph the engine writes from the member's reactions
 * and rewrites as they go. The member says whether it sounds like them, corrects
 * it in a line, and answers the one question it asks.
 */
export function PortraitBlock({
  portrait,
  total,
  writing,
}: {
  portrait: Portrait;
  /** Reactions the member has given so far. */
  total: number;
  /** True while the engine is writing it again. */
  writing: boolean;
}) {
  const [fixing, setFixing] = useState(false);
  const correct = afterAction(correctPortraitAction, () => setFixing(false));
  const has = portrait.text.length > 0;

  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <AutoRefresh active={writing} />
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 className="h3">{JOURNEY.portrait_title}</h2>
          <p className="sm mt-0.5">{JOURNEY.portrait_sub}</p>
        </div>
        {writing ? (
          <span className="pill" style={{ background: "var(--color-brandsoft)", color: "var(--color-brandtx)" }}>
            <i className="h-1.5 w-1.5 animate-pulse rounded-full" style={{ background: "var(--color-brand)" }} />
            {has ? "Being rewritten" : "Being written"}
          </span>
        ) : has ? (
          <span className="sm num">
            From {portrait.reactions} {portrait.reactions === 1 ? "reaction" : "reactions"}
            {portrait.updated_at ? (
              <>
                {" "}
                · <LocalTime iso={portrait.updated_at} mode="relative" />
              </>
            ) : null}
          </span>
        ) : null}
      </div>

      {!has ? (
        <p className="m-0 rounded-lg bg-s2 px-4 py-3 text-[14px] leading-[21px] text-tx2">
          {writing
            ? "The first version is being written from your reactions. It shows up here in a minute."
            : total < 2
              ? "Keep or pass on two opportunities and the first version is written here, from your own reasons."
              : "It is written again after your next reaction."}
        </p>
      ) : (
        <>
          <p className="m-0 max-w-[46em] text-[17px] leading-[27px] break-words">{portrait.text}</p>

          {portrait.signals.length > 0 ? (
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {portrait.signals.map((signal, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <i className="mt-[8px] h-[6px] w-[6px] shrink-0 rounded-full bg-brand" aria-hidden />
                  <span className="min-w-0 text-[14px] leading-[21px] break-words">
                    {signal.pattern}
                    {signal.evidence ? (
                      <span className="block text-[13px] leading-[19px] text-tx3">{signal.evidence}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="flex flex-col gap-3 border-t border-line pt-4">
            {portrait.approved_at ? (
              <p className="m-0 text-[14px] leading-5" style={{ color: "var(--color-ok)" }}>
                You said this sounds like you.
                <span className="num text-tx3">
                  {" "}
                  <LocalTime iso={portrait.approved_at} mode="date" />
                </span>
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              {portrait.approved_at ? null : (
                <form action={approvePortraitAction}>
                  <SubmitButton className="btn bs" pendingLabel="Saving">
                    {JOURNEY.portrait_yes}
                  </SubmitButton>
                </form>
              )}
              <button
                type="button"
                className="btn bg"
                aria-expanded={fixing}
                onClick={() => setFixing((v) => !v)}
              >
                {JOURNEY.portrait_no}
              </button>
            </div>
            {fixing ? (
              <form action={correct} className="flex flex-col gap-2 rounded-lg bg-s2 p-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[14px] leading-5 font-semibold">What is off?</span>
                  <input
                    className="field"
                    name="line"
                    maxLength={400}
                    required
                    autoFocus
                    autoComplete="off"
                    placeholder="One line. It is rewritten with what you say."
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <SubmitButton className="btn bp" pendingLabel="Sending">
                    Send
                  </SubmitButton>
                  <button type="button" className="btn bg" onClick={() => setFixing(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        </>
      )}

      {portrait.question ? (
        <form
          action={answerPortraitAction}
          className="flex flex-col gap-2.5 rounded-xl border border-brand bg-brandsoft p-4"
        >
          <p className="cap" style={{ color: "var(--color-brandtx)" }}>
            One question
          </p>
          <p className="m-0 text-[15.5px] leading-[23px] font-semibold break-words">
            {portrait.question}
          </p>
          <div className="flex flex-wrap gap-2">
            <label className="min-w-0 flex-1 basis-[260px]">
              <span className="sr-only">Your answer</span>
              <input
                className="field"
                name="line"
                maxLength={400}
                required
                autoComplete="off"
                placeholder="One line is enough"
              />
            </label>
            <SubmitButton className="btn bp" pendingLabel="Saving">
              Answer
            </SubmitButton>
          </div>
        </form>
      ) : null}
    </section>
  );
}
