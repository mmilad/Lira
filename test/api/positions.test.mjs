// LIRA-81 (D084): list and string positions outside [0, length) or not
// integers fail in TypeScript as they do in Python.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const blocking = r => r.issues.filter(i => i.blocking);

function run(body) {
  const source = `module m\ndefine function pick(xs: list[number], i: number) -> number\n  return xs[i]\ndefine function put(xs: list[number], i: number)\n  set xs[i] = 9\ndefine function letter(s: string, i: number) -> string\n  return s[i]\ndefine export function main()\n  call print("before")\n  ${body}\n  call print("after")\n`;
  const r = fromLira({ from: "lira", source }, { target: ["ts", "py"], entry: true });
  assert.deepEqual(r.issues, []);
  const dir = mkdtempSync(path.join(tmpdir(), "lira-pos-"));
  try {
    writeFileSync(path.join(dir, "main.js"), ts.transpileModule(code(r, "ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText);
    writeFileSync(path.join(dir, "main.py"), code(r, "py"));
    const node = spawnSync(process.execPath, [path.join(dir, "main.js")], { encoding: "utf8" });
    const py = spawnSync("python3", ["-I", "-B", path.join(dir, "main.py")], { encoding: "utf8" });
    return { node: [node.stdout, node.status], py: [py.stdout.replace(/\r\n/g, "\n"), py.status] };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("invalid positions stop both runtimes after the same output", () => {
  for (const body of [
    "call print(call pick(list(1, 2), 2))",
    "call print(call pick(list(1, 2), 0.5))",
    "call print(call pick(list(1, 2), 0 - 1))",
    "call put(list(1, 2), 2)",
    "call put(list(1, 2), 1.5)",
    "call print(call letter(\"ab\", 2))",
    "call print(call letter(\"\\ud83d\\ude00\", 2))",
  ]) {
    const { node, py } = run(body);
    assert.deepEqual(node, ["before\n", 1], body);
    assert.equal(py[0], "before\n", body);
    assert.notEqual(py[1], 0, body);
  }
  assert.deepEqual(run("call print(call pick(list(1, 2), 1))").node, ["before\n2\nafter\n", 0]);
});

test("Lira -> TypeScript -> Lira keeps checked positions as index nodes", () => {
  const source = "module m\ndefine function f(grid: list[list[number]], i: number, s: string) -> string\n  set grid[i][0] = grid[0][i]\n  return s[i]\n";
  const lira = fromLira({ from: "lira", source }, { target: ["ts", "ir"] });
  const tsCode = code(lira, "ts");
  assert.match(tsCode, /_lira_put\(_lira_at\(grid, i\), 0, _lira_at\(_lira_at\(grid, 0\), i\)\);/);
  assert.match(tsCode, /return _lira_char\(s, i\);/);
  const back = convert({ from: "ts", source: tsCode }, { target: ["ir", "lira"] });
  assert.deepEqual(blocking(back), []);
  const withoutIds = value => JSON.parse(JSON.stringify(value, (k, v) => k === "id" ? undefined : v));
  assert.deepEqual(withoutIds(back.ir.body), withoutIds(lira.ir.body));
  assert.doesNotMatch(code(back, "lira"), /_lira_/);
});

test("only Lira's exact helper declarations are read as positions", () => {
  const source = "function _lira_at(xs: number[], i: number): number { return xs[0] }\nexport function f(xs: number[]): number { return _lira_at(xs, 1) }\n";
  const r = convert({ from: "ts", source }, { target: ["ir"] });
  assert.equal(r.ir.body[1].body[0].value.kind, "call");
  // TypeScript input printed back as TypeScript keeps its own indexing.
  const plain = convert({ from: "ts", source: "export function g(xs: number[], i: number): number { return xs[i] }\n" }, { target: ["ts"] });
  assert.match(code(plain, "ts"), /return xs\[i\];/);
});
