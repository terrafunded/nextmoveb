"use client";

import type { CSSProperties, ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** The two pieces every small form here uses. Kept apart so any component can import them. */

type FormAction = (formData: FormData) => Promise<void>;

/** Runs a server action from a form and then calls `after`, whatever the outcome. */
export function afterAction(action: FormAction, after: () => void): FormAction {
  return async (formData) => {
    try {
      await action(formData);
    } finally {
      after();
    }
  };
}

/** Submit button that knows when its form is being sent. */
export function SubmitButton({
  className = "btn bp",
  style,
  disabled,
  pendingLabel,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  disabled?: boolean;
  pendingLabel?: string;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      style={style}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
    >
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
