/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");

const { ExperimentSchema, NOTE_LIMIT } = loader()("@/lib/experiments");
const initial = {
  title: "Rehearsal scheduling",
  description: "Organize weekly rehearsals.",
  next_step: "Will the venue pay for a trial?",
  spoke: false,
  response: "",
  learned: "",
  updated_at: null,
};

function form(changes = {}) {
  const data = new FormData();
  const fields = { spoke: "no", response: "", learned: "", updated_at: "", ...changes };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function setup({ member = true, failed = false } = {}) {
  let row = { ...initial };
  const calls = [], paths = [];
  const load = loader({
    "@/lib/auth": { requireMember() { if (!member) throw Error("Login required"); } },
    "next/cache": { revalidatePath(path) { paths.push(path); } },
    "@/lib/db": {
      saveExperiment(changes, expected) {
        calls.push({ changes, expected });
        if (failed) throw Error("Unavailable");
        if (expected !== row.updated_at) return false;
        row = { ...row, ...changes, updated_at: new Date(calls.length * 1000).toISOString() };
        return true;
      },
    },
  });
  const { saveExperimentAction } = load("@/app/(app)/experiment-actions");
  return { save: saveExperimentAction, calls, paths, read: () => ExperimentSchema.parse(row) };
}

test("progress is independent of the journey and only changes the member's observations", async () => {
  const s = setup();
  assert.deepEqual(s.read(), initial);
  assert.equal(await s.save(form({ learned: "  Check availability  ", title: "Changed" })), "saved");
  const first = s.read();
  assert.equal(first.title, initial.title);
  assert.equal(first.learned, "Check availability");
  assert.equal(first.spoke, false);
  assert.equal(s.calls[0].expected, null);
  assert.equal(await s.save(form({
    spoke: "yes", response: "  Next month  ", learned: "Ask earlier.", updated_at: first.updated_at,
  })), "saved");
  assert.equal(s.read().spoke, true);
  assert.equal(s.read().response, "Next month");
  assert.equal(s.read().learned, "Ask earlier.");
  assert.deepEqual(Object.keys(s.calls[1].changes).sort(), ["learned", "response", "spoke"]);
  assert.deepEqual(s.paths, ["/opportunities", "/opportunities"]);
});

test("a stale experiment update preserves the newer answer", async () => {
  const s = setup();
  assert.equal(await s.save(form({ spoke: "yes", response: "Interested." })), "saved");
  const saved = s.read();
  assert.equal(await s.save(form({ learned: "Old draft" })), "stale");
  assert.deepEqual(s.read(), saved);
  assert.equal(s.paths.length, 2);
});

test("invalid observations never write, and service failures are recoverable", async () => {
  const s = setup({ failed: true });
  const incomplete = form();
  incomplete.delete("updated_at");
  for (const invalid of [incomplete, form({ spoke: "false" }), form({ updated_at: "bad date" }),
    form({ response: "No conversation yet" }), form({ learned: "A".repeat(NOTE_LIMIT + 1) })]) {
    assert.equal(await s.save(invalid), "invalid");
  }
  assert.equal(s.calls.length, 0);
  assert.equal(await s.save(form({ spoke: "yes" })), "failed");
  assert.deepEqual(s.paths, []);
});

test("the experiment action always authenticates before validation or writes", async () => {
  const s = setup({ member: false });
  await assert.rejects(s.save(new FormData()), /Login required/);
  await assert.rejects(s.save(form()), /Login required/);
  assert.equal(s.calls.length, 0);
});

test("the private offer renders before the conversation and editable notes after it", () => {
  const { readFileSync } = require("node:fs");
  const { compileFunction } = require("node:vm");
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const ts = require("typescript");
  const domain = loader()("@/lib/experiments");
  const services = {
    "@/lib/experiments": domain,
    "@/app/(app)/experiment-actions": {},
    "@/components/local-time": { LocalTime: () => null },
    "@/components/ui": { Pill: ({ children }) => children },
  };
  const { outputText } = ts.transpileModule(readFileSync("components/journey/experiments.tsx", "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const ui = {};
  compileFunction(outputText, ["require", "exports"])((id) => services[id] ?? require(id), ui);
  const render = experiment => renderToStaticMarkup(createElement(ui.Experiments, { experiment }));
  const before = render(initial);
  for (const text of [initial.title, initial.description, initial.next_step, domain.EXPERIMENT.add, 'id="experiments"']) {
    assert.ok(before.includes(text));
  }
  const after = render({ ...initial, spoke: true, response: "They asked for scope.",
    learned: "Set a time limit.", updated_at: "2026-01-01T00:00:00Z" });
  assert.ok(after.includes(domain.EXPERIMENT.edit));
  assert.ok(!after.includes(initial.next_step));
  assert.match(after, /They asked for scope\./);
  assert.match(after, /Set a time limit\./);
});

test("the database write checks the version atomically and leaves the private offer untouched", async () => {
  let value = { ...initial };
  const request = {
    select() { return this; },
    eq(column, key) {
      if (column === "key") assert.equal(key, "pilot_experiment");
      else {
        assert.equal(column, "value->>updated_at");
        this.version = key;
      }
      return this;
    },
    is(column, key) { assert.equal(key, null); return this.eq(column, key); },
    update(fields) { this.change = fields.value; return this; },
    maybeSingle() {
      if (!this.change) return { data: { value } };
      if (this.version !== value.updated_at) return { data: null };
      value = this.change;
      return { data: { key: "pilot_experiment" } };
    },
  };
  const { getExperiment, saveExperiment } = loader({
    "@/lib/supabase": {
      must: result => result.data,
      db: () => ({ from(table) { assert.equal(table, "nm_settings"); return Object.create(request); } }),
    },
  })("@/lib/db");
  const first = { spoke: true, response: "Let's try", learned: "Pilot first", title: "Ignore me" };
  const second = { ...first, response: "Later" };
  const results = await Promise.all([saveExperiment(first, null), saveExperiment(second, null)]);
  assert.deepEqual(results, [true, false]);
  const saved = await getExperiment();
  assert.equal(saved.title, initial.title);
  assert.equal(saved.response, first.response);
  assert.equal(await saveExperiment(second, saved.updated_at), true);
  assert.equal((await getExperiment()).response, second.response);
});
