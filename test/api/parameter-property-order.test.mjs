// LIRA-116 (D114): a non-generic constructor with parameter properties keeps
// the explicit lowering (D085) only where it is exact under all four
// class-field configurations (ES2015 or ES2022, useDefineForClassFields true
// or false). TypeScript assigns parameter properties right after super(...)
// and before instance field initializers, and with ES2022 define semantics
// declares their fields ahead of all other instance fields. Where the
// lowering would change own-key order, a field initializer's view of a
// parameter property, a diagnostic, or an accessor's definition versus
// assignment, the constructor keeps its exact text: no field, write, link or
// fact is synthesized, and Lira and Python refuse it with a reason.
// Every source here is authored; runtime checks run only these sources and
// their reprints.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript, serializeIR, operations } from "../../tools/bidirectional/index.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";
import { compileProject } from "../../tools/ts_project_gate.mjs";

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
function load(code, names, target, define) {
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target, useDefineForClassFields: define } }).outputText;
  return new Function("exports", js + `\nreturn { ${names.join(", ")} };`)({});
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
    const observe = code => {
      try { return probe(load(code, names, target, define)); } catch (error) { return { threw: error.constructor.name }; }
    };
    const [x, y] = [source, trip.code].map(observe);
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
  // Only facts the lowering would invent count: a fact for a parameter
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
function refused(source, path) {
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = out.issues.filter(i => i.target === target && i.blocking && i.keyword === "ts.syntax.Constructor");
    assert.deepEqual(found.map(i => i.path), [path], target);
    assert.match(found[0].message, /LIRA-116/, target);
  }
}
const portable = source => {
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.issues.filter(i => i.blocking), []);
  assert.deepEqual(out.files.map(f => f.target).sort(), ["lira", "py", "ts"]);
};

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
  // The former lowering, written out: a, b, value in every mode. This is the
  // drift the kept text avoids.
  const explicit = "export class Box {\n  a = 1\n  b = 2\n  value: number\n  constructor(value: number) {\n    this.value = value\n  }\n}\n";
  for (const [label, target, define] of MODES)
    assert.deepEqual(Object.keys(new (load(explicit, ["Box"], target, define).Box)(3)), ["a", "b", "value"], label);
});

test("a field initializer reading this.value: TS2729 and undefined only under ES2022 define, 7 in the other three", () => {
  const source = "export class Reader {\n  a: number = this.value\n  constructor(public value: number) {\n  }\n}\n";
  const r = read(source);
  // The reader pins ES2022 with define semantics.
  assert.deepEqual(codes(r), [2729]);
  assert.deepEqual(shape(r.ir.body[0].members), [["property", "a"], ["opaque", "Constructor"]]);
  kept(source, r, 0, 1, ["value"]);
  // `this` in the initializer binds to the class; `value` has no link.
  assert.deepEqual(r.links.filter(l => l.name === "value"), []);
  const trip = exact(source);
  assert.deepEqual(nodeNext(source), [2729]);
  const seen = matrix(source, trip, ["Reader"], ({ Reader }) => new Reader(7).a);
  for (const [label] of MODES) {
    const failing = label === "ES2022 define";
    assert.deepEqual(seen[label], { codes: failing ? [2729] : [], value: failing ? undefined : 7 }, label);
  }
  refused(source, "/body/0/members/1");
  // The former lowering would read undefined in every mode.
  const explicit = "export class Reader {\n  a: number = this.value\n  value: number\n  constructor(value: number) {\n    this.value = value\n  }\n}\n";
  for (const [label, target, define] of MODES)
    assert.equal(new (load(explicit, ["Reader"], target, define).Reader)(7).a, undefined, label);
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
  // A definition in one form and an assignment through the setter in the
  // other would differ; source and reprint agree in every mode.
  matrix(inherited, trip, ["Child"], ({ Child }) => {
    const c = new Child(4);
    return [c.seen, c.value, Object.getOwnPropertyNames(c), Object.getOwnPropertyDescriptor(c, "value") ?? null];
  });
  const self = "export class Self {\n  constructor(public value: number) {\n  }\n  get value(): number {\n    return 1\n  }\n}\n";
  const s = read(self);
  assert.equal(s.ir.body[0].members[0].syntax, "Constructor");
  kept(self, s, 0, 0, ["value"]);
  // The authentic same-class getter stays modeled with its fact; no property fact is added.
  assert.deepEqual(shape(s.ir.body[0].members), [["opaque", "Constructor"], ["getter", "value"]]);
  assert.deepEqual(factsOf(s, "value"), [["getter", "/body/0/members/1"]]);
  const selfTrip = same(self);
  nodeNext(self);
  matrix(self, selfTrip, ["Self"], ({ Self }) => {
    const v = new Self(2);
    return [v.value, Object.getOwnPropertyNames(v)];
  });
});

