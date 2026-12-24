import test from 'node:test';
import assert from 'node:assert/strict';
import {compileUnit} from '../../tools/bidirectional/compiler.mjs';
import {createTypeReadContext} from '../../tools/bidirectional/ts-type-read-context.mjs';
import {importTypeScript,roundTrip} from '../../tools/bidirectional/index.mjs';
import {convert} from '@mmilad/lira/typescript';
import {measureProject} from '../../tools/ts_project_gate.mjs';

test('type-read contexts retain only their own compiler diagnostics, checker and origins',()=>{
  const make=source=>{
    const unit=compileUnit(source),origins=new WeakMap();
    return {unit,origins,context:createTypeReadContext(unit,origins)};
  };
  const bad=make('type T=[x?:number,y:string]; type F=(x?:number,y:string)=>void; type G<A extends object>=A; type H=G<number|string>;');
  const good=make('type T=[x:number,y?:string]; type F=(x:number,y?:string)=>void; type G<A extends object>=A; type H=G<{x:number}>;');
  const a=bad.unit.file.statements,b=good.unit.file.statements;
  assert.ok(bad.unit.diagnostics.some(d=>d.code===1257));
  assert.ok(bad.unit.diagnostics.some(d=>d.code===1016));
  assert.ok(bad.unit.diagnostics.some(d=>d.code===2344));
  assert.deepEqual(good.unit.diagnostics,[]);
  for(let round=0;round<3;round++){
    assert.equal(bad.context.tupleHasFormDiagnostic(a[0].type),true);
    assert.equal(good.context.tupleHasFormDiagnostic(b[0].type),false);
    assert.equal(bad.context.hasFunctionFormDiagnostic(a[1].type),true);
    assert.equal(good.context.hasFunctionFormDiagnostic(b[1].type),false);
    assert.equal(bad.context.hasGenericFormDiagnostic(a[3]),true);
    assert.equal(good.context.hasGenericFormDiagnostic(b[3]),false);
    assert.equal(bad.context.hasStructuralDiagnostic(a[3]),true);
    assert.equal(good.context.hasStructuralDiagnostic(b[3]),false);
    // A foreign AST is not inspected using the other unit's checker/diagnostics.
    assert.equal(bad.context.tupleHasFormDiagnostic(b[0].type),undefined);
    assert.equal(good.context.hasFunctionFormDiagnostic(a[1].type),undefined);
    assert.equal(good.context.hasStructuralDiagnostic(a[3]),undefined);
    assert.equal(bad.context.hasGenericFormDiagnostic(b[3]),undefined);
  }
  const external=make('import type { G } from "./dep.js"; type H=G<{x?:number}>;');
  assert.equal(external.context.hasExternalTypeUse(external.unit.file.statements[1].type),true);
  assert.equal(good.context.hasExternalTypeUse(external.unit.file.statements[1].type),false);
  assert.equal(good.context.hasExternalTypeUse(b[3].type),false);
  assert.equal(external.context.inExternalTypeApplication(external.unit.file.statements[1].type.typeArguments[0]),true);
  assert.equal(good.context.inExternalTypeApplication(external.unit.file.statements[1].type.typeArguments[0]),false);
  const ir={kind:'ts.union'};
  bad.context.origins.set(ir,a[0].type);good.context.origins.set(ir,b[0].type);
  assert.equal(bad.origins.get(ir),a[0].type);
  assert.equal(good.origins.get(ir),b[0].type);
  assert.notEqual(bad.context.origins,good.context.origins);
});

test('alternating valid, diagnostic-bearing, syntax-refused and strict-trivia units preserve complete public results',()=>{
  const cases=[
    ['type T=[x?:number,y:string]; type F=(x?:number,y:string)=>void;','bad',{}],
    ['type T=[x:number,y?:string]; type F=(x:number,y?:string)=>void;','good',{}],
    ['type T = [','broken',{}],
    ['/** exact declaration */\nexport type T=readonly [number];','docs',{sourceTrivia:'preserve'}],
    ['export type T=readonly [/* internal */number];','refusal',{sourceTrivia:'preserve'}],
    ['export type T=readonly [number];','same',{externals:true}],
    ['type T=Array<Missing>;','external',{externals:true}],
    ['type T=Array<Missing>;','external',{}],
  ];
  function read([source,name,options]){
    return {unit:importTypeScript(source,name,options),trip:roundTrip(source,name,options),
      conversion:convert({from:'ts',source,moduleName:name,...options},{target:['ts','json','lira','py'],sourceMap:true})};
  }
  const prior=cases.map(read);
  assert.equal(prior[0].unit.ir.body[0].type.kind,'opaque');
  assert.equal(prior[0].unit.ir.body[1].type.kind,'opaque');
  assert.equal(prior[1].unit.ir.body[0].type.kind,'ts.tuple');
  assert.equal(prior[1].unit.ir.body[1].type.kind,'ts.function');
  assert.equal(prior[2].unit.ir,null);
  assert.ok(prior[3].trip.ok);
  assert.equal(prior[4].unit.ir,null);
  for(const [i,p,text] of [[0,'/body/0/type','[x?:number,y:string]'],[1,'/body/0/type/elements/1','y?:string']]){
    const span=prior[i].unit.spans[p];assert.equal(cases[i][0].slice(span.start,span.end),text);
  }
  for(const i of [3,0,6,2,7,5,4,1,7,0,3,1])assert.deepEqual(read(cases[i]),prior[i],cases[i][0]);
});

test('transitive inferred project types retain uncertain original spelling and native graph/diagnostic identity after unrelated units',()=>{
  const dep='export const original: {required:number} = {required:1}; export function create(){return original;}';
  const probes=[
    ['function local(){return create();} export interface I<T extends ReturnType<typeof local> = number|string>{ x?:T; }','number|string'],
    ['class Local { a=original;} export interface I<T extends Local = {a:{optional?:number}}>{x?:T}','{a:{optional?:number}}'],
    ['namespace Local { export const a=original; } export interface I<T extends typeof Local = {a:{optional?:number}}>{x?:T}','{a:{optional?:number}}'],
  ];
  for(const [body,excerpt]of probes){
    const source='import {original, create} from "./dep.js"; '+body;
    const before=importTypeScript(source);
    const ir=before.ir.body.at(-1),p='/body/'+(before.ir.body.length-1)+'/typeParameters/0/default';
    assert.equal(ir.typeParameters[0].default.kind,'opaque');
    assert.equal(ir.typeParameters[0].default.text,excerpt);
    assert.equal(source.slice(before.spans[p].start,before.spans[p].end),excerpt);
    assert.ok(!before.diagnostics.some(d=>d.code===2344));
    const files={'dep.ts':dep,'use.ts':source};
    const m=measureProject(files,{compiler:{packageType:'module'}});
    assert.ok(m.files.every(f=>f.roundTrip==='equal'));
    assert.equal(m.graphRoundTrip.status,'equal');
    assert.equal(m.diagnostics.raw.status,'equal');
    assert.ok(m.diagnostics.original.diagnostics.some(d=>d.code===2344&&d.text===excerpt));
    importTypeScript('type T=[x?:number,y:string];');
    importTypeScript('type T = [');
    assert.deepEqual(importTypeScript(source),before);
    assert.deepEqual(measureProject(files,{compiler:{packageType:'module'}}),m);
  }
});
