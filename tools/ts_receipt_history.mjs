import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

// Fixed user-owned, reviewed develop before grouped/nested declarations.
export const historicalCommit='bd9672b33d1e61225b8c4c94ff8612338e51ed93';
const tree='4b9374940e4d01c75f8c0e03c049095c8984a8fa';
export const cacheKey='LIRA_HISTORICAL_NPM_CACHE';
const root=fileURLToPath(new URL('../',import.meta.url));
const files=Object.freeze({
  'package.json':'c1699dbf7dfa59a6ea9b781db550fd9483f79c51',
  'package-lock.json':'bb61d999bd5b3d6791438b8169907da03572b292',
  'tools/bidirectional/binding-leaves.mjs':'f077a269bdaf9f5889f68974cea580f29e0b5790',
  'tools/bidirectional/compiler.mjs':'831b05d59303e6d1b65a97a5c29d6a2a09613e57',
  'tools/bidirectional/dsl.mjs':'fa096015acd15184ed9e446120127405991b57f3',
  'tools/bidirectional/equal.mjs':'94e7556675b7786858b7b65ca55174ae35b57fd4',
  'tools/bidirectional/import.mjs':'c40ce8f318e821ac2f87b451849ee26b404b299d',
  'tools/bidirectional/index.mjs':'fa7cabbb870c01d7d859a961c502d69755b7ac5b',
  'tools/bidirectional/inspect.mjs':'bcc63e8cebdab7cfd15865311e20fde569a7cd61',
  'tools/bidirectional/issues.mjs':'102feb252554ad36836a16e56c5e2ad3a6b2be85',
  'tools/bidirectional/module-spelling.mjs':'074254dea86c85330f0b72ef01c651f1775e913c',
  'tools/bidirectional/native-type-literals.mjs':'e5877f0916421cc67275cff4982fe865f3cb8cc2',
  'tools/bidirectional/platform.mjs':'1ec8da148a136357628c73038f9faf43f37d3375',
  'tools/bidirectional/value.mjs':'c57f957eadedd1be016f4f927ccb5d27cb3cb452',
  'tools/emitters.mjs':'f5e3a91bfda7042148f64bbfb4fc641467ab72cb',
  'tools/keywords.mjs':'1623c907b1fb6f606f4dbc8eab4fe58b1fe0df4c',
  'tools/lira_parser.mjs':'9b75c63b40e2b266e06630f8fd3b940e21d9967f',
  'tools/lira_semantics.mjs':'fb169ae5d7178fa5c98e0704908504753b78f470',
  'tools/semantics/flow.mjs':'60ca2ebebd89e18e9a7a16ffe3572e8294d40654',
  'tools/semantics/init_order.mjs':'74dcdb994f9f90d419511e0ecf324e0e748660a4',
});
const fail=message=>{throw Error(message);};
const env=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(k)));
function git(args){const r=spawnSync('git',args,{cwd:root,env:{...env(),GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},windowsHide:true,timeout:30000,maxBuffer:4*1024*1024});if(r.status!==0||r.error||r.signal)fail('Historical Git read failed: '+args[0]);return r.stdout;}
function blobHash(bytes){return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');}
function fixedHistory(){
  git(['merge-base','--is-ancestor',historicalCommit,'HEAD']);
  if(git(['rev-parse',historicalCommit+'^{tree}']).toString().trim()!==tree)fail('Historical tree differs');
  return Object.entries(files).map(([name,blob])=>{
    const entry=git(['ls-tree',historicalCommit,'--',name]).toString().trim();
    if(entry!==`100644 blob ${blob}\t${name}`)fail('Historical source path or mode differs: '+name);
    const bytes=git(['cat-file','blob',blob]);if(blobHash(bytes)!==blob)fail('Historical source bytes differ: '+name);
    return {name,blob,bytes};
  });
}
function cacheRoot(){const p=process.env[cacheKey];if(!p)fail('Required historical cache environment absent: '+cacheKey);
  if(!path.isAbsolute(p)||path.resolve(p)!==p||p===path.parse(p).root||p.startsWith('\\')||p.startsWith('//')||/[\x00-\x1f\x7f]/.test(p))fail('Unsafe historical cache root');
  try {for(let at=p;;at=path.dirname(at)){const st=lstatSync(at);if(!st.isDirectory()||st.isSymbolicLink())fail('Unsafe cache ancestor');if(at===path.dirname(at))break;}}catch{fail('Missing or unsafe historical cache root');}
  return p;
}
// Copy only the five content-addressed tarballs named by the immutable
// historical lockfile. No index, loose metadata, log or unrelated cache
// contents enter the disposable installation. Source cache is read-only.
function copyPinnedCache(source,dest,lock){
  const pins=Object.entries(lock.packages).filter(([name])=>name);
  if(pins.length!==5)fail('Unexpected historical dependency count');
  let total=0;
  return pins.map(([name,value])=>{
    const integrity=value.integrity;
    if(typeof integrity!=='string'||!/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity))fail('Unexpected historical dependency integrity');
    const hex=Buffer.from(integrity.slice(7),'base64').toString('hex');
    if(hex.length!==128)fail('Unexpected historical dependency digest length');
    const relative=path.join('_cacache','content-v2','sha512',hex.slice(0,2),hex.slice(2,4),hex.slice(4));
    const src=path.join(source,relative),to=path.join(dest,relative);
    let bytes;
    try{
      for(let at=path.dirname(src);at!==source;at=path.dirname(at)){const st=lstatSync(at);if(!st.isDirectory()||st.isSymbolicLink())fail('Unsafe cache ancestor');}
      const st=lstatSync(src);if(!st.isFile()||st.isSymbolicLink()||st.size<=0||st.size>16*1024*1024||total+st.size>32*1024*1024)fail('Unsafe cache content entry');
      bytes=readFileSync(src);if(bytes.length!==st.size)fail('Cache entry size changed');
    }catch{fail('Missing or unsafe historical cached dependency: '+name);}
    if('sha512-'+createHash('sha512').update(bytes).digest('base64')!==integrity)fail('Mismatched historical cached dependency: '+name);
    total+=bytes.length;mkdirSync(path.dirname(to),{recursive:true});writeFileSync(to,bytes,{flag:'wx'});
    return {name,version:value.version,integrity,tarballBytes:bytes.length};
  });
}
function npmCli(){const bin=path.dirname(process.execPath);const candidates=[path.join(bin,'node_modules/npm/bin/npm-cli.js'),path.join(bin,'../lib/node_modules/npm/bin/npm-cli.js'),path.join(bin,'../share/nodejs/npm/bin/npm-cli.js')];const found=candidates.find(p=>existsSync(p));if(!found)fail('Trusted Node installation has no fixed npm CLI');return realpathSync(found);}

