/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const { ProfileSchema, JourneySchema, PortraitSchema } = loader()("@/lib/types");
const date = "2026-01-01";
const lanes = ["known", "digital", "contrast"];
const { nextLanes } = loader()("@/lib/engine/round");

function candidate(lane) {
  return {
    lane, title: "Original " + lane, industry: "Industry " + lane, mechanism: "Subscription",
    pitch: "A specific solution.", you_would: "Work in " + lane,
    partner_would: "A distributor sells to stores.", client_pays_for: "A catalog",
    you_get_paid: "Once a month", why_it_pays: "Lower admin costs",
    first_evidence: "Posted subscription rates.", unknown: "Margins",
    acquisition: "Distributor", growth: "Reuse", advantage: "Customer history",
    sources: [{ title: "Rates", url: "https://example.org/prices" }],
  };
}

function setup() {
  const settings = { dossiers_per_night: 3, blocked_domains: [], never_propose: [] };
  const journey = JourneySchema.parse({});
  const ideas = [], jobs = [], calls = [];
  const state = { settings, journey, ideas, jobs, calls, spend: 0 };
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
      listOpportunityBriefs: () => ideas.slice(), listScoutMisses: () => jobs.flatMap(j => j.result?.dismissed ?? []),
      listRoundJobs: (_night, audit = false) => jobs.filter(j => !!j.payload.auditOnly === audit),
      listActiveJobs: () => jobs.filter(j => ["queued","running"].includes(j.status)),
    },
    "@/lib/engine/anthropic": {
      urlsIn: () => [],
      runSession: async input => {
        calls.push(input);
        const job = jobs.find(j => j.id === input.jobId);
        const output = state.respond?.(input, job) ?? defaults(input, job);
        return { output, searches: input.maxSearches, cost_usd: 0.1 };
      },
    },
  });
  function defaults(input, job) {
    if (input.kind === "scout") return { leads: [candidate(job.payload.lane)] };
    if (input.kind === "scout_review") {
      const ref = JSON.parse(input.user.split("History: ").at(-1).split("\nCandidate: ")[0]).length;
      const different = ref ? "different" : "unknown";
      return { paying_source: 1, closest: ref, viable: true, respects_limits: true, fits_profile: true,
        fits_lane: true, distinct_from_all: true, reason: "Distinct work.",
        comparison: { industry: different, revenue: different, owner_work: different,
          acquisition: different, scalability: different, competitive_advantage: different } };
    }
    throw Error("Unexpected session: " + input.kind);
  }
  state.plan = () => load("@/lib/engine/index").startResearch("nightly");
  state.run = async job => {
    job.status = "running";
    const result = await load("@/lib/engine/jobs").runJob(job, 540000);
    Object.assign(job, { status: "done", result });
    return result;
  };
  return state;
}

