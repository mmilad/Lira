// LIRA-109 (D107): TypeScript-only type parameter constraints and defaults
// on supported functions, arrow functions and methods. Names stay in
// typeParams (D091, D106); typeBounds holds one bound per type parameter in
// declaration order, read exactly. Bounds are annotations: no reads, links,
// inferred types or instantiations. Modifiers (const, in, out), generic
// classes and overload declarations stay opaque. Pinned to TypeScript 5.9.3;
// sources are authored shapes, never executed.
import test from "node:test";
import assert from "node:assert/strict";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importJSON, importTypeScript, serializeIR } from "../../tools/bidirectional/index.mts";
import { keywordsOf } from "../../tools/keywords.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const read = (source, options) => {
  const r = importTypeScript(source, undefined, options);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
function stable(source) {
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.deepEqual(read(trip.code).ir.body, read(source).ir.body);
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  return trip;
}
function exact(source) {
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
  return stable(source);
}
const opaqueText = t => t?.kind === "opaque" ? t.text : undefined;

test("constraints and defaults keep declaration order, exact text and the range of each declaration", () => {
  const source = "export function pick<T, K extends keyof T, D = T[K]>(obj: T, key: K, fallback: D): T[K] | D {\n  return fallback\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const f = r.ir.body[0];
  assert.deepEqual(f.typeParams, ["T", "K", "D"]);
  assert.equal(f.typeBounds.length, 3);
  assert.deepEqual(f.typeBounds[0], {});
  // LIRA-112 (D110): keyof T and T[K] are modeled TypeScript-only kinds.
  assert.deepEqual(f.typeBounds[1], { constraint: { kind: "ts.keyof", type: "T" } });
  assert.deepEqual(f.typeBounds[2], { default: { kind: "ts.indexed", object: "T", index: "K" } });
  assert.deepEqual([0, 1, 2].map(i => slice(source, r.spans[`/body/0/typeBounds/${i}`])), ["T", "K extends keyof T", "D = T[K]"]);
  const trip = exact(source);
  assert.ok(trip.code.includes("pick<T, K extends keyof T, D = T[K]>("), trip.code);
});

test("grouping inside bounds reprints as written", () => {
  const source = "export function g<T extends (string | number)[], U extends string | (() => void) = string>(a: T, b: U): void {\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const union = { kind: "ts.union", types: ["string", "number"] };
  const [t, u] = r.ir.body[0].typeBounds;
  assert.deepEqual(t, { constraint: { kind: "list", element: { kind: "ts.paren", type: union } } });
  assert.equal(u.constraint.kind, "ts.union");
  assert.deepEqual([u.constraint.types[0], u.constraint.types[1].kind, u.constraint.types[1].type, u.default], ["string", "ts.paren", {kind:"ts.function",params:[],returns:"void"}, "string"]);
  assert.equal(slice(source, r.spans["/body/0/typeBounds/1/constraint"]), "string | (() => void)");
  const trip = exact(source);
  assert.ok(trip.code.includes("<T extends (string | number)[], U extends string | (() => void) = string>"), trip.code);
});

test("bounds may name earlier type parameters; arrows and methods keep them too", () => {
  const source = "export const merge = <A extends object, B extends A = A>(a: A, b: B): B => b\n" +
    "export class Box {\n  put<K extends string, V = K>(key: K, value: V): V {\n    return value\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const merge = r.ir.body[0].init;
  assert.deepEqual([merge.kind, merge.typeParams], ["lambda", ["A", "B"]]);
  assert.deepEqual(merge.typeBounds[0].constraint,{kind:"ts.object"});
  assert.equal(slice(source,r.spans["/body/0/init/typeBounds/0/constraint"]),"object");
  assert.deepEqual(merge.typeBounds[1], { constraint: "A", default: "A" });
  const method = r.ir.body[1].members[0];
  assert.deepEqual([method.typeParams, method.typeBounds], [["K", "V"], [{ constraint: "string" }, { default: "K" }]]);
  const trip = stable(source);
  assert.ok(trip.code.includes("<A extends object, B extends A = A>(a: A, b: B): B => b"), trip.code);
  assert.ok(trip.code.includes("put<K extends string, V = K>(key: K, value: V): V"), trip.code);
});

