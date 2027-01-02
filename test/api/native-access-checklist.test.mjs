// One shared evidence-only packet for six previously empty EXPR-02 cases.
// The broader computed receiver, grouped/optional call and index-effects
// fixtures in native-expressions.test.mjs remain the existing controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mts';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {ts} from '../../tools/bidirectional/platform.mts';

const strict={sourceTrivia:'preserve'},registered=createLira({plugins:[typescript]});
const f='/body/0',p=f+'/params/',st=f+'/body/0',v=st+'/value',s0=v+'/segments/0',s1=v+'/segments/1';
const ref=name=>({kind:'ref',name}),num=value=>({kind:'literal',type:'number',value});
const member=(...parts)=>({kind:'member',parts}),call=(callee,args=[])=>({kind:'call',callee,args});
const chain=(base,...segments)=>({kind:'ts.chain',base,segments});
const property=(name,optional)=>({segment:'property',name,optional}),invoke=(args,optional)=>({segment:'call',args,optional}),element=(index,optional)=>({segment:'element',index,optional});
const link=(name,at,binding)=>({at,name,binding:p+binding,capture:false});
const event=(action,name,at,conditional=false)=>({action,name,at,scope:f,...(conditional?{conditional:true}:{})});
const begin={action:'function',name:'f',at:f,scope:''};
const read=(name,at,conditional=false)=>event('read',name,at,conditional),called=(name,at,conditional=false)=>event('call',name,at,conditional),returned=name=>event('return',name,st);
const raw=source=>triviaAstShape(compileUnit(source).file),span=(n,file)=>({start:n.getStart(file),end:n.end});

function run(source){
  // Only the eight authored valid source/reprint functions are executed.
  const exports={};
  new Function('exports',ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);
  return exports.f;
}

