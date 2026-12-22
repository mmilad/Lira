// LIRA-103: explicit TypeScript named exports. Local `export type { A }` and
// `export { type A }`, local forwarding of imported names, and static named
// re-exports `export { a as b } from "./m.js"` (whole `export type` and per
// item). Pinned to TypeScript 5.9.3 NodeNext with and without
// verbatimModuleSyntax; compiler output is transpiled, never run.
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

test("whole, per-item, aliased and local type exports and named re-exports keep their exact form", () => {
  const source = 'export type { A, B as C } from "./t.js"\nexport { type D, x as y, type E as F } from "./m.js"\nexport { g } from "./g.js"\n' +
    "interface L {\n  a: number\n}\nexport type { L }\nexport { type L as M }\n";
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  assert.deepEqual(r.ir.body.slice(0, 3), [
    { op: "export", source: "./t.js", typeOnly: true, items: [{ name: "A", alias: null }, { name: "B", alias: "C" }] },
    { op: "export", source: "./m.js", items: [{ name: "D", alias: null, typeOnly: true }, { name: "x", alias: "y" }, { name: "E", alias: "F", typeOnly: true }] },
    { op: "export", source: "./g.js", items: [{ name: "g", alias: null }] },
  ]);
  assert.deepEqual(r.ir.body.slice(4), [
    { op: "export", typeOnly: true, items: [{ name: "L", alias: null }] },
    { op: "export", items: [{ name: "L", alias: "M", typeOnly: true }] },
  ]);
  assert.equal(slice(source, r.spans["/body/1/items/2"]), "type E as F");
  assert.equal(slice(source, r.spans["/body/0/items/1"]), "B as C");
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  for (const line of ['export type { A, B as C } from "./t.js";', 'export { type D, x as y, type E as F } from "./m.js";', 'export { g } from "./g.js";',
    "export type { L };", "export { type L as M };"])
    assert.ok(trip.code.includes(line), line);
  // JSON regeneration keeps source and flags.
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
});

// LIRA-104 models export * from and export type * from (star-reexports.test.mjs),
// LIRA-105 export * as ns from (namespace-reexports.test.mjs).
test("string or default namespace, empty, default, attributed and invalid re-exports stay opaque", () => {
  for (const source of ['export * as "n s" from "./a.js"\n', 'export * as default from "./a.js"\n', 'export {} from "./a.js"\n',
    'export * as ns from "./a.json" with { type: "json" }\n',
    'export * from "./a.json" with { type: "json" }\n',
    'export { default } from "./a.js"\n', 'export { x as default } from "./a.js"\n', 'export { x } from "./a.json" with { type: "json" }\n',
    'export type { type A } from "./a.js"\n']) {
    const r = importTypeScript(source);
    assert.ok(!r.ir || (r.ir.body[0].op === "opaque" && r.ir.body[0].syntax === "ExportDeclaration"), source);
  }
});

test("compiler emit erases whole type re-exports and local type exports, loads per-item-only lists and keeps values", () => {
  const source = 'export type { A } from "./t.js"\nexport { type D } from "./p.js"\nexport { type E, x } from "./m.js"\n' +
    "interface L {\n  a: number\n}\nexport type { L }\nexport { type L as M }\nexport const k: number = 1\n";
  const expected = ['export {} from "./p.js";', 'export { x } from "./m.js";', "export {};", "export const k = 1;"];
  assert.deepEqual(exportLines(source), expected);
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.deepEqual(exportLines(trip.code), expected);
  // Only module statements make edges: local type exports add none.
  const p = project({ "e.ts": source, "t.ts": "export interface A {\n  a: number\n}\n", "p.ts": "export interface D {\n  a: number\n}\n",
    "m.ts": "export interface E {\n  a: number\n}\nexport const x: number = 1\n" }, "e.ts");
  assert.deepEqual(issues(p), []);
  assert.deepEqual(p.edges.map(e => [e.from, e.path, e.to, e.lane ?? "runtime"]), [
    ["e.ts", "/body/0", "t.ts", "type"], ["e.ts", "/body/1", "p.ts", "runtime"], ["e.ts", "/body/2", "m.ts", "runtime"],
  ]);
  assert.deepEqual(p.reachable, ["e.ts", "m.ts", "p.ts"]);
});

