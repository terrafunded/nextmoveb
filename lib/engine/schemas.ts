import "server-only";
import {
  AWAY_VERDICTS,
  BACKINGS,
  CardSchema,
  ContactKitSchema,
  CoverSchema,
  DossierSchema,
  FirstBuyerSchema,
  INCOME_KINDS,
  INPUT_ORIGINS,
  LADDER_STATES,
  LANES,
  LaunchPlanSchema,
  LeadSchema,
  OUTLOOK_BACKINGS,
  PortraitSchema,
  ROLE_TAGS,
  ROUTES,
  SourceSchema,
  UNCERTAIN_STATES,
  type Backing,
  type Card,
  type ContactKit,
  type Dossier,
  type Lane,
  type LaunchPlan,
  type Lead,
  type Portrait,
  type Profile,
  type Route,
  type Source,
} from "@/lib/types";
import { LADDER_RUNGS, LANE_LINE, REASON_SHORT, SIX_QUESTIONS, STARTING_MECHANISMS } from "@/lib/vocab";
import type { SubmitTool } from "./anthropic";

/**
 * The "submit" tools the model calls to hand back its work, and the parsers that
 * turn what it sends into the shapes of lib/types.ts.
 */

type Json = Record<string, unknown>;

const str = (description: string): Json => ({ type: "string", description });
const bool = (description: string): Json => ({ type: "boolean", description });
const nullableStr = (description: string): Json => ({ type: ["string", "null"], description });
const obj = (description: string, properties: Json, required?: string[]): Json => ({
  type: "object",
  description,
  properties,
  required: required ?? Object.keys(properties),
});
const arr = (description: string, items: Json, extra: Json = {}): Json => ({
  type: "array",
  description,
  items,
  ...extra,
});

const source = obj(
  "A page that supports the statement.",
  {
    title: str("Title of the page."),
    url: str(
      "The exact address as it appeared in the search results of this session. Empty string when you have none. Addresses that no search returned are removed.",
    ),
  },
);

const nullableSource: Json = {
  ...source,
  type: ["object", "null"],
  description: "The page that supports the statement, or null when there is none.",
};

const sources = arr("Pages that support it. Empty when there are none.", source);

const backing: Json = {
  type: "string",
  enum: [...BACKINGS],
  description:
    "What backs the statement. documented_deal: a public record of a real transaction. operator_statement: someone in the business says so, with no document. open_question: not known yet. assumption: your own reasoning, only for qualitative answers and never next to a money figure. to_confirm: it leans on contacts or facts about the member that the member has not confirmed. scenario_input: a number chosen to make a scenario add up.",
};

const role: Json = {
  type: "string",
  enum: [...ROLE_TAGS],
  description:
    "Whose evidence it is. your_role: it is about the same role the member would hold. context: it is about another party (the specialist firm, the dealer, the lender, the business owner). none: not about money or not applicable.",
};

const route: Json = {
  type: "string",
  enum: [...ROUTES],
  description:
    "How it can be answered. web: a search could plausibly answer it. operator: only someone in the business can say. you: only the member knows. commercial: only trying it in the market will tell.",
};

const uncertainState: Json = {
  type: "string",
  enum: [...UNCERTAIN_STATES],
  description:
    "open: no evidence yet. to_confirm: it rests on something about the member that is not confirmed. partly_backed: some evidence, not enough to decide. backed: evidence for the member's own role.",
};

const lane: Json = {
  type: "string",
  enum: [...LANES],
  description: `The lane this niche belongs to. ${LANES.map((l) => `${l}: ${LANE_LINE[l]}`).join(" ")}`,
};

// ---------- scout ----------

const leadItem = obj("One new niche.", {
  lane,
  title: str(
    "Name the niche with a verb, customer and specific problem. No company names.",
  ),
  mechanism: str(
    "Name how the business earns money in a few words.",
  ),
  industry: str("Name the industry in two or three words."),
  pitch: str("Two sentences: what the niche is and why it could suit this member and their rules."),
  you_would: str("What the member would do in a normal week. One sentence starting with a verb."),
  partner_would: str(
    "What the partner would do and what kind of person or firm could do it. 'No partner needed.' when there is none.",
  ),
  client_pays_for: str("What is bought, and who the money goes to."),
  you_get_paid: str("Who pays the member, when, and under which conditions, as far as it is known."),
  acquisition: str("How the first buyers could be reached and who would sell. Flag unconfirmed access."),
  growth: str("What can be reused or delegated to grow, and the main constraint on doing so."),
  advantage: str("Why customers might keep choosing this business as tools improve. Label hypotheses."),
  why_it_pays: str("Who pays, why they pay it, and whether it is paid once per deal or comes back every month."),
  first_evidence: str("Say what the page establishes in one or two sentences. A published offer shows a price. It cannot prove a completed sale."),
  unknown: str(
    "What is still unknown and matters most: the money for the member's role, whether it would run without them, and what it needs (capital, debt, time before the first payment) when the profile sets no limit.",
  ),
  sources: { ...sources, description: "Evidence for the buyer's spending or a real provider's terms for this work. A buyer directory alone cannot establish either." },
});

export const SCOUT_TOOL: SubmitTool = {
  name: "submit_leads",
  description:
    "Submit the strongest supported niche and, if available, one distinct supported alternative in the same lane. Empty if neither qualifies. Call once after searching.",
  input_schema: {
    type: "object",
    properties: { leads: arr("Up to two unrelated niches for the requested lane in order of evidence quality.", leadItem, { maxItems: 2 }) },
    required: ["leads"],
  },
};

