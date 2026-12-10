import Link from "next/link";
import type { ReactNode } from "react";
import { OpportunityCard } from "@/components/opportunity/opportunity-card";
import { Empty, PageHeader, Pill, money } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { getEngineGlance, getProfile, listOpportunities } from "@/lib/db";
import { WORKING_LIMIT, type Opportunity } from "@/lib/types";
import { LANE_LABEL, NO_QUOTA_NOTE } from "@/lib/vocab";

export const metadata = { title: "Opportunities" };

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);

/** Unseen first, then the most recently ready. */
function byNewest(a: Opportunity, b: Opportunity): number {
  const unseen = Number(!b.seen_at) - Number(!a.seen_at);
  if (unseen !== 0) return unseen;
  return time(b.ready_at ?? b.created_at) - time(a.ready_at ?? a.created_at);
}

function Figure({
  label,
  value,
  sub,
  href,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <p className="lbl">{label}</p>
      <span className="num text-[22px] leading-7 font-bold">{value}</span>
      {sub ? <span className="sm num">{sub}</span> : null}
    </>
  );
  const className = "card flex flex-col gap-1 px-5 py-4";
  return href ? (
    <Link href={href} className={className} style={{ color: "#F2F4F7" }}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

export default async function OpportunitiesPage() {
  await requireMember();
  const [all, stored, glance] = await Promise.all([
    listOpportunities(["ready", "researching", "working", "set_aside"]),
    getProfile(),
    getEngineGlance(),
  ]);

  const ready = all.filter((o) => o.status === "ready").sort(byNewest);
  const researching = all.filter((o) => o.status === "researching");
  const working = all.filter((o) => o.status === "working");
  const setAside = all.filter((o) => o.status === "set_aside");
  const unseen = ready.filter((o) => !o.seen_at).length;
  const inMarket = working.filter((o) => o.stage === "in_market").length;

  const profileSaved = Boolean(stored.completed_at);
  const goal = profileSaved ? stored.profile.annual_income_goal : null;
  const enough = stored.profile.enough_income;
  const goalSet = goal != null && goal > 0;

  // The note goes on every card after the first one with the same mechanism.
  const seenMechanisms = new Set<string>();
  const cards = ready.map((opportunity) => {
    const key = opportunity.mechanism.trim().toLowerCase();
    const sameMechanism = key.length > 0 && seenMechanisms.has(key);
    if (key) seenMechanisms.add(key);
    return { opportunity, sameMechanism };
  });

  const byMechanism = new Map<string, number>();
  for (const lead of researching) {
    const name = lead.mechanism.trim() || "Not sorted yet";
    byMechanism.set(name, (byMechanism.get(name) ?? 0) + 1);
  }
  const mechanismChips = [...byMechanism.entries()].sort((a, b) => b[1] - a[1]);
  const startedBefore = working.length + setAside.length > 0;

  return (
    <div className="page">
      <PageHeader
        title="Opportunities"
        sub="What you would do, why it pays, and what is still unknown. The rest is in each dossier."
      />

      <div
        className="grid gap-4"
        style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}
      >
        <Figure
          label="Ready for you"
          value={ready.length}
          sub={ready.length === 0 ? "Nothing yet" : unseen > 0 ? `${unseen} new` : "None new"}
        />
        <Figure
          label="Your goal"
          href="/profile"
          value={goalSet ? `${money(goal)} a year` : "Not set yet"}
          sub={
            goalSet ? (
              enough != null && enough > 0 ? (
                `Enough: ${money(enough)}`
              ) : undefined
            ) : (
              <span className="font-semibold text-brandtx">Set it in My profile</span>
            )
          }
        />
        <Figure
          label="Working on"
          href="/working"
          value={`${working.length} of ${WORKING_LIMIT}`}
          sub={inMarket > 0 ? `${inMarket} in the market` : undefined}
        />
      </div>

      {cards.length > 0 ? (
        <div className="flex flex-col gap-4">
          {cards.map(({ opportunity, sameMechanism }) => (
            <OpportunityCard
              key={opportunity.id}
              opportunity={opportunity}
              workingCount={working.length}
              sameMechanism={sameMechanism}
              goal={goalSet ? goal : null}
            />
          ))}
        </div>
      ) : !profileSaved ? (
        <Empty title="Start with your profile">
          <p className="m-0">
            The engine needs to know what you are aiming for before it looks.
          </p>
          <Link href="/profile" className="btn bp mt-4">
            Go to My profile
          </Link>
        </Empty>
      ) : researching.length > 0 ? (
        <Empty
          title={
            startedBefore
              ? "More dossiers are being researched"
              : "The first dossiers are being researched"
          }
        >
          They show up here one by one, as each is ready. Usually within the hour.
        </Empty>
      ) : glance.state === "working" ? (
        <Empty title="The engine is looking now">
          The first leads appear in a few minutes, under In research. Each one shows up here when
          its dossier is ready. You can close this page: nothing depends on it staying open.
        </Empty>
      ) : (
        <Empty title="Nothing ready yet">
          The engine looks every night. You can also start a round from the{" "}
          <Link href="/engine">Engine</Link> page.
        </Empty>
      )}

      {researching.length > 0 ? (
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
          <div className="flex flex-wrap gap-2">
            {mechanismChips.map(([name, count]) => (
              <Pill key={name} tone="dim">
                <span className="num">
                  {name} · {count}
                </span>
              </Pill>
            ))}
          </div>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {researching.map((lead) => (
              <li key={lead.id} className="sm break-words">
                <Link href={`/opportunities/${lead.id}`} className="text-tx2 hover:text-tx">
                  {lead.title}
                </Link>
                {lead.lead.lane ? (
                  <span className="text-[12px] leading-4 text-tx3">
                    {" "}
                    · {LANE_LABEL[lead.lead.lane]}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="sm">{NO_QUOTA_NOTE}</p>
        </section>
      ) : null}
    </div>
  );
}
