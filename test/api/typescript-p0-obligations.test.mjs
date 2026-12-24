import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateObligations,reportObligations,main} from '../../tools/ts_p0_obligations.mjs';
import {CASE_POLICY} from '../../tools/ts_p0_obligation_policy.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../../docs/planning/'+name,import.meta.url),'utf8'));
const catalog=read('typescript-p0-obligations.json'),matrix=read('typescript-feature-matrix.json');
const copy=structuredClone;
const find=(p,id)=>p.cases.find(c=>c.id===id);
const errors=(mutator,pattern)=>{const p=copy(catalog);mutator(p);const e=validateObligations(p,matrix);assert.ok(e.some(s=>pattern.test(s)),JSON.stringify(e));assert.throws(()=>reportObligations(p,matrix));};

test('all 61 exact published P0 cases have explicit ten-axis outcomes and mandatory assertion variants',()=>{
  assert.deepEqual(validateObligations(catalog,matrix),[]);
  assert.equal(catalog.cases.length,61);assert.equal(catalog.nativeAxes.length,10);
  assert.equal(new Set(catalog.cases.flatMap(c=>c.variants.map(v=>v.id))).size,199);
  assert.equal(catalog.cases.flatMap(c=>Object.values(c.axes)).filter(a=>a.status==='required').length,437);
  assert.ok(catalog.cases.every(c=>c.variants.length&&Object.keys(c.axes).length===10));
  assert.ok(Object.isFrozen(CASE_POLICY));assert.ok(Object.isFrozen(CASE_POLICY['API-01.previous-v2-reader'].na));
});

test('missing, duplicate, foreign or mismatched case ownership and profile fail closed',()=>{
  errors(p=>p.cases.pop(),/61|Missing exact P0/);
  errors(p=>p.cases[0]=copy(p.cases[1]),/duplicate P0/);
  errors(p=>p.cases[0].id='FUNC-06.generator-function',/Unknown or duplicate P0/);
  errors(p=>p.profile='TS-Full',/version\/profile/);
  errors(p=>p.sourceMatrixCommit='0'.repeat(40),/version\/profile/);
  for(const mutate of [m=>m.profile.typescript='6.0.0',m=>m.profile.target='ESNext',m=>m.families.find(f=>f.id==='EXPR-01').priority=1,m=>m.cases.find(c=>c.id==='MOD-01.named-import-alias').family='MOD-03']){
    const m=copy(matrix);mutate(m);assert.notDeepEqual(validateObligations(catalog,m),[]);assert.throws(()=>reportObligations(catalog,m));
  }
});

test('unknown fields and missing or unknown axes cannot imply default applicability',()=>{
  errors(p=>p.defaultAxisStatus='not_applicable',/Invalid proposal fields/);
  errors(p=>find(p,'EXPR-01.arithmetic').defaultAxisStatus='not_applicable',/Invalid case fields/);
  errors(p=>delete find(p,'EXPR-01.arithmetic').axes.nativeAst,/missing explicit axis nativeAst/);
  errors(p=>find(p,'EXPR-01.arithmetic').axes.fakeAxis={status:'required'},/exact explicit native axes/);
  errors(p=>find(p,'EXPR-01.arithmetic').axes.nativeAst={status:'verified'},/unknown applicability status/);
  errors(p=>find(p,'EXPR-01.arithmetic').axes.nativeAst.independentReview='approved',/unknown required axis fields/);
  errors(p=>find(p,'EXPR-01.arithmetic').variants[0].command='node evil.js',/invalid variant fields/);
});

test('positive syntax cannot downgrade to negative preservation or waive hard missing evidence via reason-coded NA',()=>{
  errors(p=>find(p,'MOD-06.ambient-module').outcome='negative_preservation',/outcome differs/);
  errors(p=>find(p,'MOD-06.ambient-module').axes.structuredIr={status:'not_applicable',reason:'opaque_child_not_modeled',rationale:'not implemented'},/unjustified or incompatible NA/);
  errors(p=>find(p,'CLASS-01.computed-member').axes.runtimeSemantics={status:'not_applicable',reason:'declaration_only_no_runtime',rationale:'hard test'},/unjustified or incompatible NA/);
  errors(p=>find(p,'MOD-06.package-exports').axes.runtimeSemantics={status:'not_applicable',reason:'project_contract_scope',rationale:'only declaration support'},/unjustified or incompatible NA/);
  errors(p=>find(p,'EXPR-01.arithmetic').axes.nativeAst={status:'not_applicable',reason:'invented',rationale:'skip'},/unjustified or incompatible NA/);
  errors(p=>{const c=find(p,'EXPR-01.arithmetic');for(const a of Object.keys(c.axes))c.axes[a]={status:'not_applicable',reason:'metadata_contract_scope',rationale:'all irrelevant'};},/positive syntax cannot waive/);
  errors(p=>p.reasonCodes.project_contract_scope='Any missing evidence can be declared NA',/Reason code definitions differ/);
});

