// LIRA-166 bounded new authored probe packet. This is partial local evidence,
// not a registry receipt, a completed variant, or release-readiness evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {importTypeScript,roundTrip,operations} from '../../tools/bidirectional/index.mjs';
import {convert} from '@mmilad/lira/typescript';
import {CHECK_MODE,RUNTIME_MODES,compileAuthored,assertRawAstEqual,assertPhaseDiagnostics,assertDiagnosticIdentity,exactNodeAt,assertExactSpan,assertDeclaration,assertReceiverOwner,executeAuthored,assertRuntimeTrace} from '../helpers/ts-authored-oracle.mjs';

const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
function both(source){
  const trip=roundTrip(source);assert.equal(trip.ok,true,JSON.stringify(trip.errors));
  const pair=[source,trip.code].map(source=>{
    const r=importTypeScript(source),native=compileAuthored(source,CHECK_MODE);
    assert.ok(r.ir);assert.deepEqual(r.errors,[]);
    assertPhaseDiagnostics(native,{syntax:[],semantic:r.diagnostics});
    return {source,r,native};
  });
  assert.deepEqual(pair[0].r.ir,pair[1].r.ir);assert.deepEqual(pair[0].r.links,pair[1].r.links);
  assertRawAstEqual(pair[0].native,pair[1].native);assertDiagnosticIdentity(pair[0].native,pair[1].native);
  return pair;
}
function link(x,ref,name,target,capture){
  const found=x.r.links.filter(l=>l.at===ref);assert.deepEqual(found,[{at:ref,name,binding:target,capture}]);
}
function baseToken(x,path){
  const n=exactNodeAt(x.native,x.r.spans[path],z=>ts.isIdentifier(z)||ts.isPropertyAccessExpression(z));
  return ts.isPropertyAccessExpression(n)?n.expression:n;
}
function bind(x,ref,name,target,kind,capture=false,owner="declaration"){
  const token=baseToken(x,ref);assert.ok(ts.isIdentifier(token));assert.equal(token.text,name);
  const d=assertDeclaration(x.native,token,kind,x.r.spans[target],{owner});link(x,ref,name,target,capture);return d;
}
function receiver(x,path,owner,capture){
  const token=baseToken(x,path);assertReceiverOwner(x.native,token,x.r.spans[owner]);link(x,path,'this',owner,capture);
}
function fact(x,action,name,at,scope){
  assert.deepEqual(operations(x.r.ir).filter(f=>f.action===action&&f.at===at),[{action,name,at,scope}]);
}
function bothRuntime(pair,trace,expected){
  for(const x of pair)for(const mode of RUNTIME_MODES)assertRuntimeTrace(trace(executeAuthored(x.source,mode)),expected);
}

test('authored optional default destructuring and rest preserve ordered effects, terminal spans and abrupt null input',()=>{
  const source='export function collect(log:string[],{x=log.push("x")}:{x?:number}={},y:number=log.push("y"),...rest:number[]){return [x,y,rest.length];}export function option(x?:number){return [x,arguments.length];}';
  const pair=both(source);
  for(const x of pair){
    assert.deepEqual(x.native.semantic,[]);
    const a='/body/0',p=a+'/params',ret=a+'/body/0/value/elements';
    const fn=exactNodeAt(x.native,x.r.spans[a],ts.isFunctionDeclaration);assert.equal(fn.parameters.length,4);
    assert.equal(at(x.r.ir,p+'/1').kind,'ts.binding_parameter');assert.equal(at(x.r.ir,p+'/1/pattern/elements/0/target').name,'x');
    assert.equal(at(x.r.ir,p+'/1/default').kind,'map');assert.equal(at(x.r.ir,p+'/3').rest,true);
    for(let i=0;i<4;i++)assertExactSpan(x.native,fn.parameters[i],x.r.spans[p+'/'+i]);
    const entry=fn.parameters[1].name.elements[0];assert.ok(ts.isBindingElement(entry));assertExactSpan(x.native,entry,x.r.spans[p+'/1/pattern/elements/0']);
    bind(x,p+'/1/pattern/elements/0/default/callee','log',p+'/0',ts.SyntaxKind.Parameter);
    bind(x,p+'/2/default/callee','log',p+'/0',ts.SyntaxKind.Parameter);
    bind(x,ret+'/0','x',p+'/1/pattern/elements/0/target',ts.SyntaxKind.BindingElement,false,"binding-name");
    bind(x,ret+'/1','y',p+'/2',ts.SyntaxKind.Parameter);bind(x,ret+'/2','rest',p+'/3',ts.SyntaxKind.Parameter);
    fact(x,'call','log.push',p+'/1/pattern/elements/0/default',a);fact(x,'call','log.push',p+'/2/default',a);
    fact(x,'bind','x',p+'/1/pattern/elements/0/target',a);
    const opt='/body/1',optRef=opt+'/body/0/value/elements';const param=exactNodeAt(x.native,x.r.spans[opt+'/params/0'],ts.isParameter);
    assert.ok(param.questionToken);assert.equal(at(x.r.ir,opt+'/params/0').optional,true);
    bind(x,optRef+'/0','x',opt+'/params/0',ts.SyntaxKind.Parameter);
    const pseudo=x.native.checker.getSymbolAtLocation(baseToken(x,optRef+'/1'));assert.equal(pseudo.name,'arguments');assert.equal(pseudo.flags,ts.SymbolFlags.Property|ts.SymbolFlags.Transient);assert.equal(pseudo.declarations?.length??0,0);
    link(x,optRef+'/1','arguments','unresolved',false);
  }
  bothRuntime(pair,e=>{
    const a=[],b=[],c=[],d=[];let abrupt;try{e.collect(d,null);}catch(error){abrupt=error.name;}
    return [e.collect(a),a,e.collect(b,{x:7},undefined,4,5),b,e.collect(c,{},8,9),c,abrupt,d,e.option(),e.option(undefined),e.option(5),e.collect.length,e.option.length];
  },[[1,2,0],['x','y'],[7,1,2],['y'],[1,8,1],['x'],'TypeError',[],[undefined,0],[undefined,1],[5,1],1,1]);
});