// The old shared record/list annotations have no separately represented type
// nodes. Native type annotations do. Enumerate exactly those actual AST nodes,
// including method signature and function type binders, without manufacturing
// scalar-name spans. Each chain segment owns its progressive compiler node.
function compilerNodes(source,{value,statement,paramTypes,links}){
  const {file,checker,diagnostics}=compileUnit(source),fn=file.statements[0],nodes={},refs=[];
  assert.deepEqual(diagnostics,[]);assert.equal(file.statements.length,1);assert.ok(ts.isFunctionDeclaration(fn));assert.equal(fn.parent,file);assert.equal(fn.name.text,'f');
  nodes[f]=fn;const bindings=new Map(),sig=checker.getSignatureFromDeclaration(fn);
  assert.equal(sig.declaration,fn);assert.equal(fn.parameters.length,paramTypes.length);
  fn.parameters.forEach((param,i)=>{
    const path=p+i,t=param.type,kind=paramTypes[i],sym=checker.getSymbolAtLocation(param.name);
    assert.equal(sym.valueDeclaration,param);assert.deepEqual(sym.declarations,[param]);assert.equal(sig.parameters[i],sym);assert.equal(param.parent,fn);bindings.set(param,i);nodes[path]=param;
    if(kind==='shared')return;
    const q=path+'/type';nodes[q]=t;
    if(kind==='method'){
      assert.ok(ts.isTypeLiteralNode(t));assert.equal(t.members.length,1);const method=t.members[0];assert.ok(ts.isMethodSignature(method));assert.equal(method.parent,t);
      assert.equal(method.name.text,'get');assert.equal(method.parameters.length,1);nodes[q+'/members/0']=method;nodes[q+'/members/0/params/0']=method.parameters[0];
    }else if(kind==='zero-fn'){
      assert.ok(ts.isFunctionTypeNode(t));assert.equal(t.parameters.length,0);nodes[q+'/returns']=t.type;
    }else if(kind==='nullable'||kind==='array-optional'){
      assert.ok(ts.isUnionTypeNode(t));const i=kind==='nullable'?2:1;
      assert.equal(t.types.length,i+1);assert.equal(t.types[i].kind,ts.SyntaxKind.UndefinedKeyword);nodes[q+'/types/'+i]=t.types[i];
    }else{
      assert.equal(kind,'optional-fn');assert.ok(ts.isUnionTypeNode(t));assert.equal(t.types.length,2);
      const group=t.types[0],callback=group.type;
      assert.ok(ts.isParenthesizedTypeNode(group));assert.ok(ts.isFunctionTypeNode(callback));assert.equal(callback.parameters.length,1);
      nodes[q+'/types/0']=group;nodes[q+'/types/0/type']=callback;nodes[q+'/types/0/type/params/0']=callback.parameters[0];nodes[q+'/types/1']=t.types[1];
      assert.equal(t.types[1].kind,ts.SyntaxKind.UndefinedKeyword);
    }
  });
  function lexical(n,path){
    assert.ok(ts.isIdentifier(n));const symbol=checker.getSymbolAtLocation(n),d=symbol.valueDeclaration;
    assert.deepEqual(symbol.declarations,[d]);assert.ok(bindings.has(d));assert.equal(checker.getSymbolAtLocation(d.name),symbol);
    refs.push(link(n.text,path,bindings.get(d)));
  }
  function propertySymbol(n,name){
    assert.ok(ts.isPropertyAccessExpression(n));assert.equal(n.name.text,name);assert.equal(n.name.parent,n);
    const type=checker.getNonNullableType(checker.getTypeAtLocation(n.expression)),symbol=checker.getSymbolAtLocation(n.name);
    assert.ok(symbol);assert.equal(symbol,checker.getPropertyOfType(type,name));
  }
  function optionalToken(n,optional){
    if(optional){assert.equal(n.questionDotToken?.getText(file),'?.');assert.equal(n.questionDotToken.parent,n);}
    else assert.equal(n.questionDotToken,undefined);
  }
  function chainParts(n){
    // Follow actual chain-owner nodes down to the identifier receiver,
    // preserving the distinction between an optional property and normal call.
    if(ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n)||ts.isCallExpression(n)){
      assert.equal(n.expression.parent,n);
      const {base,parts}=chainParts(n.expression);return {base,parts:[...parts,n]};
    }
    assert.ok(ts.isIdentifier(n));return {base:n,parts:[]};
  }
  function walk(n,m,path){
    nodes[path]=n;
    if(m.kind==='ref'){assert.deepEqual(m,ref(n.text));lexical(n,path);return;}
    if(m.kind==='literal'){assert.ok(ts.isNumericLiteral(n));assert.deepEqual(m,num(Number(n.text)));return;}
    if(m.kind==='member'){
      assert.ok(ts.isPropertyAccessExpression(n));assert.equal(n.expression.parent,n);optionalToken(n,false);
      assert.deepEqual(m,member(n.expression.text,n.name.text));propertySymbol(n,m.parts[1]);lexical(n.expression,path);return;
    }
    if(m.kind==='index'){
      assert.ok(ts.isElementAccessExpression(n));assert.equal(n.expression.parent,n);assert.equal(n.argumentExpression.parent,n);optionalToken(n,false);
      walk(n.expression,m.target,path+'/target');walk(n.argumentExpression,m.index,path+'/index');return;
    }
    if(m.kind==='call'){
      assert.ok(ts.isCallExpression(n));optionalToken(n,false);assert.equal(n.expression.parent,n);assert.equal(n.arguments.length,m.args.length);
      assert.ok(checker.getResolvedSignature(n)?.declaration);
      walk(n.expression,m.callee,path+'/callee');
      n.arguments.forEach((a,i)=>{assert.equal(a.parent,n);walk(a,m.args[i],path+'/args/'+i);});return;
    }
    assert.equal(m.kind,'ts.chain');
    const {base,parts}=chainParts(n);assert.equal(parts.length,m.segments.length);walk(base,m.base,path+'/base');
    parts.forEach((part,i)=>{
      const seg=m.segments[i],sp=path+'/segments/'+i;nodes[sp]=part;optionalToken(part,seg.optional);
      if(seg.segment==='property'){propertySymbol(part,seg.name);return;}
      if(seg.segment==='element'){
        assert.ok(ts.isElementAccessExpression(part));assert.equal(part.argumentExpression.parent,part);
        walk(part.argumentExpression,seg.index,sp+'/index');return;
      }
      assert.equal(seg.segment,'call');assert.ok(ts.isCallExpression(part));assert.equal(part.arguments.length,seg.args.length);
      assert.ok(checker.getResolvedSignature(part)?.declaration);
      part.arguments.forEach((a,j)=>{assert.equal(a.parent,part);walk(a,seg.args[j],sp+'/args/'+j);});
    });
  }
  assert.equal(fn.body.parent,fn);assert.equal(fn.body.statements.length,1);
  const own=fn.body.statements[0];nodes[st]=own;assert.equal(own.parent,fn.body);assert.equal(own.getLastToken(file).kind,ts.SyntaxKind.SemicolonToken);
  if(statement==='return'){assert.ok(ts.isReturnStatement(own));assert.equal(own.getFirstToken(file).getText(file),'return');}
  else {assert.equal(statement,'ts.expression');assert.ok(ts.isExpressionStatement(own));}
  assert.equal(own.expression.parent,own);walk(own.expression,value,v);
  assert.deepEqual(refs,links);return {file,nodes};
}

