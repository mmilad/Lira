// LIRA-174: actual date-fns source is pinned read-only data; execute authored controls only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {convert,roundTrip} from '@mmilad/lira/typescript';
import {importTypeScript,importJSON,serializeIR,emit,operations} from '../../tools/bidirectional/index.mjs';
import {slice,loadRealMap,measureRealClosed,cacheFile} from '../../tools/ts_real_closed_gate.mjs';
import {CHECK_MODE,RUNTIME_MODES,compileAuthored,rawAst,assertRawAstEqual,assertDiagnosticIdentity,assertPhaseDiagnostics,exactNodeAt,assertExactSpan,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
function same(source){
 const r=roundTrip(source);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);
 const a=compileAuthored(source,CHECK_MODE),b=compileAuthored(r.code,CHECK_MODE);assertRawAstEqual(a,b);assertDiagnosticIdentity(a,b);return {r,a,b};
}
function sourceSpan(source,r,p,expected){const span=r.spans[p];assert.ok(span,p);assert.equal(source.slice(span.start,span.end),expected);return span;}
function compilerAt(source,p,r,predicate){const range=r.spans[p];const file=ts.createSourceFile('input.ts',source,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TS),nodes=[];(function visit(n){if(predicate(n)&&n.getStart(file)===range.start&&n.end===range.end)nodes.push(n);ts.forEachChild(n,visit);})(file);assert.equal(nodes.length,1,p);return {file,node:nodes[0]};}

