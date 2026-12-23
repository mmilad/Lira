// LIRA-108 (D106): TypeScript-only callable signatures. Identifier
// parameters may be optional, have a default or collect the rest; plain
// type parameters (no constraint, default or modifier) are modeled on
// arrow functions and methods as well as on module functions (D091); an
// explicit undefined annotation is its own leaf. Destructuring, `this`,
// modifiers, invalid combinations, constraints and defaults of type
// parameters stay opaque. Lira and Python refuse every new form. Pinned to
// TypeScript 5.9.3; sources are authored shapes, never executed.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importJSON, importTypeScript, serializeIR } from "../../tools/bidirectional/index.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const read = (source, options) => {
  const r = importTypeScript(source, undefined, options);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
// A stable reprint: the TypeScript writer's output reads back to the same IR.
function stable(source) {
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.deepEqual(read(trip.code).ir.body, read(source).ir.body);
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  return trip;
}
// Exact native reprint: same AST shape and canonical diagnostics as well.
function exact(source) {
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
  return stable(source);
}
const opaqueAt = (value, syntax) => value?.kind === "opaque" && value.syntax === syntax;

test("optional, default and rest identifier parameters keep their form, order and ranges", () => {
  const source = "export function f(a: number, b?: string, c: number = 1, d = \"x\", ...rest: number[]): void {\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const [a, b, c, d, rest] = r.ir.body[0].params;
  assert.deepEqual(a, { name: "a", type: "number" });
  assert.deepEqual(b, { name: "b", type: "string", optional: true });
  assert.deepEqual([c.name, c.type, c.default.kind, c.default.value], ["c", "number", "literal", 1]);
  assert.deepEqual([d.name, d.type, d.default.kind, d.default.value], ["d", null, "literal", "x"]);
  assert.deepEqual(rest, { name: "rest", type: { kind: "list", element: "number" }, rest: true });
  const at = p => slice(source, r.spans["/body/0/params/" + p]);
  assert.deepEqual([at("1"), at("2"), at("2/default"), at("3/default"), at("4")], ["b?: string", "c: number = 1", "1", "\"x\"", "...rest: number[]"]);
  const trip = exact(source);
  assert.ok(trip.code.includes("(a: number, b?: string, c: number = 1, d = \"x\", ...rest: number[])"), trip.code);
});

test("a default reads earlier parameters and outer names through ordinary links; captures only across an arrow", () => {
  const source = "const base = 1\nexport function g(a: number, b: number = a): number {\n  return b\n}\n" +
    "export function outer(n: number): number {\n  const k = (m: number = n + base): number => m\n  return k()\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const link = (name, suffix) => r.links.find(l => l.name === name && l.at.endsWith(suffix));
  assert.deepEqual(link("a", "/params/1/default"), { at: "/body/1/params/1/default", name: "a", binding: "/body/1/params/0", capture: false });
  const n = link("n", "/params/0/default/left");
  assert.deepEqual([n.binding, n.capture], ["/body/2/params/0", true]);
  const outerBase = link("base", "/params/0/default/right");
  assert.deepEqual([outerBase.binding, outerBase.capture], ["/body/0", false]);
  // The defaults are read once each; nothing else is invented.
  assert.equal(r.links.filter(l => l.at.includes("/default")).length, 3);
  stable(source);
});

test("plain type parameters on arrows and methods; constraints, defaults and modifiers stay opaque", () => {
  const source = "export class Box {\n  map<T>(value: T): T {\n    return value\n  }\n}\n" +
    "export interface Eq {\n  same<A, B>(a: A, b: B): boolean\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(r.ir.body[0].members[0].typeParams, ["T"]);
  assert.deepEqual(r.ir.body[0].members[0].params, [{ name: "value", type: "T" }]);
  assert.deepEqual(r.ir.body[1].members[0].typeParams, ["A", "B"]);
  exact(source);

  const arrow = "export const id = <T>(x: T): T => x\nexport const pair = <A, B>(a: A, ...bs: B[]): A => a\n";
  const ra = read(arrow);
  assert.deepEqual(ra.diagnostics, []);
  assert.deepEqual([ra.ir.body[0].init.kind, ra.ir.body[0].init.typeParams], ["lambda", ["T"]]);
  assert.deepEqual(ra.ir.body[1].init.typeParams, ["A", "B"]);
  assert.equal(ra.ir.body[1].init.params[1].rest, true);
  const trip = stable(arrow);
  assert.ok(trip.code.includes("<T>(x: T): T => x"), trip.code);
  assert.ok(trip.code.includes("<A, B>(a: A, ...bs: B[]): A => a"), trip.code);

  const kept = read("export function c<T extends string>(x: T): T {\n  return x\n}\n" +
    "export const d = <T = number>(x: T): T => x\nexport const e = <const T>(x: T): T => x\n" +
    "export class K {\n  m<T extends object>(x: T): void {\n  }\n}\n");
  // LIRA-109 (D107): constraints and defaults are modeled bounds; a modifier stays opaque.
  assert.deepEqual(kept.ir.body[0].typeBounds, [{ constraint: "string" }]);
  assert.deepEqual(kept.ir.body[1].init.typeBounds, [{ default: "number" }]);
  assert.ok(opaqueAt(kept.ir.body[2].init, "ArrowFunction"));
  const [{ constraint }] = kept.ir.body[3].members[0].typeBounds;
  assert.deepEqual([constraint.kind, constraint.text], ["opaque", "object"]);
});