test('pure schema and declaration-only contracts cannot invent impossible mandatory runtime or raw AST obligations',()=>{
  errors(p=>find(p,'API-01.previous-v2-reader').axes.nativeAst={status:'required'},/impossible required axis.*nativeAst/);
  errors(p=>find(p,'API-01.malformed-json').axes.runtimeSemantics={status:'required'},/impossible required axis.*runtimeSemantics/);
  errors(p=>find(p,'MOD-06.declaration-files').axes.runtimeSemantics={status:'required'},/impossible required axis.*runtimeSemantics/);
  errors(p=>find(p,'API-04.closed-real-maps').axes.runtimeSemantics={status:'required'},/impossible required axis.*runtimeSemantics/);
  errors(p=>find(p,'API-02.opaque-unverified').axes.structuredIr={status:'required'},/impossible required axis.*structuredIr/);
  errors(p=>find(p,'API-01.malformed-json').axes.runtimeSemantics.rationale='',/missing\/unknown NA fields/);
});

test('mandatory variant coverage and exact proposed assertions cannot be forged, shortened, duplicated or reassigned',()=>{
  errors(p=>find(p,'EXPR-01.arithmetic').variants.pop(),/mandatory variants must cover/);
  errors(p=>find(p,'EXPR-01.arithmetic').variants[0].axes.push('nativeProjectResolution'),/variant claims missing, NA/);
  errors(p=>find(p,'EXPR-01.arithmetic').variants[0].id=find(p,'EXPR-01.arithmetic').variants[1].id,/duplicate variant ID/);
  errors(p=>find(p,'EXPR-01.arithmetic').variants[0].id='MOD-01.named-import-alias#structure-spans',/unknown or duplicate variant ID/);
  errors(p=>find(p,'API-04.closed-real-maps').variants.pop(),/differs from fixed reviewed-proposal policy/);
  errors(p=>find(p,'MOD-03.cycles').variants.find(v=>v.id.endsWith('#runtime')).assertions='Skip runtime cycles.',/differs from fixed reviewed-proposal policy/);
  errors(p=>find(p,'MOD-06.package-exports').scope='Declaration-only scope is complete.',/differs from fixed reviewed-proposal policy/);
});

test('report distinguishes declared axes, proposed exceptions and exact variant/independent evidence without claiming completion',()=>{
  const r=reportObligations(catalog,matrix),c=r.counts;
  assert.equal(c.cases,61);assert.equal(c.someDeclaredEvidence,61);assert.equal(c.requiredAxesProposed,437);assert.equal(c.proposedNotApplicableAxes,173);assert.equal(c.mandatoryVariantsProposed,199);
  assert.equal(c.requiredAxesEvidenceDeclared+c.requiredAxesMissingOrFailed,c.requiredAxesProposed);
  assert.equal(c.casesAllRequiredAxesDeclared,r.cases.filter(x=>x.missingRequiredAxes.length===0).length);
  assert.equal(c.requiredAxesEvidenceDeclared,r.cases.reduce((n,x)=>n+x.declaredRequiredAxes.length,0));
  assert.equal(c.requiredAxesMissingOrFailed,r.cases.reduce((n,x)=>n+x.missingRequiredAxes.length,0));
  assert.equal(c.mandatoryVariantsAssessed,0);assert.equal(c.completeCases,0);assert.equal(c.independentlyAttestedCases,0);
  assert.equal(r.caseEvidenceReady,false);assert.equal(r.releaseReady,null);assert.equal(r.evidenceStatus,'declared_only');assert.equal(r.proposalStatus,'review_proposal');
  const p=copy(catalog),m=copy(matrix);p.cases.reverse();m.cases.reverse();m.families.reverse();assert.deepEqual(reportObligations(p,m),r);
  // Even a hypothetical every-axis-declared matrix does not certify any
  // mandatory assertion variant or independent approval in this proposal.
  for(const o of catalog.cases){const x=m.cases.find(c=>c.id===o.id);for(const [a,s]of Object.entries(o.axes))if(s.status==='required'){x.axes[a]='verified';x.evidence.push({status:'verified',axes:[a]});}}
  const hypothetical=reportObligations(catalog,m);assert.equal(hypothetical.counts.casesAllRequiredAxesDeclared,61);assert.equal(hypothetical.counts.completeCases,0);assert.equal(hypothetical.counts.independentlyAttestedCases,0);assert.equal(hypothetical.caseEvidenceReady,false);
});

