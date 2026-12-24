import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { manifest, selectMapping, assertFixture, parseRun, receipt, main } from '../../tools/ts_feature_receipts.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const m=manifest[0];
const current=()=>spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim();
const tap=(name=m.test)=>`TAP version 13\n# Subtest: ${name}\nok 1 - ${name}\n  ---\n  duration_ms: 123\n  ...\n1..1\n# tests 1\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 222\n`;
const result=(stdout=tap(),extra={})=>({status:0,stdout,stderr:'',...extra});

test('manifest matches real canonical cases and is immutable, only exact reviewed mappings selectable',()=>{
  const catalog=JSON.parse(readFileSync(new URL('../../docs/planning/typescript-feature-matrix.json',import.meta.url),'utf8'));
  assert.equal(new Set(manifest.map(x=>x.caseId)).size,manifest.length);
  for(const entry of manifest){assert.ok(catalog.cases.some(c=>c.id===entry.caseId));assert.ok(entry.axes.every(a=>Object.hasOwn(catalog.axisDefinitions,a)));assert.equal(selectMapping(entry.caseId),entry);assert.ok(Object.isFrozen(entry.compiler));}
  assert.throws(()=>selectMapping('../package.json'),/allowlist/);
  assert.throws(()=>assertFixture(root,current(),{...m,fixture:'package.json'}),/allowlisted object/);
  assert.throws(()=>assertFixture(root,current(),{...m,test:'arbitrary'}),/allowlisted object/);
  assert.throws(()=>assertFixture(root,current(),{...m,compiler:{...m.compiler,target:'ES5'}}),/allowlisted object/);
});
test('actual historical fixture blob is checked; unrelated commit or modified blob refused',()=>{
  const head=current();
  for(const entry of manifest) assert.doesNotThrow(()=>assertFixture(root,head,entry),entry.caseId);
  assert.throws(()=>assertFixture(root,'0'.repeat(40),m),/Git read failed/);
  // Temporary local repo with the same path but a different blob; no remote.
  const dir=mkdtempSync(join(tmpdir(),'lira-receipt-test-'));
  try {
    mkdirSync(join(dir,'test/api'),{recursive:true});writeFileSync(join(dir,m.fixture),'// stale test\n');
    const git=(...args)=>{const r=spawnSync('git',args,{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
    git('init','-q');git('add','test/api/native-imports.test.mjs');git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','stale');
    assert.throws(()=>assertFixture(dir,git('rev-parse','HEAD'),m),/Stale fixture blob/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
test('strict TAP parser refuses zero matched, wrong test, skipped, failed or duplicate results',()=>{
  const good=parseRun(result(),m.test);assert.equal(good.counts.pass,1);
  assert.equal(parseRun(result(tap().replace('123','999')),m.test).outputDigest,good.outputDigest);
  assert.throws(()=>parseRun(result(tap('test/api/native-imports.test.mjs')),m.test),/matching/);
  assert.throws(()=>parseRun(result(tap().replace('# tests 1','# tests 0')),m.test),/counts/);
  assert.throws(()=>parseRun(result(tap().replace('# skipped 0','# skipped 1')),m.test),/counts/);
  assert.throws(()=>parseRun(result(tap().replace('ok 1 -','not ok 1 -')),m.test),/matching/);
  assert.throws(()=>parseRun(result(tap()+'# pass 1\n'),m.test),/ambiguous/);
  assert.throws(()=>parseRun(result(tap(),{status:1}),m.test),/process failed/);
  assert.throws(()=>parseRun(result(tap(),{stderr:'unexpected'}),m.test),/stderr/);
});
test('wrong expected SHA or unknown case refuses before test execution; CLI never accepts commands',()=>{
  assert.throws(()=>receipt('0'.repeat(40),m.caseId,{root}),/HEAD does not match/);
  assert.throws(()=>receipt(current(),'node --test evil.mjs',{root}),/allowlist/);
  const errors=[];const out=[];assert.equal(main(['run',current(),m.caseId,'--mode=evil'],{root,out:x=>out.push(x),err:x=>errors.push(x)}),2);assert.equal(out.length,0);
});
