import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {convert,compile,parse,validate,typescript,roundTrip} from '@mmilad/lira/typescript';
import {convert as portableConvert,parse as portableParse} from '@mmilad/lira';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,serializeIR,emit,operations} from '../../tools/bidirectional/index.mts';
import {emitTypeScript,emitPython} from '../../tools/emitters.mts';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {ts} from '../../tools/bidirectional/platform.mts';
const numberKind='ts.signed_number_literal',bigintKind='ts.signed_bigint_literal',strict={sourceTrivia:'preserve'};
const native=createLira({plugins:[typescript]});
function virtualProgram(files,emitDecl=false){
 const all=new Map([...Object.entries(librarySources()).map(([k,v])=>['/'+k,v]),...Object.entries(files)]),outputs=new Map();
 const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,moduleResolution:ts.ModuleResolutionKind.Node10,strict:true,types:[],lib:['lib.es2022.d.ts'],declaration:emitDecl,emitDeclarationOnly:emitDecl,noEmit:!emitDecl,skipLibCheck:true};
 const host={getSourceFile:(p,lang)=>all.has(p)?ts.createSourceFile(p,all.get(p),lang,true):undefined,getDefaultLibFileName:()=>'/lib.es2022.d.ts',getCurrentDirectory:()=> '/',getCanonicalFileName:p=>p,useCaseSensitiveFileNames:()=>true,getNewLine:()=> '\n',fileExists:p=>all.has(p),readFile:p=>all.get(p),directoryExists:p=>p==='/',writeFile:(p,s)=>outputs.set(p,s)};
 const program=ts.createProgram(Object.keys(files),options,host),diagnostics=ts.getPreEmitDiagnostics(program).map(d=>({code:d.code,file:d.file?.fileName,message:ts.flattenDiagnosticMessageText(d.messageText,'\n')}));
 if(emitDecl)program.emit();
 return {diagnostics,outputs};
}
function declarations(source,consumer=''){
 const actual=virtualProgram({'/input.ts':source,'/consumer.ts':consumer},true),dts=actual.outputs.get('/input.d.ts');assert.equal(typeof dts,'string');
 const second=virtualProgram({'/input.d.ts':dts,'/consumer.ts':consumer});return {dts,diagnostics:actual.diagnostics,consumer:second.diagnostics};
}
function same(source){const r=roundTrip(source);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));return r;}
function runtime(source,expr,target=ts.ScriptTarget.ES2022){const compiled=ts.transpileModule(source,{compilerOptions:{target,module:ts.ModuleKind.CommonJS}}).outputText;return new Function('exports',compiled+'\nreturn '+expr+';')({});}
function paths(v,path='',out=[]){if(!v||typeof v!=='object')return out;if(v.kind===numberKind||v.kind===bigintKind)out.push([path,v]);for(const[k,x]of Object.entries(v))paths(x,path+'/'+k,out);return out;}

test('actual declaration emit and second virtual consumer preserve signed literal type, not deliberately widened operand grouping',()=>{
 const cases=[
 ['export const SORT=-1;','import {SORT} from "./input";const s:-1|1=SORT;','-1'],
 ['export const SORT=-1n;','import {SORT} from "./input";const s:-1n|1n=SORT;','-1n'],
 ['export const SORT=-0;','import {SORT} from "./input";const s:0=SORT;','0'],
 ['export const SORT=-0.5;','import {SORT} from "./input";const s:-0.5=SORT;','-0.5'],
 ['export const SORT=-0x10;','import {SORT} from "./input";const s:-16=SORT;','-16'],
 ['export const SORT=-1_000;','import {SORT} from "./input";const s:-1000=SORT;','-1000'],
 ['export const SORT=[-1,1] as const;','import {SORT} from "./input";const s:readonly [-1,1]=SORT;','readonly [-1, 1]'],
 ['export const SORT={n:-1} as const;','import {SORT} from "./input";const s:{readonly n:-1}=SORT;','readonly n: -1'],
 ['export function f(a:number,b:number){return a<b?-1:1;}','import {f} from "./input";const s:-1|1=f(1,2);','1 | -1'],
 ['export const SORT:-1|1=-1;','import {SORT} from "./input";const s:-1|1=SORT;','-1 | 1'],
 ['export class C{readonly n=-1;}','import {C} from "./input";const s:-1=new C().n;','readonly n = -1'],
 ['function id<T>(v:T):T{return v;}export const SORT=id(-1);','import {SORT} from "./input";const s:-1=SORT;','-1'],
 ['function pick(x:-1):"literal"; function pick(x:number):"other"; function pick(x:number):"literal"|"other"{return x===-1?"literal":"other";}export const SORT=pick(-1);','import {SORT} from "./input";const s:"literal"=SORT;','"literal"']
 ];
 for(const [source,consumer,need]of cases){
  const before=declarations(source,consumer),r=same(source),after=declarations(r.code,consumer);assert.deepEqual(before.diagnostics,[],source);assert.deepEqual(before.consumer,[],source);assert.deepEqual(after,before,source);assert.ok(before.dts.includes(need),before.dts);assert.ok(paths(r.before.ir).length,source);
 }
 for(const [source,consumer]of [['export const SORT=-(1);','import {SORT} from "./input";const s:-1=SORT;'],['export const SORT=-((1n));','import {SORT} from "./input";const s:-1n=SORT;']]){
  const r=same(source),a=declarations(source,consumer),b=declarations(r.code,consumer);assert.deepEqual(a,b);assert.equal(a.diagnostics[0].code,2322);assert.equal(a.consumer[0].code,2322);assert.equal(r.before.ir.body[0].init.kind,'unary');assert.equal(paths(r.before.ir).length,0);
 }
 const old=declarations('export const SORT=-(1);',cases[0][1]);assert.equal(old.diagnostics[0].code,2322);assert.match(old.dts,/: number/);
 const tsType=importTypeScript('export type N=-1|-1n;');assert.equal(paths(tsType.ir).length,0);
});

