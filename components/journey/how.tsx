import { Flag, Layers, Lightbulb, Moon } from "lucide-react";
import { dismissHowAction } from "@/app/(app)/journey-actions";
import { SubmitButton } from "@/components/dossier/form-bits";
import { WORKING_LIMIT } from "@/lib/types";
import { howItWorks } from "@/lib/vocab";

const ICON = { one: Layers, night: Moon, learn: Lightbulb, clock: Flag } as const;

/**
 * The rhythm of the workspace in four short points, for someone who was not
 * told how it works. It folds away with "Got it" and a link brings it back.
 */
export function HowItWorks({
  daily,
  perNight,
  pile,
  exploreDays,
  emailOn,
}: {
  /** New opportunities the engine may research in one night. */
  daily?: boolean;
  perNight: number;
  /** How many may wait for a reaction before the engine stops. */
  pile: number;
  /** The day the search for new ideas ends, which moves when the member asks for more time. */
  exploreDays: number;
  emailOn: boolean;
}) {
  const how = howItWorks({ daily, perNight, pile, finalists: WORKING_LIMIT, exploreDays });
  return (
    <section id="how" className="@container scroll-mt-20 rounded-[20px] border border-line bg-s1 px-5 py-5 @3xl:px-9" aria-label={how.title}>
      <div className="flex items-center justify-between gap-4">
        <h2 className="h3">{how.title}</h2>
        <form action={dismissHowAction}>
          <SubmitButton className="btn bs sm-btn" pendingLabel="Saving">
            {how.dismiss}
          </SubmitButton>
        </form>
      </div>
      <ul className="m-0 mt-4 grid list-none gap-x-8 gap-y-5 p-0 @xl:grid-cols-2 @5xl:grid-cols-4">
        {how.points.map((point) => {
          const Icon = ICON[point.key];
          return (
            <li key={point.key} className="flex min-w-0 items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brandsoft text-brandtx">
                <Icon size={18} strokeWidth={1.9} aria-hidden />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <b className="text-[15px] leading-[22px] font-semibold">{point.title}</b>
                <span className="text-[13.5px] leading-5 text-tx2">{point.text}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {emailOn ? <p className="sm mt-4 border-t border-line pt-3">{how.email}</p> : null}
    </section>
  );
}