test('existing native member, call, index and ordinary optional access preserve exact structure and conditional evaluation',()=>{
  const cases=[
    {
      source:'export function f(o:{x:number}){return o.x;}',value:member('o','x'),statement:'return',paramTypes:['shared'],
      links:[link('o',v,0)],facts:[begin,read('o.x',v),returned('o.x')],maps:4,portable:'shared',
      runtime:f=>assert.equal(f({x:7}),7),
    },
    {
      source:'export function f(xs:number[],i:number){return xs[i];}',value:{kind:'index',target:ref('xs'),index:ref('i')},statement:'return',paramTypes:['shared','shared'],
      links:[link('xs',v+'/target',0),link('i',v+'/index',1)],facts:[begin,read('xs',v+'/target'),read('i',v+'/index'),read('xs[i]',v),returned('xs[i]')],maps:7,portable:'shared',
      runtime:f=>assert.equal(f([4,8],1),8),
    },
    {
      source:'export function f(o:{get(n:number):number},arg:()=>number){return o.get(arg());}',value:call(member('o','get'),[call(ref('arg'))]),statement:'return',paramTypes:['method','zero-fn'],
      links:[link('o',v+'/callee',0),link('arg',v+'/args/0/callee',1)],facts:[begin,read('o.get',v+'/callee'),read('arg',v+'/args/0/callee'),called('arg',v+'/args/0'),called('o.get',v),returned('o.get(arg())')],maps:13,portable:'method-type',
      runtime:f=>{const log=[],o={get get(){log.push('get');return function(n){log.push('call');assert.equal(this,o);return n+1;};}};assert.equal(f(o,()=>{log.push('arg');return 5;}),6);assert.deepEqual(log,['get','arg','call']);},
    },
    {
      source:'export function f(v:string|null|undefined){return v?.length;}',value:chain(ref('v'),property('length',true)),statement:'return',paramTypes:['nullable'],
      links:[link('v',v+'/base',0)],facts:[begin,read('v',v+'/base'),read('v?.length',s0,true),returned('v?.length')],maps:8,portable:'chain',
      runtime:f=>assert.deepEqual([f(''),f(null),f(undefined)],[0,undefined,undefined]),
    },
    {
      source:'export function f(v:number|null|undefined){return v?.toFixed(1);}',value:chain(ref('v'),property('toFixed',true),invoke([num(1)],false)),statement:'return',paramTypes:['nullable'],
      links:[link('v',v+'/base',0)],facts:[begin,read('v',v+'/base'),read('v?.toFixed',s0,true),called('v?.toFixed(1)',s1,true),returned('v?.toFixed(1)')],maps:10,portable:'chain',
      runtime:f=>assert.deepEqual([f(0),f(null),f(undefined)],['0.0',undefined,undefined]),
    },
    {
      source:'export function f(fn:((n:number)=>number)|undefined,arg:()=>number){return fn?.(arg());}',value:chain(ref('fn'),invoke([call(ref('arg'))],true)),statement:'return',paramTypes:['optional-fn','zero-fn'],
      links:[link('fn',v+'/base',0),link('arg',s0+'/args/0/callee',1)],facts:[begin,read('fn',v+'/base'),read('arg',s0+'/args/0/callee',true),called('arg',s0+'/args/0',true),called('fn?.(arg())',s0,true),returned('fn?.(arg())')],maps:16,portable:'chain',
      runtime:f=>{const log=[],arg=()=>{log.push('arg');return 3;};assert.equal(f(undefined,arg),undefined);assert.deepEqual(log,[]);assert.equal(f(x=>{log.push('fn');return x*2;},arg),6);assert.deepEqual(log,['arg','fn']);},
    },
    {
      source:'export function f(a:number[]|undefined,i:()=>number){return a?.[i()];}',value:chain(ref('a'),element(call(ref('i')),true)),statement:'return',paramTypes:['array-optional','zero-fn'],
      links:[link('a',v+'/base',0),link('i',s0+'/index/callee',1)],facts:[begin,read('a',v+'/base'),read('i',s0+'/index/callee',true),called('i',s0+'/index',true),read('a?.[i()]',s0,true),returned('a?.[i()]')],maps:13,portable:'chain',
      runtime:f=>{const log=[],i=()=>{log.push('i');return 1;};assert.equal(f(undefined,i),undefined);assert.deepEqual(log,[]);assert.equal(f([5,9],i),9);assert.deepEqual(log,['i']);},
    },
    {
      // The standalone-optional-call row requires actual statement evidence,
      // not merely the returned optional call above. No explicit return event.
      source:'export function f(fn:((x:number)=>void)|undefined,arg:()=>number){fn?.(arg());}',value:chain(ref('fn'),invoke([call(ref('arg'))],true)),statement:'ts.expression',paramTypes:['optional-fn','zero-fn'],
      links:[link('fn',v+'/base',0),link('arg',s0+'/args/0/callee',1)],facts:[begin,read('fn',v+'/base'),read('arg',s0+'/args/0/callee',true),called('arg',s0+'/args/0',true),called('fn?.(arg())',s0,true)],maps:16,portable:'chain',
      runtime:f=>{const log=[],arg=()=>{log.push('arg');return 5;};assert.equal(f(undefined,arg),undefined);assert.deepEqual(log,[]);assert.equal(f(x=>{log.push(x);},arg),undefined);assert.deepEqual(log,['arg',5]);},
    },
  ];
  for(const c of cases){
    const {source,value,statement,links,facts,maps,portable,runtime}=c,r=roundTrip(source,undefined,strict),b=r.before;
    assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(source),raw(r.code));assert.deepEqual(b.ir,r.after.ir);
    assert.deepEqual(b.ir.body[0].body,[{op:statement,value}]);assert.deepEqual(b.links,links);assert.deepEqual(r.after.links,links);
    assert.deepEqual(operations(b.ir),facts);assert.deepEqual(operations(r.after.ir),facts);
    assert.deepEqual(b.diagnostics,[]);assert.deepEqual(r.after.diagnostics,[]);assert.deepEqual(fingerprint(b.diagnostics),fingerprint(r.after.diagnostics));
    runtime(run(source));runtime(run(r.code));
    const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});
    assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));assert.equal(out.files[0].code,r.code);
    assert.deepEqual(importJSON(out.files[1].code).ir,b.ir);assert.deepEqual(importJSON(serializeIR(b.ir).code).ir,b.ir);
    const free=compile(b.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.equal(free.files[0].code,out.files[0].code);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
    const original=compilerNodes(source,c),printed=compilerNodes(r.code,c),actual=out.files[0].map;
    assert.equal(actual.length,maps);assert.deepEqual(Object.keys(original.nodes).sort(),Object.keys(b.spans).sort());
    assert.deepEqual(Object.keys(printed.nodes).sort(),Object.keys(r.after.spans).sort());
    assert.deepEqual(actual.map(m=>m.path).sort(),Object.keys(original.nodes).sort());
    for(const [path,n]of Object.entries(original.nodes)){
      const a=span(n,original.file),z=span(printed.nodes[path],printed.file),m=actual.find(x=>x.path===path);
      assert.deepEqual(b.spans[path],a,path);assert.deepEqual(r.after.spans[path],z,path);
      assert.deepEqual(m.source,{path,...a});assert.deepEqual({start:m.start,end:m.end},z,path);
    }
    for(const target of ['py','dsl'])assert.equal(emit(b.ir,target).code,null);
    // Strict source preservation is native-only, but plain shared member and
    // index defaults already have portable forms. Don't mislabel them as native-only.
    const def={from:'ts',source},options={target:['ts','py','lira'],sourceMap:true},previous=convert(def,options);
    assert.deepEqual(previous,registered.convert(def,options));
    assert.deepEqual(previous.ir.body[0].body,[{op:statement,value}]);
    if(portable==='shared'){
      assert.ok(previous.ok);assert.deepEqual(previous.files.map(f=>f.target),['ts','py','lira']);assert.deepEqual(previous.issues.filter(i=>i.blocking),[]);
    }else{
      assert.deepEqual(previous.files.map(f=>f.target),['ts']);
      for(const target of ['py','lira']){
        const blocked=previous.issues.filter(i=>i.blocking&&i.target===target).map(i=>i.keyword);
        if(portable==='chain')assert.ok(blocked.includes('ts.chain'));
        else assert.deepEqual(blocked,['ts.type.type_literal','ts.type.method_signature','ts.type.function.parameter']);
      }
    }
  }
  // Existing named function-valued property annotation changes raw type AST,
  // unrelated to the already-modeled method call; keep the prior refusal.
  const negative='export function f(o:{get:(n:number)=>number},arg:()=>number){return o.get(arg());}',prior=roundTrip(negative,undefined,strict);
  assert.equal(prior.ok,false);assert.deepEqual(prior.before.diagnostics,[]);
  assert.equal(prior.errors[0].message,'Strict TypeScript trivia output would change original native AST, diagnostics or links');
  const req={from:'ts',source:negative,...strict},opts={target:['ts','json'],sourceMap:true};
  assert.deepEqual(convert(req,opts),registered.convert(req,opts)); // no execution
});
