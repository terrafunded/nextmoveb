/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const { PortraitSchema, ProfileSchema, JourneySchema } = loader()("@/lib/types");

function setup() {
  const s = {
    rows: [], calls: [], writes: [], learns: [], ideas: [],
    profile: ProfileSchema.parse({ enjoys: ["Teaching apprentices"], deal_breakers: ["Overnight travel"] }),
    portrait: PortraitSchema.parse({ text: "Outdated summary.", updated_at: "old", approved_at: "confirmed" }),
    journey: JourneySchema.parse({}),
  };
  const db = {
    getJourney: () => s.journey,
    getPortrait: () => s.portrait,
    getProfile: () => ({ profile: s.profile, completed_at: "2026-01-01" }),
    getSettings: () => ({ never_propose: [] }),
    getOpportunity: id => s.ideas.find(o => o.id === id),
    changeFinalists: () => s.result || "ok",
    listReactions: ({ limit, kinds }) => s.rows.filter(r => !kinds || kinds.includes(r.kind)).slice(0, limit),
    countReactions: () => s.rows.length,
    savePortrait: (value, expected) => {
      if (s.portrait.updated_at !== expected) return false;
      s.writes.push(value);
      s.portrait = value;
      return true;
    },
    invalidatePortrait: () => { s.portrait = PortraitSchema.parse({ updated_at: "reset" }); },
  };
  const load = loader({
    "@/lib/db": db,
    "@/lib/auth": { requireMember: () => ({ id: "user" }) },
    "@/lib/engine": { reactionsChanged: urgent => { s.learns.push(urgent); return false; } },
    "@/lib/engine/store": { listOpportunityBriefs: () => s.ideas, nightOf: () => "2026-01-01" },
    "@/lib/engine/images": {},
    "@/lib/engine/anthropic": { runSession: input => {
      s.calls.push(input);
      s.duringRun?.();
      return { cost_usd: 0.2, output: {
        text: "A fresh reading.",
        signals: [
          { pattern: "One current task.", ideas: ["I1"], reasons: ["Teaching people"] },
          { pattern: "Wrong reason.", ideas: ["I1"], reasons: ["Too much debt or capital"] },
          { pattern: "Unknown opportunity.", ideas: ["I99"], reasons: [] },
        ],
      } };
    } },
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: () => { throw Error("redirect"); } },
    "next/server": {}, "next/headers": {},
  });
  s.row = (kind, props) => s.rows.unshift({ kind, id: String(s.rows.length), reasons: [], concerns: [], line: "",
    created_at: new Date(1700000000000 + s.rows.length * 1000).toISOString(), ...props });
  s.ideas.push({ id: "workshop", title: "Library workshop", work: "Teach volunteers to repair books.",
    kept: true, status: "ready" });
  s.learned = async () => (await load("@/lib/engine/context").engineContext()).learned;
  s.write = () => load("@/lib/engine/jobs").runJob({ kind: "portrait", payload: {} }, 10000);
  s.actions = load("@/app/(app)/actions");
  s.journeyActions = load("@/app/(app)/journey-actions");
  return s;
}

test("a revised decision replaces old interest and objections in both model inputs, preserving the log", async () => {
  const s = setup();
  s.row("keep", { opportunity_id: "workshop", interest: "love", reasons: ["Building systems"] });
  s.row("pass", { opportunity_id: "workshop", interest: "pass", reasons: ["Hard to stand out"] });
  s.row("keep", { opportunity_id: "workshop", interest: "partial",
    reasons: ["Teaching people"], concerns: ["Too much cold outreach"], line: "Only the teaching." });
  const learned = await s.learned();
  await s.write();
  assert.match(s.calls[0].system, /Teaching apprentices/);
  assert.match(s.calls[0].system, /Overnight travel/);
  for (const block of [learned, s.calls[0].user.split("The reasons they can tap")[0]]) {
    assert.match(block, /I like part of it.*Library workshop.*Teach volunteers/);
    assert.match(block, /Teaching people.*Concerns: Too much cold outreach.*Only the teaching/);
    assert.doesNotMatch(block, /Outdated summary|Building systems|Hard to stand out/);
  }
  assert.equal(s.rows.length, 3);
  assert.equal(s.portrait.reactions, 3);
  assert.deepEqual(s.portrait.signals.map(signal => signal.ideas), [["workshop"]]);
});

test("explicit corrections and answers survive both rolling windows without duplicate evidence", async () => {
  const s = setup();
  s.row("correction", { line: "Prefer writing to performing." });
  s.row("answer", { question: "How often?", line: "Once per month." });
  for (let i = 0; i < 135; i++) s.row("note", { opportunity_id: "workshop", line: "Current note " + i });
  s.row("correction", { line: "I now enjoy performing." });
  const learned = await s.learned();
  await s.write();
  for (const block of [learned, s.calls[0].user]) {
    assert.match(block, /Prefer writing to performing/);
    assert.match(block, /How often.*Once per month/);
    assert.equal(block.split("I now enjoy performing.").length, 2);
    assert.ok(block.indexOf("I now enjoy performing.") < block.indexOf("Prefer writing to performing."));
    assert.doesNotMatch(block, /Current note 0\b/);
  }
});

test("a withdrawn pass never becomes a reason for a promoted finalist or a reopened choice", async () => {
  const s = setup();
  s.row("pass", { opportunity_id: "workshop", interest: "pass", reasons: ["Too much cold outreach"] });
  s.ideas[0].kept = false;
  assert.equal(await s.learned(), "");
  await s.write();
  assert.equal(s.calls.length, 0);
  assert.equal(s.portrait.text, "");
  s.ideas[0].status = "working";
  s.ideas[0].kept = true;
  s.row("finalist", { opportunity_id: "workshop" });
  s.row("chosen", { opportunity_id: "workshop" });
  const learned = await s.learned();
  assert.match(learned, /MADE A FINALIST/);
  assert.doesNotMatch(learned, /PICKED AS THE ONE|Too much cold outreach/);
});

test("a pending portrait cannot overwrite a more recent answer, undo or correction", async () => {
  for (const change of [s => s.row("correction", { line: "Keep this." }),
    s => { s.portrait = { ...s.portrait, updated_at: "new" }; }]) {
    const s = setup();
    s.row("keep", { opportunity_id: "workshop", reasons: ["Teaching people"] });
    s.duringRun = () => change(s);
    assert.ok((await s.write()).skipped);
    assert.equal(s.writes.length, 0);
  }
});

test("only successful changes without a new reaction clear and refresh the interpretation", async () => {
  for (const action of ["bringBackAction", "finishCheckAction", "reopenChoiceAction"]) {
    const s = setup();
    const data = new FormData();
    data.set("id", "workshop");
    data.set("tag", "dropped");
    s.journey.chosen_id = "workshop";
    const update = async () => {
      if (action === "reopenChoiceAction") await assert.rejects(s.journeyActions[action](data), /redirect/);
      else await s.actions[action](data);
    };
    s.result = "stale";
    await update();
    assert.equal(s.portrait.text, "Outdated summary.");
    assert.deepEqual(s.learns, []);
    s.result = "ok";
    await update();
    assert.equal(s.portrait.text, "");
    assert.deepEqual(s.learns, [true]);
  }
});
