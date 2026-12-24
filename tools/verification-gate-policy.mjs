// Fixed integration execution policy. This is not a trusted attestation or
// release gate. Deliberately rejects missing registrations as well as skips.
import {createHash} from 'node:crypto';
const fail=message=>{throw Error(message);};
const record=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const noReadiness=x=>x?.caseEvidenceReady===false&&x?.releaseReady===null;
const zeroCounts=x=>record(x)&&['fail','cancelled','skipped','todo'].every(k=>x[k]===0)&&Number.isSafeInteger(x.tests)&&x.tests>0&&x.pass===x.tests;
const MANIFEST_DIGEST='9c36517ffe90b2bb12098135bffa7b8bb5aa0f91b9c960f481951208647b418d';
export const CASE_IDS=Object.freeze(('API-03.exact-native-declaration API-03.nodenext-extensionless API-03.namespace-module API-03.host-isolation MOD-03.named-reexport MOD-03.namespace-reexport MOD-03.star-reexport FUNC-02.parameter-property STMT-02.c-style-for STMT-02.per-iteration-let TYPE-06.keyof TYPE-06.indexed-access FUNC-01.function FUNC-01.plain-parameter FUNC-01.return-inference FUNC-01.overload CLASS-01.static-field CLASS-01.accessor CLASS-01.constructor API-01.malformed-json API-01.legacy-v1 API-02.utf16-spans API-02.authentic-facts API-04.graph-native-separate FUNC-01.method FUNC-01.constructor FUNC-01.getter FUNC-01.setter CLASS-01.instance-field CLASS-01.method API-01.versioned-schema API-01.explicit-migration-refusal API-02.lexical-target API-02.lexical-capture API-02.stable-symbols API-02.opaque-unverified MOD-01.named-import-alias MOD-01.namespace-import MOD-01.emitted-js-mjs MOD-03.local-export-alias MOD-03.ambiguity API-03.contains-native-declaration API-03.missing-decoy-case-ambiguity API-03.type-value-lanes API-04.compiler-config-variants API-04.frozen-slices API-04.closed-real-maps API-01.previous-v2-reader MOD-03.cycles').split(' '));
export const FULL_NAMES=Object.freeze([
 'the playground converts, reports diagnostics and loads TypeScript in Chromium',
 'actual exact pinned date-fns closure, compiler spans and strict native/virtual roundtrip',
 'actual pinned declaration-only closure retains native spans and reports virtual status separately',
 'frozen: the pinned access and type-test roots are modeled with exact spans and every file round-trips strictly',
 'frozen assertion and generic invocation roots retain exact spans',
 'frozen callback and alias roots are structured at authentic ranges',
 'frozen real generic interface and index-literal roots retain their exact ranges',
 'frozen object and value expression roots retain their exact authentic ranges',
 'eight frozen native operator and throw roots keep exact authentic spans',
 'frozen iterable spread roots retain five exact ranges and modeled operands',
 'frozen native type roots are structured at authentic ranges',
 'actual frozen VS Code async IIFE and async arrow recover exact roots child spans and lexical links without execution',
 'actual frozen VS Code groupAdjacentBy recovers generator and both yields with authentic source spans',
 'actual VS Code CompareResult namespace recovers original root, seven ordered members and distinct alias without executing source',
]);
export const PACKAGE_NAME='offline package contents, portable JS, installed CLI and strict TS consumer';
export const NPM_SCRIPTS=Object.freeze({
 test:'npm run check:examples && npm run test:outputs && npm run test:soundness && npm run test:keywords && npm run test:legacy && npm run test:source && npm run report && npm run test:playground && npm run test:api && npm run test:review && npm run test:browser',
 'check:examples':'node tools/lira_keyword_dsl.mjs check','test:outputs':'node --test test/outputs.test.mjs','test:soundness':'node --test test/soundness.test.mjs','test:keywords':'node --test test/keywords.test.mjs','test:legacy':'node tools/lira_registry_check.mjs && node tools/lira_pipeline.mjs test','test:source':'node test/bidirectional/baseline.mjs && node --test test/bidirectional/*.test.mjs','report':'node test/bidirectional/report.mjs','test:playground':'node --test test/playground.test.mjs','test:api':'node --test test/api/*.test.mjs','test:review':'node --test test/review/*.test.mjs','test:browser':'node --test test/browser/*.test.mjs','test:package':'node --test test/package.test.mjs','verify:integration':'node tools/verification-gate.mjs',
});
export function assertScripts(scripts){if(!record(scripts)||Object.entries(NPM_SCRIPTS).some(([k,v])=>scripts[k]!==v||Object.hasOwn(scripts,'pre'+k)||Object.hasOwn(scripts,'post'+k)))fail('Fixed npm execution manifest changed');}
export function parseTap(output,suiteCount,requiredNames=[]){
  const lines=output.replace(/\r\n/g,'\n').split('\n'),groups=[];let current;
  for(const line of lines){const match=/^# (tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$/.exec(line);if(!match)continue;const [,key,value]=match;if(key==='tests'){current={};groups.push(current);}if(!current||Object.hasOwn(current,key))fail('Malformed TAP summaries');current[key]=Number(value);}
  if(groups.length!==suiteCount||groups.some(g=>!zeroCounts(g)||!Number.isSafeInteger(g.suites)))fail('Missing, failed or skipped TAP suite');
  if(lines.some(l=>/^\s*not ok \d+\b/.test(l)||/^\s*ok \d+ - .* # (?:SKIP|TODO)\b/i.test(l)))fail('Failed or skipped TAP registration');
  for(const name of requiredNames){const matches=lines.filter(l=>/^ok \d+ - /.test(l)&&l.replace(/^ok \d+ - /,'')===name);if(matches.length!==1)fail('Required actual test registration absent or duplicated: '+name);}
  const tests=groups.reduce((a,g)=>a+g.tests,0),suites=groups.reduce((a,g)=>a+g.suites,0);if(lines.filter(l=>/^\s*ok \d+ - /.test(l)).length!==tests+suites)fail('TAP registration count does not match summaries');return {suites:suiteCount,tests,pass:tests,fail:0,skipped:0,cancelled:0,todo:0,requiredTests:requiredNames.length};
}
const parse=out=>{try{return JSON.parse(out);}catch{fail('Expected machine-readable JSON gate output');}};
export function assertManifest(value){if(value?.manifestVersion!==11||!Array.isArray(value.mappings)||!eq(value.mappings.map(m=>m.caseId),CASE_IDS)||digest(JSON.stringify(value.mappings))!==MANIFEST_DIGEST)fail('Fixed receipt manifest version or case inventory changed');return value.mappings;}
export function verifyBatch(batch,mappings,head,expectedCacheDigests){
  if(batch?.batchVersion!==1||batch.manifestVersion!==11||batch.kind!=='local_test_execution_batch'||batch.commit!==head||!eq(batch.caseIds,CASE_IDS)||!Array.isArray(batch.receipts)||batch.receipts.length!==49||batch.independentReview!==null||!noReadiness(batch))fail('Invalid actual receipt batch header');
  for(let i=0;i<49;i++){
    const r=batch.receipts[i],m=mappings[i];if(!r||r.receiptVersion!==1||r.manifestVersion!==11||r.kind!=='local_test_execution'||r.commit!==head||r.caseId!==m.caseId||r.exit!==0||!zeroCounts(r.counts)||r.counts.tests!==1||r.installedTypescript!=='5.9.3'||!/^v24\./.test(r.node)||!sha(r.outputDigest)||r.independentReview!==null||!noReadiness(r))fail('Invalid actual receipt execution: '+m.caseId);
    for(const k of ['fixture','fixtureBlob','test','compiler','compilerBasis','axes','evidenceCommit','literalQuote','cacheMode','ancillaryPins','historyMode','historyHelper','historyInputDigest'])if(!eq(r[k],m[k]))fail('Receipt mapping mismatch: '+m.caseId);
    if(!eq(r.argv,['--test','--test-reporter=tap','--test-name-pattern','^'+m.test.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$',m.fixture]))fail('Unexpected receipt argv: '+m.caseId);
    if(m.cacheMode&&(!record(r.cacheEvidence)||r.cacheEvidence.mode!==m.cacheMode||!sha(r.cacheEvidence.inputDigest)||!Array.isArray(r.cacheEvidence.entries)||digest(JSON.stringify(r.cacheEvidence.entries))!==r.cacheEvidence.inputDigest||r.cacheEvidence.inputDigest!==expectedCacheDigests?.[m.cacheMode]))fail('Missing actual cache evidence: '+m.caseId);
    if(m.historyMode&&(!record(r.historyEvidence)||!sha(r.historyInputDigest)||digest(JSON.stringify(r.historyEvidence))!==r.historyInputDigest))fail('Missing actual history evidence: '+m.caseId);
  }
  return {tests:49,pass:49,skipped:0,cacheModes:['frozen-six','date-fns-closed'],historyReaders:1,outputDigest:digest(JSON.stringify(batch.receipts.map(r=>[r.caseId,r.outputDigest])))};
}
const empty=x=>Array.isArray(x)&&x.length===0;
const equalMap=x=>x?.status==='equal'&&x.comparedMapsEqual===true&&empty(x.substituted);
export function verifyOutput(id,output,context){
  if(id==='full')return parseTap(output,8,FULL_NAMES);
  if(id==='package'){const counts=parseTap(output,1,[PACKAGE_NAME]);const packageLine=output.split(/\r?\n/).find(l=>/^# v24\.[^ ]+ \S+\.tgz \d+ sha512-/.test(l));if(!packageLine)fail('Actual installed package artifact observation missing');return {...counts,tarballObservationDigest:digest(packageLine)};}
  if(id==='frozen'){const reports=output.trim().split(/\r?\n/).map(parse);if(!eq(reports.map(r=>r.slice),['ky-merge','immer-common','vscode-arrays'])||reports.some(r=>r.status!=='verified'||!equalMap(r.graphRoundTrip)||r.diagnostics?.canonical?.status!=='equal'||!Array.isArray(r.files)||r.files.some(f=>f.roundTrip!=='equal'))||reports.reduce((a,r)=>a+r.files.length,0)!==6)fail('Incomplete actual frozen corpus gate');return {slices:3,files:6,strictRoundtrips:6};}
  if(id==='closed'){const r=parse(output);if(!eq(r.positive?.map(p=>p.id),['typed-barrel','generic-callback','nodenext-declaration'])||!eq(r.negative?.map(p=>p.id),['barrel-missing','barrel-decoy','generic-invalid'])||!empty(r.failures)||[...r.positive,...r.negative].some(p=>!equalMap(p.graphRoundTrip)||!Array.isArray(p.files)||!p.files.length||p.files.some(f=>f.roundTrip!=='equal')||p.nativeClosure?.original!==p.expectedClosed||p.nativeClosure?.reprint!==p.expectedClosed))fail('Incomplete authored closed project gate');return {positive:3,negative:3};}
  if(id==='date-fns'||id==='type-fest'){const r=parse(output),type=id==='type-fest';if(r.id!==(type?'type-fest-merge':'date-fns-round-to-nearest-minutes')||!empty(r.failures)||!Array.isArray(r.files)||r.files.length!==(type?4:8)||r.files.some(f=>f.roundTrip!=='equal')||!equalMap(r.graphRoundTrip)||r.nativeClosure?.original!==true||r.nativeClosure?.reprint!==true||(type&&(r.spanParity?.original!==true||r.spanParity?.reprint!==true)))fail('Incomplete actual real project gate: '+id);return {files:type?4:8,nativeClosure:true,...(type?{spanParity:true}:{})};}
  if(id==='receipt-manifest'){const mappings=assertManifest(parse(output));context.mappings=mappings;return {manifestVersion:11,cases:49,mappingDigest:digest(JSON.stringify(mappings))};}
  if(id==='actual49')return verifyBatch(parse(output),context.mappings,context.head,context.expectedCacheDigests);
  if(id==='matrix-lint'){const m=/^Validated 47 families and 298 case seeds; (\d+) cases have explicit evidence\.$/.exec(output.trim());if(!m||Number(m[1])>298)fail('Invalid matrix lint output');context.declared=Number(m[1]);return {families:47,cases:298,declared:context.declared};}
  if(id==='matrix-report'||id==='matrix-ready'){const r=parse(output);if(r.profile!=='TS-Native-1'||r.families!==47||r.cases!==298||r.requiredCases!==240||r.evidenceCases!==context.declared||r.evidenceStatus!=='declared_only'||!noReadiness(r))fail('Invalid declared-only matrix report');if(id==='matrix-report')context.matrix=r;else if(!eq(r,context.matrix))fail('Matrix report changed during readiness check');return {families:47,cases:298,declared:r.evidenceCases,caseEvidenceReady:false};}
  if(id==='p0-lint'){const r=parse(output);if(r.valid!==true||r.profile!=='TS-Native-1'||r.cases!==61||!noReadiness(r))fail('Invalid P0 lint output');return {cases:61};}
  if(id==='p0-report'){const r=parse(output),c=r.counts;if(r.profile!=='TS-Native-1'||r.evidenceStatus!=='declared_only'||!noReadiness(r)||c?.cases!==61||c.mandatoryVariantsProposed!==199||c.mandatoryVariantsAssessed!==0||c.completeCases!==0||c.independentlyAttestedCases!==0)fail('Invalid P0 proposal report');return {cases:61,mandatoryVariants:199,assessed:0};}
  if(id==='concept-lint'){if(!/^Mapped 47 families \/ 298 cases to 47 concepts; \d+ required new variants, no evidence claims\.$/.test(output.trim()))fail('Invalid concepts lint output');return {families:47,cases:298};}
  if(id==='concept-report'){const r=parse(output);if(r.profile!=='TS-Native-1'||r.inventoryStatus!=='catalog_only'||r.families!==47||r.cases!==298||r.concepts!==47||!Number.isSafeInteger(r.requiredVariants)||r.requiredVariants<44||r.variantsAssessed!==0||r.variantsAttested!==0||r.readiness!=='not_evaluated'||!noReadiness(r))fail('Invalid concept inventory report');return {families:47,cases:298,requiredVariants:r.requiredVariants,assessed:0};}
  fail('Unknown fixed integration step');
}
export function fixedSteps(paths,head){const node=(id,args,expect=0)=>({id,args,expect});return [node('full',[paths.npm,'run','test']),node('package',[paths.npm,'run','test:package']),node('frozen',['tools/ts_project_gate.mjs','measure','test/frozen/typescript-slices.json','--cache',paths.frozen,'--baseline','test/frozen/typescript-baseline.json']),node('closed',['tools/ts_closed_project_gate.mjs']),node('date-fns',['tools/ts_real_closed_gate.mjs','measure',paths.dateFns]),node('type-fest',['tools/ts_type_fest_gate.mjs','measure',paths.typeFest]),node('receipt-manifest',['tools/ts_feature_receipts.mjs','list']),node('actual49',['tools/ts_feature_receipts.mjs','run-batch',head,...CASE_IDS]),node('matrix-lint',['tools/ts_feature_matrix.mjs','lint']),node('matrix-report',['tools/ts_feature_matrix.mjs','report']),node('matrix-ready',['tools/ts_feature_matrix.mjs','ready'],1),node('p0-lint',['tools/ts_p0_obligations.mjs','lint']),node('p0-report',['tools/ts_p0_obligations.mjs','report']),node('concept-lint',['tools/language-feature-inventory.mjs','lint']),node('concept-report',['tools/language-feature-inventory.mjs','report'])];}
// Only internal injection seam for synthetic policy tests. Production always
// uses the fixed child runner and filesystem guard; no caller command list.
export function runFixedSteps(paths,head,{run,guard,expectedCacheDigests,recordStep=()=>{}}){const context={head,expectedCacheDigests};for(const step of fixedSteps(paths,head)){guard();const began=Date.now();let result;try{result=run(step);if(result?.status!==step.expect||result.error||result.signal||!Buffer.isBuffer(result.stdout)||!Buffer.isBuffer(result.stderr))fail('Unexpected execution outcome: '+step.id);const counts=verifyOutput(step.id,result.stdout.toString('utf8'),context);guard();recordStep({id:step.id,status:'passed',expectedExit:step.expect,exit:result.status,elapsedMs:Date.now()-began,stdoutDigest:digest(result.stdout),stderrDigest:digest(result.stderr),counts});}catch(e){recordStep({id:step.id,status:'failed',expectedExit:step.expect,exit:result?.status??null,elapsedMs:Date.now()-began,...(Buffer.isBuffer(result?.stdout)?{stdoutDigest:digest(result.stdout)}:{}),...(Buffer.isBuffer(result?.stderr)?{stderrDigest:digest(result.stderr)}:{})});throw e;}}}