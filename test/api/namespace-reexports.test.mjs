// LIRA-105: TypeScript namespace re-exports `export * as ns from "./m.js"`
// and `export type * as ns from "./m.js"`. ns is one exported name, the
// namespace object of m; it is never flattened to m's members, and no member
// of it is linked. Pinned to TypeScript 5.9.3 NodeNext, with and without
// verbatimModuleSyntax; compiler output is transpiled or type checked as a
// whole map, never run.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, resolveProject, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript } from "../../tools/bidirectional/index.mjs";
import { compileProject, measureProject } from "../../tools/ts_project_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);

test("a portable value import cannot revive an erased TypeScript namespace", () => {
  const files = {
    "source.ts": "export const x: number = 1;",
    "barrel.ts": 'export type * as ns from "./source.js";',
    "use.lira": 'module use\nimport ns from "./barrel.ts"\n',
  };
  const erased = resolveProject({ files });
  assert.deepEqual(erased.links, []);
  assert.deepEqual(erased.issues.map(i => [i.file, i.code, i.path, i.blocking]),
    [["use.lira", "import-type-as-value", "/body/0/items/0", false]]);
  const runtime = resolveProject({ files: { ...files, "barrel.ts": 'export * as ns from "./source.js";' } });
  assert.deepEqual(runtime.issues, []);
  assert.deepEqual(runtime.links.map(l => [l.from, l.namespaceModule]), [["use.lira", "source.ts"]]);
});
const moduleLines = source => ts.transpileModule(source, { fileName: "input.mts", compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, verbatimModuleSyntax: true,
} }).outputText.split("\n").filter(l => /^(import|export)\b/.test(l));
const diagnostics = (files, verbatimModuleSyntax) => compileProject(files, { verbatimModuleSyntax }).diagnostics.map(d => [d.file, d.code]);
const codes = (files, verbatimModuleSyntax = true) => diagnostics(files, verbatimModuleSyntax).map(([, code]) => code);
const project = (files, entry) => resolveProject({ files, ...(entry ? { entry } : {}) });
const issues = p => p.issues.map(i => [i.file, i.code, i.path ?? null, i.blocking, ...(i.reason ? [i.reason] : []), ...(i.cycle ? [i.cycle] : [])]);
const linksFrom = (p, file) => p.links.filter(l => l.from === file)
  .map(l => [l.name, l.declaration, l.lane ?? "value", l.meaning ?? null, l.origin ?? null, l.via ?? null, l.namespaceModule ?? null]);

test("namespace re-exports keep their exact form, clause spans, JSON and compiler emit", () => {
  const source = 'export * as core from "./core.js"\nexport type * as types from "./types.js"\nexport const k: number = 1\n';
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  assert.deepEqual(r.ir.body.slice(0, 2), [
    { op: "export", source: "./core.js", style: "namespace", namespace: { name: "core" }, items: [] },
    { op: "export", source: "./types.js", style: "namespace", typeOnly: true, namespace: { name: "types" }, items: [] },
  ]);
  assert.equal(slice(source, r.spans["/body/0"]), 'export * as core from "./core.js"');
  assert.equal(slice(source, r.spans["/body/0/namespace"]), "* as core");
  assert.equal(slice(source, r.spans["/body/1"]), 'export type * as types from "./types.js"');
  assert.equal(slice(source, r.spans["/body/1/namespace"]), "* as types");
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  for (const line of ['export * as core from "./core.js";', 'export type * as types from "./types.js";']) assert.ok(trip.code.includes(line), line);
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  // export * as loads its module; export type * as is erased with its load.
  const expected = ['export * as core from "./core.js";', "export const k = 1;"];
  assert.deepEqual(moduleLines(source), expected);
  assert.deepEqual(moduleLines(trip.code), expected);
});

test("string, default and attributed namespace names stay opaque", () => {
  for (const source of ['export * as "n s" from "./a.js"\n', 'export * as default from "./a.js"\n', 'export type * as default from "./a.js"\n',
    'export * as ns from "./a.json" with { type: "json" }\n', 'export * as n\\u0073 from "./a.js"\n']) {
    const r = importTypeScript(source);
    assert.ok(!r.ir || (r.ir.body[0].op === "opaque" && r.ir.body[0].syntax === "ExportDeclaration"), source);
  }
});

