// A single feature-first shared assertion for native EXPR-01.unary.
// This pure primitive initializer lane does not prove runtime side effects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mts';
import {strictTopLevelUnaryInitializerReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {ts} from '../../tools/bidirectional/platform.mts';
const strict={sourceTrivia:'preserve'},old={...strict,[strictTopLevelUnaryInitializerReadMode]:false},profile='direct-top-level-unary-initializer-v1',registered=createLira({plugins:[typescript]});
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const u=(operator,expr,text)=>({kind:'ts.grouped_unary',operator,expr,text});
const b=(operator,left,right,text)=>({kind:'ts.grouped_binary',operator,left,right,text});
const g=(expr,text)=>({kind:'ts.expression_group',open:'(',expr,close:')',text});
const ref=name=>({kind:'ref',name}),num=value=>({kind:'literal',type:'number',value}),str=value=>({kind:'literal',type:'string',value}),bool=value=>({kind:'literal',type:'boolean',value});
const link=(name,at,i)=>({name,at,binding:'/body/'+i,capture:false}),constant=(name,i)=>({action:'constant',name,at:'/body/'+i,scope:''}),read=(name,at,conditional=false)=>({action:'read',name,at,scope:'',...(conditional?{conditional:true}:{})});
function evidence(names,refs,earlier=[]){
  const i=names.length,p='/body/'+i+'/init';
  const links=[...earlier.map(([name,at,binding])=>link(name,at,binding)),...refs.map(([name,path,binding])=>link(name,p+path,binding))];
  const facts=[...names.flatMap((name,j)=>[constant(name,j),...earlier.filter(([,at])=>at==='/body/'+j+'/init'||at.startsWith('/body/'+j+'/init/')).map(([n,at])=>read(n,at))]),constant('x',i),...refs.map(([name,path,,conditional])=>read(name,p+path,conditional))];
  return {links,facts};
}
function declaration(source){
  const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,strict:true,noResolve:true,skipLibCheck:true,types:[],lib:['lib.es2022.d.ts'],declaration:true,emitDeclarationOnly:true};
  const files={...librarySources(),'input.ts':source},out={};
  const host={getSourceFile:n=>files[n]!==undefined?ts.createSourceFile(n,files[n],options.target,true):undefined,getDefaultLibFileName:()=> 'lib.es2022.d.ts',getCurrentDirectory:()=>'',getCanonicalFileName:n=>n,useCaseSensitiveFileNames:()=>true,getNewLine:()=> '\n',fileExists:n=>Object.hasOwn(files,n),readFile:n=>files[n],writeFile:(n,s)=>{out[n]=s;}};
  const program=ts.createProgram(['input.ts'],options,host);assert.deepEqual(ts.getPreEmitDiagnostics(program),[]);const r=program.emit();assert.equal(r.emitSkipped,false);assert.deepEqual(r.diagnostics,[]);return out['input.d.ts'];
}
function exact(source,expected,expectedType,expectedLinks,expectedFacts){
  const r=roundTrip(source,undefined,strict),before=r.before;
  assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(source),raw(r.code));assert.deepEqual(before.ir,r.after.ir);assert.deepEqual(before.links,r.after.links);assert.deepEqual(fingerprint(before.diagnostics),fingerprint(r.after.diagnostics));
  assert.equal(before.ir.module.tsTrivia.topLevelUnaryInitializerSyntax,profile);assert.deepEqual(before.ir.body.at(-1).init,expected);assert.deepEqual(before.links,expectedLinks);assert.deepEqual(operations(before.ir),expectedFacts);assert.deepEqual(operations(r.after.ir),expectedFacts);
  const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));
  assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
  const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
  function nodes(unit){
    const {file:f,checker}=unit,mapped={},refs=[];
    function walk(n,m,path){
      mapped[path]=n;
      if(ts.isParenthesizedExpression(n)){assert.equal(m.kind,'ts.expression_group');assert.equal(n.expression.parent,n);assert.equal(n.getText(f),m.text);mapped[path+'/open']=n.getFirstToken(f);mapped[path+'/close']=n.getLastToken(f);walk(n.expression,m.expr,path+'/expr');return;}
      if(ts.isPrefixUnaryExpression(n)){
        assert.equal(m.kind,'ts.grouped_unary');assert.equal(n.getText(f),m.text);const token=n.getFirstToken(f);
        assert.equal(token.getText(f),m.operator);assert.equal(n.operand.parent,n);assert.ok([ts.SyntaxKind.ExclamationToken,ts.SyntaxKind.MinusToken].includes(token.kind));assert.equal(token.kind,n.operator);
        mapped[path+'/operator']=token;walk(n.operand,m.expr,path+'/expr');return;
      }
      if(ts.isBinaryExpression(n)){assert.equal(m.kind,'ts.grouped_binary');assert.equal(n.operatorToken.getText(f),m.operator);assert.equal(n.getText(f),m.text);assert.equal(n.left.parent,n);assert.equal(n.right.parent,n);mapped[path+'/operator']=n.operatorToken;walk(n.left,m.left,path+'/left');walk(n.right,m.right,path+'/right');return;}
      if(ts.isIdentifier(n)){
        assert.deepEqual(m,ref(n.text));const symbol=checker.getSymbolAtLocation(n),d=symbol.valueDeclaration;assert.equal(symbol.declarations.length,1);assert.equal(symbol.declarations[0],d);assert.equal(checker.getSymbolAtLocation(d.name),symbol);assert.ok(d.end<n.getStart(f));const binding=f.statements.indexOf(d.parent.parent);assert.ok(binding>=0);assert.ok(d.parent.flags&ts.NodeFlags.Const);refs.push(link(n.text,path,binding));return;
      }
      if(ts.isNumericLiteral(n))assert.deepEqual(m,num(Number(n.text)));else if(ts.isStringLiteral(n))assert.deepEqual(m,str(n.text));else if(n.kind===ts.SyntaxKind.TrueKeyword||n.kind===ts.SyntaxKind.FalseKeyword)assert.deepEqual(m,bool(n.kind===ts.SyntaxKind.TrueKeyword));else if(n.kind===ts.SyntaxKind.NullKeyword)assert.deepEqual(m,{kind:'literal',type:'null',value:null});else assert.fail('Unexpected actual leaf '+n.getText(f));
    }
    f.statements.forEach((s,i)=>{
      const d=s.declarationList.declarations[0],p='/body/'+i,model=before.ir.body[i];assert.equal(d.parent.parent,s);assert.equal(s.declarationList.declarations.length,1);assert.ok(s.declarationList.flags&ts.NodeFlags.Const);assert.equal(s.getLastToken(f).kind,ts.SyntaxKind.SemicolonToken);
      const symbol=checker.getSymbolAtLocation(d.name);assert.equal(symbol.valueDeclaration,d);assert.equal(symbol.declarations.length,1);assert.equal(d.name.text,model.name);
      mapped[p]=s;walk(d.initializer,model.init,p+'/init');if(i===before.ir.body.length-1)assert.equal(checker.typeToString(checker.getTypeAtLocation(d.name)),expectedType);
    });
    assert.deepEqual(refs,expectedLinks);return mapped;
  }
  const a=compileUnit(source),z=compileUnit(r.code),original=nodes(a),printed=nodes(z),map=out.files[0].map;
  for(const [path,n] of Object.entries(original)){const s=span(n,a.file),e=span(printed[path],z.file),m=map.find(x=>x.path===path);assert.deepEqual(before.spans[path],s,path);assert.deepEqual(r.after.spans[path],e,path);assert.deepEqual(m.source,{path,...s});assert.deepEqual({start:m.start,end:m.end},e);}
  for(const m of map){assert.deepEqual(m.source,{path:m.path,...before.spans[m.path]});assert.deepEqual({start:m.start,end:m.end},r.after.spans[m.path]);}
  return r;
}
function value(s){const exports={};new Function('exports',ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);return exports.x;}

