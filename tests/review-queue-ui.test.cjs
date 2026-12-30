/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { compileFunction } = require("node:vm");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");
const { loader } = require("./load.cjs");

const load = loader();
const { JourneySchema, ProfileSchema, PortraitSchema } = load("@/lib/types");
const { outputText } = ts.transpileModule(readFileSync("app/(app)/opportunities/page.tsx", "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
const renderPage = compileFunction(outputText, ["require", "exports"]);

// Keep the real ordering, thread and stage logic. Replace each large panel
// with a label so these tests exercise the page independently of its styling.
async function home(n, { daily = false, reviewed = true, state = "idle", saved = true, ended = false, params = {} } = {}) {
  const idea = id => ({ id, title: id, status: "ready", mechanism: "Fee", lead: { lane: "known" } });
  const items = Array.from({ length: n }, (_, i) => idea("idea" + i));
  if (daily) for (const o of items.slice(-3)) Object.assign(o,{stage:"lead",origin:"engine",ready_at:new Date().toISOString()});
  if (reviewed) items.push({ ...idea("prior"), kept_at: "2026-01-01" });
  const empty = () => null;
  const services = {
    "next/headers": { cookies: () => ({ get: empty }) },
    "next/link": { default: "a" },
    "@/lib/auth": { requireMember: empty },
    "@/lib/config": { emailEnabled: () => false },
    "@/lib/db": {
      getProfile: () => ({ completed_at: saved, profile: ProfileSchema.parse({}) }),
      getJourney: () => JourneySchema.parse(ended ? { started_at: "2000-01-01T00:00:00Z" } : {}),
      getEngineGlance: () => ({ state }), getExperiment: () => ({}),
      getPortrait: () => PortraitSchema.parse({}), getSettings: () => ({ daily_briefs: daily, dossiers_per_night: 3 }),
      listJobs: () => state === "working" ? [{ kind: "scout" }] : [],
      listOpportunities: () => items, listOpenQuestions: () => [],
      listReactions: () => reviewed ? [{ kind: "keep", opportunity_id: "prior", reasons: [] }] : [],
    },
    "@/app/(app)/journey-actions": {},
    "@/components/dossier/controls": {},
    "@/components/dossier/shared": {},
    "@/components/journey/auto-refresh": { AutoRefresh: empty },
    "@/components/journey/bar": { JourneyBar: ({ map }) => map },
    "@/components/journey/threads": { ThreadsMap: () => "THREADS" },
    "@/components/journey/experiments": { Experiments: () => "PILOT" },
    "@/components/journey/lists": { KeptList: () => "SAVED" },
    "@/components/journey/how": { HowItWorks: () => "HELP" },
    "@/components/journey/next-anchor": { NextAnchor: empty },
    "@/components/journey/start": { StartPanel: empty },
    "@/components/opportunity/cover-photo": { CoverPhoto: ({ src }) => src },
    "@/components/opportunity/opportunity-card": { OpportunityCard: ({ opportunity, say }) =>
      `CARD(${opportunity.id},${say})` },
    "@/components/ui": { Empty: ({ title, children }) => [title, children] },
  };
  const page = {};
  renderPage(id => services[id] ?? load(id), page);
  return renderToStaticMarkup(await page.default({ searchParams: Promise.resolve(params) }));
}

test("the queue precedes the list, experiment, map and instructions, including email and all-card views", async () => {
  const html = await home(4, { params: { card: "idea3", say: "love" } });
  assert.match(html, /4 ideas to review.*See all 4.*CARD\(idea3,love\).*SAVED.*PILOT.*THREADS.*HELP/s);
  assert.equal(html.match(/CARD\(/g).length, 1);
  assert.doesNotMatch(html, /horizon/);
  assert.equal((await home(4, { params: { all: "1" } })).match(/CARD\(/g).length, 4);
  assert.match(await home(1), /1 idea to review/);
  assert.doesNotMatch(await home(1), /See all/);
});

test("the horizon follows the last decision without promising a number of new ideas", async () => {
  assert.match(await home(0), /horizon.webp.*caught up.*tomorrow.*SAVED/s);
  for (const state of ["paused", "working"]) {
    const html = await home(0, { state });
    assert.match(html, /horizon.webp/);
    assert.doesNotMatch(html, /tomorrow/);
  }
  for (const options of [{ reviewed: false }, { ended: true }, { saved: false }]) {
    assert.doesNotMatch(await home(0, options), /horizon.webp|caught up/);
  }
});


test("daily mode puts today's three together ahead of the backlog",async()=>{
  const html=await home(11,{daily:true});
  assert.match(html,/Today’s ideas/);
  assert.match(html,/CARD\(idea8,/);
  assert.match(html,/CARD\(idea9,/);
  assert.match(html,/CARD\(idea10,/);
  assert.equal((html.match(/CARD\(/g) || []).length,3);
  assert.match(await home(11,{daily:true,params:{all:"1"}}),/CARD\(idea0,/);
});
