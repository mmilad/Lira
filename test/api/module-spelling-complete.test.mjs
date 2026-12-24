import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,roundTrip} from '@mmilad/lira/typescript';
import {moduleTokenValue} from '../../tools/bidirectional/module-spelling.mjs';
import {importTypeScript,serializeIR,importJSON,emit} from '../../tools/bidirectional/index.mjs';
import {emitTypeScript,emitPython} from '../../tools/emitters.mjs';
import {printDSL} from '../../tools/bidirectional/dsl.mjs';
import {measureProject} from '../../tools/ts_project_gate.mjs';
const spellings=[['./missing.js',"'./missing.js'"],['./foo.test',"'./foo.test'"],['pkg',"'pkg'"],['@scope/pkg',"'@scope/pkg'"],['pkg',"'p\\x6bg'"],['pkg','"p\\u006bg"'],['pkg',"'p\\u{6b}g'"],['pkg',"'p\\\r\nkg'"],['😀',"'\\u{1f600}'"],['😀',"'\\ud83d\\ude00'"],['a\'b',"'a\\'b'"],['a"b','"a\\\"b"'],['a\\b',"'a\\\\b'"],['a\t',"'a\\t'"],['ab',"'a\\b'".replace('\\b','\\\nb')]];
// Native project diagnostics compare real compiler output; supplied files are
// only parsed/compiled, never executed.
test('extensionful dotted bare and scoped module specifiers preserve raw and canonical diagnostics',()=>{
 for(const [value,token] of spellings.slice(0,7))for(const resolution of [undefined,'NodeNext-declarations'])for(const form of ['import {n} from ','export {n} from ']){
  const source=form+token+';',r=measureProject({'app.mts':source},{compiler:{packageType:'module'},...(resolution?{resolution}:{})});assert.equal(r.diagnostics.raw.status,'equal',source);assert.equal(r.diagnostics.canonical.status,'equal',source);assert.equal(r.graphRoundTrip.status,'equal',source);assert.ok(r.files.every(f=>f.roundTrip==='equal'));assert.ok(r.diagnostics.original.diagnostics.some(d=>d.code===2307&&d.text===token),JSON.stringify(r.diagnostics.original.diagnostics));
 }
});
test('exact native string token decoder agrees with compiler cooked source and maps all valid escape forms',()=>{
 for(const [value,token] of spellings){const source='import {n} from '+token+';',r=importTypeScript(source),t=roundTrip(source);assert.equal(moduleTokenValue(token),value,token);assert.equal(r.ir.body[0].source,value,token);assert.ok(t.ok,JSON.stringify(t.errors));assert.ok(t.code.includes(token));const node=r.ir.body[0];if(token===JSON.stringify(value)){assert.equal(node.sourceSpelling,undefined);continue;}assert.equal(node.sourceSpelling.text,token);const out=convert({from:'ts',source},{target:'ts',sourceMap:true}),map=out.files[0].map.find(x=>x.path==='/body/0/sourceSpelling');assert.equal(source.slice(map.source.start,map.source.end),token);assert.equal(out.files[0].code.slice(map.start,map.end),token);}
});
test('portable projection drops validated spelling only and preserves existing target decisions',()=>{
 for(const [value,token] of spellings.slice(0,8)){const source='import {n} from '+token+';',canonical='import {n} from '+JSON.stringify(value)+';';const actual=convert({from:'ts',source},{target:['ts','lira','py'],sourceMap:true}),control=convert({from:'ts',source:canonical},{target:['lira','py'],sourceMap:true});assert.deepEqual(actual.files.filter(f=>f.target!=='ts').map(f=>[f.target,f.code]),control.files.map(f=>[f.target,f.code]));assert.deepEqual(actual.issues.filter(i=>i.blocking).map(i=>[i.target,i.code,i.keyword]),control.issues.filter(i=>i.blocking).map(i=>[i.target,i.code,i.keyword]));assert.ok(actual.files[0].code.includes(token));}
 for(const source of ["import type {T} from 'pkg';","export {n} from 'pkg';","import * as ns from 'pkg';"]){const r=convert({from:'ts',source},{target:['ts','lira','py']});const control=convert({from:'ts',source:source.replaceAll("'",'"')},{target:['lira','py']});assert.deepEqual(r.files.filter(f=>f.target!=='ts').map(f=>[f.target,f.code]),control.files.map(f=>[f.target,f.code]));}
});
test('malformed token or cooked mismatch is rejected even by direct native and portable emitters',()=>{
 const ir=importTypeScript("import {n} from 'pkg';").ir;for(const text of ["'other'","'pkg';x()", "'pkg'\n", "'p\\xgkg'", "'p\\u{110000}kg'", "'p\\8kg'", "'p\\012kg'",'"pkg"',"'pkg", "'p\nkg'"]){const d=structuredClone(ir);d.body[0].sourceSpelling.text=text;assert.equal(importJSON(JSON.stringify({version:2,ir:d})).ir,null,text);assert.throws(()=>emitTypeScript(d),/Invalid|Unsupported|Legacy/);assert.throws(()=>printDSL(d),/Invalid|Unsupported|Legacy/);assert.equal(emit(d,'py').code,null);}
 const native=serializeIR(ir);assert.ok(native.code);assert.equal(JSON.parse(native.code).version,2);assert.equal(importJSON(JSON.stringify({version:1,ir})).ir,null);const legacy=structuredClone(ir);delete legacy.body[0].sourceSpelling;assert.ok(importJSON(JSON.stringify({version:1,ir:legacy})).ir);assert.match(emitTypeScript(legacy),/from "pkg"/);
});

test('raw writers reject misplaced or undefined provenance rather than silently dropping it',()=>{
 const ir=importTypeScript("import {n} from 'pkg';").ir;for(const invalid of [undefined,null,{kind:'ts.module_spelling',text:"'other'"}]){const d=structuredClone(ir);d.body[0].sourceSpelling=invalid;assert.throws(()=>emitTypeScript(d),/spelling/);assert.throws(()=>printDSL(d),/spelling/);delete d.module.sourceKind;assert.throws(()=>emitPython(d),/spelling/);}
 const d=structuredClone(ir);delete d.module.sourceKind;assert.throws(()=>emitPython(d),/spelling/);const ordinary=importTypeScript('const a=1;').ir;for(const n of [ordinary,ordinary.body[0],ordinary.body[0].init]){n.sourceSpelling={kind:'ts.module_spelling',text:"'pkg'"};assert.throws(()=>emitTypeScript(ordinary),/spelling/);assert.throws(()=>printDSL(ordinary),/spelling/);delete n.sourceSpelling;}
});
