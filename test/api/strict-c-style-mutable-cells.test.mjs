// One shared STMT-02 evidence-only group. Keep historical receipt fixture
// for-loops.test.mjs byte-for-byte; do not import its executing test module.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,roundTrip,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mts';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {ts} from '../../tools/bidirectional/platform.mts';

const mutable='export function closures(){const fs: (() => number)[]=[];for(let i=0,j=3;i<j;i++){const f=(()=>{i+=1;return i;});fs.push(f);}return fs;}';
const invalid='export function invalid(n:number):void { for (const i=0; i<n; i++) { missing(i); } }';
const strict={sourceTrivia:'preserve'},registered=createLira({plugins:[typescript]});
const p='/body/0',q=p+'/body/1',l=q+'/body/0/init',u=p+'/body/0';
const ref=name=>({kind:'ref',name}),num=value=>({kind:'literal',type:'number',value});
const decl=(kind,name,value)=>({op:'define',kind,name,modifiers:{},init:num(value)});
const update=(name,postfix=false)=>({op:'update',target:ref(name),operator:'+',value:num(1),...(postfix?{form:'postfix'}:{})});
const cond=(a,b)=>({kind:'binary',op:'<',left:ref(a),right:ref(b)});
const link=(at,name,binding,capture=false)=>({at,name,binding,capture});
const op=(action,name,at,scope=p)=>({action,name,at,scope});
const span=(n,f)=>({start:n.getStart(f),end:n.end});

