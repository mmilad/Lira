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
