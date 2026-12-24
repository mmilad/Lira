import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import {compareNativeImports,roundTrip} from '../api/typescript.mjs';
import {importTypeScript} from './bidirectional/import.mjs';
import {checkManifest,gitBlobSha,sha256,rawUrl,measureProject} from './ts_project_gate.mjs';

const manifestPath=fileURLToPath(new URL('../test/frozen/typescript-closed-real.json',import.meta.url));
export const slice=Object.freeze(checkManifest(JSON.parse(readFileSync(manifestPath,'utf8'))).slices[0]);
const entries=[slice.license,slice.metadata,...slice.files];
const compiler={module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,lib:slice.compiler.lib,verbatimModuleSyntax:false};
function verified(entry,bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length!==entry.bytes||gitBlobSha(bytes)!==entry.gitBlob||sha256(bytes)!==entry.sha256)throw Error('Missing or mismatched pinned bytes: '+entry.path);
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
}
export function loadRealMap(read){
  const texts=Object.fromEntries(entries.map(e=>[e.path,verified(e,read(e.path))]));
  const metadata=JSON.parse(texts['package.json']);
  if(metadata.type!==slice.compiler.packageType||metadata.license!==slice.license.spdx||metadata.name!=='date-fns')throw Error('Unexpected package metadata');
  if(!texts[slice.license.path].startsWith('MIT License'))throw Error('Unexpected license');
  delete texts[slice.license.path];return texts;
}
const identity=r=>JSON.stringify({files:r.files,compiler:r.compiler,edges:r.edges.map(e=>[e.from,e.specifier,e.kind,e.typeOnly,e.native.status,e.native.file,e.virtual.status,e.virtual.to,e.status,e.reason]),bindings:r.bindings.map(b=>[b.from,b.name,b.imported,b.typeOnly,b.native.state,b.native.declarations.map(d=>d.file),b.native.module,b.virtual.state,b.virtual.declaration?.file,b.virtual.declaration?.path,b.virtual.module,b.status,b.reason,b.relation]),nativeOnly:r.nativeOnly.map(b=>[b.from,b.name,b.native.state,b.native.declarations.map(d=>d.file),b.status,b.reason]),virtualOnly:r.virtualOnly,counts:r.counts});
function closure(r,files){
  if(r.status!=='measured'||r.omissions.length||r.diagnostics.some(d=>d.category==='error')||r.edges.some(e=>e.native.status!=='resolved'))return false;
  const reached=new Set([slice.entry]);let changed=true;
  while(changed){changed=false;for(const e of r.edges){if(reached.has(e.from)&&!reached.has(e.native.file)){reached.add(e.native.file);changed=true;}}}
  // No disconnected roots, no implicit triple-slash file/type dependencies.
  return Object.keys(files).every(f=>{
    const pre=ts.preProcessFile(files[f],true,true);
    return reached.has(f)&&!pre.referencedFiles.length&&!pre.typeReferenceDirectives.length&&pre.importedFiles.every(i=>r.edges.some(e=>e.from===f&&e.specifier===i.fileName));
  })&&reached.size===Object.keys(files).length;
}
export function measureRealClosed(read){
  const {'package.json':metadata,...files}=loadRealMap(read);
  const gate=measureProject(files,{compiler:slice.compiler,omitted:[]});
  const original=compareNativeImports({files:{...files,'package.json':metadata},compiler});
  const generated={}, roots=[];
  for(const name of Object.keys(files).sort()){
    const parsed=importTypeScript(files[name]),trip=roundTrip(files[name]);
    const body=parsed.ir?.body??[],opaque=body.filter(n=>n.op==='opaque').length;
    roots.push({file:name,modeled:body.length-opaque,opaque,refused:!parsed.ir||!trip.ok||typeof trip.code!=='string'});
    if(!roots.at(-1).refused)generated[name]=trip.code;
  }
  const reprint=roots.some(r=>r.refused)?null:compareNativeImports({files:{...generated,'package.json':metadata},compiler});
  const check=(r,f)=>r&&closure(r,f);
  const failures=[];
  if(gate.files.some(f=>f.roundTrip!=='equal')||gate.diagnostics.substituted.length||roots.some(r=>r.refused))failures.push('strict roundtrip or refusal');
  if(gate.diagnostics.canonical.status!=='equal'||gate.graphRoundTrip.status!=='equal')failures.push('diagnostic or virtual graph drift');
  if(!check(original,files)||!check(reprint,generated))failures.push('native closure or zero errors not established');
  if(original.status!=='measured'||reprint?.status!=='measured'||identity(original)!==identity(reprint))failures.push('native evidence identity changed');
  if(original.status==='measured'&&reprint?.status==='measured') {
    const binding=r=>r.bindings.find(b=>b.from===slice.entry&&b.name==='toDate');
    const orig=binding(original),next=binding(reprint),target='src/toDate/index.ts';
    const exact=b=>b?.status==='verified'&&b.relation==='exact'&&b.matched?.file===target;
    if(!exact(orig)||!exact(next)||orig.matched.start!==1630||orig.matched.end!==1942||!generated[target]?.slice(next.matched.start,next.matched.end).startsWith('export function toDate'))failures.push('expected native toDate declaration/span not preserved');
  }
  return {id:slice.id,repository:slice.repository,commit:slice.commit,license:slice.license,metadata:slice.metadata,compiler,entry:slice.entry,coverage:{...gate.coverage,roots},files:gate.files,diagnostics:gate.diagnostics,graphRoundTrip:gate.graphRoundTrip,nativeClosure:{original:!!check(original,files),reprint:!!check(reprint,generated)},nativeEvidence:{original,reprint},failures,limitations:['Static source-only transitive relative-import closure, not the entire date-fns package. No third-party execution. Modeled roots may contain opaque children. Raw AST differences reported separately. Native compiler closure does not certify virtual bindings or runtime semantics.']};
}
export async function fetchRealClosed(cache){
  for(const e of entries){const res=await fetch(rawUrl(slice,e.path),{redirect:'error'});if(!res.ok)throw Error('Fetch failed: '+e.path);const bytes=Buffer.from(await res.arrayBuffer());verified(e,bytes);const dest=path.join(cache,e.path);mkdirSync(path.dirname(dest),{recursive:true});writeFileSync(dest,bytes);}
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const [cmd,cache]=process.argv.slice(2);if(!cache||!['fetch','measure'].includes(cmd))throw Error('Usage: node tools/ts_real_closed_gate.mjs fetch|measure <cache directory>');
  if(cmd==='fetch')await fetchRealClosed(cache);else {const r=measureRealClosed(p=>readFileSync(path.join(cache,p)));console.log(JSON.stringify(r,null,2));if(r.failures.length)process.exitCode=1;}
}