test("simultaneous plans buy one search per lane and compare each lead to its predecessors", async () => {
  const s = setup();
  await Promise.all([s.plan(), s.plan()]);
  assert.deepEqual(s.jobs.map(j => j.payload.lane), lanes);
  for (const job of s.jobs.slice()) {
    const result = await s.run(job);
    assert.equal(result.accepted, true);
    assert.equal(result.dossiers_queued, 1);
  }
  assert.deepEqual(s.calls.map(c => c.kind), lanes.flatMap(() => ["scout","scout_review"]));
  assert.equal(s.calls[0].maxSearches, 4);
  assert.equal(s.calls[1].maxSearches, 0);
  for (const [i, lane] of lanes.entries()) {
    assert.ok(s.calls[i * 2].user.includes('only lane "' + lane + '"'));
    assert.ok(s.calls[i * 2 + 1].user.includes("Original " + lane));
  }
  assert.match(s.calls[5].user, /Original known/);
  assert.match(s.calls[5].user, /Original digital/);
  assert.equal((await s.plan()).queued, 0);
  assert.equal(s.jobs.length, 6);
  assert.equal(s.ideas.length, 3);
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

test("cap and stage changes stop paid work even between generation and review", async () => {
  for (const stop of [s => { s.spend = 10; }, s => { s.settings.engine_paused = true; },
    s => { s.journey.started_at = new Date().toISOString(); s.journey.finalists_at = s.journey.started_at; }]) {
    const s = setup();
    await s.plan();
    s.respond = () => { stop(s); };
    assert.ok((await s.run(s.jobs[0])).skipped);
    assert.ok((await s.run(s.jobs[1])).skipped);
    assert.equal(s.calls.length, 1);
    assert.equal(s.ideas.length, 0);
  }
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
  assert.deepEqual(s.calls.map(c => c.kind), ["scout_review"]);
  assert.match(s.calls[0].user, /draft predates/);
  assert.equal(s.ideas.length, 1);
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
    ? { outcome: "ready", card: { you_would: "Work in known!" } } : undefined;
  const result = await s.run(s.jobs.at(-1));
  assert.equal(result.outcome, "reject");
  assert.match(result.reason, /weekly role/);
  assert.equal(s.ideas[1].status, "rejected");
  assert.equal(result.retry, true);
  assert.equal(s.jobs.at(-1).payload.lane, "digital");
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
    card: { you_would: "Task " + job.id } });
  for (const build of builds) {
    const result = await s.run(build);
    assert.equal(result.outcome, "review");
    assert.equal(result.draft.title, "Draft " + build.payload.lane);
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
  s.respond = () => ({ outcome: "reject", reject_reason: "New evidence" });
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
    paying_source: 1, closest: 0, viable: true, respects_limits: true, fits_profile: true,
    fits_lane: true, distinct_from_all: true, reason: "Other businesses differ.", distinct_from_pilot: false,
    comparison: { industry: "unknown", revenue: "unknown", owner_work: "unknown",
      acquisition: "unknown", scalability: "unknown", competitive_advantage: "unknown" },
  } : undefined;
  const result = await s.run(s.jobs[0]);
  assert.match(result.reason, /repeats the separate pilot/);
  assert.equal(result.retry, true);
  assert.equal(s.ideas.length, 0);
  assert.equal(s.calls.length, 2);
  for (const call of s.calls) {
    assert.match(call.system, /Paint catalog pilot/);
    assert.match(call.system, /Match a shade/);
    assert.doesNotMatch(JSON.stringify(call), /Sensitive reply|Private notes|Private ask/);
  }
  assert.ok(s.calls[1].tool.input_schema.required.includes("distinct_from_pilot"));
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
    return { outcome: "ready", title: "A draft", card: { you_would: "New work" } };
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
    assert.deepEqual(calls.map(c => c.maxSearches), one ? [2] : [2, 2]);
    assert.equal(result.searches, one ? 2 : 4);
    assert.ok(calls[0].user.includes(result.angles[0]));
    assert.ok(calls.every(c => c.user.includes("ONE possibility") && c.user.includes("unrelated market")));
    if (!one) {
      assert.ok(calls[1].user.includes(result.angles[1]));
      if (first === "repeated") assert.match(calls[1].user, /Repeated role/);
    }
    assert.equal(s.ideas.length, first === "paused" ? 0 : 1);
    assert.equal(s.jobs.filter(j => j.kind === "dossier").length, s.ideas.length);
  }
});

test("a full cycle changes search tasks across days, lanes and replacement searches", () => {
  const { anglesFor } = loader()("@/lib/engine/prompts");
  const days = Array.from({ length: 13 }, (_, i) => "2026-01-" + String(i + 1).padStart(2, "0"));
  for (const day of days) {
    assert.equal(new Set(lanes.flatMap(l => [1, 2].flatMap(p => anglesFor(l, day, p)))).size, 12);
  }
  for (const lane of lanes) assert.equal(new Set(days.map(d => anglesFor(lane, d, 1)[0])).size, 13);
});
