import type {
  AwayVerdict,
  Backing,
  BusinessPlan,
  CheckKey,
  GoalBasis,
  IncomeKind,
  InputOrigin,
  Interest,
  LadderState,
  Lane,
  Lead,
  RoleTag,
  Route,
  Stage,
  UncertainState,
  Verdict,
} from "./types";

/** Exact interface wording. Screens and emails take their text from here. */

export const APP_NAME = "Next Move B";

export const ENGINE_ACTIVITY = {
  last: "Last activity",
  final: "Final search",
  published: "New cards",
  coverage: "Leads and new cards come from regular searches. Searches and cost include all research that day.",
  unavailable: "N/A",
} as const;

export const NAV = {
  opportunities: "Opportunities",
  working: "Finalists",
  about: "About me",
  profile: "My profile",
  engine: "Engine",
  report: "Report",
} as const;

export const CARD_LABELS = {
  you_would: "YOU WOULD",
  why_it_pays: "WHY IT PAYS",
  /** The money line. Use pathLabel(goal) when the yearly goal is known. */
  keep: "PATH TO YOUR GOAL",
  away: "IF YOU LEAVE FOR TWO WEEKS",
  main_difficulty: "MAIN DIFFICULTY",
  next_step: "NEXT STEP",
} as const;

/** 500000 → "$500K", 1250000 → "$1.25M". */
export function shortMoney(n: number): string {
  if (n >= 1_000_000) return `$${Number((n / 1_000_000).toFixed(2))}M`;
  if (n >= 1_000) return `$${Number((n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1))}K`;
  return `$${n}`;
}

/** "PATH TO $500K A YEAR", or the plain label when no goal is set. */
export function pathLabel(goal: number | null | undefined): string {
  return goal && goal > 0 ? `PATH TO ${shortMoney(goal)} A YEAR` : CARD_LABELS.keep;
}

/** The same six lines, as they read on the card of the Opportunities page. */
export const CARD_TITLES = {
  you_would: "You would",
  why_it_pays: "Why it pays",
  keep: "Path to your goal",
  away: "If you leave for two weeks",
  main_difficulty: "Main difficulty",
  next_step: "Next step",
  what_it_takes: "What it would take",
  keeps: "What your role keeps",
  money: "The money",
  access: "Your access",
} as const;

export function pathTitle(goal: number | null | undefined): string {
  return goal && goal > 0 ? `Path to ${shortMoney(goal)} a year` : CARD_TITLES.keep;
}

export const AWAY_LABEL: Record<AwayVerdict, string> = {
  keeps_running: "Keeps running",
  slows: "Slows down",
  stops: "Stops",
  unknown: "Not known",
};

export const LANE_LABEL: Record<Lane, string> = {
  known: "Existing advantages",
  digital: "Natural strengths",
  contrast: "Unexpected opportunities",
};

export const LANE_LINE: Record<Lane, string> = {
  known: "Start with a customer you can reach or a problem you already understand.",
  digital: "Use work you enjoy and do well to solve a costly problem in another field.",
  contrast: "Explore a different customer, industry and way to earn, with little capital and no equipment.",
};

export const HOW_REOPEN = "How this works";

