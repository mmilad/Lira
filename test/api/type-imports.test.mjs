// LIRA-102: TypeScript type-only imports. `import type { T }` (whole clause)
// is erased together with its module load; `import { type T }` loads the
// module even when every item is a type; `import { type T, x }` keeps x.
// The compiler output below is evidence only: it is transpiled, never run.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, resolveProject, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript } from "../../tools/bidirectional/index.mjs";
import { compileProject } from "../../tools/ts_project_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
// Pinned semantics: NodeNext ESM with verbatimModuleSyntax (no type check, no execution).
const importLines = source => ts.transpileModule(source, { fileName: "input.mts", compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, verbatimModuleSyntax: true,
} }).outputText.split("\n").filter(l => l.startsWith("import"));

test("whole-clause, per-item, aliased and namespace type imports keep their exact form", () => {
  const source = 'import type { A, B as C } from "./t.js"\nimport { type D, x, type E as F } from "./m.js"\nimport type * as ns from "./n.js"\n' +
    "export function f(v: number): number {\n  return x(v)\n}\n";
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  assert.deepEqual(r.ir.body.slice(0, 3), [
    { op: "import", source: "./t.js", style: "named", typeOnly: true, items: [{ name: "A", alias: null }, { name: "B", alias: "C" }] },
    { op: "import", source: "./m.js", style: "named", items: [{ name: "D", alias: null, typeOnly: true }, { name: "x", alias: null }, { name: "E", alias: "F", typeOnly: true }] },
    { op: "import", source: "./n.js", style: "namespace", typeOnly: true, alias: "ns" },
  ]);
  assert.equal(slice(source, r.spans["/body/0/items/1"]), "B as C");
  assert.equal(slice(source, r.spans["/body/1/items/2"]), "type E as F");
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  for (const line of ['import type { A, B as C } from "./t.js";', 'import { type D, x, type E as F } from "./m.js";', 'import type * as ns from "./n.js";'])
    assert.ok(trip.code.includes(line), line);
  // JSON regeneration keeps the flags.
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  // `import type { type A }` is a TypeScript error and is not modeled.
  const bad = importTypeScript('import type { type A } from "./a.js"\n');
  assert.ok(!bad.ir || bad.ir.body[0].op === "opaque");
});

test("compiler emit erases a whole clause, keeps the module load for per-item types and keeps values", () => {
  const source = 'import type { A } from "./t.js"\nimport { type D } from "./p.js"\nimport { type E, x } from "./m.js"\nexport const k: number = 1\n';
  const expected = ['import {} from "./p.js";', 'import { x } from "./m.js";'];
  assert.deepEqual(importLines(source), expected);
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.deepEqual(importLines(trip.code), expected);
});

const files = extra => resolveProject({ entry: "a.ts", files: extra });
const valueLinks = p => p.links.filter(l => !l.lane);

test("whole-clause type imports form no runtime edge or cycle", () => {
  const p = files({
    "a.ts": 'import type { B } from "./b.js"\nexport interface A {\n  b: B\n}\n',
    "b.ts": 'import type { A } from "./a.js"\nexport interface B {\n  a: A\n}\n',
  });
  assert.deepEqual(p.issues, []);
  assert.deepEqual(p.edges.map(e => [e.from, e.status, e.to, e.lane]), [["a.ts", "resolved", "b.ts", "type"], ["b.ts", "resolved", "a.ts", "type"]]);
  assert.deepEqual(p.links, [
    { from: "a.ts", at: "/body/0/items/0", name: "B", to: "b.ts", binding: "export", imported: "B", declaration: "/body/1", lane: "type", meaning: "type" },
    { from: "b.ts", at: "/body/0/items/0", name: "A", to: "a.ts", binding: "export", imported: "A", declaration: "/body/1", lane: "type", meaning: "type" },
  ]);
  assert.deepEqual(p.reachable, ["a.ts"]);
  assert.deepEqual(importLines('import type { B } from "./b.js"\nexport const k: number = 1\n'), []);
});

test("an ordinary clause of only type items loads the module: a runtime cycle without value links", () => {
  const p = files({
    "a.ts": 'import { type B } from "./b.js"\nexport interface A {\n  b: B\n}\n',
    "b.ts": 'import { type A } from "./a.js"\nexport interface B {\n  a: A\n}\n',
  });
  assert.deepEqual(p.edges.map(e => [e.from, e.status, e.to, e.lane]), [["a.ts", "resolved", "b.ts", undefined], ["b.ts", "resolved", "a.ts", undefined]]);
  assert.deepEqual(p.issues.map(i => [i.file, i.code, i.cycle]), [["a.ts", "import-cycle", ["a.ts", "b.ts"]]]);
  assert.deepEqual(valueLinks(p), []);
  assert.deepEqual(p.links.map(l => [l.from, l.name, l.lane, l.meaning, l.declaration]), [["a.ts", "B", "type", "type", "/body/1"], ["b.ts", "A", "type", "type", "/body/1"]]);
  assert.deepEqual(p.reachable, ["a.ts", "b.ts"]);
  assert.deepEqual(importLines('import { type B } from "./b.js"\nexport const k: number = 1\n'), ['import {} from "./b.js";']);
});

