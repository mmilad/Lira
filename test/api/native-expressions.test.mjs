// LIRA-118 (D117): native TypeScript access chains (ts.chain) and LIRA-119
// (D118): native type tests (ts.typeof, ts.instanceof). Both are
// TypeScript-only expression kinds that reprint the same native syntax, so
// TypeScript keeps its own short-circuit, receiver, evaluation order,
// precedence, typeof and instanceof semantics. Lira and Python refuse them.
// Runtime checks run only the authored sources below and their reprints,
// transpiled by the pinned TypeScript 5.9.3. The opt-in frozen test at the
// end only reads the pinned, hash-verified slices; it never executes them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importJSON, importTypeScript, serializeIR, emit, describe } from "../../tools/bidirectional/index.mjs";
import { keywordsOf, isOpaqueKeyword } from "../../tools/keywords.mjs";
import { operations } from "../../tools/bidirectional/inspect.mjs";
import { fingerprint } from "../../tools/bidirectional/compiler.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";
import { checkManifest, loadSlice, measureSlice } from "../../tools/ts_project_gate.mjs";

const ts = (await import("typescript")).default;
const slice = (source, span) => source.slice(span.start, span.end);
const at = (value, p) => p.split("/").slice(1).reduce((v, k) => v?.[k], value);
const read = source => {
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
const opaqueKeywords = ir => keywordsOf(ir).filter(k => isOpaqueKeyword(k.keyword));
// The reprint reads back to the same IR and links, keeps the raw compiler
// diagnostics (code, message, excerpt) and the checked JSON path prints it alike.
function stable(source) {
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  const [before, after] = [read(source), read(trip.code)];
  assert.deepEqual(after.ir.body, before.ir.body);
  assert.deepEqual(after.links, before.links);
  assert.deepEqual(fingerprint(after.diagnostics), fingerprint(before.diagnostics));
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(JSON.parse(json).version, 2);
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  return trip;
}
// Also the same native syntax tree (kinds, names, literal text).
function exact(source) {
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
  return stable(source);
}
// Trusted authored code only: the source and its reprint, side by side.
function load(code) {
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("exports", js)(exports);
  return exports;
}
function both(source) {
  const trip = stable(source);
  return { trip, runs: [load(source), load(trip.code)] };
}
// Runs f against the source and the reprint with a fresh log each time; both
// must give the expected result (or throw the expected error) and log.
function same(runs, f, expected, log) {
  for (const [i, run] of runs.entries()) {
    const seen = [];
    if (expected instanceof Function && expected.prototype instanceof Error) assert.throws(() => f(run, seen), expected, i ? "reprint" : "source");
    else assert.deepEqual(f(run, seen), expected, i ? "reprint" : "source");
    if (log) assert.deepEqual(seen, log, (i ? "reprint" : "source") + " log");
  }
}

const NATIVE = ["ts.chain", "ts.typeof", "ts.instanceof"];
const TRACK ="function track(log: string[], label: string, value: number): number {\n  log.push(label)\n  return value\n}\n";

test("probes shaped like the pinned Immer, VS Code, Ky roots keep exact spans, structure and links", () => {
  const immer = "const DRAFTABLE: unique symbol = Symbol.for(\"immer-draftable\")\nconst DRAFT_STATE: unique symbol = Symbol.for(\"immer-state\")\n" +
    "interface State {\n  base_: number\n}\n" +
    "export function isDraftable(value: any): boolean {\n  if (!value) return false\n  return (\n    Array.isArray(value) ||\n    !!value[DRAFTABLE] ||\n" +
    "    !!value.constructor?.[DRAFTABLE] ||\n    value instanceof Map\n  )\n}\n" +
    "export function original(value: { [DRAFT_STATE]: State }): number {\n  return value[DRAFT_STATE].base_\n}\n" +
    "export function isMap(target: any): boolean {\n  return target instanceof Map\n}\n";
  const r = read(immer);
  assert.deepEqual(r.diagnostics, []);
  const optional = "/body/3/body/1/value/left/right/expr/expr";
  assert.deepEqual(at(r.ir, optional), { kind: "ts.chain", base: { kind: "ref", name: "value" },
    segments: [{ segment: "property", name: "constructor", optional: false }, { segment: "element", index: { kind: "ref", name: "DRAFTABLE" }, optional: true }] });
  assert.equal(slice(immer, r.spans[optional]), "value.constructor?.[DRAFTABLE]");
  assert.deepEqual([slice(immer, r.spans[optional + "/segments/0"]), slice(immer, r.spans[optional + "/segments/1/index"])], ["value.constructor", "DRAFTABLE"]);
  // The ordinary index next to it keeps its shared form.
  assert.equal(at(r.ir, "/body/3/body/1/value/left/left/right/expr/expr").kind, "index");
  const nested = "/body/4/body/0/value";
  assert.deepEqual(at(r.ir, nested), { kind: "ts.chain", base: { kind: "ref", name: "value" },
    segments: [{ segment: "element", index: { kind: "ref", name: "DRAFT_STATE" }, optional: false }, { segment: "property", name: "base_", optional: false }] });
  assert.equal(slice(immer, r.spans[nested]), "value[DRAFT_STATE].base_");
  for (const [p, text] of [["/body/3/body/1/value/right", "value instanceof Map"], ["/body/5/body/0/value", "target instanceof Map"]]) {
    assert.equal(at(r.ir, p).kind, "ts.instanceof");
    assert.equal(slice(immer, r.spans[p]), text);
  }
  // Links: the base and the index names bind to their real declarations; no
  // property name (constructor, base_) is linked or guessed.
  const link = p => r.links.find(l => l.at === p);
  assert.deepEqual([link(optional + "/base").binding, link(optional + "/segments/1/index").binding, link(nested + "/segments/0/index").binding],
    ["/body/3/params/0", "/body/0", "/body/1"]);
  assert.ok(!r.links.some(l => ["constructor", "base_"].includes(l.name)));
  assert.equal(link("/body/5/body/0/value/right").binding, "external");
  // No opaque part remains inside the recovered roots.
  for (const p of [optional, nested, "/body/3/body/1/value/right", "/body/5/body/0/value"])
    assert.deepEqual(opaqueKeywords(r.ir).filter(k => k.path === p || k.path.startsWith(p + "/")), [], p);
  const { runs } = both(immer);
  const draftable = Symbol.for("immer-draftable"), state = Symbol.for("immer-state");
  same(runs, run => [run.isDraftable(null), run.isDraftable({}), run.isDraftable(Object.create(null)),
    run.isDraftable({ constructor: { [draftable]: true } }), run.isDraftable(new Map()), run.original({ [state]: { base_: 3 } })],
  [false, false, false, true, true, 3]);

  const vscode = "export interface Result {\n  ok: boolean\n  element: string\n}\n" +
    "export function move(array: number[], from: number, to: number): void {\n  array.splice(to, 0, array.splice(from, 1)[0])\n}\n" +
    "export function firstOk(results: Result[]): string | undefined {\n  const count = results.length\n  return results.find(r => r.ok)?.element\n}\n";
  const v = read(vscode);
  assert.deepEqual(v.diagnostics, []);
  const spliced = "/body/1/body/0/args/2", found = "/body/2/body/1/value";
  assert.deepEqual([v.ir.body[1].body[0].op, v.ir.body[1].body[0].callee], ["call", { kind: "member", parts: ["array", "splice"] }]);
  assert.deepEqual(at(v.ir, spliced), { kind: "ts.chain", base: { kind: "ref", name: "array" }, segments: [
    { segment: "property", name: "splice", optional: false },
    { segment: "call", args: [{ kind: "ref", name: "from" }, { kind: "literal", type: "number", value: 1 }], optional: false },
    { segment: "element", index: { kind: "literal", type: "number", value: 0 }, optional: false }] });
  assert.equal(slice(vscode, v.spans[spliced]), "array.splice(from, 1)[0]");
  const chain = at(v.ir, found);
  assert.deepEqual([chain.kind, chain.base, chain.segments.map(s => [s.segment, s.optional])],
    ["ts.chain", { kind: "ref", name: "results" }, [["property", false], ["call", false], ["property", true]]]);
  assert.equal(chain.segments[1].args[0].kind, "lambda");
  assert.equal(slice(vscode, v.spans[found]), "results.find(r => r.ok)?.element");
  assert.equal(v.links.find(l => l.at === found + "/segments/1/args/0/expression").binding, found + "/segments/1/args/0/params/0");
  const vs = both(vscode).runs;
  same(vs, run => { const xs = [1, 2, 3]; run.move(xs, 0, 2); return xs; }, [2, 3, 1]);
  same(vs, run => [run.firstOk([{ ok: false, element: "a" }, { ok: true, element: "b" }]), run.firstOk([])], ["b", undefined]);

  const ky = "export const isObject = (value: unknown): boolean => value !== null && typeof value === \"object\"\n" +
    "export function mergeHeaders(source1: object, source2: object): boolean {\n  const isHeadersInstance = source2 instanceof globalThis.Map\n  return isHeadersInstance\n}\n" +
    "export function isNumber(a: unknown, b: unknown): boolean {\n  return typeof a === \"number\" && typeof b === \"number\"\n}\n";
  const k = read(ky);
  assert.deepEqual(k.diagnostics, []);
  for (const [p, kind, text] of [["/body/0/init/expression/right/left", "ts.typeof", "typeof value"],
    ["/body/1/body/0/init", "ts.instanceof", "source2 instanceof globalThis.Map"],
    ["/body/2/body/0/value/left/left", "ts.typeof", "typeof a"], ["/body/2/body/0/value/right/left", "ts.typeof", "typeof b"]]) {
    assert.equal(at(k.ir, p).kind, kind, p);
    assert.equal(slice(ky, k.spans[p]), text);
  }
  assert.deepEqual(at(k.ir, "/body/1/body/0/init/right"), { kind: "member", parts: ["globalThis", "Map"] });
  const kr = both(ky).runs;
  same(kr, run => [run.isObject(null), run.isObject({}), run.isObject("x"), run.mergeHeaders({}, new Map()), run.mergeHeaders({}, {}), run.isNumber(1, 2), run.isNumber(1, "2")],
    [false, true, false, true, false, true, false]);
});

test("optional chains short-circuit on null and undefined only, skip the rest and evaluate each part once", () => {
  const source = TRACK +
    "export function cell(log: string[], grid: number[][] | null | undefined): number | undefined {\n  return grid?.[track(log, \"row\", 1)]?.[track(log, \"col\", 0)]\n}\n" +
    "export function size(v: string | null | undefined): number | undefined {\n  return v?.length\n}\n" +
    "export function fixed(n: number | null): string | undefined {\n  return n?.toFixed(1)\n}\n" +
    "export function maybe(log: string[], fn: ((x: number) => number) | undefined): number | undefined {\n  return fn?.(track(log, \"arg\", 1))\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const cell = r.ir.body[1].body[0].value;
  assert.deepEqual([cell.kind, cell.segments.map(s => [s.segment, s.optional])], ["ts.chain", [["element", true], ["element", true]]]);
  assert.deepEqual(r.ir.body[4].body[0].value.segments.map(s => [s.segment, s.optional]), [["call", true]]);
  const { runs } = both(source);
  // An optional index is not evaluated when the receiver is nullish, and a
  // missing row skips the column index.
  same(runs, (run, log) => run.cell(log, null), undefined, []);
  same(runs, (run, log) => run.cell(log, undefined), undefined, []);
  same(runs, (run, log) => run.cell(log, [[5], [7, 8]]), 7, ["row", "col"]);
  same(runs, (run, log) => run.cell(log, [[5]]), undefined, ["row"]);
  // Falsy values that are not null or undefined do not short-circuit.
  same(runs, run => [run.size(""), run.size(null), run.size(undefined), run.fixed(0), run.fixed(null)], [0, undefined, undefined, "0.0", undefined]);
  // An optional call evaluates its arguments only when it calls.
  same(runs, (run, log) => run.maybe(log, undefined), undefined, []);
  same(runs, (run, log) => run.maybe(log, x => x * 2), 2, ["arg"]);
});

test("calls keep their receiver, and the base, indices and arguments run once in source order", () => {
  const source = TRACK +
    "export class Greeter {\n  name: string = \"g\"\n  hello(suffix: string): string {\n    return this.name + suffix\n  }\n}\n" +
    "interface Speaker {\n  name: string\n  speak?(): string\n}\n" +
    "export function speak(s: Speaker): string | undefined {\n  return s.speak?.()\n}\n" +
    "function pick(log: string[], label: string): string {\n  log.push(label)\n  return \"!\"\n}\n" +
    "export function greet(log: string[], g: Greeter | null): string | undefined {\n  return g?.hello(pick(log, \"arg\"))\n}\n" +
    "function greeters(log: string[]): Greeter[] {\n  log.push(\"greeters\")\n  return [new Greeter()]\n}\n" +
    "export function viaChain(log: string[]): string {\n  return greeters(log)[track(log, \"index\", 0)].hello(\"?\")\n}\n" +
    "function make(log: string[]): { items: number[] } {\n  log.push(\"make\")\n  return { items: [7, 8] }\n}\n" +
    "export function nested(log: string[]): number {\n  return make(log).items[track(log, \"index\", 1)]\n}\n" +
    "interface Op {\n  run(x: number): number\n}\n" +
    "function ops(log: string[]): Op[] {\n  log.push(\"ops\")\n  return [{ run: (x: number) => x + 1 }]\n}\n" +
    "export function order(log: string[]): number | undefined {\n  return ops(log)?.[track(log, \"index\", 0)].run(track(log, \"arg\", 41))\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const value = i => r.ir.body[i].body[0].value;
  assert.deepEqual(value(3).segments.map(s => [s.segment, s.optional]), [["property", false], ["call", true]]);
  // A method on a plain chain stays an invoke on that chain receiver (D087).
  assert.deepEqual([value(7).kind, value(7).name, value(7).receiver.kind, value(7).receiver.segments.map(s => s.segment)], ["invoke", "hello", "ts.chain", ["call", "element"]]);
  assert.deepEqual(value(9).segments.map(s => s.segment), ["call", "property", "element"]);
  assert.deepEqual(value(12).segments.map(s => [s.segment, s.optional]), [["call", false], ["element", true], ["property", false], ["call", false]]);
  const { trip, runs } = both(source);
  assert.ok(trip.code.includes("greeters(log)[track(log, \"index\", 0)].hello(\"?\")"), trip.code);
  // this is the object the method was read from, also through ?.().
  const speaker = { name: "n", speak() { return this.name; } };
  same(runs, run => [run.speak(speaker), run.speak({ name: "n" })], ["n", undefined]);
  same(runs, (run, log) => run.greet(log, null), undefined, []);
  same(runs, (run, log) => run.greet(log, new run.Greeter()), "g!", ["arg"]);
  same(runs, (run, log) => run.viaChain(log), "g?", ["greeters", "index"]);
  same(runs, (run, log) => run.nested(log), 8, ["make", "index"]);
  same(runs, (run, log) => run.order(log), 42, ["ops", "index", "arg"]);
});

test("a parenthesized optional chain is a group: (o?.a).b throws where o?.a.b short-circuits", () => {
  const source = "type Holder = { a: { b: number } }\n" +
    "export function grouped(o: Holder | null): number {\n  return (o?.a).b\n}\n" +
    "export function plain(o: Holder | null): number | undefined {\n  return o?.a.b\n}\n";
  const r = read(source);
  // The compiler reports the group's possibly undefined value; the reprint keeps that diagnostic.
  assert.ok(r.diagnostics.length >= 1 && r.diagnostics.every(d => d.text === "(o?.a)" || d.text === "o?.a"), JSON.stringify(r.diagnostics));
  const grouped = r.ir.body[1].body[0].value, plain = r.ir.body[2].body[0].value;
  assert.deepEqual(grouped, { kind: "ts.chain", segments: [{ segment: "property", name: "b", optional: false }],
    base: { kind: "ts.chain", base: { kind: "ref", name: "o" }, segments: [{ segment: "property", name: "a", optional: true }] } });
  assert.deepEqual(plain, { kind: "ts.chain", base: { kind: "ref", name: "o" },
    segments: [{ segment: "property", name: "a", optional: true }, { segment: "property", name: "b", optional: false }] });
  assert.equal(slice(source, r.spans["/body/1/body/0/value"]), "(o?.a).b");
  assert.equal(slice(source, r.spans["/body/1/body/0/value/base"]), "o?.a");
  const trip = exact(source);
  assert.ok(trip.code.includes("return (o?.a).b;") && trip.code.includes("return o?.a.b;"), trip.code);
  const runs = [load(source), load(trip.code)];
  same(runs, run => run.grouped(null), TypeError);
  same(runs, run => [run.plain(null), run.plain({ a: { b: 2 } }), run.grouped({ a: { b: 2 } })], [undefined, 2, 2]);
});

test("a group keeps the receiver of a call through it and never short-circuits the code after it", () => {
  // Hazard: `(o?.f)()` still calls f with this = o (the parentheses keep the
  // reference), but unlike `o?.f()` it throws when o is nullish. A method or
  // index after a group runs on the group's value. Each must keep its form.
  const source = "interface Tagged {\n  tag: string\n  f(): string\n}\n" +
    "export function callGroup(o: Tagged | null): string {\n  return (o?.f)()\n}\n" +
    "export function callChain(o: Tagged | null): string | undefined {\n  return o?.f()\n}\n" +
    "export function methodOnGroup(o: { b: Tagged } | null): string {\n  return (o?.b).f()\n}\n" +
    "export function methodInChain(o: { b: Tagged } | null): string | undefined {\n  return o?.b.f()\n}\n" +
    "export function indexGroup(o: { xs: number[] } | null): number {\n  return (o?.xs)[0]\n}\n";
  const r = read(source);
  const value = i => r.ir.body[i].body[0].value;
  const group = (name) => ({ kind: "ts.chain", base: { kind: "ref", name: "o" }, segments: [{ segment: "property", name, optional: true }] });
  assert.deepEqual(value(1), { kind: "ts.chain", base: group("f"), segments: [{ segment: "call", args: [], optional: false }] });
  assert.deepEqual(value(2), { kind: "ts.chain", base: { kind: "ref", name: "o" },
    segments: [{ segment: "property", name: "f", optional: true }, { segment: "call", args: [], optional: false }] });
  assert.deepEqual(value(3), { kind: "invoke", receiver: group("b"), name: "f", args: [] });
  assert.deepEqual(value(4).segments.map(s => [s.segment, s.optional]), [["property", true], ["property", false], ["call", false]]);
  assert.deepEqual(value(5), { kind: "ts.chain", base: group("xs"), segments: [{ segment: "element", index: { kind: "literal", type: "number", value: 0 }, optional: false }] });
  assert.deepEqual(opaqueKeywords(r.ir).filter(k => /^\/body\/[1-5]\/body\/0\/value(\/|$)/.test(k.path)), []);
  const { trip, runs } = both(source);
  for (const text of ["return (o?.f)();", "return o?.f();", "return (o?.b).f();", "return o?.b.f();", "return (o?.xs)[0];"])
    assert.ok(trip.code.includes(text), text + "\n" + trip.code);
  const tagged = tag => ({ tag, f() { return this.tag; } });
  same(runs, run => [run.callGroup(tagged("t")), run.callChain(tagged("t")), run.methodOnGroup({ b: tagged("b") }),
    run.methodInChain({ b: tagged("b") }), run.indexGroup({ xs: [5] }), run.callChain(null), run.methodInChain(undefined)],
  ["t", "t", "b", "b", 5, undefined, undefined]);
  for (const f of ["callGroup", "methodOnGroup", "indexGroup"]) {
    same(runs, run => run[f](null), TypeError);
    same(runs, run => run[f](undefined), TypeError);
  }
});

test("regression: a method or index after ?. stays inside the chain instead of becoming an invoke or index on its value", () => {
  // Before LIRA-118 these were an invoke or index on an opaque receiver,
  // printed as (a?.[0]).toUpperCase(), which throws instead of short-circuiting.
  const source = "export function firstUpper(a: string[] | null): string | undefined {\n  return a?.[0].toUpperCase()\n}\n" +
    "interface Box {\n  get(): string\n}\n" +
    "export function getUpper(b: Box | null): string | undefined {\n  return b?.get().toUpperCase()\n}\n" +
    "export function inner(a: string[][] | null): string | undefined {\n  return a?.[0][1]\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  for (const [i, segments] of [[0, ["element", "property", "call"]], [2, ["property", "call", "property", "call"]], [3, ["element", "element"]]]) {
    const value = r.ir.body[i].body[0].value;
    assert.deepEqual([value.kind, value.segments.map(s => s.segment)], ["ts.chain", segments]);
  }
  assert.deepEqual(opaqueKeywords(r.ir), []);
  const trip = exact(source);
  const runs = [load(source), load(trip.code)];
  same(runs, run => [run.firstUpper(null), run.firstUpper(["ab"]), run.getUpper(null), run.getUpper({ get: () => "x" }), run.inner(null), run.inner([["p", "q"]])],
    [undefined, "AB", undefined, "X", undefined, "q"]);
});

