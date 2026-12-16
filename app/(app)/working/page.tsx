import Link from "next/link";
import { Info } from "lucide-react";
import { bringBackAction } from "@/app/(app)/actions";
import { confirmFinalistsAction } from "@/app/(app)/journey-actions";
import { SubmitButton } from "@/components/dossier/controls";
import { ChooseControl } from "@/components/journey/controls";
import { MilestonesPanel } from "@/components/dossier/panels";
import { LocalTime } from "@/components/local-time";
import { Empty, PageHeader, Pill, RoutePill, VerdictPill } from "@/components/ui";
import { CoverThumb } from "@/components/opportunity/cover";
import { requireMember } from "@/lib/auth";
import { nameOf } from "@/lib/cover";
import { countOpportunities, getJourney, listOpportunities } from "@/lib/db";
import { TEST_ENDS_DAY, viewJourney } from "@/lib/journey";
import {
  CHECK_KEYS,
  STAGES,
  WORKING_LIMIT,
  type CheckKey,
  type Opportunity,
  type Stage,
} from "@/lib/types";
import {
  ACTIONS,
  CHECK_QUESTIONS,
  CHECK_RESULT_TAG,
  CHECK_SEPARATE_RESULTS,
  JOURNEY,
  STAGE_LABEL,
  STAGE_LINE,
} from "@/lib/vocab";

export const metadata = { title: "Finalists" };

const DAY_MS = 24 * 60 * 60 * 1000;

const STAGE_DOT: Record<Stage, string> = {
  lead: "var(--color-brand)",
  dossier: "var(--color-brand)",
  commercial_check: "var(--color-warn)",
  in_market: "var(--color-ok)",
  paid: "var(--color-ok)",
};

/** Short headers for the Active table. Cards and results use the full names. */
const CHECK_COLUMN: Record<CheckKey, string> = {
  economics: "Economics",
  access: "Access",
  execution: "Execution",
  autonomy: "Without you",
};

/** Grid of the Active table on wide screens: one verdict column per question of the check. */
const ACTIVE_GRID = `minmax(156px,1.8fr) 144px repeat(${CHECK_KEYS.length}, 98px) minmax(146px,1.5fr)`;
const ACTIVE_MIN_WIDTH = 950;

function stageRank(stage: Stage): number {
  return STAGES.indexOf(stage);
}

function milestonesDone(o: Opportunity): number {
  return o.milestones.filter((m) => m.done_at).length;
}

/** The small line under the stage: day of the check, or how far the milestones are. */
function stageDetail(o: Opportunity): string | null {
  if (o.stage === "commercial_check" && o.commercial_check.started_at) {
    const started = new Date(o.commercial_check.started_at).getTime();
    if (Number.isFinite(started)) {
      return `day ${Math.max(1, Math.floor((Date.now() - started) / DAY_MS) + 1)}`;
    }
  }
  if (o.stage === "in_market") {
    const done = milestonesDone(o);
    return done > 0 ? `milestone ${done} of 4` : "no milestone yet";
  }
  if (o.stage === "paid") return "first payment received";
  return null;
}

function StageCell({ o }: { o: Opportunity }) {
  const detail = stageDetail(o);
  return (
    <div>
      <span className="inline-flex items-center gap-2 font-semibold">
        <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: STAGE_DOT[o.stage] }} />
        {STAGE_LABEL[o.stage]}
      </span>
      {detail ? <p className="sm num ml-4">{detail}</p> : null}
    </div>
  );
}

function Tags({ o }: { o: Opportunity }) {
  const tags = [o.mechanism, o.industry].filter((t) => t.length > 0);
  if (tags.length === 0) return null;
  return <p className="sm mt-0.5 break-words">{tags.join(" · ")}</p>;
}

function NextStep({ o }: { o: Opportunity }) {
  const step = o.card.next_step;
  if (!step.text) return <span className="sm">Open the dossier to see what is next.</span>;
  return (
    <div className="flex flex-col items-start gap-1.5">
      <span className="break-words text-tx2">{step.text}</span>
      <RoutePill route={step.route} />
    </div>
  );
}

function SectionHead({ title, count, note }: { title: string; count: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="h3">
        {title} <span className="num font-medium text-tx2">· {count}</span>
      </h2>
      {note ? <p className="sm">{note}</p> : null}
    </div>
  );
}

