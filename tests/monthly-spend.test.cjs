/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("@supabase/supabase-js");
const { loader } = require("./load.cjs");

// Use the real query builder, including Content-Range parsing. Only HTTP is local.
function ledger(costs, { cap = 1000, failAt, omitCount, emptyAt } = {}) {
  const calls = [];
  const client = createClient("https://example.org", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (url, init) => {
        const { pathname, searchParams } = new URL(url);
        const offset = Number(searchParams.get("offset"));
        const limit = Number(searchParams.get("limit"));
        calls.push({ pathname, offset, limit, searchParams, prefer: new Headers(init.headers).get("prefer") });
        if (offset === failAt) return Response.json({ message: "ledger unavailable" }, { status: 400 });
        const rows = offset === emptyAt ? [] : costs.slice(offset, offset + Math.min(limit, cap));
        const range = rows.length ? offset + "-" + (offset + rows.length - 1) : "*";
        return Response.json(rows.map(cost_usd => ({ cost_usd })), {
          headers: omitCount ? {} : { "Content-Range": range + "/" + costs.length },
        });
      },
    },
  });
  const { must } = loader()("@/lib/supabase");
  const { monthCostUsd, monthStartIso } = loader({
    "@/lib/supabase": { db: () => client, must },
  })("@/lib/db");
  return { calls, monthCostUsd, monthStartIso };
}

test("a short server page advances by rows received and tied timestamps have stable order", async () => {
  const { calls, monthCostUsd } = ledger(["0.0111", 0.0222, 0, "0.0333", 0.0444], { cap: 2 });
  assert.equal(await monthCostUsd(), 0.111);
  assert.deepEqual(calls.map(call => call.offset), [0, 2, 4]);
  for (const { pathname, searchParams, limit } of calls) {
    assert.equal(pathname, "/rest/v1/nm_usage");
    assert.equal(searchParams.get("order"), "created_at.asc,id.asc");
    assert.equal(searchParams.get("select"), "cost_usd");
    assert.ok(limit > 2);
  }
});

test("ten-thousandths sum exactly beyond the former ten-thousand-row cutoff", async () => {
  const { monthCostUsd } = ledger([...Array(10001).fill(0.0001), "98.9999"]);
  assert.equal(await monthCostUsd(), 100);
});

test("an empty or complete month needs only one request including the count", async () => {
  for (const values of [[], [0.01, 0.02], Array(1000).fill(0.0001)]) {
    const { calls, monthCostUsd } = ledger(values);
    assert.equal(await monthCostUsd(), values.length === 1000 ? 0.1 : values.length ? 0.03 : 0);
    assert.equal(calls.length, 1);
    assert.match(calls[0].prefer, /count=exact/);
  }
});

test("all pages use the same UTC calendar boundaries", async () => {
  const { calls, monthCostUsd, monthStartIso } = ledger([1, 2], { cap: 1 });
  assert.equal(monthStartIso(new Date("2025-12-31T23:59:00-08:00")), "2026-01-01T00:00:00.000Z");
  const start = monthStartIso();
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  await monthCostUsd();
  for (const { searchParams } of calls) {
    assert.deepEqual(searchParams.getAll("created_at"), ["gte." + start, "lt." + end.toISOString()]);
  }
});

test("a failed or incomplete read never returns a partial amount", async () => {
  for (const options of [{ failAt: 0 }, { failAt: 1 }, { emptyAt: 1 }, { omitCount: true }]) {
    const { monthCostUsd } = ledger([0.12, 0.34], { cap: 1, ...options });
    await assert.rejects(monthCostUsd(), /month cost/);
  }
  for (const amount of [null, "", "invalid", -1]) {
    await assert.rejects(ledger([amount]).monthCostUsd(), /month cost/);
  }
});
