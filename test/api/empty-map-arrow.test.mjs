// LIRA-199 / #114. Authored controls only; no upstream code execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {spawnSync} from 'node:child_process';
import * as root from '@mmilad/lira';
import * as native from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,serializeIR} from '../../tools/bidirectional/index.mjs';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {strictOrdinaryBlockArrowReadMode} from '../../tools/bidirectional/native-projections.mjs';

const bare=createLira(), registered=createLira({plugins:[native.typescript]});
const map={kind:'map',entries:[]};
const lambda={kind:'lambda',receiver:'lexical',params:[],returns:null,expression:map};
const authored='module m\ndefine constant f = (lambda() -> inferred: map())';
// Prior portable v1 and native v1 documents issued by the pre-fix public APIs.
const oldPortable={version:1,ir:{module:{id:'mod_m',op:'module',name:'m'},body:[{id:'decl_f',op:'define',kind:'constant',name:'f',modifiers:{},init:lambda}]}};
const oldNative={version:1,ir:{module:{op:'module',name:'input',sourceKind:'module'},body:[{op:'define',kind:'constant',name:'f',modifiers:{export:true},init:lambda}]}};
const file=(r,target)=>{assert.ok(r.ok,JSON.stringify(r.issues));const f=r.files.find(f=>f.target===target);assert.ok(f,target);return f;};
const called=(code,expr,target=ts.ScriptTarget.ES2022)=>new Function('exports',ts.transpileModule(code,{compilerOptions:{target,module:ts.ModuleKind.CommonJS}}).outputText+'\nreturn ('+expr+');')({});
const fresh=(code,name='f')=>called(code,`(()=>{const a=${name}(),b=${name}();return [typeof a,a===b,a===undefined,a?Object.keys(a):null]})()`);
const freshObject=['object',false,false,[]], emptyBlock=['undefined',true,true,null];
function same(s){const r=native.roundTrip(s);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));return r;}
function program(files,emitDecl=false){
 const all=new Map([...Object.entries(librarySources()).map(([k,v])=>['/'+k,v]),...Object.entries(files)]),outputs=new Map();
 const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,moduleResolution:ts.ModuleResolutionKind.Node10,strict:true,types:[],lib:['lib.es2022.d.ts'],declaration:emitDecl,emitDeclarationOnly:emitDecl,noEmit:!emitDecl,skipLibCheck:true};
 const host={getSourceFile:(p,lang)=>all.has(p)?ts.createSourceFile(p,all.get(p),lang,true):undefined,getDefaultLibFileName:()=>'/lib.es2022.d.ts',getCurrentDirectory:()=> '/',getCanonicalFileName:p=>p,useCaseSensitiveFileNames:()=>true,getNewLine:()=> '\n',fileExists:p=>all.has(p),readFile:p=>all.get(p),directoryExists:p=>p==='/',writeFile:(p,s)=>outputs.set(p,s)};
 const p=ts.createProgram(Object.keys(files),options,host),diagnostics=ts.getPreEmitDiagnostics(p).map(d=>({code:d.code,file:d.file?.fileName,message:ts.flattenDiagnosticMessageText(d.messageText,'\n')}));
 if(emitDecl)p.emit();return {diagnostics,outputs};
}
function declarations(source,consumer='import {f} from "./input"; const x:{}=f();'){
 const p=program({'/input.ts':source,'/consumer.ts':consumer},true),dts=p.outputs.get('/input.d.ts');assert.equal(typeof dts,'string');
 const next=program({'/input.d.ts':dts,'/consumer.ts':consumer});return {dts,diagnostics:p.diagnostics,consumer:next.diagnostics};
}

