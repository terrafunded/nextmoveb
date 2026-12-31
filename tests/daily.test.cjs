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
test("without a proposed test a legacy brief still needs independent buyer evidence and never claims owner income", () => {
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
async function supplyFixture(emptyFirst, gap = "") {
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
  const { SessionError } = load("@/lib/engine/anthropic");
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
      SessionError,
      runSession: async (input) => {
        calls.push([input.tool.name, input.maxSearches]);
        const leads = [sample("1", "Inspect catalogs"), sample("2", "Plan deliveries")].map(
          ({ candidate: c }) => ({
            ...c,
            ...c.lead,
            first_evidence: "A provider offers this service by quote.",
            test_plan: { ...buyer, route: "Look for new stores and ask their purchasers." },
          }),
        );
        if (input.tool.name === "submit_buyers" && gap === "timeout") {
          const err = new SessionError("Timeout", "timeout");
          err.cost_usd = 0.02;
          throw err;
        }
        return {
          searches: input.maxSearches,
          cost_usd: 0.05,
          output:
            emptyFirst && calls.length === 1
              ? { leads: [] }
              : calls.length === (emptyFirst ? 2 : 1)
                ? { leads: emptyFirst ? leads.slice(0, 1) : leads }
                : { buyers: gap === "missing" ? [] : [2, 1].map((ref) => ({ ref, first_buyer: buyer })) },
        };
      },
    },
    "@/lib/engine/review": {
      repeatsWork: () => false,
      reviewBrief: async ({ candidate }) => {
        routes.push(candidate.lead.first_buyer?.source.url);
        if (gap === "review" && routes.length === 1) throw new SessionError("Cut short", "not_ready");
        if (!gap && routes.length === 2) throw Error("Interrupted second review");
        return { accepted: true, cost_usd: 0.05, lane: "digital", useTerms: false, useRoute: !gap };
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
  assert.equal(saved[0].candidate.lead.lane, "digital");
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
test("a missing directory, a directory timeout or a rejected link keeps the reviewed test without a fictitious buyer source", async () => {
  for (const gap of ["missing", "timeout", "unrelated"]) {
    const { calls, saved, supply, job } = await supplyFixture(false, gap);
    const result = await supply.buildSupply(job, 500000);
    assert.deepEqual(calls, [
      ["submit_briefs", 2],
      ["submit_buyers", 2],
    ]);
    assert.equal(result.searches, 4);
    assert.equal(result.accepted, 2);
    assert.equal(result.withPrice, 0);
    assert.equal(result.withRoute, 0);
    assert.equal(saved.length, 2);
    for (const { candidate, card } of saved) {
      assert.equal(candidate.lead.first_buyer, undefined);
      assert.equal(candidate.lead.test_plan.source, undefined);
      assert.match(candidate.lead.acquisition, /Look for new stores/);
      assert.equal(card.uncertain.access.state, "open");
      assert.equal(card.keep.amount, null);
      assert.ok(candidate.lead.sources[0].url);
    }
  }
});

test("an incomplete first review cannot cancel a separate candidate or let the first through", async () => {
  const { supply, job, saved } = await supplyFixture(false, "review");
  const result = await supply.buildSupply(job, 500000);
  assert.equal(result.accepted, 1);
  assert.equal(saved[0].candidate.title, "Assignment 2");
  assert.match(result.reason, /Incomplete commercial review/);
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
    query: name + " services",
    outreach: "Ask a buyer",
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
  assert.equal(differenceProblem({ ...distinct, same_operating_decision: true }, 1), null);
  assert.match(differenceProblem({ closest: 1 }, 1, "known"), /incomplete/);
  assert.match(differenceProblem({ ...distinct, closest: 2 }, 1, "known"), /incomplete/);
});

test("an independent classification can move a search into a better suited category", async () => {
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

test("a category, an unpriced offer or an unproven directory cannot veto a test with a real market signal", () => {
  const { checkBriefVerdict } = loader({ "@/lib/engine/anthropic": {} })("@/lib/engine/review");
  const ok = {
    classification: "known",
    economics: "open",
    separate_from_pilot: true,
    buyer_identified: true,
    public_path: false,
    terms_match: false,
    testable: true,
    respects_limits: true,
    source_matches: true,
    reason: "The buyer can be tested.",
  };
  for (const classification of ["known", "digital", "contrast"]) {
    const result = checkBriefVerdict({ ...ok, classification });
    assert.equal(result.accepted, true);
    assert.equal(result.useTerms, false);
    assert.equal(result.useRoute, false);
    assert.equal(result.lane, classification);
  }
  for (const change of [
    { classification: "no_fit" },
    { economics: "ruled_out" },
    { source_matches: false },
    { buyer_identified: false },
    { testable: false },
    { separate_from_pilot: false },
    { respects_limits: false },
  ]) {
    assert.equal(checkBriefVerdict({ ...ok, ...change }).accepted, false);
  }
});

test("an independent buyer signal breaks ties without excluding direct commercial offers", () => {
  const offer = sample("1", "Design an insert");
  const notice = sample("2", "Sell placements");
  const award = sample("3", "Print a catalog");
  offer.candidate.lead.market_kind = "offer";
  notice.candidate.lead.market_kind = "request";
  award.candidate.lead.market_kind = "award";
  assert.deepEqual(rankBriefs([offer, notice, award], [], []), ["3", "2", "1"]);
  assert.ok(briefCard(offer.candidate));
});

test("daily ranking considers the member's actual work across lanes and still returns every fallback", () => {
  const make = (id, lane, work, output, billing) => {
    const row = sample(id, work, lane);
    row.candidate.lead.client_pays_for = output;
    row.candidate.lead.you_get_paid = billing;
    return row;
  };
  const first = make(
    "1",
    "known",
    "Check contracts and trace exceptions",
    "Independent assessment of contracts",
    "Fixed fee",
  );
  first.candidate.lead.market_kind = "request";
  const similar = make(
    "2",
    "digital",
    "Trace exceptions in purchasing contracts",
    "Written purchasing audit",
    "Fixed fee",
  );
  const other = make(
    "3",
    "digital",
    "Design interactive learning materials",
    "An online course",
    "Monthly access",
  );
  const third = make("4", "contrast", "Host a seasonal event", "Ticket sales and registration", "Commission");
  const rows = [first, similar, other, third];
  const chosen = rankBriefs(rows, [], []);
  assert.equal(chosen[0], "1");
  assert.deepEqual(chosen.slice(0, 3).sort(), ["1", "3", "4"]);
  assert.deepEqual([...chosen].sort(), ["1", "2", "3", "4"]);
  assert.deepEqual(rankBriefs([first, similar, third], [], []).sort(), ["1", "2", "4"]);
  const sent = [
    {
      lane: first.lane,
      work: first.candidate.lead.you_would,
      purchase: first.candidate.lead.client_pays_for,
      payment: first.candidate.lead.you_get_paid,
    },
  ];
  assert.deepEqual(rankBriefs([similar, other, third], [], [], sent).slice(0, 2).sort(), ["3", "4"]);
  assert.deepEqual(rankBriefs([similar], [], [], sent), ["2"]);
});

function commercialExample() {
  const { candidate } = sample("1", "Sequence print runs");
  return {
    ...candidate,
    ...candidate.lead,
    first_evidence: "The operator offers a printed catalog.",
    test_plan: { ...buyer },
    published_terms: "$150 per catalog",
    price_check: "matched",
    source_checked_at: "pretend",
    market_kind: "award",
  };
}

test("search observations survive missing prices but cannot supply their own buyer proof, page read or invented figures", () => {
  const { marketIdeas } = load("@/lib/engine/market");
  const original = commercialExample();
  const [idea] = marketIdeas({ leads: [original] });
  assert.ok(idea.lead.test_plan);
  for (const key of ["price_check", "first_buyer", "source_checked_at", "market_kind"])
    assert.equal(idea.lead[key], undefined);
  assert.equal(idea.lead.test_plan.source, undefined);
  assert.equal(marketIdeas({ leads: [{ ...original, published_terms: null }] }).length, 1);
  for (const change of [
    { sources: [] },
    { sources: [{ title: "Empty", url: "" }] },
    { first_evidence: "" },
    { test_plan: null },
    { test_plan: { ...buyer, trigger: " " } },
    { test_plan: { ...buyer, test: "Ask for $99" } },
    { first_evidence: "You earn $10,000" },
    { pitch: "100 percent return" },
    { you_get_paid: "Email a@example.org" },
    { unknown: "https://example.org" },
  ]) {
    const valid = marketIdeas({ leads: [{ ...original, ...change }, original] });
    assert.equal(valid.length, 1);
  }
});

test("invalid route and price can be stripped independently, while the commercial source is mandatory", () => {
  const { marketIdeas, keepSupportedDetails } = load("@/lib/engine/market");
  const { applySourceChecks } = load("@/lib/engine/source-check");
  const [idea] = marketIdeas({ leads: [commercialExample()] });
  const available = { status: "available", text: "Catalog for $150" };
  idea.lead.first_buyer = buyer;
  assert.ok(applySourceChecks(idea, available, available));
  assert.equal(idea.lead.price_check, "matched");
  keepSupportedDetails(idea, true, true);
  assert.ok(idea.lead.published_terms && idea.lead.first_buyer);
  const mismatched = structuredClone(idea);
  keepSupportedDetails(mismatched, false, false);
  assert.equal(mismatched.lead.first_buyer, undefined);
  assert.equal(mismatched.lead.published_terms, undefined);
  assert.equal(briefCard(mismatched).uncertain.access.state, "open");
  assert.ok(applySourceChecks(idea, available, { status: "gone" }));
  assert.equal(idea.lead.first_buyer, undefined);
  assert.ok(idea.lead.published_terms);
  assert.ok(applySourceChecks(idea, { status: "available", text: "Now ask for a quote" }));
  assert.equal(idea.lead.published_terms, undefined);
  assert.equal(idea.lead.price_check, "search");
  assert.ok(briefCard(idea));
  assert.equal(applySourceChecks(idea, { status: "gone" }), false);
});

test("an investigation of a proposed route gets the work and test, never the brief's price or vendor page", () => {
  const { marketIdeas } = load("@/lib/engine/market");
  const { dossierPrompt } = load("@/lib/engine/prompts");
  const [opportunity] = marketIdeas({ leads: [commercialExample()] });
  const prompt = dossierPrompt({ opportunity, own: false });
  assert.ok(prompt.includes(opportunity.lead.test_plan.test));
  assert.ok(prompt.includes(opportunity.lead.you_would));
  assert.ok(!prompt.includes(opportunity.lead.published_terms));
  assert.ok(!prompt.includes(opportunity.lead.sources[0].url));
  assert.match(prompt, /find buyers independently/i);
});

test("an older mixed price paragraph is hidden on a failed check, leaving the source link intact", () => {
  const { briefMarket, BRIEFS } = load("@/lib/vocab");
  const { lead } = sample("3", "Prepare a run").candidate;
  lead.price_check = "search";
  const summary = briefMarket(lead);
  assert.equal(summary.note, BRIEFS.priceOpen);
  assert.ok(!summary.observation.includes("$100"));
  assert.ok(lead.sources[0].url);
  lead.price_check = "matched";
  assert.equal(briefMarket(lead).observation, lead.first_evidence);
});

test("the next automatic job recovers after misses with real parsers, URL checks and the same paid allowance", async () => {
  // Simulate a truncated planner and two failed directory lookups. The
  // research API and persistence are local doubles. All review logic runs.
  const usage = [],
    writes = [],
    calls = [];
  let scope,
    offers = 0,
    reviews = 0,
    spent = 0;
  const prior = [1, 2].map(() => ({ lane: "known", reason: "No directory", accepted: "0" }));
  const service = {
    from(table) {
      const rows = { data: table === "nm_jobs" ? prior : [] };
      for (const key of ["select", "eq", "gt", "gte", "is", "order", "limit"]) rows[key] = () => rows;
      return rows;
    },
    rpc(name, args) {
      assert.equal(name, "nm_sync_ideas");
      scope = args.p_scope;
      writes.push(...args.p_batch);
      return { data: { queued: args.p_job ? 0 : 1, accepted: args.p_batch.length } };
    },
  };
  class Model {
    messages = {
      stream(request) {
        const name = request.tools.at(-1).name;
        const web = request.tools.find((t) => t.name === "web_search");
        const searches = web?.max_uses ?? 0;
        calls.push([name, searches]);
        if (searches) assert.deepEqual(web.blocked_domains, ["blocked.example.org"]);
        const content = [];
        let input;
        if (name === "submit_briefs") {
          const ref = ++offers;
          const url = "https://example.org/offer/" + ref;
          const offer = {
            ...commercialExample(),
            title: "New offer " + ref,
            you_would: "Prepare item " + ref,
            sources: [{ title: "Model description", url }],
            published_terms: null,
          };
          content.push({
            type: "web_search_tool_result",
            content: [{ type: "web_search_result", title: "Actual page " + ref, url }],
          });
          input = { leads: [offer] };
        } else if (name === "submit_buyers") {
          input = { buyers: [1, 2].map((ref) => ({ ref, first_buyer: null, missing: "No public list" })) };
        } else if (name === "compare_work") {
          input = {
            closest: 1,
            best_lane: "digital",
            previous_purchase: "Other output",
            proposed_purchase: "New output",
            same_operating_decision: true,
            same_paid_output: false,
            relabeled_service: false,
            same_buyer_industry: true,
            same_revenue_model: true,
            reason: "A different customer purchase.",
          };
        } else if (name === "check_brief") {
          const allowed = ++reviews === 2;
          input = {
            source_matches: true,
            market_kind: "offer",
            terms_match: false,
            public_path: false,
            buyer_identified: true,
            testable: true,
            respects_limits: allowed,
            separate_from_pilot: true,
            economics: "open",
            classification: "contrast",
            reason: allowed ? "Usable test." : "Explicit exclusion.",
          };
        } else assert.equal(name, "plan_markets");
        if (input) content.push({ type: "tool_use", id: "submission", name, input });
        return {
          finalMessage: async () => ({
            stop_reason: input ? "tool_use" : "max_tokens",
            content,
            usage: {
              input_tokens: 300,
              output_tokens: 100,
              server_tool_use: { web_search_requests: searches },
            },
          }),
        };
      },
    };
  }
  const checks = load("@/lib/engine/source-check");
  const local = loader({
    "@anthropic-ai/sdk": { default: Model, APIError: class extends Error {} },
    "@/lib/config": { config: { model: "claude-sonnet-5-5", anthropicKey: "fixture", monthlyCapUsd: 1 } },
    "@/lib/db": {
      getSettings: () => ({
        daily_briefs: true,
        dossiers_per_night: 3,
        blocked_domains: ["blocked.example.org"],
        never_propose: [],
      }),
      getProfile: () => ({ completed_at: day, updated_at: day, profile: ProfileSchema.parse({}) }),
      getExperiment: () => null,
      getJourney: () => JourneySchema.parse({}),
      listReactions: () => [],
      monthCostUsd: () => spent,
      recordUsage: (u) => {
        usage.push(u);
        spent += u.cost_usd;
      },
    },
    "@/lib/supabase": { db: () => service, must: (r) => r.data },
    "@/lib/engine/context": { engineContext: () => ({ neverPropose: [] }) },
    "@/lib/engine/store": {
      nightOf: () => day,
      listOpportunityBriefs: () => [{ title: "Prior offer", work: "Other work" }],
    },
    "@/lib/engine/source-check": {
      ...checks,
      checkSources: async (item) => checks.applySourceChecks(item, { status: "available" }),
    },
  });
  const supply = local("@/lib/engine/supply");
  assert.equal((await supply.syncIdeas()).queued, 1);
  const job = {
    id: "synthetic",
    night: day,
    payload: { supply: true, scope, lane: "known", turn: 1 },
    attempts: 1,
  };
  const result = await supply.buildSupply(job, 500000);
  assert.deepEqual(calls.slice(0, 4), [
    ["plan_markets", 0],
    ["submit_briefs", 1],
    ["submit_briefs", 1],
    ["submit_buyers", 2],
  ]);
  assert.equal(usage.filter((u) => !u.ok).length, 1);
  assert.equal(
    usage.reduce((a, u) => a + u.searches, 0),
    4,
  );
  assert.equal(usage.filter((u) => u.kind === "scout_review").length, 2);
  assert.equal(result.accepted, 1);
  assert.match(result.reason, /Explicit exclusion/);
  assert.equal(writes.length, 1);
  const { candidate, card } = writes[0];
  assert.equal(candidate.lead.sources[0].title, "Actual page 2");
  assert.equal(candidate.lead.market_kind, "offer");
  assert.equal(candidate.lead.lane, "contrast");
  assert.equal(candidate.lead.first_buyer, undefined);
  assert.equal(card.uncertain.access.state, "open");
  assert.ok(Math.abs(result.cost_usd - spent) < 0.00001);
  const n = calls.length;
  spent = 0.61;
  assert.match((await supply.buildSupply(job, 500000)).skipped, /monthly limit/);
  assert.equal(calls.length, n);
});
