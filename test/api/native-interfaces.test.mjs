import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {convert,roundTrip,resolveProject,compareNativeImports,symbolsOf} from '@mmilad/lira/typescript';
import {importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {keywordsOf} from '../../tools/keywords.mjs';
import {gate} from '../../tools/ts_directive_gate.mjs';
import {checkManifest,loadSlice,measureSlice,measureProject} from '../../tools/ts_project_gate.mjs';
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
const text=(src,r,p)=>src.slice(r.spans[p].start,r.spans[p].end);
function same(src,ast=true){
  const a=importTypeScript(src),t=roundTrip(src);assert.ok(t.ok,JSON.stringify(t.errors));
  const b=importTypeScript(t.code);assert.deepEqual(a.ir,b.ir);assert.deepEqual(a.links,b.links);assert.deepEqual(fingerprint(a.diagnostics),fingerprint(b.diagnostics));
  const g=gate(src);assert.equal(g.roundTrip,'equal');if(ast)assert.equal(g.nativeAst,'equal',JSON.stringify(g.firstNativeAstDifference));return {...a,code:t.code};
}
const SOURCE='interface Base<T> {value:T;} interface Empty {} export interface Box<T extends object, V=T> extends Base<T>, Empty { readonly name?: string; value: T; map?<U>(this: Box<T,V>, x:V, ...rest:U[]):U; }';
test('native generic interfaces preserve ordered binders, heritage, property and method signatures at original ranges',()=>{
  const r=same(SOURCE);assert.deepEqual(r.diagnostics,[]);const n=r.ir.body[2],p='/body/2';assert.equal(n.op,'ts.interface');assert.deepEqual(n.typeParameters,[{name:'T',constraint:{kind:'ts.object'}},{name:'V',default:'T'}]);assert.deepEqual(n.heritage,[{name:'Base',args:['T']},{name:'Empty'}]);assert.equal(text(SOURCE,r,p),'export interface Box<T extends object, V=T> extends Base<T>, Empty { readonly name?: string; value: T; map?<U>(this: Box<T,V>, x:V, ...rest:U[]):U; }');
  for(const [suffix,expected] of [['/typeParameters/0','T extends object'],['/typeParameters/1','V=T'],['/heritage/0','Base<T>'],['/heritage/1','Empty'],['/members/0','readonly name?: string;'],['/members/1','value: T;'],['/members/2','map?<U>(this: Box<T,V>, x:V, ...rest:U[]):U;'],['/members/2/typeParameters/0','U'],['/members/2/params/0','this: Box<T,V>'],['/members/2/params/2','...rest:U[]']])assert.equal(text(SOURCE,r,p+suffix),expected);
  assert.deepEqual(n.members[0],{kind:'ts.property_signature',name:'name',type:'string',readonly:true,optional:true});assert.deepEqual(n.members[1],{kind:'ts.property_signature',name:'value',type:'T'});assert.deepEqual(n.members[2],{kind:'ts.method_signature',name:'map',optional:true,typeParameters:[{name:'U'}],params:[{name:'this',type:{kind:'ts.generic',name:'Box',args:['T','V']}},{name:'x',type:'V'},{name:'rest',type:{kind:'list',element:'U'},rest:true}],returns:'U'});
  assert.deepEqual(r.links,[]);assert.ok(!operations(r.ir).some(e=>e.at.startsWith(p)));assert.deepEqual(symbolsOf(r.ir).filter(s=>s.path.startsWith(p)).map(s=>[s.kind,s.name]),[['interface','Box']]);
  const plain=same('interface P { x:number; } type R = { x:number; };');assert.equal(plain.ir.body[0].op,'define');assert.equal(plain.ir.body[1].type.kind,'record');assert.ok(convert({from:'ts',source:'interface P { x:number; } type R = { x:number; };'},{target:'lira'}).files.length);
});
test('native ordered call and construct overload signatures retain binders, and property/index members keep annotations',()=>{
  const src='type Callable<T> = { readonly [key: string]: any; (x:T):T; <U extends object>(x: U): U; new (value:T): Callable<T>; new <K>(input:K): K; readonly label?: string; };';
  const r=same(src);assert.deepEqual(r.diagnostics,[]);const p='/body/0/type',t=at(r.ir,p);assert.equal(t.kind,'ts.type_literal');assert.deepEqual(t.members.map(m=>m.kind),['ts.index_signature','ts.call_signature','ts.call_signature','ts.construct_signature','ts.construct_signature','ts.property_signature']);assert.deepEqual(t.members[0],{kind:'ts.index_signature',parameter:{name:'key',type:'string'},type:{kind:'ts.any'},readonly:true});assert.equal(text(src,r,p+'/members/0/parameter'),'key: string');assert.equal(text(src,r,p+'/members/1'),'(x:T):T;');assert.equal(text(src,r,p+'/members/2/typeParameters/0'),'U extends object');assert.equal(text(src,r,p+'/members/3'),'new (value:T): Callable<T>;');assert.equal(text(src,r,p+'/members/4/params/0'),'input:K');assert.equal(text(src,r,p),src.slice(src.indexOf('{'),src.lastIndexOf('}')+1));assert.deepEqual(r.links,[]);assert.deepEqual(operations(r.ir),[]);assert.deepEqual(symbolsOf(r.ir).map(s=>s.name),['Callable']);
  const indexed=same('interface Keys<T> { [k: string|number]: T; [symbolKey: symbol]: T; [pattern: `x${string}`]: T; }');assert.deepEqual(indexed.diagnostics,[]);const keys=indexed.ir.body[0].members;assert.deepEqual(keys.map(m=>m.kind),['ts.index_signature','ts.index_signature','ts.index_signature']);assert.deepEqual(keys[0].parameter.type,{kind:'ts.union',types:['string','number']});assert.deepEqual(keys[1].parameter.type,{kind:'ts.symbol'});assert.equal(keys[2].parameter.type.kind,'opaque');assert.equal(keys[2].parameter.type.syntax,'TemplateLiteralType');assert.equal(text('interface Keys<T> { [k: string|number]: T; [symbolKey: symbol]: T; [pattern: `x${string}`]: T; }',indexed,'/body/0/members/2/parameter/type'),'`x${string}`');
  const empty=same('type Empty = {};');assert.equal(empty.ir.body[0].type.kind,'ts.type_literal');assert.deepEqual(empty.ir.body[0].type.members,[]);
  const nested=same('type N = { a?: { [k: string]: number }; test(x: unknown): x is string; };');assert.equal(nested.ir.body[0].type.members[0].type.kind,'ts.type_literal');assert.equal(nested.ir.body[0].type.members[1].returns.kind,'ts.predicate');
});
test('native interface heritage and structural signatures preserve compiler assignability and exact invalid diagnostics',()=>{
  const valid='interface Base<T> { x:T; } interface Derived<T> extends Base<T> { readonly y?: T; } const d:Derived<number> = {x:1,y:2};';
  assert.deepEqual(same(valid,false).diagnostics,[]);
  const bad='interface Base<T> { x:T; } interface Derived<T> extends Base<T> { readonly y?: T; } const d:Derived<number> = {x:"bad"};';
  assert.ok(same(bad,false).diagnostics.some(d=>d.code===2322));
  const goodCall='type Call = { (x:number):string; }; const f:Call = (x:number):string => x.toFixed(0);';
  assert.deepEqual(same(goodCall,false).diagnostics,[]);
  assert.ok(same('type Call = { (x:number):string; }; const f:Call = (x:string):string => x;',false).diagnostics.some(d=>d.code===2322));
  const goodNew='type C = { new (x:number): object; }; class Impl { constructor(x:number){} } const c:C = Impl;';
  assert.deepEqual(same(goodNew,false).diagnostics,[]);
  assert.ok(same('type C = { new (x:number): object; }; class Impl { constructor(x:string){} } const c:C = Impl;',false).diagnostics.some(d=>d.code===2322));
  for(const [src,code] of [
    ['interface Base<T extends object> {} interface I extends Base<number|string> {}',2344],
    ['interface I<T extends object = number|string> { x:T; }',2344],
    ['interface I<T> { x:T; x:number|string; }',2717],
    ['type T = { [k:boolean]: string; };',1268],
    ['type T = { (x?:number,y:string): void; };',1016],
    ['type T = { (x:number): x is (()=>number); };',2677],
  ]){
    const r=same(src);assert.ok(r.diagnostics.some(d=>d.code===code),JSON.stringify(r.diagnostics));const n=r.ir.body.at(-1);assert.ok(n.op==='opaque'||n.type?.kind==='opaque');assert.equal(n.op==='opaque'?n.text:n.type.text,text(src,r,n.op==='opaque'?`/body/${r.ir.body.length-1}`:'/body/0/type'));
  }
});
test('project-only generic constraint diagnostics preserve compact heritage, member, literal and default excerpts',()=>{
  const dep='export interface B<T extends object>{a:T;} export interface Required<T extends {required:number}>{value:T;}';
  const prefix='import type {B, Required} from "./dep.js"; ';const probes=[
    ['export interface I extends B<number|string> { x?: number; }','/body/1/heritage/0','B<number|string>','number|string'],
    ['export interface I<T> { value?: B<number|string>; }','/body/1/members/0','value?: B<number|string>;','number|string'],
    ['export type I = { value?: B<number|string>; };','/body/1/type/members/0','value?: B<number|string>;','number|string'],
    ['export type I = Required<{optional?:number}>;','/body/1/type/args/0','{optional?:number}','{optional?:number}'],
    ['export interface I<T extends B<object> = number|string> { value?: T; }','/body/1/typeParameters/0/default','number|string','number|string'],
    ['type Local<T extends B<object>>=T; export interface I<T> { value?: Local<number|string>; }','/body/2/members/0','value?: Local<number|string>;','number|string'],
    ['export type I = { <T extends B<object> = number|string>(x:T):T; };','/body/1/type/members/0','<T extends B<object> = number|string>(x:T):T;','number|string'],
  ];
  for(const [code,p,retained,excerpt] of probes){
    const src=prefix+code,r=importTypeScript(src),n=at(r.ir,p);assert.equal(n.kind,'opaque',src);assert.equal(n.text,retained);assert.equal(text(src,r,p),retained);assert.ok(!r.diagnostics.some(d=>d.code===2344),'isolated checker cannot see imported constraint');
    const report=measureProject({'dep.ts':dep,'use.ts':src},{compiler:{packageType:'module'}});assert.ok(report.files.every(f=>f.roundTrip==='equal'));assert.equal(report.graphRoundTrip.status,'equal');assert.equal(report.diagnostics.raw.status,'equal');assert.equal(report.diagnostics.canonical.status,'equal');assert.ok(report.diagnostics.original.diagnostics.some(d=>d.code===2344&&d.text===excerpt),JSON.stringify(report.diagnostics.original));
  }
  const valid=prefix+'export interface I<T extends B<object> = B<object>> extends B<object> { value?: B<object>; }';const r=importTypeScript(valid),n=r.ir.body[1];assert.equal(n.op,'ts.interface');assert.deepEqual(n.heritage,[{name:'B',args:[{kind:'ts.object'}]}]);assert.equal(n.members[0].kind,'ts.property_signature');assert.equal(n.typeParameters[0].default.kind,'ts.generic');const report=measureProject({'dep.ts':dep,'use.ts':valid},{compiler:{packageType:'module'}});assert.equal(report.diagnostics.original.count,0);assert.equal(report.diagnostics.canonical.status,'equal');assert.equal(report.graphRoundTrip.status,'equal');
  // Even an invalid argument can be structured when its original spelling is
  // already exact, rather than hiding every imported use without distinction.
  const exact=prefix+'export interface I extends B<number | string> { x?: number; }';const q=importTypeScript(exact);assert.deepEqual(q.ir.body[1].heritage,[{name:'B',args:[{kind:'ts.union',types:['number','string']}]}]);const e=measureProject({'dep.ts':dep,'use.ts':exact},{compiler:{packageType:'module'}});assert.ok(e.diagnostics.original.diagnostics.some(d=>d.code===2344&&d.text==='number | string'));assert.equal(e.diagnostics.raw.status,'equal');
});
test('project-only constraints through inferred values, type queries and inferred class members stay exact',()=>{
  const dep='export const original: {required:number} = {required:1}; export function create(): {required:number} {return original;}';
  const prefix='import {original, create} from "./dep.js"; ';const probes=[
    ['const local=original; export interface I<T extends typeof local = number|string>{ x?:T; }','/typeParameters/0/default','number|string','number|string'],
    ['const local=original; export interface I<T extends typeof local = {optional?:number}>{ x?:T; }','/typeParameters/0/default','{optional?:number}','{optional?:number}'],
    ['const local=create(); export interface I<T extends typeof local = number|string>{ x?:T; }','/typeParameters/0/default','number|string','number|string'],
    ['function local(){return create();} export interface I<T extends ReturnType<typeof local> = number|string>{ x?:T; }','/typeParameters/0/default','number|string','number|string'],
    ['const local=original; type L=typeof local; export interface I<T extends L = number|string>{ x?:T; }','/typeParameters/0/default','number|string','number|string'],
    ['const first=original; const local=first; export interface I<T extends typeof local = number|string>{ x?:T; }','/typeParameters/0/default','number|string','number|string'],
    ['const local=original; export type I={ <T extends typeof local = number|string>(x:T):T; };','/type/members/0','<T extends typeof local = number|string>(x:T):T;','number|string'],
    ['class Local { a=original;} export interface I<T extends Local = {a:{optional?:number}}>{x?:T}','/typeParameters/0/default','{a:{optional?:number}}','{a:{optional?:number}}'],
    ['class Local { get a(){return original;} } export interface I<T extends Local = {a:{optional?:number}}>{x?:T}','/typeParameters/0/default','{a:{optional?:number}}','{a:{optional?:number}}'],
    ['class Local { a(){return original;} } export interface I<T extends Local = {a:()=>{optional?:number}}>{x?:T}','/typeParameters/0/default','{a:()=>{optional?:number}}','{a:()=>{optional?:number}}'],
    ['class Local { constructor(public a=original){} } export interface I<T extends Local = {a:{optional?:number}}>{x?:T}','/typeParameters/0/default','{a:{optional?:number}}','{a:{optional?:number}}'],
    ['const local=original; type B<T extends typeof local>=T; export type I=B<{optional?:number}>;','/type/args/0','{optional?:number}','{optional?:number}'],
  ];
  for(const [code,suffix,retained,excerpt] of probes){
    const src=prefix+code,r=importTypeScript(src),p=`/body/${r.ir.body.length-1}${suffix}`,n=at(r.ir,p);assert.equal(n.kind,'opaque',src);assert.equal(n.text,retained);assert.equal(text(src,r,p),retained);assert.ok(!r.diagnostics.some(d=>d.code===2344),'isolated checker cannot see inferred imported value');
    const report=measureProject({'dep.ts':dep,'use.ts':src},{compiler:{packageType:'module'}});assert.ok(report.files.every(f=>f.roundTrip==='equal'));assert.equal(report.graphRoundTrip.status,'equal');assert.equal(report.diagnostics.raw.status,'equal');assert.equal(report.diagnostics.canonical.status,'equal');assert.ok(report.diagnostics.original.diagnostics.some(d=>d.code===2344&&d.text===excerpt),JSON.stringify(report.diagnostics.original));
  }
  for(const code of ['const local=original; export interface I<T extends typeof local = { required: number }> { x?: T; }','class Local { a=original; } export interface I<T extends Local = { a: { required: number } }> { x?: T; }']){
    const src=prefix+code,r=importTypeScript(src),n=r.ir.body.at(-1);assert.equal(n.op,'ts.interface');assert.equal(n.typeParameters[0].default.kind,'record');assert.equal(n.members[0].kind,'ts.property_signature');const report=measureProject({'dep.ts':dep,'use.ts':src},{compiler:{packageType:'module'}});assert.equal(report.diagnostics.original.count,0);assert.equal(report.diagnostics.canonical.status,'equal');
  }
});
test('unsupported structural members remain opaque at authentic ranges; computed member is not a runtime read',()=>{
  const src='declare const marker: unique symbol; export interface I<T> { [marker]: T; readonly x?: T; "hy-phen": T; }';
  const r=same(src);assert.deepEqual(r.diagnostics,[]);const p='/body/1/members',m=r.ir.body[1].members;assert.deepEqual(m.map(x=>x.kind),['ts.computed_property_signature','ts.property_signature','opaque']);for(const i of [0,2])assert.equal(m[i].text,text(src,r,`${p}/${i}`));assert.deepEqual(m[0],{kind:'ts.computed_property_signature',key:{kind:'ts.computed_type_key',identifier:{name:'marker'}},type:'T',text:'[marker]: T;'});assert.deepEqual(m[1],{kind:'ts.property_signature',name:'x',type:'T',readonly:true,optional:true});assert.equal(m[2].syntax,'PropertySignature');assert.equal(m[2].text,'"hy-phen": T;');for(const [suffix,spelling] of [['/0','[marker]: T;'],['/0/key','[marker]'],['/0/key/identifier','marker']])assert.equal(text(src,r,p+suffix),spelling);assert.ok(!r.links.some(l=>l.at.startsWith(p)));assert.ok(!operations(r.ir).some(e=>e.at.startsWith(p)));const ks=keywordsOf(r.ir);assert.ok(ks.some(k=>k.keyword==='ts.type.computed_property_signature'&&k.path===p+'/0'));assert.ok(ks.some(k=>k.keyword==='ts.type.computed_key'&&k.path===p+'/0/key'));assert.ok(ks.some(k=>k.keyword==='ts.syntax.PropertySignature'&&k.path===p+'/2'));
  const vari=same('interface Consumer<in T> { consume(x:T):void; }');assert.equal(vari.ir.body[0].op,'opaque');
  const unsupported=same('declare namespace Outer { interface B<T> {} } interface D extends Outer.B<number> {}');assert.equal(unsupported.ir.body[1].op,'opaque');
});
test('native interface exports prove type-only project declaration spans, never a value target or guessed merge',()=>{
  const dep='export interface Face<T> { readonly value?: T; }';
  const files={'dep.ts':dep,'use.ts':'import type {Face} from "./dep.js"; export const x: Face<number> = {};'};
  const p=resolveProject({files});assert.deepEqual(p.issues,[]);assert.deepEqual(p.links.map(l=>[l.name,l.lane,l.meaning,l.declaration]),[['Face','type','type','/body/0']]);
  const e=compareNativeImports({files,compiler:{module:'NodeNext',moduleResolution:'NodeNext'}});assert.equal(e.status,'measured');assert.equal(e.bindings[0].status,'verified');assert.deepEqual(e.bindings[0].native.declarations,[{file:'dep.ts',start:0,end:dep.length}]);
  const wrong=resolveProject({files:{'dep.ts':dep,'use.ts':'import {Face} from "./dep.js"; export const bad=Face;'}});assert.equal(wrong.links.length,0);assert.ok(wrong.issues.some(i=>i.code==='import-type-as-value'));
  const wrongLocal=same('interface Only<T> { x:T; } function f(){return Only;}');assert.ok(wrongLocal.diagnostics.some(d=>d.code===2693));assert.deepEqual(wrongLocal.links.map(l=>l.binding),['unresolved']);
  const dual='export interface Face<T> {x:T;} export const Face=1;';const val=resolveProject({files:{'dep.ts':dual,'use.ts':'import {Face} from "./dep.js"; export const x=Face;'}});assert.deepEqual(val.links.map(l=>[l.name,l.declaration,l.meaning]),[['Face','/body/1',undefined]]);assert.ok(!val.links.some(l=>l.declaration==='/body/0'));
  const merged='export interface Face<T> {x:T;} export interface Face<T> {y?:T;}';const ambiguous=resolveProject({files:{'dep.ts':merged,'use.ts':'import type {Face} from "./dep.js"; export const x:Face<number> = {x:1};'}});assert.ok(!ambiguous.links.some(l=>l.declaration==='/body/0'||l.declaration==='/body/1'));assert.ok(ambiguous.issues.some(i=>i.code==='duplicate-export'||i.code==='import-unverified'));
});
test('native structural types roundtrip version 2, refuse portable output and reject malformed shape edits',()=>{
  for(const [src,keyword] of [[SOURCE,'ts.interface'],['type A = { x?: number; };','ts.type.type_literal']]){
    const r=same(src);const doc=JSON.parse(serializeIR(r.ir).code);assert.equal(doc.version,2);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,r.ir);assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);const out=convert({from:'ts',source:src},{target:['ts','py','lira']});assert.deepEqual(out.files.map(f=>f.target),['ts']);for(const target of ['py','lira'])assert.ok(out.issues.some(i=>i.keyword===keyword&&i.target===target&&i.blocking));
  }
  const doc=JSON.parse(serializeIR(importTypeScript('interface B<T> {} interface I extends B<number> { readonly [k:string]: any; x?:number; (x:number): number; new (): I; }').ir).code);
  for(const edit of [n=>{n.heritage=[];},n=>{n.heritage[0].args=[];},n=>{n.members[0].parameter.rest=true;},n=>{n.members[1].optional=false;},n=>{n.members[1].name='x;evil';},n=>{n.members[2].kind='future';},n=>{n.members[3].name='madeUp';},n=>{n.members[2].params[0].type=null;}]){
    const d=structuredClone(doc);edit(d.ir.body[1]);const out=convert({from:'json',source:JSON.stringify(d)},{target:'ts'});assert.equal(out.ok,false,JSON.stringify(d));assert.equal(out.files.length,0);
  }
});
test('frozen real generic interface and index-literal roots retain their exact ranges',{skip:!process.env.LIRA_FROZEN_CACHE},t=>{
  const m=checkManifest(JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url),'utf8')));const s=m.slices.find(s=>s.id==='vscode-arrays');const read=f=>fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,s.id,s.commit,...f.split('/')));const loaded=loadSlice(s,read);assert.deepEqual(loaded.refused,[]);const report=measureSlice(s,read);assert.ok(report.files.every(f=>f.roundTrip==='equal'));assert.equal(report.graphRoundTrip.status,'equal');assert.equal(report.diagnostics.canonical.status,'equal');const src=loaded.files['src/vs/base/common/arrays.ts'],r=importTypeScript(src);for(const [start,end,kind] of [[5983,6080,'ts.interface'],[13244,13264,'ts.type_literal'],[13368,13388,'ts.type_literal'],[13493,13513,'ts.type_literal']]){
    const matches=Object.entries(r.spans).filter(([p,v])=>v.start===start&&v.end===end&&(at(r.ir,p)?.op??at(r.ir,p)?.kind)===kind);assert.equal(matches.length,1);const p=matches[0][0],n=at(r.ir,p);assert.equal(text(src,r,p),src.slice(start,end));assert.ok(n.members.every(m=>m.kind!=='opaque'));if(kind==='ts.interface'){assert.deepEqual(n.heritage,[{name:'ISplice',args:['T']}]);assert.equal(n.members[0].readonly,true);}else{assert.equal(n.members[0].kind,'ts.index_signature');assert.equal(text(src,r,p+'/members/0/parameter'),'key: string');}t.diagnostic(`${kind} ${p} ${start}:${end}`);
  }
});
