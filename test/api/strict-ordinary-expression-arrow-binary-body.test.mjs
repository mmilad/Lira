// A single feature-first shared assertion for FUNC-03 / EXPR-01 native
// binary arrow bodies. Actual primitive binding and type proof, not a
// general callable/precedence/side-effect language.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {strictOrdinaryExpressionArrowBodyReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
const strict={sourceTrivia:'preserve'},old={...strict,[strictOrdinaryExpressionArrowBodyReadMode]:false},profile='ordinary-expression-arrow-binary-body-v1',registered=createLira({plugins:[typescript]});
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const b=(operator,left,right,text)=>({kind:'ts.grouped_binary',operator,left,right,text});
const g=(expr,text)=>({kind:'ts.expression_group',open:'(',expr,close:')',text});
const ref=name=>({kind:'ref',name}),num=value=>({kind:'literal',type:'number',value}),str=value=>({kind:'literal',type:'string',value});
const link=(name,at,binding)=>({name,at,binding,capture:false}),constant=(name,i)=>({action:'constant',name,at:'/body/'+i,scope:''}),read=(name,at,scope,conditional=false)=>({action:'read',name,at,scope,...(conditional?{conditional:true}:{})});
const local=(name,path,i,root=0)=>link(name,`/body/${root}/init/expression${path}`,`/body/${root}/init/params/${i}`);
const capture=(name,path,binding,root)=>link(name,`/body/${root}/init/expression${path}`,`/body/${binding}`);
function facts(name,root,links,earlier=[],conditionalLast=false){
  const path='/body/'+root+'/init';return [...earlier,constant(name,root),{action:'lambda',name:'lexical',at:path,scope:''},...links.map((l,i)=>read(l.name,l.at,path,conditionalLast&&i===links.length-1)),{action:'return',name:'expression',at:path,scope:path}];
}
function declaration(source){
  const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,strict:true,noResolve:true,skipLibCheck:true,types:[],lib:['lib.es2022.d.ts'],declaration:true,emitDeclarationOnly:true};
  const files={...librarySources(),'input.ts':source},out={};
  const host={getSourceFile:n=>files[n]!==undefined?ts.createSourceFile(n,files[n],options.target,true):undefined,getDefaultLibFileName:()=> 'lib.es2022.d.ts',getCurrentDirectory:()=>'',getCanonicalFileName:n=>n,useCaseSensitiveFileNames:()=>true,getNewLine:()=> '\n',fileExists:n=>Object.hasOwn(files,n),readFile:n=>files[n],writeFile:(n,s)=>{out[n]=s;}};
  const program=ts.createProgram(['input.ts'],options,host);assert.deepEqual(ts.getPreEmitDiagnostics(program),[]);const r=program.emit();assert.equal(r.emitSkipped,false);assert.deepEqual(r.diagnostics,[]);return out['input.d.ts'];
}
function exact(source,expected,expectedLinks,expectedFacts,expectedType,bare=true){
  const r=roundTrip(source,undefined,strict),before=r.before,i=before.ir?.body.length-1,p='/body/'+i+'/init',lambda=before.ir?.body[i].init;
  assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(source),raw(r.code));assert.deepEqual(before.ir,r.after.ir);assert.deepEqual(before.links,r.after.links);assert.deepEqual(fingerprint(before.diagnostics),fingerprint(r.after.diagnostics));
  assert.equal(before.ir.module.tsTrivia.ordinaryExpressionArrowBodySyntax,profile);assert.equal(before.ir.module.tsTrivia.ordinaryExpressionArrowSyntax,bare?'direct-ordinary-expression-arrow-v1':undefined);assert.equal(lambda.bareOrdinaryExpressionArrowInitializer,bare?true:undefined);assert.deepEqual(lambda.expression,expected);assert.equal(lambda.receiver,'lexical');assert.equal(lambda.returns,null);
  assert.deepEqual(before.links,expectedLinks);assert.deepEqual(operations(before.ir),expectedFacts);assert.deepEqual(operations(r.after.ir),expectedFacts);
  const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));
  assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
  const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
  function nodes(unit){
    const {file:f,checker}=unit,mapped={},refs=[];
    function walk(n,m,path,arrow){
      mapped[path]=n;
      if(ts.isParenthesizedExpression(n)){assert.equal(m.kind,'ts.expression_group');assert.equal(n.expression.parent,n);assert.equal(n.getText(f),m.text);mapped[path+'/open']=n.getFirstToken(f);mapped[path+'/close']=n.getLastToken(f);walk(n.expression,m.expr,path+'/expr',arrow);return;}
      if(ts.isBinaryExpression(n)){assert.equal(m.kind,'ts.grouped_binary');assert.equal(n.operatorToken.getText(f),m.operator);assert.equal(n.getText(f),m.text);assert.equal(n.left.parent,n);assert.equal(n.right.parent,n);mapped[path+'/operator']=n.operatorToken;walk(n.left,m.left,path+'/left',arrow);walk(n.right,m.right,path+'/right',arrow);return;}
      if(ts.isIdentifier(n)){
        assert.deepEqual(m,ref(n.text));const symbol=checker.getSymbolAtLocation(n),d=symbol.valueDeclaration;assert.equal(symbol.declarations.length,1);assert.equal(symbol.declarations[0],d);assert.equal(checker.getSymbolAtLocation(d.name),symbol);
        const j=arrow?.parameters.indexOf(d);
        if(j>=0){assert.equal(d.parent,arrow);refs.push(link(n.text,path,p+'/params/'+j));}
        else{assert.ok(d.end<n.getStart(f));const binding=f.statements.indexOf(d.parent.parent);assert.ok(binding>=0);assert.ok(d.parent.flags&ts.NodeFlags.Const);refs.push(link(n.text,path,'/body/'+binding));}return;
      }
      if(ts.isNumericLiteral(n))assert.deepEqual(m,num(Number(n.text)));else if(ts.isStringLiteral(n))assert.deepEqual(m,str(n.text));else assert.fail('Unexpected actual leaf '+n.getText(f));
    }
    f.statements.forEach((s,j)=>{
      const model=before.ir.body[j],d=s.declarationList.declarations[0],at='/body/'+j;assert.equal(d.parent.parent,s);assert.equal(s.declarationList.declarations.length,1);assert.ok(s.declarationList.flags&ts.NodeFlags.Const);assert.equal(s.getLastToken(f).kind,ts.SyntaxKind.SemicolonToken);
      const symbol=checker.getSymbolAtLocation(d.name);assert.equal(symbol.valueDeclaration,d);assert.equal(symbol.declarations.length,1);assert.equal(d.name.text,model.name);mapped[at]=s;
      if(j!==i){walk(d.initializer,model.init,at+'/init');return;}
      const root=d.initializer,arrow=bare?root:root.expression;assert.equal(bare?ts.isArrowFunction(root):ts.isParenthesizedExpression(root),true);assert.ok(ts.isArrowFunction(arrow));assert.equal(arrow.parent,bare?d:root);assert.equal(arrow.equalsGreaterThanToken.getText(f),'=>');assert.equal(arrow.body.parent,arrow);assert.equal(checker.getContextualType(arrow),undefined);mapped[p]=arrow;
      const sig=checker.getSignatureFromDeclaration(arrow);assert.equal(sig.declaration,arrow);assert.equal(checker.getTypePredicateOfSignature(sig),undefined);assert.equal(checker.typeToString(checker.getReturnTypeOfSignature(sig)),expectedType);
      arrow.parameters.forEach((param,k)=>{const s=checker.getSymbolAtLocation(param.name);assert.equal(s.valueDeclaration,param);assert.equal(sig.parameters[k].valueDeclaration,param);assert.equal(param.parent,arrow);assert.deepEqual(lambda.params[k],{name:param.name.text,type:param.type.getText(f)});mapped[p+'/params/'+k]=param;});
      walk(arrow.body,lambda.expression,p+'/expression',arrow);
    });
    assert.deepEqual(refs,expectedLinks);return mapped;
  }
  const a=compileUnit(source),z=compileUnit(r.code),original=nodes(a),printed=nodes(z),map=out.files[0].map;
  for(const [path,n] of Object.entries(original)){const s=span(n,a.file),e=span(printed[path],z.file),m=map.find(x=>x.path===path);assert.deepEqual(before.spans[path],s,path);assert.deepEqual(r.after.spans[path],e,path);assert.deepEqual(m.source,{path,...s});assert.deepEqual({start:m.start,end:m.end},e);}
  for(const m of map){assert.deepEqual(m.source,{path:m.path,...before.spans[m.path]});assert.deepEqual({start:m.start,end:m.end},r.after.spans[m.path]);}
  return r;
}
function invoke(s,args){const exports={};new Function('exports',ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);return exports.f(...args);}

