// LIRA-112 (D110): TypeScript-only keyof and indexed access types. keyof T
// is { kind: "ts.keyof", type } and T[K] is { kind: "ts.indexed", object,
// index }; both read their operands exactly, so grouping and precedence
// reprint as written. No keys, property types or identities are computed.
// Mapped, conditional, other operator and query types stay opaque. LIRA-126
// models literal and tuple operands without changing the enclosing access.
import test from "node:test";
import assert from "node:assert/strict";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importJSON, importTypeScript, serializeIR } from "../../tools/bidirectional/index.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";
import { operations } from "../../tools/bidirectional/inspect.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const read = source => {
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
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
const typesOf = (r, at) => r.ir.body[at].params.map(p => p.type);
const keyofT = type => ({ kind: "ts.keyof", type });
const indexed = (object, index) => ({ kind: "ts.indexed", object, index });
const paren = type => ({ kind: "ts.paren", type });
const opaque = (syntax, text) => ({ kind: "opaque", language: "ts", syntax, text });
const literal = text => ({kind:"ts.literal",form:"string",text});
const shapes = "interface A {\n  k: string\n  x: number\n}\ninterface B {\n  k: number\n}\n";

test("Ky-shaped probe: K extends keyof Hooks and Required<Hooks>[K]", () => {
  const source = "interface Hooks {\n  beforeRequest: string[]\n  afterResponse: number[]\n}\n" +
    "export function newHookValue<K extends keyof Hooks>(key: K, hooks: Required<Hooks>): Required<Hooks>[K] {\n  return hooks[key]\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const f = r.ir.body[1];
  assert.deepEqual(f.typeBounds, [{ constraint: keyofT("Hooks") }]);
  assert.deepEqual(f.returns, indexed({ kind: "ts.generic", name: "Required", args: ["Hooks"] }, "K"));
  assert.deepEqual([slice(source, r.spans["/body/1/typeBounds/0/constraint"]), slice(source, r.spans["/body/1/returns"]),
    slice(source, r.spans["/body/1/returns/object"])], ["keyof Hooks", "Required<Hooks>[K]", "Required<Hooks>"]);
  const trip = exact(source);
  assert.ok(trip.code.includes("newHookValue<K extends keyof Hooks>(key: K, hooks: Required<Hooks>): Required<Hooks>[K] {"), trip.code);
});

test("keyof of a union differs from a union of keyof types", () => {
  const source = shapes + "export function f(a: keyof (A | B), b: keyof A | keyof B): void {\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(typesOf(r, 2), [
    keyofT(paren({ kind: "ts.union", types: ["A", "B"] })),
    { kind: "ts.union", types: [keyofT("A"), keyofT("B")] },
  ]);
  const trip = exact(source);
  assert.ok(trip.code.includes("a: keyof (A | B), b: keyof A | keyof B"), trip.code);
});

test("indexed access on generics, arrays, references and chains", () => {
  const source = "interface Box {\n  a: { b: number }\n}\n" +
    "export function g<T, K extends keyof T>(c: T[K], d: string[][number], e: Box[\"a\"][\"b\"], f: Array<string>[number], h: A[keyof A]): void {\n}\n" +
    shapes;
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(typesOf(r, 1), [
    indexed("T", "K"),
    indexed({ kind: "list", element: "string" }, "number"),
    indexed(indexed("Box", literal('"a"')), literal('"b"')),
    indexed({ kind: "ts.generic", name: "Array", args: ["string"] }, "number"),
    indexed("A", keyofT("A")),
  ]);
  assert.equal(slice(source, r.spans["/body/1/params/2/type/object"]), "Box[\"a\"]");
  assert.equal(slice(source,r.spans["/body/1/params/2/type/object/index"]),'"a"');
  assert.equal(slice(source,r.spans["/body/1/params/2/type/index"]),'"b"');
  exact(source);
});

