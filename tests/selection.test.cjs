/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const { DISCOVERY_TOOL, parsePossibilities, selectPossibilities } = loader()("@/lib/engine/selection");
const lanes = ["known", "digital", "contrast"];

function idea(lane, changes = {}) {
  return {
    lane, title: "Teach technicians to check print alignment", work: "Teach technicians to check print alignment",
    buyer: "Print shops", industry: "Printing", revenue: "Training fee", access: "Trade schools",
    scale: "Instructors reuse lessons, limited by equipment access", query: "Alignment workshops training cost",
    ...changes,
  };
}

test("the discovery tool asks for 24 compact hypotheses and preserves the order of equally distinct leads", () => {
  const schema = DISCOVERY_TOOL.input_schema.properties.possibilities;
  assert.equal(schema.minItems, 24);
  assert.equal(schema.maxItems, 24);
  assert.deepEqual(schema.items.required.sort(), [...Object.keys(idea("known")), "work_family"].sort());
  assert.ok(schema.items.properties.work_family.enum.includes("recover"));
  const possibilities = lanes.flatMap(lane => Array.from({ length: 8 }, (_, i) =>
    idea(lane, { title: "Offer " + lane + i, work: "Task " + lane + i })));
  const input = { possibilities };
  const saved = structuredClone(input);
  const selected = selectPossibilities(input, [], null);
  for (const lane of lanes) assert.deepEqual(selected[lane], possibilities.filter(p => p.lane === lane));
  assert.deepEqual(selectPossibilities(input, [], null), selected);
  assert.deepEqual(input, saved);
});

test("a first shortlist spreads weekly roles across sectors and keeps alternate recovery work in reserve", () => {
  const possibilities = [
    ["recover", "Contest freight invoices", "Shipping"],
    ["recover", "Find missing charges", "Veterinary care"],
    ["recover", "Resubmit warranty claims", "Appliances"],
    ["recover", "Reverse deductions", "Consumer goods"],
    ["recover", "Resolve card disputes", "Online stores"],
    ["teach", "Coach intake staff", "Clinics"],
    ["forecast", "Predict enrollment", "Schools"],
    ["build", "Create a scheduling tool", "Construction"],
  ].map(([work_family, work, industry]) => idea("digital", { title: work, work, industry, work_family }));
  const { digital } = selectPossibilities({ possibilities }, [], null);
  assert.deepEqual(digital.slice(0, 4).map(p => p.work_family), ["recover", "teach", "forecast", "build"]);
  assert.deepEqual(digital.slice(4), possibilities.slice(1, 5));
  assert.deepEqual(parsePossibilities({ possibilities: digital }), digital);
});

test("simultaneous picks and later picks consider other lanes without sacrificing any places", () => {
  const possibilities = [
    idea("known", { title: "Recover deposits", work: "Reconcile cancelled orders", work_family: "recover" }),
    idea("digital", { title: "Recover fees", work: "Trace unbilled services", work_family: "recover" }),
    idea("digital", { title: "Edit reports", work: "Write inspection bulletins", work_family: "publish" }),
    idea("digital", { title: "Plan routes", work: "Set delivery schedules", work_family: "plan" }),
    idea("contrast", { title: "License courses", work: "Teach shop designers", work_family: "teach" }),
  ];
  const selected = selectPossibilities({ possibilities }, [], null);
  assert.deepEqual(selected.known, [possibilities[0]]);
  assert.deepEqual(selected.digital, [possibilities[2], possibilities[3], possibilities[1]]);
  assert.deepEqual(selected.contrast, [possibilities[4]]);
  const only = selectPossibilities({ possibilities: possibilities.slice(0, 2) }, [], null);
  assert.deepEqual(only.digital, [possibilities[1]]);
  assert.deepEqual(only.known, [possibilities[0]]);
});

test("legacy and uncategorized tasks do not count as a shared family", () => {
  const possibilities = [
    idea("known", { title: "Tune a press", work: "Adjust ink viscosity" }),
    idea("known", { title: "Restore prints", work: "Repair torn pages", work_family: "other" }),
    idea("known", { title: "Bind books", work: "Stitch signatures", work_family: "other" }),
    idea("known", { title: "Design lessons", work: "Teach illustration", work_family: "teach" }),
  ];
  assert.deepEqual(selectPossibilities({ possibilities }, [], null).known, possibilities);
});