test('authored typed this erases from runtime arguments and lexical arrow retains actual receiver with explicit opaque parameter',()=>{
  const source='export function make(this:{value:number},n:number=3,...rest:number[]){const arrow=(()=>[this.value,n,rest.length]);return arrow;}';
  const pair=both(source);
  for(const x of pair){
    assert.deepEqual(x.native.semantic,[]);
    const a='/body/0',p=a+'/params',arr=a+'/body/0/init',ret=arr+'/expression/elements';
    const owner=exactNodeAt(x.native,x.r.spans[a],ts.isFunctionDeclaration);assert.equal(owner.parameters.length,3);assert.equal(owner.parameters[0].name.getText(x.native.file),'this');
    assert.deepEqual(at(x.r.ir,p+'/0'),{kind:'opaque',language:'ts',syntax:'Parameter',text:'this:{value:number}'});
    assertExactSpan(x.native,owner.parameters[0],x.r.spans[p+'/0']);
    assert.equal(at(x.r.ir,arr).receiver,'lexical');receiver(x,ret+'/0',a,true);
    bind(x,ret+'/1','n',p+'/1',ts.SyntaxKind.Parameter,true);bind(x,ret+'/2','rest',p+'/2',ts.SyntaxKind.Parameter,true);
    bind(x,a+'/body/1/value','arrow',a+'/body/0',ts.SyntaxKind.VariableDeclaration,false,"variable-statement");
    assert.ok(!operations(x.r.ir).some(f=>f.action==='bind'&&f.name==='this'));
    fact(x,'read','this.value',ret+'/0',arr);
  }
  bothRuntime(pair,e=>{
    const a=e.make.call({value:4},undefined,1,2),b=e.make.call({value:5},6);
    return [e.make.length,a.call({value:99}),b(),a.length];
  },[0,[4,3,2],[5,6,0],0]);
  const invalid='export const bad=((this:{value:number},n:number)=>n);';
  for(const x of both(invalid)){
    const p='/body/0/init/params/0',d=x.native.semantic;
    assert.equal(d.length,1);assert.deepEqual([d[0].code,d[0].text],[2730,'this:{value:number}']);
    assert.deepEqual({start:d[0].start,end:d[0].end},x.r.spans[p]);
    const param=exactNodeAt(x.native,x.r.spans[p],ts.isParameter);assert.ok(ts.isArrowFunction(param.parent));assert.equal(at(x.r.ir,p).kind,'opaque');
    assert.ok(!x.r.links.some(l=>l.name==='this'));assert.ok(!operations(x.r.ir).some(f=>f.action==='bind'&&f.name==='this'));
    // No runtime claim or execution for invalid typed arrow.
    const portability=convert({from:'ts',source:x.source},{target:['lira','py','ts']});
    assert.ok(portability.issues.some(i=>i.target==='lira'&&i.blocking));assert.ok(portability.issues.some(i=>i.target==='py'&&i.blocking));
  }
});

test('authored block arrow in instance method retains live receiver, captured parameter and implicit arguments without an invented declaration',()=>{
  const source='export class Box {value=2;make(n:number){return (()=>{return [this.value,n,arguments.length];});}}';
  const pair=both(source);
  for(const x of pair){
    assert.deepEqual(x.native.semantic,[]);
    const m='/body/0/members/1',a=m+'/body/0/value',ret=a+'/body/0/value/elements';
    exactNodeAt(x.native,x.r.spans[m],ts.isMethodDeclaration);const arrow=exactNodeAt(x.native,x.r.spans[a],ts.isArrowFunction);assert.ok(ts.isBlock(arrow.body));
    receiver(x,ret+'/0',m,true);bind(x,ret+'/1','n',m+'/params/0',ts.SyntaxKind.Parameter,true);
    const token=baseToken(x,ret+'/2'),pseudo=x.native.checker.getSymbolAtLocation(token);assert.equal(pseudo.name,'arguments');assert.equal(pseudo.flags,ts.SymbolFlags.Property|ts.SymbolFlags.Transient);assert.equal(pseudo.declarations?.length??0,0);
    link(x,ret+'/2','arguments','unresolved',false);fact(x,'read','arguments.length',ret+'/2',a);
  }
  bothRuntime(pair,e=>{
    const box=new e.Box(),arrow=box.make(5),first=arrow.call({value:99});box.value=8;
    const second=arrow();let abrupt;try{const method=box.make;method(6)();}catch(error){abrupt=error.name;}
    return [first,second,abrupt,arrow.length];
  },[[2,5,1],[8,5,1],'TypeError',0]);
});

