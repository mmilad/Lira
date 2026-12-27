// One shared feature-first control for STMT-01.block and BIND-01.lexical-shadowing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {strictLexicalBlockReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';

const strict={sourceTrivia:'preserve'},old={...strict,[strictLexicalBlockReadMode]:false},profile='ordinary-standalone-lexical-block-v1';
const registered=createLira({plugins:[typescript]});
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const ref=name=>({kind:'ref',name}),lit=(value)=>({kind:'literal',type:typeof value,value});
const decl=(kind,name,init)=>({op:'define',kind,name,modifiers:{},init});
const constant=(name,init)=>decl('constant',name,init),variable=(name,init)=>decl('variable',name,init);
const ret=value=>({op:'return',value}),assign=(name,value)=>({op:'assign',name,value});
const block=(text,body)=>({op:'ts.lexical_block',body,text});
const link=(name,at,binding)=>({at,name,binding,capture:false}),event=(action,name,at,scope)=>({action,name,at,scope});
const f='/body/0',p=f+'/body/',a=p+'0',b=p+'1',c=p+'2',a0=a+'/body/0',a1=a+'/body/1',b0=b+'/body/0',b1=b+'/body/1',b10=b1+'/body/0';
const start=event('function','f',f,''),scope=(path,parent)=>event('block','',path,parent);
const D=(kind,name,path,owner=f)=>event(kind,name,path,owner),R=(name,path,owner)=>event('read',name,path,owner),T=(name,path,owner)=>event('return',name,path,owner),W=(name,path,owner)=>event('write',name,path,owner);
function invoke(s,args){
  const exports={};
  new Function('exports',ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);
  return exports.f(...args);
}

