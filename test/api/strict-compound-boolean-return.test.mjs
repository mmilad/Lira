// LIRA-238: the two bounded final direct compound boolean returns.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {convert,compile,roundTrip,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {emit,importJSON,serializeIR,importTypeScript,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {strictCompoundBooleanReturnReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
import {gitBlobSha,sha256} from '../../tools/ts_project_gate.mjs';
const strict={sourceTrivia:'preserve'},profile='direct-compound-boolean-return-v1',registered=createLira({plugins:[typescript]});
const source=`import {DRAFTABLE} from "./mock";
export function isDraftable(x:any):boolean {
 if(!x)return false
 return (isPlainObject(x) || Array.isArray(x) || !!x[DRAFTABLE] || !!x.constructor?.[DRAFTABLE] || isMap(x) || isSet(x))
}
const objectCtorString=Object.prototype.constructor.toString();
export function isPlainObject(x:any):boolean {
 if(!x||typeof x!=="object")return false
 const proto=Object.getPrototypeOf(x);
 if(proto===null){return true;}
 const Ctor=proto.constructor;
 if(Ctor===Object)return true
 return (typeof Ctor == "function" && Function.toString.call(Ctor) === objectCtorString)
}
type M=Map<unknown,unknown>;
type S=Set<unknown>;
function isMap(q:any):q is M{return q instanceof Map;}
function isSet(q:any):q is S{return q instanceof Set;}`;
const raw=s=>triviaAstShape(compileUnit(s).file),span=(n,f)=>({start:n.getStart(f),end:n.end}),names=['isDraftable','isPlainObject'];
const edit=(s,items)=>{for(const [a,b,x]of items.sort((x,y)=>y[0]-x[0]))s=s.slice(0,a)+x+s.slice(b);return s;};
const roots=s=>{const f=compileUnit(s).file;return{f,ns:names.map(name=>f.statements.find(n=>n.name?.text===name))}};
const marks=ir=>names.map(name=>ir?.body.find(n=>n.name===name)?.body?.at(-1)?.compoundBooleanReturn===true);
function keep(s,flags=[true,true]){
 const r=roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(s),raw(r.code));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(operations(r.before.ir),operations(r.after.ir));assert.deepEqual(marks(r.before.ir),flags);assert.equal(r.before.ir.module.tsTrivia.compoundBooleanReturnSyntax,flags.some(Boolean)?profile:undefined);
 const z=convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true});assert.ok(z.ok,JSON.stringify(z.issues));assert.deepEqual(z,registered.convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true}));const [out,json]=z.files,doc=JSON.parse(json.code);assert.equal(doc.version,3);assert.deepEqual(importJSON(json.code).ir,r.before.ir);
 const a=roots(s),b=roots(out.code);function pair(k,x,y){const m=out.map.find(m=>m.path===k);assert.deepEqual(r.before.spans[k],span(x,a.f),k);assert.deepEqual(r.after.spans[k],span(y,b.f),k);assert.deepEqual(m.source,{path:k,...span(x,a.f)});assert.deepEqual([m.start,m.end],[y.getStart(b.f),y.end]);}
 function tokens(x,y,m,q){if(m.operator){const t=ts.isBinaryExpression(x)?x.operatorToken:x.getFirstToken(a.f),u=ts.isBinaryExpression(y)?y.operatorToken:y.getFirstToken(b.f);pair(q+'/operator',t,u);assert.equal(m.operator,t.getText(a.f));}if(ts.isBinaryExpression(x)){tokens(x.left,y.left,m.left,q+'/left');tokens(x.right,y.right,m.right,q+'/right');}else if(ts.isPrefixUnaryExpression(x)||ts.isTypeOfExpression(x))tokens(x.operand??x.expression,y.operand??y.expression,m.expr,q+'/expr');}
 for(let i=0;i<2;i++)if(flags[i]){const n=r.before.ir.body.findIndex(n=>n.name===names[i]),m=r.before.ir.body[n].body.at(-1),q='/body/'+n+'/body/'+(r.before.ir.body[n].body.length-1),x=a.ns[i].body.statements.at(-1),y=b.ns[i].body.statements.at(-1);pair(q,x,y);pair(q+'/groupOpen',x.expression.getFirstToken(a.f),y.expression.getFirstToken(b.f));pair(q+'/groupClose',x.expression.getLastToken(a.f),y.expression.getLastToken(b.f));pair(q+'/value',x.expression.expression,y.expression.expression);assert.equal(m.text,x.expression.getText(a.f));tokens(x.expression.expression,y.expression.expression,m.value,q+'/value');}
 const c=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(c.ok,JSON.stringify(c.issues));assert.deepEqual(raw(c.files[0].code),raw(s));assert.ok(c.files[0].map.every(m=>!m.source));return r;
}
function canonical(s){const old=importTypeScript(s,undefined,{...strict,[strictCompoundBooleanReturnReadMode]:false});assert.ok(old.ir,JSON.stringify(old.errors));const z=emit(old.ir,'ts');assert.ok(z.code,JSON.stringify(z.errors));const a=roots(s),b=roots(z.code);return a.ns.map((n,i)=>{const x=n.body.statements.at(-1).expression,y=b.ns[i].body.statements.at(-1).expression;return[x.getStart(a.f),x.end,y.getText(b.f)];});}
test('exact independently marked compound return groups with actual token and child source maps',()=>{
 keep(source);for(const gap of ['\r\n\t','\r','\u2028','\u2029'])keep(source.replaceAll('\n',gap));
 const e=canonical(source);keep(edit(source,[e[0]]),[false,true]);keep(edit(source,[e[1]]),[true,false]);keep(edit(source,[...e]),[false,false]);
 for(const [a,b]of [['if(!x)return false','if(!x){return false;}'],['if(!x||typeof x!=="object")return false','if(!x||typeof x!=="object"){return false;}'],['if(Ctor===Object)return true','if(Ctor===Object){return true;}']])keep(source.replace(a,b));
 assert.equal(importTypeScript(source).ir.module.tsTrivia,undefined);
});
test('authored runtime lazy condition order, optional constructor index and throw identity',()=>{
 const r=keep(source);function run(s){const DRAFTABLE=Symbol('draft'),exports={},log=[],err={};new Function('exports','require',ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,()=>({DRAFTABLE}));const proto={constructor:class Custom{}},obj=Object.create(proto);Object.defineProperty(obj,DRAFTABLE,{get(){log.push('draft');return false;}});Object.defineProperty(obj,'constructor',{get(){log.push('ctor');return {[DRAFTABLE]:true};}});const proxy=new Proxy(Object.create(proto),{get(t,k){log.push(k===DRAFTABLE?'symbol':'other');if(k===DRAFTABLE)throw err;return Reflect.get(t,k);}});const vals=[exports.isDraftable(null),exports.isDraftable({}),exports.isDraftable([]),exports.isDraftable(obj),exports.isDraftable(new Map()),exports.isDraftable(new Set()),exports.isPlainObject(Object.create(null))];assert.throws(()=>exports.isDraftable(proxy),e=>e===err);return[vals,log];}assert.deepEqual(run(source),[[false,true,true,true,true,true,true],['draft','ctor','symbol']]);assert.deepEqual(run(r.code),run(source));
});
test('unproved return grouping, selected library and helper/import identities do not gain new site',()=>{
 const a=['return (isPlainObject(x)','return ((isPlainObject(x)'],sources=[
 [source.replace(a[0],a[1]).replace('isSet(x))','isSet(x)))'),[false,true]],
 [source.replace('isPlainObject(x) ||','isPlainObject((x)) ||'),[false,true]],
 [source.replace('isPlainObject(x) ||','isPlainObject(x,) ||'),[false,true]],
 [source.replace('Array.isArray(x)','Array.isArray((x))'),[false,true]],
 [source.replace('!!x[DRAFTABLE]','!x[DRAFTABLE]'),[false,true]],
 [source.replace('x.constructor?.[DRAFTABLE]','x.constructor[DRAFTABLE]'),[false,true]],
 [source.replace('isMap(x) || isSet(x)','isSet(x) || isMap(x)'),[false,true]],
 [source.replace('import {DRAFTABLE}','import type {DRAFTABLE}'),[false,true]],
 [source.replace('import {DRAFTABLE}','import Q,{DRAFTABLE}'),[false,true]],
 [source.replace('import {DRAFTABLE}','import {"bad-name" as Other,DRAFTABLE}'),[false,true]],
 [source.replace('isMap(q:any)','isMap(q?:any)'),[false,true]],
 [source.replace(':q is M{','{'),[false,true]],
 [source.replace(':q is S{','{'),[false,true]],
 [source.replace('return (typeof Ctor == "function" && Function.toString.call(Ctor) === objectCtorString)','return'),[true,false]],
 [source.replace('typeof Ctor ==','typeof Ctor ==='),[true,false]],
 [source.replace('Function.toString.call(Ctor)','Function.toString.call((Ctor))'),[true,false]],
 [source.replace('Object.prototype.constructor.toString()','Object.prototype.toString()'),[true,false]],
 [source.replace('return (typeof Ctor','return ((typeof Ctor').replace('=== objectCtorString)','=== objectCtorString))'),[true,false]],
 [source.replace('return (typeof Ctor','return /* text */ (typeof Ctor'),[false,false]],
 [source+'\ndeclare global{interface ArrayConstructor{extra:number}}',[false,true]],
 [source+'\ndeclare global{interface Array<T>{extra:number}}',[false,true]],
 [source+'\ninterface Array<T>{extra:number}',[false,true]],
 [source+'\ntype ArrayConstructor={};',[false,true]],
 [source+'\ndeclare global{interface FunctionConstructor{extra:number}}',[true,false]],
 [source+'\ndeclare global{interface Function{extra:number}}',[true,false]],
 [source+'\ninterface Function{extra:number}',[true,false]],
 [source+'\ntype FunctionConstructor={};',[true,false]],
 [source+'\ndeclare global{interface ObjectConstructor{extra:number}}',[true,false]],
 [source+'\ninterface Object{extra:number}',[true,false]]
 ];
 for(const [s,expected]of sources){const p=importTypeScript(s,undefined,strict);assert.deepEqual(marks(p.ir),expected,s);for(const target of ['json',['ts','json']]){const a=convert({from:'ts',source:s,...strict},{target,sourceMap:true}),b=registered.convert({from:'ts',source:s,...strict},{target,sourceMap:true});assert.deepEqual(a,b);const j=a.files.find(f=>f.target==='json');if(j)assert.ok(importJSON(j.code).ir,s);}}
});
test('checked profile, exact group text and token leaves cannot be forged',()=>{
 const r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code),a=ir=>ir.body.find(n=>n.name==='isDraftable').body.at(-1),b=ir=>ir.body.find(n=>n.name==='isPlainObject').body.at(-1),bad=ir=>{assert.equal(emit(ir,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);assert.equal(serializeIR(ir).code,null);};
 for(const tamper of [ir=>delete ir.module.tsTrivia.compoundBooleanReturnSyntax,ir=>ir.module.tsTrivia.compoundBooleanReturnSyntax='bad',ir=>a(ir).compoundBooleanReturn=false,ir=>a(ir).groupOpen='[',ir=>a(ir).groupClose=']',ir=>a(ir).text='('+a(ir).text+')',ir=>a(ir).value.operator='&&',ir=>b(ir).value.right.operator='==',ir=>b(ir).value.left.left.operator='void',ir=>b(ir).value.right.right.name='other',ir=>delete a(ir).compoundBooleanReturn,ir=>delete b(ir).text]){const ir=structuredClone(doc.ir);tamper(ir);bad(ir);}
 const old=keep(edit(source,canonical(source)),[false,false]).before.ir;old.module.tsTrivia.compoundBooleanReturnSyntax=profile;bad(old);
});
if(process.env.LIRA_FROZEN_CACHE)test('actual unmodified Immer full original and strongest authentic compound return shell strict parity',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url))),slice=manifest.slices.find(s=>s.id==='immer-common'),e=slice.files.find(f=>f.path.endsWith('/common.ts')),bytes=fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,slice.id,slice.commit,e.path));assert.equal(bytes.length,e.bytes);assert.equal(gitBlobSha(bytes),e.gitBlob);assert.equal(sha256(bytes),e.sha256);
 const full=bytes.toString('utf8'),header=full.slice(0,full.indexOf('\n/** Returns true if the given value is an Immer draft')),strong=header+'\n'+full.slice(363,1165)+full.slice(3178,3382);
 for(const [s,roots,links]of [[strong,7,33],[full,23,183]]){const r=keep(s);assert.equal(r.before.ir.body.length,roots);assert.equal(r.before.links.length,links);assert.equal(r.before.diagnostics.length,1);}
 const e2=canonical(strong);keep(edit(strong,[e2[0]]),[false,true]);keep(edit(strong,[e2[1]]),[true,false]);keep(edit(strong,[...e2]),[false,false]);
 const r=keep(full);for(const [q,a,b]of [['/body/3/body/1/groupOpen',527,528],['/body/3/body/1/groupClose',677,678],['/body/3/body/1/value',531,675],['/body/5/body/5/groupOpen',1076,1077],['/body/5/body/5/groupClose',1162,1163],['/body/5/body/5/value',1080,1160],['/body/5/body/5/value/left/operator',1092,1094],['/body/5/body/5/value/right/operator',1140,1143]])assert.deepEqual(r.before.spans[q],{start:a,end:b});
});
