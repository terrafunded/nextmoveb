/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");
const load = loader();
const { buildReport, buildLog } = load("@/app/(app)/report/data");
const { INTEREST_LABEL } = load("@/lib/vocab");

function reaction(id, kind, interest, day, details = {}) {
  return {
    id: id + day, opportunity_id: id, kind, day, interest, reasons: [], line: "",
    created_at: "2026-01-0" + day + "T12:00:00Z", ...details,
  };
}

const partial = reaction("a", "keep", "partial", 2, {
  reasons: ["Building systems"], concerns: ["Too much cold outreach"], line: "I could automate it.",
});
const input = {
  reactions: [
    reaction("a", "finalist", null, 3),
    reaction("b", "keep", "interesting", 1),
    partial,
    reaction("c", "keep", "love", 1),
    reaction("d", "pass", "pass", 1, { reasons: ["Hard to stand out"] }),
    reaction("e", "keep", null, 1),
  ],
  opportunities: ["a", "b", "c", "d", "e"].map(id => ({
    id, title: "Example " + id, status: id === "a" ? "working" : id === "d" ? "set_aside" : "ready",
  })),
  members: [], visits: [], timeZone: "UTC", journey: {}, portrait: {},
};

test("the four reactions remain distinct and a legacy save has no inferred label", () => {
  const report = buildReport(input);
  assert.equal(report.reacted, 5);
  assert.equal(report.kept.length, 4);
  assert.equal(report.passed.length, 1);
  assert.deepEqual(report.interestCounts, { love: 1, interesting: 1, partial: 1, pass: 1 });
  assert.equal(report.unlabeled, 1);
  assert.equal(report.kept.find(card => card.id === "e").interest, null);
  assert.deepEqual(report.keepReasons, [{ reason: "Building systems", count: 1 }]);
  assert.deepEqual(report.concerns, [{ reason: "Too much cold outreach", count: 1 }]);
  assert.deepEqual(report.passReasons, [{ reason: "Hard to stand out", count: 1 }]);
  const card = report.kept.find(c => c.id === "a");
  assert.ok(card.finalist);
  assert.equal(card.interest, "partial");
  assert.equal(card.line, partial.line);
  assert.equal(card.at, partial.created_at);
});

test("a later decision updates the summary while the log keeps each reaction and its context", () => {
  const later = reaction("a", "pass", "pass", 4);
  const changed = { ...input, reactions: [later, ...input.reactions] };
  const report = buildReport(changed);
  assert.equal(report.reacted, 5);
  assert.deepEqual(report.interestCounts, { love: 1, interesting: 1, partial: 0, pass: 2 });
  assert.deepEqual(report.concerns, []);
  const entries = buildLog(changed);
  const said = entries.find(entry => entry.key === "r-" + partial.id);
  assert.deepEqual(said.concerns, partial.concerns);
  assert.deepEqual(said.reasons, partial.reasons);
  assert.equal(said.quote, partial.line);
  for (const label of Object.values(INTEREST_LABEL)) assert.ok(entries.some(entry => entry.did.includes(label)));
  assert.equal(entries.find(entry => entry.card.id === "e").did, "kept");
});

test("direct promotion after a pass does not attach an obsolete objection to a finalist", () => {
  const report = buildReport({
    ...input, reactions: [reaction("a", "pass", "pass", 1, { reasons: ["Hard to stand out"] }),
      reaction("a", "finalist", null, 3)],
  });
  assert.equal(report.kept[0].interest, null);
  assert.deepEqual(report.keepReasons, []);
  assert.equal(report.unlabeled, 1);
});