function mutableCompiler(unit){
  const {file,checker}=unit,fn=file.statements[0],fs=fn.body.statements[0],loop=fn.body.statements[1],ret=fn.body.statements[2];
  assert.ok(ts.isForStatement(loop));assert.ok(ts.isBlock(loop.statement));assert.ok(loop.initializer.flags&ts.NodeFlags.Let);
  const [i,j]=loop.initializer.declarations,[f,push]=loop.statement.statements,fd=f.declarationList.declarations[0],arrow=fd.initializer.expression,assign=arrow.body.statements[0],returned=arrow.body.statements[1],call=push.expression;
  assert.ok(ts.isVariableDeclaration(i));assert.ok(ts.isVariableDeclaration(j));assert.notEqual(i,j);
  assert.ok(ts.isParenthesizedExpression(fd.initializer));assert.ok(ts.isArrowFunction(arrow));assert.equal(arrow.parent,fd.initializer);
  assert.equal(loop.condition.operatorToken.kind,ts.SyntaxKind.LessThanToken);assert.ok(ts.isPostfixUnaryExpression(loop.incrementor));assert.equal(loop.incrementor.operator,ts.SyntaxKind.PlusPlusToken);
  assert.equal(assign.expression.operatorToken.kind,ts.SyntaxKind.PlusEqualsToken);
  const fsv=fs.declarationList.declarations[0];
  for(const [token,binder] of [[loop.condition.left,i],[loop.condition.right,j],[loop.incrementor.operand,i],[assign.expression.left,i],[returned.expression,i],[call.expression.expression,fsv],[call.arguments[0],fd],[ret.expression,fsv]]){
    assert.equal(checker.getSymbolAtLocation(token).valueDeclaration,binder);
  }
  assert.equal(assign.parent,arrow.body);assert.equal(returned.parent,arrow.body);
  return {
    [p]:fn,[p+'/body/0']:fs,[p+'/body/0/init']:fsv.initializer,[q]:loop,
    [q+'/init/0']:i,[q+'/init/0/init']:i.initializer,[q+'/init/1']:j,[q+'/init/1/init']:j.initializer,
    [q+'/condition']:loop.condition,[q+'/condition/left']:loop.condition.left,[q+'/condition/right']:loop.condition.right,
    [q+'/update/0']:loop.incrementor,[q+'/update/0/target']:loop.incrementor.operand,
    [q+'/body/0']:f,[l]:arrow,[l+'/body/0']:assign,[l+'/body/0/target']:assign.expression.left,[l+'/body/0/value']:assign.expression.right,
    [l+'/body/1']:returned,[l+'/body/1/value']:returned.expression,
    [q+'/body/1']:push,[q+'/body/1/args/0']:call.expression.expression,[q+'/body/1/args/1']:call.arguments[0],
    [p+'/body/2']:ret,[p+'/body/2/value']:ret.expression,
  };
}
function invalidCompiler(unit){
  const {file,checker}=unit,fn=file.statements[0],loop=fn.body.statements[0],i=loop.initializer.declarations[0],body=loop.statement.statements[0],call=body.expression;
  assert.ok(ts.isForStatement(loop));assert.ok(loop.initializer.flags&ts.NodeFlags.Const);assert.ok(ts.isVariableDeclaration(i));
  for(const node of [loop.condition.left,loop.incrementor.operand,call.arguments[0]])assert.equal(checker.getSymbolAtLocation(node).valueDeclaration,i);
  assert.equal(checker.getSymbolAtLocation(loop.condition.right).valueDeclaration,fn.parameters[0]);assert.equal(checker.getSymbolAtLocation(call.expression),undefined);
  assert.equal(loop.incrementor.operator,ts.SyntaxKind.PlusPlusToken);
  return {
    [p]:fn,[p+'/params/0']:fn.parameters[0],[u]:loop,[u+'/init/0']:i,[u+'/init/0/init']:i.initializer,
    [u+'/condition']:loop.condition,[u+'/condition/left']:loop.condition.left,[u+'/condition/right']:loop.condition.right,
    [u+'/update/0']:loop.incrementor,[u+'/update/0/target']:loop.incrementor.operand,
    [u+'/body/0']:body,[u+'/body/0/callee']:call.expression,[u+'/body/0/args/0']:call.arguments[0],
  };
}
function verify(source,nodes,expectedLoop,loopIndex,expectedLinks,expectedDx,expectedOps){
  const trip=roundTrip(source,undefined,strict),{before,after}=trip;
  assert.ok(trip.ok,JSON.stringify(trip.errors));assert.deepEqual(before.ir.body[0].body[loopIndex],expectedLoop);
  assert.deepEqual(before.ir,after.ir);assert.deepEqual(before.links,expectedLinks);assert.deepEqual(after.links,expectedLinks);
  const a=compileUnit(source),g=compileUnit(trip.code);
  assert.deepEqual(a.syntax,[]);assert.deepEqual(g.syntax,[]);
  assert.deepEqual(triviaAstShape(a.file),triviaAstShape(g.file));
  assert.deepEqual(a.diagnostics,expectedDx[0]);assert.deepEqual(g.diagnostics,expectedDx[1]);
  assert.deepEqual(before.diagnostics,a.diagnostics);assert.deepEqual(after.diagnostics,g.diagnostics);
  assert.deepEqual(fingerprint(before.diagnostics),fingerprint(after.diagnostics));
  if(expectedOps){assert.deepEqual(operations(before.ir),expectedOps);assert.deepEqual(operations(after.ir),expectedOps);}
  const request={from:'ts',source,...strict},opts={target:['ts','json'],sourceMap:true},dual=convert(request,opts);
  assert.ok(dual.ok,JSON.stringify(dual.issues));assert.deepEqual(dual,registered.convert(request,opts));
  assert.deepEqual(dual.files.map(f=>f.target),['ts','json']);assert.equal(dual.files[0].code,trip.code);
  assert.deepEqual(importJSON(dual.files[1].code).ir,before.ir);
  const checked=serializeIR(before.ir);assert.ok(checked.code,JSON.stringify(checked.errors));assert.deepEqual(importJSON(checked.code).ir,before.ir);
  const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok,JSON.stringify(free.issues));assert.equal(free.files[0].code,trip.code);
  assert.deepEqual(triviaAstShape(compileUnit(free.files[0].code).file),triviaAstShape(a.file));
  // Complete represented original/generated compiler span joins. No scalar
  // binder-name precision claim or invented JSON source provenance.
  const original=nodes(a),emitted=nodes(g),map=dual.files[0].map;
  assert.deepEqual(Object.keys(original),Object.keys(emitted));
  assert.equal(new Set(map.map(m=>m.path)).size,map.length);
  for(const m of map){
    assert.deepEqual(m.source,{path:m.path,...before.spans[m.path]},m.path);
    assert.deepEqual({start:m.start,end:m.end},after.spans[m.path],m.path);
  }
  for(const [path,n] of Object.entries(original)){
    const o=span(n,a.file),e=span(emitted[path],g.file);
    assert.deepEqual(before.spans[path],o,path);assert.deepEqual(after.spans[path],e,path);
    const m=map.find(x=>x.path===path);assert.deepEqual(m.source,{path,...o},path);assert.deepEqual({start:m.start,end:m.end},e,path);
  }
  assert.deepEqual(free.files[0].map,map.map(({source,...m})=>m));
  return trip.code;
}