test('ordinary expression arrows preserve exact primitive binary bodies, authored groups and lexical binding',()=>{
  const x1=b('+',ref('x'),num(1),'x+1'),single=[local('x','/left',0)],triple=[local('a','/left',0),local('b','/right/left',1),local('c','/right/right',2)];
  const cases=[
    ['export const f=(x:number)=>x+1;',x1,[2],3,'number',single],
    ['export const f=((x:number)=>x+1);',x1,[2],3,'number',single,0,[],false],
    ['export const f=(a:number,b:number,c:number)=>a+b*c;',b('+',ref('a'),b('*',ref('b'),ref('c'),'b*c'),'a+b*c'),[2,3,4],14,'number',triple],
    ['export const f=(a:number,b:number,c:number)=>(a+b)*c;',b('*',g(b('+',ref('a'),ref('b'),'a+b'),'(a+b)'),ref('c'),'(a+b)*c'),[2,3,4],20,'number',[local('a','/left/expr/left',0),local('b','/left/expr/right',1),local('c','/right',2)]],
    ['export const f=(a:number,b:number,c:number)=>a-(b-c);',b('-',ref('a'),g(b('-',ref('b'),ref('c'),'b-c'),'(b-c)'),'a-(b-c)'),[8,3,1],6,'number',[local('a','/left',0),local('b','/right/expr/left',1),local('c','/right/expr/right',2)]],
    ['export const f=(a:number,b:number,c:number)=>a-b-c;',b('-',b('-',ref('a'),ref('b'),'a-b'),ref('c'),'a-b-c'),[8,3,1],4,'number',[local('a','/left/left',0),local('b','/left/right',1),local('c','/right',2)]],
    ['export const f=(x:number)=>x<2;',b('<',ref('x'),num(2),'x<2'),[1],true,'boolean',single],
    ['export const f=(a:boolean,b:boolean)=>a&&b;',b('&&',ref('a'),ref('b'),'a&&b'),[true,false],false,'boolean',[local('a','/left',0),local('b','/right',1)],0,[],true,true],
    ['export const f=(a:boolean,b:boolean)=>a||b;',b('||',ref('a'),ref('b'),'a||b'),[false,true],true,'boolean',[local('a','/left',0),local('b','/right',1)],0,[],true,true],
    ['export const f=()=>1+2;',b('+',num(1),num(2),'1+2'),[],3,'number',[]],
    ['const offset=2;export const f=(x:number)=>x+offset;',b('+',ref('x'),ref('offset'),'x+offset'),[3],5,'number',[local('x','/left',0,1),capture('offset','/right',0,1)],1,[constant('offset',0)]],
    ['const offset=1+2;const other=offset;export const f=()=>other*2;',b('*',ref('other'),num(2),'other*2'),[],6,'number',[capture('other','/left',1,2)],2,[constant('offset',0),constant('other',1),read('offset','/body/1/init','')]],
    ['export const f=(x:number)=>(x+1)*2;',b('*',g(x1,'(x+1)'),num(2),'(x+1)*2'),[3],8,'number',[local('x','/left/expr/left',0)]],
    ['export const f=(x:string)=>x+"!";',b('+',ref('x'),str('!'),'x+"!"'),['hi'],'hi!','string',single],
  ];
  for(const [s,model,args,want,type,bodyLinks,root=0,earlier=[],bare=true,conditional=false]of cases){
    const refs=root===2?[link('offset','/body/1/init','/body/0'),...bodyLinks]:bodyLinks;
    const r=exact(s,model,refs,facts('f',root,bodyLinks,earlier,conditional),type,bare);
    assert.deepEqual(r.before.diagnostics,[]);assert.deepEqual(r.after.diagnostics,[]);assert.equal(invoke(s,args),want);assert.equal(invoke(r.code,args),want);
    const decl=declaration(s);assert.equal(declaration(r.code),decl);assert.ok(decl.endsWith(`=> ${type};\n`),decl);
    const prior=roundTrip(s,undefined,old);assert.equal(prior.ok,false,s);assert.equal(prior.before.ir.module.tsTrivia.ordinaryExpressionArrowBodySyntax,undefined,s);
    if(root===2){assert.equal(r.before.ir.module.tsTrivia.topLevelBinaryInitializerSyntax,'direct-top-level-binary-initializer-v1');assert.deepEqual(r.before.ir.body.slice(0,2),prior.before.ir.body.slice(0,2));}
  }
  // The earlier nonexported negative in LIRA-193 now progresses through
  // this separate mode, not the existing function-body exprSyntax profile.
  const localSource='const f=(a:number)=>a+1;',localCurrent=roundTrip(localSource,undefined,strict);assert.ok(localCurrent.ok);assert.equal(localCurrent.before.ir.module.tsTrivia.ordinaryExpressionArrowBodySyntax,profile);assert.equal(localCurrent.before.ir.module.tsTrivia.exprSyntax,undefined);assert.deepEqual(raw(localSource),raw(localCurrent.code));assert.equal(roundTrip(localSource,undefined,old).ok,false);
  const diagnostic='export const f=(x:number)=>x+1;type Z=Missing;',r=roundTrip(diagnostic,undefined,strict);assert.ok(r.ok);assert.deepEqual(raw(diagnostic),raw(r.code));assert.deepEqual(fingerprint(r.before.diagnostics),[JSON.stringify([2304,"Cannot find name 'Missing'.","Missing"])]);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
  const predicate='export const f=(x:number)=>x===2;',unit=compileUnit(predicate),a=unit.file.statements[0].declarationList.declarations[0].initializer;assert.equal(unit.checker.getTypePredicateOfSignature(unit.checker.getSignatureFromDeclaration(a)).parameterName,'x');
  const oldExact=['export const f=(x:number)=>(x+1);','export const f=((x:number)=>(x+1));','export const f=((a:number,b:number,c:number)=>(a+(b*c)));','export const f=(x:number)=>x;','export const x=1+2;','export function f(x:number){return x+1;}'];
  const negative=[predicate,'export const f=(x:number)=>x!==2;','export const f=(a:number,b:number,c:number)=>(a+(b*c));','export const f=(((x:number)=>x+1));','export const f=(x:number)=>x+1','export const f:(x:number)=>number=(x:number)=>x+1;',
    'export const f=async(x:number)=>x+1;','export const f=<T>(x:T)=>1+2;','export const f=(x:number=1)=>x+1;','export const f=(...x:number[])=>1+2;','export const f=({x}:{x:number})=>x+1;','export const f=(x)=>x+1;','export const f=(x?:number)=>x+1;','export const f=(x:number):number=>x+1;','export const f=(x:number)=>{return x+1;};','function f(){const g=(x:number)=>x+1;return g;}',
    'type T=Missing;export const f=(x:T)=>x+1;','type T=number;type T=string;export const f=(x:T)=>x+1;','let a=1;export const f=(x:number)=>x+a;','const a:number="bad";export const f=(x:number)=>x+a;','export const f=(x:number)=>x+a;const a=1;','const a=1 as number;const b=a;export const f=(x:number)=>x+b;','const a=b;const b=a;export const f=(x:number)=>x+a;',
    'export const f=(x:number)=>x+missing;','export const f=(x:number,x:string)=>x+1;','function h(x:number){return x;}export const f=(x:number)=>h(x)+1;','const obj={a:1};export const f=(x:number)=>x+obj.a;','const xs=[1];export const f=(x:number)=>x+xs[0];','export const f=(x:number)=>x+"!";','export const f=(x:number)=>x**2;','export const f=(x:number)=>x+-1;','export const f=(x:number)=>x?1:2;',
    '// head\nexport const f=(x:number)=>x+1;','export const f=(x:number)=>x+1;\u00a0// tail','export const f=(x:number)=>x+/* actual */1;'];
  for(const s of [...oldExact,...negative]){
    const current=importTypeScript(s,undefined,strict),prior=importTypeScript(s,undefined,old);assert.deepEqual(current,prior,s);assert.equal(current.ir?.module.tsTrivia?.ordinaryExpressionArrowBodySyntax,undefined,s);if(oldExact.includes(s))assert.ok(roundTrip(s,undefined,strict).ok,s);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:s,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),s);}
  }
  const doc=JSON.parse(serializeIR(importTypeScript(cases[3][0],undefined,strict).ir).code);
  for(const change of [ir=>delete ir.module.tsTrivia.ordinaryExpressionArrowBodySyntax,ir=>ir.module.tsTrivia.ordinaryExpressionArrowBodySyntax='wrong',ir=>ir.module.tsTrivia.ordinaryExpressionArrowBodySyntax=false,ir=>ir.body[0].init.expression.text='(a+b)*4',ir=>ir.body[0].init.expression.operator='+',ir=>ir.body[0].init.expression.left.open='[',ir=>ir.body[0].init.expression.left.expr.text='a+/* hidden */b',ir=>ir.body[0].kind='variable',ir=>ir.body[0].type='number',ir=>delete ir.body[0].init.bareOrdinaryExpressionArrowInitializer]){
    const bad=structuredClone(doc.ir);change(bad);assert.equal(serializeIR(bad).code,null);assert.equal(emit(bad,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:bad})).ir,null);
  }
  const noOp=importTypeScript(oldExact[0],undefined,strict).ir;noOp.module.tsTrivia.ordinaryExpressionArrowBodySyntax=profile;assert.equal(serializeIR(noOp).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:noOp})).ir,null);
});