test('direct, registered, JSON replay and compile preserve signed source with checked original/generated ranges and version-2 native shapes',()=>{
 const s='// 🚀 header\r\nexport const SORT:-1|1 = -0x1;',r=same(s),key='/body/0/init',source=compileUnit(s).file,n=source.statements[0].declarationList.declarations[0].initializer;assert.deepEqual(r.before.ir.body[0].init,{kind:numberKind,operator:'-',operand:{text:'0x1'},text:'-0x1'});
 for(const adapter of [{convert,compile,parse,validate},native]){
  const out=adapter.convert({from:'ts',source:s},{target:['ts','json','facts','keywords'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));const tsFile=out.files.find(f=>f.target==='ts'),doc=JSON.parse(out.files.find(f=>f.target==='json').code);assert.equal(doc.version,2);assert.deepEqual(doc.ir,r.before.ir);assert.deepEqual(declarations(tsFile.code),declarations(s));
  const map=tsFile.map,gf=compileUnit(tsFile.code).file,g=gf.statements[0].declarationList.declarations[0].initializer.expression;const pairs=[[key,n,g],[key+'/operator',n.getFirstToken(source),g.getFirstToken(gf)],[key+'/operand',n.operand,g.operand]];
  for(const[p,a,b]of pairs){const src={start:a.getStart(source),end:a.end},dest={start:b.getStart(gf),end:b.end},m=map.find(x=>x.path===p);assert.deepEqual(r.before.spans[p],src);assert.deepEqual(m.source,{path:p,...src});assert.deepEqual([m.start,m.end],[dest.start,dest.end]);}
  const replay=adapter.convert({from:'json',source:JSON.stringify(doc)},{target:'ts',sourceMap:true});assert.ok(replay.ok,JSON.stringify(replay.issues));assert.deepEqual(replay.ir,doc.ir);assert.ok(replay.files[0].map.every(m=>!m.source));assert.deepEqual(declarations(replay.files[0].code),declarations(s));
  const compiled=adapter.compile?adapter.compile(doc.ir,{target:'ts',sourceMap:true}):adapter.convert({from:'json',source:JSON.stringify(doc.ir)},{target:'ts',sourceMap:true});assert.ok(compiled.ok);assert.ok(compiled.files[0].map.every(m=>!m.source));assert.deepEqual(declarations(compiled.files[0].code),declarations(s));
  assert.equal((adapter.parse?adapter.parse({from:'json',source:JSON.stringify({...doc,version:1})}):adapter.convert({from:'json',source:JSON.stringify({...doc,version:1})},{target:'ts'})).ok,false);
  const facts=JSON.parse(out.files.find(f=>f.target==='facts').code);assert.ok(!facts.operations.some(f=>f.at.startsWith(key)));assert.ok(!facts.links.some(l=>l.at.startsWith(key)));
 }
 assert.ok(validate(r.before.ir).ok);assert.equal(portableParse({from:'json',source:serializeIR(r.before.ir).code}).ok,false);
});

test('signed native scope keeps negative zero, bigint, precision and operand precedence at runtime',()=>{
 const s='export const a=-0; export const b=-1n; export const c=-9007199254740993; export const d=-1e309; export const e=(-2)**3; export const f=(-1).toString(); export const g=true?-1:1; export const h=-(-1);';const r=same(s);
 for(const source of [s,r.code])assert.deepEqual(runtime(source,'[Object.is(exports.a,-0),exports.b,exports.c,exports.d,exports.e,exports.f,exports.g,exports.h]'),[true,-1n,-9007199254740992,-Infinity,-8,'-1',-1,1]);
 assert.ok(paths(r.before.ir).some(([,v])=>v.kind===bigintKind&&v.operand.text==='1n'));assert.ok(paths(r.before.ir).some(([,v])=>v.operand.text==='9007199254740993'));assert.deepEqual(declarations(r.code),declarations(s));
 const strictOk=roundTrip('export const SORT=-1;',undefined,strict);assert.ok(strictOk.ok);assert.deepEqual(triviaAstShape(compileUnit(strictOk.code).file),triviaAstShape(compileUnit('export const SORT=-1;').file));
 const strictGrouped=roundTrip('export const SORT=(-1);',undefined,strict);assert.equal(strictGrouped.ok,false);assert.match(strictGrouped.errors[0].message,/original native AST/);
 const comment='export const x=-/* exact */1;';const defaultR=same(comment);assert.match(defaultR.code,/\/\* exact \*\//);const strictR=roundTrip(comment,undefined,strict);assert.equal(strictR.ok,false);assert.match(strictR.errors[0].message,/internal comment/);
 const grouped=roundTrip('function f(a:number,b:number){return a<b?-1:1;}',undefined,strict);assert.ok(grouped.ok);assert.equal(grouped.before.ir.body[0].body[0].value.then.kind,'ts.grouped_unary');assert.equal(paths(grouped.before.ir).length,0);
});

test('checked finite native numeric bridge uses existing portable literal semantics and refuses unsafe or negative-zero lowering explicitly',()=>{
 for(const [literal,value]of [['-1',-1],['-0.5',-0.5],['-.5',-0.5],['-1_000',-1000],['-0x10',-16],['-0b10',-2],['-0o10',-8],['-1e3',-1000],['-1.',-1]]){
  const s='export const x='+literal+';',r=convert({from:'ts',source:s},{target:['ts','lira','py','keywords'],sourceMap:true});assert.ok(r.ok,JSON.stringify(r.issues));const lira=r.files.find(f=>f.target==='lira'),py=r.files.find(f=>f.target==='py'),keywords=JSON.parse(r.files.find(f=>f.target==='keywords').code);
  assert.deepEqual(keywords.targets.lira,[]);assert.deepEqual(keywords.targets.py,[]);assert.match(lira.code,new RegExp('= '+String(value).replace('.','\\.')+'\\n$'));assert.ok(py.map.some(m=>m.path==='/body/0/init'&&m.source?.path==='/body/0/init'));
  const replay=portableConvert({from:'lira',source:lira.code},{target:['ts','py']});assert.ok(replay.ok,JSON.stringify(replay.issues));assert.deepEqual(declarations(replay.files.find(f=>f.target==='ts').code),declarations(s));assert.equal(runtime(replay.files.find(f=>f.target==='ts').code,'exports.x'),value);assert.equal(replay.files.find(f=>f.target==='py').code,py.code);const run=spawnSync('python3',['-I','-B','-c',py.code+'\nimport json\nprint(json.dumps(x))'],{encoding:'utf8',timeout:10000});assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout),value);
  assert.equal(r.ir.body[0].init.kind,numberKind);
 }
 for(const literal of ['-0','-0.0','-1e-999','-1e309','-9007199254740993','-/*c*/1','-1n']){
  const s='export const x='+literal+';',r=convert({from:'ts',source:s},{target:['ts','lira','py','keywords'],sourceMap:true});assert.equal(r.ok,false,literal);assert.deepEqual(r.files.map(f=>f.target),['ts','keywords']);for(const target of ['lira','py'])assert.ok(r.issues.some(i=>i.target===target&&i.path==='/body/0/init'&&[numberKind,bigintKind].includes(i.keyword)));
 }
 const old=portableConvert({from:'lira',source:'module m\ndefine constant x = - (1)'},{target:['ts','py']});assert.ok(old.ok);assert.match(old.files[0].code,/-\(1\)/);
 const source='export const x=-1;',r=convert({from:'ts',source},{target:'json'}),replay=convert({from:'json',source:r.files[0].code},{target:'py',sourceMap:true});assert.ok(replay.ok);assert.ok(replay.files[0].map.every(m=>!m.source));
});

