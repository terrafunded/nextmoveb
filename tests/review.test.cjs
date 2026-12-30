/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");

const candidate = {
  title: "Prepare spot color libraries for print shops",
  industry: "Printing",
  mechanism: "License",
  new_mechanism: false,
  lead: {
    lane: "digital",
    pitch: "Print shops reuse recipes to match colors on difficult substrates.",
    you_would: "Test new inks and document the color settings.",
    partner_would: "A distributor shows the library to buyers.",
    client_pays_for: "A library of tested settings.",
    you_get_paid: "The shop pays annually.",
    why_it_pays: "Shops can spend less on test prints.",
    first_evidence: "A supplier lists annual rates for its library.",
    unknown: "Renewal rates are unclear.",
    sources: [{ title: "Annual library plans", url: "https://example.org/plans" }],
    acquisition: "Ink distributor referrals",
    first_buyer: {
      role: "Print shop production manager",
      trigger: "Shop adds a new kind of material",
      route: "Filter the trade directory for textile shops accepting vendor proposals.",
      test: "Offer one paid match test on the new fabric this week.",
      signal: "Continue if the manager asks for a quote with a fabric sample.",
      source: { title: "Shop directory", url: "https://example.org/shops" },
    },
    growth: "Reuse the same settings across shops",
    advantage: "Bench tests across many substrates",
  },
};
const prior = {
  title: "License production schedules",
  industry: "Printing", mechanism: "License", work: "Train managers on scheduling.",
  payment: "Per site", buyer: "Plant manager", acquisition: "Trade events",
  growth: "Train local instructors", advantage: "Exclusive territories",
};
const comparison = {
  industry: "similar", revenue: "similar", owner_work: "different", acquisition: "different",
  scalability: "different", competitive_advantage: "unknown",
};
const approval = {
  buyer_identified: true, route_supported: true, testable: true,
  paying_source: 1, closest: 1, viable: true, respects_limits: true, fits_profile: true,
  fits_lane: true, distinct_from_all: true, comparison, reason: "Testing replaces training.",
};

function setup(output = approval) {
  const calls = [];
  const load = loader({
    "@/lib/engine/anthropic": {
      runSession: async (input) => {
        calls.push(input);
        return { output, cost_usd: 0.04 };
      },
    },
  });
  const { reviewCandidate } = load("@/lib/engine/review");
  const run = (overrides = {}) => reviewCandidate({
    candidate, existing: [prior], lane: "digital", jobId: "job", system: "Profile and constraints",
    night: "2026-01-01", budgetMs: 65000, ...overrides,
  });
  return { calls, run };
}

test("wrong lane, missing data, unavailable budget and obvious duplicates cost nothing", async () => {
  const { calls, run } = setup();
  for (const overrides of [
    { lane: "contrast" },
    { budgetMs: 0 },
    { existing: [{ ...prior, title: "PREPARE spot-color libraries for PRINT SHOPS!" }] },
    { existing: [{ ...prior, work: "Test new inks AND document the color settings" }] },
    ...["you_get_paid", "acquisition", "growth", "advantage", "first_evidence"].map((key) => ({
      candidate: { ...candidate, lead: { ...candidate.lead, [key]: "" } },
    })),
    ...["", "not a link", "https://", "file:///plans", "https://x@y.org/plans"].map((url) => ({
      candidate: { ...candidate, lead: { ...candidate.lead, sources: [{ title: "Catalog", url }] } },
    })),
  ]) {
    const result = await run(overrides);
    assert.equal(result.accepted, false);
    assert.equal(result.cost_usd, 0);
  }
  assert.equal(calls.length, 0);
});

test("shared industry and revenue can still have distinct work, checked in a separate session", async () => {
  const { run, calls } = setup();
  assert.deepEqual(await run(), { accepted: true, reason: approval.reason, cost_usd: 0.04, payingSource: candidate.lead.sources[0], comparison, closest_id: null });
  assert.equal(calls.length, 1);
  const [input] = calls;
  assert.equal(input.kind, "scout_review");
  assert.equal(input.maxSearches, 0);
  assert.equal(input.system, "Profile and constraints");
  assert.equal(input.jobId, "job");
  assert.equal(input.night, "2026-01-01");
  assert.equal(input.budgetMs, 65000);
  assert.match(input.user, /Shop directory/);
  for (const value of [...Object.values(prior), candidate.lead.advantage, candidate.lead.sources[0].url]) {
    assert.ok(input.user.includes(value), value);
  }
  assert.deepEqual(input.tool.input_schema.properties.comparison.required, Object.keys(comparison));
});

test("a directory does not replace spending evidence or an explicit commercial verdict", async () => {
  const { run, calls } = setup();
  assert.equal((await run({ candidate: { ...candidate, lead: { ...candidate.lead, sources: [] } } })).accepted, false);
  assert.equal(calls.length, 0);
  for (const field of ["buyer_identified", "route_supported", "testable"]) {
    for (const value of [false, undefined, "true"]) {
      const result = await setup({ ...approval, [field]: value }).run();
      assert.equal(result.accepted, false, field);
    }
  }
});

