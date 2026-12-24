// LIRA-114 (D112): the result type of a function, method, arrow function or
// signature may be a type predicate (`x is T`, `this is T`) or an assertion
// (`asserts x`, `asserts x is T`). It is { kind: "ts.predicate" } with an
// exact operand when the grammar holds and its subject is proven: a unique
// plain parameter of the same callable, or `this` in a non-static method of
// a class or interface. Everything else stays opaque text. Predicates add no
// references, facts or narrowing. Sources are authored shapes of the named
// library functions; nothing external is executed.
import test from "node:test";
import assert from "node:assert/strict";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importJSON, importTypeScript, serializeIR } from "../../tools/bidirectional/index.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";
import { operations } from "../../tools/bidirectional/inspect.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";
import { compileProject } from "../../tools/ts_project_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const read = source => {
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
const codes = r => r.diagnostics.map(d => d.code).sort((a, b) => a - b);
function exact(source) {
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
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
// Strict NodeNext with verbatimModuleSyntax: the same compiler diagnostics before and after the reprint.
function nodeNext(source) {
  const output = convert({ from: "ts", source }, { target: ["ts"] }).files.find(f => f.target === "ts");
  assert.ok(output, source);
  const check = code => compileProject({ "a.ts": code }, { verbatimModuleSyntax: true }).diagnostics;
  const before = check(source);
  assert.deepEqual(check(output.code).map(d => d.canonical), before.map(d => d.canonical));
  return before.map(d => d.code);
}
// Every node of a kind, with its IR path.
function all(value, test, path = "", out = []) {
  if (!value || typeof value !== "object") return out;
  if (test(value)) out.push([path, value]);
  for (const [k, child] of Object.entries(value)) all(child, test, path + "/" + k, out);
  return out;
}
const predicates = r => all(r.ir.body, v => v.kind === "ts.predicate", "/body");
const opaquePredicates = r => all(r.ir.body, v => v.kind === "opaque" && v.syntax === "TypePredicate", "/body");
const noPredicateLinks = r => assert.deepEqual(r.links.filter(l => /\/returns(\/|$)/.test(l.at ?? "")), []);

test("Ky isObject, Immer isMap and isSet: parameter predicates of an arrow function and of functions", () => {
  // The writer parenthesizes every arrow function; these authored sources use
  // the same equivalent parentheses, so the raw syntax trees compare equal.
  const source = "export const isObject = ((value: unknown): value is object => Boolean(value))\n" +
    "export type AnyMap = Map<any, any>\nexport type AnySet = Set<any>\n" +
    "export function isMap(target: any): target is AnyMap {\n  return Boolean(target)\n}\n" +
    "export function isSet(target: any): target is AnySet {\n  return Boolean(target)\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const found = predicates(r);
  assert.deepEqual(found.map(([path, p]) => [path, p.parameter, p.receiver, p.asserts]), [
    ["/body/0/init/returns", "value", undefined, undefined],
    ["/body/3/returns", "target", undefined, undefined],
    ["/body/4/returns", "target", undefined, undefined],
  ]);
  assert.deepEqual(found.map(([path]) => slice(source, r.spans[path])), ["value is object", "target is AnyMap", "target is AnySet"]);
  // LIRA-126: object is now an authentic native keyword type, not a portable mapping.
  assert.deepEqual(found[0][1].type,{kind:"ts.object"});
  assert.equal(slice(source,r.spans["/body/0/init/returns/type"]),"object");
  assert.deepEqual([found[1][1].type, found[2][1].type], ["AnyMap", "AnySet"]);
  assert.deepEqual(opaquePredicates(r), []);
  noPredicateLinks(r);
  const trip = exact(source);
  assert.ok(trip.code.includes("export function isMap(target: any): target is AnyMap {"), trip.code);
  assert.deepEqual(nodeNext(source), []);
});

test("VS Code shapes: isNonEmptyArray overloads, a filter callback e is T and assertions on array", () => {
  const source =
    "export function isNonEmptyArray<T>(obj: T[] | undefined | null): obj is T[]\n" +
    "export function isNonEmptyArray<T>(obj: readonly T[] | undefined | null): obj is readonly T[]\n" +
    "export function isNonEmptyArray<T>(obj: T[] | readonly T[] | undefined | null): obj is T[] | readonly T[] {\n  return true\n}\n" +
    "export function coalesce<T>(array: ReadonlyArray<T | undefined | null>): T[] {\n  return array.filter(((e): e is T => Boolean(e)))\n}\n" +
    "export function assertArray(array: unknown): asserts array {\n}\n" +
    "export function assertList(array: unknown): asserts array is unknown[] {\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  // Signatures stay non-executable items in source order (LIRA-113).
  assert.deepEqual(r.ir.body.map(n => n.op === "define" ? n.kind : n.op), ["ts.signature", "ts.signature", "function", "function", "function", "function"]);
  const found = predicates(r);
  assert.deepEqual(found.map(([path]) => [path, slice(source, r.spans[path])]), [
    ["/body/0/returns", "obj is T[]"],
    ["/body/1/returns", "obj is readonly T[]"],
    ["/body/2/returns", "obj is T[] | readonly T[]"],
    ["/body/3/body/0/value/args/0/returns", "e is T"],
    ["/body/4/returns", "asserts array"],
    ["/body/5/returns", "asserts array is unknown[]"],
  ]);
  assert.deepEqual(found[0][1], { kind: "ts.predicate", parameter: "obj", type: { kind: "list", element: "T" } });
  assert.deepEqual(found[1][1].type, { kind: "ts.readonly", element: "T" });
  assert.deepEqual(found[2][1].type.kind, "ts.union");
  assert.equal(slice(source, r.spans["/body/2/returns/type"]), "T[] | readonly T[]");
  assert.deepEqual(found[4][1], { kind: "ts.predicate", parameter: "array", asserts: true });
  assert.deepEqual(found[5][1], { kind: "ts.predicate", parameter: "array", asserts: true, type: { kind: "list", element: { kind: "ts.unknown" } } });
  assert.deepEqual(opaquePredicates(r), []);
  noPredicateLinks(r);
  // The implementation stays the call target; no link points into a predicate.
  exact(source);
  assert.deepEqual(nodeNext(source), []);
});

test("this predicates and assertions in class, abstract and interface methods", () => {
  const source = "export abstract class Animal {\n  isDog(): this is Dog {\n    return true\n  }\n" +
    "  assertDog(): asserts this is Dog {\n  }\n  abstract isCat(): this is Animal\n  ownedBy(owner: unknown): owner is string {\n    return true\n  }\n}\n" +
    "export class Dog extends Animal {\n  isCat(): this is Animal {\n    return false\n  }\n}\n" +
    "export interface Shape {\n  isRound(): this is Shape\n  check(x: unknown): asserts x is Shape\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const found = predicates(r);
  assert.deepEqual(found.map(([path, p]) => [path, slice(source, r.spans[path]), p.receiver ?? p.parameter, p.asserts ?? false]), [
    ["/body/0/members/0/returns", "this is Dog", true, false],
    ["/body/0/members/1/returns", "asserts this is Dog", true, true],
    ["/body/0/members/2/returns", "this is Animal", true, false],
    ["/body/0/members/3/returns", "owner is string", "owner", false],
    ["/body/1/members/0/returns", "this is Animal", true, false],
    ["/body/2/members/0/returns", "this is Shape", true, false],
    ["/body/2/members/1/returns", "asserts x is Shape", "x", true],
  ]);
  assert.deepEqual(opaquePredicates(r), []);
  exact(source);
  assert.deepEqual(nodeNext(source), []);
});

test("grouped, union and nested operands are exact parts with their own ranges", () => {
  const source = "export function a(x: unknown): x is string | number {\n  return true\n}\n" +
    "export function b(x: unknown): x is (string | number)[] {\n  return true\n}\n" +
    "export function c(x: unknown): x is (string) {\n  return true\n}\n" +
    "export function d(x: unknown): x is Map<string, () => void> {\n  return true\n}\n" +
    "export function e(x: unknown): x is keyof Box {\n  return true\n}\n" +
    "export interface Box {\n  k: number\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const types = [0, 1, 2, 3, 4].map(i => r.ir.body[i].returns.type);
  assert.deepEqual(types[0], { kind: "ts.union", types: ["string", "number"] });
  assert.deepEqual(types[1], { kind: "list", element: { kind: "ts.paren", type: { kind: "ts.union", types: ["string", "number"] } } });
  assert.deepEqual(types[2], { kind: "ts.paren", type: "string" });
  // LIRA-128: a function type below a predicate preserves its native binders.
  assert.equal(types[3].kind,"ts.generic");assert.deepEqual(types[3].args[1],{kind:"ts.function",params:[],returns:"void"});
  assert.deepEqual(types[4], { kind: "ts.keyof", type: "Box" });
  // TypeScript-only kinds have ranges; the portable list keeps its span-free form.
  assert.deepEqual([0, 2, 4].map(i => slice(source, r.spans[`/body/${i}/returns/type`])), ["string | number", "(string)", "keyof Box"]);
  assert.equal(slice(source, r.spans["/body/1/returns/type/element"]), "(string | number)");
  exact(source);
  assert.deepEqual(nodeNext(source), []);
});

test("assertions keep the compiler's call-site checks: a declared function narrows, an untyped const target is TS2775", () => {
  const valid = "export function assertString(x: unknown): asserts x is string {\n}\n" +
    "export function use(v: unknown): string {\n  assertString(v)\n  return v\n}\n";
  const r = read(valid);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(r.links.filter(l => l.name === "assertString").map(l => l.binding), ["/body/0"]);
  exact(valid);
  assert.deepEqual(nodeNext(valid), []);
  const invalid = "export const check = ((x: unknown): asserts x is string => {\n})\n" +
    "export function use(v: unknown): string {\n  check(v)\n  return v\n}\n";
  const bad = read(invalid);
  assert.equal(bad.ir.body[0].init.returns.kind, "ts.predicate");
  assert.ok(codes(bad).includes(2775), JSON.stringify(bad.diagnostics));
  exact(invalid);
  assert.ok(nodeNext(invalid).includes(2775));
});

test("a nested callback's predicate names its own parameter; an outer name stays opaque", () => {
  const shadow = "export function outer(x: unknown): x is string {\n" +
    "  const inner = ((x: unknown): x is number => Boolean(x))\n  return inner(x)\n}\n";
  const r = read(shadow);
  const found = predicates(r);
  assert.deepEqual(found.map(([path, p]) => [path, p.parameter, slice(shadow, r.spans[path])]), [
    ["/body/0/returns", "x", "x is string"],
    ["/body/0/body/0/init/returns", "x", "x is number"],
  ]);
  // The reads of x bind to the inner and then the outer parameter; no predicate is a read.
  noPredicateLinks(r);
  assert.deepEqual(r.diagnostics, []);
  exact(shadow);
  assert.deepEqual(nodeNext(shadow), []);
  const outerName = "export function outer(x: unknown): boolean {\n  const inner = ((y: unknown): x is string => Boolean(y))\n  return inner(x)\n}\n";
  const o = read(outerName);
  assert.deepEqual(predicates(o), []);
  assert.deepEqual(opaquePredicates(o).map(([path, p]) => [path, p.text]), [["/body/0/body/0/init/returns", "x is string"]]);
  assert.ok(codes(o).includes(1225), JSON.stringify(o.diagnostics));
  exact(outerName);
  assert.ok(nodeNext(outerName).includes(1225));
});

test("unproven subjects keep the predicate as opaque text with the compiler's diagnostics", () => {
  // Strict NodeNext codes. A this predicate in a function, an arrow function
  // or a static method is valid TypeScript there, but its receiver is not
  // modeled, so it stays opaque text with no diagnostics.
  for (const [label, source, text, expected] of [
    ["unknown name", "export function g(y: unknown): z is string {\n  return true\n}\n", "z is string", [1225]],
    ["rest element", "export function g(...xs: unknown[]): xs is string[] {\n  return true\n}\n", "xs is string[]", [1229]],
    ["destructured", "export function g({ x }: { x: unknown }): x is string {\n  return true\n}\n", "x is string", [1230]],
    ["duplicate parameter", "export function g(x: unknown, x: unknown): x is string {\n  return true\n}\n", "x is string", [2300, 2300]],
    ["function this", "export function g(): this is string {\n  return true\n}\n", "this is string", []],
    ["arrow this", "export const g = ((): this is string => true)\n", "this is string", []],
    ["static this", "export class C {\n  static g(): this is C {\n    return true\n  }\n}\n", "this is C", []],
  ]) {
    const r = read(source);
    assert.deepEqual(predicates(r), [], label);
    // The predicate is an opaque leaf, or part of a larger construct the reader already kept as text.
    const kept = all(r.ir.body, v => v.kind === "opaque" || v.op === "opaque", "/body").map(([, v]) => v);
    assert.ok(kept.some(v => v.syntax === "TypePredicate" ? v.text === text : v.text.includes(text)), label + JSON.stringify(kept));
    exact(source);
    assert.deepEqual(nodeNext(source), expected, label);
  }
});

test("native function types keep predicate or assertion binders; proven portable types keep D071", () => {
  for (const inner of ["(x: unknown) => x is string", "(x: unknown) => asserts x is string", "(x: unknown) => asserts x"]) {
    const source = `export function f(cb: ${inner}): void {\n}\n`;
    const r = read(source);
    assert.deepEqual(r.diagnostics, [], inner);
    const type = r.ir.body[0].params[0].type;
    assert.equal(type.kind,"ts.function");assert.deepEqual(type.params,[{name:"x",type:{kind:"ts.unknown"}}]);assert.equal(type.returns.parameter,"x");assert.equal(slice(source,r.spans["/body/0/params/0/type"]),inner);
    const trip = exact(source);
    assert.ok(trip.code.includes(`cb: ${inner}`) && !trip.code.includes("p0"), trip.code);
    assert.deepEqual(nodeNext(source), [], inner);
  }
  // Control: an ordinary function type stays the portable function kind (D071).
  const plain = read("export function f(cb: (x: number) => boolean): void {\n}\n");
  assert.deepEqual(plain.ir.body[0].params[0].type, { kind: "function", params: ["number"], returns: "boolean" });
  const native=read("export function f(cb: (x: unknown) => boolean):void{}");assert.deepEqual(native.ir.body[0].params[0].type,{kind:"ts.function",params:[{name:"x",type:{kind:"ts.unknown"}}],returns:"boolean"});
});

test("a malformed predicate in a version 2 document is refused, never printed as another type", () => {
  const ir = read("export function isText(x: unknown): x is string {\n  return true\n}\n").ir;
  assert.equal(importJSON(JSON.stringify({ version: 2, ir })).errors.length, 0);
  const malformed = [
    { kind: "ts.predicate", parameter: "x" },
    { kind: "ts.predicate", type: "string" },
    { kind: "ts.predicate", parameter: "x", receiver: true, type: "string" },
  ];
  for (const returns of malformed) {
    const broken = structuredClone(ir);
    broken.body[0].returns = returns;
    const result = importJSON(JSON.stringify({ version: 2, ir: broken }));
    assert.equal(result.ir, null, JSON.stringify(returns));
    assert.ok(result.errors.length > 0, JSON.stringify(returns));
  }
});

test("predicates add no facts: no events, no links, and a call keeps its earlier opaque type", () => {
  const source = "export type AnyMap = Map<any, any>\n" +
    "export function isMap(target: any): target is AnyMap {\n  return Boolean(target)\n}\n" +
    "export const isObject = (value: unknown): value is object => Boolean(value)\n" +
    "export function use(v: unknown): boolean {\n  const m: boolean = isMap(v)\n  return isObject(v)\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(operations(r.ir).filter(e => /\/returns(\/|$)/.test(e.at)), []);
  noPredicateLinks(r);
  const facts = JSON.parse(convert({ from: "ts", source }, { target: "facts" }).files[0].code);
  // No type fact names the predicate or infers a narrowed or boolean result from it.
  assert.ok(Object.values(facts.types).every(t => !t.includes("predicate")), JSON.stringify(facts.types));
});

test("Lira and Python refuse predicates and assertions; version 2; keywords cover operands; plain functions stay version 1", () => {
  const source = "export function isText(x: unknown): x is string {\n  return true\n}\nexport function assertText(x: unknown): asserts x is string {\n}\n";
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = out.issues.filter(i => i.target === target && i.blocking).map(i => [i.keyword, i.path]);
    for (const expected of [["ts.type.predicate", "/body/0/returns"], ["ts.type.predicate", "/body/1/returns"], ["ts.type.asserts", "/body/1/returns"]])
      assert.ok(found.some(([k, p]) => k === expected[0] && p === expected[1]), target + " " + expected + JSON.stringify(found));
    assert.ok(out.issues.some(i => i.target === target && /LIRA-114/.test(i.message)), target);
  }
  const issue = out.issues.find(i => i.target === "lira" && i.keyword === "ts.type.asserts");
  assert.equal(source.slice(issue.start, issue.end), "asserts x is string");
  const r = read(source);
  assert.deepEqual(keywordsOf(r.ir).filter(k => k.path.startsWith("/body/1/returns")).map(k => [k.keyword, k.path]), [
    ["ts.type.predicate", "/body/1/returns"], ["ts.type.asserts", "/body/1/returns"], ["type.string", "/body/1/returns/type"],
  ]);
  assert.equal(JSON.parse(serializeIR(r.ir).code).version, 2);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir: r.ir })).errors[0].code, "unsupported-ir-version");
  const plain = read("export function g(x: number): boolean {\n  return true\n}\n");
  assert.equal(JSON.parse(serializeIR(plain.ir).code).version, 1);
  assert.deepEqual(convert({ from: "ts", source: "export function g(x: number): boolean {\n  return true\n}\n" }, { target: ["lira"] }).issues.filter(i => i.blocking), []);
});
