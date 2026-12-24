// LIRA-113 (D111): top-level function signatures without a body (overloads
// and declare functions) are non-executable ts.signature items in source
// order. They reuse the annotation, parameter and type parameter forms of
// D105-D110, are never merged with the implementation, add no facts, and
// reads of the name bind to the one implementation. default, async,
// generator and initializer signatures stay opaque. Sources are authored
// shapes of the named library functions; nothing external is executed.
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
const ops = r => r.ir.body.map(n => n.op === "define" ? n.kind : n.op);
const executable = r => r.ir.body.filter(n => n.op === "define" && n.kind === "function").length;

test("VS Code-shaped overloads: isNonEmptyArray and range keep each signature, in order, apart from the implementation", () => {
  const source =
    "export function isNonEmptyArray<T>(obj: T[] | undefined | null): obj is T[]\n" +
    "export function isNonEmptyArray<T>(obj: readonly T[] | undefined | null): obj is readonly T[]\n" +
    "export function isNonEmptyArray<T>(obj: T[] | readonly T[] | undefined | null): obj is T[] | readonly T[] {\n  return true\n}\n" +
    "export function range(to: number): number[]\n" +
    "export function range(from: number, to: number): number[]\n" +
    "export function range(arg: number, to?: number): number[] {\n  return []\n}\n" +
    "export function useRange(): number[] {\n  return range(1, 3)\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(ops(r), ["ts.signature", "ts.signature", "function", "ts.signature", "ts.signature", "function", "function"]);
  assert.equal(executable(r), 3);
  const [first, second] = r.ir.body;
  assert.deepEqual([first.name, first.modifiers, first.typeParams], ["isNonEmptyArray", { export: true }, ["T"]]);
  assert.deepEqual(first.params, [{ name: "obj", type: { kind: "ts.union", types: [{ kind: "list", element: "T" }, { kind: "ts.undefined" }, "null"] } }]);
  // LIRA-114 (D112): the predicate is modeled, with an exact operand.
  assert.deepEqual(first.returns, { kind: "ts.predicate", parameter: "obj", type: { kind: "list", element: "T" } });
  assert.deepEqual(second.params[0].type.types[0], { kind: "ts.readonly", element: "T" });
  assert.deepEqual(r.ir.body[4].params.map(p => p.name), ["from", "to"]);
  assert.equal(r.ir.body[5].params[1].optional, true);
  // Each signature has its own range; none is merged into the implementation.
  assert.equal(slice(source, r.spans["/body/3"]), "export function range(to: number): number[]");
  assert.equal(slice(source, r.spans["/body/4/params/1"]), "to: number");
  assert.ok(!("body" in r.ir.body[3]));
  // A call binds to the one implementation, never to a signature.
  const call = r.links.find(l => l.name === "range");
  assert.deepEqual([call.at, call.binding, call.capture], ["/body/6/body/0/value/callee", "/body/5", false]);
  const trip = exact(source);
  assert.ok(trip.code.includes("export function range(from: number, to: number): number[];"), trip.code);
});

test("Immer-shaped overloads: original and freeze, with generic, union and optional forms", () => {
  const source = "export function original<T>(value: T): T | undefined\n" +
    "export function original(value: any): any {\n  return value\n}\n" +
    "export function freeze<T>(obj: T, deep?: boolean): T\n" +
    "export function freeze<T>(obj: any, deep: boolean = false): T {\n  return obj\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(ops(r), ["ts.signature", "function", "ts.signature", "function"]);
  assert.deepEqual([r.ir.body[0].typeParams, r.ir.body[0].returns], [["T"], { kind: "ts.union", types: ["T", { kind: "ts.undefined" }] }]);
  assert.deepEqual(r.ir.body[2].params, [{ name: "obj", type: "T" }, { name: "deep", type: "boolean", optional: true }]);
  assert.deepEqual(r.ir.body[3].params[1].default, { kind: "literal", type: "boolean", value: false });
  exact(source);
});

test("declare functions are non-executable signatures; a read of one binds to 'signature'; an omitted result stays absent", () => {
  const source = "declare function log(x: unknown): void\nexport declare function ext(): number\ndeclare function noResult(x: number)\n" +
    "export function f(): number {\n  log(1)\n  return ext()\n}\n";
  const r = read(source);
  assert.deepEqual(ops(r), ["ts.signature", "ts.signature", "ts.signature", "function"]);
  assert.deepEqual([r.ir.body[0].modifiers, r.ir.body[1].modifiers], [{ declare: true }, { export: true, declare: true }]);
  assert.equal(r.ir.body[2].returns, null);
  assert.deepEqual(r.links.filter(l => l.name === "log" || l.name === "ext").map(l => [l.name, l.binding]), [["log", "signature"], ["ext", "signature"]]);
  // A bodyless signature without a result type is implicitly any (TS7010).
  assert.ok(codes(r).includes(7010), JSON.stringify(r.diagnostics));
  exact(source);
  // Facts see the calls but nothing runs at a signature.
  const events = operations(r.ir);
  assert.deepEqual(events.filter(e => /^\/body\/[0-2](\/|$)/.test(e.at)), []);
  assert.ok(events.some(e => e.action === "call" && e.name === "log"));
});