test("an incomplete or unlinked first buyer never gets a paid review or erases an older lead", async () => {
  const { run, calls } = setup();
  const { BUYERS_TOOL, parseLeads } = loader()("@/lib/engine/schemas");
  const tool = BUYERS_TOOL.input_schema.properties.buyers.items;
  assert.ok(tool.required.includes("first_buyer"));
  const { lead, ...fields } = candidate;
  const buyer = lead.first_buyer;
  assert.deepEqual(tool.properties.first_buyer.required, Object.keys(buyer));
  for (const edit of [
    ...Object.keys(buyer).map(k => ({ [k]: " " })),
    ...["", "mailto:test@example.org", "https://name@example.org/", "https://"].map(url =>
      ({ source: { ...buyer.source, url } })),
  ]) {
    const [parsed] = parseLeads({ leads: [{ ...fields, ...lead, first_buyer: { ...buyer, ...edit } }] });
    assert.equal(parsed.lead.first_buyer, undefined);
    assert.equal(parsed.lead.pitch, lead.pitch);
    assert.equal((await run({ candidate: parsed })).accepted, false);
  }
  assert.equal(calls.length, 0);
});

test("the separate buyer search cannot mix, overwrite or invent the source of spending", () => {
  const { attachBuyers, SCOUT_TOOL } = loader()("@/lib/engine/schemas");
  const { buyerPrompt } = loader()("@/lib/engine/prompts");
  const buyer = candidate.lead.first_buyer;
  assert.equal(SCOUT_TOOL.input_schema.properties.leads.items.properties.first_buyer, undefined);
  const second = { ...buyer, role: "Shop director", route: "Use buyer requests." };
  const row = { ref: 2, first_buyer: second, sources: [] };
  const prompt = buyerPrompt([{ item: candidate, ref: 2 }], 1);
  assert.ok(prompt.includes('"ref":2'));
  assert.ok(!prompt.includes(buyer.source.url) && !prompt.includes(candidate.lead.sources[0].url));
  const [one, two] = attachBuyers([candidate, candidate], { buyers: [row, { ref: 1, first_buyer: buyer }] });
  assert.deepEqual(one.lead.first_buyer, buyer);
  assert.deepEqual(two.lead.first_buyer, second);
  assert.deepEqual(two.lead.sources, candidate.lead.sources);
  assert.equal(two.lead.acquisition, second.route);
  for (const buyers of [[row, row], [], [{...row, ref: "2"}], [{ ...row, ref: 3 }], [null]]) {
    assert.equal(attachBuyers([candidate, candidate], { buyers })[1].lead.first_buyer, undefined);
  }
  assert.equal(candidate.lead.first_buyer, buyer);
});

test("current assignments belong to the candidate and never become history or proof", async () => {
  const assignment = { title: "Standardize an ink library", buyer: "Print shops",
    work: candidate.lead.you_would, revenue: "License" };
  const shortlist = [{ ...assignment, query: "private query", sources: [{ title: "Not a source" }] }];
  const { run, calls } = setup();
  assert.equal((await run({ shortlist })).accepted, true);
  const [past, current] = calls[0].user.split("History: ").at(-1).split("\nCandidate: ");
  assert.deepEqual(JSON.parse(past).map(row => row.title), [prior.title]);
  assert.deepEqual(JSON.parse(current).assigned_choices, [assignment]);
  assert.doesNotMatch(current, /private query|Not a source/);
  assert.match(calls[0].user, /match to one choice is REQUIRED/);
  for (const change of [{ fits_lane: false }, { distinct_from_all: false }, { paying_source: 0 }]) {
    assert.equal((await setup({ ...approval, ...change }).run({ shortlist })).accepted, false);
  }
  assert.equal((await run({ shortlist, existing: [{ ...prior, work: assignment.work }] })).accepted, false);
  assert.equal(calls.length, 1);
});

test("missing evidence, invalid verdicts or similar weekly work cannot pass", async () => {
  for (const change of [
    { paying_source: 0 }, { paying_source: 2 }, { closest: 0 }, { closest: 2 },
    { viable: false }, { respects_limits: false }, { fits_profile: false }, { fits_lane: false },
    { distinct_from_all: false }, { reason: " " }, { fits_profile: "true" },
    { comparison: { ...comparison, acquisition: "similar" } },
    { comparison: { ...comparison, owner_work: "similar" } },
    { comparison: { ...comparison, owner_work: "unknown" } },
    { comparison: { ...comparison, scalability: undefined } },
  ]) {
    const result = await setup({ ...approval, ...change }).run();
    assert.equal(result.accepted, false, JSON.stringify(change));
    assert.equal(result.cost_usd, 0.04);
  }
});

