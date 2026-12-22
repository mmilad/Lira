// LIRA-104: static TypeScript star re-exports `export * from "./m.js"` and
// whole `export type * from "./m.js"`. Namespace forms (`export * as ns`,
// `export type * as ns`) are LIRA-105. Pinned to TypeScript 5.9.3 NodeNext,
// with and without verbatimModuleSyntax; compiler output is transpiled or
// type checked as a whole map, never run.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, resolveProject, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript } from "../../tools/bidirectional/index.mjs";
import { compileProject, measureProject } from "../../tools/ts_project_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const exportLines = source => ts.transpileModule(source, { fileName: "input.mts", compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, verbatimModuleSyntax: true,
} }).outputText.split("\n").filter(l => l.startsWith("export"));
const diagnostics = (files, verbatimModuleSyntax) => compileProject(files, { verbatimModuleSyntax }).diagnostics.map(d => [d.file, d.code]);
const project = (files, entry) => resolveProject({ files, ...(entry ? { entry } : {}) });
const issues = p => p.issues.map(i => [i.file, i.code, i.path ?? null, i.blocking, ...(i.reason ? [i.reason] : []), ...(i.cycle ? [i.cycle] : [])]);
const linksFrom = (p, file) => p.links.filter(l => l.from === file).map(l => [l.name, l.declaration, l.lane ?? "value", l.meaning ?? null, l.origin ?? null, l.via ?? null]);

test("star and type star re-exports keep their exact form, spans and JSON", () => {
  const source = 'export * from "./a.js"\nexport type * from "./t.js"\nexport const k: number = 1\n';
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  assert.deepEqual(r.ir.body.slice(0, 2), [
    { op: "export", source: "./a.js", style: "star", items: [] },
    { op: "export", source: "./t.js", style: "star", typeOnly: true, items: [] },
  ]);
  assert.equal(slice(source, r.spans["/body/0"]), 'export * from "./a.js"');
  assert.equal(slice(source, r.spans["/body/1"]), 'export type * from "./t.js"');
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  for (const line of ['export * from "./a.js";', 'export type * from "./t.js";']) assert.ok(trip.code.includes(line), line);
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  // Compiler emit: export * loads its module, export type * is erased.
  const expected = ['export * from "./a.js";', "export const k = 1;"];
  assert.deepEqual(exportLines(source), expected);
  assert.deepEqual(exportLines(trip.code), expected);
  // Namespace stars are a separate form (LIRA-105, namespace-reexports.test.mjs).
  for (const source of ['export * as ns from "./a.js"\n', 'export type * as ns from "./a.js"\n']) {
    assert.equal(importTypeScript(source).ir.body[0].style, "namespace", source);
  }
});

const BARREL = {
  "core.ts": "export function f(): number {\n  return 1\n}\nexport interface Shape {\n  a: number\n}\nexport class Box {\n}\n",
  "types.ts": "export interface Only {\n  a: number\n}\nexport const v: number = 2\n",
  "barrel.ts": 'export * from "./core.js"\nexport type * from "./types.js"\n',
  "use.ts": 'import { f, Box } from "./barrel.js"\nimport type { Shape, Only, v } from "./barrel.js"\n' +
    "export const n: number = f()\nexport const b: Box = new Box()\nexport type S = { s: Shape; o: Only; t: typeof v }\n",
};

test("a barrel links each name to its exact terminal declaration; only the value star is a runtime edge", () => {
  assert.deepEqual(diagnostics(BARREL, false), []);
  assert.deepEqual(diagnostics(BARREL, true), []);
  const p = project(BARREL, "use.ts");
  assert.deepEqual(issues(p), []);
  const star = path => [{ file: "barrel.ts", path }];
  assert.deepEqual(linksFrom(p, "use.ts"), [
    ["f", "/body/0", "value", null, { file: "core.ts", declaration: "/body/0", name: "f" }, star("/body/0")],
    ["Box", "/body/0", "value", null, { file: "core.ts", declaration: "/body/2", name: "Box" }, star("/body/0")],
    ["Shape", "/body/0", "type", "type", { file: "core.ts", declaration: "/body/1", name: "Shape" }, star("/body/0")],
    ["Only", "/body/1", "type", "type", { file: "types.ts", declaration: "/body/0", name: "Only" }, star("/body/1")],
    ["v", "/body/1", "type", "value", { file: "types.ts", declaration: "/body/1", name: "v" }, star("/body/1")],
  ]);
  const spans = file => p.modules.find(m => m.file === file).spans;
  assert.equal(slice(BARREL["core.ts"], spans("core.ts")["/body/2"]), "export class Box {\n}");
  assert.equal(slice(BARREL["types.ts"], spans("types.ts")["/body/1"]), "export const v: number = 2");
  assert.deepEqual(p.edges.map(e => [e.from, e.path, e.to, e.lane ?? "runtime"]), [
    ["barrel.ts", "/body/0", "core.ts", "runtime"], ["barrel.ts", "/body/1", "types.ts", "type"],
    ["use.ts", "/body/0", "barrel.ts", "runtime"], ["use.ts", "/body/1", "barrel.ts", "type"],
  ]);
  assert.deepEqual(p.reachable, ["barrel.ts", "core.ts", "use.ts"]);
});

