import type {
  Backing,
  CheckKey,
  IncomeKind,
  InputOrigin,
  LadderState,
  RoleTag,
  Route,
  Stage,
  UncertainState,
  Verdict,
} from "./types";

/** Exact interface wording. Screens and emails take their text from here. */

export const APP_NAME = "Next Move B";

export const NAV = {
  opportunities: "Opportunities",
  working: "Working on",
  profile: "My profile",
  engine: "Engine",
} as const;

export const CARD_LABELS = {
  you_would: "YOU WOULD",
  why_it_pays: "WHY IT PAYS",
  keep: "WHAT YOU COULD KEEP",
  main_difficulty: "MAIN DIFFICULTY",
  next_step: "NEXT STEP",
} as const;

export const CANT_SAY_YET = "Can't say yet";
export const SCENARIO_PREFIX = "What it would take:";
export const SCENARIO_FOOTER = "A scenario is arithmetic with visible inputs. It is not a forecast.";
export const SAME_MECHANISM_NOTE =
  "Same mechanism as another one here. Shown anyway: it stands on its own.";
export const NEW_CATEGORY_PILL = "New category · found by the engine";
export const NO_QUOTA_NOTE =
  "An opportunity shows up as soon as its dossier is ready. No quota and no minimum number.";

export const WHO_DOES_WHAT = {
  you_would: "You would",
  partner_would: "Your partner would",
  client_pays_for: "The client pays for",
  you_get_paid: "You get paid",
} as const;

export const SIX_QUESTIONS = [
  "What valuable problem does it solve?",
  "Who pays, and why that much?",
  "What does the operator keep after all costs?",
  "What makes the deal hard to get or to close?",
  "How could you get in and land your first clients?",
  "What would you bring that makes them want to work with you?",
] as const;

export const LADDER_RUNGS = [
  "The business exists",
  "A deal closed",
  "It brought in that income",
  "It left that profit",
  "Someone new got in",
] as const;

export const LADDER_STATE_LABEL: Record<LadderState, string> = {
  proven: "Proven",
  claimed: "Claimed",
  not_yet: "Not yet",
};

export const BACKING_LABEL: Record<Backing, string> = {
  documented_deal: "Documented deal",
  operator_statement: "Operator's statement",
  open_question: "Open question",
  assumption: "Assumption",
  to_confirm: "To confirm",
  scenario_input: "Scenario input",
};

export const ROLE_TAG_LABEL: Record<RoleTag, string> = {
  your_role: "your role",
  context: "context, not your role",
  none: "",
};

export const ROUTE_LABEL: Record<Route, string> = {
  web: "Search the web",
  operator: "Ask the operator",
  you: "You answer",
  commercial: "Commercial check",
};

export const COULD_RULE_OUT = "Could rule it out";
export const STOP_RULE_NIGHTS = 2;
export const stopRuleText = (to: Route) =>
  `Stopped searching: ${STOP_RULE_NIGHTS} nights with nothing new. Moved to ${ROUTE_LABEL[to]}.`;

export const UNCERTAIN_LABEL: Record<UncertainState, string> = {
  open: "Open",
  to_confirm: "To confirm",
  partly_backed: "Partly backed",
  backed: "Backed for your role",
};

export const CHECK_FIRST: Record<"money" | "access", string> = {
  money: "Check first: the money",
  access: "Check first: your access",
};

export const INPUT_ORIGIN_LABEL: Record<InputOrigin, string> = {
  your_profile: "Your profile",
  operator_statement: "Operator's statement",
  documented_deal: "Documented deal",
  scenario_input: "Scenario input: needs an answer",
  not_known: "Not known: needs an answer",
};

export const INCOME_KIND_LABEL: Record<IncomeKind, string> = {
  once: "Once per deal",
  recurring: "Every year, recurring",
};

export const EFFORT_LABELS = {
  conversations: "Conversations",
  proposals: "Proposals",
  months: "Months",
  fall_through: "Deals that fall through",
} as const;

export const STAGE_LABEL: Record<Stage, string> = {
  lead: "Lead",
  dossier: "Dossier",
  commercial_check: "Commercial check",
  in_market: "In the market",
  paid: "Paid",
};

export const STAGE_LINE: Record<Stage, string> = {
  lead: "The engine found it.",
  dossier: "Who does what and what is known about the money.",
  commercial_check: "Economics, access, execution.",
  in_market: "Four milestones, from a lead the partner accepts to a first payment.",
  paid: "A first payment arrived.",
};

export const CHECK_QUESTIONS: Record<CheckKey, { name: string; question: string }> = {
  economics: {
    name: "Economics",
    question: "can a comparable deal reach your minimum, and what backs that math?",
  },
  access: {
    name: "Access",
    question: "can you reach the sellers, buyers or clients it needs?",
  },
  execution: {
    name: "Execution and getting paid",
    question: "can the deal be completed, and what must happen for you to be paid?",
  },
};

export const CHECK_SEPARATE_RESULTS =
  "'You can take part' and 'it can reach your minimum' are separate results.";

export const VERDICT_LABEL: Record<Verdict, string> = {
  yes: "Yes",
  not_yet: "Not yet",
  no: "No",
  not_checked: "Not checked",
};

export const MILESTONES = [
  "Lead accepted by the partner",
  "Proposal sent",
  "Agreement with a client",
  "First payment",
] as const;

export const CONTACT_KIT = {
  title: "Your next contact",
  who: "Who",
  what_to_ask: "What to ask",
  message_draft: "Message draft",
  moves_forward: "What moves it forward",
  copy: "Copy message",
  mark_sent: "Mark as sent",
} as const;

export const ACTIONS = {
  work: "Work on this",
  open_dossier: "Open the dossier",
  not_for_me: "Not for me",
  start_check: "Start a commercial check",
  set_aside: "Set aside",
  know_this: "I know this business",
  bring_back: "Bring back",
  review_again: "Review again",
} as const;

export const NOT_FOR_ME_REASONS = [
  "Too much capital",
  "Too long without getting paid",
  "It's work I want to stop doing",
  "Not my thing",
] as const;

export const CHECK_RESULT_TAG = {
  worth_another_check: "Worth another check",
  dropped: "Dropped",
} as const;

/** Starting list of mechanisms. Open: the engine may add one that fits none of these. */
export const STARTING_MECHANISMS: { name: string; what: string }[] = [
  { name: "Origination", what: "Finds the deal and passes it to a specialist. Paid at closing." },
  { name: "Brokerage", what: "Runs the sale between buyer and seller. Paid a commission." },
  { name: "Liquidation", what: "Turns the assets of a closing operation into cash for a share." },
  { name: "Representation", what: "Sells a maker's product in a territory for a commission." },
  { name: "Placement", what: "Fills a hard-to-fill need (people, capacity) for a fee." },
  { name: "Recovery on contingency", what: "Recovers money owed or overpaid and keeps a share." },
  { name: "Contract coordination", what: "Wins one large contract and coordinates subcontractors." },
  { name: "Buy and transform", what: "Buys an asset, fixes what limits its value, sells it." },
  { name: "Buy and finance", what: "Buys an asset and sells it on installments." },
];
