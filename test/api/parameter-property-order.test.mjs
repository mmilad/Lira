// LIRA-116 (D114): every constructor with parameter properties keeps its
// exact native text as an opaque member. The former explicit lowering (D085:
// a declared field plus `this.x = x` after super(...)) is not the same
// TypeScript program: it changes own-key order, a field initializer's view of
// a parameter property and its diagnostics, accessor definition versus
// assignment, and with ES2015 define semantics the definition itself (once
// with the value versus undefined and then a write), which a replaced
// Object.defineProperty or a Proxy receiver observes. No static class shape
// proves those away, so nothing is lowered and no field, write, link or fact
// is synthesized. Lira and Python refuse the kept constructor with a reason.
// The portable path is the explicit form written in the source, tested
// separately below, and saved documents in that form keep loading.
// Every source here is authored; runtime checks run only these sources and
// their reprints.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript, serializeIR, operations } from "../../tools/bidirectional/index.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";
import { compileProject } from "../../tools/ts_project_gate.mjs";

const NATIVE_DEFINE_PROPERTY = Object.defineProperty;
const slice = (source, span) => source.slice(span.start, span.end);
const read = source => {
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
const codes = r => r.diagnostics.map(d => d.code).sort((a, b) => a - b);
// The reprint reads back to the same IR, links and diagnostics.
function same(source) {
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  const [before, after] = [read(source), read(trip.code)];
  assert.deepEqual(after.ir.body, before.ir.body);
  assert.deepEqual(after.links, before.links);
  assert.deepEqual(codes(after), codes(before));
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  return trip;
}
// Also the same native syntax tree.
function exact(source) {
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
  return same(source);
}
// Strict NodeNext: the same diagnostic identities (code, message, excerpt and
// canonical identity) before and after the reprint, and the same exact spans
// where the reprint is the source text.
function nodeNext(source) {
  const output = convert({ from: "ts", source }, { target: ["ts"] }).files.find(f => f.target === "ts");
  assert.ok(output, source);
  const check = code => compileProject({ "a.ts": code }, { verbatimModuleSyntax: true }).diagnostics;
  const before = check(source), after = check(output.code);
  assert.deepEqual(after.map(d => d.canonical), before.map(d => d.canonical));
  assert.deepEqual(after.map(d => [d.code, d.message, d.text]), before.map(d => [d.code, d.message, d.text]));
  if (output.code === source) assert.deepEqual(after.map(d => [d.start, d.end]), before.map(d => [d.start, d.end]));
  return before.map(d => d.code);
}
const MODES = [
  ["ES2015 define", ts.ScriptTarget.ES2015, true], ["ES2015 assign", ts.ScriptTarget.ES2015, false],
  ["ES2022 assign", ts.ScriptTarget.ES2022, false], ["ES2022 define", ts.ScriptTarget.ES2022, true],
];
const ES2015_DEFINE = MODES[0];
// Strict type check of one in-memory file under a mode (no emit, nothing runs).
function diagnose(code, target, define) {
  const options = { strict: true, noEmit: true, skipLibCheck: true, target, module: ts.ModuleKind.ESNext, useDefineForClassFields: define };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (file, version) => file === "a.ts" ? ts.createSourceFile(file, code, version, true) : getSourceFile(file, version);
  host.fileExists = file => file === "a.ts" || ts.sys.fileExists(file);
  host.readFile = file => file === "a.ts" ? code : ts.sys.readFile(file);
  return ts.getPreEmitDiagnostics(ts.createProgram(["a.ts"], options, host)).map(d => [d.code, d.start, ts.flattenDiagnosticMessageText(d.messageText, "\n")]);
}
// Runs one authored module and observes it. A module may replace the global
// Object.defineProperty; it is restored afterwards whatever happens.
function observe(code, names, target, define, probe) {
  const saved = Object.defineProperty;
  try {
    const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target, useDefineForClassFields: define } }).outputText;
    return probe(new Function("exports", js + `\nreturn { ${names.join(", ")} };`)({}));
  } catch (error) {
    return { threw: error.constructor.name };
  } finally {
    Object.defineProperty = saved;
  }
}
// Runs the authored source and its reprint in each mode: the same
// diagnostics (with positions when the text is unchanged) and the same
// observations (a thrown error is observed by its class). Returns the
// source's codes and observation per mode label.
function matrix(source, trip, names, probe) {
  const seen = {};
  for (const [label, target, define] of MODES) {
    const [a, b] = [source, trip.code].map(code => diagnose(code, target, define));
    if (trip.code === source) assert.deepEqual(b, a, label);
    else assert.deepEqual(b.map(([c, , m]) => [c, m]), a.map(([c, , m]) => [c, m]), label);
    const [x, y] = [source, trip.code].map(code => observe(code, names, target, define, probe));
    assert.deepEqual(y, x, label);
    seen[label] = { codes: a.map(([c]) => c), value: x };
  }
  return seen;
}
const everyMode = value => Object.fromEntries(MODES.map(([label]) => [label, value]));
const shape = members => members.map(m => m.op === "opaque" ? ["opaque", m.syntax] : [m.kind, m.name]);
// The kept constructor is the authentic text at its exact range, and no
// parameter-property field, write, receiver link or write fact exists.
function kept(source, r, classAt, memberAt, names) {
  const cls = r.ir.body[classAt], path = `/body/${classAt}/members/${memberAt}`;
  const ctor = cls.members[memberAt];
  assert.deepEqual([ctor.op, ctor.syntax], ["opaque", "Constructor"], path);
  assert.equal(slice(source, r.spans[path]), ctor.text, path);
  assert.ok(ctor.text.startsWith("constructor(") && source.includes(ctor.text), ctor.text);
  assert.ok(!cls.members.some(m => m.kind === "property" && names.includes(m.name)), JSON.stringify(shape(cls.members)));
  const text = JSON.stringify(cls);
  for (const name of names) assert.ok(!text.includes(`"op":"set","target":{"kind":"member","parts":["this","${name}"]}`), name);
  assert.ok(r.links.every(l => !l.at.startsWith(path + "/")), JSON.stringify(r.links));
  // Only facts a lowering would invent count: a fact for a parameter
  // property inside the kept constructor, or at a synthesized property of
  // this class. Authentic same-named members (a base field or accessor, a
  // same-class accessor) keep their facts; the tests assert those separately.
  const members = `/body/${classAt}/members/`;
  const invented = e => names.includes(e.name) && e.action !== "read" && (e.at === path || e.at.startsWith(path + "/") ||
    (e.at.startsWith(members) && (m => m?.kind === "property" && names.includes(m.name))(cls.members[Number(e.at.slice(members.length).split("/")[0])])));
  assert.deepEqual(operations(r.ir).filter(invented), []);
}
// The authentic facts for `name`, as [action, at].
const factsOf = (r, name) => operations(r.ir).filter(e => e.name === name && e.action !== "read").map(e => [e.action, e.at]);
// Lira and Python refuse the kept constructor at its path, with the reason.
function refused(source, paths) {
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = out.issues.filter(i => i.target === target && i.blocking && i.keyword === "ts.syntax.Constructor");
    assert.deepEqual(found.map(i => i.path), [paths].flat(), target);
    for (const i of found) assert.match(i.message, /LIRA-116/, target);
  }
}
const portable = source => {
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.issues.filter(i => i.blocking), []);
  assert.deepEqual(out.files.map(f => f.target).sort(), ["lira", "py", "ts"]);
};

