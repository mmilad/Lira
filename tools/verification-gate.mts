// @ts-nocheck
// Strict integration execution, distinct from permissive developer npm test.
// This orchestrates checked-in code and trusted local tooling; it is not a
// sandbox, signature, independent review, or evidence/release-readiness gate.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync,lstatSync,existsSync,mkdtempSync,openSync,readSync,closeSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {assertScripts,digest,runFixedSteps} from './verification-gate-policy.mts';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const EXPECTED_HISTORY='bd9672b33d1e61225b8c4c94ff8612338e51ed93';
const HISTORY_LOCK='bb61d999bd5b3d6791438b8169907da03572b292';
const SHA=/^[a-f0-9]{40}$/;
const MAX=32*1024*1024;
const fail=message=>{throw Error(message);};
const json=bytes=>JSON.parse(bytes.toString('utf8'));
const blob=bytes=>createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const samePath=(a,b)=>process.platform==="win32"?a.toLowerCase()===b.toLowerCase():a===b;
const inside=(root,file)=>{const r=path.relative(root,file);return r===''||(!path.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+path.sep));};
const canonical=value=>typeof value==='string'&&path.isAbsolute(value)&&path.resolve(value)===value&&path.parse(value).root!==value&&!value.startsWith('\\\\')&&!value.startsWith('//')&&!/[\x00-\x1f\x7f]/.test(value);
function safePath(value,role,kind){
  if(!canonical(value))fail('Missing or noncanonical explicit path: '+role);
  try{const actual=realpathSync(value);if(actual!==value&&process.platform!=='win32' || process.platform==='win32'&&actual.toLowerCase()!==value.toLowerCase())fail('linked path');const st=lstatSync(value);if(st.isSymbolicLink()||(kind==='directory'?!st.isDirectory():!st.isFile()))fail('path kind');for(let p=path.dirname(value);;p=path.dirname(p)){const a=lstatSync(p);if(!a.isDirectory()||a.isSymbolicLink())fail('linked ancestor');if(p===path.dirname(p))break;}return actual;}catch{fail('Missing or unsafe explicit path: '+role);}
}
const safeRel=p=>typeof p==='string'&&p.length>0&&p.length<=1024&&!p.includes('\\')&&!/[\x00-\x1f\x7f]/.test(p)&&p.split('/').every(s=>s!==''&&s!=='.'&&s!=='..'&&!s.includes(':'));
function pinnedRead(root,name,checked=new Set(),max=MAX){
  if(!safeRel(name))fail('Unsafe pinned relative path');const absolute=path.join(root,...name.split('/'));
  try{if(!checked.has(root)){const st=lstatSync(root);if(!st.isDirectory()||st.isSymbolicLink()||!samePath(realpathSync(root),root))fail('linked root');checked.add(root);}for(let p=path.dirname(absolute);!samePath(p,root);p=path.dirname(p)){if(!inside(root,p))fail('escape');if(!checked.has(p)){const st=lstatSync(p);if(!st.isDirectory()||st.isSymbolicLink())fail('linked ancestor');checked.add(p);}}const st=lstatSync(absolute);if(!st.isFile()||st.isSymbolicLink()||st.size>max)fail('not regular or bounded');const bytes=readFileSync(absolute);if(bytes.length!==st.size)fail('file changed while reading');return bytes;}catch{fail('Missing, linked or unbounded pinned entry: '+name);}
}
const lines=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
function nul(bytes){if(bytes.length===0)return [];const s=lines(bytes);if(!s.endsWith('\0'))fail('Malformed Git record framing');return s.slice(0,-1).split('\0');}
function execFile(executable,args,{root,env,timeout=30000,maxBuffer=MAX}={}){return spawnSync(executable,args,{cwd:root,env,windowsHide:true,timeout,maxBuffer});}
const success=(r,label)=>{if(r.status!==0||r.signal||r.error||!Buffer.isBuffer(r.stdout)||!Buffer.isBuffer(r.stderr))fail(label+' failed');return r.stdout;};
function gitReader(root,git,env){return args=>{const r=execFile(git,['-c','core.fsmonitor=false','-c','core.ignoreStat=false',...args],{root,env:{...env,GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},maxBuffer:8*1024*1024});if(r.stderr?.length)fail('Git read emitted unexpected warning');return success(r,'Git '+args[0]);};}
// All tracked bytes and index entries, not merely Git status. No skip-worktree
// or assume-unchanged flags; ignored extra executable fixtures also fail.
export function snapshotRepository(root,expected,git){
  if(typeof expected!=='string'||expected.length!==40||!SHA.test(expected))fail('Expected exact 40-character HEAD SHA');
  if(!samePath(realpathSync(lines(git(['rev-parse','--show-toplevel'])).trim()),root))fail('Unexpected Git worktree root');
  const head=lines(git(['rev-parse','--verify','HEAD'])).trim(),tree=lines(git(['rev-parse','HEAD^{tree}'])).trim();
  if(head!==expected||!SHA.test(tree)||lines(git(['cat-file','-t',head])).trim()!=='commit')fail('HEAD/tree identity differs');
  const graft=lines(git(['rev-parse','--path-format=absolute','--git-path','info/grafts'])).trim();if(!path.isAbsolute(graft))fail('Invalid Git graft path');try{lstatSync(graft);fail('Git graft file present');}catch(e){if(e.code!=='ENOENT')throw e;}
  if(git(['status','--porcelain=v1','-z','--untracked-files=all','--ignore-submodules=none']).length)fail('Working tree or index is dirty');
  if(git(['ls-files','--others','--ignored','--exclude-standard','-z','--','api','tools','test','playground','examples','docs']).length)fail('Ignored files under executable source or fixture roots');
  const tracked=nul(git(['ls-tree','-r','-z',head])).map(line=>{const m=/^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/s.exec(line);if(!m||!safeRel(m[3]))fail('Unsupported tree entry');return {mode:m[1],oid:m[2],name:m[3]};});
  const index=nul(git(['ls-files','--stage','-z'])).map(line=>{const m=/^(100644|100755) ([a-f0-9]{40}) 0\t(.+)$/s.exec(line);if(!m||!safeRel(m[3]))fail('Unmerged or unsupported index entry');return {mode:m[1],oid:m[2],name:m[3]};});
  const flags=nul(git(['ls-files','-v','-z']));if(flags.some(x=>!x.startsWith('H ')))fail('Hidden index flags (assume-unchanged or skip-worktree)');
  if(!tracked.length||JSON.stringify(tracked)!==JSON.stringify(index)||JSON.stringify(flags.map(x=>x.slice(2)))!==JSON.stringify(index.map(x=>x.name)))fail('Index differs from committed tree');
  const checked=new Set();for(const f of tracked)if(blob(pinnedRead(root,f.name,checked))!==f.oid)fail('Raw tracked bytes differ from HEAD: '+f.name);
  if(lines(git(['rev-parse','HEAD'])).trim()!==expected||lines(git(['rev-parse','HEAD^{tree}'])).trim()!==tree)fail('HEAD moved during verification');
  return {head,tree,trackedFiles:tracked.length,trackedDigest:digest(JSON.stringify(tracked))};
}
export function cachePins(root,entries){const checked=new Set();return entries.map(({name,pin,role})=>{const bytes=pinnedRead(root,name,checked,pin.bytes??1024*1024);if(blob(bytes)!==pin.gitBlob||(pin.bytes!==undefined&&bytes.length!==pin.bytes)||(pin.sha256!==undefined&&digest(bytes)!==pin.sha256))fail('Incorrect pinned corpus bytes: '+name);return {path:name,role,bytes:bytes.length,gitBlob:blob(bytes),sha256:digest(bytes)};});}
const HISTORICAL_LOCK_PACKAGES=5;
const CANDIDATE_LOCK_PACKAGES=Object.freeze(['node_modules/@lezer/common','node_modules/@lezer/highlight','node_modules/@lezer/lr','node_modules/@lezer/python','node_modules/@types/node','node_modules/typescript','node_modules/undici-types']);
function npmPins(root,lock,expectedCount,expectedNames=null){const entries=Object.entries(lock.packages??{}).filter(([k])=>k);if(entries.length!==expectedCount)fail('Unexpected fixed dependency count');if(expectedNames&&JSON.stringify(entries.map(([name])=>name).sort())!==JSON.stringify([...expectedNames].sort()))fail('Unexpected fixed dependency name');const checked=new Set();return entries.map(([name,p])=>{if(typeof p.integrity!=='string'||!/^sha512-[A-Za-z0-9+/]{86}==$/.test(p.integrity))fail('Unsupported dependency integrity');const hex=Buffer.from(p.integrity.slice(7),'base64').toString('hex'),relative=`_cacache/content-v2/sha512/${hex.slice(0,2)}/${hex.slice(2,4)}/${hex.slice(4)}`;const bytes=pinnedRead(root,relative,checked,16*1024*1024);if('sha512-'+createHash('sha512').update(bytes).digest('base64')!==p.integrity)fail('Incorrect cached dependency '+name);return {name,version:p.version,bytes:bytes.length,integrity:p.integrity};});}
function cacheSnapshot(root,paths,git){
  const f=json(pinnedRead(root,'test/frozen/typescript-slices.json')),d=json(pinnedRead(root,'test/frozen/typescript-closed-real.json')),t=json(pinnedRead(root,'test/frozen/typescript-closed-type-fest.json'));
  if(f.slices?.length!==3||f.slices.reduce((a,s)=>a+s.files.length,0)!==6||d.slices?.length!==1||d.slices[0].files.length!==8||t.slices?.length!==1||t.slices[0].files.length!==4)fail('Unexpected fixed corpus inventory');
  const frozen=cachePins(paths.frozen,f.slices.flatMap(s=>[['license',s.license],...s.files.map(pin=>['source',pin])].map(([role,pin])=>({name:`${s.id}/${s.commit}/${pin.path}`,pin,role}))));
  const date=d.slices[0],type=t.slices[0],dateFns=cachePins(paths.dateFns,[['license',date.license],['metadata',date.metadata],...date.files.map(pin=>['source',pin])].map(([role,pin])=>({name:pin.path,pin,role}))),typeFest=cachePins(paths.typeFest,[['license',type.license],['license',type.alternativeLicense],['metadata',type.metadata],...type.files.map(pin=>['source',pin])].map(([role,pin])=>({name:pin.path,pin,role})));
  const history=git(['show',`${EXPECTED_HISTORY}:package-lock.json`]);if(blob(history)!==HISTORY_LOCK)fail('Historical lock pin mismatch');const historical=npmPins(paths.history,json(history),HISTORICAL_LOCK_PACKAGES),npm=npmPins(paths.npmCache,json(pinnedRead(root,'package-lock.json')),CANDIDATE_LOCK_PACKAGES.length,CANDIDATE_LOCK_PACKAGES);
  return Object.fromEntries(Object.entries({frozen,dateFns,typeFest,historical,npm}).map(([k,entries])=>[k,{entries:entries.length,digest:digest(JSON.stringify(entries))}]));
}
function fixedNpm(){const bin=path.dirname(process.execPath);const candidates=[path.join(bin,'node_modules/npm/bin/npm-cli.js'),path.join(bin,'../lib/node_modules/npm/bin/npm-cli.js'),path.join(bin,'../share/nodejs/npm/bin/npm-cli.js')];const found=candidates.find(p=>existsSync(p));if(!found)fail('Trusted Node installation lacks fixed npm CLI');return realpathSync(found);}
const toolFields={git:['LIRA_VERIFY_GIT','file'],python:['LIRA_VERIFY_PYTHON3','file'],chromium:['LIRA_CHROMIUM','file'],playwright:['LIRA_VERIFY_PLAYWRIGHT','directory'],frozen:['LIRA_FROZEN_CACHE','directory'],dateFns:['LIRA_REAL_CLOSED_CACHE','directory'],typeFest:['LIRA_TYPE_FEST_CACHE','directory'],history:['LIRA_HISTORICAL_NPM_CACHE','directory'],npmCache:['LIRA_VERIFY_NPM_CACHE','directory'],reports:['LIRA_VERIFY_REPORT_DIR','directory']};
export function readPaths(root,input){const paths={};for(const [k,[key,kind]] of Object.entries(toolFields))paths[k]=safePath(input[key],key,kind);if(!/^git(?:\.exe)?$/i.test(path.basename(paths.git))||!/^python3(?:\.\d+)?(?:\.exe)?$/i.test(path.basename(paths.python))||!(/^(?:chrome|chromium|chromium-browser|google chrome)(?:\.exe)?$/i.test(path.basename(paths.chromium))))fail('Unexpected explicit executable role');for(const k of Object.keys(toolFields))if(inside(root,paths[k]))fail('Explicit tool/cache/report path must be outside checkout: '+k);for(const k of ['frozen','dateFns','typeFest','history','npmCache'])if(inside(paths[k],paths.reports))fail('Report directory overlaps pinned cache: '+k);paths.npm=fixedNpm();return paths;}
export function systemPaths(platform,input){
  if(platform!=='win32')return {search:['/usr/bin','/bin'],shell:'/bin/sh',vars:{}};
  const root='C:\\Windows',shell='C:\\Windows\\System32\\cmd.exe';
  for(const [key,value] of Object.entries(input)){
    const k=key.toUpperCase(),expected=k==='COMSPEC'?shell:['SYSTEMROOT','WINDIR'].includes(k)?root:null;
    if(expected&&String(value).toLowerCase()!==expected.toLowerCase())fail('Unexpected ambient Windows system role: '+k);
  }
  return {search:[root+'\\System32',root],shell,vars:{SYSTEMROOT:root,WINDIR:root,COMSPEC:shell,PATHEXT:'.EXE;.COM;.BAT;.CMD'}};
}
function childEnvironment(paths,dir){
  const keep=/^(TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|HOMEDRIVE|HOMEPATH|LANG|LC_ALL|LC_CTYPE|TZ)$/i;
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>keep.test(k)));
  const platform=systemPaths(process.platform,process.env);
  if(process.platform==='win32'){for(const dir of platform.search)safePath(dir,'Windows system directory','directory');safePath(platform.shell,'Windows command shell','file');}
  const user=path.join(dir,'empty-user.npmrc'),global=path.join(dir,'empty-global.npmrc');writeFileSync(user,'',{flag:'wx'});writeFileSync(global,'',{flag:'wx'});
  return {...env,...platform.vars,PATH:[path.dirname(paths.python),path.dirname(paths.git),path.dirname(process.execPath),...platform.search].join(path.delimiter),npm_config_script_shell:platform.shell,NO_COLOR:'1',NODE_PATH:paths.playwright,PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD:'1',LIRA_CHROMIUM:paths.chromium,LIRA_FROZEN_CACHE:paths.frozen,LIRA_REAL_CLOSED_CACHE:paths.dateFns,LIRA_TYPE_FEST_CACHE:paths.typeFest,LIRA_HISTORICAL_NPM_CACHE:paths.history,npm_config_cache:paths.npmCache,npm_config_offline:'true',npm_config_ignore_scripts:'true',npm_config_audit:'false',npm_config_fund:'false',npm_config_update_notifier:'false',npm_config_userconfig:user,npm_config_globalconfig:global,GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:user,GIT_CONFIG_SYSTEM:global};
}
function binaryDigest(file){const st=lstatSync(file);if(!st.isFile()||st.size<=0||st.size>512*1024*1024)fail('Unbounded tool identity');const fd=openSync(file,'r'),h=createHash('sha256'),buf=Buffer.alloc(1024*1024);let total=0;try{for(;;){const n=readSync(fd,buf,0,buf.length,null);if(!n)break;total+=n;if(total>st.size)fail('Tool changed while hashing');h.update(buf.subarray(0,n));}}finally{closeSync(fd);}if(total!==st.size||lstatSync(file).size!==st.size)fail('Tool changed while hashing');return h.digest('hex');}
function assertSearch(root,env,name,expected){const win=process.platform==='win32',dirs=[...(win?[root]:[]),...env.PATH.split(path.delimiter)];const names=win?['.exe','.com','.bat','.cmd'].map(ext=>path.basename(name,path.extname(name))+ext):[name];const hit=dirs.flatMap(d=>names.map(n=>path.join(d,n))).find(p=>existsSync(p));if(!hit||!samePath(realpathSync(hit),realpathSync(expected)))fail('Fixed tool PATH resolution differs: '+name);}
function toolsSnapshot(root,paths,env){
  if(!/^v24\./.test(process.version))fail('Required Node 24 runtime');
  const win=process.platform==='win32';assertSearch(root,env,win?'git.exe':'git',paths.git);assertSearch(root,env,win?'python3.exe':'python3',paths.python);assertSearch(root,env,win?'node.exe':'node',process.execPath);assertSearch(root,env,win?'npm.cmd':'npm',path.join(path.dirname(process.execPath),win?'npm.cmd':'npm'));
  const run=(exe,args,label)=>success(execFile(exe,args,{root,env,timeout:30000}),label??'Tool preflight');
  const compilerOut=lines(run(process.execPath,['-e','const t=require("typescript"); console.log(JSON.stringify({version:t.version,path:require.resolve("typescript")}))'],'TypeScript preflight')).trim();const compiler=json(Buffer.from(compilerOut));
  const compilerPath=realpathSync(compiler.path);if(compiler.version!=='5.9.3'||!inside(path.join(root,'node_modules','typescript'),compilerPath))fail('Actual installed TypeScript compiler differs');
  const pw=json(run(process.execPath,['-e','const p=require("playwright"); console.log(JSON.stringify({path:require.resolve("playwright"),version:require("playwright/package.json").version,chromium:typeof p.chromium?.launch==="function"}))'],'Playwright preflight'));const pwPath=realpathSync(pw.path);if(!inside(paths.playwright,pwPath)||!pw.chromium||!/^1\.\d+\.\d+/.test(pw.version))fail('Actual Playwright resolution differs');
  const pyArgs=['-I','-B','-c','import sys,json; print(json.dumps({"version":sys.version.split()[0],"executable":sys.executable,"implementation":sys.implementation.name}))'];
  const py=json(run(paths.python,pyArgs,'Explicit Python preflight')),actual=json(run('python3',pyArgs,'Test Python preflight'));if(py.implementation!=='cpython'||!/^3\.\d+\.\d+/.test(py.version)||py.version!==actual.version||py.implementation!==actual.implementation||!samePath(realpathSync(py.executable),realpathSync(actual.executable)))fail('Actual test Python resolution differs');
  const git=lines(run(paths.git,['--version'],'Git preflight')).trim();if(!/^git version 2\./.test(git))fail('Unexpected actual Git version');
  return {node:process.version,typescript:compiler.version,python:py.version,playwright:pw.version,git,chromium:'explicit executable (actual browser test required)',compilerDigest:binaryDigest(compilerPath),playwrightEntryDigest:binaryDigest(pwPath),chromiumExecutableDigest:binaryDigest(paths.chromium),pythonExecutableDigest:binaryDigest(paths.python),gitExecutableDigest:binaryDigest(paths.git),npmCliDigest:binaryDigest(paths.npm)};
}
// Internal test seam: preflight only; CLI has no partial-success option.
export function preflight(root,expected,paths,dir){const env=childEnvironment(paths,dir),git=gitReader(root,paths.git,env),identity=snapshotRepository(root,expected,git);assertScripts(json(pinnedRead(root,'package.json')).scripts);return {env,git,identity,cache:cacheSnapshot(root,paths,git),tools:toolsSnapshot(root,paths,env)};}
function reportError(error,paths,root){let message=String(error?.message??'Unknown integration failure');for(const value of [root,...Object.values(paths??{})].filter(x=>typeof x==='string').sort((a,b)=>b.length-a.length))message=message.split(value).join('<local>');return message.replace(/(?:[A-Za-z]:\\|\/Users\/|\/home\/|\/tmp\/)[^\s'\"]+/g,'<local>').slice(0,512);}
// CLI accepts one SHA only. Report path is an explicit directory role; no
// shell text, arbitrary command, alternate source, or inherited NODE_OPTIONS.
export function main(args=process.argv.slice(2)){
  if(args.length!==1||typeof args[0]!=='string'||args[0].length!==40||!SHA.test(args[0])){console.error('Usage: npm run verify:integration -- <exact HEAD SHA>');return 2;}
  const expected=args[0],root=realpathSync(ROOT),report={schemaVersion:1,kind:'local_integration_execution',commit:expected,tree:null,mode:'strict-native-typescript-integration',status:'failed',steps:[],caseEvidenceReady:false,releaseReady:null,independentReview:null,limitations:'Execution only, trusted local binaries and dependencies, point-in-time byte/HEAD checks, no signature, sandbox or independent semantic review.'};
  let paths,dir;const publish=()=>{if(dir)writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');};
  try{
    if(process.env.NODE_OPTIONS)fail('Ambient NODE_OPTIONS not permitted');
    paths=readPaths(root,process.env);dir=mkdtempSync(path.join(paths.reports,'lira-integration-'));publish();const {env,git,identity:initial,cache,tools}=preflight(root,expected,paths,dir);report.tree=initial.tree;report.trackedFiles=initial.trackedFiles;report.trackedDigest=initial.trackedDigest;report.inputs={cache,tools};publish();
    const guard=()=>{if(JSON.stringify(snapshotRepository(root,expected,git))!==JSON.stringify(initial))fail('Repository inputs changed');if(JSON.stringify(cacheSnapshot(root,paths,git))!==JSON.stringify(cache))fail('Pinned cache inputs changed');};
    runFixedSteps(paths,expected,{guard,expectedCacheDigests:{"frozen-six":cache.frozen.digest,"date-fns-closed":cache.dateFns.digest},run:step=>{const options={...env,...(['full','package'].includes(step.id)?{NODE_OPTIONS:'--test-reporter=tap'}:{})};const result=execFile(process.execPath,step.args,{root,env:options,timeout:30*60*1000,maxBuffer:64*1024*1024});if(Buffer.isBuffer(result.stdout))writeFileSync(path.join(dir,step.id+'.stdout.log'),result.stdout,{flag:'wx'});if(Buffer.isBuffer(result.stderr))writeFileSync(path.join(dir,step.id+'.stderr.log'),result.stderr,{flag:'wx'});return result;},recordStep:step=>{report.steps.push({...step,commit:expected,tree:initial.tree,mode:step.id});publish();console.log(`${step.id}: ${step.status}`);}});
    guard();if(JSON.stringify(toolsSnapshot(root,paths,env))!==JSON.stringify(tools))fail('Actual tool identities changed during verification');report.status='passed';publish();console.log('Strict integration execution passed; independent review still required.');console.log('Report: '+path.join(dir,'report.json'));return 0;
  }catch(e){report.failure=reportError(e,paths,root);try{publish();}catch{}console.error('Strict integration failed: '+report.failure);if(dir)console.error('Report: '+path.join(dir,'report.json'));return 1;}
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)process.exitCode=main();