test('signed native candidate rejects forged token, sign, text, version and native-to-portable bypass',()=>{
 const source='export const SORT=-1;',r=same(source),doc=JSON.parse(serializeIR(r.before.ir).code),v=x=>x.body[0].init;
 for(const mutate of [x=>v(x).operator='+',x=>v(x).operand.text='2',x=>v(x).text='-(1)',x=>v(x).text='-1; throw 1',x=>v(x).text='-1n',x=>v(x).kind=bigintKind,x=>v(x).operand.value=1,x=>v(x).extra=true,x=>v(x).operand=null,x=>v(x).text='-(1)+0']){
  const ir=structuredClone(doc.ir);mutate(ir);assert.equal(emit(ir,'ts').code,null);assert.equal(serializeIR(ir).code,null);assert.equal(importJSON(JSON.stringify({version:2,ir})).ir,null);assert.equal(emit(ir,'py').code,null);assert.equal(emit(ir,'dsl').code,null);
 }
 assert.throws(()=>emitTypeScript(doc.ir),/compiler validation/);assert.throws(()=>emitPython(doc.ir),/no proven Python lowering/);
 assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);assert.equal(importJSON(JSON.stringify({...doc,version:3})).ir,null);
 const changed=structuredClone(doc.ir);v(changed).text='-2';v(changed).operand.text='2';assert.ok(emit(changed,'ts').code);const newDoc=serializeIR(changed);assert.ok(newDoc.code);assert.equal(declarations(emit(changed,'ts').code).dts,'export declare const SORT = -2;\n');
});

