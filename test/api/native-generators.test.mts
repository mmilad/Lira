// LIRA-149: authored runtime controls only; pinned upstream never executed.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { convert } from "@mmilad/lira/typescript";
import { emit, importJSON, serializeIR, operations } from "../../tools/bidirectional/index.mts";
import { emitTypeScript, emitPython } from "../../tools/emitters.mts";
import { printDSL } from "../../tools/bidirectional/dsl.mts";
import { measureProject, checkManifest, loadSlice, measureSlice } from "../../tools/ts_project_gate.mjs";
import { at, same, spanText, type IrTree, type NativeLink, type NativeRead } from "../helpers/native-ir.mts";

const text = (source: string, read: NativeRead, path: string) => spanText(source, read, path);
function execute(source: string, target: ts.ScriptTarget) {
  const exports: Record<string, unknown> = {};
  new Function("exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target, downlevelIteration: true } }).outputText)(exports);
  return exports;
}
function both(source: string, read: NativeRead, check: (exports: Record<string, unknown>) => unknown) {
  for (const target of [ts.ScriptTarget.ES2015, ts.ScriptTarget.ES2022]) assert.deepEqual(check(execute(source, target)), check(execute(read.code, target)));
}
function linked(source: string, read: NativeRead, path: string, spelling: string, binding: string, capture = false) {
  assert.equal(text(source, read, path), spelling, path);
  assert.ok(read.links.some((link: NativeLink) => link.at === path && link.binding === binding && link.capture === capture), JSON.stringify(read.links.filter((link: NativeLink) => link.at === path)));
}
function node(read: NativeRead, path: string): IrTree {
  return at(read.ir, path);
}

test("native generator declaration preserves lazy yield delegation next return throw and finally", () => {
  const s = `export const log:string[]=[];export function* iter(n:number):Generator<number|undefined,number,number>{log.push('start');try{const x=yield n;const y=yield* sub(x);yield;return y;}catch(e){log.push('catch:'+e);return -1;}finally{log.push('finally');}}function* sub(x:number):Generator<number,number,number>{try{yield x+1;return 9;}finally{log.push('sub-finally');}}`;
  const r = same(s);
  assert.deepEqual(r.diagnostics, []);
  const p = "/body/1", a = p + "/body/1/body/0/init", b = p + "/body/1/body/1/init";
  assert.equal(node(r, p).nativeGeneratorText, text(s, r, p));
  assert.equal(node(r, a).kind, "ts.yield");
  assert.equal(node(r, b).delegate, true);
  linked(s, r, a + "/expr", "n", p + "/params/0");
  linked(s, r, b + "/expr/args/0", "x", p + "/body/1/body/0");
  assert.equal(node(r, p + "/body/1/body/2/value").expr, null);
  assert.ok((operations(r.ir) as { action: string; scope: string; syntactic: boolean }[]).some(e => e.action === "yield" && e.scope === p && e.syntactic));
  both(s, r, ({ log, iter }) => {
    const lines = log as string[];
    const make = iter as (n: number) => Generator<number | undefined, number, number>;
    const g = make(2);
    assert.deepEqual(lines, []);
    assert.deepEqual(g.next(), { value: 2, done: false });
    assert.deepEqual(lines, ["start"]);
    assert.deepEqual(g.next(5), { value: 6, done: false });
    assert.deepEqual(g.next(0), { value: undefined, done: false });
    assert.deepEqual(lines, ["start", "sub-finally"]);
    assert.deepEqual(g.next(), { value: 9, done: true });
    assert.deepEqual(lines, ["start", "sub-finally", "finally"]);
    lines.length = 0;
    const h = make(4);
    h.next();
    h.next(6);
    assert.deepEqual(h.return(20), { value: 20, done: true });
    assert.deepEqual(lines, ["start", "sub-finally", "finally"]);
    lines.length = 0;
    const k = make(1);
    k.next();
    k.next(2);
    assert.deepEqual(k.throw("bad"), { value: -1, done: true });
    assert.deepEqual(lines, ["start", "sub-finally", "catch:bad", "finally"]);
    return [...lines];
  });
});

test("native generator expression has dynamic receiver self-binding and outer capture without claiming invocation", () => {
  const s = `export function make(outer:number){return function* named(this:{n:number},x:number){yield this.n;yield outer;yield x;yield typeof named;yield arguments[0];};}`;
  const r = same(s), p = "/body/0/body/0/value";
  assert.equal(node(r, p).kind, "ts.generator_expression");
  assert.equal(node(r, p).receiver, "dynamic");
  linked(s, r, p + "/body/0/value/expr", "this.n", p);
  linked(s, r, p + "/body/1/value/expr", "outer", "/body/0/params/0", true);
  linked(s, r, p + "/body/2/value/expr", "x", p + "/params/1");
  linked(s, r, p + "/body/3/value/expr/expr", "named", p);
  linked(s, r, p + "/body/4/value/expr/target", "arguments", "unresolved");
  both(s, r, ({ make }) => {
    const factory = make as (outer: number) => (this: { n: number }, x: number) => Generator<unknown>;
    const got = [...factory(7).call({ n: 3 }, 5)];
    assert.deepEqual(got, [3, 7, 5, "function", 5]);
    return got;
  });
});

test("native generator checked projection rejects forged fields and portable output", () => {
  const s = "export function* f(n:number){yield n;}const h=function*(){yield* [1];};";
  const r = same(s), doc = JSON.parse(serializeIR(r.ir).code) as { version: number; ir: IrTree };
  assert.deepEqual(importJSON(JSON.stringify(doc)).ir, r.ir);
  assert.equal(importJSON(JSON.stringify({ ...doc, version: 1 })).ir, null);
  assert.throws(() => emitTypeScript(r.ir), /compiler validation/);
  const forgedPortable = structuredClone(r.ir);
  delete (forgedPortable.module as IrTree).sourceKind;
  assert.throws(() => emitPython(forgedPortable), /native projection/i);
  assert.throws(() => printDSL(r.ir));
  for (const mutate of [
    (x: IrTree) => { ((x.body as IrTree[])[0] as IrTree).nativeGeneratorText = "function* f(){yield 2;}"; },
    (x: IrTree) => { ((((x.body as IrTree[])[0] as IrTree).body as IrTree[])[0] as IrTree).value = { ...(((((x.body as IrTree[])[0] as IrTree).body as IrTree[])[0] as IrTree).value as IrTree), delegate: true }; },
    (x: IrTree) => { ((((x.body as IrTree[])[0] as IrTree).params as IrTree[])[0] as IrTree).name = "other"; },
    (x: IrTree) => { (((x.body as IrTree[])[1] as IrTree).init as IrTree).receiver = "lexical"; },
    (x: IrTree) => { (((x.body as IrTree[])[1] as IrTree).init as IrTree).body = []; },
  ]) {
    const bad = structuredClone(r.ir);
    mutate(bad);
    assert.equal(emit(bad, "ts").code, null);
    assert.equal(importJSON(JSON.stringify({ version: 2, ir: bad })).ir, null);
    assert.equal(serializeIR(bad).code, null);
  }
  const out = convert({ from: "ts", source: s }, { target: ["ts", "lira", "py"], sourceMap: true });
  assert.deepEqual(out.files.map(x => x.target), ["ts"]);
  for (const target of ["lira", "py"]) assert.ok(out.issues.some(e => e.target === target && e.keyword === "ts.generator" && e.blocking));
  const file = out.files[0];
  assert.ok(file);
  for (const p of ["/body/0", "/body/0/body/0/value", "/body/0/body/0/value/expr", "/body/1/init"]) {
    const m = file.map?.find(x => x.path === p);
    assert.ok(m, p);
    assert.ok(m.source);
    assert.equal(s.slice(m.source.start, m.source.end), file.code.slice(m.start, m.end));
  }
  const async = same("async function* g(){yield 1;}const f=async function*(){yield 2;};");
  assert.equal((async.ir.body as IrTree[])[0]?.op, "opaque");
  assert.equal(((async.ir.body as IrTree[])[1]?.init as IrTree).kind, "opaque");
  const invalid = same("function* g():Generator<number,void,unknown>{yield;}");
  assert.deepEqual(invalid.diagnostics.map(d => [d.code, d.text]), [[2322, "yield"]]);
});

test("actual frozen VS Code groupAdjacentBy recovers generator and both yields with authentic source spans", t => {
  const cache = process.env.LIRA_FROZEN_CACHE;
  if (!cache) return t.skip("actual frozen cache not supplied");
  const manifest = checkManifest(JSON.parse(fs.readFileSync(new URL("../frozen/typescript-slices.json", import.meta.url), "utf8"))) as { slices: { id: string; commit: string }[] };
  const slice = manifest.slices.find(s => s.id === "vscode-arrays");
  assert.ok(slice);
  const read = (file: string) => fs.readFileSync(path.join(cache, slice.id, slice.commit, file));
  const loaded = loadSlice(slice, read) as { refused: unknown[]; files: Record<string, string> };
  assert.deepEqual(loaded.refused, []);
  const report = measureSlice(slice, read) as { files: { roundTrip: string }[]; diagnostics: { raw: { status: string } }; graphRoundTrip: { status: string } };
  assert.ok(report.files.every(f => f.roundTrip === "equal"));
  assert.equal(report.diagnostics.raw.status, "equal");
  assert.equal(report.graphRoundTrip.status, "equal");
  const source = loaded.files["src/vs/base/common/arrays.ts"];
  assert.equal(typeof source, "string");
  const r = same(source), p = "/body/13";
  assert.deepEqual(r.spans[p], { start: 5018, end: 5478 });
  assert.equal(node(r, p).nativeGeneratorText, text(source, r, p));
  assert.equal(node(r, p).name, "groupAdjacentBy");
  assert.deepEqual(node(r, p).typeParams, ["T"]);
  const ast = ts.createSourceFile("arrays.ts", source, ts.ScriptTarget.ES2022, true);
  const real = ast.statements.find(n => n.getStart(ast) === 5018);
  assert.ok(real && ts.isFunctionDeclaration(real) && real.asteriskToken);
  assert.equal(real.end, 5478);
  for (const q of [p + "/body/2/body/0/else/0/then/0/value", p + "/body/3/then/0/value"]) {
    assert.equal(node(r, q).kind, "ts.yield");
    assert.equal(text(source, r, q), "yield currentGroup");
    linked(source, r, q + "/expr", "currentGroup", p + "/body/0");
  }
});

test("native generator exported declaration and imported binding preserve compiler and graph evidence", () => {
  const files = { "dep.ts": "export function* g(n:number):Generator<number,void,unknown>{yield n;}", "use.ts": "import {g} from './dep.js';export const x=g(3);" };
  const r = measureProject(files, { compiler: { packageType: "module" } }) as {
    diagnostics: { raw: { status: string } };
    graphRoundTrip: { status: string };
    files: { roundTrip: string }[];
    nativeEvidence: { bindings: { name: string; status: string }[] };
  };
  assert.equal(r.diagnostics.raw.status, "equal");
  assert.equal(r.graphRoundTrip.status, "equal");
  assert.ok(r.files.every(f => f.roundTrip === "equal"));
  assert.ok(r.nativeEvidence.bindings.some(b => b.name === "g" && b.status === "verified"));
});
