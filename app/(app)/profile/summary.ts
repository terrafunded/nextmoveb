import type { Profile } from "@/lib/types";

/** One line that says what a save changed, for the list of versions. */

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

type NumberKey =
  | "annual_income_goal"
  | "enough_income"
  | "capital"
  | "max_debt"
  | "months_without_pay"
  | "hours_per_week"
  | "research_budget"
  | "business_income";

type NumberField = { key: NumberKey; name: string; show: (n: number) => string };

const money = (n: number) => dollars.format(n);
const plain = (n: number) => String(n);

/** In the order the form shows them. */
const NUMBER_FIELDS: NumberField[] = [
  { key: "annual_income_goal", name: "the yearly goal", show: money },
  { key: "enough_income", name: "the enough figure", show: money },
  { key: "capital", name: "capital", show: money },
  { key: "max_debt", name: "the debt limit", show: money },
  { key: "months_without_pay", name: "months without getting paid", show: plain },
  { key: "hours_per_week", name: "hours per week", show: plain },
  { key: "research_budget", name: "the research budget", show: money },
  { key: "business_income", name: "what the business leaves a year", show: money },
];

type ListKey = "deal_breakers" | "preferences" | "keep" | "strengths" | "enjoys";

const LISTS: { key: ListKey; name: string }[] = [
  { key: "deal_breakers", name: "deal-breakers" },
  { key: "preferences", name: "preferences" },
  { key: "keep", name: "what you want to keep" },
  { key: "strengths", name: "what you are good at" },
  { key: "enjoys", name: "what you would gladly do" },
];

const SWITCHES: { key: "learn_specialty" | "partner_up"; name: string }[] = [
  { key: "learn_specialty", name: "Learn a specialty" },
  { key: "partner_up", name: "Partner with someone who already does it" },
];

const lower = (s: string) => s.trim().toLowerCase();

function numberChanges(before: Profile, after: Profile, keys: NumberKey[]): string[] {
  const changes: string[] = [];
  for (const field of NUMBER_FIELDS) {
    if (!keys.includes(field.key)) continue;
    const a = before[field.key];
    const b = after[field.key];
    if (a === b) continue;
    if (a == null && b != null) changes.push(`Set ${field.name} to ${field.show(b)}`);
    else if (a != null && b == null) changes.push(`Cleared ${field.name}`);
    else if (a != null && b != null) {
      changes.push(
        `${b > a ? "Raised" : "Lowered"} ${field.name} from ${field.show(a)} to ${field.show(b)}`,
      );
    }
  }
  return changes;
}

function listChangesOf(before: string[], after: string[], name: string): string[] {
  const changes: string[] = [];
  const was = new Set(before.map(lower));
  const is = new Set(after.map(lower));
  for (const item of after) {
    if (!was.has(lower(item))) changes.push(`Added "${item}" to ${name}`);
  }
  for (const item of before) {
    if (!is.has(lower(item))) changes.push(`Removed "${item}" from ${name}`);
  }
  return changes;
}

/** Every change, one sentence each, in the order the form shows them. */
export function listChanges(before: Profile, after: Profile): string[] {
  const changes: string[] = [];

  // What you are aiming for.
  changes.push(...numberChanges(before, after, ["annual_income_goal", "enough_income"]));
  if (before.goal_basis !== after.goal_basis) changes.push("Changed what the yearly figure means");
  if (before.location !== after.location) {
    changes.push(
      after.location ? `Changed where you live to ${after.location}` : "Cleared where you live",
    );
  }

  // Your limits.
  changes.push(
    ...numberChanges(before, after, [
      "capital",
      "max_debt",
      "months_without_pay",
      "hours_per_week",
      "research_budget",
    ]),
  );

  // Rules.
  for (const list of LISTS.slice(0, 2)) {
    changes.push(...listChangesOf(before[list.key], after[list.key], list.name));
  }

  // Your current business.
  if (
    before.business_name !== after.business_name ||
    before.business_description !== after.business_description
  ) {
    changes.push("Updated your current business");
  } else if (before.business_confirmed !== after.business_confirmed) {
    changes.push(
      after.business_confirmed
        ? "Confirmed your current business"
        : "Marked your current business as not confirmed",
    );
  }
  changes.push(...numberChanges(before, after, ["business_income"]));
  if (before.business_plan !== after.business_plan) {
    changes.push("Changed what you plan to do with your current business");
  }

  // What to keep, what you are good at, what you would gladly do.
  for (const list of LISTS.slice(2)) {
    changes.push(...listChangesOf(before[list.key], after[list.key], list.name));
  }

  const beforeContacts = new Map(before.contacts.map((c) => [lower(c.who), c]));
  const afterContacts = new Map(after.contacts.map((c) => [lower(c.who), c]));
  for (const [key, contact] of afterContacts) {
    const old = beforeContacts.get(key);
    if (!old) changes.push(`Added "${contact.who}" to who you can reach`);
    else if (!old.confirmed && contact.confirmed) changes.push(`Confirmed "${contact.who}"`);
    else if (old.confirmed && !contact.confirmed) {
      changes.push(`Marked "${contact.who}" as not confirmed`);
    } else if (old.relation !== contact.relation) changes.push(`Fixed "${contact.who}"`);
  }
  for (const [key, contact] of beforeContacts) {
    if (!afterContacts.has(key)) changes.push(`Removed "${contact.who}" from who you can reach`);
  }

  for (const sw of SWITCHES) {
    if (before[sw.key] !== after[sw.key]) {
      changes.push(`Turned ${after[sw.key] ? "on" : "off"} "${sw.name}"`);
    }
  }

  if (before.more !== after.more) changes.push("Updated what else the engine should know");

  if (
    before.email_opportunity !== after.email_opportunity ||
    before.email_contact !== after.email_contact ||
    before.email_sunday !== after.email_sunday
  ) {
    changes.push("Changed the email settings");
  }

  return changes;
}

export function summarize(changes: string[], firstSave: boolean): string {
  if (firstSave) return "First answers";
  if (changes.length === 1) return changes[0].slice(0, 200);
  return `Updated ${changes.length} answers`;
}