const reader=`import {readFileSync} from 'node:fs';
import {importJSON,importTypeScript,serializeIR} from './tools/bidirectional/index.mjs';
import ts from 'typescript';
const input=JSON.parse(readFileSync(0,'utf8'));
const observations=input.documents.map(text=>{const r=importJSON(text);return {ir:r.ir,errors:r.errors.map(e=>e.code)};});
const originals=input.sources.map(s=>{const r=importTypeScript(s);if(!r.ir)throw Error('Historical source control failed');const saved=serializeIR(r.ir);if(!saved.code)throw Error('Historical serialize control failed');return saved.code;});
console.log(JSON.stringify({version:ts.version,observations,originals}));`;
// Only fixed historical source is executed; the documents/sources are parsed,
// never evaluated. Node permissions constrain filesystem/subprocess access;
// this is not a general untrusted-code or network sandbox.
function withHistoricalWorkspace(exercise){
  const entries=fixedHistory(),cache=cacheRoot(),npm=npmCli();
  const parent=realpathSync(tmpdir()),dir=mkdtempSync(path.join(parent,'lira-historical-reader-'));
  try{
    for(const {name,bytes} of entries){const dest=path.join(dir,name);mkdirSync(path.dirname(dest),{recursive:true});writeFileSync(dest,bytes,{flag:'wx'});}
    const config=path.join(dir,'empty-user.npmrc'),global=path.join(dir,'empty-global.npmrc');writeFileSync(config,'');writeFileSync(global,'');
    const cleanEnv={...env(),HOME:dir,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,NO_COLOR:'1'};
    const lock=JSON.parse(readFileSync(path.join(dir,'package-lock.json'),'utf8'));
    const disposableCache=path.join(dir,'npm-cache');
    const dependencyPins=copyPinnedCache(cache,disposableCache,lock);
    const install=spawnSync(process.execPath,[npm,'ci','--offline','--ignore-scripts','--no-audit','--no-fund','--no-bin-links','--logs-max=0','--no-update-notifier','--cache',disposableCache,'--userconfig',config,'--globalconfig',global],{cwd:dir,env:cleanEnv,windowsHide:true,timeout:90000,maxBuffer:4*1024*1024});
    if(install.status!==0||install.error||install.signal)fail('Fixed offline historical dependency installation failed');
    for(const {name,blob} of entries)if(blobHash(readFileSync(path.join(dir,name)))!==blob)fail('Materialized historical bytes changed: '+name);
    for(const [name,expected] of Object.entries(lock.packages)){if(!name)continue;const p=path.join(dir,name,'package.json');if(JSON.parse(readFileSync(p,'utf8')).version!==expected.version)fail('Historical locked dependency missing or mismatched: '+name);}
    const evidence={historicalCommit,tree,entries:entries.map(({name,blob,bytes})=>({path:name,blob,bytes:bytes.length})),dependencyPins};
    return exercise(dir,cleanEnv,evidence);
  }finally{
    const relative=path.relative(parent,realpathSync(dir));if(!relative.startsWith('lira-historical-reader-')||relative.includes(path.sep)||path.isAbsolute(relative))fail('Unsafe historical disposable cleanup target');
    rmSync(dir,{recursive:true,force:true});
  }
}
// All selected historical receipts check actual offline dependency availability
// before any named test, not only cache presence. No permanent checkout edits.
export function historicalPreflight(){return withHistoricalWorkspace((_dir,_env,evidence)=>evidence);}
export function runHistoricalReader(documents,sources){return withHistoricalWorkspace((dir,cleanEnv)=>{
    writeFileSync(path.join(dir,'reader.mjs'),reader,{flag:'wx'});
    const result=spawnSync(process.execPath,['--permission','--allow-fs-read='+dir,'reader.mjs'],{cwd:dir,env:cleanEnv,input:JSON.stringify({documents,sources}),encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:4*1024*1024});
    if(result.status!==0||result.error||result.signal||(result.stderr??'').trim())fail('Fixed historical reader process failed');
    return JSON.parse(result.stdout);
  });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.length!==2){console.error('No historical ref, path or mode arguments accepted');process.exitCode=2;}
  else try{console.log(JSON.stringify(historicalPreflight()));}catch(e){console.error(e.message);process.exitCode=1;}
}


