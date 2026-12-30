import { INTERESTS, type Backing, type Interest, type Opportunity, type RoleTag } from "@/lib/types";
import {
  APP_NAME,
  AWAY_LABEL,
  BACKING_LABEL,
  BRIEFS,
  briefMarket,
  CANT_SAY_YET,
  CARD_LABELS,
  INTEREST_LABEL,
  NAV,
  NEW_CATEGORY_PILL,
  ROLE_TAG_LABEL,
  ROUTE_LABEL,
  SCENARIO_PREFIX,
  STAGE_LABEL,
  pathLabel,
} from "@/lib/vocab";

/**
 * Email bodies. Tables and inline styles only, so they hold up in every mail
 * client: no style sheets and no web fonts; the only image is the logo. Every email also has a
 * plain-text version. Everything that comes from data is escaped.
 */

export type RenderedEmail = { subject: string; html: string; text: string };

const C = {
  page: "#0A0D12",
  card: "#11151B",
  raised: "#171C24",
  line: "#1C222B",
  line2: "#2A323E",
  tx: "#F2F4F7",
  tx2: "#A9B2BF",
  tx3: "#7C8796",
  brand: "#208EFF",
  link: "#4DA3FF",
  soft: "#0F1A28",
  primary: "#1A6FE0",
  ok: "#3CCB7F",
  warn: "#F0B44C",
} as const;

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const EMAIL_FOOTER =
  "Figures say what they are and whose they are. A scenario is arithmetic with visible inputs, not a forecast.";

// ---------- small helpers ----------

/** Escapes text for HTML content and for attribute values. */
export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** One line of plain text: no line breaks, no control characters. */
function oneLine(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cuts at a word when it can, and ends with an ellipsis when it had to cut. */
export function clip(value: string, max: number): string {
  const text = oneLine(value);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}…`;
}

/** "Arrange financing" becomes "arrange financing". "CNC referrals" stays as it is. */
export function lowerFirst(value: string): string {
  return /^[A-Z][a-z]/.test(value) ? value.charAt(0).toLowerCase() + value.slice(1) : value;
}

function withStop(value: string): string {
  const text = value.trim();
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

function stripStop(value: string): string {
  return value.trim().replace(/[.\s]+$/, "");
}

export function usd(amount: number, cents = true): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

// ---------- building blocks ----------

function shell(options: { title: string; preheader: string; rows: string[] }): string {
  const rows = options.rows
    .filter((row) => row.length > 0)
    .map(
      (row, index) =>
        `<tr><td style="padding:${index === 0 ? "0" : "18px"} 0 0 0;">${row}</td></tr>`,
    )
    .join("");
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">` +
    `<title>${esc(options.title)}</title></head>` +
    `<body style="margin:0;padding:0;background:${C.page};">` +
    `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;color:${C.page};font-size:1px;line-height:1px;">${esc(clip(options.preheader, 140))}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page};">` +
    `<tr><td align="center" style="padding:0;">` +
    `<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;">` +
    `<tr><td style="padding:28px 20px 32px 20px;font-family:${FONT};font-size:15px;line-height:22px;color:${C.tx};">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>` +
    `</td></tr></table></td></tr></table></body></html>`
  );
}

/** The horizontal lockup, as an image. Mail clients do not show SVG, so this is the PNG. */
function wordmark(appUrl: string): string {
  return (
    `<a href="${esc(appUrl)}" style="text-decoration:none;">` +
    `<img src="${esc(appUrl)}/brand/nextmoveb-lockup-horizontal-on-dark.png" width="163" height="32" alt="${esc(APP_NAME)}" ` +
    `style="display:block;border:0;outline:none;width:163px;height:32px;font-family:${FONT};font-size:17px;line-height:32px;font-weight:700;color:${C.tx};">` +
    `</a>`
  );
}

function heading(title: string, sub?: string): string {
  return (
    `<h1 style="margin:0;font-family:${FONT};font-size:24px;line-height:30px;font-weight:700;letter-spacing:-0.02em;color:${C.tx};">${esc(title)}</h1>` +
    (sub
      ? `<p style="margin:6px 0 0 0;font-family:${FONT};font-size:14px;line-height:20px;color:${C.tx2};">${esc(sub)}</p>`
      : "")
  );
}

function box(options: { bg: string; border: string; padding?: string; radius?: number; html: string }): string {
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">` +
    `<tr><td bgcolor="${options.bg}" style="background:${options.bg};border:1px solid ${options.border};border-radius:${options.radius ?? 12}px;padding:${options.padding ?? "16px"};font-family:${FONT};font-size:14px;line-height:20px;color:${C.tx};">` +
    options.html +
    `</td></tr></table>`
  );
}

