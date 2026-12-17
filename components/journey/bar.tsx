import type { ReactNode } from "react";
import { LocalTime } from "@/components/local-time";
import { money } from "@/components/ui";
import {
  JOURNEY_DAYS,
  PHASE_LABEL,
  PHASE_LINE,
  TEST_ENDS_DAY,
  dateOfDay,
  inDaysText,
  type JourneyView,
  type Phase,
} from "@/lib/journey";
import type { Journey } from "@/lib/types";
import { JOURNEY } from "@/lib/vocab";

type Stage = Exclude<Phase, "not_started" | "done">;

const ORDER: Stage[] = ["explore", "test", "commit"];

/** How far the calendar is through a stretch of days, from 0 to 1. */
function filled(day: number, from: number, to: number): number {
  if (day < from) return 0;
  if (day >= to) return 1;
  return (day - from + 1) / (to - from + 1);
}

function Track({ view }: { view: JourneyView }) {
  const spans: Record<Stage, [number, number]> = {
    explore: [1, view.exploreDays],
    test: [view.exploreDays + 1, TEST_ENDS_DAY],
    commit: [TEST_ENDS_DAY + 1, JOURNEY_DAYS],
  };
  const current: Stage | null =
    view.phase === "explore" || view.phase === "test" || view.phase === "commit" ? view.phase : null;
  const reached = (stage: Stage) =>
    view.phase === "done" || (current !== null && ORDER.indexOf(stage) < ORDER.indexOf(current));

  return (
    <ol className="m-0 flex list-none gap-1.5 p-0" aria-label="The three stages">
      {ORDER.map((stage) => {
        const [from, to] = spans[stage];
        const isCurrent = stage === current;
        const done = reached(stage);
        const fill = view.started ? (done ? 1 : filled(view.day, from, to)) : 0;
        const color = done
          ? "var(--color-ok)"
          : isCurrent && view.late
            ? "var(--color-warn)"
            : "var(--color-brand)";
        return (
          <li
            key={stage}
            className="flex min-w-0 flex-col gap-2"
            style={{ flex: `${to - from + 1} 1 0` }}
            aria-current={isCurrent ? "step" : undefined}
          >
            <span className="block h-[6px] overflow-hidden rounded-full bg-s3">
              <span
                className="block h-full rounded-full"
                style={{ width: `${Math.round(fill * 100)}%`, background: color }}
              />
            </span>
            <span className="flex flex-col">
              <span
                className="text-[13.5px] leading-5 font-semibold"
                style={{
                  color: isCurrent ? "var(--color-tx)" : done ? "var(--color-ok)" : "var(--color-tx3)",
                }}
              >
                {PHASE_LABEL[stage]}
              </span>
              <span className="num text-[12px] leading-4 text-tx3">
                {done ? "Done" : `Days ${from} to ${to}`}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The clock of the 90 days: the day, the three stages, and what is due next.
 * `children` are the buttons of the current stage.
 */
export function JourneyBar({
  view,
  journey,
  goal,
  enough,
  map,
  children,
}: {
  view: JourneyView;
  journey: Journey;
  /** The yearly goal, when the profile has one. */
  goal: number | null;
  enough: number | null;
  /** The map of threads, when there is something to draw. */
  map?: ReactNode;
  children?: ReactNode;
}) {
  const ends = dateOfDay(journey, JOURNEY_DAYS)?.toISOString() ?? null;
  const Heading = view.phase === "not_started" || view.phase === "explore" ? "h2" : "h1";
  const due = view.gate ? (dateOfDay(journey, view.gate.day)?.toISOString() ?? null) : null;
  const stage: Stage | null =
    view.phase === "explore" || view.phase === "test" || view.phase === "commit" ? view.phase : null;

  return (
    <section id="plan" className="@container scroll-mt-20 overflow-hidden rounded-[20px] border border-line bg-s1">
      <div className="grid gap-x-12 gap-y-5 px-5 py-5 @3xl:grid-cols-[minmax(220px,auto)_minmax(0,1fr)] @3xl:items-center @3xl:px-9">
        <div className="flex flex-col gap-1">
          <Heading className="cap">
            {JOURNEY.title}
            {goal ? (
              <span className="num">
                {" "}
                · goal {money(goal)} a year
                {enough ? `, enough ${money(enough)}` : ""}
              </span>
            ) : null}
          </Heading>
          {view.started ? (
            <>
              <p className="display num flex items-baseline gap-2 text-[46px] leading-[48px]">
                Day {Math.min(view.day, 999)}
                <span className="font-sans text-[17px] leading-6 font-medium tracking-normal text-tx3 [font-stretch:100%]">
                  of {JOURNEY_DAYS}
                </span>
              </p>
              <p className="sm num">
                {view.phase === "done" ? (
                  "You are taking action. The clock stopped here."
                ) : view.day > JOURNEY_DAYS ? (
                  <span style={{ color: "var(--color-warn)" }}>
                    {view.day - JOURNEY_DAYS} {view.day - JOURNEY_DAYS === 1 ? "day" : "days"} past day{" "}
                    {JOURNEY_DAYS}
                  </span>
                ) : (
                  <>
                    {view.daysLeft} {view.daysLeft === 1 ? "day" : "days"} left
                    {ends ? (
                      <>
                        {" "}
                        · ends <LocalTime iso={ends} mode="date" />
                      </>
                    ) : null}
                  </>
                )}
              </p>
            </>
          ) : (
            <>
              <p className="display text-[30px] leading-[33px] @3xl:max-w-[11em]">
                {JOURNEY_DAYS} days to pick one and get moving
              </p>
            </>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <Track view={view} />
          {stage ? (
            <p className="m-0 text-[14px] leading-[21px] text-tx2">{PHASE_LINE[stage]}</p>
          ) : view.phase === "not_started" ? (
            <p className="m-0 text-[14px] leading-[21px] text-tx2">
              First you react to opportunities, then you test up to 3 with real conversations, then
              you start one.
            </p>
          ) : null}
        </div>
      </div>

      {view.gate || children ? (
        <div className="flex flex-col gap-3 border-t border-line bg-s2 px-5 py-3.5 @2xl:flex-row @2xl:items-center @2xl:justify-between @3xl:px-9">
          {view.gate ? (
            <p className="m-0 min-w-0 text-[14.5px] leading-[21px] break-words">
              <b
                className="num font-semibold"
                style={view.late ? { color: "var(--color-warn)" } : undefined}
              >
                By day {view.gate.day}
              </b>
              <span className="num text-tx3">
                {" "}
                ({inDaysText(view.gate.inDays)}
                {due ? (
                  <>
                    , <LocalTime iso={due} mode="date" />
                  </>
                ) : null}
                )
              </span>
              : {view.phase === "commit" && journey.action ? journey.action : view.gate.text}
            </p>
          ) : view.phase === "not_started" ? (
            <p className="sm">{JOURNEY.not_started}. React to what is here first, or start now.</p>
          ) : (
            <span />
          )}
          {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
        </div>
      ) : null}

      {map ? <div className="border-t border-line px-5 pt-5 pb-4 @3xl:px-9">{map}</div> : null}
    </section>
  );
}
