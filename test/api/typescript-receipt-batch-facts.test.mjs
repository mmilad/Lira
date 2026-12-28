// Synthetic mutation guards only. Deliberate mocked named-test TAP below
// verifies orchestration refusal, not actual execution/semantic evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,realpathSync,symlinkSync,unlinkSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,relative,sep,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire,syncBuiltinESMExports} from 'node:module';
import {manifest,assertFixture,main} from '../../tools/ts_feature_receipts.mjs';
import {readHistoricalFacts} from '../../tools/ts_matrix_git_facts.mjs';
const require=createRequire(import.meta.url),cp=require('node:child_process'),original=cp.spawnSync;
const root=fileURLToPath(new URL('../..',import.meta.url));
// Manifest15 renews the native-import fixtures with a real ancestor. This
// disposable repository deliberately lacks that history; select the existing
// fixed loop pair with the same reviewed blob and no ancestral requirement.
const first=manifest.find(m=>m.caseId==='STMT-02.c-style-for'),second=manifest.find(m=>m.caseId==='STMT-02.per-iteration-let');
assert.ok(first&&second);
assert.equal(first.fixture,'test/api/for-loops.test.mjs');assert.equal(second.fixture,first.fixture);
assert.equal(first.fixtureBlob,'95b0d61cc9f0095e171caab641c4b3caa84cb422');assert.equal(second.fixtureBlob,first.fixtureBlob);
for(const m of [first,second])for(const field of ['evidenceCommit','cacheMode','historyMode'])assert.ok(!Object.hasOwn(m,field));
const tap=m=>({status:0,stderr:'',stdout:`TAP version 13\n# Subtest: ${m.test}\nok 1 - ${m.test}\n1..1\n# tests 1\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n`});
function gitRead(dir,env,args){const r=original('git',args,{cwd:dir,env,encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
function git(dir,...args){return gitRead(dir,process.env,args);}
// Deliberately opt in only for the synthetic positive control. The receipt
// runner and original raw fixture checks retain their no-replace environment.
function replacementView(dir,...args){return gitRead(dir,Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toUpperCase()!=='GIT_NO_REPLACE_OBJECTS')),args);}
function repo(fn){const parent=realpathSync(tmpdir()),dir=mkdtempSync(join(parent,'lira-receipt-facts-test-'));try{
  const r=original('git',['show',`HEAD:${first.fixture}`],{cwd:root,windowsHide:true});assert.equal(r.status,0,r.stderr?.toString());const fixture=join(dir,first.fixture);mkdirSync(dirname(fixture),{recursive:true});writeFileSync(fixture,r.stdout);
  mkdirSync(join(dir,'node_modules/typescript'),{recursive:true});const compiler=join(dir,'node_modules/typescript/package.json');writeFileSync(compiler,'{"version":"5.9.3"}');writeFileSync(join(dir,'.gitignore'),'node_modules/\n');writeFileSync(join(dir,'.gitattributes'),'*.mjs text eol=lf\n');git(dir,'init','-q');git(dir,'config','core.autocrlf','false');git(dir,'config','user.name','Receipt Control');git(dir,'config','user.email','receipt@example.invalid');git(dir,'add','.');git(dir,'commit','-qm','fixed fixture and dependency metadata');const head=git(dir,'rev-parse','HEAD');assert.equal(git(dir,'status','--porcelain'),'');return fn({dir,head,fixture,compiler,bytes:r.stdout});
}finally{const rel=relative(parent,realpathSync(dir));assert.ok(rel.startsWith('lira-receipt-facts-test-')&&!rel.includes(sep)&&!isAbsolute(rel));rmSync(dir,{recursive:true,force:true});}}
function withMock(run,fn){const events=[];cp.spawnSync=(file,args,opts)=>{
  if(file==='git'){assert.equal(opts.env.GIT_NO_REPLACE_OBJECTS,'1');assert.equal(opts.env.GIT_NO_LAZY_FETCH,'1');assert.equal(opts.env.GIT_DIR,undefined);assert.equal(opts.env.GIT_WORK_TREE,undefined);assert.equal(opts.env.GIT_INDEX_FILE,undefined);events.push(['git',args[0]]);return original(file,args,opts);}
  if(file===process.execPath&&args[0]==='--test'){events.push(['test',args.at(-2),args.at(-1)]);return run(events.filter(x=>x[0]==='test').length,args,opts);}
  throw Error('Unexpected mocked child process: '+file);
};syncBuiltinESMExports();try{return fn(events);}finally{cp.spawnSync=original;syncBuiltinESMExports();}}
function invoke(ctx,ids=[first.caseId,second.caseId]){const out=[],err=[];const exit=main(['run-batch',ctx.head,...ids],{root:ctx.dir,out:x=>out.push(x),err:x=>err.push(x)});return {exit,out,err};}
function reject(result,pattern){assert.equal(result.exit,1);assert.deepEqual(result.out,[]);assert.match(result.err.join('\n'),pattern);}

test('synthetic batch uses one bounded immutable snapshot and retains fresh mutable checks per fixed individual test',()=>repo(ctx=>{
  const keys=['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE'],before=keys.map(k=>[k,process.env[k]]);for(const k of keys)process.env[k]=join(ctx.dir,'missing-git');try{withMock((i,args,opts)=>{const m=[first,second][i-1];assert.equal(args.at(-1),m.fixture);assert.ok(args.at(-2).startsWith('^')&&args.at(-2).endsWith('$'));assert.equal(opts.env.GIT_DIR,undefined);return tap(m);},events=>{
    const result=invoke(ctx,[second.caseId,first.caseId]);assert.equal(result.exit,0,result.err.join('\n'));const r=JSON.parse(result.out[0]);assert.deepEqual(r.caseIds,[first.caseId,second.caseId]);assert.equal(r.receipts.length,2);assert.equal(r.caseEvidenceReady,false);assert.equal(r.releaseReady,null);assert.equal(r.independentReview,null);
    const count=k=>events.filter(e=>e[0]==='git'&&e[1]===k).length;assert.equal(count('cat-file'),2);assert.equal(count('rev-list'),1);assert.equal(count('status'),6);assert.equal(count('ls-files'),6);assert.equal(events.filter(e=>e[0]==='test').length,2);for(const index of events.flatMap((e,i)=>e[0]==='test'?[i]:[])){assert.ok(events.slice(index-3,index).some(e=>e[1]==='status'));assert.ok(events.slice(index+1,index+4).some(e=>e[1]==='status'));}
  });}finally{for(const [k,v]of before){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
}));

test('synthetic test result cannot escape post-test raw fixture, compiler, HEAD, index or dirty checks',()=>{
  for(const [mutate,expected] of [
    [c=>{writeFileSync(c.fixture,c.bytes.toString('utf8').replace(/\r?\n/g,'\r\n'));git(c.dir,'add',first.fixture);assert.equal(git(c.dir,'rev-parse',':'+first.fixture),first.fixtureBlob);assert.equal(git(c.dir,'status','--porcelain'),'');},/Fixture content differs/],
    [c=>writeFileSync(c.compiler,'{"version":"5.0.0"}'),/TypeScript version differs/],
    [c=>git(c.dir,'commit','--allow-empty','-qm','changed HEAD'),/HEAD changed/],
    [c=>git(c.dir,'update-index','--assume-unchanged',first.fixture),/Hidden assume-unchanged/],
    [c=>git(c.dir,'update-index','--skip-worktree',first.fixture),/Hidden assume-unchanged/],
    [c=>writeFileSync(join(c.dir,'dirty.txt'),'dirty'),/Working tree is not clean/],
    [c=>{writeFileSync(join(c.dir,'.git/info/grafts'),c.head+'\n');},/Historical Git evidence/]
  ])repo(ctx=>withMock(i=>{assert.equal(i,1);mutate(ctx);return tap(first);},events=>{reject(invoke(ctx),expected);assert.equal(events.filter(e=>e[0]==='test').length,1); }));
});

test('missing immutable blob, graft, raw drift, wrong HEAD or hidden index fails before any selected test',()=>{
  for(const [mutate,expected] of [
    [c=>{writeFileSync(c.fixture,c.bytes.toString('utf8').replace(/\r?\n/g,'\r\n'));git(c.dir,'add',first.fixture);assert.equal(git(c.dir,'rev-parse',':'+first.fixture),first.fixtureBlob);assert.equal(git(c.dir,'status','--porcelain'),'');},/Fixture content differs/],
    [c=>{writeFileSync(join(c.dir,'.git/info/grafts'),c.head+'\n');},/Historical Git evidence|Git read failed: status/],
    [c=>{git(c.dir,'update-index','--assume-unchanged',first.fixture);},/Hidden assume-unchanged/],
    [c=>{git(c.dir,'commit','--allow-empty','-qm','changed HEAD');},/HEAD does not match/],
    [c=>{const previous=c.head;writeFileSync(c.fixture,'// stale actual fixture\n');git(c.dir,'add',first.fixture);git(c.dir,'commit','-qm','stale actual');c.head=git(c.dir,'rev-parse','HEAD');git(c.dir,'replace',c.head,previous);assert.equal(replacementView(c.dir,'rev-parse',c.head+':'+first.fixture),first.fixtureBlob);},/Stale fixture blob/],
    [c=>unlinkSync(c.fixture),/Working tree is not clean|Fixture outside|ENOENT/],
    [c=>{const blob=first.fixtureBlob;const loose=join(c.dir,'.git/objects',blob.slice(0,2),blob.slice(2));assert.ok(existsSync(loose));unlinkSync(loose);git(c.dir,'config','remote.origin.url','file:///does-not-exist');git(c.dir,'config','remote.origin.promisor','true');git(c.dir,'config','remote.origin.partialclonefilter','blob:none');},/Git read failed|Historical Git evidence|Stale fixture blob/]
  ])repo(ctx=>{mutate(ctx);withMock(()=>{throw Error('must not execute');},events=>{reject(invoke(ctx),expected);assert.equal(events.filter(e=>e[0]==='test').length,0);});});
});

test('explicit candidate HEAD is enforced even when requested commit remains an ancestor; standalone historical pin API remains usable',()=>repo(ctx=>{
  assert.doesNotThrow(()=>assertFixture(ctx.dir,ctx.head,first));git(ctx.dir,'commit','--allow-empty','-qm','new head');assert.doesNotThrow(()=>assertFixture(ctx.dir,ctx.head,first));assert.throws(()=>readHistoricalFacts(ctx.dir,[ctx.head],[{commit:ctx.head,path:first.fixture}],{expectedHead:ctx.head}),/HEAD does not match/);assert.throws(()=>readHistoricalFacts(ctx.dir,[ctx.head],[],{expectedHead:ctx.head+'\n'}),/unsafe expected HEAD/);
}));
