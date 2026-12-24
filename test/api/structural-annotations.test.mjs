// LIRA-107: TypeScript-only structural annotations under supported
// declarations: explicit any and unknown, Name<A, B> with recursive
// arguments, unions other than T | null in source order with their
// grouping, and readonly T[]. Portable kinds (primitives, names, T | null,
// T[], Record<K, V>, records, function types) keep their contracts. Lira and
// Python refuse the TypeScript-only kinds. Pinned to TypeScript 5.9.3; the
// native check compares the AST of the source and of the reprint.
import test from "node:test";
import assert from "node:assert/strict";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importJSON, importTypeScript, serializeIR } from "../../tools/bidirectional/index.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";
import { operations } from "../../tools/bidirectional/inspect.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const read = (source, options) => {
  const r = importTypeScript(source, undefined, options);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
const typesOf = (r, at = 0) => r.ir.body[at].params.map(p => p.type);
// Exact native reprint: same AST shape, same canonical diagnostics, stable IR and JSON.
function exact(source) {
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.deepEqual(read(trip.code).ir.body, read(source).ir.body);
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  return trip;
}

test("explicit any, unknown and omitted, references with recursive arguments, unions and readonly arrays", () => {
  const source = "export function f(a: any, b: unknown, c, d: Map<string, Array<number>>, e: string | number | null, g: readonly string[]): void {\n}\n";
  const r = read(source);
  assert.deepEqual(typesOf(r), [
    { kind: "ts.any" }, { kind: "ts.unknown" }, null,
    { kind: "ts.generic", name: "Map", args: ["string", { kind: "ts.generic", name: "Array", args: ["number"] }] },
    { kind: "ts.union", types: ["string", "number", "null"] },
    { kind: "ts.readonly", element: "string" },
  ]);
  const at = path => slice(source, r.spans["/body/0/params/" + path]);
  assert.deepEqual([at("0/type"), at("1/type"), at("3/type"), at("3/type/args/1"), at("4/type"), at("5/type")],
    ["any", "unknown", "Map<string, Array<number>>", "Array<number>", "string | number | null", "readonly string[]"]);
  assert.equal(r.spans["/body/0/params/2/type"], undefined);
  const trip = exact(source);
  for (const text of ["a: any", "b: unknown", "d: Map<string, Array<number>>", "e: string | number | null", "g: readonly string[]"])
    assert.ok(trip.code.includes(text), text + "\n" + trip.code);
});

test("grouping and precedence survive: explicit parentheses below TypeScript-only kinds, required ones restored above", () => {
  const source = "export function g(a: (string | number) | boolean, b: (string | number)[], c: readonly (string | null)[], " +
    "d: (readonly number[])[], e: Promise<(string | number) | null>, f: string | (() => void)): void {\n}\n";
  const r = read(source);
  const union = { kind: "ts.union", types: ["string", "number"] };
  assert.deepEqual(typesOf(r), [
    { kind: "ts.union", types: [{ kind: "ts.paren", type: union }, "boolean"] },
    { kind: "list", element: union },
    { kind: "ts.readonly", element: { kind: "ts.paren", type: { kind: "nullable", inner: "string" } } },
    { kind: "list", element: { kind: "ts.readonly", element: "number" } },
    { kind: "ts.generic", name: "Promise", args: [{ kind: "nullable", inner: { kind: "ts.paren", type: union } }] },
    { kind: "ts.union", types: ["string", { kind: "ts.paren", type: {kind:"ts.function",params:[],returns:"void"} }] },
  ]);
  assert.equal(slice(source, r.spans["/body/0/params/0/type/types/0"]), "(string | number)");
  assert.equal(slice(source, r.spans["/body/0/params/0/type/types/0/type"]), "string | number");
  // Above them, parentheses are not recorded: the union's range is inside them.
  assert.equal(slice(source, r.spans["/body/0/params/1/type/element"]), "string | number");
  const trip = exact(source);
  for (const text of ["a: (string | number) | boolean", "b: (string | number)[]", "c: readonly (string | null)[]", "d: (readonly number[])[]",
    "e: Promise<(string | number) | null>", "f: string | (() => void)"]) assert.ok(trip.code.includes(text), text + "\n" + trip.code);
});

