import { cookies } from "next/headers";
import Link from "next/link";
import {
  confirmFinalistsAction,
  extendExploreAction,
  reopenExploreAction,
  showHowAction,
} from "@/app/(app)/journey-actions";
import { SubmitButton } from "@/components/dossier/controls";
import { LINK_BUTTON } from "@/components/dossier/shared";
import { AutoRefresh } from "@/components/journey/auto-refresh";
import { JourneyBar } from "@/components/journey/bar";
import { HowItWorks } from "@/components/journey/how";
import { FinalistCard, KeptList, TheOne } from "@/components/journey/lists";
import { NextAnchor } from "@/components/journey/next-anchor";
import { CoverPhoto } from "@/components/opportunity/cover-photo";
import { Experiments } from "@/components/journey/experiments";
import { reactionChoice } from "@/lib/feedback";
import { StartPanel } from "@/components/journey/start";
import { ThreadsMap } from "@/components/journey/threads";
import { OpportunityCard } from "@/components/opportunity/opportunity-card";
import { Empty, Pill } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { emailEnabled } from "@/lib/config";
import {
  getEngineGlance,
  getExperiment,
  getJourney,
  getPortrait,
  getProfile,
  getSettings,
  listJobs,
  listOpenQuestions,
  listOpportunities,
  listReactions,
} from "@/lib/db";
import { EXTEND_BY_DAYS, WAITING_PILE, viewJourney } from "@/lib/journey";
import { orderForReacting } from "@/lib/reacting-order";
import { buildThreads } from "@/lib/threads";
import { WORKING_LIMIT } from "@/lib/types";
import { BRIEFS, HOW_REOPEN, JOURNEY, LANE_LABEL, NAV } from "@/lib/vocab";

