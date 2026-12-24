// Authored-only P0 runtime and supplied-map isolation controls. These tests
// are evidence for the named assertions below, not case-completion attestations.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import {compareNativeImports,resolveProject,roundTrip} from '@mmilad/lira/typescript';

const compiler={module:'NodeNext',moduleResolution:'NodeNext',strict:true,target:'ES2022'};
const resolution='NodeNext-declarations';
const emitOptions={module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,target:ts.ScriptTarget.ES2022,strict:true,verbatimModuleSyntax:true};
const only=a=>{assert.equal(a.length,1);return a[0];};
const sf=(file,text)=>ts.createSourceFile(file,text,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TS);
// Raw compiler AST node kinds and leaf spellings, including every explicit
// ParenthesizedExpression; no grouping normalization or offset equality claim.
function rawTree(n,source){const children=[];ts.forEachChild(n,c=>{children.push(rawTree(c,source));});return children.length?[n.kind,children]:[n.kind,n.getText(source)];}
function reprint(files){return Object.fromEntries(Object.entries(files).map(([f,s])=>{const t=roundTrip(s);assert.equal(t.ok,true,`${f}: ${JSON.stringify(t.errors)}`);assert.ok(t.code);const orig=sf(f,s),out=sf(f,t.code);assert.deepEqual(orig.parseDiagnostics,[]);assert.deepEqual(out.parseDiagnostics,[]);assert.deepEqual(rawTree(out,out),rawTree(orig,orig),f+' raw AST changed');return [f,t.code];}));}
const graphIdentity=r=>({edges:r.virtual.edges,links:r.virtual.links,issues:r.virtual.issues,reachable:r.virtual.reachable,modules:r.virtual.modules.map(m=>[m.file,m.ir,m.links]),counts:r.counts});
function evidence(files,entry,mode=resolution){const opts={files,entry,compiler,...(mode?{resolution:mode}:{})};const r=compareNativeImports(opts);assert.equal(r.status,'measured',JSON.stringify(r.issues));assert.deepEqual(r.issues,[]);assert.deepEqual(r.virtual,resolveProject({files,entry,...(mode?{resolution:mode}:{})}));for(const e of r.edges){const source=sf(e.from,files[e.from]);const d=only(source.statements.filter(s=>s.getStart(source)===e.start&&s.end===e.end));assert.equal(d.moduleSpecifier.text,e.specifier);assert.equal(files[e.from].slice(d.moduleSpecifier.getStart(source),d.moduleSpecifier.end),JSON.stringify(e.specifier));}for(const d of r.diagnostics){assert.equal(files[d.file].slice(d.start,d.end),d.text);const loc=sf(d.file,files[d.file]).getLineAndCharacterOfPosition(d.start);assert.deepEqual([d.line,d.column],[loc.line+1,loc.character+1]);}return r;}
function target(r,files,from,name,file,declName,relation,exactPath){const b=only(r.bindings.filter(b=>b.from===from&&b.name===name));const src=sf(file,files[file]);const statement=only(src.statements.filter(s=>s.name?.text===declName||(ts.isVariableStatement(s)&&s.declarationList.declarations.some(d=>d.name.text===declName))));const node=ts.isVariableStatement(statement)?only(statement.declarationList.declarations.filter(d=>d.name.text===declName)):statement;const span={file,start:node.getStart(src),end:node.end};assert.deepEqual([b.status,b.relation,b.native.state,b.native.declarations,b.matched],['verified',relation,'resolved',[span],span]);assert.deepEqual(b.virtual.declaration,{file,path:exactPath,start:statement.getStart(src),end:statement.end});const module=only(r.virtual.modules.filter(m=>m.file===file));assert.deepEqual([module.spans[exactPath].start,module.spans[exactPath].end],[statement.getStart(src),statement.end]);const importer=sf(from,files[from]);const item=only(importer.statements.flatMap(s=>s.importClause?.namedBindings?.elements??[]).filter(s=>s.name.text===name));assert.deepEqual(b.at,{start:item.getStart(importer),end:item.end});assert.equal(b.imported,declName);return b;}
function cycle(r){assert.deepEqual(r.virtual.issues.filter(i=>i.code==='import-cycle').map(i=>[i.cycle,i.blocking]),[[['a.mts','b.mts'],false]]);}
// Execute only these in-test authored sources, with a unique temp directory.
// Declaration-only input is deliberately never emitted or provided at runtime.
function withTemp(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lira-p0-authored-'));try{return fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
function runAuthored(files,entry,expression){return withTemp(dir=>{for(const [f,s]of Object.entries(files)){if(f.endsWith('.d.mts'))continue;assert.match(f,/^[a-z]+\.mts$/);const out=ts.transpileModule(s,{fileName:f,compilerOptions:emitOptions,reportDiagnostics:true});assert.deepEqual(out.diagnostics,[]);fs.writeFileSync(path.join(dir,f.replace(/\.mts$/,'.mjs')),out.outputText);if(f===entry&&Object.keys(files).some(n=>n.endsWith('.d.mts')))assert.equal(sf(f,out.outputText).statements.some(ts.isImportDeclaration),false,'type-only import remained executable');}
const url=pathToFileURL(path.join(dir,entry.replace(/\.mts$/,'.mjs'))).href;
const runner=`try { const m=await import(${JSON.stringify(url)}); console.log(JSON.stringify({ok:true,result:${expression}})); } catch(e) { console.log(JSON.stringify({ok:false,name:e.name,message:e.message})); }`;
const proc=spawnSync(process.execPath,['--input-type=module','-e',runner],{cwd:dir,encoding:'utf8',timeout:15000});assert.equal(proc.error,undefined);assert.equal(proc.status,0,proc.stderr);assert.equal(proc.stderr,'');return JSON.parse(proc.stdout);});}

// MOD-03.cycles#runtime, MOD-01.named-import-alias#runtime (live alias),
// partial MOD-01.emitted-js-mjs#runtime (.mjs only). Exact and containing
// targets are distinct; API-03.{exact,contains}-native-declaration partial.
test('P0 authored safe ESM cycle preserves live aliases, execution order and exact versus containing checker targets',()=>{
const files={'a.mts':'import {read} from "./b.mjs"; export let count=0; export function bump(){count++;} export function step(){const before=count; bump(); return [before,read()];}','b.mts':'import {count} from "./a.mjs"; export function read(){return count;}','app.mts':'import {step,count as value} from "./a.mjs"; export const result=[step(),step(),value];'};
const generated=reprint(files);const rs=[files,generated].map(map=>{const r=evidence(map,'app.mts');assert.deepEqual(r.diagnostics,[]);assert.deepEqual(r.omissions,[]);assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);assert.equal(r.counts.edges.verified,3);assert.equal(r.counts.bindings.verified,4);target(r,map,'a.mts','read','b.mts','read','exact','/body/1');target(r,map,'app.mts','step','a.mts','step','exact','/body/3');target(r,map,'app.mts','value','a.mts','count','contains','/body/1');target(r,map,'b.mts','count','a.mts','count','contains','/body/1');cycle(r);assert.deepEqual(r.virtual.reachable,['a.mts','app.mts','b.mts']);assert.deepEqual(runAuthored(map,'app.mts','m.result'),{ok:true,result:[[0,1],[1,2],2]});return r;});assert.deepEqual(graphIdentity(rs[0]),graphIdentity(rs[1]));
});

