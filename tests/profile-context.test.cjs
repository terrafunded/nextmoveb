/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");

const { ProfileSchema, PortraitSchema, JourneySchema } = loader()("@/lib/types");

test("an income threshold does not decide the growth tradeoff or imply a sale", () => {
  const { profileBrief, systemPrompt } = loader()("@/lib/engine/prompts");
  const profile = ProfileSchema.parse({ annual_income_goal: 82000, enough_income: 41000 });
  const brief = profileBrief(profile);
  assert.match(brief, /Yearly goal: \$82,000/);
  assert.match(brief, /"Enough" figure: \$41,000/);
  assert.doesNotMatch(brief, /time and calm matter more/);
  assert.match(brief, /Their plan for it: Not decided/);
  assert.match(systemPrompt(profile), /Never assume sale proceeds/);
  assert.match(profileBrief(ProfileSchema.parse({})), /"Enough" figure: NOT SET/);
});

// Exercise both production prompt paths without making any network requests.
function setup() {
  const profile = ProfileSchema.parse({
    business_plan: "undecided",
    strengths: ["Scheduling rehearsals"],
    enjoys: ["Directing small ensembles"],
    preferences: ["Tour locally"],
    deal_breakers: ["Overnight travel"],
    contacts: [{ who: "Local venue", relation: "Potential buyer", confirmed: false }],
    more: "I can lead a workshop.",
  });
  const reactions = [
    { kind: "correction", line: "I like coordinating the group.", reasons: [] },
    { kind: "keep", opportunity_id: "abc", line: "Easy to try.", reasons: ["Cheap to test"] },
  ];
  const saved = [];
  const calls = [];
  const load = loader({
    "@/lib/db": {
      getExperiment: () => null,
      getProfile: () => ({ profile, completed_at: "2025-03-01" }),
      monthCostUsd: () => 0,
      getSettings: () => ({ dossiers_per_night: 3, never_propose: ["Selling instruments"] }),
      getPortrait: () => PortraitSchema.parse({ text: "Previous reading", approved_at: "2025-05-01" }),
      getJourney: () => JourneySchema.parse({}),
      listReactions: () => reactions,
      countReactions: () => reactions.length,
      savePortrait: (row) => saved.push(row),
    },
    "@/lib/engine/images": {},
    "@/lib/engine/store": {
      listOpportunityBriefs: () => [{ id: "abc", title: "Concert booking", status: "ready", kept: true }],
      listScoutMisses: () => [],
      listRoundJobs: () => [],
    },
    "@/lib/engine/anthropic": {
      runSession: (input) => {
        calls.push(input);
        return { output: input.kind === "scout" ? { leads: [] } : {
          text: "You seem to enjoy coordinating groups.",
          signals: [{ pattern: "A small first test", ideas: ["I1"], reasons: ["Cheap to test"] }],
        } };
      },
    },
  });
  const run = (kind) => load("@/lib/engine/jobs").runJob({
    kind, payload: kind === "scout" ? { lane: "known", pass: 2 } : {}, night: "2026-01-01",
  }, 10000);
  return { run, calls, saved };
}

test("research sees profile, hard rules, contact status, corrections and the reason for a keep", async () => {
  const { run, calls } = setup();
  await run("scout");
  const [{ system }] = calls;
  for (const text of [
    "Scheduling rehearsals", "Directing small ensembles", "Tour locally", "Overnight travel",
    "Local venue (Potential buyer): NOT confirmed", "I can lead a workshop.", "Selling instruments",
    "I like coordinating the group.", "Concert booking", "Cheap to test", "Easy to try.",
  ]) assert.ok(system.includes(text), text);
  assert.match(system, /single keep shows curiosity/i);
  assert.match(system, /observed buyer spending and delivery capacity/);
  assert.match(system, /Never estimate a personal payout/);
  assert.doesNotMatch(system, /contact_kit|20 clients at|25 projects at/);
  assert.match(calls[0].user, /work backwards from the mature operation/);
  assert.match(calls[0].user, /volume against observed prices and delivery capacity/);
  assert.doesNotMatch(system, /better than the profile|bring more of what they keep/i);
});

test("portrait combines both sources and keeps the reaction reference behind each link", async () => {
  const { run, calls, saved } = setup();
  await run("portrait");
  const [{ system, user, tool }] = calls;
  assert.match(system, /Directing small ensembles/);
  assert.match(user, /I1: Concert booking/);
  assert.match(user, /I like coordinating the group/);
  assert.match(user, /supported by an actual reaction/);
  assert.doesNotMatch(user + JSON.stringify(tool), /only what the reactions show/i);
  assert.deepEqual(saved[0].signals[0].ideas, ["abc"]);
  assert.equal(saved[0].approved_at, null);
  assert.equal(saved[0].reactions, 2);
});
