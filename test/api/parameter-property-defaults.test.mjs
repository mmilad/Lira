// LIRA-110: a constructor with parameter properties whose parameter default
// reads `this` or `super` keeps its exact text. TypeScript evaluates the
// default before it assigns the parameter properties; the explicit lowering
// (D085) would check the same read against a declared field and report
// TS2565, so the native reprint keeps the parameter-property syntax instead.
// LIRA-116 (D114) kept every parameter-property constructor as text. D115
// models the supported native form, but a constructor whose default reads
// `this` or `super` (also inside a nested function, conservatively) or holds
// unmodeled syntax still keeps its exact text.
// Runtime checks run only the authored sources below and their reprints.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript } from "../../tools/bidirectional/index.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";

const read = source => {
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
const codes = r => r.diagnostics.map(d => d.code).sort();
// The native reprint has the same syntax tree and diagnostics as the source,
// and reads back to the same IR and links.
function exact(source) {
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  const [before, after] = [read(source), read(trip.code)];
  assert.deepEqual(after.ir.body, before.ir.body);
  assert.deepEqual(after.links, before.links);
  assert.deepEqual(codes(after), codes(before));
  return trip;
}
function load(code, names) {
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function("exports", js + `\nreturn { ${names.join(", ")} };`)({});
}

test("a default reading this.x keeps the constructor's parameter properties, with no new TS2565", () => {
  const source = "export class P {\n  constructor(private x: number, y: number = this.x) {}\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const members = r.ir.body[0].members;
  assert.deepEqual(members.map(m => [m.op, m.syntax]), [["opaque", "Constructor"]]);
  assert.equal(members[0].text, "constructor(private x: number, y: number = this.x) {}");
  const trip = exact(source);
  assert.ok(trip.code.includes("constructor(private x: number, y: number = this.x) {}"), trip.code);
  assert.ok(!read(trip.code).diagnostics.some(d => d.code === 2565));
  const facts = JSON.parse(convert({ from: "ts", source }, { target: "facts" }).files[0].code);
  const at = "/body/0/members/0", span = facts.spans[at];
  assert.deepEqual(facts.operations.map(({ action, name }) => [action, name]), [["class", "P"], ["opaque", "ts.Constructor"]]);
  assert.equal(source.slice(span.start, span.end), members[0].text);
  assert.deepEqual(facts.links, []);
});

test("derived constructors, arrow and nested captures and super reads keep their text and their own diagnostics", () => {
  const sources = [
    "class Base {\n  constructor(z: number) {\n  }\n  m(): number {\n    return 1\n  }\n}\n" +
      "export class P extends Base {\n  constructor(private x: number, y: number = this.x) {\n    super(y)\n  }\n}\n",
    "export class Q {\n  constructor(protected x: number, read: () => number = () => this.x) {\n  }\n}\n",
    "export class R {\n  constructor(public x: number, read: () => number = function (): number { return 1 }) {\n  }\n}\n",
    "class Base {\n  m(): number {\n    return 1\n  }\n}\n" +
      "export class S extends Base {\n  constructor(readonly x: number, y: number = super.m()) {\n    super()\n  }\n}\n",
  ];
  for (const source of sources) {
    const r = read(source);
    const cls = r.ir.body.at(-1);
    const ctor = cls.members.find(m => m.op === "opaque" || m.kind === "constructor");
    // Each keeps its exact text: three read `this` or `super` in a default,
    // and the nested function default is unmodeled syntax (D115 models a
    // parameter-property constructor only when every part of it is modeled).
    assert.equal(ctor.op, "opaque", source);
    // The opaque text is the authentic constructor, parameter properties included.
    assert.ok(ctor.text.startsWith("constructor(") && source.includes(ctor.text), source);
    exact(source);
  }
});

test("receiver use in indexed, optional and nested defaults also prevents lowering", () => {
  for (const expression of ["this['x']", "this?.x", "({ v: this.x }).v"]) {
    const source = `export class P {\n  constructor(private x: number, y: number = ${expression}) {}\n}\n`;
    const r = read(source);
    assert.deepEqual(r.diagnostics, []);
    assert.equal(r.ir.body[0].members[0].syntax, "Constructor");
    exact(source);
  }
});

test("the conservative guard preserves both lexical and ordinary-function receiver defaults without guessing a capture", () => {
  for (const expression of ["() => this.x", "function (this: { x: number }): number { return this.x }"]) {
    const source = `export class P {\n  constructor(private x: number, callback: (this: { x: number }) => number = ${expression}) {}\n}\n`;
    const r = read(source);
    assert.deepEqual(r.diagnostics, []);
    assert.equal(r.ir.body[0].members[0].syntax, "Constructor");
    assert.deepEqual(r.links, []);
    exact(source);
  }
});

test("default evaluation order: the default reads this.x before the parameter property is assigned", () => {
  const source = "export class P {\n  readonly seen: number | undefined\n  constructor(private x: number, y: number | undefined = this.x) {\n    this.seen = y\n  }\n  get value(): number {\n    return this.x\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const trip = exact(source);
  for (const code of [source, trip.code]) {
    const { P } = load(code, ["P"]);
    const p = new P(4);
    assert.deepEqual([p.seen, p.value], [undefined, 4]);
    assert.equal(new P(4, 9).seen, 9);
  }
});

test("controls: a default without this is modeled (D115) and links to the real parameter; plain constructors and the explicit form stay modeled", () => {
  const plain = "export class P {\n  constructor(private x: number, y: number = x) {\n  }\n}\n";
  const r = read(plain);
  const at = "/body/0/members/0";
  assert.deepEqual(r.ir.body[0].members.map(m => [m.op, m.kind]), [["define", "constructor"]]);
  assert.deepEqual(r.ir.body[0].members[0].params, [
    { kind: "ts.parameter_property", name: "x", type: "number", modifiers: ["private"] },
    { name: "y", type: "number", default: { kind: "ref", name: "x" } },
  ]);
  assert.deepEqual(r.links, [{ at: at + "/params/1/default", name: "x", binding: at + "/params/0", capture: false }]);
  exact(plain);
  // A constructor without parameter properties may read this in a default as before.
  const ordinary = "export class Q {\n  z: number = 1\n  constructor(y: number = this.z) {\n  }\n}\n";
  const q = read(ordinary);
  assert.equal(q.ir.body[0].members[1].kind, "constructor");
  assert.equal(q.ir.body[0].members[1].params[0].default.kind, "member");
  assert.deepEqual(gate(ordinary).roundTrip, "equal");
  // A parameter-property constructor is refused by Lira; the explicit form reaches it.
  const kept = convert({ from: "ts", source: "class A {\n  constructor(private x: number) {\n  }\n}\n" }, { target: ["lira"] });
  assert.ok(kept.issues.some(i => i.blocking && i.keyword === "ts.param.property"));
  const receiver = convert({ from: "ts", source: "class A {\n  constructor(private x: number, y: number = this.x) {\n  }\n}\n" }, { target: ["lira"] });
  assert.ok(receiver.issues.some(i => i.blocking && i.keyword === "ts.syntax.Constructor"));
  const portable = convert({ from: "ts", source: "class A {\n  private x: number\n  constructor(x: number) {\n    this.x = x\n  }\n}\n" }, { target: ["lira"] });
  assert.deepEqual(portable.issues.filter(i => i.blocking), []);
});
