"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireMember } from "@/lib/auth";
import {
  addNote,
  addReaction,
  answerQuestionAsMember,
  changeFinalists,
  deleteNote,
  getJourney,
  getOpportunity,
  getQuestion,
  invalidatePortrait,
  requestExpansion,
  updateNote,
  updateOpportunity,
} from "@/lib/db";
import { kickWorker, reactionsChanged, requestContactKit, requestDossier } from "@/lib/engine";
import { viewJourney } from "@/lib/journey";
import { CHECK_KEYS, VERDICTS, type CheckKey, type Verdict } from "@/lib/types";
import { parseReaction } from "@/lib/feedback";

/**
 * Everything a member can do to an opportunity. Each action takes a FormData
 * with `id` (the opportunity id), so it works as <form action={...}>.
 * An optional `next` field is the path to go to afterwards.
 */

const now = () => new Date().toISOString();

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function done(formData: FormData, fallback?: string): void {
  revalidatePath("/", "layout");
  const next = text(formData, "next") || fallback;
  if (next && next.startsWith("/")) redirect(next);
}

async function load(formData: FormData) {
  await requireMember();
  const opportunity = await getOpportunity(text(formData, "id"));
  if (!opportunity) redirect("/opportunities");
  return opportunity;
}

/** Day of the 90 a reaction is given on. Null before the clock starts. */
async function today(): Promise<number | null> {
  const view = viewJourney(await getJourney());
  return view.started ? view.day : null;
}

/** The reasons the member tapped: every "reason" field of the form. */
function reasonsOf(formData: FormData): string[] {
  const seen = new Set<string>();
  const reasons: string[] = [];
  for (const raw of formData.getAll("reason")) {
    const reason = String(raw ?? "").trim().slice(0, 120);
    if (!reason || seen.has(reason.toLowerCase())) continue;
    seen.add(reason.toLowerCase());
    reasons.push(reason);
    if (reasons.length === 8) break;
  }
  return reasons;
}

/**
 * The portrait is written again when enough reactions are new. The job is queued
 * before the page renders, so the page can say it is being written; starting the
 * worker waits until the response is out.
 */
async function learnFromIt(urgent = false, wake = false): Promise<void> {
  if ((await reactionsChanged(urgent)) || wake) after(() => kickWorker());
}

/** Keep the list decision separate from how strongly the member feels about it. */
export async function reactAction(formData: FormData): Promise<"invalid" | "stale" | "saved" | "failed"> {
  const member = await requireMember();
  const feedback = parseReaction(formData);
  if (!feedback) return "invalid";
  const id = text(formData, "id");
  const { interest, reasons, line } = feedback;
  try {
    const result = await changeFinalists(interest === "pass" ? "pass" : "keep", id, {
      ...feedback,
      ...(interest === "pass" ? { reason: [...reasons, line].filter(Boolean).join(". ").slice(0, 300) } : {}),
      day: await today(),
      member_id: member.id,
    });
    // Refreshing a stale card would unmount its form before it can show
    // the conflict and preserve the member's unsaved explanation.
    if (result !== "ok") return "stale";
  } catch {
    return "failed";
  }
  await learnFromIt(false, interest !== "pass");
  // Only a dossier redirects. A reaction on the home page stays in the queue.
  revalidatePath("/", "layout");
  if (formData.has("next")) redirect(interest === "pass" ? "/opportunities" : `/opportunities/${id}`);
  return "saved";
}

/** The normal keep transition queues this atomically. This also allows
 * asking for research before a decision about the idea. */
export async function expandIdeaAction(formData: FormData): Promise<void> {
  await requireMember();
  const id = text(formData,"id");
  if (await requestExpansion(id)) after(() => kickWorker());
  revalidatePath("/", "layout");
  redirect("/opportunities/" + id);
}

