/** Shown while the list or a dossier loads. Quiet blocks in the shape of the page. */
export default function Loading() {
  return (
    <div className="page" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-s2" />
      <div
        className="grid gap-4"
        style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}
      >
        <div className="card h-[92px] animate-pulse" />
        <div className="card h-[92px] animate-pulse" />
        <div className="card h-[92px] animate-pulse" />
      </div>
      <div className="card h-[260px] animate-pulse" />
      <div className="card h-[260px] animate-pulse" />
    </div>
  );
}
