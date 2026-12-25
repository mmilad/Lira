import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLira, defineWriter, portableV1 } from "../../api/plugin.mjs";
import { typescript, convert as legacyTs } from "../../api/typescript.mjs";
import { python, convert as legacyPy } from "../../api/python.mjs";
import { convert as root } from "../../api/index.mjs";
import { createAPI, createDispatcher } from "../../api/conversion.mjs";
import { builtinAdapter } from "../../api/builtin-adapter.mjs";
import { createRegistry, defineLanguage } from "../../api/language-registry.mjs";
import { liraLanguage, typescriptLanguage, pythonLanguage } from "../../api/languages.mjs";
import { importTypeScript, importJSON, emit } from "../../tools/bidirectional/index.mjs";
import { importPython, emitPython } from "../../tools/bidirectional/python.mjs";

const lira = { from: "lira", source: "module m\ndefine function twice(x: number) -> number\n  return x * 2" };
const ts = { from: "ts", source: "function twice(x: number): number { return x * 2; }" };
const py = { from: "py", source: "def twice(x: float) -> float:\n    return x * 2.0\n" };
const reports = ["ir", "json", "description", "facts", "keywords"];

// Real services that record every call.
function counted() {
  const calls = [];
  const spy = (name, f) => (...args) => { calls.push(name); return f(...args); };
  const tsAPI = createAPI({ importTypeScript: spy("ts.read", importTypeScript), importJSON: spy("ts.json", importJSON), emit: spy("ts.emit", emit) });
  const pyAPI = createAPI(undefined, { importPython: spy("py.read", importPython), emitPython: spy("py.emit", emitPython) });
  return { calls, plugins: [builtinAdapter("typescript", tsAPI), builtinAdapter("python", pyAPI)] };
}

test("each language owns its reader and its writer", () => {
  const roles = [liraLanguage, typescriptLanguage(), pythonLanguage()].map(l => [l.id, l.reader.from, l.writers.map(w => w.target)]);
  assert.deepEqual(roles, [["lira", "lira", ["lira", ...reports]], ["typescript", "ts", ["ts"]], ["python", "py", ["py"]]]);
});

test("the target selects the writer, whatever the input language", () => {
  const used = [];
  const watch = language => defineLanguage({ ...language,
    writers: language.writers.map(w => ({ ...w, write(context) { used.push(`${context.profile}>${w.target}`); return w.write(context); } })) });
  const dispatcher = createDispatcher([liraLanguage, typescriptLanguage({ importTypeScript, importJSON, emit }), pythonLanguage({ importPython, emitPython })].map(watch));
  for (const [input, profile] of [[lira, "portable"], [ts, "typescript"], [py, "python"]]) {
    used.length = 0;
    const result = dispatcher.write(dispatcher.read(input), { target: ["py", "lira", "ts"] });
    assert.equal(result.ok, true, JSON.stringify(result.issues));
    assert.deepEqual(result.files.map(f => f.target), ["py", "lira", "ts"]);
    assert.deepEqual(used, ["py", "lira", "ts"].map(target => `${profile}>${target}`));
  }
  // Removing one writer removes that target for every input, and only that one.
  const { writers, ...readerOnly } = typescriptLanguage({ importTypeScript, importJSON, emit });
  const without = createDispatcher([liraLanguage, defineLanguage(readerOnly), pythonLanguage()]);
  for (const input of [lira, ts]) {
    assert.equal(without.write(without.read(input), { target: "ts" }).issues.at(-1).code, "invalid-request");
    assert.equal(without.write(without.read(input), { target: "py" }).ok, true);
  }
});

