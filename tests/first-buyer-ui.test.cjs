/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { compileFunction } = require("node:vm");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");
const { loader } = require("./load.cjs");

const load = loader();
const { LeadSchema } = load("@/lib/types");
const components = { "@/lib/vocab": load("@/lib/vocab"), "@/lib/source-url": load("@/lib/source-url") };
function ui(path) {
  const { outputText } = ts.transpileModule(readFileSync(`components/${path}.tsx`, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])((id) => components[id] ?? require(id), exports);
  return exports;
}
components["@/components/ui"] = ui("ui");
components["./pills"] = ui("opportunity/pills");
components["./source-link"] = ui("opportunity/source-link");
const { FirstBuyer, LeadBlock } = ui("opportunity/dossier-sections");
const { FIRST_BUYER, UNCERTAIN_LABEL } = components["@/lib/vocab"];
const example = {
  role: "A theater manager",
  trigger: "A new season goes on sale.",
  route: "Find venues in the member directory.",
  test: "Offer to check a single seating plan.",
  signal: "A manager shares a plan and asks for a quote.",
  source: { title: "Venue directory", url: "https://www.example.org/venues" },
};
const render = (buyer, access = "open") => renderToStaticMarkup(createElement(FirstBuyer, { buyer, access }));

test("the first buyer test shows the current access status without turning a directory into a sale", () => {
  const lead = LeadSchema.parse({ first_buyer: example, sources: [] });
  for (const [state, label] of Object.entries(UNCERTAIN_LABEL)) {
    const html = render(lead.first_buyer, state);
    assert.ok(html.includes(FIRST_BUYER.title));
    for (const key of ["role", "trigger", "route", "test", "signal"]) {
      assert.ok(html.includes(FIRST_BUYER[key]) && html.includes(example[key]));
    }
    assert.ok(html.includes(label));
    if (state !== "backed") assert.ok(!html.includes(UNCERTAIN_LABEL.backed));
    assert.ok(html.includes('href="' + example.source.url + '"'));
    assert.match(html, /target="_blank" rel="noopener noreferrer"/);
    assert.match(html, /title="Venue directory"/);
    assert.doesNotMatch(html, /<button|<form/);
  }
  const pending = renderToStaticMarkup(createElement(LeadBlock, { lead }));
  assert.ok(!pending.includes(FIRST_BUYER.title) && !pending.includes(example.source.url));
});

test("the pending card shows the work without repeating an unverified add-on price or link", () => {
  const claim = "Sample fee of $87";
  const lead = LeadSchema.parse({
    first_buyer: example,
    you_would: "Check schedules",
    pitch: claim,
    why_it_pays: claim,
    first_evidence: claim,
    unknown: claim,
    sources: [{ title: "Add-ons", url: "https://example.org/prices" }],
  });
  const draw = (data) => renderToStaticMarkup(createElement(LeadBlock, { lead: data }));
  const pending = draw(lead);
  assert.match(pending, /Check schedules/);
  assert.ok(!pending.includes(claim));
  assert.ok(!pending.includes(lead.sources[0].url));
  const older = draw({ ...lead, first_buyer: undefined });
  assert.ok(older.includes(claim) && older.includes(lead.sources[0].url));
});

test("legacy leads, incomplete buyer tests and invalid sources leave no empty panel or link", () => {
  for (const buyer of [
    LeadSchema.parse({}).first_buyer,
    null,
    { ...example, signal: " " },
    { ...example, source: null },
  ]) {
    assert.equal(render(buyer), "");
  }
  for (const url of [
    "",
    "mailto:test@example.org",
    "javascript:void(0)",
    "https://",
    "https:///example.org",
    "https://sample@example.org",
    "https://invalid host/",
  ]) {
    assert.equal(render({ ...example, source: { ...example.source, url } }), "");
  }
});

test("daily briefs show the actual market observation and label both unverified details in the app and digest", () => {
  components["@/app/(app)/actions"] = {};
  components["@/components/journey/auto-refresh"] = {};
  components["@/components/dossier/controls"] = {};
  components["./card-footer"] = {};
  const { IdeaBrief } = ui("opportunity/brief");
  const { BRIEFS } = components["@/lib/vocab"];
  const { renderIdeasEmail } = load("@/lib/email/templates");
  const o = {
    id: "1",
    title: "Service",
    status: "ready",
    kept_at: "saved",
    lead: LeadSchema.parse({
      test_plan: example,
      first_evidence: "A provider describes this work.",
      sources: [{ title: "Provider", url: "https://example.org/services" }],
      you_get_paid: "Bill for each job.",
      why_it_pays: "A short peak could exceed team capacity.",
      published_terms: "$250 per job",
      price_check: "search",
    }),
  };
  const draw = () => [
    renderToStaticMarkup(createElement(IdeaBrief, { o, detail: { status: "saved" } })),
    renderIdeasEmail("https://example.org", [o]).text,
  ];
  const [card, text] = draw();
  for (const value of [card, text]) {
    assert.ok(value.includes(o.lead.first_evidence));
    assert.ok(value.includes(BRIEFS.priceOpen));
    assert.ok(value.includes(BRIEFS.accessOpen));
    assert.ok(!value.includes("$250"));
    assert.ok(!value.includes(example.source.url));
  }
  for (const field of ["role", "test", "route", "signal"]) assert.ok(card.includes(example[field]));
  assert.ok(card.includes(o.lead.sources[0].url) && card.includes(o.lead.you_get_paid));
  assert.ok(card.includes(BRIEFS.outside) && card.includes(o.lead.why_it_pays));
  o.lead.first_buyer = example;
  o.lead.price_check = "matched";
  const [updated, digest] = draw();
  for (const value of [updated, digest]) {
    assert.ok(value.includes(o.lead.published_terms));
    assert.ok(value.includes(BRIEFS.limits));
    assert.ok(!value.includes(BRIEFS.accessOpen));
  }
  assert.ok(updated.includes(example.source.url));
});
