// LIRA-122: only authored fixtures below are executed. Frozen source is read, never run.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript, importJSON, serializeIR, operations } from "../../tools/bidirectional/index.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";
import { checkManifest, loadSlice, measureSlice } from "../../tools/ts_project_gate.mjs";
const at = (ir, p) => p.split("/").slice(1).reduce((n,k) => n?.[k], ir);
function same(source) {
  const a = importTypeScript(source), trip = roundTrip(source);
  assert.ok(trip.ok, JSON.stringify(trip.errors));
  const b = importTypeScript(trip.code);
  assert.deepEqual(b.ir,a.ir); assert.deepEqual(b.links,a.links);
  assert.deepEqual(b.diagnostics.map(d=>[d.code,d.message]),a.diagnostics.map(d=>[d.code,d.message]));
  return {...a,code:trip.code};
}
function runBoth(source, exercise) {
  const r = same(source); assert.deepEqual(r.diagnostics, []);
  for(const code of [source,r.code]) {
    const exports = {}; const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    new Function("exports",js)(exports); exercise(exports);
  }
  return r;
}
test("as and angle assertions preserve operands, grouping and exact type-use ranges", () => {
  const src = "export function f(x: unknown, g:any) { return [(x as {n:number}).n, <number>g(), x as unknown]; }";
  const r=runBoth(src,({f})=> { let calls=0;assert.deepEqual(f({n:5},()=>{calls++;return 7}),[5,7,{n:5}]);assert.equal(calls,1); });
  const base="/body/0/body/0/value/elements/0/base";
  assert.equal(at(r.ir,base).kind,"ts.as");assert.equal(at(r.ir,"/body/0/body/0/value/elements/1").kind,"ts.angle");
  assert.equal(src.slice(r.spans[base+"/annotation"].start,r.spans[base+"/annotation"].end),"{n:number}");
  assert.deepEqual(r.links.map(l=>l.name),["x","g","x"]);
  assert.ok(!operations(r.ir).some(e=>e.name==="number"));
});
test("satisfies and const assertions retain native compiler checking", () => {
  const source="export const shape = { n: 1 } satisfies { n: number }; export const values = [1, 2] as const; export const tuple = <const>[1,2];";
  const r=runBoth(source,({shape,values,tuple})=>{assert.deepEqual(shape,{n:1});assert.deepEqual(values,[1,2]);assert.deepEqual(tuple,[1,2]);});
  assert.deepEqual(r.ir.body.map(n=>n.init.kind),["ts.satisfies","ts.as","ts.angle"]);
  assert.equal(r.ir.body[1].init.annotation.type,"const"); assert.equal(r.ir.body[2].init.annotation.type,"const");
  const bad=same('const wrong = "bad" satisfies number;');assert.ok(bad.diagnostics.some(d=>d.code===1360));
});
test("assertion types preserve narrowing and only benign native grouping changes", () => {
  const source = "function f(x: unknown, n: number | undefined): number { return (x as number) + n!; }";
  const good=same(source);assert.deepEqual(good.diagnostics,[]);assert.equal(gate(source).roundTrip,"equal");
  const bad=same("function f(x: unknown): number { return x as string; }");
  assert.ok(bad.diagnostics.some(d=>d.code===2322));
  const g=gate("const x = 1 as number;");assert.equal(g.roundTrip,"equal");
  assert.equal(g.nativeAst,"changed");assert.equal(g.firstNativeAstDifference.after,ts.SyntaxKind.ParenthesizedExpression);
});
test("non-null assertion preserves optional continuity, grouped throw and this", () => {
  const src="export function a(o:any){return o?.f!();} export function b(o:any){return (o?.f)!();} export function c(o:any){return o?.x!.n;} export function d(o:any){return (o?.x)!.n;} export function e(x:number|undefined){return x!;}";
  const r=runBoth(src,({a,b,c,d,e})=> {let calls=0;let o={x:{n:8},f(){calls++;assert.equal(this,o);return 3;}};assert.equal(a(o),3);assert.equal(b(o),3);assert.equal(c(o),8);assert.equal(d(o),8);assert.equal(calls,2);for(const nil of [null,undefined]){assert.equal(a(nil),undefined);assert.equal(c(nil),undefined);assert.throws(()=>b(nil),TypeError);assert.throws(()=>d(nil),TypeError);}assert.equal(e(undefined),undefined);});
  assert.equal(r.ir.body[4].body[0].value.kind,"ts.non_null"); assert.equal(r.ir.body[0].body[0].value.segments[1].segment,"non-null");
  assert.ok(!operations(r.ir).some(e=>e.name==="non-null"));
});
test("generic invocation and construction keep receiver and evaluation order with type arguments erased", () => {
  const src="export function run<T>(o: {m<U>(x: U): U; C: new <U>(x: U) => any}, next: () => T){ return [o.m<T>(next()), o?.m<T>(next()), new o.C<T>(next()), new Set<T>()]; }";
  const r=runBoth(src,({run})=>{let log=[];function C(x){log.push("new");this.x=x;}const o={C,m(x){assert.equal(this,o);log.push("call");return x;}};const out=run(o,()=>{log.push("arg");return 2;});assert.deepEqual(log,["arg","call","arg","call","arg","new"]);assert.equal(out[2].x,2);assert.ok(out[3] instanceof Set);});
  const elems=r.ir.body[0].body[0].value.elements;assert.deepEqual(elems.map(n=>n.kind),["ts.chain","ts.chain","ts.new","ts.new"]);
  assert.equal(elems[0].segments[1].typeArgs[0].type,"T");assert.ok(!r.links.some(l=>l.name==="T"));
  const p="/body/0/body/0/value/elements/0/segments/1/typeArgs/0";assert.equal(src.slice(r.spans[p].start,r.spans[p].end),"T");
});
test("native assertions and generics require v2 and explicitly refuse portable targets", () => {
  for(const [src,k] of [["const x=1 as number","ts.as"],["const x=<number>1","ts.angle"],["const x=1 satisfies number","ts.satisfies"],["const x=a!","ts.non_null"],["const x=f<string>()","ts.chain"],["const x=new Set<number>()","ts.new"]]){
    const r=same(src),doc=JSON.parse(serializeIR(r.ir).code);assert.equal(doc.version,2);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,r.ir);assert.equal(importJSON(JSON.stringify({version:1,ir:r.ir})).ir,null);
    const out=convert({from:"ts",source:src},{target:["ts","py","lira"]});assert.deepEqual(out.files.map(f=>f.target),["ts"]);for(const t of ["py","lira"])assert.ok(out.issues.some(i=>i.target===t&&i.keyword===k&&i.blocking));
  }
});
const ROOTS={"ky-merge":[[1205,1286,"ts.chain"],[2289,2310,"ts.chain"],[2345,2366,"ts.chain"],[2422,2445,"ts.chain"],[2486,2509,"ts.chain"],[585,642,"ts.new"],[726,783,"ts.new"]],"vscode-arrays":[[12024,12039,"ts.chain"],[24787,24794,"ts.non_null"],[11959,11973,"ts.new"],[12215,12227,"ts.new"],[23213,23258,"ts.new"],[23916,23990,"ts.new"]]};
test("frozen assertion and generic invocation roots retain exact spans", {skip:!process.env.LIRA_FROZEN_CACHE}, t=>{
  const manifest=checkManifest(JSON.parse(fs.readFileSync(new URL("../frozen/typescript-slices.json",import.meta.url),"utf8")));let count=0;
  for(const s of manifest.slices){const read=f=>fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,s.id,s.commit,...f.split("/")));const loaded=loadSlice(s,read);assert.deepEqual(loaded.refused,[]);const report=measureSlice(s,read);assert.ok(report.files.every(f=>f.roundTrip==="equal"));assert.equal(report.graphRoundTrip.status,"equal");assert.equal(report.diagnostics.canonical.status,"equal");for(const [start,end,kind] of ROOTS[s.id]??[]){const matches=Object.entries(loaded.files).flatMap(([file,source])=>{const r=importTypeScript(source);return Object.entries(r.spans).filter(([p,v])=>v.start===start&&v.end===end&&at(r.ir,p)?.kind===kind).map(([p])=>({file,p,text:source.slice(start,end)}));});assert.equal(matches.length,1,`${s.id} ${start} ${end}`);count++;t.diagnostic(JSON.stringify(matches[0]));}}
  assert.equal(count,13);
});
