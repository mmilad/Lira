// LIRA-120. Only the authored fixtures in runBoth are executed.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, roundTrip, symbolsOf } from "@mmilad/lira/typescript";
import { importJSON, importTypeScript, serializeIR, operations, describe } from "../../tools/bidirectional/index.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";

function check(source) {
  const r = importTypeScript(source);
  const trip = roundTrip(source);
  assert.ok(trip.ok, JSON.stringify(trip.errors));
  const printed = importTypeScript(trip.code);
  assert.deepEqual(printed.ir, r.ir);
  assert.deepEqual(printed.links, r.links);
  assert.deepEqual(printed.diagnostics.map(({ code, message }) => [code, message]),
    r.diagnostics.map(({ code, message }) => [code, message]));
  return { ...r, code: trip.code };
}

function runBoth(source, exercise) {
  const r = check(source);
  assert.deepEqual(r.diagnostics, []);
  for (const code of [source, r.code]) {
    const exports = {};
    const js = ts.transpileModule(code, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    } }).outputText;
    new Function("exports", js)(exports);
    exercise(exports);
  }
  return r;
}

test("iteration scope, siblings, nested shadowing, fresh let cells and actual writes", () => {
  const source = `export function run(rows: number[][], save: any) {
    for (let [x] of rows) {
      x = x + 1;
      save(() => x);
      for (const [x] of rows) { save(() => x); }
    }
    for (const [x] of rows) { save(() => x); }
  }`;
  const r = runBoth(source, ({ run }) => {
    const callbacks = [];
    run([[1], [4]], f => callbacks.push(f));
    assert.deepEqual(callbacks.map(f => f()), [2, 1, 4, 5, 1, 4, 1, 4]);
  });
  const loop = "/body/0/body/0";
  const leaves = [loop, loop + "/body/2", "/body/0/body/1"].map(p => p + "/pattern/elements/0/target");
  assert.deepEqual(r.links.filter(l => l.capture).map(l => l.binding), leaves);
  assert.deepEqual(r.links.filter(l => l.name === "rows").map(l => l.binding), Array(3).fill("/body/0/params/0"));
  assert.equal(r.links.find(l => l.at === loop + "/body/0").binding, leaves[0]);
  const xs = symbolsOf(r.ir).filter(s => s.name === "x");
  assert.deepEqual(xs.map(s => s.path), leaves);
  assert.deepEqual(xs.map(s => s.id), ["input:run.x", "input:run.x#2", "input:run.x#3"]);
  assert.deepEqual(operations(r.ir).filter(e => e.action === "write").map(e => e.name), ["x"]);
});

test("entry loops and callback keep distinct value bindings and real reassignment", () => {
  const source = `function merge(source: any, consume: any) {
    for (const [key, value] of source.entries()) { consume(key, value); }
    for (let [key, value] of Object.entries(source)) { value = consume(key, value); }
    Object.entries(source).forEach(([key, value]) => consume(value, true));
  }`;
  const r = check(source);
  const [first, second, call] = r.ir.body[0].body;
  assert.deepEqual([first.mode, second.mode, call.op], ["const", "let", "ts.expression"]);
  const paths = ["/body/0/body/0", "/body/0/body/1", "/body/0/body/2/value/args/0/params/0"]
    .map(p => p + "/pattern/elements/1/target");
  assert.deepEqual(r.links.filter(l => l.name === "value").map(l => l.binding), [paths[0], paths[1], paths[1], paths[2]]);
  assert.deepEqual(operations(r.ir).filter(e => e.action === "write").map(e => e.at), ["/body/0/body/1/body/0"]);
  assert.deepEqual(symbolsOf(r.ir).filter(s => s.name === "value").map(s => s.path), paths);
});

test("compiler owns const assignment and same-name RHS temporal dead zone", () => {
  const source = "function f(rows:number[][]){for(const [rows] of rows){rows=1;}}";
  const r = check(source);
  assert.deepEqual(r.diagnostics.map(d => [d.code, d.start, d.end]), [[7022,39,43],[2448,48,52],[2588,54,58]]);
  assert.ok(r.links.every(l => l.binding === "/body/0/body/0/pattern/elements/0/target"));
  assert.equal(gate(source).nativeAst, "equal");
});

test("computed keys, aliases, defaults, holes, nested and rest bindings preserve getter order", () => {
  const source = `export function take(key:any, get:any, {[key()]: [a = get(), , b = a, ...tail], label: local, ...rest}: any) {
    return [a, b, tail, local, rest];
  }`;
  const r = runBoth(source, ({ take }) => {
    for (const x of [undefined, null]) {
      const log = [];
      const obj = { get data() { log.push("read"); return [x, 0, undefined, 7]; },
        get label() { log.push("label"); return "ok"; }, other: 2 };
      const result = take(() => { log.push("key"); return "data"; }, () => { log.push("default"); return 3; }, obj);
      const expected = x === undefined ? 3 : null;
      assert.deepEqual(result, [expected, expected, [7], "ok", { other: 2 }]);
      assert.deepEqual(log, x === undefined ? ["key","read","default","label"] : ["key","read","label"]);
    }
  });
  assert.equal(gate(source).nativeAst, "equal");
  const path = "/body/0/params/2/pattern/elements";
  const span = p => source.slice(r.spans[p].start, r.spans[p].end);
  assert.equal(span(path + "/1"), "label: local");
  assert.equal(span(path + "/1/target"), "local");
  assert.equal(r.ir.body[0].params[2].pattern.elements[0].target.elements[1].kind, "ts.hole");
  assert.equal(r.links.find(l => l.at.endsWith("/default") && l.name === "a").binding, path + "/0/target/elements/0/target");
  assert.ok(!r.links.some(l => l.name === "label"));
  assert.deepEqual(operations(r.ir).filter(e => ["call","bind"].includes(e.action)).map(e => e.name),
    ["key","get","a","b","tail","local","rest"]);
  assert.ok(symbolsOf(r.ir).every(s => s.name && s.name !== "label"));
  assert.match(check("function f([x,,]: any) { return x; }").code, /\[x, ,\]/);
});

