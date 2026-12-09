import { Empty, PageHeader } from "@/components/ui";
import { requireMember } from "@/lib/auth";

export const metadata = { title: "Working on" };

export default async function Page() {
  await requireMember();
  return (
    <div className="page">
      <PageHeader title="Working on" />
      <Empty title="This section is being set up">It will be here shortly.</Empty>
    </div>
  );
}