const CORE = "export function f(): number {\n  return 1\n}\nexport interface Shape {\n  a: number\n}\n";
const TYPES = "export interface Only {\n  a: number\n}\nexport const v: number = 2\n";
const MAP = {
  "core.ts": CORE, "types.ts": TYPES,
  "barrel.ts": 'export * as core from "./core.js"\nexport type * as types from "./types.js"\n',
  "use.ts": 'import { core } from "./barrel.js"\nimport type { types } from "./barrel.js"\n' +
    "export const n: number = core.f()\nexport type S = { s: core.Shape; o: types.Only; t: typeof types.v }\n",
};

test("a namespace export is one binding naming its module; only export * as is a runtime edge", () => {
  assert.deepEqual(diagnostics(MAP, false), []);
  assert.deepEqual(diagnostics(MAP, true), []);
  const p = project(MAP, "use.ts");
  assert.deepEqual(issues(p), []);
  assert.deepEqual(linksFrom(p, "use.ts"), [
    ["core", "/body/0", "value", null, null, null, "core.ts"],
    ["types", "/body/1", "type", "any", null, null, "types.ts"],
  ]);
  // The namespace is not a local of the barrel, and nothing in core.ts or types.ts is its declaration.
  assert.deepEqual(p.links.filter(l => l.from === "barrel.ts"), []);
  assert.deepEqual(p.modules.find(m => m.file === "barrel.ts").exports, [{ name: "core", path: "/body/0" }, { name: "types", path: "/body/1" }]);
  assert.deepEqual(p.edges.map(e => [e.from, e.path, e.to, e.lane ?? "runtime"]), [
    ["barrel.ts", "/body/0", "core.ts", "runtime"], ["barrel.ts", "/body/1", "types.ts", "type"],
    ["use.ts", "/body/0", "barrel.ts", "runtime"], ["use.ts", "/body/1", "barrel.ts", "type"],
  ]);
  assert.deepEqual(p.reachable, ["barrel.ts", "core.ts", "use.ts"]);
  // The importer's emit keeps the runtime import only.
  assert.deepEqual(moduleLines(MAP["use.ts"]), ['import { core } from "./barrel.js";', "export const n = core.f();"]);
  // Never flattened: the barrel exports neither f nor Shape.
  const flat = project({ ...MAP, "flat.ts": 'import { f } from "./barrel.js"\nimport type { Shape } from "./barrel.js"\n' });
  assert.deepEqual(issues(flat).filter(i => i[0] === "flat.ts"), [
    ["flat.ts", "import-not-exported", "/body/0/items/0", true], ["flat.ts", "import-not-exported", "/body/1/items/0", true],
  ]);
  assert.ok(codes({ ...MAP, "flat.ts": 'import { f } from "./barrel.js"\nexport const x: number = f()\n' }).includes(2305));
});

test("the compiler resolves each namespace binding to the same module, before and after reprinting", () => {
  const m = measureProject(MAP, { compiler: { verbatimModuleSyntax: true } });
  assert.deepEqual(m.graph.bindings.map(b => [b.from, b.name, b.parity, b.namespaceModule, b.nativeModule]), [
    ["use.ts", "core", "exact", "core.ts", "core.ts"], ["use.ts", "types", "exact", "types.ts", "types.ts"],
  ]);
  assert.deepEqual(m.graph.nativeOnly, []);
  assert.deepEqual(m.graph.edges.map(e => e.parity), ["equal", "equal", "equal", "equal"]);
  assert.deepEqual([m.diagnostics.original.count, m.diagnostics.canonical.status, m.graphRoundTrip.status], [0, "equal", "equal"]);
});

