"use client";

import Link from "next/link";
import { useState } from "react";
import { ReactionForm, type Verdict } from "@/components/journey/reaction-form";
import { ACTIONS } from "@/lib/vocab";

/**
 * The actions of a card: keep it, pass on it, or read the dossier first.
 * Keeping or passing opens the reasons right under the buttons.
 */
export function CardFooter({
  id,
  note,
  initial = null,
}: {
  id: string;
  /** One quiet line on the left, such as what to check first. */
  note?: string;
  /** Opens the reasons at once, for a link that already says keep or pass. */
  initial?: Verdict | null;
}) {
  const [open, setOpen] = useState<Verdict | null>(initial);
  const toggle = (verdict: Verdict) => setOpen((current) => (current === verdict ? null : verdict));
  return (
    <footer className="flex flex-col gap-3 border-t border-line px-5 py-4 @3xl:px-8">
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <p className="m-0 text-[13px] leading-[18px] text-tx3">{note}</p>
        <div className="flex flex-col gap-2 @2xl:flex-row-reverse @2xl:items-center">
          <button
            type="button"
            className="btn bp w-full @2xl:w-auto @2xl:px-6"
            aria-expanded={open === "keep"}
            onClick={() => toggle("keep")}
          >
            {ACTIONS.keep}
          </button>
          <Link href={`/opportunities/${id}`} className="btn bs w-full @2xl:w-auto">
            {ACTIONS.open_dossier}
          </Link>
          <button
            type="button"
            className="btn bg w-full @2xl:w-auto"
            aria-expanded={open === "pass"}
            onClick={() => toggle("pass")}
          >
            {ACTIONS.not_for_me}
          </button>
        </div>
      </div>
      {open ? (
        <ReactionForm key={open} id={id} verdict={open} onClose={() => setOpen(null)} />
      ) : null}
    </footer>
  );
}
