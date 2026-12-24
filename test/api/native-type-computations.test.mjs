import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import {convert,roundTrip,resolveProject,compareNativeImports,symbolsOf} from '@mmilad/lira/typescript';
import {importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {gate} from '../../tools/ts_directive_gate.mjs';
import {keywordsOf} from '../../tools/keywords.mjs';
import {measureProject} from '../../tools/ts_project_gate.mjs';
import {loadRealMap,cacheFile as realCacheFile} from '../../tools/ts_real_closed_gate.mjs';
import {loadTypeFestMap} from '../../tools/ts_type_fest_gate.mjs';

const at=(x,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],x);
const text=(src,r,p)=>src.slice(r.spans[p].start,r.spans[p].end);
function same(source){
 const t=roundTrip(source);assert.ok(t.ok,JSON.stringify(t.errors));
 assert.deepEqual(t.before.ir,t.after.ir);assert.deepEqual(t.before.links,t.after.links);
 assert.deepEqual(fingerprint(t.before.diagnostics),fingerprint(t.after.diagnostics));
 const g=gate(source);assert.equal(g.nativeAst,'equal',JSON.stringify(g.firstNativeAstDifference));
 return t;
}
test('conditional types retain distributive versus wrapped tests, order, nested branches and infer binders',()=>{
 const source='type C<T> = T extends string ? 1 : T extends number ? 2 : never; type ND<T> = [T] extends [string] ? 1 : 2; type U<T> = T extends infer X extends object ? X : never; type R<T> = T extends (...args: any[]) => infer V ? V : never; type A<T> = (T extends string ? 1 : 2)[];';
 const {before:r}=same(source);assert.deepEqual(r.diagnostics,[]);
 const [c,nd,u,ret,arr]=r.ir.body.map(n=>n.type);
 const lit=text=>({kind:'ts.literal',form:'number',text});
 assert.deepEqual(c,{kind:'ts.conditional',check:'T',extends:'string',whenTrue:lit('1'),whenFalse:{kind:'ts.conditional',check:'T',extends:'number',whenTrue:lit('2'),whenFalse:{kind:'ts.never'}}});
 assert.deepEqual(nd.check,{kind:'ts.tuple',elements:[{type:'T'}]});
 assert.deepEqual(u.extends,{kind:'ts.infer',binder:{name:'X',constraint:{kind:'ts.object'}}});
 assert.deepEqual(ret.extends.returns,{kind:'ts.infer',binder:{name:'V'}});
 assert.equal(arr.kind,'list');assert.equal(arr.element.kind,'ts.paren');assert.equal(arr.element.type.kind,'ts.conditional');
 for(const [p,wanted]of [['/body/0/type','T extends string ? 1 : T extends number ? 2 : never'],['/body/0/type/whenFalse','T extends number ? 2 : never'],['/body/1/type/check','[T]'],['/body/2/type/extends','infer X extends object'],['/body/2/type/extends/binder','X extends object'],['/body/3/type/extends/returns/binder','V'],['/body/4/type/element','(T extends string ? 1 : 2)']])assert.equal(text(source,r,p),wanted);
 assert.deepEqual(r.links,[]);assert.deepEqual(operations(r.ir),[]);assert.ok(!symbolsOf(r.ir).some(s=>['X','V','T'].includes(s.name)));
});
test('mapped aliases retain compiler binder span, modifiers, key remapping and nested precedence',()=>{
 const source='type M<T> = { -readonly [K in keyof T as K extends string ? K : never]-?: T[K] }; type R<T> = { +readonly [P in keyof T]+?: T[P] }; type O<T> = { readonly [P in keyof T]?: T[P] }; type Nested<T> = {[K in keyof T]: {[P in keyof T[K]]: T[K][P]}};';
 const {before:r}=same(source);assert.deepEqual(r.diagnostics,[]);
 const [m,add,plain,nested]=r.ir.body.map(x=>x.type);
 assert.deepEqual(m,{kind:'ts.mapped',binder:{name:'K',constraint:{kind:'ts.keyof',type:'T'}},readonly:'remove',nameType:{kind:'ts.conditional',check:'K',extends:'string',whenTrue:'K',whenFalse:{kind:'ts.never'}},optional:'remove',value:{kind:'ts.indexed',object:'T',index:'K'}});
 assert.deepEqual([add.readonly,add.optional,plain.readonly,plain.optional],['add','add','plain','plain']);
 assert.equal(nested.value.kind,'ts.mapped');assert.equal(nested.value.binder.name,'P');
 for(const [p,wanted]of [['/body/0/type/binder','K in keyof T'],['/body/0/type/binder/constraint','keyof T'],['/body/0/type/nameType','K extends string ? K : never'],['/body/0/type/value','T[K]'],['/body/3/type/value/binder','P in keyof T[K]']])assert.equal(text(source,r,p),wanted);
 assert.deepEqual(r.links,[]);assert.deepEqual(operations(r.ir),[]);
 const ks=keywordsOf(r.ir);for(const k of ['ts.type.mapped','ts.type.computation_binder','ts.type.mapped.readonly','ts.type.mapped.optional','ts.type.mapped.remap','ts.type.conditional','ts.type.indexed'])assert.ok(ks.some(e=>e.keyword===k),k);
 assert.ok(!symbolsOf(r.ir).some(s=>['K','P','T'].includes(s.name)));
});
test('authored compiler assignability retains distribution, infer constraints, key filtering, homomorphic modifiers and shadowing',()=>{
 const source=`type Dist<T> = T extends string ? 1 : 2;
 type NonDist<T> = [T] extends [string] ? 1 : 2;
 type MyExtract<T> = T extends infer V extends object ? V : never;
 type Mutable<T> = {-readonly [K in keyof T]-?: T[K]};
 type Filter<T> = {[K in keyof T as K extends string ? K : never]: T[K]};
 type Nested<T> = {[K in keyof T]: {[K in "inner"]: K}};
 type Eq<X,Y> = (<T>()=>T extends X ? 1 : 2) extends (<T>()=>T extends Y ? 1 : 2) ? true : false;
 type Assert<T extends true> = T;
 type D=Assert<Eq<Dist<string|number>,1|2>>;
 type N=Assert<Eq<NonDist<string|number>,2>>;
 type I=Assert<Eq<MyExtract<{a:1}|string>,{a:1}>>;
 type M=Assert<Eq<Mutable<{readonly a?:number}>,{a:number}>>;
 type F=Assert<Eq<Filter<{a:1;0:2}>,{a:1}>>;
 type S=Assert<Eq<Nested<{outer:1}>,{outer:{inner:"inner"}}>>;
 const mutable:Mutable<{readonly a?:number}>={a:1}; mutable.a=2;
 const dist:Dist<string|number>=1; const bad:NonDist<string|number>=1;
 `;
 // Nested shadow remains the compiler's own type checking, not an inferred link.
 const t=same(source);assert.ok(t.before.diagnostics.some(d=>d.code===2322&&d.text==='bad'));
 assert.deepEqual(t.before.diagnostics.map(d=>[d.code,d.text]),[[2322,'bad']]);
 const before=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const after=ts.transpileModule(t.code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,removeComments:true}}).outputText;
 assert.equal(before,after);
});
test('diagnosed, uncertain, out-of-scope and internally commented forms do not fabricate structural types',()=>{
 const cases=[
 ['type Bad<T> = infer X;','InferType'],
 ['type Bad<T> = {[K in T]: T};','MappedType'],
 ['type Bad<T> = T extends infer X ? X : X;','ConditionalType'],
 ['type T<X> = X extends /* keep */ string ? 1 : 2;','ConditionalType'],
 ['type T<X> = {[K in keyof X]: /* keep */ X[K]};','MappedType'],
 ['function f<T>(x:T extends object ? T : never){}','ConditionalType'],
 ];
 for(const [source,syntax]of cases){
  const t=same(source),all=[];function walk(n){if(n&&typeof n==='object'){if(n.kind==='opaque')all.push(n);Object.values(n).forEach(walk);}}walk(t.before.ir);
  assert.ok(all.some(n=>n.syntax===syntax),source);
 }
 const uncertain='import type {Bound} from "./dep.js"; export type T<X> = X extends Bound<number|string> ? X : never;';
 const s=importTypeScript(uncertain);assert.equal(s.ir.body[1].type.kind,'opaque');assert.equal(s.ir.body[1].type.text,'X extends Bound<number|string> ? X : never');
 const files={'dep.ts':'export type Bound<T extends object>=T;','use.ts':uncertain};
 const m=measureProject(files,{compiler:{packageType:'module'}});assert.ok(m.files.every(f=>f.roundTrip==='equal'));assert.equal(m.diagnostics.raw.status,'equal');assert.equal(m.graphRoundTrip.status,'equal');assert.ok(m.diagnostics.original.diagnostics.some(d=>d.code===2344&&d.text==='number|string'));
 for(const source of ['type T<X> = X extends /* keep */ string ? 1 : 2;','type T<X> = {[K in keyof X]: /* keep */ X[K]};']){
  const t=roundTrip(source,'input',{sourceTrivia:'preserve'});assert.ok(t.ok,JSON.stringify(t.errors));assert.ok(t.code.includes('/* keep */'));
 }
});
test('new computation forms are native only, checked JSON refuses forged fields and old versions',()=>{
 const source='export type C<T> = T extends infer X ? X : never; export type M<T> = { readonly [K in keyof T]?: T[K] };';
 const {before:r}=same(source),doc=JSON.parse(serializeIR(r.ir).code);assert.equal(doc.version,2);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,r.ir);
 assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);
 const out=convert({from:'ts',source},{target:['ts','json','lira','py'],sourceMap:true});assert.deepEqual(out.files.map(f=>f.target),['ts','json']);
 for(const target of ['lira','py'])assert.ok(out.issues.some(i=>i.target===target&&i.keyword==='ts.type.mapped'&&i.blocking));
 for(const mutate of [d=>d.ir.body[0].type.extra=true,d=>delete d.ir.body[0].type.whenFalse,d=>d.ir.body[0].type.extends.binder.name='a;export',d=>d.ir.body[1].type.readonly=false,d=>d.ir.body[1].type.optional='unknown',d=>delete d.ir.body[1].type.binder.constraint,d=>d.ir.body[1].type.binder.extra=true,d=>d.ir.body[1].type.value={kind:'ts.infer',binder:{name:'X'}}]){
  const d=structuredClone(doc);mutate(d);assert.equal(importJSON(JSON.stringify(d)).ir,null);
 }
 const strict=roundTrip('/** exact mapped doc */\nexport type M<T> = { readonly [K in keyof T]?: T[K] };','input',{sourceTrivia:'preserve'});assert.ok(strict.ok,JSON.stringify(strict.errors));assert.equal(JSON.parse(serializeIR(strict.before.ir).code).version,3);
});

