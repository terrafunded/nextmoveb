"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { X } from "lucide-react";
import { addBlockedDomainAction, ownLeadAction, removeBlockedDomainAction } from "./actions";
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
  if (state.note) {
    return (
      <p className="sm" role="status">
        {state.note}
      </p>
    );
  }
  return null;
}

function RemoveChip({ domain }: { domain: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="chip max-w-full"
      style={{ background: "var(--color-s2)", color: "var(--color-tx)", minHeight: 44 }}
      aria-label={`Stop blocking ${domain}`}
      disabled={pending}
    >
      <span className="truncate">{domain}</span>
      <X size={14} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

/** Sites the engine never searches. */
export function BlockedSources({ domains }: { domains: string[] }) {
  const [state, addAction, adding] = useActionState(addBlockedDomainAction, INITIAL);
  return (
    <div className="flex flex-col gap-3">
      {domains.length > 0 ? (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {domains.map((domain) => (
            <li key={domain} className="max-w-full">
              <form action={removeBlockedDomainAction}>
                <input type="hidden" name="domain" value={domain} />
                <RemoveChip domain={domain} />
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sm">No site is blocked yet.</p>
      )}
      <form action={addAction} className="flex flex-wrap gap-2">
        <label className="min-w-0 flex-1 basis-[220px]">
          <span className="sr-only">Site to block</span>
          <input
            className="field"
            type="text"
            name="domain"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="example.com"
            defaultValue={state.error ? (state.value ?? "") : ""}
            required
          />
        </label>
        <button type="submit" className="btn bs" disabled={adding}>
          {adding ? "Blocking" : "Block"}
        </button>
      </form>
      {state.note && !domains.some((domain) => state.note?.startsWith(domain)) ? null : (
        <Feedback state={state} />
      )}
    </div>
  );
}

/** A lead the member heard about. It gets the same six questions as everything else. */
export function OwnLeadForm() {
  const [state, action, pending] = useActionState(ownLeadAction, INITIAL);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-wrap gap-2">
        <label className="min-w-0 flex-1 basis-[220px]">
          <span className="sr-only">Link or description</span>
          <input
            className="field"
            type="text"
            name="lead"
            autoComplete="off"
            maxLength={1000}
            placeholder="Paste a link or describe the business"
            defaultValue={state.error ? (state.value ?? "") : ""}
            required
          />
        </label>
        <button type="submit" className="btn bs" disabled={pending}>
          {pending ? "Queuing" : "Research tonight"}
        </button>
      </form>
      <Feedback state={state} />
    </div>
  );
}
