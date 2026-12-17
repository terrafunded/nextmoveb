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
const { PortraitSchema } = load("@/lib/types");
const { JOURNEY } = load("@/lib/vocab");
const noop = () => null;
const services = {
  "@/lib/vocab": { JOURNEY },
  "@/app/(app)/journey-actions": {
    approvePortraitAction: noop, correctPortraitAction: noop, answerPortraitAction: noop,
  },
  "@/components/dossier/form-bits": { SubmitButton: ({ children }) => children },
  "@/components/local-time": { LocalTime: noop },
  "./auto-refresh": { AutoRefresh: noop },
};
const { outputText } = ts.transpileModule(readFileSync("components/journey/portrait.tsx", "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
const ui = {};
compileFunction(outputText, ["require", "exports"])((id) => services[id] ?? require(id), ui);

const version = "2026-01-01T16:00:00Z";
function render(fields, writing = false) {
  const portrait = PortraitSchema.parse({ updated_at: version, ...fields });
  return renderToStaticMarkup(createElement(ui.PortraitBlock, { portrait, total: 2, writing }));
}

test("the member sees separate paragraphs and can correct the summary before opening the evidence", () => {
  const html = render({
    text: "First finding.\r\n\r\nSecond finding.\n\nThird finding.",
    signals: [{ pattern: "Short projects", evidence: "One reaction" }],
    question: "Which project?",
  });
  assert.equal(html.match(/finding\.<\/p>/g)?.length, 3);
  assert.ok(html.includes(JOURNEY.portrait_yes));
  assert.ok(html.indexOf(JOURNEY.portrait_no) >= 0 && html.indexOf(JOURNEY.portrait_no) < html.indexOf("<details"));
  assert.match(html, /<details.*One reaction.*<\/details>/);
  assert.match(html, /name="question" value="Which project\?"/);
  assert.ok(html.includes('name="updated_at" value="' + version + '"'));
});

test("corrections remain accessible during a rewrite and after confirmation", () => {
  for (const html of [render({ text: "Prior summary." }, true),
    render({ text: "Prior summary.", approved_at: version })]) {
    assert.ok(html.includes(JOURNEY.portrait_no));
    assert.ok(!html.includes(JOURNEY.portrait_yes));
    assert.match(html, /Prior summary\./);
  }
  assert.ok(!render({}).includes(JOURNEY.portrait_yes));
  assert.match(render({}, true), /role="status"/);
});
