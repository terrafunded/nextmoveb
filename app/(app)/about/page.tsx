import Link from "next/link";
import { PortraitBlock } from "@/components/journey/portrait";
import { PageHeader } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { countReactions, getPortrait, listJobs } from "@/lib/db";
import { NAV } from "@/lib/vocab";

export const metadata = { title: NAV.about };

export default async function AboutPage({
  searchParams,
}: {
  searchParams: Promise<{ question?: string }>;
}) {
  await requireMember();
  const [params, portrait, total, jobs] = await Promise.all([
    searchParams,
    getPortrait(),
    countReactions(),
    listJobs({ statuses: ["queued", "running"] }),
  ]);

  return (
    <div className="page max-w-[52rem]">
      <PageHeader title={NAV.about}>
        <Link href="/opportunities" className="btn bs sm-btn">{NAV.opportunities}</Link>
      </PageHeader>
      <PortraitBlock
        portrait={portrait}
        total={total}
        writing={jobs.some(job => job.kind === "portrait")}
        openQuestion={params.question === "1"}
      />
    </div>
  );
}
