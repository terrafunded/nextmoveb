"use client";

import { FlaskConical } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useActionState, useState } from "react";
import { saveExperimentAction } from "@/app/(app)/experiment-actions";
import { LocalTime } from "@/components/local-time";
import { Pill } from "@/components/ui";
import { EXPERIMENT as copy, NOTE_LIMIT, type Experiment, type ExperimentResult } from "@/lib/experiments";

function ExperimentEditor({
  experiment,
  onClose,
}: {
  experiment: Experiment;
  onClose: (saved: boolean) => void;
}) {
  // Keep the version that the member started editing across automatic page refreshes.
  const [draft, setDraft] = useState(experiment);
  const [result, action, pending] = useActionState(async (_: ExperimentResult, form: FormData) => {
    const state = await saveExperimentAction(form).catch((error) => {
      unstable_rethrow(error);
      return "failed" as const;
    });
    if (state === "saved") onClose(true);
    return state;
  }, "idle");
  const mismatch = !draft.spoke && !!draft.response.trim();
  const showResponse = draft.spoke || !!draft.response;
  const stale = result === "stale" || draft.updated_at !== experiment.updated_at;
  const error = stale ? "stale" : result === "failed" || result === "invalid" ? result : null;

  return (
    <form action={action}>
      <input type="hidden" name="updated_at" value={draft.updated_at ?? ""} />
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold">{copy.spoke}</legend>
        <div className="flex gap-2">
          {([true, false] as const).map((yes) => (
            <label key={String(yes)}
              className="chip min-h-11 cursor-pointer has-checked:border-brand has-checked:bg-brandsoft has-checked:text-brandtx">
              <input type="radio" name="spoke" value={yes ? "yes" : "no"} checked={draft.spoke === yes}
                onChange={() => setDraft({ ...draft, spoke: yes })} className="accent-brand" />
              {yes ? copy.yes : copy.no}
            </label>
          ))}
        </div>
        <div className={showResponse ? "grid min-w-0 gap-3 md:grid-cols-2" : ""}>
          {(["response", "learned"] as const).map((key) => key === "response" && !showResponse ? (
            <input key={key} type="hidden" name={key} value="" />
          ) : (
            <label key={key} className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              {copy[key]}
              <textarea className="field w-full resize-y font-normal" rows={3} name={key}
                maxLength={NOTE_LIMIT} value={draft[key]}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
            </label>
          ))}
        </div>
        <p className="sm">{copy.privacy}</p>
        {error || mismatch ? (
          <p role="alert" className="m-0 text-sm text-bad">{error ? copy[error] : copy.mismatch}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={mismatch || stale} className="btn bp">
            {pending ? copy.pending : copy.save}
          </button>
          <button type="button" className="btn bg" onClick={() => onClose(false)}>
            {stale ? copy.close : copy.cancel}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function Experiments({ experiment }: { experiment: Experiment }) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <section id="experiments" aria-labelledby="experiments-heading"
      className="card flex scroll-mt-20 flex-col gap-4 p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="experiments-heading" className="h3 flex items-center gap-2">
            <FlaskConical size={18} aria-hidden className="text-brandtx" />
            {copy.heading}
          </h2>
          <p className="sm mt-1">{copy.intro}</p>
        </div>
        <Pill tone={experiment.spoke ? "green" : "blue"}>
          {experiment.spoke ? copy.spoken : copy.waiting}
        </Pill>
      </div>

      <div className="rounded-lg bg-s2 p-4">
        <h3 className="m-0 text-base font-semibold break-words">{experiment.title}</h3>
        <p className="mt-1 text-sm break-words text-tx2">{experiment.description}</p>
        {!experiment.spoke ? (
          <div className="mt-3 border-l-2 border-brand pl-3">
            <p className="cap">{copy.next}</p>
            <p className="mt-1 text-sm break-words">{experiment.next_step}</p>
          </div>
        ) : null}
      </div>

      {editing ? (
        <ExperimentEditor experiment={experiment} onClose={(ok) => { setSaved(ok); setEditing(false); }} />
      ) : (
        <>
          {experiment.response || experiment.learned ? (
            <dl className="m-0 grid gap-3 md:grid-cols-2">
              {(["response", "learned"] as const).map((key) => experiment[key] ? (
                <div key={key} className="min-w-0">
                  <dt className="cap">{copy[key]}</dt>
                  <dd className="mt-1 text-sm break-words whitespace-pre-wrap">{experiment[key]}</dd>
                </div>
              ) : null)}
            </dl>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn bs" onClick={() => { setSaved(false); setEditing(true); }}>
              {experiment.updated_at ? copy.edit : copy.add}
            </button>
            <span className="sm" role="status">
              {saved ? <b className="mr-2 text-ok">{copy.saved}</b> : null}
              <LocalTime iso={experiment.updated_at} mode="relative" />
            </span>
          </div>
        </>
      )}
    </section>
  );
}
