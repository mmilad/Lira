import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,symlinkSync,readdirSync,unlinkSync,rmdirSync,writeFileSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {cacheFile} from '../../tools/ts_real_closed_gate.mjs';
import {slice,validateTypeFestManifest,loadTypeFestMap,measureTypeFest,fetchTypeFest} from '../../tools/ts_type_fest_gate.mjs';

test('type-fest pinned source and both licenses are immutable and validated',()=>{
  const clone=()=>({version:1,slices:[structuredClone(slice)]});
  assert.equal(slice.files.length,4);assert.deepEqual(slice.omitted,[]);
  assert.equal(slice.license.spdx,'MIT');assert.equal(slice.alternativeLicense.spdx,'CC0-1.0');
  for(const field of ['metadata','license','alternativeLicense']){
    const m=clone();m.slices[0][field].path='../bad';assert.throws(()=>validateTypeFestManifest(m),/Invalid manifest|metadata or license/);
    for(const [key,value] of [['bytes',0],['sha256',''],['gitBlob','bad']]){const n=clone();n.slices[0][field][key]=value;assert.throws(()=>validateTypeFestManifest(n),/Invalid manifest|Invalid byte\/hash/);}
  }
  for(const name of ['../bad.d.ts','C:/bad.d.ts','src/CON.ts']){const m=clone();m.slices[0].files[1].path=name;assert.throws(()=>validateTypeFestManifest(m),/Invalid manifest|Unsafe or duplicate/);}
  const dup=clone();dup.slices[0].files[1].path=dup.slices[0].files[2].path;assert.throws(()=>validateTypeFestManifest(dup),/closed source map|duplicate/);
  assert.throws(()=>{slice.metadata.path='../bad';},TypeError);assert.throws(()=>{slice.files[0].bytes=1;},TypeError);
  const m=clone(),checked=validateTypeFestManifest(m);m.slices[0].metadata.path='bad';assert.equal(checked.metadata.path,'package.json');
});
test('missing or altered bytes refuse before parsing',()=>{
  assert.throws(()=>loadTypeFestMap(()=>Buffer.from('bad')),/mismatched pinned bytes/);
  assert.throws(()=>loadTypeFestMap(()=>{throw Error('cache absent')}),/cache absent/);
});
test('cache refuses escape and junction before fetching any file',async t=>{
  const base=mkdtempSync(path.join(realpathSync(tmpdir()),'lira-type-fest-cache-test-'));const cache=path.join(base,'cache'),outside=path.join(base,'outside'),link=path.join(cache,'source');mkdirSync(cache);mkdirSync(outside);let linked=false;
  try{
    assert.throws(()=>cacheFile(cache,'../outside/escaped.ts'),/Unsafe/);
    try{symlinkSync(outside,link,process.platform==='win32'?'junction':'dir');linked=true;}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;t.diagnostic('Link creation unavailable; testing blocked ancestor instead');writeFileSync(link,'not a directory');}
    await assert.rejects(fetchTypeFest(cache),/Unsafe cache path/);assert.deepEqual(readdirSync(outside),[]);assert.deepEqual(readdirSync(cache),['source']);
  }finally{if(readdirSync(cache).includes('source')){if(linked&&process.platform==='win32')rmdirSync(link);else unlinkSync(link);}rmdirSync(cache);rmdirSync(outside);rmdirSync(base);}
});
if(process.env.LIRA_TYPE_FEST_CACHE)test('actual pinned declaration-only closure retains native spans and reports virtual status separately',()=>{
  const read=p=>readFileSync(cacheFile(process.env.LIRA_TYPE_FEST_CACHE,p));const r=measureTypeFest(read);assert.deepEqual(r.failures,[]);assert.deepEqual(r.nativeClosure,{original:true,reprint:true});assert.deepEqual(r.spanParity,{original:true,reprint:true});
  assert.deepEqual(r.coverage.files.opaque,[]);assert.deepEqual(r.coverage.files.refused,[]);assert.deepEqual(r.coverage.topOpaque,[]);
  assert.ok(r.files.every(f=>f.roundTrip==="equal"&&f.nativeAst==="equal"));
  for(const n of [r.nativeEvidence.original,r.nativeEvidence.reprint]){
    assert.equal(n.counts.diagnostics,0);assert.equal(n.omissions.length,0);assert.equal(n.edges.length,3);assert.equal(n.bindings.length,3);
    // Native closure does not certify virtual links. Allow a later resolver to
    // improve these outcomes, never require continued mismatch as a success.
    for(const e of n.edges){assert.equal(e.native.status,'resolved');assert.ok(['verified','mismatch','unverified'].includes(e.status));}
    for(const b of n.bindings){assert.equal(b.native.state,'resolved');assert.ok(['verified','mismatch','unverified'].includes(b.status));}
  }
  const legacy=r.resolutionEvidence.legacy, explicit=r.resolutionEvidence['NodeNext-declarations'];
  assert.deepEqual(explicit.parity,{original:true,reprint:true});
  for(const phase of ['original','reprint']){
    const old=legacy[phase], n=explicit[phase];
    assert.deepEqual(old.counts.edges,{verified:0,mismatch:3,missing:0,unverified:0});assert.deepEqual(old.counts.bindings,{verified:0,mismatch:3,missing:0,unverified:0});
    assert.deepEqual(n.counts.edges,{verified:3,mismatch:0,missing:0,unverified:0});assert.deepEqual(n.counts.bindings,{verified:3,mismatch:0,missing:0,unverified:0});
    assert.deepEqual(n.runtimeReachable,[]);assert.deepEqual(n.omissions,[]);assert.deepEqual(n.diagnostics,[]);
    assert.ok(n.edges.every(e=>e.typeOnly&&e.virtual.declarationOnly&&e.native.file===e.virtual.to));
    assert.ok(n.bindings.every(b=>b.typeOnly&&b.virtual.declarationOnly&&b.relation==='exact'&&b.matched.file===b.virtual.declaration.file&&b.matched.start===b.virtual.declaration.start&&b.matched.end===b.virtual.declaration.end));
  }
  for(const file of [...slice.files,slice.metadata,slice.license,slice.alternativeLicense])assert.throws(()=>loadTypeFestMap(p=>p===file.path?Buffer.concat([read(p),Buffer.from(' ')]):read(p)),/mismatched pinned bytes/);
});
