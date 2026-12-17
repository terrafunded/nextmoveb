import { LocalTime } from "@/components/local-time";
import type { Opportunity, Reaction } from "@/lib/types";
import { INTEREST_LABEL } from "@/lib/vocab";
import { NoteControl } from "./controls";

const VERB: Record<Reaction["kind"], string> = {
  keep: "Kept",
  pass: "Passed",
  finalist: "Made a finalist",
  chosen: "Picked as the one",
  note: "Note",
  answer: "Answer",
  correction: "Correction",
};

/** Show mixed reactions without treating a reservation as a reason to save a card. */
export function FeedbackTags({
  reasons, concerns = [], passed = false,
}: {
  reasons: string[];
  concerns: string[];
  passed?: boolean;
}) {
  function group(items: string[], warning: boolean, label?: string) {
    if (!items.length) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {label ? <span className="text-[13px] font-medium text-tx2">{label}</span> : null}
        {items.map((item) => (
          <span
            key={item}
            className="ev h-auto min-h-[22px] max-w-full py-0.5 break-words whitespace-normal"
            style={warning
              ? { background: "color-mix(in srgb, var(--color-warn) 12%, transparent)", color: "var(--color-warn)" }
              : { background: "var(--color-brandsoft)", color: "var(--color-brandtx)" }}
          >
            {item}
          </span>
        ))}
      </div>
    );
  }
  return (
    <>
      {group(reasons, passed, concerns.length ? "What appealed" : undefined)}
      {group(concerns, true, "Concerns")}
    </>
  );
}

/**
 * What the member has said about one opportunity, newest first, and a line to
 * add what they think of it today. The engine reads all of it.
 */
export function SaidPanel({
  opportunity,
  reactions,
}: {
  opportunity: Opportunity;
  /** Reactions to this opportunity, newest first. */
  reactions: Reaction[];
}) {
  const open = opportunity.status === "ready" || opportunity.status === "working";
  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <div>
        <h2 className="h3">What you said about it</h2>
        <p className="sm">
          Your own words, day by day. They shape what the engine looks for and what it asks you.
        </p>
      </div>
      {reactions.length === 0 ? (
        <p className="sm">Nothing yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {reactions.map((r) => (
            <li
              key={r.id}
              className="flex flex-col gap-1 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0"
            >
              <span className="sm num">
                {r.day ? `Day ${r.day} · ` : ""}
                <LocalTime iso={r.created_at} mode="date" /> · {r.interest ? INTEREST_LABEL[r.interest] : VERB[r.kind]}
              </span>
              <FeedbackTags reasons={r.reasons} concerns={r.concerns} passed={r.kind === "pass"} />
              {r.line ? (
                <p className="m-0 text-[14px] leading-5 break-words">“{r.line}”</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {open ? <NoteControl id={opportunity.id} /> : null}
    </section>
  );
}