test('asserted constructor target retains exact generic type, argument and true lexical spans with native AST parity',()=>{
 const s='export interface Ctor<T>{new(v:number):T;} export function make<T>(box:any,next:any):T{return new (box.C as Ctor<T>)(next());}';const {r,a,b}=same(s);
 assertPhaseDiagnostics(a,{syntax:[],semantic:[]});assertPhaseDiagnostics(b,{syntax:[],semantic:[]});
 const p='/body/1/body/0/value',n=at(r.before.ir,p);assert.deepEqual(n,{kind:'ts.new',target:{kind:'ts.as',expr:{kind:'member',parts:['box','C']},annotation:{type:{kind:'ts.generic',name:'Ctor',args:['T']}}},args:[{kind:'call',callee:{kind:'ref',name:'next'},args:[]}],parens:true});
 for(const [suffix,spelling,pred]of [['','new (box.C as Ctor<T>)(next())',ts.isNewExpression],['/target','box.C as Ctor<T>',ts.isAsExpression],['/target/expr','box.C',ts.isPropertyAccessExpression],['/target/annotation','Ctor<T>',ts.isTypeReferenceNode],['/args/0','next()',ts.isCallExpression]]){
  const span=sourceSpan(s,r.before,p+suffix,spelling);assertExactSpan(a,exactNodeAt(a,span,pred),span);
  const generated=sourceSpan(r.code,r.after,p+suffix,spelling);assertExactSpan(b,exactNodeAt(b,generated,pred),generated);
 }
 assert.deepEqual(r.before.links.filter(l=>l.at.startsWith(p)),[{at:p+'/target/expr',name:'box',binding:'/body/1/params/0',capture:false},{at:p+'/args/0/callee',name:'next',binding:'/body/1/params/1',capture:false}]);
 assert.ok(!r.before.links.some(l=>l.name==='Ctor'||l.name==='T'||l.name==='C'));assert.ok(operations(r.before.ir).some(op=>op.at===p));
 const out=convert({from:'ts',source:s},{target:['ts','json','lira','py'],sourceMap:true});assert.deepEqual(out.files.map(f=>f.target),['ts','json']);const f=out.files[0];for(const suffix of ['', '/target','/target/expr','/args/0']){const path=p+suffix,m=f.map.find(m=>m.path===path);assert.ok(m,path);assert.deepEqual(m.source,{path,...r.before.spans[path]});const text=s.slice(m.source.start,m.source.end);assert.equal(f.code.slice(m.start,m.end),suffix==='/target'?'('+text+')':text);}
 // The assertion annotation has exact original/reparsed compiler spans above;
 // the existing expression source map does not claim an emitted type mapping.
 assert.ok(!f.map.some(m=>m.path===p+'/target/annotation'));
 for(const target of ['lira','py'])assert.ok(out.issues.some(i=>i.target===target&&i.keyword==='ts.new'&&i.blocking));
});
test('asserted constructor preserves getter and argument order, new.target, spread and abrupt completion in both authored modes',()=>{
 const s='export function make(box:any,next:any){return new (box.C as any)(next());} export function spread(C:any,args:any){return new (C as any)(...args);}';const {r,a}=same(s);assertPhaseDiagnostics(a,{syntax:[],semantic:[]});
 for(const source of [s,r.code])for(const mode of RUNTIME_MODES){const e=executeAuthored(source,mode);let log=[];function C(x){log.push('construct:'+x);assert.equal(new.target,C);this.x=x;}const box={get C(){log.push('getter');return C;}};const instance=e.make(box,()=>{log.push('argument');return 5;});assert.ok(instance instanceof C);assert.equal(instance.x,5);assert.deepEqual(log,['getter','argument','construct:5']);
  log=[];const args={*[Symbol.iterator](){log.push('iterator');yield 9;log.push('done');}};assert.equal(e.spread(C,args).x,9);assert.deepEqual(log,['iterator','done','construct:9']);
  log=[];const failure=Error('getter');assert.throws(()=>e.make({get C(){log.push('getter');throw failure;}},()=>{log.push('argument');return 1;}),ex=>ex===failure);assert.deepEqual(log,['getter']);
  log=[];const argFailure=Error('arg');assert.throws(()=>e.make(box,()=>{log.push('argument');throw argFailure;}),ex=>ex===argFailure);assert.deepEqual(log,['getter','argument']);
  log=[];assert.throws(()=>e.make({get C(){log.push('getter');return 1;}},()=>{log.push('argument');return 1;}),TypeError);assert.deepEqual(log,['getter','argument']);
 }
});
test('invalid asserted constructor diagnostic is native and exact; unsupported target forms remain opaque',()=>{
 const s='export function bad(x:unknown,v:number){return new (x as number)(v);}';const {r,a}=same(s);assert.deepEqual(a.semantic.map(d=>[d.code,d.text]),[[2351,'(x as number)']]);assert.equal(at(r.before.ir,'/body/0/body/0/value').kind,'ts.new');
 for(const expression of ['new (C as any)','new ((C as any))()','new ((C) as any)()','new ((box).C as any)()','new (box?.C as any)()','new (box["C"] as any)()','new (f() as any)()','new (C satisfies any)()','new (C as any)<number>()','new (C as new (v:number)=>any)(1)']){
  const unit=importTypeScript('const x='+expression+';');assert.ok(unit.ir,expression);assert.deepEqual(unit.ir.body[0].init,{kind:'opaque',language:'ts',syntax:'NewExpression',text:expression});assert.ok(!unit.links.some(l=>l.at.startsWith('/body/0/init')),expression);
 }
});
test('asserted constructor exchange v2 roundtrips and rejects forged constructor shape changes',()=>{
 const {r}=same('export function direct(C:any,v:number){return new (C as any)(v);}');const d=JSON.parse(serializeIR(r.before.ir).code);assert.equal(d.version,2);assert.deepEqual(importJSON(JSON.stringify(d)).ir,r.before.ir);assert.equal(importJSON(JSON.stringify({...d,version:1})).ir,null);
 const p='/body/0/body/0/value';for(const mutate of [n=>n.parens=false,n=>n.typeArgs=[{type:'number'}],n=>n.target.kind='ts.satisfies',n=>n.target.expr={kind:'literal',type:'number',value:1},n=>delete n.target.annotation,n=>n.target.expr={kind:'call',callee:{kind:'ref',name:'C'},args:[]}]){const bad=structuredClone(d.ir);mutate(at(bad,p));assert.equal(emit(bad,'ts').code,null,String(mutate));assert.equal(importJSON(JSON.stringify({...d,ir:bad})).ir,null,String(mutate));assert.equal(serializeIR(bad).code,null,String(mutate));}
});
if(process.env.LIRA_REAL_CLOSED_CACHE)test('actual pinned date-fns asserted construction has exact structured span and isolated raw compiler AST parity',()=>{
 const read=p=>fs.readFileSync(cacheFile(process.env.LIRA_REAL_CLOSED_CACHE,p)),files=loadRealMap(read),name='src/constructFrom/index.ts',source=files[name],r=roundTrip(source);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(r.before.ir,r.after.ir);
 const p='/body/2/body/2/then/0/value',node=at(r.before.ir,p);assert.equal(node.kind,'ts.new');assert.equal(node.target.kind,'ts.as');assert.deepEqual(node.target.expr,{kind:'member',parts:['date','constructor']});assert.deepEqual(node.target.annotation.type,{kind:'ts.generic',name:'GenericDateConstructor',args:['ResultDate']});
 const expected=[['',[2041,2108],'new (date.constructor as GenericDateConstructor<ResultDate>)(value)',ts.isNewExpression],['/target',[2046,2100],'date.constructor as GenericDateConstructor<ResultDate>',ts.isAsExpression],['/target/expr',[2046,2062],'date.constructor',ts.isPropertyAccessExpression],['/target/annotation',[2066,2100],'GenericDateConstructor<ResultDate>',ts.isTypeReferenceNode],['/args/0',[2102,2107],'value',ts.isIdentifier]];
 for(const [suffix,range,text,predicate]of expected){const span=sourceSpan(source,r.before,p+suffix,text);assert.deepEqual([span.start,span.end],range);sourceSpan(r.code,r.after,p+suffix,text);const a=compilerAt(source,p+suffix,r.before,predicate),b=compilerAt(r.code,p+suffix,r.after,predicate);assert.deepEqual(rawAst(a.node,a.file),rawAst(b.node,b.file));}
 assert.deepEqual(r.before.links.filter(l=>l.at.startsWith(p)),[{at:p+'/target/expr',name:'date',binding:'/body/2/params/0',capture:false},{at:p+'/args/0',name:'value',binding:'/body/2/params/1',capture:false}]);
 const m=measureRealClosed(read);assert.deepEqual(m.failures,[]);assert.deepEqual(m.nativeClosure,{original:true,reprint:true});assert.deepEqual(m.coverage.files.opaque,[]);assert.deepEqual(m.coverage.topOpaque,[]);assert.deepEqual(m.coverage.categories.expression,{modeled:178,opaque:0});assert.deepEqual(m.coverage.categories.type,{modeled:771,opaque:0});assert.equal(m.files.find(x=>x.file==='src/types.ts').nativeAst,'equal');assert.equal(m.files.find(x=>x.file===name).nativeAst,'changed');assert.equal(m.files.find(x=>x.file===name).roundTrip,'equal');assert.equal(m.graphRoundTrip.status,'equal');for(const n of [m.nativeEvidence.original,m.nativeEvidence.reprint]){assert.equal(n.counts.edges.verified,14);assert.deepEqual(n.counts.bindings,{verified:28,mismatch:0,missing:0,unverified:0});assert.equal(n.counts.diagnostics,0);assert.equal(n.omissions.length,0);}
 // Both external imports retain exact checker/virtual declaration spans;
 // the generated declaration is two code units shorter than the previous
 // opaque expression's writer-added outer parentheses.
 for(const [lane,start,end]of [['original',1605,2152],['reprint',177,743]]){
  const bindings=m.nativeEvidence[lane].bindings.filter(b=>b.name==='constructFrom');assert.equal(bindings.length,2);
  for(const b of bindings){assert.equal(b.relation,'exact');assert.deepEqual(b.matched,{file:name,start,end});assert.deepEqual(b.virtual.declaration,{file:name,path:'/body/2',start,end});}
 }
});