// Early ideas need a real commercial example and a workable test. Price
// and a second, independent buyer page add information when available.
const briefItem = obj("A specific business the member could test.", {
  ...(leadItem.properties as Json),
  lane: { type: "string", enum: [...LANES], description: "Closest category. You can change the search category." },
  title: str("Short searchable name of the work and who would buy it. No price or company name."),
  pitch: str("Why the work could be enjoyable for this member and any important preference it bends."),
  client_pays_for: str("The specific output a buyer would order. Describe the proposed offer in one sentence."),
  you_get_paid: str("Proposed billing unit and when to charge. Leave the price open."),
  why_it_pays: str("One plausible reason the buyer might hire an outsider even with internal staff and automation. Give a specific circumstance. Mark it as a possibility."),
  first_evidence: str("One fact the linked operator, purchasing notice or award actually shows. No amounts, conjecture or claims about personal earnings."),
  sources: { ...sources, minItems: 1, maxItems: 1, description: "The single best commercial page for that observation. Copy the exact URL from this search." },
  published_terms: nullableStr("Optional. One price with currency and billing unit shown for this exact work on that page. Otherwise null. All figures belong here only."),
  test_plan: obj("Proposed route and small paid test. No links, personal details, guarantees, amounts or implied access.", {
    role: str("The person with budget authority and type of organization."),
    trigger: str("A concrete sign to look for before making an offer."),
    route: str("How to find one suitable organization and which role to approach. Frame as an action to try. No assumed introduction or list."),
    test: str("A specific small paid offer to test this week. No assumed access."),
    signal: str("What commitment to look for and a clear stopping point if it fails."),
  }),
});

export const BRIEF_TOOL: SubmitTool = {
  name: "submit_briefs",
  description: "Submit one or two distinct commercial ideas. Skip unsupported examples. A quote or directory is optional.",
  input_schema: obj("Results", {
    leads: arr("Independent ideas, strongest first.", briefItem, { maxItems: 2 }),
  }),
};

const buyerItem = obj("One route for the specified buyer problem.", {
  ref: { type: "integer", minimum: 1, maximum: 2, description: "The original ref in the request." },
  missing: nullableStr("Null with a public route. Otherwise explain why the results could not locate a relevant buyer."),
  first_buyer: { ...obj("A public route to the first buyer, independent of any hoped-for partner. Plain English for the member.", {
    role: str("Budget holder and precise kind of organization. No personal names."),
    trigger: str("What observable event or pain makes this a buyer now? Phrase as a sign to look for."),
    route: str("Where to find matching buyers on the cited page and how to approach one. Name a specific list, filter, request or application step. Flag access conditions."),
    test: str("One small action this week to test willingness to pay. Specify a concrete offer or ask. Never imply it was sent."),
    signal: str("What observable response would justify a next step, and when to stop. Interest alone is insufficient."),
    source: { ...source, description: "A page from this search that actually locates these buyers or their buying process. Independent of the spending evidence in sources." },
  }), type: ["object", "null"] },
});

export const BUYERS_TOOL: SubmitTool = {
  name: "submit_buyers",
  description: "Return one public route or a specific gap per assigned ref. Call once.",
  input_schema: {
    type: "object",
    properties: { buyers: arr("One result per assigned ref.", buyerItem, { minItems: 1, maxItems: 2 }) },
    required: ["buyers"],
  },
};

export type ScoutLead = {
  title: string;
  mechanism: string;
  industry: string;
  new_mechanism: boolean;
  lead: Lead;
};

// ---------- dossier ----------

const uncertainLine = (what: string): Json =>
  obj(what, {
    state: uncertainState,
    note: str("A few words on what it rests on, for example 'rests on your plant and facility clients'."),
  });

const cardSchema = obj("The lines the member reads first. Short: each line fits on a phone.", {
  you_would: str(
    "What the member would do in a normal week once it is running, in plain terms. One or two sentences starting with a verb.",
  ),
  why_it_pays: str("Who pays and why they pay it. One or two short sentences."),
  keep: obj(
    "The path to the member's yearly goal. The amount itself is given once, in dossier.money.keep.",
    {
      text: str(
        "One or two sentences: what is known that this role keeps per unit (per client per month, per deal, per year), and whose figure it is. When the only figures are another party's, say so plainly.",
      ),
      warning: nullableStr(
        "One plain fact about the path, only when it matters, for example 'Needs about 40 clients, which is a lot for a team of two.' Otherwise null.",
      ),
      scenario: nullableStr(
        "Copy the calculation from dossier.money.scenario.text. For a take-home goal, account for all costs and deductions, including taxes.",
      ),
    },
  ),
  away: obj("What happens if the member steps away for two weeks once the business is working.", {
    verdict: {
      type: "string",
      enum: [...AWAY_VERDICTS],
      description:
        "keeps_running: sales and delivery go on without the owner. slows: what is in motion continues, new business waits. stops: the business needs the owner to sell or deliver. unknown: no source shows how operators run it.",
    },
    text: str(
      "One or two sentences on what keeps going and what stops, based on how real operators of this model run it. With unknown, say what is not known.",
    ),
    backing,
  }),
  main_difficulty: str("The one thing that makes this hard to get going or to keep going. One sentence."),
  next_step: obj("The one action that would reduce the decisive uncertainty.", {
    text: str("One specific action to test the biggest uncertainty this week."),
    route,
  }),
  uncertain: obj("The decisive uncertainty.", {
    money: uncertainLine("Whether the member's own role can reach their yearly goal."),
    access: uncertainLine("Whether the member can reach the sellers, buyers or clients it needs."),
    check_first: {
      type: "string",
      enum: ["money", "access"],
      description: "Which of the two could rule the opportunity out faster.",
    },
  }),
});

const backed = (what: string): Json =>
  obj(what, {
    value: str("A number, a range, 'None needed' or 'Not known'."),
    backing,
  });