test("named imports, re-exports, local aliases and onward stars keep the defining statement and module", () => {
  const files = {
    ...MAP,
    "fwd.ts": 'export { core as c } from "./barrel.js"\n',
    "local.ts": 'import { core } from "./barrel.js"\nexport { core as k }\n',
    "onward.ts": 'export * from "./barrel.js"\n',
    "use2.ts": 'import { c } from "./fwd.js"\nimport { k } from "./local.js"\nimport { core } from "./onward.js"\nimport type { types } from "./onward.js"\n' +
      "export const a: number = c.f() + k.f() + core.f()\nexport type T = types.Only\n",
  };
  assert.deepEqual(diagnostics(files, false), []);
  assert.deepEqual(diagnostics(files, true), []);
  const p = project(files);
  assert.deepEqual(issues(p), []);
  const core = { file: "barrel.ts", declaration: "/body/0", name: "core" };
  assert.deepEqual(linksFrom(p, "use2.ts"), [
    ["c", "/body/0/items/0", "value", null, core, [{ file: "fwd.ts", path: "/body/0/items/0" }], "core.ts"],
    ["k", "/body/0/items/0", "value", null, core, [{ file: "local.ts", path: "/body/0/items/0" }], "core.ts"],
    ["core", "/body/0", "value", null, core, [{ file: "onward.ts", path: "/body/0" }], "core.ts"],
    ["types", "/body/0", "type", "any", { file: "barrel.ts", declaration: "/body/1", name: "types" }, [{ file: "onward.ts", path: "/body/0" }], "types.ts"],
  ]);
  assert.deepEqual(linksFrom(p, "fwd.ts"), [["c", "/body/0", "value", null, null, null, "core.ts"]]);
  const m = measureProject(files, { compiler: { verbatimModuleSyntax: true } });
  assert.ok(m.graph.bindings.filter(b => b.namespaceModule).every(b => b.parity === "exact"), JSON.stringify(m.graph.bindings));
  assert.deepEqual(m.graph.nativeOnly, []);
});

test("star diamonds: aliases of one module are one origin, aliases of distinct modules are ambiguous", () => {
  const same = {
    "core.ts": CORE, "l.ts": 'export * as ns from "./core.js"\n', "r.ts": 'export * as ns from "./core.js"\n',
    "top.ts": 'export * from "./l.js"\nexport * from "./r.js"\n', "u.ts": 'import { ns } from "./top.js"\nexport const n: number = ns.f()\n',
  };
  assert.deepEqual(diagnostics(same, false), []);
  assert.deepEqual(diagnostics(same, true), []);
  const p = project(same);
  assert.deepEqual(issues(p), []);
  assert.deepEqual(linksFrom(p, "u.ts"), [["ns", "/body/0", "value", null, { file: "l.ts", declaration: "/body/0", name: "ns" },
    [{ file: "top.ts", path: "/body/0" }], "core.ts"]]);
  const distinct = { ...same, "types.ts": TYPES, "r.ts": 'export * as ns from "./types.js"\n' };
  assert.ok(codes(distinct).includes(2308), JSON.stringify(codes(distinct)));
  const q = project(distinct);
  assert.deepEqual(issues(q), [["u.ts", "import-unverified", "/body/0/items/0", false]]);
  assert.ok(!q.links.some(l => l.from === "u.ts"));
});

test("explicit exports shadow stars in both directions", () => {
  const files = {
    "core.ts": CORE, "other.ts": "export const x: number = 1\n",
    "own.ts": 'export * from "./other.js"\nexport * as x from "./core.js"\n',
    "ou.ts": 'import { x } from "./own.js"\nexport const n: number = x.f()\n',
    "barrel.ts": MAP["barrel.ts"], "types.ts": TYPES,
    "own2.ts": 'export * from "./barrel.js"\nexport const core: number = 3\n',
    "ou2.ts": 'import { core } from "./own2.js"\nexport const m: number = core\n',
  };
  assert.deepEqual(diagnostics(files, false), []);
  assert.deepEqual(diagnostics(files, true), []);
  const p = project(files);
  assert.deepEqual(issues(p), []);
  assert.deepEqual(linksFrom(p, "ou.ts"), [["x", "/body/1", "value", null, null, null, "core.ts"]]);
  assert.deepEqual(linksFrom(p, "ou2.ts"), [["core", "/body/1", "value", null, null, null, null]]);
  // A namespace export and a declaration of the same name collide.
  const dup = project({ "core.ts": CORE, "d.ts": 'export * as x from "./core.js"\nexport const x: number = 1\n' });
  assert.deepEqual(issues(dup).filter(i => i[1] === "duplicate-export").map(i => i[0]), ["d.ts"]);
});

