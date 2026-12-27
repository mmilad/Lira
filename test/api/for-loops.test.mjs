// LIRA-111 (D108): TypeScript-only C-style for loops. init, condition,
// update and body are kept as written, never desugared: let or const
// declarators (several, each a define node), expression steps, or nothing.
// ++ and -- keep their prefix or postfix form in the clauses. var,
// destructuring, labels and parenthesized clause values stay opaque. Lira
// and Python refuse the loop. Runtime checks run only the authored sources
// below and their reprints, transpiled by the pinned TypeScript 5.9.3.
import test from "node:test";
import assert from "node:assert/strict";
import { convert, compile, roundTrip, typescript } from "@mmilad/lira/typescript";
import { createLira } from "@mmilad/lira/plugin";
import { importJSON, importTypeScript, serializeIR } from "../../tools/bidirectional/index.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";
import { operations } from "../../tools/bidirectional/inspect.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";
import { compileUnit, fingerprint } from "../../tools/bidirectional/compiler.mjs";
import { triviaAstShape } from "../../tools/bidirectional/ts-trivia-preserve.mjs";

const ts = (await import("typescript")).default;
const slice = (source, span) => source.slice(span.start, span.end);
const read = source => {
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
function stable(source) {
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.deepEqual(read(trip.code).ir.body, read(source).ir.body);
  assert.deepEqual(read(trip.code).links, read(source).links);
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  return trip;
}
function exact(source) {
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
  return stable(source);
}
// Trusted authored code only: the source and its reprint, run side by side.
function load(code) {
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("exports", js)(exports);
  return exports;
}
function sameRuns(source, runs) {
  const trip = stable(source);
  const [before, after] = [load(source), load(trip.code)];
  for (const [name, args, expected] of runs) {
    const one = before[name](...structuredClone(args)), two = after[name](...structuredClone(args));
    assert.deepEqual(one, expected, name);
    assert.deepEqual(two, expected, name + " (reprint)");
  }
  return trip;
}
const loopAt = (r, fn = 0, at = 1) => r.ir.body[fn].body[at];

test("several let declarators, a condition and a postfix update keep their structure, ranges and exact reprint", () => {
  const source = "export function sum(xs: number[]): number {\n  let total = 0\n  for (let i = 0, n = xs.length; i < n; i++) {\n    total += xs[i]\n  }\n  return total\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const loop = loopAt(r);
  assert.equal(loop.op, "ts.for");
  assert.deepEqual(loop.init.map(d => [d.op, d.kind, d.name]), [["define", "variable", "i"], ["define", "variable", "n"]]);
  assert.deepEqual([loop.condition.kind, loop.condition.op], ["binary", "<"]);
  assert.deepEqual(loop.update.map(s => [s.op, s.operator, s.form]), [["update", "+", "postfix"]]);
  const at = p => slice(source, r.spans["/body/0/body/1" + p]);
  assert.deepEqual([at("/init/0"), at("/init/1"), at("/condition"), at("/update/0")], ["i = 0", "n = xs.length", "i < n", "i++"]);
  // Reads bind to their declarator: the loop's own lexical names.
  const link = suffix => r.links.find(l => l.at === "/body/0/body/1" + suffix);
  assert.deepEqual([link("/condition/left").binding, link("/condition/right").binding, link("/update/0/target").binding],
    ["/body/0/body/1/init/0", "/body/0/body/1/init/1", "/body/0/body/1/init/0"]);
  const trip = exact(source);
  assert.ok(trip.code.includes("for (let i = 0, n = xs.length; i < n; i++) {"), trip.code);
  assert.equal(load(source).sum([1, 2, 3]), 6);
});

test("missing clauses, expression steps, prefix forms and const declarators reprint exactly", () => {
  const source = "export function countdown(n: number): number {\n  let steps = 0\n  for (; n > 0; --n) {\n    steps += 1\n  }\n  return steps\n}\n" +
    "export function spin(): number {\n  let k = 0\n  for (;;) {\n    k += 1\n    break\n  }\n  return k\n}\n" +
    "export function scan(limit: number): number {\n  let i = 0\n  for (i = 1; i < limit; i += 2) {\n  }\n  return i\n}\n" +
    "export function fixed(): number {\n  let seen = 0\n  for (const step = 2; seen < 6; seen += step) {\n  }\n  return seen\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const [down, spin, scan, fixed] = [0, 1, 2, 3].map(i => loopAt(r, i));
  assert.deepEqual([down.init, down.update[0].form], [[], "prefix"]);
  assert.deepEqual([spin.init, spin.condition, spin.update], [[], null, []]);
  assert.deepEqual([scan.init.map(s => s.op), scan.update.map(s => [s.op, s.operator, s.form])], [["assign"], [["update", "+", undefined]]]);
  assert.deepEqual(fixed.init.map(d => [d.kind, d.name]), [["constant", "step"]]);
  const trip = exact(source);
  for (const text of ["for (; n > 0; --n) {", "for (;;) {", "for (i = 1; i < limit; i += 2) {", "for (const step = 2; seen < 6; seen += step) {"])
    assert.ok(trip.code.includes(text), text + "\n" + trip.code);
  const run = load(source);
  assert.deepEqual([run.countdown(3), run.spin(), run.scan(6), run.fixed()], [3, 1, 7, 6]);
});

test("update steps run in order after each body, continue runs the update, break leaves the loop", () => {
  const source = "export function effects(log: string[]): number {\n  let calls = 0\n  for (let i = 0; i < 3; i++, calls += 1) {\n    log.push(\"body\")\n  }\n  return calls\n}\n" +
    "export function skip(xs: number[]): number[] {\n  const out: number[] = []\n  for (let i = 0; i < xs.length; i++) {\n    if (xs[i] < 0) {\n      continue\n    }\n" +
    "    if (xs[i] > 100) {\n      break\n    }\n    out.push(xs[i])\n  }\n  return out\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(loopAt(r).update.map(s => s.op), ["update", "update"]);
  sameRuns(source, [["effects", [[]], 3], ["skip", [[1, -2, 3, 200, 4]], [1, 3]]]);
  const log = [];
  load(source).effects(log);
  assert.equal(log.length, 3);
});

test("each iteration's let binding is its own: closures see their index, same names in sibling and nested loops stay apart", () => {
  const source = "export function closures(): number[] {\n  const fs: (() => number)[] = []\n  for (let i = 0; i < 3; i++) {\n    fs.push(() => i)\n  }\n" +
    "  for (let i = 10; i < 11; i++) {\n    fs.push(() => i)\n  }\n  const out: number[] = []\n  for (const f of fs) {\n    out.push(f())\n  }\n  return out\n}\n" +
    "export function grid(n: number): number {\n  let cells = 0\n  for (let i = 0; i < n; i++) {\n    for (let i = 0; i < 2; i++) {\n      cells += 1\n    }\n  }\n  return cells\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  // A closure's read of the loop name is a capture bound to that loop's declarator.
  const captured = r.links.filter(l => l.name === "i" && l.capture);
  assert.deepEqual(captured.map(l => l.binding), ["/body/0/body/1/init/0", "/body/0/body/2/init/0"]);
  const inner = r.links.find(l => l.at === "/body/1/body/1/body/0/condition/left");
  assert.deepEqual([inner.binding, inner.capture], ["/body/1/body/1/body/0/init/0", false]);
  sameRuns(source, [["closures", [], [0, 1, 2, 10]], ["grid", [3], 6]]);
});

test("facts list each clause once in schematic execution order and claim no iteration counts", () => {
  const r = read("export function f(n: number): number {\n  let t = 0\n  for (let i = 0; i < n; i++) {\n    t += i\n  }\n  return t\n}\n");
  const events = operations(r.ir).filter(e => e.at.startsWith("/body/0/body/1"));
  assert.deepEqual(events.filter(e => e.action === "loop").length, 1);
  const order = events.map(e => e.at.split("/").slice(5, 6)[0]);
  const first = key => order.indexOf(key);
  assert.ok(first("init") < first("condition") && first("condition") < first("body") && first("body") < first("update"), JSON.stringify(order));
  assert.equal(events.filter(e => e.action === "write" && e.name === "i").length, 1);
});

test("var, destructuring, labels, parenthesized clause values and unsupported steps stay opaque", () => {
  const source = "export function f(rows: number[][]): number {\n  let found = 0\n" +
    "  outer: for (let r = 0; r < rows.length; r++) {\n    for (let c = 0; c < rows[r].length; c++) {\n      if (rows[r][c] === 0) {\n        continue outer\n      }\n      found += 1\n    }\n  }\n" +
    "  for (var v = 0; v < 1; v++) {\n  }\n  for (let [a, b] = [0, 2]; a < b; a++) {\n  }\n  for (let p = (0); p < 1; p++) {\n  }\n" +
    "  for (let q = 0; q < 1; q++, found ||= 1) {\n  }\n  return found\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const body = r.ir.body[0].body;
  assert.deepEqual(body.slice(1, 6).map(s => [s.op, s.syntax]), [["opaque", "LabeledStatement"], ["opaque", "ForStatement"],
    ["opaque", "ForStatement"], ["opaque", "ForStatement"], ["opaque", "ForStatement"]]);
  assert.ok(body[1].text.startsWith("outer: for (let r = 0;"));
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"]);
  sameRuns(source, [["f", [[[1, 0, 2], [3, 4]]], 3]]);
});

test("an unmodeled value at the root of init, test or update keeps the whole loop as authentic text", () => {
  const wrap = header => `export function f(a: number[]): number {\n  for (${header}) {\n    return i\n  }\n  return 0\n}\n`;
  // LIRA-118: a?.[0] was such a value; it is a modeled ts.chain now (below).
  for (const header of ["let i = 0; i & a.length; i++"]) {
    const source = wrap(header);
    const r = read(source);
    assert.deepEqual(r.diagnostics, [], source);
    const loop = r.ir.body[0].body[0];
    assert.deepEqual([loop.op, loop.syntax, loop.text], ["opaque", "ForStatement", source.slice(source.indexOf("for ("), source.indexOf("\n  return 0"))], source);
    exact(source);
  }
  const inSource=wrap("let i = 0; i in a; i++");
  assert.equal(read(inSource).ir.body[0].body[0].condition.kind,"ts.in");
  assert.ok(exact(inSource).code.includes("for (let i = 0; i in a; i++)"));
  // LIRA-122: non-null element accesses now remain native structured chains.
  for (const [header, at] of [["let i = a![0]; i !== undefined;", "/init/0/init"], ["let i = 0; a![i]; i++", "/condition"], ["let i = 0; i < 1; i = a![0]", "/update/0/value"]]) {
    const source = wrap(header), loop = read(source).ir.body[0].body[0];
    assert.equal(loop.op, "ts.for");
    const value = at.split("/").slice(1).reduce((v,k) => v[k],loop);
    assert.deepEqual(value.segments.map(s => s.segment), ["non-null", "element"]);
    assert.ok(exact(source).code.includes(`for (${header}) {`));
  }
  // LIRA-118 (D117): the optional element accesses at a clause root are
  // native chains, printed bare, so the loop is modeled and reprints exactly.
  for (const [header, at] of [["let i = a?.[0]; i !== undefined;", "/init/0/init"], ["let i = 0; a?.[i]; i++", "/condition"], ["let i = 0; i < 1; i = a?.[0]", "/update/0/value"]]) {
    const source = wrap(header);
    const r = read(source);
    assert.deepEqual(r.diagnostics, [], source);
    const loop = r.ir.body[0].body[0];
    assert.equal(loop.op, "ts.for", source);
    const value = at.split("/").slice(1).reduce((v, k) => v[k], loop);
    assert.deepEqual([value.kind, value.base, value.segments.map(s => [s.segment, s.optional])], ["ts.chain", { kind: "ref", name: "a" }, [["element", true]]], source);
    const trip = exact(source);
    assert.ok(trip.code.includes(`for (${header}) {`), trip.code);
  }
});

test("unmodeled parts below a modeled clause value stay modeled loops; grouped ordinary clauses keep their meaning", () => {
  const source = "export function f(a: number[]): number {\n  for (let i = 0; i < (a?.length ?? 0); i++) {\n    return i\n  }\n  return 0\n}\n" +
    "export function g(a: number[]): number {\n  let n = 0\n  for (let i = 0, j = a.length - 1; i < j && a[i] !== 0; i += 1, j -= 1) {\n    n += 1\n  }\n  return n\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const f = r.ir.body[0].body[0], g = r.ir.body[1].body[1];
  assert.deepEqual([f.op, f.condition.kind, f.condition.right.kind, f.condition.right.left.kind], ["ts.for", "binary", "ts.nullish", "ts.chain"]);
  const opaque = read(source.replace("a?.length ?? 0", "a.length & 3")).ir.body[0].body[0];
  assert.deepEqual([opaque.op,opaque.condition.right.kind,opaque.condition.right.text],["ts.for","opaque","a.length & 3"]);
  assert.deepEqual([g.op, g.condition.op, g.update.length], ["ts.for", "and", 2]);
  // Native nullish keeps its parentheses; g's nested groups gain parentheses only.
  const trip = sameRuns(source, [["f", [[5]], 0], ["f", [[]], 0], ["g", [[1, 2, 3, 4, 5]], 2], ["g", [[1, 0, 3]], 1]]);
  assert.ok(trip.code.includes("for (let i = 0; i < (a?.length ?? 0); i++) {"), trip.code);
  assert.equal(gate("export function f(a: number[]): number {\n  for (let i = 0; i < (a?.length ?? 0); i++) {\n    return i\n  }\n  return 0\n}\n").nativeAst, "equal");
});

test("invalid loops keep their compiler diagnostics in the exact reprint", () => {
  for (const [source, code] of [
    ["export function f(): void {\n  for (const i = 0; i < 3; i++) {\n  }\n}\n", 2588],
    ["export function g(): void {\n  for (let i = 0; i < 3; j++) {\n  }\n}\n", 2304],
  ]) {
    const r = read(source);
    assert.equal(loopAt(r, 0, 0).op, "ts.for", source);
    assert.ok(r.diagnostics.some(d => d.code === code), source + JSON.stringify(r.diagnostics));
    exact(source);
  }
});

test("Lira and Python refuse the loop at its path; the version is 2 and version 1 refuses it; for-of stays portable", () => {
  const source = "function f(n: number): number {\n  let t = 0\n  for (let i = 0; i < n; i++) {\n    t += i\n  }\n  return t\n}\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    assert.ok(r.issues.some(i => i.target === target && i.blocking && i.keyword === "ts.for" && i.path === "/body/0/body/1" && /LIRA-111/.test(i.message)),
      target + JSON.stringify(r.issues));
  }
  const loop = r.issues.find(i => i.target === "lira" && i.keyword === "ts.for");
  assert.ok(source.slice(loop.start, loop.end).startsWith("for (let i = 0; i < n; i++) {"));
  const ir = read(source).ir;
  assert.equal(JSON.parse(serializeIR(ir).code).version, 2);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir })).errors[0].code, "unsupported-ir-version");
  const each = read("function g(xs: number[]): number {\n  let t = 0\n  for (const x of xs) {\n    t += x\n  }\n  return t\n}\n");
  assert.ok(!keywordsOf(each.ir).some(k => k.keyword === "ts.for"));
  assert.equal(JSON.parse(serializeIR(each.ir).code).version, 1);
});

test("VS Code-shaped probe: equals compares two arrays with an index loop", () => {
  const source = "export function equals<T>(one: ReadonlyArray<T> | undefined, other: ReadonlyArray<T> | undefined, " +
    "itemEquals: (a: T, b: T) => boolean = (a, b) => a === b): boolean {\n  if (one === other) {\n    return true\n  }\n" +
    "  if (!one || !other) {\n    return false\n  }\n  if (one.length !== other.length) {\n    return false\n  }\n" +
    "  for (let i = 0, len = one.length; i < len; i++) {\n    if (!itemEquals(one[i], other[i])) {\n      return false\n    }\n  }\n  return true\n}\n";
  const r = read(source);
  assert.deepEqual(r.diagnostics, []);
  const loop = r.ir.body[0].body[3];
  assert.deepEqual([loop.op, loop.init.map(d => d.name)], ["ts.for", ["i", "len"]]);
  sameRuns(source, [["equals", [[1, 2], [1, 2]], true], ["equals", [[1, 2], [1, 3]], false], ["equals", [[1], undefined], false]]);
});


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
  assert.deepEqual(loopAt(before, 0, 0), {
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