test('authored portable empty map arrow and old v1 JSON return a fresh object in JS and fresh dict in Python',()=>{
 for(const a of [root,bare]) for(const input of [{from:'lira',source:authored},{from:'json',source:JSON.stringify(oldPortable)}]){
  const r=a.convert(input,{target:['ts','py','json']});const generated=file(r,'ts').code,py=file(r,'py').code,doc=JSON.parse(file(r,'json').code);
  assert.deepEqual(doc,oldPortable);assert.match(generated,/=> \(\{\}\)/);assert.deepEqual(fresh(generated),freshObject);
  assert.equal(py,'# module m\nfrom __future__ import annotations\nf = (lambda: {})\n');
  const actual=spawnSync('python3',['-I','-B','-c',py+'\nimport json\na=f(); b=f(); print(json.dumps([type(a).__name__, a is b, a is None, list(a)]))'],{encoding:'utf8',timeout:10000});
  assert.equal(actual.status,0,actual.stderr);assert.deepEqual(JSON.parse(actual.stdout),['dict',false,false,[]]);
 }
 assert.deepEqual(fresh(file(root.compile(oldPortable.ir,{target:'ts'}),'ts').code),freshObject);
 assert.ok(root.validate(oldPortable.ir).ok);
 for(const source of ['module m\ndefine constant f = (lambda() -> inferred: map(1))','module m\ndefine constant f = (lambda() -> inferred: map("x",1))']){
  const bad=root.convert({from:'lira',source},{target:['ts','py']});assert.equal(bad.ok,false);assert.equal(bad.files.length,0);assert.match(bad.issues[0].message,/only supports empty literals/);
 }
});

test('native default and registered empty map arrow JSON replay, compile and source-map ranges are exact',()=>{
 const source='// 🚀 header\r\nexport const f=()=>({});',r=same(source),p='/body/0/init/expression';assert.deepEqual(r.before.ir,oldNative.ir);
 for(const a of [native,registered]){
  const out=a.convert({from:'ts',source},{target:['ts','json','lira','py','facts'],sourceMap:true}),gen=file(out,'ts'),doc=JSON.parse(file(out,'json').code);
  assert.deepEqual(doc,oldNative);assert.deepEqual(fresh(gen.code,'exports.f'),freshObject);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,doc.ir);
  const before=compileUnit(source).file,after=compileUnit(gen.code).file;
  const object=sf=>{let n=sf.statements[0].declarationList.declarations[0].initializer;while(ts.isParenthesizedExpression(n))n=n.expression;assert.ok(ts.isArrowFunction(n));let b=n.body;while(ts.isParenthesizedExpression(b))b=b.expression;assert.ok(ts.isObjectLiteralExpression(b));return b;};
  const aObj=object(before),bObj=object(after),sourceSpan={start:aObj.getStart(before),end:aObj.end},generatedSpan={start:bObj.getStart(after),end:bObj.end};
  assert.deepEqual(r.before.spans[p],sourceSpan);assert.deepEqual(gen.map.find(m=>m.path===p),{...generatedSpan,path:p,source:{...sourceSpan,path:p}});
  const facts=JSON.parse(file(out,'facts').code);assert.ok(facts.operations.some(x=>x.action==='return'&&x.name==='expression'&&x.at==='/body/0/init'));assert.deepEqual(facts.links,[]);
  assert.match(file(out,'lira').code,/map\(\)/);assert.match(file(out,'py').code,/lambda: \{\}/);
  for(const d of [doc,oldNative]){
   const replay=a.convert({from:'json',source:JSON.stringify(d)},{target:'ts',sourceMap:true}),f=file(replay,'ts');assert.deepEqual(replay.ir,d.ir);assert.equal(replay.source,f.code);assert.notEqual(replay.source,source);assert.deepEqual(f.map.find(m=>m.path===p).source,{...generatedSpan,path:p});assert.deepEqual(fresh(f.code,'exports.f'),freshObject);
  }
  if(a.compile){const compiled=a.compile(doc.ir,{target:'ts',sourceMap:true}),f=file(compiled,'ts');assert.equal(compiled.source,f.code);assert.notEqual(compiled.source,source);assert.deepEqual(f.map.find(m=>m.path===p).source,{...generatedSpan,path:p});assert.deepEqual(fresh(f.code,'exports.f'),freshObject);assert.ok(a.validate(doc.ir).ok);}
 }
 assert.deepEqual(JSON.parse(serializeIR(r.before.ir).code),oldNative);
});

