import { Empty, PageHeader } from "@/components/ui";
import { requireMember } from "@/lib/auth";

export const metadata = { title: "Engine" };

export default async function Page() {
  await requireMember();
  return (
    <div className="page">
      <PageHeader title="Engine" />
      <Empty title="This section is being set up">It will be here shortly.</Empty>
    </div>
  );
}
