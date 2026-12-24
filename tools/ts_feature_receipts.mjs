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
const VERSION = 2;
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
const deepFreeze = value => {if(value && typeof value==='object' && !Object.isFrozen(value)){for(const child of Object.values(value))deepFreeze(child);Object.freeze(value);}return value;};
export const manifest = deepFreeze([...originalMappings,...extended]);
const SHA=/^[a-f0-9]{40}$/;
const digest = value=>createHash('sha256').update(value).digest('hex');
const escapeRegex = s=>s.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&');
const normalize = x=>x.replace(/\r\n/g,'\n');
function git(root,args) {
  const r=spawnSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024,timeout:30000});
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
export function assertFixture(root,commit,m) {
  if(!manifest.includes(m)) throw Error('Mapping is not the fixed allowlisted object');
  if(!inside(root,resolve(root,m.fixture))) throw Error('Fixture outside repository');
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
  const env={...process.env};
  // Disallow inherited preload/test selectors. Use the already-running Node binary.
  for(const key of Object.keys(env)) if(/^NODE_(OPTIONS|PATH|TEST_.*)$/i.test(key)) delete env[key];
  const result=spawnSync(process.execPath,argv,{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});
  const measured=parseRun(result,m.test);
  assertClean(root,expected);assertFixture(root,expected,m);
  return {receiptVersion:1,manifestVersion:VERSION,kind:'local_test_execution',commit:expected,caseId:m.caseId,axes:m.axes,fixture:m.fixture,fixtureBlob:m.fixtureBlob,test:m.test,compiler:m.compiler,compilerBasis:m.compilerBasis,installedTypescript:installed,node:process.version,argv,exit:0,...measured,independentReview:null,caseEvidenceReady:false,releaseReady:null,limitations:'Execution only; not a signature, semantic attestation, approved profile exclusion or release gate. Only this allowlisted authored test ran; trusted local Node and dependencies are prerequisites, not sandbox or cryptographic attestations.'};
}
export function main(args=process.argv.slice(2),{root=ROOT,out=console.log,err=console.error}={}) {
  if(args.length===1&&args[0]==='list'){out(JSON.stringify({manifestVersion:VERSION,mappings:manifest},null,2));return 0;}
  if(args.length!==3||args[0]!=='run'){err('Usage: node tools/ts_feature_receipts.mjs list | run <exact HEAD SHA> <allowlisted case ID>');return 2;}
  try {out(JSON.stringify(receipt(args[1],args[2],{root}),null,2));return 0;} catch(e){err(e.message);return 1;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.exitCode=main();