test("defaults and arity: the kept text and the exact lowering keep length, keys and values", () => {
  const keptSource = "export class Tally {\n  total = 0\n  constructor(public value: number, extra: number = value + 1) {\n    this.total = value + extra\n  }\n}\n";
  const r = read(keptSource);
  kept(keptSource, r, 0, 1, ["value"]);
  const trip = exact(keptSource);
  assert.deepEqual(nodeNext(keptSource), []);
  const probe = cls => [cls.length, Object.keys(new cls(1)), new cls(1).total, new cls(1, 5).total];
  assert.deepEqual(matrix(keptSource, trip, ["Tally"], ({ Tally }) => probe(Tally)),
    everyMode({ codes: [], value: [1, ["value", "total"], 3, 6] }));
  // Control: the same defaults with the field after the constructor keep the lowering.
  const lowered = "export class Sum {\n  constructor(public value: number, extra: number = value + 1) {\n    this.total = value + extra\n  }\n  total: number\n}\n";
  const l = read(lowered);
  assert.deepEqual(shape(l.ir.body[0].members), [["property", "value"], ["constructor", "constructor"], ["property", "total"]]);
  assert.equal(l.ir.body[0].members[1].params[1].default.kind, "binary");
  const loweredTrip = same(lowered);
  assert.deepEqual(nodeNext(lowered), []);
  assert.deepEqual(matrix(lowered, loweredTrip, ["Sum"], ({ Sum }) => probe(Sum)),
    everyMode({ codes: [], value: [1, ["value", "total"], 3, 6] }));
});

test("portable controls: parameter properties, statics and later fields keep the lowering and reach Lira and Python", () => {
  const point = "export class Point {\n  static zero: number = 0\n  constructor(public x: number, private readonly y: number) {\n  }\n" +
    "  sum(): number {\n    return this.x + this.y\n  }\n}\n";
  const p = read(point);
  assert.deepEqual(shape(p.ir.body[0].members), [["property", "zero"], ["property", "x"], ["property", "y"], ["constructor", "constructor"], ["method", "sum"]]);
  portable(point);
  const pointTrip = same(point);
  assert.deepEqual(nodeNext(point), []);
  assert.deepEqual(matrix(point, pointTrip, ["Point"], ({ Point }) => { const v = new Point(1, 2); return [Object.keys(v), v.sum()]; }),
    everyMode({ codes: [], value: [["x", "y"], 3] }));

  const square = "export class Shape {\n  constructor(public name: string) {\n  }\n}\n" +
    "export class Square extends Shape {\n  constructor(name: string, public side: number) {\n    super(name)\n    this.area = side * side\n  }\n  area: number\n}\n";
  const q = read(square);
  assert.deepEqual(shape(q.ir.body[1].members), [["property", "side"], ["constructor", "constructor"], ["property", "area"]]);
  assert.deepEqual(q.ir.body[1].members[1].body.map(s => s.op), ["super", "set", "set"]);
  portable(square);
  const squareTrip = same(square);
  assert.deepEqual(nodeNext(square), []);
  assert.deepEqual(matrix(square, squareTrip, ["Square"], ({ Square }) => { const v = new Square("s", 3); return [Object.keys(v), v.area]; }),
    everyMode({ codes: [], value: [["name", "side", "area"], 9] }));
});

