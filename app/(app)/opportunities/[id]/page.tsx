import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { ArrowLeft } from "lucide-react";
import {
  CheckPanel,
  ContactPanel,
  DossierActions,
  MilestonesPanel,
  NotesPanel,
  QuestionsPanel,
} from "@/components/dossier/panels";
import { SaidPanel } from "@/components/journey/said";
import { LocalTime } from "@/components/local-time";
import {
  Effort,
  LeadBlock,
  Money,
  RulesToCheck,
  SixQuestions,
  Sources,
  TryCost,
  UncertainAndLadder,
  WhoDoesWhat,
  WhoTried,
  Work,
} from "@/components/opportunity/dossier-sections";
import { IndustryPill, LanePill, rulesOf } from "@/components/opportunity/pills";
import { Pill } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import {
  countOpportunities,
  getJourney,
  getOpportunity,
  getProfile,
  listNotes,
  listQuestions,
  listReactions,
  updateOpportunity,
} from "@/lib/db";
import { viewJourney } from "@/lib/journey";
import { NEW_CATEGORY_PILL, STAGE_LABEL } from "@/lib/vocab";

export const metadata = { title: "Dossier" };

export default async function DossierPage({ params }: { params: Promise<{ id: string }> }) {
  await requireMember();
  const { id } = await params;
  const opportunity = await getOpportunity(id);
  if (!opportunity || opportunity.status === "rejected") notFound();

  const [questions, notes, counts, stored, reactions, journey] = await Promise.all([
    listQuestions(opportunity.id),
    listNotes(opportunity.id),
    countOpportunities(),
    getProfile(),
    listReactions({ opportunityId: opportunity.id, limit: 40 }),
    getJourney(),
  ]);
  const view = viewJourney(journey);
  const isTheOne = journey.chosen_id === opportunity.id;

  const researching = opportunity.status === "researching";

  // "New" ends the first time the finished dossier is opened. Not part of the response.
  if (!researching && !opportunity.seen_at) {
    after(async () => {
      try {
        await updateOpportunity(opportunity.id, { seen_at: new Date().toISOString() });
      } catch (error) {
        console.error("mark seen failed", error instanceof Error ? error.message : error);
      }
    });
  }

  const backToWorking = opportunity.status === "working";
  const setAside = opportunity.status === "set_aside";
  const { dossier, card } = opportunity;
  const goal = stored.completed_at ? stored.profile.annual_income_goal : null;

  return (
    <div className="page">
      <div>
        <Link
          href={backToWorking ? "/working" : "/opportunities"}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold"
        >
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
          {backToWorking ? "Back to Finalists" : "Back to Opportunities"}
        </Link>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-2" style={{ flex: "1 1 480px" }}>
          <div className="flex flex-wrap items-center gap-2">
            <LanePill lane={opportunity.lead.lane} />
            {opportunity.mechanism ? <Pill tone="dim">{opportunity.mechanism}</Pill> : null}
            {opportunity.industry ? <IndustryPill>{opportunity.industry}</IndustryPill> : null}
            <Pill tone="blue">{STAGE_LABEL[opportunity.stage]}</Pill>
            {opportunity.new_mechanism ? <Pill tone="blueLine">{NEW_CATEGORY_PILL}</Pill> : null}
            {isTheOne ? (
              <Pill tone="green">The one you picked</Pill>
            ) : opportunity.status === "working" ? (
              <Pill tone="green">Finalist</Pill>
            ) : opportunity.status === "ready" && opportunity.kept_at ? (
              <Pill tone="blue">On your list</Pill>
            ) : null}
            {setAside ? <Pill tone="amber">Set aside</Pill> : null}
          </div>
          <h1 className="m-0 text-[24px] leading-[30px] font-bold tracking-[-0.02em] break-words md:text-[30px] md:leading-9">
            {opportunity.title}
          </h1>
          {setAside ? (
            <p className="sm max-w-[720px] break-words">
              <b className="text-tx">Set aside</b>
              {opportunity.set_aside_at ? (
                <>
                  {" "}
                  <LocalTime iso={opportunity.set_aside_at} mode="date" />
                </>
              ) : null}
              {opportunity.set_aside_reason ? <> · {opportunity.set_aside_reason}</> : null}
            </p>
          ) : null}
        </div>
        {researching ? null : (
          <DossierActions
            opportunity={opportunity}
            workingCount={counts.working}
            canChoose={view.started && !journey.chosen_id}
          />
        )}
      </div>

      {opportunity.new_evidence_note ? (
        <p
          className="m-0 rounded-lg px-4 py-3 text-[14px] leading-5 break-words"
          style={{ background: "#0F1A28", color: "#4DA3FF" }}
        >
          <b>New evidence.</b> {opportunity.new_evidence_note}
        </p>
      ) : null}

      {researching ? (
        <LeadBlock lead={opportunity.lead} />
      ) : (
        <>
          <WhoDoesWhat who={dossier.who_does_what} />

          <div className="flex flex-wrap items-start gap-6">
            <div className="flex min-w-0 flex-col gap-6" style={{ flex: "3 1 480px" }}>
              <SixQuestions answers={dossier.six_questions} />
              <Money money={dossier.money} goal={goal} />
              <Work work={dossier.work} />
              <TryCost cost={dossier.try_cost} />
              <Effort effort={dossier.effort} />
              <WhoTried attempts={dossier.who_tried} />
              <RulesToCheck text={dossier.rules_to_check} />
              <Sources sources={dossier.sources} />
            </div>

            <div className="flex min-w-0 flex-col gap-6" style={{ flex: "2 1 340px" }}>
              <UncertainAndLadder
                uncertain={card.uncertain}
                away={card.away}
                fit={rulesOf(opportunity)}
                ladder={dossier.evidence_ladder}
              />
              <SaidPanel opportunity={opportunity} reactions={reactions} />
              <QuestionsPanel opportunity={opportunity} questions={questions} />
              <ContactPanel opportunity={opportunity} />
              <CheckPanel opportunity={opportunity} />
              <MilestonesPanel opportunity={opportunity} />
              <NotesPanel opportunity={opportunity} notes={notes} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
