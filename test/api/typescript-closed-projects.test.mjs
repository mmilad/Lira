import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { roundTrip } from '@mmilad/lira/typescript';
import { measureClosedProjects, closedProjectFailures } from '../../tools/ts_closed_project_gate.mjs';
import { closedProjects } from '../fixtures/typescript-closed-projects.mjs';

const report=measureClosedProjects();
const project = id=>[...report.positive,...report.negative].find(p=>p.id===id);
const fixture = id=>closedProjects.find(p=>p.id===id);
const original = p=>p.nativeEvidence.original;
const generated = p=>p.nativeEvidence.reprint;
const binding = (r,from,name)=>{const a=r.bindings.filter(b=>b.from===from&&b.name===name);assert.equal(a.length,1);return a[0];};
function span(text,file,expected){const start=text.indexOf(expected);assert.notEqual(start,-1);return {file,start,end:start+expected.length};}
function target(b,expected,path){assert.deepEqual(b.native.declarations,[expected]);assert.deepEqual(b.virtual.declaration,{...expected,path});assert.equal(b.status,'verified');assert.equal(b.relation,'exact');}
const diag=e=>e.diagnostics.map(d=>[d.file,d.code]);

test('three authored positive maps are dependency-closed natively; six maps preserve native diagnostics and strict IR/virtual graph without substitution',()=>{
  assert.equal(report.positive.length,3); assert.equal(report.negative.length,3);
  assert.deepEqual(closedProjectFailures(report),[]);
  for(const p of report.positive){
    assert.deepEqual(p.metadataFiles,['package.json']); assert.equal(p.sourceFiles.length,3);
    assert.deepEqual(p.nativeClosure,{original:true,reprint:true});
    for(const e of [original(p),generated(p)]){assert.equal(e.status,'measured');assert.deepEqual(e.omissions,[]);assert.deepEqual(e.diagnostics,[]);assert.ok(e.edges.every(x=>x.native.status==='resolved'&&p.sourceFiles.includes(x.native.file)));}
  }
  for(const p of [...report.positive,...report.negative]){
    assert.ok(p.files.every(f=>f.roundTrip==='equal'));assert.deepEqual(p.diagnostics.substituted,[]);assert.equal(p.coverage.rootCounts.refusedFiles,0);
    assert.equal(p.graphRoundTrip.status,'equal');assert.equal(p.nativeEvidence.identityEqual,true);assert.equal(p.diagnostics.canonical.status,'equal');
    assert.equal(p.coverage.rootCounts.modeled,p.coverage.fileRoots.reduce((n,f)=>n+f.modeled,0));
    assert.equal(p.coverage.rootCounts.opaque,p.coverage.fileRoots.reduce((n,f)=>n+f.opaque,0));
  }
});
test('typed barrel keeps mixed type/value alias targets and exact original and generated declaration spans',()=>{
  const p=project('typed-barrel'), src=fixture(p.id).files['core.ts'], reprint=roundTrip(src).code;
  assert.deepEqual(p.coverage.files,{modeled:['app.ts','barrel.ts','core.ts'],opaque:[],refused:[]});
  assert.deepEqual(p.coverage.rootCounts,{modeled:7,opaque:0,refusedFiles:0});
  for(const [e,text,shape,measure] of [
    [original(p),src,'export interface Shape {\n  size: number\n}','export function measure(s: Shape): number {\n  return s.size\n}'],
    [generated(p),reprint,'export interface Shape {\n  size: number;\n}','export function measure(s: Shape): number {\n  return s.size;\n}'],
  ]){
    assert.deepEqual(e.counts.edges,{verified:4,mismatch:0,missing:0,unverified:0});
    assert.deepEqual(e.counts.bindings,{verified:4,mismatch:0,missing:0,unverified:0});
    for(const from of ['app.ts','barrel.ts']){
      const value=binding(e,from,'sizeOf'),type=binding(e,from,'Input');assert.equal(value.typeOnly,false);assert.equal(type.typeOnly,true);
      target(value,span(text,'core.ts',measure),'/body/1');target(type,span(text,'core.ts',shape),'/body/0');
    }
  }
});
test('generic callback is closed and type-correct; generic interface bindings report opacity or exact native agreement',()=>{
  const p=project('generic-callback'), source=fixture(p.id).files;
  // Generic interface coverage may improve in the concurrent type milestone.
  // Require exact evidence for either state, rather than freezing known opacity.
  const opaque=p.coverage.files.opaque.includes('types.ts');
  assert.deepEqual(p.coverage.files,opaque?{modeled:['app.ts','ops.ts'],opaque:['types.ts'],refused:[]}:{modeled:['app.ts','ops.ts','types.ts'],opaque:[],refused:[]});
  assert.deepEqual(p.coverage.rootCounts,opaque?{modeled:5,opaque:1,refusedFiles:0}:{modeled:6,opaque:0,refusedFiles:0});
  const originalMap='export function map<T, U>(box: Box<T>, fn: (x: T) => U): U {\n  return fn(box.value)\n}';
  const generatedMap='export function map<T, U>(box: Box<T>, fn: ((p0: T) => U)): U {\n  return fn(box.value);\n}';
  for(const [e,ops,types,expected] of [[original(p),source['ops.ts'],source['types.ts'],originalMap],[generated(p),roundTrip(source['ops.ts']).code,roundTrip(source['types.ts']).code,generatedMap]]){
    assert.deepEqual(e.counts.bindings,opaque?{verified:1,mismatch:0,missing:0,unverified:2}:{verified:3,mismatch:0,missing:0,unverified:0});
    target(binding(e,'app.ts','map'),span(ops,'ops.ts',expected),'/body/1');
    for(const from of ['app.ts','ops.ts']){
      const b=binding(e,from,'Box');assert.equal(b.typeOnly,true);assert.equal(b.native.state,'resolved');
      const declaration=types.includes('value: T;')?'export interface Box<T> {\n  value: T;\n}':'export interface Box<T> {\n  value: T\n}';
      const expectedSpan=span(types,'types.ts',declaration);
      if(opaque){assert.deepEqual(b.native.declarations,[expectedSpan]);assert.equal(b.status,'unverified');assert.equal(b.reason,'virtual-opaque');assert.equal(b.virtual.state,'opaque');assert.equal(b.virtual.declaration,undefined);}
      else target(b,expectedSpan,'/body/0');
    }
  }
});
test('literal NodeNext package metadata and declaration-only dependency are closed for the compiler, with virtual missing declaration mismatch explicit',()=>{
  const p=project('nodenext-declaration'), files=fixture(p.id).files;
  assert.equal(files['package.json'],'{"type":"module"}');assert.deepEqual(p.sourceFiles,['app.mts','contract.d.ts','dep.ts']);
  assert.deepEqual(p.coverage.files,{modeled:p.sourceFiles,opaque:[],refused:[]});assert.deepEqual(p.coverage.rootCounts,{modeled:5,opaque:0,refusedFiles:0});
  for(const [e,dep,contract,expected] of [[original(p),files['dep.ts'],files['contract.d.ts'],'export function twice(x: number): number {\n  return x + x\n}'],[generated(p),roundTrip(files['dep.ts']).code,roundTrip(files['contract.d.ts']).code,'export function twice(x: number): number {\n  return (x + x);\n}']]){
    assert.deepEqual(e.files,[{file:'app.mts',kind:'ts',format:'esm'},{file:'contract.d.ts',kind:'ts',format:'esm'},{file:'dep.ts',kind:'ts',format:'esm'},{file:'package.json',kind:'package'}]);
    assert.deepEqual(e.compiler,{typescript:'5.9.3',module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,lib:['lib.es2022.d.ts'],verbatimModuleSyntax:true,allowImportingTsExtensions:false,fixed:{noEmit:true,skipLibCheck:true,types:[],allowJs:false}});
    assert.deepEqual(e.counts.edges,{verified:1,mismatch:1,missing:0,unverified:0});assert.deepEqual(e.counts.bindings,{verified:1,mismatch:1,missing:0,unverified:0});
    target(binding(e,'app.mts','twice'),span(dep,'dep.ts',expected),'/body/0');
    const b=binding(e,'app.mts','read');assert.equal(b.native.state,'resolved');assert.deepEqual(b.native.declarations,[span(contract,'contract.d.ts','export declare function read(x: number): number;')]);
    assert.equal(b.virtual.state,'edge-unresolved');assert.equal(b.status,'mismatch');assert.equal(b.reason,'virtual-edge-unresolved');assert.equal(b.virtual.declaration,undefined);
    const edge=e.edges.find(x=>x.specifier==='./contract.js');assert.equal(edge.native.file,'contract.d.ts');assert.equal(edge.native.mode,'esm');assert.equal(edge.virtual.status,'missing');
  }
});
test('deliberately missing and decoy controls refuse false links; wrong generic callback stays closed but invalid',()=>{
  for(const id of ['barrel-missing','barrel-decoy']){
    const p=project(id);assert.deepEqual(p.nativeClosure,{original:false,reprint:false});
    for(const e of [original(p),generated(p)]){
      assert.deepEqual(diag(e),[['barrel.ts',2307],['barrel.ts',2307]]);assert.equal(e.omissions.length,2);
      const edges=e.edges.filter(x=>x.specifier==='./core.js');assert.equal(edges.length,2);assert.ok(edges.every(x=>x.native.status==='missing'&&x.virtual.status==='missing'&&x.native.file===undefined));
      assert.ok(e.bindings.every(b=>b.native.declarations.length===0&&b.virtual.declaration===undefined&&b.status!=='verified'));
    }
  }
  const invalid=project('generic-invalid');assert.deepEqual(invalid.nativeClosure,{original:true,reprint:true});assert.equal(invalid.expectedValid,false);
  assert.deepEqual(diag(original(invalid)),[['app.ts',2322]]);assert.deepEqual(diag(generated(invalid)),[['app.ts',2322]]);
  assert.equal(invalid.diagnostics.canonical.status,'equal');
});
test('report CLI outputs deterministic authored maps, with no external fetch or fabricated readiness',()=>{
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const r=spawnSync(process.execPath,['tools/ts_closed_project_gate.mjs'],{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024});
  assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),JSON.parse(JSON.stringify({...report,failures:[]})));
  const modified=structuredClone(report);modified.positive[0].nativeClosure.original=false;
  assert.match(closedProjectFailures(modified).join('\n'),/native closure differs/);
});