test("the compiler resolves every star binding to the same declaration, before and after reprinting", () => {
  const m = measureProject(BARREL, { compiler: { verbatimModuleSyntax: true } });
  // A variable's compiler declaration (`v: number = 2`) lies inside the
  // complete statement Lira records; every other kind is exact.
  assert.deepEqual(m.graph.bindings.map(b => [b.from, b.name, b.parity]),
    [["f", "exact"], ["Box", "exact"], ["Shape", "exact"], ["Only", "exact"], ["v", "contains"]].map(([name, parity]) => ["use.ts", name, parity]));
  const text = BARREL["types.ts"], statement = text.indexOf("export const v"), declaration = text.indexOf("v: number = 2");
  const v = m.graph.bindings.find(b => b.name === "v");
  assert.deepEqual([v.lira, v.native], [
    { file: "types.ts", start: statement, end: statement + "export const v: number = 2".length },
    [{ file: "types.ts", start: declaration, end: declaration + "v: number = 2".length }],
  ]);
  assert.deepEqual(m.graph.nativeOnly, []);
  assert.deepEqual(m.graph.edges.map(e => e.parity), ["equal", "equal", "equal", "equal"]);
  assert.deepEqual([m.diagnostics.original.count, m.diagnostics.canonical.status, m.graphRoundTrip.status], [0, "equal", "equal"]);
  // Wrong lane: a value import through export type * is diagnosed, never linked.
  const files = { ...BARREL, "wrong.ts": 'import { Only, v } from "./barrel.js"\nexport const w: number = 1\n' };
  const emit = Object.fromEntries(Object.entries(files).map(([file, source]) => [file, roundTrip(source).code]));
  const checked = input => compileProject(input, { verbatimModuleSyntax: true }).diagnostics.map(d => d.canonical);
  const before = checked(files);
  assert.ok(before.length > 0);
  assert.deepEqual(checked(emit), before);
  const p = project(files);
  assert.deepEqual(issues(p).filter(i => i[0] === "wrong.ts"), [
    ["wrong.ts", "import-type-as-value", "/body/0/items/0", false], ["wrong.ts", "import-type-as-value", "/body/0/items/1", false],
  ]);
  assert.ok(!p.links.some(l => l.from === "wrong.ts"));
});

const AB = { "a.ts": "export const x: number = 1\nexport const y: number = 1\n", "b.ts": "export const x: number = 2\nexport const z: number = 3\n" };

test("explicit exports override stars, distinct star origins are ambiguous, and stars never provide default", () => {
  const override = { ...AB, "own.ts": 'export * from "./a.js"\nexport * from "./b.js"\nexport const x: number = 9\n',
    "use.ts": 'import { x, y, z } from "./own.js"\nexport const s: number = x + y + z\n' };
  assert.deepEqual(diagnostics(override, false), []);
  assert.deepEqual(diagnostics(override, true), []);
  const p = project(override);
  assert.deepEqual(issues(p), []);
  assert.deepEqual(linksFrom(p, "use.ts"), [
    ["x", "/body/2", "value", null, null, null],
    ["y", "/body/0", "value", null, { file: "a.ts", declaration: "/body/1", name: "y" }, [{ file: "own.ts", path: "/body/0" }]],
    ["z", "/body/1", "value", null, { file: "b.ts", declaration: "/body/1", name: "z" }, [{ file: "own.ts", path: "/body/1" }]],
  ]);
  const clash = project({ ...AB, "clash.ts": 'export * from "./a.js"\nexport * from "./b.js"\n',
    "cu.ts": 'import { x, y } from "./clash.js"\nimport type { x as tx } from "./clash.js"\n' });
  assert.deepEqual(issues(clash), [
    ["cu.ts", "import-unverified", "/body/0/items/0", false], ["cu.ts", "import-unverified", "/body/1/items/0", false],
  ]);
  assert.deepEqual(clash.links.map(l => [l.from, l.name, l.origin?.file]), [["cu.ts", "y", "a.ts"]]);
  const defaults = project({ "d.ts": "export const d: number = 1\nexport { d as default }\n", "dstar.ts": 'export * from "./d.js"\n',
    "du.ts": 'import { default as dd, d } from "./dstar.js"\n' });
  assert.deepEqual(issues(defaults), [["du.ts", "import-not-exported", "/body/0/items/0", true]]);
  assert.deepEqual(defaults.links.map(l => [l.from, l.name, l.origin?.declaration]), [["du.ts", "d", "/body/0"]]);
});

