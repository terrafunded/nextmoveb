/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const { ProfileSchema, JourneySchema, PortraitSchema } = loader()("@/lib/types");
const date = "2026-01-01";
const lanes = ["known", "digital", "contrast"];
const { nextLanes } = loader()("@/lib/engine/round");
const { SessionError, urlsIn } = loader({
  "@/lib/config": { config: {} }, "@/lib/db": {}, "@/lib/engine/store": {},
})("@/lib/engine/anthropic");

// Unverified possibilities deliberately have no overlap with the completed
// leads below. A possibility must never supply evidence to a card.
function discoveryBatch() {
  const tasks = [
    ["Schedule rehearsals", "Concert halls"], ["Map accessible seats", "Theaters"],
    ["Inspect replacement parts", "Repair shops"], ["Compare fabric swatches", "Tailors"],
    ["Catalog antique books", "Libraries"], ["Grade recycled fibers", "Paper mills"],
    ["Design sorting bins", "Warehouses"], ["Forecast ingredient shortages", "Bakeries"],
    ["Teach label design", "Tea importers"], ["Analyze missed deliveries", "Florists"],
    ["Translate visitor guides", "Museums"], ["Edit lesson recordings", "Language schools"],
    ["Test checkout flows", "Game stores"], ["Write equipment manuals", "Tool makers"],
    ["Index archive photos", "Newspapers"], ["Adapt sheet music", "Choirs"],
    ["Evaluate soil samples", "Nurseries"], ["Publish exhibit reviews", "Galleries"],
    ["License stitch patterns", "Upholsterers"], ["Organize sample tastings", "Cafes"],
    ["Certify ingredient origins", "Grocers"], ["Predict weather delays", "Marinas"],
    ["Prototype toy packaging", "Toy brands"], ["Reconcile visitor counts", "Aquariums"],
  ];
  return { possibilities: tasks.map(([work, buyer], i) => ({
    lane: lanes[Math.floor(i / 8)], title: work + " for " + buyer, buyer, work, industry: buyer,
    revenue: ["Per site", "Monthly subscription", "Per order"][i % 3],
    access: buyer + " trade group", scale: "Delegate preparation. Check capacity for " + work,
    query: buyer + " contract prices",
  })) };
}

const buyerChecks = { buyer_identified: true, route_supported: true, testable: true };
const uncertain = { access: { state: "partly_backed", note: "Directory found. Response untested." } };

function candidate(lane) {
  return {
    lane, title: "Original " + lane, industry: "Industry " + lane, mechanism: "Subscription",
    pitch: "A specific solution.", you_would: "Work in " + lane,
    partner_would: "A distributor sells to stores.", client_pays_for: "A catalog",
    you_get_paid: "Once a month", why_it_pays: "Lower admin costs",
    first_evidence: "Posted subscription rates.", unknown: "Margins",
    acquisition: "Distributor", growth: "Reuse", advantage: "Customer history",
    first_buyer: {
      role: "Retail purchasing manager", trigger: "New store opening",
      route: "Use the public opening list to find stores accepting catalog proposals.",
      test: "Offer a paid sample catalog to three new stores.",
      signal: "Continue if one store orders a paid sample. Stop if all three decline.",
      source: { title: "Store opening directory", url: "https://example.org/openings/" + lane },
    },
    sources: [{ title: "Rates", url: "https://example.org/prices" }],
  };
}

function setup() {
  const settings = { dossiers_per_night: 3, blocked_domains: [], never_propose: [] };
  const journey = JourneySchema.parse({});
  const ideas = [], jobs = [], calls = [];
  const state = { settings, journey, ideas, jobs, calls, discoveries: [], spend: 0,
    buyerChecks: { ...buyerChecks }, buyerCalls: [] };
  const market = new Map();
  const service = {
    from(table) {
      assert.equal(table, "nm_jobs");
      return {
        upsert(data, opts) {
          assert.equal(opts.ignoreDuplicates, true);
          const fresh = !jobs.some(j => j.id === data.id);
          if (fresh) jobs.push({ ...data, status: "queued" });
          return { select: () => ({ data: fresh ? [{ id: data.id }] : [] }) };
        },
      };
    },
  };
  const load = loader({
    "@/lib/supabase": { db: () => service, must: v => v.data },
    "@/lib/config": { config: { anthropicKey: "test", monthlyCapUsd: 10 }, imagesEnabled: () => false },
    "@/lib/db": {
      getExperiment: () => state.experiment ?? null,
      getProfile: () => ({ completed_at: date, profile: ProfileSchema.parse({}) }),
      getSettings: () => settings, getJourney: () => journey,
      getPortrait: () => PortraitSchema.parse({}), countReactions: () => 0,
      monthCostUsd: () => state.spend, listOpenQuestions: () => [], listReactions: () => [],
      listOpportunities: statuses => ideas.filter(o => statuses.includes(o.status)),
      createOpportunity: data => {
        const row = { ...data, id: String(ideas.length + 1), status: "researching",
          work: data.lead.you_would, lane: data.lead.lane };
        ideas.push(row);
        return row;
      },
      getOpportunity: id => ideas.find(o => o.id === id),
      updateOpportunity: (id, patch) => Object.assign(ideas.find(o => o.id === id), patch),
      toOpportunity: data => data,
      enqueueJob: data => {
        const row = { ...data, id: "d-" + jobs.length, status: "queued" };
        jobs.push(row);
        return row;
      },
    },
    "@/lib/engine/kick": { kickWorker: () => {} },
    "@/lib/engine/images": {},
    "@/lib/engine/store": {
      nightOf: () => date, failedDossierBuilds: () => new Map(),
      listOpportunityBriefs: () => ideas.slice(),
      listRecentDiscoveryTitles: () => state.recent ?? [],
      listScoutMisses: (_night, audit = false, revision) => jobs.filter(j =>
        audit ? j.payload.auditOnly && j.payload.auditRevision === revision : !j.payload.holdForReview)
        .flatMap(j => j.result?.dismissed ?? []),
      listRoundJobs: (night, audit = false, revision) => jobs.filter(j =>
        (!j.night || j.night === night) && !!j.payload.auditOnly === audit &&
        (!audit || j.payload.auditRevision === revision)),
      saveDiscovery: (job, discovery) => {
        assert.equal(job.kind, "scout");
        assert.equal(job.status, "running");
        jobs.find(j => j.id === job.id).payload.discovery = structuredClone(discovery);
      },
      listActiveJobs: () => jobs.filter(j => ["queued","running"].includes(j.status)),
    },
    "@/lib/engine/anthropic": {
      SessionError, urlsIn,
      runSession: async input => {
        const job = jobs.find(j => j.id === input.jobId);
        if (input.kind === "discovery") {
          state.discoveries.push(input);
          const output = await state.onDiscovery?.(input, job) ?? discoveryBatch();
          return { output, searches: input.maxSearches, cost_usd: 0.1 };
        }
        if (input.tool.name === "submit_buyers") {
          assert.equal(input.kind, "scout");
          const leads = market.get(input.jobId);
          assert.ok(leads, "a buyer search must follow its own market session");
          market.delete(input.jobId);
          state.buyerCalls.push(input);
          const output = state.onBuyers?.(input, job) ?? {
            buyers: leads.slice(0, 2).flatMap(({ first_buyer, sources }, i) =>
              first_buyer && sources.some(s => s.url) ? [{ ref: i + 1, first_buyer }] : []),
          };
          return { output, searches: input.maxSearches, cost_usd: 0.1 };
        }
        calls.push(input);
        const output = state.respond?.(input, job) ?? defaults(input, job);
        if (input.kind === "scout") {
          assert.equal(input.tool.name, "submit_leads");
          // The fixture pairs a market idea with the buyer result expected later.
          // Only the dedicated session can supply the route, even for a retry.
          market.set(input.jobId, output.leads);
          const leads = structuredClone(output.leads);
          if (!state.injectBuyer) for (const lead of leads) delete lead.first_buyer;
          return { output: { leads }, searches: state.marketSearches ?? input.maxSearches, cost_usd: 0.1 };
        }
        return { output, searches: input.maxSearches, cost_usd: 0.1 };
      },
    },
  });
  function defaults(input, job) {
    if (input.kind === "scout") return { leads: [candidate(job.payload.lane)] };
    if (input.kind === "scout_review") {
      const ref = JSON.parse(input.user.split("History: ").at(-1).split("\nCandidate: ")[0]).length;
      const different = ref ? "different" : "unknown";
      return { ...state.buyerChecks, paying_source: 1, closest: ref, viable: true, respects_limits: true, fits_profile: true,
        fits_lane: true, distinct_from_all: true, reason: "Distinct work.",
        comparison: { industry: different, revenue: different, owner_work: different,
          acquisition: different, scalability: different, competitive_advantage: different } };
    }
    throw Error("Unexpected session: " + input.kind);
  }
  state.plan = () => load("@/lib/engine/index").startResearch("nightly");
  state.retry = job => load("@/lib/engine/scout").retryLane(job, "Interrupted search");
  state.recover = job => load("@/lib/engine/scout").recoverEmptyRound(job, job.result);
  state.work = () => {
    const peekNextJob = () => jobs.find(j => j.status === "queued" && j.kind === "scout");
    Object.assign(load("@/lib/db"), {
      releaseStuckJobs: () => {},
      claimNextJob: () => Object.assign(peekNextJob(), { status: "running", attempts: 1 }),
      finishJob: (id, result) => Object.assign(jobs.find(j => j.id === id), { status: "done", result }),
    });
    Object.assign(load("@/lib/engine/store"), {
      workerIsBusy: () => false, countDueJobs: () => 0, deferOverlappingScout: () => false, peekNextJob,
    });
    Object.assign(load("@/lib/email/notify"), { sendPendingEmails: () => {} });
    return load("@/lib/engine/worker").runWorker();
  };
  state.run = async job => {
    job.status = "running";
    const result = await load("@/lib/engine/jobs").runJob(job, 540000);
    Object.assign(job, { status: "done", result });
    return result;
  };
  return state;
}

