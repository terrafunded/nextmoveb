import type { Opportunity, Question } from "./types";

/** The one thing to do next on a finalist. The screen and the daily email both use it. */
export type NextStep = {
  kind: "send" | "answer" | "check" | "step";
  label: string;
  text: string;
  /** Path of the page where it is done. */
  path: string;
  /** For "send": the line to ask people the member knows for an introduction. */
  intro_ask?: string;
};

export function nextStepOf(o: Opportunity, questions: Question[]): NextStep {
  const path = `/opportunities/${o.id}`;
  const kit = o.contact_kit;
  if (kit && kit.message_draft && !o.contact_sent_at) {
    return {
      kind: "send",
      label: "Send the message that is drafted",
      text: kit.who,
      path: `${path}#contact`,
      intro_ask: kit.intro_ask || undefined,
    };
  }
  const mine = questions.find(
    (q) => q.opportunity_id === o.id && q.status === "open" && q.route === "you",
  );
  if (mine) return { kind: "answer", label: "Answer this", text: mine.text, path };
  if (!o.commercial_check.started_at) {
    return {
      kind: "check",
      label: "Start the commercial check",
      text: "Four questions, each with its own answer: the economics, your access, delivery and getting paid, and whether it runs without you.",
      path,
    };
  }
  return {
    kind: "step",
    label: "Next step",
    text: o.card.next_step.text || "Open the dossier to see what is next.",
    path,
  };
}