export const metadata = { title: "Opportunities" };

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ card?: string; say?: string; all?: string; how?: string }>;
}) {
  await requireMember();
  const [
    params,
    all,
    stored,
    glance,
    journey,
    portrait,
    experiment,
    reactions,
    questions,
    jobs,
    settings,
    jar,
  ] = await Promise.all([
      searchParams,
      listOpportunities(["ready", "researching", "working", "set_aside"]),
      getProfile(),
      getEngineGlance(),
      getJourney(),
      getPortrait(),
      getExperiment(),
      listReactions({ limit: 200 }),
      listOpenQuestions(),
      listJobs({ statuses: ["queued", "running"], limit: 50 }),
      getSettings(),
      cookies(),
    ]);

  const view = viewJourney(journey);
  const ready = all.filter((o) => o.status === "ready");
  const researching = all.filter((o) => o.status === "researching");
  const finalists = all
    .filter((o) => o.status === "working")
    .sort((a, b) => time(a.working_since) - time(b.working_since));
  const kept = ready.filter((o) => o.kept_at).sort((a, b) => time(b.kept_at) - time(a.kept_at));
  const laneOf = new Map(all.map((o) => [o.id, o.lead.lane]));
  const waiting = orderForReacting(
    ready.filter((o) => !o.kept_at),
    reactions,
    laneOf,
  );
  const chosen = journey.chosen_id ? (all.find((o) => o.id === journey.chosen_id) ?? null) : null;

  const profileSaved = Boolean(stored.completed_at);
  const goal = profileSaved ? stored.profile.annual_income_goal : null;
  const goalSet = goal != null && goal > 0;
  const enough = stored.profile.enough_income;
  const rules = [...stored.profile.deal_breakers, ...stored.profile.preferences];

  const writingPortrait = jobs.some((job) => job.kind === "portrait");
  const writingPlan = jobs.some((job) => job.kind === "launch_plan");
  // True only while the engine looks for opportunities, not while it writes something else.
  const searching =
    glance.state === "working" && jobs.some((job) => job.kind === "scout" || job.kind === "dossier");
  // A photograph on its way shows up on its own, while the page is open.
  const makingPictures = jobs.some((job) => job.kind === "cover");

  const exploring = view.phase === "not_started" || view.phase === "explore";
  const testing = view.phase === "test";
  const picked = (view.phase === "commit" || view.phase === "done") && chosen;

  // An email opens the matching form. The member still has to submit it.
  const asked = params.card ? waiting.find((o) => o.id === params.card) : undefined;
  const say = reactionChoice(params.say);
  const daily = settings.daily_briefs && view.scouting;
  const today = new Date().toISOString().slice(0, 10);
  const fresh = daily ? waiting.filter(o => o.origin === "engine" && o.ready_at?.startsWith(today)) : [];
  const ordered = daily ? [...fresh, ...waiting.filter(o => !fresh.includes(o))
    .sort((a,b) => time(b.ready_at) - time(a.ready_at))] : waiting;
  const queue = asked ? [asked, ...ordered.filter((o) => o.id !== asked.id)] : ordered;
  const showAll = params.all === "1";
  const batch = daily && fresh.length > 0 && (!asked || fresh.includes(asked));
  const size = batch ? fresh.length : daily ? 3 : 1;
  const shown = showAll ? queue : queue.slice(0, size);
  const compact = daily && shown.length > 1 && shown.every(o => o.stage === "lead" && o.origin === "engine");

  // The note goes on every card after the first one with the same mechanism.
  const seenMechanisms = new Set<string>();
  const cards = shown.map((opportunity) => {
    const key = opportunity.mechanism.trim().toLowerCase();
    const sameMechanism = showAll && key.length > 0 && seenMechanisms.has(key);
    if (key) seenMechanisms.add(key);
    return { opportunity, sameMechanism };
  });

  // The explanation shows until the member says "Got it", and again when they ask for it.
  const showHow = exploring && profileSaved && (params.how === "1" || !jar.get("nm_how"));

  const showExtend = view.phase === "explore" && view.canExtend && (view.late || (view.gate?.inDays ?? 99) <= 3);

  // Every thread comes from a stored reaction, so the map moves only when the member does.
  const threads = buildThreads({ opportunities: all, reactions, portrait, chosenId: journey.chosen_id });
  const showMap = profileSaved && threads.ideas.length > 0;
  const reviewed = threads.reacted > 0;
  const paused = glance.state === "paused" || settings.engine_paused;

  return (
    <div className="page">
      <AutoRefresh active={makingPictures} everyMs={12000} times={40} />
      <AutoRefresh active={writingPortrait && showMap} />
      {picked ? (
        <TheOne
          opportunity={chosen}
          journey={journey}
          reactions={reactions}
          writing={writingPlan}
          done={view.phase === "done"}
        />
      ) : null}

      {testing ? (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="h3">
              Your finalists{" "}
              <span className="num font-medium text-tx2">
                · {finalists.length} of {WORKING_LIMIT}
              </span>
            </h2>
            <p className="sm">One thing a day on each.</p>
          </div>
          {finalists.length === 0 ? (
            <Empty title="No finalists left">
              Make one of the opportunities on your list a finalist, or go back to exploring.
            </Empty>
          ) : (
            finalists.map((o) => (
              <FinalistCard
                key={o.id}
                opportunity={o}
                questions={questions}
                reactions={reactions}
                canChoose
              />
            ))
          )}
        </section>
      ) : null}

      {exploring ? (
        <section id="next" className="flex scroll-mt-[76px] flex-col gap-3 md:scroll-mt-5">
          <NextAnchor id={cards[0]?.opportunity.id ?? "empty"} />
          {!profileSaved ? (
            <Empty title="Start with your profile">
              <p className="m-0">The engine needs to know what you are aiming for before it looks.</p>
              <Link href="/profile" className="btn bp mt-4">
                Go to My profile
              </Link>
            </Empty>
          ) : cards.length > 0 ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h1 className="h3 num">{!showAll && batch ? BRIEFS.newDay : JOURNEY.review(queue.length)}</h1>
                {queue.length > size ? (
                  <Link
                    href={showAll ? "/opportunities#next" : "/opportunities?all=1#next"}
                    className="text-[13px] font-semibold"
                  >
                    {showAll ? daily ? BRIEFS.title : "One at a time" : `See all ${queue.length}`}
                  </Link>
                ) : null}
              </div>
              {daily && shown.some(o => o.stage === "lead") ? <p className="sm">{BRIEFS.intro}</p> : null}
              <div className={compact ? "grid gap-4 lg:grid-cols-2 xl:grid-cols-3" : "flex flex-col gap-6"}>
                {cards.map(({ opportunity, sameMechanism }, i) => (
                  <OpportunityCard
                    key={opportunity.id}
                    opportunity={opportunity}
                    sameMechanism={sameMechanism}
                    goal={goalSet ? goal : null}
                    rules={rules}
                    say={i === 0 && asked ? say : null}
                    eager={i === 0}
                  />
                ))}
              </div>
            </>
          ) : !view.scouting ? (
            <Empty title="The search for new ideas is over">
              Day {view.exploreDays} has passed. Choose up to {WORKING_LIMIT} finalists from your list
              {view.canExtend ? `, or keep looking ${EXTEND_BY_DAYS} more days.` : "."}
            </Empty>
          ) : reviewed ? (
            <div className="relative isolate flex min-h-[260px] flex-col justify-end overflow-hidden rounded-[20px] bg-night p-6 text-white md:min-h-[340px] md:p-9">
              <CoverPhoto src="/horizon.webp" alt="" position="50% 30%" eager />
              <div className="absolute inset-0 -z-10 bg-linear-to-t from-night/90 via-night/15 to-transparent" aria-hidden />
              <div role="status">
                <h1 className="display text-[34px] leading-[1.05] md:text-[46px]">{JOURNEY.caught_up}</h1>
                <p className="mt-2 text-base">
                  {paused ? JOURNEY.paused : searching || researching.length > 0 ? JOURNEY.researching : JOURNEY.tomorrow}
                </p>
              </div>
            </div>
          ) : paused ? (
            <Empty title="Nothing ready yet">{JOURNEY.paused}</Empty>
          ) : researching.length > 0 ? (
            <Empty title="The first dossiers are being researched">
              Each one shows up here when its dossier is ready, usually within the hour.
            </Empty>
          ) : searching ? (
            <Empty title="The engine is looking now">
              Ideas appear here once they pass the review. You can close this page and come back later.
            </Empty>
          ) : (
            <Empty title="Nothing ready yet">
              The engine looks every night and uses your reasons to decide what to bring. You can also
              start a round from the <Link href="/engine">Engine</Link> page.
            </Empty>
          )}
        </section>
      ) : null}

      {exploring ? (
        <KeptList
          kept={kept}
          finalists={finalists}
          reactions={reactions}
          sub={`Ideas worth revisiting, even if you only liked one part. Choose up to ${WORKING_LIMIT} finalists.`}
        />
      ) : null}

      {testing && kept.length > 0 ? (
        <KeptList
          kept={kept}
          finalists={finalists}
          showFinalists={false}
          reactions={reactions}
          sub="Kept, but not finalists."
        />
      ) : null}

      {testing && waiting.length > 0 ? (
        <p className="sm">
          <b className="num text-tx">{waiting.length}</b>{" "}
          {waiting.length === 1 ? "opportunity" : "opportunities"} you never reacted to{" "}
          {waiting.length === 1 ? "is" : "are"} still here.{" "}
          <Link href="/opportunities?all=1">See {waiting.length === 1 ? "it" : "them"}</Link>
        </p>
      ) : null}

      {testing && showAll && cards.length > 0 ? (
        <div className="flex flex-col gap-6">
          {cards.map(({ opportunity, sameMechanism }) => (
            <OpportunityCard
              key={opportunity.id}
              opportunity={opportunity}
              sameMechanism={sameMechanism}
              goal={goalSet ? goal : null}
              rules={rules}
            />
          ))}
        </div>
      ) : null}

      {exploring && view.scouting && researching.length > 0 ? (
        <section className="card flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="h3">
              In research{" "}
              <span className="num font-medium text-tx2">
                · {researching.length} {researching.length === 1 ? "lead" : "leads"}
              </span>
            </h2>
            <Link href="/engine" className="text-[13px] font-semibold">
              See how the research runs
            </Link>
          </div>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {researching.map((lead) => (
              <li key={lead.id} className="sm flex flex-wrap items-center gap-x-2 gap-y-1 break-words">
                <Link href={`/opportunities/${lead.id}`} className="text-tx2 hover:text-tx">
                  {lead.title}
                </Link>
                {lead.lead.lane ? <Pill tone="dim">{LANE_LABEL[lead.lead.lane]}</Pill> : null}
              </li>
            ))}
          </ul>
          <p className="sm">
            Each one shows up when its dossier is ready.
          </p>
        </section>
      ) : null}

      {experiment ? <Experiments experiment={experiment} /> : null}

      <JourneyBar
        view={view}
        journey={journey}
        goal={goalSet ? goal : null}
        enough={enough}
        map={showMap ? (
          <ThreadsMap data={threads} searching={searching && view.scouting} writing={writingPortrait} />
        ) : null}
      >
        {view.phase === "not_started" && profileSaved ? <StartPanel action={journey.action} /> : null}
        {view.phase === "explore" ? (
          <>
            {showExtend ? (
              <form action={extendExploreAction}>
                <SubmitButton className="btn bg" pendingLabel="Saving">
                  Keep looking {EXTEND_BY_DAYS} more days
                </SubmitButton>
              </form>
            ) : null}
            {finalists.length > 0 ? (
              <form action={confirmFinalistsAction}>
                <SubmitButton className="btn bp" pendingLabel="Saving">
                  {JOURNEY.finalists}
                  <span className="num font-medium opacity-80">· {finalists.length}</span>
                </SubmitButton>
              </form>
            ) : (
              <span className="sm">
                <b className="num text-tx">{kept.length}</b> on your list. Make up to {WORKING_LIMIT} of
                them finalists.
              </span>
            )}
          </>
        ) : null}
        {testing ? (
          <>
            {view.day <= view.exploreDays ? (
              <form action={reopenExploreAction}>
                <SubmitButton className={LINK_BUTTON}>Back to exploring</SubmitButton>
              </form>
            ) : null}
            <Link href="/working" className="btn bs">
              Open {NAV.working}
            </Link>
          </>
        ) : null}
      </JourneyBar>

      {exploring && profileSaved ? (
        showHow ? (
          <HowItWorks
            daily={daily}
            perNight={settings.dossiers_per_night}
            pile={WAITING_PILE}
            exploreDays={view.exploreDays}
            emailOn={emailEnabled()}
          />
        ) : (
          <form action={showHowAction}>
            <SubmitButton className={LINK_BUTTON}>{HOW_REOPEN}</SubmitButton>
          </form>
        )
      ) : null}
    </div>
  );
}