test("simultaneous plans share one market and buyer search per lane and compare each lead to its predecessors", async () => {
  const s = setup();
  await Promise.all([s.plan(), s.plan()]);
  assert.deepEqual(s.jobs.map(j => j.payload.lane), lanes);
  for (const job of s.jobs.slice()) {
    const result = await s.run(job);
    assert.equal(result.accepted, true);
    assert.equal(result.dossiers_queued, 1);
    assert.equal(result.searches, 4);
    assert.equal(result.buyer_searches, 2);
    assert.equal(Math.round(result.cost_usd * 100), job === s.jobs[0] ? 40 : 30);
  }
  assert.deepEqual(s.calls.map(c => c.kind), lanes.flatMap(() => ["scout","scout_review"]));
  assert.equal(s.buyerCalls.length, lanes.length);
  for (const [i, lane] of lanes.entries()) {
    assert.equal(s.buyerCalls[i].jobId, s.calls[i * 2].jobId);
    assert.equal(s.calls[i * 2].maxSearches, 2);
    assert.equal(s.buyerCalls[i].maxSearches, 2);
    assert.equal(s.calls[i * 2 + 1].maxSearches, 0);
    assert.ok(s.calls[i * 2].user.includes('only lane "' + lane + '"'));
    assert.ok(s.calls[i * 2 + 1].user.includes("Original " + lane));
  }
  assert.match(s.calls[5].user, /Original known/);
  assert.match(s.calls[5].user, /Original digital/);
  assert.equal((await s.plan()).queued, 0);
  assert.equal(s.jobs.length, 6);
  assert.equal(s.ideas.length, 3);
});

test("three lanes share a single offline discovery and only verified leads reach dossiers", async () => {
  const s = setup();
  await s.plan();
  const scouts = s.jobs.slice().reverse();
  for (const job of scouts) assert.equal((await s.run(job)).accepted, true);
  assert.equal(s.discoveries.length, 1);
  assert.equal(s.discoveries[0].maxSearches, 0);
  assert.equal(s.discoveries[0].jobId, scouts[0].id);
  assert.equal(scouts.filter(j => j.payload.discovery).length, 1);
  const hypotheses = discoveryBatch().possibilities;
  for (const job of scouts) {
    const search = s.calls.find(c => c.jobId === job.id && c.kind === "scout");
    const choices = hypotheses.filter(h => search.user.includes(h.title));
    assert.ok(choices.length > 0);
    assert.ok(choices.every(h => h.lane === job.payload.lane));
  }
  const builds = s.jobs.filter(j => j.kind === "dossier");
  assert.equal(builds.length, 3);
  assert.equal(s.ideas.length, 3);
  for (const item of [...s.ideas, ...builds]) {
    assert.doesNotMatch(JSON.stringify(item), /"discovery"|"possibilities"/);
    assert.ok(!hypotheses.some(h => JSON.stringify(item).includes(h.title)));
  }
});

test("a failed first search keeps its discovery available to other lanes and the retry", async () => {
  const s = setup();
  await s.plan();
  const [first, next] = s.jobs;
  s.respond = (input, job) => {
    if (job === first && input.kind === "scout") throw Error("Interrupted search");
  };
  await assert.rejects(s.run(first), /Interrupted search/);
  first.status = "failed";
  assert.ok(first.payload.discovery);
  assert.equal(s.ideas.length, 0);
  assert.equal((await s.run(next)).accepted, true);
  assert.equal(await s.retry(first), true);
  const retry = s.jobs.at(-1);
  assert.equal(retry.payload.discovery, undefined);
  assert.equal((await s.run(retry)).accepted, true);
  assert.equal(s.discoveries.length, 1);
  const [initial, replacement] = s.calls.filter(c => [first.id, retry.id].includes(c.jobId) && c.kind === "scout");
  const titles = discoveryBatch().possibilities.map(h => h.title);
  assert.ok(titles.some(t => initial.user.includes(t)));
  assert.ok(titles.some(t => replacement.user.includes(t)));
  assert.ok(!titles.some(t => initial.user.includes(t) && replacement.user.includes(t)));
});

test("with no viable lead, each lane sees eight different choices within its original search limits", async () => {
  const s = setup();
  await s.plan();
  s.respond = () => ({ leads: [] });
  for (const job of s.jobs) await s.run(job);
  assert.equal(s.discoveries.length, 1);
  assert.equal(s.jobs.length, 6);
  assert.equal(s.ideas.length, 0);
  for (const lane of lanes) {
    const titles = discoveryBatch().possibilities.filter(p => p.lane === lane).map(p => p.title);
    const jobs = s.jobs.filter(j => j.payload.lane === lane);
    const calls = s.calls.filter(c => jobs.some(j => j.id === c.jobId));
    const groups = calls.map(c => titles.filter(t => c.user.includes(t)));
    assert.deepEqual(calls.map(c => c.maxSearches), [2, 1, 1, 2]);
    assert.deepEqual(jobs.map(j => j.result.searches), [3, 3]);
    assert.deepEqual(groups.map(group => group.length), [4, 0, 2, 2]);
    assert.deepEqual(groups.flat().sort(), titles.sort());
  }
  assert.equal(s.buyerCalls.length, 0);
  const assigned = s.jobs.flatMap(j => j.result.discovery.assigned);
  assert.deepEqual(assigned.sort((a,b) => a - b), Array.from({ length: 24 }, (_, i) => i + 1));
});

test("20 to 23 usable options proceed without regenerating the whole list", async () => {
  for (const n of [20, 21, 22, 23]) {
    const s = setup();
    await s.plan();
    s.onDiscovery = input => {
      const output = { possibilities: discoveryBatch().possibilities.slice(0, n) };
      assert.deepEqual(input.validate(output), []);
      return output;
    };
    s.respond = () => ({ leads: [] });
    for (const job of s.jobs) await s.run(job);
    assert.equal(s.discoveries.length, 1);
    assert.equal(s.jobs[0].payload.discovery.status, "partial");
    assert.equal(s.jobs[2].result.discovery.assigned.length, Math.ceil((n - 16) / 2));
    const ids = s.jobs.flatMap(j => j.result.discovery.assigned);
    assert.equal(new Set(ids).size, n);
    assert.equal(ids.length, n);
  }
});

