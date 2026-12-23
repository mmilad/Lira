import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { importDSL, importJSON, importTypeScript, emit, roundTrip } from "../../tools/bidirectional/index.mjs";
import { preview, previewJSON } from "../../playground/preview.mjs";
import { previewTypeScript } from "../../playground/typescript.mjs";
import cases from "./cases.json" with { type: "json" };
import baseline from "./diagnostics.json" with { type: "json" };

test("separate invalid input, unsupported syntax and target refusal", () => {
  const cases = [
    [importDSL("module m\nreturn 1"), "invalid-lira", "lira"],
    [importJSON("{"), "invalid-json", "json"],
    [importJSON("{}"), "invalid-json-ir", "json"],
    [importJSON('{"version":99}'), "unsupported-ir-version", "json"],
    [importTypeScript("function {"), "ts-syntax", "typescript"],
    [importTypeScript("// @ts-nocheck\nfunction f() {}"), "unsupported-typescript", "typescript"],
  ];
  for (const [result, code, origin] of cases) {
    assert.equal(result.ir, null);
    const [issue] = result.issues;
    assert.equal(issue.code, code);
    assert.equal(issue.origin, origin);
    assert.equal(issue.severity, "error");
    assert.equal(issue.blocking, true);
    assert.ok(issue.message);
  }
  assert.equal(previewJSON("{").issues[0].code, "invalid-json");
  // An omitted parameter type has no Lira spelling, so Python (via Lira) refuses.
  const source = 'function f(x) { return "hello" }';
  const unit = importTypeScript(source);
  const output = emit(unit.ir, "py");
  assert.equal(output.code, null);
  const [refusal] = output.issues;
  assert.equal(refusal.code, "unsupported-output");
  assert.equal(refusal.target, "py");
  assert.equal(refusal.path, "/body/0/params/0/type");
  assert.equal(refusal.keyword, "ts.annotation.omitted");
  assert.equal(refusal.blocking, true);
  assert.deepEqual(previewTypeScript(source).outputs.py.issues, output.issues);
  assert.deepEqual(emit(unit.ir, "ts").issues.map(i => [i.blocking, i.tsCode]), [[false, 7006]]);
});

test("UTF-16 spans survive astral characters, CRLF and non-ASCII text", () => {
  const lira = 'module m\r\ndefine function f()\r\n  call print("☃🙂", missing)';
  const ts = 'function f() {\r\n  return "☃🙂" + missing\r\n}';
  for (const [source, unit, line] of [[lira, importDSL(lira), 3], [ts, importTypeScript(ts), 2]]) {
    assert.equal(unit.source, source);
    const [d] = unit.issues;
    assert.equal(d.line, line);
    assert.equal(d.column, source.split("\r\n")[line - 1].indexOf("missing") + 1);
    assert.equal(d.start, source.indexOf("missing"));
    assert.equal(source.slice(d.start, d.end), "missing");
    assert.ok(d.path.startsWith("/body/0/body/0"));
  }
  assert.deepEqual(preview(lira).issues, importDSL(lira).issues);
  // D059: syntax without a portable form keeps its span, which locates the
  // target refusal in the original source. LIRA-118 (D117): optional access
  // is a TypeScript-only chain now (it was opaque text), refused as ts.chain.
  const bad = 'function f(): string {\n  return "🙂" + x?.name\n}';
  const result = roundTrip(bad);
  assert.ok(result.ok);
  assert.deepEqual(result.issues.map(i => [i.blocking, i.tsCode]), [[false, 2304]]);
  const [refusal] = emit(result.before.ir, "py").issues;
  assert.equal(refusal.keyword, "ts.chain");
  const span = result.before.spans[refusal.path];
  assert.equal(span.start, bad.indexOf("x?."));
  assert.equal(bad.slice(span.start, span.end), "x?.name");
});

test("JSON errors retain the document and IR path without inventing JSON offsets", () => {
  const { ir } = importDSL("module m\ndefine function f() -> number\n  return 42");
  ir.body[0].body[0].value = { kind: "ref", name: "missing" };
  const doc = JSON.stringify({ version: 1, ir });
  const result = importJSON(doc);
  assert.equal(result.jsonSource, doc);
  assert.equal(result.ir, null);
  assert.equal(result.issues[0].path, "/body/0/body/0");
  assert.equal(result.issues[0].start, undefined);
  assert.deepEqual(previewJSON(doc).issues, result.issues);
  assert.equal(emit(ir, "py").code, null);
});

test("each compiler diagnostic retains its code and range independently of blocking issues", () => {
  assert.equal(cases.length, 28);
  for (const { id, source } of cases) {
    const unit = importTypeScript(source);
    assert.deepEqual(unit.diagnostics, baseline[id], id);
    const observed = unit.issues.filter(d => !d.blocking);
    assert.deepEqual(observed.map(d => [d.tsCode, d.start, d.end, d.message]),
      baseline[id].map(d => [d.code, d.start, d.end, d.message]), id);
    assert.ok(observed.every(d => d.code === "ts-diagnostic" && d.origin === "typescript"));
    assert.equal(unit.issues.some(d => d.blocking), !unit.ir, id);
  }
});

test("CLI failures produce a single JSON issue list on stderr and no partial source", t => {
  const dir = mkdtempSync(join(tmpdir(), "lira-issues-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL("../../tools/lira.mjs", import.meta.url));
  for (const [name, source, codes] of [
    ["input.json", "{", ["invalid-json"]],
    ["input.ts", "// @ts-nocheck\nfunction f(){ return x }", ["unsupported-typescript"]],
    ["input.ts", "function f(): number { return x?.name }", ["ts-diagnostic", "unsupported-output"]],
    ["input.ts", "function f(){ return missing }", ["ts-diagnostic", "unsupported-output"]],
  ]) {
    const file = join(dir, name);
    writeFileSync(file, source);
    const run = spawnSync(process.execPath, [cli, "py", file], { encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.equal(run.stdout, "");
    assert.deepEqual(JSON.parse(run.stderr).map(e => e.code), codes);
  }
});