// Exact archived reader 2a97ee76a980f8b6e6be62a3a84d401741bef923.
const priorDocs=[{"version":1,"ir":{"module":{"op":"module","name":"input","sourceKind":"module"},"body":[{"op":"define","kind":"constant","name":"x","modifiers":{"export":true},"init":{"kind":"unary","op":"-","expr":{"kind":"literal","type":"number","value":1}}}]}},{"version":2,"ir":{"module":{"op":"module","name":"input","sourceKind":"module"},"body":[{"op":"define","kind":"constant","name":"x","modifiers":{"export":true},"init":{"kind":"opaque","language":"ts","syntax":"CallExpression","text":"(()=>{return -1;})()"}}]}},{"version":2,"ir":{"module":{"op":"module","name":"input","sourceKind":"module"},"body":[{"op":"define","kind":"constant","name":"x","modifiers":{"export":true},"init":{"kind":"unary","op":"-","expr":{"kind":"opaque","language":"ts","syntax":"BigIntLiteral","text":"1n"}}}]}},{"version":3,"ir":{"module":{"op":"module","name":"input","sourceKind":"module","tsTrivia":{"kind":"ts.trivia","gaps":[{"left":null,"right":"/body/0","parts":[{"kind":"ts.comment","form":"doc","text":"/** doc */","owner":"/body/0","ordinal":0},{"kind":"ts.whitespace","text":"\n"}]}],"covered":[]}},"body":[{"op":"define","kind":"constant","name":"x","modifiers":{"export":true},"init":{"kind":"unary","op":"-","expr":{"kind":"literal","type":"number","value":1}}}]}},{"version":3,"ir":{"module":{"op":"module","name":"input","sourceKind":"script","tsTrivia":{"kind":"ts.trivia","gaps":[],"covered":[],"exprSyntax":"authored-groups-v1"}},"body":[{"op":"define","kind":"function","name":"f","modifiers":{},"params":[{"name":"a","type":"number"}],"returns":null,"body":[{"op":"return","value":{"kind":"ts.grouped_binary","operator":"+","left":{"kind":"ref","name":"a"},"right":{"kind":"ts.grouped_unary","operator":"-","expr":{"kind":"literal","type":"number","value":1},"text":"-1"},"text":"a+-1"}}]},{"op":"define","kind":"constant","name":"x","modifiers":{},"init":{"kind":"unary","op":"-","expr":{"kind":"literal","type":"number","value":1}}}]}},{"version":3,"ir":{"module":{"op":"module","name":"input","sourceKind":"script","tsTrivia":{"kind":"ts.trivia","gaps":[],"covered":[],"exprSyntax":"authored-groups-defaults-v2"}},"body":[{"op":"define","kind":"function","name":"f","modifiers":{},"params":[{"name":"a","type":null,"default":{"kind":"ts.grouped_binary","operator":"+","left":{"kind":"literal","type":"number","value":1},"right":{"kind":"literal","type":"number","value":2},"text":"1+2"}}],"returns":null,"body":[{"op":"return","value":{"kind":"ref","name":"a"}}]},{"op":"define","kind":"constant","name":"x","modifiers":{},"init":{"kind":"unary","op":"-","expr":{"kind":"literal","type":"number","value":1}}}]}},{"version":3,"ir":{"module":{"op":"module","name":"input","sourceKind":"script","tsTrivia":{"kind":"ts.trivia","gaps":[],"covered":[],"typeSyntax":"function-binders-v1"}},"body":[{"op":"define","kind":"function","name":"f","modifiers":{},"params":[{"name":"cb","type":{"kind":"ts.function","params":[{"name":"x","type":"number"}],"returns":"boolean"}}],"returns":null,"body":[{"op":"return","value":{"kind":"call","callee":{"kind":"ref","name":"cb"},"args":[{"kind":"literal","type":"number","value":1}]}}]},{"op":"define","kind":"constant","name":"x","modifiers":{},"init":{"kind":"unary","op":"-","expr":{"kind":"literal","type":"number","value":1}}}]}},{"version":3,"ir":{"module":{"op":"module","name":"input","sourceKind":"script","tsTrivia":{"kind":"ts.trivia","gaps":[],"covered":[],"typeSyntax":"function-binders-v1","exprSyntax":"authored-groups-v1"}},"body":[{"op":"define","kind":"function","name":"f","modifiers":{},"params":[{"name":"cb","type":{"kind":"ts.function","params":[{"name":"x","type":"number"}],"returns":"boolean"}}],"returns":null,"body":[{"op":"return","value":{"kind":"ts.grouped_binary","operator":"&&","left":{"kind":"call","callee":{"kind":"ref","name":"cb"},"args":[{"kind":"literal","type":"number","value":1}]},"right":{"kind":"literal","type":"boolean","value":true},"text":"cb(1)&&true"}}]},{"op":"define","kind":"constant","name":"x","modifiers":{},"init":{"kind":"unary","op":"-","expr":{"kind":"literal","type":"number","value":1}}}]}},{"version":2,"ir":{"module":{"op":"module","name":"input","sourceKind":"module"},"body":[{"op":"define","kind":"constant","name":"i","modifiers":{"export":true},"init":{"kind":"ts.native_callable","form":"arrow","receiver":"lexical","async":true,"params":[],"returns":null,"text":"async()=>-1","expression":{"kind":"unary","op":"-","expr":{"kind":"literal","type":"number","value":1}}}}]}},{"version":3,"ir":{"module":{"op":"module","name":"input","sourceKind":"module","tsTrivia":{"kind":"ts.trivia","gaps":[],"covered":[]}},"body":[{"op":"define","kind":"constant","name":"i","modifiers":{"export":true},"init":{"kind":"ts.native_callable","form":"arrow","receiver":"lexical","async":true,"params":[],"returns":null,"text":"async()=>-1","expression":{"kind":"unary","op":"-","expr":{"kind":"literal","type":"number","value":1}}}}]}}];
test('previous native v1/v2/v3 documents remain exact old shapes including signed tokens inside retained parent projections',()=>{
 assert.deepEqual(priorDocs.map(d=>d.version),[1,2,2,3,3,3,3,3,2,3]);for(const doc of priorDocs){const text=JSON.stringify(doc),r=importJSON(text);assert.ok(r.ir,JSON.stringify(r.errors));assert.deepEqual(r.ir,doc.ir);assert.equal(paths(r.ir).length,0);assert.deepEqual(JSON.parse(serializeIR(r.ir).code),doc);
 const out=convert({from:'json',source:text},{target:'ts',sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));assert.ok(out.files[0].map.length);assert.equal(paths(out.ir).length,0);}
 const old=priorDocs[0],source=convert({from:'json',source:JSON.stringify(old)},{target:'ts'});assert.match(source.files[0].code,/-\(1\)/);assert.equal(declarations(source.files[0].code).dts,'export declare const x: number;\n');
});