test("only eligible options count toward skipping a discovery correction", async () => {
  const s = setup();
  await s.plan();
  s.onDiscovery = input => {
    const possibilities = discoveryBatch().possibilities;
    for (const row of possibilities.slice(19)) row.work = possibilities[0].work;
    assert.ok(input.validate({ possibilities }).length);
    const repaired = discoveryBatch();
    assert.deepEqual(input.validate(repaired), []);
    return repaired;
  };
  await s.run(s.jobs[0]);
  assert.equal(s.jobs[0].payload.discovery.status, "ready");
  assert.equal(s.jobs[0].payload.discovery.possibilities.length, 24);
});

test("recoverable incomplete generation retains valid rows for the round", async () => {
  const s = setup();
  await s.plan();
  const possibilities = discoveryBatch().possibilities.slice(0, 4);
  s.onDiscovery = input => {
    assert.ok(input.validate({ possibilities }).length);
    const error = new SessionError("Incomplete response", "not_ready");
    error.cost_usd = 0.33;
    throw error;
  };
  const result = await s.run(s.jobs[0]);
  assert.equal(Math.round(result.cost_usd * 100), 63);
  const plan = s.jobs[0].payload.discovery;
  assert.equal(plan.status, "partial");
  assert.equal(plan.possibilities.length, 4);
  assert.ok(possibilities.some(p => s.calls[0].user.includes(p.title)));
  await s.run(s.jobs[1]);
  assert.equal(s.discoveries.length, 1);
  assert.ok(!possibilities.some(p => s.calls[2].user.includes(p.title)));
});

test("a closed or fatal discovery cannot fall back to a paid search", async () => {
  for (const failure of ["closed", "fatal"]) {
    const s = setup();
    await s.plan();
    s.onDiscovery = () => { throw new SessionError("Stop", failure); };
    await assert.rejects(s.run(s.jobs[0]), { failure });
    assert.equal(s.calls.length, 0);
    assert.equal(s.ideas.length, 0);
  }
});

test("discovery stays within the date, preview scope and audit revision that requested it", async () => {
  const s = setup();
  const scopes = [
    { holdForReview: true, auditOnly: true, auditRevision: "a".repeat(40) },
    { holdForReview: true, auditOnly: true, auditRevision: "b".repeat(40) },
    { holdForReview: true }, {}, {},
  ];
  s.respond = () => ({ leads: [] });
  for (const [i, scope] of scopes.entries()) {
    for (const lane of ["known", "contrast"]) {
      const job = { id: "scope-" + i + lane, kind: "scout", night: i === 4 ? "2026-01-02" : date,
        payload: { lane, pass: 1, ...scope } };
      s.jobs.push(job);
      await s.run(job);
      assert.equal(s.discoveries.length, i + 1);
    }
  }
  assert.equal(s.ideas.length, 0);
  assert.ok(s.jobs.every(j => j.kind === "scout"));
});

test("a pause, budget cap or stage change during discovery prevents every paid search", async () => {
  for (const stop of [s => { s.spend = 10; }, s => { s.settings.engine_paused = true; },
    s => { s.journey.started_at = s.journey.finalists_at = new Date().toISOString(); }]) {
    const s = setup();
    await s.plan();
    s.onDiscovery = () => { stop(s); };
    for (const job of s.jobs.slice()) assert.ok((await s.run(job)).skipped);
    assert.equal(s.discoveries.length, 1);
    assert.equal(s.calls.length, 0);
    assert.equal(s.ideas.length, 0);
    assert.equal(s.jobs.length, 3);
  }
});

test("saving the discovery preserves private flags and rejects an expired claim", async () => {
  const row = { id: "owner", kind: "scout", status: "running", attempts: 2,
    payload: { lane: "contrast", pass: 1, holdForReview: true, auditOnly: true, auditRevision: "a".repeat(40) } };
  const previous = structuredClone(row);
  const svc = {
    from(table) {
      assert.equal(table, "nm_jobs");
      const where = {};
      return {
        update(patch) { this.patch = patch; return this; },
        eq(key, value) { where[key] = value; return this; },
        select() { return this; },
        maybeSingle() {
          if (Object.keys(where).some(key => where[key] !== row[key])) return { data: null };
          Object.assign(row, this.patch);
          return { data: { id: row.id } };
        },
      };
    },
  };
  const { saveDiscovery } = loader({ "@/lib/supabase": { db: () => svc, must: v => v.data } })("@/lib/engine/store");
  const plan = discoveryBatch();
  await saveDiscovery(previous, plan);
  const expected = { ...previous.payload, discovery: plan };
  assert.deepEqual(row.payload, expected);
  for (const invalid of [{ attempts: 1 }, { id: "other" }]) {
    await assert.rejects(saveDiscovery({ ...previous, ...invalid }, {}));
  }
  row.status = "done";
  await assert.rejects(saveDiscovery(previous, {}));
  assert.deepEqual(row.payload, expected);
});

test("a repeated weekly job gets one targeted retry and never becomes a card", async () => {
  const s = setup();
  await s.plan();
  await s.run(s.jobs[0]);
  s.respond = input => input.kind === "scout"
    ? { leads: [{ ...candidate("digital"), you_would: "Work in known!" }] } : undefined;
  const declined = await s.run(s.jobs[1]);
  assert.equal(declined.retry, true);
  const retry = s.jobs.at(-1);
  assert.equal(retry.payload.lane, "digital");
  assert.equal(retry.payload.pass, 2);
  assert.equal((await s.run(retry)).retry, false);
  assert.match(s.calls.at(-1).user, /repeats an earlier opportunity/);
  assert.equal(s.ideas.length, 1);
  assert.equal((await s.plan()).queued, 0);
  assert.equal(s.jobs.filter(j => j.kind === "scout").length, 4);
});

test("a missing lane is recovered without rerunning the other two", async () => {
  const s = setup();
  await s.plan();
  s.respond = (input, job) => input.kind === "scout" && job.payload.pass === 1 ? { leads: [] } : undefined;
  const result = await s.run(s.jobs[2]);
  assert.equal(result.retry, true);
  assert.equal(s.ideas.length, 0);
  assert.equal((await s.run(s.jobs.at(-1))).accepted, true);
  assert.equal(s.ideas[0].lane, "contrast");
  assert.equal(s.jobs.filter(j => j.kind === "dossier").length, 1);
});

test("rejection during the full dossier releases only that lane for a new search", async () => {
  const s = setup();
  await s.plan();
  await s.run(s.jobs[0]);
  s.respond = input => input.kind === "dossier" ? { outcome: "reject", reject_reason: "Unavailable" } : undefined;
  const result = await s.run(s.jobs.at(-1));
  assert.equal(result.outcome, "reject");
  assert.equal(result.retry, true);
  assert.equal(s.ideas[0].status, "rejected");
  const retry = s.jobs.at(-1);
  assert.equal(retry.payload.pass, 2);
  assert.equal(retry.payload.lane, "known");
  s.respond = input => input.kind === "scout"
    ? { leads: [{ ...candidate("known"), title: "Another problem", you_would: "Package it" }] } : undefined;
  assert.equal((await s.run(retry)).accepted, true);
});

