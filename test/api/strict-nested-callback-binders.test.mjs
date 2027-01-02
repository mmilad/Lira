// One shared native TYPE-05 / TYPE-01 assertion, not a new runtime type
// language. Historical callable and immutable receipt fixtures stay untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mts';
import {strictNestedCallbackBinderReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {ts} from '../../tools/bidirectional/platform.mts';

const strict={sourceTrivia:'preserve'},old={...strict,[strictNestedCallbackBinderReadMode]:false},profile='nested-ordinary-callback-binders-v1',registered=createLira({plugins:[typescript]});
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const fn=(params,returns)=>({kind:'ts.function',params:params.map(([name,type])=>({name,type})),returns});
const group=type=>({kind:'ts.paren',type});
const nested=fn([['f',fn([['n','number']],'number')]],'void');
const mixed='export function run(consumer:(cb:(n:number)=>number,n:number)=>number,cb:(n:number)=>number,n:number){return consumer(cb,n);}';
function verify(source,expected,rootIndex=0,memberIndex=null){
  const r=roundTrip(source,undefined,strict),before=r.before;
  assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(source),raw(r.code));assert.deepEqual(before.ir,r.after.ir);assert.deepEqual(before.links,r.after.links);assert.deepEqual(fingerprint(before.diagnostics),fingerprint(r.after.diagnostics));
  const owner=memberIndex===null?before.ir.body[rootIndex]:before.ir.body[rootIndex].members[memberIndex],p='/body/'+rootIndex+(memberIndex===null?'':'/members/'+memberIndex)+'/params/0',q=p+'/type';
  assert.equal(before.ir.module.tsTrivia.nestedCallbackBinderSyntax,profile);assert.deepEqual(owner.params[0].type,expected);
  // Only the independently selected nested type and its new profile change;
  // earlier simple sibling binder shape and unrelated old paths remain.
  const prior=importTypeScript(source,undefined,old),copy=structuredClone(before.ir);
  delete copy.module.tsTrivia.nestedCallbackBinderSyntax;
  const oldOwner=memberIndex===null?prior.ir.body[rootIndex]:prior.ir.body[rootIndex].members[memberIndex];
  const newOwner=memberIndex===null?copy.body[rootIndex]:copy.body[rootIndex].members[memberIndex];
  newOwner.params[0].type=oldOwner.params[0].type;assert.deepEqual(copy,prior.ir);
  assert.deepEqual(before.links,prior.links);
  const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});
  assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
  const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
  function nodes(unit){
    const f=unit.file,checker=unit.checker,root=f.statements[rootIndex],owner=memberIndex===null?root:root.members[memberIndex],outer=owner.parameters[0],mapped={[p]:outer,[p+'/name']:outer.name};
    const declared=[],typeNames=[];
    function pair(n,m,path){
      mapped[path]=n;
      if(ts.isParenthesizedTypeNode(n)){assert.equal(m.kind,'ts.paren');assert.equal(n.type.parent,n);pair(n.type,m.type,path+'/type');return;}
      if(ts.isFunctionTypeNode(n)){
        assert.equal(m.kind,'ts.function');assert.equal(n.parameters.length,m.params.length);assert.equal(checker.getSignatureFromDeclaration(n).declaration,n);
        n.parameters.forEach((v,i)=>{
          const at=path+'/params/'+i,symbol=checker.getSymbolAtLocation(v.name);assert.equal(symbol.declarations.length,1);assert.equal(symbol.declarations[0],v);assert.equal(v.parent,n);assert.equal(v.name.text,m.params[i].name);declared.push(symbol);
          mapped[at]=v;mapped[at+'/name']=v.name;pair(v.type,m.params[i].type,at+'/type');
        });
        pair(n.type,m.returns,path+'/returns');return;
      }
      assert.equal(typeof m,'string');assert.equal(n.getText(f),m);
      if(ts.isTypeReferenceNode(n)){const symbol=checker.getSymbolAtLocation(n.typeName);assert.equal(symbol.declarations.length,1);typeNames.push(symbol.declarations[0]);}
    }
    pair(outer.type,expected,q);assert.equal(new Set(declared).size,declared.length);
    // In mixed source the type-only cb/n names are not runtime formals;
    // check the actual compiler-selected runtime references independently.
    if(source===mixed){
      const params=owner.parameters,call=owner.body.statements[0].expression;
      assert.equal(checker.getSymbolAtLocation(call.expression).valueDeclaration,params[0]);
      assert.equal(checker.getSymbolAtLocation(call.arguments[0]).valueDeclaration,params[1]);
      assert.equal(checker.getSymbolAtLocation(call.arguments[1]).valueDeclaration,params[2]);
      assert.ok(params.every(x=>!declared.includes(checker.getSymbolAtLocation(x.name))));
      assert.equal(checker.getResolvedSignature(call).declaration,outer.type);
      assert.equal(checker.typeToString(checker.getReturnTypeOfSignature(checker.getResolvedSignature(call))),'number');
    }
    if(source.startsWith('type Alias='))assert.ok(typeNames.every(x=>x===f.statements[0]));
    if(memberIndex!==null)assert.ok(typeNames.every(x=>x===root.typeParameters[0]));
    return mapped;
  }
  const a=compileUnit(source),g=compileUnit(r.code),original=nodes(a),emitted=nodes(g),map=out.files[0].map;
  for(const [path,n] of Object.entries(original)){
    const o=span(n,a.file),e=span(emitted[path],g.file),m=map.find(x=>x.path===path);assert.deepEqual(before.spans[path],o,path);assert.deepEqual(r.after.spans[path],e,path);assert.deepEqual(m.source,{path,...o},path);assert.deepEqual({start:m.start,end:m.end},e,path);
  }
  for(const m of map){assert.deepEqual(m.source,{path:m.path,...before.spans[m.path]});assert.deepEqual({start:m.start,end:m.end},r.after.spans[m.path]);}
  return r;
}
function declaration(source){
  const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,strict:true,noResolve:true,skipLibCheck:true,types:[],lib:['lib.es2022.d.ts'],declaration:true,emitDeclarationOnly:true};
  const files={...librarySources(),'input.ts':source},out={};
  const host={getSourceFile:n=>files[n]!==undefined?ts.createSourceFile(n,files[n],options.target,true):undefined,getDefaultLibFileName:()=> 'lib.es2022.d.ts',getCurrentDirectory:()=>'',getCanonicalFileName:n=>n,useCaseSensitiveFileNames:()=>true,getNewLine:()=> '\n',fileExists:n=>Object.hasOwn(files,n),readFile:n=>files[n],writeFile:(n,s)=>{out[n]=s;}};
  const program=ts.createProgram(['input.ts'],options,host);assert.deepEqual(ts.getPreEmitDiagnostics(program),[]);const r=program.emit();assert.equal(r.emitSkipped,false);assert.deepEqual(r.diagnostics,[]);return out['input.d.ts'];
}
test('recursive ordinary callback type annotations preserve actual binder names, authored groups and runtime separation',()=>{
  const forms=[
    ['export function f(save:(f:()=>number)=>void):void{}',fn([['f',fn([],'number')]],'void')],
    ['export function f(save:(f:(n:number)=>number)=>void):void{}',nested],
    ['export function f(save:()=> (n:number)=>number):void{}',fn([],fn([['n','number']],'number'))],
    ['export function f(save:()=>((n:number)=>number)):void{}',fn([],group(fn([['n','number']],'number')))],
    ['export function f(save:( (f:(n:number)=>number)=>void )):void{}',group(nested)],
    ['export function f(cb:(f:()=>()=>number)=>void):void{}',fn([['f',fn([],fn([],'number'))]],'void')],
    ['type Alias=number;export function f(save:(f:(n:Alias)=>Alias)=>void):void{}',fn([['f',fn([['n','Alias']],'Alias')]],'void'),1],
    ['export class C<T>{m(save:(f:(n:T)=>T)=>void):void{}}',fn([['f',fn([['n','T']],'T')]],'void'),0,0],
  ];
  for(const [s,t,i,j] of forms){const r=verify(s,t,i,j);assert.deepEqual(r.before.diagnostics,[]);assert.deepEqual(r.before.links,[]);assert.ok(operations(r.before.ir).every(x=>!['read','write','call','lambda'].includes(x.action)));}
  const r=verify(mixed,fn([['cb',fn([['n','number']],'number')],['n','number']],'number'));
  assert.equal(r.before.ir.module.tsTrivia.typeSyntax,'function-binders-v1');assert.deepEqual(r.before.diagnostics,[]);
  const p='/body/0',v=p+'/body/0/value';
  assert.deepEqual(r.before.links,[['consumer',v+'/callee',0],['cb',v+'/args/0',1],['n',v+'/args/1',2]].map(([name,at,i])=>({name,at,binding:p+'/params/'+i,capture:false})));
  assert.deepEqual(operations(r.before.ir),[
    ['function','run',p,''],['read','consumer',v+'/callee',p],['read','cb',v+'/args/0',p],['forward','cb',v+'/args/0',p],['read','n',v+'/args/1',p],['forward','n',v+'/args/1',p],['call','consumer',v,p],['return','consumer(cb, n)',p+'/body/0',p],
  ].map(([action,name,at,scope])=>({action,name,at,scope})));
  assert.equal(declaration(mixed),declaration(r.code));assert.match(declaration(mixed),/\) => number, n: number\) => number, cb: \(n: number\) => number, n: number\): number;/);
  for(const s of [mixed,r.code]){
    const exports={};new Function('exports',ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);
    const trace=[],sentinel={},consumer=(cb,n)=>{trace.push('consumer:'+n);return cb(n)+cb(n+1);};
    assert.equal(exports.run(consumer,n=>{trace.push('cb:'+n);return n*2;},3),14);assert.deepEqual(trace,['consumer:3','cb:3','cb:4']);
    trace.length=0;assert.throws(()=>exports.run(consumer,n=>{trace.push('throw:'+n);throw sentinel;},5),e=>e===sentinel);assert.deepEqual(trace,['consumer:5','throw:5']);
  }
  // An unrelated genuine diagnostic remains, but cannot create type-only
  // runtime references/operations. This source is never executed.
  const diagnostic=verify('export function f(save:(f:(n:number)=>number)=>void):void{} type Z=Missing;',nested);
  assert.deepEqual(fingerprint(diagnostic.before.diagnostics),[JSON.stringify([2304,"Cannot find name 'Missing'.","Missing"])]);assert.deepEqual(diagnostic.before.links,[]);
  // Actual selected unique class T may shadow a distinct diagnosed pair
  // of outer aliases; it must not be rejected by an unrelated name check.
  const shadow=verify('type T=number;type T=string;export class C<T>{m(save:(f:(n:T)=>T)=>void):void{}}',fn([['f',fn([['n','T']],'T')]],'void'),2,0);
  assert.deepEqual(shadow.before.diagnostics.map(d=>d.code),[2300,2300]);
  const unrelatedMember=verify('export class C<T>{m(save:(f:(n:T)=>T)=>void):void{} bad(){missing();}}',fn([['f',fn([['n','T']],'T')]],'void'),0,0);
  assert.deepEqual(fingerprint(unrelatedMember.before.diagnostics),[JSON.stringify([2304,"Cannot find name 'missing'.","missing"])]);

  const negative=[
    'export function f(save:(f:(n?:number)=>number)=>void):void{}','export function f(save:(f:<T>(n:T)=>T)=>void):void{}',
    'export function f(save:(f:(...n:number[])=>number)=>void):void{}','export function f(save:(f:(this:any,n:number)=>number)=>void):void{}',
    'export function f(save:(f:(n:number)=>n is number)=>void):void{}','export function f(save:(f:(n:number)=>number)=>void = x):void{}',
    'type T=number;type T=string;export function f(save:(f:(n:T)=>T)=>void):void{}','type T=Missing;export function f(save:(f:(n:T)=>T)=>void):void{}',
    'type T=U;type U=Missing;export function f(save:(f:(n:T)=>T)=>void):void{}','type T=number;export function f(save:(f:(n:T)=>T)=>void):void{}type T=string;',
    'import type {T} from "./absent";export function f(save:(f:(n:T)=>T)=>void):void{}',
    'export function f(save:(f:(n:number)=>number)=>void):void; function f(save:any):void{}',
    'export class C{m(save:(f:(n:number)=>number)=>void):void; m(save:any):void{}}',
    'export class C<T>{run(cb:(f:(x:T)=>T)=>void):void{} } interface C<T>{a:number;}',
    'interface C<T>{a:number;} export class C<T>{run(cb:(f:(x:T)=>T)=>void):void{} }',
    'export class C{run(cb:(f:(x:number)=>number)=>void):void{} } interface C{a:number;}',
    'class C<T>{run(cb:(f:(x:T)=>T)=>void):void{} } interface C<T>{a:number;}',
    'export class C extends Missing {run(cb:(f:(x:number)=>number)=>void):void{}}',
    'class C<T extends Missing>{run(cb:(f:(x:number)=>number)=>void):void{}}',
    'export class C{run(cb:(f:(x:number)=>number)=>void):void{}} export namespace C{export const x=1;}',

    'export function f(){function g(cb:(f:(n:number)=>number)=>void){}}',
    'export function f(save:(f:(n:number /*comment*/)=>number)=>void):void{}',
    'export const f=(save:(f:(n:number)=>number)=>void)=>0;',
    'export class C{constructor(public save:(f:(n:number)=>number)=>void){}}',
  ];
  for(const s of negative){
    const a=importTypeScript(s,undefined,strict),b=importTypeScript(s,undefined,old);assert.deepEqual(a,b,s);assert.equal(a.ir?.module.tsTrivia?.nestedCallbackBinderSyntax,undefined,s);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:s,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),s);}
  }
  const doc=JSON.parse(serializeIR(importTypeScript(forms[1][0],undefined,strict).ir).code);
  for(const change of [
    ir=>delete ir.module.tsTrivia.nestedCallbackBinderSyntax,ir=>ir.module.tsTrivia.nestedCallbackBinderSyntax='wrong',
    ir=>ir.body[0].params[0].type=fn([['n','number']],'number'),
    ir=>ir.body[0].params[0].type.params[0].type.params[0].name='this',
    ir=>ir.body[0].params[0].type.params[0].type.params[0].optional=true,
    ir=>ir.body[0].params[0].type.params[0].type.params[0].type='Missing',
    ir=>ir.body[0].params[0].optional=true,
  ]){
    const ir=structuredClone(doc.ir);change(ir);assert.equal(emit(ir,'ts').code,null);assert.equal(serializeIR(ir).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);
  }
});