test('P0 authored eager ESM cycle preserves TDZ ReferenceError despite valid compiler targets',()=>{
const files={'a.mts':'import {b} from "./b.mjs"; export const a:number=b;','b.mts':'import {a} from "./a.mjs"; export const b:number=a;'};const generated=reprint(files);const results=[files,generated].map(map=>{const r=evidence(map,'a.mts');assert.deepEqual(r.diagnostics,[]);assert.deepEqual(r.omissions,[]);assert.equal(r.counts.bindings.verified,2);target(r,map,'a.mts','b','b.mts','b','contains','/body/1');target(r,map,'b.mts','a','a.mts','a','contains','/body/1');cycle(r);const value=runAuthored(map,'a.mts','m.a');assert.deepEqual(value,{ok:false,name:'ReferenceError',message:"Cannot access 'a' before initialization"});return r;});assert.deepEqual(graphIdentity(results[0]),graphIdentity(results[1]));
});

test('P0 declaration-only type star cycle keeps genuine terminal spans and emits no runtime dependency',()=>{
const files={'a.d.mts':'export type * from "./b.mjs"; export interface A {a:number}','b.d.mts':'export type * from "./a.mjs"; export interface B {b:number}','app.mts':'import type {A,B} from "./b.mjs"; export function read(a:A,b:B):number{return a.a;}'};
const generated=reprint(files);const results=[files,generated].map(map=>{const r=evidence(map,'app.mts');assert.deepEqual(r.diagnostics,[]);assert.deepEqual(r.omissions,[]);assert.ok(r.edges.every(e=>e.typeOnly&&e.status==='verified'&&e.virtual.declarationOnly));assert.ok(r.virtual.links.every(l=>l.declarationOnly));assert.deepEqual(r.virtual.reachable,['app.mts']);assert.deepEqual(r.virtual.issues,[]);for(const n of ['A','B']){const b=target(r,map,'app.mts',n,`${n.toLowerCase()}.d.mts`,n,'exact','/body/1');assert.equal(b.typeOnly,true);assert.equal(b.virtual.declarationOnly,true);}assert.deepEqual(runAuthored(map,'app.mts','m.read({a:7},{b:2})'),{ok:true,result:7});return r;});assert.deepEqual(graphIdentity(results[0]),graphIdentity(results[1]));
});

