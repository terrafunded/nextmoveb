import Link from "next/link";
import type { ReactNode } from "react";
import { money } from "@/components/ui";
import { WORKING_LIMIT } from "@/lib/types";

function Fact({
  label,
  value,
  sub,
  href,
  className: extra = "",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  href?: string;
  /** Extra classes, for the order of the facts on a phone. */
  className?: string;
}) {
  const body = (
    <>
      <dt className="cap">{label}</dt>
      <dd className="num m-0 flex flex-wrap items-baseline gap-x-2 text-[19px] leading-7 font-semibold text-tx">
        {value}
        {sub ? <span className="text-[13px] leading-[18px] font-medium text-tx2">{sub}</span> : null}
      </dd>
    </>
  );
  const className = `flex min-w-0 flex-col gap-0.5 ${extra}`;
  return href ? (
    <Link href={href} className={`${className} rounded-md hover:opacity-80`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

/** Title of the Opportunities page with its three facts, in one line instead of three boxes. */
export function OpportunitiesHead({
  ready,
  unseen,
  goal,
  enough,
  working,
  inMarket,
}: {
  ready: number;
  unseen: number;
  /** The yearly goal, when the profile has one. */
  goal: number | null;
  enough: number | null;
  working: number;
  inMarket: number;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6 border-b border-line pb-6">
      <div className="min-w-0">
        <h1 className="m-0 text-[28px] leading-9 font-[680] tracking-[-0.018em]">Opportunities</h1>
        <p className="mt-1.5 mb-0 max-w-[34em] text-[15px] leading-[22px] text-tx2">
          What you would do, why it pays, and what is still unknown. The rest is in each dossier.
        </p>
      </div>
      <dl className="m-0 flex flex-wrap gap-x-10 gap-y-4">
        <Fact
          label="Ready for you"
          value={ready}
          sub={
            ready === 0 ? (
              "Nothing yet"
            ) : unseen > 0 ? (
              <span className="text-brandtx">{unseen} new</span>
            ) : undefined
          }
        />
        <Fact
          label="Your goal"
          href="/profile"
          className="order-last md:order-none"
          value={goal ? `${money(goal)} a year` : "Not set yet"}
          sub={
            goal ? (
              enough != null && enough > 0 ? (
                `enough ${money(enough)}`
              ) : undefined
            ) : (
              <span className="text-brandtx">Set it in My profile</span>
            )
          }
        />
        <Fact
          label="Working on"
          href="/working"
          value={`${working} of ${WORKING_LIMIT}`}
          sub={inMarket > 0 ? `${inMarket} in the market` : undefined}
        />
      </dl>
    </header>
  );
}
