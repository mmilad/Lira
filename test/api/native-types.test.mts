// LIRA-126: authored compiler probes, no external code execution.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript, importJSON, serializeIR, operations } from "../../tools/bidirectional/index.mts";
import { fingerprint } from "../../tools/bidirectional/compiler.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";
import { checkManifest, loadSlice, measureSlice } from "../../tools/ts_project_gate.mjs";
import { at, list, obj, same as readSame, spanText, type IrTree, type NativeRead } from "../helpers/native-ir.mts";
function same(src: string, ast = true): NativeRead {
  const r = readSame(src);
  const g = gate(src) as unknown as { roundTrip: string; nativeAst: string; firstNativeAstDifference: unknown };
  assert.equal(g.roundTrip, "equal");
  if (ast) assert.equal(g.nativeAst, "equal", JSON.stringify(g.firstNativeAstDifference));
  return r;
}
const text = (src: string, r: NativeRead, p: string) => spanText(src, r, p);
const params = (r: NativeRead) => list(obj(list(r.ir.body)[0]).params).map(p => obj(p.type));
const bodyAt = (r: NativeRead, index: number) => obj(list(r.ir.body)[index]);
test("native object, never, symbol and bigint keywords have exact types, spans and no runtime reads",()=>{
  const src="declare function f(a: object,b: never,c: symbol,d: bigint): never;";
  const r=same(src);assert.deepEqual(r.diagnostics,[]);assert.deepEqual(params(r).map((t: IrTree)=>t.kind),["ts.object","ts.never","ts.symbol","ts.bigint"]);assert.equal(obj(bodyAt(r,0).returns).kind,"ts.never");
  for(const [i,t] of ['object','never','symbol','bigint'].entries())assert.equal(text(src,r,`/body/0/params/${i}/type`),t);
  assert.equal(text(src,r,"/body/0/returns"),"never");assert.deepEqual(r.links,[]);assert.deepEqual((operations(r.ir) as {action:string}[]).filter(e=>e.action==="read"),[]);
});
test("atomic types preserve TypeScript assignability diagnostics",()=>{
  const valid=same("const o: object = {}; const s: symbol = Symbol(); const big: bigint = 1n; function fail(): never {throw Error(\"x\");}",false);assert.deepEqual(valid.diagnostics,[]);
  const bad=same("const o: object = 1; const n: never = 1; const s: symbol = 1; const big: bigint = 1;");assert.deepEqual(bad.diagnostics.map(d=>d.code),[2322,2322,2322,2322]);
});
test("literal types retain raw string, numeric sign/radix/separator, bigint, boolean and template tokens",()=>{
  const src='declare function f(a: "a\\n", b: \'headers\', c: -0, d: -0x10, e: 1_000.5e+2, f: -2n, g: true, h: false, i: `hi`): void;';
  const r=same(src);assert.deepEqual(r.diagnostics,[]);const exp=[["string",'"a\\n"'],["string","'headers'"],["number","-0"],["number","-0x10"],["number","1_000.5e+2"],["bigint","-2n"],["boolean","true"],["boolean","false"],["template","`hi`"]];assert.deepEqual(params(r),exp.map(([form,text])=>({kind:"ts.literal",form,text})));for(let i=0;i<exp.length;i++)assert.equal(text(src,r,`/body/0/params/${i}/type`),exp[i][1]);assert.deepEqual(r.links,[]);assert.deepEqual((operations(r.ir) as {action:string}[]).filter(e=>e.action==="read"),[]);
  const valid=same('const a: "x" = "x"; const b: true = true; const c: 1 = 1;');assert.deepEqual(valid.diagnostics,[]);const bad=same('const a: "x" = "z"; const b: true = false; const c: 1 = 2;');assert.deepEqual(bad.diagnostics.map(d=>d.code),[2322,2322,2322]);
});
test("tuples preserve ordered elements, labels, optional/rest modifiers and readonly grouping",()=>{
  const src="declare function f<T>(a: [T[], T], b: [name: string, count?: number, ...rest: boolean[]], c: [number?, ...string[]], d: readonly [name: string, count?: number], e: (readonly [number])[]): void;";
  const r=same(src);assert.deepEqual(r.diagnostics,[]);const [a,b,c,d,e]=params(r);assert.deepEqual(a,{kind:"ts.tuple",elements:[{type:{kind:"list",element:"T"}},{type:"T"}]});assert.deepEqual(b,{kind:"ts.tuple",elements:[{label:"name",type:"string"},{label:"count",optional:true,type:"number"},{label:"rest",rest:true,type:{kind:"list",element:"boolean"}}]});assert.deepEqual(c,{kind:"ts.tuple",elements:[{optional:true,type:"number"},{rest:true,type:{kind:"list",element:"string"}}]});assert.deepEqual(d,{kind:"ts.readonly_tuple",type:{kind:"ts.tuple",elements:[{label:"name",type:"string"},{label:"count",optional:true,type:"number"}]}});assert.deepEqual(e,{kind:"list",element:{kind:"ts.paren",type:{kind:"ts.readonly_tuple",type:{kind:"ts.tuple",elements:[{type:"number"}]}}}});const outer=same("function f(a:(readonly [number])[]):void{}");assert.deepEqual(params(outer)[0],{kind:"list",element:{kind:"ts.readonly_tuple",type:{kind:"ts.tuple",elements:[{type:"number"}]}}});
  assert.equal(text(src,r,"/body/0/params/0/type"),"[T[], T]");assert.equal(text(src,r,"/body/0/params/0/type/elements/0"),"T[]");assert.equal(text(src,r,"/body/0/params/2/type/elements/0"),"number?");assert.equal(text(src,r,"/body/0/params/2/type/elements/1"),"...string[]");
  const base="/body/0/params/1/type";assert.equal(text(src,r,base+"/elements/0"),"name: string");assert.equal(text(src,r,base+"/elements/1"),"count?: number");assert.equal(text(src,r,base+"/elements/2"),"...rest: boolean[]");assert.equal(text(src,r,"/body/0/params/3/type"),"readonly [name: string, count?: number]");assert.equal(text(src,r,"/body/0/params/3/type/type"),"[name: string, count?: number]");assert.deepEqual(r.links,[]);assert.deepEqual((operations(r.ir) as {action:string}[]).filter(e=>e.action==="read"),[]);
});
test("tuple and readonly assignability and invalid modifier order retain compiler diagnostics",()=>{
  const good=same('const a: [name: string, count?: number, ...rest: boolean[]] = ["x", 2, true]; const b: [number?, ...string[]] = []; const c: readonly [number, string] = [1, "x"];');assert.deepEqual(good.diagnostics,[]);
  const bad=same('const a: [name: string, count?: number, ...rest: boolean[]] = ["x", 2, "bad"]; const b: [number, string] = [1]; const c: readonly [number, string] = [1, "x"]; c[0] = 2;');assert.deepEqual(bad.diagnostics.map(d=>d.code),[2322,2322,2540]);
  const invalid=same('declare function bad(a: [x?: number, y: string], b: [...number[], ...string[]]): void;');assert.deepEqual(invalid.diagnostics.map(d=>d.code),[1257,1265]);
});
test("compiler-diagnosed compact invalid tuple forms stay exact opaque; valid variadic rest is structured",()=>{
  const types=[ ["[foo?:string, ...rest:number[], bar:boolean]",1257], ["[...foo?:string[]]",5085], ["[...number[], x?:number]",1266], ["readonly [...foo?:string[]]",5085], ["[...number[], ...string[]]",1265] ];
  for(const [type,code] of types){const src=`declare function f(a:${type}):void;`;const r=same(src);assert.ok(r.diagnostics.some(d=>d.code===code));const node=params(r)[0];assert.ok(node);assert.equal(node.kind,"opaque");assert.equal(node.text,type);assert.equal(text(src,r,"/body/0/params/0/type"),type);}
  const valid=same("declare function f<T extends any[]>(a:[...T, x?:number], b:[...T, ...T]):void;");assert.deepEqual(valid.diagnostics,[]);assert.ok(params(valid).every((t: IrTree)=>t.kind==="ts.tuple"));
});
test("intersections preserve precedence in arrays, key operators, unions and generic arguments",()=>{
  const src="interface A {x:number;} interface B {y:string;} declare function f(a:(A & B)[], b:keyof (A & B), c:A & B | null, d:A & (B | null), e:Array<(A & B)>, f:readonly (A & B)[]): void;";
  const r=same(src);assert.deepEqual(r.diagnostics,[]);const ts=list(bodyAt(r,2).params).map(p=>p.type),i={kind:"ts.intersection",types:["A","B"]};assert.deepEqual(ts[0],{kind:"list",element:{kind:"ts.paren",type:i}});const outer=same("interface A {x:number;} interface B {y:string;} function f(a:(A&B)[]):void{}");assert.deepEqual(obj(list(bodyAt(outer,2).params)[0]).type,{kind:"list",element:i});assert.deepEqual(ts[1],{kind:"ts.keyof",type:{kind:"ts.paren",type:i}});assert.deepEqual(ts[2],{kind:"nullable",inner:i});assert.deepEqual(ts[3],{kind:"ts.intersection",types:["A",{kind:"ts.paren",type:{kind:"nullable",inner:"B"}}]});assert.deepEqual(ts[4],{kind:"ts.generic",name:"Array",args:[{kind:"ts.paren",type:i}]});assert.deepEqual(ts[5],{kind:"ts.readonly",element:{kind:"ts.paren",type:i}});assert.equal(text(src,r,"/body/2/params/1/type/type/type"),"A & B");assert.deepEqual(r.links,[]);
  const good=same('interface A { x:number; } interface B { y:string; } const a: A & B = {x:1,y:"x"};');assert.deepEqual(good.diagnostics,[]);const bad=same('interface A { x:number; } interface B { y:string; } const a: A & B = {x:1};');assert.ok(bad.diagnostics.some((d: {code:number})=>d.code===2322));
});
test("new native type variants require v2, refuse portable output and reject malformed shape",()=>{
  for(const [src,k] of [["declare function f(x:object):void;","object"],["declare function f(x:never):void;","never"],["declare function f(x:symbol):void;","symbol"],["declare function f(x:bigint):void;","bigint"],["declare function f(x:'a'):void;","literal"],["declare function f(x:[number]):void;","tuple"],["declare function f(x:readonly [number]):void;","readonly_tuple"],["declare function f(x:A & B):void;","intersection"]]){const r=same(src),doc=JSON.parse(serializeIR(r.ir).code);assert.equal(doc.version,2);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,r.ir);assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);const out=convert({from:"ts",source:src},{target:["ts","py","lira"]});assert.deepEqual(out.files.map(f=>f.target),["ts"]);for(const target of ["py","lira"])assert.ok(out.issues.some(i=>i.target===target&&i.keyword==="ts.type."+k&&i.blocking));
}
  const doc=JSON.parse(serializeIR(importTypeScript("declare function f(x:[number]):void;").ir).code);for(const bad of [{kind:"ts.literal",form:"number",text:"1; const x=2"},{kind:"ts.tuple",elements:[{type:"number",optional:false}]},{kind:"ts.readonly_tuple",type:"number"},{kind:"ts.intersection",types:["number"]}]){const d=structuredClone(doc);d.ir.body[0].params[0].type=bad;const r=convert({from:"json",source:JSON.stringify(d)},{target:"ts"});assert.equal(r.ok,false);assert.equal(r.files.length,0);}
});
const ROOTS: Record<string, [number, number, string][]> = {"ky-merge":[[631,640,"ts.literal"],[772,781,"ts.literal"],[108,114,"ts.object"]],"vscode-arrays":[[854,862,"ts.tuple"],[23234,23239,"ts.never"]]};
test("frozen native type roots are structured at authentic ranges",{skip:!process.env.LIRA_FROZEN_CACHE},t=>{
  const cache = process.env.LIRA_FROZEN_CACHE;
  assert.ok(cache);
  const m = checkManifest(JSON.parse(fs.readFileSync(new URL("../frozen/typescript-slices.json", import.meta.url), "utf8"))) as { slices: { id: string; commit: string }[] };
  let count = 0;
  for (const s of m.slices) {
    const read = (f: string) => fs.readFileSync(path.join(cache, s.id, s.commit, ...f.split("/")));
    const loaded = loadSlice(s, read) as { refused: unknown[]; files: Record<string, string> };
    assert.deepEqual(loaded.refused, []);
    const report = measureSlice(s, read) as { files: { roundTrip: string }[]; graphRoundTrip: { status: string }; diagnostics: { canonical: { status: string } } };
    assert.ok(report.files.every(f => f.roundTrip === "equal"));
    assert.equal(report.graphRoundTrip.status, "equal");
    assert.equal(report.diagnostics.canonical.status, "equal");
    for (const [start, end, kind] of ROOTS[s.id] ?? []) {
      const matches = Object.entries(loaded.files).flatMap(([file, source]) => {
        const a = importTypeScript(source) as unknown as NativeRead;
        return Object.entries(a.spans).filter(([p, v]) => v.start === start && v.end === end && at(a.ir, p).kind === kind).map(([p]) => ({ file, p, text: source.slice(start, end) }));
      });
      assert.equal(matches.length, 1);
      count++;
      t.diagnostic(JSON.stringify(matches[0]));
    }
  }
  assert.equal(count, 5);
});