/** How the 90 days work, in four short points. The numbers come from the engine's own settings. */
export function howItWorks(input: { daily?: boolean; perNight: number; pile: number; finalists: number; exploreDays: number }) {
  return {
    title: "How this works",
    dismiss: "Got it",
    reopen: "How this works",
    email: input.daily ? "With email enabled, you can also get a daily summary." : "One email a day, with the one thing to look at.",
    points: [
      {
        key: "one",
        title: input.daily ? "Compare the ideas" : "One at a time",
        text: input.daily ? "Save an idea to get a full report. Tell us which part you liked or what put you off." : "Tell us how you feel about each idea. You can like one part and still have doubts about the rest.",
      },
      {
        key: "night",
        title: input.daily ? "Fresh ideas each morning" : `Up to ${input.perNight} new ones a night`,
        text: input.daily ? `We aim for ${Math.min(3,input.perNight)} ideas a day. We look for different kinds of work. Unread ideas stay on the list without stopping new ones.` : `Three searches explore your advantages, strengths and unfamiliar opportunities. Each idea gets a separate review. Research pauses when ${input.pile} are waiting.`,
      },
      {
        key: "learn",
        title: "It learns from you",
        text: "Your choices shape future searches. The map connects each idea to the parts you liked and the concerns you raised.",
      },
      {
        key: "clock",
        title: "90 days, three stages",
        text: `New ideas until day ${input.exploreDays}. Then you test up to ${input.finalists} finalists, and you start one.`,
      },
    ],
  } as const;
}

/** The lines of a card that show before anything is opened. */
export const GLANCE = {
  paid: "How you get paid",
  more: "The numbers, the hard part and the next step",
  less: "Hide the details",
} as const;

export const RULES = {
  title: "Your rules",
  fits: "Fits your rules",
  bends: (n: number) => (n === 1 ? "Bends 1 preference" : `Bends ${n} preferences`),
} as const;

export const WORK_LABELS = {
  to_start: "To get it started",
  normal_week: "A normal week",
  when_it_breaks: "When something breaks",
  two_weeks_away: "If you leave for two weeks",
  to_grow: "To grow it",
} as const;

export const TRY_LABELS = {
  to_test: "Money to test it",
  most_you_can_lose: "The most you can lose",
  first_signal: "Time to a first signal",
  if_it_fails: "What you are left with if it fails",
  depends_on: "Who or what it depends on",
} as const;

export const BUSINESS_PLAN_LABEL: Record<BusinessPlan, string> = {
  undecided: "Not decided",
  sell: "Sell it",
  delegate: "Keep it and hand off the running",
  close: "Wind it down",
};

export const GOAL_BASIS_LABEL: Record<GoalBasis, string> = {
  undecided: "Not decided",
  business_profit: "Profit of the business",
  take_home: "Money in my pocket",
};

export const CANT_SAY_YET = "Can't say yet";
export const SCENARIO_PREFIX = "What it would take:";
export const SCENARIO_FOOTER = "A scenario is arithmetic with visible inputs. It is not a forecast.";
export const SAME_MECHANISM_NOTE =
  "Another idea here earns money in a similar way. Compare what you would do each week.";
export const NEW_CATEGORY_PILL = "New category · found by the engine";

export const WHO_DOES_WHAT = {
  you_would: "You would",
  partner_would: "Your partner would",
  client_pays_for: "The client pays for",
  you_get_paid: "You get paid",
} as const;

export const FIRST_BUYER = {
  title: "Reaching your first buyer",
  role: "Who might buy",
  trigger: "Why they might act now",
  route: "How to reach them",
  source: "View source",
  test: "What to try first",
  signal: "When to continue or stop",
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
  commercial_check: "Economics, access, execution, and running without you.",
  in_market: "Four milestones, from a lead the partner accepts to a first payment.",
  paid: "A first payment arrived.",
};

export const CHECK_QUESTIONS: Record<CheckKey, { name: string; question: string }> = {
  economics: {
    name: "Economics",
    question: "can this reach your yearly goal, and what backs that math?",
  },
  access: {
    name: "Access",
    question: "can you reach the sellers, buyers or clients it needs?",
  },
  execution: {
    name: "Execution and getting paid",
    question: "can the work be delivered, and what must happen for you to be paid?",
  },
  autonomy: {
    name: "Runs without you",
    question: "once it is working, what keeps going if you step away for two weeks?",
  },
};

export const CHECK_SEPARATE_RESULTS =
  "'You can take part', 'it can reach your goal' and 'it runs without you' are separate results.";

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
  intro_ask: "Ask your group for an introduction",
  copy: "Copy message",
  mark_sent: "Mark as sent",
} as const;