// ---------------------------------------------------------------- native

test("Box: own-key order value, a, b stays TypeScript's in all four modes (the LIRA-116 reproduction)", () => {
  const source = "export class Box {\n  a = 1\n  b = 2\n  constructor(public value: number) {\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(codes(r), []);
  assert.deepEqual(shape(r.ir.body[0].members), [["property", "a"], ["property", "b"], ["opaque", "Constructor"]]);
  assert.equal(r.ir.body[0].members[2].text, "constructor(public value: number) {\n  }");
  kept(source, r, 0, 2, ["value"]);
  const trip = exact(source);
  assert.deepEqual(nodeNext(source), []);
  const seen = matrix(source, trip, ["Box"], ({ Box }) => Object.keys(new Box(3)));
  assert.deepEqual(seen, everyMode({ codes: [], value: ["value", "a", "b"] }));
  refused(source, "/body/0/members/2");
  // The kept constructor is an opaque node, so the document is version 2.
  assert.equal(JSON.parse(serializeIR(r.ir).code).version, 2);
  // The former lowering, written out: a, b, value in every mode.
  const explicit = "export class Box {\n  a = 1\n  b = 2\n  value: number\n  constructor(value: number) {\n    this.value = value\n  }\n}\n";
  for (const [label, target, define] of MODES)
    assert.deepEqual(observe(explicit, ["Box"], target, define, ({ Box }) => Object.keys(new Box(3))), ["a", "b", "value"], label);
});