function label(text: string, color: string = C.tx3): string {
  return `<div style="font-family:${FONT};font-size:12px;line-height:16px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:${color};">${esc(text)}</div>`;
}

function pill(text: string, style: string): string {
  return `<span style="display:inline-block;margin:0 6px 6px 0;padding:3px 10px;border-radius:999px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:600;${style}">${esc(text)}</span>`;
}

function tag(text: string, style: string): string {
  return `<span style="display:inline-block;margin:6px 6px 0 0;padding:3px 8px;border-radius:6px;font-family:${FONT};font-size:11px;line-height:14px;font-weight:600;${style}">${esc(text)}</span>`;
}

function link(text: string, url: string, style = ""): string {
  return `<a href="${esc(url)}" style="color:${C.link};text-decoration:none;font-weight:600;${style}">${esc(text)}</a>`;
}

function button(text: string, url: string): string {
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">` +
    `<tr><td align="center" bgcolor="${C.primary}" style="background:${C.primary};border-radius:8px;">` +
    `<a href="${esc(url)}" style="display:block;padding:13px 16px;font-family:${FONT};font-size:15px;line-height:22px;font-weight:600;color:#ffffff;text-decoration:none;">${esc(text)}</a>` +
    `</td></tr></table>`
  );
}

function footer(appUrl: string): string {
  return (
    `<p style="margin:0;font-family:${FONT};font-size:12px;line-height:17px;color:${C.tx2};">` +
    `${esc(EMAIL_FOOTER)} To change what we email you, open ` +
    `${link(NAV.profile, `${appUrl}/profile`, "font-weight:400;")}.</p>`
  );
}

function footerText(appUrl: string): string {
  return `${EMAIL_FOOTER}\nTo change what we email you, open ${NAV.profile}: ${appUrl}/profile`;
}

const BACKING_STYLE: Record<Backing, string> = {
  documented_deal: `background:#12281F;color:${C.ok};`,
  operator_statement: `background:${C.soft};color:${C.link};`,
  assumption: `background:#2A2316;color:${C.warn};`,
  open_question: `background:${C.raised};color:${C.tx2};border:1px dashed #3A4453;`,
  to_confirm: `border:1px solid ${C.warn};color:${C.warn};`,
  scenario_input: `background:#2A2316;color:${C.warn};`,
};

function backingText(backing: Backing, role: RoleTag): string {
  const whose = role !== "none" ? ` · ${ROLE_TAG_LABEL[role]}` : "";
  return `${BACKING_LABEL[backing]}${whose}`;
}

// ---------- the opportunity card ----------

const dossierUrl = (appUrl: string, id: string) => `${appUrl}/opportunities/${id}`;

function line(name: string, html: string, first = false): string {
  return (
    `<div style="padding-top:${first ? "0" : "14px"};">${label(name)}` +
    `<div style="padding-top:3px;font-family:${FONT};font-size:14px;line-height:20px;color:${C.tx};">${html}</div></div>`
  );
}

function keepHtml(opportunity: Opportunity): string {
  const keep = opportunity.card.keep;
  const lead = keep.amount
    ? /^[,;]/.test(keep.text)
      ? keep.amount
      : withStop(keep.amount)
    : withStop(CANT_SAY_YET);
  const join = keep.amount && /^[,;]/.test(keep.text) ? "" : " ";
  let html = `<b style="color:${C.tx};">${esc(lead)}</b>`;
  if (keep.text) html += `${join}<span style="color:${C.tx2};">${esc(keep.text)}</span>`;
  html += `<div>${tag(backingText(keep.backing, keep.role), BACKING_STYLE[keep.backing])}</div>`;
  if (keep.warning) {
    html += `<div style="padding-top:6px;font-size:13px;line-height:18px;color:${C.warn};">${esc(keep.warning)}</div>`;
  }
  if (keep.scenario) {
    html +=
      `<div style="padding-top:8px;">` +
      box({
        bg: C.raised,
        border: C.raised,
        radius: 8,
        padding: "10px 12px",
        html: `<span style="font-size:13px;line-height:18px;color:${C.tx2};"><b style="color:${C.tx};">${esc(SCENARIO_PREFIX)}</b> ${esc(keep.scenario)}</span>`,
      }) +
      `</div>`;
  }
  return html;
}

function keepText(opportunity: Opportunity): string {
  const keep = opportunity.card.keep;
  const lead = keep.amount
    ? /^[,;]/.test(keep.text)
      ? keep.amount
      : withStop(keep.amount)
    : withStop(CANT_SAY_YET);
  const join = keep.amount && /^[,;]/.test(keep.text) ? "" : " ";
  const lines = [
    `${lead}${keep.text ? join + keep.text : ""} (${backingText(keep.backing, keep.role)})`,
  ];
  if (keep.warning) lines.push(keep.warning);
  if (keep.scenario) lines.push(`${SCENARIO_PREFIX} ${keep.scenario}`);
  return lines.join("\n");
}

