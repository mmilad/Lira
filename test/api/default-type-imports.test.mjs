// LIRA-106: TypeScript type-only default imports `import type D from "./m.js"`.
// D binds the module's default export for type uses; the whole clause is
// erased with its module load. Mixed named/namespace default clauses stay
// opaque; LIRA-274 adds the ordinary runtime form. Pinned to TypeScript 5.9.3
// NodeNext, with and without verbatimModuleSyntax; compiler output is
// transpiled or type checked as a whole map, never run.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, resolveProject, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript } from "../../tools/bidirectional/index.mjs";
import { compileProject, measureProject } from "../../tools/ts_project_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const moduleLines = source => ts.transpileModule(source, { fileName: "input.mts", compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, verbatimModuleSyntax: true,
} }).outputText.split("\n").filter(l => /^(import|export)\b/.test(l));
const diagnostics = (files, verbatimModuleSyntax) => compileProject(files, { verbatimModuleSyntax }).diagnostics.map(d => [d.file, d.code]);
const codes = (files, verbatimModuleSyntax = true) => diagnostics(files, verbatimModuleSyntax).map(([, code]) => code);
const project = (files, entry) => resolveProject({ files, ...(entry ? { entry } : {}) });
const issues = p => p.issues.map(i => [i.file, i.code, i.path ?? null, i.blocking, ...(i.reason ? [i.reason] : [])]);
const linksFrom = (p, file) => p.links.filter(l => l.from === file)
  .map(l => [l.name, l.imported, l.declaration, l.lane ?? "value", l.meaning ?? null, l.origin ?? null]);

test("import type D from keeps its exact form, name span and JSON, and is erased with its module load", () => {
  const source = 'import type D from "./d.js"\nexport const k: number = 1\n';
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  assert.deepEqual(r.ir.body[0], { op: "import", source: "./d.js", style: "default", typeOnly: true, items: [{ name: "default", alias: "D" }] });
  assert.equal(slice(source, r.spans["/body/0"]), 'import type D from "./d.js"');
  assert.equal(slice(source, r.spans["/body/0/items/0"]), "D");
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.ok(trip.code.includes('import type D from "./d.js";'), trip.code);
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  assert.deepEqual(moduleLines(source), ["export const k = 1;"]);
  assert.deepEqual(moduleLines(trip.code), ["export const k = 1;"]);
});

test("runtime default imports and type defaults mixed with other bindings stay opaque; the compiler rejects the mixtures", () => {
  // LIRA-274: retain the historical literal name for the existing receipt;
  // LIRA-276 also admits one unaliased type-only named item.
  assert.deepEqual(importTypeScript('import D from "./d.js"\n').ir.body[0],
    {op:"import",source:"./d.js",style:"default",items:[{name:"default",alias:"D"}]});
  assert.deepEqual(importTypeScript('import D, { type A } from "./d.js"\n').ir.body[0],
    {op:"import",source:"./d.js",style:"default",items:[{name:"default",alias:"D"},{name:"A",alias:null,typeOnly:true}]});
  for (const source of ['import type D, { A } from "./d.js"\n', 'import type D, * as ns from "./d.js"\n',
    'import type \\u0044 from "./d.js"\n']) {
    const r = importTypeScript(source);
    assert.ok(!r.ir || (r.ir.body[0].op === "opaque" && r.ir.body[0].syntax === "ImportDeclaration"), source);
  }
  const d = { "d.ts": "export default interface D {\n  a: number\n}\nexport interface A {\n  b: number\n}\n" };
  for (const line of ['import type D, { A } from "./d.js"', 'import type D, * as ns from "./d.js"']) {
    const files = { ...d, "u.ts": line + "\nexport const k: number = 1\n" };
    assert.ok(codes(files).includes(1363), line + " " + JSON.stringify(codes(files)));
    const p = project(files);
    assert.deepEqual(issues(p).filter(i => i[0] === "u.ts"), [["u.ts", "unsupported-import", "/body/0", false]], line);
    assert.ok(!p.links.some(l => l.from === "u.ts"), line);
  }
});

// A synthetic default type fixture: every provable kind of default declaration.
const MAP = {
  "iface.ts": "export default interface Shape {\n  a: number\n}\n",
  "klass.ts": "export default class Box {\n  w: number = 1\n}\n",
  "fn.ts": "export default function make(): number {\n  return 1\n}\n",
  "val.ts": "export const v: number = 2\nexport { v as default }\n",
  "alias.ts": "export type Pair = { a: number }\nexport type { Pair as default }\n",
  "named.ts": "export interface Named {\n  n: number\n}\nexport type { Named as default }\n",
  "use.ts": 'import type Shape from "./iface.js"\nimport type Box from "./klass.js"\nimport type make from "./fn.js"\n' +
    'import type v from "./val.js"\nimport type Pair from "./alias.js"\nimport type Named from "./named.js"\n' +
    "export type S = { s: Shape; b: Box; m: typeof make; v: typeof v; p: Pair; n: Named }\nexport const k: number = 1\n",
};