test('actual declarations and second consumer distinguish empty expression object from void, including native type context',()=>{
 for(const s of ['export const f=()=>({});','export const f=()=>(({}));','export const f=():{}=>({});','export const f:()=>{}=()=>({});','export const f=<T>(x:T)=>({});']){
  const consumer=s.includes('<T>')?'import {f} from "./input";const x:{}=f(1);':undefined;
  const r=same(s),a=declarations(s,consumer),b=declarations(r.code,consumer);assert.deepEqual(a.diagnostics,[]);assert.deepEqual(a.consumer,[]);assert.match(a.dts,/=> \{\}/);assert.deepEqual(b,a,s);assert.deepEqual(fresh(r.code,'exports.f'),freshObject);
 }
 const s='export const f=()=>{};',r=same(s),a=declarations(s),b=declarations(r.code);assert.deepEqual(a,b);assert.match(a.dts,/=> void/);assert.equal(a.diagnostics[0].code,2322);assert.equal(a.consumer[0].code,2322);assert.deepEqual(fresh(r.code,'exports.f'),emptyBlock);assert.deepEqual(r.before.ir.body[0].init.body,[]);assert.ok(!('expression' in r.before.ir.body[0].init));
});

test('nonempty record, computed object, explicit block return, async and const-asserted body keep their original forms',async()=>{
 const controls=[['export const f=()=>({x:1});','record',{x:1}],['export const f=()=>({["x"]:1});','ts.object',{x:1}],['export const f=()=>{return {};};',undefined,{}],['export const f=()=>({} as const);','ts.as',{}]];
 for(const [s,kind,value]of controls){const r=same(s),n=r.before.ir.body[0].init;assert.equal(n.expression?.kind,kind);assert.deepEqual(called(r.code,'exports.f()'),value);assert.deepEqual(declarations(s),declarations(r.code));const old=JSON.parse(serializeIR(r.before.ir).code);assert.deepEqual(importJSON(JSON.stringify(old)).ir,old.ir);}
 const a=same('export const f=async()=>({});');assert.equal(a.before.ir.body[0].init.kind,'ts.native_callable');assert.deepEqual(a.before.ir.body[0].init.expression,map);const values=await called(a.code,'Promise.all([exports.f(),exports.f()])');assert.deepEqual(values,[{},{}]);assert.notEqual(values[0],values[1]);
 const callback=same('export function f(xs:number[]){return xs.map(x=>({}));}');assert.deepEqual(callback.before.ir.body[0].body[0].value.args[0].expression,map);for(const target of [ts.ScriptTarget.ES2015,ts.ScriptTarget.ES2022])assert.deepEqual(called(callback.code,'(()=>{const a=exports.f([1,2]);return [a,a[0]===a[1]]})()',target),[[{},{}],false]);
 const nested=same('export const f=()=>()=>({});');assert.deepEqual(called(nested.code,'(()=>{const g=exports.f();return [g(),g()===g()]})()'),[{},false]);
});

test('strict canonical lambda and true block preserve raw compiler AST; out-of-scope grouping and comments still refuse',()=>{
 const strict={sourceTrivia:'preserve'};
 for(const [s,result]of [['export const f = (() => ({}));',freshObject],['export const f = (() => {});',emptyBlock]]){
  const r=native.roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(s).file),triviaAstShape(compileUnit(r.code).file));assert.deepEqual(fresh(r.code,'exports.f'),result);const doc=JSON.parse(serializeIR(r.before.ir).code);assert.equal(doc.version,3);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,doc.ir);
 }
 for(const s of ['export const f=()=>({});','export const f=()=>(({}));','export const f = (() => (({})));','export const f=()=>{};','export const f=async()=>({});']){
  // The actual empty block now has its own independently proved profile.
  // Retain every original negative and exact old-mode refusal assertion.
  const r=native.roundTrip(s,undefined,s==='export const f=()=>{};'?{...strict,[strictOrdinaryBlockArrowReadMode]:false}:strict);assert.equal(r.ok,false,s);assert.match(r.errors[0].message,/original native AST/);
 }
 const c=native.roundTrip('export const f=()=>({/*empty*/});',undefined,strict);assert.equal(c.ok,false);assert.match(c.errors[0].message,/internal comment/);
});
