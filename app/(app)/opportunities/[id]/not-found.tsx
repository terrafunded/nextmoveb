import Link from "next/link";
import { Empty } from "@/components/ui";

export default function DossierNotFound() {
  return (
    <div className="page">
      <Empty title="This opportunity is not here">
        <p className="m-0">It may have been removed, or the link is incomplete.</p>
        <Link href="/opportunities" className="btn bs mt-4">
          Back to Opportunities
        </Link>
      </Empty>
    </div>
  );
}
