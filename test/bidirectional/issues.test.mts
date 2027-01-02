import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { importDSL, importJSON, importTypeScript, emit, roundTrip } from "../../tools/bidirectional/index.mts";
import { preview, previewJSON } from "../../playground/preview.mts";
import { previewTypeScript } from "../../playground/typescript.mts";
import casesJson from "./cases.json" with { type: "json" };
import baselineJson from "./diagnostics.json" with { type: "json" };
import type { AuthoredDiagnostic } from "../helpers/test-types.mts";

const catalog = casesJson as { id: string; source: string }[];
const baseline = baselineJson as Record<string, AuthoredDiagnostic[]>;

type Issue = {
  code?: string; origin?: string; severity?: string; blocking?: boolean; message?: string;
  target?: string; path?: string; keyword?: string; tsCode?: number; line?: number; column?: number;
  start?: number; end?: number;
};
type Unit = { ir: unknown; issues: Issue[]; source?: string; diagnostics?: AuthoredDiagnostic[]; jsonSource?: string };

test("separate invalid input, unsupported syntax and target refusal", () => {
  const rows: [Unit, string, string][] = [
    [importDSL("module m\nreturn 1") as Unit, "invalid-lira", "lira"],
    [importJSON("{") as Unit, "invalid-json", "json"],
    [importJSON("{}") as Unit, "invalid-json-ir", "json"],
    [importJSON('{"version":99}') as Unit, "unsupported-ir-version", "json"],
    [importTypeScript("function {") as Unit, "ts-syntax", "typescript"],
    [importTypeScript("// @ts-nocheck\nfunction f() {}") as Unit, "unsupported-typescript", "typescript"],
  ];
  for (const [result, code, origin] of rows) {
    assert.equal(result.ir, null);
    const [issue] = result.issues;
    assert.equal(issue.code, code);
    assert.equal(issue.origin, origin);
    assert.equal(issue.severity, "error");
    assert.equal(issue.blocking, true);
    assert.ok(issue.message);
  }
  assert.equal((previewJSON("{").issues[0] as { code?: string }).code, "invalid-json");
  // An omitted parameter type has no Lira spelling, so Python (via Lira) refuses.
  const source = 'function f(x) { return "hello" }';
  const unit = importTypeScript(source) as Unit;
  const output = emit(unit.ir, "py") as { code: string | null; issues: Issue[] };
  assert.equal(output.code, null);
  const [refusal] = output.issues;
  assert.equal(refusal.code, "unsupported-output");
  assert.equal(refusal.target, "py");
  assert.equal(refusal.path, "/body/0/params/0/type");
  assert.equal(refusal.keyword, "ts.annotation.omitted");
  assert.equal(refusal.blocking, true);
  assert.ok(previewTypeScript(source).outputs);
  assert.deepEqual(previewTypeScript(source).outputs?.py.issues, output.issues);
  assert.deepEqual((emit(unit.ir, "ts") as { issues: Issue[] }).issues.map(i => [i.blocking, i.tsCode]), [[false, 7006]]);
});

test("UTF-16 spans survive astral characters, CRLF and non-ASCII text", () => {
  const lira = 'module m\r\ndefine function f()\r\n  call print("☃🙂", missing)';
  const ts = 'function f() {\r\n  return "☃🙂" + missing\r\n}';
  for (const [source, unit, line] of [[lira, importDSL(lira) as Unit, 3], [ts, importTypeScript(ts) as Unit, 2]] as const) {
    assert.equal(unit.source, source);
    const [d] = unit.issues;
    assert.equal(d.line, line);
    assert.equal(d.column, source.split("\r\n")[line - 1].indexOf("missing") + 1);
    assert.equal(d.start, source.indexOf("missing"));
    assert.equal(source.slice(d.start, d.end), "missing");
    assert.ok(d.path?.startsWith("/body/0/body/0"));
  }
  assert.deepEqual(preview(lira).issues, (importDSL(lira) as Unit).issues);
  // D059: syntax without a portable form keeps its span, which locates the
  // target refusal in the original source. LIRA-118 (D117): optional access
  // is a TypeScript-only chain now (it was opaque text), refused as ts.chain.
  const bad = 'function f(): string {\n  return "🙂" + x?.name\n}';
  const result = roundTrip(bad, undefined) as { ok: boolean; issues: Issue[]; before: { ir: unknown; spans: Record<string, { start: number; end: number }> } };
  assert.ok(result.ok);
  assert.deepEqual(result.issues.map(i => [i.blocking, i.tsCode]), [[false, 2304]]);
  const [refusal] = (emit(result.before.ir, "py") as { issues: Issue[] }).issues;
  assert.equal(refusal.keyword, "ts.chain");
  assert.ok(refusal.path);
  const span = result.before.spans[refusal.path];
  assert.equal(span.start, bad.indexOf("x?."));
  assert.equal(bad.slice(span.start, span.end), "x?.name");
});

test("JSON errors retain the document and IR path without inventing JSON offsets", () => {
  const imported = importDSL("module m\ndefine function f() -> number\n  return 42") as { ir: { body: { body: { value: unknown }[] }[] } };
  const { ir } = imported;
  ir.body[0].body[0].value = { kind: "ref", name: "missing" };
  const doc = JSON.stringify({ version: 1, ir });
  const result = importJSON(doc) as Unit;
  assert.equal(result.jsonSource, doc);
  assert.equal(result.ir, null);
  assert.equal(result.issues[0].path, "/body/0/body/0");
  assert.equal(result.issues[0].start, undefined);
  assert.deepEqual(previewJSON(doc).issues, result.issues);
  assert.equal((emit(ir, "py") as { code: string | null }).code, null);
});

test("each compiler diagnostic retains its code and range independently of blocking issues", () => {
  assert.equal(catalog.length, 28);
  for (const { id, source } of catalog) {
    const unit = importTypeScript(source) as Unit;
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
  const cli = fileURLToPath(new URL("../../tools/lira.mts", import.meta.url));
  const failures: [string, string, string[]][] = [
    ["input.json", "{", ["invalid-json"]],
    ["input.ts", "// @ts-nocheck\nfunction f(){ return x }", ["unsupported-typescript"]],
    ["input.ts", "function f(): number { return x?.name }", ["ts-diagnostic", "unsupported-output"]],
    ["input.ts", "function f(){ return missing }", ["ts-diagnostic", "unsupported-output"]],
  ];
  for (const [name, source, codes] of failures) {
    const file = join(dir, name);
    writeFileSync(file, source);
    const run = spawnSync(process.execPath, [cli, "py", file], { encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.equal(run.stdout, "");
    assert.deepEqual((JSON.parse(run.stderr) as { code: string }[]).map(e => e.code), codes);
  }
});
