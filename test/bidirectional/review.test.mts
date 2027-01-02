// Regression cases from the independent review of December 2026 (LIRA-56),
// widened to the class of each finding. The reviewer's own file runs as
// test/review/lira-review.test.mts.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "../../api/typescript.mts";
import type { Result } from "../../api/index.mts";

const blockers = (r: Result, target: string) => r.issues.filter(i => i.blocking && i.target === target).map(i => i.keyword ?? i.code);
const out = (r: Result, target: string) => r.files.find(f => f.target === target)?.code ?? null;

test("unsupported portable type-only and deferred module syntax never becomes a runtime import or export", () => {
  for (const source of [
    "class P {}\nexport { type P };",
    "class P {}\nconst q = 1;\nexport { type P, q };",
    "interface A {}\nexport type { A };",
    'import { type T } from "./t";\nexport function f(x: T): void {}',
    'import type { T } from "./t";\nexport function f(x: T): void {}',
    'import defer * as foo from "./foo";\nexport function f() { return foo.x; }',
  ]) {
    const r = convert({ from: "ts", source }, { target: ["ts", "py", "lira"] });
    assert.ok(r.ir, source);
    assert.equal(out(r, "py"), null, source);
    assert.equal(out(r, "lira"), null, source);
    // LIRA-102/103: type-only imports and exports are modeled with the
    // ts.import.type and ts.export.type keywords.
    assert.ok(blockers(r, "py").some(k => /^ts\.syntax\.(Export|Import)Declaration$|^ts\.(import|export)\.type$/.test(k)), source);
    // TypeScript output keeps the exact text.
    const ts = out(r, "ts");
    const line = source.split("\n").find(l => /^(import|export) /.test(l) && !/function/.test(l));
    assert.ok(ts && line && ts.includes(line), source);
  }
});

test("Python imports used only in annotations are deferred, runtime uses stay eager", () => {
  const source = 'module m\nimport T from "./t"\nimport U from "./u"\nimport V from "./v"\n' +
    "define function f(x: T) -> list[T?]\n  return list(x)\n" +
    "define function g() -> U\n  return construct U()\n";
  const r = convert({ from: "lira", source }, { target: ["py"] });
  const py = out(r, "py");
  assert.ok(py);
  assert.match(py, /^from typing import TYPE_CHECKING$/m);
  assert.match(py, /^if TYPE_CHECKING:\n    from \.t import T$/m);
  assert.match(py, /^from \.u import U$/m);
  // An unused import keeps its only effect: loading the module.
  assert.match(py, /^from \.v import V$/m);
});

test("optional receivers are never lowered to the print and append builtins", () => {
  for (const source of [
    'export function f(): void { console?.log("x") }',
    "export function f(xs: number[]): void { xs?.push(5) }",
    "export function f(o: { xs: number[] } | null): void { o?.xs.push(5) }",
  ]) {
    const r = convert({ from: "ts", source }, { target: ["ts", "py"] });
    assert.equal(out(r, "py"), null, source);
    const ts = out(r, "ts");
    assert.ok(ts);
    assert.match(ts, /\?\./, source);
  }
  // The plain spellings still lower.
  const plain = convert({ from: "ts", source: "export function f(xs: number[]): void { xs.push(5); console.log(xs[0]) }" }, { target: ["py"] });
  const plainPy = out(plain, "py");
  assert.ok(plainPy);
  assert.match(plainPy, /xs\.append\(5\.0\)/);
  assert.match(plainPy, /print\(/);
});

test("an async main runs under asyncio and generated helper names stay reserved", () => {
  const r = convert({ from: "lira", source: 'module m\ndefine export async function main()\n  call print("hi")' }, { target: ["py"], entry: true });
  const py = out(r, "py");
  assert.ok(py);
  assert.match(py, /_lira_asyncio\.run\(main\(\)\)/);
  for (const name of ["_lira_str", "_lira_div", "_lira_future", "TYPE_CHECKING"]) {
    const bad = convert({ from: "lira", source: `module m\ndefine function ${name}() -> number\n  return 1` }, { target: ["ts"] });
    assert.ok(bad.issues.some(i => i.code === "reserved-name"), name);
  }
});

test("TypeScript writes nullable element types with parentheses and reads them back", () => {
  const source = "module m\ndefine function f(xs: list[list[string?]?]) -> list[number?]\n  return list(null)";
  const ts = out(convert({ from: "lira", source }, { target: ["ts"] }), "ts");
  assert.ok(ts);
  assert.match(ts, /xs: \(\(string \| null\)\[\] \| null\)\[\]\): \(number \| null\)\[\]/);
  const back = out(convert({ from: "ts", source: ts }, { target: ["lira"] }), "lira");
  assert.ok(back);
  assert.equal(back.trim(), source);
});
