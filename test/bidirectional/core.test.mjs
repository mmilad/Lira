import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const executeControl = code => runInNewContext(ts.transpile(code, { target: ts.ScriptTarget.ES2022 }));
import { reviewSource } from "../../tools/lira_keyword_dsl.mjs";
import { importTypeScript, roundTrip, emit, semanticView } from "../../tools/bidirectional/index.mjs";

const typed = "function sum(x: number, y: number): number { return x + y }";

test("both frontends agree on typed addition and the IR edit controls execution", () => {
  const input = roundTrip(typed);
  assert.ok(input.ok);
  const ir = JSON.parse(JSON.stringify(input.before.ir));
  const dsl = reviewSource("module input\ndefine function sum(x: number, y: number) -> number\n  return x + y");
  assert.ok(dsl.legal);
  assert.deepEqual(ir.body, JSON.parse(JSON.stringify(dsl.ir.body, (k, v) => k === "id" ? undefined : v)));
  assert.equal(executeControl(input.code + "\nsum(8,3)"), 11);
  ir.body[0].body[0].value.op = "-";
  const changed = emit(ir);
  assert.equal(executeControl(changed.code + "\nsum(8,3)"), 5);
  assert.notDeepEqual(semanticView(input.before), semanticView(importTypeScript(changed.code)));
});

test("inference and explicit void survive independently", () => {
  const omitted = roundTrip(typed.replace("): number", ")"));
  assert.ok(omitted.ok);
  assert.doesNotMatch(omitted.code, /void/);
  assert.match(roundTrip("function f():void {}").code, /: void/);
  assert.deepEqual(omitted.before.links.map(l => l.binding), ["/body/0/params/0", "/body/0/params/1"]);
});

test("syntax, unhandled constructs and unexpected IR fields cannot produce output", () => {
  for (const source of ["function (", typed + "\nwhile (true) {}", "// @ts-ignore\n" + typed]) {
    const r = roundTrip(source);
    assert.equal(r.code, null);
    assert.equal(r.before.source, source);
    assert.ok(r.errors.length);
  }
  const { ir } = importTypeScript(typed);
  ir.body[0].generator = true;
  assert.equal(emit(ir).code, null);
});

test("classes, interface signatures, constructor writes, indexing and local rebinding", () => {
  const r = roundTrip(`
    interface Reader { read(): string }
    class A {
      name: string;
      constructor(name: string) { this.name = name }
      read(): string { return this.name }
    }
    function first(xs: number[]) { let x = xs[0]; x = x + 1; return x }
  `);
  assert.ok(r.ok);
  assert.deepEqual(r.before.diagnostics, []);
  const [signature, a, first] = r.before.ir.body;
  assert.equal(signature.members[0].body, null);
  assert.equal(a.members[1].kind, "constructor");
  assert.equal(a.members[1].body[0].op, "set");
  assert.equal(first.body[0].init.kind, "index");
  assert.equal(first.body[1].op, "assign");
  assert.equal(r.before.links.at(-1).binding, "/body/2/body/0");
});

test("no accidental builtin dispatch or program bootstrap", () => {
  const r = roundTrip(`
    function print(n: number) { return n }
    function append(a: number, b: number, c: number) { return a + b + c }
    export function main() { print(1); return append(1,2,3) }
  `, "main");
  assert.ok(r.ok);
  assert.match(r.code, /append\(1, 2, 3\)/);
  assert.doesNotMatch(r.code, /console\.log|\.push|main\(\);/);
  assert.equal(r.before.ir.module.sourceKind, "module");
});

test("accessor pair and arrow receiver keep separate identity and execute", () => {
  const r = roundTrip(`class Box {
    raw = 1
    get value(): number { return this.raw }
    set value(v: number) { this.raw = v }
    reader() { return () => this.value }
  }`);
  assert.ok(r.ok);
  assert.deepEqual(r.before.diagnostics, []);
  assert.deepEqual(r.before.ir.body[0].members.map(m => m.kind), ["property", "getter", "setter", "method"]);
  assert.deepEqual(r.before.links.filter(l => l.capture).map(l => l.binding), ["/body/0/members/3"]);
  assert.equal(executeControl(r.code + "\nconst b = new Box(); const get = b.reader(); b.value = 9; get()"), 9);
  for (const body of ["get x(a: number) { return a }", "set x() {}"]) {
    assert.equal(roundTrip("class C {" + body + "}").code, null);
  }
});

test("inner binding, outer capture, and repeated member names resolve by scope", () => {
  const r = roundTrip("const f = (x: number) => (x: number) => x");
  assert.ok(r.ok);
  assert.equal(r.before.links[0].binding, "/body/0/init/expression/params/0");
  assert.equal(r.before.links[0].capture, false);
  const c = roundTrip("const f = (x: number) => (y: number) => x + y");
  assert.equal(executeControl(c.code + "\nf(3)(4)"), 7);
  const pair = roundTrip("class A { get() { return this } } class B { get() { return this } }");
  assert.deepEqual(pair.before.links.map(l => l.binding), ["/body/0/members/0", "/body/1/members/0"]);
});

test("formatting is incidental, unlike receiver, order, accessor and binding", () => {
  const view = code => semanticView(importTypeScript(code));
  assert.deepEqual(view(typed), view("/* comment */\nfunction sum(x:number,y:number):number{return (x+y);}"));
  for (const [a,b] of [
    ["function f() { a(); b() }", "function f() { b(); a() }"],
    ["function f() { return a.x }", "function f() { return b.x }"],
    ["class A { get m() { return 1 } }", "class A { m() { return 1 } }"],
    ["const f = (x:number) => (y:number) => x", "const f = (x:number) => (y:number) => y"],
  ]) assert.notDeepEqual(view(a), view(b));
});

test("nested unsupported syntax blocks the whole unit", () => {
  for (const code of [
    "function f(u: User) { return u?.name }", "function f() { throw 42 }",
    "function f() { return [1, ...xs] }", "function f() { return a ?? b }",
    "function f() { return x as number }", "function f() { doSomething<string>() }",
    "function f() { const x = 1; return x++ }",
  ]) assert.equal(roundTrip(typed + "\n" + code).code, null, code);
});

test("raw backends cannot ignore arguments, unknown operations or unsupported imports", async () => {
  const { emitTypeScript, emitPython } = await import("../../tools/emitters.mjs");
  const invalidCall = reviewSource("module m\ndefine function f(items: list[number], x: number, y: number)\n  call append(items, x, y)").ir;
  const namespace = reviewSource('module m\nimport all from "./models" as M').ir;
  for (const backend of [emitTypeScript, emitPython]) {
    assert.throws(() => backend(invalidCall), /append requires/);
    assert.throws(() => backend({ module: {name: "m"}, body: [{op:"unknown"}] }), /Unsupported/);
  }
  assert.throws(() => emitPython(namespace), /namespace/);
  assert.throws(() => emitPython(importTypeScript(typed).ir), /checked emission/);
});
