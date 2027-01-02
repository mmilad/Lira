// A single feature-first shared assertion for four scoped P0 operator cases.
// Immutable historical fixture modules remain byte-identical.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mts';
import {strictTopLevelBinaryInitializerReadMode,strictTopLevelConditionalInitializerReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {ts} from '../../tools/bidirectional/platform.mts';

const strict={sourceTrivia:'preserve'},old={...strict,[strictTopLevelBinaryInitializerReadMode]:false},profile='direct-top-level-binary-initializer-v1',registered=createLira({plugins:[typescript]});
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const b=(operator,left,right,text)=>({kind:'ts.grouped_binary',operator,left,right,text});
const g=(expr,text)=>({kind:'ts.expression_group',open:'(',expr,close:')',text});
const num=value=>({kind:'literal',type:'number',value});
const bool=value=>({kind:'literal',type:'boolean',value});
const ref=name=>({kind:'ref',name});
const linksFor=items=>items.map(([name,at,i])=>({name,at,binding:'/body/'+i,capture:false}));
function exact(source,expected,expectedLinks,expectedFacts,expectedType){
  const r=roundTrip(source,undefined,strict),before=r.before;
  assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(source),raw(r.code));assert.deepEqual(before.ir,r.after.ir);assert.deepEqual(before.links,r.after.links);assert.deepEqual(fingerprint(before.diagnostics),fingerprint(r.after.diagnostics));
  assert.equal(before.ir.module.tsTrivia.topLevelBinaryInitializerSyntax,profile);assert.deepEqual(before.ir.body.at(-1).init,expected);
  assert.deepEqual(before.links,expectedLinks);assert.deepEqual(operations(before.ir),expectedFacts);assert.deepEqual(operations(r.after.ir),expectedFacts);
  const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));
  assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
  const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
  function nodes(unit){
    const {file:f,checker}=unit,mapped={},refs=[];
    function walk(n,m,path){
      mapped[path]=n;
      if(ts.isParenthesizedExpression(n)){
        assert.equal(m.kind,'ts.expression_group');assert.equal(n.expression.parent,n);assert.equal(n.getText(f),m.text);
        mapped[path+'/open']=n.getFirstToken(f);mapped[path+'/close']=n.getLastToken(f);walk(n.expression,m.expr,path+'/expr');return;
      }
      if(ts.isBinaryExpression(n)){
        assert.equal(m.kind,'ts.grouped_binary');assert.equal(n.operatorToken.getText(f),m.operator);assert.equal(n.getText(f),m.text);assert.equal(n.left.parent,n);assert.equal(n.right.parent,n);
        mapped[path+'/operator']=n.operatorToken;walk(n.left,m.left,path+'/left');walk(n.right,m.right,path+'/right');return;
      }
      if(ts.isIdentifier(n)){
        assert.deepEqual(m,ref(n.text));const symbol=checker.getSymbolAtLocation(n),d=symbol.valueDeclaration;assert.equal(symbol.declarations.length,1);assert.equal(symbol.declarations[0],d);assert.equal(checker.getSymbolAtLocation(d.name),symbol);assert.ok(d.end<n.getStart(f));
        const binding=f.statements.indexOf(d.parent.parent);assert.ok(binding>=0);assert.ok(d.parent.flags&ts.NodeFlags.Const);refs.push({name:n.text,at:path,binding:'/body/'+binding,capture:false});return;
      }
      if(ts.isNumericLiteral(n))assert.deepEqual(m,num(Number(n.text)));
      else if(n.kind===ts.SyntaxKind.TrueKeyword||n.kind===ts.SyntaxKind.FalseKeyword)assert.deepEqual(m,bool(n.kind===ts.SyntaxKind.TrueKeyword));
      else assert.fail('Unexpected actual leaf '+n.getText(f));
    }
    f.statements.forEach((s,i)=>{
      if(!ts.isVariableStatement(s))return;const d=s.declarationList.declarations[0],p='/body/'+i,model=before.ir.body[i];assert.equal(d.parent.parent,s);assert.equal(s.declarationList.declarations.length,1);assert.ok(s.declarationList.flags&ts.NodeFlags.Const);assert.equal(s.getLastToken(f).kind,ts.SyntaxKind.SemicolonToken);
      const symbol=checker.getSymbolAtLocation(d.name);assert.equal(symbol.valueDeclaration,d);assert.equal(symbol.declarations.length,1);assert.equal(d.name.text,model.name);
      mapped[p]=s;walk(d.initializer,model.init,p+'/init');
      if(i===before.ir.body.length-1||d.name.text==='x')assert.equal(checker.typeToString(checker.getTypeAtLocation(d.name)),expectedType);
    });
    assert.deepEqual(refs,expectedLinks);return mapped;
  }
  const a=compileUnit(source),z=compileUnit(r.code),original=nodes(a),printed=nodes(z),map=out.files[0].map;
  for(const [path,n] of Object.entries(original)){
    const s=span(n,a.file),e=span(printed[path],z.file),m=map.find(x=>x.path===path);assert.deepEqual(before.spans[path],s,path);assert.deepEqual(r.after.spans[path],e,path);assert.deepEqual(m.source,{path,...s});assert.deepEqual({start:m.start,end:m.end},e);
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
function value(s){const exports={};new Function('exports',ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);return exports.x;}
const constant=(name,i)=>({action:'constant',name,at:'/body/'+i,scope:''}),read=(name,at,conditional=false)=>({action:'read',name,at,scope:'',...(conditional?{conditional:true}:{})});

test('ordinary top-level const binary initializers preserve actual precedence, primitive bindings and authored groups',()=>{
  const x=constant('x',0),a=constant('a',0),ax=constant('x',1),p='/body/1/init';
  const cases=[
    ['export const x=1+2;',b('+',num(1),num(2),'1+2'),3,'number',[],[x]],
    ['export const x=1+2*3;',b('+',num(1),b('*',num(2),num(3),'2*3'),'1+2*3'),7,'number',[],[x]],
    ['export const x=(1+2)*3;',b('*',g(b('+',num(1),num(2),'1+2'),'(1+2)'),num(3),'(1+2)*3'),9,'number',[],[x]],
    ['export const x=8-(3-1);',b('-',num(8),g(b('-',num(3),num(1),'3-1'),'(3-1)'),'8-(3-1)'),6,'number',[],[x]],
    ['export const x=8-3-1;',b('-',b('-',num(8),num(3),'8-3'),num(1),'8-3-1'),4,'number',[],[x]],
    ['const a=2;export const x=a+3;',b('+',ref('a'),num(3),'a+3'),5,'number',linksFor([['a',p+'/left',0]]),[a,ax,read('a',p+'/left')]],
    ['const a=2;export const x=a*a+1;',b('+',b('*',ref('a'),ref('a'),'a*a'),num(1),'a*a+1'),5,'number',linksFor([['a',p+'/left/left',0],['a',p+'/left/right',0]]),[a,ax,read('a',p+'/left/left'),read('a',p+'/left/right')]],
    ['export const x=true&&false;',b('&&',bool(true),bool(false),'true&&false'),false,'false',[],[x]],
    ['export const x=1<2;',b('<',num(1),num(2),'1<2'),true,'boolean',[],[x]],
    ['const a:number=2;export const x=a===2;',b('===',ref('a'),num(2),'a===2'),true,'boolean',linksFor([['a',p+'/left',0]]),[a,ax,read('a',p+'/left')]],
    ['const a=1+2;const b=a;export const x=b*2;',b('*',ref('b'),num(2),'b*2'),6,'number',linksFor([['a','/body/1/init',0],['b','/body/2/init/left',1]]),[a,constant('b',1),read('a','/body/1/init'),constant('x',2),read('b','/body/2/init/left')]],
    ['const a:boolean=true;const b:boolean=false;export const x=a&&b;',b('&&',ref('a'),ref('b'),'a&&b'),false,'false',linksFor([['a','/body/2/init/left',0],['b','/body/2/init/right',1]]),[a,constant('b',1),constant('x',2),read('a','/body/2/init/left'),read('b','/body/2/init/right',true)]],
  ];
  for(const [source,model,want,type,links,facts]of cases){
    const r=exact(source,model,links,facts,type);assert.deepEqual(r.before.diagnostics,[]);assert.deepEqual(r.after.diagnostics,[]);
    assert.equal(value(source),want);assert.equal(value(r.code),want);
    const d=declaration(source);assert.equal(declaration(r.code),d);assert.equal(d,type==='false'?'export declare const x = false;\n':`export declare const x: ${type};\n`);
    assert.equal(importTypeScript(source,undefined,old).ir.module.tsTrivia.topLevelBinaryInitializerSyntax,undefined);
    assert.equal(roundTrip(source,undefined,old).ok,false);
  }
  // Earlier unique immutable dependency and actual lexical scope, not a
  // synthetic call-evaluation/short-circuit runtime mechanism assertion.
  const mixed='export const x=1+2;type Z=Missing;',r=roundTrip(mixed,undefined,strict);
  assert.ok(r.ok);assert.deepEqual(raw(mixed),raw(r.code));assert.equal(r.before.ir.module.tsTrivia.topLevelBinaryInitializerSyntax,profile);assert.deepEqual(fingerprint(r.before.diagnostics),[JSON.stringify([2304,"Cannot find name 'Missing'.","Missing"])]);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
  // Actual line breaks separate the later unrelated comment from this
  // initializer; the reserved first module marker remains writer metadata.
  for(const newline of ['\r\n','\u2028','\u2029']){
    const source='// module input\nexport const x=1+2;'+newline+'// unrelated'+newline+'function f(){}',later=roundTrip(source,undefined,strict);
    assert.ok(later.ok,JSON.stringify(later.errors));assert.equal(later.before.ir.module.tsTrivia.topLevelBinaryInitializerSyntax,profile);assert.deepEqual(raw(source),raw(later.code));assert.deepEqual(later.before.ir,later.after.ir);
  }
  const oldExact=['export const x=(1+2);','const a=2;export const x=(a+3);','export const x=1+2,y=3;','export const x=(1+(2*3));','export function f(x:number,y:number,z:number){return x+y*z;}','export function f(x:number){const y=x+1;return y;}'];
  const negative=[
    'export const x=1+2','export const x:number=1+2;','export let x=1+2;', 'export const x=1+/* actual */2;',
    '// head\nexport const x=1+2;','export const x=1+2; // tail','const a=1; /* head */ export const x=a+2;',
    ...["\u00a0","\v","\f","\uFEFF"].map(space=>"export const x=1+2;"+space+"// tail"),
    'let a=1;export const x=a+2;','export const x=a+2;const a=1;','export const x=x+2;','export const x=missing+2;',
    'const a=2;const a=3;export const x=a+2;','const a=2;export const x=a+2;const a=3;',
    'const a:number="bad";export const x=a+2;','type T=Missing;const a:T=1;export const x=a+2;',
    'const a=1 as number;const b=a;export const x=b+2;','const a:number="bad";const b=a;export const x=b+2;',
    'const obj={a:1};export const x=obj.a+2;','const xs=[1];export const x=xs[0]+2;','function f(){return 1;} export const x=f()+2;',
    'export const x=1+-2;','export const x=true?1:2;','export const x=1**2;','export const x=1==2;',
    'const f=()=>1+2;','export const x=1+"a";','export const x=0x1+2;',
  ];
  for(const s of [...oldExact,...negative]){
    // Preserve the actual packet1 negative under the genuine old conditional
    // reader mode. The now-proved literal is a current positive in packet2.
    const packet1=s==='export const x=true?1:2;'?{[strictTopLevelConditionalInitializerReadMode]:false}:{};
    const current=importTypeScript(s,undefined,{...strict,...packet1}),prior=importTypeScript(s,undefined,{...old,...packet1});assert.deepEqual(current,prior,s);assert.equal(current.ir?.module.tsTrivia?.topLevelBinaryInitializerSyntax,undefined,s);
    if(oldExact.includes(s))assert.ok(roundTrip(s,undefined,strict).ok,s);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:s,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),s);}
  }
  const doc=JSON.parse(serializeIR(importTypeScript(cases[2][0],undefined,strict).ir).code);
  for(const change of [ir=>delete ir.module.tsTrivia.topLevelBinaryInitializerSyntax,ir=>ir.module.tsTrivia.topLevelBinaryInitializerSyntax='wrong',ir=>ir.module.tsTrivia.topLevelBinaryInitializerSyntax=false,ir=>ir.body[0].init.text='(1+2)*4',ir=>ir.body[0].init.operator='+',ir=>ir.body[0].init.left.open='[',ir=>ir.body[0].init.left.expr.text='1+/* hidden */2',ir=>ir.body[0].kind='variable',ir=>ir.body[0].type='number']){
    const bad=structuredClone(doc.ir);change(bad);assert.equal(serializeIR(bad).code,null);assert.equal(emit(bad,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:bad})).ir,null);
  }
  const noOp=importTypeScript('export const x=(1+2);',undefined,strict).ir;noOp.module.tsTrivia.topLevelBinaryInitializerSyntax=profile;assert.equal(serializeIR(noOp).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:noOp})).ir,null);
});