/** What happens if the owner steps away for two weeks, as one line. */
function awayLine(opportunity: Opportunity): string {
  const away = opportunity.card.away;
  if (!away.text) return away.verdict === "unknown" ? "Not known yet." : withStop(AWAY_LABEL[away.verdict]);
  return away.verdict === "unknown" ? away.text : `${withStop(AWAY_LABEL[away.verdict])} ${away.text}`;
}

function opportunityCard(opportunity: Opportunity, appUrl: string, goal: number | null): string {
  const card = opportunity.card;
  const url = dossierUrl(appUrl, opportunity.id);

  let pills = "";
  if (opportunity.mechanism) pills += pill(opportunity.mechanism, `background:${C.raised};color:${C.tx2};`);
  if (opportunity.industry) pills += pill(opportunity.industry, `border:1px solid ${C.line2};color:${C.tx2};`);
  pills += pill("New", `background:${C.soft};color:${C.link};`);
  if (opportunity.new_mechanism) pills += pill(NEW_CATEGORY_PILL, `border:1px solid ${C.brand};color:${C.link};`);

  let nextStep = esc(card.next_step.text);
  nextStep += `<div>${tag(ROUTE_LABEL[card.next_step.route], `border:1px solid ${C.line2};color:${C.tx2};`)}`;
  if (card.uncertain.access.state === "to_confirm") {
    const note = card.uncertain.access.note ? `: ${clip(card.uncertain.access.note, 60)}` : "";
    nextStep += tag(`To confirm${note}`, `border:1px solid ${C.warn};color:${C.warn};`);
  }
  nextStep += `</div>`;

  const body =
    `<div>${pills}</div>` +
    `<div style="padding-top:6px;"><a href="${esc(url)}" style="font-family:${FONT};font-size:17px;line-height:24px;font-weight:600;color:${C.tx};text-decoration:none;">${esc(opportunity.title)}</a></div>` +
    `<div style="padding-top:14px;">` +
    line(CARD_LABELS.you_would, esc(card.you_would), true) +
    line(CARD_LABELS.why_it_pays, esc(card.why_it_pays)) +
    line(pathLabel(goal), keepHtml(opportunity)) +
    line(CARD_LABELS.away, esc(awayLine(opportunity))) +
    line(CARD_LABELS.main_difficulty, esc(card.main_difficulty)) +
    line(CARD_LABELS.next_step, nextStep) +
    `</div>`;

  return (
    box({ bg: C.card, border: C.line, padding: "18px 16px", html: body }) +
    `<div style="padding-top:12px;">${button("Open the dossier", url)}</div>`
  );
}

function opportunityText(opportunity: Opportunity, appUrl: string, goal: number | null): string {
  const card = opportunity.card;
  const tags = [opportunity.mechanism, opportunity.industry].filter(Boolean).join(" · ");
  return [
    opportunity.title,
    tags,
    "",
    CARD_LABELS.you_would,
    card.you_would,
    "",
    CARD_LABELS.why_it_pays,
    card.why_it_pays,
    "",
    pathLabel(goal),
    keepText(opportunity),
    "",
    CARD_LABELS.away,
    awayLine(opportunity),
    "",
    CARD_LABELS.main_difficulty,
    card.main_difficulty,
    "",
    CARD_LABELS.next_step,
    `${card.next_step.text} (${ROUTE_LABEL[card.next_step.route]})`,
    "",
    `Open the dossier: ${dossierUrl(appUrl, opportunity.id)}`,
  ]
    .filter((row, index, rows) => !(row === "" && rows[index - 1] === ""))
    .join("\n");
}

// ---------- 1. something is ready ----------

export type ContactItem = { opportunity_id: string; title: string; body: string };
export type MovedItem = { question: string; body: string };

export type UpdateEmailInput = {
  appUrl: string;
  /** The member's yearly goal, for the label of the money line. */
  goal?: number | null;
  opportunities: Opportunity[];
  /** New opportunities that did not fit in this email. */
  moreOpportunities?: number;
  contacts: ContactItem[];
  moved: MovedItem[];
};