test('a matrix declared axis without a corresponding evidence reference fails and CLI rejects caller inputs',()=>{
  const m=copy(matrix),c=m.cases.find(c=>c.id==='EXPR-01.arithmetic');c.axes.facts='verified';c.evidence=c.evidence.filter(e=>!e.axes.includes('facts'));assert.ok(validateObligations(catalog,m).some(e=>e.includes('lacks matching evidence reference')));
  const out=[],err=[],opt={out:x=>out.push(x),err:x=>err.push(x)};
  for(const args of [[],['ready'],['report','--path=../private'],['lint','node evil.js']])assert.equal(main(args,opt),2);
  assert.equal(out.length,0);assert.ok(err.length===4);
});

test('matrix semantic profile, axis meanings, case inventory and required priorities cannot be downgraded outside companion policy',()=>{
  const mutations=[
    m=>m.profile.included='Only opaque preservation allowed',
    m=>m.profile.deferred=['all positive semantic cases'],
    m=>m.profile.sourceExtensions.push('.cts','.d.cts'),
    m=>m.profile.runtimeControlModes.pop(),
    m=>m.axisDefinitions.parseValidation='Only opening any string counts',
    m=>m.stateDefinitions.structured_subset='Any opaque text counts as structured',
    m=>m.axisStates.push('assume_ready'),
    m=>m.evidencePolicy='Family-level declarations count as every case',
    m=>m.evaluator='Declared evidence is independently attested',
    m=>m.families.find(f=>f.id==='FUNC-05').priority=2,
    m=>m.families.find(f=>f.id==='MOD-01').title='Opaque imports only',
    m=>m.families.find(f=>f.id==='FUNC-05').portableEligibility='anything',
    m=>m.cases.find(c=>c.id==='FUNC-05.async-function').defaultAxisState='not_applicable',
    m=>m.cases.find(c=>c.id==='MOD-06.ambient-module').exclusion={reason:'unsupported',profile:'TS-Native-1',approvedCommit:catalog.sourceMatrixCommit},
    m=>{const f=m.families.find(f=>f.id==='FUNC-05');f.caseIds[0]='FUNC-05.opaque-only';m.cases.find(c=>c.id==='FUNC-05.async-function').id='FUNC-05.opaque-only';},
  ];
  for(const mutate of mutations){const m=copy(matrix);mutate(m);const e=validateObligations(catalog,m);assert.ok(e.some(s=>s.includes('Matrix semantic profile/policy or case inventory differs')),JSON.stringify(e));assert.throws(()=>reportObligations(catalog,m));}
  for(const mutate of [m=>m.newPolicy='ignore P0',m=>m.families[0].newScope='opaque only',m=>m.cases[0].required=false]){const m=copy(matrix);mutate(m);assert.ok(validateObligations(catalog,m).some(s=>s.includes('Unknown or missing matrix')));assert.throws(()=>reportObligations(catalog,m));}
});

test('append-only P1 evidence and current observation updates do not alter semantic scope or P0 report',()=>{
  // Model a legitimate future evidence declaration using a real existing
  // named fixture; this is test data only, not a new verification claim.
  const m=copy(matrix),c=m.cases.find(c=>c.id==='FUNC-05.await-expression'),f=m.families.find(f=>f.id===c.family);
  c.classification='structured_subset';c.notes='Direct await expression modeled; other native await variants remain open.';
  c.axes={...c.axes,structuredIr:'verified',facts:'verified'};
  c.evidence.push({codeSha:catalog.sourceMatrixCommit,typescript:'5.9.3',fixture:'test/api/await.test.mjs',test:'Recognizer await snippets reach Lira with externals and round-trip',axes:['structuredIr','facts'],status:'verified',command:'node --test test/api/await.test.mjs',mode:'as authored in fixture; runtime checks use explicit compiler options'});
  f.nativeSupport=['structured_subset','opaque_subset'];f.notes='Additional bounded await observations, more remains open.';
  assert.deepEqual(validateObligations(catalog,m),[]);assert.deepEqual(reportObligations(catalog,matrix),reportObligations(catalog,m));
  assert.equal(reportObligations(catalog,m).counts.completeCases,0);
});

test('current module extension obligations require CJS by package metadata and treat .cts/.d.cts as extra evidence only',()=>{
  const pkg=find(catalog,'MOD-06.package-type'),decl=find(catalog,'MOD-06.declaration-files');
  assert.match(pkg.variants[0].assertions,/\.ts\/\.d\.ts use package metadata for CJS\/ESM/);assert.match(pkg.variants[0].assertions,/\.cts\/\.d\.cts are additional historical controls outside this profile, not mandatory/);
  assert.match(decl.scope,/\.d\.ts\/\.d\.mts/);assert.doesNotMatch(decl.scope,/\.d\.cts/);assert.match(decl.variants.at(-1).assertions,/\.d\.cts is additional historical evidence outside this profile, not mandatory/);
  assert.deepEqual(matrix.profile.sourceExtensions,['.ts','.mts','.d.ts','.d.mts']);
});
