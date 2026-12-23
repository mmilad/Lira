import { readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const CATALOG = 'docs/planning/typescript-feature-matrix.json';
const SHA = /^[a-f0-9]{40}$/;
const STATES = ['verified', 'failed', 'untested', 'not_applicable'];
const AXES = ['parseValidation','structuredIr','sourceSpans','lexicalLinks','facts','nativeReprintIr','nativeAst','nativeDiagnostics','runtimeSemantics','nativeProjectResolution','portableConversion'];
const CLASSIFICATIONS = ['inventory_pending','structured_subset','opaque_subset','refused_subset','untested_or_unknown_subset'];
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const nonempty = x => typeof x === 'string' && x.trim().length > 0;
const list = x => Array.isArray(x) ? x : [];
const unique = x => new Set(x).size === x.length;
const sort = a => [...a].sort((a,b) => a < b ? -1 : a > b ? 1 : 0);
const sha = x => typeof x === 'string' && SHA.test(x);

// Read repository evidence only; never execute commands written in the catalog.
function evidenceFile(root, ref) {
  if (!nonempty(ref) || !/^[\w./-]+$/.test(ref) || isAbsolute(ref) || ref.split('/').includes('..')) return null;
  try {
    const path = realpathSync(resolve(root, ref)), rel = relative(realpathSync(root), path);
    if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel) || !statSync(path).isFile()) return null;
    return readFileSync(path, 'utf8');
  } catch { return null; }
}

export function validateMatrix(m, { root = ROOT } = {}) {
  const errors = [];
  const check = (condition, label) => { if (!condition) errors.push(label); };
  if (!record(m)) return ['catalog must be an object'];
  check(m.schemaVersion === 1, 'unsupported schemaVersion');
  check(record(m.profile) && nonempty(m.profile.id) && sha(m.profile.baselineCommit) && sha(m.profile.codeEvidenceCommit) && nonempty(m.profile.typescript), 'invalid profile or baseline SHA');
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
      check(sha(e.codeSha) && e.typescript === m.profile?.typescript && nonempty(e.mode) && nonempty(e.command), `${label}: invalid evidence SHA/compiler/mode/command`);
      check(['verified','failed','not_applicable'].includes(e.status), `${label}: invalid evidence status`);
      check(Array.isArray(e.axes) && e.axes.length > 0 && unique(e.axes) && e.axes.every(a => AXES.includes(a) && axes[a] === e.status), `${label}: evidence axes/status conflict`);
      const content = evidenceFile(root, e.fixture);
      check(content !== null && nonempty(e.test) && content.includes(e.test), `${label}: missing/unsafe fixture or named test ${e.fixture}`);
    }
    if (c.exclusion !== undefined) check(record(c.exclusion) && nonempty(c.exclusion.reason) && sha(c.exclusion.approvedCommit) && nonempty(c.exclusion.profile) && c.exclusion.profile === m.profile?.id, `${label}: invalid explicit profile exclusion`);
  }
  for (const id of owners.keys()) check(cids.has(id), `missing canonical case ${id}`);
  for (const f of families.filter(record)) {
    const refs = f.relatedCaseIds ?? [];
    check(Array.isArray(refs) && unique(refs) && refs.every(id => cids.has(id) && owners.get(id) !== f.id), `family ${f.id}: invalid related case links`);
  }
  return sort(errors);
}

function emptyCounts() { return Object.fromEntries(STATES.map(s => [s, 0])); }
export function evaluateMatrix(m, options = {}) {
  const errors = validateMatrix(m, options);
  if (errors.length) throw new Error(errors.join('\n'));
  const owners = new Map(m.families.map(f => [f.id, f]));
  const nativeAxes = AXES.filter(a => a !== 'portableConversion');
  const priorities = Object.create(null), blocked = [], excluded = [];
  for (const c of [...m.cases].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const p = owners.get(c.family).priority;
    const group = priorities[p] ??= { cases: 0, evidenceCases: 0, classification: Object.fromEntries(CLASSIFICATIONS.map(s => [s, 0])), native: Object.fromEntries(nativeAxes.map(a => [a, emptyCounts()])), portable: emptyCounts(), required: 0, verifiedRequired: 0, excludedRequired: 0 };
    group.cases++; group.classification[c.classification]++;
    if (c.evidence.length) group.evidenceCases++;
    const state = a => c.axes[a] ?? c.defaultAxisState;
    for (const a of nativeAxes) group.native[a][state(a)]++;
    group.portable[state('portableConversion')]++;
    if (p > 1) continue;
    group.required++;
    if (c.exclusion) { group.excludedRequired++; excluded.push({id:c.id, reason:c.exclusion.reason, approvedCommit:c.exclusion.approvedCommit}); continue; }
    const missing = nativeAxes.filter(a => state(a) === 'untested');
    const failed = nativeAxes.filter(a => state(a) === 'failed');
    // Require concrete native structured evidence, not family support or all-N/A axes.
    const structured = c.classification === 'structured_subset' && state('parseValidation') === 'verified' && state('structuredIr') === 'verified';
    if (missing.length || failed.length || !structured) blocked.push({id:c.id, priority:p, classification:c.classification, missing, failed, structured});
    else group.verifiedRequired++;
  }
  return {profile:m.profile.id, baselineCommit:m.profile.baselineCommit, typescript:m.profile.typescript, families:m.families.length, cases:m.cases.length, evidenceCases:m.cases.filter(c=>c.evidence.length).length, priorities, excluded, blocked, caseEvidenceReady:blocked.length===0, releaseReady:null, readinessNote:'Case evidence is necessary but not sufficient: real-project, exact published commit and independent-review release gates are external to this catalog evaluator.'};
}

export function main(args = process.argv.slice(2), {root=ROOT, out=console.log, err=console.error}={}) {
  if (args.length > 1 || !['lint','report','ready'].includes(args[0])) { err('Usage: node tools/ts_feature_matrix.mjs lint|report|ready'); return 2; }
  try {
    const m=JSON.parse(readFileSync(resolve(root,CATALOG),'utf8'));
    const report=evaluateMatrix(m,{root});
    if(args[0]==='lint') { out(`Validated ${report.families} families and ${report.cases} case seeds; ${report.evidenceCases} cases have explicit evidence.`); return 0; }
    out(JSON.stringify(report,null,2));
    return args[0]==='ready' && !report.caseEvidenceReady ? 1 : 0;
  } catch (e) { err(e.message); return 2; }
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) process.exitCode=main();