const outlookFinding = (question: string): Json =>
  obj(question, {
    text: str("One specific sentence. Ask a concrete question when the answer is unknown."),
    backing: {
      type: "string",
      enum: [...OUTLOOK_BACKINGS],
      description: "Use documented_deal or operator_statement only with a supporting page. Use assumption for reasoning and open_question for missing evidence.",
    },
    source: nullableSource,
  });

const dossierSchema = obj("Everything behind the card.", {
  who_does_what: obj("Defined before any figure.", {
    you_would: str("What the member does."),
    partner_would: str("What the partner would handle in sales, delivery or operations. 'No partner needed.' when there is none."),
    partner_kind: str("What kind of person or firm would fill that role."),
    client_pays_for: str("What is bought, and who the money goes to."),
    you_get_paid: str("Who pays the member, when, and under which conditions."),
  }),
  six_questions: arr(
    `Exactly six answers, in this order: ${SIX_QUESTIONS.map((q, i) => `${i + 1}. ${q}`).join(" ")}`,
    obj("One answer.", {
      answer: str(
        "One to three sentences. When it is not known, say what is not known and for whom. Question 3 is about the member's role, not about the specialist firm.",
      ),
      backing,
      sources,
    }),
    { minItems: 6, maxItems: 6 },
  ),
  money: obj("What is known about the money.", {
    found: arr(
      "Every figure or payment term you found, each saying what it is and whose it is.",
      obj("One finding.", {
        what: str("What the figure measures, including its unit."),
        whose: str("Whose money it is. Use 'Yours' or name the other party."),
        known: str("What is known, in a few words. 'Not published' when it is not known."),
        backing,
        role,
        source: nullableSource,
      }),
    ),
    keep: obj("What the member keeps.", {
      amount: nullableStr(
        "What this role keeps per unit, such as '$2K–$4K a month per client' or '$8K–$35K per sale', only when a source shows what someone in the member's same role was paid or keeps. Always say the unit. Otherwise null. Never an estimate.",
      ),
      reason: str(
        "With an amount: what it is before or after which costs. With null: why it cannot be said yet, in one sentence.",
      ),
      backing,
      role,
    }),
    scenario: obj(
      "The path to the member's yearly goal: arithmetic that shows the volume it would take. Always required. It is not a forecast.",
      {
        text: str(
          "Show the yearly goal calculation with required volume and costs. If only the enough figure looks plausible, also show that calculation and the shortfall to the goal.",
        ),
        inputs: arr(
          "Every number used in the arithmetic.",
          obj("One input.", {
            label: str("The number and what it is, for example '$500,000 yearly goal' or '$2,500 a month per client'."),
            origin: {
              type: "string",
              enum: [...INPUT_ORIGINS],
              description:
                "Where the number comes from. your_profile: the member's profile. operator_statement or documented_deal: a source. scenario_input: a number you chose, which needs an answer. not_known: needs an answer.",
            },
          }),
        ),
      },
    ),
    kind_of_income: {
      type: "string",
      enum: [...INCOME_KINDS],
      description:
        "once: paid once per deal. recurring: comes back every month or every year from the same clients or assets.",
    },
  }),
  effort: obj("Effort to get paid once. 'Not known' is a valid value.", {
    conversations: backed("Conversations needed to land one deal."),
    proposals: backed("Proposals needed."),
    months: backed("Months until the first payment."),
    fall_through: backed("Share of deals that fall through."),
  }),
  work: obj("What the member would actually do. One to three plain sentences each. 'Not known' is a valid answer.", {
    to_start: str(
      "What they would have to learn, build, sell or hire to get it going, what carries over from what they already know and what is new.",
    ),
    normal_week: str("Their own tasks in a normal week once it is running, and what others do."),
    when_it_breaks: str("Who answers when something goes wrong, and how often the owner is interrupted."),
    two_weeks_away: str("What keeps running and what stops if they step away for two weeks."),
    to_grow: str("What grows besides revenue when it grows: people, capital, support, complexity."),
    outlook: obj("What could keep this business valuable as it grows.", {
      advantage: outlookFinding("Why might customers choose this over a competitor, and how easily could others copy it?"),
      technology: outlookFinding("What might cheaper AI or technology replace, and what would still be worth paying for?"),
      scale: outlookFinding("What can grow without more owner hours, and where would capacity run out?"),
      path: obj("One possible path for the owner. One short conditional action or open question per stage. Avoid forecasts.", {
        start: str("What you would do yourself to test demand."),
        month_6: str("What you could standardize if demand repeats."),
        year_1: str("What could be handed off and to whom, if margins allow."),
        year_3: str("What could expand and what might prevent it."),
        year_5: str("What could operate without you, what would still need you and why."),
      }),
    }),
  }),
  try_cost: obj("What a first test costs and what stays behind if it fails. 'Not known' is a valid answer.", {
    to_test: str("The money a first, bounded test would take."),
    most_you_can_lose: str("The most that test can lose."),
    first_signal: str("How long until a first commercial signal, and what that signal is."),
    if_it_fails: str(
      "What stays behind if it does not sell: leases, staff, inventory, debt, contracts. 'Nothing' when that is true.",
    ),
    depends_on: str("Whether it leans on one client, one supplier, one platform or one person."),
  }),
  rules: obj("The opportunity against the member's own rules. List only what the evidence shows.", {
    breaks: arr(
      "Each deal-breaker from the profile that the research shows this breaks, written as '<the member's rule>: <why, in one sentence>'. Empty when it breaks none. Any entry means outcome reject.",
      str("One deal-breaker and why it is broken."),
    ),
    bends: arr(
      "Each preference from the profile that this bends, written as '<the preference>: <why, in one sentence>'. Empty when it fits them all.",
      str("One preference and why it is bent."),
    ),
  }),
  who_tried: arr(
    "People who tried this and it did not work. Empty when you searched and found none.",
    obj("One case.", {
      text: str("What happened, in one sentence."),
      backing,
      source: nullableSource,
    }),
  ),
  evidence_ladder: arr(
    `Exactly five rungs, in this order: ${LADDER_RUNGS.map((r, i) => `${i + 1}. ${r}`).join(" ")}`,
    obj("One rung.", {
      state: {
        type: "string",
        enum: [...LADDER_STATES],
        description:
          "proven: a documented source shows it. claimed: an operator says so, with no document. not_yet: nothing found.",
      },
      note: str("One sentence on what was found. Empty for not_yet."),
      source: nullableSource,
    }),
    { minItems: 5, maxItems: 5 },
  ),
  rules_to_check: nullableStr(
    "A licence, registration or written agreement the member's role may need to be paid legally where they live, in one or two sentences. It flags what to check; it is not legal advice. Null when nothing applies.",
  ),
  sources: arr("Every page used anywhere in the dossier.", source),
});

