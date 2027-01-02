import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateMatrix, evaluateMatrix, fixedCacheDeclaration } from '../../tools/ts_feature_matrix.mts';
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
  assert.equal(r.caseEvidenceReady,false);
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
  invalid(m=>m.cases.find(c=>c.evidence.length).evidence[0].fixture='test/../api/await.test.mts',/missing\/unsafe fixture/);
  invalid(m=>m.cases.find(c=>c.evidence.length).evidence[0].fixture='test/api/missing.test.mts',/missing\/unsafe fixture/);
  invalid(m=>m.cases.find(c=>c.evidence.length).evidence[0].test='nonexistent fixture name',/named test/);
  invalid(m=>m.cases.find(c=>c.evidence.length).evidence[0].axes.push('portableConversion'),/axes\/status conflict/);
  invalid(m=>m.cases[0].exclusion={reason:'x'},/invalid explicit profile exclusion/);
});
test('CLI lint passes, report is deterministic, readiness gate fails on missing evidence',()=>{
  const run = arg=>spawnSync(process.execPath,['tools/ts_feature_matrix.mts',arg],{cwd:root,encoding:'utf8'});
  const lint=run('lint'); assert.equal(lint.status,0,lint.stderr);
  const report=run('report'); assert.equal(report.status,0,report.stderr);
  assert.equal(run('report').stdout,report.stdout);
  const ready=run('ready'); assert.equal(ready.status,JSON.parse(report.stdout).caseEvidenceReady ? 0 : 1,ready.stderr); assert.equal(ready.stdout,report.stdout);
  assert.equal(run('bogus').status,2);
});


test('fabricated references and waiver metadata cannot certify a required case',()=>{
  const one=()=>{const m=clone();const f=m.families.find(f=>f.id==='EXPR-02');const c=m.cases.find(c=>c.id==='EXPR-02.grouped-optional-call');m.families=[{...f,priority:0,caseIds:[c.id]}]; delete m.families[0].relatedCaseIds;m.cases=[c];return m;};
  const fake=one(); const c=fake.cases[0]; const e=c.evidence[0];
  e.codeSha='0'.repeat(40); e.fixture='package.json';e.test='name';e.mode='not a compiler mode';e.command='not a test command';
  assert.match(validateMatrix(fake,{root}).join('\n'),/invalid evidence SHA/);
  assert.throws(()=>evaluateMatrix(fake,{root}));
  const substring=one(); substring.cases[0].evidence[0].test='group keeps the receiver';
  assert.match(validateMatrix(substring,{root}).join('\n'),/named test/);
  const excluded=one();excluded.cases[0].exclusion={reason:'anything',profile:excluded.profile.id,approvedCommit:'0'.repeat(40)};
  assert.match(validateMatrix(excluded,{root}).join('\n'),/invalid explicit profile exclusion/);
  excluded.cases[0].exclusion.approvedCommit=excluded.profile.baselineCommit;
  const r=evaluateMatrix(excluded,{root});assert.equal(r.caseEvidenceReady,false);assert.equal(r.declaredExclusions[0].status,'unapproved_declaration');
  const complete=one();const cc=complete.cases[0], ee=cc.evidence[0];
  for(const a of Object.keys(complete.axisDefinitions).filter(a=>a!=='portableConversion')){cc.axes[a]='verified';if(!ee.axes.includes(a))ee.axes.push(a);}
  assert.deepEqual(validateMatrix(complete,{root}),[]);
  const declared=evaluateMatrix(complete,{root}); assert.equal(declared.declaredCaseEvidenceComplete,true);assert.equal(declared.caseEvidenceReady,false);assert.equal(declared.priorities[0].attestedRequired,0);
  cc.axes.nativeAst='not_applicable';ee.axes=ee.axes.filter(a=>a!=='nativeAst');cc.evidence.push({...ee,axes:['nativeAst'],status:'not_applicable'});
  assert.match(validateMatrix(complete,{root}).join('\n'),/requires an explanation/);
  cc.evidence.at(-1).reason='declared test applicability';assert.equal(evaluateMatrix(complete,{root}).caseEvidenceReady,false);
  const empty=one();empty.families[0].priority=2;const emptyReport=evaluateMatrix(empty,{root});assert.equal(emptyReport.requiredCases,0);assert.equal(emptyReport.declaredCaseEvidenceComplete,false);assert.equal(emptyReport.caseEvidenceReady,false);
});

