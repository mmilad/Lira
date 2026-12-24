import test from 'node:test';
import assert from 'node:assert/strict';
import { readInventory, validateInventory, reportInventory, main } from '../../tools/language-feature-inventory.mjs';
const fresh=()=>structuredClone(readInventory());
const rejects=(mutate,match)=>{const copy=fresh();mutate(copy);assert.match(validateInventory(copy).join('\n'),match);assert.throws(()=>reportInventory(copy));};

test('all existing TS families and cases map exactly once; refined variants are catalog only',()=>{
  const x=fresh();assert.deepEqual(validateInventory(x),[]);const r=reportInventory(x);
  assert.deepEqual([r.families,r.cases,r.concepts,r.refinedFamilies,r.requiredVariants,r.notApplicableForms],[47,298,47,7,43,3]);
  assert.equal(r.positiveVariants+r.negativeVariants,43);assert.ok(r.positiveVariants>0&&r.negativeVariants>0);
  assert.deepEqual([r.variantsAssessed,r.variantsAttested,r.caseEvidenceReady,r.releaseReady,r.readiness],[0,0,false,null,'not_evaluated']);
  const callable=x.profile.variants.filter(v=>v.dimension==='callable'),trivia=x.profile.variants.filter(v=>v.dimension==='trivia');
  assert.ok(callable.some(v=>v.id.includes('named-expression-self')&&v.traits.name==='self-local'&&v.nativeKinds.includes('FunctionExpression')));
  assert.ok(callable.some(v=>v.traits.receiver==='lexical'&&v.nativeKinds.includes('ArrowFunction')));
  assert.ok(callable.some(v=>v.traits.execution==='async-generator'));
  assert.ok(trivia.some(v=>v.traits.form==='line')&&trivia.some(v=>v.traits.form==='block')&&trivia.some(v=>v.nativeKinds.includes('JSDocComment')));
  assert.ok(trivia.some(v=>v.kind==='negative'&&v.nativeKinds.includes('RegularExpressionLiteral')));
  assert.equal(x.concepts.ownership.sharedFixtures,'test/lira_scripts/shared');
});
test('new source evidence rows and runtime coverage classifications do not alter concept identity or inherit credit',()=>{
  const x=fresh(),c=x.matrix.cases[0];c.evidence.push({codeSha:'new execution row',axes:['nativeAst']});c.axes.nativeAst='verified';c.classification='structured_subset';x.matrix.profile.codeEvidenceCommit='next evidence commit';
  assert.deepEqual(validateInventory(x),[]);assert.deepEqual(reportInventory(x),reportInventory(fresh()));
});
test('source inventory and concept mapping fail closed for drift, duplicates, orphaned cases or scope changes',()=>{
  rejects(x=>{x.matrix.families[0].priority=3},/inventory or scope changed/);
  rejects(x=>{x.matrix.profile.sourceExtensions.push('.tsx')},/inventory or scope changed/);
  rejects(x=>{x.matrix.axisDefinitions.nativeAst='weak comparison'},/inventory or scope changed/);
  rejects(x=>{x.profile.families[0].cases.pop()},/contract changed|case mapping incomplete/);
  rejects(x=>{x.profile.families[0].cases[0]=x.profile.families[1].cases[0]},/contract changed|case mapping incomplete/);
  rejects(x=>{x.profile.families[0].concept='missing'},/contract changed|concept mapping/);
  rejects(x=>{x.concepts.concepts[0].currentOwners=['../AGENTS.md']},/missing\/unsafe current owners/);
  rejects(x=>{x.concepts.ownership.sharedFixtures='tools/shared'},/missing shared fixture/);
});
test('mandatory interactions cannot silently disappear, become waived, gain forged evidence or unknown forms',()=>{
  rejects(x=>{x.profile.variants.splice(0,1)},/contract changed|required variants/);
  rejects(x=>{x.profile.variants[0].traits.form='invented'},/contract changed|unknown variant traits/);
  rejects(x=>{x.profile.variants[0].nativeKinds=[]},/contract changed|invalid parser-kind/);
  rejects(x=>{x.profile.variants[0].obligation='optional'},/contract changed|invalid required variant/);
  rejects(x=>{x.profile.variants[0].applicability='not_applicable'},/invalid required variant state/);
  rejects(x=>{x.profile.variants[0].support='structured'},/invalid required variant state/);
  rejects(x=>{x.profile.variants[0].evidence='attested'},/invalid required variant state/);
  rejects(x=>{x.profile.variants[0].releaseReady=true},/variant cannot certify evidence/);
  rejects(x=>{x.profile.exclusions[0].reason=''},/contract changed|invalid not-applicable/);
  rejects(x=>{x.profile.exclusions[0].axes=['runtimeSemantics']},/invalid not-applicable/);
  rejects(x=>{x.profile.releaseReady=true},/unknown companion field/);
  rejects(x=>{x.profile.variants[0]=null},/invalid companion/);
});
test('companion CLI lint/report deterministic; no ready command exists',()=>{
  const out=[],err=[],io={out:x=>out.push(x),err:x=>err.push(x)};
  assert.equal(main(['lint'],io),0);assert.match(out[0],/47 families \/ 298 cases/);
  assert.equal(main(['report'],io),0);assert.equal(main(['report'],io),0);assert.equal(out[1],out[2]);
  assert.equal(main(['ready'],io),2);assert.match(err[0],/Usage:/);
});