test("namespace cycles terminate; type-only namespace cycles are not runtime cycles", () => {
  const runtime = {
    "ca.ts": 'export * as nb from "./cb.js"\nexport const a: number = 1\n', "cb.ts": 'export * as na from "./ca.js"\nexport const b: number = 2\n',
    "cu.ts": 'import { nb } from "./ca.js"\nexport const s: number = nb.b + nb.na.a\n',
  };
  assert.deepEqual(diagnostics(runtime, false), []);
  assert.deepEqual(diagnostics(runtime, true), []);
  const p = project(runtime);
  assert.deepEqual(issues(p), [["ca.ts", "import-cycle", null, false, ["ca.ts", "cb.ts"]]]);
  assert.deepEqual(linksFrom(p, "cu.ts"), [["nb", "/body/0", "value", null, null, null, "cb.ts"]]);
  const self = { "self.ts": 'export * as me from "./self.js"\nexport const s: number = 1\n', "su.ts": 'import { me } from "./self.js"\nexport const t: number = me.me.s\n' };
  assert.deepEqual(diagnostics(self, true), []);
  const q = project(self);
  assert.deepEqual(issues(q), [["self.ts", "import-cycle", null, false, ["self.ts"]]]);
  assert.deepEqual(linksFrom(q, "su.ts"), [["me", "/body/0", "value", null, null, null, "self.ts"]]);
  const type = {
    "ta.ts": 'export type * as tb from "./tb.js"\nexport interface A {\n  a: number\n}\n',
    "tb.ts": 'export type * as ta from "./ta.js"\nexport interface B {\n  b: number\n}\n',
    "tu.ts": 'import type { tb } from "./ta.js"\nexport type S = { b: tb.B; a: tb.ta.A }\n',
  };
  assert.deepEqual(diagnostics(type, false), []);
  assert.deepEqual(diagnostics(type, true), []);
  const t = project(type, "tu.ts");
  assert.deepEqual(issues(t), []);
  assert.deepEqual(linksFrom(t, "tu.ts"), [["tb", "/body/0", "type", "any", null, null, "tb.ts"]]);
  assert.deepEqual(t.reachable, ["tu.ts"]);
});

test("missing, external and opaque namespace targets are never linked", () => {
  const p = project({
    "core.ts": CORE,
    "m.ts": 'export * as gone from "./gone.js"\n', "e.ts": 'export * as ext from "pkg"\n',
    "oj.ts": 'export * as j from "./core.js" with { type: "json" }\n', "od.ts": 'export * as default from "./core.js"\n',
    "u.ts": 'import { gone } from "./m.js"\nimport { ext } from "./e.js"\nimport { j } from "./oj.js"\nimport { default as d } from "./od.js"\n',
  });
  assert.deepEqual(issues(p), [
    ["m.ts", "import-missing", "/body/0", true],
    ["od.ts", "unsupported-import", "/body/0", false],
    ["oj.ts", "unsupported-import", "/body/0", false],
    ["u.ts", "import-unverified", "/body/0/items/0", false, "unresolved"],
    ["u.ts", "import-unverified", "/body/1/items/0", false, "unresolved"],
    ["u.ts", "import-unverified", "/body/2/items/0", false],
    ["u.ts", "import-unverified", "/body/3/items/0", false],
  ]);
  assert.deepEqual(p.issues.filter(i => i.file === "u.ts" && i.opaque).map(i => [i.path, i.opaque]), [["/body/2/items/0", ["/body/0"]], ["/body/3/items/0", ["/body/0"]]]);
  assert.deepEqual(p.links, []);
  assert.deepEqual(p.edges.filter(e => e.from === "m.ts" || e.from === "e.ts").map(e => [e.from, e.status, e.to ?? null]), [["e.ts", "external", null], ["m.ts", "missing", null]]);
  // A Lira importer gets the same namespace module, or no link.
  const lira = project({ "core.ts": CORE, "nsb.ts": 'export * as Core from "./core.js"\n', "nsg.ts": 'export * as Gone from "./gone.js"\n',
    "u.lira": 'module u\nimport Core from "./nsb"\nimport Gone from "./nsg"\n' });
  assert.deepEqual(lira.links.filter(l => l.from === "u.lira").map(l => [l.name, l.to, l.declaration, l.namespaceModule]), [["Core", "nsb.ts", "/body/0", "core.ts"]]);
  assert.deepEqual(lira.issues.filter(i => i.file === "u.lira").map(i => [i.code, i.reason]), [["import-unverified", "unresolved"]]);
});

