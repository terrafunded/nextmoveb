"use client";

import { useState, useTransition } from "react";
import { addSuggestedRuleAction, dismissSuggestionAction } from "./actions";
import type { SaveState, Suggestion } from "./state";

/**
 * "What your answers suggest": when the same reason sets aside several
 * opportunities, the member can turn it into a deal-breaker or say "Not now".
 * The buttons are plain buttons, so they never submit the profile form around them.
 */
export function Suggestions({ suggestions }: { suggestions: Suggestion[] }) {
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (key: string, action: () => Promise<SaveState>) => {
    setBusy(key);
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) setError(result.error);
      } catch {
        setError("It could not be saved. Try again in a moment.");
      }
      setBusy(null);
    });
  };

  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <div>
        <h2 className="h3">What your answers suggest</h2>
        <p className="sm mt-0.5">From the reasons you give when you set something aside.</p>
      </div>

      {error ? (
        <p
          className="m-0 rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-[13px] leading-[18px] text-bad"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {suggestions.length === 0 ? (
        <p className="sm">
          Nothing yet. When you set aside two opportunities for the same reason, a rule is suggested
          here.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {suggestions.map((s) => {
            const adding = pending && busy === `${s.reason}:add`;
            const skipping = pending && busy === `${s.reason}:skip`;
            return (
              <li key={s.reason} className="flex flex-col gap-3 rounded-lg bg-s2 p-4">
                <p className="m-0 text-[14px] leading-5 break-words">
                  You set aside <span className="num">{s.count}</span> opportunities for the same
                  reason: <b className="font-semibold">{s.reason}</b>.
                </p>
                <div>
                  <p className="lbl">Make it a rule?</p>
                  <p className="m-0 mt-1 text-[15px] leading-[22px] font-semibold break-words">
                    {s.rule}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn bp"
                    disabled={pending}
                    onClick={() => run(`${s.reason}:add`, () => addSuggestedRuleAction(s.reason))}
                  >
                    {adding ? "Adding" : "Add as a deal-breaker"}
                  </button>
                  <button
                    type="button"
                    className="btn bs"
                    disabled={pending}
                    onClick={() =>
                      run(`${s.reason}:skip`, () => dismissSuggestionAction(s.reason))
                    }
                  >
                    {skipping ? "Saving" : "Not now"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
