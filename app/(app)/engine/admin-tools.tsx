"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { X } from "lucide-react";
import {
  addOutOfScopeAction,
  clearRehearsalAction,
  previewDailyEmailAction,
  removeOutOfScopeAction,
} from "./actions";
import type { NoteState } from "./state";

const INITIAL: NoteState = {};

function Feedback({ state }: { state: NoteState }) {
  if (state.error) {
    return (
      <p className="sm" role="alert" style={{ color: "#F26D6D" }}>
        {state.error}
      </p>
    );
  }
  return state.note ? (
    <p className="sm" role="status">
      {state.note}
    </p>
  ) : null;
}

function RemoveButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="btn bg sm-btn shrink-0"
      style={{ minHeight: 36 }}
      aria-label={`Remove: ${label}`}
      disabled={pending}
    >
      <X size={14} strokeWidth={1.75} aria-hidden />
      Remove
    </button>
  );
}

/** Kinds of business the engine never brings on its own. The member does not see this list. */
export function OutOfScope({ items }: { items: string[] }) {
  const [state, addAction, adding] = useActionState(addOutOfScopeAction, INITIAL);
  return (
    <div className="flex flex-col gap-3">
      {items.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((item) => (
            <li
              key={item}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-s2 px-3 py-2"
            >
              <span className="min-w-0 flex-1 basis-[240px] text-[14px] leading-5 break-words">
                {item}
              </span>
              <form action={removeOutOfScopeAction}>
                <input type="hidden" name="item" value={item} />
                <RemoveButton label={item} />
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sm">Nothing is out of scope.</p>
      )}
      <form action={addAction} className="flex flex-wrap gap-2">
        <label className="min-w-0 flex-1 basis-[260px]">
          <span className="sr-only">A kind of business to leave out</span>
          <input
            className="field"
            type="text"
            name="item"
            maxLength={200}
            autoComplete="off"
            placeholder="A kind of business, in a few words"
            defaultValue={state.error ? (state.value ?? "") : ""}
            required
          />
        </label>
        <button type="submit" className="btn bs" disabled={adding}>
          {adding ? "Adding" : "Add"}
        </button>
      </form>
      <Feedback state={state} />
    </div>
  );
}

/** Undoes every reaction and stops the clock, after typing CLEAR. */
export function ClearRehearsal({ reactions, started }: { reactions: number; started: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (prev: NoteState, formData: FormData) => {
    const result = await clearRehearsalAction(prev, formData);
    if (result.note) setOpen(false);
    return result;
  }, INITIAL);
  return (
    <div className="flex flex-col gap-3">
      <p className="sm">
        Right now: <b className="num text-tx">{reactions}</b>{" "}
        {reactions === 1 ? "reaction" : "reactions"} saved, and the clock{" "}
        {started ? "is running" : "has not started"}.
      </p>
      {open ? (
        <form action={action} className="flex flex-col gap-2.5 rounded-lg bg-s2 p-3">
          <p className="m-0 text-[14px] leading-5" style={{ color: "#F2F4F7" }}>
            This deletes every reaction and the text of What you want, stops the clock, and puts
            every opportunity back as not reacted to. Dossiers, answers and notes stay. It cannot be
            undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <label className="min-w-0 flex-1 basis-[180px]">
              <span className="sr-only">Type CLEAR to confirm</span>
              <input
                className="field"
                name="confirm"
                autoComplete="off"
                autoCapitalize="characters"
                placeholder="Type CLEAR"
                required
              />
            </label>
            <button
              type="submit"
              className="btn"
              style={{ background: "rgba(242,109,109,.12)", color: "#F26D6D" }}
              disabled={pending}
            >
              {pending ? "Clearing" : "Clear everything"}
            </button>
            <button type="button" className="btn bg" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div>
          <button type="button" className="btn bs" onClick={() => setOpen(true)}>
            Clear the rehearsal
          </button>
        </div>
      )}
      <Feedback state={state} />
    </div>
  );
}

/** Whether email is connected, who gets it, and a preview of today's email for the admin. */
export function EmailStatus({
  connected,
  from,
  recipients,
}: {
  connected: boolean;
  from: string;
  /** Names of the people set to get email who have an address. */
  recipients: string[];
}) {
  const [state, action, pending] = useActionState(previewDailyEmailAction, INITIAL);
  return (
    <div className="flex flex-col gap-3">
      <p className="sm">
        {connected ? (
          <>
            Connected. Emails go out from <b className="text-tx">{from}</b>.
          </>
        ) : (
          <>
            Not connected. Nothing is sent until the email key is set on the host (RESEND_API_KEY).
          </>
        )}{" "}
        {recipients.length > 0
          ? `Set to get them: ${recipients.join(", ")}.`
          : "Nobody is set to get them yet: add the member's email under Access."}
      </p>
      <p className="sm">
        One email a day at 14:00 UTC once the clock runs, and a summary on Sundays.
      </p>
      <form action={action}>
        <button type="submit" className="btn bs" disabled={pending || !connected}>
          {pending ? "Sending" : "Send me today's email"}
        </button>
      </form>
      <Feedback state={state} />
    </div>
  );
}
