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
async function supplyFixture(emptyFirst) {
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
    "@/lib/engine/assignments": {
      compareWork: async ({ history }) => {
        assert.equal(history.length, saved.length);
        return { problem: null, cost: 0 };
      },
    },
    "@/lib/engine/source-check": {
      amounts: load("@/lib/engine/source-check").amounts,
      checkSources: async () => true,
    },
    "@/lib/engine/anthropic": {
      runSession: async (input) => {
        calls.push([input.tool.name, input.maxSearches]);
        const leads = [sample("1", "Inspect catalogs"), sample("2", "Plan deliveries")].map(
          ({ candidate: c }) => ({ ...c, ...c.lead }),
        );
        return {
          searches: input.maxSearches,
          cost_usd: 0.05,
          output:
            emptyFirst && calls.length === 1
              ? { leads: [] }
              : calls.length === (emptyFirst ? 2 : 1)
                ? { leads: emptyFirst ? leads.slice(0, 1) : leads }
                : { buyers: [2, 1].map((ref) => ({ ref, first_buyer: buyer })) },
        };
      },
    },
    "@/lib/engine/review": {
      repeatsWork: () => false,
      reviewBrief: async ({ candidate }) => {
        routes.push(candidate.lead.first_buyer.source.url);
        if (routes.length === 2) throw Error("Interrupted second review");
        return { accepted: true, cost_usd: 0.05, lane:"digital" };
      },
    },
  })("@/lib/engine/supply");
  assert.equal((await supply.syncIdeas()).queued, 1);
  const job = { id: "test", night: day, payload: { lane: "known", turn: 1, scope }, attempts: 1 };

  return { calls, saved, routes, supply, job, settings };
}
test("the heartbeat schedules research and each accepted brief is durable before the next review", async () => {
  const { calls, saved, routes, supply, job, settings } = await supplyFixture(false);
  await assert.rejects(supply.buildSupply(job, 500000), /Interrupted second review/);
  assert.deepEqual(
    calls.map((row) => row[1]),
    [2, 2],
  );
  assert.deepEqual(routes, [buyer.source.url, buyer.source.url]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].candidate.title, "Assignment 1");
  assert.equal(saved[0].candidate.lead.lane,"digital");
  settings.never_propose = ["New exclusion"];
  assert.ok((await supply.buildSupply(job, 500000)).skipped);
  assert.equal(calls.length, 2);
  settings.engine_paused = true;
  assert.equal((await supply.syncIdeas()).state, "closed");
});
test("empty market searches still leave an offer lookup and an independent buyer query within four", async () => {
  const { calls, saved, supply, job } = await supplyFixture(true);
  const result = await supply.buildSupply(job, 500000);
  assert.deepEqual(
    calls.map((c) => c[1]),
    [2, 1, 1],
  );
  assert.equal(result.searches, 4);
  assert.equal(saved.length, 1);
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

test("completed delivery stats separate assisted work, actual automatic releases and open days", () => {
  const { deliveryStats } = loader({ "@/lib/engine": {} })("@/app/(app)/engine/data");
  const day1 = "2026-01-12",
    day2 = "2026-01-13",
    day3 = "2026-01-14";
  const history = {
    days: [day3, day2, day1].map((day, i) => ({ day, delivered: [1, 0, 3][i], target: 3 })),
    costs: [day1, day2, day3].map((night) => ({ night, nm_usage: [{ cost_usd: "0.10" }] })),
    publications: ["a", "b", "b", "old"].map((opportunity_id) => ({ opportunity_id, published_on: day1 })),
  };
  const opportunities = ["a", "b", "old"].map((id) => ({
    id,
    origin: "engine",
    ready_at: id === "old" ? "2025-12-29" : day1,
    saved: id === "a",
    check_started: id === "a",
  }));
  assert.deepEqual(deliveryStats(history, opportunities, day3), {
    days: 2,
    full: 0,
    automatic: 2,
    duplicates: 1,
    saved: 1,
    tested: 1,
    other: 1,
    zero: 1,
    spend: 0.2,
    perIdea: 0.1,
  });
});

test("source checks distinguish an expired page, a price shown and a blocked automated read", async () => {
  const { EventEmitter } = require("node:events");
  let siteCode = 200;
  const reads = [];
  const { amounts, amountOnPage, checkSources, publicLink, publicAddress } = loader({
    "node:dns/promises": { lookup: async () => ({ address: "8.8.8.8" }) },
    "node:https": {
      get: (url, opts, cb) => {
        const req = new EventEmitter();
        const res = new EventEmitter();
        res.statusCode = url.pathname === "/prices" ? siteCode : 200;
        res.headers = { "content-type": "text/html" };
        res.destroy = () => {};
        opts.lookup(url.hostname, {}, (_err, ip) => reads.push(ip));
        cb(res);
        res.emit("data", Buffer.from("<b>$100</b> per catalog"));
        res.emit("end");
        return req;
      },
    },
  })("@/lib/engine/source-check");
  assert.equal(publicLink("http://example.org/prices"), null);
  assert.equal(publicLink("https://example.org:8443/"), null);
  assert.equal(publicAddress("127.0.0.1"), false);
  assert.equal(publicAddress("192.168.2.1"), false);
  assert.equal(publicAddress("169.254.169.254"), false);
  assert.equal(publicAddress("::1"), false);
  assert.deepEqual(amounts("Updated 2026. In 18 weeks for 8 customers."), []);
  assert.ok(amountOnPage("$16,250 per rollout", "<p>$16,250.00</p>"));
  assert.ok(!amountOnPage("10 percent", "20% each or $10"));
  assert.ok(!amountOnPage("$16,250 per rollout", "<script>var n='$16250';</script>"));
  const { candidate } = sample("1", "Inspect catalogs");
  assert.ok(await checkSources(candidate));
  assert.deepEqual(reads, ["8.8.8.8", "8.8.8.8"]);
  assert.equal(candidate.lead.price_check, "matched");
  siteCode = 403;
  assert.ok(await checkSources(candidate));
  assert.equal(candidate.lead.price_check, "search");
  siteCode = 410;
  assert.equal(await checkSources(candidate), false);
});

test("after misses, assignments rotate the work itself and return to normal on recovery", () => {
  const { recoveryAssignment } = load("@/lib/engine/briefs");
  const miss = { lane: "known", accepted: "0", reason: "No channel" };
  const win = { ...miss, accepted: "1" };
  assert.equal(recoveryAssignment(day, 2, [miss]), "");
  const seen = new Set();
  for (let i = 1; i <= 18; i++) {
    const task = recoveryAssignment(day, i, [miss, miss]);
    assert.match(task, /operate or produce/);
    seen.add(task);
  }
  assert.equal(seen.size, 18);
  assert.equal(recoveryAssignment(day, 5, [win, win, miss, miss]), "");
});

test("failed rounds get separate tasks and no planned URL or previous task is accepted as evidence", () => {
  const { assignTargets } = loader({ "@/lib/engine/anthropic": {} })("@/lib/engine/assignments");
  const option = (name) => ({
    operation: name,
    buyer: "Active customers",
    purchase: name,
    price_query: name + " prices",
    buyer_directory: "Member register",
  });
  const prior = { title: "Plan schedules", work: "Plan schedules" };
  const targets = assignTargets(
    {
      options: [
        {},
        option("Plan schedules"),
        option("Provide https://example.org"),
        option("Prepare registrations"),
        option("Prepare registrations"),
        option("Create digital lessons"),
      ],
    },
    [prior],
  );
  assert.deepEqual(
    targets.map((t) => t.operation),
    ["Prepare registrations", "Create digital lessons"],
  );
});

test("shared management skills are not a duplicate, relabeling and identical paid work are", () => {
  const { differenceProblem } = loader({ "@/lib/engine/anthropic": {} })("@/lib/engine/assignments");
  const distinct = {
    closest: 1,
    previous_purchase: "Settle an invoice",
    proposed_purchase: "Schedule visits",
    same_operating_decision: false,
    same_paid_output: false,
    relabeled_service: false,
    same_buyer_industry: false,
    same_revenue_model: true,
    reason: "Different outputs",
  };
  assert.equal(differenceProblem(distinct, 1, "known"), null);
  assert.match(differenceProblem({ ...distinct, relabeled_service: true }, 1, "known"), /Repeated/);
  assert.match(
    differenceProblem({ ...distinct, same_operating_decision: true, same_paid_output: true }, 1, "digital"),
    /Repeated/,
  );
  assert.match(differenceProblem(distinct, 1, "contrast"), /different market/);
  assert.match(differenceProblem({ closest: 1 }, 1, "known"), /incomplete/);
  assert.match(differenceProblem({ ...distinct, closest: 2 }, 1, "known"), /incomplete/);
});

test("a search lane can change only through a separate classification and its own lane checks", async () => {
  const { compareWork } = loader({
    "@/lib/engine/anthropic": {
      runSession: async () => ({
        output: {
          best_lane: "digital",
          closest: 1,
          previous_purchase: "Invoice",
          proposed_purchase: "Track bookings",
          same_operating_decision: false,
          same_paid_output: false,
          relabeled_service: false,
          same_buyer_industry: false,
          same_revenue_model: true,
          reason: "The member uses a skill in another sector.",
        },
        cost_usd: 0.01,
      }),
    },
  })("@/lib/engine/assignments");
  const result = await compareWork({
    history: [{ title: "Invoice clients" }],
    proposed: { title: "Schedule capacity" },
    background: { business: "", strengths: [], enjoys: [] },
    lane: "known",
  });
  assert.equal(result.lane, "digital");
  assert.equal(result.problem, null);
});


test("market review can correct a proposed category, but never ignore commercial, viability or access gates",()=>{
  const {checkBriefVerdict}=loader({"@/lib/engine/anthropic":{}})("@/lib/engine/review");
  const ok={classification:"known",economics:"open",separate_from_pilot:true,buyer_identified:true,
    public_path:true,testable:true,respects_limits:true,paying_source:1,reason:"The buyer is reachable."};
  assert.equal(checkBriefVerdict(ok,1,false).lane,"known");
  for(const change of [{classification:"contrast"},{classification:"no_fit"},{economics:"ruled_out"},
    {paying_source:0},{paying_source:2},{buyer_identified:false},{public_path:false},{testable:false},
    {separate_from_pilot:false},{respects_limits:false}]){
    assert.equal(checkBriefVerdict({...ok,...change},1,false).accepted,false);
  }
});