test('authored oracle rejects wrong raw AST, phase diagnostics, UTF16 range, receiver, mode and empty runtime observations',()=>{
  const a=compileAuthored('// \u{1f642}\nexport function f(x:number){return (x);}',CHECK_MODE);
  const b=compileAuthored('export function f(x:number){return x;}',CHECK_MODE);
  assert.throws(()=>assertRawAstEqual(a,b));assert.throws(()=>assertRawAstEqual(compileAuthored('',CHECK_MODE),compileAuthored('',CHECK_MODE)));
  assert.throws(()=>assertRawAstEqual(compileAuthored('export const f=1;export const g=2;',CHECK_MODE),compileAuthored('export const f=1;export const g=3;',CHECK_MODE)));
  assert.throws(()=>assertRawAstEqual(compileAuthored('export let x=1;',CHECK_MODE),compileAuthored('export const x=1;',CHECK_MODE)));
  assert.throws(()=>assertRawAstEqual(compileAuthored('import type {X} from "./dep.js";',CHECK_MODE),compileAuthored('import {X} from "./dep.js";',CHECK_MODE)));
  const fn=a.file.statements[0],param=fn.parameters[0],range={start:param.getStart(a.file),end:param.end};
  assertExactSpan(a,param,range);assert.throws(()=>exactNodeAt(a,{start:range.start-1,end:range.end},ts.isParameter));
  assert.throws(()=>assertExactSpan(a,param,{...range,end:range.end-1}));
  assert.throws(()=>assertDeclaration(a,fn.body.statements[0].expression.expression,ts.SyntaxKind.Parameter,{...range,end:range.end-1}));
  assert.throws(()=>assertDeclaration(a,fn.body.statements[0].expression.expression,ts.SyntaxKind.Parameter,range,{owner:"variable-statement"}));
  const missing=compileAuthored('export function f(){return missing;}',CHECK_MODE),absent=compileAuthored('export function f(){return absent;}',CHECK_MODE);
  assert.equal(missing.semantic[0].code,2304);
  assert.throws(()=>assertPhaseDiagnostics(missing,{syntax:[],semantic:[]}));assert.throws(()=>assertDiagnosticIdentity(missing,absent));
  assert.throws(()=>assertPhaseDiagnostics(missing,{syntax:[],semantic:[{...missing.semantic[0],start:missing.semantic[0].start+1}]}));
  assert.throws(()=>assertPhaseDiagnostics(missing,{syntax:[],semantic:[{...missing.semantic[0],text:'wrong'}]}));
  const syntax=compileAuthored('const = ;',CHECK_MODE);assert.ok(syntax.syntax.length);assert.equal(syntax.semantic,null);
  assert.throws(()=>assertPhaseDiagnostics(syntax,{syntax:[],semantic:[]}));assert.throws(()=>assertDiagnosticIdentity(syntax,syntax));
  const withReceiver=compileAuthored('export function f(this:{x:number}){return (()=>this.x);}',CHECK_MODE);
  const owner=withReceiver.file.statements[0],token=withReceiver.nodes.find(n=>n.kind===ts.SyntaxKind.ThisKeyword);
  assertReceiverOwner(withReceiver,token,{start:owner.getStart(withReceiver.file),end:owner.end});
  const lambda=withReceiver.nodes.find(ts.isArrowFunction);
  assert.throws(()=>assertReceiverOwner(withReceiver,token,{start:lambda.getStart(withReceiver.file),end:lambda.end}));
  const actual=executeAuthored('export function f(this:{x:number}){return this.x;}',RUNTIME_MODES[1]);
  assertRuntimeTrace([actual.f.call({x:2})],[2]);assert.throws(()=>assertRuntimeTrace([actual.f.call({x:3})],[2]));
  assert.throws(()=>assertRuntimeTrace([],[]));assert.throws(()=>assertRuntimeTrace([],[1]));assert.throws(()=>executeAuthored('const x=1;',RUNTIME_MODES[0]));
  assert.throws(()=>executeAuthored('import "not-allowed";',RUNTIME_MODES[0]));assert.throws(()=>executeAuthored('export const x=1;','implicit'));assert.throws(()=>compileAuthored('const x=1;','implicit'));
});