test("a field initializer reading this.value: TS2729 and undefined only under ES2022 define, 7 in the other three", () => {
  const source = "export class Reader {\n  a: number = this.value\n  constructor(public value: number) {\n  }\n}\n";
  const r = read(source);
  // The reader pins ES2022 with define semantics.
  assert.deepEqual(codes(r), [2729]);
  assert.deepEqual(shape(r.ir.body[0].members), [["property", "a"], ["opaque", "Constructor"]]);
  kept(source, r, 0, 1, ["value"]);
  assert.deepEqual(r.links.filter(l => l.name === "value"), []);
  const trip = exact(source);
  assert.deepEqual(nodeNext(source), [2729]);
  const seen = matrix(source, trip, ["Reader"], ({ Reader }) => new Reader(7).a);
  for (const [label] of MODES) {
    const failing = label === "ES2022 define";
    assert.deepEqual(seen[label], { codes: failing ? [2729] : [], value: failing ? undefined : 7 }, label);
  }
  refused(source, "/body/0/members/1");
  const explicit = "export class Reader {\n  a: number = this.value\n  value: number\n  constructor(value: number) {\n    this.value = value\n  }\n}\n";
  for (const [label, target, define] of MODES)
    assert.equal(observe(explicit, ["Reader"], target, define, ({ Reader }) => new Reader(7).a), undefined, label);
});

test("an uninitialized field above the constructor keeps its define-mode key after the parameter property", () => {
  const source = "export class Note {\n  text: string | undefined\n  constructor(public id: number) {\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(shape(r.ir.body[0].members), [["property", "text"], ["opaque", "Constructor"]]);
  kept(source, r, 0, 1, ["id"]);
  const trip = exact(source);
  assert.deepEqual(nodeNext(source), []);
  const seen = matrix(source, trip, ["Note"], ({ Note }) => Object.keys(new Note(1)));
  for (const [label, , define] of MODES)
    assert.deepEqual(seen[label], { codes: [], value: define ? ["id", "text"] : ["id"] }, label);
  refused(source, "/body/0/members/1");
});

test("derived: super(...), then the parameter property, then the field initializer, in all four modes", () => {
  const source = "export class Base {\n  order: string[] = []\n  constructor(tag: string) {\n    this.order.push(tag)\n  }\n}\n" +
    "export class Child extends Base {\n  extra = 1\n  constructor(public value: number) {\n    super(\"base\")\n    this.order.push(\"child\")\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(codes(r), []);
  assert.deepEqual(shape(r.ir.body[0].members), [["property", "order"], ["constructor", "constructor"]]);
  assert.deepEqual(shape(r.ir.body[1].members), [["property", "extra"], ["opaque", "Constructor"]]);
  kept(source, r, 1, 1, ["value"]);
  const trip = same(source);
  assert.deepEqual(nodeNext(source), []);
  const seen = matrix(source, trip, ["Child"], ({ Child }) => {
    const c = new Child(5);
    return [Object.keys(c), c.order, c.value, c.extra];
  });
  assert.deepEqual(seen, everyMode({ codes: [], value: [["order", "value", "extra"], ["base", "child"], 5, 1] }));
  refused(source, "/body/1/members/1");
});

test("derived: a statement before super(...) keeps the constructor's text", () => {
  const source = "export class Root {\n  constructor(n: number) {\n  }\n}\n" +
    "export class Late extends Root {\n  constructor(public value: number) {\n    const n = value + 1\n    super(n)\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(shape(r.ir.body[1].members), [["opaque", "Constructor"]]);
  kept(source, r, 1, 0, ["value"]);
  const trip = same(source);
  nodeNext(source);
  const seen = matrix(source, trip, ["Late"], ({ Late }) => { const l = new Late(2); return [Object.keys(l), l.value]; });
  for (const [label] of MODES) assert.deepEqual(seen[label].value, [["value"], 2], label);
});

