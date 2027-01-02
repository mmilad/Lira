// @ts-nocheck
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {readHistoricalFacts,historicalSha,historicalPath} from './ts_matrix_git_facts.mjs';
import {readFixturePathSuccessor} from './ts_fixture_path_successor.mts';
import { isDeepStrictEqual } from 'node:util';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const CATALOG = 'docs/planning/typescript-feature-matrix.json';
const STATES = ['verified', 'failed', 'untested', 'not_applicable'];
const AXES = ['parseValidation','structuredIr','sourceSpans','lexicalLinks','facts','nativeReprintIr','nativeAst','nativeDiagnostics','runtimeSemantics','nativeProjectResolution','portableConversion'];
const CLASSIFICATIONS = ['inventory_pending','structured_subset','opaque_subset','refused_subset','untested_or_unknown_subset'];
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const nonempty = x => typeof x === 'string' && x.trim().length > 0;
const list = x => Array.isArray(x) ? x : [];
const unique = x => new Set(x).size === x.length;
const sort = a => [...a].sort((a,b) => a < b ? -1 : a > b ? 1 : 0);

// Read repository evidence only; never execute commands written in the catalog.
function evidenceFile(root, ref) {
  if (!nonempty(ref) || !/^[\w./-]+$/.test(ref) || isAbsolute(ref) || ref.split('/').includes('..')) return null;
  try {
    const path = realpathSync(resolve(root, ref)), rel = relative(realpathSync(root), path);
    if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel) || !statSync(path).isFile()) return null;
    return readFileSync(path, 'utf8');
  } catch { return null; }
}