test('ordinary top-level const unary initializers preserve actual operand groups, token boundaries and primitive values',()=>{
  const cases=[
    ['export const x=!true;',u('!',bool(true),'!true'),false,'false',[],[]],
    ['export const x=!false;',u('!',bool(false),'!false'),true,'true',[],[]],
    ['const p:boolean=true;export const x=!p;',u('!',ref('p'),'!p'),false,'false',['p'],[['p','/expr',0]]],
    ['const p:boolean=false;export const x=!!p;',u('!',u('!',ref('p'),'!p'),'!!p'),false,'false',['p'],[['p','/expr/expr',0]]],
    ['const p=true;const q=false;export const x=!(p&&q);',u('!',g(b('&&',ref('p'),ref('q'),'p&&q'),'(p&&q)'),'!(p&&q)'),true,'true',['p','q'],[['p','/expr/expr/left',0],['q','/expr/expr/right',1,true]]],
    ['const a=2;export const x=-(a+1);',u('-',g(b('+',ref('a'),num(1),'a+1'),'(a+1)'),'-(a+1)'),-3,'number',['a'],[['a','/expr/expr/left',0]]],
    ['const a=2;export const x=-a;',u('-',ref('a'),'-a'),-2,'number',['a'],[['a','/expr',0]]],
    ['const a=2;export const x=- -a;',u('-',u('-',ref('a'),'-a'),'- -a'),2,'number',['a'],[['a','/expr/expr',0]]],
    ['const a=0;export const x=-a;',u('-',ref('a'),'-a'),-0,'number',['a'],[['a','/expr',0]]],
    ['const a=2;export const x=-(-a);',u('-',g(u('-',ref('a'),'-a'),'(-a)'),'-(-a)'),2,'number',['a'],[['a','/expr/expr/expr',0]]],
    ['const a=1+2;const b=a;export const x=-b;',u('-',ref('b'),'-b'),-3,'number',['a','b'],[['b','/expr',1]],[['a','/body/1/init',0]]],
    ['const p=true;export const x=(!p);',g(u('!',ref('p'),'!p'),'(!p)'),false,'false',['p'],[['p','/expr/expr',0]]],
    ['const a=2;export const x=(-a);',g(u('-',ref('a'),'-a'),'(-a)'),-2,'number',['a'],[['a','/expr/expr',0]]],
    ['const a=2;export const x=- -(a+1);',u('-',u('-',g(b('+',ref('a'),num(1),'a+1'),'(a+1)'),'-(a+1)'),'- -(a+1)'),3,'number',['a'],[['a','/expr/expr/expr/left',0]]],
    ['const a=2;export const x=!(a<3);',u('!',g(b('<',ref('a'),num(3),'a<3'),'(a<3)'),'!(a<3)'),false,'boolean',['a'],[['a','/expr/expr/left',0]]],
  ];
  for(const [source,model,want,type,names,refs,earlier]of cases){
    const expected=evidence(names,refs,earlier),r=exact(source,model,type,expected.links,expected.facts);assert.deepEqual(r.before.diagnostics,[]);assert.deepEqual(r.after.diagnostics,[]);
    assert.ok(Object.is(value(source),want));assert.ok(Object.is(value(r.code),want));
    const d=declaration(source);assert.equal(declaration(r.code),d);assert.equal(d,`export declare const x${["false","true"].includes(type)?" =":":"} ${type};\n`);
    const prior=roundTrip(source,undefined,old);assert.equal(prior.ok,false,source);assert.equal(prior.before.ir.module.tsTrivia.topLevelUnaryInitializerSyntax,undefined,source);
    if(earlier){assert.equal(r.before.ir.module.tsTrivia.topLevelBinaryInitializerSyntax,'direct-top-level-binary-initializer-v1');assert.deepEqual(r.before.ir.body.slice(0,2),prior.before.ir.body.slice(0,2));}
  }
  const diagnostic='export const x=!true;type Z=Missing;',r=roundTrip(diagnostic,undefined,strict);assert.ok(r.ok);assert.deepEqual(raw(diagnostic),raw(r.code));assert.deepEqual(fingerprint(r.before.diagnostics),[JSON.stringify([2304,"Cannot find name 'Missing'.","Missing"])]);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
  const oldExact=['export const x=!(true);','const p=true;export const x=!(p);','const p=true;export const x=!(!(p));','const a=2;export const x=-(a);','const a=2;export const x=-(-(a));','const a=2;export const x=-((a+1));','export const x=-(1);','export const x=-1;','export const x=-0;','export const x=-1n;','export function f(a:number){return -a;}','export const x=1+2;','export const f=(a:number)=>a+1;','export const x=true?1:2;'];
  const negative=[
    'export const x=!1;','export const x=!"yes";','export const x=!null;','export const x=-(true);','export const x=-("2");','export const x=- -1;',
    'const a=2;export const x=+a;','const a=2;export const x=~a;','const a=2;export const x=-a+2;','const a=2;export const x=true?-a:2;','export const x=-(true?1:2);',
    'const f=(x:boolean)=>!x;','export const x=!true','export const x:boolean=!true;','let x=!true;',
    'export const x=!/*comment*/true;','// head\nexport const x=!true;','export const x=!true;\u00a0// tail',
    'const a=2;export const x=-(a+"two");','const a=null;export const x=!(a===null);',
    'const p=!(true);export const x=!p;','const p=true?true:false;export const x=!p;',
    'const a=1 as number;const b=a;export const x=-b;','const a:number="bad";export const x=-a;','let a=1;export const x=-a;',
    'export const x=-a;const a=1;','export const x=-x;','export const x=-missing;','const a=b;const b=a;export const x=-a;',
    'const a=1;const a=2;export const x=-a;','const a=1;export const x=-a;const a=2;',
    'function h(){return 1;}export const x=-h();','const o={n:1};export const x=-o.n;','const a=[1];export const x=-a[0];',
  ];
  for(const s of [...oldExact,...negative]){
    const current=importTypeScript(s,undefined,strict),prior=importTypeScript(s,undefined,old);
    assert.deepEqual(current,prior,s);assert.equal(current.ir?.module.tsTrivia?.topLevelUnaryInitializerSyntax,undefined,s);
    if(oldExact.includes(s))assert.ok(roundTrip(s,undefined,strict).ok,s);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:s,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),s);}
  }
  // An independently admitted earlier unary root must not widen the
  // unchanged dependency classifier, or imply full raw exactness.
  const mixed='const p=!true;export const x=!p;',mixedRead=importTypeScript(mixed,undefined,strict),mixedPrior=importTypeScript(mixed,undefined,old);
  assert.equal(mixedRead.ir.module.tsTrivia.topLevelUnaryInitializerSyntax,profile);
  assert.equal(mixedRead.ir.body[0].init.kind,'ts.grouped_unary');assert.equal(mixedRead.ir.body[1].init.kind,'unary');assert.deepEqual(mixedRead.ir.body[1],mixedPrior.ir.body[1]);assert.equal(roundTrip(mixed,undefined,strict).ok,false);
  const priorConditional='const p=true?true:false;export const x=!p;',priorConditionalRead=importTypeScript(priorConditional,undefined,strict);
  assert.equal(priorConditionalRead.ir.module.tsTrivia.topLevelConditionalInitializerSyntax,'direct-top-level-conditional-initializer-v1');assert.equal(priorConditionalRead.ir.body[1].init.kind,'unary');assert.equal(roundTrip(priorConditional,undefined,strict).ok,false);
  const doc=JSON.parse(serializeIR(importTypeScript(cases[7][0],undefined,strict).ir).code);
  for(const change of [ir=>delete ir.module.tsTrivia.topLevelUnaryInitializerSyntax,ir=>ir.module.tsTrivia.topLevelUnaryInitializerSyntax='wrong',ir=>ir.module.tsTrivia.topLevelUnaryInitializerSyntax=false,ir=>ir.body.at(-1).init.text='--a',ir=>ir.body.at(-1).init.operator='+',ir=>ir.body.at(-1).init.expr.text='-/* hidden */a',ir=>ir.body.at(-1).kind='variable',ir=>ir.body.at(-1).type='number']){
    const bad=structuredClone(doc.ir);change(bad);assert.equal(serializeIR(bad).code,null);assert.equal(emit(bad,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:bad})).ir,null);
  }
  const noOp=importTypeScript(oldExact[0],undefined,strict).ir;noOp.module.tsTrivia.topLevelUnaryInitializerSyntax=profile;assert.equal(serializeIR(noOp).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:noOp})).ir,null);
});