test("typeof keeps precedence, reads undeclared names without throwing, keeps the TDZ and binds shadowing names", () => {
  const source = "const label = \"outer\"\n" +
    "export function kind(v: unknown): string {\n  return typeof v\n}\n" +
    "export function missing(): string {\n  return typeof notDeclaredAnywhere\n}\n" +
    "export function early(): string {\n  const t = typeof later\n  let later = 1\n  return t + later\n}\n" +
    "export function pick(label: unknown, kind: string = typeof label): string {\n  return kind\n}\n" +
    "export function outer(): string {\n  return typeof label\n}\n" +
    "export function grouped(v: number): string {\n  return typeof (v + \"!\")\n}\n" +
    "export function joined(v: unknown): string {\n  return typeof v + \"!\"\n}\n" +
    "export function typo(v: unknown): boolean {\n  return typeof v === \"strnig\"\n}\n";
  const r = read(source);
  // The compiler's own diagnostics (the undeclared name, the impossible
  // comparison and whatever it reports on the early read) survive the reprint.
  const codes = r.diagnostics.map(d => [d.code, d.text]);
  assert.ok(codes.some(([c, t]) => c === 2304 && t === "notDeclaredAnywhere"), JSON.stringify(codes));
  assert.ok(codes.some(([c, t]) => c === 2367 && t === "typeof v === \"strnig\""), JSON.stringify(codes));
  const value = (i, s = 0) => r.ir.body[i].body[s].value;
  assert.deepEqual(value(1), { kind: "ts.typeof", expr: { kind: "ref", name: "v" } });
  assert.deepEqual(value(6), { kind: "ts.typeof", expr: { kind: "binary", op: "+", left: { kind: "ref", name: "v" }, right: { kind: "literal", type: "string", value: "!" } } });
  assert.deepEqual([value(7).kind, value(7).op, value(7).left.kind], ["binary", "+", "ts.typeof"]);
  assert.equal(slice(source, r.spans["/body/6/body/0/value"]), "typeof (v + \"!\")");
  // Genuine links only: an undeclared name stays unresolved, the TDZ read
  // binds to the later let, a parameter default binds to the parameter that
  // shadows the module constant, and the module function reads the constant.
  const link = p => r.links.find(l => l.at === p)?.binding;
  assert.deepEqual([link("/body/2/body/0/value/expr"), link("/body/3/body/0/init/expr"), link("/body/4/params/1/default/expr"), link("/body/5/body/0/value/expr")],
    ["unresolved", "/body/3/body/1", "/body/4/params/0", "/body/0"]);
  const { trip, runs } = both(source);
  assert.ok(trip.code.includes("return typeof (v + \"!\");") && trip.code.includes("return (typeof v + \"!\");"), trip.code);
  same(runs, run => [run.kind(1), run.kind(null), run.kind(undefined), run.kind(() => 1), run.missing(), run.pick(1), run.pick("x"), run.outer(), run.grouped(1), run.joined(1), run.typo("x")],
    ["number", "object", "undefined", "function", "undefined", "number", "string", "string", "string", "number!", false]);
  same(runs, run => run.early(), ReferenceError);
  // Return positions print bare, so these reprint the same native syntax.
  exact("export function kind(v: unknown): string {\n  return typeof v\n}\nexport function missing(): string {\n  return typeof notDeclaredAnywhere\n}\n" +
    "export function grouped(v: number): string {\n  return typeof (v + \"!\")\n}\n");
});