test("a pause, cap or stage change stops paid work after market research or buyer lookup", async () => {
  for (const stop of [s => { s.spend = 10; }, s => { s.settings.engine_paused = true; },
    s => { s.journey.started_at = new Date().toISOString(); s.journey.finalists_at = s.journey.started_at; }]) {
    for (const after of ["market", "buyer"]) {
      const s = setup();
      await s.plan();
      if (after === "market") s.respond = () => { stop(s); };
      else s.onBuyers = () => { stop(s); };
      const result = await s.run(s.jobs[0]);
      assert.ok(result.skipped);
      assert.equal(result.searches, after === "market" ? 2 : 4);
      assert.equal(result.buyer_searches, after === "market" ? 0 : 2);
      assert.equal(Math.round(result.cost_usd * 100), after === "market" ? 20 : 30);
      assert.ok((await s.run(s.jobs[1])).skipped);
      assert.deepEqual(s.calls.map(c => c.kind), ["scout"]);
      assert.equal(s.buyerCalls.length, after === "market" ? 0 : 1);
      assert.equal(s.ideas.length, 0);
      assert.equal(s.jobs.length, lanes.length);
    }
  }
});

test("an unused market query goes to buyer lookup without passing along market pages", async () => {
  const s = setup();
  s.settings.blocked_domains = ["blocked.example.org"];
  s.marketSearches = 1;
  await s.plan();
  const result = await s.run(s.jobs[0]);
  assert.equal(result.accepted, true);
  assert.equal(result.searches, 4);
  assert.equal(result.buyer_searches, 3);
  assert.equal(Math.round(result.cost_usd * 100), 40);
  assert.equal(s.calls[0].maxSearches, 2);
  assert.equal(s.buyerCalls.length, 1);
  const [buyer] = s.buyerCalls;
  assert.equal(buyer.maxSearches, 3);
  assert.deepEqual(buyer.blockedDomains, s.settings.blocked_domains);
  assert.deepEqual(buyer.knownUrls ?? [], []);
  assert.doesNotMatch(buyer.user, /example\.org|Posted subscription rates/);
  assert.match(buyer.user, /Original known/);
  assert.match(buyer.system, /public buyer research/);
  assert.doesNotMatch(buyer.system, /Reject implausible economics/);
  assert.deepEqual(result.buyer_checks[0].refs, [{ ref: 1, found: true }]);
});

test("a missing public route is reported separately from a broken citation without asking for invented evidence", async () => {
  const s = setup();
  await s.plan();
  const missing = "Only consultants are listed.";
  s.onBuyers = input => {
    const output = { buyers: [{ ref: 1, first_buyer: null, missing }] };
    assert.deepEqual(input.validate(output), []);
    return output;
  };
  const result = await s.run(s.jobs[0]);
  assert.equal(result.accepted, false);
  assert.equal(result.buyer_checks[0].corrected, false);
  assert.deepEqual(result.buyer_checks[0].refs, [{ ref: 1, found: false, missing }]);
  assert.equal(s.ideas.length, 0);
});

test("a stripped buyer link gets one repair and can never be used while blank", async () => {
  for (const restored of [true, false]) {
    const s = setup();
    await s.plan();
    s.onBuyers = input => {
      const original = candidate("known").first_buyer;
      const incomplete = { ...original, source: { ...original.source, url: "" } };
      const bad = { buyers: [{ ref: 1, first_buyer: incomplete }] };
      const fixed = { buyers: [{ ref: 1, first_buyer: original }] };
      assert.match(input.validate(bad).join(" "), /source.url/);
      const final = restored ? fixed : bad;
      assert.deepEqual(input.validate(final), []);
      return final;
    };
    const result = await s.run(s.jobs[0]);
    assert.equal(result.accepted, restored);
    assert.equal(result.buyer_checks[0].corrected, true);
    assert.equal(result.buyer_checks[0].refs[0].found, restored);
    assert.equal(s.ideas.length, Number(restored));
    assert.equal(result.searches, 4);
  }
});

test("an empty or stripped spending source cannot trigger a buyer search", async () => {
  const s = setup();
  await s.plan();
  s.respond = () => ({ leads: [
    { ...candidate("known"), sources: [] },
    { ...candidate("known"), title: "Stripped page", sources: [{ title: "Offer", url: "" }] },
  ] });
  const result = await s.run(s.jobs[0]);
  assert.equal(result.accepted, false);
  assert.equal(result.retry, true);
  assert.equal(result.searches, 3);
  assert.equal(result.buyer_searches, 0);
  assert.equal(Math.round(result.cost_usd * 100), 30);
  assert.deepEqual(s.calls.map(c => c.kind), ["scout", "scout"]);
  assert.match(s.calls[1].user, /Stripped page/);
  assert.deepEqual(result.market_checks.map(c => c.supported), [0, 0]);
  assert.equal(s.buyerCalls.length, 0);
});

test("a route supplied in the spending session cannot replace a missing or ambiguous buyer result", async () => {
  for (const refs of [[], [2], [1, 1], ["1"]]) {
    const s = setup();
    await s.plan();
    s.injectBuyer = true;
    s.onBuyers = () => ({ buyers: refs.map(ref => ({ ref, first_buyer: candidate("known").first_buyer })) });
    const result = await s.run(s.jobs[0]);
    assert.equal(result.accepted, false);
    assert.equal(result.retry, true);
    assert.equal(result.searches, 4);
    assert.equal(Math.round(result.cost_usd * 100), 30);
    assert.equal(s.buyerCalls.length, 1);
    assert.deepEqual(s.calls.map(c => c.kind), ["scout"]);
    assert.equal(s.ideas.length, 0);
  }
});

test("buyer results arriving in reverse order stay with the right leads", async () => {
  const s = setup();
  await s.plan();
  const first = candidate("contrast");
  const second = { ...candidate("contrast"), title: "Other offer" };
  second.first_buyer.route = "Check the independent store list instead.";
  second.first_buyer.source.url = "https://example.org/stores";
  s.respond = input => input.kind === "scout" ? { leads: [first, second] } : undefined;
  s.onBuyers = () => ({ buyers: [
    { ref: 2, first_buyer: second.first_buyer }, { ref: 1, first_buyer: first.first_buyer },
  ] });
  const result = await s.run(s.jobs.find(j => j.payload.lane === "contrast"));
  assert.equal(result.accepted, true);
  assert.equal(s.buyerCalls.length, 1);
  assert.equal(s.ideas[0].lead.acquisition, first.first_buyer.route);
  assert.deepEqual(s.ideas[0].lead.first_buyer, first.first_buyer);
  assert.doesNotMatch(s.calls.at(-1).user, /independent store list/);
});

test("historical jobs, member ideas, refreshes, smaller limits and backlog all count correctly", () => {
  const history = [{ id: "prior", lane: "known", origin: "engine", status: "ready" }];
  const old = { kind: "dossier", payload: {}, opportunity_id: "prior", status: "done" };
  const jobs = [old, { ...old, opportunity_id: "p", payload: { own: true } },
    { ...old, opportunity_id: "q", payload: { refresh: true } }];
  assert.deepEqual(nextLanes(jobs, history, 3, 8), ["digital","contrast"]);
  assert.deepEqual(nextLanes(jobs, history, 2, 8), ["digital"]);
  assert.deepEqual(nextLanes(jobs, history, 3, 0), []);
  assert.deepEqual(nextLanes(jobs, history, 1, 8), []);
  jobs.push({ kind: "scout", payload: { lane: "digital", pass: 1 }, status: "running" });
  assert.deepEqual(nextLanes(jobs, history, 3, 1), []);
  assert.deepEqual(nextLanes(jobs, history, 3, 8), ["contrast"]);
});

test("an older draft gets a review without requiring fields that did not exist", async () => {
  const s = setup();
  const draft = candidate("known");
  delete draft.first_buyer;
  s.buyerChecks = {};
  delete draft.growth;
  delete draft.advantage;
  delete draft.acquisition;
  const { title, mechanism, industry, ...lead } = draft;
  s.ideas.push({ id: "prior", lane: "known", title, mechanism, industry, lead,
    origin: "engine", status: "researching", work: lead.you_would });
  await s.plan();
  const job = s.jobs.find(j => j.payload.lane === "known");
  const result = await s.run(job);
  assert.equal(result.accepted, true);
  assert.equal(result.opportunity_id, "prior");
  assert.equal(s.discoveries.length, 0);
  assert.deepEqual(s.calls.map(c => c.kind), ["scout_review"]);
  assert.match(s.calls[0].user, /draft predates/);
  assert.equal(s.ideas.length, 1);
});

