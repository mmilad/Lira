// D115: structured native TypeScript parameter properties. A constructor
// implementation's parameter may be { kind: "ts.parameter_property", name,
// type, modifiers, optional?, default? } with its modifiers in source order;
// the TypeScript writer prints it back in the constructor signature and
// nothing else (no field, write, link or fact is synthesized). Unsupported or
// uncertain forms keep the whole constructor as exact text (D114). Lira and
// Python refuse ts.param.property before any writer runs. Documents are
// exchange version 2; version 1 refuses them, and a malformed or misplaced
// parameter property is refused rather than printed as something else.
// Runtime and four-mode checks are in parameter-property-order.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { convert as portableConvert } from "@mmilad/lira";
import { importJSON, importTypeScript, serializeIR, operations, describe } from "../../tools/bidirectional/index.mjs";
import { emitTypeScript } from "../../tools/emitters.mjs";
import { symbolsOf } from "../../tools/symbols.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const read = source => {
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
const json = source => convert({ from: "ts", source }, { target: "json" }).files[0].code;

const SOURCE = "export class A {\n  constructor(public a: number, protected b?: string, private readonly c: number = 1, readonly d: boolean = true, e: number = 0) {\n  }\n}\n";

test("exact JSON: kind, name, type, modifiers in source order, then optional or default; plain parameters unchanged", () => {
  const r = read(SOURCE);
  assert.deepEqual(r.diagnostics, []);
  const document = JSON.parse(json(SOURCE));
  assert.equal(document.version, 2);
  const ctor = document.ir.body[0].members[0];
  assert.deepEqual(Object.keys(ctor), ["op", "kind", "name", "modifiers", "params", "body"]);
  assert.equal(JSON.stringify(ctor.params), JSON.stringify([
    { kind: "ts.parameter_property", name: "a", type: "number", modifiers: ["public"] },
    { kind: "ts.parameter_property", name: "b", type: "string", modifiers: ["protected"], optional: true },
    { kind: "ts.parameter_property", name: "c", type: "number", modifiers: ["private", "readonly"], default: { kind: "literal", type: "number", value: 1 } },
    { kind: "ts.parameter_property", name: "d", type: "boolean", modifiers: ["readonly"], default: { kind: "literal", type: "boolean", value: true } },
    { name: "e", type: "number", default: { kind: "literal", type: "number", value: 0 } },
  ]));
  // Each declaration spans the whole parameter, modifiers included; a default spans its expression.
  const at = "/body/0/members/0";
  assert.deepEqual([0, 1, 2, 3, 4].map(i => slice(SOURCE, r.spans[`${at}/params/${i}`])),
    ["public a: number", "protected b?: string", "private readonly c: number = 1", "readonly d: boolean = true", "e: number = 0"]);
  assert.equal(slice(SOURCE, r.spans[`${at}/params/2/default`]), "1");
  // The native reprint is the same syntax tree and reads back to the same IR; so does the JSON.
  const g = gate(SOURCE);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
  const trip = roundTrip(SOURCE);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.ok(trip.code.includes("  constructor(public a: number, protected b?: string, private readonly c: number = 1, readonly d: boolean = true, e: number = 0) {\n"), trip.code);
  assert.equal(convert({ from: "json", source: json(SOURCE) }, { target: "ts" }).files[0].code, trip.code);
  assert.deepEqual(JSON.parse(serializeIR(r.ir).code), document);
});

