// LIRA-198 / #113: authored runtime controls only; no upstream code execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import * as native from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {parse as portableParse} from '@mmilad/lira';
import {importTypeScript,importJSON,serializeIR,emit,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
const host=createLira({plugins:[native.typescript]});
const strict={sourceTrivia:'preserve'};
const cases=[
 ['class A{#x=0;set(v:number){this.#x=v;}}','/body/0/members/1/body/0','this.#x','v'],
 ['class A{#x=0;set(a:A,v:number){a.#x=v;}}','/body/0/members/1/body/0','a.#x','v'],
 ['class A{#x:any={};set(k:string,v:number){this.#x[k]=v;}}','/body/0/members/1/body/0','this.#x[k]','v'],
 ['class A{#x:any={};set(v:number){this.#x.y=v;}}','/body/0/members/1/body/0','this.#x.y','v'],
 ['function f(u:any,k:string){(u??={})[k]=1;}','/body/0/body/0','(u??={})[k]','1'],
 ['function f(u:any,k:string){(u??={})[k].x=1;}','/body/0/body/0','(u??={})[k].x','1']
];
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
const file=(r,target)=>{assert.ok(r.ok,JSON.stringify(r.issues));const f=r.files.find(f=>f.target===target);assert.ok(f,target);return f;};
function same(s,opts={}){const r=native.roundTrip(s,undefined,opts);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));if(opts.sourceTrivia)assert.deepEqual(triviaAstShape(compileUnit(s).file),triviaAstShape(compileUnit(r.code).file));return r;}
function assignment(source,text){const sf=compileUnit(source).file,found=[];function visit(n){if(ts.isExpressionStatement(n)&&ts.isBinaryExpression(n.expression)&&n.expression.operatorToken.kind===ts.SyntaxKind.EqualsToken&&n.expression.getText(sf)===text)found.push(n);ts.forEachChild(n,visit);}visit(sf);assert.equal(found.length,1,text);const n=found[0],e=n.expression;return [n,e,e.left,e.right].map(x=>({start:x.getStart(sf),end:x.end}));}
function exercise(code,target,body){const exports={};new Function('exports',ts.transpileModule(code,{compilerOptions:{target,module:ts.ModuleKind.CommonJS}}).outputText)(exports);return body(exports);}

test('six direct root-opaque plain assignments use exact existing native operator, spans and no guessed target reference',()=>{
 for(const [source,path,left,right]of cases)for(const opts of [{},strict]){
  const r=same(source,opts),n=at(r.before.ir,path),text=left+'='+right;
  assert.equal(n.op,'ts.operator_statement');assert.equal(n.text,text);assert.deepEqual(Object.keys(n.value).sort(),['kind','operator','right','target','text']);assert.equal(n.value.kind,'ts.assignment_expression');assert.equal(n.value.operator,'=');assert.equal(n.value.text,text);assert.deepEqual(n.value.target,{kind:'opaque',language:'ts',syntax:left.endsWith(']')?'ElementAccessExpression':'PropertyAccessExpression',text:left});assert.equal(n.value.right.kind,right==='v'?'ref':'literal');assert.deepEqual(r.before.diagnostics,[]);
  const paths=[path,path+'/value',path+'/value/target',path+'/value/right'];for(const [i,p]of paths.entries()){assert.deepEqual(r.before.spans[p],assignment(source,text)[i]);assert.deepEqual(r.after.spans[p],assignment(r.code,text)[i]);}
  assert.ok(!r.before.links.some(l=>l.at.startsWith(path+'/value/target')));const links=r.before.links.filter(l=>l.at.startsWith(path));if(right==='v'){assert.equal(links.length,1);assert.equal(links[0].at,path+'/value/right');assert.equal(links[0].name,'v');assert.equal(at(r.before.ir,links[0].binding).name,'v');}else assert.deepEqual(links,[]);
  const facts=operations(r.before.ir).filter(o=>o.at.startsWith(path));assert.deepEqual(facts.map(o=>o.action),right==='v'?['opaque','read','write']:['opaque','write']);assert.equal(facts[0].at,path+'/value/target');assert.equal(facts.at(-1).name,left);assert.equal(facts.at(-1).at,path+'/value');
 }
});