test("accessor hazards: an inherited or same-class accessor named like a parameter property keeps the text", () => {
  const inherited = "export class Base {\n  seen: number[] = []\n  get value(): number {\n    return -1\n  }\n  set value(v: number) {\n    this.seen.push(v)\n  }\n}\n" +
    "export class Child extends Base {\n  constructor(public value: number) {\n    super()\n  }\n}\n";
  const r = read(inherited);
  assert.deepEqual(shape(r.ir.body[0].members), [["property", "seen"], ["getter", "value"], ["setter", "value"]]);
  assert.deepEqual(shape(r.ir.body[1].members), [["opaque", "Constructor"]]);
  kept(inherited, r, 1, 0, ["value"]);
  // The base's authentic accessors keep their facts; Child adds none.
  assert.deepEqual(factsOf(r, "value"), [["getter", "/body/0/members/1"], ["setter", "/body/0/members/2"]]);
  const trip = same(inherited);
  nodeNext(inherited);
  matrix(inherited, trip, ["Child"], ({ Child }) => {
    const c = new Child(4);
    return [c.seen, c.value, Object.getOwnPropertyNames(c), Object.getOwnPropertyDescriptor(c, "value") ?? null];
  });
  const self = "export class Self {\n  constructor(public value: number) {\n  }\n  get value(): number {\n    return 1\n  }\n}\n";
  const s = read(self);
  kept(self, s, 0, 0, ["value"]);
  assert.deepEqual(shape(s.ir.body[0].members), [["opaque", "Constructor"], ["getter", "value"]]);
  assert.deepEqual(factsOf(s, "value"), [["getter", "/body/0/members/1"]]);
  const selfTrip = same(self);
  nodeNext(self);
  matrix(self, selfTrip, ["Self"], ({ Self }) => { const v = new Self(2); return [v.value, Object.getOwnPropertyNames(v)]; });
});

test("an inherited field named like a parameter property keeps the text", () => {
  const source = "export class Base {\n  value: number = 0\n}\nexport class Child extends Base {\n  constructor(public value: number) {\n    super()\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(shape(r.ir.body[1].members), [["opaque", "Constructor"]]);
  kept(source, r, 1, 0, ["value"]);
  assert.deepEqual(factsOf(r, "value"), [["property", "/body/0/members/0"]]);
  const trip = same(source);
  nodeNext(source);
  matrix(source, trip, ["Child"], ({ Child }) => { const c = new Child(3); return [Object.keys(c), c.value]; });
  refused(source, "/body/1/members/0");
});

test("defaults and arity: kept constructors keep length, keys and values in all four modes", () => {
  const probe = cls => [cls.length, Object.keys(new cls(1)), new cls(1).total, new cls(1, 5).total];
  for (const [label, source, name, at] of [
    ["field above", "export class Tally {\n  total = 0\n  constructor(public value: number, extra: number = value + 1) {\n    this.total = value + extra\n  }\n}\n", "Tally", 1],
    ["field below", "export class Sum {\n  constructor(public value: number, extra: number = value + 1) {\n    this.total = value + extra\n  }\n  total: number\n}\n", "Sum", 0],
  ]) {
    const r = read(source);
    kept(source, r, 0, at, ["value"]);
    const trip = exact(source);
    assert.deepEqual(nodeNext(source), [], label);
    assert.deepEqual(matrix(source, trip, [name], exports => probe(exports[name])),
      everyMode({ codes: [], value: [1, ["value", "total"], 3, 6] }), label);
  }
});

test("formerly portable shapes keep their text too: only parameter properties, statics, later fields, a plain base", () => {
  const point = "export class Point {\n  static zero: number = 0\n  constructor(public x: number, private readonly y: number) {\n  }\n" +
    "  sum(): number {\n    return this.x + this.y\n  }\n}\n";
  const p = read(point);
  assert.deepEqual(shape(p.ir.body[0].members), [["property", "zero"], ["opaque", "Constructor"], ["method", "sum"]]);
  kept(point, p, 0, 1, ["x", "y"]);
  // `this.x` in sum is an unproven member read: only the receiver links.
  assert.deepEqual(p.links.filter(l => l.at.startsWith("/body/0/members/2/")).map(l => l.name), ["this", "this"]);
  // same(), not exact(): the writer parenthesizes the modeled `this.x + this.y`
  // (a known printer normalization); the kept constructor text is checked above and here.
  const pointTrip = same(point);
  assert.ok(pointTrip.code.includes(p.ir.body[0].members[1].text), pointTrip.code);
  assert.deepEqual(nodeNext(point), []);
  assert.deepEqual(matrix(point, pointTrip, ["Point"], ({ Point }) => { const v = new Point(1, 2); return [Object.keys(v), v.sum()]; }),
    everyMode({ codes: [], value: [["x", "y"], 3] }));
  refused(point, "/body/0/members/1");

  const square = "export class Shape {\n  constructor(public name: string) {\n  }\n}\n" +
    "export class Square extends Shape {\n  constructor(name: string, public side: number) {\n    super(name)\n    this.area = side * side\n  }\n  area: number\n}\n";
  const q = read(square);
  assert.deepEqual(shape(q.ir.body[1].members), [["opaque", "Constructor"], ["property", "area"]]);
  kept(square, q, 0, 0, ["name"]);
  kept(square, q, 1, 0, ["side"]);
  const squareTrip = same(square);
  assert.deepEqual(nodeNext(square), []);
  assert.deepEqual(matrix(square, squareTrip, ["Square"], ({ Square }) => { const v = new Square("s", 3); return [Object.keys(v), v.area]; }),
    everyMode({ codes: [], value: [["name", "side", "area"], 9] }));
  refused(square, ["/body/0/members/0", "/body/1/members/0"]);
});

