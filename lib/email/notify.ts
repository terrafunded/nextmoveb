import "server-only";
import { createHash } from "node:crypto";
import { listMembers } from "@/lib/auth";
import { config, emailEnabled } from "@/lib/config";
import {
  getJourney,
  getOpportunity,
  getProfile,
  listEvents,
  listOpenQuestions,
  listOpportunities,
  listReactions,
  monthCostUsd,
} from "@/lib/db";
import { JOURNEY_DAYS, dueSentence, viewJourney } from "@/lib/journey";
import { WORKING_LIMIT, type EventRow, type Opportunity } from "@/lib/types";
import { MILESTONES } from "@/lib/vocab";
import { sendEmail } from "./send";
import { claimEvents, releaseEvents } from "./store";
import {
  clip,
  lowerFirst,
  renderSundaySummary,
  renderUpdateEmail,
  whereItStands,
  type ContactItem,
  type MovedItem,
  type NeedItem,
  type RenderedEmail,
} from "./templates";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Unsent events older than this are left alone, so turning email on never sends a backlog. */
const PENDING_WINDOW_HOURS = 48;
const MAX_CARDS = 5;
const MAX_BOXES = 5;
const MAX_NEEDS = 6;

const EMAIL_KINDS: EventRow["kind"][] = ["opportunity_ready", "contact_ready", "question_moved"];

export async function recipients(): Promise<string[]> {
  const members = await listMembers();
  return members.filter((m) => m.receives_email && m.email.includes("@")).map((m) => m.email);
}

/** One message per person, so nobody sees the other addresses. Returns how many went out. */
export async function deliver(to: string[], email: RenderedEmail, day?: string): Promise<number> {
  const results = await Promise.all(
    to.map((address) =>
      sendEmail({ to: address, subject: email.subject, html: email.html, text: email.text,
        idempotencyKey: day ? "daily-" + day + "-" + createHash("sha256").update(address.toLowerCase()).digest("hex") : undefined,
      }),
    ),
  );
  return results.filter(Boolean).length;
}

/** Keeps the newest event of each opportunity. Events arrive newest first. */
function newestPerOpportunity(events: EventRow[]): EventRow[] {
  const seen = new Set<string>();
  const kept: EventRow[] = [];
  for (const event of events) {
    if (!event.opportunity_id || seen.has(event.opportunity_id)) continue;
    seen.add(event.opportunity_id);
    kept.push(event);
  }
  return kept.reverse();
}

/**
 * Sends an email for each event that deserves one and has not been sent
 * (a new opportunity, a contact that is ready, a question moved off the web).
 * Returns how many emails went out. Never throws.
 */
