// LIRA-201: actual compiler ownership of first named import/re-export headers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,resolveProject,roundTrip} from '@mmilad/lira/typescript';
import {emit,importJSON,serializeIR,importTypeScript} from '../../tools/bidirectional/index.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {compilerDocAttachments} from '../../tools/bidirectional/ts-source-trivia.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
import {measureProject} from '../../tools/ts_project_gate.mjs';
const strict={sourceTrivia:'preserve'};
const input=source=>({from:'ts',source,...strict});
const first=r=>r.ir.module.tsTrivia.gaps[0];
function keep(source){
 const r=roundTrip(source,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));
 assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);
 assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
 assert.deepEqual(triviaAstShape(compileUnit(source).file),triviaAstShape(compileUnit(r.code).file));return r;
}
function view(source){
 const {file}=compileUnit(source);
 return compilerDocAttachments(file).map(d=>({first:d.node===file.statements[0],kind:d.node.kind,ordinal:d.ordinal,text:source.slice(d.start,d.end),tags:d.node.jsDoc[d.ordinal].tags?.map(t=>[t.kind,t.tagName.text,t.getText(file)])??[]}));
}
function refuse(source,fragment,pattern=/documentation attachment/){
 const r=importTypeScript(source,undefined,strict);assert.equal(r.ir,null,source);assert.equal(r.errors.length,1);const e=r.errors[0];assert.match(e.message,pattern);assert.equal(source.slice(e.start,e.end),fragment);
}
const forms=[
 ['import { a } from "./a.js";','import',false,[['a',null,false]]],
 ["import type { A as B } from './a.js';",'import',true,[['A','B',false]]],
 ['import { a as b, type A as B } from "./a.js";','import',false,[['a','b',false],['A','B',true]]],
 ['export { a as b } from "./a.js";','export',false,[['a','b',false]]],
 ["export type { A as B } from './a.js';",'export',true,[['A','B',false]]],
 ['export { a, type A as B } from "./a.js";','export',false,[['a',null,false],['A','B',true]]]
];
test('first named module documentation exact actual compiler root, specifiers, alias, type-only and ordered UTF16 token ranges',()=>{
 for(const [statement,op,typeOnly,items] of forms){
  const source='\uFEFF/** first 🚀 */\r\n/* ordinary */\r\n/** @deprecated old */\r\n'+statement,r=keep(source),g=first(r.before),m=r.before.ir.body[0];
  assert.deepEqual([g.left,g.right],[null,'/body/0']);assert.equal(m.op,op);assert.equal(!!m.typeOnly,typeOnly);assert.equal(m.source,'./a.js');
  assert.deepEqual(m.items.map(i=>[i.name,i.alias,!!i.typeOnly]),items);assert.deepEqual(r.before.ir.module.tsTrivia.covered,[]);
  assert.deepEqual(g.parts.filter(p=>p.form==='doc').map(p=>[p.owner,p.ordinal,p.text]),[['/body/0',0,'/** first 🚀 */'],['/body/0',1,'/** @deprecated old */']]);
  assert.deepEqual(view(source),view(r.code));assert.deepEqual(view(source).map(d=>[d.first,d.kind,d.ordinal]),[0,1].map(i=>[true,op==='import'?ts.SyntaxKind.ImportDeclaration:ts.SyntaxKind.ExportDeclaration,i]));
  const file=compileUnit(source).file,root=file.statements[0],elements=op==='import'?root.importClause.namedBindings.elements:root.exportClause.elements;assert.deepEqual(r.before.spans['/body/0'],{start:root.getStart(file),end:root.end});
  for(const [i,e]of elements.entries())assert.deepEqual(r.before.spans['/body/0/items/'+i],{start:e.getStart(file),end:e.end});
  const result=convert(input(source),{target:['ts','json'],sourceMap:true});assert.ok(result.ok,JSON.stringify(result.issues));const [out,json]=result.files,doc=JSON.parse(json.code);assert.equal(doc.version,3);
  for(const [j,p]of g.parts.entries()){
   const key='/module/tsTrivia/gaps/0/parts/'+j,range=r.before.spans[key],map=out.map.find(x=>x.path===key);
   assert.equal(source.slice(range.start,range.end),p.text);assert.deepEqual(map.source,{path:key,...range});assert.equal(out.code.slice(map.start,map.end),p.text);
   if(p.form==='doc'){const d=compilerDocAttachments(file)[p.ordinal],after=compilerDocAttachments(compileUnit(out.code).file)[p.ordinal];assert.deepEqual(range,{start:d.start,end:d.end});assert.deepEqual([map.start,map.end],[after.start,after.end]);}
  }
  assert.deepEqual(importJSON(json.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok);assert.ok(compiled.files[0].map.every(x=>!x.source));assert.deepEqual(view(source),view(compiled.files[0].code));
 }
});
test('first named import and re-export preserve supplied project edges, actual compiler diagnostics and existing lexical links',()=>{
 const files={'a.ts':'export const a:number=1; export type A=number;','use.ts':'/** import docs */\nimport {a as b,type A} from "./a.js"; export const m:string=b;','re.ts':'/** re-export docs */\nexport {a as aa,type A as AA} from "./a.js";'};
 const generated=Object.fromEntries(Object.entries(files).map(([name,s])=>[name,keep(s).code]));
 const p=resolveProject({files}),q=resolveProject({files:generated});assert.deepEqual(p.links,q.links);assert.deepEqual(p.edges,q.edges);
 const a=measureProject(files,{compiler:{packageType:'module'}}),b=measureProject(generated,{compiler:{packageType:'module'}}),raw=r=>r.diagnostics.original.diagnostics.map(d=>[d.file,d.code,d.message,d.text]);assert.deepEqual(raw(a),raw(b));assert.ok(raw(a).some(d=>d[1]===2322));assert.equal(b.graphRoundTrip.status,'equal');
});
test('first module docs exclude unsupported roots, unattached and later docs, annotation and protected directives',()=>{
 for(const root of ['import * as a from "./a.js";','import type * as A from "./a.js";','import a from "./a.js";','import type A from "./a.js";','import a,{b} from "./a.js";','import "./a.js";','import {} from "./a.js";','import a = require("./a.js");','import {a} from "./a.js" with {type:"json"};','export * from "./a.js";','export * as a from "./a.js";','export {a};','export {} from "./a.js";','"use strict";',';']){
  refuse('/** header */\n'+root,'/** header */');
 }
 refuse('/**/\nimport {a} from "./a.js";','/**/');
 refuse('import {a} from "./a.js";\n/** later */\nexport {a} from "./a.js";','/** later */');
 refuse('import {/** internal */ a} from "./a.js";','/** internal */');
 refuse('import {a} from "./a.js"; /** trailing */','/** trailing */');
 refuse('/** EOF */','/** EOF */');
 for(const annotation of ['/** @__PURE__ */','/** #__PURE__ */','/** @__NO_SIDE_EFFECTS__ */','/** #__NO_SIDE_EFFECTS__ */','/** @ts-nocheck */'])refuse(annotation+'\nimport {a} from "./a.js";',annotation);
 for(const annotation of ['/*#__PURE__*/','/*@__NO_SIDE_EFFECTS__*/','//@__PURE__','//#__NO_SIDE_EFFECTS__'])for(const header of [annotation+'\n/** header */','/** header */\n'+annotation])refuse(header+'\nimport {a} from "./a.js";',annotation,/special annotation/);
 for(const directive of ['// @ts-check','/// <reference types="node" />','// @ts-ignore','// @ts-expect-error','//# sourceMappingURL=foo.map'])refuse('/** header */\n'+directive+'\nimport {a} from "./a.js";',directive,/directive|top-level statement/);
 const malformed=importTypeScript('/** header */\nimport {a from "./a.js";',undefined,strict);assert.equal(malformed.ir,null);assert.ok(malformed.errors.some(e=>/expected/i.test(e.message)));
});
test('header JSON rejects forged ownership, order, unsupported root and annotation, edits cannot claim original provenance',()=>{
 const source='/** first */\n/** second */\nimport {a} from "./a.js";\nexport {a} from "./a.js";',r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code);
 const mutations=[d=>d.ir.module.tsTrivia.gaps[0].parts[0].owner='/body/1',d=>d.ir.module.tsTrivia.gaps[0].parts[0].ordinal=1,d=>d.ir.module.tsTrivia.gaps[0].parts[2].ordinal=0,d=>d.ir.module.tsTrivia.gaps[0].parts[0].text='/** closed */ code()',d=>d.ir.module.tsTrivia.gaps[0].parts[0].text='/** @__PURE__ */',d=>d.ir.module.tsTrivia.gaps[0].parts[0].text='/**/',d=>{d.ir.module.tsTrivia.gaps[0].parts.splice(2,0,{kind:'ts.comment',form:'block',text:'/*#__PURE__*/'},{kind:'ts.whitespace',text:'\n'});},d=>{d.ir.module.tsTrivia.gaps[0].parts.splice(0,0,{kind:'ts.comment',form:'line',text:'//@__NO_SIDE_EFFECTS__'},{kind:'ts.whitespace',text:'\n'});},d=>{const g=d.ir.module.tsTrivia.gaps[0];g.left='/body/0';g.right='/body/1';for(const p of g.parts)if(p.form==='doc')p.owner='/body/1';},d=>{d.ir.body[0]={op:'import',source:'./a.js',style:'namespace',alias:'a'};}];
 for(const mutate of mutations){const bad=structuredClone(doc);mutate(bad);assert.equal(emit(bad.ir,'ts').code,null,String(mutate));assert.equal(importJSON(JSON.stringify(bad)).ir,null,String(mutate));assert.equal(serializeIR(bad.ir).code,null,String(mutate));}
 const changed=structuredClone(doc.ir);changed.module.tsTrivia.gaps[0].parts[0].text='/** edited */';assert.ok(emit(changed,'ts').code);assert.equal(emit(changed,'ts',{source}).code,null);
});
test('legacy default drops header docs, existing strict ordinary and declaration docs remain exact',()=>{
 const source='/** header */\nimport {a} from "./a.js";',defaultResult=roundTrip(source);assert.ok(defaultResult.ok);assert.equal(defaultResult.before.ir.module.tsTrivia,undefined);assert.ok(!defaultResult.code.includes('header'));
 for(const text of ['// ordinary\n','/* ordinary */\n','/*#__PURE__*/\n','//@__NO_SIDE_EFFECTS__\n','// module input\n/** actual doc */\n']){const r=keep(text+'import {a} from "./a.js";');assert.deepEqual(view(text+'import {a} from "./a.js";'),view(r.code));}
 const r=keep('/** definition */\nexport const a=1;\n/** sibling */\nexport const b=a;');assert.deepEqual(r.before.ir.module.tsTrivia.gaps.map(g=>g.right),['/body/0','/body/1']);
});
