"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Pill } from "@/components/ui";
import { Switch } from "../profile/switch";
import {
  addPersonAction,
  newLinkAction,
  removeMemberAction,
  setMemberEmailAction,
  setMemberEmailsAction,
} from "./actions";
import type { LinkState, MemberRow, NoteState } from "./state";

const NO_LINK: LinkState = {};
const NO_NOTE: NoteState = {};

/** A link that was just created. Shown once: it lives only in this component's state. */
function FreshLink({ state }: { state: LinkState }) {
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const copied = Boolean(state.url) && copiedUrl === state.url;

  if (state.error) {
    return (
      <p className="sm" role="alert" style={{ color: "var(--color-bad)" }}>
        {state.error}
      </p>
    );
  }
  if (!state.url) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(state.url ?? "");
      setCopiedUrl(state.url ?? null);
    } catch {
      // No clipboard access: select the text so it can be copied by hand.
      field.current?.focus();
      field.current?.select();
    }
  };

  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-brand bg-brandsoft p-3"
      role="status"
    >
      <p className="m-0 text-[14px] leading-5 font-semibold">Link for {state.who}</p>
      <div className="flex flex-wrap gap-2">
        <input
          ref={field}
          className="field num min-w-0 flex-1 basis-[220px]"
          style={{ fontSize: 13 }}
          type="text"
          readOnly
          aria-label={`Access link for ${state.who}`}
          value={state.url}
          onFocus={(event) => event.target.select()}
        />
        <button type="button" className="btn bs" onClick={copy}>
          {copied ? (
            <Check size={16} strokeWidth={1.75} aria-hidden />
          ) : (
            <Copy size={16} strokeWidth={1.75} aria-hidden />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="sm">Send it to them yourself. It works for 14 days and is shown only now.</p>
    </div>
  );
}

function EmailSwitch({ member }: { member: MemberRow }) {
  const [state, action, pending] = useActionState(setMemberEmailsAction, NO_NOTE);
  const hasAddress = member.email.includes("@");
  const labelId = `gets-email-${member.id}`;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span id={labelId} className="sm">
        {pending ? "Saving" : hasAddress ? "Gets email" : "Email address needed"}
      </span>
      <Switch
        labelledBy={labelId}
        checked={hasAddress && member.receives_email}
        disabled={pending || !hasAddress}
        onChange={(next) => {
          const formData = new FormData();
          formData.set("member_id", member.id);
          formData.set("email", member.email);
          formData.set("receives", String(next));
          startTransition(() => action(formData));
        }}
      />
      {state.error ? <span className="sm text-bad" role="alert">{state.error}</span> : null}
    </span>
  );
}

/** The address a member gets email at. Someone who signs in with a user name may have none yet. */
function EmailField({ member }: { member: MemberRow }) {
  const [state, action, pending] = useActionState(setMemberEmailAction, NO_NOTE);
  const [editing, setEditing] = useState(false);
  const adding = !member.email.includes("@");
  if (!adding && !editing) {
    return (
      <p className="sm flex flex-wrap items-center gap-x-3 gap-y-1 break-all">
        {member.email}
        <button
          type="button"
          className="border-0 bg-transparent p-0 text-[13px] font-semibold text-brandtx"
          onClick={() => setEditing(true)}
        >
          Change
        </button>
        {state.note ? <span role="status">{state.note}</span> : null}
      </p>
    );
  }
  return (
    <form action={action} className="mt-1 flex flex-wrap items-center gap-2">
      <input type="hidden" name="member_id" value={member.id} />
      {adding ? <input type="hidden" name="enable" value="true" /> : null}
      <label className="min-w-0 flex-1 basis-[200px]">
        <span className="sr-only">Email of {member.name || "this person"}</span>
        <input
          className="field"
          style={{ minHeight: 40, fontSize: 14 }}
          type="email"
          name="email"
          autoComplete="off"
          autoCapitalize="none"
          maxLength={200}
          placeholder="Email address"
          defaultValue={state.error ? (state.value ?? "") : member.email}
          required
        />
      </label>
      <button type="submit" className="btn bs sm-btn" style={{ minHeight: 40 }} disabled={pending}>
        {pending ? "Saving" : adding ? "Save and enable email" : "Save email"}
      </button>
      {state.error ? (
        <span className="sm" role="alert" style={{ color: "var(--color-bad)" }}>
          {state.error}
        </span>
      ) : null}
    </form>
  );
}

