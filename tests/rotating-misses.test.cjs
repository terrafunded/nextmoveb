/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("@supabase/supabase-js");
const { loader } = require("./load.cjs");

// Exercise the real PostgREST query builder, keeping HTTP local.
async function read(plans, scope = {}) {
  let params;
  const client = createClient("https://example.org", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url) => {
      const request = new URL(url);
      assert.equal(request.pathname, "/rest/v1/nm_jobs");
      params = request.searchParams;
      return Response.json(plans);
    } },
  });
  const { must } = loader()("@/lib/supabase");
  const { listRecentDiscoveryTitles } = loader({
    "@/lib/supabase": { db: () => client, must },
  })("@/lib/engine/store");
  const titles = await listRecentDiscoveryTitles("2026-01-02", { lane: "known", pass: 1, ...scope });
  return { params, titles };
}

function option(title, lane = "known") {
  return { lane, title, buyer: "Bakeries", work: "Plan bread production", revenue: "Subscription",
    industry: "Food", access: "Trade group", scale: "Train planners", query: "Bread planning prices" };
}

test("rotation reads only prior UTC plans, never the current night or reaction data", async () => {
  const { params, titles } = await read([]);
  assert.deepEqual(titles, []);
  assert.equal(params.get("select"), "possibilities:payload->discovery->possibilities");
  assert.equal(params.get("kind"), "eq.scout");
  assert.equal(params.get("status"), "eq.done");
  assert.deepEqual(params.getAll("night"), ["gte.2025-12-30", "lt.2026-01-02"]);
  assert.equal(params.get("payload->discovery->>version"), "eq.1");
  assert.equal(params.get("payload->discovery->>status"), "in.(ready,partial)");
  assert.equal(params.get("order"), "night.desc");
  assert.equal(params.get("limit"), "3");
});

test("production, preview, unversioned audits and pinned audits do not share plans", async () => {
  const revision = "b".repeat(40);
  for (const [scope, expected] of [
    [{}, ["is.null", "is.null", "is.null"]],
    [{ holdForReview: true }, ["eq.true", "is.null", "is.null"]],
    [{ holdForReview: true, auditOnly: true }, ["eq.true", "eq.true", "is.null"]],
    [{ holdForReview: true, auditOnly: true, auditRevision: revision }, ["eq.true", "eq.true", "eq." + revision]],
  ]) {
    const { params } = await read([], scope);
    assert.deepEqual(["holdForReview", "auditOnly", "auditRevision"].map(key => params.get("payload->>" + key)),
      expected);
  }
});

test("only distinct, validated titles survive, even without a dismissed lead", async () => {
  const { titles } = await read([
    { possibilities: [option("Plan   bread orders"), option("Audit newsprint", "contrast"),
      { title: "Not a possibility" }, option("Visit https://example.org"), option("Mail a@example.org")] },
    { possibilities: null },
    { possibilities: [option("Plan bread orders!", "digital"), option("Assess irrigation")] },
  ]);
  assert.deepEqual(titles, ["Plan bread orders", "Audit newsprint", "Assess irrigation"]);
});

test("the planner receives at most eight short titles per lane per prior plan", async () => {
  const { titles } = await read(Array.from({ length: 3 }, (_, day) => ({
    possibilities: ["known", "digital", "contrast"].flatMap(lane => [
      option("A".repeat(121), lane),
      ...Array.from({ length: 10 }, (_, i) => option("Service " + day + lane + i, lane)),
    ]),
  })));
  assert.equal(titles.length, 72);
  assert.ok(titles.every(title => title.length <= 120));
});