test("a draft saved before buyer tests can resume with its original growth details", async () => {
  const s = setup();
  const { title, mechanism, industry, ...lead } = candidate("digital");
  delete lead.first_buyer;
  s.buyerChecks = {};
  s.ideas.push({ id: "saved", lane: "digital", title, mechanism, industry, lead,
    origin: "engine", status: "researching", work: lead.you_would });
  await s.plan();
  const result = await s.run(s.jobs.find(j => j.payload.lane === "digital"));
  assert.equal(result.accepted, true);
  assert.equal(result.opportunity_id, "saved");
  assert.deepEqual(s.calls.map(c => c.kind), ["scout_review"]);
  assert.equal(s.discoveries.length, 0);
  assert.equal(s.ideas[0].lead.first_buyer, undefined);
  assert.equal(s.ideas[0].lead.growth, "Reuse");
  assert.equal(s.jobs.at(-1).opportunity_id, "saved");
});

test("an interrupted draft with a buyer route still has to pass its independent access check", async () => {
  const s = setup();
  const { title, mechanism, industry, ...lead } = candidate("contrast");
  s.ideas.push({ id: "pending", lane: "contrast", title, mechanism, industry, lead,
    origin: "engine", status: "researching", work: lead.you_would });
  s.buyerChecks.route_supported = false;
  await s.plan();
  const result = await s.run(s.jobs.find(j => j.payload.lane === "contrast"));
  assert.deepEqual(s.calls.map(c => c.kind), ["scout_review"]);
  assert.equal(result.accepted, false);
  assert.equal(s.ideas[0].status, "rejected");
  assert.equal(result.retry, true);
  assert.equal(s.jobs.at(-1).payload.lane, "contrast");
});

test("failed builds release a place unless the card was published before the failure", () => {
  const jobs = [{ kind: "dossier", status: "failed", opportunity_id: "prior",
    payload: { lane: "known", pass: 1 } }];
  const idea = { id: "prior", origin: "engine", lane: "known", status: "researching" };
  assert.deepEqual(nextLanes(jobs, [idea], 3, 8).sort(), [...lanes].sort());
  idea.status = "ready";
  assert.deepEqual(nextLanes(jobs, [idea], 3, 8), ["digital", "contrast"]);
});

test("a timed out search or failed review consumes only its own replacement", async t => {
  t.mock.method(console, "error", () => {});
  for (const kind of ["scout", "dossier"]) {
    const attempts = [];
    const queue = [{ id: "job", kind, attempts: kind === "scout" ? 1 : 2, night: date,
      payload: { lane: "digital", pass: 1 } }];
    class SessionError extends Error { failure = "timeout"; }
    const load = loader({
      "@/lib/config": { config: { monthlyCapUsd: 10 } },
      "@/lib/db": {
        releaseStuckJobs: () => {}, getJourney: () => JourneySchema.parse({}),
        getSettings: () => ({}), monthCostUsd: () => 1, claimNextJob: () => queue.shift(),
        failJob: (id, error, when) => assert.equal(when, undefined),
      },
      "@/lib/email/notify": { sendPendingEmails: () => {} },
      "@/lib/engine/anthropic": { SessionError },
      "@/lib/engine/jobs": { runJob: async job => {
        attempts.push([job.kind, job.payload.lane, job.payload.pass]);
        throw new SessionError("timed out");
      } },
      "@/lib/engine/store": {
        workerIsBusy: () => false, peekNextJob: () => queue[0],
        deferOverlappingScout: () => false, countDueJobs: () => queue.length,
      },
      "@/lib/engine/queue": { enqueueScout: (night, payload) => {
        queue.push({ kind: "scout", night, payload, attempts: 1, id: "retry" });
        return true;
      } },
      "@/lib/engine/kick": {},
    });
    const summary = await load("@/lib/engine/worker").runWorker();
    assert.equal(summary.ran.length, 2);
    assert.deepEqual(attempts, [[kind, "digital", 1], ["scout", "digital", 2]]);
  }
});

test("a finished dossier that changes to an existing weekly role is withheld", async () => {
  const s = setup();
  await s.plan();
  await s.run(s.jobs[0]);
  await s.run(s.jobs[1]);
  s.respond = input => input.kind === "dossier"
    ? { outcome: "ready", card: { you_would: "Work in known!", uncertain } } : undefined;
  const result = await s.run(s.jobs.at(-1));
  assert.equal(result.outcome, "reject");
  assert.match(result.reason, /weekly role/);
  assert.equal(s.ideas[1].status, "rejected");
  assert.equal(result.retry, true);
  assert.equal(s.jobs.at(-1).payload.lane, "digital");
});

test("a new dossier that loses the route or omits its access note releases only that lane", async () => {
  for (const access of [
    { state: "open", note: "The directory has closed." },
    { state: "partly_backed", note: "  " },
    { state: "to_confirm" },
    { state: "backed", note: "" },
  ]) {
    const s = setup();
    await s.plan();
    await s.run(s.jobs.find(job => job.payload.lane === "contrast"));
    s.respond = () => ({ outcome: "ready", card: { you_would: "Review opening dates", uncertain: { access } } });
    const result = await s.run(s.jobs.at(-1));
    assert.equal(result.outcome, "reject");
    assert.match(result.reason, /route to a first buyer/);
    assert.equal(result.retry, true);
    assert.equal(s.ideas[0].status, "rejected");
    const retry = s.jobs.at(-1);
    assert.equal(retry.kind, "scout");
    assert.equal(retry.payload.lane, "contrast");
    assert.equal(retry.payload.pass, 2);
  }
});

test("a first dossier cannot claim the public route already worked for the member", async () => {
  const s = setup();
  const job = { id: "preview", night: date, kind: "scout", payload: { lane: "known", pass: 1, holdForReview: true } };
  s.jobs.push(job);
  await s.run(job);
  const note = "A store has already bought the sample.";
  s.respond = () => ({ outcome: "ready", card: {
    you_would: "Review store openings", uncertain: { access: { state: "backed", note } },
  } });
  const result = await s.run(s.jobs.at(-1));
  assert.equal(result.outcome, "review");
  const access = result.draft.card.uncertain.access;
  assert.equal(access.state, "partly_backed");
  assert.match(access.note, /still need to test/);
  assert.doesNotMatch(access.note, /already bought/);
  assert.equal(s.ideas.length, 0);
});

test("fresh buyer dossiers must rediscover prices for the exact service without inheriting scout claims", async () => {
  const s = setup();
  const job = { id: "fresh", night: date, kind: "scout", payload: { lane: "known", pass: 1, holdForReview: true } };
  s.jobs.push(job);
  await s.run(job);
  const build = s.jobs.at(-1);
  const { lead } = build.payload.candidate;
  for (const key of ["first_evidence", "why_it_pays", "you_get_paid", "unknown", "growth", "advantage", "pitch"]) {
    lead[key] = "The example add-on costs $87.";
  }
  s.respond = () => ({ outcome: "reject", reject_reason: "Only an unrelated fee was documented." });
  const result = await s.run(build);
  const call = s.calls.at(-1);
  assert.equal(result.outcome, "reject");
  assert.equal(result.retry, true);
  assert.equal(s.ideas.length, 0);
  assert.deepEqual(call.knownUrls, []);
  assert.ok(call.user.includes(lead.you_would) && call.user.includes(lead.client_pays_for));
  assert.ok(call.user.includes(lead.first_buyer.source.url));
  assert.ok(!call.user.includes(lead.sources[0].url));
  assert.doesNotMatch(call.user, /\$87/);
  assert.match(call.user, /deliverable, billing unit/);
  assert.equal(call.maxSearches, 8);
});