test("destructuring is modeled beside opaque this and invalid combinations with their diagnostics", () => {
  const source = "export class P {\n  constructor(private x?: number) {\n  }\n}\n" +
    "export function h(this: P, { a }: { a: number }, b?: number = 1): void {\n}\n" +
    "export function rest(...c: number[] = []): void {\n}\n";
  const r = read(source);
  const params = [...r.ir.body[1].params, ...r.ir.body[2].params];
  assert.deepEqual(params.map(p => p.kind === "opaque" ? p.text : p.kind), ["this: P", "ts.binding_parameter", "b?: number = 1", "...c: number[] = []"]);
  // TS1015 (question mark and initializer) and TS1048 (rest initializer) are kept.
  assert.deepEqual(r.diagnostics.map(d => d.code).filter(c => c === 1015 || c === 1048).sort(), [1015, 1048]);
  // An optional parameter property was opaque (LIRA-26, D114); D115 models it
  // with its modifier and optional flag, and the writer prints it as written.
  assert.deepEqual(r.ir.body[0].members[0].params, [{ kind: "ts.parameter_property", name: "x", type: "number", modifiers: ["private"], optional: true }]);
  assert.ok(roundTrip(source).code.includes("constructor(private x?: number) {"));
  const g = gate(source);
  assert.equal(g.roundTrip, "equal");
});

test("explicit undefined is a TypeScript-only leaf, distinct from null, void and an omitted annotation", () => {
  const source = "export function u(a: undefined, b: string | undefined, c: null, d?: number, e?): void {\n}\n" +
    "export function v(): undefined {\n  return undefined\n}\n";
  const r = read(source);
  assert.deepEqual(r.ir.body[0].params.map(p => p.type), [
    { kind: "ts.undefined" }, { kind: "ts.union", types: ["string", { kind: "ts.undefined" }] }, "null", "number", null,
  ]);
  assert.deepEqual([r.ir.body[0].returns, r.ir.body[1].returns], ["void", { kind: "ts.undefined" }]);
  assert.equal(slice(source, r.spans["/body/0/params/1/type/types/1"]), "undefined");
  exact(source);
});

test("Lira and Python refuse each new form at its path; module function type parameters stay shared (D091)", () => {
  const source = "function f(a: undefined, b?: number, c: number = 1, ...d: number[]): void {\n}\n" +
    "class A {\n  m<T>(x: T): T {\n    return x\n  }\n}\nconst id = <T>(x: T): T => x\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = r.issues.filter(i => i.target === target && i.blocking).map(i => [i.keyword, i.path]);
    for (const expected of [["ts.type.undefined", "/body/0/params/0/type"], ["ts.param.optional", "/body/0/params/1"],
      ["ts.param.default", "/body/0/params/2"], ["ts.param.rest", "/body/0/params/3"],
      ["ts.type_parameter", "/body/1/members/0/typeParams/0"], ["ts.type_parameter", "/body/2/init/typeParams/0"]]) {
      assert.ok(found.some(([k, p]) => k === expected[0] && p === expected[1]), target + " " + expected + " " + JSON.stringify(found));
    }
    assert.ok(r.issues.some(i => i.target === target && i.keyword === "ts.param.rest" && /LIRA-108/.test(i.message)), target);
  }
  const rest = r.issues.find(i => i.target === "lira" && i.keyword === "ts.param.rest");
  assert.equal(source.slice(rest.start, rest.end), "...d: number[]");
  const generic = read("export function first<T>(xs: T[]): T {\n  return xs[0]\n}\n");
  const keywords = keywordsOf(generic.ir).map(k => k.keyword);
  assert.ok(keywords.includes("decl.type_parameter") && !keywords.includes("ts.type_parameter"));
});