test("invalid overload groups keep their compiler diagnostics in the exact reprint and get no guessed implementation", () => {
  const cases = [
    // An adjacent implementation with another name (TS2389): lonely has no implementation.
    ["wrong name", "export function lonely(x: number): void\nexport function g(): void {\n  lonely(1)\n}\n", 0, 2389, "signature"],
    // A signature at the end of the file (TS2391).
    ["missing", "export function g(): void {\n  lonely(1)\n}\nexport function lonely(x: number): void\n", 1, 2391, "signature"],
    // A non-adjacent implementation (TS2391); the symbol's one body is the runtime function.
    ["noncontiguous", "export function s(x: string): void\nexport const gap = 1\nexport function s(x: any): void {\n}\nexport function t(): void {\n  s(\"a\")\n}\n", 0, 2391, "/body/2"],
    // Two bodies (TS2393): no implementation is chosen.
    ["duplicate", "export function d(x: string): void\nexport function d(x: any): void {\n}\nexport function d(x: any): void {\n}\nexport function u(): void {\n  d(\"a\")\n}\n", 0, 2393, "signature"],
    ["mixed export", "export function m(x: string): void\nfunction m(x: any): void {\n}\n", 0, 2383, null],
    ["incompatible", "export function q(x: string): number\nexport function q(x: number): number {\n  return x\n}\n", 0, 2394, null],
  ];
  for (const [label, source, at, code, binding] of cases) {
    const r = read(source);
    assert.equal(r.ir.body[at].op, "ts.signature", label);
    assert.ok(codes(r).includes(code), label + JSON.stringify(r.diagnostics));
    if (binding) {
      const name = r.ir.body[at].name;
      assert.deepEqual(r.links.filter(l => l.name === name).map(l => l.binding), [binding], label);
    }
    exact(source);
  }
  assert.ok(!codes(read(cases[0][1])).includes(2391));
});

test("several bodies bind to 'signature' in every declaration order; one body is the implementation; plain functions are unchanged", () => {
  const use = "export function u(): void {\n  d(\"a\")\n}\n";
  const sig = "export function d(x: string): void;\n", body = "export function d(x: any): void {\n}\n";
  for (const [label, order] of [
    ["signature first", [sig, body, body]],
    ["body first", [body, sig, body]],
    ["bodies first", [body, body, sig]],
  ]) {
    const source = order.join("") + use;
    const r = read(source);
    assert.ok(codes(r).includes(2393), label + JSON.stringify(r.diagnostics));
    assert.deepEqual(ops(r), order.map(p => p === sig ? "ts.signature" : "function").concat("function"), label);
    assert.deepEqual(r.links.filter(l => l.name === "d").map(l => [l.binding, l.capture]), [["signature", false]], label);
    // No callable is synthesized: the executable functions are the bodies and u.
    assert.equal(executable(r), 3, label);
    assert.deepEqual(operations(r.ir).filter(e => order.some((p, i) => p === sig && e.at.startsWith(`/body/${i}`))), [], label);
    exact(source);
  }
  // Exactly one body binds to it, also when it comes before its signature.
  for (const [source, at] of [
    [sig + body + use, "/body/1"],
    [body + sig + use, "/body/0"],
  ]) {
    const r = read(source);
    assert.deepEqual(r.links.filter(l => l.name === "d").map(l => l.binding), [at], source);
    exact(source);
  }
  // Without a signature nothing changes: a sole body is local, duplicate bodies keep the earlier binding.
  const plain = read(body + use);
  assert.deepEqual(plain.links.filter(l => l.name === "d").map(l => l.binding), ["/body/0"]);
  const twice = read(body + body + use);
  assert.ok(codes(twice).includes(2393));
  assert.deepEqual(twice.links.filter(l => l.name === "d").map(l => l.binding), ["/body/0"]);
  exact(body + body + use);
});

test("a duplicate modifier keeps the whole signature as text, with TS1030", () => {
  const source = "export export function d(x: string): void;\nexport function d(x: any): void {\n}\n";
  const r = read(source);
  assert.deepEqual([r.ir.body[0].op, r.ir.body[0].syntax, r.ir.body[0].text], ["opaque", "FunctionDeclaration", "export export function d(x: string): void;"]);
  assert.ok(codes(r).includes(1030), JSON.stringify(r.diagnostics));
  exact(source);
});

test("a reversed declare export keeps the whole signature as text, with TS1029", () => {
  const source = "declare export function pick(x: number): number;\nexport function use(): number {\n  return pick(1)\n}\n";
  const r = read(source);
  assert.deepEqual([r.ir.body[0].op, r.ir.body[0].syntax, r.ir.body[0].text], ["opaque", "FunctionDeclaration", "declare export function pick(x: number): number;"]);
  assert.ok(codes(r).includes(1029), JSON.stringify(r.diagnostics));
  exact(source);
  // The canonical order is still modeled.
  assert.deepEqual(read("export declare function pick(x: number): number;\n").ir.body[0].modifiers, { export: true, declare: true });
});