// Portable acceptance observations captured from the exact previous reader.
const priorPortable=[{"val":"-1","files":[["ts","// module input\nexport const x = -(1);\n"],["lira","module input\ndefine export constant x = - (1)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-1.0)\n"]]},{"val":"-0","files":[["ts","// module input\nexport const x = -(0);\n"],["lira","module input\ndefine export constant x = - (0)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-0.0)\n"]]},{"val":"-0.5","files":[["ts","// module input\nexport const x = -(0.5);\n"],["lira","module input\ndefine export constant x = - (0.5)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-0.5)\n"]]},{"val":"-1_000","files":[["ts","// module input\nexport const x = -(1000);\n"],["lira","module input\ndefine export constant x = - (1000)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-1000.0)\n"]]},{"val":"-0x10","files":[["ts","// module input\nexport const x = -(16);\n"],["lira","module input\ndefine export constant x = - (16)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-16.0)\n"]]},{"val":"-1e3","files":[["ts","// module input\nexport const x = -(1000);\n"],["lira","module input\ndefine export constant x = - (1000)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-1000.0)\n"]]},{"val":"-(1)","files":[["ts","// module input\nexport const x = -(1);\n"],["lira","module input\ndefine export constant x = - (1)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-1.0)\n"]]},{"val":"-1e309","files":[["ts","// module input\nexport const x = -((1e309));\n"]]},{"val":"-9007199254740993","files":[["ts","// module input\nexport const x = -(9007199254740992);\n"],["lira","module input\ndefine export constant x = - (9007199254740992)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-9007199254740992.0)\n"]]},{"val":"-1.","files":[["ts","// module input\nexport const x = -(1);\n"],["lira","module input\ndefine export constant x = - (1)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-1.0)\n"]]},{"val":"-.5","files":[["ts","// module input\nexport const x = -(0.5);\n"],["lira","module input\ndefine export constant x = - (0.5)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-0.5)\n"]]},{"val":"-/*c*/1","files":[["ts","// module input\nexport const x = -(1);\n"],["lira","module input\ndefine export constant x = - (1)\n"],["py","# module input\nfrom __future__ import annotations\nx = (-1.0)\n"]]},{"val":"-1n","files":[["ts","// module input\nexport const x = -((1n));\n"]]}];
test('measured prior supported portable negatives retain runtime and improve literal type, with specific fail-closed boundaries',()=>{
 const refused=new Set(['-0','-1e309','-9007199254740993','-/*c*/1','-1n']);
 for(const old of priorPortable){const s='export const x = '+old.val+';',r=convert({from:'ts',source:s},{target:['ts','lira','py']});const previous=new Map(old.files),now=new Map(r.files.map(f=>[f.target,f.code]));
  assert.ok(now.has('ts'),old.val);
  if(refused.has(old.val)){assert.equal(now.has('lira'),false);assert.equal(now.has('py'),false);assert.ok(r.issues.some(i=>i.path==='/body/0/init'&&[numberKind,bigintKind].includes(i.keyword)));
   if(old.val==='-0'){assert.ok(previous.has('lira'));const oldReplay=portableConvert({from:'lira',source:previous.get('lira')},{target:'ts'});assert.match(declarations(oldReplay.files[0].code).dts,/: number/);assert.match(declarations(now.get('ts')).dts,/= 0;/);assert.ok(Object.is(runtime(now.get('ts'),'exports.x'),-0));}
   continue;
  }
  assert.ok(previous.has('lira')&&previous.has('py')&&now.has('lira')&&now.has('py'),old.val);
  const oldPy=spawnSync('python3',['-I','-B','-c',previous.get('py')+'\nimport json\nprint(json.dumps(x))'],{encoding:'utf8',timeout:10000});const newPy=spawnSync('python3',['-I','-B','-c',now.get('py')+'\nimport json\nprint(json.dumps(x))'],{encoding:'utf8',timeout:10000});assert.equal(oldPy.status,0,oldPy.stderr);assert.equal(newPy.status,0,newPy.stderr);assert.equal(JSON.parse(oldPy.stdout),JSON.parse(newPy.stdout));
  const replay=portableConvert({from:'lira',source:now.get('lira')},{target:'ts'});assert.ok(replay.ok);assert.deepEqual(declarations(replay.files[0].code),declarations(s));
 }
});

