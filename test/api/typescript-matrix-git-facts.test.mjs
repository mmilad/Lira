import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,realpathSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,relative,isAbsolute,sep} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readHistoricalFacts,parseHistoricalChecks,parseHistoricalBlobs} from '../../tools/ts_matrix_git_facts.mjs';
import {validateMatrix,evaluateMatrix} from '../../tools/ts_feature_matrix.mts';
const blobId=bytes=>createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const frame=bytes=>Buffer.concat([Buffer.from(`${blobId(bytes)} blob ${bytes.length}\n`),bytes,Buffer.from('\n')]);
const expected=bytes=>({oid:blobId(bytes),type:'blob',size:bytes.length});
const old=Buffer.from('test("unicode",()=>{});\n// 雪\n','utf8');
const newer=Buffer.from('test("replacement",()=>{});\n','utf8');
test('historical byte protocol is ordered, bounded, and exact, not line splitting of object content',()=>{
  const a=expected(old),b=expected(newer),data=Buffer.concat([frame(old),frame(newer)]);
  assert.deepEqual([...parseHistoricalBlobs(data,[a,b])],[[a.oid,old.toString('utf8')],[b.oid,newer.toString('utf8')]]);
  const queries=[a.oid,'0'.repeat(40)];
  assert.deepEqual(parseHistoricalChecks(Buffer.from(`${a.oid} blob ${a.size}\n${queries[1]} missing\n`),queries),[a,null]);
  for(const bad of [data.subarray(0,data.length-1),Buffer.concat([data,Buffer.from('x')]),Buffer.concat([frame(newer),frame(old)]),Buffer.concat([Buffer.from(`${a.oid} blob ${old.length}\n`),Buffer.alloc(old.length,1),Buffer.from('\n'),frame(newer)]),Buffer.from(`${a.oid} tree ${old.length}\n`),Buffer.from(`${a.oid} blob 9999999999999999999999999\n`),Buffer.from(`${a.oid} blob ${old.length+1}\n`),Buffer.concat([Buffer.from(`${a.oid} blob ${old.length}\n`),old,Buffer.from('x'),frame(newer)])])assert.throws(()=>parseHistoricalBlobs(bad,[a,b]),/Historical Git evidence/);
  assert.throws(()=>parseHistoricalBlobs(Buffer.concat([frame(old),frame(old)]),[a,a]),/unexpected blob frame/);
  assert.throws(()=>parseHistoricalBlobs(Buffer.from(`${a.oid} blob ${4*1024*1024+1}\n`),[{...a,size:4*1024*1024+1}]),/unexpected blob frame/);
  for(const malformed of ['',`${a.oid} blob ${a.size}`,`${a.oid} blob -1\n`,`${a.oid} bad ${a.size}\n`,`${a.oid} blob ${a.size}\n${a.oid} blob ${a.size}\n${a.oid} blob ${a.size}\n`,`${a.oid} blob ${a.size}\nwrong missing\n`,`${a.oid} blob ${a.size}\n${queries[1]} ambiguous\n`])assert.throws(()=>parseHistoricalChecks(Buffer.from(malformed),queries),/Historical Git evidence/);
});
function withRepo(fn){const parent=realpathSync(tmpdir()),dir=mkdtempSync(join(parent,'lira-matrix-facts-'));try{const runGit=(env,args)=>{const r=spawnSync('git',args,{cwd:dir,env,encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};const git=(...args)=>runGit(process.env,args);const replacementView=(...args)=>runGit(Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toUpperCase()!=='GIT_NO_REPLACE_OBJECTS')),args);git('init','-q');git('config','user.name','Matrix control');git('config','user.email','matrix@example.invalid');mkdirSync(join(dir,'test'));writeFileSync(join(dir,'test','a.test.mjs'),old);writeFileSync(join(dir,'test','b.test.mjs'),old);git('add','test');git('commit','-qm','initial');return fn(dir,git,replacementView);}finally{const rel=relative(parent,realpathSync(dir));assert.ok(rel.startsWith('lira-matrix-facts-')&&!rel.includes(sep)&&!isAbsolute(rel));rmSync(dir,{recursive:true,force:true});}}

