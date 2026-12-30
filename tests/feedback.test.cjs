/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const load = loader();
const { INTERESTS, CardSchema, JourneySchema } = load("@/lib/types");
const { INTEREST_LABEL, KEEP_REASONS, PART_REASONS, NOT_FOR_ME_REASONS } = load("@/lib/vocab");
const { parseReaction, reactionChoice } = load("@/lib/feedback");

function form(verdict, options = {}) {
  const f = new FormData();
  f.set("id", "idea");
  f.set("verdict", verdict);
  f.set("line", options.line ?? "");
  for (const r of options.reasons ?? []) f.append("reason", r);
  for (const r of options.concerns ?? []) f.append("concern", r);
  return f;
}

function setup() {
  const captures = [], actions = [];
  const state = { result: "ok", member: true, captures, actions, refreshes: [] };
  const db = {
    getJourney: () => JourneySchema.parse({}),
    changeFinalists: (action, id, details) => {
      if (state.failed) throw Error("Failed");
      captures.push({ action, id, details });
      return state.result;
    },
    getPortrait: () => ({ text: "Short summary", updated_at: "new", question: "New question?" }),
    addReaction: record => actions.push(record),
    savePortrait: row => actions.push(row),
  };
  const local = loader({
    "@/lib/auth": { requireMember: () => {
      if (!state.member) throw Error("Sign in");
      return { id: "actor" };
    } },
    "@/lib/engine": { reactionsChanged: urgent => { actions.push(urgent ? "urgent" : "learn"); return false; } },
    "@/lib/db": db,
    "next/cache": { revalidatePath: (...args) => state.refreshes.push(args) },
    "next/navigation": { redirect: () => { throw Error("Unexpected navigation"); } },
    "next/server": {after: () => { state.woken = true; }},
    "next/headers": {},
  });
  state.save = local("@/app/(app)/actions").reactAction;
  state.portrait = local("@/app/(app)/journey-actions");
  return state;
}

test("a rating stores its exact meaning and both sides in a single transition", async () => {
  const s = setup();
  for (const kind of INTERESTS) {
    s.woken = false;
    const reasons = kind === "pass" ? ["Hard to stand out"] : ["Building systems"];
    const concerns = kind === "pass" ? [] : ["Too much cold outreach"];
    const value = await s.save(form(kind, { reasons, concerns, line: "  Try another setting  " }));
    assert.equal(value, "saved");
    assert.equal(s.woken,kind !== "pass");
    const item = s.captures.at(-1);
    assert.equal(item.action, kind === "pass" ? "pass" : "keep");
    assert.equal(item.details.interest, kind);
    assert.equal(item.details.member_id, "actor");
    assert.deepEqual(item.details.reasons, reasons);
    assert.deepEqual(item.details.concerns, concerns);
    assert.equal(item.details.day, null);
    assert.equal(item.details.line, "Try another setting");
  }
  assert.deepEqual(s.actions, ["learn","learn","learn","learn"]);
});

test("invalid submissions, conflicts and write failures never teach the engine", async () => {
  const s = setup();
  for (const input of [form("bad"), form("partial"), form("pass", { line: "  " }),
      form("partial", { reasons: ["Hard to stand out","invalid"], concerns: ["Hard to stand out"] }),
      form("pass", { reasons: ["Building systems"] })]) {
    assert.equal(await s.save(input), "invalid");
  }
  assert.equal(s.captures.length, 0);
  s.result = "stale";
  assert.equal(await s.save(form("love")), "stale");
  s.failed = true;
  assert.equal(await s.save(form("interesting")), "failed");
  s.member = false;
  await assert.rejects(s.save(form("pass")), /Sign in/);
  assert.deepEqual(s.actions, []);
});

test("a second tab can show a conflict without removing its draft from the queue or dossier", async () => {
  const s = setup();
  assert.equal(await s.save(form("interesting")), "saved");
  assert.deepEqual(s.refreshes, [["/", "layout"]]);
  s.result = "stale";
  const draft = form("pass", { line: "I would like to keep my explanation." });
  assert.equal(await s.save(draft), "stale");
  draft.set("next", "/opportunities");
  assert.equal(await s.save(draft), "stale");
  assert.deepEqual(s.refreshes, [["/", "layout"]]);
  assert.deepEqual(s.actions, ["learn"]);
});

