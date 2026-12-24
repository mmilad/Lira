import test from 'node:test';
import assert from 'node:assert/strict';
import {readVariantRegistry,validateVariantRegistry,reportVariantRegistry,checkedVariantRun,main} from '../../tools/ts_variant_evidence.mjs';
import {manifest} from '../../tools/ts_feature_receipts.mjs';
const input=readVariantRegistry();
const mutate=fn=>{const x=structuredClone(input);fn(x);assert.ok(validateVariantRegistry(x).length);};

test('atomic registry declares exactly six scoped proofs but all 243 required variants remain unassessed',()=>{
  assert.deepEqual(validateVariantRegistry(input),[]);const report=reportVariantRegistry(input);
  assert.deepEqual([report.p0.length,report.concepts.length,report.mappedAssertions],[199,44,6]);
  assert.ok([...report.p0,...report.concepts].every(v=>v.assessment==='unassessed'));
  assert.equal(report.p0.find(v=>v.id==='MOD-03.cycles#runtime').declaredProofIds.length,2);
  assert.equal(report.caseEvidenceReady,false);assert.equal(report.releaseReady,null);assert.equal(report.independentReview,null);
  assert.equal(manifest.length,49);assert.equal(input.registry.mappings.filter(m=>m.oldReceiptCaseId!==null).length,1);
});
test('registry rejects unknown, dropped, duplicate, widened or forged assertion and pin data',()=>{
  const mutations=[
    r=>r.mappings.pop(),r=>r.mappings.push(r.mappings[0]),r=>r.mappings[0].id='unknown',r=>r.mappings[0].variantId='MOD-03.cycles#unknown',
    r=>r.mappings[0].axis='nativeAst',r=>r.mappings[0].oracleDigest='0'.repeat(64),r=>r.mappings[0].assertion='all cycles',r=>r.mappings[0].limitations='',
    r=>r.mappings[0].control='refusal',r=>r.mappings[0].test='unknown',r=>r.mappings[0].fixture.path='../decoy.test.mjs',r=>r.mappings[0].fixture.blob='0'.repeat(40),
    r=>r.baselineCommit='0'.repeat(40),r=>r.mappings[0].helperPins.pop(),r=>r.sharedPins.find(p=>p.path==='package-lock.json').blob='0'.repeat(40),
    r=>r.mappings[0].mode.target='ES5',r=>r.mappings[0].cache='frozen-six',r=>r.mappings[0].outputDigest='0'.repeat(64),r=>r.mappings[2].oldReceiptCaseId='API-03.host-isolation',
    r=>r.threshold='complete',r=>r.profile='other',r=>r.independentReview={verified:true},r=>r.mappings[0].assessment='complete',r=>r.mappings[0].skip=true,
  ];for(const fn of mutations)mutate(x=>fn(x.registry));
});
test('companion mandatory scope, NA and profile drift reject while ordinary matrix evidence-only growth is accepted',()=>{
  mutate(x=>x.p0.cases[0].variants[0].assertions='anything');
  mutate(x=>x.p0.cases.find(c=>c.id==='MOD-03.cycles').axes.runtimeSemantics={status:'not_applicable',reason:'negative_no_runtime_target',rationale:'waived'});
  mutate(x=>x.profile.variants[0].oracle='anything');mutate(x=>x.profile.variants.pop());mutate(x=>x.concepts.policy.untrusted=true);mutate(x=>x.matrix.profile.target='ES2015');
  const x=structuredClone(input);const c=x.matrix.cases.find(c=>c.evidence.length);c.notes+=' Additional observational evidence notes only.';
  assert.deepEqual(validateVariantRegistry(x),[]);assert.deepEqual(reportVariantRegistry(x),reportVariantRegistry(input));
});
test('selector rejects arbitrary or duplicate IDs and invalid candidate SHA before any test execution',()=>{
  const run=args=>main(args,{out:()=>assert.fail('unexpected output'),err:()=>{}});
  assert.equal(run(['run','HEAD','cycle-live']),1);assert.equal(run(['run',input.registry.baselineCommit,'../../file']),1);assert.equal(run(['run',input.registry.baselineCommit,'cycle-live','cycle-live']),1);
});
test('literal named TAP is not evidence when skipped, missing, failed, tampered, or just a different digest',()=>{
  const m=input.registry.mappings[0],n=m.test;
  const stdout=`TAP version 13\n# Subtest: ${n}\nok 1 - ${n}\n  ---\n  duration_ms: 1\n  type: 'test'\n  ...\n1..1\n# tests 1\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 2\n`;
  const r={status:0,stdout,stderr:''};
  // Pin covers every non-duration output byte; a plausible handcrafted TAP
  // does not acquire a valid historical execution or external attestation.
  for(const changed of [{...r,status:1},{...r,stdout:stdout.replace('ok 1 - ','not ok 1 - ')},{...r,stdout:stdout.replace('# skipped 0','# skipped 1')},{...r,stdout:stdout.replace('# tests 1','# tests 0')},{...r,stdout:stdout.replace('1..1','1..0')},{...r,stdout:stdout.replace(n,'wrong')},{...r,stderr:'warning'},{...r,stdout:stdout+'# extra\n'}])assert.throws(()=>checkedVariantRun(changed,m));
});