export function renderUpdateEmail(input: UpdateEmailInput): RenderedEmail {
  const { appUrl, opportunities, contacts, moved } = input;
  const goal = input.goal ?? null;
  const more = input.moreOpportunities ?? 0;
  const count = opportunities.length + more;

  let subject: string;
  let title: string;
  let sub: string | undefined;
  let preheader: string;

  if (count === 1 && opportunities.length === 1) {
    subject = `A new opportunity is ready: ${clip(lowerFirst(oneLine(opportunities[0].title)), 70)}`;
    title = "One new opportunity is ready";
    sub = "No quota. It arrived when its dossier was ready.";
    preheader = opportunities[0].card.you_would || opportunities[0].title;
  } else if (count > 1) {
    subject = `${count} new opportunities are ready`;
    title = subject;
    sub = "No quota. Each one arrived when its dossier was ready.";
    preheader = opportunities.map((o) => o.title).join(" · ");
  } else if (contacts.length === 1) {
    subject = `Your next contact is ready: ${clip(lowerFirst(oneLine(contacts[0].title)), 70)}`;
    title = "Your next contact is ready";
    preheader = contacts[0].body || contacts[0].title;
  } else {
    subject = "Your next contacts are ready";
    title = subject;
    preheader = contacts.map((c) => c.title).join(" · ");
  }

  const rows: string[] = [wordmark(appUrl), heading(title, sub)];

  for (const opportunity of opportunities) rows.push(opportunityCard(opportunity, appUrl, goal));
  if (more > 0) {
    rows.push(
      `<p style="margin:0;font-family:${FONT};font-size:14px;line-height:20px;color:${C.tx2};">` +
        `${more} more ${plural(more, "is", "are")} waiting in ${link(NAV.opportunities, `${appUrl}/opportunities`)}.</p>`,
    );
  }

  for (const contact of contacts) {
    rows.push(
      box({
        bg: C.soft,
        border: C.brand,
        html:
          label("Your next contact is ready", C.link) +
          `<div style="padding-top:6px;font-size:14px;line-height:20px;color:${C.tx};"><b>${esc(contact.title)}</b></div>` +
          (contact.body
            ? `<div style="padding-top:2px;font-size:14px;line-height:20px;color:${C.tx};">${esc(contact.body)}</div>`
            : "") +
          `<div style="padding-top:8px;font-size:14px;line-height:20px;">${link("Open it", dossierUrl(appUrl, contact.opportunity_id))}</div>`,
      }),
    );
  }

  for (const item of moved) {
    rows.push(
      box({
        bg: C.raised,
        border: C.line2,
        html:
          label("Stopped searching the web", C.tx2) +
          `<div style="padding-top:6px;font-size:14px;line-height:20px;color:${C.tx};">${esc(item.question)}</div>` +
          (item.body
            ? `<div style="padding-top:2px;font-size:14px;line-height:20px;color:${C.tx2};">${esc(item.body)}</div>`
            : ""),
      }),
    );
  }

  rows.push(footer(appUrl));

  const text: string[] = [title];
  if (sub) text.push(sub);
  for (const opportunity of opportunities) text.push("", "----------", "", opportunityText(opportunity, appUrl, goal));
  if (more > 0) {
    text.push("", `${more} more ${plural(more, "is", "are")} waiting in ${NAV.opportunities}: ${appUrl}/opportunities`);
  }
  for (const contact of contacts) {
    text.push("", "----------", "", "YOUR NEXT CONTACT IS READY", contact.title);
    if (contact.body) text.push(contact.body);
    text.push(`Open it: ${dossierUrl(appUrl, contact.opportunity_id)}`);
  }
  for (const item of moved) {
    text.push("", "----------", "", "STOPPED SEARCHING THE WEB", item.question);
    if (item.body) text.push(item.body);
  }
  text.push("", "----------", "", footerText(appUrl));

  return { subject, html: shell({ title: subject, preheader, rows }), text: text.join("\n") };
}

// ---------- 2. the Sunday summary ----------

export type NeedItem = { text: string; detail: string; url: string };

export type SummaryInput = {
  appUrl: string;
  /** Became ready in the last seven days and are still ready or in work. */
  newThisWeek: Opportunity[];
  working: { opportunity: Opportunity; where: string }[];
  workingLimit: number;
  readyCount: number;
  researchingCount: number;
  answeredCount: number;
  answered: string[];
  movedCount: number;
  moved: string[];
  newEvidenceCount: number;
  needs: NeedItem[];
  spent: number;
  cap: number;
  /** Where the 90 days stand, in one line. Empty before the clock starts. */
  clockLine?: string;
  /** A few sentences in the first person, ready to read to the member's peer group. */
  forGroup?: string[];
};

function section(name: string, html: string): string {
  return box({
    bg: C.card,
    border: C.line,
    html: label(name) + `<div style="padding-top:8px;">${html}</div>`,
  });
}

function rowsHtml(items: string[]): string {
  return items
    .map(
      (item, index) =>
        `<div style="padding:${index === 0 ? "0" : "10px"} 0 0 0;font-family:${FONT};font-size:14px;line-height:20px;color:${C.tx};">${item}</div>`,
    )
    .join("");
}

