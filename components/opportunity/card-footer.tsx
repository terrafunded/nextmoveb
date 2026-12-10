"use client";

import Link from "next/link";
import { useState } from "react";
import { workOnAction } from "@/app/(app)/actions";
import { SetAsideForm, SubmitButton } from "@/components/dossier/controls";
import { LIMIT_LINE } from "@/components/dossier/shared";
import { ACTIONS } from "@/lib/vocab";

/** The three actions of a card, in one row. The reasons for "Not for me" open under it. */
export function CardFooter({
  id,
  full,
  note,
}: {
  id: string;
  /** True when the member already has the most opportunities allowed in work. */
  full: boolean;
  /** One quiet line on the left, such as what to check first. */
  note?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <footer className="flex flex-col gap-3 border-t border-line px-5 py-4 @3xl:px-8">
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <p className="m-0 text-[13px] leading-[18px] text-tx3">{full ? LIMIT_LINE : note}</p>
        <div className="flex flex-col gap-2 @2xl:flex-row-reverse @2xl:items-center">
          <form action={workOnAction}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton className="btn bp w-full @2xl:w-auto @2xl:px-5" disabled={full} pendingLabel="Starting">
              {ACTIONS.work}
            </SubmitButton>
          </form>
          <Link href={`/opportunities/${id}`} className="btn bs w-full @2xl:w-auto">
            {ACTIONS.open_dossier}
          </Link>
          <button
            type="button"
            className="btn bg w-full @2xl:w-auto"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {ACTIONS.not_for_me}
          </button>
        </div>
      </div>
      {open ? <SetAsideForm id={id} onClose={() => setOpen(false)} /> : null}
    </footer>
  );
}