// With ES2015 define semantics TypeScript defines a parameter property once
// with its value; a lowering defines it as undefined and then assigns it.
// The next three tests observe that difference without any static hint in
// the class itself. A module-local log (not exported) keeps a local binding
// in the transpiled module for the probe.
const LOGGED = { "ES2015 define": ["value 7"], "ES2015 assign": ["value 7"], "ES2022 assign": ["value 7"], "ES2022 define": ["value undefined", "value 7"] };

test("a base constructor returning a Proxy, directly or through an ancestor", () => {
  const root = "const log: string[] = []\n" +
    "export class Base {\n  constructor() {\n    return new Proxy(this, {\n      defineProperty(target, key, desc) {\n" +
    "        log.push(String(key) + \" \" + desc.value)\n        return Reflect.defineProperty(target, key, desc)\n      }\n    })\n  }\n}\n";
  const direct = root + "export class Child extends Base {\n  constructor(public value: number) {\n    super()\n  }\n}\n";
  const indirect = root + "export class Mid extends Base {\n  constructor() {\n    super()\n  }\n}\n" +
    "export class Child extends Mid {\n  constructor(public value: number) {\n    super()\n  }\n}\n";
  for (const [label, source, at] of [["direct", direct, 2], ["indirect", indirect, 3]]) {
    const r = read(source);
    assert.deepEqual(shape(r.ir.body[at].members), [["opaque", "Constructor"]], label);
    kept(source, r, at, 0, ["value"]);
    const trip = same(source);
    nodeNext(source);
    const seen = matrix(source, trip, ["Child", "log"], ({ Child, log }) => { const c = new Child(7); return [[...log], Object.keys(c), c.value]; });
    for (const [mode] of MODES) assert.deepEqual(seen[mode].value, [LOGGED[mode], ["value"], 7], `${label} ${mode}`);
  }
  const explicit = root + "export class Child extends Base {\n  value: number\n  constructor(value: number) {\n    super()\n    this.value = value\n  }\n}\n";
  const [, target, define] = ES2015_DEFINE;
  assert.deepEqual(observe(explicit, ["Child", "log"], target, define, ({ Child, log }) => { new Child(7); return log; }), ["value undefined", "value 7"]);
});

test("reviewer counterexample 1: a plain base, with Child re-prototyped onto a constructing Proxy at runtime", () => {
  const source = "const log: string[] = []\nclass Base {\n}\nexport class Child extends Base {\n  constructor(public value: number) {\n    super()\n  }\n}\n" +
    "Object.setPrototypeOf(Child, new Proxy(Base, {\n  construct(target, args, newTarget) {\n" +
    "    return new Proxy(Reflect.construct(target, args, newTarget), {\n      defineProperty(target, key, descriptor) {\n" +
    "        log.push(String(key) + \" \" + descriptor.value)\n        return Reflect.defineProperty(target, key, descriptor)\n      }\n    })\n  }\n}))\n";
  const r = read(source);
  assert.deepEqual(shape(r.ir.body[2].members), [["opaque", "Constructor"]]);
  kept(source, r, 2, 0, ["value"]);
  const trip = same(source);
  nodeNext(source);
  const seen = matrix(source, trip, ["Child", "log"], ({ Child, log }) => { const c = new Child(7); return [[...log], Object.keys(c), c.value]; });
  for (const [mode] of MODES) assert.deepEqual(seen[mode].value, [LOGGED[mode], ["value"], 7], mode);
  refused(source, "/body/2/members/0");
  const explicit = source.replace("  constructor(public value: number) {\n    super()\n  }\n",
    "  value: number\n  constructor(value: number) {\n    super()\n    this.value = value\n  }\n");
  assert.notEqual(explicit, source);
  const [, target, define] = ES2015_DEFINE;
  assert.deepEqual(observe(explicit, ["Child", "log"], target, define, ({ Child, log }) => { new Child(7); return log; }), ["value undefined", "value 7"]);
});