test('C-style let closures preserve distinct mutable iteration cells and const update keeps actual compiler diagnostics',()=>{
  const mutableLoop={op:'ts.for',init:[decl('variable','i',0),decl('variable','j',3)],condition:cond('i','j'),update:[update('i',true)],body:[
    {op:'define',kind:'constant',name:'f',modifiers:{},init:{kind:'lambda',receiver:'lexical',params:[],returns:null,body:[update('i'),{op:'return',value:ref('i')}]}},
    {op:'call',callee:ref('append'),args:[ref('fs'),ref('f')]},
  ]};
  const mutableLinks=[
    link(q+'/condition/left','i',q+'/init/0'),link(q+'/condition/right','j',q+'/init/1'),
    link(q+'/update/0/target','i',q+'/init/0'),link(l+'/body/0/target','i',q+'/init/0',true),link(l+'/body/1/value','i',q+'/init/0',true),
    link(q+'/body/1/args/0','fs',p+'/body/0'),link(q+'/body/1/args/1','f',q+'/body/0'),link(p+'/body/2/value','fs',p+'/body/0'),
  ];
  // Independently expected schematic operation paths and scopes, not
  // runtime counts: the lambda writes its capture in its deferred scope.
  const expectedOps=[
    op('function','closures',p,''),op('constant','fs',p+'/body/0'),op('variable','i',q+'/init/0'),op('variable','j',q+'/init/1'),
    op('read','i',q+'/condition/left'),op('read','j',q+'/condition/right'),op('loop','(i < j)',q),
    op('constant','f',q+'/body/0'),op('lambda','lexical',l),op('read','i',l+'/body/0',l),op('write','i',l+'/body/0',l),op('read','i',l+'/body/1/value',l),op('return','i',l+'/body/1',l),
    op('read','append',q+'/body/1/callee'),op('read','fs',q+'/body/1/args/0'),op('read','f',q+'/body/1/args/1'),op('call','append',q+'/body/1'),
    op('read','i',q+'/update/0'),op('write','i',q+'/update/0'),op('read','fs',p+'/body/2/value'),op('return','fs',p+'/body/2'),
  ];
  const code=verify(mutable,mutableCompiler,mutableLoop,1,mutableLinks,[[],[]],expectedOps);
  for(const authored of [mutable,code]){
    const exports={};
    new Function('exports',ts.transpileModule(authored,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);
    const cells=exports.closures();assert.equal(cells.length,3);assert.equal(new Set(cells).size,3);
    assert.deepEqual([0,0,1,2,1,0].map(i=>cells[i]()),[1,2,2,3,3,3]);
  }
  const invalidLoop={op:'ts.for',init:[decl('constant','i',0)],condition:cond('i','n'),update:[update('i',true)],body:[{op:'call',callee:ref('missing'),args:[ref('i')]}]};
  const invalidLinks=[link(u+'/condition/left','i',u+'/init/0'),link(u+'/condition/right','n',p+'/params/0'),link(u+'/update/0/target','i',u+'/init/0'),link(u+'/body/0/callee','missing','unresolved'),link(u+'/body/0/args/0','i',u+'/init/0')];
  const dx=(start,end,missingStart,missingEnd)=>[
    {code:2588,message:"Cannot assign to 'i' because it is a constant.",text:'i',start,end},
    {code:2304,message:"Cannot find name 'missing'.",text:'missing',start:missingStart,end:missingEnd},
  ];
  // Diagnostic-bearing control is compiled and structurally checked only,
  // never executed. Positions differ authentically between the two sources.
  verify(invalid,invalidCompiler,invalidLoop,0,invalidLinks,[dx(62,63,69,76),dx(86,87,97,104)]);
});
