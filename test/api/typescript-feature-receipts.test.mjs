import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync, mkdirSync, rmSync, realpathSync, symlinkSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { manifest, manifest11, manifest12, manifest13, manifest14, manifest15, manifest16, manifest17, MANIFEST_VERSION, selectMapping, selectBatch, assertFixture, assertCacheAncillary, assertHistoryAncillary, parseRun, receipt, receiptBatch, main } from '../../tools/ts_feature_receipts.mjs';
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
  assert.throws(()=>assertFixture(root,'0'.repeat(40),m),/not an ancestor/);
  // Temporary local repo with the same path but a different blob; no remote.
  const dir=mkdtempSync(join(tmpdir(),'lira-receipt-test-'));
  try {
    // The renewed native-import fixture now requires its actual ancestor.
    // Keep an unchanged fixed fixture without that ancestor for the isolated
    // byte-mismatch control; both independent rejection paths still run.
    const stale=selectMapping('MOD-03.namespace-reexport');
    mkdirSync(join(dir,'test/api'),{recursive:true});writeFileSync(join(dir,m.fixture),'// stale test\n');writeFileSync(join(dir,stale.fixture),'// stale test\n');
    const git=(...args)=>{const r=spawnSync('git',args,{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
    git('init','-q');git('add',m.fixture,stale.fixture);git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','stale');
    assert.throws(()=>assertFixture(dir,git('rev-parse','HEAD'),m),/not an ancestor/);
    assert.throws(()=>assertFixture(dir,git('rev-parse','HEAD'),stale),/Stale fixture blob/);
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

test('bounded deterministic batches reject duplicate, empty, nonliteral and unknown selectors before execution',()=>{
  const a=manifest[0], b=manifest.at(-1), order=selectBatch([b.caseId,a.caseId]);
  assert.deepEqual(order,[a,b]);assert.ok(Object.isFrozen(order));
  for(const ids of [[],[a.caseId,a.caseId],[a.caseId,'test/api/core.test.mjs'],[a.caseId,'--env=NODE_OPTIONS=--require=evil'],[a],Array(manifest.length+1).fill(a.caseId)])assert.throws(()=>selectBatch(ids));
  const errors=[],out=[],run=args=>main(args,{root,out:x=>out.push(x),err:x=>errors.push(x)});
  assert.equal(run(['run-batch',current(),a.caseId,'unknown']),1);
  assert.match(errors.at(-1),/allowlist/);assert.equal(out.length,0);
  assert.equal(run(['run-batch',current(),a.caseId,a.caseId]),1);
  assert.match(errors.at(-1),/Duplicate/);assert.equal(out.length,0);
  assert.equal(run(['run-batch','0'.repeat(40),a.caseId,b.caseId]),1);
  assert.match(errors.at(-1),/HEAD does not match/);assert.equal(out.length,0);
  assert.equal(run(['run-batch',current()]),2);assert.equal(out.length,0);
});
test('P0 receipt evidence is bound to an exact ancestral fixture and leaves earlier mappings intact',()=>{
  const p0=manifest16.filter(x=>x.evidenceCommit==='1600392e170ba7e01ddbbc424d26e41aaecfe227');
  assert.equal(p0.length,9);const repin=selectMapping('API-04.graph-native-separate');
  assert.equal(repin.evidenceCommit,'8a972aaf8b37e17874fd48e4d7f8f5f2fabf5a62');assert.equal(repin.fixtureBlob,'799f7c0d7acb71ab851ac04ca385f1ab18b9f902');
  const previous=spawnSync('git',['rev-parse','5dbd27499d7cb4ae83aa12435bc17261672f872a:'+repin.fixture],{cwd:root,encoding:'utf8'});assert.equal(previous.status,0);assert.equal(previous.stdout.trim(),'ed366791f0d64d1995405fbd67ba5785ce183df0');
  const listing=[];assert.equal(main(['list'],{root,out:x=>listing.push(x),err:()=>{}}),0);assert.equal(JSON.parse(listing[0]).manifestVersion,18);
  assert.doesNotThrow(()=>assertFixture(root,current(),repin));const old=spawnSync('git',['rev-parse','1600392e170ba7e01ddbbc424d26e41aaecfe227:'+repin.fixture],{cwd:root,encoding:'utf8'});assert.equal(old.status,0);assert.equal(old.stdout.trim(),'e576dccd11435f3e5a3986d9d4f2ae1fba73bc3c');
  assert.equal(manifest16.slice(12,24).filter(x=>x===repin||p0.includes(x)||["FUNC-01.function","CLASS-01.accessor"].includes(x.caseId)&&x.evidenceCommit==='b772acc2fed0a160d4b9cdefa96e8d42e9782675').length,12);assert.ok(manifest.length>=24);
  assert.deepEqual(manifest.slice(0,12).map(x=>x.caseId),['API-03.exact-native-declaration','API-03.nodenext-extensionless','API-03.namespace-module','API-03.host-isolation','MOD-03.named-reexport','MOD-03.namespace-reexport','MOD-03.star-reexport','FUNC-02.parameter-property','STMT-02.c-style-for','STMT-02.per-iteration-let','TYPE-06.keyof','TYPE-06.indexed-access']);
  const pinned=spawnSync('git',['rev-parse',p0[0].evidenceCommit+'^'],{cwd:root,encoding:'utf8'});
  assert.equal(pinned.status,0,pinned.stderr);
  assert.throws(()=>assertFixture(root,pinned.stdout.trim(),p0[0]),/not an ancestor/);
  for(const entry of p0)assert.doesNotThrow(()=>assertFixture(root,current(),selectMapping(entry.caseId)),entry.caseId);
  assert.throws(()=>assertFixture(root,current(),{...p0[0],evidenceCommit:current()}),/allowlisted object/);
  const head=current(), oldEnv=process.env.GIT_DIR;
  try {process.env.GIT_DIR=join(root,'does-not-exist');assert.doesNotThrow(()=>assertFixture(root,head,p0[0]));}
  finally {if(oldEnv===undefined)delete process.env.GIT_DIR;else process.env.GIT_DIR=oldEnv;}
});
test('a stale later fixture prevents all execution, not just partial batch output',()=>{
  const first=selectMapping('MOD-03.namespace-reexport'), second=selectMapping('MOD-03.star-reexport');
  const dir=mkdtempSync(join(tmpdir(),'lira-receipt-batch-test-'));
  try {
    const git=(...args)=>{const r=spawnSync('git',args,{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
    const exact=spawnSync('git',['show',current()+':'+first.fixture],{cwd:root});assert.equal(exact.status,0);
    mkdirSync(join(dir,'test/api'),{recursive:true});writeFileSync(join(dir,first.fixture),exact.stdout);writeFileSync(join(dir,second.fixture),'// stale later fixture\n');
    // The pinned first test cannot run here: its imports and dependencies are
    // intentionally absent. Version metadata is enough for preflight only.
    mkdirSync(join(dir,'node_modules/typescript'),{recursive:true});writeFileSync(join(dir,'node_modules/typescript/package.json'),'{"version":"5.9.3"}');
    writeFileSync(join(dir,'.gitignore'),'node_modules/\n');git('init','-q');git('config','core.autocrlf','false');git('add','.');git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','preflight');
    const head=git('rev-parse','HEAD');assert.doesNotThrow(()=>assertFixture(dir,head,first));
    assert.throws(()=>receiptBatch(head,[first.caseId,second.caseId],{root:dir}),/Stale fixture blob/);
    const out=[],errors=[];assert.equal(main(['run-batch',head,second.caseId,first.caseId],{root:dir,out:x=>out.push(x),err:x=>errors.push(x)}),1);
    assert.equal(out.length,0);assert.match(errors.at(-1),/Stale fixture blob/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('second P0 evidence batch appends exact ancestral cases without duplicating previous mappings',()=>{
  const base='62ab6bd7ddf407093e65f257a0c31112d19235a3', next=manifest.slice(24,36);
  const old=manifest16.filter(x=>x.evidenceCommit==='1600392e170ba7e01ddbbc424d26e41aaecfe227'), historical=manifest16.slice(24,36);
  assert.equal(old.length,9);assert.equal(next.length,12);assert.equal(historical.filter(x=>x.evidenceCommit===base).length,8);assert.deepEqual(historical.filter(x=>x.evidenceCommit!==base).map(x=>x.caseId),["FUNC-01.getter","FUNC-01.setter","API-02.lexical-target","API-02.opaque-unverified"]);assert.equal(manifest[23].caseId,'API-04.graph-native-separate');assert.equal(manifest[23].evidenceCommit,'8a972aaf8b37e17874fd48e4d7f8f5f2fabf5a62');assert.equal(manifest[23].fixtureBlob,'799f7c0d7acb71ab851ac04ca385f1ab18b9f902');
  assert.deepEqual(historical.map(x=>x.caseId),next.map(x=>x.caseId));
  assert.deepEqual(next.map(x=>x.caseId),['FUNC-01.method','FUNC-01.constructor','FUNC-01.getter','FUNC-01.setter','CLASS-01.instance-field','CLASS-01.method','API-01.versioned-schema','API-01.explicit-migration-refusal','API-02.lexical-target','API-02.lexical-capture','API-02.stable-symbols','API-02.opaque-unverified']);
  const catalog=JSON.parse(readFileSync(new URL('../../docs/planning/typescript-feature-matrix.json',import.meta.url),'utf8'));
  for(const entry of next){
    const row=catalog.cases.find(c=>c.id===entry.caseId);
    assert.equal(catalog.families.find(f=>f.id===row.family).priority,0);
    assert.doesNotThrow(()=>assertFixture(root,current(),entry),entry.caseId);
  }
  const parent=spawnSync('git',['rev-parse',base+'^'],{cwd:root,encoding:'utf8'});
  assert.equal(parent.status,0,parent.stderr);
  assert.throws(()=>assertFixture(root,parent.stdout.trim(),next[0]),/not an ancestor/);
  assert.deepEqual(selectBatch([next[11].caseId,old[0].caseId,next[0].caseId]),[selectMapping(old[0].caseId),next[0],next[11]]);
});

test('module P0 receipt batch appends exact ancestral cases and admits only two fixed single-quote declarations',()=>{
  const base='bd9672b33d1e61225b8c4c94ff8612338e51ed93', next=manifest.slice(36,45);
  assert.equal(next.length,9);assert.deepEqual(manifest14.filter(x=>x.evidenceCommit===base),manifest14.slice(36,45));
  assert.deepEqual(next.map(x=>x.caseId),['MOD-01.named-import-alias','MOD-01.namespace-import','MOD-01.emitted-js-mjs','MOD-03.local-export-alias','MOD-03.ambiguity','API-03.contains-native-declaration','API-03.missing-decoy-case-ambiguity','API-03.type-value-lanes','API-04.compiler-config-variants']);
  assert.deepEqual(manifest.filter(x=>x.literalQuote!==undefined).map(x=>[x.caseId,x.literalQuote]),[['MOD-01.emitted-js-mjs','single'],['API-03.type-value-lanes','single']]);
  const catalog=JSON.parse(readFileSync(new URL('../../docs/planning/typescript-feature-matrix.json',import.meta.url),'utf8'));
  for(const entry of next){
    const row=catalog.cases.find(c=>c.id===entry.caseId);
    assert.equal(catalog.families.find(f=>f.id===row.family).priority,0);
    assert.doesNotThrow(()=>assertFixture(root,current(),entry),entry.caseId);
  }
  for(const entry of next.filter(x=>x.literalQuote==='single')){
    const historical=spawnSync('git',['show',entry.evidenceCommit+':'+entry.fixture],{cwd:root,encoding:'utf8'});
    assert.equal(historical.status,0);assert.ok(historical.stdout.split(/\r?\n/).some(line=>line.startsWith("test('"+entry.test+"',")));
    assert.throws(()=>assertFixture(root,current(),{...entry,literalQuote:'double'}),/allowlisted object/);
    assert.throws(()=>assertFixture(root,current(),{...entry,literalQuote:'single',test:"x');evil()"}),/allowlisted object/);
  }
  assert.throws(()=>assertFixture(root,current(),{...manifest[0],literalQuote:'single'}),/allowlisted object/);
  assert.throws(()=>selectMapping("test('anything')"),/allowlist/);
  const parent=spawnSync('git',['rev-parse',base+'^'],{cwd:root,encoding:'utf8'});assert.equal(parent.status,0,parent.stderr);
  assert.throws(()=>assertFixture(root,parent.stdout.trim(),next[0]),/not an ancestor/);
  assert.deepEqual(selectBatch([next[8].caseId,manifest[23].caseId,next[0].caseId]),[manifest[23],next[0],next[8]]);
});

test('two fixed cache receipt modes pin their exact ancillary ancestors without exposing new selectors',()=>{
  const base='2d4e053aa255b5f4f1aac359e351890ffc56b740', next=manifest.slice(45,47);
  assert.deepEqual(manifest.filter(x=>x.cacheMode!==undefined).map(x=>[x.caseId,x.cacheMode]),[['API-04.frozen-slices','frozen-six'],['API-04.closed-real-maps','date-fns-closed']]);
  assert.equal(next.length,2);assert.equal(next[0].evidenceCommit,base);assert.equal(next[1].evidenceCommit,"b25370efc9f3d58d5832a40f3bea292625c558d6");
  assert.deepEqual(manifest.filter(x=>x.literalQuote!==undefined).map(x=>x.caseId),['MOD-01.emitted-js-mjs','API-03.type-value-lanes']);
  for(const entry of next){
    assert.doesNotThrow(()=>assertFixture(root,current(),entry),entry.caseId);
    assert.doesNotThrow(()=>assertCacheAncillary(root,current(),entry),entry.caseId);
    assert.throws(()=>assertCacheAncillary(root,base,entry),/not an ancestor/);
    assert.throws(()=>assertCacheAncillary(root,current(),{...entry,cacheMode:'other'}),/allowlisted object/);
    assert.throws(()=>assertFixture(root,current(),{...entry,cacheMode:'other'}),/allowlisted object/);
    assert.throws(()=>assertFixture(root,current(),{...entry,literalQuote:'single'}),/allowlisted object/);
    assert.throws(()=>assertCacheAncillary(root,current(),{...entry,ancillaryPins:[...entry.ancillaryPins,{path:'../private',blob:'0'.repeat(40)}]}),/allowlisted object/);
    assert.throws(()=>parseRun(result(tap(entry.test).replace('# skipped 0','# skipped 1')),entry.test),/counts/);
  }
  assert.equal(assertCacheAncillary(root,current(),manifest[0]),null);
  assert.throws(()=>selectMapping('frozen-six'),/allowlist/);
  assert.throws(()=>selectBatch([next[0].caseId,'--cache=anything']),/allowlist/);
});

test('missing designated cache key fails atomic batch preflight without falling back to other environment paths',()=>{
  const keys=['LIRA_FROZEN_CACHE','LIRA_REAL_CLOSED_CACHE','LIRA_TYPE_FEST_CACHE','LIRA_CACHE','NODE_OPTIONS'];
  const original=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  try{
    delete process.env.LIRA_FROZEN_CACHE;delete process.env.LIRA_REAL_CLOSED_CACHE;
    process.env.LIRA_TYPE_FEST_CACHE='not-the-designated-cache';process.env.LIRA_CACHE='not-the-designated-cache';
    process.env.NODE_OPTIONS='--require=not-an-allowed-loader';
    const head=current();
    assert.throws(()=>receipt(head,'API-04.frozen-slices',{root}),/Required cache environment is absent: LIRA_FROZEN_CACHE/);
    assert.throws(()=>receiptBatch(head,[manifest[0].caseId,'API-04.closed-real-maps'],{root}),/Required cache environment is absent: LIRA_REAL_CLOSED_CACHE/);
    const out=[],errors=[];
    const opts={root,out:x=>out.push(x),err:x=>errors.push(x)};
    assert.equal(main(['run-batch',head,manifest[0].caseId,'API-04.closed-real-maps'],opts),1);
    assert.equal(out.length,0);assert.match(errors.at(-1),/Required cache environment is absent/);
    assert.equal(main(['run',head,'API-04.frozen-slices','--cache=anything'],opts),2);assert.equal(out.length,0);
  }finally{for(const k of keys){if(original[k]===undefined)delete process.env[k];else process.env[k]=original[k];}}
});

test('cache preflight fails closed on malformed roots, same-size forged bytes and linked ancestors',()=>{
  const temp=realpathSync(tmpdir()), dir=mkdtempSync(join(temp,'lira-cache-receipt-test-'));
  const currentRoot=process.env.LIRA_REAL_CLOSED_CACHE;
  const link=join(dir,'link'), target=join(dir,'outside');let linked=false;
  try{
    mkdirSync(target);mkdirSync(join(target,'sub'));
    writeFileSync(join(target,'sub','LICENSE.md'),Buffer.alloc(1117,120));
    const platform=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|HOMEDRIVE|HOMEPATH|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(k)));
    const helper=(args,cache)=>spawnSync(process.execPath,['tools/ts_receipt_cache.mjs',...args],{cwd:root,encoding:'utf8',env:{...platform,LIRA_REAL_CLOSED_CACHE:cache,LIRA_TYPE_FEST_CACHE:'forged-unused'},windowsHide:true});
    const direct=helper(['date-fns-closed'],realpathSync(join(target,'sub')));
    assert.equal(direct.status,1);assert.equal(direct.stdout,'');assert.match(direct.stderr,/Mismatched pinned cache bytes: LICENSE.md/);assert.ok(!direct.stderr.includes(dir));
    const badMode=helper(['type-fest'],target);assert.equal(badMode.status,1);assert.equal(badMode.stdout,'');assert.match(badMode.stderr,/Unsupported fixed cache mode/);
    for(const bad of ['relative/cache',join(dir,'missing'),realpathSync(join(target,'sub'))]){
      process.env.LIRA_REAL_CLOSED_CACHE=bad;
      assert.throws(()=>receipt(current(),'API-04.closed-real-maps',{root}),/Fixed cache preflight failed: date-fns-closed/);
    }
    try{symlinkSync(target,link,process.platform==='win32'?'junction':'dir');linked=true;}
    catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;writeFileSync(link,'not a directory');}
    // An existing directory below a reparse point is still unsafe; a
    // blocked ancestor on restricted systems also fails the same gate.
    process.env.LIRA_REAL_CLOSED_CACHE=join(link,'sub');
    assert.throws(()=>receipt(current(),'API-04.closed-real-maps',{root}),/Fixed cache preflight failed: date-fns-closed/);
  }finally{
    if(currentRoot===undefined)delete process.env.LIRA_REAL_CLOSED_CACHE;else process.env.LIRA_REAL_CLOSED_CACHE=currentRoot;
    if(linked){if(process.platform==='win32')rmdirSync(link);else unlinkSync(link);}
    const rel=relative(temp,realpathSync(dir));assert.ok(rel.startsWith('lira-cache-receipt-test-')&&!rel.includes(sep)&&!isAbsolute(rel));
    rmSync(dir,{recursive:true,force:true});
  }
});

test('six unchanged core named tests use the exact separately reviewed fixture repin',()=>{
 const base='5e60d33ca2717c18cd9dacb92b21e5eada3ff107',newHead='b772acc2fed0a160d4b9cdefa96e8d42e9782675',blob='c7b9a29e9248abf2292dc519c2956eead99f1858',oldBlob='2af9fdd3cd838f9c687e872f2aebfae991ebb318',fixture='test/bidirectional/core.test.mjs';
 const ids=['FUNC-01.function','CLASS-01.accessor','FUNC-01.getter','FUNC-01.setter','API-02.lexical-target','API-02.opaque-unverified'];
 assert.deepEqual(manifest.filter(m=>m.evidenceCommit===newHead).map(m=>m.caseId),ids);
 for(const id of ids){const m=selectMapping(id);assert.equal(m.fixture,fixture);assert.equal(m.fixtureBlob,blob);assert.doesNotThrow(()=>assertFixture(root,current(),m));assert.throws(()=>assertFixture(root,base,m),/not an ancestor/);}
 const read=(rev)=>{const r=spawnSync('git',['show',rev+':'+fixture],{cwd:root});assert.equal(r.status,0);return r.stdout.toString('utf8');};
 const before=read(base),after=read(newHead),start='test("nested unmodeled syntax stays opaque at the smallest enclosing node"',end='test("a reference into opaque text is bound as opaque, never as external"';
 assert.equal(before.slice(0,before.indexOf(start)),after.slice(0,after.indexOf(start)));assert.equal(before.slice(before.indexOf(end)),after.slice(after.indexOf(end)));
 const old=spawnSync('git',['rev-parse',base+':'+fixture],{cwd:root,encoding:'utf8'});assert.equal(old.status,0);assert.equal(old.stdout.trim(),oldBlob);
});

test('previous reader is one exact fixed historical mode with pinned fixture and helper',()=>{
  const entry=selectMapping('API-01.previous-v2-reader');assert.equal(manifest.length,49);assert.equal(manifest[47],entry);
  assert.deepEqual(manifest.filter(m=>m.historyMode).map(m=>m.caseId),[entry.caseId]);
  assert.deepEqual(entry.axes,['parseValidation']);assert.doesNotThrow(()=>assertFixture(root,current(),entry));assert.deepEqual(assertHistoryAncillary(root,current(),entry),entry.historyHelper);
  for(const forged of [{...entry,historyMode:'anything'},{...entry,historyHelper:{...entry.historyHelper,path:'../private'}},{...entry,historyInputDigest:'0'.repeat(64)}])assert.throws(()=>assertHistoryAncillary(root,current(),forged),/allowlisted object/);
  assert.throws(()=>assertHistoryAncillary(root,'5e60d33ca2717c18cd9dacb92b21e5eada3ff107',entry),/not an ancestor/);
  assert.equal(assertHistoryAncillary(root,current(),manifest[0]),null);
  assert.throws(()=>selectMapping('bd9672b33d1e61225b8c4c94ff8612338e51ed93'),/allowlist/);
  assert.throws(()=>parseRun(result(tap(entry.test).replace('# skipped 0','# skipped 1')),entry.test),/counts/);
});

test('historical receipt requires its designated offline cache and refuses arbitrary or missing inputs atomically',()=>{
  const key='LIRA_HISTORICAL_NPM_CACHE',original=process.env[key],head=current();
  const parent=realpathSync(tmpdir()),dir=mkdtempSync(join(parent,'lira-history-receipt-test-'));
  try{
    delete process.env[key];
    const out=[],errors=[],opts={root,out:x=>out.push(x),err:x=>errors.push(x)};
    assert.equal(main(['run-batch',head,manifest[0].caseId,'API-01.previous-v2-reader'],opts),1);assert.equal(out.length,0);assert.match(errors.at(-1),/Required historical cache environment absent/);
    for(const bad of ['relative/cache',join(dir,'missing'),dir]){process.env[key]=bad;assert.throws(()=>receipt(head,'API-01.previous-v2-reader',{root}),/Fixed historical reader preflight failed/);}
    assert.equal(main(['run',head,'API-01.previous-v2-reader','--ref=HEAD'],opts),2);assert.equal(out.length,0);
  }finally{
    if(original===undefined)delete process.env[key];else process.env[key]=original;
    const rel=relative(parent,realpathSync(dir));assert.ok(rel.startsWith('lira-history-receipt-test-')&&!rel.includes(sep)&&!isAbsolute(rel));rmSync(dir,{recursive:true,force:true});
  }
});

test('fixed historical helper cannot replace missing history with host project or caller ref',()=>{
  const parent=realpathSync(tmpdir()),dir=mkdtempSync(join(parent,'lira-history-receipt-test-'));
  try{
    mkdirSync(join(dir,'tools'));const helper=join(dir,'tools','ts_receipt_history.mjs');writeFileSync(helper,readFileSync(join(root,'tools','ts_receipt_history.mjs')));
    const platform=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(k)));
    const run=args=>spawnSync(process.execPath,[helper,...args],{cwd:dir,env:{...platform,LIRA_HISTORICAL_NPM_CACHE:dir,GIT_DIR:join(root,'.git'),GIT_WORK_TREE:root,NODE_OPTIONS:''},encoding:'utf8',windowsHide:true});
    const missing=run([]);assert.equal(missing.status,1);assert.equal(missing.stdout,'');assert.match(missing.stderr,/Historical Git read failed/);assert.ok(!missing.stderr.includes(dir));
    const forged=run(['HEAD']);assert.equal(forged.status,2);assert.equal(forged.stdout,'');assert.match(forged.stderr,/No historical ref, path or mode arguments accepted/);
  }finally{const rel=relative(parent,realpathSync(dir));assert.ok(rel.startsWith('lira-history-receipt-test-')&&!rel.includes(sep)&&!isAbsolute(rel));rmSync(dir,{recursive:true,force:true});}
});


test('historical cache uses verified lock tarball bytes and leaves the designated source cache untouched on mismatch',()=>{
  const parent=realpathSync(tmpdir()),dir=mkdtempSync(join(parent,'lira-history-receipt-test-'));
  try{
    // Derive the exact fixed first cached tarball name from the lockfile's
    // reviewed integrity, not a caller path; same-size forged bytes fail.
    const lock=JSON.parse(spawnSync('git',['show','bd9672b33d1e61225b8c4c94ff8612338e51ed93:package-lock.json'],{cwd:root,encoding:'utf8'}).stdout);
    const digest=Buffer.from(lock.packages['node_modules/@lezer/common'].integrity.slice(7),'base64').toString('hex');
    const cache=join(dir,'_cacache','content-v2','sha512',digest.slice(0,2),digest.slice(2,4));mkdirSync(cache,{recursive:true});
    const blob=join(cache,digest.slice(4));const forged=Buffer.alloc(59201,17);writeFileSync(blob,forged);const before=statSync(blob).mtimeMs;
    const platform=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(k)));
    const r=spawnSync(process.execPath,['tools/ts_receipt_history.mjs'],{cwd:root,env:{...platform,LIRA_HISTORICAL_NPM_CACHE:dir},encoding:'utf8',windowsHide:true});
    assert.equal(r.status,1);assert.equal(r.stdout,'');assert.match(r.stderr,/Mismatched historical cached dependency: node_modules\/@lezer\/common/);
    assert.deepEqual(readFileSync(blob),forged);assert.equal(statSync(blob).mtimeMs,before);assert.deepEqual(readdirSync(dir),['_cacache']);assert.deepEqual(readdirSync(join(dir,'_cacache')),['content-v2']);
  }finally{const rel=relative(parent,realpathSync(dir));assert.ok(rel.startsWith('lira-history-receipt-test-')&&!rel.includes(sep)&&!isAbsolute(rel));rmSync(dir,{recursive:true,force:true});}
});


test('module cycle receipt appends one fixed map without changing previous cache or history pins',()=>{
 const e=selectMapping('MOD-03.cycles');assert.equal(manifest.length,49);assert.equal(manifest[48],e);assert.equal(manifest[47].caseId,'API-01.previous-v2-reader');assert.deepEqual(e.axes,['nativeProjectResolution','sourceSpans','nativeReprintIr','nativeDiagnostics']);assert.equal(e.fixture,'test/api/native-module-cycles.test.mjs');assert.equal(e.fixtureBlob,'1f52c223fc945b4d93618e1df0ea74b356f1fb36');assert.equal(e.evidenceCommit,'c9ecd00d4dfdf4561737c8035ef8d67a064bf534');assert.doesNotThrow(()=>assertFixture(root,current(),e));assert.throws(()=>assertFixture(root,'ff89051b93aff52dfb6b8f49da5ad5c956fb2952',e),/not an ancestor/);assert.throws(()=>assertFixture(root,current(),{...e,test:'anything'}),/allowlisted object/);assert.throws(()=>parseRun(result(tap(e.test).replace('# pass 1','# pass 0')),e.test),/counts/);
 assert.deepEqual(selectBatch([e.caseId,manifest[0].caseId]),[manifest[0],e]);assert.equal(assertCacheAncillary(root,current(),e),null);assert.equal(assertHistoryAncillary(root,current(),e),null);
});

test('manifest 12 changes only the strengthened date-fns receipt and preserves the exact manifest 11 history',()=>{
 const old=manifest11.find(x=>x.caseId==='API-04.closed-real-maps'),now=manifest12.find(x=>x.caseId===old.caseId);
 assert.equal(MANIFEST_VERSION,18);
 assert.equal(createHash('sha256').update(JSON.stringify(manifest11)).digest('hex'),'9c36517ffe90b2bb12098135bffa7b8bb5aa0f91b9c960f481951208647b418d');
 assert.equal(createHash('sha256').update(JSON.stringify(manifest12)).digest('hex'),'037e572b240bee39be088be40c36a35091d8ece2c3ec07d41629e16a642ca4bd');
 assert.deepEqual(manifest.map(m=>m.caseId),manifest11.map(m=>m.caseId));
 assert.deepEqual(manifest12.filter((m,i)=>JSON.stringify(m)!==JSON.stringify(manifest11[i])).map(m=>m.caseId),[old.caseId]);
 assert.equal(old.fixtureBlob,'c02566d887ae20be9ed06cf2b88b79b0f1225485');
 assert.equal(now.fixtureBlob,'0da3f58ae7802babc4e801a1e43f74399a366288');
 assert.equal(old.evidenceCommit,'2d4e053aa255b5f4f1aac359e351890ffc56b740');
 assert.equal(now.evidenceCommit,'f041c2cc8991cd9dddc0e3b5b56e8bcba92e36b1');
 assert.deepEqual({...now,fixtureBlob:old.fixtureBlob,evidenceCommit:old.evidenceCommit,compilerBasis:old.compilerBasis},old);
 assert.match(now.compilerBasis,/Two exact files/);assert.ok(now.compilerBasis.includes("five authentic conditional/mapped roots"));
 for(const m of [old,now]){
  const blob=spawnSync('git',['rev-parse',m.evidenceCommit+':'+m.fixture],{cwd:root,encoding:'utf8'});assert.equal(blob.status,0);assert.equal(blob.stdout.trim(),m.fixtureBlob);
 }
 assert.throws(()=>assertFixture(root,current(),old),/allowlisted object/);
 assert.throws(()=>assertFixture(root,current(),now),/allowlisted object/);
});

test('manifest 13 changes only exact construction coverage while preserving both older manifest histories',()=>{
 const old=manifest12.find(x=>x.caseId==='API-04.closed-real-maps'),now=manifest13.find(x=>x.caseId===old.caseId);
 assert.equal(createHash('sha256').update(JSON.stringify(manifest13)).digest('hex'),'f07bc47b8e00e910b5e322dff2e255f37195b25dc5270eda81482541b4430d25');
 assert.deepEqual(manifest13.map(m=>m.caseId),manifest12.map(m=>m.caseId));
 assert.deepEqual(manifest13.filter((m,i)=>JSON.stringify(m)!==JSON.stringify(manifest12[i])).map(m=>m.caseId),[old.caseId]);
 assert.equal(now.fixtureBlob,'170e5c6e6ae1deeb6a936094a5dc431302108e1c');assert.equal(now.evidenceCommit,'00b2312f6eff64606d01e77940918b6a483979f0');
 assert.deepEqual({...now,fixtureBlob:old.fixtureBlob,evidenceCommit:old.evidenceCommit,compilerBasis:old.compilerBasis},old);
 assert.match(now.compilerBasis,/Only src\/types.ts still has one opaque PropertySignature/);assert.match(now.compilerBasis,/original \[1605,2152\) and reprint \[177,743\)/);
 const blob=spawnSync('git',['rev-parse',now.evidenceCommit+':'+now.fixture],{cwd:root,encoding:'utf8'});assert.equal(blob.status,0);assert.equal(blob.stdout.trim(),now.fixtureBlob);
 assert.throws(()=>assertFixture(root,current(),old),/allowlisted object/);assert.throws(()=>assertFixture(root,current(),now),/allowlisted object/);
});

test('manifest 14 preserves exact manifest 13 while strengthening only computed property coverage',()=>{
 const old=manifest13.find(x=>x.caseId==='API-04.closed-real-maps'),now=manifest14.find(x=>x.caseId===old.caseId);
 assert.equal(createHash('sha256').update(JSON.stringify(manifest14)).digest('hex'),'b3efc8edbe415278ddc210707b7ad920743e33f9edebe2bcc0934cf6f93b2710');
 assert.deepEqual(manifest14.filter((m,i)=>JSON.stringify(m)!==JSON.stringify(manifest13[i])).map(m=>m.caseId),[old.caseId]);
 assert.deepEqual({...now,fixtureBlob:old.fixtureBlob,evidenceCommit:old.evidenceCommit,compilerBasis:old.compilerBasis},old);
 assert.equal(now.fixtureBlob,'44ecd307f4d73c77b759b2f9b657a4c79d5a572d');assert.equal(now.evidenceCommit,'b25370efc9f3d58d5832a40f3bea292625c558d6');
 assert.match(now.compilerBasis,/Zero opaque occurrences/); assert.match(now.compilerBasis,/member \[598,700\)/);
 const blob=spawnSync('git',['rev-parse',now.evidenceCommit+':'+now.fixture],{cwd:root,encoding:'utf8'});assert.equal(blob.status,0);assert.equal(blob.stdout.trim(),now.fixtureBlob);
 assert.throws(()=>assertFixture(root,current(),old),/allowlisted object/);assert.throws(()=>assertFixture(root,current(),now),/allowlisted object/);
 // Manifest15 changes precisely the renewed current fixture and two cache
 // ancillary references; no old evidence or receipt is transferred.
 const origin='ac0aa78dfbcfb86a3515116310722c2e8bfe3297',fixture='11155745cedba65aa4068318a17e824f955c5453',gate='fb7d0d8aca97296814a4cd83e3bc098d12692c94';
 const changed=manifest15.filter((m,i)=>JSON.stringify(m)!==JSON.stringify(manifest14[i]));
 assert.equal(createHash('sha256').update(JSON.stringify(manifest15)).digest('hex'),'a2bfee9be1161311eeea777500250316ab444dcc8fc0599dab57a2b75f096136');
 assert.deepEqual(changed.map(m=>m.caseId),['API-03.exact-native-declaration','API-03.nodenext-extensionless','API-03.namespace-module','API-03.host-isolation','MOD-03.named-reexport','MOD-01.named-import-alias','MOD-01.namespace-import','MOD-03.ambiguity','API-03.contains-native-declaration','API-03.missing-decoy-case-ambiguity','API-04.compiler-config-variants','API-04.frozen-slices','API-04.closed-real-maps']);
 for(const m of changed){
  const previous=manifest14.find(x=>x.caseId===m.caseId);assert.throws(()=>assertFixture(root,current(),previous),/allowlisted object/);
  if(m.cacheMode)assert.throws(()=>assertFixture(root,current(),m),/allowlisted object/);else assert.doesNotThrow(()=>assertFixture(root,current(),m));
  if(m.fixture==='test/api/native-imports.test.mjs'){
   assert.equal(m.fixtureBlob,fixture);assert.equal(m.evidenceCommit,origin);const reverted={...m,fixtureBlob:previous.fixtureBlob};if(previous.evidenceCommit===undefined)delete reverted.evidenceCommit;else reverted.evidenceCommit=previous.evidenceCommit;assert.deepEqual(reverted,previous);
  }else{
   assert.equal(m.ancillaryPins.length,previous.ancillaryPins.length);const pins=m.ancillaryPins.map((p,i)=>{if(p.path!=='tools/ts_project_gate.mjs')return p;assert.deepEqual(p,{path:p.path,blob:gate,evidenceCommit:origin});return previous.ancillaryPins[i];});assert.deepEqual({...m,ancillaryPins:pins},previous);assert.throws(()=>assertCacheAncillary(root,current(),m),/allowlisted object/);
  }
 }
 for(const [path,expected] of [['test/api/native-imports.test.mjs',fixture],['tools/ts_project_gate.mjs',gate]]){
  const oid=spawnSync('git',['rev-parse',origin+':'+path],{cwd:root,encoding:'utf8'});assert.equal(oid.status,0);assert.equal(oid.stdout.trim(),expected);
 }
 // Manifest16 changes only two actual cache-gate pins, not any fixture,
 // compiler basis, assertion, axis, ordering or historical execution record.
 const mixedOrigin='95825c795344115d104e7d2f787524ef938101d3',mixedGate='f6ca7ab80e9e1f3b6ae2ffb3d835b6adb90f7c6a';
 assert.equal(createHash('sha256').update(JSON.stringify(manifest16)).digest('hex'),'2722d4c339f5b1f41f658f71b837c10512094729f928f5c1444a1ac3cb068b5e');
 assert.equal(manifest16.length,49);assert.deepEqual(manifest16.map(m=>[m.caseId,m.fixture,m.fixtureBlob,m.evidenceCommit]),manifest15.map(m=>[m.caseId,m.fixture,m.fixtureBlob,m.evidenceCommit]));
 const successor=manifest16.filter((m,i)=>JSON.stringify(m)!==JSON.stringify(manifest15[i]));
 assert.deepEqual(successor.map(m=>m.caseId),['API-04.frozen-slices','API-04.closed-real-maps']);
 for(const m of successor){
  const prior=manifest15.find(x=>x.caseId===m.caseId);
  assert.throws(()=>assertFixture(root,current(),prior),/allowlisted object/);
  assert.throws(()=>assertCacheAncillary(root,current(),prior),/allowlisted object/);
  assert.throws(()=>assertFixture(root,current(),m),/allowlisted object/);assert.throws(()=>assertCacheAncillary(root,current(),m),/allowlisted object/);
  assert.equal(m.ancillaryPins.length,prior.ancillaryPins.length);let refreshed=0;
  const pins=m.ancillaryPins.map((p,i)=>{
   if(p.path!=='tools/ts_project_gate.mjs')return p;
   refreshed++;assert.deepEqual(prior.ancillaryPins[i],{path:p.path,blob:gate,evidenceCommit:origin});
   assert.deepEqual(p,{path:p.path,blob:mixedGate,evidenceCommit:mixedOrigin});
   return prior.ancillaryPins[i];
  });
  assert.equal(refreshed,1);assert.deepEqual({...m,ancillaryPins:pins},prior);
 }
 const mixedOID=spawnSync('git',['rev-parse',mixedOrigin+':tools/ts_project_gate.mjs'],{cwd:root,encoding:'utf8'});assert.equal(mixedOID.status,0);assert.equal(mixedOID.stdout.trim(),mixedGate);
 // Manifest17 renews only five class fixture references on the actual reviewed
 // product ancestor; all earlier mapping records and the other 44 stay exact.
 const heritageOrigin='b5a09f13a1fcd0bc454bd2cc8f72989e423d1e78',heritageFixture='74ef494bbf5851288ce99f00d4e5a11b1a8364e2',heritagePath='test/api/generic-classes.test.mjs';
 const oldFixture='e2dccb4d1f0e41a7d2f5a27eed0a3efadaefbe0a';
 assert.equal(createHash('sha256').update(JSON.stringify(manifest17)).digest('hex'),'2bb79c98066a211e334c4ce9ececc9c6b3ac68f0c1479543fe951e16a97c65e0');
 assert.equal(manifest17.length,49);const renewed=manifest17.filter((m,i)=>JSON.stringify(m)!==JSON.stringify(manifest16[i]));
 assert.deepEqual(renewed.map(m=>m.caseId),['CLASS-01.static-field','CLASS-01.constructor','FUNC-01.method','CLASS-01.instance-field','CLASS-01.method']);
 for(const m of renewed){
  const prior=manifest16.find(x=>x.caseId===m.caseId);assert.equal(prior.fixtureBlob,oldFixture);assert.equal(m.fixture,heritagePath);
  assert.equal(m.fixtureBlob,heritageFixture);assert.equal(m.evidenceCommit,heritageOrigin);
  assert.deepEqual({...m,fixtureBlob:prior.fixtureBlob,evidenceCommit:prior.evidenceCommit},prior);
  assert.throws(()=>assertFixture(root,current(),prior),/allowlisted object/);assert.doesNotThrow(()=>assertFixture(root,current(),m));
  const ancestor=spawnSync('git',['rev-parse',heritageOrigin+'^'],{cwd:root,encoding:'utf8'});assert.equal(ancestor.status,0);assert.throws(()=>assertFixture(root,ancestor.stdout.trim(),m),/not an ancestor/);
 }
 const oid=(rev)=>{const r=spawnSync('git',['rev-parse',rev+':'+heritagePath],{cwd:root,encoding:'utf8'});assert.equal(r.status,0);return r.stdout.trim();};
 assert.equal(oid(heritageOrigin),heritageFixture);assert.equal(oid('eabcc29bea93738ec4cba22fc425c4031a53fc51'),oldFixture);
 // Manifest18 renews the conversion fixture and real-closed gate after api .mts.
 const treeOrigin='3915ac7a6086117ea345a023da8b8868a8766156',treeFixture='4812d8773b96d996a453ec31dd92582a0059e3e3',treeGate='fe32a296acd061516ed3f775652435fe8c60828c';
 assert.equal(createHash('sha256').update(JSON.stringify(manifest)).digest('hex'),'9e5e8682c5cbc8d16f4fcd8f43e25766b8fba83127ea8fa9f70eaf8cb9158fb9');
 assert.equal(manifest.length,49);const tree=manifest.filter((m,i)=>JSON.stringify(m)!==JSON.stringify(manifest17[i]));
 assert.deepEqual(tree.map(m=>m.caseId),['API-01.malformed-json','API-04.frozen-slices','API-04.closed-real-maps']);
 for(const m of tree){
  const prior=manifest17.find(x=>x.caseId===m.caseId);
  assert.throws(()=>assertFixture(root,current(),prior),/allowlisted object/);
  if(m.cacheMode){assert.throws(()=>assertCacheAncillary(root,current(),prior),/allowlisted object/);assert.doesNotThrow(()=>assertCacheAncillary(root,current(),m));}
  else {assert.equal(m.fixtureBlob,treeFixture);assert.equal(m.evidenceCommit,treeOrigin);assert.doesNotThrow(()=>assertFixture(root,current(),m));}
 }
 const treeOid=(rev,path)=>{const r=spawnSync('git',['rev-parse',rev+':'+path],{cwd:root,encoding:'utf8'});assert.equal(r.status,0);return r.stdout.trim();};
 assert.equal(treeOid(treeOrigin,'test/api/conversion.test.mjs'),treeFixture);assert.equal(treeOid(treeOrigin,'tools/ts_real_closed_gate.mjs'),treeGate);

});