test("every valid selection survives once and the explanation can stand alone", () => {
  const options = [...KEEP_REASONS, ...PART_REASONS, ...NOT_FOR_ME_REASONS, "unrecognized"];
  const r = parseReaction(form("partial", { reasons: [...options, ...options], concerns: options }));
  assert.deepEqual(r.reasons, [...PART_REASONS, ...KEEP_REASONS]);
  assert.deepEqual(r.concerns, NOT_FOR_ME_REASONS);
  assert.equal(parseReaction(form("partial", { line: "Writing instructions" })).line, "Writing instructions");
  assert.equal(parseReaction(form("pass", { line: "x".repeat(500) })).line.length, 400);
});

test("research and portrait read partial interest without endorsing a whole business", () => {
  const { reactionLines, systemPrompt, portraitPrompt } = load("@/lib/engine/prompts");
  const { ProfileSchema } = load("@/lib/types");
  const titles = new Map([["idea","I1: Organize a festival"]]);
  const reactions = [{
    kind: "keep", opportunity_id: "idea", interest: "partial", reasons: ["Building systems"],
    concerns: ["Too much cold outreach"], line: "I like having a clear brief.",
  }];
  const rendered = reactionLines(reactions, titles);
  assert.match(rendered, /I like part of it.*I1: Organize a festival.*What appealed: Building systems.*Concerns: Too much cold outreach/);
  assert.ok(portraitPrompt({ reactions, titles, current: {}, asked: [] }).includes(rendered));
  assert.match(systemPrompt(ProfileSchema.parse({})), /endorses ONLY the stated part/);
  assert.doesNotMatch(reactionLines([{ ...reactions[0], interest: null }], titles), /I love this|Interesting|I like part of it/);
});

test("old links remain usable and each daily email opens the corresponding form", () => {
  const { renderDailyEmail } = load("@/lib/email/templates");
  const mail = renderDailyEmail({ appUrl: "https://example.org", day: 2, totalDays: 90, daysLeft: 88,
    thing: { kind: "card", more: 0, opportunity: { id: "idea", title: "Plan a festival", card: CardSchema.parse({}) } } });
  for (const interest of INTERESTS) {
    assert.ok(mail.html.includes(INTEREST_LABEL[interest]));
    assert.ok(mail.html.includes("&amp;say=" + interest + "#next"));
    assert.ok(mail.text.includes("&say=" + interest + "#next"));
    assert.equal(reactionChoice(interest), interest);
  }
  assert.equal(reactionChoice("keep"), "interesting");
  assert.equal(reactionChoice("bad"), null);
});

test("daily questions open About me while the card still opens the review queue", () => {
  const { renderDailyEmail } = load("@/lib/email/templates");
  const question = "Which task would you do again?";
  const common = { appUrl: "https://example.org", day: 2, totalDays: 90, daysLeft: 88 };
  for (const thing of [
    { kind: "question", question },
    { kind: "card", more: 1, opportunity: { id: "idea", title: "Book a venue", card: CardSchema.parse({}) } },
  ]) {
    const mail = renderDailyEmail({ ...common, question, thing });
    for (const body of [mail.html, mail.text]) {
      assert.ok(body.includes("https://example.org/about?question=1#question"));
      assert.equal(body.includes("/opportunities?card=idea"), thing.kind === "card");
    }
  }
});

test("portrait correction takes priority and stale approval or question cannot change a newer summary", async () => {
  const s = setup();
  const data = new FormData();
  data.set("line", "Let someone else sell.");
  data.set("updated_at","older");
  data.set("question","Older question?");
  await s.portrait.approvePortraitAction(data);
  await s.portrait.answerPortraitAction(data);
  assert.deepEqual(s.actions, []);
  await s.portrait.correctPortraitAction(data);
  assert.equal(s.actions[0].kind,"correction");
  assert.equal(s.actions[0].line,"Let someone else sell.");
  assert.equal(s.actions[1].approved_at,null);
  assert.equal(s.actions[2],"urgent");
});