// Exact document written by the reader at 24929832 (before the GitHub #112 loop follow-up).
const priorGroupedLoop={"version":2,"ir":{"module":{"op":"module","name":"input","sourceKind":"module"},"body":[{"op":"define","kind":"constant","name":"A","modifiers":{"export":true},"init":{"kind":"ts.signed_number_literal","operator":"-","operand":{"text":"1"},"text":"-1"}},{"op":"define","kind":"function","name":"f","modifiers":{"export":true},"params":[{"name":"n","type":"number"}],"returns":"number","body":[{"op":"define","kind":"variable","name":"r","modifiers":{},"init":{"kind":"literal","type":"number","value":0}},{"op":"opaque","language":"ts","syntax":"ForStatement","text":"for(let i=(-2);i<n;i++){r+=i;}"},{"op":"return","value":{"kind":"ref","name":"r"}}]}]}};
test('signed literals at the root of a for clause reprint in default and strict mode, through JSON and with exact maps',()=>{
 const wrap=b=>'export function f(n:number,o:{p:number}):number{let r=0;'+b+'return r;}';
 const cases=[
  ['for(let i=-2;i<n;i++){r+=i;}',1,3],['for(let i=-2,j=0;i<n;i++,j++){r+=j;}',1,3],['for(let i:number=-0x2;i<n;i++){r+=i;}',1,3],
  ['for(let i=-2;i<=2;i++){for(let j=-2;j<=2;j++){r+=i*j+n;}}',2,3],['for(let i=n;i>0;i+=-1){r+=i;}',1,3],['for(let i=n;i>0;i=-1){r+=i;}',1,3],
  ['for(o.p=-1;o.p<n;o.p++){r+=o.p;}',1,3],['for(let i=0;-1;i++){if(i>n){break;}r+=i;}',1,3]
 ];
 for(const [body,count,n]of cases){
  const s=wrap(body),r=same(s),loop=r.before.ir.body[0].body[1];assert.equal(loop.op,'ts.for',body);assert.equal(paths(loop).length,count,body);
  const call='exports.f('+n+',{p:0})';assert.equal(runtime(r.code,call),runtime(s,call),body);assert.deepEqual(declarations(r.code),declarations(s),body);
  const doc=serializeIR(r.before.ir).code,json=importJSON(doc);assert.deepEqual(json.ir,r.before.ir);const replay=emit(json.ir,'ts');assert.equal(replay.code,r.code,body);
  const st=roundTrip(s,undefined,strict);if(count===1){assert.ok(st.ok,body+JSON.stringify(st.errors));assert.deepEqual(triviaAstShape(compileUnit(st.code).file),triviaAstShape(compileUnit(s).file));}
 }
 const big=same('export function f(n:bigint):bigint{let r=0n;for(let i=-2n;i<n;i++){r+=i;}return r;}');assert.equal(big.before.ir.body[0].body[1].init[0].init.kind,bigintKind);assert.equal(runtime(big.code,'exports.f(3n)'),0n);
 const s=wrap(cases[0][0]),out=convert({from:'ts',source:s},{target:'ts',sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));
 const m=out.files[0].map.find(x=>x.path==='/body/0/body/1/init/0/init');assert.equal(out.files[0].code.slice(m.start,m.end),'-2');assert.equal(s.slice(m.source.start,m.source.end),'-2');
});