const CHAIN = {
  "core.ts": "export function f(): number {\n  return 1\n}\nexport interface Shape {\n  a: number\n}\nexport class Box {\n}\n",
  "mid.ts": 'export { f as g, type Shape as Form } from "./core.js"\nexport { Box } from "./core.js"\n',
  "top.ts": 'export { g as h } from "./mid.js"\nexport type { Form as Outline } from "./mid.js"\nexport { Box as Crate } from "./mid.js"\n',
  "use.ts": 'import { h, Crate } from "./top.js"\nimport type { Outline } from "./top.js"\n' +
    "export const n: number = h()\nexport const c: Crate = new Crate()\nexport const o: Outline = { a: 1 }\n",
};

test("two aliased hops link each binding to its exact origin declaration and span", () => {
  assert.deepEqual(diagnostics(CHAIN, false), []);
  assert.deepEqual(diagnostics(CHAIN, true), []);
  const p = project(CHAIN, "use.ts");
  assert.deepEqual(issues(p), []);
  assert.deepEqual(p.links.filter(l => l.from === "use.ts"), [
    { from: "use.ts", at: "/body/0/items/0", name: "h", to: "top.ts", binding: "export", imported: "h", declaration: "/body/0/items/0",
      origin: { file: "core.ts", declaration: "/body/0", name: "f" }, via: [{ file: "top.ts", path: "/body/0/items/0" }, { file: "mid.ts", path: "/body/0/items/0" }] },
    { from: "use.ts", at: "/body/0/items/1", name: "Crate", to: "top.ts", binding: "export", imported: "Crate", declaration: "/body/2/items/0",
      origin: { file: "core.ts", declaration: "/body/2", name: "Box" }, via: [{ file: "top.ts", path: "/body/2/items/0" }, { file: "mid.ts", path: "/body/1/items/0" }] },
    { from: "use.ts", at: "/body/1/items/0", name: "Outline", to: "top.ts", binding: "export", imported: "Outline", declaration: "/body/1/items/0",
      lane: "type", meaning: "type", origin: { file: "core.ts", declaration: "/body/1", name: "Shape" },
      via: [{ file: "top.ts", path: "/body/1/items/0" }, { file: "mid.ts", path: "/body/0/items/1" }] },
  ]);
  const spans = file => p.modules.find(m => m.file === file).spans;
  assert.equal(slice(CHAIN["core.ts"], spans("core.ts")["/body/0"]), "export function f(): number {\n  return 1\n}");
  assert.equal(slice(CHAIN["core.ts"], spans("core.ts")["/body/1"]), "export interface Shape {\n  a: number\n}");
  assert.equal(slice(CHAIN["core.ts"], spans("core.ts")["/body/2"]), "export class Box {\n}");
  assert.equal(slice(CHAIN["mid.ts"], spans("mid.ts")["/body/0/items/1"]), "type Shape as Form");
  // Each re-export item is a binding of its own, without a local name.
  assert.deepEqual(p.links.filter(l => l.binding === "reexport").map(l => [l.from, l.name, l.imported, l.lane ?? "value", l.origin?.file ?? l.to]), [
    ["mid.ts", "g", "f", "value", "core.ts"], ["mid.ts", "Form", "Shape", "type", "core.ts"], ["mid.ts", "Box", "Box", "value", "core.ts"],
    ["top.ts", "h", "g", "value", "core.ts"], ["top.ts", "Outline", "Form", "type", "core.ts"], ["top.ts", "Crate", "Box", "value", "core.ts"],
  ]);
  assert.deepEqual(p.edges.map(e => [e.from, e.to, e.lane ?? "runtime"]), [
    ["mid.ts", "core.ts", "runtime"], ["mid.ts", "core.ts", "runtime"],
    ["top.ts", "mid.ts", "runtime"], ["top.ts", "mid.ts", "type"], ["top.ts", "mid.ts", "runtime"],
    ["use.ts", "top.ts", "runtime"], ["use.ts", "top.ts", "type"],
  ]);
  assert.deepEqual(p.reachable, ["core.ts", "mid.ts", "top.ts", "use.ts"]);
});

