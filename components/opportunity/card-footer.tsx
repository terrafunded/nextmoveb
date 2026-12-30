"use client";

import Link from "next/link";
import { useState } from "react";
import { ReactionForm, type Verdict } from "@/components/journey/reaction-form";
import { ACTIONS, BRIEFS } from "@/lib/vocab";

export function CardFooter({
  id,
  note,
  initial = null,
  brief = false,
  detail = false,
}: {
  id: string;
  note?: string;
  brief?: boolean;
  detail?: boolean;
  /** An email can preselect a reaction without saving it. */
  initial?: Verdict | null;
}) {
  const [open, setOpen] = useState<Verdict | null>(initial);
  return (
    <footer className="flex flex-col gap-3 border-t border-line bg-s2 px-5 py-4 @3xl:px-9">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px] leading-[18px]">
        <span className="text-tx2">{note ?? "How do you feel about this idea?"}</span>
        {detail ? null : <Link href={`/opportunities/${id}`} className="font-semibold whitespace-nowrap">
          {brief ? BRIEFS.more : ACTIONS.open_dossier}
        </Link>}
      </div>
      <ReactionForm dossier={detail} id={id} verdict={open} onChange={setOpen} />
    </footer>
  );
}