test("a private review round compares all drafts without showing them or changing an earlier card", async () => {
  const s = setup();
  s.ideas.push({ title: "Earlier idea", cover: { name: "Earlier", image: null }, status: "ready", lane: "known", id: "prior", origin: "engine" });
  s.jobs.push({ kind: "dossier", status: "done", opportunity_id: "prior", payload: {} });
  const starts = lanes.map(lane => ({ id: "p-" + lane, night: date, kind: "scout",
    payload: { lane, pass: 1, holdForReview: true }, status: "queued" }));
  s.jobs.push(...starts);
  for (const job of starts) assert.equal((await s.run(job)).accepted, true);
  assert.match(s.calls[5].user, /Earlier idea/);
  assert.match(s.calls[5].user, /Original known/);
  assert.match(s.calls[5].user, /Original digital/);
  const builds = s.jobs.filter(job => job.kind === "dossier" && job.payload.holdForReview);
  assert.equal(builds.length, 3);
  s.respond = (input, job) => ({ outcome: "ready", title: "Draft " + job.payload.lane,
    card: { you_would: "Task " + job.id, uncertain } });
  for (const build of builds) {
    const expected = candidate(build.payload.lane);
    assert.deepEqual(build.payload.candidate.lead.first_buyer, expected.first_buyer);
    const result = await s.run(build);
    assert.equal(result.outcome, "review");
    assert.equal(result.draft.title, "Draft " + build.payload.lane);
    const call = s.calls.at(-1);
    assert.equal(call.kind, "dossier");
    assert.deepEqual(call.knownUrls, []);
    assert.ok(!call.user.includes(expected.sources[0].url));
    assert.ok(call.user.includes(expected.first_buyer.route));
    assert.ok(call.user.includes(expected.first_buyer.source.url));
    assert.ok(!discoveryBatch().possibilities.some(p => call.user.includes(p.access)));
  }
  assert.equal(s.ideas.length, 1);
  assert.equal((await s.plan()).queued, 0);
  assert.ok((await s.run(starts[0])).skipped);
});

test("a private rejection or technical retry cannot leak into a normal search", async () => {
  const s = setup();
  const job = { id: "a", kind: "scout", night: date, payload: { lane: "known", pass: 1, holdForReview: true } };
  s.jobs.push(job);
  await s.run(job);
  const build = s.jobs.at(-1);
  s.respond = input => input.kind === "dossier" ? { outcome: "reject", reject_reason: "New evidence" } : { leads: [] };
  assert.equal((await s.run(build)).retry, true);
  const retry = s.jobs.at(-1);
  assert.equal(retry.payload.holdForReview, true);
  assert.equal(retry.payload.pass, 2);
  assert.equal((await s.run(retry)).retry, false);
  assert.equal(s.ideas.length, 0);
});

test("a separate pilot has its own duplicate check and never leaks observations or consumes a place", async () => {
  const s = setup();
  s.experiment = { title: "Paint catalog pilot", description: "Match a shade for a local store.",
    response: "Sensitive reply", learned: "Private notes", next_step: "Private ask" };
  await s.plan();
  assert.equal(s.jobs.length, 3);
  s.respond = input => input.kind === "scout_review" ? {
    ...buyerChecks, paying_source: 1, closest: 0, viable: true, respects_limits: true, fits_profile: true,
    fits_lane: true, distinct_from_all: true, reason: "Other businesses differ.", distinct_from_pilot: false,
    comparison: { industry: "unknown", revenue: "unknown", owner_work: "unknown",
      acquisition: "unknown", scalability: "unknown", competitive_advantage: "unknown" },
  } : undefined;
  const result = await s.run(s.jobs[0]);
  assert.match(result.reason, /repeats the separate pilot/);
  assert.equal(result.retry, true);
  assert.equal(s.ideas.length, 0);
  assert.equal(s.calls.length, 2);
  for (const call of [...s.discoveries, ...s.calls, ...s.buyerCalls]) {
    assert.match(call.system, /Paint catalog pilot/);
    assert.match(call.system, /Match a shade/);
    assert.doesNotMatch(JSON.stringify(call), /Sensitive reply|Private notes|Private ask/);
  }
  assert.ok(s.calls[1].tool.input_schema.required.includes("distinct_from_pilot"));
});

test("hypotheses cannot fill a missing buyer, a blank route or a stripped source URL", async () => {
  const s = setup();
  s.onDiscovery = () => {
    const batch = discoveryBatch();
    for (const p of batch.possibilities) p.first_buyer = candidate(p.lane).first_buyer;
    return batch;
  };
  await s.plan();
  s.respond = (input, job) => {
    const lead = candidate(job.payload.lane);
    if (lead.lane === "known") delete lead.first_buyer;
    if (lead.lane === "digital") lead.first_buyer.route = "  ";
    if (lead.lane === "contrast") lead.first_buyer.source.url = "";
    return { leads: [lead] };
  };
  for (const job of s.jobs.slice()) {
    const result = await s.run(job);
    assert.equal(result.accepted, false);
    assert.equal(result.retry, true);
    assert.equal(result.searches, 4);
    assert.equal(s.jobs.at(-1).payload.lane, job.payload.lane);
  }
  assert.equal(s.ideas.length, 0);
  assert.deepEqual(s.calls.map(c => c.kind), ["scout", "scout", "scout"]);
  assert.ok(s.calls.every(c => !c.user.includes("https://example.org/openings/")));
  assert.ok(s.jobs.every(j => j.kind === "scout"));
});

test("a buyer route must survive all three checks, even with evidence of spending", async () => {
  for (const field of Object.keys(buyerChecks)) {
    const s = setup();
    s.buyerChecks[field] = false;
    await s.plan();
    const result = await s.run(s.jobs.find(j => j.payload.lane === "contrast"));
    assert.equal(result.accepted, false);
    assert.equal(result.retry, true);
    assert.deepEqual(s.calls.map(c => c.kind), ["scout", "scout_review"]);
    const review = s.calls.at(-1);
    assert.equal(review.maxSearches, 0);
    assert.ok(review.tool.input_schema.required.includes(field));
    assert.equal(s.ideas.length, 0);
    assert.ok(s.jobs.every(j => j.kind === "scout"));
  }
});

test("after a bad access source the supported alternative keeps its own evidence and route", async () => {
  const s = setup();
  await s.plan();
  const incomplete = candidate("contrast");
  incomplete.title = "No source for the first buyer";
  incomplete.first_buyer.source.url = "";
  const supported = candidate("contrast");
  s.respond = input => input.kind === "scout" ? { leads: [incomplete, supported] } : undefined;
  const result = await s.run(s.jobs.find(j => j.payload.lane === "contrast"));
  assert.equal(result.accepted, true);
  assert.equal(result.searches, 4);
  assert.equal(result.dismissed.length, 1);
  assert.deepEqual(s.calls.map(c => c.kind), ["scout", "scout_review"]);
  const reviewed = JSON.parse(s.calls[1].user.split("\nCandidate: ")[1]);
  assert.equal(reviewed.title, supported.title);
  assert.deepEqual(reviewed.lead.sources, supported.sources);
  assert.deepEqual(reviewed.lead.first_buyer, supported.first_buyer);
  assert.equal(s.ideas.length, 1);
  assert.deepEqual(s.ideas[0].lead.first_buyer, supported.first_buyer);
  assert.equal(s.jobs.at(-1).opportunity_id, s.ideas[0].id);
});

test("a supported alternative gets its own review and shares the original four searches", async () => {
  const s = setup();
  await s.plan();
  s.respond = input => input.kind === "scout" ? { leads: [
    { ...candidate("known"), title: "No evidence", sources: [] },
    candidate("known"), candidate("digital"),
  ] } : undefined;
  const result = await s.run(s.jobs[0]);
  assert.equal(result.accepted, true);
  assert.equal(result.searches, 4);
  assert.equal(result.dismissed.length, 1);
  assert.equal(s.buyerCalls.length, 1);
  assert.doesNotMatch(s.buyerCalls[0].user, /No evidence|Original digital/);
  assert.match(s.buyerCalls[0].user, /"ref":2/);
  assert.equal(s.ideas.length, 1);
  assert.equal(s.ideas[0].title, "Original known");
  assert.equal(s.jobs.filter(j => j.kind === "dossier").length, 1);
  assert.equal(s.calls[0].tool.input_schema.properties.leads.maxItems, 2);
});