test("instanceof keeps precedence, a custom Symbol.hasInstance, shadowing constructors and its diagnostics", () => {
  const source = "export class Even {\n  static [Symbol.hasInstance](v: unknown): boolean {\n    return typeof v === \"number\" && v % 2 === 0\n  }\n}\n" +
    "export function isEven(v: unknown): boolean {\n  return v instanceof Even\n}\n" +
    "export function notEven(v: unknown): boolean {\n  return !(v instanceof Even)\n}\n" +
    "export function shadow(Map: typeof Even, v: unknown): boolean {\n  return v instanceof Map\n}\n" +
    "export function both(a: unknown, b: unknown): boolean {\n  return a instanceof Even && typeof b instanceof Object\n}\n" +
    "export function primitive(v: string): boolean {\n  return v instanceof Even\n}\n" +
    "export function step(xs: unknown[]): number {\n  let n = 0\n  for (let i = 0; xs[i] instanceof Even; i++) {\n    n += 1\n  }\n  return n\n}\n";
  const r = read(source);
  // A primitive left operand is the compiler's TS2358, kept in the reprint.
  assert.deepEqual(r.diagnostics.map(d => [d.code, d.text]).sort(), [[2358, "typeof b"], [2358, "v"]]);
  const value = i => r.ir.body[i].body[0].value;
  assert.deepEqual(value(1), { kind: "ts.instanceof", left: { kind: "ref", name: "v" }, right: { kind: "ref", name: "Even" } });
  assert.deepEqual([value(2).kind, value(2).op, value(2).expr.kind], ["unary", "not", "ts.instanceof"]);
  assert.deepEqual([value(4).op, value(4).left.kind, value(4).right.kind, value(4).right.left.kind], ["and", "ts.instanceof", "ts.instanceof", "ts.typeof"]);
  assert.equal(r.ir.body[6].body[1].op, "ts.for");
  assert.equal(r.ir.body[6].body[1].condition.kind, "ts.instanceof");
  // The constructor binds to the class (or "opaque" if the class keeps its
  // text), the shadowing parameter to itself; nothing is resolved by name.
  const link = p => r.links.find(l => l.at === p)?.binding;
  assert.deepEqual([link("/body/1/body/0/value/right"), link("/body/3/body/0/value/right")],
    [r.ir.body[0].op === "opaque" ? "opaque" : "/body/0", "/body/3/params/0"]);
  const { trip, runs } = both(source);
  // A for clause prints instanceof bare, so the loop reads back modeled.
  assert.ok(trip.code.includes("for (let i = 0; xs[i] instanceof Even; i++) {"), trip.code);
  same(runs, run => [run.isEven(4), run.isEven(3), run.isEven("4"), run.notEven(3), run.shadow(run.Even, 2), run.shadow(run.Even, {}),
    run.both(2, 1), run.both(3, 1), run.primitive("2"), run.step([2, 4, 5, 6])], [true, false, false, true, true, false, false, false, false, 2]);
  // `!v instanceof Even` is `(!v) instanceof Even`: TS2358 on `!v`, and false
  // at runtime for every v. The writer prints `(!(v) instanceof Even)`, the same
  // tree and value; only the diagnostic excerpt changes (`!(v)`), a documented
  // normalization of `!` that predates LIRA-119, so the strict round trip
  // reports it instead of hiding it.
  const negated = "export class Even {\n  static [Symbol.hasInstance](v: unknown): boolean {\n    return v === 2\n  }\n}\n" +
    "export function negated(v: unknown): boolean {\n  return !v instanceof Even\n}\n";
  const n = read(negated);
  assert.deepEqual(n.diagnostics.map(d => [d.code, d.text]), [[2358, "!v"]]);
  const neg = n.ir.body[1].body[0].value;
  assert.deepEqual([neg.kind, neg.left.kind, neg.left.op, neg.right], ["ts.instanceof", "unary", "not", { kind: "ref", name: "Even" }]);
  const printed = emit(n.ir).code;
  assert.ok(printed.includes("return (!(v) instanceof Even);"), printed);
  assert.deepEqual(read(printed).ir.body, n.ir.body);
  assert.deepEqual(roundTrip(negated).errors.map(e => e.code), ["diagnostics-changed"]);
  same([load(negated), load(printed)], run => [run.negated(2), run.negated(0), run.negated(null)], [false, false, false]);
});

