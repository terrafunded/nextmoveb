"use client";

import { useState } from "react";
import { deleteNoteAction, editNoteAction, pinNoteAction } from "@/app/(app)/actions";
import { LocalTime } from "@/components/local-time";
import { SubmitButton, afterAction } from "./controls";
import { LINK_BUTTON } from "./shared";

export type NoteView = {
  id: string;
  kind: "note" | "knowledge";
  body: string;
  pinned: boolean;
  created_at: string;
};

/** One note, with Edit, Pin and Delete. Delete asks once, in place. */
export function NoteItem({ opportunityId, note }: { opportunityId: string; note: NoteView }) {
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const back = () => setMode("view");
  const saveEdit = afterAction(editNoteAction, back);
  const remove = afterAction(deleteNoteAction, back);

  return (
    <li className="flex flex-col gap-1.5 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="sm num">
          <LocalTime iso={note.created_at} mode="date" />
        </span>
        {note.kind === "knowledge" ? (
          <span className="ev" style={{ background: "var(--color-brandsoft)", color: "var(--color-brandtx)" }}>
            What you know
          </span>
        ) : null}
        {note.pinned ? (
          <span className="ev" style={{ background: "var(--color-s3)", color: "var(--color-tx)" }}>
            Pinned
          </span>
        ) : null}
      </div>

      {mode === "edit" ? (
        <form action={saveEdit} className="flex flex-col gap-2">
          <input type="hidden" name="id" value={opportunityId} />
          <input type="hidden" name="note_id" value={note.id} />
          <textarea
            className="field"
            name="body"
            rows={3}
            maxLength={4000}
            required
            autoFocus
            defaultValue={note.body}
            aria-label="Note"
          />
          <div className="flex flex-wrap gap-2">
            <SubmitButton className="btn bp" style={{ fontSize: 13 }} pendingLabel="Saving">
              Save
            </SubmitButton>
            <button type="button" className="btn bg" style={{ fontSize: 13 }} onClick={back}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <p className="m-0 text-[14px] leading-5 break-words whitespace-pre-wrap">{note.body}</p>
      )}

      {mode === "view" ? (
        <div className="flex flex-wrap items-center gap-x-4">
          <button type="button" className={LINK_BUTTON} onClick={() => setMode("edit")}>
            Edit
          </button>
          <form action={pinNoteAction}>
            <input type="hidden" name="id" value={opportunityId} />
            <input type="hidden" name="note_id" value={note.id} />
            <input type="hidden" name="pinned" value={note.pinned ? "false" : "true"} />
            <SubmitButton className={LINK_BUTTON}>{note.pinned ? "Unpin" : "Pin"}</SubmitButton>
          </form>
          <button
            type="button"
            className={`${LINK_BUTTON} text-tx2 hover:text-tx`}
            onClick={() => setMode("delete")}
          >
            Delete
          </button>
        </div>
      ) : null}

      {mode === "delete" ? (
        <form action={remove} className="flex flex-wrap items-center gap-2 rounded-lg bg-s2 p-3">
          <input type="hidden" name="id" value={opportunityId} />
          <input type="hidden" name="note_id" value={note.id} />
          <span className="min-w-0 flex-1 text-[14px] leading-5">Delete this note?</span>
          <SubmitButton
            className="btn bs"
            style={{ fontSize: 13, color: "var(--color-bad)" }}
            pendingLabel="Deleting"
          >
            Delete
          </SubmitButton>
          <button type="button" className="btn bg" style={{ fontSize: 13 }} onClick={back}>
            Keep it
          </button>
        </form>
      ) : null}
    </li>
  );
}
