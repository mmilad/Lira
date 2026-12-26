// LIRA-218: only actual direct FunctionType alias formal docs after proved punctuation.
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
function refusal(source,fragment,pattern=/documentation attachment|internal comment|post-separator parameter gap/){
 const r=importTypeScript(source,undefined,strict);assert.equal(r.ir,null,source);assert.equal(r.errors.length,1);const e=r.errors[0];assert.match(e.message,pattern);assert.equal(source.slice(e.start,e.end),fragment);
}
function compilerList(file,node){
 assert.ok(ts.isFunctionTypeNode(node));const tokens=node.getChildren(file),open=tokens.find(x=>x.kind===ts.SyntaxKind.OpenParenToken),close=tokens.find(x=>x.kind===ts.SyntaxKind.CloseParenToken),arrow=tokens.find(x=>x.kind===ts.SyntaxKind.EqualsGreaterThanToken),list=tokens.find(x=>x.kind===ts.SyntaxKind.SyntaxList&&x.pos===node.parameters.pos&&x.end===node.parameters.end),children=list.getChildren(file);
 assert.equal(open.getText(file),'(');assert.equal(close.getText(file),')');assert.equal(arrow.getText(file),'=>');assert.equal(open.end,node.parameters.pos);
 const anchors=node.parameters.map((p,i)=>{assert.equal(children[2*i],p);const separator=i?children[2*i-1]:open;assert.equal(separator.getText(file),i?',':'(');return {start:separator.end,end:p.getStart(file)};});
 assert.equal(children.length,2*node.parameters.length-1+(node.parameters.hasTrailingComma?1:0));if(node.parameters.hasTrailingComma)assert.equal(children.at(-1).getText(file),',');return {anchors,open,close,children};
}
function assertFormals(file,node,model,p,result){
 assert.ok(ts.isFunctionTypeNode(node));assert.equal(model.kind,'ts.function');assert.deepEqual(result.spans[p],{start:node.getStart(file),end:node.end});assert.equal(node.parameters.length,model.params.length);const assertType=(type,m,path)=>{if(typeof m==='string')assert.equal(m,type.getText(file));else assert.deepEqual(result.spans[path],{start:type.getStart(file),end:type.end});};
 for(const [i,param]of node.parameters.entries()){const m=model.params[i],key=p+'/params/'+i;assert.equal(param.name.text,m.name);assert.equal(!!param.questionToken,!!m.optional);assert.equal(!!param.dotDotDotToken,false);assert.deepEqual(result.spans[key],{start:param.getStart(file),end:param.end});assertType(param.type,m.type,key+'/type');}assertType(node.type,model.returns,p+'/returns');
}
test('direct FunctionType alias parameter docs preserve only post-open/post-comma exact UTF16 gaps, actual ordinals and maps',()=>{
 const source='\uFEFF/** outer */\r\nexport type F = (\r\n/** first 🚀 */\r\nx:ReadonlyArray<string>,\r\n/** second */\r\n/* ordinary */\r\n/** @deprecated old */\r\ny?:number,\r\n)=>ReadonlyArray<string>;',r=keep(source),owner='/body/0/type/params',g=gaps(r.before).filter(g=>g.owner===owner),m=r.before.ir.body[0];assert.equal(m.op,'ts.type_alias');assert.equal(m.type.kind,'ts.function');assert.deepEqual(g.map(g=>[g.left,g.right]),[[null,owner+'/0'],[owner+'/0',owner+'/1']]);assert.deepEqual(g.flatMap(g=>g.parts.filter(p=>p.form==='doc').map(p=>[p.owner,p.ordinal,p.text])),[[owner+'/0',0,'/** first 🚀 */'],[owner+'/1',0,'/** second */'],[owner+'/1',1,'/** @deprecated old */']]);assert.deepEqual(r.before.ir.module.tsTrivia.covered,[]);assert.ok(!operations(r.before.ir).some(o=>o.at.startsWith('/module/tsTrivia')));
 const file=compileUnit(source).file,generated=compileUnit(r.code).file,a=file.statements[0].type,b=generated.statements[0].type,orig=compilerList(file,a),outList=compilerList(generated,b);assertFormals(file,a,m.type,'/body/0/type',r.before);assertFormals(generated,b,m.type,'/body/0/type',r.after);
 // Existing printer normalizes the optional trailing comma, not the real
 // separator preceding a documentation gap. No punctuation is in table.
 assert.equal(a.parameters.hasTrailingComma,true);assert.equal(!!b.parameters.hasTrailingComma,false);
 const result=convert(input(source),{target:['ts','json'],sourceMap:true});assert.ok(result.ok,JSON.stringify(result.issues));const [out,json]=result.files,doc=JSON.parse(json.code);assert.equal(doc.version,3);
 for(const [i,g]of gaps(r.before).entries()){if(g.owner===owner){const idx=Number(g.right.split('/').at(-1));assert.deepEqual(r.before.spans['/module/tsTrivia/gaps/'+i],orig.anchors[idx]);assert.deepEqual(r.after.spans['/module/tsTrivia/gaps/'+i],outList.anchors[idx]);assert.equal(source.slice(orig.anchors[idx].start,orig.anchors[idx].end),g.parts.map(p=>p.text).join(''));}for(const [j,p]of g.parts.entries()){const key='/module/tsTrivia/gaps/'+i+'/parts/'+j,range=r.before.spans[key],map=out.map.find(x=>x.path===key);assert.equal(source.slice(range.start,range.end),p.text);assert.deepEqual(map.source,{path:key,...range});assert.equal(out.code.slice(map.start,map.end),p.text);if(p.form==='doc'&&g.owner===owner){const idx=Number(p.owner.split('/').at(-1)),aDoc=a.parameters[idx].jsDoc[p.ordinal],bDoc=b.parameters[idx].jsDoc[p.ordinal];assert.deepEqual(range,{start:aDoc.getStart(file),end:aDoc.end});assert.deepEqual([map.start,map.end],[bDoc.getStart(generated),bDoc.end]);}}}
 assert.deepEqual(importJSON(json.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok);assert.ok(compiled.files[0].map.every(x=>!x.source));assert.deepEqual(triviaAstShape(compileUnit(compiled.files[0].code).file),triviaAstShape(file));
 const inline='type F=(/** inline A */x:number,/** inline B */y:string)=>number;';const ir=keep(inline);assert.equal(gaps(ir.before).filter(g=>g.owner==='/body/0/type/params').length,2);
});
test('direct alias formal docs retain actual supplied project compiler diagnostic and module/lexical graph',()=>{
 const files={'dep.ts':'export type F=(\n/** x */\nx:number,\n/** y */\ny?:number)=>string;','use.ts':'import type {F} from "./dep.js"; export function f(t:F):number{return t(1);}'};
 const generated=Object.fromEntries(Object.entries(files).map(([name,s])=>[name,keep(s).code]));const p=resolveProject({files}),q=resolveProject({files:generated});assert.deepEqual(p.links,q.links);assert.deepEqual(p.edges,q.edges);
 const a=measureProject(files,{compiler:{packageType:'module'}}),b=measureProject(generated,{compiler:{packageType:'module'}}),raw=r=>r.diagnostics.original.diagnostics.map(d=>[d.file,d.code,d.message,d.text]);assert.deepEqual(raw(a),raw(b));assert.ok(raw(a).some(d=>d[1]===2322));assert.equal(b.graphRoundTrip.status,'equal');
});
test('pre-comma and trailing comments refuse without silent deletion, other parameter contexts and annotations excluded',()=>{
 for(const [s,c]of [
 ['type F=(x:number\n/** pre */\n,\n/** actual */\ny:string)=>number;','/** pre */'],
 ['type F=(x:number\n/* pre */\n,\n/** actual */\ny:string)=>number;','/* pre */'],
 ['type F=(\n/** a */\nx:number\n// pre\n,\n/** b */\ny:string)=>number;','// pre'],
 ['type F=(\n/** a */\nx:number,\n/** trailing */\n)=>number;','/** trailing */'],
 ['type F=(\n/** a */\nx:number,\n/* trailing */\n)=>number;','/* trailing */'],
 ['type F=(\n/** a */\nx:number\n/* trailing */\n)=>number;','/* trailing */']
 ])refusal(s,c,/post-separator parameter gap/);
 for(const s of ['type F=<T>(\n/** doc */\nx:T)=>T;','type F=(\n/** doc */\n...xs:ReadonlyArray<number>)=>number;','type F=(\n/** doc */\nthis:object,x:number)=>number;','type F=(\n/** doc */\nx:string[])=>number;','type F=(\n/** doc */\nx:number)=>string[];','type F=((\n/** doc */\nx:number)=>number);','type F={fn:(\n/** doc */\nx:number)=>number;};','interface I{m(\n/** doc */\nx:number):number;}','interface I{(\n/** doc */\nx:number):number;}','function f(\n/** doc */\nx:number){return x;}'])refusal(s,'/** doc */');
 const ctorDoc=keep('class C{constructor(\n/** doc */\npublic x:number){}}');assert.deepEqual(gaps(ctorDoc.before).map(g=>[g.owner,g.left,g.right]),[['/body/0/members/0/params',null,'/body/0/members/0/params/0']]);assert.equal(gaps(ctorDoc.before)[0].parts[1].owner,'/body/0/members/0/params/0');assert.equal(gaps(ctorDoc.before)[0].parts[1].ordinal,0);
 refusal('type F=(x:number,\n// ordinary\ny:number)=>number;','// ordinary');
 for(const annotation of ['/** @__PURE__ */','/*#__PURE__*/','//@__NO_SIDE_EFFECTS__'])for(const header of [annotation+'\n/** doc */','/** doc */\n'+annotation])refusal('type F=(\n'+header+'\nx:number)=>number;',annotation,/documentation attachment|special annotation/);
 const protectedSource='type F=(\n/** doc */\n// @ts-ignore\nx:Missing)=>number;',p=keep(protectedSource);assert.equal(p.before.ir.body[0].op,'opaque');assert.equal(p.before.ir.body[0].text,protectedSource);assert.deepEqual(gaps(p.before),[]);
 for(const source of ['type F=(\n/** doc */\n{x}:{x:number})=>number;','type F=(\n/** doc */\nx:number=1)=>number;']){const r=importTypeScript(source,undefined,strict);assert.ok(r.ir,JSON.stringify(r.errors));assert.equal(r.ir.body[0].type.kind,'opaque');assert.deepEqual(gaps(r),[]);assert.ok(r.ir.module.tsTrivia.covered.length);}
});
test('forged parameter owner/path/order/text/separator and annotation fail closed; explicit edits cannot claim original provenance',()=>{
 const source='type F=(\n/** A */\n/** B */\nx:number,\n/** C */\ny?:string)=>number;',r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code);
 const mutations=[d=>d.ir.module.tsTrivia.gaps[0].owner='/body/00/type/params',d=>d.ir.module.tsTrivia.gaps[0].owner='/body/0/type/type/params',d=>d.ir.module.tsTrivia.gaps[0].right='/body/0/type/params/1',d=>d.ir.module.tsTrivia.gaps[0].parts[1].owner='/body/0/type/params/1',d=>d.ir.module.tsTrivia.gaps[0].parts[1].ordinal=1,d=>d.ir.module.tsTrivia.gaps[0].parts[3].ordinal=0,d=>d.ir.module.tsTrivia.gaps[0].parts[1].text='/** closed */ code()',d=>d.ir.module.tsTrivia.gaps[0].parts[0].text=',',d=>d.ir.module.tsTrivia.gaps[0].parts[1].text='/** @__PURE__ */',d=>{d.ir.module.tsTrivia.gaps[0].parts.splice(1,0,{kind:'ts.comment',form:'block',text:'/*#__PURE__*/'},{kind:'ts.whitespace',text:'\n'});},d=>{d.ir.module.tsTrivia.gaps[0].right=null;},d=>d.ir.module.tsTrivia.gaps.reverse(),d=>d.ir.body[0].type.params[0].rest=true,d=>d.ir.body[0].type.typeParameters=[{name:'T'}]];
 for(const mutate of mutations){const bad=structuredClone(doc);mutate(bad);assert.equal(emit(bad.ir,'ts').code,null,String(mutate));assert.equal(importJSON(JSON.stringify(bad)).ir,null,String(mutate));assert.equal(serializeIR(bad.ir).code,null,String(mutate));}
 const changed=structuredClone(doc.ir);changed.module.tsTrivia.gaps[0].parts[1].text='/** edited */';assert.ok(emit(changed,'ts').code);assert.equal(emit(changed,'ts',{source}).code,null);const legacy=roundTrip(source);assert.ok(legacy.ok);assert.equal(legacy.before.ir.module.tsTrivia,undefined);assert.ok(!legacy.code.includes('/** A */'));
});
if(process.env.LIRA_REAL_CLOSED_CACHE)test('actual unmodified pinned locale/types.ts strictly reprints both formal docs with exact post-separator maps and full project parity',()=>{
 const actualFiles=Object.fromEntries(slice.files.map(f=>{const bytes=fs.readFileSync(path.join(process.env.LIRA_REAL_CLOSED_CACHE,f.path));assert.equal(bytes.length,f.bytes);assert.equal(sha256(bytes),f.sha256);assert.equal(gitBlobSha(bytes),f.gitBlob);return [f.path,bytes.toString('utf8')];}));
 const source=actualFiles['src/locale/types.ts'],file=compileUnit(source).file,r=keep(source),generated=compileUnit(r.code).file,a=file.statements[5].type,b=generated.statements[5].type,owner='/body/5/type/params',model=r.before.ir.body[5].type,orig=compilerList(file,a),gen=compilerList(generated,b);
 assert.deepEqual(r.before.spans['/body/5'],{start:1937,end:2116});assert.deepEqual(r.before.spans['/body/5/type'],{start:1973,end:2115});assertFormals(file,a,model,'/body/5/type',r.before);assertFormals(generated,b,model,'/body/5/type',r.after);
 assert.deepEqual(a.parameters.map(n=>[n.getStart(file),n.end]),[[2019,2032],[2069,2102]]);assert.deepEqual(orig.anchors,[{start:1974,end:2019},{start:2033,end:2069}]);assert.equal(a.parameters.hasTrailingComma,true);assert.equal(!!b.parameters.hasTrailingComma,false);
 const actual=compilerDocAttachments(file).filter(d=>ts.isParameter(d.node));assert.deepEqual(actual.map(d=>[d.start,d.end,d.ordinal]),[[1977,2016,0],[2036,2066,0]]);const result=convert(input(source),{target:['ts','json'],sourceMap:true});assert.ok(result.ok,JSON.stringify(result.issues));const [out,json]=result.files;assert.deepEqual(importJSON(json.code).ir,r.before.ir);
 const observed=[];for(const [i,g]of gaps(r.before).entries())if(g.owner===owner){const idx=Number(g.right.split('/').at(-1));assert.deepEqual(r.before.spans['/module/tsTrivia/gaps/'+i],orig.anchors[idx]);assert.deepEqual(r.after.spans['/module/tsTrivia/gaps/'+i],gen.anchors[idx]);for(const [j,p]of g.parts.entries())if(p.form==='doc'){const key='/module/tsTrivia/gaps/'+i+'/parts/'+j,range=r.before.spans[key],map=out.map.find(x=>x.path===key),d=b.parameters[idx].jsDoc[p.ordinal];assert.deepEqual(map.source,{path:key,...range});assert.equal(out.code.slice(map.start,map.end),p.text);assert.deepEqual([map.start,map.end],[d.getStart(generated),d.end]);observed.push([range.start,range.end,p.owner,p.ordinal,p.text]);}}
 assert.deepEqual(observed,actual.map((d,i)=>[d.start,d.end,owner+'/'+i,d.ordinal,source.slice(d.start,d.end)]));
 const generatedFiles={...actualFiles,'src/locale/types.ts':r.code},p=resolveProject({files:actualFiles}),q=resolveProject({files:generatedFiles});assert.deepEqual(p.links,q.links);assert.deepEqual(p.edges,q.edges);const ag=measureProject(actualFiles,{compiler:slice.compiler}),bg=measureProject(generatedFiles,{compiler:slice.compiler}),raw=x=>x.diagnostics.original.diagnostics.map(d=>[d.file,d.code,d.message,d.text]);assert.deepEqual(raw(ag),raw(bg));assert.equal(bg.graphRoundTrip.status,'equal');
});