test('native default and registered JSON-only replay, checked compilation and exact source/generated ranges',()=>{
 const s='// 🚀 header\r\nexport class A{#x=0;set(a:A,v:number){a.#x=v;}}',path='/body/0/members/1/body/0',paths=[path,path+'/value',path+'/value/target',path+'/value/right'];
 for(const a of [native,host])for(const options of [{},strict]){
  const input={from:'ts',source:s,...options},jsonOnly=a.convert(input,{target:'json'}),text=file(jsonOnly,'json').code,doc=JSON.parse(text),src=assignment(s,'a.#x=v');assert.equal(doc.version,options.sourceTrivia?3:2);assert.deepEqual(importJSON(text).ir,doc.ir);assert.deepEqual(JSON.parse(serializeIR(doc.ir).code),doc);
  const out=a.convert(input,{target:['ts','json','facts'],sourceMap:true}),gen=file(out,'ts'),dst=assignment(gen.code,'a.#x=v');assert.deepEqual(out.ir,doc.ir);for(const[i,p]of paths.entries())assert.deepEqual(out.spans[p],src[i]);
  // The longstanding default native operator writer provides the statement
  // extent; the strict checked native route provides every exact child span.
  for(const [i,p]of paths.entries()){const m=gen.map.find(x=>x.path===p);if(i===0||options.sourceTrivia)assert.deepEqual(m,{path:p,...dst[i],source:{path:p,...src[i]}});else assert.equal(m,undefined);}
  const replay=a.convert({from:'json',source:text},{target:'ts',sourceMap:true}),f=file(replay,'ts');assert.deepEqual(replay.ir,doc.ir);assert.equal(f.code,gen.code);assert.notEqual(replay.source,s);if(options.sourceTrivia)assert.ok(f.map.every(m=>!m.source));else {assert.equal(replay.source,f.code);assert.deepEqual(f.map.find(m=>m.path===path).source,{path,...dst[0]});}
  if(a.compile){const compiled=a.compile(doc.ir,{target:'ts',sourceMap:true});assert.equal(file(compiled,'ts').code,gen.code);assert.ok(a.validate(doc.ir).ok);}
  const facts=JSON.parse(file(out,'facts').code);assert.equal(facts.links.filter(l=>l.at.startsWith(path)).length,1);assert.ok(!facts.links.some(l=>l.at.startsWith(path+'/value/target')));
  const blocked=a.convert(input,{target:['ts','py','lira']});assert.equal(blocked.ok,false);assert.deepEqual(blocked.files.map(f=>f.target),['ts']);assert.ok(blocked.issues.some(i=>i.target==='py'&&i.blocking));assert.ok(blocked.issues.some(i=>i.target==='lira'&&i.blocking));
 }
});

test('authored private brand and receiver/RHS order once, including exceptions, in ES2015 and ES2022',()=>{
 const source='export class A{#x=0;constructor(v:number){this.#x=v;} set(get:()=>A,r:()=>number){get().#x=r();} get(){return this.#x;}}';const r=same(source);assert.deepEqual(r.before.diagnostics,[]);const m=r.before.ir.body[0].members[2].body[0];assert.equal(m.op,'ts.operator_statement');assert.equal(m.value.target.kind,'opaque');assert.equal(m.value.target.text,'get().#x');
 for(const target of [ts.ScriptTarget.ES2015,ts.ScriptTarget.ES2022]){
  const run=({A})=>{const a=new A(2),log=[];const get=()=>{log.push('receiver');return a;};a.set(get,()=>{log.push('rhs');return 5;});assert.equal(a.get(),5);assert.throws(()=>a.set(()=>{log.push('receiver:bad');return {};},()=>{log.push('rhs:bad');return 8;}),TypeError);const e=new Error('authored');assert.throws(()=>a.set(()=>{log.push('receiver:throw');throw e;},()=>{log.push('never');return 0;}),x=>x===e);assert.throws(()=>a.set(get,()=>{log.push('rhs:throw');throw e;}),x=>x===e);assert.equal(a.get(),5);return log;};
  const expected=['receiver','rhs','receiver:bad','rhs:bad','receiver:throw','receiver','rhs:throw'];assert.deepEqual(exercise(source,target,run),expected);assert.deepEqual(exercise(r.code,target,run),expected);
 }
});

test('authored computed opaque targets preserve key/RHS/setter and proxy evaluation order, not an accidental getter',()=>{
 const s='export function f(u:any,k:()=>string,r:()=>number){(u??={})[k()]=r();return u;} export function g(u:any,k:()=>string,r:()=>number){(u??={})[k()].x=r();return u;}';const r=same(s);assert.deepEqual(r.before.diagnostics,[]);
 for(const target of [ts.ScriptTarget.ES2015,ts.ScriptTarget.ES2022]){
  const run=({f,g})=>{const log=[],e=new Error('authored');let value=0;const setter={get x(){log.push('UNEXPECTED getter');return value;},set x(v){log.push('set:'+v);value=v;}};const proxy=new Proxy(setter,{set(o,k,v){log.push('proxy:'+String(k));return Reflect.set(o,k,v);},get(o,k){log.push('UNEXPECTED proxy get');return Reflect.get(o,k);}});const k=()=>{log.push('key');return 'x';},rhs=()=>{log.push('rhs');return 8;};assert.equal(f(proxy,k,rhs),proxy);assert.equal(value,8);const empty=f(null,k,rhs);assert.equal(empty.x,8);assert.throws(()=>f(proxy,()=>{log.push('key:throw');throw e;},rhs),v=>v===e);assert.throws(()=>f(proxy,k,()=>{log.push('rhs:throw');throw e;}),v=>v===e);const parent={get item(){log.push('receiver:get');return proxy;}};assert.equal(g(parent,()=>{log.push('nested:key');return 'item';},rhs),parent);assert.equal(value,8);return log;};
  const expected=['key','rhs','proxy:x','set:8','key','rhs','key:throw','key','rhs:throw','nested:key','receiver:get','rhs','proxy:x','set:8'];assert.deepEqual(exercise(s,target,run),expected);assert.deepEqual(exercise(r.code,target,run),expected);
 }
});