test('only the fixed pinned date-fns cache declaration is recognized; receipt evidence still cannot attest readiness',()=>{
  const h=JSON.parse(readFileSync(new URL('../../docs/planning/p0-cache-receipt-evidence-handoff.json',import.meta.url),'utf8'));
  const p=h.proposals.find(p=>p.caseId==='API-04.closed-real-maps'),e=p.proposedEvidence,receipt=e.executionReceipt;
  const content=readFileSync(new URL('../../'+e.fixture,import.meta.url),'utf8');
  assert.equal(fixedCacheDeclaration(content,e.fixture,e.test,receipt.fixtureBlob,p.caseId,receipt,e.codeSha,root),true);
  for(const forged of [content.replace('if(process.env.LIRA_REAL_CLOSED_CACHE)test','if(process.env.ANY_CACHE)test'),content.replace('if(process.env.LIRA_REAL_CLOSED_CACHE)test','if(true)test'),content.replace(e.test,'other test')])assert.equal(fixedCacheDeclaration(forged,e.fixture,e.test,receipt.fixtureBlob,p.caseId,receipt,e.codeSha,root),false);
  assert.equal(fixedCacheDeclaration(content,'test/api/other.test.mjs',e.test,receipt.fixtureBlob,p.caseId,receipt,e.codeSha,root),false);
  assert.equal(fixedCacheDeclaration(content,e.fixture,e.test,'0'.repeat(40),p.caseId,receipt,e.codeSha,root),false);
  assert.equal(fixedCacheDeclaration(content,e.fixture,e.test,receipt.fixtureBlob,'API-04.frozen-slices',receipt,e.codeSha,root),false);
  assert.equal(fixedCacheDeclaration(content,e.fixture,e.test,receipt.fixtureBlob,p.caseId,receipt,'0'.repeat(40),root),false);
  for(const forge of [r=>{r.argv=['--eval','forged']},r=>{r.evidenceCommit='0'.repeat(40)},r=>{r.outputDigest='0'.repeat(64)},r=>{r.cacheEvidence.inputDigest='0'.repeat(64)},r=>{r.ancillaryPins[0].blob='0'.repeat(40)},r=>{delete r.ancillaryPins},r=>{r.cacheEvidence={mode:r.cacheMode,envKey:'LIRA_REAL_CLOSED_CACHE'}},r=>{r.counts.skipped=1}]){const bad=structuredClone(receipt);forge(bad);assert.equal(fixedCacheDeclaration(content,e.fixture,e.test,receipt.fixtureBlob,p.caseId,bad,e.codeSha,root),false);}
  const m=clone(),f=m.families.find(f=>f.id==='API-04'),c=m.cases.find(c=>c.id===p.caseId);m.families=[{...f,caseIds:[c.id]}];delete m.families[0].relatedCaseIds;m.cases=[{...c,classification:p.classification,axes:p.axes,evidence:[e],notes:p.notes}];
  assert.deepEqual(validateMatrix(m,{root}),[]);assert.equal(evaluateMatrix(m,{root}).caseEvidenceReady,false);assert.equal(evaluateMatrix(m,{root}).releaseReady,null);
  for(const mutate of [x=>{x.test='other test'},x=>{x.fixture='test/api/typescript-type-fest.test.mjs'},x=>{x.executionReceipt.cacheMode='other'},x=>{x.executionReceipt.counts.skipped=1},x=>{x.executionReceipt.independentReview='forged'},x=>{x.executionReceipt.argv=['--eval','forged'];x.executionReceipt.evidenceCommit='0'.repeat(40);x.executionReceipt.outputDigest='0'.repeat(64);x.executionReceipt.cacheEvidence={mode:'date-fns-closed',envKey:'LIRA_REAL_CLOSED_CACHE'}},x=>{x.codeSha='2d4e053aa255b5f4f1aac359e351890ffc56b740'}]){const bad=structuredClone(m);mutate(bad.cases[0].evidence[0]);assert.match(validateMatrix(bad,{root}).join('\n'),/named test/);assert.throws(()=>evaluateMatrix(bad,{root}));}
});
