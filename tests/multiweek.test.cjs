/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const load = loader();
const { LANES, JourneySchema } = load("@/lib/types");
const clock = load("@/lib/journey");
const { orderForReacting } = load("@/lib/reacting-order");
const { nextLanes, roundPlaces } = load("@/lib/engine/round");
const date = day => new Date(Date.UTC(2026, 0, day, 9));
const night = day => date(day).toISOString().slice(0, 10);
const counts = items => LANES.map(lane => items.filter(item => item.lane === lane).length);

// Simulate the queue, not the quality of a model. Script the findings, including
// empty searches, duplicate roles and rejected dossiers. Keep the real planner,
// queue keys, retry handling, repetition check, journey and ordering functions.
async function simulate({ limit = 3, pace = 1, unavailable = [], failures = false,
  started = true, extend = false, days = 35 } = {}) {
  const ideas = [], jobs = [], reactions = [], seen = [], lanes = new Map();
  const journey = JourneySchema.parse({ started_at: started ? date(1).toISOString() : null });
  const waiting = () => ideas.filter(o => o.status === "ready" && !o.kept_at);
  const forNight = n => jobs.filter(j => j.night === n);
  const add = job => jobs.push({ id: String(jobs.length), ...job, status: "queued" });
  let day = 1;
  const use = loader({
    "@/lib/journey": { ...clock, viewJourney: value => clock.viewJourney(value, date(day)) },
    "@/lib/config": { config: { anthropicKey: "fixture", monthlyCapUsd: 10 }, imagesEnabled: () => false },
    "@/lib/supabase": {
      must: v => v.data,
      db: () => ({ from: table => ({ upsert(job, options) {
        assert.equal(table, "nm_jobs");
        assert.equal(options.ignoreDuplicates, true);
        const fresh = !jobs.some(j => j.id === job.id);
        if (fresh) add(job);
        return { select: () => ({ data: fresh ? [{ id: job.id }] : [] }) };
      } }) }),
    },
    "@/lib/db": {
      getJourney: () => journey, getSettings: () => ({ dossiers_per_night: limit }),
      getProfile: () => ({ completed_at: night(1) }), monthCostUsd: () => 0,
      getPortrait: () => ({ reactions: reactions.length }), countReactions: () => reactions.length,
      listOpportunities: statuses => ideas.filter(o => statuses.includes(o.status)),
      listOpenQuestions: () => [], enqueueJob: add,
    },
    "@/lib/engine/kick": { kickWorker: () => {} },
    "@/lib/engine/anthropic": {},
    "@/lib/engine/store": {
      nightOf: () => night(day), failedDossierBuilds: () => new Map(),
      listActiveJobs: () => jobs.filter(j => j.status !== "done"),
      listOpportunityBriefs: () => ideas.slice(), listRoundJobs: forNight,
    },
  });
  const { startResearch } = use("@/lib/engine/index");
  const { enqueueDossierBuild } = use("@/lib/engine/queue");
  const { retryLane } = use("@/lib/engine/scout");
  const { repeatsWork } = use("@/lib/engine/review");
  async function research(job) {
    const { lane, pass } = job.payload;
    if (job.kind === "scout") {
      const title = [lane, day, pass].join(" ");
      const repeat = failures && day % 7 === 0 && lane === "digital" && pass === 1;
      const work = repeat ? ideas[0].work.toUpperCase() + "!" : "Task " + title;
      if (unavailable.includes(lane) || repeatsWork(title, work, ideas)) {
        const retry = await retryLane(job, "Empty or duplicate");
        return { accepted: false, retry };
      }
      const id = String(ideas.length);
      ideas.push({ id, title, work, day, lane, lead: { lane }, status: "researching", origin: "engine" });
      lanes.set(id, lane);
      await enqueueDossierBuild(id, { night: job.night, slot: job.payload });
      return { accepted: true };
    }
    assert.equal(job.kind, "dossier");
    const idea = ideas.find(o => o.id === job.opportunity_id);
    if (failures && day % 7 === 0 && lane === "contrast" && pass === 1) {
      idea.status = "rejected";
      return { outcome: "reject", retry: await retryLane(job, "No buyer") };
    }
    Object.assign(idea, { status: "ready", ready_at: date(day).toISOString(), cover: { name: idea.title } });
    return { outcome: "ready" };
  }
  for (; day <= days; day++) {
    if (extend && day === 31) journey.explore_days = 40;
    await Promise.all([startResearch("nightly"), startResearch("manual")]);
    const planned = forNight(night(day));
    assert.equal(new Set(planned.map(j => j.payload.lane)).size, planned.length);
    assert.ok(planned.length <= limit);
    for (const job of jobs) {
      if (job.status === "done") continue;
      job.status = "running";
      job.result = await research(job);
      job.status = "done";
    }
    const round = roundPlaces(forNight(night(day)), ideas, limit);
    assert.equal(round.building, 0);
    assert.equal(round.filled.size + round.left, limit);
    assert.ok(waiting().length <= (started ? clock.WAITING_PILE : clock.WAITING_PILE_BEFORE_START));
    for (let i = 0; i < pace && waiting().length; i++) {
      const [card] = orderForReacting(waiting(), reactions, lanes);
      assert.ok(!seen.includes(card));
      seen.push(card);
      const kind = seen.length % 2 ? "keep" : "pass";
      if (kind === "keep") card.kept_at = date(day).toISOString();
      else card.status = "set_aside";
      reactions.unshift({ kind, opportunity_id: card.id });
    }
  }
  return { ideas, seen, jobs, pending: waiting() };
}

