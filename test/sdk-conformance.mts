import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, statSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, basename, join, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { emitPackage } from "../tools/emit-package.mts";
import { parseJson } from "./helpers/test-types.mts";

const root=fileURLToPath(new URL("../",import.meta.url));
const sha=(bytes: NodeJS.ArrayBufferView | string)=>createHash("sha256").update(bytes).digest("hex");
const exactNode="v24.22.3", exactDeno="2.9.10", exactCompiler="5.9.3";
const npm=process.env.npm_execpath;
const requestedDeno=process.argv[2], expectedCommit=process.argv[3];
assert.equal(process.argv.length,4,"Supply an explicit absolute path to the official Deno binary and exact Git HEAD.");
assert.match(expectedCommit,/^[a-f0-9]{40}$/,"Expected exact Git commit SHA.");
assert.equal(process.version,exactNode,"Use the pinned Node runtime for this conformance run.");
assert.ok(npm&&isAbsolute(npm)&&statSync(npm).isFile(),"Use npm run test:sdk-conformance.");
assert.ok(requestedDeno && isAbsolute(requestedDeno)&&/^(deno|deno\.exe)$/i.test(basename(requestedDeno)),"Expected explicit Deno executable path.");
const deno=realpathSync(requestedDeno);
assert.ok(statSync(deno).isFile(),"Missing actual Deno executable; conformance is pending, not passed.");
const denoBinarySHA256=sha(readFileSync(deno));
// Verified official v2.9.10 Windows x64 release binary. Other platforms
// still must supply a real official release and are recorded separately.
if(process.platform==="win32"&&process.arch==="x64")assert.equal(denoBinarySHA256,"428008ea031e5de664a50d321e1f628bde45d6d40d333e861868b1af412340b2","Unexpected Deno Windows x64 release binary.");

