import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateMatrix, evaluateMatrix } from '../../tools/ts_feature_matrix.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url));
const matrix = JSON.parse(readFileSync(new URL('../../docs/planning/typescript-feature-matrix.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(matrix);
const invalid = (change, pattern) => {const m=clone(); change(m); assert.match(validateMatrix(m,{root}).join('\n'),pattern);};

test('current catalog validates and does not infer a feature is supported from family vocabulary', () => {
  assert.deepEqual(validateMatrix(matrix,{root}), []);
  const r=evaluateMatrix(matrix,{root});
  assert.equal(r.families, matrix.families.length);
  assert.equal(r.cases,matrix.cases.length);
  assert.equal(r.evidenceCases,matrix.cases.filter(c=>c.evidence.length).length);
  for(const p of Object.values(r.priorities)) {
    assert.equal(Object.values(p.classification).reduce((a,b)=>a+b,0),p.cases);
    for(const axis of [...Object.values(p.native),p.portable]) assert.equal(Object.values(axis).reduce((a,b)=>a+b,0),p.cases);
  }
  assert.equal(r.caseEvidenceReady,r.blocked.length===0);
  assert.equal(r.releaseReady,null);
  const incomplete=clone();
  const target=incomplete.cases.find(c=>c.id==='LEX-01.identifier-unicode');
  target.axes={}; target.evidence=[]; delete target.exclusion; target.classification='inventory_pending';
  const pending=evaluateMatrix(incomplete,{root});
  assert.ok(pending.blocked.some(c=>c.id===target.id && c.missing.includes('structuredIr')));
  assert.equal(pending.caseEvidenceReady,false);
  assert.deepEqual(r,evaluateMatrix(matrix,{root}));
});
test('duplicate cases, owners and dangling aliases are rejected',()=>{
  invalid(m=>m.cases.push(m.cases[0]),/duplicate id/);
  invalid(m=>m.families[1].caseIds.push(m.families[0].caseIds[0]),/duplicate canonical ownership/);
  invalid(m=>m.families[0].relatedCaseIds=['missing'],/invalid related case/);
  invalid(m=>m.families[0].caseIds.push('nonexistent'),/missing canonical case/);
  invalid(m=>m.cases[0].family=m.families[1].id,/invalid family ownership/);
});
test('case claims require exact per-axis evidence, compiler, SHA, safe fixture and named test',()=>{
  invalid(m=>m.cases[0].defaultAxisState='verified',/must remain untested/);
  invalid(m=>m.cases[0].axes.structuredIr='verified',/lacks explicit evidence/);
  invalid(m=>m.cases.find(c=>c.evidence.length).evidence[0].codeSha='bad',/invalid evidence SHA/);
  invalid(m=>m.cases.find(c=>c.evidence.length).evidence[0].mode='',/invalid evidence SHA/);
  invalid(m=>m.cases.find(c=>c.evidence.length).evidence[0].fixture='../package.json',/missing\/unsafe fixture/);
  invalid(m=>m.cases.find(c=>c.evidence.length).evidence[0].test='nonexistent fixture name',/named test/);
  invalid(m=>m.cases.find(c=>c.evidence.length).evidence[0].axes.push('portableConversion'),/axes\/status conflict/);
  invalid(m=>m.cases[0].exclusion={reason:'x'},/invalid explicit profile exclusion/);
});
test('CLI lint passes, report is deterministic, readiness gate fails on missing evidence',()=>{
  const run = arg=>spawnSync(process.execPath,['tools/ts_feature_matrix.mjs',arg],{cwd:root,encoding:'utf8'});
  const lint=run('lint'); assert.equal(lint.status,0,lint.stderr);
  const report=run('report'); assert.equal(report.status,0,report.stderr);
  assert.equal(run('report').stdout,report.stdout);
  const ready=run('ready'); assert.equal(ready.status,JSON.parse(report.stdout).caseEvidenceReady ? 0 : 1,ready.stderr); assert.equal(ready.stdout,report.stdout);
  assert.equal(run('bogus').status,2);
});
