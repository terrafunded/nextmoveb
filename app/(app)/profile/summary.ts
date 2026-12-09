import type { Profile } from "@/lib/types";

/** One line that says what a save changed, for the list of versions. */

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

type NumberField = {
  key:
    | "annual_income_goal"
    | "min_keep_per_deal"
    | "months_without_pay"
    | "capital"
    | "research_budget"
    | "hours_per_week";
  name: string;
  show: (n: number) => string;
};

const NUMBER_FIELDS: NumberField[] = [
  { key: "annual_income_goal", name: "the annual income goal", show: (n) => dollars.format(n) },
  { key: "min_keep_per_deal", name: "the minimum per deal", show: (n) => dollars.format(n) },
  {
    key: "months_without_pay",
    name: "the time without getting paid",
    show: (n) => `${n} ${n === 1 ? "month" : "months"}`,
  },
  { key: "capital", name: "the capital you can put in", show: (n) => dollars.format(n) },
  { key: "research_budget", name: "the research budget", show: (n) => dollars.format(n) },
  { key: "hours_per_week", name: "the hours per week", show: (n) => String(n) },
];

const SWITCHES: { key: "learn_specialty" | "partner_up"; name: string }[] = [
  { key: "learn_specialty", name: "Learn a specialty" },
  { key: "partner_up", name: "Partner with someone who already does it" },
];

const lower = (s: string) => s.trim().toLowerCase();

/** Every change, one sentence each, in the order the form shows them. */
export function listChanges(before: Profile, after: Profile): string[] {
  const changes: string[] = [];

  for (const field of NUMBER_FIELDS) {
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

  if (before.location !== after.location) {
    changes.push(
      after.location ? `Changed where you live to ${after.location}` : "Cleared where you live",
    );
  }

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

  const beforeStop = new Set(before.stop_doing.map(lower));
  const afterStop = new Set(after.stop_doing.map(lower));
  for (const item of after.stop_doing) {
    if (!beforeStop.has(lower(item))) changes.push(`Added "${item}" to stop doing`);
  }
  for (const item of before.stop_doing) {
    if (!afterStop.has(lower(item))) changes.push(`Removed "${item}" from stop doing`);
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