/** "Make it a finalist". Up to three at a time. Fields: line (optional, why this one). */
export async function workOnAction(formData: FormData): Promise<void> {
  const member = await requireMember();
  const opportunity = await load(formData);
  if (opportunity.stage === "lead") return redirect("/opportunities/" + opportunity.id);
  const result = await changeFinalists("finalist", opportunity.id, {
    line: text(formData, "line").slice(0, 400),
    day: await today(),
    member_id: member.id,
  });
  if (result === "full") redirect("/working?limit=1");
  if (result !== "ok") return done(formData, "/opportunities");
  await learnFromIt();
  if (!opportunity.contact_kit) {
    await requestContactKit(opportunity.id);
    await kickWorker();
  }
  done(formData, "/working");
}

/** "Not for me" and "Set aside". The reason stays with the opportunity. */
export async function setAsideAction(formData: FormData): Promise<void> {
  const member = await requireMember();
  const opportunity = await load(formData);
  const tapped = reasonsOf(formData);
  const other = text(formData, "other").slice(0, 300);
  const reason = other || tapped.join(". ") || "Not my thing";
  const result = await changeFinalists("aside", opportunity.id, {
    reason: reason.slice(0, 300),
    reasons: other ? [] : tapped,
    line: other,
    day: await today(),
    member_id: member.id,
  });
  if (result !== "ok") return done(formData);
  await learnFromIt();
  done(formData);
}

/** "Bring back" and "Review again". It returns to Opportunities, to be reacted to again. */
export async function bringBackAction(formData: FormData): Promise<void> {
  const opportunity = await load(formData);
  if (await changeFinalists("bring_back", opportunity.id) === "ok") {
    await invalidatePortrait();
    await learnFromIt(true);
  }
  done(formData);
}

/** One line on what the member thinks of a finalist today. Field: line. */
export async function noteOnAction(formData: FormData): Promise<void> {
  const member = await requireMember();
  const opportunity = await load(formData);
  const line = text(formData, "line").slice(0, 400);
  if (!line) return done(formData);
  await addReaction({
    kind: "note",
    opportunity_id: opportunity.id,
    line,
    day: await today(),
    member_id: member.id,
  });
  await learnFromIt();
  done(formData);
}

/** "Start a commercial check". Starts working on it first when needed. */
export async function startCheckAction(formData: FormData): Promise<void> {
  const opportunity = await load(formData);
  if (opportunity.stage === "lead") return redirect("/opportunities/" + opportunity.id);
  const result = await changeFinalists("check", opportunity.id);
  if (result === "full") redirect("/working?limit=1");
  if (result !== "ok") return done(formData, "/opportunities");
  if (!opportunity.contact_kit) {
    await requestContactKit(opportunity.id);
    await kickWorker();
  }
  done(formData, `/opportunities/${opportunity.id}`);
}

/** One of the three verdicts. Fields: key (economics | access | execution), verdict, note. */
export async function setVerdictAction(formData: FormData): Promise<void> {
  const opportunity = await load(formData);
  const key = text(formData, "key") as CheckKey;
  const verdict = text(formData, "verdict") as Verdict;
  if (!CHECK_KEYS.includes(key) || !VERDICTS.includes(verdict)) return done(formData);

  const check = {
    ...opportunity.commercial_check,
    started_at: opportunity.commercial_check.started_at ?? now(),
    [key]: { verdict, note: text(formData, "note").slice(0, 600) },
  };
  const allYes = CHECK_KEYS.every((k) => check[k].verdict === "yes");
  await updateOpportunity(opportunity.id, {
    commercial_check: allYes ? { ...check, finished_at: check.finished_at ?? now() } : check,
    stage:
      allYes && opportunity.stage !== "paid"
        ? "in_market"
        : opportunity.stage === "in_market" && !allYes
          ? "commercial_check"
          : opportunity.stage === "dossier" || opportunity.stage === "lead"
            ? "commercial_check"
            : opportunity.stage,
  });
  done(formData);
}

/**
 * Closes a check that did not end in three "Yes".
 * Fields: tag (worth_another_check | dropped), line (one sentence with the reason).
 */
