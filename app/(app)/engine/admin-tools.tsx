"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { X } from "lucide-react";
import {
  addOutOfScopeAction,
  clearRehearsalAction,
  makeMissingCoversAction,
  newCoverAction,
  previewDailyEmailAction,
  setPicturePersonAction,
  removeOutOfScopeAction,
} from "./actions";
import type { NoteState } from "./state";

const INITIAL: NoteState = {};

function Feedback({ state }: { state: NoteState }) {
  if (state.error) {
    return (
      <p className="sm" role="alert" style={{ color: "var(--color-bad)" }}>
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
          <p className="m-0 text-[14px] leading-5" style={{ color: "var(--color-tx)" }}>
            This deletes every reaction and the profile summary, stops the clock, and puts
            every opportunity back as not reacted to. Dossiers, answers, notes and experiments stay. It cannot be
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
              style={{ background: "color-mix(in srgb, var(--color-bad) 12%, transparent)", color: "var(--color-bad)" }}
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

// ---------- pictures ----------

export type PictureRow = { id: string; name: string; image: string | null; making: boolean };

function PictureButton({ has, making }: { has: boolean; making: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn bs sm-btn" disabled={pending || making}>
      {making || pending ? "Being made" : has ? "Make another" : "Make it"}
    </button>
  );
}

function Picture({ row }: { row: PictureRow }) {
  const [state, action] = useActionState(newCoverAction, INITIAL);
  return (
    <li className="flex min-w-0 flex-col gap-2">
      <span
        className="relative block aspect-[7/4] overflow-hidden rounded-lg bg-s3"
        aria-hidden={row.image ? undefined : true}
      >
        {row.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={row.image}
            alt={`The picture of ${row.name}`}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <span className="sm absolute inset-0 grid place-items-center">No picture yet</span>
        )}
      </span>
      <span className="text-[14px] leading-5 font-semibold break-words">{row.name}</span>
      <form action={action} className="flex flex-col gap-1.5">
        <input type="hidden" name="id" value={row.id} />
        <div>
          <PictureButton has={Boolean(row.image)} making={row.making} />
        </div>
        <Feedback state={state} />
      </form>
    </li>
  );
}

function MissingButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn bp sm-btn" disabled={pending}>
      {pending ? "Starting" : "Make the missing ones"}
    </button>
  );
}

function SavePerson() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn bs" disabled={pending}>
      {pending ? "Saving" : "Save"}
    </button>
  );
}

/** Who is in the pictures, so the member can see themselves in them. */
function PicturePerson({ person }: { person: string }) {
  const [state, action] = useActionState(setPicturePersonAction, { value: person } as NoteState);
  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] leading-5 font-semibold">The person in the pictures</span>
        <span className="sm">
          A few words, so the member can see themselves in them. They are always shown from behind or
          at a distance. For example: a man in his fifties with short gray hair.
        </span>
        <span className="flex flex-wrap gap-2">
          <input
            className="field"
            style={{ flex: "1 1 280px" }}
            name="person"
            maxLength={160}
            autoComplete="off"
            defaultValue={state.value ?? person}
            placeholder="Left empty, it is just a person"
          />
          <SavePerson />
        </span>
      </label>
      <Feedback state={state} />
    </form>
  );
}

/** The photograph of each opportunity on screen, with a way to ask for another. */
export function Pictures({
  rows,
  connected,
  person,
}: {
  rows: PictureRow[];
  connected: boolean;
  person: string;
}) {
  const [state, action] = useActionState(makeMissingCoversAction, INITIAL);
  const missing = rows.filter((row) => !row.image && !row.making).length;
  return (
    <div className="flex flex-col gap-4">
      <p className="sm">
        {connected
          ? "Connected. Each opportunity gets its picture a few minutes after its dossier."
          : "Not connected. Add OPENAI_API_KEY on the host and deploy again. Until then the cards show a colored ground."}
      </p>
      {rows.length === 0 ? (
        <p className="sm">No opportunities on screen yet.</p>
      ) : (
        <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-5 p-0 md:grid-cols-3 xl:grid-cols-4">
          {rows.map((row) => (
            <Picture key={row.id} row={row} />
          ))}
        </ul>
      )}
      {missing > 0 ? (
        <form action={action} className="flex flex-wrap items-center gap-3">
          <MissingButton />
          <Feedback state={state} />
        </form>
      ) : (
        <Feedback state={state} />
      )}
      <div className="border-t border-line pt-4">
        <PicturePerson person={person} />
      </div>
    </div>
  );
}
