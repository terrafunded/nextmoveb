"use client";

import { useState } from "react";
import { startJourneyAction } from "@/app/(app)/journey-actions";
import { SubmitButton } from "@/components/dossier/form-bits";
import { JOURNEY_DAYS } from "@/lib/journey";
import { ACTION_EXAMPLES, JOURNEY } from "@/lib/vocab";

/**
 * Starts the clock. Before it does, the member says what "taking action" will
 * mean on the last day, so the 90 days end on something that can be checked.
 */
export function StartPanel({ action }: { action: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(action);

  if (!open) {
    return (
      <button type="button" className="btn bp" onClick={() => setOpen(true)}>
        {JOURNEY.start}
      </button>
    );
  }
  return (
    <form
      action={startJourneyAction}
      className="flex w-full flex-col gap-3 rounded-xl border border-line2 bg-s2 p-4 @2xl:max-w-[560px]"
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[15px] leading-[22px] font-semibold">
          By day {JOURNEY_DAYS}, taking action means:
        </span>
        <input
          className="field"
          name="action"
          maxLength={300}
          required
          autoFocus
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Something that can be checked, in your own words"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {ACTION_EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            className="chip"
            style={{ minHeight: 36, whiteSpace: "normal", textAlign: "left" }}
            onClick={() => setValue(example)}
          >
            {example}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton className="btn bp" pendingLabel="Starting">
          {JOURNEY.start}
        </SubmitButton>
        <button type="button" className="btn bg" onClick={() => setOpen(false)}>
          Not yet
        </button>
      </div>
      <p className="sm">The clock starts when you press it. You can reword this later.</p>
    </form>
  );
}