test("iterator closes on break and on abrupt pattern initialization", () => {
  runBoth(`export function first(rows:any, fail:any) {
    for (const [x = fail()] of rows) { break; }
  }`, ({ first }) => {
    for (const x of [1, undefined]) {
      const log = [];
      const rows = { [Symbol.iterator]() { log.push("open"); return this; },
        next() { log.push("next"); return { done: false, value: [x] }; },
        return() { log.push("close"); return { done: true }; } };
      const run = () => first(rows, () => { throw Error("pattern"); });
      if (x === undefined) assert.throws(run, /pattern/);
      else run();
      assert.deepEqual(log, ["open","next","close"]);
    }
  });
});

test("method and callback defaults retain lexical this and computed call receivers", () => {
  const source = `export class Sink {
    base = 5;
    run({rows}: any, send: any) {
      rows().each(([key, value = this.base]: any = ["k"]) => send(key, value));
    }
  }`;
  const r = runBoth(source, ({ Sink }) => {
    let count = 0;
    const seen = [];
    const receiver = { each(cb) { assert.equal(this, receiver); cb(); cb(["a", null]); } };
    new Sink().run({ rows() { count++; return receiver; } }, (...args) => seen.push(args));
    assert.deepEqual(seen, [["k", 5], ["a", null]]);
    assert.equal(count, 1);
  });
  assert.ok(r.links.some(l => l.name === "this" && l.capture));
  assert.deepEqual(symbolsOf(r.ir).filter(s => s.kind === "parameter").map(s => s.name), ["rows","send","key","value"]);
  assert.doesNotMatch(describe(r.ir), /undefined/);
  const g = gate(source);
  assert.equal(g.roundTrip, "equal");
  assert.deepEqual([g.firstNativeAstDifference.before, g.firstNativeAstDifference.after],
    [ts.SyntaxKind.ArrowFunction, ts.SyntaxKind.ParenthesizedExpression]);
});

test("native-only refusal, checked exchange and opaque fallback", () => {
  const source = "function f([a]: number[]) { for (let [b] of [[a]]) { Object.entries([b]).forEach(([k,v]) => f([v])); } }";
  const { ir } = check(source);
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  for (const target of ["lira","py"]) for (const keyword of ["ts.for_of","ts.binding_parameter","ts.expression"])
    assert.ok(r.issues.some(i => i.target === target && i.keyword === keyword && i.blocking));
  const doc = JSON.parse(serializeIR(ir).code);
  assert.equal(doc.version, 2);
  assert.deepEqual(importJSON(JSON.stringify(doc)).ir, ir);
  assert.equal(importJSON(JSON.stringify({version: 1, ir})).errors[0].code, "unsupported-ir-version");
  const kept = check("function f(xs:any) { for (var [x] of xs) {} for (const [a,b = /x/] of xs) {} }");
  assert.deepEqual(kept.ir.body[0].body.map(n => n.op), ["opaque","opaque"]);
  assert.deepEqual(kept.links, []);
  assert.equal(check("function f(...[x]: any[]) { return x; }").ir.body[0].op, "opaque");
});


test("call-ending chains evaluate base and index once and keep the receiver", () => {
  const r = runBoth("export function run(base:any, key:any) { base()[key()](); }", ({ run }) => {
    const log = [];
    const receiver = { go() { assert.equal(this, receiver); log.push("call"); } };
    run(() => { log.push("base"); return receiver; }, () => { log.push("key"); return "go"; });
    assert.deepEqual(log, ["base", "key", "call"]);
  });
  assert.equal(r.ir.body[0].body[0].value.kind, "ts.chain");
  for (const receiver of ["(obj)", "(obj.field)"]) {
    const text = receiver + ".run();";
    const kept = check("function f(obj:any) { " + text + " }");
    assert.equal(kept.ir.body[0].body[0].text, text);
  }
});

test("each native form independently requires v2 and superseded opaque syntax fails checked import", () => {
  for (const [source, syntax, text] of [
    ["function f([x]: number[]) {}", "Parameter", "[x]: number[]"],
    ["function f(rows: number[][]) { for (const [x] of rows) {} }", "ForOfStatement", "for (const [x] of rows) {}"],
    ["function f(s: string) { s.trim().toLowerCase(); }", "ExpressionStatement", "s.trim().toLowerCase();"],
  ]) {
    const { ir } = check(source);
    assert.equal(JSON.parse(serializeIR(ir).code).version, 2);
    assert.equal(importJSON(JSON.stringify({version: 1, ir})).errors[0].code, "unsupported-ir-version");
    const fn = ir.body[0];
    const old = { language: "ts", syntax, text };
    if (syntax === "Parameter") fn.params[0] = { kind: "opaque", ...old };
    else fn.body[0] = { op: "opaque", ...old };
    assert.equal(importJSON(JSON.stringify({version: 2, ir})).ir, null);
  }
});
