// Actual fixed native compiler oracle over authored supplied maps only.
// Graph cycles do not prove JavaScript execution, initialization or live values.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compareNativeImports,resolveProject,roundTrip} from '@mmilad/lira/typescript';
const compiler={module:'NodeNext',moduleResolution:'NodeNext',strict:true,target:'ES2022'};
const only=a=>{assert.equal(a.length,1,JSON.stringify(a));return a[0];};
const binding=(r,from,name)=>only(r.bindings.filter(b=>b.from===from&&b.name===name));
const terminal=(map,file,prefix,end='}',from=0)=>{const source=map[file],start=source.indexOf(prefix,from);assert.ok(start>=0,prefix);const stop=source.indexOf(end,start);assert.ok(stop>=start);return {file,start,end:stop+end.length};};
const exact=(r,map,from,name,file,prefix,path,end='}')=>{const b=binding(r,from,name),d=terminal(map,file,prefix,end);assert.deepEqual([b.status,b.reason,b.relation,b.native.state,b.native.declarations,b.matched],['verified',null,'exact','resolved',[d],d]);assert.deepEqual(b.virtual.declaration,{...d,path});const m=only(r.virtual.modules.filter(m=>m.file===file)),span=m.spans[path];assert.deepEqual([span.start,span.end],[d.start,d.end]);assert.equal(map[file].slice(d.start,d.end),map[file].slice(span.start,span.end));assert.equal(b.native.diagnostics.length,0);return b;};
const noLink=(r,from,name,state,reason,nativeState)=>{const b=binding(r,from,name);assert.deepEqual([b.virtual.state,b.reason,b.native.state],[state,reason,nativeState]);assert.equal(b.virtual.declaration,undefined);assert.equal(b.matched,undefined);assert.equal(b.virtual.origin,undefined);assert.ok(!r.virtual.links.some(l=>l.from===from&&l.name===name));return b;};
const codes=r=>r.diagnostics.map(d=>[d.file,d.code,d.text]);
const cycles=r=>r.virtual.issues.filter(i=>i.code==='import-cycle').map(i=>[i.file,i.cycle,i.blocking]);
const diagIdentity=r=>r.diagnostics.map(d=>[d.file,d.code,d.category,d.message,d.text]);
function evidenceIdentity(r){return {edges:r.edges.map(e=>[e.from,e.specifier,e.kind,e.typeOnly,e.native.status,e.native.file,e.native.mode,e.native.diagnostics,e.virtual.status,e.virtual.to,e.virtual.path,e.virtual.declarationOnly,e.status,e.reason]),bindings:r.bindings.map(b=>[b.from,b.name,b.imported,b.binding,b.typeOnly,b.native.state,b.native.module,b.native.declarations.map(d=>d.file),b.native.diagnostics,b.virtual.state,b.virtual.to,b.virtual.origin,b.virtual.declaration?.file,b.virtual.declaration?.path,b.virtual.module,b.virtual.declarationOnly,b.status,b.reason,b.relation,b.matched?.file]),omissions:r.omissions.map(o=>[o.from,o.specifier,o.diagnostics]),counts:r.counts};}
function phases(sources,exercise,{resolution,entry='use.ts'}={}){
 const files={...sources,'package.json':'{"type":"module"}'},generated={};for(const [file,source] of Object.entries(sources)){const t=roundTrip(source);assert.ok(t.ok,file+':'+JSON.stringify(t.errors));assert.ok(t.code);generated[file]=t.code;}
 generated['package.json']=files['package.json'];const opts={compiler,entry,...(resolution?{resolution}:{})},run=map=>{const r=compareNativeImports({...opts,files:map});assert.equal(r.status,'measured');assert.deepEqual(r.issues,[]);assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);const supplied=Object.fromEntries(Object.entries(map).filter(([f])=>resolution||f!=='package.json'));const v=resolveProject({files:supplied,entry,...(resolution?{resolution}:{})});assert.deepEqual(r.virtual,v);for(const d of r.diagnostics)assert.equal(map[d.file].slice(d.start,d.end),d.text);for(const b of r.bindings)if(b.virtual.state!=='linked')assert.equal(b.virtual.declaration,undefined);exercise(r,map);return r;};
 const a=run(files),b=run(generated);assert.deepEqual(diagIdentity(a),diagIdentity(b));assert.deepEqual(evidenceIdentity(a),evidenceIdentity(b));assert.deepEqual(a.virtual.edges,b.virtual.edges);assert.deepEqual(a.virtual.links,b.virtual.links);assert.deepEqual(a.virtual.issues,b.virtual.issues);assert.deepEqual(a.virtual.reachable,b.virtual.reachable);assert.deepEqual(a.virtual.modules.map(m=>[m.file,m.ir,m.links]),b.virtual.modules.map(m=>[m.file,m.ir,m.links]));
}