test("the first review has no comparison and still requires a source", async () => {
  const unknown = Object.fromEntries(Object.keys(comparison).map((key) => [key, "unknown"]));
  const first = { ...approval, closest: 0, comparison: unknown };
  assert.equal((await setup(first).run({ existing: [] })).accepted, true);
  assert.equal((await setup({ ...first, paying_source: 0 }).run({ existing: [] })).accepted, false);
  assert.equal((await setup({ ...approval, closest: 0 }).run({ existing: [] })).accepted, false);
});

test("common sales and billing channels require clearly different work and industry", async () => {
  const common = { ...comparison, acquisition: "similar", industry: "different" };
  assert.equal((await setup({ ...approval, comparison: common }).run()).accepted, true);
  for (const change of [
    { comparison: { ...common, industry: "unknown" } }, { comparison: { ...common, industry: "similar" } },
    { comparison: { ...common, owner_work: "similar" } }, { comparison: { ...common, owner_work: "unknown" } },
    { distinct_from_all: false }, { route_supported: false }, { paying_source: 0 },
    { respects_limits: false }, { viable: false }, { fits_lane: false }, { fits_profile: false },
  ]) {
    assert.equal((await setup({ ...approval, comparison: common, ...change }).run()).accepted, false);
  }
  const other = { ...candidate, lead: { ...candidate.lead, lane: "contrast" } };
  assert.equal((await setup({ ...approval, comparison: common }).run({ lane: "contrast", candidate: other })).accepted, false);
});

test("scout parsing preserves the comparison details and review only sees surviving sources", async () => {
  const { parseLeads } = loader()("@/lib/engine/schemas");
  const { lead, ...fields } = candidate;
  const sources = [{ title: "Removed page", url: "" }, ...lead.sources];
  const [parsed] = parseLeads({ leads: [{ ...fields, ...lead, sources }] });
  const { run, calls } = setup();
  assert.equal((await run({ candidate: parsed })).accepted, true);
  assert.doesNotMatch(calls[0].user, /Removed page/);
  assert.match(calls[0].user, /Annual library plans/);
  assert.equal((await setup({ ...approval, paying_source: 2 }).run({ candidate: parsed })).accepted, false);
});

test("an unexpected opportunity cannot reuse the closest industry or revenue model", async () => {
  for (const field of ["industry", "revenue"]) {
    const fields = { ...comparison, industry: "different", revenue: "different", [field]: "similar" };
    const { run } = setup({ ...approval, comparison: fields });
    const result = await run({ lane: "contrast", candidate: { ...candidate, lead: { ...candidate.lead, lane: "contrast" } } });
    assert.equal(result.accepted, false);
    assert.match(result.reason, /different industry/);
  }
});

test("when a pilot exists the check must be explicit and may still admit unrelated work", async () => {
  const pilot = { title: "Fabric library", description: "Organize sample books." };
  assert.equal((await setup().run({ pilot })).accepted, false);
  assert.equal((await setup({ ...approval, distinct_from_pilot: true }).run({ pilot })).accepted, true);
  const repeat = setup();
  assert.equal((await repeat.run({ pilot: { ...pilot, title: candidate.title } })).accepted, false);
  assert.equal(repeat.calls.length, 0);
});

test("early related work and recent ideas both reach a long-history review", async () => {
  const { run, calls } = setup();
  const existing = [{ ...prior, title: "Old printing idea", work: "Test new inks and match colors for fabric." },
    ...Array.from({length: 120}, (_, i) => ({ ...prior, title: "Other group " + i }))];
  await run({ existing });
  const history = JSON.parse(calls[0].user.split("History: ").at(-1).split("\nCandidate: ")[0]);
  assert.equal(history.length, 90);
  assert.ok(history.some(item => item.title === "Old printing idea"));
  assert.equal(history.at(-1).title, "Other group 119");
});

test("an internal rejection can block a repeat without counting as a role the member saw", async () => {
  const rejected = { ...prior, id: "failed", status: "rejected", origin: "engine",
    title: "Prepare museum guides", rejected_reason: "Requires an unavailable license." };
  const shown = { ...prior, id: "shown", status: "set_aside", origin: "engine" };
  const { calls, run } = setup();
  const result = await run({ existing: [rejected, shown] });
  assert.equal(result.closest_id, "shown");
  const [context, data] = calls[0].user.split("History: ");
  assert.match(context, /Requires an unavailable license/);
  assert.deepEqual(JSON.parse(data.split("\nCandidate: ")[0]).map(row => row.title), [shown.title]);
  const repeat = await run({ existing: [{ ...rejected, title: candidate.title }] });
  assert.equal(repeat.accepted, false);
  assert.equal(calls.length, 1);
  const next = setup({ ...approval, respects_limits: false });
  assert.equal((await next.run({ existing: [rejected, shown] })).accepted, false);
});
