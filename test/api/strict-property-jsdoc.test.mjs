// LIRA-202: only actual direct named PropertySignature documentation gaps.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {convert,compile,resolveProject,roundTrip} from '@mmilad/lira/typescript';
import {emit,importJSON,serializeIR,importTypeScript,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {compilerDocAttachments} from '../../tools/bidirectional/ts-source-trivia.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
import {measureProject,gitBlobSha,sha256} from '../../tools/ts_project_gate.mjs';
import {slice} from '../../tools/ts_real_closed_gate.mjs';
const strict={sourceTrivia:'preserve'};
const input=source=>({from:'ts',source,...strict});
const gaps=r=>r.ir.module.tsTrivia.gaps;
function keep(source){
 const r=roundTrip(source,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));
 assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);
 assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
 assert.deepEqual(triviaAstShape(compileUnit(source).file),triviaAstShape(compileUnit(r.code).file));return r;
}
function refusal(source,fragment,pattern=/documentation attachment|internal comment/){
 const r=importTypeScript(source,undefined,strict);assert.equal(r.ir,null,source);assert.equal(r.errors.length,1);const e=r.errors[0];assert.match(e.message,pattern);assert.equal(source.slice(e.start,e.end),fragment);
}
const cases=[
 ['interface P {','x:number;','y:string;','}','/body/0/members','define','property'],
 ['export interface P<T> {','readonly x?:T;','y:string;','}','/body/0/members','ts.interface','ts.property_signature'],
 ['export type P<T> = {','readonly x?:T;','y:string;','};','/body/0/type/members','ts.type_alias','ts.property_signature']
];
test('direct shared and native interface and direct native alias property docs preserve actual member/object ordinals, exact UTF16 maps and checked JSON',()=>{
 for(const [header,first,second,close,owner,op,kind] of cases){
  const source='\uFEFF/** outer */\r\n'+header+'\r\n/** first 🚀 */\r\n/* ordinary */\r\n/** @deprecated old */\r\n'+first+'\r\n/** sibling */\r\n'+second+'\r\n'+close;
  const r=keep(source),g=gaps(r.before).filter(g=>g.owner===owner),root=r.before.ir.body[0],member=root.type?.members??root.members;
  assert.equal(root.op,op);assert.equal(member[0].kind,kind);assert.equal(member[0].name,'x');assert.equal(member[0].type,kind==='property'?'number':'T');assert.equal(!!member[0].readonly,kind!=='property');assert.equal(!!member[0].optional,kind!=='property');
  assert.deepEqual(g.map(g=>[g.left,g.right]),[[null,owner+'/0'],[owner+'/0',owner+'/1']]);assert.deepEqual(g.flatMap(g=>g.parts.filter(p=>p.form==='doc').map(p=>[p.owner,p.ordinal,p.text])),[[owner+'/0',0,'/** first 🚀 */'],[owner+'/0',1,'/** @deprecated old */'],[owner+'/1',0,'/** sibling */']]);
  assert.deepEqual(r.before.ir.module.tsTrivia.covered,[]);assert.ok(!operations(r.before.ir).some(o=>o.at.startsWith('/module/tsTrivia')));
  const file=compileUnit(source).file,n=file.statements[0],list=ts.isTypeAliasDeclaration(n)?n.type:n;assert.deepEqual(r.before.spans['/body/0'],{start:n.getStart(file),end:n.end});if(ts.isTypeAliasDeclaration(n))assert.deepEqual(r.before.spans['/body/0/type'],{start:list.getStart(file),end:list.end});
  const result=convert(input(source),{target:['ts','json'],sourceMap:true});assert.ok(result.ok,JSON.stringify(result.issues));const [out,json]=result.files,doc=JSON.parse(json.code);assert.equal(doc.version,3);const generated=compileUnit(out.code).file,after=ts.isTypeAliasDeclaration(generated.statements[0])?generated.statements[0].type:generated.statements[0];
  for(const [i,m]of list.members.entries()){assert.deepEqual(r.before.spans[owner+'/'+i],{start:m.getStart(file),end:m.end});assert.deepEqual(r.after.spans[owner+'/'+i],{start:after.members[i].getStart(generated),end:after.members[i].end});}
  for(const [i,g]of gaps(r.before).entries())for(const [j,p]of g.parts.entries()){
   const key='/module/tsTrivia/gaps/'+i+'/parts/'+j,range=r.before.spans[key],map=out.map.find(x=>x.path===key);
   assert.equal(source.slice(range.start,range.end),p.text);assert.deepEqual(map.source,{path:key,...range});assert.equal(out.code.slice(map.start,map.end),p.text);
   if(p.form==='doc'&&g.owner===owner){const idx=Number(p.owner.split('/').at(-1)),a=list.members[idx].jsDoc[p.ordinal],b=after.members[idx].jsDoc[p.ordinal];assert.deepEqual(range,{start:a.getStart(file),end:a.end});assert.deepEqual([map.start,map.end],[b.getStart(generated),b.end]);}
  }
  assert.deepEqual(importJSON(json.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok);assert.ok(compiled.files[0].map.every(x=>!x.source));assert.deepEqual(triviaAstShape(compileUnit(compiled.files[0].code).file),triviaAstShape(file));
 }
});
test('direct property documentation retains modeled complex type spans, exact compiler/project diagnostics and links',()=>{
 const source='export interface P<T> {\n/** type */\nreadonly x?:Readonly<T>;\n/** sibling */\ny:string;\n}',r=keep(source);assert.equal(source.slice(r.before.spans['/body/0/members/0/type'].start,r.before.spans['/body/0/members/0/type'].end),'Readonly<T>');
 const files={'dep.ts':source,'use.ts':'import type {P} from "./dep.js"; export const a:P<number>={y:1};'};
 const generated=Object.fromEntries(Object.entries(files).map(([name,s])=>[name,keep(s).code]));const p=resolveProject({files}),q=resolveProject({files:generated});assert.deepEqual(p.links,q.links);assert.deepEqual(p.edges,q.edges);
 const a=measureProject(files,{compiler:{packageType:'module'}}),b=measureProject(generated,{compiler:{packageType:'module'}}),raw=r=>r.diagnostics.original.diagnostics.map(d=>[d.file,d.code,d.message,d.text]);assert.deepEqual(raw(a),raw(b));assert.ok(raw(a).some(d=>d[1]===2322));assert.equal(b.graphRoundTrip.status,'equal');
});
test('property docs refuse unproved shape, delimiters, unsupported member contexts, ordinary-only and annotation gaps',()=>{
 for(const s of ['interface P {\n/** doc */\nx:number\n}','interface P {\n/** doc */\nx:number,\n}','interface P {x:number,\n/** doc */\ny:string;\n}','interface P {x:number\n/** doc */\ny:string;\n}','interface P {\n/** doc */\n"x-y":number;\n}','interface P {\n/** doc */\nm():number;\n}','interface P {\n/** doc */\n[k:string]:number;\n}','type P={\n/** doc */\n():number;\n};','type P={\n/** doc */\nnew():object;\n};','type P={\n/** doc */\nx:number;\n};','type P<T>={x?:{\n/** doc */\ny:T;\n};};','interface P {x:number;/** doc */ y:string;}','interface P {\n/** doc */\nx:number;\n/** doc */\n}','interface P {\n/** doc */\nx:{y:number;};\n}'])refusal(s,'/** doc */');
 for(const s of ['interface P {\n/* ordinary */\nx:number;\n}','interface P {x:number;\n/* ordinary */\n}','interface P {x: /* ordinary */ number; }'])refusal(s,'/* ordinary */');
 for(const annotation of ['/** @__PURE__ */','/*#__PURE__*/','//@__NO_SIDE_EFFECTS__'])for(const header of [annotation+'\n/** doc */','/** doc */\n'+annotation])refusal('interface P {\n'+header+'\nx:number;\n}',annotation,/documentation attachment|special annotation/);
 const protectedSource='interface P {\n/** doc */\n// @ts-ignore\nx:Missing;\n}';const protectedResult=keep(protectedSource);assert.equal(protectedResult.before.ir.body[0].op,'opaque');assert.equal(protectedResult.before.ir.body[0].text,protectedSource);assert.deepEqual(gaps(protectedResult.before),[]);assert.equal(protectedResult.before.ir.module.tsTrivia.covered[0].form,'doc');
 const malformed=importTypeScript('interface P {\n/** doc */\nx:;\n}',undefined,strict);assert.equal(malformed.ir,null);assert.ok(malformed.errors.length);
});
test('forged direct property owner, ordinal, shape and special annotation refuse; legitimate edits do not claim original provenance',()=>{
 const source='interface P {\n/** A */\n/** B */\nx:number;\n/** C */\ny:string;\n}',r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code);
 const mutations=[d=>d.ir.module.tsTrivia.gaps[0].owner='/body/00/members',d=>d.ir.module.tsTrivia.gaps[0].owner='/body/0/type/members',d=>d.ir.module.tsTrivia.gaps[0].right='/body/0/members/1',d=>d.ir.module.tsTrivia.gaps[0].parts[1].owner='/body/0/members/1',d=>d.ir.module.tsTrivia.gaps[0].parts[1].ordinal=1,d=>d.ir.module.tsTrivia.gaps[0].parts[3].ordinal=0,d=>d.ir.module.tsTrivia.gaps[0].parts[1].text='/** closed */ code()',d=>d.ir.module.tsTrivia.gaps[0].parts[1].text='/** @__PURE__ */',d=>{d.ir.module.tsTrivia.gaps[0].parts.splice(1,0,{kind:'ts.comment',form:'block',text:'/*#__PURE__*/'},{kind:'ts.whitespace',text:'\n'});},d=>{d.ir.module.tsTrivia.gaps[0].parts=d.ir.module.tsTrivia.gaps[0].parts.filter(p=>p.form!=='doc');},d=>d.ir.module.tsTrivia.gaps.reverse(),d=>d.ir.body[0].members[0]={op:'define',kind:'method',name:'x',modifiers:{},params:[],returns:'number',body:null}];
 for(const mutate of mutations){const bad=structuredClone(doc);mutate(bad);assert.equal(emit(bad.ir,'ts').code,null,String(mutate));assert.equal(importJSON(JSON.stringify(bad)).ir,null,String(mutate));assert.equal(serializeIR(bad.ir).code,null,String(mutate));}
 const changed=structuredClone(doc.ir);changed.module.tsTrivia.gaps[0].parts[1].text='/** edited */';assert.ok(emit(changed,'ts').code);assert.equal(emit(changed,'ts',{source}).code,null);
 const legacy=roundTrip(source);assert.ok(legacy.ok);assert.equal(legacy.before.ir.module.tsTrivia,undefined);assert.ok(!legacy.code.includes('/** A */'));
});
if(process.env.LIRA_REAL_CLOSED_CACHE)test('actual pinned property docs retain full context, exact spans and reprint after masking only unrelated docs; remaining locale refusal stays visible',()=>{
 const manifestPaths=['src/locale/types.ts','src/types.ts','src/fp/types.ts'],firsts=[[1977,2016],null,null],removed=[[[1977,2016],[2036,2066]],[[1072,1190],[1214,1447],[1496,1939]],null],counts=[35,27,0];
 for(const [k,name]of manifestPaths.entries()){
  const entry=slice.files.find(f=>f.path===name),bytes=fs.readFileSync(path.join(process.env.LIRA_REAL_CLOSED_CACHE,name));assert.equal(bytes.length,entry.bytes);assert.equal(sha256(bytes),entry.sha256);assert.equal(gitBlobSha(bytes),entry.gitBlob);const source=bytes.toString('utf8'),file=compileUnit(source).file;
  const original=importTypeScript(source,undefined,strict);if(k===0){assert.equal(original.ir,null);assert.deepEqual([original.errors[0].start,original.errors[0].end],firsts[k]);assert.match(original.errors[0].message,/documentation attachment/);}else{assert.ok(original.ir,JSON.stringify(original.errors));assert.ok(keep(source).ok);}
  const docs=compilerDocAttachments(file),actual=docs.filter(d=>ts.isPropertySignature(d.node));assert.equal(actual.length,counts[k]);if(!removed[k])continue;
  const excluded=docs.filter(d=>!ts.isPropertySignature(d.node)&&!file.statements.includes(d.node));assert.deepEqual(excluded.map(d=>[d.start,d.end]),removed[k]);
  let masked=source;for(const d of [...excluded].reverse())masked=masked.slice(0,d.start)+masked.slice(d.start,d.end).replace(/[^\r\n]/g,' ')+masked.slice(d.end);
  const r=keep(masked),prop=[];for(const [i,g]of gaps(r.before).entries())if(g.owner?.endsWith('/members'))for(const [j,p]of g.parts.entries())if(p.form==='doc'){const range=r.before.spans['/module/tsTrivia/gaps/'+i+'/parts/'+j];prop.push([range.start,range.end,p.owner,p.ordinal,p.text]);}
  assert.deepEqual(prop,actual.map(d=>{const n=d.node,par=n.parent,i=file.statements.indexOf(par),j=par.members.indexOf(n),owner='/body/'+i+'/members/'+j;assert.deepEqual(r.before.spans[owner],{start:n.getStart(file),end:n.end});return [d.start,d.end,owner,d.ordinal,source.slice(d.start,d.end)];}));
 }
});
