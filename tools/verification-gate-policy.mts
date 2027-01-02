// @ts-nocheck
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
// Version 14 changes only the computed property coverage date-fns receipt fixture and basis.
// The v12 digest 037e572b240bee39be088be40c36a35091d8ece2c3ec07d41629e16a642ca4bd remains historical.
// The v11 digest 9c36517ffe90b2bb12098135bffa7b8bb5aa0f91b9c960f481951208647b418d remains historical.
// Manifest13 ordered digest remains historical: f07bc47b8e00e910b5e322dff2e255f37195b25dc5270eda81482541b4430d25.
// Manifest15 ordered digest remains historical: a2bfee9be1161311eeea777500250316ab444dcc8fc0599dab57a2b75f096136.
// Manifest16 ordered digest remains historical: 2722d4c339f5b1f41f658f71b837c10512094729f928f5c1444a1ac3cb068b5e.
// Manifest17 ordered digest remains historical: 2bb79c98066a211e334c4ce9ececc9c6b3ac68f0c1479543fe951e16a97c65e0.
const MANIFEST_DIGEST='9e5e8682c5cbc8d16f4fcd8f43e25766b8fba83127ea8fa9f70eaf8cb9158fb9';
export const CASE_IDS=Object.freeze(('API-03.exact-native-declaration API-03.nodenext-extensionless API-03.namespace-module API-03.host-isolation MOD-03.named-reexport MOD-03.namespace-reexport MOD-03.star-reexport FUNC-02.parameter-property STMT-02.c-style-for STMT-02.per-iteration-let TYPE-06.keyof TYPE-06.indexed-access FUNC-01.function FUNC-01.plain-parameter FUNC-01.return-inference FUNC-01.overload CLASS-01.static-field CLASS-01.accessor CLASS-01.constructor API-01.malformed-json API-01.legacy-v1 API-02.utf16-spans API-02.authentic-facts API-04.graph-native-separate FUNC-01.method FUNC-01.constructor FUNC-01.getter FUNC-01.setter CLASS-01.instance-field CLASS-01.method API-01.versioned-schema API-01.explicit-migration-refusal API-02.lexical-target API-02.lexical-capture API-02.stable-symbols API-02.opaque-unverified MOD-01.named-import-alias MOD-01.namespace-import MOD-01.emitted-js-mjs MOD-03.local-export-alias MOD-03.ambiguity API-03.contains-native-declaration API-03.missing-decoy-case-ambiguity API-03.type-value-lanes API-04.compiler-config-variants API-04.frozen-slices API-04.closed-real-maps API-01.previous-v2-reader MOD-03.cycles').split(' '));
export const FULL_NAMES=Object.freeze([
 'the playground converts, reports diagnostics and loads TypeScript in Chromium',
 'actual exact pinned date-fns closure, compiler spans and strict native/virtual roundtrip',
 'actual pinned declaration-only closure retains native spans and reports virtual status separately',
 'actual pinned date-fns and type-fest computation roots retain authentic native spans',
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
 'check:examples':'node tools/lira_keyword_dsl.mjs check','test:outputs':'node --test test/outputs.test.mts','test:soundness':'node --test test/soundness.test.mts','test:keywords':'node --test test/keywords.test.mts','test:legacy':'node tools/lira_registry_check.mjs && node tools/lira_pipeline.mjs test','test:source':'node test/bidirectional/baseline.mts && node --test test/bidirectional/core.test.mjs test/bidirectional/returns.test.mjs test/bidirectional/version.test.mjs test/bidirectional/*.test.mts','report':'node test/bidirectional/report.mts','test:playground':'node --test test/playground.test.mts','test:api':'node --test test/api/*.test.mjs test/api/*.test.mts','test:review':'node --test test/review/*.test.mts','test:browser':'node --test test/browser/*.test.mts','test:package':'node --test test/package.test.mts','verify:integration':'node tools/verification-gate.mts',
});
export function assertScripts(scripts){if(!record(scripts)||Object.entries(NPM_SCRIPTS).some(([k,v])=>scripts[k]!==v||Object.hasOwn(scripts,'pre'+k)||Object.hasOwn(scripts,'post'+k)))fail('Fixed npm execution manifest changed');}
export function parseTap(output,suiteCount,requiredNames=[]){
  const lines=output.replace(/\r\n/g,'\n').split('\n'),starts=[];lines.forEach((l,i)=>{if(l==='TAP version 13')starts.push(i);});
  if(starts.length!==suiteCount)fail('Missing or duplicated TAP version framing');
  const structural=l=>/^\s*(?:TAP version|# Subtest:|(?:not )?ok \d+\b|1\.\.\d+|# (?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms)\b)/.test(l);
  if(lines.slice(0,starts[0]).some(structural))fail('TAP registration outside a framed suite');
  const passedNames=[],groups=[];let totalTests=0;
  for(let k=0;k<starts.length;k++){
    const part=lines.slice(starts[k]+1,starts[k+1]??lines.length),scopes=[{count:0,pending:null,closed:false}];let testCount=0,suiteCountActual=0,summaryAt=-1;
    for(let i=0;i<part.length;i++){
      const line=part[i];let match=/^( *)# Subtest: (.+)$/.exec(line);
      if(match){const d=match[1].length/4;if(!Number.isInteger(d)||d>scopes.length)fail('Invalid nested TAP subtest depth');if(d===scopes.length){if(scopes[d-1]?.pending===null||scopes[d-1]?.closed)fail('Nested TAP group has no parent');scopes.push({count:0,pending:null,closed:false});}const scope=scopes[d];if(d!==scopes.length-1||scope.closed||scope.pending!==null)fail('TAP subtest registration conflict');scope.pending=match[2];continue;}
      match=/^( *)(ok|not ok) (\d+) - (.+)$/.exec(line);
      if(match){const d=match[1].length/4,scope=scopes[d];if(!Number.isInteger(d)||!scope||scope.closed||match[2]!=='ok'||Number(match[3])!==scope.count+1||match[4]!==scope.pending||/ # (?:SKIP|TODO)\b/i.test(match[4]))fail('Failed, unregistered or misnumbered TAP test');if(scopes.length===d+2&&scopes[d+1].closed)scopes.pop();if(scopes.length!==d+1)fail('Missing nested TAP plan');
        const indent=' '.repeat(match[1].length+2);if(part[i+1]!==indent+'---'||!part[i+2]?.startsWith(indent+'duration_ms: ')||!/^\d+(?:\.\d+)?$/.test(part[i+2].slice(indent.length+13))||!part[i+3]?.startsWith(indent+"type: '")||part[i+4]!==indent+'...')fail('Incomplete actual TAP test result metadata');const type=part[i+3].slice(indent.length);if(type==="type: 'test'"){testCount++;if(d===0)passedNames.push(match[4]);}else if(type==="type: 'suite'")suiteCountActual++;else fail('Unknown TAP result type');scope.count++;scope.pending=null;i+=4;continue;}
      match=/^( *)1\.\.(\d+)$/.exec(line);
      if(match){const d=match[1].length/4,scope=scopes[d];if(!Number.isInteger(d)||!scope||d!==scopes.length-1||scope.closed||scope.pending!==null||scope.count!==Number(match[2])||scope.count===0)fail('Invalid TAP suite plan');scope.closed=true;if(d===0){summaryAt=i+1;break;}continue;}
      if(structural(line))fail('Malformed TAP registration or premature summary');
    }
    if(summaryAt<0)fail('Missing top-level TAP plan');const group={};const keys=['tests','suites','pass','fail','cancelled','skipped','todo'];
    for(let j=0;j<keys.length;j++){const m=/^# (tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$/.exec(part[summaryAt+j]??'');if(!m||m[1]!==keys[j])fail('Incomplete or malformed TAP suite summary');group[m[1]]=Number(m[2]);}
    const duration=/^# duration_ms (\d+(?:\.\d+)?)$/.exec(part[summaryAt+keys.length]??'');if(!duration||!zeroCounts(group)||group.tests!==testCount||group.suites!==suiteCountActual)fail('Failed, skipped or inconsistent TAP suite counts');if(part.slice(summaryAt+keys.length+1).some(structural))fail('Extra TAP records outside completed suite');groups.push(group);totalTests+=testCount;
  }
  for(const name of requiredNames)if(passedNames.filter(n=>n===name).length!==1)fail('Required actual test registration absent or duplicated: '+name);
  return {suites:suiteCount,tests:totalTests,pass:totalTests,fail:0,skipped:0,cancelled:0,todo:0,requiredTests:requiredNames.length};
}
const parse=out=>{try{return JSON.parse(out);}catch{fail('Expected machine-readable JSON gate output');}};
export function assertManifest(value){if(value?.manifestVersion!==18||!Array.isArray(value.mappings)||!eq(value.mappings.map(m=>m.caseId),CASE_IDS)||digest(JSON.stringify(value.mappings))!==MANIFEST_DIGEST)fail('Fixed receipt manifest version or case inventory changed');return value.mappings;}
export function verifyBatch(batch,mappings,head,expectedCacheDigests){
  if(batch?.batchVersion!==1||batch.manifestVersion!==18||batch.kind!=='local_test_execution_batch'||batch.commit!==head||!eq(batch.caseIds,CASE_IDS)||!Array.isArray(batch.receipts)||batch.receipts.length!==49||batch.independentReview!==null||!noReadiness(batch))fail('Invalid actual receipt batch header');
  for(let i=0;i<49;i++){
    const r=batch.receipts[i],m=mappings[i];if(!r||r.receiptVersion!==1||r.manifestVersion!==18||r.kind!=='local_test_execution'||r.commit!==head||r.caseId!==m.caseId||r.exit!==0||!zeroCounts(r.counts)||r.counts.tests!==1||r.installedTypescript!=='5.9.3'||!/^v24\.\d+\.\d+$/.test(r.node)||!sha(r.outputDigest)||r.independentReview!==null||!noReadiness(r))fail('Invalid actual receipt execution: '+m.caseId);
    for(const k of ['fixture','fixtureBlob','test','compiler','compilerBasis','axes','evidenceCommit','literalQuote','cacheMode','ancillaryPins','historyMode','historyHelper','historyInputDigest'])if(!eq(r[k],m[k]))fail('Receipt mapping mismatch: '+m.caseId);
    if(!eq(r.argv,['--test','--test-reporter=tap','--test-name-pattern','^'+m.test.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$',m.fixture]))fail('Unexpected receipt argv: '+m.caseId);
    if(m.cacheMode&&(!record(r.cacheEvidence)||r.cacheEvidence.mode!==m.cacheMode||r.cacheEvidence.envKey!==(m.cacheMode==='frozen-six'?'LIRA_FROZEN_CACHE':'LIRA_REAL_CLOSED_CACHE')||!sha(r.cacheEvidence.inputDigest)||!Array.isArray(r.cacheEvidence.entries)||digest(JSON.stringify(r.cacheEvidence.entries))!==r.cacheEvidence.inputDigest||r.cacheEvidence.inputDigest!==expectedCacheDigests?.[m.cacheMode]))fail('Missing actual cache evidence: '+m.caseId);
    if(m.historyMode&&(!record(r.historyEvidence)||!sha(r.historyInputDigest)||digest(JSON.stringify(r.historyEvidence))!==r.historyInputDigest))fail('Missing actual history evidence: '+m.caseId);
  }
  return {tests:49,pass:49,skipped:0,cacheModes:['frozen-six','date-fns-closed'],historyReaders:1,outputDigest:digest(JSON.stringify(batch.receipts.map(r=>[r.caseId,r.outputDigest])))};
}
const empty=x=>Array.isArray(x)&&x.length===0;
const equalMap=x=>x?.status==='equal'&&x.comparedMapsEqual===true&&empty(x.substituted);
const sameNames=(a,b)=>Array.isArray(a)&&eq([...a].sort(),[...b].sort());
const nodeNextBase=c=>c?.module==='NodeNext'&&c.moduleResolution==='NodeNext'&&c.strict===true;
const NODE_NEXT=c=>nodeNextBase(c)&&eq(c.lib,['lib.es2022.d.ts']);
const nativeCompiler=c=>NODE_NEXT(c)&&c.typescript==='5.9.3'&&c.target==='ES2022';
const count=x=>Number.isSafeInteger(x)&&x>=0;
export function measured(e,compiler=true){
  if(e?.status!=='measured'||(compiler&&!nativeCompiler(e.compiler)))return false;
  for(const k of ['edges','bindings','nativeOnly','virtualOnly','omissions','diagnostics'])if(!Array.isArray(e[k]))return false;
  const statuses=['verified','mismatch','missing','unverified'];
  for(const k of ['edges','bindings']){
    const c=e.counts?.[k];
    if(!record(c)||!e[k].every(row=>record(row)&&statuses.includes(row.status))||!statuses.every(s=>count(c[s])&&c[s]===e[k].filter(row=>row.status===s).length))return false;
  }
  for(const k of ['nativeOnly','virtualOnly','omissions','diagnostics'])if(e.counts?.[k]!==e[k].length||!e[k].every(record))return false;
  if(!e.edges.every(row=>['resolved','ambient','missing'].includes(row.native?.status)&&Array.isArray(row.native.diagnostics)&&row.native.diagnostics.every(count)))return false;
  // Omissions have no status of their own: exactly the projection of
  // native-missing edges, with authentic range and compiler diagnostics.
  const omissions=e.edges.filter(row=>row.native.status==='missing').map(row=>({from:row.from,specifier:row.specifier,start:row.start,end:row.end,diagnostics:row.native.diagnostics}));
  if(!e.omissions.every(row=>typeof row.from==='string'&&typeof row.specifier==='string'&&count(row.start)&&count(row.end)&&row.end>=row.start&&Array.isArray(row.diagnostics)&&row.diagnostics.every(count))||!eq(e.omissions,omissions))return false;
  return true;
}
const actualClosed=e=>empty(e.omissions)&&e.edges.every(row=>row.native.status==='resolved');
const strictFiles=(r,names)=>sameNames(r?.files?.map(f=>f.file),names)&&r.files.every(f=>f.roundTrip==='equal'&&['modeled','opaque'].includes(f.status)&&empty(f.errors));
const diagParity=r=>r?.diagnostics?.canonical?.status==='equal'&&['equal','changed'].includes(r.diagnostics.raw?.status);
const FROZEN=[['ky-merge','module',['source/utils/is.ts','source/utils/merge.ts']],['immer-common','commonjs',['src/internal.ts','src/utils/common.ts']],['vscode-arrays','module',['src/vs/base/common/arrays.ts','src/vs/base/common/arraysFind.ts']]];
const DATE_FILES=['src/_lib/getRoundingMethod/index.ts','src/constants/index.ts','src/constructFrom/index.ts','src/fp/types.ts','src/locale/types.ts','src/roundToNearestMinutes/index.ts','src/toDate/index.ts','src/types.ts'];
const TYPE_FILES=['source/merge.d.ts','source/omit-index-signature.d.ts','source/pick-index-signature.d.ts','source/simplify.d.ts'];
const CLOSED=[['typed-barrel',true,true,['app.ts','barrel.ts','core.ts'],[]],['generic-callback',true,true,['app.ts','ops.ts','types.ts'],[]],['nodenext-declaration',true,true,['app.mts','contract.d.ts','dep.ts'],[]],['barrel-missing',false,false,['app.ts','barrel.ts'],[2307,2307]],['barrel-decoy',false,false,['app.ts','barrel.ts','core.js.ts'],[2307,2307]],['generic-invalid',true,false,['app.ts','ops.ts','types.ts'],[2322]]];
function noOmissions(e,edges,bindings,mismatch=false){return measured(e)&&actualClosed(e)&&empty(e.diagnostics)&&empty(e.nativeOnly)&&empty(e.virtualOnly)&&e.counts.edges[mismatch?'mismatch':'verified']===edges&&e.counts.bindings[mismatch?'mismatch':'verified']===bindings&&e.edges.length===edges&&e.bindings.length===bindings;}
export function verifyOutput(id,output,context){
  if(id==='full')return parseTap(output,8,FULL_NAMES);
  if(id==='package'){const counts=parseTap(output,1,[PACKAGE_NAME]);const observations=output.split(/\r?\n/).filter(l=>/^# v24\./.test(l));if(observations.length!==1)fail('Actual installed package artifact observation missing or duplicated');const match=/^# (v24\.\d+\.\d+) mmilad-lira-0\.1\.0-alpha\.0\.tgz ([1-9]\d{0,4}) (sha512-[A-Za-z0-9+/]{86}==)$/.exec(observations[0]);if(!match||Buffer.from(match[3].slice(7),'base64').length!==64||Buffer.from(match[3].slice(7),'base64').toString('base64')!==match[3].slice(7))fail('Invalid actual installed package artifact observation');return {...counts,tarballFiles:Number(match[2]),tarballIntegrity:match[3]};}
  if(id==='frozen'){const reports=output.trim().split(/\r?\n/).map(parse);if(reports.length!==3||reports.some((r,i)=>{const [slice,mode,names]=FROZEN[i];return r.slice!==slice||r.status!=='verified'||!strictFiles(r,names)||!equalMap(r.graphRoundTrip)||!diagParity(r)||!NODE_NEXT(r.compiler)||r.compiler.typescript!=='5.9.3'||r.compiler.packageType!==mode||!measured(r.nativeEvidence,false)||!sameNames(r.verification?.map(v=>v.path),names)||r.verification.some(v=>v.status!=='verified'||v.gitBlob!==v.expected||!/^[a-f0-9]{40}$/.test(v.gitBlob)||!sha(v.sha256)||!count(v.bytes)||v.bytes===0);}))fail('Incomplete actual frozen corpus gate');return {slices:3,files:6,strictRoundtrips:6};}
  if(id==='closed'){const r=parse(output),cases=[...(Array.isArray(r.positive)?r.positive:[]),...(Array.isArray(r.negative)?r.negative:[])];if(r.positive?.length!==3||r.negative?.length!==3||cases.length!==6||!empty(r.failures)||cases.some((p,i)=>{const [name,closed,valid,files,codes]=CLOSED[i];return p.id!==name||p.kind!==(i<3?'positive':'negative')||p.expectedClosed!==closed||p.expectedValid!==valid||!sameNames(p.sourceFiles,files)||!strictFiles(p,files)||!equalMap(p.graphRoundTrip)||!diagParity(p)||!nodeNextBase(p.compiler)||p.compiler.target!=='ES2022'||p.compiler.verbatimModuleSyntax!==true||p.nativeClosure?.original!==closed||p.nativeClosure?.reprint!==closed||p.nativeEvidence?.identityEqual!==true||!['original','reprint'].every(k=>{const e=p.nativeEvidence?.[k];return measured(e)&&actualClosed(e)===closed&&e.diagnostics.every(d=>d.category!=='error')===valid&&eq(e.diagnostics.map(d=>d.code).sort(),codes);});}))fail('Incomplete authored closed project gate');return {positive:3,negative:3};}
  if(id==='date-fns'||id==='type-fest'){const r=parse(output),type=id==='type-fest';if(r.id!==(type?'type-fest-merge':'date-fns-round-to-nearest-minutes')||!empty(r.failures)||!strictFiles(r,type?TYPE_FILES:DATE_FILES)||!equalMap(r.graphRoundTrip)||!diagParity(r)||!NODE_NEXT(r.compiler)||r.nativeClosure?.original!==true||r.nativeClosure?.reprint!==true||!['original','reprint'].every(k=>noOmissions(r.nativeEvidence?.[k],type?3:14,type?3:28,type))||(type&&(r.spanParity?.original!==true||r.spanParity?.reprint!==true||!['original','reprint'].every(k=>r.resolutionEvidence?.['NodeNext-declarations']?.parity?.[k]===true&&noOmissions(r.resolutionEvidence['NodeNext-declarations'][k],3,3)))))fail('Incomplete actual real project gate: '+id);return {files:type?4:8,nativeClosure:true,...(type?{spanParity:true}:{})};}
  if(id==='receipt-manifest'){const mappings=assertManifest(parse(output));context.mappings=mappings;return {manifestVersion:18,cases:49,mappingDigest:digest(JSON.stringify(mappings))};}
  if(id==='actual49')return verifyBatch(parse(output),context.mappings,context.head,context.expectedCacheDigests);
  if(id==='matrix-lint'){const m=/^Validated 47 families and 298 case seeds; (\d+) cases have explicit evidence\.$/.exec(output.trim());if(!m||Number(m[1])>298)fail('Invalid matrix lint output');context.declared=Number(m[1]);return {families:47,cases:298,declared:context.declared};}
  if(id==='matrix-report'||id==='matrix-ready'){const r=parse(output);if(r.profile!=='TS-Native-1'||r.families!==47||r.cases!==298||r.requiredCases!==240||r.evidenceCases!==context.declared||r.evidenceStatus!=='declared_only'||!noReadiness(r))fail('Invalid declared-only matrix report');if(id==='matrix-report')context.matrix=r;else if(!eq(r,context.matrix))fail('Matrix report changed during readiness check');return {families:47,cases:298,declared:r.evidenceCases,caseEvidenceReady:false};}
  if(id==='p0-lint'){const r=parse(output);if(r.valid!==true||r.profile!=='TS-Native-1'||r.cases!==61||!noReadiness(r))fail('Invalid P0 lint output');return {cases:61};}
  if(id==='p0-report'){const r=parse(output),c=r.counts;if(r.profile!=='TS-Native-1'||r.evidenceStatus!=='declared_only'||!noReadiness(r)||c?.cases!==61||c.mandatoryVariantsProposed!==199||c.mandatoryVariantsAssessed!==0||c.completeCases!==0||c.independentlyAttestedCases!==0)fail('Invalid P0 proposal report');return {cases:61,mandatoryVariants:199,assessed:0};}
  if(id==='concept-lint'){if(!/^Mapped 47 families \/ 298 cases to 47 concepts; \d+ required new variants, no evidence claims\.$/.test(output.trim()))fail('Invalid concepts lint output');return {families:47,cases:298};}
  if(id==='concept-report'){const r=parse(output);if(r.profile!=='TS-Native-1'||r.inventoryStatus!=='catalog_only'||r.families!==47||r.cases!==298||r.concepts!==47||!Number.isSafeInteger(r.requiredVariants)||r.requiredVariants<44||r.variantsAssessed!==0||r.variantsAttested!==0||r.readiness!=='not_evaluated'||!noReadiness(r))fail('Invalid concept inventory report');return {families:47,cases:298,requiredVariants:r.requiredVariants,assessed:0};}
  fail('Unknown fixed integration step');
}
export function fixedSteps(paths,head){const node=(id,args,expect=0)=>({id,args,expect});return [node('full',[paths.npm,'run','test']),node('package',[paths.npm,'run','test:package']),node('frozen',['tools/ts_project_gate.mjs','measure','test/frozen/typescript-slices.json','--cache',paths.frozen,'--baseline','test/frozen/typescript-baseline-lira197.json']),node('closed',['tools/ts_closed_project_gate.mts']),node('date-fns',['tools/ts_real_closed_gate.mjs','measure',paths.dateFns]),node('type-fest',['tools/ts_type_fest_gate.mts','measure',paths.typeFest]),node('receipt-manifest',['tools/ts_feature_receipts.mjs','list']),node('actual49',['tools/ts_feature_receipts.mjs','run-batch',head,...CASE_IDS]),node('matrix-lint',['tools/ts_feature_matrix.mts','lint']),node('matrix-report',['tools/ts_feature_matrix.mts','report']),node('matrix-ready',['tools/ts_feature_matrix.mts','ready'],1),node('p0-lint',['tools/ts_p0_obligations.mts','lint']),node('p0-report',['tools/ts_p0_obligations.mts','report']),node('concept-lint',['tools/language-feature-inventory.mts','lint']),node('concept-report',['tools/language-feature-inventory.mts','report'])];}
// Only internal injection seam for synthetic policy tests. Production always
// uses the fixed child runner and filesystem guard; no caller command list.
export function runFixedSteps(paths,head,{run,guard,expectedCacheDigests,recordStep=()=>{}}){const context={head,expectedCacheDigests};for(const step of fixedSteps(paths,head)){guard();const began=Date.now();let result;try{result=run(step);if(result?.status!==step.expect||result.error||result.signal||!Buffer.isBuffer(result.stdout)||!Buffer.isBuffer(result.stderr))fail('Unexpected execution outcome: '+step.id);const counts=verifyOutput(step.id,result.stdout.toString('utf8'),context);guard();recordStep({id:step.id,status:'passed',expectedExit:step.expect,exit:result.status,elapsedMs:Date.now()-began,stdoutDigest:digest(result.stdout),stderrDigest:digest(result.stderr),counts});}catch(e){recordStep({id:step.id,status:'failed',expectedExit:step.expect,exit:result?.status??null,elapsedMs:Date.now()-began,...(Buffer.isBuffer(result?.stdout)?{stdoutDigest:digest(result.stdout)}:{}),...(Buffer.isBuffer(result?.stderr)?{stderrDigest:digest(result.stderr)}:{})});throw e;}}}