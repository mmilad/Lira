// Read-only preflight for the two fixed real-corpus receipt modes.
// Called only after the parent validates this helper and its gate/manifest
// Git blobs. No fetch, compiler program, upstream execution or test runs here.
import { readFileSync, lstatSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkManifest, loadSlice, gitBlobSha, sha256 } from './ts_project_gate.mjs';
import { cacheFile, slice as realSlice, loadRealMap } from './ts_real_closed_gate.mjs';

const modes=Object.freeze({'frozen-six':'LIRA_FROZEN_CACHE','date-fns-closed':'LIRA_REAL_CLOSED_CACHE'});
const fail=message=>{throw Error(message);};

// The local operator supplies a designated cache directory through only the
// fixed key. Reject relative/noncanonical paths, filesystem roots, UNC/device
// paths, and line/control characters. cacheFile also checks every existing
// ancestor and leaf for symlink/junction traversal. This is read-only and
// assumes no hostile concurrent filesystem mutation, as the real cache gate.
function cacheRoot(key) {
  const given=process.env[key];
  if(!given)fail('Required cache environment is absent: '+key);
  if(!path.isAbsolute(given)||path.resolve(given)!==given||path.parse(given).root===given||given.startsWith('\\')||given.startsWith('//')||/[\x00-\x1f\x7f]/.test(given))fail('Unsafe cache root: '+key);
  let st;try{st=lstatSync(given);}catch{fail('Missing cache root: '+key);}
  if(!st.isDirectory()||st.isSymbolicLink())fail('Unsafe cache root: '+key);
  return given;
}
function pinnedBytes(root,relative,entry,role) {
  let dest, bytes;
  // Do not leak the machine-specific root in an exception or receipt.
  try{
    dest=cacheFile(root,relative);
    const st=lstatSync(dest);
    if(!st.isFile()||st.isSymbolicLink())fail('Not a regular file');
    // Frozen license records have only a Git blob pin. Bound that read before
    // hashing; source/real metadata/license files have exact byte counts.
    if(entry.bytes===undefined?st.size>1024*1024:st.size!==entry.bytes)fail('Invalid size');
    bytes=readFileSync(dest);
  }catch{fail('Missing, unsafe or wrong-size pinned cache entry: '+relative);}
  const gitBlob=gitBlobSha(bytes),sha=sha256(bytes);
  if(gitBlob!==entry.gitBlob||(entry.bytes!==undefined&&entry.bytes!==bytes.length)||(entry.sha256!==undefined&&entry.sha256!==sha))fail('Mismatched pinned cache bytes: '+relative);
  return {bytes,pin:{path:relative,role,bytes:bytes.length,gitBlob,sha256:sha}};
}
function frozen(root) {
  const m=checkManifest(JSON.parse(readFileSync(new URL('../test/frozen/typescript-slices.json',import.meta.url),'utf8')));
  if(m.slices.length!==3||m.slices.reduce((n,s)=>n+s.files.length,0)!==6)fail('Unexpected frozen slice count');
  const pins=[];
  for(const s of m.slices) {
    const base=s.id+'/'+s.commit+'/';
    const license=pinnedBytes(root,base+s.license.path,s.license,'license');
    pins.push(license.pin);
    const files=new Map();
    for(const f of s.files){const got=pinnedBytes(root,base+f.path,f,'source');pins.push(got.pin);files.set(f.path,got.bytes);}
    // The existing frozen gate separately verifies all source hash/length
    // pins and strict UTF-8. Its loader does not include license bytes, which
    // were verified against the pinned Git object above.
    if(loadSlice(s,p=>files.get(p)).refused.length)fail('Frozen source verification refused');
  }
  return pins;
}
function real(root) {
  const pins=[],files=new Map();
  for(const [role,entry]of [['license',realSlice.license],['metadata',realSlice.metadata],...realSlice.files.map(f=>['source',f])]){
    const got=pinnedBytes(root,entry.path,entry,role);pins.push(got.pin);files.set(entry.path,got.bytes);
  }
  // Existing closure loader verifies full pins, exact metadata type/name/
  // license and license text. Does not compile, fetch or run source.
  loadRealMap(p=>files.get(p));
  return pins;
}
export function cacheEvidence(mode) {
  if(!Object.hasOwn(modes,mode))fail('Unsupported fixed cache mode');
  const envKey=modes[mode],root=cacheRoot(envKey);
  const entries=mode==='frozen-six'?frozen(root):real(root);
  return {mode,envKey,entries,inputDigest:sha256(Buffer.from(JSON.stringify(entries))),digestAlgorithm:'sha256 of JSON pinned byte observations in manifest order'};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  if(process.argv.length===3){
    try{console.log(JSON.stringify(cacheEvidence(process.argv[2])));}
    catch(e){console.error(e.message);process.exitCode=1;}
  }else{console.error('Expected exactly one fixed cache mode');process.exitCode=2;}
}