test("type-only namespaces: typeof and qualified types are valid, value uses are diagnosed and never linked", () => {
  const tb = { "core.ts": CORE, "tb.ts": 'export type * as t from "./core.js"\n' };
  const typed = { ...tb, "ok.ts": 'import type { t } from "./tb.js"\nexport type F = typeof t.f\nexport type S = t.Shape\n' };
  assert.deepEqual(diagnostics(typed, false), []);
  assert.deepEqual(diagnostics(typed, true), []);
  const p = project(typed);
  assert.deepEqual(issues(p), []);
  assert.deepEqual(linksFrom(p, "ok.ts"), [["t", "/body/0", "type", "any", null, null, "core.ts"]]);
  const wrong = { ...tb, "bad.ts": 'import { t } from "./tb.js"\nexport const n: number = t.f()\n' };
  assert.ok(codes(wrong).some(code => code === 1485 || code === 1362), JSON.stringify(codes(wrong)));
  const q = project(wrong);
  assert.deepEqual(issues(q).filter(i => i[0] === "bad.ts"), [["bad.ts", "import-type-as-value", "/body/0/items/0", false]]);
  assert.ok(!q.links.some(l => l.from === "bad.ts"));
  // A value namespace may be imported for type uses only.
  const both = project({ ...MAP, "tu.ts": 'import type { core } from "./barrel.js"\nexport type S = core.Shape\n' });
  assert.deepEqual(linksFrom(both, "tu.ts"), [["core", "/body/0", "type", "any", null, null, "core.ts"]]);
});

test("mixed erased and runtime namespace routes to one module stay unverified in both orders", () => {
  const base = { "core.ts": CORE, "v.ts": 'export * as ns from "./core.js"\n', "t.ts": 'export type * as ns from "./core.js"\n',
    "u.ts": 'import { ns } from "./i.js"\nexport const n: number = ns.f()\n' };
  // The compiler keeps the alias it meets first: type first is an error, value first is not.
  const typeFirst = { ...base, "i.ts": 'export * from "./t.js"\nexport * from "./v.js"\n' };
  const valueFirst = { ...base, "i.ts": 'export * from "./v.js"\nexport * from "./t.js"\n' };
  assert.ok(codes(typeFirst).some(code => code === 1485 || code === 1362), JSON.stringify(codes(typeFirst)));
  assert.deepEqual(diagnostics(valueFirst, true), []);
  // Lira does not model that order, so neither choice is linked.
  for (const files of [typeFirst, valueFirst]) {
    const p = project(files);
    assert.deepEqual(issues(p), [["u.ts", "import-unverified", "/body/0/items/0", false]]);
    assert.ok(!p.links.some(l => l.from === "u.ts"));
  }
  // Through `export type *` onto value aliases, the same conservative outcome.
  for (const i of ['export type * from "./v.js"\nexport * from "./w.js"\n', 'export * from "./w.js"\nexport type * from "./v.js"\n']) {
    const p = project({ ...base, "w.ts": 'export * as ns from "./core.js"\n', "i.ts": i });
    assert.deepEqual(issues(p), [["u.ts", "import-unverified", "/body/0/items/0", false]], i);
    assert.ok(!p.links.some(l => l.from === "u.ts"), i);
  }
});

test("a normal namespace import is unchanged", () => {
  const p = project({ "core.ts": CORE, "n.ts": 'import * as core from "./core.js"\nexport { core }\nexport const n: number = core.f()\n',
    "u.ts": 'import { core } from "./n.js"\n' });
  assert.deepEqual(issues(p), []);
  assert.deepEqual(p.links, [
    { from: "n.ts", at: "/body/0", name: "core", to: "core.ts", binding: "namespace" },
    { from: "u.ts", at: "/body/0/items/0", name: "core", to: "n.ts", binding: "export", imported: "core", declaration: "/body/0" },
  ]);
});

test("Lira and Python refuse namespace re-exports at their paths", () => {
  const source = 'export * as core from "./core.js"\nexport type * as types from "./types.js"\n';
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const at = keyword => r.issues.filter(i => i.target === target && i.keyword === keyword).map(i => i.path);
    assert.deepEqual(at("ts.export.namespace"), ["/body/0", "/body/1"], target);
    assert.deepEqual(at("ts.export.type"), ["/body/1"], target);
    assert.ok(r.issues.some(i => i.target === target && i.keyword === "ts.export.namespace" && /LIRA-105/.test(i.message)), target);
  }
});
