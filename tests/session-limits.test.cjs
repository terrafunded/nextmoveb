/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");

function turn(stop_reason, searches = 0, content = []) {
  return {
    stop_reason,
    content,
    usage: { output_tokens: 1000, server_tool_use: { web_search_requests: searches } },
  };
}

const submit = (ok = true, searches = 0) => turn("tool_use", searches, [
  { type: "tool_use", id: "submission", name: "submit", input: { ok } },
]);

function setup(turns, state = {}) {
  const calls = [];
  const ledger = [];
  class FakeClient {
    messages = {
      stream(request) {
        calls.push(request);
        return { finalMessage: async () => {
          assert.ok(turns.length, "unexpected paid request");
          return turns.shift();
        } };
      },
    };
  }
  const load = loader({
    "@anthropic-ai/sdk": { default: FakeClient, APIError: class extends Error {} },
    "@/lib/config": { config: { model: "claude-sonnet-5-5", anthropicKey: "test", monthlyCapUsd: 1 } },
    "@/lib/db": {
      getJourney: () => ({ done_at: null }),
      getSettings: () => ({ daily_briefs: state.daily, engine_paused: state.paused ?? false }),
      monthCostUsd: () => state.spent ?? 0,
      recordUsage: (entry) => ledger.push(entry),
    },
    "@/lib/engine/store": { nightOf: () => "2026-01-01" },
  });
  const { runSession } = load("@/lib/engine/anthropic");
  const run = (kind, maxSearches = 4) => runSession({
    kind, jobId: "job", maxSearches, maxTokens: 3000, economySearch:state.economySearch,
    system: "Instructions", user: "Task",
    blockedDomains: ["https://example.org/blocked"],
    tool: { name: state.tool ?? "submit", description: "Submit", input_schema: { type: "object" } },
    validate: state.validate ?? ((answer) => answer.ok ? [] : ["incomplete"]),
  });
  return { run, calls, ledger };
}

function allowance(request) {
  return request.tools.find((tool) => tool.name === "web_search")?.max_uses ?? 0;
}

test("one scout shares four searches across pauses, token retries and corrections", async () => {
  const { run, calls, ledger } = setup([
    turn("pause_turn", 2), turn("max_tokens", 1), submit(false, 1), submit(),
  ]);
  const result = await run("scout", 8);
  assert.deepEqual(calls.map(allowance), [4, 2, 1, 0]);
  assert.deepEqual(calls[2].tools[0].blocked_domains, ["example.org"]);
  assert.deepEqual(calls[3].tools.map((t) => t.name), ["submit"]);
  assert.equal(result.searches, 4);
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].searches, 4);
  assert.equal(ledger[0].cost_usd, 0.08);
});

test("a smaller scout allowance survives a missing search counter", async () => {
  const first = turn("pause_turn", 0, [{ type: "server_tool_use", name: "web_search" }]);
  delete first.usage.server_tool_use;
  const { run, calls } = setup([first, submit(true, 1)]);
  assert.equal((await run("scout", 2)).searches, 2);
  assert.deepEqual(calls.map(allowance), [2, 1]);
});

test("a partial discovery reports the full recorded cost to the job on failure", async () => {
  const { run, calls, ledger } = setup([submit(false), submit(false)]);
  await assert.rejects(run("discovery", 0), { failure: "not_ready", cost_usd: 0.02 });
  assert.equal(calls.length, 2);
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].cost_usd, 0.02);
  assert.equal(ledger[0].ok, false);
});

test("discovery and review stay offline even if a caller supplies a search allowance", async () => {
  for (const kind of ["discovery", "scout_review"]) {
    const { run, calls, ledger } = setup([submit(false), submit()]);
    await run(kind, 4);
    assert.deepEqual(calls.map(allowance), [0, 0]);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].kind, kind);
    assert.equal(ledger[0].searches, 0);
  }
});

for (const kind of ["discovery", "scout", "scout_review", "dossier", "question", "dossier_refresh"]) {
  test(kind + " includes unrecorded cost before a second request", async () => {
    const { run, calls, ledger } = setup([submit(false)], { spent: 0.99 });
    await assert.rejects(run(kind, 0), { failure: "closed", message: /budget/ });
    assert.equal(calls.length, 1);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].ok, false);
    assert.equal(ledger[0].cost_usd, 0.01);
    assert.equal(ledger[0].kind, kind);
  });

  test(kind + " respects a pause before continuing", async () => {
    const { run, calls, ledger } = setup([turn("pause_turn")], { paused: true });
    await assert.rejects(run(kind, 0), { failure: "closed", message: /paused/ });
    assert.equal(calls.length, 1);
    assert.equal(ledger[0].ok, false);
  });
}

test("dossiers retain their own allowance and reviews perform no web searches", async () => {
  const dossier = setup([turn("pause_turn", 2), submit()]);
  await dossier.run("dossier", 8);
  assert.deepEqual(dossier.calls.map(allowance), [8, 6]);
  const review = setup([submit(false), submit()]);
  await review.run("scout_review", 0);
  assert.deepEqual(review.calls.map(allowance), [0, 0]);
});

for (const [kind, limit] of [["dossier", 8], ["question", 4]]) {
  test(kind + " never renews its search allowance on pauses or correction", async () => {
    const first = turn("pause_turn", 0, [{ type: "server_tool_use", name: "web_search" }]);
    delete first.usage.server_tool_use;
    const { run, calls, ledger } = setup([
      first, turn("pause_turn", limit - 1), turn("pause_turn"), turn("pause_turn"),
      submit(false), submit(),
    ]);
    assert.equal((await run(kind, limit)).searches, limit);
    assert.deepEqual(calls.map(allowance), [limit, limit - 1, 0, 0, 0, 0]);
    assert.equal(ledger[0].searches, limit);
  });
}

