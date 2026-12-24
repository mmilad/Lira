import test from "node:test";
import assert from "node:assert/strict";
import {importTypeScript,importJSON,serializeIR} from '../../tools/bidirectional/index.mjs';
import {runHistoricalReader} from '../../tools/ts_receipt_history.mjs';

// Explicit opt-in; receipt runner requires this fixed offline cache and full
// history, and refuses zero/skip counts. Normal shallow-clone suite omits it.
if(process.env.LIRA_HISTORICAL_NPM_CACHE)test("fixed previous v2 reader accepts old canonical metadata and refuses new native declarations",()=>{
  const oldSources=['export function f(x:number){return x===2;}','export function f(){do {} while(false);}',"import {n} from 'p\\x6bg';",'export type T = [first:number, second?:string];'];
  const newSources=['export function f(){let a=1,b=a+1;return b;}','export function f(){function h(){return 1;}return h();}'];
  const docs=[...oldSources,...newSources].map(s=>{const r=importTypeScript(s);assert.ok(r.ir,s);const saved=serializeIR(r.ir);assert.ok(saved.code,s);assert.equal(JSON.parse(saved.code).version,2,s);assert.deepEqual(importJSON(saved.code).ir,r.ir,s);return saved.code;});
  assert.equal(JSON.parse(docs[2]).ir.body[0].sourceSpelling.kind,'ts.module_spelling');
  assert.equal(JSON.parse(docs[4]).ir.body[0].body[0].op,'ts.variable_group');
  assert.equal(JSON.parse(docs[5]).ir.body[0].body[0].op,'ts.nested_function');
  const old=runHistoricalReader(docs,oldSources);
  assert.equal(old.version,'5.9.3');assert.equal(old.observations.length,docs.length);assert.equal(old.originals.length,oldSources.length);
  for(let i=0;i<oldSources.length;i++){
    assert.deepEqual(old.observations[i],{ir:JSON.parse(docs[i]).ir,errors:[]});
    assert.deepEqual(JSON.parse(old.originals[i]),JSON.parse(docs[i]));
    assert.deepEqual(importJSON(old.originals[i]).ir,JSON.parse(docs[i]).ir);
  }
  for(const observed of old.observations.slice(oldSources.length))assert.deepEqual(observed,{ir:null,errors:['invalid-json-ir']});
});