test('only the writer grouping of a signed for clause is read back, and strict or earlier documents keep authored groups',()=>{
 const wrap=v=>'export function f(n:number):number{let r=0;for(let i='+v+';i<n;i++){r+=i;}return r;}',loop=ir=>ir.body.at(-1).body[1];
 const plain=same(wrap('-2')),grouped=same(wrap('(-2)'));assert.deepEqual(grouped.before.ir,plain.before.ir);assert.equal(grouped.code,plain.code);
 for(const v of ['((-2))','(/* why */-2)','(\n-2)','(-(2))','(+2)','(n)','(0)']){const r=same(wrap(v));assert.equal(loop(r.before.ir).op,'opaque',v);assert.ok(r.code.includes('let i='+v),v);}
 assert.equal(loop(same(wrap('-(2)')).before.ir).init[0].init.kind,'unary');
 const st=roundTrip(wrap('(-2)'),undefined,strict);assert.ok(st.ok,JSON.stringify(st.errors));assert.equal(loop(st.before.ir).op,'opaque');assert.ok(st.code.includes('let i=(-2)'));
 const old=importJSON(JSON.stringify(priorGroupedLoop));assert.ok(old.ir,JSON.stringify(old.errors));assert.deepEqual(old.ir,priorGroupedLoop.ir);assert.equal(loop(old.ir).op,'opaque');
 const replay=convert({from:'json',source:JSON.stringify(priorGroupedLoop)},{target:'ts'});assert.ok(replay.ok,JSON.stringify(replay.issues));assert.deepEqual(replay.ir,priorGroupedLoop.ir);
});