test("facts, descriptions and links follow the native evaluation order and never resolve member targets", () => {
  const source = "export function f(o: { a: number[] } | null, i: number): number | undefined {\n  return o?.a[i]\n}\n" +
    "function pick(log: string[], label: string): string {\n  log.push(label)\n  return label\n}\n" +
    "export class G {\n  hello(x: string): string {\n    return x\n  }\n}\n" +
    "export function greet(log: string[], g: G | null): string | undefined {\n  return g?.hello(pick(log, \"arg\"))\n}\n" +
    "export function test(v: unknown): boolean {\n  return typeof v === \"string\" || v instanceof G\n}\n" +
    "export function write(log: string[], rows: { x: number }[]): void {\n  rows[0].x = log.length\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const base = "/body/0/body/0/value";
  assert.deepEqual(Object.fromEntries(["", "/base", "/segments/0", "/segments/1", "/segments/1/index"].map(p => [p, slice(source, r.spans[base + p])])),
    { "": "o?.a[i]", "/base": "o", "/segments/0": "o?.a", "/segments/1": "o?.a[i]", "/segments/1/index": "i" });
  assert.deepEqual(r.links.filter(l => l.at.startsWith(base)).map(l => [l.name, l.binding]), [["o", "/body/0/params/0"], ["i", "/body/0/params/1"]]);
  const events = operations(r.ir);
  const within = prefix => events.filter(e => e.at.startsWith(prefix)).map(e => [e.action, e.name, e.at.slice(prefix.length), e.conditional ?? false]);
  // The index after ?. is skipped with the rest of the chain, so its read is conditional too.
  assert.deepEqual(within(base), [["read", "o", "/base", false], ["read", "o?.a", "/segments/0", true], ["read", "i", "/segments/1/index", true],
    ["read", "o?.a[i]", "/segments/1", true]]);
  const greet = "/body/3/body/0/value";
  assert.deepEqual(within(greet).filter(([, , p]) => /^\/(base|segments\/\d+)$/.test(p)),
    [["read", "g", "/base", false], ["read", "g?.hello", "/segments/0", true], ["call", "g?.hello(pick(log, \"arg\"))", "/segments/1", true]]);
  // The argument of the skippable call runs conditionally and is not claimed as forwarded.
  assert.ok(!events.some(e => e.action === "forward" && e.at === greet + "/segments/1/args/0"));
  assert.ok(events.filter(e => e.at.startsWith(greet + "/segments/1/args/0")).every(e => e.conditional === true));
  assert.ok(events.some(e => e.at.startsWith(greet + "/segments/1/args/0") && e.action === "call" && e.name === "pick"));
  assert.deepEqual(within("/body/4/body/0/value").filter(([a]) => a === "typeof" || a === "instanceof").map(([a, n]) => [a, n]),
    [["typeof", "v"], ["instanceof", "(v instanceof G)"]]);
  // As an assignment target the last segment is the write.
  assert.deepEqual(within("/body/5/body/0").map(([a, n]) => [a, n]), [["read", "rows"], ["read", "rows[0]"], ["read", "log.length"], ["write", "rows[0].x"]]);
  const description = describe(r.ir, r.links);
  for (const text of ["o?.a[i]", "g?.hello(pick(log, \"arg\"))", "typeof v", "(v instanceof G)", "rows[0].x"])
    assert.ok(description.includes(text), text + " in " + description);
  stable(source);
});

