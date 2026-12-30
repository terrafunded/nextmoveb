import "server-only";
import { config, emailEnabled } from "@/lib/config";
import {
  getDailyMark,
  getJourney,
  getPortrait,
  getProfile,
  getSettings,
  listOpenQuestions,
  listOpportunities,
  listReactions,
  saveDailyMark,
} from "@/lib/db";
import { JOURNEY_DAYS, dueSentence, viewJourney, type JourneyView } from "@/lib/journey";
import { nextStepOf, type NextStep } from "@/lib/next-step";
import { orderForReacting } from "@/lib/reacting-order";
import { WORKING_LIMIT, type Journey, type Opportunity } from "@/lib/types";
import { deliver, recipients } from "./notify";
import { renderDailyEmail, renderIdeasEmail, type DailyThing } from "./templates";

/**
 * The daily email: one thing, and the day of the 90. A card to react to while
 * the member explores, the next step on a finalist while they test, and the
 * week's actions once they picked one. Nothing is sent when there is nothing to do.
 */

export type DailyResult = { sent: number; note: string };

const DAY_MS = 24 * 60 * 60 * 1000;
/** The steps that are worth an email by themselves, most useful first. */
const STEP_RANK: Record<NextStep["kind"], number> = { send: 0, answer: 1, check: 2, step: 3 };

async function pickThing(journey: Journey, view: JourneyView): Promise<{
  thing: DailyThing;
  question: string | null;
  opportunity_id: string | null;
} | null> {
  const app = config.appUrl;
  const [all, reactions, portrait, questions] = await Promise.all([
    listOpportunities(["ready", "working", "set_aside"]),
    listReactions({ limit: 50 }),
    getPortrait(),
    listOpenQuestions(),
  ]);
  const ready = all.filter((o) => o.status === "ready");
  const finalists = all.filter((o) => o.status === "working");

  if (view.phase === "explore") {
    const laneOf = new Map(all.map((o) => [o.id, o.lead.lane]));
    const waiting = orderForReacting(
      ready.filter((o) => !o.kept_at),
      reactions,
      laneOf,
    );
    if (waiting.length > 0) {
      return {
        thing: { kind: "card", opportunity: waiting[0], more: waiting.length - 1 },
        question: portrait.question,
        opportunity_id: waiting[0].id,
      };
    }
    if (portrait.question) {
      return { thing: { kind: "question", question: portrait.question }, question: null, opportunity_id: null };
    }
    // Nothing to react to. A reminder only when the finalists are due soon.
    const kept = ready.filter((o) => o.kept_at).length + finalists.length;
    if (kept > 0 && (view.late || (view.gate?.inDays ?? 99) <= 5)) {
      return {
        thing: {
          kind: "nudge",
          label: "Choose your finalists",
          text: `You kept ${kept}. Up to ${WORKING_LIMIT} of them become finalists, and then you test them with real conversations.`,
          url: `${app}/opportunities`,
          button: "Open your list",
        },
        question: null,
        opportunity_id: null,
      };
    }
    return null;
  }

  if (view.phase === "test") {
    if (finalists.length === 0) {
      return {
        thing: {
          kind: "nudge",
          label: "You have no finalists left",
          text: "Make one of the opportunities on your list a finalist, or go back to exploring.",
          url: `${app}/opportunities`,
          button: "Open your list",
        },
        question: null,
        opportunity_id: null,
      };
    }
    // The most useful step first. Among equals the finalists take turns by day.
    const steps = finalists
      .map((o, i) => ({ o, step: nextStepOf(o, questions), turn: (i + view.day) % finalists.length }))
      .sort((a, b) => STEP_RANK[a.step.kind] - STEP_RANK[b.step.kind] || a.turn - b.turn);
    const { o, step } = steps[0];
    return {
      thing: {
        kind: "step",
        where: "Today, on one of your finalists",
        opportunity: o,
        label: step.label,
        text: step.text,
        url: `${app}${step.path}`,
        intro_ask: step.intro_ask,
        others: finalists.filter((f) => f.id !== o.id).map((f) => f.title),
      },
      question: null,
      opportunity_id: o.id,
    };
  }

  if (view.phase === "commit") {
    const chosen: Opportunity | undefined = all.find((o) => o.id === journey.chosen_id);
    if (!chosen) return null;
    const step = nextStepOf(chosen, questions);
    if (step.kind !== "step") {
      return {
        thing: {
          kind: "step",
          where: "Today, on the one you picked",
          opportunity: chosen,
          label: step.label,
          text: step.text,
          url: `${app}${step.path}`,
          intro_ask: step.intro_ask,
          others: [],
        },
        question: null,
        opportunity_id: chosen.id,
      };
    }
    // The plan goes out the day after the choice and once a week from then on.
    const plan = chosen.launch_plan;
    const since = journey.chosen_at
      ? Math.floor((Date.now() - new Date(journey.chosen_at).getTime()) / DAY_MS)
      : 0;
    if (!plan || since % 7 !== 1) return null;
    const week = Math.floor(since / 7);
    const block = week === 0 ? null : plan.weeks[Math.min(week - 1, plan.weeks.length - 1)];
    const actions = (block ? block.actions : plan.this_week).slice(0, 5);
    if (actions.length === 0) return null;
    return {
      thing: { kind: "plan", opportunity: chosen, actions, action: journey.action },
      question: null,
      opportunity_id: chosen.id,
    };
  }

  return null;
}