const questionItem = obj("One open question.", {
  text: str("The question, as the member would ask it."),
  route,
  could_rule_out: bool("True when the answer could rule the opportunity out."),
});

const contactKitSchema: Json = {
  type: ["object", "null"],
  description:
    "The contact for the first question in your list whose route is operator or commercial. Null when no question needs a contact.",
  properties: {
    who: str("Who to contact, as a kind of firm or person and how many. No invented names."),
    what_to_ask: arr("Up to three questions to ask them, word for word.", str("One question."), {
      maxItems: 3,
    }),
    message_draft: str(
      "A short first message in the member's voice. It says who they are in general terms and what they are asking. It does not overclaim, promise deals or mention this research tool.",
    ),
    moves_forward: str("What answer would move this forward, and what answer would rule it out."),
    intro_ask: str(
      "One or two sentences the member can say or send to people they already know (the owners in their peer group, their clients) to be introduced to this kind of contact. It names the kind of person and says the member has a few questions for them. No invented names. Empty when an introduction makes no sense.",
    ),
  },
  required: ["who", "what_to_ask", "message_draft", "moves_forward", "intro_ask"],
};

export const DOSSIER_TOOL: SubmitTool = {
  name: "submit_dossier",
  description:
    "Hand in the dossier. Call it once, after searching. Use outcome 'reject' when the niche does not hold up.",
  input_schema: {
    type: "object",
    properties: {
      outcome: {
        type: "string",
        enum: ["ready", "reject"],
        description:
          "ready: the dossier can be shown. reject: it breaks a deal-breaker, no real business was found, the role is not open to a newcomer, it plainly exceeds a limit the profile sets, or evidence rules out reaching even the member's enough figure at a credible scale. Use the yearly goal for that test only when no enough figure is set. Treat missing evidence on margins or capacity as an open question. Bending a preference is not a reason to reject.",
      },
      reject_reason: str(
        "For reject: the reason in one sentence. When a deal-breaker is broken it starts 'Breaks a deal-breaker: ' and names the rule. Empty for ready.",
      ),
      lane,
      title: str("The title, sharpened if the research made the niche more precise."),
      mechanism: str(
        `How the money is made. Use one of these names when it fits: ${STARTING_MECHANISMS.map((m) => m.name).join(", ")}. Otherwise a short new name.`,
      ),
      industry: str("The industry, two or three words."),
      card: cardSchema,
      dossier: dossierSchema,
      questions: arr(
        "Three to six open questions, ordered by what could rule the opportunity out: the economics of the path first, then whether it runs without the owner, then access.",
        questionItem,
      ),
      contact_kit: contactKitSchema,
    },
    required: ["outcome", "reject_reason", "title", "mechanism", "industry"],
  },
};

export const REFRESH_TOOL: SubmitTool = {
  name: "submit_refresh",
  description: "Hand in the updated card and dossier. Call it once.",
  input_schema: {
    type: "object",
    properties: {
      card: cardSchema,
      dossier: dossierSchema,
      new_questions: arr(
        "Questions that the new information opened. Empty when there are none. Do not repeat questions that already exist.",
        questionItem,
      ),
      what_changed: str(
        "One sentence on what the new information changed about the money, the access, running without the owner or the member's rules. Empty when it changed nothing.",
      ),
    },
    required: ["card", "dossier", "new_questions", "what_changed"],
  },
};

// ---------- question ----------

export const ANSWER_TOOL: SubmitTool = {
  name: "submit_answer",
  description: "Hand in what the search found for this one question. Call it once.",
  input_schema: {
    type: "object",
    properties: {
      found: bool(
        "True only when a page you found answers the question or narrows it in a way that matters. False when the search brought nothing new.",
      ),
      answer: str("For found: the answer in one to three sentences, saying whose figure it is. Otherwise empty."),
      backing,
      sources,
      next_route: {
        type: "string",
        enum: ["operator", "you", "commercial"],
        description:
          "If the web cannot answer it, who can: operator (someone in the business), you (the member), commercial (trying it in the market).",
      },
      note: str("One sentence on what you searched and why it did or did not answer the question."),
    },
    required: ["found", "answer", "backing", "sources", "next_route", "note"],
  },
};

// ---------- contact kit ----------

export const CONTACT_TOOL: SubmitTool = {
  name: "submit_contact",
  description: "Hand in the prepared contact. Call it once.",
  input_schema: {
    type: "object",
    properties: (contactKitSchema.properties ?? {}) as Json,
    required: ["who", "what_to_ask", "message_draft", "moves_forward", "intro_ask"],
  },
};

// ---------- portrait ----------