export async function sendPendingEmails(): Promise<number> {
  if (!emailEnabled()) return 0;
  let claimed: string[] = [];
  try {
    // Once the clock runs there is one email a day, and it carries this news.
    if (viewJourney(await getJourney()).started) return 0;

    const sinceIso = new Date(Date.now() - PENDING_WINDOW_HOURS * HOUR_MS).toISOString();
    const pending = (await listEvents({ unsentOnly: true, sinceIso, limit: 200 })).filter((e) =>
      EMAIL_KINDS.includes(e.kind),
    );
    if (pending.length === 0) return 0;

    const [{ profile }, to] = await Promise.all([getProfile(), recipients()]);
    if (to.length === 0) return 0;

    const wantsNews = (event: EventRow) =>
      (event.kind === "opportunity_ready" && profile.email_opportunity) ||
      (event.kind === "contact_ready" && profile.email_contact);
    if (!pending.some(wantsNews)) return 0;

    // From here on this run owns the events it managed to claim.
    claimed = await claimEvents(pending.map((e) => e.id));
    const mine = pending.filter((e) => claimed.includes(e.id));

    const readyEvents = profile.email_opportunity
      ? newestPerOpportunity(mine.filter((e) => e.kind === "opportunity_ready"))
      : [];
    const contactEvents = profile.email_contact
      ? newestPerOpportunity(mine.filter((e) => e.kind === "contact_ready"))
      : [];

    const ids = [...new Set([...readyEvents, ...contactEvents].map((e) => e.opportunity_id!))];
    const loaded = await Promise.all(ids.map((id) => getOpportunity(id)));
    const byId = new Map<string, Opportunity>();
    for (const opportunity of loaded) {
      // Something set aside or dropped in the meantime is no longer news.
      if (opportunity && (opportunity.status === "ready" || opportunity.status === "working")) {
        byId.set(opportunity.id, opportunity);
      }
    }

    const fresh = readyEvents
      .map((e) => byId.get(e.opportunity_id!))
      .filter((o): o is Opportunity => Boolean(o));
    const contacts: ContactItem[] = contactEvents
      .filter((e) => {
        const opportunity = byId.get(e.opportunity_id!);
        return opportunity && !opportunity.contact_sent_at;
      })
      .map((e) => ({
        opportunity_id: e.opportunity_id!,
        title: e.title || byId.get(e.opportunity_id!)!.title,
        body: e.body,
      }));

    if (fresh.length === 0 && contacts.length === 0) {
      await releaseEvents(claimed);
      return 0;
    }

    const moved: MovedItem[] = mine
      .filter((e) => e.kind === "question_moved" && e.title)
      .reverse()
      .slice(0, MAX_BOXES)
      .map((e) => ({ question: e.title, body: e.body }));

    const email = renderUpdateEmail({
      appUrl: config.appUrl,
      goal: profile.annual_income_goal,
      opportunities: fresh.slice(0, MAX_CARDS),
      moreOpportunities: Math.max(0, fresh.length - MAX_CARDS),
      contacts: contacts.slice(0, MAX_BOXES),
      moved,
    });

    const sent = await deliver(to, email);
    if (sent === 0) await releaseEvents(claimed);
    return sent;
  } catch (error) {
    console.error("pending emails failed", error instanceof Error ? error.message : error);
    if (claimed.length > 0) {
      try {
        await releaseEvents(claimed);
      } catch {
        // Nothing else to do: the events stay marked and no email repeats.
      }
    }
    return 0;
  }
}