test("a fresh review checks each alternative, and a stop between reviews wins", async () => {
  for (const pause of [true, false]) {
    const s = setup();
    await s.plan();
    s.respond = input => {
      if (input.kind === "scout") return { leads: [
        { ...candidate("known"), title: "Earlier attempt" }, candidate("known"),
      ] };
      if (input.user.includes("Earlier attempt")) {
        if (pause) s.settings.engine_paused = true;
        return {};
      }
    };
    const result = await s.run(s.jobs[0]);
    assert.equal(s.calls.length, pause ? 2 : 3);
    assert.equal(s.ideas.length, pause ? 0 : 1);
    assert.equal(!!result.skipped, pause);
    if (!pause) assert.equal(result.accepted, true);
  }
});

test("audit work stays separate through a retry and cannot consume a normal slot", async () => {
  const s = setup();
  const job = { id: "audit", kind: "scout", night: date,
    payload: { lane: "digital", pass: 1, holdForReview: true, auditOnly: true } };
  s.jobs.push(job);
  s.respond = input => input.kind === "scout" ? { leads: [{ ...candidate("digital"), sources: [] }] } : undefined;
  const first = await s.run(job);
  assert.equal(first.retry, true);
  const retry = s.jobs.at(-1);
  assert.equal(retry.payload.auditOnly, true);
  assert.equal(retry.payload.holdForReview, true);
  s.respond = undefined;
  const result = await s.run(retry);
  assert.equal(result.accepted, true);
  assert.equal(s.jobs.at(-1).payload.auditOnly, true);
  assert.ok(result.angles.every(angle => !first.angles.includes(angle)));
  assert.match(s.calls[1].user, /Work in digital/);
  assert.equal((await s.plan()).queued, 3);
  assert.ok((await s.run({ ...job, payload: { ...job.payload, holdForReview: false } })).skipped);
  assert.equal(s.ideas.length, 0);
});

test("a new finalist decision during a paid build prevents publication", async () => {
  const s = setup();
  await s.plan();
  await s.run(s.jobs[0]);
  s.respond = () => {
    s.journey.started_at = s.journey.finalists_at = new Date().toISOString();
    return { outcome: "ready", title: "A draft", card: { you_would: "New work", uncertain } };
  };
  assert.match((await s.run(s.jobs.at(-1))).skipped, /Exploration ended/);
  assert.equal(s.ideas[0].status, "researching");
});

test("a regression run cannot reuse another revision's results or change normal slots", async () => {
  const a = "a".repeat(40), b = "b".repeat(40);
  const { scoutSlot } = loader()("@/lib/engine/round");
  const normal = { lane: "known", pass: 1 };
  assert.deepEqual(scoutSlot({ ...normal, auditRevision: a }), normal);
  const jobs = [normal, { ...normal, holdForReview: true },
    ...[undefined, a, b].map(auditRevision => ({ ...normal, auditOnly: true, holdForReview: true, auditRevision }))]
    .map((payload, id) => ({ id, payload }));
  const chain = { select: () => chain, in: () => chain, eq: () => chain, limit: () => ({data:jobs}) };
  const { listRoundJobs } = loader({ "@/lib/supabase": {
    db: () => ({from: () => chain}), must: r => r.data,
  } })("@/lib/engine/store");
  assert.deepEqual(await listRoundJobs(date), jobs.slice(0,2));
  for (const job of jobs.slice(2)) {
    const slot = scoutSlot(job.payload);
    assert.deepEqual(await listRoundJobs(date, true, slot.auditRevision), [job]);
  }
});

test("a replacement can use two independent pairs of market and buyer checks", async () => {
  const s = setup();
  await s.plan();
  s.onBuyers = () => ({ buyers: [] });
  assert.equal((await s.run(s.jobs[0])).retry, true);
  const retry = s.jobs.at(-1);
  const result = await s.run(retry);
  const market = s.calls.filter(c => c.jobId === retry.id);
  const buyers = s.buyerCalls.filter(c => c.jobId === retry.id);
  assert.deepEqual(market.map(c => c.maxSearches), [1, 1]);
  assert.deepEqual(buyers.map(c => c.maxSearches), [1, 1]);
  assert.equal(result.searches, 4);
  assert.equal(result.buyer_searches, 2);
  assert.equal(Math.round(result.cost_usd * 100), 40);
  assert.equal(result.accepted, false);
  assert.equal(result.retry, false);
  assert.equal(s.ideas.length, 0);
});

test("a replacement reserves half its queries for a different task after a repeated or empty lead", async () => {
  for (const first of ["repeated", "empty", "good", "paused"]) {
    const s = setup();
    await s.plan();
    const job = s.jobs.find(j => j.payload.lane === "digital");
    s.respond = () => ({ leads: [] });
    assert.equal((await s.run(job)).retry, true);
    const retry = s.jobs.at(-1);
    let n = 0;
    s.respond = input => {
      if (input.kind !== "scout" || n++ !== 0) return;
      if (first === "paused") s.settings.engine_paused = true;
      if (first === "repeated") return { leads: [{ ...candidate("digital"), title: "Repeated role", sources: [] }] };
      if (first !== "good") return { leads: [] };
    };
    const result = await s.run(retry);
    const calls = s.calls.filter(c => c.kind === "scout" && c.jobId === retry.id);
    const one = first === "good" || first === "paused";
    assert.deepEqual(calls.map(c => c.maxSearches), one ? [1] : [1, 2]);
    assert.deepEqual(s.buyerCalls.map(c => c.maxSearches), first === "paused" ? [] : [1]);
    assert.equal(result.searches, first === "paused" ? 1 : one ? 2 : 4);
    const titles = discoveryBatch().possibilities.filter(p => p.lane === "digital").map(p => p.title);
    const original = s.calls.find(c => c.kind === "scout" && c.jobId === job.id);
    const groups = [original, ...calls].map(c => titles.filter(t => c.user.includes(t)));
    assert.ok(groups.every(group => group.length > 0));
    assert.equal(new Set(groups.flat()).size, groups.flat().length);
    assert.ok(calls.every(c => c.user.includes("ONE possibility") && c.user.includes("unrelated market")));
    if (!one) {
      if (first === "repeated") assert.match(calls[1].user, /Repeated role/);
    }
    assert.equal(s.ideas.length, first === "paused" ? 0 : 1);
    assert.equal(s.jobs.filter(j => j.kind === "dossier").length, s.ideas.length);
  }
});

test("an empty discovery reuses rotating search tasks without buying another batch", async () => {
  const s = setup();
  await s.plan();
  s.onDiscovery = () => ({ possibilities: [] });
  s.respond = () => ({ leads: [] });
  assert.equal((await s.run(s.jobs[0])).retry, true);
  const retry = s.jobs.at(-1);
  const result = await s.run(retry);
  const calls = s.calls.filter(c => c.jobId === retry.id);
  assert.deepEqual(calls.map(c => c.maxSearches), [1, 2]);
  assert.equal(s.buyerCalls.length, 0);
  assert.ok(calls[0].user.includes(result.angles[0]));
  assert.ok(calls[1].user.includes(result.angles[1]));
  await s.run(s.jobs[1]);
  assert.equal(s.discoveries.length, 1);
  assert.equal(s.ideas.length, 0);
});

test("a full cycle changes search tasks across days, lanes and replacement searches", () => {
  const { anglesFor } = loader()("@/lib/engine/prompts");
  const days = Array.from({ length: 13 }, (_, i) => "2026-01-" + String(i + 1).padStart(2, "0"));
  for (const day of days) {
    assert.equal(new Set(lanes.flatMap(l => [1, 2].flatMap(p => anglesFor(l, day, p)))).size, 12);
  }
  for (const lane of lanes) assert.equal(new Set(days.map(d => anglesFor(lane, d, 1)[0])).size, 13);
});