test("the compiler resolves every modeled binding to the same declaration", () => {
  const m = measureProject(CHAIN, { compiler: { verbatimModuleSyntax: true } });
  assert.deepEqual(m.graph.bindings.map(b => [b.from, b.name, b.parity]), [
    ["mid.ts", "g", "exact"], ["mid.ts", "Form", "exact"], ["mid.ts", "Box", "exact"],
    ["top.ts", "h", "exact"], ["top.ts", "Outline", "exact"], ["top.ts", "Crate", "exact"],
    ["use.ts", "h", "exact"], ["use.ts", "Crate", "exact"], ["use.ts", "Outline", "exact"],
  ]);
  assert.deepEqual(m.graph.nativeOnly, []);
  assert.deepEqual(m.graph.edges.map(e => e.parity), Array(7).fill("equal"));
  assert.deepEqual([m.diagnostics.original.count, m.diagnostics.raw.status, m.diagnostics.canonical.status], [0, "equal", "equal"]);
});

test("native reprints keep project diagnostics, including wrong-lane controls", () => {
  const files = { ...CHAIN, "wrong.ts": 'import { Outline } from "./top.js"\nexport const w: number = 1\n' };
  const emit = Object.fromEntries(Object.entries(files).map(([file, source]) => {
    const trip = roundTrip(source);
    assert.equal(trip.ok, true, file + JSON.stringify(trip.errors));
    const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
    assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code, file);
    return [file, trip.code];
  }));
  const checked = input => compileProject(input, { verbatimModuleSyntax: true }).diagnostics.map(d => d.canonical);
  const before = checked(files);
  assert.ok(before.length > 0);
  assert.deepEqual(checked(emit), before);
  // A value import of a type-only re-export has no value link.
  const p = project(files);
  assert.deepEqual(issues(p).filter(i => i[0] === "wrong.ts"), [["wrong.ts", "import-type-as-value", "/body/0/items/0", false]]);
  assert.ok(!p.links.some(l => l.from === "wrong.ts"));
});

test("local exports of imported bindings forward only their proven lanes", () => {
  const files = {
    "i.ts": "export interface I {\n  a: number\n}\nexport const v: number = 1\n",
    "fwd.ts": 'import type { I } from "./i.js"\nimport { v } from "./i.js"\nexport type { I }\nexport { v }\n',
    "use.ts": 'import type { I } from "./fwd.js"\nimport { v } from "./fwd.js"\nexport const x: I = { a: v }\n',
  };
  assert.deepEqual(diagnostics(files, false), []);
  assert.deepEqual(diagnostics(files, true), []);
  const p = project(files);
  assert.deepEqual(issues(p), []);
  // The first hop is fwd's import item, as before; origin is the declaration in i.ts.
  assert.deepEqual(p.links.filter(l => l.from === "use.ts").map(l => [l.name, l.declaration, l.lane ?? "value", l.meaning ?? null, l.origin, l.via]), [
    ["I", "/body/0/items/0", "type", "type", { file: "i.ts", declaration: "/body/0", name: "I" }, [{ file: "fwd.ts", path: "/body/0/items/0" }]],
    ["v", "/body/1/items/0", "value", null, { file: "i.ts", declaration: "/body/1", name: "v" }, [{ file: "fwd.ts", path: "/body/1/items/0" }]],
  ]);
  // A plain local re-export of an interface (legal without verbatimModuleSyntax)
  // is not a value: the value import gets no link, a type import does.
  const plain = {
    "i.ts": files["i.ts"],
    "plain.ts": 'import { I } from "./i.js"\nexport { I }\n',
    "bad.ts": 'import { I } from "./plain.js"\n',
    "good.ts": 'import type { I } from "./plain.js"\n',
  };
  assert.deepEqual(diagnostics(plain, false), []);
  const q = project(plain);
  assert.deepEqual(issues(q), [
    ["bad.ts", "import-type-as-value", "/body/0/items/0", false],
    ["plain.ts", "import-type-as-value", "/body/0/items/0", false],
  ]);
  assert.deepEqual(q.links.map(l => [l.from, l.name, l.lane ?? "value", l.origin?.declaration ?? null]), [["good.ts", "I", "type", "/body/0"]]);
});

