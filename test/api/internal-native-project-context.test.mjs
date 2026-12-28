// LIRA-270: private precursor, not a public project-aware reader or writer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as api from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {proveInternalRowDependency} from '../../tools/bidirectional/native-project.mjs';
import {librarySources,compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {roundTrip,serializeIR,importJSON,operations} from '../../tools/bidirectional/index.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
const app='import type { Row } from "./dep.mjs";\nexport function f(row:Row):number { function helper(x:number):number { return row.start+x; } return helper(1); }';
const good='export interface Row { start:number; }',bad='export interface Row { start:string; }';
const config={module:'NodeNext',moduleResolution:'NodeNext'}, make=(dep=good)=>({files:{'app.mts':app,...(dep===null?{}:{'dep.mts':dep})},entry:'app.mts',unitPath:'app.mts',compiler:{...config}});
const strict={sourceTrivia:'preserve'}, registered=createLira({plugins:[api.typescript]});
const hash=x=>createHash('sha256').update(x).digest('hex');
const GOLD={GOOD:'b5f40b80a54729ac06256b36da84c65946b1682d5ac96f732f08359041543069',BAD:'ed625f70278369fa7960329ce2144496ae6dc192da6c2912d1f1a1eaf8e716e2',MISSING:'5d9e3ff890140bdc6260353e62a44a3e548bd560aa39f8e1151d4d10ea3d2651',strictFalse:'cdb180a67bd078fa53004f7444383b6336ffd1b164a447ccf5da4b2b707d9987',CRLF:'be3f162efefad0dc318194a259e5c17563cdb3f4d44cae89aa2ab1b5cce7cc6a',BOM:'af4c6854ce42880408021cd81b776d1f5d30b221bde2761d6240686447a5e0c7',ambient:'b6dad244481f43f7a5a231b703db251d300669815a6419a293d2781184f64bd6'};
// Separate Node-only test hash producer: stream updates and Buffer framing.
function independentDigest(input) {
 const libs=librarySources(),lib=input.compiler.lib??['lib.es2022.d.ts'],names=Object.keys(input.files).sort(),roots=names.filter(f=>/\.m?ts$/.test(f)),h=createHash('sha256');
 const fields=['lira-native-project-context','1','5.9.3','legacy',input.unitPath,'entry-present',input.entry,
 'NodeNext','NodeNext','ES2022',String(input.compiler.strict??true),String(input.compiler.verbatimModuleSyntax??false),String(input.compiler.allowImportingTsExtensions??false),'noEmit=true','skipLibCheck=true','types=[]','allowJs=false','libReplacement=false',
 String(lib.length),...lib,String(roots.length),...roots,String(names.length),...names.flatMap(f=>[f,f.endsWith('package.json')?'package':f.endsWith('.lira')?'lira':'ts',input.files[f]]),
 String(Object.keys(libs).length),...Object.keys(libs).sort().flatMap(k=>[k,libs[k]])];
 for(const s of fields){assert.ok(s.isWellFormed());const b=Buffer.from(s,'utf8'),len=Buffer.alloc(4);len.writeUInt32BE(b.length);h.update(len);h.update(b);}return h.digest('hex');
}
function project(input){return api.compareNativeImports({files:input.files,entry:input.entry,compiler:input.compiler});}
function deepFrozen(v){if(v&&typeof v==='object'){assert.ok(Object.isFrozen(v));for(const child of Object.values(v))deepFrozen(child);}}
test('internal immutable supplied-map identity and same-program finite Row capture evidence fail closed without changing public standalone replay',async t=>{
 const base=make(), wrong=make(bad), missing=make(null), publicBase=project(base), publicBad=project(wrong), publicMissing=project(missing);
 assert.equal(Object.keys(librarySources()).length,57);assert.equal(hash(JSON.stringify(Object.keys(librarySources()).sort().map(k=>[k,hash(librarySources()[k])]))),'d4e36541002745e554cd7906394f1226fa8c48645a0036847120e0a27691afde');
 assert.deepEqual(publicBase.edges,publicBad.edges);assert.deepEqual(publicBase.bindings,publicBad.bindings);assert.deepEqual(publicBase.diagnostics,[]);assert.deepEqual(publicBad.diagnostics.map(({code,file,start,end})=>[code,file,start,end]),[[2322,'app.mts',109,115]]);assert.deepEqual(publicMissing.diagnostics.map(({code,file,start,end})=>[code,file,start,end]),[[2307,'app.mts',25,36]]);assert.equal(publicBase.omissions.length,0);assert.equal(publicBad.omissions.length,0);assert.equal(publicMissing.omissions.length,1);
 assert.equal(publicBase.edges[0].status,'verified');assert.deepEqual(publicBase.edges[0].native,{status:'resolved',file:'dep.mts',format:'esm',mode:'esm',diagnostics:[]});assert.deepEqual(publicBase.bindings[0].native.declarations,[{file:'dep.mts',start:0,end:38}]);assert.equal(publicMissing.edges[0].status,'missing');assert.equal(publicMissing.bindings[0].status,'missing');
 const legacy=roundTrip(app,undefined,strict),legacyDefault=roundTrip(app),doc=serializeIR(legacy.before.ir).code,replay=importJSON(doc),free=api.compile(legacy.before.ir,{target:'ts',sourceMap:true}),request={from:'ts',source:app,...strict},out=api.convert(request,{target:['ts','json'],sourceMap:true});
 assert.equal(legacy.ok,true);assert.equal(legacy.before.links.length,3);assert.equal(operations(legacy.before.ir).length,9);assert.equal(free.files[0].map.length,14);assert.deepEqual(legacy.before.diagnostics.map(({code,start,end})=>[code,start,end]),[[2792,25,36]]);assert.equal(hash(doc),'2cc32633552529a8beef59e9021c9a65333f0dfdfbc28529d118d0e0dc2a54b6');
 assert.deepEqual(legacy.before.ir,legacy.after.ir);assert.deepEqual(legacy.before.links,legacy.after.links);assert.deepEqual(fingerprint(legacy.before.diagnostics),fingerprint(legacy.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(app).file),triviaAstShape(compileUnit(legacy.code).file));assert.deepEqual(out,registered.convert(request,{target:['ts','json'],sourceMap:true}));assert.equal(out.files[0].code,legacy.code);assert.equal(free.files[0].code,legacy.code);assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
 const positive=await proveInternalRowDependency(base),negative=await proveInternalRowDependency(wrong),unresolved=await proveInternalRowDependency(missing);
 for(const [input,result,key,dx,ty]of [[base,positive,'GOOD',[], 'number'],[wrong,negative,'BAD',[2322],'string'],[missing,unresolved,'MISSING',[2307],'any']]){
  assert.equal(result.digest,GOLD[key]);assert.equal(result.digest,independentDigest(input));assert.equal(result.status,key==='GOOD'?'proved':'refused');assert.deepEqual(result.diagnostics.map(d=>d.code),dx);assert.equal(result.observations.helperSignature,'(x: number): number');assert.equal(result.observations.memberType,ty);deepFrozen(result);
  assert.deepEqual(roundTrip(app,undefined,strict),legacy);assert.deepEqual(roundTrip(app),legacyDefault);assert.deepEqual(importJSON(doc),replay);assert.deepEqual(api.compile(legacy.before.ir,{target:'ts',sourceMap:true}),free);assert.deepEqual(api.convert(request,{target:['ts','json'],sourceMap:true}),out);
 }
 const obs=positive.observations;
 assert.deepEqual(obs,{import:{file:'app.mts',start:0,end:37},alias:{file:'app.mts',start:14,end:17},interface:{file:'dep.mts',start:0,end:38},member:{file:'dep.mts',start:23,end:36},owner:{file:'app.mts',start:38,end:150},outerFormal:{file:'app.mts',start:56,end:63},capturedReference:{file:'app.mts',start:116,end:119},helper:{file:'app.mts',start:74,end:130},helperFormal:{file:'app.mts',start:90,end:98},memberAccess:{file:'app.mts',start:116,end:125},call:{file:'app.mts',start:138,end:147},selectedModule:'dep.mts',importedInterface:true,selectedMember:true,memberType:'number',binaryType:'number',helperSignature:'(x: number): number'});
 assert.deepEqual(negative.observations,{...obs,memberType:'string',binaryType:'string'});assert.equal(unresolved.observations.selectedModule,null);assert.equal(unresolved.observations.interface,null);assert.equal(unresolved.observations.selectedMember,false);
 assert.equal('proveInternalRowDependency' in api,false);
 const reordered={...make(),files:{'dep.mts':good,'app.mts':app}},defaults={...make(),compiler:{...config,target:'ES2022',strict:true,lib:['lib.es2022.d.ts'],verbatimModuleSyntax:false,allowImportingTsExtensions:false}};
 for(const input of [reordered,defaults])assert.deepEqual(await proveInternalRowDependency(input),positive);
 const changed=[
  ['strictFalse',{...make(),compiler:{...config,strict:false}}],
  ['CRLF',{...make(),files:{'app.mts':app.replace('\n','\r\n'),'dep.mts':good}}],
  ['BOM',{...make(),files:{'app.mts':'\ufeff'+app,'dep.mts':good}}],
  ['ambient',{...make(),files:{...base.files,'unused.d.ts':'declare var v:number;'}}]
 ];
 for(const [key,input]of changed){const r=await proveInternalRowDependency(input);assert.equal(r.digest,GOLD[key]);assert.equal(r.digest,independentDigest(input));assert.notEqual(r.digest,positive.digest);if(key==='ambient'||key==='strictFalse')assert.equal(r.status,'refused');else assert.equal(r.status,'proved');assert.equal((await proveInternalRowDependency(input,positive.digest)).reason,'context-mismatch');}
 const more=[
  {...make(),files:{...base.files,'package.json':'{"type":"module"}'}},
  {...make(),files:{...base.files,'package.json':'{ "type": "module" }'}},
  {...make(),files:{'app.mts':app,'other.mts':good}},
  {...make(),entry:'dep.mts'},{...make(),unitPath:'dep.mts'},
  {...make(),compiler:{...config,lib:['lib.es2022.d.ts','lib.es2015.core.d.ts']}},
  {...make(),compiler:{...config,verbatimModuleSyntax:true}},
  {...make(),files:{...base.files,'unused.lira':'module unneeded'}}
 ];
 const identities=new Set([positive.digest]);for(const input of more){const r=await proveInternalRowDependency(input);assert.equal(r.digest,independentDigest(input));assert.ok(!identities.has(r.digest));identities.add(r.digest);assert.equal((await proveInternalRowDependency(input,positive.digest)).reason,'context-mismatch');}
 assert.deepEqual(await proveInternalRowDependency(base,positive.digest),positive);assert.equal((await proveInternalRowDependency(base,'0'.repeat(64))).reason,'context-mismatch');
 const mutable=make(),pending=proveInternalRowDependency(mutable);mutable.files['dep.mts']=bad;mutable.compiler.strict=false;mutable.entry='dep.mts';assert.deepEqual(await pending,positive);
 let selectedReads=0;const proxied=make();proxied.files=new Proxy(proxied.files,{get(){throw Error('do not read caller properties');},ownKeys(t){selectedReads++;return Reflect.ownKeys(t);}});const proxyPending=proveInternalRowDependency(proxied),initialReads=selectedReads;assert.deepEqual(await proxyPending,positive);assert.equal(selectedReads,initialReads);
 let getterReads=0;const getter=make();Object.defineProperty(getter.files,'dep.mts',{enumerable:true,get(){getterReads++;return good;}});
 const hostile=new Proxy({}, {getPrototypeOf(){throw new Proxy({}, {getPrototypeOf(){throw Error('trap');}});}});
 const malformed=[getter,hostile,new Proxy(make(),{ownKeys(){throw Error('trap');}}),{...make(),entry:undefined},{...make(),entry:'not.mts'},{...make(),unitPath:'not.mts'},{...make(),entry:'dep.d.ts',files:{'app.mts':app,'dep.d.ts':good}},{...make(),files:{...base.files,'DEP.mts':good}},{...make(),files:{...base.files,'a/../dep.mts':good}},{...make(),files:{...base.files,'e\u0301.mts':good}},{...make(),files:{...base.files,'bad\ud800.mts':good}},{...make(),files:{...base.files,'app.mts':app+'\ud800'}},{...make(),files:{...base.files,'dep.mts':good+'\udc00'}},{...make(),files:{...base.files,'bad.ts':'x'.repeat(16*1024*1024+1)}},{...make(),compiler:{...config,target:'ES2020'}},{...make(),compiler:{...config,lib:['not-a-library']}},{...make(),compiler:{...config,lib:[,'lib.es2022.d.ts']}},{...make(),files:Object.assign(Object.create({unexpected:good}),base.files)},{...make(),resolution:'NodeNext-declarations'}];
 const hidden=make();Object.defineProperty(hidden.files,'hidden.mts',{value:good});malformed.push(hidden,{...make(),files:{...base.files,[Symbol('hidden')]:good}});
 const nestedGetter=make();Object.defineProperty(nestedGetter.compiler,'strict',{enumerable:true,get(){getterReads++;return true;}});malformed.push(nestedGetter);
 for(const input of malformed){const r=await proveInternalRowDependency(input);assert.equal(r.status,'refused');assert.equal(r.reason,'invalid-context');assert.equal(r.digest,undefined);}
 assert.equal(getterReads,0);assert.equal((await proveInternalRowDependency(base,'bad')).reason,'invalid-context');
 // A multibyte field can exceed the byte limit even though its UTF-16
 // length is below it; the aggregate must also be checked before either
 // encoding or hashing. Observe calls, without replacing the proof logic.
 const methods=[[TextEncoder.prototype,'encode'],[TextEncoder.prototype,'encodeInto'],[Object.getPrototypeOf(crypto.subtle),'digest']];
 const saved=methods.map(([obj,key])=>Object.getOwnPropertyDescriptor(obj,key));let encodings=0;
 try{
  for(const [obj,key]of methods)Object.defineProperty(obj,key,{...Object.getOwnPropertyDescriptor(obj,key),value(){encodings++;throw Error('oversize must refuse before encoding/digest');}});
  const bmp='€'.repeat(6*1024*1024),ascii='x'.repeat(16*1024*1024);
  for(const files of [{...base.files,'dep.mts':bmp},{...base.files,'a.mts':ascii,'b.mts':ascii,'c.mts':ascii,'d.mts':ascii}]){
   assert.deepEqual(await proveInternalRowDependency({...base,files}),{status:'refused',reason:'invalid-context'});
  }
  assert.equal(encodings,0);
 }finally{for(const [i,[obj,key]]of methods.entries())Object.defineProperty(obj,key,saved[i]);}
 assert.deepEqual(await proveInternalRowDependency(base),positive);
 const renamed={...make(),files:{'app.mts':app.replaceAll('Row','RecordValue').replaceAll('row','r').replaceAll('start','offset').replaceAll('helper','h'),'dep.mts':good.replaceAll('Row','RecordValue').replaceAll('start','offset')}};
 assert.equal((await proveInternalRowDependency(renamed)).status,'proved');
 for(const [source,dep]of [[app.replace('row.start+x','x+x'),good],[app.replace('helper(1)','helper(2)'),good],[app.replace('row.start+x','row.start-x'),good],[app.replace('row.start+x','row.start+1'),good],[app.replace('function helper(x:number)','function helper(row:number)'),good],[app,good.replace('start:','readonly start:')],[app,good.replace('start:','start?:')],[app,good.replace('number','any')],[app,good.replace('number','unknown')],[app,good.replace('interface Row','interface Row<T>')],[app.replace('import type','import'),good],[app.replace('function helper','async function helper'),good]]){
  const r=await proveInternalRowDependency({...make(),files:{'app.mts':source,'dep.mts':dep}});assert.equal(r.status,'refused',source+' '+dep);
 }
 assert.deepEqual(project(base),publicBase);assert.deepEqual(project(wrong),publicBad);assert.deepEqual(project(missing),publicMissing);
 // The strict hosted gate supplies its verified executable and Playwright
 // location. Require actual browser proof in that environment, not a skip
 // or an assumption from Node/Deno SDK conformance.
 if(process.env.LIRA_CHROMIUM){
  const {createRequire}=await import('node:module'),{once}=await import('node:events'),{playgroundServer}=await import('../../tools/serve.mjs');
  const {chromium}=createRequire(import.meta.url)('playwright');
  const browser=await chromium.launch({executablePath:process.env.LIRA_CHROMIUM});t.after(()=>browser.close());
  const server=playgroundServer().listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  const actual=await page.evaluate(async inputs=>{
   const {proveInternalRowDependency}=await import('/tools/bidirectional/native-project.mjs');
   return {secure:isSecureContext,crypto:typeof globalThis.crypto?.subtle?.digest,results:await Promise.all(inputs.map(x=>proveInternalRowDependency(x)))};
  },[base,wrong,missing]);
  assert.equal(actual.secure,true);assert.equal(actual.crypto,'function');assert.deepEqual(actual.results,[positive,negative,unresolved]);
  t.diagnostic('actual Chromium '+browser.version()+' secure-context private Row proof complete GOOD/BAD/missing objects equal Node');
 }else t.diagnostic('private Chromium probe requires explicit LIRA_CHROMIUM; not run in this environment');
});