test("30 days at one reaction a day rotate lanes and do not bury the first cards", async () => {
  const { seen, pending } = await simulate({ days: 30 });
  assert.deepEqual(counts(seen), [10, 10, 10]);
  assert.equal(pending.length, 4);
  assert.ok(pending.every(card => card.day > 15));
  assert.equal(seen.slice(0, 15).filter(card => card.day <= 2).length, 6);
});

test("four weeks of repeats and rejections replace only the failed lanes", async () => {
  const { seen, jobs, pending } = await simulate({ days: 28, pace: 3, failures: true });
  assert.deepEqual(counts(seen), [28, 28, 28]);
  assert.equal(new Set(seen.map(card => card.work.toLowerCase().replace(/!$/, ""))).size, 84);
  assert.equal(pending.length, 0);
  const retries = jobs.filter(j => j.kind === "scout" && j.payload.pass === 2);
  assert.deepEqual(counts(retries.map(j => j.payload)), [0, 4, 4]);
  assert.equal(jobs.filter(j => j.result.outcome === "reject").length, 4);
});

test("a one-place limit rotates despite an empty lane and stops after day 30", async () => {
  const { seen, jobs } = await simulate({ limit: 1, unavailable: ["known"] });
  assert.deepEqual(counts(seen), [0, 10, 10]);
  assert.ok(jobs.every(j => j.night <= night(30)));
  assert.equal(jobs.filter(j => j.payload.lane === "known" && j.payload.pass === 1).length, 10);
  const { anglesFor } = load("@/lib/engine/prompts");
  for (const lane of LANES) {
    const firstAttempts = jobs.filter(j => j.kind === "scout" && j.payload.lane === lane && j.payload.pass === 1);
    const angles = firstAttempts.flatMap(j => anglesFor(lane, j.night, 1));
    assert.equal(new Set(angles).size, 13);
  }
});

test("pre-start backlog stops research, an explicit extension permits ten additional nights", async () => {
  const idle = await simulate({ started: false, pace: 0 });
  assert.equal(idle.pending.length, 8);
  assert.ok(idle.jobs.every(j => j.night <= night(3)));
  const active = await simulate({ extend: true, days: 45, limit: 2, pace: 2 });
  assert.equal(active.seen.length, 80);
  assert.ok(active.jobs.every(j => j.night <= night(40)));
  const mix = counts(active.seen);
  assert.ok(Math.max(...mix) - Math.min(...mix) <= 1);
});

test("one place left after a filled lane rotates over the other two", () => {
  const jobs = [{ kind: "dossier", payload: { lane: "known" }, status: "done" }];
  const ideas = [{ lane: "contrast", origin: "engine", status: "set_aside" }];
  const picks = Array.from({ length: 28 }, (_, i) => nextLanes(jobs, ideas, 2, 5, night(i + 1))[0]);
  assert.deepEqual(counts(picks.map(lane => ({ lane }))), [0, 14, 14]);
});

test("new cards lead on the same day, week-old cards catch up and legacy cards remain reachable", () => {
  const card = (id, time, lane = "known") => ({ id, ready_at: time, lead: { lane } });
  const current = card("current", date(9).toISOString());
  const earlier = card("earlier", night(9));
  const old = card("old", date(2).toISOString());
  const legacy = card("legacy", night(9), "retired");
  assert.deepEqual(orderForReacting([earlier, current], [], new Map()), [current, earlier]);
  assert.deepEqual(orderForReacting([earlier, current, old, legacy], [], new Map()), [old, legacy, current, earlier]);
});
