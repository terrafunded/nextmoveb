/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");

// Apply every PostgREST filter at write time, as a single conditional update.
function questions(row) {
  return {
    from(table) {
      assert.equal(table, "nm_questions");
      return this;
    },
    update(patch) {
      const filters = {};
      return {
        eq(key, value) { filters[key] = value; return this; },
        select() { return this; },
        then(resolve) {
          const matches = Object.keys(filters).every((key) => row[key] === filters[key]);
          if (matches) Object.assign(row, patch);
          resolve({ data: matches ? [{ id: row.id }] : [] });
        },
      };
    },
  };
}

const job = { id: "job", kind: "question", question_id: "question", night: "2026-01-01" };
function setup() {
  const row = { id: job.question_id, opportunity_id: "idea", route: "web",
    status: "open", web_attempts: 0, nights_without_news: 0 };
  const events = [];
  const provider = {};
  const journey = { done_at: null };
  const load = loader({
    "@/lib/supabase": { db: () => questions(row), must: (result) => result.data },
    "@/lib/config": { config: { monthlyCapUsd: 100 } },
    "@/lib/engine/anthropic": provider,
    "@/lib/engine/images": {},
    "@/lib/engine/context": { engineContext: () => ({}) },
    "@/lib/engine/prompts": { systemPrompt: () => "", questionPrompt: () => "" },
    "@/lib/engine/store": { workerIsBusy: () => false, countDueJobs: () => 1 },
    "@/lib/engine/kick": { kickWorker: () => events.push("kick") },
    "@/lib/engine/queue": {
      enqueueDossierRefresh: () => events.push("refresh"),
      enqueueContactKit: () => events.push("contact"),
    },
    "@/lib/email/notify": {},
  });
  const db = load("@/lib/db");
  Object.assign(db, {
    getQuestion: () => ({ ...row }),
    getOpportunity: () => ({ id: row.opportunity_id, status: "working" }),
    getJourney: () => ({ ...journey }),
    getSettings: () => ({}),
    getProfile: () => ({ profile: {} }),
    addEvent: (event) => events.push(event.kind),
    releaseStuckJobs: () => {},
  });
  const run = () => load("@/lib/engine/jobs").runJob(job, 10000);
  const answer = () => db.answerQuestionAsMember(row.id, "Interview");
  return { load, row, events, provider, journey, run, answer };
}

const result = { found: true, answer: "Web", sources: [{ url: "https://example.org" }] };

for (const [label, found, nights] of [["answer", true, 0], ["retry", false, 0], ["reroute", false, 1]]) {
  test("member answer during search prevents stale " + label, async () => {
    const { row, events, provider, run, answer } = setup();
    row.nights_without_news = nights;
    provider.runSession = async () => {
      await answer();
      return { output: { ...result, found } };
    };
    assert.ok((await run()).skipped);
    assert.equal(row.answer, "Interview");
    assert.equal(row.answered_by, "member");
    assert.equal(row.web_attempts, 0);
    assert.equal(row.route, "web");
    assert.deepEqual(events, []);
  });
}

test("member answering after a valid web result replaces the answer and its sources", async () => {
  const { row, events, provider, run, answer } = setup();
  provider.runSession = () => ({ output: result });
  assert.equal((await run()).found, true);
  assert.equal(row.answer_sources.length, 1);
  assert.deepEqual(events, ["question_answered", "refresh"]);
  await answer();
  assert.equal(row.answer, "Interview");
  assert.equal(row.answered_by, "member");
  assert.deepEqual(row.answer_sources, []);
});

test("closed journeys stop planning, claiming and running work until undone", async () => {
  const { load, journey, run, events, provider } = setup();
  journey.done_at = "2026-01-01T00:00:00Z";
  const engine = load("@/lib/engine/index");
  for (const reason of ["nightly", "manual"]) {
    assert.equal((await engine.startResearch(reason)).queued, 0);
  }
  const worker = await load("@/lib/engine/worker").runWorker();
  assert.equal(worker.due_left, 1);
  assert.deepEqual(worker.ran, []);
  assert.equal(worker.kicked, false);
  assert.ok((await run()).skipped);
  assert.deepEqual(events, []);
  journey.done_at = null;
  provider.runSession = () => ({ output: result });
  assert.equal((await run()).found, true);
});
