// LIRA-188: compiler-attached docs on proven nested declaration statements.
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
const gaps=r=>r.ir.module.tsTrivia.gaps;
const docs=r=>gaps(r).flatMap(g=>g.parts.filter(p=>p.form==='doc'));
function keep(s){const r=roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(s).file),triviaAstShape(compileUnit(r.code).file));return r;}
function compilerView(s){const {file,checker,diagnostics}=compileUnit(s);const attached=compilerDocAttachments(file).map(({node,ordinal})=>{const d=node.jsDoc[ordinal],names=node.name?[node.name]:node.declarationList?.declarations.map(d=>d.name)??[];return {kind:node.kind,ordinal,text:d.getText(file),tags:d.tags?.map(t=>[t.kind,t.tagName.text,t.getText(file)])??[],symbols:names.map(name=>{const sym=checker.getSymbolAtLocation(name);return sym?{name:sym.name,tags:sym.getJsDocTags(checker),comment:ts.displayPartsToString(sym.getDocumentationComment(checker)),type:checker.typeToString(checker.getTypeOfSymbolAtLocation(sym,name))}:null;})};});return {attached,diagnostics:fingerprint(diagnostics)};}
function runtime(s,expression){const out=ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;return new Function('exports',out+'\nreturn '+expression+';')({});}
function refused(s,fragment,pattern=/documentation attachment/){const r=importTypeScript(s,undefined,strict);assert.equal(r.ir,null,s);assert.equal(r.errors.length,1);const e=r.errors[0];assert.match(e.message,pattern);assert.equal(s.slice(e.start,e.end),fragment);}

test('attached nested variable and function documentation preserves ordered UTF16 token ranges and compiler ownership',()=>{
 const s='export function f(x:number){\r\n/** first 🚀 */\r\n/* between */\r\n/** @deprecated old */\r\nconst a=x;\r\n/** inner */\r\nfunction g(){return a;}\r\nreturn g();\r\n}';const r=keep(s);
 assert.deepEqual(docs(r.before).map(p=>[p.owner,p.ordinal,p.text]),[['/body/0/body/0',0,'/** first 🚀 */'],['/body/0/body/0',1,'/** @deprecated old */'],['/body/0/body/1',0,'/** inner */']]);assert.equal(r.before.ir.module.tsTrivia.covered.length,0);assert.deepEqual(compilerView(s),compilerView(r.code));assert.deepEqual(compilerView(s).attached[1].symbols[0].tags.map(t=>t.name),['deprecated']);assert.equal(runtime(r.code,'f(3)'),3);
 const result=convert({from:'ts',source:s,...strict},{target:['ts','json','lira','py'],sourceMap:true});assert.deepEqual(result.files.map(f=>f.target),['ts','json']);const [tsFile,jsonFile]=result.files,doc=JSON.parse(jsonFile.code);assert.equal(doc.version,3);
 for(const [i,g]of gaps(r.before).entries())for(const [j,p]of g.parts.entries()){const path=`/module/tsTrivia/gaps/${i}/parts/${j}`,range=r.before.spans[path],m=tsFile.map.find(m=>m.path===path);assert.equal(s.slice(range.start,range.end),p.text);assert.deepEqual(m.source,{path,...range});assert.equal(tsFile.code.slice(m.start,m.end),p.text);}
 assert.deepEqual(importJSON(jsonFile.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok);assert.ok(compiled.files[0].map.every(m=>!m.source));assert.deepEqual(compilerView(s),compilerView(compiled.files[0].code));for(const target of ['lira','py'])assert.ok(result.issues.some(i=>i.target===target&&i.blocking&&i.keyword==='ts.source_trivia'));
});
test('nested declaration docs use actual block and direct arrow owners with diagnostics and captures intact',()=>{
 const s='export function f(n:number){if(n){\n/** @type {string} */\nconst x:number="bad";return x;}return 0;}';const r=keep(s);assert.deepEqual(docs(r.before).map(d=>d.owner),['/body/0/body/0/then/0']);assert.deepEqual(compilerView(s),compilerView(r.code));assert.ok(compilerView(s).diagnostics.some(d=>d.includes('2322')));
 const a='export function outer(x:number){const f=(()=>{\n/** @deprecated old */\nconst y=x;return y;});return f;}';const ar=keep(a);assert.deepEqual(docs(ar.before).map(d=>d.owner),['/body/0/body/0/init/body/0']);assert.deepEqual(compilerView(a),compilerView(ar.code));assert.ok(ar.before.links.some(l=>l.name==='x'&&l.capture&&l.binding==='/body/0/params/0'));assert.equal(runtime(ar.code,'outer(17)()'),17);
 const files={'dep.ts':'export const n:number=1;','use.ts':'import {n} from "./dep.js"; export function f():number{\n/** nested */\nconst x=n;return x; }','bad.ts':'import {n} from "./dep.js"; export function f():string{\n/** nested */\nconst x=n;return x; }'};
 const generated=Object.fromEntries(Object.entries(files).map(([name,s])=>[name,keep(s).code]));const p=resolveProject({files}),q=resolveProject({files:generated});assert.deepEqual(p.links,q.links);assert.deepEqual(p.edges,q.edges);const old=measureProject(files,{compiler:{packageType:'module'}}),now=measureProject(generated,{compiler:{packageType:'module'}});const raw=r=>r.diagnostics.original.diagnostics.map(d=>[d.file,d.code,d.message,d.text]);assert.deepEqual(raw(old),raw(now));assert.ok(raw(old).some(d=>d[1]===2322));assert.equal(now.graphRoundTrip.status,'equal');
});
test('nested documentation does not guess unattached, executable, class-member, internal or ASI-dependent owners',()=>{
 for(const [s,c]of [['function f(){/** inline */\nconst x=1;return x;}','/** inline */'],['function f(){\n/** executable */\nreturn 1;}','/** executable */'],['function f(){const x=(/** expression */1);return x;}','/** expression */'],['class C{\n/** method */\nm(){return 1;}}','/** method */'],['function f(){\n/** tail */\n}','/** tail */']])refused(s,c);
 refused('function f(){return\n/** after return */\nconst x=1;}','/** after return */',/internal comment/);
 const ung='export const f=()=>{\n/** doc */\nconst x=1;return x;};';const r=roundTrip(ung,undefined,strict);assert.ok(r.before.ir);assert.equal(r.ok,false);assert.match(r.errors[0].message,/original native AST/);
});
test('forged nested doc owner ordinal attachment or token construction refuses checked emission and JSON',()=>{
 const s='function f(){\n/** A */\n/** B */\nconst x=1;return x;}';const r=keep(s),doc=JSON.parse(serializeIR(r.before.ir).code);
 for(const mutate of [g=>g.parts[1].owner='/body/0',g=>g.parts[1].owner='/body/0/body/1',g=>g.parts[1].ordinal=1,g=>g.parts[3].ordinal=0,g=>g.parts[1].text='/** closed */ evil()',g=>g.parts.shift(),g=>{g.parts[1].form='block';delete g.parts[1].owner;delete g.parts[1].ordinal;},g=>{g.right='/body/0/body/1';g.left='/body/0/body/0';for(const p of g.parts)if(p.form==='doc')p.owner=g.right;}]){const bad=structuredClone(doc);mutate(bad.ir.module.tsTrivia.gaps[0]);assert.equal(emit(bad.ir,'ts').code,null,String(mutate));assert.equal(importJSON(JSON.stringify(bad)).ir,null,String(mutate));assert.equal(serializeIR(bad.ir).code,null,String(mutate));}
});