test("an inherited member named like a parameter property keeps the text, also without an accessor", () => {
  const source = "export class Base {\n  value: number = 0\n}\nexport class Child extends Base {\n  constructor(public value: number) {\n    super()\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(shape(r.ir.body[1].members), [["opaque", "Constructor"]]);
  kept(source, r, 1, 0, ["value"]);
  // Only the base's authentic field has a fact.
  assert.deepEqual(factsOf(r, "value"), [["property", "/body/0/members/0"]]);
  const trip = same(source);
  nodeNext(source);
  matrix(source, trip, ["Child"], ({ Child }) => { const c = new Child(3); return [Object.keys(c), c.value]; });
  refused(source, "/body/1/members/0");
});

// With ES2015 define semantics TypeScript defines the parameter property once
// with its value; the lowering defines it as undefined and then assigns it.
// A base constructor that returns a Proxy observes the difference.
test("a base constructor returning a Proxy, directly or through an ancestor, keeps the derived constructor's text", () => {
  // A module-local log (not exported, so the transpiled module keeps a local binding for load()).
  const root = "const log: string[] = []\n" +
    "export class Base {\n  constructor() {\n    return new Proxy(this, {\n      defineProperty(target, key, desc) {\n" +
    "        log.push(String(key) + \" \" + desc.value)\n        return Reflect.defineProperty(target, key, desc)\n      }\n    })\n  }\n}\n";
  const direct = root + "export class Child extends Base {\n  constructor(public value: number) {\n    super()\n  }\n}\n";
  const indirect = root + "export class Mid extends Base {\n  constructor() {\n    super()\n  }\n}\n" +
    "export class Child extends Mid {\n  constructor(public value: number) {\n    super()\n  }\n}\n";
  // Original order: one definition with the value, plus the field
  // declaration first under ES2022 define.
  const expected = { "ES2015 define": ["value 7"], "ES2015 assign": ["value 7"], "ES2022 assign": ["value 7"], "ES2022 define": ["value undefined", "value 7"] };
  for (const [label, source, at] of [["direct", direct, 2], ["indirect", indirect, 3]]) {
    const r = read(source);
    assert.deepEqual(shape(r.ir.body[at].members), [["opaque", "Constructor"]], label);
    kept(source, r, at, 0, ["value"]);
    const trip = same(source);
    nodeNext(source);
    const seen = matrix(source, trip, ["Child", "log"], ({ Child, log }) => {
      const c = new Child(7);
      return [[...log], Object.keys(c), c.value];
    });
    for (const [mode] of MODES) assert.deepEqual(seen[mode].value, [expected[mode], ["value"], 7], `${label} ${mode}`);
    refused(source, `/body/${at}/members/0`);
  }
  // The former lowering, written out, defines undefined first under ES2015 define.
  const explicit = root + "export class Child extends Base {\n  value: number\n  constructor(value: number) {\n    super()\n    this.value = value\n  }\n}\n";
  const { Child, log } = load(explicit, ["Child", "log"], ts.ScriptTarget.ES2015, true);
  new Child(7);
  assert.deepEqual(log, ["value undefined", "value 7"]);
});

test("unproven ancestry keeps the text: an ambient base, or a base constructor with any value return, even nested", () => {
  for (const [label, source, at] of [
    ["ambient base", "declare class Base {\n}\nexport class Child extends Base {\n  constructor(public value: number) {\n    super()\n  }\n}\n", 1],
    ["nested return", "export class Base {\n  constructor() {\n    const make = () => {\n      return 1\n    }\n    make()\n  }\n}\n" +
      "export class Child extends Base {\n  constructor(public value: number) {\n    super()\n  }\n}\n", 1],
  ]) {
    const r = read(source);
    assert.deepEqual(shape(r.ir.body[at].members), [["opaque", "Constructor"]], label);
    kept(source, r, at, 0, ["value"]);
  }
  // Control: an ordinary same-file base whose constructor returns nothing keeps the lowering.
  const ordinary = "export class Base {\n  constructor() {\n    return\n  }\n}\nexport class Child extends Base {\n  constructor(public value: number) {\n    super()\n  }\n}\n";
  const o = read(ordinary);
  assert.deepEqual(shape(o.ir.body[1].members), [["property", "value"], ["constructor", "constructor"]]);
});

test("explicit lowered IR documents stay compatible: version 1 and the same TypeScript", () => {
  // The IR the reader produced for Box before LIRA-116 is the explicit form's
  // IR (LIRA-101 keeps them equal); such saved documents still load and print.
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