const base=realpathSync(tmpdir()), work=mkdtempSync(join(base,"lira-sdk-conformance-"));
const fixtures=join(root,"test","sdk-conformance");
const consumer=join(work,"consumer"), compiler=join(work,"compiler"), emptyPath=join(work,"empty-path"), denoCache=join(work,"deno-cache");
const npmEnv: NodeJS.ProcessEnv={...process.env,NODE_PATH:"",npm_config_offline:"true",npm_config_ignore_scripts:"true",npm_config_audit:"false",npm_config_fund:"false"};
delete npmEnv.NODE_OPTIONS;
const denoEnv: NodeJS.ProcessEnv={PATH:emptyPath,DENO_DIR:denoCache,DENO_NO_UPDATE_CHECK:"1",NO_COLOR:"1",TMP:work,TEMP:work,TMPDIR:work};
for(const name of ["SystemRoot","SYSTEMROOT","WINDIR","USERPROFILE","HOME","APPDATA","LOCALAPPDATA"])if(process.env[name])denoEnv[name]=process.env[name];
const run=(exe: string,args: string[],cwd: string,env: NodeJS.ProcessEnv)=>{
  const r=spawnSync(exe,args,{cwd,env,encoding:"utf8",windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});
  if(r.error||r.status!==0||r.signal)throw Error(`Command failed: ${basename(exe)} ${args[0]} (status ${r.status}): ${r.error?.message??""}\n${r.stdout??""}\n${r.stderr??""}`);
  return r.stdout.trim();
};
const npmRun=(cwd: string,...args: string[])=>run(process.execPath,[npm,...args],cwd,npmEnv);
const denoRun=(...args: string[])=>run(deno,args,consumer,denoEnv);
const readJson=(path: string)=>parseJson(readFileSync(path,"utf8"));
const git=(...args: string[])=>run("git",args,root,npmEnv);
function checkedTree(){
  assert.equal(git("rev-parse","HEAD"),expectedCommit,"HEAD moved or wrong candidate.");
  assert.equal(git("status","--porcelain=v1","--untracked-files=all"),"","Expected a clean checkout.");
  assert.equal(git("ls-files","--others","--ignored","--exclude-standard","--","api","tools","test","docs"),"","Unexpected ignored source or fixture file.");
  const tree=git("rev-parse","HEAD^{tree}");assert.match(tree,/^[a-f0-9]{40}$/);return tree;
}
try {
  const tree=checkedTree();
  for(const p of [consumer,compiler,emptyPath,denoCache])mkdirSync(p);
  assert(!existsSync(join(emptyPath,"node"))&&!existsSync(join(emptyPath,"node.exe")),"Deno PATH must not contain Node.");
  const version=denoRun("--version");
  assert.match(version,new RegExp("^deno "+exactDeno.replaceAll(".","\\.")+"(?: |$)","m"));
  assert.match(version,/^typescript 6\.0\.3$/m);
  const stage=emitPackage();
  const pkg=(parseJson(npmRun(stage,"pack","--json","--ignore-scripts","--pack-destination",work)) as { filename: string; files: { path: string }[]; entryCount: number; integrity: string; version: string }[])[0];
  const tarball=join(work,pkg.filename);
  assert.equal(dirname(tarball),work);
  const bytes=readFileSync(tarball);
  const integrity="sha512-"+createHash("sha512").update(bytes).digest("base64");
  assert.equal(integrity,pkg.integrity);
  assert.ok(pkg.files.some(file=>file.path==="api/plugin.mjs"),"Staged pack omitted api/plugin.mjs");
  assert.ok(pkg.files.some(file=>file.path==="api/plugin.d.mts"),"Staged pack omitted generated api/plugin.d.mts");
  assert.equal(pkg.files.some(file=>file.path.endsWith(".mts")&&!file.path.endsWith(".d.mts")),false,"Staged pack included authored .mts");
  writeFileSync(join(consumer,"package.json"),JSON.stringify({name:"independent-sdk-consumer",private:true,type:"module"}));
  writeFileSync(join(compiler,"package.json"),JSON.stringify({name:"independent-sdk-compiler",private:true,type:"module"}));
  npmRun(consumer,"install","--offline","--ignore-scripts","--no-audit","--no-fund","--omit=optional",tarball);
  npmRun(compiler,"install","--offline","--ignore-scripts","--no-audit","--no-fund","--save-exact","typescript@"+exactCompiler);
  const installed=join(consumer,"node_modules","@mmilad","lira");
  const metadata=readJson(join(installed,"package.json")) as { name: string; version: string; exports: Record<string, { import: string; types: string }> };
  assert.equal(metadata.name,"@mmilad/lira");assert.equal(metadata.version,pkg.version);
  assert.equal(metadata.exports["./plugin"].import,"./api/plugin.mjs");
  assert.equal(metadata.exports["./plugin"].types,"./api/plugin.d.mts");
  for(const name of ["typescript","@lezer/python"])assert(!existsSync(join(consumer,"node_modules",name)),"Portable install loaded an optional parser");
  assert.equal((readJson(join(consumer,"package-lock.json")) as { packages: Record<string, { integrity: string }> }).packages["node_modules/@mmilad/lira"].integrity,integrity,"Installed tarball integrity differs");
  for(const name of ["writer.mts","consumer.mts","permissions.mts","branch-consumer.mts","locals-consumer.mts","calls-consumer.mts"]) copyFileSync(join(fixtures,name),join(consumer,name));
  writeFileSync(join(consumer,"deno.json"),JSON.stringify({nodeModulesDir:"manual",compilerOptions:{strict:true}}));
  const tsc=join(compiler,"node_modules","typescript","bin","tsc");
  assert.equal(run(process.execPath,[tsc,"--version"],consumer,npmEnv),"Version "+exactCompiler);
  run(process.execPath,[tsc,"--strict","--noEmit","--module","NodeNext","--target","ES2022","--allowImportingTsExtensions","consumer.mts","branch-consumer.mts","locals-consumer.mts","calls-consumer.mts"],consumer,npmEnv);
  const nodeOut=run(process.execPath,["consumer.mts"],consumer,npmEnv);
  const imports=["--cached-only","--no-remote","--node-modules-dir=manual","--config","deno.json"];
  denoRun("check",...imports,"consumer.mts","branch-consumer.mts","locals-consumer.mts","calls-consumer.mts","permissions.mts");
  const denied=["--no-prompt","--deny-run","--deny-net","--deny-write","--deny-read","--deny-env","--deny-ffi","--deny-sys"];
  const permissions=parseJson(denoRun("run",...imports,...denied,"permissions.mts")) as { deno: string; permissions: Record<string, string> };
  assert.equal(permissions.deno,exactDeno);
  assert.deepEqual(permissions.permissions,{run:"denied",net:"denied",write:"denied",read:"denied",env:"denied",ffi:"denied",sys:"denied"});
  const denoOut=denoRun("run",...imports,...denied,"consumer.mts");
  assert.equal(denoOut,nodeOut,"Actual Node and Deno consumer outputs differ");
  // LIRA-208: the second contract revision, with its own output and digest.
  const branchOut=run(process.execPath,["branch-consumer.mts"],consumer,npmEnv);
  assert.equal(denoRun("run",...imports,...denied,"branch-consumer.mts"),branchOut,"Actual Node and Deno branch consumer outputs differ");
  assert.deepEqual((parseJson(branchOut) as { contracts: string[] }).contracts,["lira.portable.v1.r1","lira.portable.v1.r2"]);
  const localsOut=run(process.execPath,["locals-consumer.mts"],consumer,npmEnv);
  assert.equal(denoRun("run",...imports,...denied,"locals-consumer.mts"),localsOut,"Actual Node and Deno locals consumer outputs differ");
  assert.equal((parseJson(localsOut) as { contract: string }).contract,"lira.portable.v1.r3");
  const callsOut=run(process.execPath,["calls-consumer.mts"],consumer,npmEnv);
  assert.equal(denoRun("run",...imports,...denied,"calls-consumer.mts"),callsOut,"Actual Node and Deno calls consumer outputs differ");
  assert.equal((parseJson(callsOut) as { contract: string }).contract,"lira.portable.v1.r4");
  for(const name of ["typescript","@lezer/python"])assert(!existsSync(join(consumer,"node_modules",name)),"Deno installed an optional parser");
  assert.equal(checkedTree(),tree,"Repository tree changed during conformance.");
  const result=parseJson(nodeOut) as { contract: string; hooks: { checks: number; emits: number } };
  assert.equal(result.contract,"lira.portable.v1.r1");assert.deepEqual(result.hooks,{checks:3,emits:2});
  // LIRA-189 supplemental native consumer, separate install and permission
  // boundary. The original portable install, seven denials, output bytes
  // and digest above are unchanged. TS uses its real compiler lib files.
  const native=join(work,"native"), nativeCache=join(work,"native-deno-cache");
  mkdirSync(native);mkdirSync(nativeCache);
  writeFileSync(join(native,"package.json"),JSON.stringify({name:"independent-native-sdk-consumer",private:true,type:"module"}));
  npmRun(native,"install","--offline","--ignore-scripts","--no-audit","--no-fund","--omit=optional","--save-exact",tarball,"typescript@"+exactCompiler);
  assert.ok(existsSync(join(native,"node_modules","typescript","lib","typescript.js")));
  assert(!existsSync(join(native,"node_modules","@lezer/python")),"Native TS consumer loaded Python parser");
  assert.equal((readJson(join(native,"package-lock.json")) as { packages: Record<string, { integrity: string }> }).packages["node_modules/@mmilad/lira"].integrity,integrity);
  for(const name of ["native-consumer.mts","native-permissions.mts"]) copyFileSync(join(fixtures,name),join(native,name));
  writeFileSync(join(native,"deno.json"),JSON.stringify({nodeModulesDir:"manual",compilerOptions:{strict:true}}));
  run(process.execPath,[tsc,"--strict","--noEmit","--module","NodeNext","--target","ES2022","native-consumer.mts"],native,npmEnv);
  const nativeNodeOut=run(process.execPath,["native-consumer.mts"],native,npmEnv);
  const nativeEnv={...denoEnv,DENO_DIR:nativeCache};
  const nativeDeno=(...args: string[])=>run(deno,args,native,nativeEnv);
  nativeDeno("check",...imports,"native-consumer.mts","native-permissions.mts");
  const lib=join(native,"node_modules","typescript","lib");
  // TypeScript 5.9.3 reads these watch/debug environment names on import.
  // They are all absent in the sanitized nativeEnv; grant only these names,
  // not ambient environment access. Portable permissions remain all denied.
  const compilerEnv=["TSC_WATCHFILE","TSC_NONPOLLING_WATCHER","TSC_WATCHDIRECTORY","NODE_INSPECTOR_IPC","VSCODE_INSPECTOR_OPTIONS","NODE_ENV",
    ...["POLLINGINTERVAL","POLLINGCHUNKSIZE","UNCHANGEDPOLLTHRESHOLDS"].flatMap(key=>["LOW","MEDIUM","HIGH"].map(level=>`TSC_WATCH_${key}_${level}`))];
  assert.ok(compilerEnv.every(key=>!Object.hasOwn(nativeEnv,key)));
  const nativeRestrictions=["--no-prompt","--deny-run","--deny-net","--deny-write","--allow-read="+lib,"--allow-env="+compilerEnv.join(","),"--deny-ffi","--deny-sys"];
  const nativePermissions=parseJson(nativeDeno("run",...imports,...nativeRestrictions,"native-permissions.mts",lib,...compilerEnv)) as {
    compilerRead: string; denied: Record<string, string>; compilerEnv: { variable: string; state: string; unset: boolean }[];
    outsideRead: boolean; outsideEnv: boolean;
  };
  assert.equal(nativePermissions.compilerRead,"granted");
  assert.deepEqual(nativePermissions.denied,{run:"denied",net:"denied",write:"denied",ffi:"denied",sys:"denied"});
  assert.deepEqual(nativePermissions.compilerEnv,compilerEnv.map(variable=>({variable,state:"granted",unset:true})));
  assert.equal(nativePermissions.outsideRead,false);assert.equal(nativePermissions.outsideEnv,false);
  const nativeDenoOut=nativeDeno("run",...imports,...nativeRestrictions,"native-consumer.mts");
  assert.equal(nativeDenoOut,nativeNodeOut,"Actual Node and Deno native SDK results differ");
  assert.equal((parseJson(nativeNodeOut) as { hooks: number }).hooks,0);
  assert.equal(checkedTree(),tree);
  console.log(JSON.stringify({kind:"local-installed-sdk-conformance",status:"passed",commit:expectedCommit,tree,node:process.version,tsc:exactCompiler,deno:version,
    denoBinarySHA256, package:{name:metadata.name,version:metadata.version,files:pkg.entryCount,integrity,tarballSHA256:sha(bytes),optionalParsersInstalled:false},
    fixtures:Object.fromEntries(["writer.mts","consumer.mts","permissions.mts"].map(n=>[n,sha(readFileSync(join(fixtures,n)))])),
    denoPermissions:permissions.permissions, denoNodePathAbsent:true, outputSHA256:sha(nodeOut), output:result,
    branchRevision:{fixtureSHA256:sha(readFileSync(join(fixtures,"branch-consumer.mts"))),outputSHA256:sha(branchOut),nodeDenoResultsEqual:true},
    localsRevision:{fixtureSHA256:sha(readFileSync(join(fixtures,"locals-consumer.mts"))),outputSHA256:sha(localsOut),nodeDenoResultsEqual:true},
    callsRevision:{fixtureSHA256:sha(readFileSync(join(fixtures,"calls-consumer.mts"))),outputSHA256:sha(callsOut),nodeDenoResultsEqual:true},
    nativeSupplement:{status:"passed",compiler:exactCompiler,optionalPythonInstalled:false,fixtureSHA256:sha(readFileSync(join(fixtures,"native-consumer.mts"))),
      outputSHA256:sha(nativeNodeOut),readScope:"installed TypeScript compiler lib directory only",permissionsFixtureSHA256:sha(readFileSync(join(fixtures,"native-permissions.mts"))),permissions:nativePermissions,nodeDenoResultsEqual:true},
    scope:"portable module-only SDK with separate bounded native TS adapter consumer; no native external writer, broader language equivalence, generated execution or release claim"},null,2));
} finally {
  // Only remove the fresh verified temporary directory created by this run.
  const actual=realpathSync(work);
  const comparable=(p: string)=>process.platform==="win32"?p.toLowerCase():p;
  assert.equal(comparable(dirname(actual)),comparable(base));
  assert.ok(basename(actual).startsWith("lira-sdk-conformance-"));
  assert.equal(comparable(resolve(work)),comparable(actual));
  rmSync(actual,{recursive:true,force:true});
}
