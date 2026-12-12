"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Pause, Play } from "lucide-react";
import { runNowAction, setPausedAction } from "./actions";
import type { NoteState } from "./state";

const INITIAL: NoteState = {};

function PauseButton({ paused }: { paused: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn bg" disabled={pending}>
      {paused ? (
        <Play size={16} strokeWidth={1.75} aria-hidden />
      ) : (
        <Pause size={16} strokeWidth={1.75} aria-hidden />
      )}
      {paused ? "Resume research" : "Pause research"}
    </button>
  );
}

/** "Run a round now" and the pause switch, with one plain line about the engine's state. */
export function Controls({
  paused,
  canRun,
  line,
}: {
  paused: boolean;
  /** False when a round cannot start (no saved profile, paused, or the cap is reached). */
  canRun: boolean;
  /** Why a round cannot start, or what the engine is doing. */
  line: ReactNode;
}) {
  const [state, runAction, running] = useActionState(runNowAction, INITIAL);
  return (
    <section className="card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 md:px-6">
      <div className="min-w-0 flex-1 basis-[280px]" aria-live="polite">
        {state.error ? (
          <p className="sm" style={{ color: "var(--color-bad)" }}>
            {state.error}
          </p>
        ) : state.note ? (
          <p className="sm" style={{ color: "var(--color-tx)" }}>
            {state.note}
          </p>
        ) : line ? (
          <p className="sm">{line}</p>
        ) : (
          <p className="sm">
            It runs every night on its own. A round now does the same work without waiting.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <form action={runAction}>
          <button type="submit" className="btn bs" disabled={running || !canRun}>
            {running ? "Starting" : "Run a round now"}
          </button>
        </form>
        <form action={setPausedAction}>
          <input type="hidden" name="paused" value={paused ? "false" : "true"} />
          <PauseButton paused={paused} />
        </form>
      </div>
    </section>
  );
}