test("a nested callable's own type parameters shadow lexically; only value reads are linked", () => {
  const source = "export function outer<T extends string>(x: T): T {\n  const inner = <T extends number>(y: T): T => y\n  return x\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const outer = r.ir.body[0];
  assert.deepEqual(outer.typeBounds, [{ constraint: "string" }]);
  const inner = JSON.stringify(outer.body);
  assert.ok(inner.includes("\"typeBounds\":[{\"constraint\":\"number\"}]"), inner);
  assert.deepEqual(r.links.map(l => [l.name, l.binding]).sort(), [["x", "/body/0/params/0"], ["y", r.links.find(l => l.name === "y").binding]]);
  assert.ok(r.links.find(l => l.name === "y").binding.startsWith("/body/0/body/0"));
  assert.ok(!r.links.some(l => l.name === "T"));
  stable(source);
});

test("bounds add no reads, links or expression keywords", () => {
  const bounded = read("export function f<T extends string = \"a\">(x: T): T {\n  return x\n}\n");
  const plain = read("export function f<T>(x: T): T {\n  return x\n}\n");
  assert.deepEqual(bounded.links, plain.links);
  const under = keywordsOf(bounded.ir).filter(k => k.path.includes("/typeBounds/"));
  assert.ok(under.length > 0 && !under.some(k => k.keyword.startsWith("expr.")), JSON.stringify(under));
  assert.deepEqual(bounded.ir.body[0].typeBounds[0].default,{kind:"ts.literal",form:"string",text:'"a"'});
});

test("invalid bounds keep their compiler diagnostics in the native reprint", () => {
  for (const [source, code] of [
    ["export function bad<T = string, U>(a: T, b: U): void {\n}\n", 2706],
    ["export function circ<T extends U, U extends T>(a: T, b: U): void {\n}\n", 2313],
    ["export function wrong<T extends number = string>(a: T): void {\n}\n", 2344],
  ]) {
    const r = read(source);
    assert.ok(r.diagnostics.some(d => d.code === code), source + JSON.stringify(r.diagnostics));
    assert.ok(r.ir.body[0].typeBounds, source);
    exact(source);
  }
});

test("Lira and Python refuse bounds at their paths; plain generics keep their portable form and version", () => {
  const source = "function f<T extends string, U = number>(x: T, y: U): void {\n}\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = r.issues.filter(i => i.target === target && i.blocking).map(i => [i.keyword, i.path]);
    for (const expected of [["ts.type_parameter.constraint", "/body/0/typeBounds/0/constraint"], ["ts.type_parameter.default", "/body/0/typeBounds/1/default"]]) {
      assert.ok(found.some(([k, p]) => k === expected[0] && p === expected[1]), target + " " + expected + " " + JSON.stringify(found));
    }
    assert.ok(r.issues.some(i => i.target === target && /LIRA-109/.test(i.message)), target);
  }
  const ir = read(source).ir;
  assert.equal(JSON.parse(serializeIR(ir).code).version, 2);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir })).errors[0].code, "unsupported-ir-version");
  const plain = read("export function first<T>(xs: T[]): T {\n  return xs[0]\n}\n");
  assert.ok(!("typeBounds" in plain.ir.body[0]));
  assert.equal(JSON.parse(serializeIR(plain.ir).code).version, 1);
});

test("modifiers stay opaque; generic classes are modeled (LIRA-115); Immer-shaped each overloads stay separate signatures", () => {
  const source = "export function c<const T>(x: T): T {\n  return x\n}\nexport class G<T extends string> {\n  v(x: T): T {\n    return x\n  }\n}\n" +
    "export function each<T extends object>(obj: T, iter: (key: string, value: unknown) => void): void\n" +
    "export function each<T>(obj: T[], iter: (index: number, value: T) => void): void\n" +
    "export function each(obj: any, iter: any): void {\n}\n";
  const r = read(source);
  // LIRA-113 (D111): the overloads are non-executable signatures, never merged.
  assert.deepEqual(r.ir.body.map(n => n.op), ["define", "define", "ts.signature", "ts.signature", "define"]);
  assert.equal(r.ir.body[0].nativeConstGenericText, "export function c<const T>(x: T): T {\n  return x\n}");
  // LIRA-115 (D113): a constrained class type parameter is a bound.
  assert.deepEqual([r.ir.body[1].typeParams, r.ir.body[1].typeBounds], [["T"], [{ constraint: "string" }]]);
  assert.deepEqual([r.ir.body[2].typeParams, r.ir.body[2].typeBounds[0].constraint], [["T"], {kind:"ts.object"}]);
  assert.ok(!("typeParams" in r.ir.body[4]));
  const g = gate(source);
  assert.equal(g.roundTrip, "equal");
});
