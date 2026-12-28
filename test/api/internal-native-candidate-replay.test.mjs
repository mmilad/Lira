// LIRA-272: strict private identity metadata admission. The caller supplies
// no candidate source, project compiler evidence, public JSON or IR.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as api from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {proveInternalRowDependency,proveInternalRowCandidate,replayInternalRowCandidate} from '../../tools/bidirectional/native-project.mjs';
import {roundTrip,serializeIR,importJSON,operations} from '../../tools/bidirectional/index.mjs';
const a='import type { Row } from "./dep.mjs";\nexport function f(row:Row):number { function helper(x:number):number { return row.start+x; } return helper(1); }';
const good='export interface Row { start:number; }',bad='export interface Row { start:string; }';
const make=(dep=good,source=a)=>({files:{'app.mts':source,...(dep===null?{}:{'dep.mts':dep})},entry:'app.mts',unitPath:'app.mts',compiler:{module:'NodeNext',moduleResolution:'NodeNext'}});
const canonical='// module input\nimport type { Row } from "./dep.mjs";\n\nexport function f(row: Row): number {\n  function helper(x:number):number { return row.start+x; }\n  return helper(1);\n}\n';
const meta={version:'row-candidate-replay-v1',originalDigest:'b5f40b80a54729ac06256b36da84c65946b1682d5ac96f732f08359041543069',candidateDigest:'c8a7c47c7e738b2e2977fb7a756911218ae2b1c405b3964aa9ae7b951fdb8e0a',candidateTextDigest:'e593b2008a9079dc88e86b8117461313739d78528845e4caa78be7702783a3f1'};
const hash=s=>createHash('sha256').update(s).digest('hex'), metadata=p=>({version:meta.version,originalDigest:p.original.digest,candidateDigest:p.candidate.digest,candidateTextDigest:p.candidate.textDigest});
const strict={sourceTrivia:'preserve'},request={from:'ts',source:a,...strict},registered=createLira({plugins:[api.typescript]});
const refused=reason=>({status:'refused',reason});
function frozen(v){if(v&&typeof v==='object'){assert.ok(Object.isFrozen(v));for(const q of Object.values(v))frozen(q);}}
function project(input){return api.compareNativeImports({files:input.files,entry:input.entry,compiler:input.compiler});}
test('private Row replay admits only four scalar identities and regenerates exact generated-only candidate evidence',async t=>{
 const input=make(),prior=await proveInternalRowCandidate(input),priorDependency=await proveInternalRowDependency(input),priorProject=project(input);
 assert.equal(prior.status,'proved');assert.deepEqual(metadata(prior),meta);assert.equal(Buffer.byteLength(JSON.stringify(prior)),4671);assert.equal(Buffer.byteLength(JSON.stringify(meta)),295);assert.equal(prior.candidate.source,canonical);assert.equal(hash(canonical),meta.candidateTextDigest);
 const legacy=roundTrip(a,undefined,strict),legacyDefault=roundTrip(a),doc=serializeIR(legacy.before.ir).code,checked=importJSON(doc),sourcebacked=api.convert(request,{target:'ts',sourceMap:true}),sourcefree=api.compile(legacy.before.ir,{target:'ts',sourceMap:true});
 assert.equal(legacy.ok,true);assert.equal(legacy.before.links.length,3);assert.equal(operations(legacy.before.ir).length,9);assert.equal(hash(doc),'2cc32633552529a8beef59e9021c9a65333f0dfdfbc28529d118d0e0dc2a54b6');assert.deepEqual(legacy.before.diagnostics.map(({code,start,end})=>[code,start,end]),[[2792,25,36]]);assert.deepEqual(legacy.after.diagnostics.map(({code,start,end})=>[code,start,end]),[[2792,41,52]]);assert.deepEqual(sourcebacked,registered.convert(request,{target:'ts',sourceMap:true}));assert.deepEqual(prior.sourceBackedMap,sourcebacked.files[0].map);assert.deepEqual(prior.sourceFreeMap,sourcefree.files[0].map);
 const expected={status:'proved',...meta,code:canonical,sourceFreeMap:prior.sourceFreeMap},actual=await replayInternalRowCandidate(input,meta);assert.deepEqual(actual,expected);frozen(actual);assert.equal(actual.sourceFreeMap.length,14);assert.deepEqual(actual.sourceFreeMap,prior.sourceBackedMap.map(({source,...m})=>m));assert.ok(actual.sourceFreeMap.every(m=>!Object.hasOwn(m,'source')));assert.deepEqual(Object.keys(actual),['status','version','originalDigest','candidateDigest','candidateTextDigest','code','sourceFreeMap']);assert.ok(!('original' in actual)&&!('observations' in actual)&&!('sourceBackedMap' in actual)&&!('ir' in actual));assert.equal('replayInternalRowCandidate' in api,false);
 assert.deepEqual(await replayInternalRowCandidate(input,Object.assign(Object.create(null),meta)),expected);
 const canon=make(good,canonical),canonProof=await proveInternalRowCandidate(canon),canonMeta=metadata(canonProof),canonExpected={...expected,...canonMeta};assert.equal(canonMeta.originalDigest,canonMeta.candidateDigest);assert.deepEqual(await replayInternalRowCandidate(canon,canonMeta),canonExpected);assert.deepEqual(await replayInternalRowCandidate(canon,meta),refused('context-mismatch'));
 const renamed=make(good,a.replaceAll('helper','h')),renameProof=await proveInternalRowCandidate(renamed),renameMeta=metadata(renameProof);assert.equal(renameProof.status,'proved');assert.notEqual(renameMeta.originalDigest,meta.originalDigest);const renamedReplay=await replayInternalRowCandidate(renamed,renameMeta);assert.deepEqual(renamedReplay,{status:'proved',...renameMeta,code:renameProof.candidate.source,sourceFreeMap:renameProof.sourceFreeMap});assert.deepEqual(await replayInternalRowCandidate(input,renameMeta),refused('context-mismatch'));assert.deepEqual(await replayInternalRowCandidate(renamed,meta),refused('context-mismatch'));
 const alternatives=[
  [canonical.replaceAll('helper','h'),'207404041345c63af6cec046d7e66df46416eedec564ae9df750732392714e71','b59d6120f080b2475b1da2f6900b088297172b9c40c676d974aa47f05d6f2b40'],
  [canonical.replace('function f(','function g('),'efb59c2eeb859f60c5fe094d420db5f718df9e14e16934d19afe5699a7c8e304','9d10b9006290fae207dc71cbf1a40694701b9cd029a905018fe2d8261bc83315'],
  [canonical.replace('  return helper(1);','  // extra\n  return helper(1);'),'2eb4d4dab84ee633f1f2f6206e8746baafae799ee26b210550407e4d9c176945','138eeec6ceec82f3aadc6d7373025bc647f11dfe011c95bc287b7b673ea93e2d'],
  [canonical.replace('row: Row','row:Row'),'b0834cb86bd7c55eb558069dcf39a1d2c1f8ef144997c03064d834ba591abc03','6dfefbb5c2a9e139ad0e251b0b19721b854b02c8cb810526350659f2f16d1187']
 ];
 for(const [alt,digest,textDigest]of alternatives){const independent=await proveInternalRowDependency(make(good,alt));assert.equal(independent.status,'proved');assert.equal(independent.digest,digest);assert.equal(hash(alt),textDigest);assert.deepEqual(await replayInternalRowCandidate(input,{...meta,candidateDigest:digest,candidateTextDigest:textDigest}),refused('candidate-mismatch'));}
 assert.deepEqual(await replayInternalRowCandidate(input,{...meta,candidateDigest:'0'.repeat(64)}),refused('candidate-mismatch'));assert.deepEqual(await replayInternalRowCandidate(input,{...meta,candidateTextDigest:'0'.repeat(64)}),refused('candidate-mismatch'));
 for(const [dep,digest,code,start,end]of [[bad,'ed625f70278369fa7960329ce2144496ae6dc192da6c2912d1f1a1eaf8e716e2',2322,109,115],[null,'5d9e3ff890140bdc6260353e62a44a3e548bd560aa39f8e1151d4d10ea3d2651',2307,25,36]]){
  const p=await proveInternalRowDependency(make(dep));assert.equal(p.digest,digest);assert.deepEqual(p.diagnostics.map(d=>[d.code,d.start,d.end]),[[code,start,end]]);assert.deepEqual(await replayInternalRowCandidate(make(dep),meta),refused('context-mismatch'));assert.deepEqual(await replayInternalRowCandidate(make(dep),{...meta,originalDigest:digest}),refused('diagnosed-context'));
 }
 for(const changed of [{...make(),files:{...input.files,'dep.mts':good+' '}},{...make(),entry:'dep.mts'},{...make(),unitPath:'dep.mts'},{...make(),compiler:{...input.compiler,strict:false}},{...make(),compiler:{...input.compiler,lib:['lib.es2022.d.ts','lib.es2015.core.d.ts']}},{...make(),files:{...input.files,'unused.d.ts':'declare var v:number;'}}])assert.deepEqual(await replayInternalRowCandidate(changed,meta),refused('context-mismatch'));
 const mutableInput=make(),mutableMeta={...meta},pending=replayInternalRowCandidate(mutableInput,mutableMeta);
 mutableInput.files['app.mts']=a.replace('f(','g(');mutableInput.files['dep.mts']=bad;mutableInput.entry='dep.mts';mutableInput.unitPath='dep.mts';mutableInput.compiler.lib=['lib.es2015.core.d.ts'];mutableMeta.version='wrong';mutableMeta.originalDigest='0'.repeat(64);mutableMeta.candidateDigest='0'.repeat(64);mutableMeta.candidateTextDigest='0'.repeat(64);assert.deepEqual(await pending,expected);
 let getterReads=0,inputReads=0,ownReads=0;const getter={...meta};Object.defineProperty(getter,'candidateDigest',{enumerable:true,get(){getterReads++;return meta.candidateDigest;}});
 const hidden={...meta};Object.defineProperty(hidden,'candidateDigest',{value:meta.candidateDigest,enumerable:false});
 const hostile=new Proxy({}, {getPrototypeOf(){throw new Proxy({}, {getPrototypeOf(){throw Error('trap');}});}}),untouched=new Proxy(input,{getPrototypeOf(){inputReads++;throw Error('input must not be touched for invalid metadata');}});
 const proxied=new Proxy({...meta},{get(){throw Error('no caller ordinary property reads');},ownKeys(x){ownReads++;return Reflect.ownKeys(x);}}),proxyPending=replayInternalRowCandidate(input,proxied),initialReads=ownReads;assert.deepEqual(await proxyPending,expected);assert.equal(ownReads,initialReads);
 const invalid=[null,[],{},prior,{...meta,version:'row-candidate-replay-v2'},{...meta,originalDigest:undefined},{...meta,candidateDigest:'A'.repeat(64)},{...meta,candidateTextDigest:'0'.repeat(63)},{...meta,candidateTextDigest:0},{...meta,candidateTextDigest:new String(meta.candidateTextDigest)},{...meta,source:canonical},{...meta,ir:legacy.before.ir},{...meta,observations:prior.original.observations},{...meta,refs:legacy.before.links},{...meta,sourceFreeMap:prior.sourceFreeMap},{...meta,extra:true},getter,hidden,{...meta,[Symbol('hidden')]:true},Object.assign(Object.create({unexpected:true}),meta),hostile,new Proxy(meta,{ownKeys(){throw Error('trap');}})];
 for(const name of Object.keys(meta)){const partial={...meta};delete partial[name];invalid.push(partial);}
 for(const m of invalid)assert.deepEqual(await replayInternalRowCandidate(untouched,m),refused('invalid-metadata'));
 assert.equal(getterReads,0);assert.equal(inputReads,0);assert.deepEqual(await replayInternalRowCandidate(input),refused('invalid-metadata'));assert.deepEqual(await replayInternalRowCandidate(input,meta,canonical),refused('invalid-metadata'));
 assert.deepEqual(await proveInternalRowCandidate(input),prior);assert.deepEqual(await proveInternalRowDependency(input),priorDependency);assert.deepEqual(project(input),priorProject);assert.deepEqual(roundTrip(a,undefined,strict),legacy);assert.deepEqual(roundTrip(a),legacyDefault);assert.deepEqual(importJSON(doc),checked);assert.deepEqual(api.convert(request,{target:'ts',sourceMap:true}),sourcebacked);assert.deepEqual(api.compile(legacy.before.ir,{target:'ts',sourceMap:true}),sourcefree);
 if(process.env.LIRA_CHROMIUM){
  const {createRequire}=await import('node:module'),{once}=await import('node:events'),{playgroundServer}=await import('../../tools/serve.mjs');
  const {chromium}=createRequire(import.meta.url)('playwright');const browser=await chromium.launch({executablePath:process.env.LIRA_CHROMIUM});t.after(()=>browser.close());
  const server=playgroundServer().listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  const cases=[[input,meta],[make(bad),{...meta,originalDigest:'ed625f70278369fa7960329ce2144496ae6dc192da6c2912d1f1a1eaf8e716e2'}],[make(null),{...meta,originalDigest:'5d9e3ff890140bdc6260353e62a44a3e548bd560aa39f8e1151d4d10ea3d2651'}],[input,{...meta,candidateDigest:alternatives[0][1],candidateTextDigest:alternatives[0][2]}],[canon,canonMeta],[input,{...meta,extra:true}]];
  const actual=await page.evaluate(async inputs=>{
   const {replayInternalRowCandidate}=await import('/tools/bidirectional/native-project.mjs');
   return {secure:isSecureContext,crypto:typeof globalThis.crypto?.subtle?.digest,results:await Promise.all(inputs.map(args=>replayInternalRowCandidate(...args)))};
  },cases);
  assert.equal(actual.secure,true);assert.equal(actual.crypto,'function');assert.deepEqual(actual.results,await Promise.all(cases.map(args=>replayInternalRowCandidate(...args))));
  t.diagnostic('actual Chromium '+browser.version()+' secure-context private metadata replay complete GOOD/BAD/missing/forged/canonical/invalid objects equal Node');
 }else t.diagnostic('private metadata replay Chromium probe requires explicit LIRA_CHROMIUM; not run in this environment');
});