test("a same-origin diamond is one origin with a stable via, in any lookup order", () => {
  const files = {
    "base.ts": "export function f(): number {\n  return 1\n}\n",
    "first.ts": 'import { f } from "./r.js"\nexport const one: number = f()\n',
    "l.ts": 'export * from "./base.js"\n', "r.ts": 'export * from "./base.js"\n',
    "top.ts": 'export * from "./l.js"\nexport * from "./r.js"\n',
    "use.ts": 'import { f } from "./top.js"\nexport const n: number = f()\n',
  };
  assert.deepEqual(diagnostics(files, false), []);
  assert.deepEqual(diagnostics(files, true), []);
  const p = project(files);
  assert.deepEqual(issues(p), []);
  const origin = { file: "base.ts", declaration: "/body/0", name: "f" };
  assert.deepEqual(linksFrom(p, "first.ts"), [["f", "/body/0", "value", null, origin, [{ file: "r.ts", path: "/body/0" }]]]);
  assert.deepEqual(linksFrom(p, "use.ts"), [["f", "/body/0", "value", null, origin, [{ file: "top.ts", path: "/body/0" }, { file: "l.ts", path: "/body/0" }]]]);
  // The same map without first.ts (no earlier lookup of r.ts) gives the same link.
  const { "first.ts": _, ...alone } = files;
  assert.deepEqual(linksFrom(project(alone), "use.ts"), linksFrom(p, "use.ts"));
});

test("star cycles terminate and keep origins reachable from the cycle", () => {
  const runtime = {
    "ca.ts": 'export * from "./cb.js"\nexport const a: number = 1\n', "cb.ts": 'export * from "./ca.js"\nexport const b: number = 2\n',
    "cu.ts": 'import { a, b } from "./cb.js"\nexport const s: number = a + b\n',
  };
  assert.deepEqual(diagnostics(runtime, false), []);
  assert.deepEqual(diagnostics(runtime, true), []);
  const p = project({ ...runtime, "cn.ts": 'import { none } from "./cb.js"\n' });
  assert.deepEqual(issues(p), [
    ["ca.ts", "import-cycle", null, false, ["ca.ts", "cb.ts"]],
    ["cn.ts", "import-not-exported", "/body/0/items/0", true],
  ]);
  assert.deepEqual(linksFrom(p, "cu.ts"), [
    ["a", "/body/0", "value", null, { file: "ca.ts", declaration: "/body/1", name: "a" }, [{ file: "cb.ts", path: "/body/0" }]],
    ["b", "/body/1", "value", null, null, null],
  ]);
  // A type-only star cycle has no runtime cycle.
  const type = {
    "ta.ts": 'export type * from "./tb.js"\nexport interface A {\n  a: number\n}\n', "tb.ts": 'export type * from "./ta.js"\nexport interface B {\n  b: number\n}\n',
    "tu.ts": 'import type { A, B } from "./tb.js"\nexport type S = { a: A; b: B }\n',
  };
  assert.deepEqual(diagnostics(type, true), []);
  const q = project(type);
  assert.deepEqual(issues(q), []);
  assert.deepEqual(linksFrom(q, "tu.ts").map(l => [l[0], l[4]?.file ?? "tb.ts", l[1]]), [["A", "ta.ts", "/body/0"], ["B", "tb.ts", "/body/1"]]);
  // A self star provides nothing new and still terminates.
  const self = project({ "self.ts": 'export * from "./self.js"\nexport const s: number = 1\n', "su.ts": 'import { s, t } from "./self.js"\n' });
  assert.deepEqual(issues(self), [
    ["self.ts", "import-cycle", null, false, ["self.ts"]],
    ["su.ts", "import-not-exported", "/body/0/items/1", true],
  ]);
  assert.deepEqual(linksFrom(self, "su.ts").map(l => [l[0], l[1]]), [["s", "/body/1"]]);
});

