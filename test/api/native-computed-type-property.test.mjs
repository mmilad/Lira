import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {convert,roundTrip,compareNativeImports,symbolsOf} from '@mmilad/lira/typescript';
import {preparePortableV1} from '@mmilad/lira/plugin';
import {importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {emitTypeScript,emitPython} from '../../tools/emitters.mjs';
import {fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {gate} from '../../tools/ts_directive_gate.mjs';
import {keywordsOf} from '../../tools/keywords.mjs';
import {measureProject} from '../../tools/ts_project_gate.mjs';
import {hasNativeDeclarationProjection,hasNativePythonProjection,isNativeExpressionProjection,hasNativeInferenceProjection,nativeCandidateDescriptor,retainedNativeText} from '../../tools/bidirectional/native-projections.mjs';
import {runHistoricalReader} from '../../tools/ts_receipt_history.mjs';

const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
const text=(source,r,p)=>source.slice(r.spans[p].start,r.spans[p].end);
const example='const key=Symbol(); interface I {readonly [key]?: (x: number)=> string; m(): void;}';
function same(source){
 const t=roundTrip(source);
 assert.ok(t.ok,JSON.stringify(t.errors));
 assert.deepEqual(t.before.ir,t.after.ir);
 assert.deepEqual(t.before.links,t.after.links);
 assert.deepEqual(fingerprint(t.before.diagnostics),fingerprint(t.after.diagnostics));
 const g=gate(source);assert.equal(g.nativeAst,'equal',JSON.stringify(g.firstNativeAstDifference));
 return t;
}
test('computed identifier type-only member keeps exact key token, bracket, type and member compiler spans',()=>{
 const t=same(example),r=t.before,p='/body/1/members/0',member=at(r.ir,p);
 assert.deepEqual(r.diagnostics,[]);
 assert.deepEqual(member,{kind:'ts.computed_property_signature',key:{kind:'ts.computed_type_key',identifier:{name:'key'}},type:{kind:'ts.function',params:[{name:'x',type:'number'}],returns:'string'},readonly:true,optional:true,text:'readonly [key]?: (x: number)=> string;'});
 for(const [suffix,spelling] of [['',member.text],['/key','[key]'],['/key/identifier','key'],['/type','(x: number)=> string'],['/type/params/0','x: number']]){
  assert.equal(text(example,r,p+suffix),spelling);
  assert.equal(text(t.code,t.after,p+suffix),spelling);
 }
 assert.equal(r.ir.body[1].members[1].kind,'ts.method_signature');
 const sf=ts.createSourceFile('input.ts',example,ts.ScriptTarget.ES2022,true),n=sf.statements[1].members[0];
 for(const [suffix,node] of [['',n],['/key',n.name],['/key/identifier',n.name.expression],['/type',n.type],['/type/params/0',n.type.parameters[0]]]){
  assert.deepEqual(r.spans[p+suffix],{start:node.getStart(sf),end:node.end});
 }
 assert.ok(!r.links.some(l=>l.at.startsWith(p)));assert.ok(!operations(r.ir).some(o=>o.at?.startsWith(p)));
 assert.ok(!symbolsOf(r.ir).some(s=>s.path.startsWith(p)));
 const ks=keywordsOf(r.ir);
 assert.ok(ks.some(k=>k.keyword==='ts.type.computed_property_signature'&&k.path===p));
 assert.ok(ks.some(k=>k.keyword==='ts.type.computed_key'&&k.path===p+'/key'));
 assert.equal(hasNativeDeclarationProjection(r.ir),true);assert.equal(hasNativePythonProjection(r.ir),true);
 assert.equal(isNativeExpressionProjection(member),false);assert.equal(hasNativeInferenceProjection(member),false);
 assert.deepEqual(nativeCandidateDescriptor(member),{form:'kind',field:'text',syntax:'PropertySignature',error:'Missing native computed type member spelling'});
 assert.equal(retainedNativeText(member),member.text);
 const output=convert({from:'ts',source:example},{target:['ts','json','lira','py'],sourceMap:true});
 assert.deepEqual(output.files.map(f=>f.target),['ts','json']);
 for(const target of ['lira','py'])assert.ok(output.issues.some(i=>i.target===target&&i.keyword==='ts.type.computed_property_signature'&&i.blocking));
 const mapping=output.files[0].map.find(m=>m.path===p+'/key/identifier');
 assert.equal(output.files[0].code.slice(mapping.start,mapping.end),'key');
 assert.deepEqual(mapping.source,{path:p+'/key/identifier',...r.spans[p+'/key/identifier']});
});

test('native local symbol and literal identifier keys admit only exact bounded property shapes',()=>{
 for(const source of [
  'declare const key: unique symbol; type T={ [key]: number };',
  'const key=42; interface I { [key]: number; }',
  'const key="x"; interface I { [key]: string; }',
  'const key=Symbol(); interface I { [/* keep */ key]: number; }',
 ]){
  const t=same(source),r=t.before,m=r.ir.body[1].members?.[0]??r.ir.body[1].type.members[0];
  assert.equal(m.kind,'ts.computed_property_signature',source);
  assert.deepEqual(r.diagnostics,[]);assert.ok(!r.links.some(l=>l.name==='key'));
 }
 const strict=roundTrip('const key=Symbol(); interface I { [/* keep */ key]: number; }','input',{sourceTrivia:'preserve'});
 assert.ok(strict.ok,JSON.stringify(strict.errors));
 assert.equal(JSON.parse(serializeIR(strict.before.ir).code).version,3);
 assert.ok(strict.code.includes('[/* keep */ key]'));
 assert.deepEqual(strict.before.ir,strict.after.ir);
});

test('arbitrary or unproved computed type keys remain opaque with exact diagnostics',()=>{
 for(const source of [
  'const key:string="x"; interface I { [key]: number; }',
  'const obj={key:Symbol()}; interface I { [obj.key]: number; }',
  'interface I { ["x"]: number; }',
  'declare function fn(): unique symbol; interface I { [fn()]: number; }',
  'interface I { [missing]: number; }',
  'const key=Symbol(); interface I { [k\\u0065y]: number; }',
  'const key=Symbol(); interface I { [key](): number; }',
  'const key:boolean=true; interface I { [key]: number; }',
 ]){
  const t=same(source),n=t.before.ir.body.find(n=>n.name==='I'||n.op==='opaque'&&n.syntax==='InterfaceDeclaration');
  assert.ok(n,source);
  assert.ok(n.op==='opaque'||n.members[0].kind==='opaque',source);
  assert.ok(!keywordsOf(t.before.ir).some(k=>k.keyword==='ts.type.computed_property_signature'),source);
 }
});

test('type-only imported identifier retains exact syntax and independent complete-project binding/diagnostic distinctions',()=>{
 const use='import type { key as token } from "./dep.js"; export interface I { readonly [token]?: number; }';
 const t=same(use),r=t.before,p='/body/1/members/0';
 assert.equal(at(r.ir,p).kind,'ts.computed_property_signature');
 assert.equal(text(use,r,p+'/key/identifier'),'token');
 assert.equal(r.diagnostics[0].code,2792);assert.deepEqual(r.links,[]);
 const compiler={module:'NodeNext',moduleResolution:'NodeNext'};
 for(const [dep,codes,status] of [
  ['export const key=Symbol();',[],'verified'],
  ['export type key=string;',[2693],'verified'],
  [null,[2307],'missing'],
  ['export const decoy=Symbol();',[2305],'missing'],
 ]){
  const files={'use.ts':use,...(dep===null?{}:{'dep.ts':dep})};
  const m=measureProject(files,{compiler:{packageType:'module'}});
  assert.ok(m.files.every(f=>f.roundTrip==='equal'&&f.nativeAst==='equal'));
  assert.equal(m.diagnostics.raw.status,'equal');assert.equal(m.graphRoundTrip.status,'equal');
  assert.deepEqual(m.diagnostics.original.diagnostics.map(d=>d.code),codes);
  const generate=Object.fromEntries(Object.entries(files).map(([name,s])=>[name,roundTrip(s).code]));
  const reports=[files,generate].map(f=>compareNativeImports({files:{...f,'package.json':'{"type":"module"}'},compiler}));
  for(const c of reports){
   assert.equal(c.status,'measured');assert.deepEqual(c.diagnostics.map(d=>d.code),codes);
   const b=c.bindings.find(b=>b.name==='token');assert.ok(b);assert.equal(b.typeOnly,true);assert.equal(b.status,status);
   if(status==='verified')assert.equal(b.matched.file,'dep.ts');
   else assert.equal(b.matched,undefined);
  }
  assert.deepEqual(reports[0].diagnostics.map(d=>[d.code,d.message]),reports[1].diagnostics.map(d=>[d.code,d.message]));
 }
});

test('computed type member retains exact native spelling, checked JSON rejects forged child/text and nonnative versions',()=>{
 const r=same(example).before,doc=JSON.parse(serializeIR(r.ir).code),p='/body/1/members/0';
 assert.equal(doc.version,2);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,r.ir);
 assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);
 assert.equal(preparePortableV1({from:'json',source:JSON.stringify(doc)}).ok,false);
 assert.throws(()=>emitTypeScript(r.ir));assert.throws(()=>emitPython(r.ir));
 for(const mutate of [
  n=>n.key.identifier.name='different',n=>n.key.identifier.extra=true,n=>n.key.kind='ref',n=>delete n.key,
  n=>n.type.returns='number',n=>n.type.params[0].name='other',n=>n.optional=false,n=>delete n.readonly,
  n=>n.text=n.text.replace('[key]','["key"]'),n=>n.text+=' ; injected: number;',n=>delete n.text,n=>n.extra=true
 ]){
  const d=structuredClone(doc);mutate(at(d.ir,p));assert.equal(importJSON(JSON.stringify(d)).ir,null,JSON.stringify(d));
 }
});

if(process.env.LIRA_HISTORICAL_NPM_CACHE)test('actual fixed previous v2 reader refuses computed signature variant and accepts its own opaque document',()=>{
 const source='const key=Symbol(); interface I { [key]: number; }',r=same(source).before;
 const doc=serializeIR(r.ir).code,first=runHistoricalReader([doc],[source]);
 assert.equal(first.version,'5.9.3');assert.equal(first.observations[0].ir,null);
 const old=JSON.parse(first.originals[0]);
 assert.equal(old.version,2);assert.equal(old.ir.body[1].members[0].kind,'opaque');
 const second=runHistoricalReader([first.originals[0]],[]);
 assert.deepEqual(second.observations[0].ir,old.ir);
});