if(process.env.LIRA_REAL_CLOSED_CACHE&&process.env.LIRA_TYPE_FEST_CACHE)test('actual pinned date-fns and type-fest computation roots retain authentic native spans',()=>{
 const date=loadRealMap(p=>fs.readFileSync(realCacheFile(process.env.LIRA_REAL_CLOSED_CACHE,p)));
 const fest=loadTypeFestMap(p=>fs.readFileSync(realCacheFile(process.env.LIRA_TYPE_FEST_CACHE,p)));
 const cases=[
  [date,'src/fp/types.ts',[[378,857,'ts.conditional'],[536,857,'ts.conditional'],[683,857,'ts.conditional'],[775,857,'ts.conditional']]],
  [date,'src/locale/types.ts',[[2520,2567,'ts.mapped']]],
  [fest,'source/merge.d.ts',[[274,366,'ts.mapped'],[306,344,'ts.conditional']]],
  [fest,'source/omit-index-signature.d.ts',[[3313,3430,'ts.mapped'],[3348,3405,'ts.conditional']]],
  [fest,'source/pick-index-signature.d.ts',[[1106,1223,'ts.mapped'],[1141,1198,'ts.conditional']]],
  [fest,'source/simplify.d.ts',[[2302,2336,'ts.mapped']]],
 ];
 for(const [map,file,expected]of cases){
  const source=map[file],t=same(source),r=t.before;
  const roots=Object.entries(r.spans).filter(([p,v])=>['ts.conditional','ts.mapped','ts.infer'].includes(at(r.ir,p)?.kind)).map(([p,v])=>[v.start,v.end,at(r.ir,p).kind]);
  assert.deepEqual(roots,expected,file);
  // A native binder span must actually be the compiler's mapped parameter.
  const sf=ts.createSourceFile(file,source,ts.ScriptTarget.ES2022,true),binders=[];
  function walk(n){if(ts.isMappedTypeNode(n))binders.push([n.typeParameter.getStart(sf),n.typeParameter.end]);ts.forEachChild(n,walk);}walk(sf);
  for(const [p,v]of Object.entries(r.spans)){
   if(at(r.ir,p)?.kind!=='ts.mapped')continue;
   const b=r.spans[p+'/binder'];assert.ok(binders.some(([start,end])=>b.start===start&&b.end===end),file+p);
  }
  assert.ok(!r.links.some(l=>l.at.includes('/binder')),file);
 }
});