test('historical facts use exact HEAD ancestry and original packed blobs, reject missing/tree/wrong-type selectors and recheck moving HEAD',()=>withRepo((dir,git,replacementView)=>{
  const first=git('rev-parse','HEAD'),firstTree=git('rev-parse','HEAD^{tree}'),dangling=git('commit-tree',firstTree,'-m','unreachable'),blob=git('rev-parse','HEAD:test/a.test.mjs');
  writeFileSync(join(dir,'test','a.test.mjs'),newer);git('add','test/a.test.mjs');git('commit','-qm','second');const second=git('rev-parse','HEAD');git('gc','--quiet');
  // Replacing a reachable commit with a sibling changes the default Git
  // view, but may not rewrite actual ancestry/content in the evaluator.
  // Only these two positive-control reads opt in, even under the strict
  // integration environment that disables replacement objects.
  const replacement=git('commit-tree',git('rev-parse','HEAD^{tree}'),'-p',dangling,'-m','replacement');git('replace',first,replacement);
  assert.equal(replacementView('show',first+':test/a.test.mjs'),newer.toString('utf8').trim());
  assert.equal(replacementView('merge-base','--is-ancestor',dangling,'HEAD'),'');
  const requests=[{commit:first,path:'test/a.test.mjs'},{commit:first,path:'test/b.test.mjs'},{commit:first,path:'test/a.test.mjs'},{commit:second,path:'test/a.test.mjs'},{commit:dangling,path:'test/a.test.mjs'},{commit:first,path:'test/missing.test.mjs'},{commit:first,path:'test'},{commit:'0'.repeat(40),path:'test/a.test.mjs'}];
  const facts=readHistoricalFacts(dir,[first,first,second,dangling,replacement,blob,firstTree,'0'.repeat(40)],requests);
  assert.ok(facts.exists(first));assert.ok(facts.exists(second));for(const bad of [dangling,replacement,blob,firstTree,'0'.repeat(40)])assert.equal(facts.exists(bad),false);
  for(const p of ['test/a.test.mjs','test/b.test.mjs'])assert.deepEqual(facts.file(first,p),{oid:blob,content:old.toString('utf8')});
  assert.deepEqual(facts.file(second,'test/a.test.mjs'),{oid:blobId(newer),content:newer.toString('utf8')});
  for(const [id,p] of [[dangling,'test/a.test.mjs'],[first,'test/missing.test.mjs'],[first,'test'],['0'.repeat(40),'test/a.test.mjs']])assert.equal(facts.file(id,p),null);
  facts.assertUnchanged();
  for(const path of ['test/a.test.mjs\nHEAD','test/a.test.mjs\n','test/../a.test.mjs','/test/a.test.mjs','test//a.test.mjs','test/./a.test.mjs','test/a:test.mjs','test/a\\b.test.mjs'])assert.throws(()=>readHistoricalFacts(dir,[first],[{commit:first,path}]),/unsafe object selector/);
  for(const bad of [first+'\nHEAD',first+'\n'])assert.throws(()=>readHistoricalFacts(dir,[bad],[]),/unsafe commit selector/);
  git('replace','-d',first);const graft=join(dir,'.git','info','grafts');writeFileSync(graft,first+' '+dangling+'\n');assert.throws(()=>readHistoricalFacts(dir,[dangling],[]),/Historical Git evidence/);assert.throws(()=>facts.assertUnchanged(),/Historical Git evidence/);rmSync(graft);git('commit','--allow-empty','-qm','moving HEAD');assert.throws(()=>facts.assertUnchanged(),/HEAD changed/);
  // A fresh invocation observes the changed HEAD; no globally stale cache.
  const next=git('rev-parse','HEAD'),fresh=readHistoricalFacts(dir,[next],[]);assert.ok(fresh.exists(next));fresh.assertUnchanged();
}));

test('matrix validation keeps physical fixture safety and refuses unreachable or malformed references despite valid immutable historical data',()=>withRepo((dir,git)=>{
  const fixture='test/a.test.mjs';const content='import test from "node:test";\ntest("literal",()=>{});\n';writeFileSync(join(dir,fixture),content);git('add',fixture);git('commit','-qm','literal');const commit=git('rev-parse','HEAD');const unattached=git('commit-tree',git('rev-parse','HEAD^{tree}'),'-m','unattached');
  const source=JSON.parse(readFileSync(new URL('../../docs/planning/typescript-feature-matrix.json',import.meta.url),'utf8'));
  const c=source.cases.find(x=>x.evidence.length),f=source.families.find(x=>x.id===c.family),e=c.evidence[0];
  f.caseIds=[c.id];f.evidenceRefs=[];delete f.relatedCaseIds;c.axes={parseValidation:'verified'};c.evidence=[{...e,axes:['parseValidation'],status:'verified',codeSha:commit,fixture,test:'literal',command:'node --test '+fixture}];source.cases=[c];source.families=[f];source.profile.baselineCommit=commit;source.profile.codeEvidenceCommit=commit;
  assert.deepEqual(validateMatrix(source,{root:dir}),[]);assert.equal(evaluateMatrix(source,{root:dir}).caseEvidenceReady,false);
  const bad=structuredClone(source);bad.cases[0].evidence[0].codeSha=unattached;assert.match(validateMatrix(bad,{root:dir}).join('\n'),/invalid evidence SHA/);
  for(const path of ['test/a.test.mjs\nHEAD','test/../a.test.mjs','test/../a.test.mts','test/a.test.ts']){const invalid=structuredClone(source);invalid.cases[0].evidence[0].fixture=path;invalid.cases[0].evidence[0].command='node --test '+path;assert.match(validateMatrix(invalid,{root:dir}).join('\n'),/missing\/unsafe fixture/);}
  // Current physical fixture must still exist even though Git history is valid.
  rmSync(join(dir,fixture));assert.match(validateMatrix(source,{root:dir}).join('\n'),/missing\/unsafe fixture/);assert.throws(()=>evaluateMatrix(source,{root:dir}));
}));

