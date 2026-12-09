import Link from "next/link";
import { workOnAction } from "@/app/(app)/actions";
import { WORKING_LIMIT, type Opportunity } from "@/lib/types";
import { ACTIONS } from "@/lib/vocab";
import { SetAsideControl, SubmitButton } from "./controls";
import { LIMIT_LINE } from "./shared";

/** The three stacked buttons of a card on Opportunities. Nothing else. */
export function CardActions({
  opportunity,
  workingCount,
}: {
  opportunity: Opportunity;
  workingCount: number;
}) {
  const full = workingCount >= WORKING_LIMIT && opportunity.status !== "working";
  return (
    <div className="flex flex-col gap-2">
      <form action={workOnAction}>
        <input type="hidden" name="id" value={opportunity.id} />
        <SubmitButton className="btn bp w-full" disabled={full} pendingLabel="Starting">
          {ACTIONS.work}
        </SubmitButton>
      </form>
      {full ? <p className="sm">{LIMIT_LINE}</p> : null}
      <Link href={`/opportunities/${opportunity.id}`} className="btn bs w-full">
        {ACTIONS.open_dossier}
      </Link>
      <SetAsideControl
        id={opportunity.id}
        label={ACTIONS.not_for_me}
        triggerClassName="btn bg w-full"
      />
    </div>
  );
}
