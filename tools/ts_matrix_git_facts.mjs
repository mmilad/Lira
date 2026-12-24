// Invocation-local, read-only historical facts for the declared-evidence matrix.
// This is not a trusted attestation. No catalog command is executable.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstatSync} from 'node:fs';
import {isAbsolute} from 'node:path';
const SHA=/^[a-f0-9]{40}$/;
const MAX_OBJECT=4*1024*1024;
const MAX_BATCH=16*1024*1024;
const MAX_TOTAL=64*1024*1024;
const MAX_REQUESTS=2048;
const MAX_ANCESTRY=8*1024*1024;
export const historicalSha=value=>typeof value==='string'&&value.length===40&&SHA.test(value);
export const historicalPath=value=>typeof value==='string'&&value.length>0&&value.length<=512&&!/[^\w./-]/.test(value)&&value.split('/').every(s=>s!==''&&s!=='.'&&s!=='..');
const objectKey=(commit,path)=>`${commit}:${path}`;
const fail=message=>{throw Error(`Historical Git evidence: ${message}`);};
function platformEnv(){return Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|HOMEDRIVE|HOMEPATH|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(k)));}
function git(root,args,{input,maxBuffer=MAX_BATCH}={}){
  const r=spawnSync('git',args,{cwd:root,env:{...platformEnv(),GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},input,windowsHide:true,maxBuffer,timeout:30000});
  if(r.status!==0||r.error||r.signal||r.stderr.length)fail('read failed');
  return r.stdout;
}
function head(root){
  // Grafts can rewrite ancestry even without replace refs. Check the actual
  // Git common-directory path (also in linked worktrees), not a guessed .git.
  const text=git(root,['rev-parse','--path-format=absolute','--verify','HEAD','--git-path','info/grafts'],{maxBuffer:8192}).toString('utf8');
  const parts=text.split('\n');if(parts.length!==3||parts[2]!==''||!isAbsolute(parts[0])||!historicalSha(parts[1]))fail('invalid HEAD/graft path');
  try{lstatSync(parts[0]);}catch(e){if(e.code==='ENOENT')return parts[1];fail('graft path unavailable');}
  fail('graft file present');
}
function lines(buffer){if(!Buffer.isBuffer(buffer)||buffer.length===0||buffer.at(-1)!==10)fail('malformed line response');const text=buffer.toString('ascii');if(!/^[\x20-\x7e\n]+$/.test(text)||buffer.some(b=>b>127))fail('non-ASCII protocol data');return text.slice(0,-1).split('\n');}
function header(line){const match=/^([a-f0-9]{40}) (commit|tree|blob|tag) (0|[1-9][0-9]*)$/.exec(line);if(!match)fail('invalid object header');const size=Number(match[3]);if(!Number.isSafeInteger(size))fail('invalid object size');return {oid:match[1],type:match[2],size};}
// --batch-check returns ordered responses; unknown objects explicitly say
// '<exact request> missing'. Any other protocol outcome is not evidence.
export function parseHistoricalChecks(buffer,requests){
  const result=lines(buffer);if(result.length!==requests.length)fail('wrong check response count');
  return result.map((line,i)=>line===`${requests[i]} missing`?null:header(line));
}
// --batch emits an ASCII header, exactly N uninterpreted bytes, then LF.
// Parse framing before decoding content, verify each actual Git blob hash,
// and reject unrequested objects, truncation, duplicate or trailing frames.
export function parseHistoricalBlobs(buffer,expected){
  if(!Buffer.isBuffer(buffer)||buffer.length>MAX_BATCH)fail('invalid blob batch size');
  let position=0;const out=new Map();
  for(const item of expected){
    const newline=buffer.indexOf(10,position);if(newline<position||newline-position>128)fail('missing blob header');
    const raw=buffer.subarray(position,newline);if(raw.some(b=>b>127))fail('invalid blob header bytes');const actual=header(raw.toString('ascii'));
    if(actual.type!=='blob'||actual.oid!==item.oid||actual.size!==item.size||actual.size>MAX_OBJECT||out.has(actual.oid))fail('unexpected blob frame');
    position=newline+1;const end=position+actual.size;if(end>=buffer.length||buffer[end]!==10)fail('truncated blob frame');
    const bytes=buffer.subarray(position,end),hash=createHash('sha1').update(`blob ${actual.size}\0`).update(bytes).digest('hex');if(hash!==actual.oid)fail('blob bytes do not match object ID');
    out.set(actual.oid,bytes.toString('utf8'));position=end+1;
  }
  if(position!==buffer.length)fail('trailing blob frames');return out;
}
function requestInput(values){if(values.length>MAX_REQUESTS)fail('too many object requests');return values.join('\n')+'\n';}
// Exact SHA and path selectors only. This snapshot is internal to one
// invocation; mutable working-file checks stay with the matrix validator.
export function readHistoricalFacts(root,commitIds,paths,{expectedHead}={}){
  if(expectedHead!==undefined&&!historicalSha(expectedHead))fail('unsafe expected HEAD');
  const ids=[...new Set(commitIds)],keys=[...new Set(paths.map(({commit,path})=>{if(!historicalSha(commit)||!historicalPath(path))fail('unsafe object selector');return objectKey(commit,path);}))];
  if(ids.some(id=>!historicalSha(id)))fail('unsafe commit selector');
  if(ids.length+keys.length>MAX_REQUESTS)fail('too many object requests');
  const snapshot=head(root);if(expectedHead!==undefined&&snapshot!==expectedHead)fail('HEAD does not match expected commit');
  const history=lines(git(root,['rev-list',snapshot],{maxBuffer:MAX_ANCESTRY}));
  if(history.some(id=>!historicalSha(id))||!history.includes(snapshot)||new Set(history).size!==history.length)fail('invalid ancestry list');
  const ancestors=new Set(history),requests=[...ids,...keys];
  const checked=requests.length?parseHistoricalChecks(git(root,['cat-file','--batch-check'],{input:requestInput(requests),maxBuffer:2*1024*1024}),requests):[];
  const commits=new Set(ids.filter((id,i)=>checked[i]?.oid===id&&checked[i].type==='commit'&&ancestors.has(id)));
  const resolved=new Map(),wanted=new Map();
  for(let i=0;i<keys.length;i++){
    const key=keys[i],item=checked[ids.length+i];
    if(!commits.has(key.slice(0,40))||item?.type!=='blob'||item.size>MAX_OBJECT)continue;
    resolved.set(key,item.oid);const previous=wanted.get(item.oid);if(previous&&previous.size!==item.size)fail('inconsistent blob size');wanted.set(item.oid,item);
  }
  const blobs=new Map();let pending=[],bytes=0,total=0;
  function flush(){if(!pending.length)return;for(const [id,content]of parseHistoricalBlobs(git(root,['cat-file','--batch'],{input:requestInput(pending.map(x=>x.oid)),maxBuffer:MAX_BATCH}),pending))blobs.set(id,content);pending=[];bytes=0;}
  for(const item of wanted.values()){
    const frame=item.size+128;total+=frame;if(total>MAX_TOTAL)fail('aggregate blob budget exceeded');if(bytes+frame>MAX_BATCH)flush();pending.push(item);bytes+=frame;
  }
  flush();
  function assertUnchanged(){if(head(root)!==snapshot)fail('HEAD changed during validation');}
  return {exists:id=>commits.has(id),file:(id,path)=>{const oid=resolved.get(objectKey(id,path));return oid===undefined?null:{oid,content:blobs.get(oid)};},assertUnchanged};
}