test("plain parameters keep their portable form, keywords and output", () => {
  const source = "function add(a: number, b: number): number {\n  return a + b\n}\n";
  const r = read(source);
  assert.deepEqual(r.ir.body[0].params, [{ name: "a", type: "number" }, { name: "b", type: "number" }]);
  assert.ok(!keywordsOf(r.ir).some(k => k.keyword.startsWith("ts.param.")));
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target).sort(), ["lira", "py", "ts"], JSON.stringify(out.issues.filter(i => i.blocking)));
  assert.equal(JSON.parse(serializeIR(r.ir).code).version, 1);
});

test("the new forms need exchange version 2, as their opaque form did; version 1 refuses them", () => {
  for (const source of ["export function f(a?: number): void {\n}\n", "export function f(...a: number[]): void {\n}\n",
    "export function f(a: number = 1): void {\n}\n", "export const id = <T>(x: T): T => x\n",
    "export class B {\n  m<T>(x: T): T {\n    return x\n  }\n}\n"]) {
    const r = read(source);
    const saved = serializeIR(r.ir);
    assert.equal(JSON.parse(saved.code).version, 2, source + JSON.stringify(saved.errors));
    assert.equal(importJSON(JSON.stringify({ version: 1, ir: r.ir })).errors[0].code, "unsupported-ir-version", source);
  }
});

test("Ky-shaped probes: validateAndMerge and deepMerge collect optional sources", () => {
  const source = "type Options = { retry: number }\n" +
    "export const deepMerge = <T>(...sources: Array<Partial<T> | undefined>): T => {\n  return {} as T\n}\n" +
    "export const validateAndMerge = (...sources: Array<Partial<Options> | undefined>): Partial<Options> => {\n  return deepMerge({}, ...sources)\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const deepMerge = r.ir.body[1].init, validate = r.ir.body[2].init;
  assert.deepEqual(deepMerge.typeParams, ["T"]);
  const sources = arg => ({ name: "sources", rest: true, type: { kind: "ts.generic", name: "Array", args: [
    { kind: "ts.union", types: [{ kind: "ts.generic", name: "Partial", args: [arg] }, { kind: "ts.undefined" }] }] } });
  assert.deepEqual(deepMerge.params, [sources("T")]);
  assert.deepEqual(validate.params, [sources("Options")]);
  assert.equal(validate.typeParams, undefined);
  stable(source);
});

test("VS Code-shaped probes: tail with a default count and equals with a default callback", () => {
  const source = "export function tail<T>(array: ArrayLike<T>, n: number = 0): T | undefined {\n  return array[array.length - (1 + n)]\n}\n" +
    "export function equals<T>(one: ReadonlyArray<T> | undefined, other: ReadonlyArray<T> | undefined, " +
    "itemEquals: (a: T, b: T) => boolean = (a, b) => a === b): boolean {\n  return true\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const [tail, equals] = r.ir.body;
  assert.deepEqual([tail.typeParams, tail.params[1].default.value, tail.returns], [["T"], 0, { kind: "ts.union", types: ["T", { kind: "ts.undefined" }] }]);
  assert.deepEqual(equals.typeParams, ["T"]);
  const callback = equals.params[2];
  assert.deepEqual([callback.type.kind, callback.default.kind, callback.default.params.map(p => p.name)], ["function", "lambda", ["a", "b"]]);
  // The callback's own parameters bind its reads; nothing links to the outer function.
  const reads = r.links.filter(l => l.at.startsWith("/body/1/params/2/default/"));
  assert.deepEqual(reads.map(l => [l.name, l.binding, l.capture]), [["a", "/body/1/params/2/default/params/0", false], ["b", "/body/1/params/2/default/params/1", false]]);
  const trip = stable(source);
  assert.ok(trip.code.includes("= (a, b) => "), trip.code);
});