test("Lira and Python refuse each parameter property by keyword before any writer runs", () => {
  const out = convert({ from: "ts", source: SOURCE }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
  const at = "/body/0/members/0/params/";
  for (const target of ["lira", "py"]) {
    const mine = out.issues.filter(i => i.target === target && i.blocking);
    // Every refusal is a located keyword refusal, not a writer failure.
    assert.ok(mine.length > 0 && mine.every(i => typeof i.keyword === "string" && i.code === "unsupported-output"), JSON.stringify(mine));
    assert.deepEqual(mine.filter(i => i.keyword === "ts.param.property").map(i => i.path), [at + 0, at + 1, at + 2, at + 3], target);
    for (const i of mine.filter(i => i.keyword === "ts.param.property")) assert.match(i.message, /D115/);
    // The plain defaulted parameter e is refused only as a default.
    assert.deepEqual(mine.filter(i => i.path === at + 4).map(i => i.keyword), ["ts.param.default"], target);
  }
  // The keyword report names it too.
  const report = JSON.parse(convert({ from: "ts", source: SOURCE }, { target: "keywords" }).files[0].code);
  assert.ok(report.keywords.includes("ts.param.property"));
  assert.deepEqual(report.targets.ts, []);
  // The compiler-free entry refuses the TypeScript-profile document.
  assert.deepEqual(portableConvert({ from: "json", source: json(SOURCE) }, { target: "lira" }).files, []);
  // A document without the TypeScript profile goes to the Lira checks, which refuse it too.
  const ir = read(SOURCE).ir;
  const bare = importJSON(JSON.stringify({ version: 2, ir: { ...ir, module: { op: "module", name: ir.module.name } } }));
  assert.equal(bare.ir, null);
  assert.match(JSON.stringify(bare.errors), /ts\.param\.property/);
});

test("version 1, malformed modifiers and misplaced parameter properties are refused, never printed as another program", () => {
  const source = "export class A {\n  constructor(public a: number) {\n  }\n  m(): void {\n  }\n}\nexport function f(): void {\n}\n";
  const base = read(source).ir;
  const pp = base.body[0].members[0].params[0];
  assert.deepEqual(pp, { kind: "ts.parameter_property", name: "a", type: "number", modifiers: ["public"] });
  const load = ir => importJSON(JSON.stringify({ version: 2, ir }));
  // The control loads.
  assert.deepEqual(load(base).ir.body, base.body);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir: base })).errors[0].code, "unsupported-ir-version");
  const withParam = param => {
    const ir = structuredClone(base);
    ir.body[0].members[0].params = [param];
    return ir;
  };
  for (const [label, ir] of [
    ["readonly before public", withParam({ ...pp, modifiers: ["readonly", "public"] })],
    ["two accessibility modifiers", withParam({ ...pp, modifiers: ["public", "private"] })],
    ["repeated modifier", withParam({ ...pp, modifiers: ["readonly", "readonly"] })],
    ["override", withParam({ ...pp, modifiers: ["override"] })],
    ["no modifier", withParam({ ...pp, modifiers: [] })],
    ["modifiers as text", withParam({ ...pp, modifiers: "public" })],
    ["one joined modifier", withParam({ ...pp, modifiers: ["public readonly"] })],
    ["optional and default", withParam({ ...pp, optional: true, default: { kind: "literal", type: "number", value: 1 } })],
    ["rest", withParam({ ...pp, rest: true })],
    ["this", withParam({ ...pp, name: "this" })],
    ["no type", withParam((({ type, ...rest }) => rest)(pp))],
  ]) {
    assert.throws(() => emitTypeScript(ir), /ts\.parameter_property/, label);
    const loaded = load(ir);
    assert.equal(loaded.ir, null, label);
    assert.ok(loaded.errors.length > 0, label);
  }
  // Only a constructor implementation may declare one (TS2369).
  const method = structuredClone(base);
  method.body[0].members[1].params = [pp];
  const fn = structuredClone(base);
  fn.body[1].params = [pp];
  const signature = structuredClone(base);
  signature.body[0].members[0].body = null;
  const lambda = structuredClone(base);
  lambda.body[0].members[1].body = [{ op: "define", kind: "constant", name: "g", modifiers: {}, type: null,
    init: { kind: "lambda", receiver: "lexical", params: [pp], returns: "number", expression: { kind: "ref", name: "a" } } }];
  for (const [label, ir] of [["method", method], ["function", fn], ["constructor signature", signature], ["lambda", lambda]]) {
    assert.throws(() => emitTypeScript(ir), /constructor implementation/, label);
    assert.equal(load(ir).ir, null, label);
  }
});

