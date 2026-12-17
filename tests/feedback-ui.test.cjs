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
const services = {
  "@/app/(app)/actions": {},
  "@/lib/vocab": load("@/lib/vocab"),
  "@/components/journey/controls": { ChooseControl: () => null },
  "./shared": load("@/components/dossier/shared"),
  "next/link": { default: "a" },
};

function ui(path) {
  const { outputText } = ts.transpileModule(readFileSync(`components/${path}.tsx`, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])((id) => services[id] ?? require(id), exports);
  return exports;
}
services["./form-bits"] = services["@/components/dossier/form-bits"] = ui("dossier/form-bits");
services["@/components/journey/reaction-form"] = ui("journey/reaction-form");
const { DossierActionsBar } = ui("dossier/controls");
const { CardFooter } = ui("opportunity/card-footer");
const { INTEREST_LABEL, PART_REASONS, NOT_FOR_ME_REASONS } = services["@/lib/vocab"];
const render = (component, props) => renderToStaticMarkup(createElement(component, { id: "idea", ...props }));

test("both a card and an open dossier offer the four reactions before a choice is made", () => {
  const props = { status: "ready", stage: "dossier", kept: false };
  for (const html of [render(CardFooter), render(DossierActionsBar, props)]) {
    for (const label of Object.values(INTEREST_LABEL)) assert.ok(html.includes(label));
    assert.ok(!html.includes('name="verdict"'));
  }
  for (const status of ["ready", "working"]) {
    const saved = render(DossierActionsBar, { ...props, kept: true, status });
    assert.ok(!saved.includes(INTEREST_LABEL.partial));
    assert.match(saved, /Set aside/);
    assert.ok(saved.includes(status === "ready" ? "Make it a finalist" : "Start a commercial check"));
  }
});

test("only a partial reaction or pass needs an explanation before submitting", () => {
  for (const initial of Object.keys(INTEREST_LABEL)) {
    const html = render(CardFooter, { initial });
    assert.ok(html.includes(`name="verdict" value="${initial}"`));
    assert.equal(/<button type="submit"[^>]*disabled/.test(html), ["pass", "partial"].includes(initial));
    assert.equal(html.includes("What gives me pause"), initial !== "pass");
    for (const reason of PART_REASONS) assert.equal(html.includes(reason), initial !== "pass");
    for (const reason of NOT_FOR_ME_REASONS) assert.ok(html.includes(reason.replaceAll("'", "&#x27;")));
    assert.match(html, /maxLength="400"/i);
  }
});