// API-03.host-isolation both variants. A physical host file is created to
// make a real decoy, but never passed to the supplied-map API or executed.
test('P0 supplied maps ignore actual host files and expose exact missing, traversal and absolute-path diagnostics in both modes',()=>withTemp(dir=>{
const child=path.join(dir,'project');fs.mkdirSync(child);const physical='export function x(){return 99;}';fs.writeFileSync(path.join(child,'decoy.mts'),physical);fs.writeFileSync(path.join(dir,'decoy.mts'),physical);const absolute=path.join(child,'decoy.mjs').replaceAll('\\','/');const cwd=process.cwd();try{process.chdir(child);for(const [spec,states]of [['./decoy.mjs',['missing','missing']],['./absent.mjs',['missing','missing']],['../decoy.mjs',['outside','outside']],[absolute,['external','unverified']]]){
const source=`import {x} from ${JSON.stringify(spec)};`;const files={'app.mts':source};const modes=[null,resolution];for(const [i,mode]of modes.entries()){const r=evidence(files,'app.mts',mode);const e=only(r.edges),b=only(r.bindings),d=only(r.diagnostics);assert.deepEqual([e.start,e.end,e.native.status,e.native.file,e.virtual.status,e.virtual.to],[0,source.length,'missing',undefined,states[i],null]);assert.deepEqual([d.file,d.code,d.category,d.message,d.text,d.start,d.end],['app.mts',2307,'error',`Cannot find module '${spec}' or its corresponding type declarations.`,JSON.stringify(spec),source.indexOf(JSON.stringify(spec)),source.length-1]);assert.deepEqual(r.omissions,[{from:'app.mts',specifier:spec,start:0,end:source.length,diagnostics:[2307]}]);assert.deepEqual(b.native.declarations,[]);assert.equal(b.virtual.declaration,undefined);assert.equal(b.matched,undefined);assert.notEqual(b.status,'verified');assert.deepEqual(r.virtual.links,[]);assert.deepEqual(r.virtual.reachable,['app.mts']);} }
// Explicit supplied file beats physical decoy with same relative name;
// it is the only permitted terminal, and its span reflects supplied bytes.
const map={'app.mts':'import {x} from "./decoy.mjs";','decoy.mts':'export function x(){return 1;}'};for(const mode of [null,resolution]){const r=evidence(map,'app.mts',mode);assert.deepEqual(r.diagnostics,[]);assert.deepEqual(r.omissions,[]);target(r,map,'app.mts','x','decoy.mts','x','exact','/body/0');assert.notEqual(map['decoy.mts'],fs.readFileSync(path.join(child,'decoy.mts'),'utf8'));}
}finally{process.chdir(cwd);}}));