test('native compiler terminal origins and conservative cycle outcomes match on original and checked reprint maps',()=>{
 // A two-node runtime star cycle with exactly one terminal per name, plus a
 // genuinely absent export. Both records retain exact declaration spans.
 phases({'a.ts':'export * from "./b.js"; export function a(){return 1;}','b.ts':'export * from "./a.js"; export function b(){return 2;}','use.ts':'import {a,b,none} from "./b.js";'},(r,map)=>{
  const a=exact(r,map,'use.ts','a','a.ts','export function a','/body/1');assert.deepEqual(a.virtual.origin,{file:'a.ts',declaration:'/body/1',name:'a'});assert.equal(a.virtual.to,'b.ts');exact(r,map,'use.ts','b','b.ts','export function b','/body/1');assert.deepEqual(codes(r),[['use.ts',2305,'none']]);const n=noLink(r,'use.ts','none','not-exported','native-export-missing','export-missing');assert.equal(n.status,'missing');assert.deepEqual(n.native.declarations,[]);assert.deepEqual(cycles(r),[['a.ts',['a.ts','b.ts'],false]]);assert.deepEqual(r.virtual.reachable,['a.ts','b.ts','use.ts']);assert.deepEqual(r.omissions,[]);
 });
 // Named import and re-export aliases through a cycle: module edges alone
 // do not identify terminal declarations; verify each lane and target.
 phases({'a.ts':'export {type T,v} from "./b.js"; export function w(){return 2;}','b.ts':'export {w} from "./a.js"; export function v(){return 1;} export interface T {a:number}','use.ts':'import {v,w,type T} from "./a.js";'},(r,map)=>{
  for(const [from,name,file,prefix,path,type] of [['a.ts','T','b.ts','export interface T','/body/2',true],['a.ts','v','b.ts','export function v','/body/1',false],['b.ts','w','a.ts','export function w','/body/1',false],['use.ts','v','b.ts','export function v','/body/1',false],['use.ts','w','a.ts','export function w','/body/1',false],['use.ts','T','b.ts','export interface T','/body/2',true]])assert.equal(exact(r,map,from,name,file,prefix,path).typeOnly,type);
  assert.deepEqual(r.diagnostics,[]);assert.deepEqual(r.omissions,[]);assert.deepEqual(r.counts.bindings,{verified:6,mismatch:0,missing:0,unverified:0});assert.deepEqual(cycles(r),[['a.ts',['a.ts','b.ts'],false]]);
 });
 // A pure named cycle has no terminal origin; compiler circular-alias
 // diagnostic remains distinct from the virtual nonblocking cycle outcome.
 phases({'a.ts':'export {x} from "./b.js";','b.ts':'export {x} from "./a.js";','use.ts':'import {x} from "./a.js";'},(r)=>{
  assert.deepEqual(codes(r),[['a.ts',2303,'x']]);for(const file of ['a.ts','b.ts','use.ts']){const b=noLink(r,file,'x','cycle','virtual-cycle','alias-unresolved');assert.equal(b.status,'unverified');assert.deepEqual(b.native.declarations,[]);}assert.deepEqual(r.virtual.links,[]);assert.deepEqual(cycles(r),[['a.ts',['a.ts','b.ts'],false]]);assert.deepEqual(r.omissions,[]);
 });
 // Same exported name from two star routes. The checker may recover a
 // declaration (y); TS2308 makes that choice non-unique. No virtual link.
 phases({'a.ts':'export * from "./b.js";export * from "./x.js";','b.ts':'export * from "./a.js";export * from "./y.js";','x.ts':'export function f(){return 1;}','y.ts':'export function f(){return 2;}','use.ts':'import {f} from "./a.js";'},(r,map)=>{
  assert.deepEqual(codes(r),[['a.ts',2308,'export * from "./x.js";'],['b.ts',2308,'export * from "./y.js";']]);const b=noLink(r,'use.ts','f','ambiguous','virtual-ambiguous','resolved');assert.equal(b.status,'unverified');assert.deepEqual(b.native.declarations,[terminal(map,'y.ts','export function f')]);assert.deepEqual(r.virtual.links,[]);
 });
 // Two duplicate terminal declarations in one cyclic module: preserve
 // both compiler spans, never select one as a verified virtual origin.
 phases({'a.ts':'export * from "./b.js"; export function f(){return 1;} export function f(){return 2;}','b.ts':'export * from "./a.js";','use.ts':'import {f} from "./b.js";'},(r,map)=>{
  assert.deepEqual(codes(r),[['a.ts',2323,'f'],['a.ts',2393,'f'],['a.ts',2323,'f'],['a.ts',2393,'f']]);const b=noLink(r,'use.ts','f','ambiguous','virtual-ambiguous','resolved'),first=terminal(map,'a.ts','export function f');assert.deepEqual(b.native.declarations,[first,terminal(map,'a.ts','export function f','}',first.end)]);assert.equal(b.status,'unverified');assert.deepEqual(r.virtual.links,[]);assert.ok(r.virtual.issues.some(i=>i.code==='duplicate-export'&&i.file==='a.ts'));
 });
 // Omitted competing route: native finds one declaration, virtual remains
 // unresolved because an unavailable star might contain another origin.
 phases({'a.ts':'export * from "./b.js"; export * from "./gone.js";','b.ts':'export * from "./a.js"; export function f(){return 1;}','use.ts':'import {f,missing} from "./a.js";'},(r,map)=>{
  assert.deepEqual(codes(r),[['a.ts',2307,'"./gone.js"'],['use.ts',2305,'missing']]);const b=noLink(r,'use.ts','f','unresolved','virtual-unresolved-hop','resolved');assert.deepEqual(b.native.declarations,[terminal(map,'b.ts','export function f')]);assert.deepEqual(noLink(r,'use.ts','missing','unresolved','virtual-unresolved-hop','export-missing').native.declarations,[]);const o=only(r.omissions),d=terminal(map,'a.ts','export * from "./gone.js"',';');assert.deepEqual(o,{from:d.file,specifier:'./gone.js',start:d.start,end:d.end,diagnostics:[2307]});assert.deepEqual(r.virtual.links,[]);assert.deepEqual(r.virtual.reachable,['a.ts','b.ts','use.ts']);
 });
 // Namespace cycles identify modules, not invented member declarations.
 phases({'a.ts':'export * as b from "./b.js";','b.ts':'export * as a from "./a.js";','use.ts':'import {b} from "./a.js";import * as ns from "./b.js";'},r=>{
  for(const [from,name,target]of [['a.ts','b','b.ts'],['b.ts','a','a.ts'],['use.ts','b','b.ts'],['use.ts','ns','b.ts']]){const b=binding(r,from,name);assert.deepEqual([b.status,b.relation,b.native.module,b.virtual.module,b.native.declarations,b.virtual.declaration,b.matched],['verified','module',target,target,[],undefined,undefined]);}assert.deepEqual(r.diagnostics,[]);assert.deepEqual(cycles(r),[['a.ts',['a.ts','b.ts'],false]]);
 });
 // Type-only cycles and value-lane rejection are distinct from syntactic
 // runtime edges. TypeScript's recovery of unused value import is not proof
 // of a valid value link; explicitly assert the virtual refusal.
 phases({'a.ts':'export type * as b from "./b.js";','b.ts':'export type * as a from "./a.js";','use.ts':'import type {b} from "./a.js";import {b as wrong} from "./a.js";'},r=>{
  for(const [from,name,target]of [['a.ts','b','b.ts'],['b.ts','a','a.ts'],['use.ts','b','b.ts']]){const b=binding(r,from,name);assert.deepEqual([b.status,b.relation,b.typeOnly,b.native.module,b.virtual.module],['verified','module',true,target,target]);}const wrong=noLink(r,'use.ts','wrong','type-as-value','virtual-type-as-value','resolved');assert.equal(wrong.native.module,'b.ts');assert.equal(wrong.status,'unverified');assert.deepEqual(r.diagnostics,[]);assert.deepEqual(cycles(r),[]);assert.deepEqual(r.virtual.reachable,['a.ts','use.ts']);
 });
 // A closed type-only star cycle still reaches both actual type declarations
 // through the compiler, with no syntactic runtime reach or cycle.
 phases({'a.ts':'export type * from "./b.js"; export interface A {a:number}','b.ts':'export type * from "./a.js"; export interface B {b:number}','use.ts':'import type {A,B} from "./b.js";'},(r,map)=>{
  for(const name of ['A','B']){const b=exact(r,map,'use.ts',name,`${name.toLowerCase()}.ts`,`export interface ${name}`,'/body/1');assert.equal(b.typeOnly,true);}assert.ok(r.edges.every(e=>e.typeOnly&&e.status==='verified'));assert.deepEqual(r.virtual.reachable,['use.ts']);assert.deepEqual(cycles(r),[]);assert.deepEqual(r.diagnostics,[]);
 });
 // A self-re-export with no terminal has its own cycle identity; actual
 // checker circular alias refusal, no fabricated self declaration.
 phases({'a.ts':'export {x} from "./a.js";','use.ts':'import {x} from "./a.js";'},r=>{
  assert.deepEqual(codes(r),[['a.ts',2303,'x']]);for(const f of ['a.ts','use.ts'])assert.deepEqual(noLink(r,f,'x','cycle','virtual-cycle','alias-unresolved').native.declarations,[]);assert.deepEqual(cycles(r),[['a.ts',['a.ts'],false]]);assert.deepEqual(r.virtual.links,[]);
 });
 // Declaration-only external dependency syntax is allowed to carry value
 // names but never establishes runtime providers or a runtime cycle.
 phases({'a.d.ts':'export * from "./b.js";export declare function a():number;','b.d.ts':'export * from "./a.js";export declare function b():number;','use.ts':'import {a,b} from "./b.js";'},(r,map)=>{
  for(const name of ['a','b']){const b=exact(r,map,'use.ts',name,`${name}.d.ts`,`export declare function ${name}`,'/body/1',';');assert.equal(b.typeOnly,false);assert.equal(b.virtual.declarationOnly,true);}assert.ok(r.edges.every(e=>e.status==='verified'&&e.virtual.declarationOnly===true));assert.ok(r.virtual.links.every(l=>l.declarationOnly));assert.deepEqual(cycles(r),[]);assert.deepEqual(r.virtual.reachable,['use.ts']);assert.deepEqual(r.diagnostics,[]);assert.deepEqual(r.omissions,[]);
 },{resolution:'NodeNext-declarations'});
});
