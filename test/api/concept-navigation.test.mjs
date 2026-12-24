import test from 'node:test';
import assert from 'node:assert/strict';
import {readVariantRegistry} from '../../tools/ts_variant_evidence.mjs';
import {manifest} from '../../tools/ts_feature_receipts.mjs';
import {inspectTestSource,buildConceptNavigation,main} from '../../tools/ts_concept_navigation.mjs';

test('navigation maps all concepts and known test declarations to actual discovered paths without assessments',()=>{
  const input=readVariantRegistry(),r=buildConceptNavigation(input);
  assert.equal(r.concepts.length,47);assert.equal(r.counts.cases,298);assert.equal(r.counts.p0Variants,199);assert.equal(r.counts.conceptVariants,44);
  assert.equal(r.counts.matrixDeclarations,input.matrix.cases.flatMap(c=>c.evidence).length);assert.equal(r.counts.legacySelectors,manifest.length);assert.equal(r.counts.registryMappings,input.registry.mappings.length);assert.equal(r.counts.pilotDeclarations,3);
  assert.equal(r.counts.discoveredFiles,r.files.length);
  assert.equal(r.counts.discoveredFiles,r.counts.npmTestFiles+r.counts.separatePackageFiles+r.counts.unselectedFiles);
  const rows=[...new Map(r.concepts.flatMap(c=>c.declaredTests).map(t=>[t.id,t])).values()];
  assert.equal(rows.length,r.counts.matrixDeclarations+r.counts.legacySelectors+r.counts.registryMappings+r.counts.pilotDeclarations);
  const paths=new Map(r.files.map(f=>[f.path,f]));
  for(const row of rows){assert.equal(row.assessment,'unassessed');assert.ok(paths.has(row.path));assert.ok(row.literalCandidates.some(t=>t.name===row.test));}
  assert.equal(paths.get('test/api/authored-oracle-proof.test.mjs').selectedBy,'npm-test:test:api');
  assert.equal(paths.get('test/api/concept-navigation.test.mjs').selectedBy,'npm-test:test:api');
  assert.equal(paths.get('test/package.test.mjs').selectedBy,'separate:test:package');
  assert.equal(paths.get('test/historical/typescript-previous-reader.test.mjs').selectedBy,null);
  assert.ok(rows.some(t=>t.kind==='legacy-fixed-selector'&&t.path==='test/historical/typescript-previous-reader.test.mjs'));
  assert.ok(rows.some(t=>t.literalCandidates.some(c=>c.registration==='conditional')));
  assert.ok(r.files.some(f=>f.dynamicSites>0));
  assert.equal(r.caseEvidenceReady,false);assert.equal(r.releaseReady,null);assert.equal(r.independentlyAttested,0);
});
test('test discovery is static literal navigation, not execution or inferred dynamic names',()=>{
  const s=[
    "import {it as spec,test} from 'node:test';",
    "import {fake} from './not-node-test.mjs';",
    "throw Error('must never execute this source');",
    "// test('comment only',()=>{});",
    "spec('first',()=>{});",
    "if(flag)test('conditional',()=>{});",
    "for(const x of ['x'])test(`dynamic ${x}`,()=>{});",
    "fake('not a test',()=>{});",
    "test('outer',()=>{test('nested',()=>{});});"
  ].join('\n');
  const r=inspectTestSource(s);assert.deepEqual(r.literalTests.map(t=>[t.name,t.registration]),[['first','top-level'],['conditional','conditional'],['outer','top-level']]);assert.equal(r.dynamicSites,1);
});
test('navigation rejects unsafe declaration path or mode and resolves only an existing concept ID',()=>{
  const input=readVariantRegistry(),bad=structuredClone(input);
  bad.matrix.cases.find(c=>c.evidence.length).evidence[0].fixture='../../outside.test.mjs';
  assert.throws(()=>buildConceptNavigation(bad),/not a discovered test/);
  const out=[],errs=[],run=args=>main(args,{out:x=>out.push(JSON.parse(x)),err:x=>errs.push(x)});
  assert.equal(run(['run','test/api/authored-oracle-proof.test.mjs']),1);assert.equal(run(['concept','../../outside']),1);assert.equal(out.length,0);
  assert.equal(run(['concept','CALLABLE.parameter-forms']),0);assert.equal(out.length,1);const [r]=out;
  assert.equal(r.concepts.length,1);assert.equal(r.concepts[0].id,'CALLABLE.parameter-forms');
  assert.ok(r.concepts[0].declaredTests.some(t=>t.kind==='authored-pilot-declaration'));
  assert.equal(r.caseEvidenceReady,false);assert.equal(r.releaseReady,null);
});