/** The Sunday summary. Returns true when it was sent. Never throws. */
export async function sendSundaySummary(): Promise<boolean> {
  if (!emailEnabled()) return false;
  try {
    const { profile } = await getProfile();
    if (!profile.email_sunday) return false;

    const all = await listOpportunities(["researching", "ready", "working", "set_aside"]);
    if (all.length === 0) return false;

    const to = await recipients();
    if (to.length === 0) return false;

    const weekAgo = Date.now() - 7 * DAY_MS;
    const [events, openQuestions, spent, journey, reactions] = await Promise.all([
      listEvents({ sinceIso: new Date(weekAgo).toISOString(), limit: 500 }),
      listOpenQuestions(),
      monthCostUsd(),
      getJourney(),
      listReactions({ limit: 200 }),
    ]);
    const view = viewJourney(journey);

    const ready = all.filter((o) => o.status === "ready");
    const working = all
      .filter((o) => o.status === "working")
      .sort((a, b) => (a.working_since ?? "").localeCompare(b.working_since ?? ""));
    const active = new Map([...working, ...ready].map((o) => [o.id, o]));
    const dossier = (id: string) => `${config.appUrl}/opportunities/${id}`;

    const newThisWeek = [...ready, ...working]
      .filter((o) => o.ready_at && new Date(o.ready_at).getTime() >= weekAgo)
      .sort((a, b) => (b.ready_at ?? "").localeCompare(a.ready_at ?? ""))
      .slice(0, MAX_CARDS);

    const answered = events.filter((e) => e.kind === "question_answered");
    const moved = events.filter((e) => e.kind === "question_moved");
    const newEvidence = events.filter((e) => e.kind === "new_evidence");

    // What is waiting on the member, most useful first.
    const needs: NeedItem[] = [];
    for (const opportunity of working) {
      if (!opportunity.contact_kit || opportunity.contact_sent_at) continue;
      const who = opportunity.contact_kit.who.trim().replace(/[.\s]+$/, "");
      needs.push({
        text: who ? `Send the message to ${clip(lowerFirst(who), 110)}` : "Send the message that is drafted",
        detail: opportunity.title,
        url: dossier(opportunity.id),
      });
    }
    const forMember = openQuestions
      .filter((q) => q.route === "you" && active.has(q.opportunity_id))
      .sort((a, b) => {
        const inWork = (id: string) => (active.get(id)!.status === "working" ? 0 : 1);
        return (
          inWork(a.opportunity_id) - inWork(b.opportunity_id) ||
          Number(b.could_rule_out) - Number(a.could_rule_out) ||
          a.position - b.position
        );
      });
    for (const question of forMember.slice(0, 3)) {
      needs.push({
        text: `Answer: ${clip(question.text, 140)}`,
        detail: active.get(question.opportunity_id)!.title,
        url: dossier(question.opportunity_id),
      });
    }
    for (const opportunity of working) {
      if (opportunity.stage !== "in_market") continue;
      const next = opportunity.milestones.find((m) => !m.done_at);
      if (!next) continue;
      needs.push({
        text: `Next milestone: ${MILESTONES[next.n - 1]}`,
        detail: opportunity.title,
        url: dossier(opportunity.id),
      });
    }
    const unseen = ready.filter((o) => !o.seen_at).length;
    if (unseen > 0) {
      needs.push({
        text:
          unseen === 1
            ? "Look at 1 opportunity you have not opened"
            : `Look at ${unseen} opportunities you have not opened`,
        detail: "",
        url: `${config.appUrl}/opportunities`,
      });
    }

    // The clock, and a few sentences the member can read to their peer group.
    const forGroup: string[] = [];
    let clockLine: string | undefined;
    if (view.started && view.phase !== "done") {
      clockLine = [
        `Day ${view.day} of ${JOURNEY_DAYS}.`,
        `${view.daysLeft} ${view.daysLeft === 1 ? "day" : "days"} left.`,
        dueSentence(view),
      ]
        .filter(Boolean)
        .join(" ");
      forGroup.push(
        `I am on day ${view.day} of the ${JOURNEY_DAYS} days I gave myself to pick my next business and start on it.`,
      );
      const week = reactions.filter((r) => new Date(r.created_at).getTime() >= weekAgo);
      const keptN = week.filter((r) => r.kind === "keep").length;
      const passedN = week.filter((r) => r.kind === "pass").length;
      if (keptN + passedN > 0) {
        const n = keptN + passedN;
        forGroup.push(
          `This week I looked at ${n} ${n === 1 ? "opportunity" : "opportunities"}: I kept ${keptN} and passed on ${passedN}.`,
        );
      }
      const titles = (list: Opportunity[]) =>
        list.slice(0, 3).map((o) => clip(o.title.replace(/[.\s]+$/, ""), 90)).join("; ");
      const chosen = journey.chosen_id ? working.find((o) => o.id === journey.chosen_id) : undefined;
      const keptNow = ready.filter((o) => o.kept_at);
      if (chosen) forGroup.push(`I picked one: ${titles([chosen])}.`);
      else if (working.length > 0) {
        forGroup.push(`My ${working.length === 1 ? "finalist is" : "finalists are"}: ${titles(working)}.`);
      } else if (keptNow.length > 0) forGroup.push(`On my list so far: ${titles(keptNow)}.`);
      const ask = (chosen ? [chosen] : working).map((o) => o.contact_kit?.intro_ask ?? "").find(Boolean);
      if (ask) forGroup.push(`My ask: ${ask}`);
    }

    const email = renderSundaySummary({
      appUrl: config.appUrl,
      clockLine,
      forGroup,
      newThisWeek,
      working: working.map((opportunity) => ({ opportunity, where: whereItStands(opportunity) })),
      workingLimit: WORKING_LIMIT,
      readyCount: ready.length,
      researchingCount: all.filter((o) => o.status === "researching").length,
      answeredCount: answered.length,
      answered: answered.slice(0, 3).map((e) => e.title).filter(Boolean),
      movedCount: moved.length,
      moved: moved.slice(0, 3).map((e) => e.title).filter(Boolean),
      newEvidenceCount: newEvidence.length,
      needs: needs.slice(0, MAX_NEEDS),
      spent,
      cap: config.monthlyCapUsd,
    });

    return (await deliver(to, email)) > 0;
  } catch (error) {
    console.error("sunday summary failed", error instanceof Error ? error.message : error);
    return false;
  }
}