export const PORTRAIT_TOOL: SubmitTool = {
  name: "submit_portrait",
  description: "Summarize the profile and reactions, linking each signal to real reactions. Call it once.",
  input_schema: {
    type: "object",
    properties: {
      text: str(
        "Two or three brief paragraphs, at most 90 words total, addressed to the member as 'you'. Use the current profile and reactions to describe the work they want and how much the business would need them over time. Keep inferences tentative.",
      ),
      signals: arr(
        "Three to six patterns, the strongest first. Fewer when there are few reactions.",
        obj("One pattern.", {
          pattern: str(
            "One sentence addressed to the member, for example 'You pass on anything where many small clients each pay little.'",
          ),
          evidence: str(
            "The reactions it comes from, in a few words, naming each opportunity by a short label, for example '2 passes: the payroll service and the inspection packages.'",
          ),
          short: str(
            "The same pattern in four to seven words, as a plain statement of what they want, for example 'It runs without you there every day' or 'A few big clients, not many small ones'. No full stop.",
          ),
          reasons: arr(
            "The reasons the member tapped that this pattern rests on, copied exactly from the list of reasons in the task. Empty when it rests only on lines they wrote.",
            str("One reason, exactly as written in the list."),
          ),
          ideas: arr(
            "The references of the opportunities whose reactions this pattern comes from, such as 'I3'. At least one.",
            str("One reference."),
          ),
        }),
      ),
      question: nullableStr(
        "One question for the member whose answer would settle the biggest thing the reactions leave unclear. Concrete, answerable in one line, and not asked before. Null when nothing important is unclear.",
      ),
    },
    required: ["text", "signals", "question"],
  },
};

export type PortraitSubmission = Pick<Portrait, "text" | "signals" | "question">;

export function parsePortrait(output: unknown): PortraitSubmission {
  const parsed = PortraitSchema.parse(output ?? {});
  return {
    text: parsed.text.slice(0, 900),
    signals: parsed.signals
      .filter((s) => s.pattern)
      .slice(0, 6)
      .map((s) => ({
        pattern: s.pattern.slice(0, 240),
        evidence: s.evidence.slice(0, 240),
        short: s.short.replace(/[.\s]+$/, "").slice(0, 64),
        // Only the reasons that exist as buttons. Anything else was made up.
        reasons: [...new Set(s.reasons.map((r) => r.trim()).filter((r) => r in REASON_SHORT))],
        ideas: [...new Set(s.ideas.map((r) => r.trim().toUpperCase()).filter(Boolean))].slice(0, 30),
      })),
    question: parsed.question ? parsed.question.slice(0, 300) : null,
  };
}

// ---------- launch plan ----------

export const LAUNCH_TOOL: SubmitTool = {
  name: "submit_launch_plan",
  description: "Hand in the first weeks of the opportunity the member picked. Call it once.",
  input_schema: {
    type: "object",
    properties: {
      this_week: arr(
        "Three to five actions for the next seven days. Each starts with a verb and is small enough to finish in one sitting. The first one is a conversation with a real person.",
        str("One action."),
        { minItems: 3, maxItems: 5 },
      ),
      weeks: arr(
        "What comes after the first week, in two to four blocks that end on the last day of the 90.",
        obj("One block.", {
          label: str("The days it covers, for example 'Days 8 to 21'."),
          focus: str("What this block is for, in one sentence."),
          actions: arr("Two to four actions.", str("One action, starting with a verb."), {
            maxItems: 4,
          }),
        }),
        { maxItems: 4 },
      ),
      first_payment: str(
        "What the first payment or signed commitment would be, who it comes from, and the day of the 90 it should have arrived by if this is working. One or two sentences.",
      ),
      stop_if: arr(
        "Two or three plain signs that say stop and go back to the other finalists.",
        str("One sign, as a sentence."),
        { maxItems: 3 },
      ),
    },
    required: ["this_week", "weeks", "first_payment", "stop_if"],
  },
};

export function parseLaunchPlan(output: unknown): LaunchPlan {
  const parsed = LaunchPlanSchema.parse(output ?? {});
  const clean = (items: string[], max: number) =>
    items.map((item) => item.trim()).filter(Boolean).slice(0, max);
  return {
    this_week: clean(parsed.this_week, 5),
    weeks: parsed.weeks
      .filter((w) => w.label && (w.focus || w.actions.length > 0))
      .slice(0, 4)
      .map((w) => ({ label: w.label, focus: w.focus, actions: clean(w.actions, 4) })),
    first_payment: parsed.first_payment,
    stop_if: clean(parsed.stop_if, 3),
    written_at: null,
  };
}

// ---------- cover ----------

export const COVER_TOOL: SubmitTool = {
  name: "submit_cover",
  description: "Hand in the short name of the opportunity and the photograph that shows it. Call it once.",
  input_schema: {
    type: "object",
    properties: {
      name: str(
        "Two to four words that name this line of work, the way its owner would say it to a friend. Sentence case, no full stop. For example 'Cell tower lease broker'.",
      ),
      scene: str(
        "One photograph, described in 50 to 80 words for an image model: the place, what is in the frame, the time of day and the light. A real moment of this business.",
      ),
    },
    required: ["name", "scene"],
  },
};

export type CoverSubmission = { name: string; scene: string };

export function parseCover(output: unknown): CoverSubmission {
  const parsed = CoverSchema.parse(output ?? {});
  return {
    name: parsed.name.replace(/[.\s]+$/, "").slice(0, 48),
    scene: parsed.scene.replace(/\s+/g, " ").slice(0, 900),
  };
}

// ---------- parsers ----------

