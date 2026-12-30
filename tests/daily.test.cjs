/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const load = loader();
const { rankBriefs, nextSupplyLane, briefCard } = load("@/lib/engine/briefs");
const { JourneySchema, ProfileSchema } = load("@/lib/types");
const { lastRuns } = loader({ "@/lib/engine": {} })("@/app/(app)/engine/data");
const day = new Date().toISOString().slice(0, 10);
const buyer = {
  role: "Store purchaser",
  trigger: "Opening a location",
  route: "Use the store directory to locate new stores.",
  test: "Offer a small paid catalog.",
  signal: "Stop if nobody pays after five trials.",
  source: { title: "Openings", url: "https://example.org/openings" },
};
function sample(id, work, lane = "known") {
  return {
    id,
    verified_at: "2026-01-0" + id,
    lane,
    candidate: {
      title: "Assignment " + id,
      industry: "Publishing",
      mechanism: "Subscription",
      lead: {
        lane,
        you_would: work,
        partner_would: "None",
        client_pays_for: "A collection",
        pitch: "Choose a schedule",
        first_evidence: "$100 per catalog",
        unknown: "Cost",
        why_it_pays: "Reduce delays",
        you_get_paid: "Flat fee",
        acquisition: "Market",
        growth: "License",
        advantage: "Expertise",
        sources: [{ title: "Menu", url: "https://example.org/prices" }],
        first_buyer: buyer,
      },
    },
  };
}
test("current interests change order without banning other work, undo removes the preference", () => {
  const rows = [sample("1", "Inspect manuals"), sample("2", "Schedule performances")];
  const reaction = { kind: "keep", opportunity_id: "seen", reasons: [], interest: "love" };
  const seen = { id: "seen", industry: "Theater", work: "Plan performances", status: "ready", kept: true };
  assert.deepEqual(rankBriefs(rows, [seen], [reaction]), ["2", "1"]);
  assert.deepEqual(rankBriefs(rows, [{ ...seen, kept: false }], [reaction]), ["1", "2"]);
  assert.deepEqual(
    rankBriefs(
      rows,
      [{ ...seen, status: "set_aside", kept: false }],
      [{ ...reaction, kind: "pass", interest: "pass" }],
    ),
    ["1", "2"],
  );
  assert.equal(nextSupplyLane([rows[0], sample("3", "Other", "contrast")], [], [], day), "digital");
  assert.notEqual(nextSupplyLane([], Array(6).fill({ lane: "known" }), [], day), "known");
});
test("a brief needs price and independent buyer evidence and never claims owner income", () => {
  const { candidate } = sample("1", "Choose illustrations");
  assert.equal(briefCard(candidate).keep.amount, null);
  for (const key of ["first_evidence", "unknown", "first_buyer", "you_would", "pitch"]) {
    assert.equal(briefCard({ ...candidate, lead: { ...candidate.lead, [key]: null } }), null);
  }
  assert.equal(briefCard({ ...candidate, lead: { ...candidate.lead, sources: [] } }), null);
});
test("zero-cost releases are visible in the admin publication count", () => {
  assert.deepEqual(
    lastRuns([], [{ night: day, opportunity_id: "one", outcome: "ready", publishedFromReserve: true }]),
    [{ night: day, searches: 0, leads: 1, published: 1, cost: 0 }],
  );
});
test("the heartbeat schedules research and each accepted brief is durable before the next review", async () => {
  const settings = { daily_briefs: true, never_propose: [], blocked_domains: [], dossiers_per_night: 3 };
  const calls = [],
    saved = [],
    routes = [];
  let scope;
  const service = {
    from(table) {
      assert.ok(["nm_jobs", "nm_idea_reserve", "nm_opportunities"].includes(table));
      return {
        data: [],
        select() {
          return this;
        },
        eq() {
          return this;
        },
        gt() {
          return this;
        },
        gte() {
          return this;
        },
        is() {
          return this;
        },
        order() {
          return this;
        },
        limit() {
          return this;
        },
      };
    },
    rpc(name, params) {
      assert.equal(name, "nm_sync_ideas");
      scope = params.p_scope;
      saved.push(...params.p_batch);
      return { data: { queued: params.p_job ? 0 : 1, accepted: params.p_batch.length } };
    },
  };
  const supply = loader({
    "@/lib/config": { config: { monthlyCapUsd: 100, anthropicKey: "fixture" } },
    "@/lib/supabase": { db: () => service, must: (r) => r.data },
    "@/lib/db": {
      getSettings: () => settings,
      getProfile: () => ({ completed_at: day, updated_at: day, profile: ProfileSchema.parse({}) }),
      getExperiment: () => null,
      getJourney: () => JourneySchema.parse({}),
      monthCostUsd: () => 0,
    },
    "@/lib/engine/store": { nightOf: () => day, listOpportunityBriefs: () => [] },
    "@/lib/engine/context": { engineContext: () => ({ neverPropose: [] }) },
    "@/lib/engine/anthropic": {
      runSession: async (input) => {
        calls.push([input.tool.name, input.maxSearches]);
        const leads = [sample("1", "Inspect catalogs"), sample("2", "Plan deliveries")].map(
          ({ candidate: c }) => ({ ...c, ...c.lead }),
        );
        return {
          searches: 2,
          cost_usd: 0.05,
          output:
            calls.length === 1 ? { leads } : { buyers: [2, 1].map((ref) => ({ ref, first_buyer: buyer })) },
        };
      },
    },
    "@/lib/engine/review": {
      repeatsWork: () => false,
      reviewCandidate: async ({ candidate }) => {
        routes.push(candidate.lead.first_buyer.source.url);
        if (routes.length === 2) throw Error("Interrupted second review");
        return { accepted: true, cost_usd: 0.05 };
      },
    },
  })("@/lib/engine/supply");
  assert.equal((await supply.syncIdeas()).queued, 1);
  const job = { id: "test", night: day, payload: { lane: "known", turn: 1, scope }, attempts: 1 };
  await assert.rejects(supply.buildSupply(job, 500000), /Interrupted second review/);
  assert.deepEqual(
    calls.map((row) => row[1]),
    [2, 2],
  );
  assert.deepEqual(routes, [buyer.source.url, buyer.source.url]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].candidate.title, "Assignment 1");
  settings.never_propose = ["New exclusion"];
  assert.ok((await supply.buildSupply(job, 500000)).skipped);
  assert.equal(calls.length, 2);
  settings.engine_paused = true;
  assert.equal((await supply.syncIdeas()).state, "closed");
});
test("the digest works before day one, with opt-in, and never includes older cards or repeats", async () => {
  const sent = [];
  let mark = null,
    subscribed = false;
  const cards = [1, 2, 3, 4].map((i) => ({
    id: "id" + i,
    origin: "engine",
    ready_at: i === 4 ? "1999-01-01" : day,
    title: "Idea " + i,
    lead: sample("1", "Choose <a> collection").candidate.lead,
  }));
  const { sendDailyEmail } = loader({
    "@/lib/config": { config: { appUrl: "https://example.org" }, emailEnabled: () => true },
    "@/lib/db": {
      getSettings: () => ({ daily_briefs: true }),
      getProfile: () => ({ profile: { email_opportunity: true } }),
      getDailyMark: () => mark,
      getJourney: () => JourneySchema.parse({}),
      listOpportunities: () => cards,
      saveDailyMark: (m) => {
        mark = m;
      },
    },
    "@/lib/email/notify": {
      recipients: () => (subscribed ? ["test@example.org"] : []),
      deliver: (_to, email, key) => {
        sent.push({ email, key });
        return 1;
      },
    },
  })("@/lib/email/daily");
  assert.equal((await sendDailyEmail()).sent, 0);
  subscribed = true;
  assert.equal((await sendDailyEmail()).sent, 1);
  assert.equal((await sendDailyEmail()).sent, 0);
  assert.equal(sent[0].key, day);
  assert.match(sent[0].email.html, /Choose &lt;a&gt;/);
  assert.match(sent[0].email.text, /Idea 3/);
  assert.doesNotMatch(sent[0].email.text, /Idea 4/);
});
