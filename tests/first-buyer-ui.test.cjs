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
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])(id => components[id] ?? require(id), exports);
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
  const lead = LeadSchema.parse({ first_buyer: example, you_would: "Check schedules",
    pitch: claim, why_it_pays: claim, first_evidence: claim, unknown: claim,
    sources: [{ title: "Add-ons", url: "https://example.org/prices" }] });
  const draw = data => renderToStaticMarkup(createElement(LeadBlock, { lead: data }));
  const pending = draw(lead);
  assert.match(pending, /Check schedules/);
  assert.ok(!pending.includes(claim));
  assert.ok(!pending.includes(lead.sources[0].url));
  const older = draw({ ...lead, first_buyer: undefined });
  assert.ok(older.includes(claim) && older.includes(lead.sources[0].url));
});

test("legacy leads, incomplete buyer tests and invalid sources leave no empty panel or link", () => {
  for (const buyer of [LeadSchema.parse({}).first_buyer, null, { ...example, signal: " " },
    { ...example, source: null }]) {
    assert.equal(render(buyer), "");
  }
  for (const url of ["", "mailto:test@example.org", "javascript:void(0)", "https://", "https:///example.org",
    "https://sample@example.org", "https://invalid host/"]) {
    assert.equal(render({ ...example, source: { ...example.source, url } }), "");
  }
});
