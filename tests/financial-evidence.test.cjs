/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const { parseDossier, parseRefresh, dossierProblems } = loader()("@/lib/engine/schemas");

function example(url = "https://example.org/record") {
  const source = { title: "Payment record", url };
  const open = { text: "Could a buyer do this internally?", backing: "open_question", source: null };
  return {
    card: {
      you_would: "Check records.", why_it_pays: "It saves buyers time.",
      keep: { text: "You keep $2K.", warning: "The $2K excludes fees." },
      away: { verdict: "slows", text: "New offers wait." },
      uncertain: { money: { state: "backed", note: "$2K paid" } },
      main_difficulty: "Finding buyers.", next_step: { text: "Check fees." },
    },
    dossier: {
      who_does_what: {
        you_would: "Review files.", partner_would: "No partner needed.",
        client_pays_for: "An audit.", you_get_paid: "At completion.",
      },
      six_questions: Array.from({ length: 6 }, () => ({
        answer: "A payment of $2K.", backing: "documented_deal", sources: [source],
      })),
      money: {
        keep: { amount: "$2K per audit", role: "your_role", backing: "documented_deal", reason: "Before fees." },
        found: [{
          what: "Profit per audit", whose: "Yours", known: "$2,000 before fees",
          role: "your_role", backing: "documented_deal", source,
        }],
        scenario: {
          text: "If you kept $2,000, ten audits would leave $20,000.",
          inputs: [
            { label: "$2,000 per audit", origin: "documented_deal" },
            { label: "10 audits", origin: "scenario_input" },
            { label: "$20,000 yearly goal", origin: "your_profile" },
          ],
        },
      },
      work: {
        normal_week: "Review files.",
        outlook: {
          advantage: open, technology: open, scale: open,
          path: { start: "Try it.", month_6: "Repeat.", year_1: "Train.", year_3: "Grow.", year_5: "Review." },
        },
      },
      evidence_ladder: Array.from({ length: 5 }, () => ({ state: "proven", note: "Recorded.", source })),
      sources: [source],
    },
    questions: [{ text: "How much are the fees?", route: "operator", could_rule_out: true }],
  };
}

test("a payment in the same role can be traced back to a single deduplicated page", () => {
  for (const backing of ["operator_statement", "documented_deal"]) {
    const input = example();
    input.dossier.sources = [];
    input.dossier.money.found[0].backing = backing;
    input.dossier.money.keep.backing = backing;
    const parsed = parseDossier(input);
    assert.equal(parsed.card.keep.amount, "$2K per audit");
    assert.equal(parsed.card.keep.backing, backing);
    assert.deepEqual(parsed.dossier.sources, [input.dossier.money.found[0].source]);
    assert.deepEqual(dossierProblems(parsed, { needsQuestions: true }), []);
  }
});

test("unsupported profit becomes an open question while a useful scenario survives", () => {
  for (const change of [
    { role: "context" }, { source: null }, { source: { url: "" } }, { source: { url: "about:blank" } },
    { backing: "operator_statement" }, { backing: "assumption" }, { known: "$12,000" }, { known: "2000%" },
  ]) {
    const input = example();
    Object.assign(input.dossier.money.found[0], change);
    for (const parse of [parseDossier, parseRefresh]) {
      const parsed = parse(input);
      const { card, dossier } = parsed;
      assert.equal(card.keep.amount, null);
      assert.equal(dossier.money.keep.amount, null);
      assert.equal(card.keep.warning, null);
      assert.doesNotMatch(card.keep.text, /\$2K/);
      assert.equal(card.uncertain.money.state, "open");
      assert.equal(dossier.six_questions[2].backing, "open_question");
      assert.equal(dossier.evidence_ladder[3].state, "not_yet");
      assert.equal(card.keep.scenario, input.dossier.money.scenario.text);
      assert.deepEqual(dossierProblems(parsed, { needsQuestions: parse === parseDossier }), []);
    }
  }
});