test("a parenthesized opaque default keeps the whole parameter as text; structured defaults stay modeled", () => {
  const source = "function a(): number {\n  return 1\n}\nexport function f(x: number = (a(), 2)): number {\n  return x\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const [x] = r.ir.body[1].params;
  assert.deepEqual([x.kind, x.syntax, x.text], ["opaque", "Parameter", "x: number = (a(), 2)"]);
  const trip = exact(source);
  assert.ok(trip.code.includes("(x: number = (a(), 2))"), trip.code);
  // Paired control: without parentheses the default is an ordinary call.
  const plain = read("function a(): number {\n  return 1\n}\nexport function f(x: number = a()): number {\n  return x\n}\n");
  assert.deepEqual([plain.ir.body[1].params[0].default.kind, plain.diagnostics], ["call", []]);
  exact("function a(): number {\n  return 1\n}\nexport function f(x: number = a()): number {\n  return x\n}\n");
  const grouped = "export function f(x: number = (1 + 2)): number {\n  return x\n}\n";
  assert.equal(read(grouped).ir.body[0].params[0].default.kind, "binary");
  stable(grouped);
});

// LIRA-108: links of a constructor follow TypeScript's order: parameter
// defaults, a leading super(...), then the body. LIRA-116 (D114) kept a
// constructor with parameter properties as text; D115 models it as written,
// so its links are checked directly: only the reads in the source, bound to
// the real parameters, and no receiver or value link of a write the source
// does not contain. The explicit form keeps its own links.
function constructorLinks(source, at) {
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const trip = stable(source);
  const again = read(trip.code);
  assert.deepEqual(again.diagnostics, []);
  assert.deepEqual(again.links, r.links);
  const mine = r.links.filter(l => l.at.startsWith(at + "/"));
  // Every link has its authentic range; a receiver's range is its member target.
  for (const l of mine) {
    if (l.name === "this") assert.ok(slice(source, r.spans[l.at]).startsWith("this."), l.at);
    else assert.equal(slice(source, r.spans[l.at]), l.name, l.at);
  }
  return { r, mine };
}
// The native AST shape with parenthesized type nodes unwrapped, otherwise as
// strict as the gate's shape. The tree nesting still encodes any grouping that
// matters (`(A | B)[]` versus `A | B[]`), so only redundant type parentheses
// are ignored; expression parentheses still count.
function typeParenShape(n) {
  if (ts.isParenthesizedTypeNode(n)) return typeParenShape(n.type);
  const shape = [n.kind];
  if (typeof n.text === "string" && !ts.isSourceFile(n)) shape.push(n.text);
  if (ts.isTemplateLiteralToken(n)) shape.push(n.rawText);
  if (ts.isVariableDeclarationList(n)) shape.push(n.flags & ts.NodeFlags.BlockScoped);
  ts.forEachChild(n, child => { shape.push(typeParenShape(child)); });
  return shape;
}
const parse = code => ts.createSourceFile("a.ts", code, ts.ScriptTarget.ES2022, true);
// D115: a modeled parameter-property constructor; returns its links. With
// typeParens, the only allowed reprint difference is the writer's known
// grouping of a function type (D071 prints `(() => number)`); the reprint
// must still read back to the same IR, links and diagnostics (stable,
// constructorLinks) and have the same AST up to those type parentheses.
function structured(source, at, { typeParens = false } = {}) {
  const { r, mine } = constructorLinks(source, at);
  const [classAt, memberAt] = at.match(/\d+/g).map(Number);
  const ctor = r.ir.body[classAt].members[memberAt];
  assert.deepEqual([ctor.op, ctor.kind], ["define", "constructor"], source);
  assert.ok(ctor.params.some(p => p.kind === "ts.parameter_property"), source);
  if (!typeParens) exact(source);
  else {
    const g = gate(source);
    assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "changed"], source);
    assert.equal(g.firstNativeAstDifference.after, ts.SyntaxKind.ParenthesizedType, JSON.stringify(g.firstNativeAstDifference));
    const trip = stable(source);
    assert.deepEqual(typeParenShape(parse(trip.code)), typeParenShape(parse(source)));
  }
  return mine.map(l => [l.name, l.at, l.binding, l.capture]);
}

