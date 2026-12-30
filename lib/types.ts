import { z } from "zod";
import { isSourceUrl } from "./source-url";

/**
 * Shapes shared by the engine (which writes them) and the screens (which read them).
 * Parsing is lenient on purpose: a field the engine got slightly wrong falls back
 * to a safe default instead of breaking a page.
 */

export const BACKINGS = [
  "documented_deal",
  "operator_statement",
  "open_question",
  "assumption",
  "to_confirm",
  "scenario_input",
] as const;
export type Backing = (typeof BACKINGS)[number];

/** Whose evidence it is: the role the member would hold, or only context. */
export const ROLE_TAGS = ["your_role", "context", "none"] as const;
export type RoleTag = (typeof ROLE_TAGS)[number];

export const ROUTES = ["web", "operator", "you", "commercial"] as const;
export type Route = (typeof ROUTES)[number];

export const UNCERTAIN_STATES = ["open", "to_confirm", "partly_backed", "backed"] as const;
export type UncertainState = (typeof UNCERTAIN_STATES)[number];

export const VERDICTS = ["yes", "not_yet", "no", "not_checked"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const STAGES = ["lead", "dossier", "commercial_check", "in_market", "paid"] as const;
export type Stage = (typeof STAGES)[number];

export const STATUSES = ["researching", "ready", "working", "set_aside", "rejected"] as const;
export type Status = (typeof STATUSES)[number];

export const LADDER_STATES = ["proven", "claimed", "not_yet"] as const;
export type LadderState = (typeof LADDER_STATES)[number];

export const INPUT_ORIGINS = [
  "your_profile",
  "operator_statement",
  "documented_deal",
  "scenario_input",
  "not_known",
] as const;
export type InputOrigin = (typeof INPUT_ORIGINS)[number];

export const INCOME_KINDS = ["once", "recurring"] as const;
export type IncomeKind = (typeof INCOME_KINDS)[number];

export const CHECK_KEYS = ["economics", "access", "execution", "autonomy"] as const;
export type CheckKey = (typeof CHECK_KEYS)[number];

/**
 * Where a lead comes from, so each round brings options that contrast.
 * The stored "digital" key now targets transferable strengths. Keeping it
 * preserves historical choices, map links and the order of the cards.
 * "contrast" is the wild card: unlike anything shown so far, with little capital.
 */
export const LANES = ["known", "digital", "contrast"] as const;
export type Lane = (typeof LANES)[number];

/** What happens to the business when the owner steps away for two weeks. */
export const AWAY_VERDICTS = ["keeps_running", "slows", "stops", "unknown"] as const;
export type AwayVerdict = (typeof AWAY_VERDICTS)[number];

export const BUSINESS_PLANS = ["undecided", "sell", "delegate", "close"] as const;
export type BusinessPlan = (typeof BUSINESS_PLANS)[number];

/** What the yearly figure means: the business's profit, or money in the owner's pocket. */
export const GOAL_BASES = ["undecided", "business_profit", "take_home"] as const;
export type GoalBasis = (typeof GOAL_BASES)[number];

/** Finalists the member can have in work at once. Three, so the choice stays a choice. */
export const WORKING_LIMIT = 3;

/** What the member says about what they see. Stored in nm_reactions. */
export const REACTION_KINDS = [
  "keep",
  "pass",
  "finalist",
  "chosen",
  "note",
  "answer",
  "correction",
] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

/** The member's explicit level of interest. A legacy keep has none. */
export const INTERESTS = ["love", "interesting", "partial", "pass"] as const;
export type Interest = (typeof INTERESTS)[number];

// ---------- helpers ----------

const str = z.string().trim().catch("");
const nstr = z
  .string()
  .trim()
  .nullable()
  .catch(null)
  .transform((v) => (v && v.length > 0 ? v : null));
const bool = z.boolean().catch(false);
const nnum = z.number().finite().nullable().catch(null);

function lenient<T extends z.ZodRawShape>(shape: T) {
  const schema = z.object(shape);
  return schema.catch(() => schema.parse({}));
}

function list<T extends z.ZodType>(item: T) {
  return z.array(item).catch([]);
}

export const SourceSchema = lenient({ title: str, url: str });
export type Source = z.infer<typeof SourceSchema>;

const backing = z.enum(BACKINGS).catch("open_question");
const roleTag = z.enum(ROLE_TAGS).catch("none");
const route = z.enum(ROUTES).catch("operator");
const uncertainState = z.enum(UNCERTAIN_STATES).catch("open");

// ---------- lead (what the scout found, before the dossier) ----------

const buyerLine = z.string().trim().min(1).max(600).regex(/[\p{L}\p{N}]/u);
/** Public route to a buyer. This does not establish a sale or personal access. */
export const FirstBuyerSchema = z.object({
  role: buyerLine,
  trigger: buyerLine,
  route: buyerLine,
  test: buyerLine,
  signal: buyerLine,
  source: z.object({
    title: buyerLine,
    url: z.string().trim().refine(isSourceUrl),
  }),
});
export type FirstBuyer = z.infer<typeof FirstBuyerSchema>;

/** Proposed outreach and stop rule. No claim of a verified channel. */
export const TestPlanSchema = FirstBuyerSchema.omit({ source: true });

export const LeadSchema = lenient({
  /** Null for a lead the member typed in, until the dossier places it. */
  lane: z.enum(LANES).nullable().catch(null),
  pitch: str,
  you_would: str,
  partner_would: str,
  client_pays_for: str,
  you_get_paid: str,
  acquisition: str.optional(),
  first_buyer: FirstBuyerSchema.optional().catch(undefined),
  test_plan: TestPlanSchema.optional().catch(undefined),
  /** Independent classification of the public market signal. Used for ordering only. */
  market_kind: z.enum(["award", "request", "offer"]).optional().catch(undefined),
  /** A price is separate from the qualitative market signal and can be removed independently. */
  published_terms: buyerLine.optional().catch(undefined),
  growth: str.optional(),
  advantage: str.optional(),
  why_it_pays: str,
  first_evidence: str,
  price_check: z.enum(["matched","search"]).optional().catch(undefined),
  source_checked_at: z.string().optional().catch(undefined),
  unknown: str,
  sources: list(SourceSchema),
});
export type Lead = z.infer<typeof LeadSchema>;

// ---------- card (the lines on Opportunities) ----------

const UncertainLine = lenient({ state: uncertainState, note: str });

export const CardSchema = lenient({
  you_would: str,
  why_it_pays: str,
  keep: lenient({
    /** What is known that this role keeps, such as "$2K–$4K a month per client". Null means "Can't say yet." */
    amount: nstr,
    text: str,
    backing,
    role: roleTag,
    /** e.g. "Needs about 40 clients before it reaches your goal." */
    warning: nstr,
    /**
     * The path to the yearly goal: one or two sentences of arithmetic with the
     * volume it takes, shown after "What it would take:".
     */
    scenario: nstr,
  }),
  income_kind: z.enum(INCOME_KINDS).catch("once"),
  /** What keeps going and what stops if the owner steps away for two weeks. */
  away: lenient({ verdict: z.enum(AWAY_VERDICTS).catch("unknown"), text: str, backing }),
  /** Preferences this opportunity bends, each with the reason. Empty means it fits. */
  rules: lenient({ bends: list(str) }),
  main_difficulty: str,
  next_step: lenient({ text: str, route }),
  uncertain: lenient({
    money: UncertainLine,
    access: UncertainLine,
    check_first: z.enum(["money", "access"]).catch("money"),
  }),
});
export type Card = z.infer<typeof CardSchema>;

// ---------- dossier ----------

const Backed = lenient({ value: str, backing });

export const OUTLOOK_BACKINGS = [
  "documented_deal",
  "operator_statement",
  "assumption",
  "open_question",
] as const;

const outlookText = z.string().trim().min(1);

function finding(question: string) {
  return z.object({
    text: outlookText,
    backing: z.enum(OUTLOOK_BACKINGS),
    source: SourceSchema.nullable().catch(null),
  }).transform((item) => {
    // The search guard can remove an unknown URL after the model submits.
    // Do not present a claim as sourced once its evidence is gone.
    if (item.backing === "documented_deal" || item.backing === "operator_statement") {
      const url = item.source?.url;
      if (!url || !URL.canParse(url) || !/^https?:\/\//i.test(url)) {
        return { text: question, backing: "open_question" as const, source: null };
      }
    }
    return item;
  });
}

const OutlookSchema = z.object({
  advantage: finding("What would keep a customer from switching to a cheaper provider?"),
  technology: finding("What would customers still pay for if they could automate the work?"),
  scale: finding("Which task would still need your time as demand grows?"),
  path: z.object({
    start: outlookText,
    month_6: outlookText,
    year_1: outlookText,
    year_3: outlookText,
    year_5: outlookText,
  }),
});

export const DossierSchema = lenient({
  who_does_what: lenient({
    you_would: str,
    partner_would: str,
    /** e.g. "A used-machinery dealer." */
    partner_kind: str,
    client_pays_for: str,
    you_get_paid: str,
  }),
  /** Six answers, in the fixed order of SIX_QUESTIONS. */
  six_questions: list(lenient({ answer: str, backing, sources: list(SourceSchema) })),
  money: lenient({
    found: list(
      lenient({
        what: str,
        whose: str,
        known: str,
        backing,
        role: roleTag,
        source: SourceSchema.nullable().catch(null),
      }),
    ),
    keep: lenient({
      /** Only with evidence from the same role. Null means "Can't say yet". */
      amount: nstr,
      reason: str,
      backing,
      role: roleTag,
    }),
    scenario: lenient({
      text: str,
      inputs: list(lenient({ label: str, origin: z.enum(INPUT_ORIGINS).catch("not_known") })),
    }),
    kind_of_income: z.enum(INCOME_KINDS).catch("once"),
  }),
  effort: lenient({
    conversations: Backed,
    proposals: Backed,
    months: Backed,
    fall_through: Backed,
  }),
  /** What the owner would actually do, in plain terms. */
  work: lenient({
    to_start: str,
    normal_week: str,
    when_it_breaks: str,
    two_weeks_away: str,
    to_grow: str,
    /** Legacy dossiers are readable before their first refresh. */
    outlook: OutlookSchema.nullable().catch(null),
  }),
  /** What a first test costs and what stays behind if it does not work. */
  try_cost: lenient({
    to_test: str,
    most_you_can_lose: str,
    first_signal: str,
    if_it_fails: str,
    depends_on: str,
  }),
  /** Against the member's own rules. One broken deal-breaker drops the opportunity. */
  rules: lenient({ breaks: list(str), bends: list(str) }),
  who_tried: list(lenient({ text: str, backing, source: SourceSchema.nullable().catch(null) })),
  /** Five rungs, in the fixed order of LADDER_RUNGS. */
  evidence_ladder: list(
    lenient({
      state: z.enum(LADDER_STATES).catch("not_yet"),
      note: str,
      source: SourceSchema.nullable().catch(null),
    }),
  ),
  /** Licences or rules that could apply to this role. Null when none were found. */
  rules_to_check: nstr,
  sources: list(SourceSchema),
});
export type Dossier = z.infer<typeof DossierSchema>;

// ---------- contact kit ----------

export const ContactKitSchema = lenient({
  who: str,
  what_to_ask: list(str),
  message_draft: str,
  moves_forward: str,
  /** One or two sentences to ask people the member already knows for an introduction. */
  intro_ask: str,
  /** The open question this contact is meant to answer, when there is one. */
  question_id: nstr,
});
export type ContactKit = z.infer<typeof ContactKitSchema>;

// ---------- commercial check and milestones ----------

const CheckLine = lenient({ verdict: z.enum(VERDICTS).catch("not_checked"), note: str });

export const CommercialCheckSchema = lenient({
  started_at: nstr,
  finished_at: nstr,
  economics: CheckLine,
  access: CheckLine,
  execution: CheckLine,
  autonomy: CheckLine,
  result: lenient({
    tag: z.enum(["worth_another_check", "dropped"]).nullable().catch(null),
    line: str,
  }),
});
export type CommercialCheck = z.infer<typeof CommercialCheckSchema>;

export const MilestonesSchema = z
  .array(lenient({ n: z.number().int().min(1).max(4).catch(1), done_at: nstr }))
  .catch([])
  .transform((rows) =>
    [1, 2, 3, 4].map((n) => ({ n, done_at: rows.find((r) => r.n === n)?.done_at ?? null })),
  );
export type Milestones = z.infer<typeof MilestonesSchema>;

// ---------- the 90 days ----------

/** The clock. Stored in nm_settings under "journey". */
export const JourneySchema = lenient({
  /** When the member pressed start. Null until then. */
  started_at: nstr,
  /** What "taking action" means to the member by day 90, in their words. */
  action: str,
  /** The day the search for new ideas ends. 30, unless the member asked for more time. */
  explore_days: z.number().int().min(1).max(90).catch(30),
  /** When the member confirmed their finalists. Testing starts here. */
  finalists_at: nstr,
  /** The one they picked, and when. */
  chosen_id: nstr,
  chosen_at: nstr,
  /** When they said they are taking action. The clock stops here. */
  done_at: nstr,
});
export type Journey = z.infer<typeof JourneySchema>;

/** What the member's reactions show about what they want. Stored in nm_settings under "portrait". */
export const PortraitSchema = lenient({
  /** A short paragraph addressed to the member. Empty until there are enough reactions. */
  text: str,
  /** Each pattern with the reactions it comes from. */
  signals: list(
    lenient({
      pattern: str,
      evidence: str,
      /** The pattern in four to seven words, for the map of threads on the home page. */
      short: str,
      /** The reasons the member tapped that it rests on, exactly as the buttons word them. */
      reasons: list(str),
      /** The ids of the opportunities whose reactions it comes from. */
      ideas: list(str),
    }),
  ),
  /** One question whose answer would sharpen the picture. Null when there is none. */
  question: nstr,
  /** How many reactions it was written from. */
  reactions: z.number().int().min(0).catch(0),
  updated_at: nstr,
  /** When the member said "This sounds like me", for the text as it was then. */
  approved_at: nstr,
});
export type Portrait = z.infer<typeof PortraitSchema>;

/** The face of an opportunity: a short name and one photograph. Stored with the opportunity. */
export const CoverSchema = lenient({
  /** Two to four words that name the line of work, such as "Cell tower lease broker". */
  name: str,
  /** What the photograph shows. Written by the engine for the image model. */
  scene: str,
  /** Public address of the photograph. Null until it is made. */
  image: nstr,
  image_at: nstr,
  /** The image model that made it. */
  model: nstr,
});
export type Cover = z.infer<typeof CoverSchema>;

/** The first weeks of the one the member picked. Stored with the opportunity. */
export const LaunchPlanSchema = lenient({
  /** Three to five things to do in the first seven days. */
  this_week: list(str),
  /** What comes after, a few weeks at a time, up to day 90. */
  weeks: list(lenient({ label: str, focus: str, actions: list(str) })),
  /** What counts as the first payment or commitment, and by when it should arrive. */
  first_payment: str,
  /** Signs that say stop and go back to the other finalists. */
  stop_if: list(str),
  written_at: nstr,
});
export type LaunchPlan = z.infer<typeof LaunchPlanSchema>;

// ---------- profile ----------

export const ProfileSchema = lenient({
  /** What the member wants to clear in a year. */
  annual_income_goal: nnum,
  /** Annual amount that covers their needs, separate from their growth goal. */
  enough_income: nnum,
  goal_basis: z.enum(GOAL_BASES).catch("undecided"),
  location: str,

  // Limits. Null means "not set": the engine asks instead of assuming.
  capital: nnum,
  max_debt: nnum,
  months_without_pay: nnum,
  hours_per_week: nnum,
  research_budget: nnum,

  /** Hard rules. The engine drops anything that breaks one. */
  deal_breakers: list(str),
  /** Soft rules. The engine favors them and says when an opportunity bends one. */
  preferences: list(str),

  business_name: str,
  business_description: str,
  business_confirmed: bool,
  /** What the current business leaves the member in a year, as the baseline to beat. */
  business_income: nnum,
  business_plan: z.enum(BUSINESS_PLANS).catch("undecided"),
  /** What the member wants to keep from the current business. */
  keep: list(str),

  strengths: list(str),
  enjoys: list(str),
  contacts: list(lenient({ who: str, relation: str, confirmed: bool })),
  learn_specialty: z.boolean().catch(true),
  partner_up: z.boolean().catch(true),
  /** Anything else the engine should know, in the member's words. */
  more: str,
  email_opportunity: z.boolean().catch(true),
  email_contact: z.boolean().catch(true),
  email_sunday: z.boolean().catch(true),
});
export type Profile = z.infer<typeof ProfileSchema>;

// ---------- rows ----------

export type Member = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "member";
  receives_email: boolean;
  created_at: string;
};