/** Who can enter, their links, and who gets email. Admins only. */
export function Access({ members, selfId }: { members: MemberRow[]; selfId: string }) {
  const [linkState, linkAction, linking] = useActionState(newLinkAction, NO_LINK);
  const [addState, addAction, adding] = useActionState(addPersonAction, NO_LINK);
  const [removeState, removeAction, removing] = useActionState(removeMemberAction, NO_NOTE);
  const [confirming, setConfirming] = useState<string | null>(null);
  // After an error the form keeps what was typed; after a success it starts empty.
  const typed = addState.error ? addState.values : undefined;

  return (
    <div className="flex flex-col gap-4">
      <ul className="m-0 flex list-none flex-col p-0">
        {members.map((member) => (
          <li
            key={member.id}
            className="flex flex-col gap-2 border-b border-line py-3 first:pt-0 last:border-b-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1 basis-[220px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] leading-[22px] font-semibold break-words">
                    {member.name || member.email}
                  </span>
                  <Pill tone={member.role === "admin" ? "blue" : "dim"}>
                    {member.role === "admin" ? "Admin" : "Member"}
                  </Pill>
                  {member.id === selfId ? <span className="sm">You</span> : null}
                </div>
                <EmailField key={member.email} member={member} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <EmailSwitch key={member.email} member={member} />
                <form action={linkAction}>
                  <input type="hidden" name="member_id" value={member.id} />
                  <button
                    type="submit"
                    className="btn bs sm-btn"
                    style={{ minHeight: 44 }}
                    disabled={linking}
                  >
                    New link
                  </button>
                </form>
                {member.id !== selfId ? (
                  <button
                    type="button"
                    className="btn bg sm-btn"
                    style={{ minHeight: 44 }}
                    aria-expanded={confirming === member.id}
                    onClick={() => setConfirming(confirming === member.id ? null : member.id)}
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            </div>
            {confirming === member.id ? (
              <form
                action={removeAction}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-s2 px-3 py-2"
              >
                <input type="hidden" name="member_id" value={member.id} />
                <p className="sm min-w-0 flex-1 basis-[220px]" style={{ color: "var(--color-tx)" }}>
                  Remove {member.name || member.email}? Their links and sessions stop working right
                  away.
                </p>
                <span className="flex gap-2">
                  <button
                    type="button"
                    className="btn bg sm-btn"
                    style={{ minHeight: 44 }}
                    onClick={() => setConfirming(null)}
                  >
                    Keep
                  </button>
                  <button
                    type="submit"
                    className="btn sm-btn"
                    style={{ minHeight: 44, background: "color-mix(in srgb, var(--color-bad) 12%, transparent)", color: "var(--color-bad)" }}
                    disabled={removing}
                  >
                    {removing ? "Removing" : "Remove"}
                  </button>
                </span>
              </form>
            ) : null}
          </li>
        ))}
      </ul>

      {removeState.error ? (
        <p className="sm" role="alert" style={{ color: "var(--color-bad)" }}>
          {removeState.error}
        </p>
      ) : removeState.note ? (
        <p className="sm" role="status">
          {removeState.note}
        </p>
      ) : null}

      <FreshLink state={linkState} />

      <div className="h-px bg-line" />

      <div>
        <h3 className="m-0 text-[15px] leading-[22px] font-semibold">Add a person</h3>
        <p className="sm mt-0.5">
          They enter with a personal link. A member sees everything except this admin section.
        </p>
      </div>
      <form action={addAction} className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 basis-[180px] flex-col gap-1.5">
          <span className="lbl">Name</span>
          <input
            className="field"
            type="text"
            name="name"
            autoComplete="off"
            defaultValue={typed?.name ?? ""}
            required
          />
        </label>
        <label className="flex min-w-0 flex-1 basis-[220px] flex-col gap-1.5">
          <span className="lbl">Email</span>
          <input
            className="field"
            type="email"
            name="email"
            autoComplete="off"
            autoCapitalize="none"
            defaultValue={typed?.email ?? ""}
            required
          />
        </label>
        <label className="flex min-w-0 basis-[140px] flex-col gap-1.5">
          <span className="lbl">Role</span>
          <select className="field" name="role" defaultValue={typed?.role ?? "member"}>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <button type="submit" className="btn bp" disabled={adding}>
          {adding ? "Adding" : "Add and create link"}
        </button>
      </form>
      <FreshLink state={addState} />
    </div>
  );
}
