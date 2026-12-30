import Link from "next/link";
import { expandIdeaAction } from "@/app/(app)/actions";
import { AutoRefresh } from "@/components/journey/auto-refresh";
import { SubmitButton } from "@/components/dossier/controls";
import type { Opportunity } from "@/lib/types";
import { BRIEFS, briefMarket, LANE_LABEL } from "@/lib/vocab";
import { SourceLink } from "./source-link";
import { CardFooter } from "./card-footer";
import type { Verdict } from "@/components/journey/reaction-form";

type Info = { status: string; reason?: string };
export function IdeaBrief({
  o,
  say = null,
  detail,
}: {
  o: Opportunity;
  say?: Verdict | null;
  detail?: Info;
}) {
  const { lead } = o;
  const buyer = lead.first_buyer ?? lead.test_plan;
  const market = briefMarket(lead);
  const href = "/opportunities/" + o.id;
  return (
    <article className="@container flex min-w-0 flex-col overflow-hidden rounded-[20px] border border-line bg-s1 shadow-sm">
      <div className="flex grow flex-col gap-4 px-5 py-5 @2xl:gap-5 @2xl:px-8 @2xl:py-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="pill bg-brandsoft text-brandtx">
            {lead.lane ? LANE_LABEL[lead.lane] : BRIEFS.preview}
          </span>
          <span className="cap">{o.industry}</span>
        </div>
        <h2 className="display m-0 text-[22px] leading-[1.14] break-words @2xl:text-[30px]">
          {detail ? (
            o.title
          ) : (
            <Link href={href} className="text-tx hover:text-brandtx">
              {o.title}
            </Link>
          )}
        </h2>
        <div className="grid gap-4 text-[15px] leading-[1.45] break-words @2xl:grid-cols-2">
          <div>
            <p className="cap mb-1">{BRIEFS.fit}</p>
            {lead.pitch}
          </div>
          <div>
            <p className="cap mb-1">{BRIEFS.work}</p>
            {lead.you_would}
          </div>
          <div>
            <p className="cap mb-1">{BRIEFS.buyer}</p>
            <p className="m-0 font-semibold">{buyer?.role}</p>
            {lead.client_pays_for}
            {lead.test_plan ? <p className="mt-1 mb-0">{lead.you_get_paid}</p> : null}
          </div>
          <div>
            <p className="cap mb-1">{lead.test_plan ? BRIEFS.signal : BRIEFS.evidence}</p>
            {market.observation} <SourceLink source={lead.sources[0]} label={BRIEFS.terms} />
            <p className="mt-1 mb-0 text-[13px] text-tx2">{market.note}</p>
          </div>
          {lead.test_plan && lead.why_it_pays ? (
            <div className="@2xl:col-span-2">
              <p className="cap mb-1">{BRIEFS.outside}</p>
              {lead.why_it_pays}
            </div>
          ) : null}
          <div>
            <p className="cap mb-1">{BRIEFS.risk}</p>
            {lead.unknown}
          </div>
          <div>
            <p className="cap mb-1">{BRIEFS.test}</p>
            {buyer?.test} <SourceLink source={lead.first_buyer?.source} label={BRIEFS.route} />
            {!lead.first_buyer && lead.test_plan ? (
              <p className="mt-1 mb-0 text-[13px] text-tx2">{BRIEFS.accessOpen}</p>
            ) : null}
          </div>
        </div>
        {detail ? (
          <div className="flex flex-col gap-3 border-t border-line pt-4 text-[15px] leading-6">
            <p className="m-0">
              {lead.partner_would} {lead.test_plan ? null : lead.you_get_paid}
            </p>
            <p className="m-0">
              {buyer?.trigger} {buyer?.route}
            </p>
            <div>
              <p className="cap mb-1">{BRIEFS.commercialTest}</p>
              {buyer?.signal}
            </div>
            <p className="m-0">{lead.growth}</p>
            {detail.status === "processing" ? (
              <div role="status" className="sm">
                <AutoRefresh active everyMs={15000} times={40} />
                {BRIEFS.checking}
              </div>
            ) : detail.status === "reject" ? (
              <div className="rounded-xl bg-warn/10 p-4">
                <strong>{BRIEFS.declined}</strong>
                <p className="mb-0">{detail.reason}</p>
              </div>
            ) : detail.status === "failed" ? (
              <p className="sm">{BRIEFS.failed}</p>
            ) : o.status === "ready" && detail.status === "available" ? (
              <form action={expandIdeaAction}>
                <input type="hidden" name="id" value={o.id} />
                <SubmitButton className="btn bp" pendingLabel="Requesting research">
                  {BRIEFS.request}
                </SubmitButton>
              </form>
            ) : null}
          </div>
        ) : null}
      </div>
      {!o.kept_at && o.status === "ready" ? (
        <CardFooter id={o.id} initial={say} brief detail={!!detail} />
      ) : null}
    </article>
  );
}