test("mapped, conditional, other operator, query, tuple and qualified forms stay opaque, also inside TypeScript-only kinds", () => {
  const source = "interface Box {\n  a: number\n}\ndeclare namespace N {\n  interface G<T> {\n    v: T\n  }\n}\nconst y: number = 1\n" +
    "export function h(a: keyof Box, b: Box[\"a\"], c: { [K in \"a\"]: number }, d: Box extends object ? 1 : 2, e: readonly [number], " +
    "f: typeof y, g: N.G<number>, i: \"a\" | \"b\", j: string | Box[\"a\"][], k: Array<keyof Box | null>, l: Map<string, (x: number) => void>): void {\n}\n";
  const r = read(source);
  const types = typesOf(r, 3);
  // LIRA-126: literal indexed operands and readonly tuples now modeled.
  const literal = text => ({ kind: "ts.literal", form:"string", text });
  assert.deepEqual(types.slice(0, 2), [{ kind: "ts.keyof", type: "Box" }, { kind: "ts.indexed", object: "Box", index: literal('"a"') }]);
  assert.deepEqual(types.slice(2, 7).map(t => [t.kind, t.syntax]), [
    ["opaque", "MappedType"], ["opaque", "ConditionalType"],
    ["ts.readonly_tuple", undefined], ["opaque", "TypeQuery"], ["opaque", "TypeReference"],
  ]);
  assert.deepEqual(types[4],{kind:"ts.readonly_tuple",type:{kind:"ts.tuple",elements:[{type:"number"}]}});
  assert.deepEqual(types[7], { kind: "ts.union", types: ['"a"', '"b"'].map(literal) });
  assert.deepEqual(types[8], { kind: "ts.union", types: ["string", { kind: "list", element: { kind: "ts.indexed", object: "Box", index: literal('"a"') } }] });
  assert.deepEqual(types[9], { kind: "ts.generic", name: "Array", args: [{ kind: "nullable", inner: { kind: "ts.keyof", type: "Box" } }] });
  assert.deepEqual(types[10], { kind: "ts.generic", name: "Map", args: ["string", {kind:"ts.function",params:[{name:"x",type:"number"}],returns:"void"}] });
  exact(source);
});

test("Lira and Python refuse each TypeScript-only kind at its path; omitted, any and unknown stay distinct", () => {
  const source = "function f(a, b: any, c: unknown, d: string | number, e: Map<string, number>, g: readonly number[], h: Array<(string | number)>): void {\n}\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = r.issues.filter(i => i.target === target && i.blocking && /^\/body\/0\/params\//.test(i.path ?? "")).map(i => [i.keyword, i.path]);
    for (const expected of [["ts.annotation.omitted", "/body/0/params/0/type"], ["ts.type.any", "/body/0/params/1/type"],
      ["ts.type.unknown", "/body/0/params/2/type"], ["ts.type.union", "/body/0/params/3/type"], ["ts.type.generic", "/body/0/params/4/type"],
      ["ts.type.readonly", "/body/0/params/5/type"], ["ts.type.generic", "/body/0/params/6/type"], ["ts.type.paren", "/body/0/params/6/type/args/0"]]) {
      assert.ok(found.some(([k, p]) => k === expected[0] && p === expected[1]), target + " " + expected + " " + JSON.stringify(found));
    }
    assert.ok(r.issues.some(i => i.target === target && i.keyword === "ts.type.union" && /LIRA-107/.test(i.message)), target);
  }
  // Each refusal of a TypeScript-only kind carries its source range.
  const union = r.issues.find(i => i.target === "lira" && i.keyword === "ts.type.union");
  assert.equal(source.slice(union.start, union.end), "string | number");
});

test("portable annotations keep their contracts and their Lira and Python output", () => {
  const source = "function f(a: number | null, b: number[], c: Record<string, number>, d: (number | null)[]): number | null {\n  return null\n}\n" +
    "class C {\n  x: unknown\n}\n";
  const r = read(source);
  assert.deepEqual([...typesOf(r), r.ir.body[0].returns], [
    { kind: "nullable", inner: "number" }, { kind: "list", element: "number" }, { kind: "map", key: "string", value: "number" },
    { kind: "list", element: { kind: "nullable", inner: "number" } }, { kind: "nullable", inner: "number" },
  ]);
  // D042: an untyped field is still `name: unknown` without a type.
  assert.ok(!("type" in r.ir.body[1].members[0]));
  assert.deepEqual(Object.keys(r.spans).filter(p => p.startsWith("/body/0/params/") && p.endsWith("/type")), []);
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target).sort(), ["lira", "py", "ts"], JSON.stringify(out.issues.filter(i => i.blocking)));
  assert.ok(!keywordsOf(r.ir).some(k => k.keyword.startsWith("ts.type.")));
});