test("each type default import links its exact default declaration; every edge is a type edge", () => {
  assert.deepEqual(diagnostics(MAP, false), []);
  assert.deepEqual(diagnostics(MAP, true), []);
  const p = project(MAP, "use.ts");
  assert.deepEqual(issues(p), []);
  assert.deepEqual(linksFrom(p, "use.ts"), [
    ["Shape", "default", "/body/0", "type", "type", null],
    ["Box", "default", "/body/0", "type", "both", null],
    ["make", "default", "/body/0", "type", "value", null],
    ["v", "default", "/body/0", "type", "value", null],
    ["Pair", "default", "/body/0", "type", "type", null],
    ["Named", "default", "/body/0", "type", "type", null],
  ]);
  // The declaration is the real statement, kept as opaque text where the reader cannot model it.
  const spans = file => p.modules.find(m => m.file === file).spans;
  assert.equal(slice(MAP["klass.ts"], spans("klass.ts")["/body/0"]), "export default class Box {\n  w: number = 1\n}");
  assert.equal(p.modules.find(m => m.file === "klass.ts").ir.body[0].op, "opaque");
  assert.ok(p.edges.filter(e => e.from === "use.ts").every(e => e.lane === "type" && e.status === "resolved"));
  assert.deepEqual(p.reachable, ["use.ts"]);
  assert.deepEqual(moduleLines(MAP["use.ts"]), ["export const k = 1;"]);
});

test("the compiler resolves every type default binding to the same declaration, before and after reprinting", () => {
  const m = measureProject(MAP, { compiler: { verbatimModuleSyntax: true } });
  // A variable's compiler declaration lies inside the statement Lira records; every other kind is exact.
  assert.deepEqual(m.graph.bindings.map(b => [b.name, b.parity]),
    [["Shape", "exact"], ["Box", "exact"], ["make", "exact"], ["v", "contains"], ["Pair", "exact"], ["Named", "exact"]]);
  assert.deepEqual(m.graph.nativeOnly, []);
  assert.deepEqual(m.graph.edges.map(e => e.parity), Array(6).fill("equal"));
  assert.deepEqual([m.diagnostics.original.count, m.diagnostics.canonical.status, m.graphRoundTrip.status], [0, "equal", "equal"]);
});

test("meaning controls: a value default needs typeof, and value uses are the compiler's to reject", () => {
  const plain = { "fn.ts": MAP["fn.ts"], "u.ts": 'import type make from "./fn.js"\nexport type M = make\n' };
  assert.ok(codes(plain).includes(2749), JSON.stringify(codes(plain)));
  assert.deepEqual(linksFrom(project(plain), "u.ts"), [["make", "default", "/body/0", "type", "value", null]]);
  const value = { "klass.ts": MAP["klass.ts"], "u.ts": 'import type Box from "./klass.js"\nexport const b: Box = new Box()\n' };
  assert.ok(codes(value).includes(1361), JSON.stringify(codes(value)));
});