test("one source read serves every target and only the owning parser runs", () => {
  const external = defineWriter({ id: "names", accepts: portableV1, supports: portableV1.features,
    emit: ({ ir }) => ({ files: [{ name: "names.txt", code: ir.body[0].name }] }) });
  const { calls, plugins } = counted();
  const host = createLira({ plugins: [...plugins, external] });
  const target = ["py", "ts", "lira", "names", ...reports];
  host.convert(ts, { target, sourceMap: true });
  assert.equal(calls.filter(c => c === "ts.read").length, 1);
  assert.equal(calls.some(c => c.startsWith("py.") || c === "ts.json"), false);
  calls.length = 0;
  host.convert(py, { target, sourceMap: true });
  assert.equal(calls.filter(c => c === "py.read").length, 1);
  assert.equal(calls.some(c => c.startsWith("ts.")), false);
  calls.length = 0;
  assert.equal(host.convert(lira, { target }).ok, true);
  assert.deepEqual(calls, []);
});

test("JSON goes to the reader of its own source profile", () => {
  const { calls, plugins } = counted();
  const host = createLira({ plugins }), scopedTs = createLira({ plugins: [typescript] }), scopedPy = createLira({ plugins: [python] });
  const saved = (convert, input) => ({ from: "json", source: convert(input, { target: "json" }).files[0].code });
  const documents = { lira: saved(root, lira), ts: saved(legacyTs, ts), py: saved(legacyPy, py) };
  for (const [name, own] of [["lira", []], ["ts", ["ts.json"]], ["py", ["py.emit"]]]) {
    calls.length = 0;
    assert.equal(host.convert(documents[name], { target: "ir" }).ok, true);
    assert.deepEqual(calls, own);
  }
  assert.equal(scopedPy.convert(documents.ts, { target: "ts" }).issues[0].code, "requires-typescript");
  assert.equal(scopedTs.convert(documents.py, { target: "py" }).issues[0].code, "requires-python");
  assert.equal(host.convert({ from: "json", source: "{" }, { target: "ts" }).issues[0].blocking, true);
});

test("a scope without optional parsers writes every target and names the missing reader", () => {
  const bare = createLira();
  assert.deepEqual(bare.convert(lira, { target: ["ts", "py", "lira"] }), root(lira, { target: ["ts", "py", "lira"] }));
  assert.equal(bare.convert(lira, { target: ["ts", "py", "lira"] }).ok, true);
  assert.equal(bare.convert(ts, { target: "ts" }).issues[0].code, "requires-typescript");
  assert.equal(bare.convert(py, { target: "py" }).issues[0].code, "requires-python");
  // A static import of an optional parser would break installs without it.
  for (const file of ["language-registry", "languages", "conversion", "builtin-adapter", "plugin-host"]) {
    const code = readFileSync(new URL(`../../api/${file}.mjs`, import.meta.url), "utf8");
    assert.doesNotMatch(code, /from "(typescript|@lezer|node:|[^"]*bidirectional\/(index|python|compiler|import)\.mjs)/, file);
  }
});

test("fake, unregistered and duplicate definitions refuse", () => {
  assert.throws(() => createRegistry([{ ...liraLanguage }]), /Unregistered/);
  assert.throws(() => createRegistry([liraLanguage, liraLanguage]), /Duplicate language/);
  assert.throws(() => createRegistry([liraLanguage, defineLanguage({ id: "x", reader: { from: "lira", read() {} } })]), /Duplicate source reader/);
  assert.throws(() => createRegistry([liraLanguage, defineLanguage({ id: "x", writers: liraLanguage.writers })]), /Duplicate target writer/);
  assert.throws(() => defineLanguage({ id: "x", reader: { from: "x" } }), /Invalid language reader/);
  assert.throws(() => defineLanguage({ id: "x", writers: [{ target: "x", extension: "x" }] }), /Invalid language writer/);
  assert.throws(() => createLira({ plugins: [{ ...typescript }] }), TypeError);
  assert.throws(() => createLira({ plugins: [typescriptLanguage()] }), TypeError);
  assert.throws(() => createLira({ plugins: [liraLanguage] }), TypeError);
  // An API has only the readers its own parsers provide.
  const tsOnly = createAPI({ importTypeScript, importJSON, emit });
  for (const id of ["python", "lira", "constructor"]) assert.throws(() => builtinAdapter(id, tsOnly), /Unregistered/);
});