test("Lira and Python refuse each native kind at its path and span; version 2 is required, exact and checked", () => {
  const source = "export function f(o: { a: number } | null, v: unknown): boolean {\n  return o?.a === 1 && typeof v === \"string\" && !(o instanceof Map)\n}\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "json"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts", "json"]);
  for (const target of ["lira", "py"]) {
    const mine = r.issues.filter(i => i.target === target && i.blocking && NATIVE.includes(i.keyword));
    assert.deepEqual(mine.map(i => [i.keyword, i.path, slice(source, i)]), [["ts.chain", "/body/0/body/0/value/left/left/left", "o?.a"],
      ["ts.typeof", "/body/0/body/0/value/left/right/left", "typeof v"], ["ts.instanceof", "/body/0/body/0/value/right/expr", "o instanceof Map"]], target);
    assert.ok(mine.every(i => i.code === "unsupported-output" && /LIRA-11[89]/.test(i.message)), JSON.stringify(mine));
  }
  // Exact JSON: version 2, the same IR back, and the checked TypeScript print.
  const ir = read(source).ir;
  const saved = JSON.parse(serializeIR(ir).code);
  assert.deepEqual(saved, { version: 2, ir });
  assert.equal(JSON.parse(r.files[1].code).version, 2);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir })).errors[0].code, "unsupported-ir-version");
  assert.deepEqual(importJSON(JSON.stringify(saved)).ir, ir);
  // Malformed or misplaced variants are refused, never printed as another program.
  const chain = () => structuredClone(ir.body[0].body[0].value.left.left.left);
  const variants = {
    "no segments": c => { c.segments = []; return c; },
    "optional left out": c => { delete c.segments[0].optional; return c; },
    "optional not a boolean": c => { c.segments[0].optional = "yes"; return c; },
    "unknown segment": c => { c.segments[0].segment = "member"; return c; },
    "extra segment key": c => { c.segments[0].extra = 1; return c; },
    "literal base": c => { c.base = { kind: "literal", type: "number", value: 1 }; return c; },
    "invalid name": c => { c.segments[0].name = "a-b"; return c; },
    "group of a plain chain": c => ({ kind: "ts.chain", base: { ...c, segments: [{ ...c.segments[0], optional: false }] }, segments: [{ segment: "property", name: "toFixed", optional: false }] }),
    "index on an optional chain": c => ({ kind: "index", target: c, index: { kind: "literal", type: "number", value: 0 } }),
    "typeof without operand": () => ({ kind: "ts.typeof" }),
    "instanceof without right": () => ({ kind: "ts.instanceof", left: { kind: "ref", name: "v" } }),
  };
  for (const [name, change] of Object.entries(variants)) {
    const copy = structuredClone(ir);
    copy.body[0].body[0].value.left.left.left = change(chain());
    const result = importJSON(JSON.stringify({ version: 2, ir: copy }));
    assert.equal(result.ir, null, name);
    assert.ok(result.errors.length, name);
  }
  // A saved document from before LIRA-118 keeps o?.a as opaque text; the
  // reader now models it, so that document is refused as modelable text (D059).
  const old = structuredClone(ir);
  old.body[0].body[0].value.left.left.left = { kind: "opaque", language: "ts", syntax: "PropertyAccessExpression.QuestionDotToken", text: "o?.a" };
  assert.equal(importJSON(JSON.stringify({ version: 2, ir: old })).ir, null);
  // A version 1 reader also refuses typeof and instanceof alone.
  const typed = read("export function g(v: unknown): string {\n  return typeof v\n}\n").ir;
  assert.equal(importJSON(JSON.stringify({ version: 1, ir: typed })).errors[0].code, "unsupported-ir-version");
});