export const JOURNEY = {
  title: "Your 90 days",
  not_started: "The clock has not started",
  start: "Start my 90 days",
  action_label: "By day 90, taking action means",
  finalists: "These are my finalists",
  extend: "Keep looking 10 more days",
  choose: "This is the one",
  done: "I am taking action",
  portrait_title: "What we've learned about you",
  portrait_sub: "Based on your profile and your reactions. You can correct it anytime.",
  portrait_yes: "This sounds like me",
  portrait_no: "Correct this",
  list_title: "Your list",
  review: (count: number) => `${count} ${count === 1 ? "idea" : "ideas"} to review`,
  caught_up: "You’re all caught up.",
  tomorrow: "Check back tomorrow. The engine searches each night and shows only ideas that pass review.",
  researching: "More ideas are being researched. Check back later.",
  paused: "Research is paused.",
} as const;

export const ACTIONS = {
  work: "Make it a finalist",
  keep: "Keep it",
  open_dossier: "Open the dossier",
  not_for_me: "Not for me",
  start_check: "Start a commercial check",
  set_aside: "Set aside",
  know_this: "I know this business",
  bring_back: "Bring back",
  review_again: "Review again",
} as const;

export const INTEREST_LABEL: Record<Interest, string> = {
  love: "I love this",
  interesting: "Interesting",
  partial: "I like part of it",
  pass: "Not for me",
};

export const PART_REASONS = [
  "Solving complex problems",
  "Coordinating suppliers",
  "Building systems",
  "Teaching people",
  "Handling high-value projects",
  "Automating repetitive work",
] as const;

export const NOT_FOR_ME_REASONS = [
  "Too much cold outreach",
  "Hard to stand out",
  "Too easy to replace with AI",
  "Needs me there to run",
  "Too many people to manage",
  "Needs expensive equipment",
  "Too much debt or capital",
  "Too close to what I do now",
  "Too many small clients",
  "The math needs too much volume",
  "Doesn't excite me",
] as const;

/** What pulls the member to an opportunity they keep. One tap each, more than one allowed. */
export const KEEP_REASONS = [
  "Runs without me",
  "A few big clients, not many small ones",
  "Money comes back every month",
  "Uses what I already know",
  "People I know would buy it",
  "Cheap to test",
  "I would enjoy the work",
] as const;

/** The reasons as they are written on the map of threads, where a label has little room. */
export const REASON_SHORT: Record<string, string> = {
  "Solving complex problems": "Solving problems",
  "Coordinating suppliers": "Coordinating suppliers",
  "Building systems": "Building systems",
  "Teaching people": "Teaching people",
  "Handling high-value projects": "High-value projects",
  "Automating repetitive work": "Automating work",
  "Too much cold outreach": "Cold outreach",
  "Hard to stand out": "Hard to stand out",
  "Too easy to replace with AI": "AI could replace it",
  "Runs without me": "Runs without me",
  "A few big clients, not many small ones": "A few big clients",
  "Money comes back every month": "Money every month",
  "Uses what I already know": "What I already know",
  "People I know would buy it": "People I know would buy",
  "Cheap to test": "Cheap to test",
  "I would enjoy the work": "I would enjoy it",
  "Needs me there to run": "Needs me there",
  "Too many people to manage": "Too many people",
  "Needs expensive equipment": "Expensive equipment",
  "Too much debt or capital": "Too much capital",
  "Too close to what I do now": "Too close to what I do",
  "Too many small clients": "Too many small clients",
  "The math needs too much volume": "Needs too much volume",
  "Doesn't excite me": "Doesn't excite me",
};

/** Ways the member can say what taking action means by day 90. They can write their own. */
export const ACTION_EXAMPLES = [
  "A first client is paying me",
  "A signed agreement with a partner or a first client",
  "10 sales conversations done and a price people said yes to",
] as const;

