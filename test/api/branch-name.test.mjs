import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {BRANCH_NAME_PATTERN,EXEMPT_BRANCH_NAMES,isAllowedBranchName} from '../../tools/branch-name.mts';

const root=join(dirname(fileURLToPath(import.meta.url)),'../..');
const checker=join(root,'tools/branch-name.mts');
const run=name=>spawnSync(process.execPath,[checker,name],{encoding:'utf8'});

test('allowed branch names match the ticket convention or an explicit exemption',()=>{
  for(const name of ['lira-336/typecheck-coverage','lira-366/branch-naming-check','lira-001/bidirectional-ir','main','develop','ts-source']){
    assert.equal(isAllowedBranchName(name),true,name);
    assert.equal(run(name).status,0,name);
  }
});

test('rejected branch names fail the shared checker',()=>{
  for(const name of ['feat/lira-336','lira-336','LIRA-336/Foo','random-branch','lira-336/','lira-336/Typecheck-coverage','chore/branch-naming-check']){
    assert.equal(isAllowedBranchName(name),false,name);
    const result=run(name);
    assert.equal(result.status,1,name);
    assert.match(result.stderr,/not allowed/);
  }
});

test('workflow and optional hook reuse the checker instead of copying the pattern',()=>{
  const pattern=String(BRANCH_NAME_PATTERN);
  for(const file of ['.github/workflows/branch-name.yml','.githooks/pre-push']){
    const text=readFileSync(join(root,file),'utf8');
    assert.match(text,/tools\/branch-name\.mts/);
    assert.equal(text.includes(pattern),false,file);
    assert.equal(text.includes('lira-[0-9]'),false,file);
  }
  const hook=readFileSync(join(root,'.githooks/pre-push'),'utf8');
  assert.match(hook,/Node 24 or newer/);
  assert.match(hook,/without flags/);
  assert.match(hook,/node_major" -lt 24/);
  assert.deepEqual([...EXEMPT_BRANCH_NAMES],['main','develop','ts-source']);
});