export async function finishCheckAction(formData: FormData): Promise<void> {
  const opportunity = await load(formData);
  const tag: "dropped" | "worth_another_check" =
    text(formData, "tag") === "dropped" ? "dropped" : "worth_another_check";
  const line = text(formData, "line").slice(0, 400);
  const check = { ...opportunity.commercial_check, finished_at: now(), result: { tag, line } };
  if (tag === "dropped") {
    const result = await changeFinalists("drop", opportunity.id, {
      reason: line ? `Dropped: ${line}` : "Dropped after a commercial check",
      line,
    });
    if (result === "ok") {
      await invalidatePortrait();
      await learnFromIt(true);
    }
  } else {
    await updateOpportunity(opportunity.id, { commercial_check: check, stage: "dossier" });
  }
  done(formData);
}

/** Marks or unmarks a milestone. Field: n (1 to 4). The fourth one is the first payment. */
export async function toggleMilestoneAction(formData: FormData): Promise<void> {
  const opportunity = await load(formData);
  const n = Number(text(formData, "n"));
  if (![1, 2, 3, 4].includes(n)) return done(formData);
  const milestones = opportunity.milestones.map((m) =>
    m.n === n ? { ...m, done_at: m.done_at ? null : now() } : m,
  );
  const paid = Boolean(milestones.find((m) => m.n === 4)?.done_at);
  await updateOpportunity(opportunity.id, {
    milestones,
    stage: paid ? "paid" : opportunity.stage === "paid" ? "in_market" : opportunity.stage,
  });
  done(formData);
}

/** "Mark as sent" on Your next contact. Sending it again clears the mark. */
export async function markContactSentAction(formData: FormData): Promise<void> {
  const opportunity = await load(formData);
  await updateOpportunity(opportunity.id, {
    contact_sent_at: opportunity.contact_sent_at ? null : now(),
  });
  done(formData);
}

/** The member answers an open question. Fields: question_id, answer. */
export async function answerQuestionAction(formData: FormData): Promise<void> {
  const opportunity = await load(formData);
  if (opportunity.stage === "lead") return done(formData);
  const question = await getQuestion(text(formData, "question_id"));
  const answer = text(formData, "answer").slice(0, 2000);
  if (!question || question.opportunity_id !== opportunity.id || !answer) return done(formData);
  await answerQuestionAsMember(question.id, answer);
  await requestDossier(opportunity.id, { refresh: true });
  await kickWorker();
  done(formData);
}

/** "I know this business": what the member knows goes into the dossier. Field: body. */
export async function iKnowThisAction(formData: FormData): Promise<void> {
  const member = await requireMember();
  const opportunity = await load(formData);
  const body = text(formData, "body").slice(0, 4000);
  if (!body || opportunity.stage === "lead") return done(formData);
  await addNote({ opportunity_id: opportunity.id, body, kind: "knowledge", author_id: member.id });
  await requestDossier(opportunity.id, { refresh: true });
  await kickWorker();
  done(formData);
}

// ---------- notes ----------

/** Field: body. */
export async function addNoteAction(formData: FormData): Promise<void> {
  const member = await requireMember();
  const opportunity = await load(formData);
  const body = text(formData, "body").slice(0, 4000);
  if (body) await addNote({ opportunity_id: opportunity.id, body, author_id: member.id });
  done(formData);
}

/** Fields: note_id, body. */
export async function editNoteAction(formData: FormData): Promise<void> {
  await requireMember();
  const body = text(formData, "body").slice(0, 4000);
  if (body) await updateNote(text(formData, "note_id"), { body });
  done(formData);
}

/** Fields: note_id, pinned ("true" | "false"). */
export async function pinNoteAction(formData: FormData): Promise<void> {
  await requireMember();
  await updateNote(text(formData, "note_id"), { pinned: text(formData, "pinned") === "true" });
  done(formData);
}

/** Field: note_id. */
export async function deleteNoteAction(formData: FormData): Promise<void> {
  await requireMember();
  await deleteNote(text(formData, "note_id"));
  done(formData);
}