/**
 * When the same reason sets aside several opportunities, the platform offers
 * to turn it into a deal-breaker. A reason with no rule here never does.
 */
export const REASON_TO_RULE: Record<string, string> = {
  "Needs me there to run": "Anything that stops when I step away",
  "Too many people to manage": "A team I have to manage day to day",
  "Needs expensive equipment": "Expensive equipment that produces the revenue",
  "Too much debt or capital": "Heavy debt or a large amount of my own capital",
  "Too close to what I do now": "Work like my current business",
  "Too many small clients": "Many small clients that each pay little",
};

/** How many set aside for the same reason before a rule is suggested. */
export const SUGGEST_AFTER = 2;

export const CHECK_RESULT_TAG = {
  worth_another_check: "Worth another check",
  dropped: "Dropped",
} as const;

/**
 * Starting list of mechanisms. Open: the engine may add one that fits none of these.
 * Some pay per deal and some every month; neither is preferred by itself.
 */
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
  {
    name: "Recurring service",
    what: "Solves one narrow problem for a fee every month, delivered remotely by a small team or by software.",
  },
  { name: "Niche software", what: "A tool for one industry's specific job, paid by subscription." },
  {
    name: "Information or data",
    what: "Sells data, leads or know-how that a buyer cannot easily put together alone.",
  },
  { name: "Asset with income", what: "Owns something that pays, such as land, notes or small real estate." },
];

export const OUTLOOK_LABELS = {
  title: "What could keep this business growing?",
  advantage: "Why customers might stay",
  technology: "What AI could replace",
  scale: "What could limit growth",
  path: "How your role could change",
  scenario: "One possible path. Each step depends on what you learn along the way.",
  start: "At the start",
  month_6: "6 months",
  year_1: "Year 1",
  year_3: "Year 3",
  year_5: "Year 5",
} as const;

export const BRIEFS = {
  title: "Daily ideas",
  intro: "Save an idea to start its full report, or open the brief to investigate first.",
  work: "Your part", fit: "Why it might suit you", evidence: "Market evidence",
  risk: "Biggest unknown", test: "A first test", buyer: "Who could pay",
  more: "Open brief", request: "Research this idea", route: "Find a buyer", terms: "Check the source",
  newDay: "Today’s ideas", archive: "Earlier ideas",
  checking: "Research is queued or in progress. Your brief stays available here.",
  failed: "Research could not finish. You can try again in six hours.",
  limits: "The figure applies to the linked example. Owner income is unknown.",
  searchOnly: "The linked source gives context for this work. Check the terms directly with the provider.",
  saved: "Full report requested",
  declined: "The full review found a problem",
  preview: "First look",
  signal: "What the source shows",
  outside: "Why they might hire you",
  accessOpen: "This route to buyers still needs testing.",
  priceOpen: "Price and owner income are unconfirmed.",
  commercialTest: "What would count",
  scheduled: "search batches scheduled",
  stock: "Reviewed ideas stay private until publication. Below six, the engine works towards nine within the budget.",
  paused: "Paid research is on hold. Ideas in reserve can still be delivered.",
} as const;

// Earlier briefs mixed quoted prices into the observation. If a new
// page check cannot confirm those figures, keep the link but hide the copy.
export function briefMarket(lead: Lead) {
  const matched = lead.price_check === "matched";
  if (lead.test_plan) {
    const price = matched ? lead.published_terms : null;
    return {
      observation: [lead.first_evidence, price].filter(Boolean).join(" "),
      note: price ? BRIEFS.limits : BRIEFS.priceOpen,
    };
  }
  if (!matched && (lead.first_buyer || lead.price_check === "search")) {
    return { observation: BRIEFS.searchOnly, note: BRIEFS.priceOpen };
  }
  return { observation: lead.first_evidence || lead.you_get_paid || "", note: matched ? BRIEFS.limits : "" };
}
