import { PageHeader } from "@/components/ui";

export default function Loading() {
  return (
    <div className="page" aria-busy="true">
      <PageHeader
        title="Working on"
        sub="Up to 5 at a time. Each one moves by evidence, then by what happens in the market."
      />
      <div className="card h-[132px] animate-pulse" />
      <div className="card h-[220px] animate-pulse" />
    </div>
  );
}
