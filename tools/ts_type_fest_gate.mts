// @ts-nocheck
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import {compareNativeImports,roundTrip} from '../api/typescript.mts';
import {importTypeScript} from './bidirectional/import.mts';
import {checkManifest,gitBlobSha,sha256,rawUrl,measureProject} from './ts_project_gate.mjs';
import {cacheFile} from './ts_real_closed_gate.mjs';

const manifestPath=fileURLToPath(new URL('../test/frozen/typescript-closed-type-fest.json',import.meta.url));
const freeze=o=>{if(o&&typeof o==='object'){for(const v of Object.values(o))freeze(v);Object.freeze(o);}return o;};
const safe=p=>typeof p==='string'&&/^[\w.-]+(\/[\w.-]+)*$/.test(p)&&p.split('/').every(s=>s!=='.'&&s!=='..'&&!s.endsWith('.')&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s));
export function validateTypeFestManifest(m){
  const checked=checkManifest(m);
  if(checked.slices.length!==1)throw Error('Expected one type-fest slice');
  const s=checked.slices[0];
  if(s.repository!=='sindresorhus/type-fest'||s.commit!=='68469722a9521122b6cb40376c4c4544aef28228')throw Error('Unexpected upstream pin');
  if(s.metadata?.path!=='package.json'||s.license.path!=='license-mit'||s.license.spdx!=='MIT'||s.alternativeLicense?.path!=='license-cc0'||s.alternativeLicense.spdx!=='CC0-1.0')throw Error('Unexpected metadata or license path');
  if(s.compiler.packageType!=='commonjs'||JSON.stringify(s.compiler.lib)!==JSON.stringify(['lib.es2022.d.ts']))throw Error('Unexpected compiler profile');
  if(s.entry!=='source/merge.d.ts'||s.files.length!==4||!s.files.some(f=>f.path===s.entry)||s.omitted.length)throw Error('Unexpected closed source map');
  const seen=new Set();
  for(const f of [s.license,s.alternativeLicense,s.metadata,...s.files]){
    if(!safe(f.path)||seen.has(f.path.toLowerCase()))throw Error('Unsafe or duplicate path');seen.add(f.path.toLowerCase());
    if(!Number.isSafeInteger(f.bytes)||f.bytes<=0||!/^[a-f0-9]{40}$/.test(f.gitBlob??'')||!/^[a-f0-9]{64}$/.test(f.sha256??''))throw Error('Invalid byte/hash pin');
  }
  return freeze(structuredClone(s));
}
export const slice=validateTypeFestManifest(JSON.parse(readFileSync(manifestPath,'utf8')));
const entries=[slice.license,slice.alternativeLicense,slice.metadata,...slice.files];
const compiler={module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,lib:slice.compiler.lib,verbatimModuleSyntax:false};
function verified(e,b){
  if(!Buffer.isBuffer(b)||b.length!==e.bytes||gitBlobSha(b)!==e.gitBlob||sha256(b)!==e.sha256)throw Error('Missing or mismatched pinned bytes: '+e.path);
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
}
export function loadTypeFestMap(read){
  const map=Object.fromEntries(entries.map(e=>[e.path,verified(e,read(e.path))]));
  const metadata=JSON.parse(map['package.json']);
  if(metadata.name!=='type-fest'||metadata.version!=='4.41.0'||metadata.license!=='(MIT OR CC0-1.0)'||('type' in metadata&&metadata.type!=='commonjs'))throw Error('Unexpected literal package metadata');
  if(!map['license-mit'].startsWith('MIT License')||!map['license-cc0'].includes('CC0'))throw Error('Unexpected license text');
  delete map['license-mit'];delete map['license-cc0'];return map;
}
const expected=[['OmitIndexSignature','source/omit-index-signature.d.ts',3268,3431],['PickIndexSignature','source/pick-index-signature.d.ts',1061,1224],['Simplify','source/simplify.d.ts',2276,2342]];
const summarize=r=>r.status==='measured'?{status:r.status,files:r.files,compiler:r.compiler,counts:r.counts,edges:r.edges,bindings:r.bindings,nativeOnly:r.nativeOnly,virtualOnly:r.virtualOnly,omissions:r.omissions,diagnostics:r.diagnostics}:{status:r.status,issues:r.issues};
const identity=r=>JSON.stringify({files:r.files,compiler:r.compiler,counts:r.counts,edges:r.edges.map(e=>[e.from,e.specifier,e.kind,e.typeOnly,e.native.status,e.native.file,e.virtual.status,e.virtual.to,e.status,e.reason]),bindings:r.bindings.map(b=>[b.from,b.name,b.imported,b.typeOnly,b.native.state,b.native.declarations.map(d=>d.file),b.virtual.state,b.virtual.declaration?.file,b.virtual.declaration?.path,b.status,b.reason,b.relation]),nativeOnly:r.nativeOnly,virtualOnly:r.virtualOnly});
function closure(r,files){
  if(r.status!=='measured'||r.omissions.length||r.diagnostics.length||r.edges.length!==3||r.edges.some(e=>e.from!==slice.entry||e.native.status!=='resolved'))return false;
  const reached=new Set([slice.entry,...r.edges.map(e=>e.native.file)]);
  return reached.size===Object.keys(files).length&&Object.entries(files).every(([f,s])=>{
    const pre=ts.preProcessFile(s,true,true);return reached.has(f)&&!pre.referencedFiles.length&&!pre.typeReferenceDirectives.length&&pre.importedFiles.every(i=>r.edges.some(e=>e.from===f&&e.specifier===i.fileName));
  });
}
function spans(r,files,original){
  if(r.status!=='measured'||r.bindings.length!==expected.length)return false;
  return expected.every(([name,file,start,end])=>{
    const b=r.bindings.find(b=>b.from===slice.entry&&b.name===name);
    const sf=ts.createSourceFile(file,files[file],ts.ScriptTarget.ES2022,true), d=sf.statements.find(d=>ts.isTypeAliasDeclaration(d)&&d.name.text===name);
    if(!d||!b||b.native.state!=='resolved'||b.native.declarations.length!==1)return false;
    const actual=b.native.declarations[0];return actual.file===file&&actual.start===d.getStart(sf)&&actual.end===d.end&&(!original||actual.start===start&&actual.end===end);
  });
}
function declarationParity(r,files,original){
  if(!closure(r,files)||!spans(r,files,original)||r.virtual.reachable.length||r.virtual.links.length!==3)return false;
  if(r.counts.edges.verified!==3||r.counts.bindings.verified!==3)return false;
  return r.edges.every(e=>e.status==='verified'&&e.typeOnly&&e.virtual.declarationOnly===true&&e.virtual.to===e.native.file)
    &&r.virtual.edges.every(e=>e.declarationOnly===true&&e.lane==='type'&&e.resolutionMode==='cjs')
    &&r.virtual.links.every(l=>l.declarationOnly===true&&l.lane==='type')
    &&r.bindings.every(b=>b.status==='verified'&&b.typeOnly&&b.relation==='exact'&&b.virtual.declarationOnly===true&&b.native.declarations.length===1
      &&b.matched?.file===b.native.declarations[0].file&&b.matched?.start===b.native.declarations[0].start&&b.matched?.end===b.native.declarations[0].end
      &&b.virtual.declaration?.file===b.matched.file&&b.virtual.declaration?.start===b.matched.start&&b.virtual.declaration?.end===b.matched.end);
}
export function measureTypeFest(read){
  const {'package.json':metadata,...files}=loadTypeFestMap(read);const gate=measureProject(files,{compiler:slice.compiler,omitted:[]});
  const original=compareNativeImports({files:{...files,'package.json':metadata},compiler});const generated={},roots=[];
  for(const [name,source] of Object.entries(files)){
    const parsed=importTypeScript(source),trip=roundTrip(source),body=parsed.ir?.body??[],opaque=body.filter(n=>n.op==='opaque').length;
    const refused=!parsed.ir||!trip.ok||typeof trip.code!=='string';roots.push({file:name,modeled:body.length-opaque,opaque,refused});if(!refused)generated[name]=trip.code;
  }
  const reprint=roots.some(r=>r.refused)?null:compareNativeImports({files:{...generated,'package.json':metadata},compiler});const failures=[];
  if(gate.files.some(f=>f.roundTrip!=='equal')||gate.diagnostics.substituted.length||roots.some(r=>r.refused))failures.push('strict roundtrip or refusal');
  if(gate.diagnostics.canonical.status!=='equal'||gate.graphRoundTrip.status!=='equal')failures.push('diagnostic or virtual graph drift');
  const nativeClosure={original:closure(original,files),reprint:!!reprint&&closure(reprint,generated)};
  if(!nativeClosure.original||!nativeClosure.reprint)failures.push('native dependency closure or zero diagnostics not established');
  const spanParity={original:spans(original,files,true),reprint:!!reprint&&spans(reprint,generated,false)};
  if(!spanParity.original||!spanParity.reprint)failures.push('native target/span mismatch');
  if(original.status!=='measured'||reprint?.status!=='measured'||identity(original)!==identity(reprint))failures.push('native/virtual evidence changed on reprint');
  const explicit=source=>compareNativeImports({files:{...source,'package.json':metadata},entry:slice.entry,compiler,resolution:'NodeNext-declarations'});
  const optOriginal=explicit(files),optReprint=reprint?explicit(generated):null;
  const optParity={original:declarationParity(optOriginal,files,true),reprint:!!optReprint&&declarationParity(optReprint,generated,false)};
  if(!optParity.original||!optParity.reprint)failures.push('explicit declaration-only edge/binding/closure mismatch');
  if(optOriginal.status!=='measured'||optReprint?.status!=='measured'||identity(optOriginal)!==identity(optReprint))failures.push('explicit native/virtual evidence changed on reprint');
  if([original,reprint].some(r=>r?.counts?.edges?.mismatch!==3||r?.counts?.bindings?.mismatch!==3))failures.push('legacy mismatch baseline changed');
  const evidence=r=>r?{...summarize(r),runtimeReachable:r.virtual?.reachable??null}:null;
  return {id:slice.id,repository:slice.repository,commit:slice.commit,license:slice.license,alternativeLicense:slice.alternativeLicense,metadata:slice.metadata,compiler,entry:slice.entry,coverage:{...gate.coverage,roots},files:gate.files,diagnostics:gate.diagnostics,graphRoundTrip:gate.graphRoundTrip,nativeClosure,spanParity,nativeEvidence:{original:summarize(original),reprint:reprint?summarize(reprint):null},resolutionEvidence:{legacy:{original:evidence(original),reprint:evidence(reprint)},'NodeNext-declarations':{parity:optParity,original:evidence(optOriginal),reprint:evidence(optReprint)}},failures,limitations:['Static declaration-only transitive dependency map, not all type-fest. Legacy mismatches remain measured; explicit opt-in verifies declaration links, not runtime providers or default readiness. No external runtime execution.']};
}
export async function fetchTypeFest(cache){
  for(const e of entries)cacheFile(cache,e.path);
  for(const e of entries){
    const dest=cacheFile(cache,e.path);try{verified(e,readFileSync(dest));continue;}catch(error){if(error.code!=='ENOENT')throw error;}
    const res=await fetch(rawUrl(slice,e.path),{redirect:'error'});if(!res.ok)throw Error('Fetch failed: '+e.path);const bytes=Buffer.from(await res.arrayBuffer());verified(e,bytes);
    cacheFile(cache,e.path);mkdirSync(path.dirname(dest),{recursive:true});cacheFile(cache,e.path);writeFileSync(dest,bytes,{flag:'wx'});
  }
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const [cmd,cache]=process.argv.slice(2);if(!cache||!['fetch','measure'].includes(cmd))throw Error('Usage: node tools/ts_type_fest_gate.mts fetch|measure <cache directory>');
  if(cmd==='fetch')await fetchTypeFest(cache);else {const r=measureTypeFest(p=>readFileSync(cacheFile(cache,p)));console.log(JSON.stringify(r,null,2));if(r.failures.length)process.exitCode=1;}
}
