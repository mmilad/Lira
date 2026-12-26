// LIRA-217: genuine direct nameless native interface signature JSDoc only.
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
const strict={sourceTrivia:'preserve'},input=source=>({from:'ts',source,...strict});
const gaps=r=>r.ir.module.tsTrivia.gaps;
function keep(source){
 const r=roundTrip(source,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(source).file),triviaAstShape(compileUnit(r.code).file));return r;
}
function refusal(source,fragment,pattern=/documentation attachment|internal comment/){
 const r=importTypeScript(source,undefined,strict);assert.equal(r.ir,null,source);assert.equal(r.errors.length,1);const e=r.errors[0];assert.match(e.message,pattern);assert.equal(source.slice(e.start,e.end),fragment);
}
const isSignature=n=>ts.isCallSignatureDeclaration(n)||ts.isConstructSignatureDeclaration(n);
function assertSignature(file,n,m,p,result){
 assert.ok(isSignature(n));assert.equal(m.kind,ts.isCallSignatureDeclaration(n)?'ts.call_signature':'ts.construct_signature');assert.equal(Object.hasOwn(m,'name'),false);assert.equal(Object.hasOwn(m,'typeParameters'),false);assert.equal(n.typeParameters,undefined);assert.deepEqual(result.spans[p],{start:n.getStart(file),end:n.end});assert.equal(n.getLastToken(file).getText(file),';');
 const assertType=(type,model,path)=>{if(typeof model==='string')assert.equal(model,type.getText(file));else assert.deepEqual(result.spans[path],{start:type.getStart(file),end:type.end});};
 assert.equal(m.params.length,n.parameters.length);for(const [i,param]of n.parameters.entries()){const q=m.params[i],key=p+'/params/'+i;assert.equal(param.name.text,q.name);assert.equal(!!param.questionToken,!!q.optional);assert.equal(!!param.dotDotDotToken,!!q.rest);assert.deepEqual(result.spans[key],{start:param.getStart(file),end:param.end});assertType(param.type,q.type,key+'/type');}assertType(n.type,m.returns,p+'/returns');
}
test('direct native interface call and construct docs retain exact nameless ordered overloads, all formal spans and UTF16 source maps',()=>{
 const source='\uFEFF/** outer */\r\nexport interface P<T> {\r\n/** first 🚀 */\r\n/* ordinary */\r\n/** @deprecated old */\r\n(x:T,y?:number):T;\r\n/** identical overload */\r\n(x:T,y?:number):T;\r\n/** construct */\r\nnew(x:T,...rest:ReadonlyArray<string>):P<T>;\r\n/** property */\r\nreadonly value?:T;\r\n}';
 const r=keep(source),owner='/body/0/members',g=gaps(r.before).filter(g=>g.owner===owner),m=r.before.ir.body[0];assert.equal(m.op,'ts.interface');assert.deepEqual(m.members.map(m=>m.kind),['ts.call_signature','ts.call_signature','ts.construct_signature','ts.property_signature']);
 assert.deepEqual(g.map(g=>[g.left,g.right]),[[null,owner+'/0'],[owner+'/0',owner+'/1'],[owner+'/1',owner+'/2'],[owner+'/2',owner+'/3']]);assert.deepEqual(g.flatMap(g=>g.parts.filter(p=>p.form==='doc').map(p=>[p.owner,p.ordinal,p.text])),[[owner+'/0',0,'/** first 🚀 */'],[owner+'/0',1,'/** @deprecated old */'],[owner+'/1',0,'/** identical overload */'],[owner+'/2',0,'/** construct */'],[owner+'/3',0,'/** property */']]);
 assert.equal(m.members[0].params[1].optional,true);assert.equal(m.members[2].params[1].rest,true);assert.deepEqual(r.before.ir.module.tsTrivia.covered,[]);assert.ok(!operations(r.before.ir).some(o=>o.at.startsWith('/module/tsTrivia')));
 const file=compileUnit(source).file,result=convert(input(source),{target:['ts','json'],sourceMap:true});assert.ok(result.ok,JSON.stringify(result.issues));const [out,json]=result.files,doc=JSON.parse(json.code);assert.equal(doc.version,3);const generated=compileUnit(out.code).file;
 for(const i of [0,1,2]){assertSignature(file,file.statements[0].members[i],m.members[i],owner+'/'+i,r.before);assertSignature(generated,generated.statements[0].members[i],m.members[i],owner+'/'+i,r.after);}
 for(const [i,g]of gaps(r.before).entries())for(const [j,p]of g.parts.entries()){const key='/module/tsTrivia/gaps/'+i+'/parts/'+j,range=r.before.spans[key],map=out.map.find(x=>x.path===key);assert.equal(source.slice(range.start,range.end),p.text);assert.deepEqual(map.source,{path:key,...range});assert.equal(out.code.slice(map.start,map.end),p.text);if(p.form==='doc'&&g.owner===owner){const idx=Number(p.owner.split('/').at(-1)),a=file.statements[0].members[idx].jsDoc[p.ordinal],b=generated.statements[0].members[idx].jsDoc[p.ordinal];assert.deepEqual(range,{start:a.getStart(file),end:a.end});assert.deepEqual([map.start,map.end],[b.getStart(generated),b.end]);}}
 assert.deepEqual(importJSON(json.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok);assert.ok(compiled.files[0].map.every(x=>!x.source));assert.deepEqual(triviaAstShape(compileUnit(compiled.files[0].code).file),triviaAstShape(file));
});
test('direct signature docs preserve actual supplied project compiler diagnostic and lexical/module graph',()=>{
 const files={'dep.ts':'export interface T {\n/** call */\n(x:number):string;\n/** construct */\nnew(x:number):T;\n}','use.ts':'import type {T} from "./dep.js"; export function f(t:T):number{return t(1);}'};
 const generated=Object.fromEntries(Object.entries(files).map(([name,s])=>[name,keep(s).code]));const p=resolveProject({files}),q=resolveProject({files:generated});assert.deepEqual(p.links,q.links);assert.deepEqual(p.edges,q.edges);
 const a=measureProject(files,{compiler:{packageType:'module'}}),b=measureProject(generated,{compiler:{packageType:'module'}}),raw=r=>r.diagnostics.original.diagnostics.map(d=>[d.file,d.code,d.message,d.text]);assert.deepEqual(raw(a),raw(b));assert.ok(raw(a).some(d=>d[1]===2322));assert.equal(b.graphRoundTrip.status,'equal');
});
test('signature docs refuse local generic, alias, unsupported/contextual formals, delimiters, ordinary-only and annotations',()=>{
 for(const root of ['interface P {\n/** doc */\n<T>(x:T):T;\n}','interface P {\n/** doc */\nnew<T>(x:T):P;\n}','type P={\n/** doc */\n(x:number):number;\n};','type P<T>={\n/** doc */\nnew(x:T):T;\n};','interface P {\n/** doc */\nm():number;\n}','interface P {\n/** doc */\n[k:string]:number;\n}','interface P {\n/** doc */\n(x:number):number\n}','interface P {\n/** doc */\n(x:number):number,\n}','interface P {\n(x:number):number,\n/** doc */\n(y:string):string;\n}','interface P {\n/** doc */\n(...rest:string[]):number;\n}','interface P {\n/** doc */\n(x:number):string[];\n}','interface P {\n(\n/** doc */\nx:number):number;\n}','interface P { (x:number):number;/** doc */(x:string):string; }','interface P {\n(x:number):number;\n/** doc */\n}'])refusal(root,'/** doc */');
 for(const annotation of ['/** @__PURE__ */','/*#__PURE__*/','//@__NO_SIDE_EFFECTS__'])for(const header of [annotation+'\n/** doc */','/** doc */\n'+annotation])refusal('interface P {\n'+header+'\n(x:number):number;\n}',annotation,/documentation attachment|special annotation/);
 refusal('interface P {\n/* ordinary */\n(x:number):number;\n}','/* ordinary */');refusal('interface P {\n(x:number):number;\n/* ordinary */\n}','/* ordinary */');
 const protectedSource='interface P {\n/** doc */\n// @ts-ignore\n(x:Missing):number;\n}';const protectedResult=keep(protectedSource);assert.equal(protectedResult.before.ir.body[0].op,'opaque');assert.equal(protectedResult.before.ir.body[0].text,protectedSource);assert.deepEqual(gaps(protectedResult.before),[]);
});
test('forged signature owner, member, ordinal and annotation refuse; legitimate edits do not claim original provenance',()=>{
 const source='interface P {\n/** A */\n/** B */\n(x:number):number;\n/** C */\nnew(x:number):P;\n}',r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code);
 const mutations=[d=>d.ir.module.tsTrivia.gaps[0].owner='/body/0/type/members',d=>d.ir.module.tsTrivia.gaps[0].right='/body/0/members/1',d=>d.ir.module.tsTrivia.gaps[0].parts[1].owner='/body/0/members/1',d=>d.ir.module.tsTrivia.gaps[0].parts[1].ordinal=1,d=>d.ir.module.tsTrivia.gaps[0].parts[3].ordinal=0,d=>d.ir.module.tsTrivia.gaps[0].parts[1].text='/** closed */ code()',d=>d.ir.module.tsTrivia.gaps[0].parts[1].text='/** @__PURE__ */',d=>{d.ir.module.tsTrivia.gaps[0].parts.splice(1,0,{kind:'ts.comment',form:'block',text:'/*#__PURE__*/'},{kind:'ts.whitespace',text:'\n'});},d=>d.ir.module.tsTrivia.gaps.reverse(),d=>d.ir.body[0].members[0].typeParameters=[{name:'T'}],d=>d.ir.body[0].members[0].name='fake',d=>{d.ir.body[0].members[0].kind='ts.method_signature';d.ir.body[0].members[0].name='m';}];
 for(const mutate of mutations){const bad=structuredClone(doc);mutate(bad);assert.equal(emit(bad.ir,'ts').code,null,String(mutate));assert.equal(importJSON(JSON.stringify(bad)).ir,null,String(mutate));assert.equal(serializeIR(bad.ir).code,null,String(mutate));}
 const changed=structuredClone(doc.ir);changed.module.tsTrivia.gaps[0].parts[1].text='/** edited */';assert.ok(emit(changed,'ts').code);assert.equal(emit(changed,'ts',{source}).code,null);const legacy=roundTrip(source);assert.ok(legacy.ok);assert.equal(legacy.before.ir.module.tsTrivia,undefined);assert.ok(!legacy.code.includes('/** A */'));
});
if(process.env.LIRA_REAL_CLOSED_CACHE)test('actual unmodified pinned src/types.ts and fp/types.ts preserve all 17 signature docs and 28 formal spans through full strict reprint and checked JSON',()=>{
 let total=0,params=0;const actualFiles=Object.fromEntries(slice.files.map(f=>{const bytes=fs.readFileSync(path.join(process.env.LIRA_REAL_CLOSED_CACHE,f.path));assert.equal(bytes.length,f.bytes);assert.equal(sha256(bytes),f.sha256);assert.equal(gitBlobSha(bytes),f.gitBlob);return [f.path,bytes.toString('utf8')];})),generatedFiles={...actualFiles};
 for(const [name,count]of [['src/types.ts',3],['src/fp/types.ts',14]]){
  const entry=slice.files.find(f=>f.path===name),bytes=fs.readFileSync(path.join(process.env.LIRA_REAL_CLOSED_CACHE,name));assert.equal(bytes.length,entry.bytes);assert.equal(sha256(bytes),entry.sha256);assert.equal(gitBlobSha(bytes),entry.gitBlob);const source=bytes.toString('utf8'),file=compileUnit(source).file,r=keep(source),generated=compileUnit(r.code).file,actual=compilerDocAttachments(file).filter(d=>isSignature(d.node));assert.equal(actual.length,count);generatedFiles[name]=r.code;
  const observed=[];for(const [i,g]of gaps(r.before).entries())if(g.owner?.endsWith('/members'))for(const [j,p]of g.parts.entries())if(p.form==='doc'){const [_,__,root,___,member]=p.owner.split('/'),n=file.statements[Number(root)].members[Number(member)];if(!isSignature(n))continue;const range=r.before.spans['/module/tsTrivia/gaps/'+i+'/parts/'+j];observed.push([range.start,range.end,p.owner,p.ordinal,p.text]);}
  assert.deepEqual(observed,actual.map(d=>{const n=d.node,par=n.parent,i=file.statements.indexOf(par),j=par.members.indexOf(n),owner='/body/'+i+'/members/'+j,m=r.before.ir.body[i].members[j];assertSignature(file,n,m,owner,r.before);assertSignature(generated,generated.statements[i].members[j],m,owner,r.after);params+=n.parameters.length;return [d.start,d.end,owner,d.ordinal,source.slice(d.start,d.end)];}));total+=actual.length;
  const serialized=serializeIR(r.before.ir);assert.ok(serialized.code);assert.deepEqual(importJSON(serialized.code).ir,r.before.ir);
  const converted=convert(input(source),{target:['ts','json'],sourceMap:true});assert.ok(converted.ok,JSON.stringify(converted.issues));const out=converted.files[0];for(const [i,g]of gaps(r.before).entries())for(const [j,p]of g.parts.entries())if(p.form==='doc'){const key='/module/tsTrivia/gaps/'+i+'/parts/'+j,range=r.before.spans[key],map=out.map.find(x=>x.path===key);assert.deepEqual(map.source,{path:key,...range});assert.equal(out.code.slice(map.start,map.end),p.text);}
 }
 assert.equal(total,17);assert.equal(params,28);
 const p=resolveProject({files:actualFiles}),q=resolveProject({files:generatedFiles});assert.deepEqual(p.links,q.links);assert.deepEqual(p.edges,q.edges);const a=measureProject(actualFiles,{compiler:slice.compiler}),b=measureProject(generatedFiles,{compiler:slice.compiler}),raw=r=>r.diagnostics.original.diagnostics.map(d=>[d.file,d.code,d.message,d.text]);assert.deepEqual(raw(a),raw(b));assert.equal(b.graphRoundTrip.status,'equal');
 const locale=fs.readFileSync(path.join(process.env.LIRA_REAL_CLOSED_CACHE,'src/locale/types.ts'),'utf8'),latest=keep(locale),parameterDocs=gaps(latest.before).filter(g=>g.owner==='/body/5/type/params');assert.equal(parameterDocs.length,2);assert.deepEqual(parameterDocs.flatMap(g=>g.parts.filter(p=>p.form==='doc').map(p=>p.owner)),['/body/5/type/params/0','/body/5/type/params/1']);
});