test("missing, external and opaque star dependencies are uncertainty, unless an explicit export decides", () => {
  const p = project({
    ...AB,
    "m.ts": 'export * from "./gone.js"\nexport * from "./a.js"\n', "mu.ts": 'import { y } from "./m.js"\n',
    "ext.ts": 'export * from "pkg"\nexport * from "./a.js"\n', "eu.ts": 'import { y } from "./ext.js"\n',
    "mo.ts": 'export * from "./gone.js"\nexport const y: number = 5\n', "mou.ts": 'import { y } from "./mo.js"\n',
    // LIRA-105 models export * as z; an attributed one stays opaque.
    "od.ts": 'export * as z from "./b.js" with { type: "json" }\n', "deep.ts": 'export * from "./od.js"\nexport * from "./b.js"\n', "du.ts": 'import { z, x } from "./deep.js"\n',
  });
  assert.deepEqual(issues(p), [
    ["du.ts", "import-unverified", "/body/0/items/0", false, "opaque"],
    ["eu.ts", "import-unverified", "/body/0/items/0", false, "unresolved"],
    ["m.ts", "import-missing", "/body/0", true],
    ["mo.ts", "import-missing", "/body/0", true],
    ["mu.ts", "import-unverified", "/body/0/items/0", false, "unresolved"],
    ["od.ts", "unsupported-import", "/body/0", false],
  ]);
  // Only proven names link: x through deep.ts (od.ts provides only z), y from mo.ts itself.
  assert.deepEqual(p.links.map(l => [l.from, l.name, l.origin?.file ?? l.to, l.origin?.declaration ?? l.declaration]), [
    ["du.ts", "x", "b.ts", "/body/0"], ["mou.ts", "y", "mo.ts", "/body/1"],
  ]);
  assert.deepEqual(p.edges.filter(e => e.from === "ext.ts").map(e => e.status), ["external", "resolved"]);
});

test("named re-exports compose with stars", () => {
  const files = {
    "core.ts": BARREL["core.ts"], "nb.ts": 'export { f as g } from "./core.js"\n', "sb.ts": 'export * from "./nb.js"\n',
    "nu.ts": 'import { g } from "./sb.js"\nexport const n: number = g()\n',
  };
  assert.deepEqual(diagnostics(files, true), []);
  const p = project(files);
  assert.deepEqual(issues(p), []);
  assert.deepEqual(linksFrom(p, "nu.ts"), [["g", "/body/0", "value", null, { file: "core.ts", declaration: "/body/0", name: "f" },
    [{ file: "sb.ts", path: "/body/0" }, { file: "nb.ts", path: "/body/0/items/0" }]]]);
});

test("an erased star route and a runtime star route to the same declaration are one origin, in both orders", () => {
  const a = "export const Foo: number = 1\n", b = "export type * from './a.js'\n", c = "import { Foo } from './i.js'\nexport const val: number = Foo\n";
  for (const [i, star] of [["export * from './b.js'\nexport * from './a.js'\n", "/body/1"], ["export * from './a.js'\nexport * from './b.js'\n", "/body/0"]]) {
    const files = { "a.ts": a, "b.ts": b, "i.ts": i, "c.ts": c };
    assert.deepEqual(diagnostics(files, true), [], i);
    assert.deepEqual(diagnostics(files, false), [], i);
    const p = project(files);
    assert.deepEqual(issues(p), [], i);
    assert.deepEqual(linksFrom(p, "c.ts"), [["Foo", star, "value", null, { file: "a.ts", declaration: "/body/0", name: "Foo" }, [{ file: "i.ts", path: star }]]], i);
  }
  // An explicit type-only name is not a pure star route: the compiler
  // rejects the value import, and no link is guessed.
  const named = { "a.ts": a, "b.ts": "export type { Foo } from './a.js'\n", "i.ts": "export * from './b.js'\nexport * from './a.js'\n", "c.ts": c };
  assert.ok(diagnostics(named, true).some(([, code]) => code === 1485 || code === 1362));
  const q = project(named);
  assert.deepEqual(issues(q).filter(x => x[0] === "c.ts"), [["c.ts", "import-unverified", "/body/0/items/0", false]]);
  assert.ok(!q.links.some(l => l.from === "c.ts"));
});

test("a star cycle through a named re-export stays unverified instead of borrowing another origin", () => {
  const files = {
    "a.ts": "export * from './b.js'\nexport * from './c.js'\n", "b.ts": "export { x } from './a.js'\n",
    "c.ts": "export const x: number = 1\n", "d.ts": "import { x } from './a.js'\nexport const y: number = x\n",
  };
  const codes = diagnostics(files, true).map(([, code]) => code);
  assert.ok(codes.includes(2308) && codes.includes(2303), JSON.stringify(codes));
  const p = project(files);
  assert.deepEqual(issues(p), [
    ["a.ts", "import-cycle", null, false, ["a.ts", "b.ts"]],
    ["b.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["b.ts", "a.ts"]],
    ["d.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["a.ts", "b.ts"]],
  ]);
  assert.deepEqual(p.links, []);
});

test("Lira and Python refuse star re-exports at their paths", () => {
  const source = 'export * from "./a.js"\nexport type * from "./t.js"\n';
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const at = keyword => r.issues.filter(i => i.target === target && i.keyword === keyword).map(i => i.path);
    assert.deepEqual(at("ts.export.star"), ["/body/0", "/body/1"], target);
    assert.deepEqual(at("ts.export.type"), ["/body/1"], target);
  }
});
