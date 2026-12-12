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
    <footer className="flex flex-col gap-3 border-t border-line bg-s2 px-5 py-4 @3xl:px-9">
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <p className="m-0 text-[13px] leading-[18px] text-tx3">
          {note}
          {note ? " " : null}
          <Link href={`/opportunities/${id}`} className="font-semibold whitespace-nowrap">
            {ACTIONS.open_dossier}
          </Link>
        </p>
        <div className="flex flex-col gap-2 @2xl:flex-row-reverse @2xl:items-center">
          <button
            type="button"
            className="btn bp w-full @2xl:w-auto @2xl:min-w-[148px]"
            style={{ minHeight: 48 }}
            aria-expanded={open === "keep"}
            onClick={() => toggle("keep")}
          >
            {ACTIONS.keep}
          </button>
          <button
            type="button"
            className="btn bs w-full @2xl:w-auto @2xl:min-w-[148px]"
            style={{ minHeight: 48 }}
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
