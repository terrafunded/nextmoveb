/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const load = loader();
const { DossierSchema, LeadSchema } = load("@/lib/types");
const { dossierPrompt, refreshPrompt } = load("@/lib/engine/prompts");
const {
  DOSSIER_TOOL, REFRESH_TOOL, dossierProblems, parseDossier, parseRefresh,
} = load("@/lib/engine/schemas");

function example() {
  return {
    advantage: {
      text: "An operator says clients stay because the team knows their catalog.",
      backing: "operator_statement",
      source: { title: "Operator interview", url: "https://example.com/interview" },
    },
    technology: { text: "Could customers automate the catalog check?", backing: "open_question", source: null },
    scale: { text: "The final review could slow you down.", backing: "assumption", source: null },
    path: {
      start: "Try one catalog audit.",
      month_6: "If issues repeat, document the checks.",
      year_1: "If margins allow, teach a reviewer.",
      year_3: "If accuracy holds, add another category.",
      year_5: "Would exceptions still require your review?",
    },
  };
}

function issues(submission, needsQuestions) {
  return dossierProblems({ ...submission, questions: [] }, { needsQuestions })
    .filter((message) => message.includes("work.outlook"));
}

test("legacy work stays readable and a refresh can add an outlook without new searches", () => {
  const dossier = DossierSchema.parse({ work: { normal_week: "Check catalogs." } });
  assert.equal(dossier.work.normal_week, "Check catalogs.");
  assert.equal(dossier.work.outlook, null);
  const prompt = refreshPrompt({ opportunity: { dossier }, questions: [], knowledge: [] });
  assert.match(prompt, /No searching/);
  assert.match(prompt, /dossier\.work\.outlook/);
  const updated = parseRefresh({ dossier: { work: { ...dossier.work, outlook: example() } } });
  assert.deepEqual(updated.dossier.work.outlook, example());
  assert.deepEqual(issues(updated, false), []);
});

test("both kinds of leads and refreshes request all five stages and three findings", () => {
  for (const own of [true, false]) {
    const opportunity = { title: "Audit catalogs", lead: LeadSchema.parse({ pitch: "Catalog review" }) };
    assert.match(dossierPrompt({ opportunity, own }), /dossier\.work\.outlook/);
  }
  for (const tool of [DOSSIER_TOOL, REFRESH_TOOL]) {
    const work = tool.input_schema.properties.dossier.properties.work;
    assert.ok(work.required.includes("outlook"));
    assert.deepEqual(work.properties.outlook.required, ["advantage", "technology", "scale", "path"]);
    assert.deepEqual(work.properties.outlook.properties.path.required, Object.keys(example().path));
  }
  const parsed = parseDossier({ dossier: { work: { outlook: example() } } });
  assert.deepEqual(parsed.dossier.work.outlook, example());
  assert.deepEqual(issues(parsed, true), []);
});

test("missing or blank fields must be corrected before a build or refresh is accepted", () => {
  const noStage = example();
  noStage.path.year_3 = " ";
  const noFinding = example();
  delete noFinding.scale;
  for (const outlook of [null, noStage, noFinding]) {
    const payload = { dossier: { work: { outlook } } };
    assert.equal(issues(parseDossier(payload), true).length, 1);
    assert.equal(issues(parseRefresh(payload), false).length, 1);
  }
});

test("removed or invalid source links turn unsupported claims into open questions", () => {
  for (const url of ["", "not a page", "about:blank", "https://"]) {
    const outlook = example();
    outlook.advantage.source.url = url;
    const result = parseDossier({ dossier: { work: { outlook } } }).dossier.work.outlook;
    assert.equal(result.advantage.backing, "open_question");
    assert.equal(result.advantage.source, null);
    assert.match(result.advantage.text, /\?$/);
    assert.deepEqual(result.scale, outlook.scale);
  }
});
