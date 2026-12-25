import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,symlinkSync,readdirSync,unlinkSync,rmdirSync,writeFileSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {importTypeScript,roundTrip} from '../../tools/bidirectional/index.mjs';
import {slice,loadRealMap,measureRealClosed,validateRealManifest,cacheFile,fetchRealClosed} from '../../tools/ts_real_closed_gate.mjs';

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
test('manifest validation rejects unsafe metadata, license and source paths or incomplete pins; validated records cannot mutate',()=>{
  const clone=()=>({version:1,slices:[structuredClone(slice)]});
  for(const name of ['../package.json','src/package.json','C:/package.json','/package.json','package.json.']){
    const m=clone();m.slices[0].metadata.path=name;assert.throws(()=>validateRealManifest(m),/Metadata path/);
  }
  for(const field of ['metadata','license'])for(const [key,value] of [['bytes',0],['bytes',1.5],['sha256',''],['gitBlob','bad']]){
    const m=clone();m.slices[0][field][key]=value;assert.throws(()=>validateRealManifest(m),/Invalid (?:byte\/hash pin|manifest)/);
  }
  for(const name of ['../bad.ts','/bad.ts','C:/bad.ts','src/../bad.ts','src/CON.ts']){
    const m=clone();m.slices[0].files[0].path=name;assert.throws(()=>validateRealManifest(m),/Invalid manifest|Unsafe or duplicate/);
  }
  const dup=clone();dup.slices[0].files.push({...dup.slices[0].files[0],path:dup.slices[0].files[0].path.toUpperCase().replace(/\.TS$/,'.ts')});assert.throws(()=>validateRealManifest(dup),/duplicate/);
  const m=clone(),checked=validateRealManifest(m);m.slices[0].metadata.path='../bad.json';
  assert.equal(checked.metadata.path,'package.json');assert.throws(()=>{checked.metadata.path='../bad.json';},TypeError);
  assert.throws(()=>{slice.files[0].path='../bad.ts';},TypeError);assert.throws(()=>slice.compiler.lib.push('lib.dom.d.ts'),TypeError);
});
test('cache refuses path escape and linked directories before network or out-of-cache write',async t=>{
  const base=mkdtempSync(path.join(realpathSync(tmpdir()),'lira-real-cache-test-'));
  const cache=path.join(base,'cache'),outside=path.join(base,'outside'),link=path.join(cache,'src');
  mkdirSync(cache);mkdirSync(outside);let linked=false;
  try{
    assert.throws(()=>cacheFile(cache,'../outside/escaped.ts'),/Unsafe/);
    try{symlinkSync(outside,link,process.platform==='win32'?'junction':'dir');linked=true;}
    catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;t.diagnostic('Link creation unavailable; testing blocked ancestor instead');writeFileSync(link,'not a directory');}
    assert.throws(()=>cacheFile(cache,'src/escaped.ts'),/Unsafe cache path/);
    await assert.rejects(fetchRealClosed(cache),/Unsafe cache path/);
    assert.deepEqual(readdirSync(outside),[]);assert.deepEqual(readdirSync(cache),['src']);
  }finally{
    // Remove only the specific directory link and empty directories created above.
    if(readdirSync(cache).includes('src')){if(linked&&process.platform==='win32')rmdirSync(link);else unlinkSync(link);}
    rmdirSync(cache);rmdirSync(outside);rmdirSync(base);
  }
});
// Explicit opt-in cache path: npm test needs no network and the standalone
// measure CLI always requires all pins, never treats missing cache as success.
if(process.env.LIRA_REAL_CLOSED_CACHE)test('actual exact pinned date-fns closure, compiler spans and strict native/virtual roundtrip',()=>{
  const read=p=>readFileSync(cacheFile(process.env.LIRA_REAL_CLOSED_CACHE,p));
  const r=measureRealClosed(read);
  assert.deepEqual(r.failures,[]);
  assert.deepEqual(r.nativeClosure,{original:true,reprint:true});
  for(const n of [r.nativeEvidence.original,r.nativeEvidence.reprint]){
    assert.equal(n.counts.edges.verified,14);assert.equal(n.counts.diagnostics,0);assert.equal(n.omissions.length,0);
    assert.ok(n.bindings.some(b=>b.name==='toDate'&&b.from===slice.entry&&b.relation==='exact'&&b.matched.file==='src/toDate/index.ts'));
  }
  // LIRA-170 recovered authentic conditional/mapped types; LIRA-174
  // models the final opaque construction expression. LIRA-187 recovers the
  // last opaque computed type member in these pinned eight files.
  // Never equate root coverage with completeness.
  assert.equal(r.coverage.roots.reduce((sum,f)=>sum+f.opaque,0),0);
  assert.deepEqual(r.coverage.files.opaque,[]);
  assert.deepEqual(r.coverage.categories.expression,{modeled:178,opaque:0});
  assert.deepEqual(r.coverage.categories.type,{modeled:771,opaque:0});
  assert.deepEqual(r.coverage.topOpaque,[]);
  for(const [phase,start,end] of [["original",1605,2152],["reprint",177,743]]){
    const bindings=r.nativeEvidence[phase].bindings.filter(b=>b.name==='constructFrom');
    assert.deepEqual(bindings.map(b=>b.from),['src/roundToNearestMinutes/index.ts','src/toDate/index.ts']);
    for(const b of bindings){
      const target={file:'src/constructFrom/index.ts',start,end};
      assert.equal(b.status,'verified');assert.equal(b.relation,'exact');assert.deepEqual(b.matched,target);
      assert.deepEqual(b.native.declarations,[target]);
      assert.deepEqual(b.virtual.declaration,{file:target.file,path:'/body/2',start,end});
    }
  }
  const files=loadRealMap(read);
  for(const [file,name,expected] of [["src/fp/types.ts","FPFn",[[378,857,"ts.conditional"],[536,857,"ts.conditional"],[683,857,"ts.conditional"],[775,857,"ts.conditional"]]],["src/locale/types.ts","FormatDistanceLocale",[[2520,2567,"ts.mapped"]]]]){
    const unit=importTypeScript(files[file]),i=unit.ir.body.findIndex(n=>n.name===name);assert.ok(i>=0);
    const root="/body/"+i+"/type",at=p=>p.split("/").slice(1).reduce((v,k)=>v?.[k],unit.ir);
    const roots=Object.entries(unit.spans).filter(([p])=>p.startsWith(root)&&["ts.conditional","ts.mapped"].includes(at(p)?.kind)).map(([p,v])=>[v.start,v.end,at(p).kind]);
    assert.deepEqual(roots,expected,file);assert.ok(r.files.find(f=>f.file===file)?.nativeAst==="equal");
  }
  const types=roundTrip(files['src/types.ts']),memberPath='/body/5/members/0';
  assert.ok(types.ok);assert.equal(r.files.find(f=>f.file==='src/types.ts').nativeAst,'equal');
  const get=(ir,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],ir);
  const member=get(types.before.ir,memberPath);
  assert.equal(member.kind,'ts.computed_property_signature');
  assert.deepEqual(member.key,{kind:'ts.computed_type_key',identifier:{name:'constructFromSymbol'}});
  assert.equal(member.type.kind,'ts.function');
  assert.equal(member.type.params[0].type.kind,'ts.intersection');
  for(const [suffix,a,b,c,d] of [['',598,700,336,438],['/key',598,619,336,357],['/key/identifier',599,618,337,356],['/type',621,699,359,437]]){
   const p=memberPath+suffix;
   assert.deepEqual(types.before.spans[p],{start:a,end:b});
   assert.deepEqual(types.after.spans[p],{start:c,end:d});
   assert.equal(files['src/types.ts'].slice(a,b),types.code.slice(c,d));
  }
  assert.deepEqual(types.before.ir,types.after.ir);assert.deepEqual(types.before.links,types.after.links);
  assert.ok(!types.before.links.some(l=>l.at.startsWith(memberPath)));
  assert.equal(r.diagnostics.raw.status,'equal');assert.equal(r.graphRoundTrip.status,'equal');
  assert.equal(r.coverage.roots.filter(f=>f.refused).length,0);
  for(const n of [r.nativeEvidence.original,r.nativeEvidence.reprint]) assert.deepEqual(n.counts.bindings,{verified:28,mismatch:0,missing:0,unverified:0});
  for(const file of [...slice.files,slice.metadata])assert.throws(()=>loadRealMap(p=>p===file.path?Buffer.concat([read(p),Buffer.from(' ')]):read(p)),/mismatched pinned bytes/);
});
