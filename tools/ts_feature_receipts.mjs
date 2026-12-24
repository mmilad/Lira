import { readFileSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve, relative, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

// A reviewed, bounded allowlist, not a catalog interpreter. This prototype
// runs only authored local tests, never a command or source supplied by a case.
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const FIXTURE = 'test/api/native-imports.test.mjs';
const BLOB = '548591d07557357a53b76d50ba1f37d6568ad827';
const VERSION = 3;
const COMPILER = Object.freeze({ typescript:'5.9.3', module:'NodeNext', moduleResolution:'NodeNext', target:'ES2022', strict:true });
const mappings = [
  ['API-03.exact-native-declaration',['nativeProjectResolution','sourceSpans','nativeDiagnostics'],"explicit ./dep.js: the checker's target and exact declaration span verify the virtual link"],
  ['API-03.nodenext-extensionless',['nativeProjectResolution','nativeDiagnostics'],"extensionless ./dep: TS2835 and no native target, although the virtual map links dep.ts"],
  ['API-03.namespace-module',['nativeProjectResolution','sourceSpans'],"export * as ns is a measured namespace binding with its exact `* as ns` range"],
  ['API-03.host-isolation',['nativeProjectResolution'],"the host never reads outside the map: an authored file on disk is not found or touched"],
  ['MOD-03.named-reexport',['nativeProjectResolution'],"aliases, re-exports, stars, namespaces and omissions keep native and virtual evidence apart"],
];
const originalMappings = mappings.map(([caseId,axes,test])=>({caseId,axes,fixture:FIXTURE,fixtureBlob:BLOB,test,compiler:COMPILER,compilerBasis:'Fixture blob reviewed: NODENEXT module/resolution supplied to compareNativeImports; exact comparator defaults asserted in first test. Other mappings use this same run helper; no inference from test name.'}));
const SINGLE = {typescript:'5.9.3', target:'ES2022', module:'ESNext', strict:true, noEmit:true, noResolve:true};
const TRANSPILE_NODE_NEXT = {target:'ES2022', module:'NodeNext', moduleResolution:'NodeNext', verbatimModuleSyntax:true};
const extended = [
  ['MOD-03.namespace-reexport',['parseValidation','structuredIr','sourceSpans','nativeReprintIr'],'namespace-reexports','89bebdfaeaa1e9a02ba2edc9f7d525092b029c37','namespace re-exports keep their exact form, clause spans, JSON and compiler emit',{...SINGLE, transpile:TRANSPILE_NODE_NEXT},'importTypeScript/roundTrip use compiler.mjs; moduleLines explicitly asserts NodeNext ES2022 verbatim emit; no runtime claim.'],
  ['MOD-03.star-reexport',['nativeProjectResolution','sourceSpans','nativeDiagnostics'],'star-reexports','d4f4052f178b7636425ead364de3f9c8fdebb6ae','the compiler resolves every star binding to the same declaration, before and after reprinting',{...COMPILER,verbatimModuleSyntax:true},'measureProject and compileProject in ts_project_gate.mjs with verbatimModuleSyntax true explicitly compare compiler declarations, variable span and canonical diagnostics, including wrong-lane control.'],
  ['FUNC-02.parameter-property',['parseValidation','structuredIr','sourceSpans','nativeReprintIr','nativeAst'],'parameter-property-structured','0dc8361e4308184ddd96fe562c8d0883eb78574f','exact JSON: kind, name, type, modifiers in source order, then optional or default; plain parameters unchanged',SINGLE,'importTypeScript, gate and roundTrip use compiler.mjs ES2022 ESNext strict/noResolve; exact JSON, native AST and declared parameter spans, not runtime.'],
  ['STMT-02.c-style-for',['parseValidation','structuredIr','sourceSpans','lexicalLinks','nativeReprintIr','nativeAst'],'for-loops','95b0d61cc9f0095e171caab641c4b3caa84cb422','several let declarators, a condition and a postfix update keep their structure, ranges and exact reprint',SINGLE,'read/roundTrip and directive gate use compiler.mjs; only original source is executed in this test, so no runtime equivalence asserted.'],
  ['STMT-02.per-iteration-let',['parseValidation','lexicalLinks','nativeReprintIr','runtimeSemantics'],'for-loops','95b0d61cc9f0095e171caab641c4b3caa84cb422',"each iteration's let binding is its own: closures see their index, same names in sibling and nested loops stay apart",{...SINGLE,transpile:{target:'ES2022',module:'CommonJS'}},'sameRuns uses stable roundTrip/read links and authored source plus reprint transpileModule ES2022 CommonJS; expected closure values and nested grid.'],
  ['TYPE-06.keyof',['parseValidation','structuredIr','sourceSpans','nativeReprintIr','nativeAst'],'indexed-keyof','aaa6afb9e00d5f2425fedcbf63d30ff7643fe65f','Ky-shaped probe: K extends keyof Hooks and Required<Hooks>[K]',SINGLE,'read checks exact keyof constraint IR/span, exact() checks directive-gate AST and native roundtrip normalized IR; compiler.mjs options.'],
  ['TYPE-06.indexed-access',['parseValidation','structuredIr','sourceSpans','nativeReprintIr','nativeAst'],'indexed-keyof','aaa6afb9e00d5f2425fedcbf63d30ff7643fe65f','indexed access on generics, arrays, references and chains',SINGLE,'read asserts native indexed roots, including structured string literal operands and exact nested object and literal spans; exact() gates AST/IR; compiler.mjs options. Not complete child coverage.'],
].map(([caseId,axes,file,fixtureBlob,test,compiler,compilerBasis])=>({caseId,axes,fixture:'test/api/'+file+'.test.mjs',fixtureBlob,test,compiler,compilerBasis}));
// Version 3 appends bounded P0 evidence mappings; the twelve version 2
// records above are retained, including their literal test names and pins.
const P0_EVIDENCE = '1600392e170ba7e01ddbbc424d26e41aaecfe227';
const p0 = [
  ['FUNC-01.function',['parseValidation','structuredIr','nativeReprintIr'],'test/bidirectional/core.test.mjs','2af9fdd3cd838f9c687e872f2aebfae991ebb318','both frontends agree on typed addition and the IR edit controls execution',{...SINGLE,transpile:{target:'ES2022'}},'The exact ordinary module function is round-tripped and compared with the DSL IR. The generated TS and an IR edit execute with expected values; no original/reprint runtime equivalence claimed.'],
  ['FUNC-01.plain-parameter',['parseValidation','structuredIr'],'test/api/callable-signatures.test.mjs','8f4038153f5a198f4868be182c405c4ac39d9661','plain parameters keep their portable form, keywords and output',SINGLE,'Exact ordinary parameter name/type IR and absence of native parameter-only keywords, version 1 serialization and target presence; no runtime or source-span claim.'],
  ['FUNC-01.return-inference',['parseValidation','structuredIr'],'test/bidirectional/returns.test.mjs','fa223f8ae3dc2b1c59af1c58c973b4a42c7ef91f','inferred, explicit void, typed and legacy missing results stay distinct (D060)',SINGLE,'Authored ordinary function checks distinguish null inferred result from explicit type and void, including DSL roundtrip of the result field and legacy default distinction; not general inferred type or native AST parity.'],
  ['FUNC-01.overload',['parseValidation','structuredIr','sourceSpans','lexicalLinks','nativeReprintIr','nativeAst','nativeDiagnostics'],'test/api/overload-signatures.test.mjs','cdbe385a60aea76bd683e65ba1edb834f039efff','VS Code-shaped overloads: isNonEmptyArray and range keep each signature, in order, apart from the implementation',SINGLE,'Authored signatures/implementations, exact ranges and lexical implementation link; exact() checks raw AST, strict roundtrip and diagnostics. No overload runtime or broad project-resolution claim.'],
  ['CLASS-01.static-field',['parseValidation','structuredIr','nativeReprintIr','nativeDiagnostics','runtimeSemantics'],'test/api/generic-classes.test.mjs','e2dccb4d1f0e41a7d2f5a27eed0a3efadaefbe0a','CallbackIterable<T>: static and instance members keep their order, scope and receiver links',{...SINGLE,project:{...COMPILER,verbatimModuleSyntax:true},transpile:{target:'ES2022',module:'CommonJS',useDefineForClassFields:'compiler default (omitted)'}},'Authored public static readonly field is in exact member order, its native constructor initializer is structured, original and reprint both have the expected static instance and callback behavior, and single-unit/NodeNext diagnostics agree. Static field declaration range itself not asserted.'],
  ['CLASS-01.accessor',['parseValidation','structuredIr','lexicalLinks','nativeReprintIr','nativeDiagnostics'],'test/bidirectional/core.test.mjs','2af9fdd3cd838f9c687e872f2aebfae991ebb318','accessor pair and arrow receiver keep separate identity and execute',{...SINGLE,transpile:{target:'ES2022'}},'Ordered getter/setter/method identities, receiver capture link and no diagnostics, native roundtrip, invalid accessors remain opaque. Generated accessor behavior executes correctly; no original/reprint runtime parity claimed.'],
  ['CLASS-01.constructor',['parseValidation','structuredIr','nativeReprintIr','nativeDiagnostics','runtimeSemantics'],'test/api/generic-classes.test.mjs','e2dccb4d1f0e41a7d2f5a27eed0a3efadaefbe0a','non-generic portable: the explicit form written in the source reaches Lira and Python',{...SINGLE,transpile:{module:'CommonJS',targets:['ES2015','ES2022'],useDefineForClassFields:[true,false]}},'Ordinary explicit constructor/field/method shapes, strict checked native reprint, exact original/reprint own-key and method result in all four field configurations. Portable output presence only; no Python runtime equivalence or exact raw AST claim.'],
  ['API-01.malformed-json',['parseValidation'],'test/api/conversion.test.mjs','b814ce74076eba7a9de4e69d851188fb4bbd59e2','reject malformed inputs, bad options and non-JSON IR without leaking source',SINGLE,'The public conversion path refuses malformed JSON and other invalid inputs with blocking issues and no files; cyclic/non-JSON IR and bad options refused. Not exhaustive schema validation.'],
  ['API-01.legacy-v1',['parseValidation'],'test/bidirectional/version.test.mjs','ce11327be558b5f3f7803878bd377b66f480265f','version 1 equality keeps its loose meaning or is refused',SINGLE,'Legacy v1 TypeScript loose equality refuses explicitly, v2 accepts, known numeric shared v1 reopens to v2 and unknown shared v1 refuses. Not universal backwards compatibility.'],
  ['API-02.utf16-spans',['sourceSpans'],'test/api/sourcemap.test.mjs','d3c79eb1c92f839d9b86c186138763418eae5abe','declarations and nested expressions map to exact UTF-16 source ranges',SINGLE,'Exact UTF-16 JS-string slicing and offsets for declarations, nested name/literal and return ranges in authored CRLF input, plus shared line fallback. No broad source-map completeness.'],
  ['API-02.authentic-facts',['facts'],'test/api/facts.test.mjs','f00b3380978f5654be0743ab056aae90301df57d','parameter and receiver arguments produce forward events',SINGLE,'The facts output contains exactly four forward events with names, IR paths and scopes; literal and computed expressions in the authored calls do not become fabricated forwards. No lexical-link or runtime-call-resolution claim.'],
  ['API-04.graph-native-separate',['nativeProjectResolution','sourceSpans'],'test/api/project-gate.test.mjs','e576dccd11435f3e5a3986d9d4f2ae1fba73bc3c','LIRA-117: native evidence is measured separately from graph stability under the same caps',{...COMPILER,verbatimModuleSyntax:false,packageTypes:['module','commonjs']},'The fixture checks distinct graph roundtrip and native reports, exact two compiler declaration ranges, missing edge/binding/omission, native diagnostic positions and CJS/ESM mode changes. It does not imply full native project closure or independent diagnostic-equivalence axis.'],
].map(([caseId,axes,fixture,fixtureBlob,test,compiler,compilerBasis])=>({caseId,axes,fixture,fixtureBlob,test,compiler,compilerBasis,evidenceCommit:P0_EVIDENCE}));
const deepFreeze = value => {if(value && typeof value==='object' && !Object.isFrozen(value)){for(const child of Object.values(value))deepFreeze(child);Object.freeze(value);}return value;};
export const manifest = deepFreeze([...originalMappings,...extended,...p0]);
const SHA=/^[a-f0-9]{40}$/;
const digest = value=>createHash('sha256').update(value).digest('hex');
const escapeRegex = s=>s.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&');
const normalize = x=>x.replace(/\r\n/g,'\n');
const platformEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|HOMEDRIVE|HOMEPATH|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(key)));
function git(root,args) {
  // Do not let inherited GIT_DIR, GIT_WORK_TREE, alternate indexes or
  // replace refs redirect the fixed preflight to another history.
  const env={...platformEnv(),GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0'};
  const r=spawnSync('git',args,{cwd:root,env,encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024,timeout:30000});
  if(r.status!==0) throw Error(`Git read failed: ${args[0]}`);
  return r.stdout;
}
function inside(root,path){const rel=relative(realpathSync(root),realpathSync(path));return rel!==''&&rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel);}
function assertClean(root,expected) {
  if(!SHA.test(expected??'')) throw Error('Expected exact 40-character commit SHA');
  if(git(root,['rev-parse','HEAD']).trim()!==expected) throw Error('HEAD does not match expected commit');
  if(git(root,['status','--porcelain=v1','--untracked-files=all']).trim()) throw Error('Working tree is not clean');
  if(git(root,['ls-files','-v']).split(/\r?\n/).some(line=>/^[a-zS] /.test(line))) throw Error('Hidden assume-unchanged or skip-worktree index entries');
}
export function selectMapping(caseId) {
  const m=manifest.find(m=>m.caseId===caseId);
  if(!m) throw Error('Case not in reviewed allowlist');
  return m;
}
// Resolve the complete selection before any process starts. Manifest order is
// canonical regardless of the caller's order. No user-defined path/filter is
// interpreted and no result is emitted for an invalid or partial batch.
export function selectBatch(caseIds) {
  if(!Array.isArray(caseIds)||!caseIds.length||caseIds.length>manifest.length) throw Error('Expected a nonempty bounded batch of case IDs');
  if(caseIds.some(id=>typeof id!=='string')) throw Error('Batch requires literal case IDs');
  if(new Set(caseIds).size!==caseIds.length) throw Error('Duplicate case IDs in batch');
  const selected=new Set(caseIds.map(selectMapping));
  return Object.freeze(manifest.filter(m=>selected.has(m)));
}
export function assertFixture(root,commit,m) {
  if(!manifest.includes(m)) throw Error('Mapping is not the fixed allowlisted object');
  if(!SHA.test(commit??'')) throw Error('Expected exact 40-character commit SHA');
  if(!inside(root,resolve(root,m.fixture))) throw Error('Fixture outside repository');
  if(m.evidenceCommit!==undefined){
    if(!SHA.test(m.evidenceCommit)) throw Error('Invalid fixed evidence commit');
    try{git(root,['merge-base','--is-ancestor',m.evidenceCommit,commit]);}catch{throw Error('Fixed evidence commit is not an ancestor of the execution commit');}
    if(git(root,['rev-parse',m.evidenceCommit+':'+m.fixture]).trim()!==m.fixtureBlob) throw Error('Fixed source evidence pin mismatch');
  }
  if(git(root,['rev-parse',commit+':'+m.fixture]).trim()!==m.fixtureBlob) throw Error('Stale fixture blob: update/review manifest');
  const historical=git(root,['show',commit+':'+m.fixture]);
  const actual=readFileSync(resolve(root,m.fixture),'utf8');
  if(normalize(actual)!==normalize(historical)) throw Error('Fixture content differs from committed blob');
  if(!historical.includes('test('+JSON.stringify(m.test)+',')) throw Error('Exact test declaration absent');
}
function assertCompiler(root,m) {
  const pkg=resolve(root,'node_modules/typescript/package.json');
  if(!inside(root,pkg)) throw Error('TypeScript dependency outside repository');
  const installed=JSON.parse(readFileSync(pkg,'utf8')).version;
  if(installed!==m.compiler.typescript) throw Error('TypeScript version differs from reviewed compiler mode');
  return installed;
}
// Deliberately strict TAP interpretation: one named top-level result, positive
// count, no skips/todos/failures/cancellation. A successful wrapper with zero
// name matches is NOT the requested test. Never infer execution from exit alone.
export function parseRun(result,name) {
  const output=normalize(result.stdout??'');
  if(result.status!==0 || result.error || result.signal || (result.stderr??'').trim()) throw Error('Test process failed or emitted unexpected stderr');
  const lines=output.split('\n');
  const subtests=lines.filter(x=>x.startsWith('# Subtest: '));
  const outcomes=lines.filter(x=>/^(?:not )?ok \d+ - /.test(x));
  const expected='ok 1 - '+name;
  if(subtests.length!==1 || subtests[0]!=='# Subtest: '+name || outcomes.length!==1 || outcomes[0]!==expected || lines.filter(x=>x==='1..1').length!==1) throw Error('Expected exactly one matching, non-skipped test result');
  const counts={};
  for(const key of ['tests','pass','fail','cancelled','skipped','todo']) {
    const found=lines.filter(x=>x.startsWith('# '+key+' '));
    if(found.length!==1 || !/^\d+$/.test(found[0].slice(key.length+3))) throw Error('Missing/ambiguous TAP counts');
    counts[key]=Number(found[0].slice(key.length+3));
  }
  if(counts.tests!==1||counts.pass!==1||counts.fail||counts.cancelled||counts.skipped||counts.todo) throw Error('Unexpected counts or skipped test');
  // Timing lines are nondeterministic. Hash the otherwise literal TAP output,
  // not fabricated assertions; the digest is not a signature or review receipt.
  const canonical=lines.filter(x=>!/^\s*(?:# )?duration_ms[: ]/.test(x)).join('\n');
  return {counts,outputDigest:digest(canonical),digestAlgorithm:'sha256 of normalized TAP excluding durations'};
}
export function receipt(expected,caseId,{root=ROOT}={}) {
  const m=selectMapping(caseId);
  assertClean(root,expected); assertFixture(root,expected,m);
  const installed=assertCompiler(root,m);
  const argv=['--test','--test-reporter=tap','--test-name-pattern','^'+escapeRegex(m.test)+'$',m.fixture];
  // Only platform essentials reach the named test. No inherited NODE_* loader,
  // test selector, coverage/cache path or caller-supplied --env option. PATH
  // and temp/home locations are from the trusted local operating environment;
  // this is not an untrusted-code sandbox or a signature.
  const env={...platformEnv(),NO_COLOR:'1'};
  const result=spawnSync(process.execPath,argv,{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});
  const measured=parseRun(result,m.test);
  assertClean(root,expected);assertFixture(root,expected,m);
  return {receiptVersion:1,manifestVersion:VERSION,kind:'local_test_execution',commit:expected,caseId:m.caseId,axes:m.axes,fixture:m.fixture,fixtureBlob:m.fixtureBlob,...(m.evidenceCommit?{evidenceCommit:m.evidenceCommit}:{}),test:m.test,compiler:m.compiler,compilerBasis:m.compilerBasis,installedTypescript:installed,node:process.version,argv,exit:0,...measured,independentReview:null,caseEvidenceReady:false,releaseReady:null,limitations:'Execution only; not a signature, semantic attestation, approved profile exclusion or release gate. Only this allowlisted authored test ran; trusted local Node and dependencies are prerequisites, not sandbox or cryptographic attestations.'};
}
export function receiptBatch(expected,caseIds,{root=ROOT}={}) {
  const selected=selectBatch(caseIds);
  assertClean(root,expected);
  // Validate every exact pin and compiler up front, before any named test.
  for(const m of selected){assertFixture(root,expected,m);assertCompiler(root,m);}
  const receipts=selected.map(m=>receipt(expected,m.caseId,{root}));
  assertClean(root,expected);
  return {batchVersion:1,manifestVersion:VERSION,kind:'local_test_execution_batch',commit:expected,caseIds:selected.map(m=>m.caseId),receipts,independentReview:null,caseEvidenceReady:false,releaseReady:null,limitations:'Execution only. Each receipt is the same individual fixed-allowlist result; this is not semantic attestation, a signature or a release gate.'};
}
export function main(args=process.argv.slice(2),{root=ROOT,out=console.log,err=console.error}={}) {
  if(args.length===1&&args[0]==='list'){out(JSON.stringify({manifestVersion:VERSION,mappings:manifest},null,2));return 0;}
  const one=args.length===3&&args[0]==='run', batch=args.length>=3&&args[0]==='run-batch';
  if(!one&&!batch){err('Usage: node tools/ts_feature_receipts.mjs list | run <exact HEAD SHA> <allowlisted case ID> | run-batch <exact HEAD SHA> <allowlisted case IDs...>');return 2;}
  try {out(JSON.stringify(one?receipt(args[1],args[2],{root}):receiptBatch(args[1],args.slice(2),{root}),null,2));return 0;} catch(e){err(e.message);return 1;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.exitCode=main();