test("malformed rows cannot erase other lanes, supply evidence or take more than eight places", () => {
  for (const output of [null, 42, {}, { possibilities: true }, { possibilities: "bad" }]) {
    assert.deepEqual(parsePossibilities(output), []);
    assert.deepEqual(selectPossibilities(output, [], null), { known: [], digital: [], contrast: [] });
  }
  const possibilities = [
    null, {}, [], idea("asset"), idea("constructor"), idea("known", { access: 12 }),
    idea("known", { query: "https://example.org/sales" }), idea("known", { work: "  " }),
    idea("contrast", { industry: "!?" }), idea("contrast", { scale: "x".repeat(1000) }),
    ...Array.from({ length: 11 }, (_, i) => idea("known", { title: "Teach " + i, work: "Teach " + i })),
    idea("digital", { buyer: " Print shops ", sources: [{url: "https://example.org"}], evidence: "A supposed sale", score: 90 }),
  ];
  const parsed = parsePossibilities({ possibilities });
  assert.equal(parsed.length, 9);
  assert.deepEqual(parsed[8], idea("digital"));
  assert.equal(parsed[7].title, "Teach 7");
});

test("the entire history, including rejected and legacy entries, and the separate pilot block repeats", () => {
  const history = Array.from({ length: 1000 }, (_, i) => ({
    title: "Earlier " + i, work: null, buyer: null, industry: "", mechanism: "", acquisition: null,
  }));
  history[0] = { title: "Old course", work: "Check print alignment and teach technicians.", status: "rejected" };
  const pilot = { title: "New pilot", description: "Review warehouse claims with operators." };
  const possibilities = [
    idea("known"), idea("digital", { title: "ÉARLIER 1!", work: "Check quantities" }),
    idea("contrast", { title: "NEW PILOT", work: "Another task" }),
    idea("known", { title: "Change product", work: "You would review warehouse claims with operators." }),
    idea("digital", { title: "Test inks", work: "Test different inks on fabrics" }),
  ];
  assert.deepEqual(selectPossibilities({ possibilities }, history, pilot), {
    known: [], digital: [possibilities[4]], contrast: [],
  });
});

test("when lanes share their first role, the lane without a fallback can still be researched", () => {
  const possibilities = [
    idea("known"), idea("known", { title: "Test inks", work: "Measure drying time on film" }),
    idea("digital", { title: "Build lessons", work: "You would teach technicians to check the print alignment." }),
    idea("contrast", { title: "New program", work: "Lead planning sessions" }),
    idea("contrast", { title: "Test inks", work: "Explain testing protocols" }),
  ];
  assert.deepEqual(selectPossibilities({ possibilities }, [], null), {
    known: [possibilities[1]], digital: [possibilities[2]], contrast: [possibilities[3]],
  });
});

test("complementary buyer, industry, revenue, route and weekly work move up, while alternatives remain available", () => {
  for (const [field, value] of Object.entries({
    buyer: "Suppliers", industry: "Education", revenue: "Royalties", access: "Libraries", work: "Record demonstrations",
  })) {
    const current = idea("known");
    const first = idea("contrast", { title: "Offer proofreading", work: "Teach technicians to check proof alignment" });
    const second = idea("contrast", { title: "Organize a lab", work: "Teach technicians to check original alignment", [field]: value });
    const selected = selectPossibilities({ possibilities: [current, first, second] }, [], null);
    assert.deepEqual(selected.contrast, [second, first], field);
  }
});

test("a new task can move up over an adjacent offering when the historical lane is missing", () => {
  const first = idea("known");
  const second = idea("known", { title: "Review fabric quality", work: "Set tolerances for color variation" });
  const prior = { title: "A studio visit", work: "Teach students to check print alignment" };
  const selected = selectPossibilities({ possibilities: [first, second] }, [prior], null);
  assert.deepEqual(selected.known, [second, first]);
});
