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
