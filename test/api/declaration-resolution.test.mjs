import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {resolveProject,compareNativeImports,roundTrip} from '@mmilad/lira/typescript';
import {resolveProject as portableProject} from '@mmilad/lira';
import {measureProject} from '../../tools/ts_project_gate.mjs';
const resolution='NodeNext-declarations';
const compiler={module:'NodeNext',moduleResolution:'NodeNext'};
const typed='export type T=number;';
const read='export declare function read(x: number): number;';
const app=(s,kind='type')=>`import ${kind==='type'?'type ':''}{${kind==='type'?'T':'read'}} from ${JSON.stringify(s)};`;
const run=(files,entry,opts={})=>{const r=compareNativeImports({files,...(entry?{entry}:{}),compiler:{...compiler,...opts},resolution});assert.equal(r.status,'measured',JSON.stringify(r.issues));return r;};
const imported=(r,from,name)=>r.bindings.find(b=>b.from===from&&b.name===name);
function verified(r,from,to,name,mode){
  const e=r.edges.find(e=>e.from===from);assert.equal(e.status,'verified',JSON.stringify(e));assert.equal(e.native.file,to);assert.equal(e.native.mode,mode);assert.equal(e.virtual.to,to);assert.equal(e.virtual.resolutionMode,mode);assert.equal(e.virtual.declarationOnly,true);
  const b=imported(r,from,name);assert.equal(b.status,'verified',JSON.stringify(b));assert.equal(b.relation,'exact');assert.equal(b.virtual.declarationOnly,true);assert.equal(b.matched.file,to);assert.equal(b.virtual.declaration.start,b.matched.start);assert.equal(b.virtual.declaration.end,b.matched.end);return b;
}
test('opt-in declaration resolution proves emitted extension mappings while preserving legacy comparator and receipt contract',()=>{
  const files={'app.mts':app('./dep.js'),'dep.d.ts':typed,'package.json':'{"type":"module"}'};
  const old=compareNativeImports({files,compiler});assert.deepEqual([old.edges[0].native.file,old.edges[0].virtual.status,old.edges[0].status],['dep.d.ts','missing','mismatch']);
  const r=run(files,'app.mts');const b=verified(r,'app.mts','dep.d.ts','T','esm');assert.deepEqual(b.matched,{file:'dep.d.ts',start:0,end:typed.length});assert.deepEqual(r.virtual,resolveProject({files,entry:'app.mts',resolution}));assert.deepEqual(r.virtual.reachable,['app.mts']);assert.equal(r.virtual.links[0].lane,'type');assert.equal(r.virtual.links[0].meaning,'type');assert.equal(r.virtual.modules.find(m=>m.file==='dep.d.ts').declarationOnly,true);
  for(const [from,spec,to,mode]of [['app.mts','./dep.mjs','dep.d.mts','esm'],['app.cts','./dep.cjs','dep.d.cts','cjs'],['app.ts','./dep.cjs','dep.d.cts','esm'],['app.cts','./dep.mjs','dep.d.mts','cjs']]){
    const files={[from]:app(spec),[to]:typed,'package.json':'{"type":"module"}'};const r=run(files,from);assert.deepEqual(r.diagnostics,[]);verified(r,from,to,'T',mode);assert.deepEqual(r.virtual.reachable,[from]);
  }
  const legacyCts=compareNativeImports({files:{'app.cts':app('./dep.cjs'),'dep.d.cts':typed},compiler});assert.equal(legacyCts.status,'refused');assert.ok(legacyCts.issues.every(i=>i.code==='unsupported-native-file'));
  const direct=run({'app.mts':app('./dep.d.ts'),'dep.d.ts':typed},'app.mts');assert.deepEqual(direct.diagnostics,[]);verified(direct,'app.mts','dep.d.ts','T','esm');
  const value=run({'app.mts':app('./dep.d.ts','value'),'dep.d.ts':read},'app.mts');assert.ok(value.diagnostics.some(d=>d.code===2846));verified(value,'app.mts','dep.d.ts','read','esm');assert.deepEqual(value.virtual.reachable,['app.mts']);
});
test('all explicit TypeScript and declaration suffix variants obey pinned source-first substitution without invented runtime targets',()=>{
  const decoys={'dep.d.ts.ts':'export type T=boolean;','dep.js.ts':'export type T=never;'};
  for(const from of ['app.cts','app.mts','app.ts']) for(const ext of ['ts','mts','cts']) for(const suffix of [ext,'d.'+ext]) for(const presence of ['source','declaration','both','neither']){
    const source=`dep.${ext}`,decl=`dep.d.${ext}`;const files={[from]:app('./dep.'+suffix),...(presence!=='neither'?decoys:{})};
    if(presence==='source'||presence==='both')files[source]='export type T=string;';
    if(presence==='declaration'||presence==='both')files[decl]=typed;
    const r=run(files,from);const e=r.edges[0],expected=presence==='source'||presence==='both'?source:presence==='declaration'?decl:null;
    assert.equal(e.native.file??null,expected,JSON.stringify({from,ext,suffix,presence,e}));assert.equal(e.virtual.to,expected);assert.equal(e.status,expected?'verified':'missing');assert.equal(e.virtual.declarationOnly,expected===decl?true:undefined);
    if(expected){const b=imported(r,from,'T');assert.equal(b.status,'verified');assert.deepEqual(b.matched,{file:expected,start:0,end:files[expected].length});assert.equal(b.virtual.declarationOnly,expected===decl?true:undefined);}else assert.equal(r.virtual.links.length,0);
  }
  for(const ext of ['ts','mts','cts'])for(const suffix of [ext,'d.'+ext]){const r=run({'app.cts':app('./dep.'+suffix),['dep.'+suffix+'.ts']:typed});assert.equal(r.edges[0].virtual.status,'unverified');assert.equal(r.edges[0].virtual.to,null);assert.equal(r.virtual.links.length,0);}
  const r=run({'app.cts':app('./dep//'),'dep/index.d.ts':typed},'app.cts');assert.equal(r.edges[0].native.status,'missing');assert.equal(r.edges[0].virtual.status,'unverified');assert.equal(r.edges[0].virtual.to,null);assert.equal(r.virtual.links.length,0);assert.ok(r.diagnostics.some(d=>d.code===2307));
});
test('nearest package type and .mts/.cts format determine CJS extensionless declaration lookup, not guessed ESM paths',()=>{
  const variants=[
    ['app.ts','dep.d.ts',{},'cjs'],['app.cts','dep.d.ts',{'package.json':'{"type":"module"}'},'cjs'],
    ['app.d.cts','dep.d.ts',{'package.json':'{"type":"module"}'},'cjs'],
    ['nested/app.ts','nested/dep.d.ts',{'package.json':'{"type":"module"}','nested/package.json':'{}'},'cjs'],
    ['nested/app.d.ts','nested/dep.d.ts',{'package.json':'{"type":"module"}','nested/package.json':'{"type":"commonjs"}'},'cjs'],
  ];
  for(const [from,to,meta,mode]of variants){const r=run({...meta,[from]:app('./dep'),[to]:typed},from);assert.deepEqual(r.diagnostics,[]);verified(r,from,to,'T',mode);assert.deepEqual(r.virtual.reachable,from.includes('.d.')?[]:[from]);}
  for(const [from,meta]of [['app.mts',{'package.json':'{"type":"commonjs"}'}],['app.ts',{'package.json':'{"type":"module"}'}],['app.d.mts',{'package.json':'{"type":"commonjs"}'}]]){
    const r=run({...meta,[from]:app('./dep'),'dep.d.ts':typed},from);const e=r.edges[0];assert.deepEqual([e.native.status,e.native.mode,e.virtual.status,e.virtual.resolutionMode,e.virtual.reason,e.status],['missing','esm','missing','esm','esm-extension-required','missing']);assert.equal(e.virtual.to,null);assert.equal(r.virtual.links.length,0);if(!from.includes('.d.'))assert.ok(r.diagnostics.some(d=>[2834,2835].includes(d.code)));else assert.equal(r.diagnostics.length,0,'skipLibCheck is not evidence that the declaration dependency resolved');
  }
  const attribute=run({'app.mts':'import type {T} from "./dep" with {"resolution-mode":"require"};','dep.d.ts':typed});assert.equal(attribute.edges[0].native.mode,'cjs');assert.equal(attribute.edges[0].native.file,'dep.d.ts');assert.equal(attribute.edges[0].virtual.status,'opaque');assert.equal(attribute.edges[0].status,'unverified');assert.equal(attribute.virtual.links.length,0);
  const declFormat=run({'app.cts':app('./dep.cjs'),'dep.d.cts':typed,'package.json':'{"type":"module"}'});assert.equal(declFormat.files.find(f=>f.file==='dep.d.cts').format,'cjs');
});
test('relative declaration search follows proven source priority, refuses decoys and reports missing or unsupported targets explicitly',()=>{
  const primary=run({'app.cts':app('./dep.js'),'dep.ts':'export type T=string;','dep.d.ts':typed,'dep.js.ts':'export type T=boolean;','dep.mts':'export type T=never;'});assert.deepEqual([primary.edges[0].native.file,primary.edges[0].virtual.to,primary.edges[0].status],['dep.ts','dep.ts','verified']);assert.equal(primary.edges[0].virtual.declarationOnly,undefined);
  const only=run({'app.cts':app('./dep.js'),'dep.d.ts':typed,'dep.js.ts':'export type T=boolean;'});verified(only,'app.cts','dep.d.ts','T','cjs');
  for(const [from,spec,files,expected,reason]of [
    ['app.cts','./dep.js',{'dep.js.ts':typed},'unverified','outside-resolution-subset'],
    ['app.mts','./dep.js',{'dep.js.ts':typed},'missing',undefined],
    ['app.cts','./dep.cjs',{'dep.cjs.d.ts':typed},'unverified','outside-resolution-subset'],
    ['app.cts','./dep',{'dep.d.cts':typed,'dep.d.mts':typed,'dep.lira':'module dep'},'missing',undefined],
    ['app.cts','./dep',{'dep/package.json':'{"types":"./types.d.ts"}','dep/types.d.ts':typed,'dep/index.d.ts':typed},'unverified','package-entry-unmodeled'],
    ['app.cts','./dep/',{'dep.d.ts':typed},'missing',undefined],
    ['app.cts','./lib\\dep',{'lib/dep.d.ts':typed},'unverified','outside-resolution-subset'],
    ['app.cts','./foo.test',{'foo.test.d.ts':typed},'unverified','outside-resolution-subset'],
    ['app.cts','./missing',{},'missing',undefined],
  ]){
    const r=run({[from]:app(spec),...files},from);const e=r.edges[0];assert.equal(e.virtual.status,expected,JSON.stringify(e));assert.equal(e.virtual.reason,reason);assert.equal(e.virtual.to,null);assert.equal(r.virtual.links.length,0);assert.deepEqual(r.virtual.reachable,[from]);assert.equal(e.status,expected==='missing'?'missing':'unverified');
  }
  for(const [spec,to]of [['./dep/','dep/index.d.ts'],['./dep','dep/index.d.ts'],['./','index.d.ts'],['.','index.d.ts']]){const r=run({'app.cts':app(spec),[to]:typed});verified(r,'app.cts',to,'T','cjs');}
  const outside=run({'app.cts':app('../dep.js')});assert.equal(outside.edges[0].virtual.status,'outside');assert.equal(outside.edges[0].virtual.to,null);assert.ok(outside.virtual.issues.some(i=>i.code==='import-outside-project'));
  const bare=run({'app.cts':app('pkg'),'node_modules/pkg/package.json':'{"types":"./index.d.ts"}','node_modules/pkg/index.d.ts':typed});assert.deepEqual([bare.edges[0].native.file,bare.edges[0].virtual.status,bare.edges[0].status],['node_modules/pkg/index.d.ts','external','unverified']);assert.equal(bare.virtual.links.length,0);
});
test('declaration-only value and type bindings retain native spans but do not enter runtime reachability or cycles',()=>{
  const dep=read+'\nexport type Shape={size:number};';const files={'app.mts':'import {read, type Shape} from "./dep.js"; import type {read as ReadType} from "./dep.js"; export function f(x: Shape){ return read(x.size); }','dep.d.ts':dep};
  const r=run(files,'app.mts');assert.deepEqual(r.diagnostics,[]);assert.ok(r.edges.every(e=>e.status==='verified'&&e.virtual.declarationOnly===true));assert.ok(r.bindings.every(b=>b.status==='verified'&&b.virtual.declarationOnly===true));const [value,type,query]=r.virtual.links;assert.deepEqual([value.name,value.lane,value.declarationOnly],['read',undefined,true]);assert.deepEqual([type.name,type.lane,type.meaning,type.declarationOnly],['Shape','type','type',true]);assert.deepEqual([query.name,query.lane,query.meaning,query.declarationOnly],['ReadType','type','value',true]);assert.deepEqual(imported(r,'app.mts','read').matched,{file:'dep.d.ts',start:0,end:read.length});assert.deepEqual(r.virtual.reachable,['app.mts']);assert.equal(r.virtual.modules.find(m=>m.file==='dep.d.ts').ir.body[0].op,'ts.signature');
  const cycle={'app.mts':'import {read} from "./dep.js"; export function impl(x:number){return read(x)}','dep.d.ts':'export {impl as read} from "./app.mjs";'};const c=run(cycle,'app.mts');assert.ok(c.edges.every(e=>e.status==='verified'&&e.virtual.declarationOnly===true));assert.ok(c.virtual.links.every(l=>l.declarationOnly));assert.deepEqual(c.virtual.reachable,['app.mts']);assert.ok(!c.virtual.issues.some(i=>i.code==='import-cycle'));assert.equal(c.virtual.links[0].origin.file,'app.mts');assert.equal(c.virtual.links[0].to,'dep.d.ts');const entry=resolveProject({files:cycle,entry:'dep.d.ts',resolution});assert.deepEqual(entry.reachable,[]);assert.ok(entry.issues.some(i=>i.code==='declaration-entry'));
  const barrel={'app.mts':'import {read} from "./barrel.mjs";','barrel.mts':'export {read} from "./dep.js";','dep.d.ts':read};const f=run(barrel,'app.mts');assert.deepEqual(f.virtual.links.map(l=>[l.from,l.to,l.declarationOnly]),[['app.mts','barrel.mts',true],['barrel.mts','dep.d.ts',true]]);assert.deepEqual(f.virtual.reachable,['app.mts','barrel.mts']);assert.ok(f.bindings.every(b=>b.status==='verified'&&b.virtual.declarationOnly===true));
  const names={'app.mts':'import * as ns from "./dep.mjs";','barrel.mts':'export * as ns from "./dep.mjs";','dep.d.mts':typed};const n=run(names,'app.mts');assert.ok(n.bindings.every(b=>b.status==='verified'&&b.relation==='module'&&b.virtual.declarationOnly===true));assert.deepEqual(n.virtual.reachable,['app.mts']);
  const wrong=run({'app.mts':'import {T} from "./dep.js";','dep.d.ts':typed});assert.ok(wrong.virtual.issues.some(i=>i.code==='import-type-as-value'));assert.equal(wrong.virtual.links.length,0);assert.equal(imported(wrong,'app.mts','T').virtual.state,'type-as-value');
});
test('ambient external declaration modules implicitly export named declarations only without explicit export declarations or assignments',()=>{
  const shared={'origin.d.ts':'export type X=number; export type Imported=number;'};const dep='import type {X, Imported} from "./origin.js"; type T=X; declare function read(x:T):T; export type Explicit=number;';
  const r=run({...shared,'app.mts':'import type {T, Explicit, Imported} from "./dep.js"; import {read} from "./dep.js";','dep.d.ts':dep});
  for(const name of ['T','Explicit','read'])assert.equal(imported(r,'app.mts',name).status,'verified');const not=imported(r,'app.mts','Imported');assert.equal(not.native.state,'export-missing');assert.equal(not.virtual.state,'not-exported');assert.ok(!r.virtual.links.some(l=>l.from==='app.mts'&&l.name==='Imported'));
  for(const body of ['export {}; type T=number;','export {X} from "./origin.js"; type T=number;','declare function fn():void; export = fn; type T=number;']){
    const x=run({...shared,'app.mts':app('./dep.js'),'dep.d.ts':body});assert.ok(!x.virtual.links.some(l=>l.from==='app.mts'));assert.equal(imported(x,'app.mts','T').native.state,'export-missing');assert.notEqual(imported(x,'app.mts','T').status,'verified');
  }
  const opaque=run({...shared,'app.mts':app('./dep.js'),'dep.d.ts':'import type {X} from "./origin.js"; declare const T:X;'});const b=imported(opaque,'app.mts','T');assert.equal(b.native.state,'resolved');assert.equal(b.virtual.state,'opaque');assert.equal(b.status,'unverified');assert.ok(!opaque.virtual.links.some(l=>l.from==='app.mts'));
  for(const [to,spec]of [['dep.d.ts','./dep.js'],['dep.d.cts','./dep.cjs'],['dep.d.mts','./dep.mjs']]){
    const x=run({'package.json':'{"type":"module"}','app.mts':app(spec),[to]:'type T=number;'});const e=x.edges[0];assert.deepEqual([e.native.status,e.virtual.status,e.virtual.reason,e.virtual.to,e.status],['missing','missing','declaration-not-module',null,'missing']);assert.ok(x.diagnostics.some(d=>d.code===2306));assert.equal(x.virtual.links.length,0);
  }
  const overload=run({'app.mts':app('./dep.js','value'),'dep.d.ts':'export declare function read(x:number):number; export declare function read(x:string):string;'});const ob=imported(overload,'app.mts','read');assert.equal(ob.native.declarations.length,2);assert.equal(ob.virtual.state,'ambiguous');assert.equal(ob.status,'unverified');assert.ok(!overload.virtual.links.some(l=>l.from==='app.mts'));assert.ok(overload.virtual.issues.some(i=>i.code==='duplicate-export'&&!i.blocking));
});
test('metadata and canonical file-map collisions fail closed instead of creating declaration targets',()=>{
  const files={'app.ts':app('./dep'),'dep.d.ts':typed};for(const metadata of ['{','[]','{"type":"esm"}','{"type":null}']){
    const p=resolveProject({files:{...files,'package.json':metadata},resolution});assert.equal(p.ok,false);assert.equal(p.links.length,0);assert.ok(p.issues.some(i=>i.code==='invalid-project-package'));
    const n=compareNativeImports({files:{...files,'package.json':metadata},compiler,resolution});assert.equal(n.status,'refused');assert.ok(n.issues.some(i=>i.code==='invalid-package-json'));
  }
  for(const invalid of [{'Dep.d.ts':typed},{'dep.d.ts/a.ts':typed},{'Lib/x.d.ts':typed,'lib/y.d.ts':typed},{'../x.d.ts':typed}]){
    const p=resolveProject({files:{...files,...invalid},resolution});assert.equal(p.ok,false);assert.equal(p.links.length,0);assert.equal(p.edges.length,0);assert.ok(p.issues.some(i=>['project-path-collision','invalid-project-path'].includes(i.code)));
    const n=compareNativeImports({files:{...files,...invalid},compiler,resolution});assert.equal(n.status,'refused');assert.ok(n.issues.some(i=>['path-collision','invalid-native-path'].includes(i.code)));
  }
  assert.equal(resolveProject({files,resolution:'other'}).ok,false);assert.equal(portableProject({files:{'app.lira':'module app'},resolution}).ok,false);assert.equal(compareNativeImports({files,compiler,resolution:'other'}).status,'refused');
});
test('NodeNext negative diagnostics keep identity for canonical spelling and expose the existing single-quote excerpt drift',()=>{
  for(const q of ['"',"'"]){
    const src=`import type {T} from ${q}./dep${q};`;const files={'app.mts':src,'dep.d.ts':typed};const generated=Object.fromEntries(Object.entries(files).map(([f,s])=>{const t=roundTrip(s);assert.ok(t.ok);return [f,t.code];}));
    const concise=r=>r.diagnostics.map(d=>[d.file,d.code,d.message,d.text]);
    const oldA=compareNativeImports({files,compiler}),oldB=compareNativeImports({files:generated,compiler}),a=run(files),b=run(generated);
    assert.deepEqual(concise(a),concise(oldA));assert.deepEqual(concise(b),concise(oldB));assert.equal(a.diagnostics[0].code,2834);assert.equal(a.diagnostics[0].text,`${q}./dep${q}`);assert.equal(b.diagnostics[0].text,'"./dep"');assert.deepEqual(concise(a).map(d=>d.slice(0,3)),concise(b).map(d=>d.slice(0,3)));
    const gate=measureProject(files,{compiler:{packageType:'module'}});const expected=q==='"'?'equal':'changed';assert.equal(gate.diagnostics.raw.status,expected);assert.equal(gate.diagnostics.canonical.status,expected);assert.equal(JSON.stringify(concise(a))===JSON.stringify(concise(b)),q==='"');
  }
});
const pinned={'package.json':[1859,'8c10f8a78aa5d18858b15696cd908cafd118286f11e13c4fdab32ea782160666'],'source/merge.d.ts':[1113,'6927ceeb41bb451f47593de0180c8ff1be7403965d10dc9147ee8d5c91372fff'],'source/omit-index-signature.d.ts':[3448,'e6804515ba7c8f647e145ecc126138dd9d27d3e6283291d0f50050700066a0ea'],'source/pick-index-signature.d.ts':[1225,'9420a04edbe321959de3d1aab9fa88b45951a14c22d8a817f75eb4c0a80dba02'],'source/simplify.d.ts':[2343,'a8289d1d525cf4a3a2d5a8db6b8e14e19f43d122cc47f8fb6b894b0aa2e2bde6']};
const realCache=process.env.LIRA_TYPE_FEST_CACHE;
test('pinned real type-fest declaration source map has three exact compiler-confirmed type bindings in explicit mode',{skip:!realCache},()=>{
  // v4.41.0 exact upstream commit 68469722a9521122b6cb40376c4c4544aef28228; read-only pinned bytes, never execute external code.
  const files=Object.fromEntries(Object.entries(pinned).map(([f,[bytes,sha]])=>{const raw=fs.readFileSync(path.join(realCache,...f.split('/')));assert.equal(raw.length,bytes);assert.equal(createHash('sha256').update(raw).digest('hex'),sha);return [f,raw.toString('utf8')];}));
  const entry='source/merge.d.ts';const r=run(files,entry);const want=[['OmitIndexSignature','source/omit-index-signature.d.ts',3268,3431],['PickIndexSignature','source/pick-index-signature.d.ts',1061,1224],['Simplify','source/simplify.d.ts',2276,2342]];
  assert.deepEqual(r.counts.edges,{verified:3,mismatch:0,missing:0,unverified:0});assert.deepEqual(r.counts.bindings,{verified:3,mismatch:0,missing:0,unverified:0});assert.deepEqual(r.omissions,[]);assert.deepEqual(r.diagnostics,[]);assert.deepEqual(r.virtual.reachable,[]);
  for(const [name,file,start,end]of want){const b=imported(r,entry,name);assert.equal(b.status,'verified');assert.equal(b.relation,'exact');assert.equal(b.typeOnly,true);assert.equal(b.virtual.declarationOnly,true);assert.deepEqual(b.matched,{file,start,end});assert.deepEqual(b.virtual.declaration,{file,path:'/body/0',start,end});assert.ok(files[file].slice(start,end).startsWith(`export type ${name}`));}
  assert.ok(r.virtual.edges.every(e=>e.declarationOnly&&e.lane==='type'&&e.resolutionMode==='cjs'));
  const legacy=compareNativeImports({files,entry,compiler});assert.deepEqual(legacy.counts.edges,{verified:0,mismatch:3,missing:0,unverified:0});assert.deepEqual(legacy.counts.bindings,{verified:0,mismatch:3,missing:0,unverified:0});
  const generated=Object.fromEntries(Object.entries(files).map(([f,s])=>{if(f==='package.json')return [f,s];const t=roundTrip(s);assert.ok(t.ok,JSON.stringify(t.errors));return [f,t.code];}));const g=run(generated,entry);assert.deepEqual(g.counts,r.counts);assert.deepEqual(g.diagnostics,[]);assert.deepEqual(g.omissions,[]);for(const [name,file]of want){const b=imported(g,entry,name);assert.equal(b.relation,'exact');assert.equal(b.virtual.declarationOnly,true);assert.equal(b.matched.file,file);assert.ok(generated[file].slice(b.matched.start,b.matched.end).startsWith(`export type ${name}`));}
});