test("a default reading a parameter property's parameter links before super(...) and the write", () => {
  const first = "/body/0/members/0";
  assert.deepEqual(structured("export class P {\n  constructor(private x: number, y: number = x) {\n  }\n}\n", first),
    [["x", first + "/params/1/default", first + "/params/0", false]]);
  const second = "/body/1/members/0";
  assert.deepEqual(structured("class Base {\n  constructor(z: number) {\n  }\n}\n" +
    "export class P extends Base {\n  constructor(private x: number, y: number = x) {\n    super(y)\n  }\n}\n", second), [
    ["x", second + "/params/1/default", second + "/params/0", false], ["y", second + "/body/0/args/0", second + "/params/1", false],
  ]);
  const base = "export class P {\n  private x: number\n  constructor(x: number, y: number = x) {\n    this.x = x\n  }\n}\n";
  const one = constructorLinks(base, "/body/0/members/1");
  assert.deepEqual(one.mine.map(l => [l.name, l.at, l.binding, l.capture]), [
    ["x", "/body/0/members/1/params/1/default", "/body/0/members/1/params/0", false],
    ["this", "/body/0/members/1/body/0/target", "/body/0/members/1", false],
    ["x", "/body/0/members/1/body/0/value", "/body/0/members/1/params/0", false],
  ]);
  // The default's range is the read inside the parameter list.
  assert.equal(one.r.spans["/body/0/members/1/params/1/default"].start, base.indexOf("= x") + 2);

  const derived = "class Base {\n  constructor(z: number) {\n  }\n}\n" +
    "export class P extends Base {\n  private x: number\n  constructor(x: number, y: number = x) {\n    super(y)\n    this.x = x\n  }\n}\n";
  const two = constructorLinks(derived, "/body/1/members/1");
  assert.deepEqual(two.mine.map(l => [l.name, l.at]), [
    ["x", "/body/1/members/1/params/1/default"], ["y", "/body/1/members/1/body/0/args/0"],
    ["this", "/body/1/members/1/body/1/target"], ["x", "/body/1/members/1/body/1/value"],
  ]);
});

test("several defaults and explicit field writes keep their order, bindings and captures", () => {
  const native = "/body/0/members/0";
  const nativeSource = "export class Q {\n  constructor(private a: number, b: number = a, protected c: string, d: string = c, e: () => number = () => a) {\n" +
    "    const q = b\n  }\n}\n";
  // The arrow default captures the real parameter a (capture: true).
  assert.deepEqual(structured(nativeSource, native, { typeParens: true }), [
    ["a", native + "/params/1/default", native + "/params/0", false], ["c", native + "/params/3/default", native + "/params/2", false],
    ["a", native + "/params/4/default/expression", native + "/params/0", true], ["b", native + "/body/0/init", native + "/params/1", false],
  ]);
  // The reprint keeps the native signature apart from that grouping, and the same runtime keys and values.
  const reprint = roundTrip(nativeSource).code;
  assert.ok(reprint.includes("constructor(private a: number, b: number = a, protected c: string, d: string = c, e: (() => number) = () => a) {"), reprint);
  const load = code => new Function("exports", ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText + "\nreturn Q;")({});
  const probe = Q => { const q = new Q(5, undefined, "c"); return [Q.length, Object.keys(q), q.a, q.c]; };
  assert.deepEqual(probe(load(reprint)), probe(load(nativeSource)));
  assert.deepEqual(probe(load(nativeSource)), [1, ["a", "c"], 5, "c"]);
  const source = "export class Q {\n  private a: number\n  protected c: string\n" +
    "  constructor(a: number, b: number = a, c: string, d: string = c, e: () => number = () => a) {\n" +
    "    this.a = a\n    this.c = c\n    const q = b\n  }\n}\n";
  const { mine } = constructorLinks(source, "/body/0/members/2");
  const ctor = "/body/0/members/2";
  assert.deepEqual(mine.map(l => [l.name, l.binding, l.capture]), [
    ["a", ctor + "/params/0", false], ["c", ctor + "/params/2", false], ["a", ctor + "/params/0", true],
    ["this", ctor, false], ["a", ctor + "/params/0", false], ["this", ctor, false], ["c", ctor + "/params/2", false],
    ["b", ctor + "/params/1", false],
  ]);
  assert.deepEqual(mine.slice(0, 3).map(l => l.at), [ctor + "/params/1/default", ctor + "/params/3/default", ctor + "/params/4/default/expression"]);
});

test("Immer-shaped probe: original<T>(value: T): T | undefined", () => {
  const source = "export function original<T>(value: T): T | undefined {\n  return undefined\n}\n";
  const r = read(source);
  assert.deepEqual([r.ir.body[0].typeParams, r.ir.body[0].returns], [["T"], { kind: "ts.union", types: ["T", { kind: "ts.undefined" }] }]);
  exact(source);
});