function keepLine(opportunity: Opportunity): string {
  const keep = opportunity.card.keep;
  return keep.amount ? stripStop(keep.amount) : CANT_SAY_YET;
}

export function renderSundaySummary(input: SummaryInput): RenderedEmail {
  const { appUrl } = input;
  const subject = `Your week in ${APP_NAME}`;
  const fresh = input.newThisWeek.length;
  const inWork = input.working.length;

  const sub =
    (fresh === 0
      ? "Nothing new became ready this week."
      : `${fresh} ${plural(fresh, "opportunity", "opportunities")} became ready this week.`) +
    ` ${inWork} of ${input.workingLimit} in work.`;

  const rows: string[] = [wordmark(appUrl), heading(subject, sub)];

  if (input.clockLine) {
    rows.push(
      `<p style="margin:0;font-family:${FONT};font-size:15px;line-height:22px;font-weight:600;color:${C.tx};">${esc(input.clockLine)}</p>`,
    );
  }

  // What needs the member.
  rows.push(
    box({
      bg: C.soft,
      border: C.brand,
      html:
        label("What needs you this week", C.link) +
        `<div style="padding-top:8px;">` +
        (input.needs.length === 0
          ? `<div style="font-size:14px;line-height:20px;color:${C.tx};">Nothing is waiting on you this week.</div>`
          : rowsHtml(
              input.needs.map(
                (need) =>
                  `<a href="${esc(need.url)}" style="color:${C.tx};text-decoration:none;font-weight:600;">${esc(need.text)}</a>` +
                  (need.detail
                    ? `<div style="font-size:13px;line-height:18px;color:${C.tx2};">${esc(need.detail)}</div>`
                    : ""),
              ),
            )) +
        `</div>`,
    }),
  );

  if (fresh > 0) {
    rows.push(
      section(
        "New this week",
        rowsHtml(
          input.newThisWeek.map((o) => {
            const tags = [o.mechanism, o.industry].filter(Boolean).join(" · ");
            return (
              `<a href="${esc(dossierUrl(appUrl, o.id))}" style="color:${C.tx};text-decoration:none;font-weight:600;">${esc(o.title)}</a>` +
              `<div style="font-size:13px;line-height:18px;color:${C.tx2};">` +
              (tags ? `${esc(tags)} · ` : "") +
              `What you would keep: ${esc(keepLine(o))}</div>`
            );
          }),
        ),
      ),
    );
  }

  if (inWork > 0) {
    rows.push(
      section(
        `${NAV.working} · ${inWork} of ${input.workingLimit}`,
        rowsHtml(
          input.working.map(
            ({ opportunity, where }) =>
              `<a href="${esc(dossierUrl(appUrl, opportunity.id))}" style="color:${C.tx};text-decoration:none;font-weight:600;">${esc(opportunity.title)}</a>` +
              `<div style="font-size:13px;line-height:18px;color:${C.tx2};">${esc(where)}</div>`,
          ),
        ),
      ),
    );
  }

  const research: string[] = [];
  const researchText: string[] = [];
  const stat = (name: string, value: string, items: string[] = []) => {
    research.push(
      `<span style="color:${C.tx2};">${esc(name)}:</span> <b>${esc(value)}</b>` +
        items
          .map(
            (item) =>
              `<div style="font-size:13px;line-height:18px;color:${C.tx2};">${esc(clip(item, 140))}</div>`,
          )
          .join(""),
    );
    researchText.push(`${name}: ${value}`, ...items.map((item) => `  ${clip(item, 140)}`));
  };
  stat("Questions answered", String(input.answeredCount), input.answered);
  stat("Questions moved off the web", String(input.movedCount), input.moved);
  if (input.newEvidenceCount > 0) {
    stat("New evidence on what you set aside", String(input.newEvidenceCount));
  }
  stat("Ready for you", String(input.readyCount));
  stat("Leads in research", String(input.researchingCount));
  stat(
    "Research spending this month",
    `${usd(input.spent)} of ${usd(input.cap, !Number.isInteger(input.cap))}`,
  );
  rows.push(section("Research this week", rowsHtml(research)));

  const forGroup = (input.forGroup ?? []).filter(Boolean);
  if (forGroup.length > 0) {
    rows.push(
      box({
        bg: C.raised,
        border: C.line2,
        html:
          label("To read to your group", C.tx2) +
          `<div style="padding-top:8px;font-size:15px;line-height:23px;color:${C.tx};">${forGroup
            .map((sentence) => esc(sentence))
            .join(" ")}</div>`,
      }),
    );
  }

  rows.push(button(`Open ${NAV.opportunities}`, `${appUrl}/opportunities`));
  rows.push(footer(appUrl));

  const text: string[] = [subject, sub];
  if (input.clockLine) text.push(input.clockLine);
  text.push("", "WHAT NEEDS YOU THIS WEEK");
  if (input.needs.length === 0) text.push("Nothing is waiting on you this week.");
  for (const need of input.needs) {
    text.push(`* ${need.text}${need.detail ? ` (${need.detail})` : ""}`, `  ${need.url}`);
  }
  if (fresh > 0) {
    text.push("", "NEW THIS WEEK");
    for (const o of input.newThisWeek) {
      text.push(`* ${o.title}. What you would keep: ${keepLine(o)}`, `  ${dossierUrl(appUrl, o.id)}`);
    }
  }
  if (inWork > 0) {
    text.push("", `${NAV.working.toUpperCase()} · ${inWork} OF ${input.workingLimit}`);
    for (const { opportunity, where } of input.working) text.push(`* ${opportunity.title}: ${where}`);
  }
  text.push("", "RESEARCH THIS WEEK", ...researchText);
  if (forGroup.length > 0) text.push("", "TO READ TO YOUR GROUP", forGroup.join(" "));
  text.push("", `Open ${NAV.opportunities}: ${appUrl}/opportunities`, "", footerText(appUrl));

  return {
    subject,
    html: shell({ title: subject, preheader: sub, rows }),
    text: text.join("\n"),
  };
}