test('matrix validation accepts a .test.mts fixture with the same path, traversal and existence checks',()=>withRepo((dir,git)=>{
  const fixture='test/a.test.mts';const content='import test from "node:test";\ntest("literal",()=>{});\n';writeFileSync(join(dir,fixture),content);git('add',fixture);git('commit','-qm','literal-mts');const commit=git('rev-parse','HEAD');
  const source=JSON.parse(readFileSync(new URL('../../docs/planning/typescript-feature-matrix.json',import.meta.url),'utf8'));
  const c=source.cases.find(x=>x.evidence.length),f=source.families.find(x=>x.id===c.family),e=c.evidence[0];
  f.caseIds=[c.id];f.evidenceRefs=[];delete f.relatedCaseIds;c.axes={parseValidation:'verified'};c.evidence=[{...e,axes:['parseValidation'],status:'verified',codeSha:commit,fixture,test:'literal',command:'node --test '+fixture}];source.cases=[c];source.families=[f];source.profile.baselineCommit=commit;source.profile.codeEvidenceCommit=commit;
  assert.deepEqual(validateMatrix(source,{root:dir}),[]);
  for(const path of ['test/../a.test.mts','../a.test.mts','/test/a.test.mts','test/missing.test.mts']){const invalid=structuredClone(source);invalid.cases[0].evidence[0].fixture=path;invalid.cases[0].evidence[0].command='node --test '+path;assert.match(validateMatrix(invalid,{root:dir}).join('\n'),/missing\/unsafe fixture/);}
  rmSync(join(dir,fixture));assert.match(validateMatrix(source,{root:dir}).join('\n'),/missing\/unsafe fixture/);
}));

test('matrix validation reads a renamed fixture through the path successor at the historical SHA',()=>withRepo((dir,git)=>{
  const historical='test/a.test.mjs',current='test/a.test.mts';
  const content='import test from "node:test";\ntest("literal",()=>{});\n';
  writeFileSync(join(dir,historical),content);git('add',historical);git('commit','-qm','historical');const commit=git('rev-parse','HEAD');
  writeFileSync(join(dir,current),content);git('rm','-q',historical);git('add',current);git('commit','-qm','successor');
  mkdirSync(join(dir,'docs','planning'),{recursive:true});
  const source=JSON.parse(readFileSync(new URL('../../docs/planning/typescript-feature-matrix.json',import.meta.url),'utf8'));
  const c=source.cases.find(x=>x.evidence.length),f=source.families.find(x=>x.id===c.family),e=c.evidence[0];
  f.caseIds=[c.id];f.evidenceRefs=[];delete f.relatedCaseIds;c.axes={parseValidation:'verified'};c.evidence=[{...e,axes:['parseValidation'],status:'verified',codeSha:commit,fixture:current,test:'literal',command:'node --test '+current}];source.cases=[c];source.families=[f];source.profile.baselineCommit=commit;source.profile.codeEvidenceCommit=commit;
  assert.match(validateMatrix(source,{root:dir}).join('\n'),/missing\/unsafe fixture or named test/);
  writeFileSync(join(dir,'docs','planning','typescript-fixture-path-successor.json'),JSON.stringify({schemaVersion:1,kind:'typescript-fixture-path-successor',mappings:[{current,historical}]}));
  assert.deepEqual(validateMatrix(source,{root:dir}),[]);
  const missing=structuredClone(source);missing.cases[0].evidence[0].test='absent literal';
  assert.match(validateMatrix(missing,{root:dir}).join('\n'),/named test/);
  writeFileSync(join(dir,'docs','planning','typescript-fixture-path-successor.json'),JSON.stringify({schemaVersion:1,kind:'typescript-fixture-path-successor',mappings:[{current,historical:'test/../a.test.mjs'}]}));
  assert.match(validateMatrix(source,{root:dir}).join('\n'),/unsafe/);
}));
