// Dedicated shared evidence fixture: preserve immutable historical for-loops
// receipt bytes. Do not import its executing test module or repeat its tests.
import test from "node:test";
import assert from "node:assert/strict";
import { convert, compile, roundTrip, typescript } from "@mmilad/lira/typescript";
import { createLira } from "@mmilad/lira/plugin";
import { importJSON, serializeIR } from "../../tools/bidirectional/index.mts";
import { operations } from "../../tools/bidirectional/inspect.mts";
import { compileUnit, fingerprint } from "../../tools/bidirectional/compiler.mjs";
import { triviaAstShape } from "../../tools/bidirectional/ts-trivia-preserve.mts";

const ts = (await import("typescript")).default;
// Same authored execution mode as the historical load helper, without
// importing that module (which would register and re-run its eleven tests).
function load(code) {
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("exports", js)(exports);
  return exports;
}

// LIRA-30 / STMT-02: one discriminating shared native iterator control.
// Custom iterator supplied by the authored harness, not new source grammar.
test("plain const for-of binds its own value and break or continue preserve exact iterator completion", () => {
  const source = "export function walk(xs: Iterable<number>, visit: (value: number) => void): void {\n" +
    "  for (const x of xs) {\n" +
    "    if (x < 0) { continue; }\n" +
    "    if (x === 0) { break; }\n" +
    "    visit(x);\n" +
    "  }\n}\n";
  const strict = { sourceTrivia: "preserve" };
  const trip = roundTrip(source, undefined, strict);
  assert.ok(trip.ok, JSON.stringify(trip.errors));
  const { before, after } = trip;
  const p = "/body/0", q = p + "/body/0", c = q + "/body/0", b = q + "/body/1", v = q + "/body/2";
  assert.deepEqual(before.ir.body[0].body[0], {
    op: "for", name: "x", iterable: { kind: "ref", name: "xs" }, body: [
      { op: "if", condition: { kind: "ts.grouped_binary", operator: "<", left: { kind: "ref", name: "x" }, right: { kind: "literal", type: "number", value: 0 }, text: "x < 0" }, then: [{ op: "continue" }], else: null },
      { op: "if", condition: { kind: "ts.grouped_binary", operator: "===", left: { kind: "ref", name: "x" }, right: { kind: "literal", type: "number", value: 0 }, text: "x === 0" }, then: [{ op: "break" }], else: null },
      { op: "call", callee: { kind: "ref", name: "visit" }, args: [{ kind: "ref", name: "x" }] },
    ],
  });
  assert.deepEqual(before.ir, after.ir);
  assert.deepEqual(before.links, after.links);
  assert.deepEqual(before.links, [
    { at: q + "/iterable", name: "xs", binding: p + "/params/0", capture: false },
    { at: c + "/condition/left", name: "x", binding: q, capture: false },
    { at: b + "/condition/left", name: "x", binding: q, capture: false },
    { at: v + "/callee", name: "visit", binding: p + "/params/1", capture: false },
    { at: v + "/args/0", name: "x", binding: q, capture: false },
  ]);
  assert.deepEqual(before.diagnostics, []);
  assert.deepEqual(fingerprint(before.diagnostics), fingerprint(after.diagnostics));
  const raw = s => triviaAstShape(compileUnit(s).file);
  assert.deepEqual(raw(source), raw(trip.code));
  // Expected schematic events, exact paths, no fabricated iteration counts.
  const expected = [
    { action: "function", name: "walk", at: p, scope: "" },
    { action: "read", name: "xs", at: q + "/iterable", scope: p },
    { action: "for", name: "x", at: q, scope: p },
    { action: "read", name: "x", at: c + "/condition/left", scope: p },
    { action: "branch", name: "x < 0", at: c, scope: p },
    { action: "continue", name: "", at: c + "/then/0", scope: p },
    { action: "read", name: "x", at: b + "/condition/left", scope: p },
    { action: "branch", name: "x === 0", at: b, scope: p },
    { action: "break", name: "", at: b + "/then/0", scope: p },
    { action: "read", name: "visit", at: v + "/callee", scope: p },
    { action: "read", name: "x", at: v + "/args/0", scope: p },
    { action: "call", name: "visit", at: v, scope: p },
  ];
  assert.deepEqual(operations(before.ir), expected);
  assert.deepEqual(operations(after.ir), expected);
  const request = { from: "ts", source, ...strict }, opts = { target: ["ts", "json"], sourceMap: true };
  const dual = convert(request, opts);
  assert.ok(dual.ok, JSON.stringify(dual.issues));
  assert.deepEqual(dual, createLira({ plugins: [typescript] }).convert(request, opts));
  assert.deepEqual(dual.files.map(file => file.target), ["ts", "json"]);
  assert.deepEqual(importJSON(dual.files[1].code).ir, before.ir);
  const checked = serializeIR(before.ir);
  assert.ok(checked.code, JSON.stringify(checked.errors));
  assert.deepEqual(importJSON(checked.code).ir, before.ir);
  const free = compile(before.ir, { target: "ts", sourceMap: true });
  assert.ok(free.ok, JSON.stringify(free.issues));
  assert.deepEqual(raw(free.files[0].code), raw(source));
  assert.equal(dual.files[0].code, trip.code);
  assert.equal(free.files[0].code, trip.code);
  // Whole-loop and represented child/reference/control ranges are exact.
  // The compiler binder is independently identified; the scalar name map
  // is a separate precision obligation, not a claim about its presence.
  function compilerNodes(code) {
    const { file, checker } = compileUnit(code), fn = file.statements[0];
    const loop = fn.body.statements[0], list = loop.initializer, declaration = list.declarations[0];
    assert.ok(ts.isForOfStatement(loop));
    assert.equal(loop.awaitModifier, undefined);
    assert.ok(ts.isVariableDeclarationList(list));
    assert.ok(list.flags & ts.NodeFlags.Const);
    assert.equal(list.declarations.length, 1);
    assert.ok(ts.isIdentifier(declaration.name));
    assert.equal(declaration.name.getText(file), "x");
    assert.equal(checker.getSymbolAtLocation(declaration.name).declarations[0], declaration);
    assert.equal(checker.getSymbolAtLocation(loop.expression).declarations[0], fn.parameters[0]);
    const [negative, zero, visit] = loop.statement.statements;
    const skip = negative.thenStatement.statements[0], stop = zero.thenStatement.statements[0];
    const refs = [negative.expression.left, zero.expression.left, visit.expression.arguments[0]];
    for (const ref of refs) {
      assert.equal(checker.getSymbolAtLocation(ref).declarations[0], declaration);
      assert.equal(checker.typeToString(checker.getTypeAtLocation(ref)), "number");
    }
    assert.equal(checker.getSymbolAtLocation(visit.expression.expression).declarations[0], fn.parameters[1]);
    function nearestLoop(n) {
      for (let ancestor = n.parent; ancestor; ancestor = ancestor.parent) {
        if (ts.isForOfStatement(ancestor) || ts.isForInStatement(ancestor) || ts.isForStatement(ancestor) || ts.isWhileStatement(ancestor) || ts.isDoStatement(ancestor)) return ancestor;
      }
    }
    assert.ok(ts.isContinueStatement(skip));
    assert.ok(ts.isBreakStatement(stop));
    assert.equal(skip.label, undefined);
    assert.equal(stop.label, undefined);
    assert.equal(nearestLoop(skip), loop);
    assert.equal(nearestLoop(stop), loop);
    assert.ok(declaration.name.getStart(file) > loop.getStart(file) && declaration.name.end < loop.expression.getStart(file));
    return Object.fromEntries([
      [p, fn], [p + "/params/0", fn.parameters[0]], [p + "/params/1", fn.parameters[1]],
      [q, loop], [q + "/iterable", loop.expression], [c, negative], [c + "/condition", negative.expression],
      [c + "/condition/left", refs[0]], [c + "/then/0", skip], [b, zero], [b + "/condition", zero.expression],
      [b + "/condition/left", refs[1]], [b + "/then/0", stop], [v, visit], [v + "/callee", visit.expression.expression],
      [v + "/args/0", refs[2]],
    ].map(([path, node]) => [path, { start: node.getStart(file), end: node.end }]));
  }
  const original = compilerNodes(source), generated = compilerNodes(trip.code);
  for (const [path, span] of Object.entries(original)) {
    assert.deepEqual(before.spans[path], span, path);
    assert.deepEqual(after.spans[path], generated[path], path);
    const entry = dual.files[0].map.find(m => m.path === path);
    assert.deepEqual(entry.source, { path, ...span }, path);
    assert.deepEqual({ start: entry.start, end: entry.end }, generated[path], path);
  }
  assert.equal(dual.files[0].map.length, Object.keys(after.spans).length);
  assert.equal(free.files[0].map.length, Object.keys(after.spans).length);
  assert.ok(dual.files[0].map.every(m => m.source?.path === m.path && m.source.start === before.spans[m.path].start && m.source.end === before.spans[m.path].end && m.start === after.spans[m.path].start && m.end === after.spans[m.path].end));
  assert.ok(free.files[0].map.every(m => !m.source && m.start === after.spans[m.path].start && m.end === after.spans[m.path].end));

  // Real custom iterable lives outside the input grammar. Runtime harness uses
  // existing ES2022/CommonJS helper; expected traces independent of the IR.
  function trace(walk, values, throwAt, closeThrows) {
    const log = [], sentinel = {}, closeSentinel = {};
    let cursor = 0;
    const iterable = {
      [Symbol.iterator]() { log.push("open"); return this; },
      next() {
        if (cursor === values.length) { log.push("done"); return { done: true }; }
        const value = values[cursor++];
        log.push("next:" + value);
        return { done: false, value };
      },
      return() {
        log.push("close");
        if (closeThrows) throw closeSentinel;
        return { done: true };
      },
    };
    let completion = "normal";
    try {
      walk(iterable, x => { log.push("visit:" + x); if (x === throwAt) throw sentinel; });
    } catch (error) {
      if (error === sentinel) completion = "sentinel";
      else { assert.equal(error, closeSentinel); completion = "close-sentinel"; }
    }
    return [completion, log];
  }
  const cases = [
    [[-1, 2, 0, 3], undefined, false, ["normal", ["open", "next:-1", "next:2", "visit:2", "next:0", "close"]]],
    [[-1, 2], undefined, false, ["normal", ["open", "next:-1", "next:2", "visit:2", "done"]]],
    [[], undefined, false, ["normal", ["open", "done"]]],
    [[2, 3], 2, false, ["sentinel", ["open", "next:2", "visit:2", "close"]]],
    [[2, 3], 2, true, ["sentinel", ["open", "next:2", "visit:2", "close"]]],
    [[0, 3], undefined, true, ["close-sentinel", ["open", "next:0", "close"]]],
  ];
  for (const walk of [load(source).walk, load(trip.code).walk]) for (const [values, throwAt, closeThrows, outcome] of cases)
    assert.deepEqual(trace(walk, values, throwAt, closeThrows), outcome);
});