/** Where an opportunity in work stands, in a few words. */
export function whereItStands(opportunity: Opportunity): string {
  const stage = STAGE_LABEL[opportunity.stage];
  if (opportunity.stage === "in_market") {
    const reached = opportunity.milestones.filter((m) => m.done_at).length;
    return `${stage} · milestone ${reached} of ${opportunity.milestones.length}`;
  }
  return stage;
}

// ---------- 3. the daily email: one thing ----------

export type DailyThing =
  | {
      kind: "card";
      opportunity: Opportunity;
      /** How many more are waiting after this one. */
      more: number;
    }
  | { kind: "question"; question: string }
  | { kind: "nudge"; label: string; text: string; url: string; button: string }
  | {
      kind: "step";
      /** "Today, on one of your finalists" or "Today, on the one you picked". */
      where: string;
      opportunity: Opportunity;
      label: string;
      text: string;
      url: string;
      intro_ask?: string;
      /** The other finalists, by title. */
      others: string[];
    }
  | { kind: "plan"; opportunity: Opportunity; actions: string[]; action: string };

export type DailyInput = {
  appUrl: string;
  goal?: number | null;
  day: number;
  totalDays: number;
  daysLeft: number;
  /** What is due next, already as a sentence. Empty when nothing is. */
  dueLine: string;
  /** True when the current stage is past its day. */
  late: boolean;
  /** A question the portrait asks, shown under a card. */
  question?: string | null;
  thing: DailyThing;
};

/** The 90 days as a thin bar that works in every mail client. */
function clockBar(day: number, totalDays: number, late: boolean): string {
  const share = Math.max(2, Math.min(100, Math.round((day / totalDays) * 100)));
  const color = late ? C.warn : C.brand;
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">` +
    `<tr><td width="${share}%" height="6" bgcolor="${color}" style="background:${color};border-radius:3px;font-size:0;line-height:0;">&nbsp;</td>` +
    (share < 100
      ? `<td height="6" bgcolor="${C.raised}" style="background:${C.raised};border-radius:3px;font-size:0;line-height:0;">&nbsp;</td>`
      : "") +
    `</tr></table>`
  );
}

function twoButtons(left: { text: string; url: string }, right: { text: string; url: string }): string {
  const cell = (b: { text: string; url: string }) =>
    `<td width="50%" align="center" bgcolor="${C.raised}" style="background:${C.raised};border:1px solid ${C.line2};border-radius:8px;">` +
    `<a href="${esc(b.url)}" style="display:block;padding:12px 10px;font-family:${FONT};font-size:15px;line-height:22px;font-weight:600;color:${C.tx};text-decoration:none;">${esc(b.text)}</a></td>`;
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border-spacing:0;">` +
    `<tr>${cell(left)}<td width="10" style="font-size:0;line-height:0;">&nbsp;</td>${cell(right)}</tr></table>`
  );
}