export type Opportunity = {
  id: string;
  title: string;
  mechanism: string;
  industry: string;
  new_mechanism: boolean;
  origin: "engine" | "member";
  status: Status;
  stage: Stage;
  lead: Lead;
  card: Card;
  dossier: Dossier;
  contact_kit: ContactKit | null;
  contact_sent_at: string | null;
  commercial_check: CommercialCheck;
  milestones: Milestones;
  set_aside_reason: string | null;
  set_aside_at: string | null;
  new_evidence_note: string | null;
  rejected_reason: string | null;
  ready_at: string | null;
  working_since: string | null;
  seen_at: string | null;
  /** When the member saved an idea, including partial interest. Null while waiting. */
  kept_at: string | null;
  launch_plan: LaunchPlan | null;
  /** The short name and the photograph. Null until the engine makes them. */
  cover: Cover | null;
  created_at: string;
  updated_at: string;
};

export type Reaction = {
  id: string;
  opportunity_id: string | null;
  kind: ReactionKind;
  interest: Interest | null;
  reasons: string[];
  concerns: string[];
  line: string;
  question: string | null;
  day: number | null;
  member_id: string | null;
  created_at: string;
};

export type Question = {
  id: string;
  opportunity_id: string;
  position: number;
  text: string;
  route: Route;
  could_rule_out: boolean;
  status: "open" | "answered";
  answer: string | null;
  answer_backing: Backing | null;
  answer_sources: Source[];
  answered_by: "engine" | "member" | null;
  answered_at: string | null;
  web_attempts: number;
  nights_without_news: number;
  last_searched_at: string | null;
  moved_note: string | null;
  created_at: string;
};

