"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { pinAction } from "@/app/actions";

function PinControls({ message }: { message: string | null }) {
  const { pending } = useFormStatus();
  const [length, setLength] = useState(0);
  const showError = message && !pending && length === 0;

  return (
    <>
      <div className="group relative grid grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`flex h-[66px] items-center justify-center rounded-xl border bg-s2 transition-colors ${
              i === length
                ? "border-line2 group-focus-within:border-brand group-focus-within:bg-white group-focus-within:ring-3 group-focus-within:ring-brand/15"
                : "border-line2"
            }`}
          >
            {i < length ? <span className="size-3 rounded-full bg-tx" /> : null}
          </span>
        ))}
        <input
          id="pin"
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]{4}"
          maxLength={4}
          required
          autoFocus
          readOnly={pending}
          aria-invalid={showError && !length ? true : undefined}
          aria-describedby={showError ? "pin-error" : undefined}
          className={`absolute inset-0 h-full w-full cursor-text rounded-xl bg-transparent text-center text-2xl tracking-widest caret-transparent focus:outline-none ${length ? "opacity-0" : ""}`}
          onChange={(event) => {
            const field = event.currentTarget;
            field.value = field.value.replace(/\D/g, "");
            setLength(field.value.length);
            if (field.value.length === 4 && !pending) field.form?.requestSubmit();
          }}
        />
      </div>
      {showError ? (
        <p id="pin-error" role="alert" className="m-0 text-center text-sm text-bad">
          {message}
        </p>
      ) : null}
      <button type="submit" className="btn bp min-h-12 w-full rounded-xl" disabled={pending}>
        {pending ? "Opening…" : "Enter"}
      </button>
    </>
  );
}

export function PinForm({ message }: { message: string | null }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <form action={pinAction} onReset={() => setAttempt((n) => n + 1)} className="flex flex-col gap-5">
      <PinControls key={attempt} message={message} />
    </form>
  );
}