function compilerNodes(source,body,expectedLinks,params){
  const {file,checker,diagnostics}=compileUnit(source),fn=file.statements[0],nodes={},refs=[],binders=new Map();
  assert.deepEqual(diagnostics,[]);assert.ok(ts.isFunctionDeclaration(fn));assert.equal(fn.parent,file);assert.equal(fn.name.text,'f');
  nodes[f]=fn;
  function bind(d,path){
    const symbol=checker.getSymbolAtLocation(d.name);
    assert.equal(symbol.valueDeclaration,d);assert.deepEqual(symbol.declarations,[d]);binders.set(d,path);
  }
  function selected(n,path){
    const symbol=checker.getSymbolAtLocation(n),d=symbol.valueDeclaration;
    assert.deepEqual(symbol.declarations,[d]);assert.equal(checker.getSymbolAtLocation(d.name),symbol);
    assert.ok(binders.has(d),n.getText(file));assert.ok(d.end<n.getStart(file));
    refs.push(link(n.text,path,binders.get(d)));return d;
  }
  function leaf(n,m,path){
    nodes[path]=n;
    if(ts.isIdentifier(n)){
      assert.deepEqual(m,ref(n.text));selected(n,path);
    }else if(ts.isNumericLiteral(n))assert.deepEqual(m,lit(Number(n.text)));
    else if(ts.isStringLiteral(n))assert.deepEqual(m,lit(n.text));
    else{assert.ok([ts.SyntaxKind.TrueKeyword,ts.SyntaxKind.FalseKeyword].includes(n.kind));assert.deepEqual(m,lit(n.kind===ts.SyntaxKind.TrueKeyword));}
    assert.ok(['number','string','boolean'].includes(checker.typeToString(checker.getBaseTypeOfLiteralType(checker.getTypeAtLocation(n)))));
  }
  function walk(st,m,path,parent){
    assert.equal(st.parent,parent);nodes[path]=st;
    if(ts.isBlock(st)){
      assert.equal(m.op,'ts.lexical_block');assert.equal(st.getFirstToken(file).getText(file),'{');assert.equal(st.getLastToken(file).getText(file),'}');
      assert.equal(m.text,st.getText(file));assert.equal(st.statements.length,m.body.length);
      st.statements.forEach((s,i)=>walk(s,m.body[i],path+'/body/'+i,st));return;
    }
    assert.equal(st.getLastToken(file).kind,ts.SyntaxKind.SemicolonToken);
    if(ts.isVariableStatement(st)){
      const d=st.declarationList.declarations[0],kind=st.declarationList.flags&ts.NodeFlags.Const?'constant':'variable';
      assert.equal(st.declarationList.declarations.length,1);assert.equal(d.parent.parent,st);assert.deepEqual(m,decl(kind,d.name.text,m.init));bind(d,path);
      leaf(d.initializer,m.init,path+'/init');return;
    }
    if(ts.isExpressionStatement(st)){
      const e=st.expression;assert.ok(ts.isBinaryExpression(e));assert.equal(e.parent,st);assert.equal(e.operatorToken.getText(file),'=');
      assert.equal(e.left.parent,e);assert.equal(e.right.parent,e);assert.ok(ts.isIdentifier(e.left));assert.deepEqual(m,assign(e.left.text,m.value));
      leaf(e.right,m.value,path+'/value');const d=selected(e.left,path);assert.ok(d.parent.flags&ts.NodeFlags.Let);return;
    }
    assert.ok(ts.isReturnStatement(st));assert.equal(m.op,'return');assert.equal(st.getFirstToken(file).getText(file),'return');
    if(st.expression)leaf(st.expression,m.value,path+'/value');else assert.equal(m.value,null);
  }
  const sig=checker.getSignatureFromDeclaration(fn);assert.equal(sig.declaration,fn);assert.equal(fn.parameters.length,params.length);
  fn.parameters.forEach((param,i)=>{const pp=f+'/params/'+i;nodes[pp]=param;bind(param,pp);assert.equal(sig.parameters[i].valueDeclaration,param);assert.deepEqual(params[i],{name:param.name.text,type:param.type.getText(file)});});
  assert.equal(fn.body.statements.length,body.length);assert.equal(fn.body.parent,fn);
  fn.body.statements.forEach((st,i)=>walk(st,body[i],p+i,fn.body));
  assert.deepEqual(refs,expectedLinks);
  return {nodes,file};
}
test('ordinary standalone lexical blocks preserve exact nested ownership, shadow bindings and mutable writes',()=>{
  const cases=[
    ['export function f(){ { return 1; } }',[block('{ return 1; }',[ret(lit(1))])],[],1,[],[start,scope(a,f),T('1',a0,a)]],
    ['export function f(){ const x=1; { const y=x; return y; } }',[constant('x',lit(1)),block('{ const y=x; return y; }',[constant('y',ref('x')),ret(ref('y'))])],[],1,[link('x',b0+'/init',a),link('y',b1+'/value',b0)],[start,D('constant','x',a),scope(b,f),D('constant','y',b0,b),R('x',b0+'/init',b),R('y',b1+'/value',b),T('y',b1,b)]],
    ['export function f(){ let x=1; { x=2; } return x; }',[variable('x',lit(1)),block('{ x=2; }',[assign('x',lit(2))]),ret(ref('x'))],[],2,[link('x',b0,a),link('x',c+'/value',a)],[start,D('variable','x',a),scope(b,f),W('x',b0,b),R('x',c+'/value',f),T('x',c,f)]],
    ['export function f(){ const x=1; { const x=2; return x; } }',[constant('x',lit(1)),block('{ const x=2; return x; }',[constant('x',lit(2)),ret(ref('x'))])],[],2,[link('x',b1+'/value',b0)],[start,D('constant','x',a),scope(b,f),D('constant','x',b0,b),R('x',b1+'/value',b),T('x',b1,b)]],
    ['export function f(){ let x=1; { const x=2; { const y=x; } } return x; }',[variable('x',lit(1)),block('{ const x=2; { const y=x; } }',[constant('x',lit(2)),block('{ const y=x; }',[constant('y',ref('x'))])]),ret(ref('x'))],[],1,[link('x',b10+'/init',b0),link('x',c+'/value',a)],[start,D('variable','x',a),scope(b,f),D('constant','x',b0,b),scope(b1,b),D('constant','y',b10,b1),R('x',b10+'/init',b1),R('x',c+'/value',f),T('x',c,f)]],
    ['export function f(){ {} return 1; }',[block('{}',[]),ret(lit(1))],[],1,[],[start,scope(a,f),T('1',b,f)]],
    ['export function f(){ let x=1; { let x=2;x=3; } return x; }',[variable('x',lit(1)),block('{ let x=2;x=3; }',[variable('x',lit(2)),assign('x',lit(3))]),ret(ref('x'))],[],1,[link('x',b1,b0),link('x',c+'/value',a)],[start,D('variable','x',a),scope(b,f),D('variable','x',b0,b),W('x',b1,b),R('x',c+'/value',f),T('x',c,f)]],
    ['export function f(a:number){ { const x=a; return x; } }',[block('{ const x=a; return x; }',[constant('x',ref('a')),ret(ref('x'))])],[7],7,[link('a',a0+'/init',f+'/params/0'),link('x',a1+'/value',a0)],[start,scope(a,f),D('constant','x',a0,a),R('a',a0+'/init',a),R('x',a1+'/value',a),T('x',a1,a)],[{name:'a',type:'number'}]],
    ['export function f(a:string){ { let x="initial"; x=a; return x; } }',[block('{ let x="initial"; x=a; return x; }',[variable('x',lit('initial')),assign('x',ref('a')),ret(ref('x'))])],['next'],'next',[link('a',a1+'/value',f+'/params/0'),link('x',a1,a0),link('x',a+'/body/2/value',a0)],[start,scope(a,f),D('variable','x',a0,a),R('a',a1+'/value',a),W('x',a1,a),R('x',a+'/body/2/value',a),T('x',a+'/body/2',a)],[{name:'a',type:'string'}]],
    ['export function f(a:boolean){ { const x=a;return x; } }',[block('{ const x=a;return x; }',[constant('x',ref('a')),ret(ref('x'))])],[false],false,[link('a',a0+'/init',f+'/params/0'),link('x',a1+'/value',a0)],[start,scope(a,f),D('constant','x',a0,a),R('a',a0+'/init',a),R('x',a1+'/value',a),T('x',a1,a)],[{name:'a',type:'boolean'}]],
    ['export function f():void { { return; } }',[block('{ return; }',[ret(null)])],[],undefined,[],[start,scope(a,f),T('',a0,a)],[],'void'],
  ];
  for(const [source,body,args,want,links,facts,params=[],returns=null]of cases){
    const r=roundTrip(source,undefined,strict),before=r.before;
    assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(source),raw(r.code));assert.deepEqual(before.ir,r.after.ir);assert.deepEqual(before.links,r.after.links);
    assert.deepEqual(before.ir.body,[{op:'define',kind:'function',name:'f',modifiers:{export:true},params,returns,body}]);
    assert.equal(before.ir.module.tsTrivia.lexicalBlockSyntax,profile);
    assert.deepEqual(before.links,links);assert.deepEqual(operations(before.ir),facts);assert.deepEqual(operations(r.after.ir),facts);
    assert.deepEqual(before.diagnostics,[]);assert.deepEqual(fingerprint(before.diagnostics),fingerprint(r.after.diagnostics));
    assert.equal(invoke(source,args),want);assert.equal(invoke(r.code,args),want);
    const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});
    assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));
    assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
    const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
    const original=compilerNodes(source,body,links,params),printed=compilerNodes(r.code,body,links,params),mapped=out.files[0].map;
    assert.deepEqual(Object.keys(original.nodes).sort(),Object.keys(before.spans).sort());
    assert.equal(mapped.length,Object.keys(original.nodes).length);
    for(const [path,n]of Object.entries(original.nodes)){
      const s=span(n,original.file),e=span(printed.nodes[path],printed.file),m=mapped.find(x=>x.path===path);
      assert.deepEqual(before.spans[path],s,path);assert.deepEqual(r.after.spans[path],e,path);
      assert.deepEqual(m.source,{path,...s});assert.deepEqual({start:m.start,end:m.end},e,path);
    }
    const prior=roundTrip(source,undefined,old);assert.ok(prior.ok);assert.equal(prior.before.ir.module.tsTrivia.lexicalBlockSyntax,undefined);assert.deepEqual(raw(prior.code),raw(source));
    const lower=n=>n?.op==='ts.lexical_block'?{op:'opaque',language:'ts',syntax:'Block',text:n.text}:n&&typeof n==='object'?(Array.isArray(n)?n.map(lower):Object.fromEntries(Object.entries(n).map(([k,v])=>[k,lower(v)]))):n;
    const oldIR=lower(before.ir);delete oldIR.module.tsTrivia.lexicalBlockSyntax;assert.deepEqual(oldIR,prior.before.ir);
    assert.equal(importTypeScript(source).ir.module.tsTrivia,undefined);
    for(const target of ['py','dsl'])assert.equal(emit(before.ir,target).code,null);
  }
  const negatives=[
    ['export function f(){ { var x=1; } return x; }',[]],
    ['export function f(){ { const x=1; } return x; }',[2304]],
    ['export function f(){ label: { break label; } return 1; }',[]],
    ['export function f(){ { const x=x; return x; } }',[2448,7022]],
    ['export function f(){ { const x=1;const x=2;return x; } }',[2451,2451]],
    ['export function f(){ { /*hi*/const x=1; return x; } }',[]],
    ['export function f(){ { const x=1\nreturn x } }',[]],
    ['export function f(a:boolean){ { if(a){return 1;} } return 2; }',[]],
    ['export function f(){ { const x=1; x=2; } }',[2588]],
    ['export function f(){ { let x=1; x="a"; } }',[2322]],
    ['export function f(){ { let a=b;let b=2;return a; } }',[2448,2454]],
    ['const a=1;export function f(){ const x=a;{ return x; } }',[]],
    ['export function f(){ if(true){ { return 1; } } }',[]],
    ['export default function(){ { return 1; } }',[]],
    ['export function f(){ {const x=1; { var y=2; } return x; } }',[]],
    ['export function f(a=1){ {return a;} }',[]],
  ];
  for(const [source,codes]of negatives){
    const current=importTypeScript(source,undefined,strict),prior=importTypeScript(source,undefined,old);
    assert.deepEqual(current,prior,source);assert.equal(current.ir?.module.tsTrivia?.lexicalBlockSyntax,undefined,source);
    assert.deepEqual(current.diagnostics.map(d=>d.code).sort((a,b)=>a-b),codes,source);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),source);}
  }
  const oldIf='export function f(a:boolean){ const x=1;if(a){const x=2;return x;}return x; }',ifResult=roundTrip(oldIf,undefined,strict);
  assert.ok(ifResult.ok);assert.deepEqual(ifResult,roundTrip(oldIf,undefined,old));assert.deepEqual(ifResult.before.links,[link('a',b+'/condition',f+'/params/0'),link('x',b+'/then/1/value',b+'/then/0'),link('x',c+'/value',a)]);
  for(const [arg,want]of [[true,2],[false,1]]){assert.equal(invoke(oldIf,[arg]),want);assert.equal(invoke(ifResult.code,[arg]),want);}
  const dx='export function f(){ { const x=1; } } type T=Missing;',diagnostic=roundTrip(dx,undefined,strict);
  assert.ok(diagnostic.ok);assert.deepEqual(raw(dx),raw(diagnostic.code));
  assert.deepEqual(fingerprint(diagnostic.before.diagnostics),[JSON.stringify([2304,"Cannot find name 'Missing'.","Missing"])]);assert.deepEqual(fingerprint(diagnostic.before.diagnostics),fingerprint(diagnostic.after.diagnostics));
  for(const phase of [diagnostic.before,diagnostic.after]){const u=compileUnit(phase.source);assert.deepEqual(phase.diagnostics,u.diagnostics);assert.equal(phase.source.slice(phase.diagnostics[0].start,phase.diagnostics[0].end),'Missing');}
  const doc=importTypeScript(cases[1][0],undefined,strict).ir;
  for(const change of [ir=>delete ir.module.tsTrivia.lexicalBlockSyntax,ir=>ir.module.tsTrivia.lexicalBlockSyntax='wrong',ir=>ir.module.tsTrivia.lexicalBlockSyntax=false,ir=>delete ir.body[0].body[1].text,ir=>ir.body[0].body[1].body[0].init.name='missing',ir=>ir.body[0].body[1].body[1].value.name='x',ir=>ir.body[0].body[1].text='{ var y=x; return y; }',ir=>ir.body[0].body[1].body.push(ret(lit(7))),ir=>ir.body[0].body[1].body[0].kind='variable']){
    const bad=structuredClone(doc);change(bad);assert.equal(serializeIR(bad).code,null);assert.equal(emit(bad,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:bad})).ir,null);
  }
  const noOp=importTypeScript(oldIf,undefined,strict).ir;noOp.module.tsTrivia.lexicalBlockSyntax=profile;assert.equal(serializeIR(noOp).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:noOp})).ir,null);
});