test("reviewer counterexample 2: a non-derived class with a replaced Object.defineProperty", () => {
  const source = "const log: string[] = []\nexport class Box {\n  constructor(public value: number) {\n  }\n}\n" +
    "const old = Object.defineProperty\n" +
    "Object.defineProperty = function (target: any, key: any, descriptor: any) {\n  log.push(String(key) + \" \" + descriptor.value)\n  return old(target, key, descriptor)\n}\n";
  const r = read(source);
  assert.deepEqual(shape(r.ir.body[1].members), [["opaque", "Constructor"]]);
  kept(source, r, 1, 0, ["value"]);
  const trip = same(source);
  nodeNext(source);
  // Only ES2015 define emits Object.defineProperty for the class.
  const seen = matrix(source, trip, ["Box", "log"], ({ Box, log }) => { const b = new Box(7); return [[...log], Object.keys(b), b.value]; });
  for (const [mode] of MODES)
    assert.deepEqual(seen[mode].value, [mode === "ES2015 define" ? ["value 7"] : [], ["value"], 7], mode);
  // observe() restored the global after each run.
  assert.equal(Object.defineProperty, NATIVE_DEFINE_PROPERTY);
  const explicit = source.replace("  constructor(public value: number) {\n  }\n", "  value: number\n  constructor(value: number) {\n    this.value = value\n  }\n");
  assert.notEqual(explicit, source);
  const [, target, define] = ES2015_DEFINE;
  assert.deepEqual(observe(explicit, ["Box", "log"], target, define, ({ Box, log }) => { new Box(7); return log; }), ["value undefined"]);
});

// -------------------------------------------------------------- portable

test("portable: the explicit form written in the source reaches Lira and Python and keeps its own behavior", () => {
  const point = "export class Point {\n  static zero: number = 0\n  x: number\n  private readonly y: number\n" +
    "  constructor(x: number, y: number) {\n    this.x = x\n    this.y = y\n  }\n  sum(): number {\n    return this.x + this.y\n  }\n}\n";
  const p = read(point);
  assert.deepEqual(shape(p.ir.body[0].members), [["property", "zero"], ["property", "x"], ["property", "y"], ["constructor", "constructor"], ["method", "sum"]]);
  portable(point);
  const pointTrip = same(point);
  assert.deepEqual(matrix(point, pointTrip, ["Point"], ({ Point }) => { const v = new Point(1, 2); return [Object.keys(v), v.sum()]; }),
    everyMode({ codes: [], value: [["x", "y"], 3] }));
  // Its own links: the receiver of each write binds to the constructor.
  const ctor = "/body/0/members/3";
  assert.deepEqual(p.links.filter(l => l.at.startsWith(ctor + "/") && l.name === "this").map(l => [l.at, l.binding]),
    [[ctor + "/body/0/target", ctor], [ctor + "/body/1/target", ctor]]);

  const square = "export class Shape {\n  name: string\n  constructor(name: string) {\n    this.name = name\n  }\n}\n" +
    "export class Square extends Shape {\n  side: number\n  constructor(name: string, side: number) {\n    super(name)\n    this.side = side\n    this.area = side * side\n  }\n  area: number\n}\n";
  const q = read(square);
  assert.deepEqual(q.ir.body[1].members[1].body.map(s => s.op), ["super", "set", "set"]);
  portable(square);
  same(square);
});

test("explicit lowered IR documents stay compatible: version 1 and the same TypeScript", () => {
  // Documents saved before LIRA-116 hold the explicit form's IR (D099 kept the
  // lowering equal to it); they still load and print as that explicit class.
  const explicit = "export class Box {\n  a = 1\n  b = 2\n  value: number\n  constructor(value: number) {\n    this.value = value\n  }\n}\n";
  const r = read(explicit);
  assert.deepEqual(shape(r.ir.body[0].members), [["property", "a"], ["property", "b"], ["property", "value"], ["constructor", "constructor"]]);
  const saved = serializeIR(r.ir);
  assert.equal(JSON.parse(saved.code).version, 1);
  const out = convert({ from: "json", source: saved.code }, { target: ["ts"] });
  assert.deepEqual(out.issues.filter(i => i.blocking), []);
  assert.equal(out.files.find(f => f.target === "ts").code, roundTrip(explicit).code);
  assert.deepEqual(convert({ from: "ts", source: out.files.find(f => f.target === "ts").code }, { target: "ir" }).ir.body, r.ir.body);
});
