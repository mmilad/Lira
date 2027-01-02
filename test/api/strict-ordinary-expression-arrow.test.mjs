// One shared feature-first control; historical callable/receipt fixtures
// stay untouched. Only the exact ordinary direct const initializer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {strictOrdinaryExpressionArrowReadMode,strictOrdinaryExpressionArrowBodyReadMode,strictOrdinaryBlockArrowReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {ts} from '../../tools/bidirectional/platform.mjs';

const strict={sourceTrivia:'preserve'},old={...strict,[strictOrdinaryExpressionArrowReadMode]:false},profile='direct-ordinary-expression-arrow-v1',registered=createLira({plugins:[typescript]});
const ref=name=>({kind:'ref',name}),num=value=>({kind:'literal',type:'number',value});
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const leaf=ir=>ir.body.at(-1).init;
function strip(ir){const x=structuredClone(ir);delete x.module.tsTrivia.ordinaryExpressionArrowSyntax;delete leaf(x).bareOrdinaryExpressionArrowInitializer;return x;}
function declaration(source){
  // Actual compiler declaration emit with the same pinned standard library
  // and a virtual input only. No project/host filesystem resolution.
  const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,strict:true,noResolve:true,skipLibCheck:true,types:[],lib:['lib.es2022.d.ts'],declaration:true,emitDeclarationOnly:true};
  const files={...librarySources(),'input.ts':source},out={};
  const host={getSourceFile:n=>files[n]!==undefined?ts.createSourceFile(n,files[n],options.target,true):undefined,getDefaultLibFileName:()=> 'lib.es2022.d.ts',getCurrentDirectory:()=>'',getCanonicalFileName:n=>n,useCaseSensitiveFileNames:()=>true,getNewLine:()=> '\n',fileExists:n=>Object.hasOwn(files,n),readFile:n=>files[n],writeFile:(n,s)=>{out[n]=s;}};
  const program=ts.createProgram(['input.ts'],options,host);assert.deepEqual(ts.getPreEmitDiagnostics(program),[]);const r=program.emit();assert.equal(r.emitSkipped,false);assert.deepEqual(r.diagnostics,[]);return out['input.d.ts'];
}
function verify(source,name,types,expression,links,reads,expectedDecl){
  const r=roundTrip(source,undefined,strict),before=r.before;
  assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(source),raw(r.code));assert.deepEqual(before.ir,r.after.ir);assert.deepEqual(before.links,r.after.links);assert.deepEqual(before.diagnostics,[]);assert.deepEqual(fingerprint(before.diagnostics),fingerprint(r.after.diagnostics));
  const i=before.ir.body.length-1,p='/body/'+i,q=p+'/init',body=q+'/expression',lambda=leaf(before.ir);
  assert.equal(before.ir.module.tsTrivia.ordinaryExpressionArrowSyntax,profile);
  assert.deepEqual(lambda,{kind:'lambda',receiver:'lexical',params:types.map(([name,type])=>({name,type})),returns:null,expression,bareOrdinaryExpressionArrowInitializer:true});
  assert.deepEqual(strip(before.ir),importTypeScript(source,undefined,old).ir);
  assert.deepEqual(before.links,links.map(([at,n,binding,capture=false])=>({at,name:n,binding,capture})));
  // Expect deferred lambda reads/forward/call/return only at the actual
  // lambda schematic scope, not dynamic invocation counts.
  const expected=[{action:'lambda',name:'lexical',at:q,scope:''},...reads.map(([action,name,at])=>({action,name,at,scope:q})),{action:'return',name:'expression',at:q,scope:q}];
  assert.deepEqual(operations(before.ir).filter(o=>o.at===q||o.at.startsWith(q+'/')),expected);
  assert.deepEqual(operations(r.after.ir).filter(o=>o.at===q||o.at.startsWith(q+'/')),expected);
  const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});
  assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);
  assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
  const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
  function nodes(unit){
    const f=unit.file,st=f.statements[i],d=st.declarationList.declarations[0],a=d.initializer,checker=unit.checker,b=ts.isParenthesizedExpression(a.body)?a.body.expression:a.body;
    assert.ok(ts.isArrowFunction(a));assert.equal(a.parent,d);assert.equal(d.name.text,name);assert.equal(checker.getContextualType(a),undefined);assert.equal(a.equalsGreaterThanToken.getText(f),'=>');
    const sig=checker.getSignatureFromDeclaration(a);assert.equal(sig.declaration,a);assert.equal(checker.typeToString(checker.getReturnTypeOfSignature(sig)),'number');assert.deepEqual(sig.parameters.map(x=>x.valueDeclaration),[...a.parameters]);
    const m={[p]:st,[q]:a,[body]:b};a.parameters.forEach((v,j)=>m[q+'/params/'+j]=v);
    if(ts.isIdentifier(b)){
      const binding=checker.getSymbolAtLocation(b).valueDeclaration;
      assert.equal(binding,a.parameters[0]??f.statements[0].declarationList.declarations[0]);
    }else if(ts.isCallExpression(b)){
      const helper=f.statements[0];assert.equal(checker.getResolvedSignature(b).declaration,helper);assert.equal(checker.getSymbolAtLocation(b.expression).valueDeclaration,helper);assert.equal(checker.getSymbolAtLocation(b.arguments[0]).valueDeclaration,a.parameters[0]);
      m[body+'/callee']=b.expression;m[body+'/args/0']=b.arguments[0];
    }else if(ts.isBinaryExpression(b)){
      assert.ok(ts.isParenthesizedExpression(a.body));assert.equal(checker.getSymbolAtLocation(b.left).valueDeclaration,a.parameters[0]);m[body+'/left']=b.left;m[body+'/right']=b.right;
    }
    return m;
  }
  const a=compileUnit(source),g=compileUnit(r.code),original=nodes(a),emitted=nodes(g),map=out.files[0].map;
  for(const [path,n] of Object.entries(original)){
    const o=span(n,a.file),e=span(emitted[path],g.file),m=map.find(x=>x.path===path);assert.deepEqual(before.spans[path],o,path);assert.deepEqual(r.after.spans[path],e,path);assert.deepEqual(m.source,{path,...o},path);assert.deepEqual({start:m.start,end:m.end},e,path);
  }
  for(const m of map){assert.deepEqual(m.source,{path:m.path,...before.spans[m.path]});assert.deepEqual({start:m.start,end:m.end},r.after.spans[m.path]);}
  const emittedDeclaration=declaration(source);assert.equal(declaration(r.code),emittedDeclaration);assert.ok(emittedDeclaration.includes(expectedDecl),emittedDeclaration);
}
test('ordinary direct expression-arrow initializer keeps exact inferred callable and deferred lexical body',()=>{
  let p='/body/0/init',b=p+'/expression';
  verify('export const identity=(x:number)=>x;','identity',[['x','number']],ref('x'),[[b,'x',p+'/params/0']],[['read','x',b]],'export declare const identity: (x: number) => number;');
  verify('export const zero=()=>0;','zero',[],num(0),[],[],'export declare const zero: () => number;');
  verify('export const pair=(a:number,b:number)=>a;','pair',[['a','number'],['b','number']],ref('a'),[[b,'a',p+'/params/0']],[['read','a',b]],'export declare const pair: (a: number, b: number) => number;');
  verify('export const plus=(x:number)=>(x+1);','plus',[['x','number']],{kind:'binary',op:'+',left:ref('x'),right:num(1)},[[b+'/left','x',p+'/params/0']],[['read','x',b+'/left']],'export declare const plus: (x: number) => number;');
  p='/body/1/init';b=p+'/expression';
  // Module const dependency binds to its real declaration; the link
  // correctly does not claim per-invocation capture of a module binding.
  verify('const offset=2;export const read=()=>offset;','read',[],ref('offset'),[[b,'offset','/body/0']],[['read','offset',b]],'export declare const read: () => number;');
  verify('export function helper(x:number){return x;} export const via=(x:number)=>helper(x);','via',[['x','number']],{kind:'call',callee:ref('helper'),args:[ref('x')]},[['/body/0/body/0/value','x','/body/0/params/0'],[b+'/callee','helper','/body/0'],[b+'/args/0','x',p+'/params/0']],[['read','helper',b+'/callee'],['read','x',b+'/args/0'],['forward','x',b+'/args/0'],['call','helper',b]],'export declare const via: (x: number) => number;');
  const source='export const events:number[]=[];export const sentinel={tag:1};export function helper(x:number){events.push(x);if(x<0){throw sentinel;}return x;}export const via=(x:number)=>helper(x);';
  const r=roundTrip(source,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(source),raw(r.code));assert.equal(leaf(r.before.ir).bareOrdinaryExpressionArrowInitializer,true);
  for(const code of [source,r.code]){
    const exports={};new Function('exports',ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);
    assert.deepEqual(exports.events,[]);assert.equal(exports.via(7),7);assert.throws(()=>exports.via(-1),e=>e===exports.sentinel);assert.equal(exports.via(3),3);assert.deepEqual(exports.events,[7,-1,3]);
  }
  // Unique simple type dependency before/after, genuine unrelated diagnosis.
  for(const s of ['type T=number;export const f=(x:T)=>x;','export const f=(x:T)=>x;type T=number;','type T=number;type Bad=Missing;export const f=(x:T)=>x;','type T=number;const x:T=1;export const f=()=>x;','type T=number;function h(x:T):T{return x;}export const f=(x:number)=>h(x);','const c=1;const d=c;export const f=()=>d;','type T=number;const c:T=1;const d=c;export const f=()=>d;','function helper(x:number){const z=x;return z;}export const f=(x:number)=>helper(x);']){
    const r=roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.equal(r.before.ir.module.tsTrivia.ordinaryExpressionArrowSyntax,profile);assert.deepEqual(raw(s),raw(r.code));assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
  }
  const grouped='export const identity=((x:number)=>x);',g=roundTrip(grouped,undefined,strict);assert.ok(g.ok);assert.deepEqual(g.before,importTypeScript(grouped,undefined,old));assert.equal(g.before.ir.module.tsTrivia.ordinaryExpressionArrowSyntax,undefined);
  // Real semicolon is deliberately required; ASI, contextual, explicit
  // annotations, other owners, TYPE05 and bare arithmetic remain old routes.
  const negative=[
    'export const f=(x:number)=>x','export const f=(x:number)=>x+1;',
    'export const f:(x:number)=>number=(x:number)=>x;','export const f=async(x:number)=>x;','export const f=<T>(x:T)=>x;',
    'export const f=(x:number=1)=>x;','export const f=(...x:number[])=>x;','export const f=({x}:{x:number})=>x;','export const f=(x)=>x;','export const f=(x?:number)=>x;',
    'export const f=(x:number)=>{return x;};','export const f=(x:number):number=>x;','function f(){const g=(x:number)=>x;return g;}',
    'export const f=(x:number)=>/*gap*/x;','export const f=(x:number)=>missing(x);','export const f=(x:number)=>x;export const g=(x:number)=>f(x);',
    'export const f=(x:number,x:string)=>x;','export const f=()=>later;const later=1;',
    'function print(x:number){return x;}export const f=(x:number)=>print(x);','function helper(x:number){return x;}export const f=(x:string)=>helper(x);',
    'type T=number;type T=string;export const f=(x:T)=>x;','export const f=(x:T)=>x;type T=number;type T=string;',
    'type T=Missing; export const f=(x:T)=>x;','interface T{x:number;} interface T{x:string;} export const f=(x:T)=>x;',
    'type T=Missing;const x:T=1;export const f=()=>x;','type T=Missing;function h(x:T):T{return x;}export const f=(x:number)=>h(x);',
    'type T=Missing;const c:T=1;const d=c;export const f=()=>d;',
    'type T=number;type T=string;const c:T=1;const d=c;export const f=()=>d;',
    'type T=Missing;const c:T=1;function h(){return c;}export const f=()=>h();',
    'type T=number;type T=string;const c:T=1;function h(){return c;}export const f=()=>h();',
    'type T=Missing;function h(){const c:T=1;return c;}export const f=()=>h();',
    'type T=Missing;const c=1 as T;export const f=()=>c;',
    'type T=Missing;function h(){return 1 as T;}export const f=()=>h();',
    'const c=1 as number;export const f=()=>c;',
    'const c=d;const d=c;export const f=()=>c;',
    'function helper(x:number){return x+1;}export const f=(x:number)=>helper(x);',

  ];
  for(const s of negative){
    // A separate legitimate earlier arrow may still mark independently.
    // Packet2 has a separately proved new body profile only for this former
    // negative. Keep the actual packet1 mode and its exact old assertion.
    const blockPacket=s==='export const f=(x:number)=>{return x;};'?{[strictOrdinaryBlockArrowReadMode]:false}:{};
    const a=importTypeScript(s,undefined,{...(s==='export const f=(x:number)=>x+1;'?{...strict,[strictOrdinaryExpressionArrowBodyReadMode]:false}:strict),...blockPacket}),last=a.ir?.body.at(-1)?.init;
    assert.equal(last?.bareOrdinaryExpressionArrowInitializer,undefined,s);
    if(!a.ir?.module.tsTrivia?.ordinaryExpressionArrowSyntax)assert.deepEqual(a,importTypeScript(s,undefined,{...old,...blockPacket}),s);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:s,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),s);}
  }
  const doc=JSON.parse(serializeIR(importTypeScript('export const f=(x:number)=>x;',undefined,strict).ir).code);
  for(const tamper of [
    ir=>delete ir.module.tsTrivia.ordinaryExpressionArrowSyntax,ir=>ir.module.tsTrivia.ordinaryExpressionArrowSyntax='wrong',ir=>delete leaf(ir).bareOrdinaryExpressionArrowInitializer,
    ir=>leaf(ir).bareOrdinaryExpressionArrowInitializer=false,ir=>leaf(ir).bareOrdinaryExpressionArrowInitializer=1,ir=>leaf(ir).params[0].default=num(1),
    ir=>leaf(ir).expression={kind:'binary',op:'*',left:ref('x'),right:num(2)},
    ir=>{ir.body[0].type='number';},ir=>{leaf(ir).receiver='dynamic';},
  ]){
    const ir=structuredClone(doc.ir);tamper(ir);assert.equal(emit(ir,'ts').code,null);assert.equal(serializeIR(ir).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);
  }
});
