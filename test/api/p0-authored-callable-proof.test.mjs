// Authored callable variant probes, not variant-completion or portability attestations.
// A direct sync arrow's arguments pseudo-symbol is a separate known finding;
// runtime capture is checked here without asserting that unresolved identity.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {importTypeScript,roundTrip,operations} from '../../tools/bidirectional/index.mjs';
import {convert} from '@mmilad/lira/typescript';

const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,moduleDetection:ts.ModuleDetectionKind.Legacy,strict:true,noEmit:true,noResolve:true,skipLibCheck:true,types:[],lib:['lib.es2022.d.ts']};
function native(source){
  const file=ts.createSourceFile('input.ts',source,options.target,true,ts.ScriptKind.TS);
  const host=ts.createCompilerHost(options),get=host.getSourceFile.bind(host);
  host.getSourceFile=(name,...args)=>name==='input.ts'?file:get(name,...args);
  const program=ts.createProgram(['input.ts'],options,host);assert.deepEqual(program.getOptionsDiagnostics(),[]);assert.deepEqual(program.getGlobalDiagnostics(),[]);assert.deepEqual(program.getSyntacticDiagnostics(file),[]);
  const diagnostics=program.getSemanticDiagnostics(file).map(d=>({code:d.code,message:ts.flattenDiagnosticMessageText(d.messageText,'\n'),text:source.slice(d.start,d.start+d.length),start:d.start,end:d.start+d.length}));
  const nodes=[];(function visit(n){nodes.push(n);ts.forEachChild(n,visit);})(file);
  return {file,checker:program.getTypeChecker(),diagnostics,nodes};
}
function raw(n,file){const children=[];ts.forEachChild(n,c=>{children.push(raw(c,file));});return children.length?[n.kind,children]:[n.kind,n.getText(file)];}
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
const only=a=>{assert.equal(a.length,1,`expected one item, got ${a.length}`);return a[0];};
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const text=(s,r,p)=>s.slice(r.spans[p].start,r.spans[p].end);
const diagIdentity=d=>d.map(({code,message,text})=>[code,message,text]);
function both(source){
  const trip=roundTrip(source);assert.equal(trip.ok,true,JSON.stringify(trip.errors));const result=[source,trip.code].map(s=>{const r=importTypeScript(s),n=native(s);assert.deepEqual(r.diagnostics,n.diagnostics);return {source:s,r,n};});
  assert.deepEqual(result[0].r.ir,result[1].r.ir);assert.deepEqual(result[0].r.links,result[1].r.links);
  assert.deepEqual(raw(result[0].n.file,result[0].n.file),raw(result[1].n.file,result[1].n.file)); // explicit paren fixtures, no AST normalization
  assert.deepEqual(diagIdentity(result[0].n.diagnostics),diagIdentity(result[1].n.diagnostics));return result;
}
function nodeAt({r,n},path,predicate){const range=r.spans[path];assert.ok(range,path);return only(n.nodes.filter(x=>predicate(x)&&x.getStart(n.file)===range.start&&x.end===range.end));}
function binding(x,ref,target,spelling,declKind,capture=false){
  const {source,r,n}=x,refNode=nodeAt(x,ref,z=>ts.isIdentifier(z)||ts.isPropertyAccessExpression(z));assert.equal(text(source,r,ref),spelling);
  const token=ts.isPropertyAccessExpression(refNode)?refNode.expression:refNode;assert.ok(ts.isIdentifier(token));const symbol=n.checker.getSymbolAtLocation(token);assert.ok(symbol);const d=only(symbol.declarations);assert.equal(d.kind,declKind);
  const link=only(r.links.filter(l=>l.at===ref));assert.deepEqual([link.name,link.binding,link.capture],[token.text,target,capture]);
  const actual=span(d,n.file),owned=r.spans[target];assert.ok(owned.start<=actual.start&&actual.end<=owned.end,`${ref}: compiler declaration outside Lira target`);
  if(declKind!==ts.SyntaxKind.VariableDeclaration)assert.deepEqual(actual,owned);else {const st=d.parent.parent;assert.ok(ts.isVariableStatement(st));assert.deepEqual(span(st,n.file),owned);}
  return d;
}
function receiver(x,ref,owner,capture){const {source,r,n}=x;const p=nodeAt(x,ref,ts.isPropertyAccessExpression);assert.equal(p.expression.kind,ts.SyntaxKind.ThisKeyword);let o=p.parent;while(o&&(!ts.isFunctionLike(o)||ts.isArrowFunction(o)))o=o.parent;assert.ok(o);assert.deepEqual(span(o,n.file),r.spans[owner]);const link=only(r.links.filter(l=>l.at===ref));assert.deepEqual([link.name,link.binding,link.capture],['this',owner,capture]);assert.equal(text(source,r,ref),'this.value');}
function execute(s){const emitted=ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,strict:true},reportDiagnostics:true});assert.deepEqual(emitted.diagnostics,[]);const exports={};new Function('exports',emitted.outputText)(exports);return exports;}
function fact(r,action,name,path,scope){assert.ok(operations(r.ir).some(f=>f.action===action&&f.name===name&&f.at===path&&f.scope===scope),JSON.stringify({action,name,path,scope}));}