test("a dual class forwards both lanes; a forwarded same-name type and value stay unverified for type uses", () => {
  const files = {
    "d.ts": "export class C {\n}\nexport interface Foo {\n  a: number\n}\nexport const Foo: number = 1\n",
    "r.ts": 'export { C, Foo } from "./d.js"\n',
    "u.ts": 'import type { C as CT, Foo as FT } from "./r.js"\nimport { C, Foo } from "./r.js"\n' +
      "export type S = { c: CT; f: typeof FT }\nexport const k: C = new C()\nexport const n: number = Foo\n",
  };
  assert.deepEqual(diagnostics(files, false), []);
  assert.deepEqual(diagnostics(files, true), []);
  const p = project(files);
  assert.deepEqual(issues(p), [["u.ts", "import-unverified", "/body/0/items/1", false]]);
  assert.deepEqual(p.links.map(l => [l.from, l.name, l.lane ?? "value", l.meaning ?? null, l.origin?.declaration ?? l.declaration]), [
    ["r.ts", "C", "value", null, "/body/0"], ["r.ts", "Foo", "value", null, "/body/2"],
    ["u.ts", "CT", "type", "both", "/body/0"], ["u.ts", "C", "value", null, "/body/0"], ["u.ts", "Foo", "value", null, "/body/2"],
  ]);
});

