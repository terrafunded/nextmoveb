/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const load = loader();
const { buildThreads } = load("@/lib/threads");
const { KEEP_REASONS, NOT_FOR_ME_REASONS, PART_REASONS } = load("@/lib/vocab");

const stamp = "2026-01-01T00:00:00Z";
const idea = id => ({ id, title: id, status: "ready", kept_at: stamp, ready_at: stamp });
const saved = (id, interest, reasons = [], concerns = []) => ({
  opportunity_id: id, kind: "keep", interest, reasons, concerns, line: "", created_at: stamp,
});
const signal = (short, ideas, reasons) => ({ short, ideas, reasons });
const graph = (opportunities, reactions, signals = []) => buildThreads({
  opportunities, reactions, portrait: { text: "Patterns", signals }, chosenId: null,
});

test("the map preserves each reaction and keeps legacy saves neutral", () => {
  const data = graph(
    [idea("a"), idea("b"), idea("c"), idea("d"), { ...idea("e"), status: "set_aside", kept_at: null }],
    [
      saved("a", "love"), saved("b", "interesting"), saved("c", "partial", [PART_REASONS[2]]),
      { opportunity_id: "d", kind: "keep", reasons: [KEEP_REASONS[0]], created_at: stamp },
      { ...saved("e", "pass", [NOT_FOR_ME_REASONS[1]]), kind: "pass" },
    ],
  );
  assert.deepEqual(data.ideas.map(i => i.reaction), ["I love this", "Interesting", "I like part of it", null, "Not for me"]);
  assert.deepEqual(data.ideas.map(i => i.state), ["keep", "keep", "keep", "keep", "pass"]);
  assert.equal(data.reasons.length, 3);
  assert.equal(data.reacted, 5);
});

test("a partial save can carry a positive task and a distinct concern without a pass", () => {
  const pull = PART_REASONS[0];
  const concern = NOT_FOR_ME_REASONS[0];
  const data = graph(
    [idea("a"), idea("b")],
    [saved("a", "partial", [pull, pull, concern, "invalid"], [concern, concern, pull]),
      saved("b", "interesting", [pull])],
    [signal("One pattern", ["a", "a"], [pull, concern])],
  );
  assert.deepEqual(data.reasons.map(r => [r.key, r.tone, r.count]), [[pull, "pull", 2], [concern, "concern", 1]]);
  assert.deepEqual(data.links.map(l => [l.idea, l.tone]), [["a", "pull"], ["a", "concern"], ["b", "pull"]]);
  assert.deepEqual(data.patterns, [{ text: "One pattern", reasons: [pull, concern], via: ["a"], direct: [], weight: 1 }]);
});

test("only cited reactions back a pattern, and a direct thread requires a written line", () => {
  const pull = PART_REASONS[1];
  const data = graph(
    [idea("a"), idea("b"), idea("c"), { ...idea("d"), kept_at: null }],
    [
      saved("a", "love", [pull]),
      { ...saved("b", "partial"), line: "I would enjoy the scheduling." },
      { ...saved("c", "interesting"), line: "  " },
      { ...saved("d", "pass", [NOT_FOR_ME_REASONS[0]]), kind: "pass", line: "Old reaction" },
    ],
    [
      signal("Unrelated reason", ["c"], [pull]),
      signal("Missing reference", ["missing"], [pull]),
      signal("Missing reference", [], [pull]),
      signal("Waiting for review", ["d"], []),
      signal("Scheduling", ["b", "b"], []),
      signal("Actual task", ["a"], [pull, KEEP_REASONS[0]]),
    ],
  );
  assert.deepEqual(data.patterns, [
    { text: "Scheduling", reasons: [], via: [], direct: ["b"], weight: 1 },
    { text: "Actual task", reasons: [pull], via: ["a"], direct: [], weight: 1 },
  ]);
  assert.equal(data.links.length, 1);
  assert.equal(data.ideas.find(i => i.id === "d").reaction, null);
});

test("a later reaction replaces earlier reasons, concerns and interest on the map", () => {
  const recent = { ...saved("a", "interesting", [KEEP_REASONS[2]]), created_at: "2026-01-02T00:00:00Z" };
  const previous = saved("a", "partial", [PART_REASONS[3]], [NOT_FOR_ME_REASONS[2]]);
  const data = graph([idea("a")], [recent, previous], [signal("Old interest", ["a"], previous.reasons)]);
  assert.deepEqual(data.patterns, []);
  assert.equal(data.ideas[0].reaction, "Interesting");
  assert.deepEqual(data.reasons.map(r => r.key), recent.reasons);
});