test("grouping and precedence: groups below the new kinds stay explicit, required ones above them are restored", () => {
  const source = shapes + "export function h(g: (A | B)[\"k\"], i: readonly (keyof A)[], j: (keyof A)[], l: keyof A[], m: keyof A | null, " +
    "n: (keyof A)[\"length\"], o: keyof A[\"k\"]): void {\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const types = typesOf(r, 2);
  assert.deepEqual(types[0], indexed(paren({ kind: "ts.union", types: ["A", "B"] }), literal('"k"')));
  assert.deepEqual(types[1], { kind: "ts.readonly", element: paren(keyofT("A")) });
  // Above a TypeScript-only kind the reader drops parentheses; the writer restores the needed ones.
  assert.deepEqual(types[2], { kind: "list", element: keyofT("A") });
  assert.deepEqual(types[3], keyofT({ kind: "list", element: "A" }));
  assert.deepEqual(types[4], { kind: "nullable", inner: keyofT("A") });
  assert.deepEqual(types[5], indexed(paren(keyofT("A")), literal('"length"')));
  assert.deepEqual(types[6], keyofT(indexed("A", literal('"k"'))));
  const trip = exact(source);
  for (const text of ["g: (A | B)[\"k\"]", "i: readonly (keyof A)[]", "j: (keyof A)[]", "l: keyof A[]", "m: keyof A | null",
    "n: (keyof A)[\"length\"]", "o: keyof A[\"k\"]"]) assert.ok(trip.code.includes(text), text + "\n" + trip.code);
});

test("mapped, conditional, query and other operator forms stay opaque, also as operands", () => {
  const source = shapes + "const obj = { p: 1 }\n" +
    "export function m(a: { [P in keyof A]: A[P] }, b: A extends B ? keyof A : never, c: keyof typeof obj, d: A[\"k\" | \"x\"]): void {\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const [a, b, c, d] = typesOf(r, 3);
  assert.deepEqual([a.kind, a.syntax, b.kind, b.syntax], ["opaque", "MappedType", "opaque", "ConditionalType"]);
  assert.deepEqual(c, keyofT(opaque("TypeQuery", "typeof obj")));
  assert.deepEqual(d, indexed("A", { kind: "ts.union", types: [literal('"k"'), literal('"x"')] }));
  exact(source);
});

test("compiler diagnostics stay in the exact reprint", () => {
  const source = shapes + "export function bad(a: A[\"missing\"], b: keyof C): void {\n}\n";
  const r = read(source);
  assert.deepEqual(typesOf(r, 2), [indexed("A", literal('"missing"')), keyofT("C")]);
  assert.deepEqual(r.diagnostics.map(d => d.code).sort(), [2304, 2339]);
  exact(source);
});

test("Lira and Python refuse both kinds at their paths; they need version 2; no reads are added; portable types are unchanged", () => {
  const source = shapes + "function f(a: keyof A, b: A[\"k\"]): void {\n}\n";
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = out.issues.filter(i => i.target === target && i.blocking).map(i => [i.keyword, i.path]);
    for (const expected of [["ts.type.keyof", "/body/2/params/0/type"], ["ts.type.indexed", "/body/2/params/1/type"]])
      assert.ok(found.some(([k, p]) => k === expected[0] && p === expected[1]), target + " " + expected + JSON.stringify(found));
    assert.ok(out.issues.some(i => i.target === target && /LIRA-112/.test(i.message)), target);
  }
  const keyIssue = out.issues.find(i => i.target === "lira" && i.keyword === "ts.type.keyof");
  assert.equal(source.slice(keyIssue.start, keyIssue.end), "keyof A");
  const r = read(source);
  assert.equal(JSON.parse(serializeIR(r.ir).code).version, 2);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir: r.ir })).errors[0].code, "unsupported-ir-version");
  assert.deepEqual(operations(r.ir).filter(e => e.action === "read"), []);
  assert.deepEqual(keywordsOf(r.ir).filter(k => k.path.startsWith("/body/2/params/1/type")).map(k => [k.keyword, k.path]), [
    ["ts.type.indexed", "/body/2/params/1/type"], ["type.named", "/body/2/params/1/type/object"], ["ts.type.literal", "/body/2/params/1/type/index"],
  ]);
  const portable = read("export function p(a: Record<string, number>, b: number[]): void {\n}\n");
  assert.equal(JSON.parse(serializeIR(portable.ir).code).version, 1);
});