test('exact signed for-clause wrapper preserves sign-to-operand trivia without admitting wrapper trivia or changing old documents',()=>{
 const wrap=v=>'// 🚀 header\r\nexport function f(n:number){let r=0;for(let i='+v+';i<n;i++){r+=i;}return r;}',loop=ir=>ir.body[0].body[1],key='/body/0/body/1/init/0/init';
 function checkMaps(source,out,text){
  const root=source.indexOf(text),code=out.files[0].code,target=code.indexOf(text);assert.ok(root>=0&&target>=0);
  for(const [path,start,end] of [[key,0,text.length],[key+'/operator',0,1],[key+'/operand',text.length-1,text.length]]){
   const m=out.files[0].map.find(x=>x.path===path);assert.deepEqual(m.source,{path,start:root+start,end:root+end});assert.deepEqual([m.start,m.end],[target+start,target+end]);assert.equal(code.slice(m.start,m.end),source.slice(m.source.start,m.source.end));
  }
 }
 function check(source,mode,text,version,expected){
  const req={from:'ts',source,...mode},opts={target:['ts','json'],sourceMap:true},r=convert(req,opts);assert.ok(r.ok,JSON.stringify(r.issues));assert.deepEqual(native.convert(req,opts),r);
  const node=loop(r.ir).init[0].init;assert.deepEqual(node,{kind:numberKind,operator:'-',operand:{text:'2'},text});assert.ok(r.files[0].code.includes(expected));checkMaps(source,r,text);
  const doc=JSON.parse(r.files[1].code);assert.equal(doc.version,version);assert.deepEqual(doc.ir,r.ir);assert.deepEqual(importJSON(r.files[1].code).ir,r.ir);assert.deepEqual(JSON.parse(serializeIR(r.ir).code),doc);
  for(const adapter of [{convert},native]){const replay=adapter.convert({from:'json',source:r.files[1].code},{target:'ts',sourceMap:true});assert.ok(replay.ok,JSON.stringify(replay.issues));assert.deepEqual(replay.ir,r.ir);assert.equal(replay.files[0].code,r.files[0].code);assert.ok(replay.files[0].map.every(m=>!m.source));}
  const rt=roundTrip(source,undefined,mode);assert.ok(rt.ok,JSON.stringify(rt.errors));assert.deepEqual(rt.before.ir,rt.after.ir);assert.deepEqual(rt.before.links,rt.after.links);assert.deepEqual(fingerprint(rt.before.diagnostics),fingerprint(rt.after.diagnostics));if(version===3)assert.deepEqual(triviaAstShape(compileUnit(source).file),triviaAstShape(compileUnit(rt.code).file));return r;
 }
 for(const text of ['-/*why*/2','-\n2','- 2']){
  const grouped='('+text+')',bare=check(wrap(text),{},text,2,grouped),wrapped=check(wrap(grouped),{},text,2,grouped);assert.deepEqual(bare.ir,wrapped.ir);assert.equal(bare.files[0].code,wrapped.files[0].code);
  if(text.includes('/*')){const source=wrap(text),failed=roundTrip(source,undefined,strict),start=source.indexOf('/*why*/');assert.equal(failed.ok,false);assert.equal(failed.code,null);assert.match(failed.errors[0].message,/internal comment/);assert.deepEqual([failed.errors[0].start,failed.errors[0].end],[start,start+7]);}
  else check(wrap(text),strict,text,3,' = '+text+';');
  const st=roundTrip(wrap(grouped),undefined,strict);assert.ok(st.ok,JSON.stringify(st.errors));assert.equal(loop(st.before.ir).op,'opaque');assert.equal(loop(st.before.ir).text,'for(let i='+grouped+';i<n;i++){r+=i;}');assert.deepEqual(triviaAstShape(compileUnit(wrap(grouped)).file),triviaAstShape(compileUnit(st.code).file));
 }
 for(const value of ['(/*why*/-2)','(-2/*why*/)','(\n-2)','((-2))'])for(const mode of [{},strict]){
  const s=wrap(value),r=roundTrip(s,undefined,mode);assert.ok(r.ok,JSON.stringify(r.errors));assert.equal(loop(r.before.ir).op,'opaque');assert.equal(loop(r.before.ir).text,'for(let i='+value+';i<n;i++){r+=i;}');assert.ok(r.code.includes('let i='+value));assert.equal(paths(r.before.ir).length,0);
  const doc=serializeIR(r.before.ir).code;assert.deepEqual(importJSON(doc).ir,r.before.ir);assert.equal(emit(r.before.ir,'ts').code,r.code);
 }
 // Exact v2/v3 documents captured from a2adc0e2 for the three grouped
 // spellings. In particular the v3 opaque block owns the actual comment.
 const oldResults=['78d66364f59933bd4517caaf1477022427c7bda9f3904c34912d291724c50dcd','18a7f6c67489de30574f649decd2de70759abb60ed6538889b06b6131096c0e2','5e2252ba8f3643f4d5ecfca9d250a93694f082b51891a7569b4ac3063e376377','2a3e955440e888db2e6ef4f3f0f33d6d5d8973d531054e047eee2fa90ec1c985','71ec7f96d2ce478ea6b51d195b6496f335cc7746e6e55c1c5a830c525d5ddf22','ef876e8590b9c55516ee6fb5e703c1c2cea4b7370b1ea87f99050ec4d11f9d1e'];let oldIndex=0;
 for(const text of ['-/*why*/2','-\n2','- 2'])for(const version of [2,3]){
  const ir={module:{op:'module',name:'input',sourceKind:'module'},body:[{op:'define',kind:'function',name:'f',modifiers:{export:true},params:[{name:'n',type:'number'}],returns:null,body:[{op:'define',kind:'variable',name:'r',modifiers:{},init:{kind:'literal',type:'number',value:0}},{op:'opaque',language:'ts',syntax:'ForStatement',text:'for(let i=('+text+');i<n;i++){r+=i;}'},{op:'return',value:{kind:'ref',name:'r'}}]}]};
  if(version===3)ir.module.tsTrivia={kind:'ts.trivia',gaps:[],covered:text.includes('/*')?[{owner:'/body/0/body/1',offset:12,length:7,form:'block'}]:[]};
  const doc={version,ir},source=JSON.stringify(doc),read=importJSON(source);assert.deepEqual(read.ir,ir);assert.deepEqual(JSON.parse(serializeIR(read.ir).code),doc);const replay=convert({from:'json',source},{target:'ts',sourceMap:true});assert.ok(replay.ok,JSON.stringify(replay.issues));assert.deepEqual(replay.ir,ir);assert.ok(replay.files[0].code.includes(loop(ir).text));assert.equal(crypto.createHash('sha256').update(JSON.stringify(replay)).digest('hex'),oldResults[oldIndex++]);if(version===3)assert.ok(replay.files[0].map.every(m=>!m.source));
 }
});