export type Note = {
  id: string;
  opportunity_id: string;
  kind: "note" | "knowledge";
  body: string;
  pinned: boolean;
  author_id: string | null;
  created_at: string;
  updated_at: string;
};

export const JOB_KINDS = [
  "scout",
  "dossier",
  "question",
  "contact_kit",
  "portrait",
  "launch_plan",
  "cover",
] as const;
export type JobKind = (typeof JOB_KINDS)[number];

export type Job = {
  id: string;
  kind: JobKind;
  opportunity_id: string | null;
  question_id: string | null;
  payload: Record<string, unknown>;
  status: "queued" | "running" | "done" | "failed";
  attempts: number;
  run_after: string;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
  result: Record<string, unknown> | null;
  night: string | null;
  created_at: string;
};

export type UsageRow = {
  id: string;
  job_id: string | null;
  kind: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  searches: number;
  cost_usd: number;
  duration_ms: number;
  ok: boolean;
  error: string | null;
  night: string | null;
  created_at: string;
};

/** Things worth telling the member about. Some of them become an email. */
export const EVENT_KINDS = [
  "opportunity_ready",
  "contact_ready",
  "question_answered",
  "question_moved",
  "new_evidence",
  "engine_note",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export type EventRow = {
  id: string;
  kind: EventKind;
  opportunity_id: string | null;
  question_id: string | null;
  title: string;
  body: string;
  emailed_at: string | null;
  created_at: string;
};