test("re-export cycles are found by lane, file and name without a false missing export or link", () => {
  // Type-only binding cycle: no runtime edge, so no import-cycle.
  const type = project({
    "ta.ts": 'export type { X } from "./tb.js"\n', "tb.ts": 'export type { X } from "./ta.js"\n', "tu.ts": 'import type { X } from "./ta.js"\n',
  });
  assert.deepEqual(issues(type), [
    ["ta.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["ta.ts", "tb.ts"]],
    ["tb.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["tb.ts", "ta.ts"]],
    ["tu.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["ta.ts", "tb.ts"]],
  ]);
  assert.deepEqual(type.links, []);
  assert.ok(type.edges.every(e => e.lane === "type"));
  // Longer and self cycles of runtime re-exports: also module cycles.
  const long = project({
    "c1.ts": 'export { z } from "./c2.js"\n', "c2.ts": 'export { z } from "./c3.js"\n', "c3.ts": 'export { z } from "./c1.js"\n',
    "self.ts": 'export { s } from "./self.js"\n', "cu.ts": 'import { z } from "./c2.js"\nimport { s } from "./self.js"\n',
  });
  assert.deepEqual(issues(long), [
    ["c1.ts", "import-cycle", null, false, ["c1.ts", "c2.ts", "c3.ts"]],
    ["c1.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["c1.ts", "c2.ts", "c3.ts"]],
    ["c2.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["c2.ts", "c3.ts", "c1.ts"]],
    ["c3.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["c3.ts", "c1.ts", "c2.ts"]],
    ["cu.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["c2.ts", "c3.ts", "c1.ts"]],
    ["cu.ts", "import-unverified", "/body/1/items/0", false, "cycle", ["self.ts"]],
    ["self.ts", "import-cycle", null, false, ["self.ts"]],
    ["self.ts", "import-unverified", "/body/0/items/0", false, "cycle", ["self.ts"]],
  ]);
  assert.deepEqual(long.links, []);
});

test("a mixed runtime module cycle still links distinct names", () => {
  const files = {
    "ma.ts": 'export { type T, v } from "./mb.js"\nexport const w: number = 2\n',
    "mb.ts": 'export { w } from "./ma.js"\nexport const v: number = 1\nexport interface T {\n  a: number\n}\n',
  };
  assert.deepEqual(diagnostics(files, false), []);
  assert.deepEqual(diagnostics(files, true), []);
  const p = project(files);
  assert.deepEqual(issues(p), [["ma.ts", "import-cycle", null, false, ["ma.ts", "mb.ts"]]]);
  assert.deepEqual(p.links.map(l => [l.from, l.name, l.to, l.declaration, l.lane ?? "value"]), [
    ["ma.ts", "T", "mb.ts", "/body/2", "type"], ["ma.ts", "v", "mb.ts", "/body/1", "value"], ["mb.ts", "w", "ma.ts", "/body/1", "value"],
  ]);
});

test("absent, supplied and opaque hops: only proven chains link", () => {
  const absent = project({ "fa.ts": 'export { gone } from "./gone.js"\n', "fu.ts": 'import { gone } from "./fa.js"\n' });
  assert.deepEqual(issues(absent), [
    ["fa.ts", "import-missing", "/body/0", true],
    ["fu.ts", "import-unverified", "/body/0/items/0", false, "unresolved"],
  ]);
  assert.deepEqual(absent.links, []);
  const supplied = project({ "fa.ts": 'export { gone } from "./gone.js"\n', "fu.ts": 'import { gone } from "./fa.js"\n', "gone.ts": "export const gone: number = 1\n" });
  assert.deepEqual(issues(supplied), []);
  assert.deepEqual(supplied.links.find(l => l.from === "fu.ts").origin, { file: "gone.ts", declaration: "/body/0", name: "gone" });
  const opaque = project({
    // LIRA-105 models export * as f; an attributed one stays opaque.
    "core.ts": CHAIN["core.ts"], "oa.ts": 'export * as f from "./core.js" with { type: "json" }\n', "ob.ts": 'export { f } from "./oa.js"\n', "ou.ts": 'import { f } from "./ob.js"\n',
  });
  assert.deepEqual(issues(opaque), [
    ["oa.ts", "unsupported-import", "/body/0", false],
    ["ob.ts", "import-unverified", "/body/0/items/0", false],
    ["ou.ts", "import-unverified", "/body/0/items/0", false, "opaque"],
  ]);
  assert.deepEqual(opaque.issues.find(i => i.file === "ob.ts").opaque, ["/body/0"]);
  assert.deepEqual(opaque.links, []);
  // A local export of an unresolved or external import is not followed.
  const local = project({
    "la.ts": 'import { q } from "./nowhere.js"\nimport { r } from "pkg"\nexport { q, r }\n', "lu.ts": 'import { q, r } from "./la.js"\n',
  });
  assert.deepEqual(issues(local), [
    ["la.ts", "import-missing", "/body/0", true],
    ["lu.ts", "import-unverified", "/body/0/items/0", false, "unresolved"],
    ["lu.ts", "import-unverified", "/body/0/items/1", false, "unresolved"],
  ]);
  assert.deepEqual(local.links, []);
});

test("Lira and Python refuse type-only exports and named re-exports at their paths", () => {
  const source = 'export type { A } from "./t.js"\nexport { type B, x } from "./m.js"\ninterface L {\n  a: number\n}\nexport type { L }\n';
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const at = keyword => r.issues.filter(i => i.target === target && i.keyword === keyword).map(i => i.path);
    assert.deepEqual(at("ts.export.from"), ["/body/0", "/body/1"], target);
    assert.deepEqual(at("ts.export.type"), ["/body/0", "/body/1/items/0", "/body/3"], target);
  }
});

test("an absent or opaque local export never gives its consumer a pathless link", () => {
  const absent = resolveProject({ files: {
    "consumer.ts": 'import { bad } from "./barrel.js";',
    "barrel.ts": "export { notDeclared as bad };",
  } });
  assert.deepEqual(absent.links, []);
  assert.ok(absent.issues.some(i => i.file === "barrel.ts" && i.code === "unresolved-export"));
  assert.ok(absent.issues.some(i => i.file === "consumer.ts" && i.code === "import-unverified" && i.reason === "unresolved"));
  const opaque = resolveProject({ files: {
    "consumer.ts": 'import { possible } from "./barrel.js";',
    "barrel.ts": "function hidden<const T extends number>(x: T): T { return x }\nexport { hidden as possible };",
  } });
  assert.deepEqual(opaque.links, []);
  assert.ok(opaque.issues.some(i => i.file === "barrel.ts" && i.code === "import-unverified"));
  assert.ok(opaque.issues.some(i => i.file === "consumer.ts" && i.code === "import-unverified"));
  assert.ok(!opaque.issues.some(i => i.code === "unresolved-export"));
});

test("a same-name opaque local alternative blocks a false direct type origin, but an unrelated one does not", () => {
  const entry = 'import type { Foo } from "./barrel.js"; export type Shape = typeof Foo;';
  const same = {
    "consumer.ts": entry,
    "barrel.ts": "interface Foo { a: number }\nfunction Foo<const T extends number>(x: T): T { return x }\nexport { Foo };",
  };
  assert.deepEqual(compileProject(same, { verbatimModuleSyntax: true }).diagnostics, []);
  const unresolved = resolveProject({ files: same });
  assert.deepEqual(unresolved.links, []);
  assert.ok(unresolved.issues.some(i => i.file === "consumer.ts" && i.code === "import-unverified"));
  const distinct = resolveProject({ files: {
    "consumer.ts": 'import type { Foo } from "./barrel.js"; export type Shape = Foo;',
    "barrel.ts": "interface Foo { a: number }\nfunction Else<const T extends number>(x: T): T { return x }\nexport type { Foo };",
  } });
  assert.deepEqual(distinct.links.map(l => [l.name, l.lane, l.declaration]), [["Foo", "type", "/body/0"]]);
});

// An opaque header name only rules out other names when it is a complete
// plain ASCII token. `F\u006fo` is `Foo` to TypeScript, but the text pattern
// stops at the escape; non-ASCII names fail closed as well.
const escapedFoo = "F\\u006fo";
test("an escaped opaque local name is never read as a different prefix", () => {
  const alias = {
    "b.ts": `type ${escapedFoo} = string | number;\nexport type { Foo };\n`,
    "c.ts": 'import type { Foo } from "./b.js";\nexport type T = Foo;\n',
  };
  assert.deepEqual(compileProject(alias, { verbatimModuleSyntax: true }).diagnostics, []);
  assert.deepEqual(compileProject(alias).diagnostics, []);
  const p = resolveProject({ files: alias });
  assert.equal(p.ok, true);
  assert.deepEqual(issues(p), [
    ["b.ts", "import-unverified", "/body/1/items/0", false],
    ["c.ts", "import-unverified", "/body/0/items/0", false],
  ]);
  assert.ok(!p.issues.some(i => i.code === "unresolved-export"));
  assert.deepEqual(p.issues.map(i => [i.file, i.to, i.opaque]), [["b.ts", "b.ts", ["/body/0"]], ["c.ts", "b.ts", ["/body/0"]]]);
  assert.deepEqual(p.links, []);

  const merged = {
    "b.ts": `interface Foo { x: number }\nfunction ${escapedFoo}<T extends number>(x: T): T { return x; }\nexport type { Foo };\n`,
    "c.ts": 'import type { Foo } from "./b.js";\nexport type S = typeof Foo;\n',
  };
  assert.deepEqual(compileProject(merged, { verbatimModuleSyntax: true }).diagnostics, []);
  assert.deepEqual(compileProject(merged).diagnostics, []);
  const q = resolveProject({ files: merged });
  assert.deepEqual(issues(q), [["c.ts", "import-unverified", "/body/0/items/0", false]]);
  assert.deepEqual(q.issues[0].opaque, ["/body/1"]);
  assert.deepEqual(q.links, [], "the interface is not guessed for typeof Foo");
});

test("a non-ASCII opaque local name fails closed; plain ASCII headers still rule out other names", () => {
  // Fo\u0301o (with a combining accent) is a different TypeScript name than Foo,
  // but the resolver does not trust its own Unicode tables to prove that.
  const unicode = {
    "b.ts": "interface Foo { x: number }\nfunction Fo\u0301o<const T extends number>(x: T): T { return x; }\nexport type { Foo };\n",
    "c.ts": 'import type { Foo } from "./b.js";\nexport type S = Foo;\n',
  };
  assert.deepEqual(compileProject(unicode, { verbatimModuleSyntax: true }).diagnostics, []);
  const p = resolveProject({ files: unicode });
  assert.deepEqual(issues(p), [["c.ts", "import-unverified", "/body/0/items/0", false]]);
  assert.deepEqual(p.links, []);
  // Controls: unrelated plain names followed by <, extends or ( are ruled out.
  const plain = {
    "b.ts": "interface Foo { x: number }\nclass Other<T> {}\ninterface Base { y: number }\ninterface Wide extends Base, Foo {}\n" +
      "function Else<const T extends number>(x: T): T { return x; }\nexport type { Foo };\n",
    "c.ts": 'import type { Foo } from "./b.js";\nexport type S = Foo;\n',
  };
  assert.deepEqual(compileProject(plain, { verbatimModuleSyntax: true }).diagnostics, []);
  const q = resolveProject({ files: plain });
  assert.deepEqual(issues(q), []);
  assert.deepEqual(q.links.map(l => [l.from, l.name, l.lane, l.declaration]), [["c.ts", "Foo", "type", "/body/0"]]);
});
