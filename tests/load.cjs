// Load the project's server TypeScript in isolation with per-test service doubles.
/* eslint-disable @typescript-eslint/no-require-imports */
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { compileFunction } = require("node:vm");
const ts = require("typescript");

const compiled = new Map();

function loader(overrides = {}) {
  const modules = { "server-only": {}, ...overrides };
  function load(id) {
    if (Object.hasOwn(modules, id)) return modules[id];
    if (!id.startsWith("@/")) return require(id);
    const filename = path.join(__dirname, "..", id.slice(2) + ".ts");
    if (!compiled.has(id)) {
      const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
      });
      compiled.set(id, compileFunction(outputText, ["require", "exports"], { filename }));
    }
    const exports = (modules[id] = {});
    compiled.get(id)((name) =>
      load(name.startsWith(".") ? path.posix.join(path.posix.dirname(id), name) : name), exports);
    return exports;
  }
  return load;
}

module.exports = { loader };