test("function types in signatures keep native binders, so predicates keep naming their parameters", () => {
  for (const inner of ["(input: unknown) => input is string", "(input: unknown) => asserts input is string", "(a: number, b: string) => void"]) {
    const source = `export function pick(x: ${inner}): void;\nexport function pick(x: any): void {\n}\n`;
    const r = read(source);
    assert.deepEqual(r.diagnostics, [], inner);
    assert.equal(r.ir.body[0].op, "ts.signature", inner);
    const type = r.ir.body[0].params[0].type;
    assert.equal(type.kind,"ts.function");
    assert.equal(slice(source,r.spans["/body/0/params/0/type"]),inner);
    assert.deepEqual(type.params.map(p=>p.name),inner.startsWith("(input")?["input"]:["a","b"]);
    if(inner.startsWith("(input")) assert.equal(type.returns.parameter,"input");
    const trip = exact(source);
    assert.ok(trip.code.includes(`export function pick(x: ${inner}): void;`), trip.code);
    assert.ok(!trip.code.includes("p0"), trip.code);
  }
  // Nested in a modeled type, native binders stay structured; ordinary portable functions keep D071.
  const nestedSource = "export function each(xs: number[], fs: Array<(v: number) => void> | undefined): void;\nexport function each(xs: any, fs: any): void {\n}\n";
  const nested = read(nestedSource + "export function plain(f: (a: number) => number): void {\n}\n");
  const fs = nested.ir.body[0].params[1].type;
  assert.equal(fs.kind, "ts.union");
  assert.equal(fs.types[0].kind,"ts.generic");assert.deepEqual(fs.types[0].args[0],{kind:"ts.function",params:[{name:"v",type:"number"}],returns:"void"});
  assert.equal(nested.ir.body[2].params[0].type.kind, "function");
  exact(nestedSource);
});

test("call sites keep the compiler's overload selection and its diagnostics", () => {
  const source = "export function pick(x: string): string\nexport function pick(x: number): number\n" +
    "export function pick(x: string | number): string | number {\n  return x\n}\n" +
    "export function use(): string {\n  const n: number = pick(1)\n  return pick(\"a\")\n}\n" +
    "export function bad(): void {\n  pick(true)\n}\n";
  const r = read(source);
  assert.deepEqual(codes(r), [2769]);
  exact(source);
});

test("default, async, generator, initializer and modified type parameter signatures stay opaque", () => {
  const source = "export default function d(x: string): void\nexport default function d(x: any): void {\n}\n" +
    "export async function a(x: string): Promise<void>\nexport async function a(x: any): Promise<void> {\n}\n" +
    "export function p(x: number = 1): void\nexport function p(x: number): void {\n}\n" +
    "export function c<const T>(x: T): T\nexport function c(x: any): any {\n  return x\n}\n";
  const r = read(source);
  assert.deepEqual([0, 2, 4, 6].map(i => [r.ir.body[i].op, r.ir.body[i].syntax]),
    [["opaque", "FunctionDeclaration"], ["opaque", "FunctionDeclaration"], ["opaque", "FunctionDeclaration"], ["opaque", "FunctionDeclaration"]]);
  // TS2371: a parameter initializer is only allowed in an implementation.
  assert.ok(codes(r).includes(2371), JSON.stringify(r.diagnostics));
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"]);
});

test("Lira and Python refuse signatures; the version is 2 and version 1 refuses it; keywords cover modifiers and annotations", () => {
  const source = "declare function log(x: number): void\nexport function f(x: string): void\nexport function f(x: any): void {\n}\n";
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = out.issues.filter(i => i.target === target && i.blocking).map(i => [i.keyword, i.path]);
    for (const expected of [["ts.signature", "/body/0"], ["ts.declare", "/body/0"], ["ts.signature", "/body/1"]])
      assert.ok(found.some(([k, p]) => k === expected[0] && p === expected[1]), target + " " + expected + JSON.stringify(found));
    assert.ok(out.issues.some(i => i.target === target && /LIRA-113/.test(i.message)), target);
  }
  const sig = out.issues.find(i => i.target === "lira" && i.keyword === "ts.signature" && i.path === "/body/1");
  assert.equal(source.slice(sig.start, sig.end), "export function f(x: string): void");
  const r = read(source);
  assert.deepEqual(keywordsOf(r.ir).filter(k => k.path.startsWith("/body/1")).map(k => [k.keyword, k.path]), [
    ["ts.signature", "/body/1"], ["mod.export", "/body/1"], ["type.string", "/body/1/params/0/type"], ["type.void", "/body/1/returns"],
  ]);
  assert.equal(JSON.parse(serializeIR(r.ir).code).version, 2);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir: r.ir })).errors[0].code, "unsupported-ir-version");
  // A plain function without signatures keeps version 1 and its portable output.
  const plain = read("export function g(x: number): number {\n  return x\n}\n");
  assert.equal(JSON.parse(serializeIR(plain.ir).code).version, 1);
});