test("ordinary members, calls, invokes and indices keep their shared, portable form", () => {
  const source = "export function f(xs: number[], grid: number[][], i: number, s: string): number {\n" +
    "  const a = xs[i]\n  const b = grid[i][i]\n  const c = s.trim().toLowerCase()\n  const d = Math.max(a, b)\n  return d + c.length\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const body = r.ir.body[0].body;
  assert.deepEqual(body.slice(0, 4).map(n => n.init.kind), ["index", "index", "invoke", "call"]);
  assert.deepEqual([body[1].init.target.kind, body[4].value.right.kind], ["index", "member"]);
  assert.deepEqual(keywordsOf(r.ir).filter(k => NATIVE.includes(k.keyword)), []);
  assert.ok(!JSON.stringify(r.ir).includes("\"ts.chain\""));
  // LIRA-122: generic calls and non-null assertions are native chain segments.
  const keptSource = "function id<T>(x: T): T {\n  return x\n}\nexport function g(a: number[] | null): number {\n  return id<number[]>(a!)[0] + a!.length\n}\n";
  const kept = read(keptSource);
  assert.deepEqual(opaqueKeywords(kept.ir).filter(k => k.path.startsWith("/body/1/body/0/value")).map(k => [k.keyword, k.path]), []);
  const val = kept.ir.body[1].body[0].value;
  assert.equal(val.left.kind, "ts.chain");
  assert.equal(val.right.kind, "ts.chain");
  assert.deepEqual(val.right.segments.map(s=>s.segment), ["non-null", "property"]);
  assert.equal(slice(keptSource, kept.spans["/body/1/body/0/value/left"]), "id<number[]>(a!)[0]");
  assert.equal(slice(keptSource, kept.spans["/body/1/body/0/value/right"]), "a!.length");
  const trip = stable(keptSource);
  for (const code of [keptSource, trip.code]) { const {g} = load(code); assert.equal(g([7, 2]), 9); assert.throws(() => g(null), TypeError); }
  for (const target of ["py", "lira"]) assert.equal(emit(kept.ir, target).code, null);
  assert.equal(emit(read("export function h(o: { a: number } | null): number | undefined {\n  return o?.a\n}\n").ir, "py").code, null);
});

