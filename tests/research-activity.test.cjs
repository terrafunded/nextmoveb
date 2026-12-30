/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("@supabase/supabase-js");
const { loader } = require("./load.cjs");

const { lastRuns } = loader({ "@/lib/engine": {} })("@/app/(app)/engine/data");
const night = "2026-01-03";
const calls = [{ night, kind: "dossier", ok: true, searches: 5, cost_usd: 0.5 },
  { night, kind: "scout", ok: true, searches: 3, cost_usd: 0.25 }];

test("successful sessions are separate from regular new cards and a missing count is unknown", () => {
  const failed = { night, opportunity_id: "first", outcome: "reject" };
  const ready = { night, opportunity_id: "second", outcome: "ready" };
  const waiting = { night, opportunity_id: "third", outcome: null };
  assert.deepEqual(lastRuns(calls, [failed, waiting]), [
    { night, searches: 8, cost: 0.75, leads: 2, published: 0 },
  ]);
  assert.deepEqual(lastRuns(calls, [failed, waiting, ready, ready, { ...ready, night: "2026-01-02" }]), [
    { night, searches: 8, cost: 0.75, leads: 3, published: 1 },
  ]);
  assert.deepEqual(lastRuns(calls, null), [{ night, searches: 8, cost: 0.75, leads: null, published: null }]);
});

test("first build counts omit private rounds, member ideas and refreshes", async () => {
  const stub = createClient("https://example.org", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url) => {
      const { pathname, searchParams: q } = new URL(url);
      assert.equal(pathname, "/rest/v1/nm_jobs");
      assert.equal(q.get("kind"), "eq.dossier");
      assert.equal(q.get("night"), "gte." + night);
      assert.equal(q.get("opportunity_id"), "not.is.null");
      assert.equal(q.get("select"), "night,opportunity_id,outcome:result->>outcome");
      for (const flag of ["holdForReview", "auditOnly", "own", "refresh"]) {
        assert.equal(q.get("payload->>" + flag), "is.null");
      }
      return Response.json([{ night, opportunity_id: "second", outcome: "ready" }]);
    } },
  });
  const { must } = loader()("@/lib/supabase");
  const { listResearchBuilds } = loader({ "@/lib/supabase": { db: () => stub, must } })("@/lib/db");
  const rows = await listResearchBuilds(night + "T12:00:00Z");
  assert.equal(lastRuns(calls, rows)[0].published, 1);
});