test("an unverified payment is never converted to fact by an arithmetic example", () => {
  const input = example();
  input.dossier.money.found = [];
  const { dossier } = parseDossier(input);
  assert.deepEqual(dossier.money.scenario.inputs.map(item => item.origin), ["not_known", "scenario_input", "your_profile"]);
  delete input.dossier.money.scenario;
  const issues = dossierProblems(parseDossier(input), { needsQuestions: true });
  assert.ok(issues.some(issue => issue.includes("dossier.money.scenario")));
});

test("the same number in a price, a different period or an unrelated unit is not a payout", () => {
  for (const [what, known, amount] of [
    ["Profit per year", "$2,000", "$2K a month"],
    ["Profit per client", "$2,000", "$2K per audit"],
    ["List price per audit", "$2,000", "$2K per audit"],
    ["Gross revenue per audit", "$2,000", "$2K per audit"],
    ["Profit", "$2,000", "$2K per audit"],
    ["Audits per year", "2,000", "$2K per year"],
  ]) {
    const input = example();
    Object.assign(input.dossier.money.found[0], { what, known });
    input.dossier.money.keep.amount = amount;
    assert.equal(parseDossier(input).card.keep.amount, null, what);
  }
  const input = example();
  Object.assign(input.dossier.money.found[0], { what: "Annual payout", known: "$2,000" });
  input.dossier.money.keep.amount = "$2K per year";
  assert.equal(parseDossier(input).card.keep.amount, "$2K per year");
});

test("a first build needs a usable page, a legacy refresh without web access keeps unknowns open", () => {
  const input = example("");
  const built = parseDossier(input);
  assert.deepEqual(built.dossier.sources, []);
  assert.ok(dossierProblems(built, { needsQuestions: true }).some(issue => issue.includes("dossier.sources")));
  const refresh = parseRefresh(input);
  assert.deepEqual(refresh.dossier.money.found, []);
  assert.equal(refresh.card.keep.amount, null);
  assert.ok(refresh.dossier.evidence_ladder.every(row => row.state === "not_yet"));
  assert.ok(refresh.dossier.six_questions.every(row => row.backing === "open_question"));
  assert.deepEqual(dossierProblems(refresh, { needsQuestions: false }), []);
});

test("take-home scenarios account for all deductions and leave an undecided business separate", () => {
  const profile = { goal_basis: "take_home", business_plan: "undecided" };
  const check = (text, override = {}) => {
    const input = example();
    input.dossier.money.scenario.text = text;
    return dossierProblems(parseDossier(input), { needsQuestions: true, profile: { ...profile, ...override } });
  };
  const gross = "Ten projects at $3,000 less $10,000 in overhead leaves $20,000.";
  const ceiling = "To keep $20,000 from $30,000 of fees, all costs and deductions must fit within $10,000.";
  assert.ok(check(gross).some(problem => problem.includes("take-home")));
  assert.ok(check(gross + " This is before taxes.").length);
  assert.deepEqual(check(gross, { goal_basis: "business_profit" }), []);
  assert.deepEqual(check(ceiling), []);
  assert.ok(check(ceiling + " This would be income added on top of your current business.").length);
  assert.deepEqual(check(ceiling + " Compare this with your current business separately."), []);
});

test("the card and dossier show the same calculation with the same assumptions", () => {
  const input = example();
  input.card.keep.scenario = "Three larger customers would be enough.";
  for (const parse of [parseDossier, parseRefresh]) {
    const result = parse(input);
    assert.equal(result.card.keep.scenario, result.dossier.money.scenario.text);
  }
});

test("the dossier format and instructions separate feasibility from the stretch goal", () => {
  const { DOSSIER_TOOL } = loader()("@/lib/engine/schemas");
  const { dossierPrompt } = loader()("@/lib/engine/prompts");
  const task = dossierPrompt({ opportunity: { lead: { sources: [] } }, own: false });
  const decision = DOSSIER_TOOL.input_schema.properties.outcome.description;
  assert.match(task, /rules out even the "enough" income/);
  assert.match(task, /show both calculations/);
  assert.match(decision, /enough figure/);
  assert.match(decision, /only when no enough figure is set/);
  assert.doesNotMatch(decision, /arithmetic shows the yearly goal is out of reach/);
});
