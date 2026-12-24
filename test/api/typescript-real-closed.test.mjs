import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {slice,loadRealMap,measureRealClosed} from '../../tools/ts_real_closed_gate.mjs';

test('closed real manifest pins eight unique source paths, metadata and license at the upstream commit',()=>{
  assert.equal(slice.commit,'313b902b9a72c64501074db9bc2b9897d2db5140');
  assert.equal(slice.repository,'date-fns/date-fns');
  assert.equal(slice.license.spdx,'MIT');
  assert.equal(slice.files.length,8);
  assert.equal(new Set(slice.files.map(f=>f.path)).size,8);
  assert.ok(slice.files.some(f=>f.path===slice.entry));
  assert.deepEqual(slice.omitted,[]);
  for(const entry of [...slice.files,slice.metadata,slice.license]){
    assert.match(entry.gitBlob,/^[a-f0-9]{40}$/);assert.match(entry.sha256,/^[a-f0-9]{64}$/);assert.ok(entry.bytes>0);
  }
});
test('wrong or unavailable cached bytes fail closed before source parsing',()=>{
  assert.throws(()=>loadRealMap(()=>Buffer.from('not upstream bytes')),/mismatched pinned bytes/);
  assert.throws(()=>loadRealMap(()=>{throw Error('cache absent')}),/cache absent/);
});
// Explicit opt-in cache path: npm test needs no network and the standalone
// measure CLI always requires all pins, never treats missing cache as success.
if(process.env.LIRA_REAL_CLOSED_CACHE)test('actual exact pinned date-fns closure, compiler spans and strict native/virtual roundtrip',()=>{
  const read=p=>readFileSync(path.join(process.env.LIRA_REAL_CLOSED_CACHE,p));
  const r=measureRealClosed(read);
  assert.deepEqual(r.failures,[]);
  assert.deepEqual(r.nativeClosure,{original:true,reprint:true});
  for(const n of [r.nativeEvidence.original,r.nativeEvidence.reprint]){
    assert.equal(n.counts.edges.verified,14);assert.equal(n.counts.diagnostics,0);assert.equal(n.omissions.length,0);
    assert.ok(n.bindings.some(b=>b.name==='toDate'&&b.from===slice.entry&&b.relation==='exact'&&b.matched.file==='src/toDate/index.ts'));
  }
  assert.ok(r.coverage.roots.some(f=>f.opaque>0));assert.equal(r.coverage.roots.filter(f=>f.refused).length,0);
  for(const file of [...slice.files,slice.metadata])assert.throws(()=>loadRealMap(p=>p===file.path?Buffer.concat([read(p),Buffer.from(' ')]):read(p)),/mismatched pinned bytes/);
});
