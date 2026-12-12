"use client";

import { useState } from "react";
import { noteOnAction } from "@/app/(app)/actions";
import { chooseAction } from "@/app/(app)/journey-actions";
import { SubmitButton, afterAction } from "@/components/dossier/form-bits";
import { JOURNEY } from "@/lib/vocab";

/** "This is the one": asks once, with room for a line on why. */
export function ChooseControl({
  id,
  className = "btn bp",
}: {
  id: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {JOURNEY.choose}
      </button>
    );
  }
  return (
    <form
      action={chooseAction}
      className="flex w-full flex-col gap-2.5 rounded-xl border border-brand bg-brandsoft p-4"
    >
      <input type="hidden" name="id" value={id} />
      <p className="m-0 text-[15px] leading-[22px] font-semibold">Pick this one?</p>
      <p className="sm">
        The other finalists are set aside. They come back if you change your mind. The engine
        writes your first weeks for this one.
      </p>
      <label className="flex flex-col gap-1.5">
        <span className="cap">Why this one (optional)</span>
        <input className="field" name="line" maxLength={400} autoComplete="off" />
      </label>
      <div className="flex flex-wrap gap-2">
        <SubmitButton className="btn bp" pendingLabel="Saving">
          {JOURNEY.choose}
        </SubmitButton>
        <button type="button" className="btn bg" onClick={() => setOpen(false)}>
          Not yet
        </button>
      </div>
    </form>
  );
}

/** One line on what the member thinks of a finalist today. */
export function NoteControl({ id }: { id: string }) {
  const [value, setValue] = useState("");
  const send = afterAction(noteOnAction, () => setValue(""));
  return (
    <form action={send} className="flex flex-wrap gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="min-w-0 flex-1 basis-[240px]">
        <span className="sr-only">What you think of it today</span>
        <input
          className="field"
          name="line"
          maxLength={400}
          required
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="What do you think of it today? One line."
        />
      </label>
      <SubmitButton className="btn bs" pendingLabel="Saving">
        Save
      </SubmitButton>
    </form>
  );
}
