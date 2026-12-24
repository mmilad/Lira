import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,roundTrip,compareNativeImports} from '@mmilad/lira/typescript';
import {importTypeScript,importJSON,serializeIR} from '../../tools/bidirectional/index.mjs';
import {measureProject} from '../../tools/ts_project_gate.mjs';
const dep='export type T=number; export interface I{}; export declare const n:number; export default I;';
const compiler={packageType:'module'};
const cases=["import type {T} from './dep';",'import type {T} from "./dep";',"import type {T} from './d\\u0065p';", "import {n} from './dep';", "import type D from './dep';", "import * as ns from './dep';", "export type {T} from './dep';", "export * from './dep';", "export * as ns from './dep';"];
test('extensionless module specifiers preserve raw project diagnostic excerpts in both resolution modes',()=>{
 for(const source of cases)for(const resolution of [undefined,'NodeNext-declarations']){
   const r=measureProject({'app.mts':source,'dep.d.ts':dep},{compiler,...(resolution?{resolution}:{})});assert.equal(r.diagnostics.raw.status,'equal',source);assert.equal(r.diagnostics.canonical.status,'equal',source);assert.equal(r.graphRoundTrip.status,'equal',source);assert.ok(r.files.every(f=>f.roundTrip==='equal'));assert.ok(r.diagnostics.original.diagnostics.some(d=>[2834,2835].includes(d.code)),JSON.stringify(r.diagnostics.original.diagnostics));assert.deepEqual(r.diagnostics.original.diagnostics.map(d=>[d.code,d.message,d.text]),r.diagnostics.generated.diagnostics.map(d=>[d.code,d.message,d.text]));
 }
});
test('TS2835 runtime source suggestion and resolved CommonJS binding keep literal token and identity',()=>{
 for(const source of ["import type {T} from './dep';",'import type {T} from "./dep";',"import type {T} from './d\\u0065p';"])for(const resolution of [undefined,'NodeNext-declarations']){
 const files={'app.mts':source,'dep.ts':'export type T=number;'};const r=measureProject(files,{compiler,...(resolution?{resolution}:{})});assert.equal(r.diagnostics.raw.status,'equal');assert.equal(r.diagnostics.canonical.status,'equal');assert.equal(r.graphRoundTrip.status,'equal');assert.deepEqual(r.diagnostics.original.diagnostics.map(d=>d.code),[2835]);
 }
 const source="import type {T} from './d\\u0065p';",dep='export type T=number;',trip=roundTrip(source);assert.ok(trip.ok);for(const code of [source,trip.code]){const r=compareNativeImports({files:{'app.cts':code,'dep.d.ts':dep},compiler:{module:'NodeNext',moduleResolution:'NodeNext'},resolution:'NodeNext-declarations'});assert.equal(r.counts.bindings.verified,1);const b=r.bindings[0];assert.equal(b.matched.file,'dep.d.ts');assert.equal(dep.slice(b.matched.start,b.matched.end),dep);assert.equal(r.counts.diagnostics,0);}

});
test('noncanonical module token retains exact source span and value, canonical path unchanged',()=>{
 for(const source of cases){const r=importTypeScript(source),t=roundTrip(source);assert.ok(t.ok,JSON.stringify(t.errors));const n=r.ir.body[0];assert.equal(n.source,'./dep');const literal=source.slice(source.indexOf('from ')+5,-1);if(literal===JSON.stringify(n.source)){assert.equal(n.sourceSpelling,undefined);continue;}assert.deepEqual(n.sourceSpelling,{kind:'ts.module_spelling',text:literal});const at='/body/0/sourceSpelling',span=r.spans[at];assert.equal(source.slice(span.start,span.end),literal);assert.ok(t.code.includes(literal));const out=convert({from:'ts',source},{target:'ts',sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));const map=out.files[0].map.find(m=>m.path===at);assert.ok(map);assert.equal(source.slice(map.source.start,map.source.end),literal);assert.equal(out.files[0].code.slice(map.start,map.end),literal);}
 const ext=roundTrip("import {n} from './dep.js';");assert.ok(ext.ok);assert.ok(ext.code.includes("from './dep.js'"));assert.equal(ext.before.ir.body[0].sourceSpelling.text,"'./dep.js'");
});
test('module spelling is checked version two syntax and cannot override the decoded module value',()=>{
 const source="import {n} from './d\\u0065p';",r=importTypeScript(source),doc=JSON.parse(serializeIR(r.ir).code);assert.equal(doc.version,2);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,r.ir);assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);const out=convert({from:'ts',source},{target:['ts','py','lira']});assert.deepEqual(out.files.map(f=>f.target),['ts','py','lira']);const canonical=convert({from:'ts',source:'import {n} from "./dep";'},{target:['py','lira']});assert.deepEqual(out.files.filter(f=>f.target!=='ts').map(f=>[f.target,f.code]),canonical.files.map(f=>[f.target,f.code]));
 for(const mutate of [n=>n.source='./other',n=>n.sourceSpelling.text="'./other'",n=>n.sourceSpelling.text="'./dep'; const z=1; //",n=>n.sourceSpelling.text="'./dep",n=>n.sourceSpelling.text='"./dep"',n=>n.sourceSpelling.extra=1,n=>n.sourceSpelling.kind='oops']){const d=structuredClone(doc);mutate(d.ir.body[0]);assert.equal(importJSON(JSON.stringify(d)).ir,null);}
 const local=JSON.parse(serializeIR(importTypeScript('const a=1; export {a};').ir).code);local.ir.body[1].sourceSpelling={kind:'ts.module_spelling',text:"'./dep'"};local.version=2;assert.equal(importJSON(JSON.stringify(local)).ir,null);
 const legacy=structuredClone(doc);delete legacy.ir.body[0].sourceSpelling;assert.ok(importJSON(JSON.stringify(legacy)).ir);assert.match(roundTrip('import {n} from "./dep";').code,/from "\.\/dep"/);
});