test('legacy shared targets and other assignment contexts keep their established models and diagnostic refusals',()=>{
 for(const [s,k]of [['function f(o:{x:number},v:number){o.x=v;}','member'],['function f(o:any,k:()=>string,v:()=>number){o[k()]=v();}','index'],['function f(get:()=>any,k:()=>string,r:()=>number){get()[k()]=r();}','ts.chain'],['function f(o:any,u:any){o[(u??={}).x]=1;}','index'],['function f(a:any,b:any){(a as any).x=b;}','ts.chain']]){const r=same(s),n=r.before.ir.body[0].body[0];assert.equal(n.op,'set');assert.equal(n.target.kind,k);if(s.includes('(u??={}).x'))assert.equal(n.target.index.kind,'opaque');}
 assert.equal(same('function f(v:number){v=1;}').before.ir.body[0].body[0].op,'assign');
 const compound=same('class A{#x=0;set(v:number){this.#x+=v;}}').before.ir.body[0].members[1].body[0];assert.equal(compound.op,'opaque');assert.equal(compound.syntax,'ExpressionStatement');
 const update=same('class A{#x=0;set(){this.#x++;}}').before.ir.body[0].members[1].body[0];assert.equal(update.value.kind,'ts.update_expression');
 const nested='class A{#x=0;set(a:A,v:number){return a.#x=v;}}';assert.equal(same(nested).before.ir.body[0].members[1].body[0].value.kind,'ts.assignment_expression');assert.match(native.roundTrip(nested,undefined,strict).errors[0].message,/original native AST/);
 const ctor=same('class A{#x=0;constructor(public v:number){this.#x=v;}}').before.ir.body[0].members[1];assert.equal(ctor.op,'opaque');assert.equal(ctor.syntax,'Constructor');
 const loop=same('class A{#x=0;set(v:number){for(this.#x=v;false;this.#x=v){}}}').before.ir.body[0].members[1].body[0];assert.equal(loop.op,'opaque');assert.equal(loop.syntax,'ForStatement');
 assert.equal(same('function f(a:any,b:any){({x:a.x}=b);}').before.ir.body[0].body[0].op,'opaque');
 for(const [s,code]of [['class A{set(v:number){this.#x=v;}}',2339],['function f(o:any,v:number){o?.x=v;}',2779]]){const r=same(s,strict);assert.deepEqual(r.before.diagnostics.map(d=>d.code),[code]);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));}
 const comment='class A{#x=0;set(v:number){this.#x /*a*/ = v;}}';assert.match(same(comment).code,/\/\*a\*\//);const q=native.roundTrip(comment,undefined,strict);assert.equal(q.ok,false);assert.match(q.errors[0].message,/internal comment/);
});

test('old parenthesized native documents remain accepted and invalid bare shared set and edited operator JSON refuse',()=>{
 const s=cases[0][0],r=same(s),doc=JSON.parse(serializeIR(r.before.ir).code),path=cases[0][1],get=d=>at(d.ir,path);
 for(const source of ['class A{#x=0;set(v:number){(this.#x=v);}}','class A{#x=0;set(v:number){(this.#x)=v;}}','function f(u:any,k:string){((u??={})[k]=1);}'])for(const opt of [{},strict]){const q=same(source,opt),d=JSON.parse(serializeIR(q.before.ir).code);assert.deepEqual(importJSON(JSON.stringify(d)).ir,d.ir);}
 const old=structuredClone(doc),n=get(old),i=at(old.ir,'/body/0/members/1/body');i[0]={op:'set',target:n.value.target,value:n.value.right};assert.equal(importJSON(JSON.stringify(old)).ir,null);assert.equal(serializeIR(old.ir).code,null);
 for(const mutate of [d=>get(d).text='this.#x=1',d=>get(d).value.text='this.#x=1',d=>get(d).value.operator='+=',d=>get(d).value.target.text='this.#y',d=>get(d).value.right.name='x',d=>get(d).value.target.kind='ref',d=>get(d).value.extra=true,d=>get(d).text='this.#x=v;return 0']){const d=structuredClone(doc);mutate(d);assert.equal(importJSON(JSON.stringify(d)).ir,null);assert.equal(emit(d.ir,'ts').code,null);}
 assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);assert.equal(portableParse({from:'json',source:JSON.stringify(doc)}).ok,false);
});