/** The card of the day: shorter than the one in the app, with all four reactions under it. */
function dailyCard(opportunity: Opportunity, appUrl: string, goal: number | null): string {
  const card = opportunity.card;
  const url = dossierUrl(appUrl, opportunity.id);
  let pills = "";
  if (opportunity.mechanism) pills += pill(opportunity.mechanism, `background:${C.raised};color:${C.tx2};`);
  if (opportunity.industry) pills += pill(opportunity.industry, `border:1px solid ${C.line2};color:${C.tx2};`);
  const body =
    `<div>${pills}</div>` +
    `<div style="padding-top:6px;"><a href="${esc(url)}" style="font-family:${FONT};font-size:18px;line-height:25px;font-weight:600;color:${C.tx};text-decoration:none;">${esc(opportunity.title)}</a></div>` +
    `<div style="padding-top:14px;">` +
    line(CARD_LABELS.you_would, esc(card.you_would), true) +
    line(pathLabel(goal), keepHtml(opportunity)) +
    line(CARD_LABELS.away, esc(awayLine(opportunity))) +
    line(CARD_LABELS.main_difficulty, esc(card.main_difficulty)) +
    `</div>`;
  const react = (say: Interest) => ({
    text: INTEREST_LABEL[say],
    url: `${appUrl}/opportunities?card=${opportunity.id}&say=${say}#next`,
  });
  return (
    box({ bg: C.card, border: C.line, padding: "18px 16px", html: body }) +
    `<div style="padding-top:12px;">${twoButtons(react("love"), react("interesting"))}</div>` +
    `<div style="padding-top:8px;">${twoButtons(react("partial"), react("pass"))}</div>` +
    `<div style="padding-top:10px;text-align:center;font-family:${FONT};font-size:14px;line-height:20px;">${link("Read the dossier first", url)}</div>`
  );
}

export function renderDailyEmail(input: DailyInput): RenderedEmail {
  const { appUrl, thing, day, totalDays } = input;
  const goal = input.goal ?? null;
  const home = `${appUrl}/opportunities`;
  const answerUrl = `${appUrl}/about?question=1#question`;
  const left = `${input.daysLeft} ${plural(input.daysLeft, "day", "days")} left.`;
  const sub = [left, input.dueLine].filter(Boolean).join(" ");
  const title = `Day ${day} of ${totalDays}`;

  let subject: string;
  let preheader: string;
  const rows: string[] = [wordmark(appUrl), heading(title, sub), clockBar(day, totalDays, input.late)];
  const text: string[] = [title, sub, ""];

  if (thing.kind === "card") {
    const o = thing.opportunity;
    subject = `Day ${day}: ${clip(lowerFirst(oneLine(o.title)), 64)}`;
    preheader = o.card.you_would || o.title;
    rows.push(
      `<p style="margin:0;font-family:${FONT};font-size:15px;line-height:22px;color:${C.tx2};">How do you feel about this idea? Pick a reaction, then tell us why.</p>`,
    );
    rows.push(dailyCard(o, appUrl, goal));
    if (thing.more > 0) {
      rows.push(
        `<p style="margin:0;font-family:${FONT};font-size:13px;line-height:18px;color:${C.tx2};">` +
          `${thing.more} more ${plural(thing.more, "is", "are")} waiting after this one. ${link("See them", `${home}?all=1`)}.</p>`,
      );
    }
    text.push(
      "ONE TO LOOK AT TODAY",
      opportunityText(o, appUrl, goal),
      "",
      ...INTERESTS.map(key => `${INTEREST_LABEL[key]} ${home}?card=${o.id}&say=${key}#next`),
    );
    if (thing.more > 0) text.push(`${thing.more} more waiting: ${home}?all=1`);
  } else if (thing.kind === "question") {
    subject = `Day ${day}: one question`;
    preheader = thing.question;
    text.push("ONE QUESTION", thing.question, `Answer it: ${answerUrl}`);
  } else if (thing.kind === "nudge") {
    subject = `Day ${day}: ${lowerFirst(stripStop(thing.label))}`;
    preheader = thing.text;
    rows.push(
      box({
        bg: C.card,
        border: C.line,
        padding: "18px 16px",
        html:
          `<div style="font-family:${FONT};font-size:17px;line-height:24px;font-weight:600;color:${C.tx};">${esc(thing.label)}</div>` +
          `<div style="padding-top:4px;font-size:14px;line-height:20px;color:${C.tx2};">${esc(thing.text)}</div>`,
      }) + `<div style="padding-top:12px;">${button(thing.button, thing.url)}</div>`,
    );
    text.push(thing.label.toUpperCase(), thing.text, `${thing.button}: ${thing.url}`);
  } else if (thing.kind === "step") {
    const o = thing.opportunity;
    subject = `Day ${day}: ${lowerFirst(stripStop(thing.label))}`;
    preheader = `${o.title}. ${thing.text}`;
    rows.push(
      box({
        bg: C.card,
        border: C.line,
        padding: "18px 16px",
        html:
          label(thing.where) +
          `<div style="padding-top:6px;font-family:${FONT};font-size:17px;line-height:24px;font-weight:600;color:${C.tx};">${esc(thing.label)}</div>` +
          `<div style="padding-top:4px;font-size:14px;line-height:20px;color:${C.tx2};">${esc(thing.text)}</div>` +
          `<div style="padding-top:10px;font-size:13px;line-height:18px;color:${C.tx3};">${esc(o.title)}</div>` +
          (thing.intro_ask
            ? `<div style="padding-top:12px;">` +
              box({
                bg: C.raised,
                border: C.raised,
                radius: 8,
                padding: "10px 12px",
                html: `<span style="font-size:13px;line-height:19px;color:${C.tx2};"><b style="color:${C.tx};">Ask your group for an introduction:</b> ${esc(thing.intro_ask)}</span>`,
              }) +
              `</div>`
            : ""),
      }) + `<div style="padding-top:12px;">${button("Open it", thing.url)}</div>`,
    );
    if (thing.others.length > 0) {
      rows.push(
        `<p style="margin:0;font-family:${FONT};font-size:13px;line-height:19px;color:${C.tx2};">Your other ${plural(thing.others.length, "finalist", "finalists")}: ${thing.others
          .map((t) => esc(clip(t, 90)))
          .join(" · ")}. ${link("See all", `${appUrl}/working`)}.</p>`,
      );
    }
    text.push(thing.where.toUpperCase(), thing.label, thing.text, o.title);
    if (thing.intro_ask) text.push(`Ask your group for an introduction: ${thing.intro_ask}`);
    text.push(`Open it: ${thing.url}`);
  } else {
    const o = thing.opportunity;
    subject = `Day ${day}: this week on the one you picked`;
    preheader = thing.actions[0] ?? o.title;
    rows.push(
      box({
        bg: C.card,
        border: C.line,
        padding: "18px 16px",
        html:
          label("This week") +
          `<div style="padding-top:4px;font-size:13px;line-height:18px;color:${C.tx3};">${esc(o.title)}</div>` +
          `<div style="padding-top:10px;">${rowsHtml(
            thing.actions.map((action, i) => `<b style="color:${C.link};">${i + 1}.</b> ${esc(action)}`),
          )}</div>` +
          (thing.action
            ? `<div style="padding-top:14px;font-size:13px;line-height:19px;color:${C.tx2};">By day ${totalDays}, taking action means: <b style="color:${C.tx};">${esc(thing.action)}</b></div>`
            : ""),
      }) + `<div style="padding-top:12px;">${button("Open it", home)}</div>`,
    );
    text.push("THIS WEEK", o.title, ...thing.actions.map((action, i) => `${i + 1}. ${action}`));
    if (thing.action) text.push(`By day ${totalDays}, taking action means: ${thing.action}`);
    text.push(`Open it: ${home}`);
  }

  // The question the portrait asks rides along with a card, or is the whole email.
  const question = thing.kind === "question" ? thing.question : thing.kind === "card" ? input.question : null;
  if (question) {
    rows.push(
      box({
        bg: C.soft,
        border: C.brand,
        html:
          label("One question", C.link) +
          `<div style="padding-top:6px;font-size:15px;line-height:22px;font-weight:600;color:${C.tx};">${esc(question)}</div>` +
          `<div style="padding-top:8px;font-size:14px;line-height:20px;">${link("Answer it in one line", answerUrl)}</div>`,
      }),
    );
    if (thing.kind === "card") text.push("", "ONE QUESTION", question, `Answer it: ${answerUrl}`);
  }

  rows.push(footer(appUrl));
  text.push("", "----------", "", footerText(appUrl));
  return { subject, html: shell({ title: subject, preheader, rows }), text: text.join("\n") };
}


