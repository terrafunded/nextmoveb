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
  assert.deepEqual(schema.items.required.sort(), [...Object.keys(idea("known")), "work_family", "access_kind"].sort());
  assert.ok(schema.items.properties.work_family.enum.includes("recover"));
  assert.deepEqual(schema.items.properties.access_kind.enum,
    ["buyer_request", "directory", "marketplace", "association", "existing", "introduction", "unknown"]);
  const possibilities = lanes.flatMap(lane => Array.from({ length: 8 }, (_, i) =>
    idea(lane, { title: "Offer " + lane + i, work: "Task " + lane + i })));
  const input = { possibilities };
  const saved = structuredClone(input);
  const selected = selectPossibilities(input, [], null);
  for (const lane of lanes) assert.deepEqual(selected[lane], possibilities.filter(p => p.lane === lane));
  assert.deepEqual(selectPossibilities(input, [], null), selected);
  assert.deepEqual(input, saved);
});

function routeIdea(lane, index, access_kind, access) {
  return idea(lane, { title: "Offer " + index, work: "Task " + index, buyer: "Studio managers", access_kind, access });
}

test("a public way to identify the buyer can outrank a full contrast lane of assumed introductions", () => {
  const referrals = Array.from({ length: 7 }, (_, i) =>
    routeIdea("contrast", i, "introduction", "Ask a broker to refer a studio"));
  const direct = routeIdea("contrast", 7, "association", "Find local studios on the print guild roster");
  const possibilities = [...referrals, { ...direct, evidence: "Paid contract", sources: [{ url: "https://example.org" }] }];
  const { contrast } = selectPossibilities({ possibilities }, [], null);
  assert.deepEqual(contrast, [direct, ...referrals]);
  assert.deepEqual(parsePossibilities({ possibilities: contrast }), contrast);
});

test("existing buyers give an advantage only in the known lane and uncertain routes remain available", () => {
  for (const lane of lanes) {
    const unknown = routeIdea(lane, 0, "unknown", "Ask about studio budgets");
    const existing = routeIdea(lane, 1, "existing", "Ask the current studio clients");
    const possibilities = [unknown, existing];
    const picks = selectPossibilities({ possibilities }, [], null);
    assert.deepEqual(picks[lane], lane === "known" ? [existing, unknown] : possibilities);
  }
});

test("a public label cannot promote a placeholder, vague buyer or unconfirmed partner", () => {
  const unknown = routeIdea("contrast", 0, "unknown", "Ask about studio budgets");
  for (const option of [
    routeIdea("contrast", 1, "directory", "Directory"),
    routeIdea("contrast", 2, "marketplace", "To confirm"),
    routeIdea("contrast", 3, "association", "Unconfirmed partner to ask for access"),
    { ...routeIdea("contrast", 4, "buyer_request", "Inspect posted contracts"), buyer: "Businesses" },
  ]) {
    const possibilities = [unknown, option];
    assert.deepEqual(selectPossibilities({ possibilities }, [], null).contrast, possibilities);
  }
});

test("public request boards compete with other routes and different tasks stay ahead of repeats", () => {
  const requests = ["County requests for print services", "School calls for workshop proposals"];
  const possibilities = [
    ...requests.map((access, i) => routeIdea("digital", i, "buyer_request", access)),
    routeIdea("digital", 2, "directory", "Find studios on public permit rolls"),
    routeIdea("digital", 3, "marketplace", "Identify active buyers on the print exchange"),
  ];
  const { digital } = selectPossibilities({ possibilities }, [], null);
  assert.deepEqual(digital.map(p => p.access_kind), ["buyer_request", "directory", "buyer_request", "marketplace"]);
  const starter = { ...possibilities[0], work_family: "design" };
  const repeat = { ...possibilities[2], work_family: "design" };
  const fresh = { ...routeIdea("digital", 4, "introduction", "Request introductions"), work_family: "diagnose" };
  assert.deepEqual(selectPossibilities({ possibilities: [starter, repeat, fresh] }, [], null).digital,
    [starter, fresh, repeat]);
});

test("simultaneous picks can test distinct channels without discarding the other option", () => {
  const first = routeIdea("known", 1, "directory", "Read the county list");
  const second = routeIdea("contrast", 2, "directory", "Visit the studio register");
  const alternative = routeIdea("contrast", 3, "marketplace", "Review open orders");
  const { known, contrast } = selectPossibilities({ possibilities: [first, second, alternative] }, [], null);
  assert.deepEqual(known, [first]);
  assert.deepEqual(contrast, [alternative, second]);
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
    idea("contrast", { access_kind: "already_paid" }),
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