function record(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Uses the starting name when the model wrote it with different capitals. */
export function canonicalMechanism(name: string): { mechanism: string; isNew: boolean } {
  const wanted = name.trim();
  const match = STARTING_MECHANISMS.find((m) => m.name.toLowerCase() === wanted.toLowerCase());
  return match ? { mechanism: match.name, isNew: false } : { mechanism: wanted, isNew: wanted !== "" };
}

export function parseLeads(output: unknown): ScoutLead[] {
  const leads = record(output).leads;
  if (!Array.isArray(leads)) return [];
  return leads
    .map((item) => {
      const raw = record(item);
      const { mechanism, isNew } = canonicalMechanism(text(raw.mechanism));
      return {
        title: text(raw.title).slice(0, 200),
        mechanism,
        industry: text(raw.industry).slice(0, 80),
        new_mechanism: isNew,
        lead: LeadSchema.parse(raw),
      };
    })
    .filter((lead) => lead.title.length > 0 && lead.lead.you_would.length > 0);
}

function routeFor(output: unknown, ref: number) {
  const rows = record(output).buyers;
  const matches = Array.isArray(rows) ? rows.filter(row => record(row).ref === ref) : [];
  if (matches.length !== 1) return { ref, invalid: "Expected one row for this numeric ref." };
  const row = record(matches[0]);
  const missing = text(row.missing);
  if (row.first_buyer === null && missing) return { ref, missing: missing.slice(0, 240) };
  if (missing) return { ref, invalid: "The route conflicts with a reported gap." };
  const parsed = FirstBuyerSchema.safeParse(row.first_buyer);
  if (parsed.success) return { ref, buyer: parsed.data };
  const fields = parsed.error.issues.map(i => i.path.join(".") || "first_buyer");
  return { ref, invalid: "Check first_buyer fields: " + fields.join(", ") };
}

export function buyerChecks(output: unknown, refs: number[]) {
  return refs.map(ref => {
    const { buyer, ...check } = routeFor(output, ref);
    return { ...check, found: !!buyer };
  });
}

/** Never take a route from the spending session. One exact reference
 * connects a separate search to its original lead, regardless of order. */
export function attachBuyers(leads: ScoutLead[], output: unknown): ScoutLead[] {
  return leads.map((item, i) => {
    const { buyer } = routeFor(output, i + 1);
    return { ...item, lead: { ...item.lead, first_buyer: buyer, acquisition: buyer?.route || item.lead.acquisition } };
  });
}

export type ParsedQuestion = { text: string; route: Route; could_rule_out: boolean };

export function parseQuestions(value: unknown, limit = 6): ParsedQuestion[] {
  if (!Array.isArray(value)) return [];
  const parsed: ParsedQuestion[] = [];
  for (const item of value) {
    const raw = record(item);
    const question = text(raw.text);
    if (!question) continue;
    const r = text(raw.route) as Route;
    parsed.push({
      text: question.slice(0, 400),
      route: (ROUTES as readonly string[]).includes(r) ? r : "operator",
      could_rule_out: raw.could_rule_out === true,
    });
  }
  // The ones that could rule it out go first; the model's order is kept inside each group.
  return [
    ...parsed.filter((q) => q.could_rule_out),
    ...parsed.filter((q) => !q.could_rule_out),
  ].slice(0, limit);
}

/**
 * The card takes from the dossier what both state, so the two can never
 * disagree: the amount, the kind of income and the preferences it bends.
 */
export function alignCard(card: Card, dossier: Dossier): Card {
  const keep = dossier.money.keep;
  const money =
    !keep.amount && card.uncertain.money.state === "backed"
      ? { ...card.uncertain.money, state: "partly_backed" as const }
      : card.uncertain.money;
  return {
    ...card,
    keep: {
      ...card.keep,
      amount: keep.amount,
      backing: keep.backing,
      role: keep.role,
      scenario: dossier.money.scenario.text || card.keep.scenario || null,
    },
    income_kind: dossier.money.kind_of_income,
    away: { ...card.away, text: card.away.text || dossier.work.two_weeks_away },
    rules: { bends: dossier.rules.bends },
    uncertain: { ...card.uncertain, money },
  };
}

const SOURCED_BACKINGS: Backing[] = ["documented_deal", "operator_statement"];

function linked(source: Source | null): source is Source {
  if (!source?.url || !URL.canParse(source.url)) return false;
  const url = new URL(source.url);
  return /^https?:$/.test(url.protocol) && !url.username && !url.password;
}

// A linked figure for another amount cannot establish a payout. Allow common
// shorthand such as $2K for $2,000, but keep percentages separate.
function figures(value: string): string[] {
  const normalized = value.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1");
  const tokens = normalized.matchAll(/\d+(?:\.\d+)?(?:\s*(%|[km]\b|million\b|thousand\b|percent\b))?/g);
  return Array.from(tokens, ([part, unit]) => {
    const number = parseFloat(part);
    if (unit === "%" || unit === "percent") return String(number) + "%";
    if (unit === "m" || unit === "million") return String(number * 1_000_000);
    return String(unit ? number * 1000 : number);
  });
}

function matchesFindings(value: string, backing: Backing, found: Dossier["money"]["found"]): boolean {
  const amounts = figures(value);
  const sourced = new Set(found
    .filter(row => linked(row.source) && SOURCED_BACKINGS.includes(row.backing)
      && (backing !== "documented_deal" || row.backing === "documented_deal"))
    .flatMap(row => figures(row.known)));
  return amounts.length > 0 && amounts.every(amount => sourced.has(amount));
}

// The same number can be an annual payment, a monthly fee or even a count.
// Require the actual unit of the proposed payout to survive in the finding.
function paymentUnits(text: string) {
  const normalized = text.toLowerCase()
    .replace(/\b(?:annually|annual|yearly|yr)\b/g, "per year")
    .replace(/\b(hour|day|week|month|quarter)ly\b/g, "per $1")
    .replace(/\bdaily\b/g, "per day")
    .replace(/\bmo\b/g, "month");
  return new Set(Array.from(normalized.matchAll(/(?:\b(?:a|an|each|per)\s+|\/\s*)([a-z]+)\b/g), m => m[1]));
}

function supportsAmount({ keep, found }: Dossier["money"]): boolean {
  if (!keep.amount || keep.role !== "your_role" || !SOURCED_BACKINGS.includes(keep.backing)) return false;
  const amount = keep.amount;
  const units = paymentUnits(amount);
  const dollars = /\$|\b(?:USD|dollars?)\b/i;
  if (!units.size || (!dollars.test(amount) && !/%|\bpercent\b/i.test(amount))) return false;
  return matchesFindings(amount, keep.backing, found.filter(row => {
    if (row.role !== "your_role") return false;
    const finding = row.what + " " + row.known;
    if (/\b(?:list price|asking price|posted price|retail price|gross (?:revenue|sales|billings))\b/i.test(finding)) return false;
    if (dollars.test(amount) && !dollars.test(finding)) return false;
    const sourceUnits = paymentUnits(finding);
    return sourceUnits.size === units.size && [...units].every(unit => sourceUnits.has(unit));
  }));
}

/** Use only surviving citations. This also applies to refreshes, which receive
 * the original sources and member answers but have no search tool. */
function readEvidence(raw: Json) {
  const card = CardSchema.parse(raw.card ?? {});
  const dossier = DossierSchema.parse(raw.dossier ?? {});
  const { money, six_questions, evidence_ladder, work } = dossier;
  const outlook = work.outlook;
  const pages = new Map<string, Source>();
  for (const source of [
    ...dossier.sources, ...money.found.map(row => row.source),
    ...six_questions.flatMap(row => row.sources), ...evidence_ladder.map(row => row.source),
    ...dossier.who_tried.map(row => row.source),
    ...(outlook ? [outlook.advantage.source, outlook.technology.source, outlook.scale.source] : []),
  ]) {
    if (linked(source) && !pages.has(source.url)) pages.set(source.url, source);
  }
  dossier.sources = [...pages.values()];
  money.found = money.found.filter(row => !SOURCED_BACKINGS.includes(row.backing) || linked(row.source));
  for (const input of money.scenario.inputs) {
    if ((input.origin === "operator_statement" || input.origin === "documented_deal")
        && !matchesFindings(input.label, input.origin, money.found)) {
      input.origin = "not_known";
    }
  }
  for (const rung of evidence_ladder) {
    if (rung.state !== "not_yet" && !linked(rung.source)) {
      rung.state = "not_yet";
      rung.note = "";
      rung.source = null;
    }
  }
  for (const answer of six_questions) {
    answer.sources = answer.sources.filter(linked);
    if (!answer.sources.length && SOURCED_BACKINGS.includes(answer.backing)) {
      answer.backing = "open_question";
      answer.answer = "This still needs a source.";
    }
  }
  if (money.keep.amount && !supportsAmount(money)) {
    const reason = "The available sources do not show what you would keep in this role.";
    money.keep = { amount: null, role: "your_role", backing: "open_question", reason };
    card.keep.text = reason;
    card.keep.warning = null;
    card.keep.scenario = money.scenario.text || null;
    card.uncertain.money = { state: "open", note: reason };
    if (six_questions[2]) six_questions[2] = { answer: reason, backing: "open_question", sources: [] };
    if (evidence_ladder[3]) evidence_ladder[3] = { state: "not_yet", note: "", source: null };
  }
  return { dossier, card: alignCard(card, dossier) };
}

/** "<rule>: <why>" as the model writes it, turned into the reason stored with a dropped lead. */
export function breakReason(breaks: string[]): string {
  const written = breaks.map((entry) => entry.trim()).filter((entry) => entry.length > 0);
  const first = written[0];
  if (!first) return "";
  const cut = first.indexOf(": ");
  const rule = (cut > 0 ? first.slice(0, cut) : first).replace(/[.\s]+$/, "");
  const reason = cut > 0 ? first.slice(cut + 2).trim().replace(/[.\s]+$/, "") : "";
  const why = reason ? reason[0].toUpperCase() + reason.slice(1) : "";
  const more = written.length > 1 ? ` It breaks ${written.length - 1} more.` : "";
  const sentence = why ? `${rule}. ${why}.` : `${rule}.`;
  return `Breaks a deal-breaker: ${sentence}${more}`.slice(0, 400);
}

export type DossierSubmission = {
  outcome: "ready" | "reject";
  reject_reason: string;
  title: string;
  mechanism: string;
  industry: string;
  new_mechanism: boolean;
  /** Where the model placed it. Stored only for a lead that had no lane yet. */
  lane: Lane | null;
  card: Card;
  dossier: Dossier;
  questions: ParsedQuestion[];
  contact_kit: ContactKit | null;
};

export function parseDossier(output: unknown): DossierSubmission {
  const raw = record(output);
  const { dossier, card } = readEvidence(raw);
  const { mechanism, isNew } = canonicalMechanism(text(raw.mechanism));
  const kit = raw.contact_kit ? ContactKitSchema.parse(raw.contact_kit) : null;
  const placed = text(raw.lane) as Lane;
  return {
    lane: (LANES as readonly string[]).includes(placed) ? placed : null,
    outcome: raw.outcome === "reject" ? "reject" : "ready",
    reject_reason: text(raw.reject_reason).slice(0, 400),
    title: text(raw.title).slice(0, 200),
    mechanism,
    industry: text(raw.industry).slice(0, 80),
    new_mechanism: isNew,
    card,
    dossier,
    questions: parseQuestions(raw.questions),
    contact_kit: kit && kit.message_draft && kit.who ? { ...kit, what_to_ask: kit.what_to_ask.slice(0, 3) } : null,
  };
}

export type RefreshSubmission = {
  card: Card;
  dossier: Dossier;
  new_questions: ParsedQuestion[];
  what_changed: string;
};

export function parseRefresh(output: unknown): RefreshSubmission {
  const raw = record(output);
  return {
    ...readEvidence(raw),
    new_questions: parseQuestions(raw.new_questions, 3),
    what_changed: text(raw.what_changed).slice(0, 300),
  };
}

/**
 * Words that show an open question asks what happens when the owner is not
 * there. "Owner" alone is not enough: questions about what an owner keeps
 * mention the owner too.
 */
const AWAY_QUESTION =
  /\baway\b|absen|not there|without (you|me|the owner|an owner|its owner|them)|two weeks|day to day|hands.?off|runs? (by )?itself|on its own|steps? (away|back|out)|how involved/i;

/**
 * What keeps a dossier from being shown. An empty list means it is ready:
 * who does what is defined, the six questions are answered or open, what the
 * member keeps is backed for their role or says "Can't say yet" with the path
 * as a scenario, the normal week and the two weeks away are described (or the
 * question is asked), and the next step has a route.
 */
export function dossierProblems(
  submission: { card: Card; dossier: Dossier; questions: ParsedQuestion[] },
  options: { needsQuestions: boolean; profile?: Pick<Profile, "goal_basis" | "business_plan"> },
): string[] {
  const problems: string[] = [];
  const { card, dossier } = submission;
  const who = dossier.who_does_what;

  if (!who.you_would || !who.partner_would || !who.client_pays_for || !who.you_get_paid) {
    problems.push(
      "dossier.who_does_what needs all of you_would, partner_would, client_pays_for and you_get_paid.",
    );
  }
  if (dossier.six_questions.length !== 6 || dossier.six_questions.some((q) => !q.answer)) {
    problems.push("dossier.six_questions needs exactly six answers, none empty.");
  }
  if (dossier.evidence_ladder.length !== 5) {
    problems.push("dossier.evidence_ladder needs exactly five rungs.");
  }
  if (options.needsQuestions && !dossier.sources.some(linked)) {
    problems.push("Include a source from the search or lead in dossier.sources. If none supports the business, reject it.");
  }

  const keep = dossier.money.keep;
  const calculation = dossier.money.scenario.text;
  if (options.profile?.goal_basis === "take_home" &&
    (!/\b(?:tax(?:es)?|deductions)\b/i.test(calculation) ||
      /\b(?:pre[- ]?tax|before (?:income |personal )?tax(?:es)?|(?:excluding|excludes) tax(?:es)?)\b/i.test(calculation))) {
    problems.push("For a take-home goal, state the maximum for all costs and deductions including taxes in the calculation. Do not assume a tax rate.");
  }
  if (options.profile?.business_plan === "undecided" &&
    /\b(?:on top of|added on top|in addition to (?:your |the )?(?:existing|current|present) (?:income|business)|combined (?:earnings|income))\b/i.test(calculation)) {
    problems.push("Calculate the new business alone. The member has not decided what to do with the existing business.");
  }
  if (keep.amount) {
    if (!supportsAmount(dossier.money)) {
      problems.push(
        "Only give an amount supported by a linked figure in money.found for your_role. Otherwise set it to null and write a scenario.",
      );
    }
  } else {
    if (!keep.reason) problems.push("dossier.money.keep.reason must say why it cannot be said yet.");
    if (!dossier.money.scenario.text || dossier.money.scenario.inputs.length === 0) {
      problems.push(
        "If money.found lacks a linked figure for your_role, set keep.amount to null. Give the hypothetical arithmetic in dossier.money.scenario.text and every number in inputs.",
      );
    }
    if (!card.keep.scenario) {
      problems.push("card.keep.scenario needs the path to the yearly goal in one or two sentences of arithmetic.");
    }
  }

  if (!card.you_would || !card.why_it_pays || !card.keep.text || !card.main_difficulty) {
    problems.push("card needs you_would, why_it_pays, keep.text and main_difficulty.");
  }
  if (!card.next_step.text) problems.push("card.next_step.text is empty.");

  if (!dossier.work.normal_week) {
    problems.push("dossier.work.normal_week must say what the member does in a normal week.");
  }
  if (!dossier.work.outlook) {
    problems.push(
      "Complete dossier.work.outlook. Give advantage, technology and scale with text, backing and source, plus path.start, month_6, year_1, year_3 and year_5. Use specific open questions where evidence is missing.",
    );
  }
  if (!card.away.text && card.away.verdict !== "unknown") {
    problems.push("card.away.text must say what keeps going and what stops after two weeks away.");
  }
  if (
    card.away.verdict === "unknown" &&
    options.needsQuestions &&
    !submission.questions.some((q) => AWAY_QUESTION.test(q.text))
  ) {
    problems.push(
      "card.away.verdict is unknown, so one of the open questions must ask what happens when the owner steps away for two weeks.",
    );
  }

  const hasOpenAnswer = dossier.six_questions.some((q) => q.backing === "open_question");
  if (options.needsQuestions && (!keep.amount || hasOpenAnswer) && submission.questions.length === 0) {
    problems.push("questions is empty, but the dossier leaves things open. Add at least one, with its route.");
  }
  return problems;
}

export type AnswerSubmission = {
  found: boolean;
  answer: string;
  backing: Backing;
  sources: Source[];
  next_route: Exclude<Route, "web">;
  note: string;
};

export function parseAnswer(output: unknown): AnswerSubmission {
  const raw = record(output);
  const b = text(raw.backing) as Backing;
  const next = text(raw.next_route);
  return {
    found: raw.found === true,
    answer: text(raw.answer).slice(0, 2000),
    backing: (BACKINGS as readonly string[]).includes(b) ? b : "operator_statement",
    sources: SourceSchema.array().catch([]).parse(raw.sources ?? []),
    next_route: next === "you" || next === "commercial" ? next : "operator",
    note: text(raw.note).slice(0, 400),
  };
}

export function parseContact(output: unknown): ContactKit {
  const kit = ContactKitSchema.parse(output ?? {});
  return { ...kit, what_to_ask: kit.what_to_ask.filter(Boolean).slice(0, 3) };
}