test("a blank search can discover a real offer outside the plan and still needs buyer and review", async () => {
  for (const outcome of ["good", "no buyer", "rejected"]) {
    const s = setup();
    s.recent = ["An older unverified plan"];
    await s.plan();
    s.respond = input => {
      if (input.kind === "scout" && !input.user.includes("Start from a real offer")) return { leads: [] };
      if (input.kind === "scout_review" && outcome === "rejected") return {};
    };
    if (outcome === "no buyer") s.onBuyers = () => ({ buyers: [] });
    const result = await s.run(s.jobs[0]);
    assert.match(s.discoveries[0].user, /An older unverified plan/);
    assert.ok(s.calls.every(c => !c.user.includes("An older unverified plan")));
    assert.deepEqual(result.market_checks.map(c => [c.marketFirst, c.searches, c.supported]),
      [[false, 2, 0], [true, 1, 1]]);
    assert.equal(s.buyerCalls.length, 1);
    assert.equal(s.buyerCalls[0].maxSearches, 1);
    assert.equal(result.searches, 4);
    const reviews = s.calls.filter(c => c.kind === "scout_review");
    assert.equal(reviews.length, outcome === "no buyer" ? 0 : 1);
    if (reviews.length) assert.doesNotMatch(reviews[0].user, /assigned_choices/);
    assert.equal(result.accepted, outcome === "good");
    assert.equal(s.ideas.length, outcome === "good" ? 1 : 0);
    assert.equal(s.jobs.filter(j => j.kind === "dossier").length, s.ideas.length);
  }
});

test("the spare query cannot start if a blank search reaches a stop condition", async () => {
  for (const stop of [s => { s.spend = 10; }, s => { s.settings.engine_paused = true; },
    s => { s.journey.started_at = s.journey.finalists_at = new Date().toISOString(); }]) {
    const s = setup();
    await s.plan();
    s.respond = () => { stop(s); return { leads: [] }; };
    const result = await s.run(s.jobs[0]);
    assert.equal(result.searches, 2);
    assert.equal(s.calls.length, 1);
    assert.equal(s.buyerCalls.length, 0);
    assert.equal(s.jobs.length, 3);
    assert.equal(s.ideas.length, 0);
  }
});

test("refilling an empty queue starts with real offers and preserves the buyer and comparison checks", async () => {
  for (const waiting of [false, true]) {
    const s = setup();
    s.ideas.push({ id: "saved", status: "ready", kept: true, kept_at: date, origin: "engine",
      title: "Prior role", lane: "known", work: "Design packaging" });
    if (waiting) s.ideas.push({ id: "waiting", status: "ready", kept: false, origin: "engine",
      title: "To review", lane: "digital", work: "Grade samples" });
    await s.plan();
    const result = await s.run(s.jobs.find(j => j.payload.lane === "contrast"));
    assert.equal(result.market_checks[0].marketFirst, !waiting);
    assert.equal(result.searches, 4);
    assert.equal(result.buyer_searches, 2);
    assert.equal(result.discovery.assigned.length, 4);
    assert.equal(s.calls[0].user.includes("Start from a real offer"), !waiting);
    assert.equal(s.calls[1].user.includes("assigned_choices"), waiting);
    assert.match(s.calls[1].user, /Prior role/);
    assert.equal(result.accepted, true);
    assert.equal(s.jobs.filter(j => j.kind === "dossier").length, 1);
  }
});

test("the worker uses leftover searches once after six misses without planning again", async () => {
  for (const outcome of ["supported", "empty", "no buyer", "rejected"]) {
    const s = setup();
    await s.plan();
    s.respond = (input, job) => {
      if (input.kind === "scout" && (job.payload.pass !== 3 || outcome === "empty")) return { leads: [] };
      if (input.kind === "scout_review" && outcome === "rejected") return {};
    };
    if (outcome === "no buyer") s.onBuyers = () => ({ buyers: [] });
    const summary = await s.work();
    assert.equal(summary.ran.length, 7);
    assert.ok(summary.ran.every(j => j.ok));
    const scouts = s.jobs.filter(j => j.kind === "scout");
    const final = scouts.at(-1);
    assert.equal(final.payload.pass, 3);
    assert.ok(scouts.reduce((n,j) => n + j.result.searches, 0) <= 24);
    assert.equal(s.discoveries.length, 1);
    const previous = new Set(scouts.slice(0, 6).flatMap(j => j.result.angles));
    assert.ok(final.result.angles.every(angle => !previous.has(angle)));
    assert.match(s.calls.find(c => c.jobId === final.id).user, /funded request/);
    assert.equal(s.buyerCalls.length, outcome === "empty" ? 0 : 1);
    assert.equal(final.result.accepted, outcome === "supported");
    assert.equal(s.jobs.filter(j => j.kind === "dossier").length, Number(outcome === "supported"));
    assert.ok(s.ideas.every(o => o.status === "researching"));
    assert.equal(await s.retry(final), false);
    assert.equal((await s.work()).ran.length, 0);
    assert.equal((await s.plan()).queued, 0);
  }
});

function completeRound(s) {
  for (const lane of lanes) for (const pass of [1, 2]) {
    s.jobs.push({ id: lane + pass, night: date, kind: "scout", status: "done", attempts: 1,
      payload: { lane, pass }, result: { accepted: false, searches: 3 } });
  }
  return s.jobs.at(-1);
}

test("a rejected replacement dossier can trigger one final search, even with simultaneous checks", async () => {
  const s = setup();
  const last = completeRound(s);
  last.result = { accepted: true, opportunity_id: "x", searches: 4 };
  assert.equal(await s.recover(last), false);
  const dossier = { id: "build", kind: "dossier", night: date, payload: last.payload, opportunity_id: "x",
    status: "done", result: { outcome: "reject" } };
  s.jobs.push(dossier);
  const races = await Promise.all([s.recover(dossier), s.recover(dossier)]);
  assert.equal(races.filter(Boolean).length, 1);
  const final = s.jobs.at(-1);
  assert.equal(final.payload.pass, 3);
  assert.equal(await s.recover(dossier), false);
  dossier.result.outcome = "ready";
  final.attempts = 1;
  assert.ok((await s.run(final)).skipped);
  assert.equal(s.calls.length, 0);
});

test("a final search cannot bypass a stop, use private work, or assume missing or spent allowance", async () => {
  for (const stop of [
    s => { s.settings.engine_paused = true; }, s => { s.spend = 10; },
    s => { s.settings.dossiers_per_night = 0; }, s => { s.journey.started_at = s.journey.done_at = date; },
    s => { s.journey.started_at = s.journey.finalists_at = date; },
    s => { s.ideas.push(...Array.from({ length: 8 }, () => ({ status: "ready", kept: false }))); },
    s => { s.jobs[0].payload.holdForReview = true; }, s => { s.jobs[0].payload.auditOnly = true; },
    s => { s.jobs[0].status = "running"; }, s => { s.jobs[0].status = "failed"; },
    s => { s.jobs[0].attempts = 2; }, s => { s.jobs[0].result = { skipped: "paused" }; },
    s => { s.jobs[0].result.searches = null; }, s => { s.jobs[0].result.accepted = true; },
    s => { s.jobs.slice(0, 3).forEach(j => { j.result.searches = 4; }); },
    s => { s.jobs.push({ kind: "dossier", night: date, payload: { lane: "known" }, status: "queued" }); },
    s => { s.jobs.push({ kind: "dossier", night: date, payload: { lane: "known" }, status: "done",
      result: { outcome: "ready" } }); },
    s => { s.jobs.at(-1).night = "2025-12-31"; },
  ]) {
    const s = setup();
    const last = completeRound(s);
    stop(s);
    assert.equal(await s.recover(last), false, stop.toString());
    assert.equal(s.jobs.filter(j => j.payload.pass === 3).length, 0);
  }
});