test("missing, absent, star-only, opaque, ambiguous and duplicate defaults are never guessed", () => {
  const files = {
    "klass.ts": MAP["klass.ts"],
    "nodef.ts": "export const x: number = 1\n",
    "star.ts": 'export * from "./klass.js"\n',
    "expr.ts": "const base: number = 1\nexport default base\n",
    "dual.ts": "export interface I {\n  a: number\n}\nexport const I: number = 1\nexport { I as default }\n",
    "over.ts": "export default function f(a: string): number\nexport default function f(a: number): number\nexport default function f(a: string | number): number {\n  return 1\n}\n",
  };
  const use = {
    "nodef.ts": 'import type N from "./nodef.js"\n', "star.ts": 'import type S from "./star.js"\n', "gone": 'import type G from "./gone.js"\n',
    "pkg": 'import type P from "pkg"\n', "expr.ts": 'import type E from "./expr.js"\nexport type T = typeof E\n',
    "dual.ts": 'import type I from "./dual.js"\n', "over.ts": 'import type F from "./over.js"\nexport type T = typeof F\n',
  };
  const map = { ...files, ...Object.fromEntries(Object.entries(use).map(([k, v]) => ["u-" + k.replace(/\.ts$/, "") + ".ts", v])) };
  // The compiler: no default export (TS1192), also through export *; missing and external modules (TS2307).
  const c = codes(map);
  assert.ok(c.includes(1192) && c.includes(2307), JSON.stringify(c));
  for (const ok of ["expr.ts", "dual.ts", "over.ts"]) {
    const only = { [ok]: files[ok], ["u.ts"]: use[ok] };
    assert.deepEqual(diagnostics(only, true), [], ok);
  }
  const p = project(map);
  assert.deepEqual(issues(p).filter(i => i[0].startsWith("u-")), [
    ["u-dual.ts", "import-unverified", "/body/0/items/0", false],
    ["u-expr.ts", "import-unverified", "/body/0/items/0", false],
    ["u-gone.ts", "import-missing", "/body/0", true],
    ["u-nodef.ts", "import-not-exported", "/body/0/items/0", true],
    ["u-over.ts", "import-unverified", "/body/0/items/0", false],
    ["u-star.ts", "import-not-exported", "/body/0/items/0", true],
  ]);
  assert.deepEqual(p.issues.find(i => i.file === "u-expr.ts").opaque, ["/body/1"]);
  assert.deepEqual(p.links.filter(l => l.from.startsWith("u-")), []);
  // Two default classes: the compiler reports TS2528, Lira links neither.
  const two = { "two.ts": "export default class A {\n}\nexport default class B {\n}\n", "u.ts": 'import type T from "./two.js"\n' };
  assert.ok(codes(two).includes(2528), JSON.stringify(codes(two)));
  const q = project(two);
  assert.deepEqual(issues(q), [["u.ts", "import-unverified", "/body/0/items/0", false]]);
  assert.deepEqual(q.links, []);
});

test("value imports of an opaque default are unchanged: still unverified", () => {
  const files = { "klass.ts": MAP["klass.ts"], "u.ts": 'import { default as B } from "./klass.js"\nexport const b: B = new B()\n' };
  assert.deepEqual(diagnostics(files, true), []);
  const p = project(files);
  assert.deepEqual(issues(p), [["u.ts", "import-unverified", "/body/0/items/0", false]]);
  assert.deepEqual(p.issues[0].opaque, ["/body/0"]);
  assert.deepEqual(p.links, []);
  assert.deepEqual(p.modules.find(m => m.file === "klass.ts").exports, []);
});

test("a re-exported type default import forwards to its declaration", () => {
  const files = {
    "klass.ts": MAP["klass.ts"], "re.ts": 'import type Box from "./klass.js"\nexport type { Box }\n',
    "ru.ts": 'import type { Box } from "./re.js"\nexport type R = { b: Box }\nexport const k: number = 1\n',
  };
  assert.deepEqual(diagnostics(files, false), []);
  assert.deepEqual(diagnostics(files, true), []);
  const p = project(files);
  assert.deepEqual(issues(p), []);
  assert.deepEqual(linksFrom(p, "ru.ts"), [["Box", "Box", "/body/0/items/0", "type", "both", { file: "klass.ts", declaration: "/body/0", name: "default" }]]);
  assert.deepEqual(p.links.find(l => l.from === "ru.ts").via, [{ file: "re.ts", path: "/body/0/items/0" }]);
  const value = project({ ...files, "rv.ts": 'import { Box } from "./re.js"\n' });
  assert.deepEqual(issues(value).filter(i => i[0] === "rv.ts"), [["rv.ts", "import-type-as-value", "/body/0/items/0", false]]);
});

test("Lira and Python refuse type default imports at their paths", () => {
  const r = convert({ from: "ts", source: 'import type D from "./d.js"\n' }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const at = keyword => r.issues.filter(i => i.target === target && i.keyword === keyword).map(i => i.path);
    assert.deepEqual(at("ts.import.default"), ["/body/0"], target);
    assert.deepEqual(at("ts.import.type"), ["/body/0"], target);
    assert.ok(r.issues.some(i => i.target === target && i.keyword === "ts.import.default" && /LIRA-106/.test(i.message)), target);
  }
});
test("default as a named specifier preserves whole-clause erasure versus per-item module evaluation", () => {
  const d = "export default class Core {}\nexport interface Shape { x: number }\n";
  const forms = [
    ['import type { default as Renamed, Shape } from "./d.js";', "type"],
    ['import { type default as Renamed, type Shape } from "./d.js";', undefined],
  ];
  for (const [source, lane] of forms) {
    const files = { "d.ts":d, "u.ts":source + "\nexport type Result = {r: Renamed, t: Shape};" };
    assert.deepEqual(diagnostics(files,true),[]);
    assert.equal(roundTrip(source).ok,true);
    const p = project(files);
    assert.deepEqual(issues(p),[]);
    assert.equal(p.edges[0].lane,lane);
    assert.deepEqual(p.links.map(l=>[l.name,l.imported,l.lane]),
      [["Renamed","default","type"],["Shape","Shape","type"]]);
  }
});