// Exact historical test declarations are references, not run receipts.
// One fixed cache-conditional named declaration is part of the reviewed
// execution allowlist. It is not a general conditional test matcher, and the
// receipt is still only catalog evidence (never an independent attestation).
const DATE_FNS_FIXTURE="test/api/typescript-real-closed.test.mjs";
const DATE_FNS_NAME="actual exact pinned date-fns closure, compiler spans and strict native/virtual roundtrip";
const DATE_FNS_BLOB="c02566d887ae20be9ed06cf2b88b79b0f1225485";
const DATE_FNS_EXECUTION="481599ce54ce1a9fe65ba8eed8cf26882a7b657a";
const CACHE_HANDOFF="46db296b6c714d03d42f02f8c9cba1831cc2b8ba";
const CACHE_HANDOFF_FILE="docs/planning/p0-cache-receipt-evidence-handoff.json";
const CACHE_HANDOFF_BLOB="aeba00d3579e5d0ebcf8cb58d07486ae95ad2fbc";
function approvedCacheReceipt(facts) {
  // Use only the independently reviewed Git object, not editable current
  // handoff content or a caller-provided expected receipt.
  if(!facts.exists(CACHE_HANDOFF))return null;
  const data=facts.file(CACHE_HANDOFF,CACHE_HANDOFF_FILE);
  if(!data||data.oid!==CACHE_HANDOFF_BLOB)return null;
  try {
    const handoff=JSON.parse(data.content),p=handoff.proposals.find(p=>p.caseId==="API-04.closed-real-maps");
    if(p?.proposedEvidence.codeSha!==DATE_FNS_EXECUTION)return null;
    return p.proposedEvidence.executionReceipt;
  }catch{return null;}
}
function fixedCacheDeclarationWithFacts(content,fixture,name,blob,caseId,receipt,codeSha,facts) {
  if(fixture!==DATE_FNS_FIXTURE||name!==DATE_FNS_NAME||blob!==DATE_FNS_BLOB||caseId!=="API-04.closed-real-maps"||codeSha!==DATE_FNS_EXECUTION)return false;
  if(!content.split(/\r?\n/).includes("if(process.env.LIRA_REAL_CLOSED_CACHE)test('"+DATE_FNS_NAME+"',()=>{"))return false;
  const approved=approvedCacheReceipt(facts);
  return approved!==null&&isDeepStrictEqual(receipt,approved);
}
export function fixedCacheDeclaration(content,fixture,name,blob,caseId,receipt,codeSha,root=ROOT) {
  try {
    if(fixture!==DATE_FNS_FIXTURE||name!==DATE_FNS_NAME||blob!==DATE_FNS_BLOB||caseId!=="API-04.closed-real-maps"||codeSha!==DATE_FNS_EXECUTION)return false;
    if(!content.split(/\r?\n/).includes("if(process.env.LIRA_REAL_CLOSED_CACHE)test('"+DATE_FNS_NAME+"',()=>{"))return false;
    const facts=readHistoricalFacts(root,[CACHE_HANDOFF],[{commit:CACHE_HANDOFF,path:CACHE_HANDOFF_FILE}]);
    const answer=fixedCacheDeclarationWithFacts(content,fixture,name,blob,caseId,receipt,codeSha,facts);facts.assertUnchanged();return answer;
  }catch{return false;}
}
const fixturePath = p => typeof p==='string' && /^test\/[\w./-]+\.test\.m[jt]s$/.test(p) && historicalPath(p);
function historicalTest(id, fixture, name, facts, caseId,receipt, successor) {
  if (!facts.exists(id) || !fixturePath(fixture) || !nonempty(name)) return false;
  const historical=successor.historicalPath(fixture);
  if(!fixturePath(historical))return false;
  const data=facts.file(id,historical);if(!data)return false;const {content,oid}=data;
  if (!/from\s+['"]node:test['"]/.test(content)) return false;
  // Deliberately limited to static, top-level literal declarations. The
  // catalog can identify such tests, but a future runner must attest execution.
  if([...content.matchAll(/^test\(\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)')\s*,/gm)].some(m=>(m[1]??m[2])===name))return true;
  if(fixture!==DATE_FNS_FIXTURE||name!==DATE_FNS_NAME)return false;
  return fixedCacheDeclarationWithFacts(content,fixture,name,oid,caseId,receipt,id,facts);
}
function matrixFacts(m,root,successor){
  const ids=new Set(),paths=[];const add=id=>{if(historicalSha(id))ids.add(id);};
  add(m.profile?.baselineCommit);add(m.profile?.codeEvidenceCommit);
  for(const c of list(m.cases)){
    add(c?.exclusion?.approvedCommit);
    for(const e of list(c?.evidence)){
      add(e?.codeSha);
      const historical=fixturePath(e?.fixture)?successor.historicalPath(e.fixture):null;
      if(historicalSha(e?.codeSha)&&historical&&fixturePath(historical))paths.push({commit:e.codeSha,path:historical});
      if(e?.fixture===DATE_FNS_FIXTURE&&e?.test===DATE_FNS_NAME){add(CACHE_HANDOFF);paths.push({commit:CACHE_HANDOFF,path:CACHE_HANDOFF_FILE});}
    }
  }
  return readHistoricalFacts(root,ids,paths);
}
function knownMode(mode,m) {
  // Existing named fixtures document options inline; no mode is thereby proven.
  if(mode==='as authored in fixture; runtime checks use explicit compiler options') return true;
  if(!record(mode) || !['ES2015','ES2022'].includes(mode.target) || typeof mode.useDefineForClassFields !== 'boolean') return false;
  return list(m.profile?.runtimeControlModes).some(x=>x.target===mode.target && x.useDefineForClassFields===mode.useDefineForClassFields && Object.keys(mode).length===2);
}
export function validateMatrix(m, { root = ROOT } = {}) {
  const errors = [];
  const check = (condition, label) => { if (!condition) errors.push(label); };
  if (!record(m)) return ['catalog must be an object'];
  let successor;try{successor=readFixturePathSuccessor(root);}catch(e){return [e.message];}
  let facts;try{facts=matrixFacts(m,root,successor);}catch(e){return [e.message];}
  const exists=facts.exists;
  check(m.schemaVersion === 1, 'unsupported schemaVersion');
  check(record(m.profile) && nonempty(m.profile.id) && exists(m.profile.baselineCommit) && exists(m.profile.codeEvidenceCommit) && nonempty(m.profile.typescript), 'invalid profile or baseline SHA');
  check(record(m.axisDefinitions) && Object.keys(m.axisDefinitions).length === AXES.length && AXES.every(a => nonempty(m.axisDefinitions[a])), 'unknown/missing axis definitions');
  check(Array.isArray(m.axisStates) && unique(m.axisStates) && STATES.every(s => m.axisStates.includes(s)) && m.axisStates.length === STATES.length, 'invalid axisStates');
  check(record(m.stateDefinitions) && CLASSIFICATIONS.every(s => nonempty(m.stateDefinitions[s])), 'invalid classification definitions');
  check(Array.isArray(m.families) && m.families.length > 0, 'families required');
  check(Array.isArray(m.cases) && m.cases.length > 0, 'cases required');
  const families = list(m.families), cases = list(m.cases), owners = new Map(), fids = new Set(), cids = new Set();
  for (const f of families) {
    if (!record(f)) { errors.push('family must be an object'); continue; }
    const label = `family ${f.id}`;
    check(nonempty(f.id) && !fids.has(f.id), `${label}: invalid/duplicate id`); fids.add(f.id);
    check(Number.isInteger(f.priority) && f.priority >= 0 && f.priority <= 3, `${label}: invalid priority`);
    check(Array.isArray(f.nativeSupport) && f.nativeSupport.length > 0 && unique(f.nativeSupport) && f.nativeSupport.every(s => CLASSIFICATIONS.includes(s)), `${label}: invalid nativeSupport`);
    check(Array.isArray(f.caseIds) && f.caseIds.length > 0 && unique(f.caseIds), `${label}: invalid caseIds`);
    for (const id of list(f.caseIds)) { check(nonempty(id) && !owners.has(id), `${label}: duplicate canonical ownership ${id}`); owners.set(id, f.id); }
    for (const ref of list(f.evidenceRefs)) check(evidenceFile(root, ref) !== null, `${label}: missing/unsafe reference ${ref}`);
    check(Array.isArray(f.evidenceRefs), `${label}: evidenceRefs must be an array`);
  }
  for (const c of cases) {
    if (!record(c)) { errors.push('case must be an object'); continue; }
    const label = `case ${c.id}`;
    check(nonempty(c.id) && !cids.has(c.id), `${label}: invalid/duplicate id`); cids.add(c.id);
    check(fids.has(c.family) && owners.get(c.id) === c.family && typeof c.id === 'string' && c.id.startsWith(`${c.family}.`), `${label}: invalid family ownership`);
    check(CLASSIFICATIONS.includes(c.classification), `${label}: invalid classification`);
    check(c.defaultAxisState === 'untested', `${label}: defaultAxisState must remain untested`);
    check(record(c.axes), `${label}: axes must be an object`);
    check(Array.isArray(c.evidence), `${label}: evidence must be an array`);
    const axes = record(c.axes) ? c.axes : {}, evidence = list(c.evidence);
    for (const [axis,state] of Object.entries(axes)) {
      check(AXES.includes(axis) && STATES.includes(state), `${label}: invalid axis/state ${axis}/${state}`);
      if (state !== 'untested') check(evidence.some(e => record(e) && e.status === state && list(e.axes).includes(axis)), `${label}: ${axis}/${state} lacks explicit evidence`);
    }
    for (const e of evidence) {
      if (!record(e)) { errors.push(`${label}: invalid evidence record`); continue; }
      check(exists(e.codeSha) && e.typescript === m.profile?.typescript && knownMode(e.mode,m) && e.command === 'node --test '+e.fixture, `${label}: invalid evidence SHA/compiler/mode/command`);
      check(['verified','failed','not_applicable'].includes(e.status), `${label}: invalid evidence status`);
      check(Array.isArray(e.axes) && e.axes.length > 0 && unique(e.axes) && e.axes.every(a => AXES.includes(a) && axes[a] === e.status), `${label}: evidence axes/status conflict`);
      const content = evidenceFile(root, e.fixture);
      check(e.status !== 'not_applicable' || (nonempty(e.reason) && list(e.axes).length===1), `${label}: not_applicable requires an explanation`);
      check(content !== null && historicalTest(e.codeSha,e.fixture,e.test,facts,c.id,e.executionReceipt,successor), `${label}: missing/unsafe fixture or named test ${e.fixture}`);
    }
    if (c.exclusion !== undefined) check(record(c.exclusion) && nonempty(c.exclusion.reason) && exists(c.exclusion.approvedCommit) && nonempty(c.exclusion.profile) && c.exclusion.profile === m.profile?.id, `${label}: invalid explicit profile exclusion`);
  }
  for (const id of owners.keys()) check(cids.has(id), `missing canonical case ${id}`);
  for (const f of families.filter(record)) {
    const refs = f.relatedCaseIds ?? [];
    check(Array.isArray(refs) && unique(refs) && refs.every(id => cids.has(id) && owners.get(id) !== f.id), `family ${f.id}: invalid related case links`);
  }
  try{facts.assertUnchanged();}catch(e){errors.push(e.message);}
  return sort(errors);
}

function emptyCounts() { return Object.fromEntries(STATES.map(s => [s, 0])); }
export function evaluateMatrix(m, options = {}) {
  const errors = validateMatrix(m, options);
  if (errors.length) throw new Error(errors.join('\n'));
  const owners = new Map(m.families.map(f => [f.id, f]));
  const nativeAxes = AXES.filter(a => a !== 'portableConversion');
  const priorities = Object.create(null), blocked = [], declaredExclusions = [];
  for (const c of [...m.cases].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const p = owners.get(c.family).priority;
    const group = priorities[p] ??= { cases: 0, evidenceCases: 0, classification: Object.fromEntries(CLASSIFICATIONS.map(s => [s, 0])), native: Object.fromEntries(nativeAxes.map(a => [a, emptyCounts()])), portable: emptyCounts(), required: 0, declaredCompleteRequired: 0, attestedRequired: 0, declaredExclusions: 0 };
    group.cases++; group.classification[c.classification]++;
    if (c.evidence.length) group.evidenceCases++;
    const state = a => c.axes[a] ?? c.defaultAxisState;
    for (const a of nativeAxes) group.native[a][state(a)]++;
    group.portable[state('portableConversion')]++;
    if (p > 1) continue;
    group.required++;
    if (c.exclusion) { group.declaredExclusions++; declaredExclusions.push({id:c.id, reason:c.exclusion.reason, approvedCommit:c.exclusion.approvedCommit, status:'unapproved_declaration'}); }
    const missing = nativeAxes.filter(a => state(a) === 'untested');
    const failed = nativeAxes.filter(a => state(a) === 'failed');
    // Require concrete native structured evidence, not family support or all-N/A axes.
    const structured = c.classification === 'structured_subset' && state('parseValidation') === 'verified' && state('structuredIr') === 'verified';
    const declaredComplete = missing.length===0 && failed.length===0 && structured;
    if(declaredComplete) group.declaredCompleteRequired++;
    blocked.push({id:c.id, priority:p, classification:c.classification, missing, failed, structured, declaredComplete, status:c.exclusion?'unapproved_exclusion':'unattested_evidence'});

  }
  return {evidenceStatus:'declared_only', profile:m.profile.id, baselineCommit:m.profile.baselineCommit, typescript:m.profile.typescript, families:m.families.length, cases:m.cases.length, evidenceCases:m.cases.filter(c=>c.evidence.length).length, priorities, declaredExclusions, blocked, requiredCases:blocked.length, declaredCaseEvidenceComplete:blocked.length>0 && blocked.every(c=>c.declaredComplete && c.status!=='unapproved_exclusion'), caseEvidenceReady:false, releaseReady:null, readinessNote:'Axis counts are catalog declarations, not independently verified executions. No trusted test-run receipts or approved exclusion records are implemented; readiness fails closed, including an empty required set. A future bounded runner and independent review must attest case evidence.'};
}

export function main(args = process.argv.slice(2), {root=ROOT, out=console.log, err=console.error}={}) {
  if (args.length > 1 || !['lint','report','ready'].includes(args[0])) { err('Usage: node tools/ts_feature_matrix.mts lint|report|ready'); return 2; }
  try {
    const m=JSON.parse(readFileSync(resolve(root,CATALOG),'utf8'));
    const report=evaluateMatrix(m,{root});
    if(args[0]==='lint') { out(`Validated ${report.families} families and ${report.cases} case seeds; ${report.evidenceCases} cases have explicit evidence.`); return 0; }
    out(JSON.stringify(report,null,2));
    return args[0]==='ready' && !report.caseEvidenceReady ? 1 : 0;
  } catch (e) { err(e.message); return 2; }
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) process.exitCode=main();