/** Verified releases only. Works before the 90 day clock starts. */
export function renderIdeasEmail(appUrl: string, ideas: Opportunity[]): RenderedEmail {
  const subject = ideas.length === 1 ? "One new idea today" : ideas.length + " new ideas today";
  const preheader = "Compare the work and who pays. Save an idea to request its full report.";
  const url = appUrl + "/opportunities#next";
  const rows = [wordmark(appUrl), heading(subject, preheader)];
  const text = [subject, preheader];
  for (const o of ideas) {
    const href = appUrl + "/opportunities/" + o.id;
    const work = o.lead.you_would || o.card?.you_would || "";
    const market = briefMarket(o.lead);
    const price = [market.observation, market.note,
      o.lead.test_plan && !o.lead.first_buyer ? BRIEFS.accessOpen : ""].filter(Boolean).join(" ");
    rows.push(box({bg:C.soft,border:C.line,html:link(o.title,href) +
      '<p style="line-height:1.5;">' + esc(work) + '</p><p>' + esc(price) + '</p>'}));
    text.push("",o.title,work,price,href);
  }
  rows.push(button("Compare ideas",url),footer(appUrl));
  text.push("",url,"",footerText(appUrl));
  return {subject, html:shell({title:subject,preheader,rows}), text:text.join("\n")};
}