test("only surviving URLs reach validation, while correction sees the original transcript", async () => {
  const seen = [];
  const real = "https://example.org/report";
  const other = "https://example.org/other";
  const offer = (url) => ({ type: "tool_use", name: "submit", id: "source", input: { url } });
  const { run, calls } = setup([
    turn("tool_use", 1, [
      { type: "web_search_tool_result", content: [{ type: "web_search_result", url: real }] },
      offer(other),
    ]),
    turn("tool_use", 0, [offer(real)]),
  ], {
    validate(answer) {
      seen.push(answer.url);
      return answer.url ? [] : ["Cite a page that the search found."];
    },
  });
  assert.equal((await run("dossier", 1)).output.url, real);
  assert.deepEqual(seen, ["", real]);
  assert.equal(calls[1].messages[1].content[1].input.url, other);
  assert.deepEqual(calls.map(allowance), [1, 0]);
});

test("a search result must be a usable web page to count as evidence", async () => {
  const urls = ["ftp://example.org/a", "https://user@example.org/a", "not a page"];
  const { run } = setup([turn("tool_use", 1, [
    { type: "web_search_tool_result", content: urls.map(url => ({ type: "web_search_result", url })) },
    { type: "tool_use", name: "submit", id: "bad", input: { ok: true, sources: urls.map(url => ({ url })) } },
  ])]);
  const result = await run("dossier");
  assert.equal(result.blanked_urls, 3);
  assert.deepEqual(result.output.sources.map(s => s.url), ["", "", ""]);
});

test("scouts retain real search titles and URLs for spending and access, even across turns", async () => {
  const spending = { title: "Annual offers", url: "https://example.org/offers" };
  const route = { title: "Regional store directory", url: "https://www.example.org/stores/" };
  const data = { ok: true, leads: [
    { sources: [{ ...spending, title: "Procurement award" }], first_buyer: {
      source: { title: "Sale confirmed", url: "http://example.org/stores" },
    } },
    { first_buyer: { source: { title: "Missing", url: "https://example.org/other" } } },
    { first_buyer: { source: { title: "Invented", url: "https://example.org/untitled" } } },
  ] };
  const { run } = setup([
    turn("pause_turn", 1, [{ type: "web_search_tool_result", content:
      [route, spending, { url: "https://example.org/untitled" }].map(p => ({ ...p, type: "web_search_result" })) }]),
    turn("tool_use", 0, [{ type: "tool_use", name: "submit", id: "buyer", input: data }]),
  ]);
  const result = await run("scout");
  assert.deepEqual(result.output.leads[0].first_buyer.source, route);
  assert.deepEqual(result.output.leads[0].sources, [spending]);
  assert.equal(result.output.leads[1].first_buyer.source.url, "");
  assert.equal(result.output.leads[2].first_buyer.source.url, "");
  assert.equal(result.blanked_urls, 2);
  assert.equal(data.leads[0].first_buyer.source.title, "Sale confirmed");
});

test("a buyer citation can only be corrected to a URL returned by that search", async () => {
  const shown = "https://example.org/schools";
  const tool = "submit_buyers";
  const response = url => ({ type: "tool_use", name: tool, id: "result", input: {
    buyers: [{ ref: 1, first_buyer: { source: { title: "Results", url } } }],
  } });
  const { calls, run, ledger } = setup([
    turn("tool_use", 1, [
      { type: "web_search_tool_result", content: [{type: "web_search_result", title: "School list", url: shown}] },
      response("https://example.org/guessed"),
    ]), turn("tool_use", 0, [response(shown)]),
  ], { tool, validate: o => o.buyers[0].first_buyer.source.url ? [] : ["Use a sourced link."] });
  const result = await run("scout", 1);
  assert.deepEqual(calls.map(allowance), [1, 0]);
  assert.equal(ledger[0].searches, 1);
  assert.ok(calls[1].messages[2].content[0].content.includes(shown));
  assert.deepEqual(result.output.buyers[0].first_buyer.source, { title: "School list", url: shown });
});

test("a truncated discovery falls back without buying an entire second plan", async () => {
  const { run, calls, ledger } = setup([turn("max_tokens"), submit()]);
  await assert.rejects(run("discovery"), { failure: "not_ready", cost_usd: 0.01 });
  assert.equal(calls.length, 1);
  assert.equal(allowance(calls[0]), 0);
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].ok, false);
});


test("daily mode checks monthly headroom before buying the first request",async()=>{
  const {run,calls}=setup([submit()],{daily:true,spent:0.90});
  await assert.rejects(run("scout"),{failure:"closed",message:/budget/});
  assert.equal(calls.length,0);
});


test("only price and buyer retrieval use the cheaper model, priced in the shared ledger",async()=>{
  const {run,calls,ledger}=setup([submit(true,2),submit(),submit()],{daily:true,economySearch:true});
  await run("scout",2);
  await run("scout_review",0);
  await run("dossier",0);
  assert.deepEqual(calls.map(c=>c.model),["claude-haiku-5-5","claude-sonnet-5-5","claude-sonnet-5-5"]);
  assert.deepEqual(ledger.map(r=>r.cost_usd),[0.0205,0.01,0.01]);
  assert.equal(calls[0].tools[0].max_uses,2);
});