test("a function's own type parameter and an unresolved reference stay names; only the compiler's missing names are externals", () => {
  const source = "export function first<T>(xs: readonly T[]): T {\n  return xs[0]\n}\nexport function wrap(x: Missing<number>, y: Gone): void {\n}\n";
  const r = read(source, { externals: true });
  assert.deepEqual(r.ir.body[0].typeParams, ["T"]);
  assert.deepEqual([r.ir.body[0].params[0].type, r.ir.body[0].returns], [{ kind: "ts.readonly", element: "T" }, "T"]);
  assert.deepEqual(typesOf(r, 1), [{ kind: "ts.generic", name: "Missing", args: ["number"] }, "Gone"]);
  assert.deepEqual(r.ir.module.externals, [{ kind: "type", name: "Missing" }, { kind: "type", name: "Gone" }]);
  assert.equal(r.diagnostics.filter(d => d.code === 2304).length, 2);
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"]);
});

test("Immer-shaped probes: isDraft(value: any) and AnyMap | AnyObject", () => {
  const source = "type AnyObject = { [key: string]: any }\ntype AnyMap = Map<any, any>\n" +
    "export function isDraft(value: any): boolean {\n  return true\n}\n" +
    "export function has(thing: AnyMap | AnyObject, prop: string): boolean {\n  return true\n}\n";
  const r = read(source);
  assert.deepEqual([r.ir.body[0].op, r.ir.body[1].op], ["ts.type_alias", "ts.type_alias"]);
  assert.deepEqual(r.ir.body[0].type,{kind:"ts.type_literal",members:[{kind:"ts.index_signature",parameter:{name:"key",type:"string"},type:{kind:"ts.any"}}]});
  assert.deepEqual(r.ir.body[1].type,{kind:"ts.generic",name:"Map",args:[{kind:"ts.any"},{kind:"ts.any"}]});
  assert.deepEqual(typesOf(r, 2), [{ kind: "ts.any" }]);
  assert.deepEqual(typesOf(r, 3), [{ kind: "ts.union", types: ["AnyMap", "AnyObject"] }, "string"]);
  assert.equal(slice(source, r.spans["/body/3/params/0/type"]), "AnyMap | AnyObject");
  exact(source);
});

test("TypeScript-only type kinds stay exchange version 2, as their opaque form was; version 1 refuses them", () => {
  const r = read("export function f(a: any, b: string | number): void {\n}\n");
  const saved = serializeIR(r.ir);
  assert.equal(JSON.parse(saved.code).version, 2, JSON.stringify(saved.errors));
  assert.deepEqual(JSON.parse(saved.code).ir.body[0].params.map(p => p.type), [{ kind: "ts.any" }, { kind: "ts.union", types: ["string", "number"] }]);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir: r.ir })).errors[0].code, "unsupported-ir-version");
  // Portable annotations alone are still written as version 1.
  assert.equal(JSON.parse(serializeIR(read("export function g(a: number | null): void {\n}\n").ir).code).version, 1);
});

test("annotation facts keep structure and ranges and add no reads", () => {
  const source = "export function f(a: Map<string, Array<number>> | null, b: readonly (string | number)[]): void {\n}\n";
  const r = read(source);
  const keywords = keywordsOf(r.ir).filter(k => k.path.startsWith("/body/0/params/"));
  assert.deepEqual(keywords.map(k => [k.keyword, k.path]), [
    ["type.nullable", "/body/0/params/0/type"], ["ts.type.generic", "/body/0/params/0/type/inner"],
    ["type.string", "/body/0/params/0/type/inner/args/0"], ["ts.type.generic", "/body/0/params/0/type/inner/args/1"],
    ["type.number", "/body/0/params/0/type/inner/args/1/args/0"],
    ["ts.type.readonly", "/body/0/params/1/type"], ["ts.type.paren", "/body/0/params/1/type/element"],
    ["ts.type.union", "/body/0/params/1/type/element/type"], ["type.string", "/body/0/params/1/type/element/type/types/0"],
    ["type.number", "/body/0/params/1/type/element/type/types/1"],
  ]);
  for (const k of keywords.filter(k => k.keyword.startsWith("ts.type."))) assert.ok(r.spans[k.path], k.path);
  assert.equal(slice(source, r.spans["/body/0/params/1/type/element"]), "(string | number)");
  assert.deepEqual(operations(r.ir).filter(e => e.action === "read"), []);
});