/**
 * Sends today's email, once a day (UTC). Never throws: it answers with what happened.
 * `previewTo` sends it to one address only, as it would look today, without
 * counting as the day's email. Before the clock starts a preview shows day 1.
 */
export async function sendDailyEmail(options: { previewTo?: string } = {}): Promise<DailyResult> {
  try {
    if (!emailEnabled()) return { sent: 0, note: "Email is not connected." };
    const preview = Boolean(options.previewTo);
    const [stored, { profile }, mark, settings] = await Promise.all([getJourney(), getProfile(), getDailyMark(), getSettings()]);
    const journey =
      preview && !stored.started_at ? { ...stored, started_at: new Date().toISOString() } : stored;
    const view = viewJourney(journey);
    const digest = settings.daily_briefs && view.scouting;
    if (!view.started && !digest) return { sent: 0, note: "The clock has not started." };
    if (view.phase === "done") return { sent: 0, note: "The 90 days are closed." };
    const today = new Date().toISOString().slice(0, 10);
    if (!preview) {
      if (!profile.email_opportunity) {
        return { sent: 0, note: "The daily email is turned off in the profile." };
      }
      if (mark?.date === today) return { sent: 0, note: "Today's email already went out." };
    }

    const to = options.previewTo ? [options.previewTo] : await recipients();
    if (to.length === 0) return { sent: 0, note: "Nobody is set to get email." };

    if (digest && !settings.engine_paused) {
      const ideas = (await listOpportunities(["ready"])).filter(o =>
        o.origin === "engine" && !o.kept_at && o.ready_at?.startsWith(today)).slice(0,3);
      if (ideas.length) {
        const email = renderIdeasEmail(config.appUrl,ideas);
        const sent = await deliver(to,email,preview ? undefined : today);
        if (sent === to.length && !preview) await saveDailyMark({date:today,opportunity_id:ideas[0].id});
        return {sent,note:sent === to.length ? email.subject : "Some deliveries failed."};
      }
    }
    if (digest && !preview) return {sent:0,note:"No new ideas to review."};
    const picked = await pickThing(journey, view);
    if (!picked) return { sent: 0, note: "Nothing to send today." };

    const email = renderDailyEmail({
      appUrl: config.appUrl,
      goal: profile.annual_income_goal,
      day: view.day,
      totalDays: JOURNEY_DAYS,
      daysLeft: view.daysLeft,
      dueLine: dueSentence(view),
      late: view.late,
      question: picked.question,
      thing: picked.thing,
    });
    const sent = await deliver(to, email, preview ? undefined : today);
    if (sent > 0 && !preview) {
      await saveDailyMark({ date: today, opportunity_id: picked.opportunity_id });
    }
    return { sent, note: sent > 0 ? `Sent: ${email.subject}` : "The email could not be sent." };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("daily email failed", message);
    return { sent: 0, note: `Failed: ${message}`.slice(0, 300) };
  }
}
