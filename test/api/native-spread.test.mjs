// LIRA-131: execute authored examples only; frozen upstream source is read as data.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import { convert, roundTrip } from '@mmilad/lira/typescript';
import { importTypeScript, importJSON, serializeIR, operations } from '../../tools/bidirectional/index.mjs';
import { fingerprint } from '../../tools/bidirectional/compiler.mjs';
import { gate } from '../../tools/ts_directive_gate.mjs';
import { checkManifest, loadSlice, measureSlice, measureProject } from '../../tools/ts_project_gate.mjs';
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
const text=(source,r,p)=>source.slice(r.spans[p].start,r.spans[p].end);
function same(source){const a=importTypeScript(source),t=roundTrip(source);assert.ok(t.ok,JSON.stringify(t.errors));const b=importTypeScript(t.code);assert.deepEqual(a.ir,b.ir);assert.deepEqual(a.links,b.links);assert.deepEqual(fingerprint(a.diagnostics),fingerprint(b.diagnostics));return {...a,code:t.code};}
const targets=[{target:ts.ScriptTarget.ES2022},{target:ts.ScriptTarget.ES2015},{target:ts.ScriptTarget.ES5,downlevelIteration:true}];
function execute(code,options){const e={};new Function('exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,...options}}).outputText)(e);return e;}
function runBoth(source,exercise){const r=same(source);assert.deepEqual(r.diagnostics,[]);for(const opts of targets){const old=exercise(execute(source,opts));const now=exercise(execute(r.code,opts));assert.deepEqual(now,old);if(opts.target===ts.ScriptTarget.ES2022)exercise(execute(r.code,opts),true);}return r;}
function iterable(log,values){return {[Symbol.iterator](){log.push('iterator');let i=0;return {next(){log.push('next:'+i);return i<values.length?{value:values[i++],done:false}:{done:true};}};}};}

test('native argument spread keeps lexical spans, reference links and ordered iterator effects',()=>{
  const source='export function call(target:any, xs:any, side:()=>any){ return target.method(side(), ...xs, side()); } export function builtin(xs:any){ let list:any[] = []; list.push(...xs); return list; }';
  const r=runBoth(source,({call,builtin},native)=>{const log=[];let i=0;const side=()=>{log.push('side:'+i);return i++;};const target={method(...args){log.push('call');assert.equal(this,target);return args;}};const out=call(target,iterable(log,[4,5]),side);const list=builtin([8,9]);if(native){assert.deepEqual(out,[0,4,5,1]);assert.deepEqual(log,['side:0','iterator','next:0','next:1','next:2','side:1','call']);assert.deepEqual(list,[8,9]);}return [out,log,list];});
  const p='/body/0/body/0/value/args/1';assert.deepEqual(at(r.ir,p),{kind:'ts.spread',expr:{kind:'ref',name:'xs'}});assert.equal(text(source,r,p),'...xs');assert.equal(text(source,r,p+'/expr'),'xs');assert.ok(r.links.some(l=>l.at===p+'/expr'&&l.binding==='/body/0/params/1'));assert.equal(r.ir.body[1].body[1].callee.kind,'member');assert.equal(r.ir.body[1].body[1].args[0].kind,'ts.spread');
  const events=operations(r.ir).filter(e=>e.at.startsWith('/body/0/body/0/value'));assert.deepEqual(events.filter(e=>e.action==='call').map(e=>e.name),['side','side','target.method']);assert.ok(events.some(e=>e.action==='read'&&e.name==='xs'));assert.ok(!events.some(e=>e.action==='forward'&&e.name==='xs'));assert.equal(gate(source).roundTrip,'equal');assert.equal(gate(source).nativeAst,'equal');const console= same('function log(xs:any[]){ console.log(...xs); }');assert.deepEqual(console.ir.body[0].body[0].callee,{kind:'member',parts:['console','log']});assert.equal(console.ir.body[0].body[0].args[0].kind,'ts.spread');
});
test('optional and computed call receivers skip or evaluate spread exactly once',()=>{
  const source='export function optional(receiver:any, make:()=>any){ return receiver?.method(...make()); } export function computed(receiver:any, key:()=>string, make:()=>any){ return receiver[key()](...make()); } export function generic(f:any, items:any){ return f?.<number>(...items); }';
  // Untyped generic call intentionally has TS2347; use a declared generic callable instead.
  const typed=source.replace('f:any, items:any','f: (<T>(...xs: T[])=>T[])|undefined, items:number[]');
  const r=runBoth(typed,({optional,computed,generic},native)=>{const log=[];const receiver={method(...args){log.push('method');assert.equal(this,receiver);return args;}};const make=()=>{log.push('make');return iterable(log,[1,2]);};const key=()=>{log.push('key');return 'method';};assert.equal(optional(null,make),undefined);assert.deepEqual(log,[]);const a=optional(receiver,make);const b=computed(receiver,key,make);assert.deepEqual(generic((...items)=>items,[3,4]),[3,4]);assert.equal(generic(undefined,[1]),undefined);if(native)assert.deepEqual(log,['make','iterator','next:0','next:1','next:2','method','key','make','iterator','next:0','next:1','next:2','method']);return [a,b,log];});
  const {segments}=r.ir.body[0].body[0].value;assert.equal(segments.at(-1).args[0].kind,'ts.spread');const ev=operations(r.ir);assert.ok(ev.some(e=>e.action==='call'&&e.name==='make'&&e.conditional===true));assert.ok(ev.some(e=>e.action==='call'&&e.name==='make'&&!e.conditional));assert.equal(r.ir.body[2].body[0].value.segments.at(-1).args[0].kind,'ts.spread');
});
test('abrupt native iteration prevents later arguments and calls',()=>{
  const src='export function call(f:any,x:any,after:()=>any){ return f(...x, after()); } export function arr(x:any,after:()=>any){ return [...x, after()]; }';
  runBoth(src,({call,arr},native)=>{const log=[];const err=new Error('iteration failed');const x={[Symbol.iterator](){log.push('iterator');return {next(){log.push('next');throw err;}};}};const after=()=>{log.push('after');return 2;}, f=()=>{log.push('call');};assert.throws(()=>call(f,x,after),e=>e===err);assert.throws(()=>arr(x,after),e=>e===err);if(native)assert.deepEqual(log,['iterator','next','iterator','next']);return log;});
});
test('native array spread preserves sparse holes, iterable order and nested spread',()=>{
  const source='export function array(xs:any, side:()=>any){ return [side(), , ...xs, , ...[side(), ...xs], ,]; }';
  const r=runBoth(source,({array},native)=>{const log=[];let i=0;const side=()=>{log.push('side:'+i);return i++;};const a=array(iterable(log,[5,6]),side);const result={length:a.length,keys:Object.keys(a),values:[...a],log};if(native)assert.deepEqual(result,{length:9,keys:['0','2','3','5','6','7'],values:[0,undefined,5,6,undefined,1,5,6,undefined],log:['side:0','iterator','next:0','next:1','next:2','side:1','iterator','next:0','next:1','next:2']});return result;});
  const p='/body/0/body/0/value/elements';assert.equal(at(r.ir,p+'/1').kind,'ts.array_hole');assert.equal(at(r.ir,p+'/2').kind,'ts.spread');assert.equal(at(r.ir,p+'/4/expr/elements/1').kind,'ts.spread');assert.equal(at(r.ir,p+'/5').kind,'ts.array_hole');assert.equal(text(source,r,p+'/4'),'...[side(), ...xs]');assert.equal(text(source,r,p+'/4/expr/elements/1'),'...xs');assert.ok(r.links.some(l=>l.at===p+'/4/expr/elements/1/expr'&&l.binding==='/body/0/params/0'));assert.equal(gate(source).roundTrip,'equal');assert.equal(gate(source).nativeAst,'equal');
});
test('construction and super preserve spread before constructor body, with native generic new',()=>{
  const source='export function make(C:any, xs:any){ return new C(...xs); } export class Base { values:any[]; constructor(...xs:any[]) { this.values = xs; } } export class Child extends Base { constructor(xs:any[]) { super(...xs); } } export class Generic<T> { values:T[]; constructor(...xs:T[]) { this.values = xs; } } export function typed(xs:number[]) { return new Generic<number>(...xs); }';
  const r=runBoth(source,({make,Child,typed},native)=>{const log=[];function C(...args){log.push('ctor');this.values=args;}const a=make(C,iterable(log,[4,6]));const child=new Child([1,2]);const gen=typed([3,5]);if(native)assert.deepEqual(log,['iterator','next:0','next:1','next:2','ctor']);return [a.values,child.values,gen.values,log];});
  assert.equal(r.ir.body[0].body[0].value.args[0].kind,'ts.spread');assert.equal(r.ir.body[2].members[0].body[0].args[0].kind,'ts.spread');assert.equal(r.ir.body[4].body[0].value.kind,'ts.new');assert.equal(r.ir.body[4].body[0].value.args[0].kind,'ts.spread');
});
test('spread keeps exact noncanonical source, invalid diagnostics and opaque operand boundaries',()=>{
  for(const src of [
    'declare function fixed(x:number):void; function run(){fixed(...[1,2]);}',
    'const bad=[...123];',
    'const bad=[...({a:1})];',
    'declare function fixed(x:number):void; function run(){const xs=[1,2]; fixed(...(xs));}',
    'declare function f(...x:any[]):void; function run(){f(... /* gap */ [1,2]);}',
    'const x=[...(a==b ? [1] : [2])];',
  ]){const r=same(src);assert.ok(JSON.stringify(r.ir).includes('ts.spread'));if(src.includes('fixed(')||src.includes('bad='))assert.ok(r.diagnostics.length);}
  const src='const x = [...(a,b)];';const r=same(src);const spread=r.ir.body[0].init.elements[0];assert.equal(spread.kind,'ts.spread');assert.equal(spread.expr.kind,'opaque');assert.equal(spread.expr.text,'a,b');assert.equal(spread.text,undefined);assert.equal(text(src,r,'/body/0/init/elements/0'),'...(a,b)');
  const declared='const xs = [1, 2]; const x = [...xs];';const mapped=convert({from:'ts',source:declared},{target:'ts',sourceMap:true});assert.ok(mapped.ok);assert.ok(mapped.files[0].map.some(m=>m.path==='/body/1/init/elements/0'&&declared.slice(m.source.start,m.source.end)==='...xs'));assert.equal(gate(declared).nativeAst,'equal');
});
test('project-only spread diagnostics keep exact raw excerpts and native binding parity',()=>{
  const dep='export function fixed(x:number):void {} export const object={a:1};';
  const use='import {fixed,object} from "./dep.js"; export function run(){ fixed(...[1,2]); const nums=[1,2]; fixed(...(nums)); const x=[...object]; }';
  const unit=importTypeScript(use);assert.equal(unit.ir.body[1].body[0].args[0].kind,'ts.spread');assert.equal(unit.ir.body[1].body[0].args[0].text,'...[1,2]');assert.equal(unit.ir.body[1].body[2].args[0].kind,'ts.spread');assert.equal(unit.ir.body[1].body[2].args[0].text,'...(nums)');
  const report=measureProject({'dep.ts':dep,'use.ts':use},{compiler:{packageType:'module'}});assert.equal(report.diagnostics.raw.status,'equal');assert.equal(report.diagnostics.canonical.status,'equal');assert.equal(report.graphRoundTrip.status,'equal');assert.ok(report.diagnostics.original.diagnostics.some(d=>d.code===2556));assert.ok(report.diagnostics.original.diagnostics.some(d=>d.code===2554));assert.ok(report.diagnostics.original.diagnostics.some(d=>d.code===2488));assert.deepEqual(report.nativeEvidence.counts.bindings,{verified:2,mismatch:0,missing:0,unverified:0});assert.deepEqual(report.nativeEvidence.bindings.map(b=>[b.name,b.relation,dep.slice(b.matched.start,b.matched.end)]),[['fixed','exact','export function fixed(x:number):void {}'],['object','contains','object={a:1}']]);
});
test('native spread JSON fails closed outside argument/array slots, requires v2 and refuses portable targets',()=>{
  const src='export function f(xs:number[]){ return [...xs, , ...[1,2]]; }';const r=same(src),doc=JSON.parse(serializeIR(r.ir).code);assert.equal(doc.version,2);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,r.ir);assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);const out=convert({from:'ts',source:src},{target:['ts','py','lira']});assert.deepEqual(out.files.map(f=>f.target),['ts']);for(const target of ['py','lira'])assert.ok(out.issues.some(i=>i.target===target&&i.keyword==='ts.spread'&&i.blocking));
  const expr=doc.ir.body[0].body[0].value;for(const mutate of [d=>{d.ir.body[0].body[0].value=expr.elements[0];},d=>{d.ir.body[0].body[0].value.elements[0]={kind:'ts.spread',expr:{kind:'ref',name:'xs'},text:'...other'};},d=>{d.ir.body[0].body[0].value.elements[0]={kind:'ts.spread',expr:{kind:'ref',name:'xs'},text:'...xs, other'};},d=>{d.ir.body[0].body[0].value.elements[0].extra=1;},d=>{d.ir.body[0].body[0].value.elements[0].expr={kind:'ts.spread',expr:{kind:'ref',name:'xs'}};},d=>{d.ir.body[0].body[0].value.elements[1].extra=1;},d=>{d.ir.body[0].body[0].value={kind:'call',callee:{kind:'ref',name:'f'},args:[{kind:'ts.array_hole'}]};}]){const d=structuredClone(doc);mutate(d);const bad=importJSON(JSON.stringify(d));assert.equal(bad.ir,null);assert.ok(bad.errors.length);}
  const edited=structuredClone(doc);const literal=edited.ir.body[0].body[0].value.elements[2];delete literal.text;literal.expr.elements[1].value=3;assert.ok(importJSON(JSON.stringify(edited)).ir);
});
const ROOTS={'ky-merge':[[460,470],[1997,2011],[2013,2022]],'vscode-arrays':[[7945,8009],[8025,8043]]};
test('frozen iterable spread roots retain five exact ranges and modeled operands',{skip:!process.env.LIRA_FROZEN_CACHE},t=>{const m=checkManifest(JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url),'utf8')));let count=0;for(const s of m.slices){const read=f=>fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,s.id,s.commit,...f.split('/')));const loaded=loadSlice(s,read);assert.deepEqual(loaded.refused,[]);const report=measureSlice(s,read);assert.ok(report.files.every(f=>f.roundTrip==='equal'));assert.equal(report.graphRoundTrip.status,'equal');assert.equal(report.diagnostics.canonical.status,'equal');for(const [start,end] of ROOTS[s.id]??[]){const matches=Object.entries(loaded.files).flatMap(([file,source])=>{const a=importTypeScript(source);return Object.entries(a.spans).filter(([p,v])=>v.start===start&&v.end===end&&at(a.ir,p)?.kind==='ts.spread').map(([p])=>({file,p,syntax:at(a.ir,p).expr.kind,operand:a.spans[p+'/expr']}));});assert.equal(matches.length,1);assert.notEqual(matches[0].syntax,'opaque');assert.ok(matches[0].operand.start>=start+3&&matches[0].operand.end<=end);count++;t.diagnostic(JSON.stringify(matches[0]));}}assert.equal(count,5);});
