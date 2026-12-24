// LIRA-124: execute authored examples only; read frozen upstream source as data.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript, importJSON, serializeIR, operations } from "../../tools/bidirectional/index.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";
import { checkManifest, loadSlice, measureSlice } from "../../tools/ts_project_gate.mjs";
const at=(r,p)=>p.split("/").slice(1).reduce((v,k)=>v?.[k],r);
const text=(source,r,p)=>source.slice(r.spans[p].start,r.spans[p].end);
function same(source){const a=importTypeScript(source),t=roundTrip(source);assert.ok(t.ok,JSON.stringify(t.errors));const b=importTypeScript(t.code);assert.deepEqual(a.ir,b.ir);assert.deepEqual(a.links,b.links);assert.deepEqual(a.diagnostics.map(d=>[d.code,d.message]),b.diagnostics.map(d=>[d.code,d.message]));return {...a,code:t.code};}
function runBoth(source,exercise){const r=same(source);assert.deepEqual(r.diagnostics,[]);for(const code of [source,r.code]){const e={};new Function("exports",ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(e);exercise(e);}return r;}
test("nullish coalescing distinguishes falsy values, conditional RHS and logical grouping",()=>{
  const source="export function coalesce(a:any, right:()=>any) { return a ?? right(); } export function grouping(a:any,b:any,c:any) { return [(a ?? b) || c, a ?? (b || c), (a && b) ?? c, a && (b ?? c)]; }";
  const r=runBoth(source,({coalesce,grouping})=>{let count=0;const next=()=>{count++;return 9;};for(const v of [0,false,"",NaN])assert.ok(Object.is(coalesce(v,next),v));assert.equal(count,0);assert.equal(coalesce(null,next),9);assert.equal(coalesce(undefined,next),9);assert.equal(count,2);assert.deepEqual(grouping(0,7,5),[5,0,0,0]);assert.deepEqual(grouping(null,7,5),[7,7,5,null]);});
  const p="/body/0/body/0/value";assert.equal(at(r.ir,p).kind,"ts.nullish");assert.equal(text(source,r,p),"a ?? right()");assert.deepEqual(r.links.filter(l=>l.at.startsWith(p)).map(l=>[l.name,l.binding]),[["a","/body/0/params/0"],["right","/body/0/params/1"]]);const events=operations(r.ir).filter(e=>e.at.startsWith(p));assert.ok(events.some(e=>e.action==="call"&&e.conditional===true));assert.ok(events.some(e=>e.name==="a"&&!e.conditional));
});
test("invalid nullish-logical mixtures preserve TS5076 without repairing syntax",()=>{
  for(const src of ["const x = a ?? b || c;","const x = a && b ?? c;","const x = a || b ?? c;","const x = a ?? b && c;"]){const r=same(src);assert.equal(r.ir.body[0].init.kind,"opaque");assert.ok(r.diagnostics.some(d=>d.code===5076));assert.equal(gate(src).roundTrip,"equal");}
});
test("native in evaluates both operands before coercion and rejects primitive RHS",()=>{
  const source="export function has(k:()=>any, rhs:()=>any):boolean { return k() in rhs(); }";
  const r=runBoth(source,({has})=>{const log=[];const key={ [Symbol.toPrimitive](){log.push("coerce");return "x";} };const k=()=>{log.push("key");return key;};const rhs=()=>{log.push("rhs");return new Proxy({x:1},{has(t,p){log.push("has:"+String(p));return Reflect.has(t,p);}});};assert.equal(has(k,rhs),true);assert.deepEqual(log,["key","rhs","coerce","has:x"]);log.length=0;assert.throws(()=>has(k,()=>{log.push("rhs");return 3;}),TypeError);assert.deepEqual(log,["key","rhs"]);assert.equal(has(()=>Symbol.for("s"),()=>({[Symbol.for("s")]:1})),true);assert.equal(has(()=>"inherited",()=>Object.create({inherited:true})),true);});
  const p="/body/0/body/0/value";assert.equal(at(r.ir,p).kind,"ts.in");assert.equal(text(source,r,p),"k() in rhs()");assert.deepEqual(r.links.map(l=>[l.name,l.binding]),[["k","/body/0/params/0"],["rhs","/body/0/params/1"]]);assert.deepEqual(operations(r.ir).filter(e=>e.action==="call").map(e=>e.name),["k","rhs"]);
});
test("object spread and computed keys preserve own-key enumeration, getter order, and prototype syntax",()=>{
  const source="export function make(src:any, proto:any, key:()=>any, value:()=>any, shorthand:any, protoKey:string) { return { __proto__: proto, z: 0, ...src, [key()]: value(), shorthand, [protoKey]: 8, 'quoted': 1, 3: 4 }; }";
  const r=runBoth(source,({make})=>{const log=[];const symbol=Symbol("symbol"), p={inherited:true};const src={};Object.defineProperties(src,{2:{enumerable:true,get(){log.push("get:2");return 2;}},a:{enumerable:true,get(){log.push("get:a");return 3;}},secret:{enumerable:false,get(){throw Error("hidden getter");}},[symbol]:{enumerable:true,get(){log.push("get:symbol");return 5;}}});const key=()=>{log.push("key");return {[Symbol.toPrimitive](){log.push("convert");return "a";}};};const value=()=>{log.push("value");return 7;};const out=make(src,p,key,value,10,"__proto__");assert.deepEqual(log,["get:2","get:a","get:symbol","key","convert","value"]);assert.equal(Object.getPrototypeOf(out),p);assert.equal(out.__proto__,8);assert.equal(out.a,7);assert.equal(out[symbol],5);assert.equal(out.shorthand,10);assert.deepEqual(Reflect.ownKeys(out),["2","3","z","a","shorthand","__proto__","quoted",symbol]);assert.equal(Object.getOwnPropertyDescriptor(out,"__proto__").value,8);assert.equal(Object.hasOwn(out,"secret"),false);});
  const p="/body/0/body/0/value", obj=at(r.ir,p);assert.equal(obj.kind,"ts.object");assert.deepEqual(obj.properties.map(x=>x.property),["named","named","spread","computed","shorthand","computed","named","named"]);assert.equal(text(source,r,p+"/properties/2"),"...src");assert.equal(text(source,r,p+"/properties/3"),"[key()]: value()");assert.equal(text(source,r,p+"/properties/3/key"),"key()");assert.equal(text(source,r,p+"/properties/0/key"),"__proto__");assert.deepEqual(r.links.map(l=>[l.name,l.binding]),[["proto","/body/0/params/1"],["src","/body/0/params/0"],["key","/body/0/params/2"],["value","/body/0/params/3"],["shorthand","/body/0/params/4"],["protoKey","/body/0/params/5"]]);assert.ok(!operations(r.ir).some(e=>["write","assign","set"].includes(e.action)));assert.deepEqual(operations(r.ir).filter(e=>e.action==="call").map(e=>e.name),["key","value"]);
});
test("spread primitives and nullish values remain native copies; duplicate diagnostics are not hidden",()=>{
  const src="export function copy(x:any) { return {...x}; }";
  runBoth(src,({copy})=>{assert.deepEqual(copy(null),{});assert.deepEqual(copy(undefined),{});assert.deepEqual(copy(42),{});assert.deepEqual(copy("ab"),{"0":"a","1":"b"});});
  const duplicate=same('const o={__proto__:null,["__proto__"]:8};');
  assert.ok(duplicate.diagnostics.some(d=>d.code===1117));
  const refused=roundTrip("const o={__proto__:null,['__proto__']:8};");assert.equal(refused.ok,false);assert.ok(refused.errors.some(e=>e.code==="diagnostics-changed"));
});
test("nullish constructor defaults keep real parameter-property semantics and links",()=>{
  const source="export class A { constructor(public x:number|null, public y:number = x ?? 1) {} }";
  const r=runBoth(source,({A})=>{assert.deepEqual(Object.keys(new A(null)),["x","y"]);assert.equal(new A(null).y,1);assert.equal(new A(0).y,0);assert.equal(new A(7,3).y,3);});
  const p="/body/0/members/0/params/1/default";assert.equal(at(r.ir,p).kind,"ts.nullish");assert.equal(text(source,r,p),"x ?? 1");assert.ok(r.links.some(l=>l.at===p+"/left"&&l.binding==="/body/0/members/0/params/0"));
});
test("native object expression arrow bodies remain expressions including nested callbacks",()=>{
  const source="export const copy = (o:any) => ({...o}); export function outer(o:any) { return {...o, f:()=>({...o})}; }";
  const r=runBoth(source,({copy,outer})=>{const o={x:1};const c=copy(o);assert.deepEqual(c,o);assert.notEqual(c,o);const result=outer(o);assert.equal(result.x,1);assert.deepEqual(result.f(),o);assert.notEqual(result.f(),o);});
  assert.equal(r.ir.body[0].init.expression.kind,"ts.object");
  assert.equal(r.ir.body[1].body[0].value.properties[1].value.expression.kind,"ts.object");
});
test("standalone proto setter is native; computed and shorthand proto are own properties",()=>{
  const source="export function make(p:any, __proto__:any) { return [{__proto__:p}, {['__proto__']:p}, {...p,__proto__}, {'__proto__':p}]; }";
  runBoth(source,({make})=>{const p={x:1};const [a,b,c,d]=make(p,7);assert.equal(Object.getPrototypeOf(a),p);assert.equal(Object.hasOwn(a,"__proto__"),false);assert.equal(Object.getPrototypeOf(b),Object.prototype);assert.equal(b.__proto__,p);assert.equal(c.__proto__,7);assert.equal(Object.getPrototypeOf(d),p);});
  const m=same("const o = {...a, get x(){ return 1; }};");assert.equal(m.ir.body[0].init.kind,"opaque");
});
test("native value variants require v2, refuse portable output and reject malformed shape",()=>{
  for(const [src,k] of [["const o={...a,[k]:v}","ts.object"],["const x=a??b","ts.nullish"],["const x=k in o","ts.in"]]){const r=same(src),doc=JSON.parse(serializeIR(r.ir).code);assert.equal(doc.version,2);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,r.ir);assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);const out=convert({from:"ts",source:src},{target:["ts","py","lira"]});assert.deepEqual(out.files.map(f=>f.target),["ts"]);for(const target of ["py","lira"])assert.ok(out.issues.some(i=>i.target===target&&i.keyword===k&&i.blocking));}
  const doc=JSON.parse(serializeIR(importTypeScript("const a={...o,[k]:v}").ir).code);for(const bad of [{property:"spread",key:{kind:"ref",name:"k"},value:{kind:"ref",name:"o"}},{property:"named",key:{form:"name",text:"x:y"},value:{kind:"ref",name:"o"}},{property:"shorthand",value:{kind:"literal",type:"number",value:2}}]){const d=structuredClone(doc);d.ir.body[0].init.properties[0]=bad;const r=convert({from:"json",source:JSON.stringify(d)},{target:"ts"});assert.equal(r.ok,false);assert.equal(r.files.length,0);}
});
const ROOTS={"ky-merge":[[1235,1259,"ts.nullish"],[1261,1285,"ts.nullish"],[2139,2157,"ts.in"],[2235,2265,"ts.object"]],"immer-common":[[4791,4800,"ts.object"]]};
test("frozen object and value expression roots retain their exact authentic ranges",{skip:!process.env.LIRA_FROZEN_CACHE},t=>{const m=checkManifest(JSON.parse(fs.readFileSync(new URL("../frozen/typescript-slices.json",import.meta.url),"utf8")));let count=0;for(const s of m.slices){const read=f=>fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,s.id,s.commit,...f.split("/")));const loaded=loadSlice(s,read);assert.deepEqual(loaded.refused,[]);const report=measureSlice(s,read);assert.ok(report.files.every(f=>f.roundTrip==="equal"));assert.equal(report.graphRoundTrip.status,"equal");assert.equal(report.diagnostics.canonical.status,"equal");for(const [start,end,kind] of ROOTS[s.id]??[]){const matches=Object.entries(loaded.files).flatMap(([file,source])=>{const a=importTypeScript(source);return Object.entries(a.spans).filter(([p,v])=>v.start===start&&v.end===end&&at(a.ir,p)?.kind===kind).map(([p])=>({file,p,text:source.slice(start,end)}));});assert.equal(matches.length,1);count++;t.diagnostic(JSON.stringify(matches[0]));}}assert.equal(count,5);});