test("unsupported or uncertain forms keep the whole constructor's exact text and diagnostics", () => {
  for (const [label, source, classAt, memberAt] of [
    ["decorator", "declare function dec(target: object, key: string | undefined, index: number): void\nexport class A {\n  constructor(@dec public x: number) {\n  }\n}\n", 1, 0],
    ["destructured", "export class A {\n  constructor(public { a }: { a: number }) {\n  }\n}\n", 0, 0],
    ["readonly before public", "export class A {\n  constructor(readonly public x: number) {\n  }\n}\n", 0, 0],
    ["repeated modifier", "export class A {\n  constructor(public public x: number) {\n  }\n}\n", 0, 0],
    ["override", "class B {\n}\nexport class A extends B {\n  constructor(override x: number) {\n    super()\n  }\n}\n", 1, 0],
    ["rest", "export class A {\n  constructor(public ...xs: number[]) {\n  }\n}\n", 0, 0],
    ["optional and default", "export class A {\n  constructor(public x?: number = 1) {\n  }\n}\n", 0, 0],
    ["default reads this", "export class A {\n  constructor(public x: number, y: number = this.x) {\n  }\n}\n", 0, 0],
    ["default reads super in a nested function", "class B {\n  m(): number {\n    return 1\n  }\n}\nexport class A extends B {\n  constructor(public x: number, f: () => number = () => super.m()) {\n    super()\n  }\n}\n", 1, 0],
    ["unmodeled default", "export class A {\n  constructor(public x: number, y: number = x ?? 1) {\n  }\n}\n", 0, 0],
    ["unmodeled body statement", "export class A {\n  constructor(public x: number) {\n    debugger\n  }\n}\n", 0, 0],
    ["overload signature", "export class A {\n  constructor(public x: number)\n  constructor(x: number) {\n  }\n}\n", 0, 0],
  ]) {
    const r = read(source);
    const member = r.ir.body[classAt].members[memberAt];
    assert.deepEqual([member.op, member.syntax], ["opaque", "Constructor"], label);
    const path = `/body/${classAt}/members/${memberAt}`;
    assert.equal(slice(source, r.spans[path]), member.text, label);
    assert.ok(!JSON.stringify(r.ir).includes("ts.parameter_property"), label);
    assert.deepEqual(r.links.filter(l => l.at.startsWith(path + "/")), [], label);
    const trip = roundTrip(source);
    assert.equal(trip.ok, true, label + " " + JSON.stringify(trip.errors));
    assert.ok(trip.code.includes(member.text), label);
    const out = convert({ from: "ts", source }, { target: ["lira"] });
    assert.ok(out.issues.some(i => i.blocking && i.keyword === "ts.syntax.Constructor" && i.path === path), label);
  }
  // Next to a kept overload signature, the implementation without parameter properties stays modeled.
  const overload = read("export class A {\n  constructor(public x: number)\n  constructor(x: number) {\n  }\n}\n");
  assert.deepEqual(overload.ir.body[0].members[1].params, [{ name: "x", type: "number" }]);
});

test("symbols, facts and the description: the real parameter only, no field, write or fact", () => {
  const source = "export class P {\n  constructor(private readonly x: number, y: number = x) {\n    this.total = x + y\n  }\n  total: number\n  get value(): number {\n    return this.x\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const symbols = symbolsOf(r.ir).map(s => [s.id, s.kind, s.path]);
  assert.deepEqual(symbols, [
    ["input:P", "class", "/body/0"], ["input:P.constructor", "constructor", "/body/0/members/0"],
    ["input:P.constructor.x", "parameter", "/body/0/members/0/params/0"], ["input:P.constructor.y", "parameter", "/body/0/members/0/params/1"],
    ["input:P.total", "property", "/body/0/members/1"], ["input:P.value", "getter", "/body/0/members/2"],
  ]);
  // The only write is the authored one; nothing writes x.
  assert.deepEqual(operations(r.ir).filter(e => e.action === "write").map(e => [e.name, e.at]), [["this.total", "/body/0/members/0/body/0"]]);
  assert.deepEqual(operations(r.ir).filter(e => e.action === "property").map(e => e.name), ["total"]);
  // `this.x` in the getter links only its receiver.
  assert.deepEqual(r.links.filter(l => l.at.startsWith("/body/0/members/2/")).map(l => [l.name, l.binding]), [["this", "/body/0/members/2"]]);
  assert.match(describe(r.ir, r.links), /Defines constructor constructor\(x, y\)\./);
  assert.doesNotMatch(describe(r.ir, r.links), /property x/);
});