// TS.callable.named-expression-self-binding, anonymous-expression-inferred-name,
// arrow-expression-lexical name provenance sub-controls. Runtime name is
// deliberately not a synthesized syntax name or lexical declaration.
test('authored callable names preserve explicit self recursion, anonymous inferred name and arrow provenance',()=>{
  const source='export function names(){const shadow=99;const foo=(function shadow(n:number):number{return n?shadow(n-1):4;});const bar=(function(){return 2;});const arrow=(()=>3);return [foo(2),foo.name,bar.name,arrow.name,shadow];}';
  for(const x of both(source)){const {r,n,source:s}=x;assert.deepEqual(n.diagnostics,[]);const parent='/body/0',self=parent+'/body/1/init',anon=parent+'/body/2/init',arrow=parent+'/body/3/init';
    const named=nodeAt(x,self,ts.isFunctionExpression),unnamed=nodeAt(x,anon,ts.isFunctionExpression),lambda=nodeAt(x,arrow,ts.isArrowFunction);assert.equal(named.name.text,'shadow');assert.equal(unnamed.name,undefined);assert.equal(lambda.name,undefined);
    assert.deepEqual([at(r.ir,self).kind,at(r.ir,self).name,at(r.ir,self).receiver],['ts.native_callable','shadow','dynamic']);assert.deepEqual([at(r.ir,anon).kind,at(r.ir,anon).receiver],['ts.native_callable','dynamic']);assert.equal(Object.hasOwn(at(r.ir,anon),'name'),false);assert.equal(Object.hasOwn(at(r.ir,arrow),'name'),false);assert.deepEqual([at(r.ir,arrow).kind,at(r.ir,arrow).receiver],['lambda','lexical']);
    binding(x,self+'/body/0/value/then/callee',self,'shadow',ts.SyntaxKind.FunctionExpression);binding(x,self+'/body/0/value/condition',self+'/params/0','n',ts.SyntaxKind.Parameter);binding(x,parent+'/body/4/value/elements/4',parent+'/body/0','shadow',ts.SyntaxKind.VariableDeclaration);
    for(const [i,name] of [[1,'foo'],[2,'bar'],[3,'arrow']])binding(x,parent+'/body/4/value/elements/'+i,parent+'/body/'+i,name+'.name',ts.SyntaxKind.VariableDeclaration);
    fact(r,'function','shadow',self,parent);fact(r,'function','anonymous',anon,parent);fact(r,'lambda','lexical',arrow,parent);fact(r,'call','shadow',self+'/body/0/value/then',self);
    assert.deepEqual(execute(s).names(),[4,'shadow','bar','arrow',99]);
  }
  const portable=convert({from:'ts',source},{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);assert.ok(portable.issues.some(i=>i.target==='lira'&&i.blocking));assert.ok(portable.issues.some(i=>i.target==='py'&&i.blocking));
});

// TS.callable.declaration-hoisting and nested-declaration, plus expression TDZ
// negative: a syntactic call fact is not a successful runtime call guarantee.
test('authored module and nested declaration hoist but function expression TDZ throws with native diagnostics',()=>{
  const source='export const early=f(3);export function f(n:number){return n;}export function nested(){const before=local(4);function local(n:number){return n;}return before;}export function bad(){const value=g(3);const g=(function(n:number){return n;});return value;}';
  for(const x of both(source)){const {r,n,source:s}=x;assert.deepEqual(n.diagnostics.map(d=>[d.code,d.text]),[[2448,'g'],[2454,'g']]);const g='/body/3/body/0/init/callee';for(const d of n.diagnostics)assert.deepEqual({start:d.start,end:d.end},r.spans[g]);
    binding(x,'/body/0/init/callee','/body/1','f',ts.SyntaxKind.FunctionDeclaration);binding(x,'/body/2/body/0/init/callee','/body/2/body/1','local',ts.SyntaxKind.FunctionDeclaration);binding(x,g,'/body/3/body/1','g',ts.SyntaxKind.VariableDeclaration);
    assert.deepEqual([at(r.ir,'/body/1').kind,at(r.ir,'/body/2/body/1').op,at(r.ir,'/body/3/body/1/init').kind],['function','ts.nested_function','ts.native_callable']);
    fact(r,'call','f','/body/0/init','');fact(r,'call','local','/body/2/body/0/init','/body/2');
    const e=execute(s);assert.equal(e.early,3);assert.equal(e.nested(),4);assert.throws(()=>e.bad(),{name:'ReferenceError',message:"Cannot access 'g' before initialization"});
  }
});

// TS.callable.arrow-expression-lexical / anonymous-expression-inferred-name:
// actual receiver/parameter identities and runtime arguments semantics. This
// does not certify the pseudo-symbol arguments binding (known finding).
test('authored synchronous arrow versus ordinary expression receiver and captured argument runtime',()=>{
  const source='export function make(this:{value:number}, outer:number){const arrow=((n:number)=>[this.value,arguments[0],outer,n]);const ordinary=(function(this:{value:number},n:number){return [this.value,arguments[0],outer,n];});return {arrow:arrow,ordinary:ordinary};}';
  for(const x of both(source)){const {r,n,source:s}=x;assert.deepEqual(n.diagnostics,[]);const a='/body/0/body/0/init',b='/body/0/body/1/init',ar=a+'/expression/elements',br=b+'/body/0/value/elements';
    assert.equal(at(r.ir,a).receiver,'lexical');assert.equal(at(r.ir,b).receiver,'dynamic');receiver(x,ar+'/0','/body/0',true);receiver(x,br+'/0',b,false);
    for(const [prefix,parameter] of [[ar,a+'/params/0'],[br,b+'/params/1']]){binding(x,prefix+'/2','/body/0/params/1','outer',ts.SyntaxKind.Parameter,true);binding(x,prefix+'/3',parameter,'n',ts.SyntaxKind.Parameter);}
    const outer=execute(s).make.call({value:3},7);assert.equal(outer.arrow.name,'arrow');assert.equal(outer.ordinary.name,'ordinary');assert.deepEqual(outer.arrow.call({value:99},2),[3,7,7,2]);assert.deepEqual(outer.ordinary.call({value:11},5),[11,5,7,5]);const arrow=outer.arrow,ordinary=outer.ordinary;assert.deepEqual(arrow(6),[3,7,7,6]);assert.throws(()=>ordinary(6),TypeError);
  }
});

// TS.callable.method-instance/getter/setter; actual receiver and effect
// paths, nested lexical arrow and extracted dynamic method control.
test('authored class method and accessor contexts retain distinct receiver and read/write facts',()=>{
  const source='export class C { value:number=2; read(){const arrow=(()=>this.value);return arrow();} get item(){return this.value;} set item(v:number){this.value=v;} }';
  for(const x of both(source)){const {r,n,source:s}=x;assert.deepEqual(n.diagnostics,[]);const [m,g,t]=[1,2,3].map(i=>'/body/0/members/'+i);nodeAt(x,m,ts.isMethodDeclaration);nodeAt(x,g,ts.isGetAccessorDeclaration);nodeAt(x,t,ts.isSetAccessorDeclaration);assert.deepEqual([at(r.ir,m).kind,at(r.ir,g).kind,at(r.ir,t).kind],['method','getter','setter']);receiver(x,m+'/body/0/init/expression',m,true);receiver(x,g+'/body/0/value',g,false);binding(x,t+'/body/0/value',t+'/params/0','v',ts.SyntaxKind.Parameter);
    const setterTarget=nodeAt(x,t+'/body/0/target',ts.isPropertyAccessExpression);assert.equal(setterTarget.expression.kind,ts.SyntaxKind.ThisKeyword);assert.deepEqual(only(r.links.filter(l=>l.at===t+'/body/0/target')).binding,t);
    fact(r,'method','read',m,'');fact(r,'getter','item',g,'');fact(r,'setter','item',t,'');fact(r,'read','this.value',g+'/body/0/value',g);fact(r,'write','this.value',t+'/body/0',t);
    const {C}=execute(s),c=new C();assert.equal(c.item,2);c.item=7;assert.equal(c.read(),7);assert.equal(c.value,7);assert.equal(c.item,7);const detached=c.read;assert.throws(()=>detached(),TypeError);assert.equal(detached.call({value:11}),11);
  }
});

// The previous expression-bodied push callback stopped at the first child.
test('complete raw AST notices a changed later sibling',()=>{
  const a=ts.createSourceFile('input.ts','const x=1; const y=2;',ts.ScriptTarget.Latest,true),b=ts.createSourceFile('input.ts','const x=1; const y=3;',ts.ScriptTarget.Latest,true);
  function truncated(n,f){const c=[];ts.forEachChild(n,x=>c.push(truncated(x,f)));return c.length?[n.kind,c]:[n.kind,n.getText(f)];}
  assert.deepEqual(truncated(a,a),truncated(b,b));
  assert.throws(()=>assert.deepEqual(raw(a,a),raw(b,b)),assert.AssertionError);
});
