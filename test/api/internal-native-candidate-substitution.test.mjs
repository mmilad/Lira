// LIRA-271: one private authenticated canonical candidate substitution,
// never a project-aware JSON/profile, public writer or replay route.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as api from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {proveInternalRowCandidate,proveInternalRowDependency} from '../../tools/bidirectional/native-project.mjs';
import {roundTrip,serializeIR,importJSON,operations} from '../../tools/bidirectional/index.mts';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
const a='import type { Row } from "./dep.mjs";\nexport function f(row:Row):number { function helper(x:number):number { return row.start+x; } return helper(1); }';
const good='export interface Row { start:number; }',bad='export interface Row { start:string; }';
const make=(dep=good,source=a)=>({files:{'app.mts':source,...(dep===null?{}:{'dep.mts':dep})},entry:'app.mts',unitPath:'app.mts',compiler:{module:'NodeNext',moduleResolution:'NodeNext'}});
const canonical='// module input\nimport type { Row } from "./dep.mjs";\n\nexport function f(row: Row): number {\n  function helper(x:number):number { return row.start+x; }\n  return helper(1);\n}\n';
const originDigest='b5f40b80a54729ac06256b36da84c65946b1682d5ac96f732f08359041543069',candidateDigest='c8a7c47c7e738b2e2977fb7a756911218ae2b1c405b3964aa9ae7b951fdb8e0a',textDigest='e593b2008a9079dc88e86b8117461313739d78528845e4caa78be7702783a3f1';
const strict={sourceTrivia:'preserve'},req={from:'ts',source:a,...strict},registered=createLira({plugins:[api.typescript]});
const hash=x=>createHash('sha256').update(x).digest('hex'),raw=s=>triviaAstShape(compileUnit(s).file);
function frozen(v){if(v&&typeof v==='object'){assert.ok(Object.isFrozen(v));for(const q of Object.values(v))frozen(q);}}
function project(input){return api.compareNativeImports({files:input.files,entry:input.entry,compiler:input.compiler});}
test('private canonical Row candidate is the exact authenticated unit substitution with separate original and generated-only map evidence',async t=>{
 const input=make(),legacy=roundTrip(a,undefined,strict),legacyDefault=roundTrip(a),doc=serializeIR(legacy.before.ir).code,replay=importJSON(doc);
 const sourcebacked=api.convert(req,{target:'ts',sourceMap:true}),sourcefree=api.compile(legacy.before.ir,{target:'ts',sourceMap:true});
 const projectBefore=project(input),projectCandidate=project(make(good,canonical));
 assert.ok(legacy.ok);assert.equal(legacy.code,canonical);assert.deepEqual(raw(a),raw(canonical));assert.deepEqual(legacy.before.ir,legacy.after.ir);assert.deepEqual(legacy.before.links,legacy.after.links);assert.deepEqual(operations(legacy.before.ir),operations(legacy.after.ir));assert.deepEqual(fingerprint(legacy.before.diagnostics),fingerprint(legacy.after.diagnostics));assert.equal(legacy.before.links.length,3);assert.equal(operations(legacy.before.ir).length,9);assert.deepEqual(legacy.before.diagnostics.map(({code,start,end})=>[code,start,end]),[[2792,25,36]]);assert.deepEqual(legacy.after.diagnostics.map(({code,start,end})=>[code,start,end]),[[2792,41,52]]);assert.equal(hash(doc),'2cc32633552529a8beef59e9021c9a65333f0dfdfbc28529d118d0e0dc2a54b6');assert.equal(hash(canonical),textDigest);assert.equal(roundTrip(canonical,undefined,strict).code,canonical);
 assert.deepEqual(sourcebacked,registered.convert(req,{target:'ts',sourceMap:true}));assert.equal(sourcebacked.files[0].code,canonical);assert.equal(sourcefree.files[0].code,canonical);assert.deepEqual(sourcefree.files[0].map,sourcebacked.files[0].map.map(({source,...m})=>m));
 const positive=await proveInternalRowCandidate(input,originDigest),original=await proveInternalRowDependency(input),candidate=await proveInternalRowDependency(make(good,canonical));
 assert.equal(positive.status,'proved');assert.deepEqual(positive.original,original);assert.deepEqual(positive.candidate,{...candidate,source:canonical,textDigest});assert.equal(positive.original.digest,originDigest);assert.equal(positive.candidate.digest,candidateDigest);assert.notEqual(originDigest,candidateDigest);assert.deepEqual(positive.original.diagnostics,[]);assert.deepEqual(positive.candidate.diagnostics,[]);assert.deepEqual(positive.sourceBackedMap,sourcebacked.files[0].map);assert.deepEqual(positive.sourceFreeMap,sourcefree.files[0].map);assert.equal(positive.sourceBackedMap.length,14);assert.deepEqual(positive.standalone,{links:3,operations:9,diagnosticFingerprint:fingerprint(legacy.before.diagnostics)});frozen(positive);
 assert.deepEqual(positive.original.observations.interface,positive.candidate.observations.interface);assert.deepEqual(positive.original.observations.member,positive.candidate.observations.member);assert.deepEqual(positive.original.observations.capturedReference,{file:'app.mts',start:116,end:119});assert.deepEqual(positive.candidate.observations.capturedReference,{file:'app.mts',start:137,end:140});assert.deepEqual(positive.sourceBackedMap.find(m=>m.path==='/body/1/body/0/body/0/value/left'),{path:'/body/1/body/0/body/0/value/left',start:137,end:146,source:{path:'/body/1/body/0/body/0/value/left',start:116,end:125}});assert.ok(positive.sourceBackedMap.every(m=>m.source.start!==116||m.source.end!==119));assert.ok(positive.sourceFreeMap.every(m=>!Object.hasOwn(m,'source')));
 assert.deepEqual(projectBefore.counts,projectCandidate.counts);assert.deepEqual(projectBefore.bindings[0].native.declarations,projectCandidate.bindings[0].native.declarations);assert.deepEqual(projectBefore.bindings[0].at,{start:14,end:17});assert.deepEqual(projectCandidate.bindings[0].at,{start:30,end:33});
 assert.deepEqual(await proveInternalRowCandidate(input),positive);assert.deepEqual(await proveInternalRowCandidate(input,originDigest,canonical),positive);
 const already=await proveInternalRowCandidate(make(good,canonical),candidateDigest,canonical);assert.equal(already.status,'proved');assert.equal(already.original.digest,candidateDigest);assert.equal(already.candidate.digest,candidateDigest);assert.equal(already.candidate.textDigest,textDigest);assert.ok(already.sourceBackedMap.every(m=>m.source.start===m.start&&m.source.end===m.end));
 const renamed=canonical.replaceAll('helper','h'),exportRenamed=canonical.replace('function f(','function g('),comment=canonical.replace('  return helper(1);','  // extra\n  return helper(1);'),format=canonical.replace('row: Row','row:Row');
 for(const alternate of [renamed,exportRenamed,comment,format]){
  const independently=await proveInternalRowDependency(make(good,alternate));assert.equal(independently.status,'proved');const own=roundTrip(alternate,undefined,strict);assert.ok(own.ok);
  if(alternate===format){assert.deepEqual(raw(alternate),raw(canonical));assert.deepEqual(own.before.ir,legacy.before.ir);assert.equal(own.code,canonical);}else if(alternate===comment){assert.deepEqual(raw(alternate),raw(canonical));assert.notDeepEqual(own.before.ir,legacy.before.ir);}else assert.notDeepEqual(raw(alternate),raw(canonical));
  assert.deepEqual(await proveInternalRowCandidate(input,originDigest,alternate),{status:'refused',reason:'candidate-mismatch',originalDigest:originDigest});
 }
 const ownRename=await proveInternalRowCandidate(make(good,a.replaceAll('helper','h')));assert.equal(ownRename.status,'proved');assert.notEqual(ownRename.original.digest,originDigest);
 for(const [dep,dx,from,to]of [[bad,2322,'ed625f70278369fa7960329ce2144496ae6dc192da6c2912d1f1a1eaf8e716e2','4910295a1b7ec4ae28153061e02f69ad62b38786d572a9b4495342a5048c23e9'],[null,2307,'5d9e3ff890140bdc6260353e62a44a3e548bd560aa39f8e1151d4d10ea3d2651','c91ed980706ee23e7f867a531fcd4868b65fa0f571bf4aa82ac7875cfa9e0e42']]){
  const originalRefusal=await proveInternalRowDependency(make(dep)),candidateRefusal=await proveInternalRowDependency(make(dep,canonical));
  assert.equal(originalRefusal.digest,from);assert.equal(candidateRefusal.digest,to);assert.equal(candidateRefusal.status,'refused');assert.deepEqual(candidateRefusal.diagnostics.map(d=>d.code),[dx]);
  assert.deepEqual(await proveInternalRowCandidate(make(dep),from,canonical),originalRefusal);
 }
 for(const changed of [{...make(),files:{...input.files,'dep.mts':good+' '}},{...make(),unitPath:'dep.mts'},{...make(),entry:'dep.mts'},{...make(),compiler:{...input.compiler,strict:false}},{...make(),compiler:{...input.compiler,lib:['lib.es2022.d.ts','lib.es2015.core.d.ts']}},{...make(),files:{...input.files,'unused.d.ts':'declare var v:number;'}}]){
  assert.equal((await proveInternalRowCandidate(changed,originDigest,canonical)).reason,'context-mismatch');
 }
 assert.equal((await proveInternalRowCandidate(input,candidateDigest,canonical)).reason,'context-mismatch');assert.equal((await proveInternalRowCandidate(make(good,canonical),originDigest,canonical)).reason,'context-mismatch');
 const mutable=make(),pending=proveInternalRowCandidate(mutable,originDigest,canonical);mutable.files['dep.mts']=bad;mutable.files['app.mts']=a.replace('f(','g(');mutable.entry='dep.mts';mutable.unitPath='dep.mts';mutable.compiler.lib=['lib.es2015.core.d.ts'];assert.deepEqual(await pending,positive);
 let accesses=0;const accessor=make();Object.defineProperty(accessor.files,'dep.mts',{enumerable:true,get(){accesses++;return good;}});
 for(const [x,expected,supplied]of [[accessor,originDigest,canonical],[{...make(),entry:'missing.mts'},originDigest,canonical],[input,'bad',canonical],[input,originDigest,{text:canonical}],[input,originDigest,canonical+'\ud800'],[{...make(),candidate:canonical},originDigest,canonical]])assert.deepEqual(await proveInternalRowCandidate(x,expected,supplied),{status:'refused',reason:'invalid-context'});
 assert.equal(accesses,0);assert.equal('proveInternalRowCandidate' in api,false);
 assert.deepEqual(roundTrip(a,undefined,strict),legacy);assert.deepEqual(roundTrip(a),legacyDefault);assert.deepEqual(importJSON(doc),replay);assert.deepEqual(api.convert(req,{target:'ts',sourceMap:true}),sourcebacked);assert.deepEqual(api.compile(legacy.before.ir,{target:'ts',sourceMap:true}),sourcefree);assert.deepEqual(project(input),projectBefore);assert.deepEqual(project(make(good,canonical)),projectCandidate);
 if(process.env.LIRA_CHROMIUM){
  const {createRequire}=await import('node:module'),{once}=await import('node:events'),{playgroundServer}=await import('../../tools/serve.mts');
  const {chromium}=createRequire(import.meta.url)('playwright');const browser=await chromium.launch({executablePath:process.env.LIRA_CHROMIUM});t.after(()=>browser.close());
  const server=playgroundServer().listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  const cases=[[input,originDigest,canonical],[make(bad),undefined,canonical],[make(null),undefined,canonical],[input,originDigest,renamed],[make(good,canonical),candidateDigest,canonical]];
  const actual=await page.evaluate(async inputs=>{
   const {proveInternalRowCandidate}=await import('/tools/bidirectional/native-project.mjs');return {secure:isSecureContext,crypto:typeof globalThis.crypto?.subtle?.digest,results:await Promise.all(inputs.map(args=>proveInternalRowCandidate(...args)))};
  },cases);
  assert.equal(actual.secure,true);assert.equal(actual.crypto,'function');assert.deepEqual(actual.results,await Promise.all(cases.map(args=>proveInternalRowCandidate(...args))));
  t.diagnostic('actual Chromium '+browser.version()+' secure-context private canonical candidate proof complete GOOD/BAD/missing/alternate/canonical objects equal Node');
 }else t.diagnostic('private candidate Chromium probe requires explicit LIRA_CHROMIUM; not run in this environment');
});