test("a mixed import keeps its value link and adds a type link", () => {
  const p = files({
    "a.ts": 'import { type T, x } from "./v.js"\nexport function g(): number {\n  return x()\n}\n',
    "v.ts": "export interface T {\n  a: number\n}\nexport function x(): number {\n  return 1\n}\n",
  });
  assert.deepEqual(p.issues, []);
  assert.deepEqual(p.edges.map(e => [e.status, e.to, e.lane]), [["resolved", "v.ts", undefined]]);
  assert.deepEqual(p.links, [
    { from: "a.ts", at: "/body/0/items/0", name: "T", to: "v.ts", binding: "export", imported: "T", declaration: "/body/0", lane: "type", meaning: "type" },
    { from: "a.ts", at: "/body/0/items/1", name: "x", to: "v.ts", binding: "export", imported: "x", declaration: "/body/1" },
  ]);
  assert.deepEqual(p.reachable, ["a.ts", "v.ts"]);
});

test("classes serve both lanes, a type and a value may share a name, and typeof reaches a value", () => {
  const p = files({
    "a.ts": 'import type { C, Foo, x } from "./d.js"\nimport { C as K, Foo as Bar } from "./d.js"\n',
    "d.ts": "export class C {\n}\nexport interface Foo {\n  a: number\n}\nexport const Foo: number = 1\nexport function x(): number {\n  return 1\n}\n",
  });
  // The type-only Foo may name the interface or, through typeof, the const:
  // it is not verified. The value import Foo can only be the const.
  assert.deepEqual(p.issues.map(i => [i.file, i.code, i.path, i.blocking, i.to]), [["a.ts", "import-unverified", "/body/0/items/1", false, "d.ts"]]);
  assert.deepEqual(p.links.map(l => [l.name, l.declaration, l.lane ?? "value", l.meaning ?? null]), [
    ["C", "/body/0", "type", "both"], ["x", "/body/3", "type", "value"],
    ["K", "/body/0", "value", null], ["Bar", "/body/2", "value", null],
  ]);
  // Only the type-only declaration edge stays out of the runtime graph.
  assert.deepEqual(p.edges.map(e => e.lane), ["type", undefined]);
});

test("a same-name type and value stay unverified for type-only imports, under typeof and plain type use", () => {
  const defs = "export interface Foo { a: number }\nexport const Foo: number = 1;\nexport class C {}\nexport const only: number = 1;\n";
  const sources = {
    "defs.ts": defs,
    // Valid strict NodeNext code: typeof reaches the const, a plain use the interface.
    "shape.ts": "import type { Foo } from './defs.js';\nexport type Shape = typeof Foo;\n",
    "use.ts": "import type { Foo } from './defs.js';\nexport type Use = Foo;\n",
    "item.ts": "import { type Foo } from './defs.js';\nexport type Item = typeof Foo;\n",
    // Controls: a single dual class, a single value through typeof, the value lane of the pair.
    "dual.ts": "import type { C, only } from './defs.js';\nexport type Dual = { c: C; o: typeof only };\n",
    "value.ts": "import { Foo } from './defs.js';\nexport const n: number = Foo;\n",
  };
  assert.deepEqual(compileProject(sources, { verbatimModuleSyntax: true }).diagnostics, []);
  const p = resolveProject({ files: sources, entry: "shape.ts" });
  assert.deepEqual(p.issues.map(i => [i.file, i.code, i.path, i.blocking, i.to]), [
    ["item.ts", "import-unverified", "/body/0/items/0", false, "defs.ts"],
    ["shape.ts", "import-unverified", "/body/0/items/0", false, "defs.ts"],
    ["use.ts", "import-unverified", "/body/0/items/0", false, "defs.ts"],
  ]);
  assert.deepEqual(p.links.map(l => [l.from, l.name, l.declaration, l.lane ?? "value", l.meaning ?? null]), [
    ["dual.ts", "C", "/body/2", "type", "both"], ["dual.ts", "only", "/body/3", "type", "value"],
    ["value.ts", "Foo", "/body/1", "value", null],
  ]);
  // No type-only import creates a runtime link or edge; the per-item clause still loads defs.ts.
  assert.deepEqual(p.edges.map(e => [e.from, e.lane]), [["dual.ts", "type"], ["item.ts", undefined], ["shape.ts", "type"], ["use.ts", "type"], ["value.ts", undefined]]);
});