export default async function WorkingPage({
  searchParams,
}: {
  searchParams: Promise<{ limit?: string }>;
}) {
  await requireMember();
  const [{ limit }, opportunities, counts, journey] = await Promise.all([
    searchParams,
    listOpportunities(["working", "set_aside"]),
    countOpportunities(),
    getJourney(),
  ]);
  const view = viewJourney(journey);

  const working = opportunities
    .filter((o) => o.status === "working")
    .sort(
      (a, b) =>
        stageRank(b.stage) - stageRank(a.stage) ||
        (b.working_since ?? "").localeCompare(a.working_since ?? ""),
    );
  const setAside = opportunities
    .filter((o) => o.status === "set_aside")
    .sort((a, b) => (b.set_aside_at ?? "").localeCompare(a.set_aside_at ?? ""));
  const inMarket = working.filter((o) => o.stage === "in_market" || o.stage === "paid");
  const results = opportunities
    .filter((o) => o.commercial_check.finished_at && o.commercial_check.result.tag)
    .sort((a, b) =>
      (b.commercial_check.finished_at ?? "").localeCompare(a.commercial_check.finished_at ?? ""),
    );

  const here = (stage: Stage) => working.filter((o) => o.stage === stage).length;
  const stageCount: Record<Stage, string> = {
    lead: counts.researching > 0 ? `${counts.researching} in research` : "None in research",
    dossier: here("dossier") + here("lead") > 0 ? `${here("dossier") + here("lead")} here` : "None here",
    commercial_check: here("commercial_check") > 0 ? `${here("commercial_check")} here` : "None here",
    in_market: here("in_market") > 0 ? `${here("in_market")} here` : "None here",
    paid: here("paid") > 0 ? `${here("paid")} here` : "None yet",
  };

  const nothing = working.length === 0 && setAside.length === 0;

  return (
    <div className="page">
      <PageHeader
        title="Finalists"
        sub="Up to 3. Each one is tested with real conversations before you pick one."
      />

      {limit === "1" && !journey.chosen_id && working.length >= WORKING_LIMIT ? (
        <p
          role="status"
          className="m-0 rounded-lg px-4 py-3 text-[14px] leading-5"
          style={{
            background: "color-mix(in srgb, var(--color-warn) 12%, transparent)",
            border: "1px solid color-mix(in srgb, var(--color-warn) 45%, transparent)",
            color: "var(--color-warn)",
          }}
        >
          You already have 3 finalists. Set one aside to add another.
        </p>
      ) : null}

      {view.phase === "explore" && working.length > 0 ? (
        <section
          className="card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5"
          style={{ borderColor: "var(--color-brand)" }}
        >
          <div className="min-w-0 flex-1 basis-[320px]">
            <h2 className="h3">Ready to test {working.length === 1 ? "this one" : "these"}?</h2>
            <p className="sm mt-0.5">
              When you confirm, the search for new ideas stops and the research goes to your
              finalists. You can go back while day {view.exploreDays} has not passed.
            </p>
          </div>
          <form action={confirmFinalistsAction}>
            <SubmitButton className="btn bp" pendingLabel="Saving">
              {JOURNEY.finalists}
            </SubmitButton>
          </form>
        </section>
      ) : null}

      {view.phase === "test" && working.length > 0 ? (
        <section className="card flex flex-col gap-4 p-5" style={{ borderColor: "var(--color-brand)" }}>
          <div>
            <h2 className="h3">Pick the one</h2>
            <p className="sm mt-0.5">
              Due by day {TEST_ENDS_DAY}. Today is day {view.day}. Pick when an operator and a possible
              client have told you what you needed to hear.
            </p>
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {working.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3 first:border-t-0 first:pt-0"
              >
                <Link
                  href={`/opportunities/${o.id}`}
                  className="flex min-w-0 flex-1 basis-[300px] items-center gap-3 text-[16px] leading-[22px] font-semibold break-words"
                  style={{ color: "var(--color-tx)" }}
                >
                  <CoverThumb opportunity={o} className="h-[46px] w-[66px]" />
                  {nameOf(o)}
                </Link>
                <ChooseControl id={o.id} className="btn bs" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {(view.phase === "commit" || view.phase === "done") && journey.chosen_id ? (
        <section className="card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5">
          <p className="m-0 min-w-0 flex-1 basis-[320px] text-[15px] leading-[22px]">
            You picked one. Its first weeks are on the Opportunities page.
          </p>
          <Link href="/opportunities" className="btn bs">
            Open it
          </Link>
        </section>
      ) : null}

      <section className="card flex flex-col gap-4 p-5">
        <p className="lbl">How an opportunity moves</p>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))" }}>
          {STAGES.map((stage, i) => (
            <div key={stage} className="flex flex-col gap-1.5 rounded-lg border border-line2 px-4 py-3.5">
              <span className="text-[14px] leading-5 font-bold">
                {i + 1}. {STAGE_LABEL[stage]}
              </span>
              <span className="sm">{STAGE_LINE[stage]}</span>
              <span className="num mt-auto text-[12px] leading-4 font-semibold text-tx2">
                {stageCount[stage]}
              </span>
            </div>
          ))}
        </div>
      </section>

      {nothing ? (
        <Empty title="No finalists yet">
          <p className="m-0">
            Keep the opportunities that pull you, then make up to 3 of them finalists.
          </p>
          <p className="mt-4 mb-0">
            <Link href="/opportunities" className="btn bp">
              Go to Opportunities
            </Link>
          </p>
        </Empty>
      ) : null}

      {!nothing ? (
        <section className="flex flex-col gap-3">
          <SectionHead
            title="Finalists"
            count={`${working.length} of ${WORKING_LIMIT}`}
            note={
              working.length >= WORKING_LIMIT
                ? "To add another, set one aside."
                : "Each one moves when there is evidence from a real conversation."
            }
          />

          {working.length === 0 ? (
            <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <p className="sm">No finalists right now.</p>
              <Link href="/opportunities" className="btn bs" style={{ fontSize: 13 }}>
                Go to Opportunities
              </Link>
            </div>
          ) : (
            <>
              {/* Wide screens: one table. */}
              <div className="card hidden overflow-x-auto xl:block">
                <div
                  className="grid items-center gap-3 border-b border-line px-5 py-3.5"
                  style={{ gridTemplateColumns: ACTIVE_GRID, minWidth: ACTIVE_MIN_WIDTH }}
                >
                  <span className="lbl">Opportunity</span>
                  <span className="lbl">Stage</span>
                  {CHECK_KEYS.map((key) => (
                    <span key={key} className="lbl" title={CHECK_QUESTIONS[key].name}>
                      {CHECK_COLUMN[key]}
                    </span>
                  ))}
                  <span className="lbl">Next step</span>
                </div>
                {working.map((o) => (
                  <div
                    key={o.id}
                    className="grid items-center gap-3 border-b border-line px-5 py-3.5 text-[14px] leading-5 last:border-b-0"
                    style={{ gridTemplateColumns: ACTIVE_GRID, minWidth: ACTIVE_MIN_WIDTH }}
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/opportunities/${o.id}`}
                        className="font-semibold break-words"
                        style={{ color: "var(--color-tx)" }}
                      >
                        {nameOf(o)}
                      </Link>
                      <Tags o={o} />
                    </div>
                    <StageCell o={o} />
                    {CHECK_KEYS.map((key) => (
                      <span key={key}>
                        <VerdictPill verdict={o.commercial_check[key].verdict} />
                      </span>
                    ))}
                    <NextStep o={o} />
                  </div>
                ))}
              </div>

              {/* Phones and narrow screens: one card each. */}
              <div className="flex flex-col gap-3 xl:hidden">
                {working.map((o) => (
                  <article key={o.id} className="card flex flex-col gap-3 p-4 text-[14px] leading-5">
                    <div className="min-w-0">
                      <Link
                        href={`/opportunities/${o.id}`}
                        className="inline-block min-h-[24px] text-[15px] leading-[22px] font-semibold break-words"
                        style={{ color: "var(--color-tx)" }}
                      >
                        {nameOf(o)}
                      </Link>
                      <Tags o={o} />
                    </div>
                    <StageCell o={o} />
                    <div className="flex flex-wrap gap-x-5 gap-y-2">
                      {CHECK_KEYS.map((key) => (
                        <span
                          key={key}
                          className="inline-flex items-center gap-2 text-[13px] leading-[18px] text-tx2"
                        >
                          {CHECK_QUESTIONS[key].name}
                          <VerdictPill verdict={o.commercial_check[key].verdict} />
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-col gap-1.5 border-t border-line pt-3">
                      <p className="lbl">Next step</p>
                      <NextStep o={o} />
                    </div>
                    <Link href={`/opportunities/${o.id}`} className="btn bs">
                      {ACTIONS.open_dossier}
                    </Link>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      ) : null}

      {inMarket.length > 0 ? (
        <section className="flex flex-col gap-3">
          <SectionHead
            title="In the market"
            count={String(inMarket.length)}
            note="Milestones start after the commercial check. They record what happened, not more research."
          />
          {inMarket.map((o) => (
            <MilestonesPanel key={o.id} opportunity={o} variant="market" />
          ))}
        </section>
      ) : null}

      {results.length > 0 ? (
        <section className="flex flex-col gap-3">
          <SectionHead
            title="Results of checks"
            count={String(results.length)}
            note={CHECK_SEPARATE_RESULTS}
          />
          <div className="card flex flex-col">
            {results.map((o) => {
              const check = o.commercial_check;
              const tag = check.result.tag;
              return (
                <div
                  key={o.id}
                  className="flex flex-col gap-2.5 border-b border-line px-5 py-4 last:border-b-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <Link
                      href={`/opportunities/${o.id}`}
                      className="min-w-0 text-[14px] leading-5 font-semibold break-words"
                      style={{ color: "var(--color-tx)" }}
                    >
                      {nameOf(o)}
                    </Link>
                    <span className="flex items-center gap-3">
                      {tag ? (
                        <Pill tone={tag === "dropped" ? "red" : "green"}>{CHECK_RESULT_TAG[tag]}</Pill>
                      ) : null}
                      <span className="sm num">
                        <LocalTime iso={check.finished_at} mode="date" />
                      </span>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {CHECK_KEYS.map((key) => (
                      <span
                        key={key}
                        className="inline-flex items-center gap-2 text-[13px] leading-[18px] text-tx2"
                      >
                        {CHECK_QUESTIONS[key].name}
                        <VerdictPill verdict={check[key].verdict} />
                      </span>
                    ))}
                  </div>
                  {check.result.line ? (
                    <p className="m-0 text-[14px] leading-5 break-words text-tx2">
                      {check.result.line}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {setAside.length > 0 ? (
        <section className="flex flex-col gap-3">
          <SectionHead
            title="Set aside"
            count={String(setAside.length)}
            note="They stay out of your list. One comes back for review only when important evidence changes."
          />
          <div className="card flex flex-col">
            {setAside.map((o) => {
              const fresh = Boolean(o.new_evidence_note);
              return (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line px-5 py-3.5 last:border-b-0"
                >
                  <div className="min-w-0" style={{ flex: "1 1 320px" }}>
                    <Link
                      href={`/opportunities/${o.id}`}
                      className="text-[14px] leading-5 break-words"
                      style={{ color: fresh ? "var(--color-tx)" : "var(--color-tx2)", fontWeight: fresh ? 600 : 500 }}
                    >
                      {nameOf(o)}
                    </Link>
                    {o.set_aside_reason ? (
                      <p className="sm mt-1 break-words">
                        <span className="font-semibold text-tx3">Reason:</span> {o.set_aside_reason}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {o.set_aside_at ? (
                      <span className="sm num">
                        <LocalTime iso={o.set_aside_at} mode="date" />
                      </span>
                    ) : null}
                    {!journey.chosen_id ? (
                      <form action={bringBackAction}>
                        <input type="hidden" name="id" value={o.id} />
                        <SubmitButton
                          className={fresh ? "btn bs" : "btn bg"}
                          style={{ fontSize: 13 }}
                          pendingLabel="Bringing it back"
                        >
                          {fresh ? ACTIONS.review_again : ACTIONS.bring_back}
                        </SubmitButton>
                      </form>
                    ) : null}
                  </div>
                  {fresh ? (
                    <div
                      className="flex items-start gap-2.5 rounded-lg px-3.5 py-3"
                      style={{ flex: "1 1 100%", background: "var(--color-brandsoft)", border: "1px solid var(--color-brand)" }}
                    >
                      <Info
                        size={18}
                        strokeWidth={1.75}
                        aria-hidden
                        className="mt-px shrink-0 text-brandtx"
                      />
                      <div className="min-w-0">
                        <p className="m-0 text-[14px] leading-5 break-words">
                          <b className="text-brandtx">New evidence:</b> {o.new_evidence_note}
                        </p>
                        <p className="sm">
                          Your earlier reason stays on file. Review it again or leave it set aside.
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