// Opt-in: LIRA_FROZEN_CACHE names the cache written by
// `node tools/ts_project_gate.mjs fetch test/frozen/typescript-slices.json --cache <dir>`.
// The pinned files are verified by blob hash, size and SHA-256 and only read.
const FROZEN = process.env.LIRA_FROZEN_CACHE;
const ROOTS = [
  ["immer-common", "src/utils/common.ts", "/body/3/body/1/value/left/left/right/expr/expr", 609, 639, "ts.chain", "value.constructor?.[DRAFTABLE]"],
  ["immer-common", "src/utils/common.ts", "/body/7/body/1/value", 1404, 1428, "ts.chain", "value[DRAFT_STATE].base_"],
  ["vscode-arrays", "src/vs/base/common/arrays.ts", "/body/24/body/0/args/2", 11037, 11061, "ts.chain", "array.splice(from, 1)[0]"],
  ["vscode-arrays", "src/vs/base/common/arrays.ts", "/body/64/body/1/value", 26453, 26485, "ts.chain", "results.find(r => r.ok)?.element"],
  ["ky-merge", null, null, 136, 148, "ts.typeof", null],
  ["immer-common", null, null, 829, 841, "ts.typeof", null],
  ["vscode-arrays", null, null, 12847, 12856, "ts.typeof", null],
  ["vscode-arrays", null, null, 12887, 12896, "ts.typeof", null],
  ["vscode-arrays", null, null, 14814, 14826, "ts.typeof", null],
  ["ky-merge", null, null, 671, 708, "ts.instanceof", null],
  ["immer-common", null, null, 3257, 3278, "ts.instanceof", null],
  ["immer-common", null, null, 3359, 3380, "ts.instanceof", null],
];
test("frozen: the pinned access and type-test roots are modeled with exact spans and every file round-trips strictly", {
  skip: FROZEN ? false : "set LIRA_FROZEN_CACHE to a verified frozen cache to check the real roots",
}, t => {
  const manifest = checkManifest(JSON.parse(readFileSync(new URL("../frozen/typescript-slices.json", import.meta.url), "utf8")));
  const units = new Map();
  for (const s of manifest.slices) {
    const readBytes = file => readFileSync(path.join(FROZEN, s.id, s.commit, ...file.split("/")));
    const loaded = loadSlice(s, readBytes);
    assert.deepEqual(loaded.refused, [], s.id);
    // The gate's own strict measurement of the whole slice.
    const report = measureSlice(s, readBytes);
    for (const f of report.files) assert.deepEqual([f.file, f.roundTrip], [f.file, "equal"], `${s.id}: ${JSON.stringify(f.errors)}`);
    t.diagnostic(`${s.id}: ${JSON.stringify({ files: report.files.map(f => [f.file, f.status, f.roundTrip, f.nativeAst]),
      diagnostics: [report.diagnostics.raw.status, report.diagnostics.canonical.status], graph: report.graphRoundTrip.status,
      native: report.nativeEvidence.status === "measured" ? report.nativeEvidence.counts : report.nativeEvidence.status })}`);
    assert.equal(report.diagnostics.canonical.status, "equal", s.id);
    assert.equal(report.graphRoundTrip.status, "equal", s.id);
    assert.equal(report.nativeEvidence.status, "measured", s.id);
    for (const [file, text] of Object.entries(loaded.files)) {
      const unit = importTypeScript(text);
      assert.ok(unit.ir, `${s.id} ${file}`);
      units.set(s.id + " " + file, { slice: s.id, file, text, unit });
    }
  }
  assert.equal(units.size, 6);
  // LIRA-120. Count each recovered statement once, even when it exposes
  // smaller opaque children. Frozen sources are parsed and never executed.
  const ky = units.get("ky-merge source/utils/merge.ts");
  const immer = units.get("immer-common src/utils/common.ts");
  const roots = [
    [ky, "/body/4/init/body/3", "const", 787, 978, 798, 810, 799, 802, 804, 809],
    [ky, "/body/7/init/body/3/body/0/else/0/then/0", "let", 2061, 2271, 2070, 2082, 2071, 2074, 2076, 2081],
    [immer, "/body/20/body/3/then/0", "callback", 5655, 5721, 5684, 5696, 5685, 5688, 5690, 5695],
  ];
  for (const [{ unit, text }, root, mode, start, end, a, b, k, l, v, w] of roots) {
    const node = at(unit.ir, root);
    const range = (p, x, y) => assert.deepEqual(unit.spans[p], { start: x, end: y }, p);
    range(root, start, end);
    const callback = mode === "callback";
    assert.equal(node.op, callback ? "ts.expression" : "ts.for_of");
    if (callback) {
      assert.equal(node.value.kind, "invoke");
      assert.equal(node.value.name, "forEach");
      assert.equal(node.value.args[0].params[0].kind, "ts.binding_parameter");
    } else assert.equal(node.mode, mode);
    const pattern = root + (callback ? "/value/args/0/params/0" : "") + "/pattern";
    range(pattern, a, b);
    assert.equal(at(unit.ir, pattern).kind, "ts.array_pattern");
    for (const [i, name, x, y] of [[0, "key", k, l], [1, "value", v, w]]) {
      const element = pattern + "/elements/" + i;
      range(element, x, y);
      const leaf = element + "/target";
      range(leaf, x, y);
      assert.deepEqual(at(unit.ir, leaf), { kind: "ts.binding_name", name });
      assert.equal(text.slice(x, y), name);
      const uses = unit.links.filter(link => link.binding === leaf);
      if (name === "value") assert.ok(uses.length, leaf);
      if (mode === "let" && name === "value") assert.ok(uses.some(link => at(unit.ir, link.at).op === "assign"));
    }
    const inside = opaqueKeywords(unit.ir).filter(o => o.path.startsWith(root + "/"))
      .map(o => [o.path, o.keyword, unit.spans[o.path]]);
    t.diagnostic("Recovered " + root + " with opaque descendants " + JSON.stringify(inside));
  }
  for (const { unit, file } of units.values()) {
    const statements = Object.entries(unit.spans).filter(([p]) =>
      ["ts.for_of", "ts.expression"].includes(at(unit.ir, p)?.op));
    const exposed = opaqueKeywords(unit.ir).filter(o => statements.some(([p]) => o.path.startsWith(p + "/")))
      .map(o => [o.path, o.keyword, unit.spans[o.path]]);
    t.diagnostic(file + " native statements and exposed opacity " + JSON.stringify({ statements, exposed }));
  }
  const recovered = [];
  for (const [id, file, p, start, end, kind, text] of ROOTS) {
    const candidates = [...units.values()].filter(u => u.slice === id && (!file || u.file === file));
    const hits = candidates.flatMap(u => Object.entries(u.unit.spans)
      .filter(([q, span]) => (!p || q === p) && span.start === start && span.end === end && at(u.unit.ir, q)?.kind === kind)
      .map(([q]) => ({ u, q })));
    assert.equal(hits.length, 1, `${id} [${start}, ${end}) ${kind}: ${hits.length} matches`);
    const [{ u, q }] = hits;
    if (text) assert.equal(u.text.slice(start, end), text);
    const inside = opaqueKeywords(u.unit.ir).filter(k => k.path.startsWith(q + "/"));
    recovered.push({ slice: id, file: u.file, path: q, kind, text: u.text.slice(start, end), opaqueInside: inside.map(k => k.keyword) });
  }
  t.diagnostic(`recovered ${recovered.length} of ${ROOTS.length} roots: ${JSON.stringify(recovered)}`);
  // Remaining opaque expressions of the families these kinds cover, per file (new or left opacity).
  const families = /QuestionDot|TypeOf|InstanceOf|^ts\.syntax\.(PropertyAccess|ElementAccess|Call)Expression$/;
  for (const u of units.values()) {
    const left = opaqueKeywords(u.unit.ir).filter(k => families.test(k.keyword)).map(k => [k.keyword, k.path, slice(u.text, u.unit.spans[k.path] ?? { start: 0, end: 0 })]);
    t.diagnostic(`${u.slice} ${u.file}: ${left.length} opaque access/type-test expressions ${JSON.stringify(left)}`);
  }
});