test("a per-item opaque same-name type does not fall back to a known value either", () => {
  const p = files({
    "a.ts": 'import { type X } from "./both.js"\n',
    "both.ts": "export type X<in T> = { consume: (x:T)=>void };\nexport const X: number = 1;\n",
  });
  assert.deepEqual(p.issues.map(i => [i.code, i.path, i.blocking]), [["import-unverified", "/body/0/items/0", false]]);
  assert.deepEqual(p.links, []);
});

test("a value import of a type is reported without a value link; opaque and missing targets are not guessed", () => {
  const wrong = files({ "a.ts": 'import { I } from "./i.js"\n', "i.ts": "export interface I {\n  a: number\n}\n" });
  assert.deepEqual(wrong.issues.map(i => [i.file, i.code, i.path, i.blocking]), [["a.ts", "import-type-as-value", "/body/0/items/0", false]]);
  assert.deepEqual(wrong.links, []);
  const opaque = files({ "a.ts": 'import type { X } from "./o.js"\n', "o.ts": "export type X<in T> = { consume: (x:T)=>void };\n" });
  assert.deepEqual(opaque.issues.map(i => [i.file, i.code, i.blocking]), [["a.ts", "import-unverified", false]]);
  assert.deepEqual(opaque.links, []);
  const missing = files({ "a.ts": 'import type { Gone } from "./gone.js"\nimport { type Lost } from "./o.js"\n', "o.ts": "export const k: number = 1\n" });
  assert.deepEqual(missing.issues.map(i => [i.code, i.path, i.blocking]), [["import-missing", "/body/0", true], ["import-not-exported", "/body/1/items/0", true]]);
  assert.deepEqual(missing.edges.map(e => [e.status, e.lane]), [["missing", "type"], ["resolved", undefined]]);
  assert.deepEqual(missing.links, []);
});

test("Lira and Python refuse type-only imports at their paths", () => {
  const source = 'import type { A } from "./t.js"\nimport { type B, x } from "./m.js"\nexport const k: number = 1\n';
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    assert.deepEqual(r.issues.filter(i => i.target === target && i.keyword === "ts.import.type").map(i => i.path), ["/body/0", "/body/1/items/0"], target);
  }
});

test("verbatim NodeNext type namespaces retain compiler diagnostics across native reprints", () => {
  const sources = {
    "defs.ts": "export type Alias = { a: number };\nexport interface Face { a: number }\nexport const Face: number = 1;\nexport class C {}\nexport const value: number = 1;\n",
    "ok.ts": "import type { Alias, Face, C, value } from './defs.js';\nimport { type Alias as A, Face as f, C as K } from './defs.js';\nexport type Shape = { a: Alias; f: Face; c: C; v: typeof value; m: A };\nexport const n: number = f;\nexport const k: K = new K();\n",
    "wrong.ts": "import { Alias } from './defs.js';\nimport type { value } from './defs.js';\nexport const result = value;\n",
  };
  const emit = Object.fromEntries(Object.entries(sources).map(([file, source]) => {
    const result = convert({ from: "ts", source }, { target: ["ts"] });
    const output = result.files.find(f => f.target === "ts");
    assert.ok(output, file);
    return [file, output.code];
  }));
  const checked = input => compileProject(input, { verbatimModuleSyntax: true }).diagnostics;
  const before = checked(sources), after = checked(emit);
  assert.deepEqual(before.map(d => [d.file, d.code]), [["wrong.ts", 1484], ["wrong.ts", 1361]]);
  assert.deepEqual(after.map(d => d.canonical), before.map(d => d.canonical));
  const graph = resolveProject({ files: sources, entry: "ok.ts" });
  assert.ok(graph.links.some(l => l.from === "ok.ts" && l.name === "value" && l.lane === "type" && l.meaning === "value"));
  assert.ok(!graph.links.some(l => l.from === "wrong.ts" && l.name === "Alias"));
});

test("an opaque same-name type does not fall back to a known unrelated value", () => {
  const p = files({
    "a.ts": 'import type { X } from "./both.js"\n',
    "both.ts": "export type X<in T> = { consume: (x:T)=>void };\nexport const X: number = 1;\n",
  });
  assert.deepEqual(p.issues.map(i => [i.code, i.blocking]), [["import-unverified", false]]);
  assert.deepEqual(p.links, []);
});

test("an opaque same-name value also prevents a proven interface from being guessed", () => {
  const sources = {
    "a.ts": 'import type { X } from "./both.js"\nexport type Shape = typeof X;\n',
    "both.ts": "export interface X { a: number }\nexport function X<const T extends number>(x: T): T { return x }\n",
  };
  assert.deepEqual(compileProject(sources, { verbatimModuleSyntax: true }).diagnostics, []);
  const p = files(sources);
  assert.deepEqual(p.links, []);
  assert.deepEqual(p.issues.map(i => [i.code, i.opaque, i.blocking]), [["import-unverified", ["/body/1"], false]]);
});
