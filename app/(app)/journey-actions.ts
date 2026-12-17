"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireMember } from "@/lib/auth";
import {
  addReaction,
  getJourney,
  getOpportunity,
  getPortrait,
  invalidatePortrait,
  listOpportunities,
  saveJourney,
  savePortrait,
  changeFinalists,
} from "@/lib/db";
import { kickWorker, reactionsChanged, requestContactKit, requestLaunchPlan } from "@/lib/engine";
import { EXTEND_BY_DAYS, MAX_EXPLORE_DAYS, viewJourney } from "@/lib/journey";

/**
 * The 90 days: starting the clock, moving from one stage to the next, and what
 * the member says about the portrait of what they want.
 */

const now = () => new Date().toISOString();

function text(formData: FormData, key: string, max = 400): string {
  return String(formData.get(key) ?? "")
    .trim()
    .slice(0, max);
}

function refresh(): void {
  revalidatePath("/", "layout");
}

/** "Start my 90 days". Field: action (what taking action means by day 90). */
export async function startJourneyAction(formData: FormData): Promise<void> {
  await requireMember();
  const journey = await getJourney();
  if (!journey.started_at) {
    await saveJourney({
      ...journey,
      started_at: now(),
      action: text(formData, "action", 300) || journey.action,
    });
  }
  refresh();
  redirect("/opportunities");
}

/** Changes what "taking action" means. Field: action. */
export async function setActionAction(formData: FormData): Promise<void> {
  await requireMember();
  const action = text(formData, "action", 300);
  if (action) await saveJourney({ ...(await getJourney()), action });
  refresh();
}

/** "These are my finalists". Testing starts, and the search for new ideas ends. */
export async function confirmFinalistsAction(): Promise<void> {
  await requireMember();
  const journey = await getJourney();
  if (journey.started_at && !journey.finalists_at) {
    const working = await listOpportunities(["working"]);
    if (working.length > 0) await saveJourney({ ...journey, finalists_at: now() });
  }
  refresh();
  redirect("/working");
}

/** "Back to exploring": undoes "These are my finalists" while nothing was picked. */
export async function reopenExploreAction(): Promise<void> {
  await requireMember();
  const journey = await getJourney();
  if (journey.finalists_at && !journey.chosen_id) {
    await saveJourney({ ...journey, finalists_at: null });
  }
  refresh();
  redirect("/opportunities");
}

/** "Keep looking 10 more days". The last day of the 90 does not move. */
export async function extendExploreAction(): Promise<void> {
  await requireMember();
  const journey = await getJourney();
  const view = viewJourney(journey);
  if (view.phase === "explore" && view.canExtend) {
    // From today when the stage is already over, so the extra days are real days.
    const from = Math.max(view.exploreDays, view.day - 1);
    await saveJourney({
      ...journey,
      explore_days: Math.min(from + EXTEND_BY_DAYS, MAX_EXPLORE_DAYS),
    });
  }
  refresh();
}

/**
 * "This is the one". The other finalists are set aside and can come back.
 * Fields: id, line (optional, why this one).
 */
export async function chooseAction(formData: FormData): Promise<void> {
  const member = await requireMember();
  const opportunity = await getOpportunity(text(formData, "id", 60));
  const journey = await getJourney();
  if (!opportunity || !journey.started_at || journey.chosen_id || opportunity.status !== "working") {
    redirect("/opportunities");
  }
  const result = await changeFinalists("choose", opportunity.id, {
    line: text(formData, "line"),
    day: viewJourney(journey).day,
    member_id: member.id,
  });
  if (result !== "ok") redirect("/opportunities");

  await requestLaunchPlan(opportunity.id);
  if (!opportunity.contact_kit) {
    await requestContactKit(opportunity.id);
    await kickWorker();
  }
  if (await reactionsChanged()) after(() => kickWorker());
  refresh();
  redirect("/opportunities");
}

/** "Change my mind": the choice is undone and the other finalists come back. */
export async function reopenChoiceAction(): Promise<void> {
  await requireMember();
  const journey = await getJourney();
  if (journey.chosen_id && !journey.done_at) {
    if (await changeFinalists("reopen", journey.chosen_id) === "ok") {
      await invalidatePortrait();
      if (await reactionsChanged(true)) after(() => kickWorker());
    }
  }
  refresh();
  redirect("/working");
}

/** "I am taking action". The clock stops. */
export async function actionDoneAction(): Promise<void> {
  await requireMember();
  const journey = await getJourney();
  if (journey.chosen_id && !journey.done_at) await changeFinalists("done", journey.chosen_id);
  refresh();
}

/** Undoes "I am taking action". */
export async function actionNotDoneAction(): Promise<void> {
  await requireMember();
  const journey = await getJourney();
  if (journey.chosen_id && journey.done_at) await changeFinalists("undo_done", journey.chosen_id);
  refresh();
}

// ---------- what you want ----------

/** "This sounds like me". */
export async function approvePortraitAction(formData: FormData): Promise<void> {
  await requireMember();
  const portrait = await getPortrait();
  if (portrait.text && formData.get("updated_at") === (portrait.updated_at ?? "")) {
    await savePortrait({ ...portrait, approved_at: now() }, portrait.updated_at);
  }
  refresh();
}

/** "Not quite": the member says what is off, and the portrait is written again. Field: line. */
export async function correctPortraitAction(formData: FormData): Promise<void> {
  const member = await requireMember();
  const line = text(formData, "line");
  if (!line) return refresh();
  const [portrait, journey] = await Promise.all([getPortrait(), getJourney()]);
  const view = viewJourney(journey);
  await addReaction({
    kind: "correction",
    line,
    day: view.started ? view.day : null,
    member_id: member.id,
  });
  await savePortrait({ ...portrait, approved_at: null, updated_at: now() }, portrait.updated_at);
  if (await reactionsChanged(true)) after(() => kickWorker());
  refresh();
}

/** The member answers the question the portrait asks. Field: line. */
export async function answerPortraitAction(formData: FormData): Promise<void> {
  const member = await requireMember();
  const line = text(formData, "line");
  const [portrait, journey] = await Promise.all([getPortrait(), getJourney()]);
  if (!line || !portrait.question || formData.get("question") !== portrait.question) return refresh();
  const view = viewJourney(journey);
  await addReaction({
    kind: "answer",
    question: portrait.question,
    line,
    day: view.started ? view.day : null,
    member_id: member.id,
  });
  // Answered: it is not shown again while the portrait is being written.
  await savePortrait({ ...portrait, question: null, updated_at: now() }, portrait.updated_at);
  if (await reactionsChanged(true)) after(() => kickWorker());
  refresh();
}

// ---------- the explanation on the home page ----------

/** "Got it": folds the explanation away on this device. A link on the page opens it again. */
export async function dismissHowAction(): Promise<void> {
  await requireMember();
  (await cookies()).set("nm_how", "seen", {
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: true,
  });
  redirect("/opportunities");
}

/** "How this works": brings the explanation back, until the next "Got it". */
export async function showHowAction(): Promise<void> {
  await requireMember();
  (await cookies()).delete("nm_how");
  redirect("/opportunities#how");
}
