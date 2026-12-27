// One shared feature-first control for ordinary FUNC-03.block-arrow only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {strictOrdinaryBlockArrowReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
const strict={sourceTrivia:'preserve'},old={...strict,[strictOrdinaryBlockArrowReadMode]:false},profile='direct-ordinary-block-arrow-v1',registered=createLira({plugins:[typescript]});
const raw=s=>triviaAstShape(compileUnit(s).file),span=(n,f)=>({start:n.getStart(f),end:n.end});
const ref=name=>({kind:'ref',name}),num=value=>({kind:'literal',type:'number',value});
const ret=value=>({op:'return',value}),constant=(name,init)=>({op:'define',kind:'constant',name,modifiers:{},init}),bin=(left,right)=>({kind:'binary',op:'+',left,right});
const link=(name,at,binding)=>({name,at,binding,capture:false}),event=(action,name,at,scope='')=>({action,name,at,scope});
function declaration(source){
  const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,strict:true,noResolve:true,skipLibCheck:true,types:[],lib:['lib.es2022.d.ts'],declaration:true,emitDeclarationOnly:true};
  const files={...librarySources(),'input.ts':source},out={};
  const host={getSourceFile:n=>files[n]!==undefined?ts.createSourceFile(n,files[n],options.target,true):undefined,getDefaultLibFileName:()=> 'lib.es2022.d.ts',getCurrentDirectory:()=>'',getCanonicalFileName:n=>n,useCaseSensitiveFileNames:()=>true,getNewLine:()=> '\n',fileExists:n=>Object.hasOwn(files,n),readFile:n=>files[n],writeFile:(n,s)=>{out[n]=s;}};
  const program=ts.createProgram(['input.ts'],options,host);assert.deepEqual(ts.getPreEmitDiagnostics(program),[]);const r=program.emit();assert.equal(r.emitSkipped,false);assert.deepEqual(r.diagnostics,[]);return out['input.d.ts'];
}
function exact(source,expected,expectedLinks,expectedFacts,expectedType){
  const r=roundTrip(source,undefined,strict),before=r.before,i=before.ir?.body.length-1,p='/body/'+i+'/init',lambda=before.ir?.body[i].init;
  assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(source),raw(r.code));assert.deepEqual(before.ir,r.after.ir);assert.deepEqual(before.links,r.after.links);assert.deepEqual(before.diagnostics,[]);assert.deepEqual(fingerprint(before.diagnostics),fingerprint(r.after.diagnostics));
  assert.equal(before.ir.module.tsTrivia.ordinaryBlockArrowSyntax,profile);
  assert.deepEqual(lambda,{kind:'lambda',receiver:'lexical',params:expected.params.map(([name,type])=>({name,type})),returns:expected.returns,body:expected.body,bareOrdinaryBlockArrowInitializer:true});
  assert.deepEqual(before.links,expectedLinks);assert.deepEqual(operations(before.ir),expectedFacts);assert.deepEqual(operations(r.after.ir),expectedFacts);
  const oldIR=structuredClone(before.ir);delete oldIR.module.tsTrivia.ordinaryBlockArrowSyntax;delete oldIR.body[i].init.bareOrdinaryBlockArrowInitializer;
  assert.deepEqual(oldIR,importTypeScript(source,undefined,old).ir);
  const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));
  assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
  const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
  function nodes(unit){
    const {file:f,checker}=unit,mapped={},refs=[],bindings=new Map();
    function binder(d,path){
      const sym=checker.getSymbolAtLocation(d.name);assert.equal(sym.valueDeclaration,d);assert.equal(sym.declarations.length,1);assert.equal(checker.getSymbolAtLocation(d.name),sym);bindings.set(d,path);
    }
    function walk(n,m,path){
      // A shared old binary still owns the actual inner BinaryExpression
      // rather than the surrounding authored parens; raw AST separately
      // proves the real group. Native prior binary nodes keep their maps.
      if(ts.isParenthesizedExpression(n)){
        assert.equal(n.getFirstToken(f).getText(f),'(');assert.equal(n.getLastToken(f).getText(f),')');assert.equal(n.expression.parent,n);
        if(m.kind==='ts.expression_group'){mapped[path]=n;mapped[path+'/open']=n.getFirstToken(f);mapped[path+'/close']=n.getLastToken(f);walk(n.expression,m.expr,path+'/expr');}
        else {assert.equal(m.kind,'binary');walk(n.expression,m,path);}return;
      }
      mapped[path]=n;
      if(ts.isBinaryExpression(n)){
        assert.equal(n.left.parent,n);assert.equal(n.right.parent,n);assert.equal(n.operatorToken.parent,n);assert.equal(n.operatorToken.getText(f),'+');
        if(m.kind==='ts.grouped_binary'){assert.equal(m.operator,'+');mapped[path+'/operator']=n.operatorToken;}else assert.equal(m.op,'+');
        walk(n.left,m.left,path+'/left');walk(n.right,m.right,path+'/right');return;
      }
      if(ts.isIdentifier(n)){
        assert.deepEqual(m,ref(n.text));const sym=checker.getSymbolAtLocation(n),d=sym.valueDeclaration;assert.equal(sym.declarations.length,1);assert.equal(sym.declarations[0],d);assert.equal(checker.getSymbolAtLocation(d.name),sym);
        assert.ok(bindings.has(d));assert.ok(d.end<n.getStart(f));refs.push(link(n.text,path,bindings.get(d)));return;
      }
      if(ts.isNumericLiteral(n))assert.deepEqual(m,num(Number(n.text)));else assert.fail('Unexpected actual leaf '+n.getText(f));
    }
    f.statements.forEach((s,j)=>{
      const model=before.ir.body[j],d=s.declarationList.declarations[0],at='/body/'+j;assert.equal(d.parent.parent,s);assert.equal(s.declarationList.declarations.length,1);assert.ok(s.declarationList.flags&ts.NodeFlags.Const);assert.equal(s.getLastToken(f).kind,ts.SyntaxKind.SemicolonToken);
      binder(d,at);assert.equal(d.name.text,model.name);mapped[at]=s;
      if(j!==i){walk(d.initializer,model.init,at+'/init');return;}
      const arrow=d.initializer;assert.ok(ts.isArrowFunction(arrow));assert.equal(arrow.parent,d);assert.equal(arrow.equalsGreaterThanToken.getText(f),'=>');assert.ok(ts.isBlock(arrow.body));assert.equal(arrow.body.parent,arrow);assert.equal(checker.getContextualType(arrow),undefined);mapped[p]=arrow;
      assert.equal(arrow.body.getFirstToken(f).getText(f),'{');assert.equal(arrow.body.getLastToken(f).getText(f),'}');assert.equal(arrow.type?.getText(f)??null,lambda.returns);
      const sig=checker.getSignatureFromDeclaration(arrow);assert.equal(sig.declaration,arrow);assert.equal(checker.getTypePredicateOfSignature(sig),undefined);assert.equal(checker.typeToString(checker.getReturnTypeOfSignature(sig)),expectedType);
      arrow.parameters.forEach((param,k)=>{const pp=p+'/params/'+k;binder(param,pp);assert.equal(sig.parameters[k].valueDeclaration,param);assert.equal(param.parent,arrow);assert.deepEqual(lambda.params[k],{name:param.name.text,type:param.type.getText(f)});mapped[pp]=param;});
      assert.equal(arrow.body.statements.length,lambda.body.length);
      arrow.body.statements.forEach((st,k)=>{
        const m=lambda.body[k],q=p+'/body/'+k;assert.equal(st.parent,arrow.body);assert.equal(st.getLastToken(f).kind,ts.SyntaxKind.SemicolonToken);mapped[q]=st;
        if(ts.isVariableStatement(st)){const v=st.declarationList.declarations[0];assert.equal(v.parent.parent,st);assert.ok(st.declarationList.flags&ts.NodeFlags.Const);assert.equal(v.name.text,m.name);binder(v,q);walk(v.initializer,m.init,q+'/init');}
        else{assert.ok(ts.isReturnStatement(st));assert.equal(st.getFirstToken(f).kind,ts.SyntaxKind.ReturnKeyword);if(st.expression)walk(st.expression,m.value,q+'/value');else assert.equal(m.value,null);}
      });
    });
    assert.deepEqual(refs,expectedLinks);return mapped;
  }
  const a=compileUnit(source),z=compileUnit(r.code),original=nodes(a),printed=nodes(z),map=out.files[0].map;
  for(const [path,n] of Object.entries(original)){const s=span(n,a.file),e=span(printed[path],z.file),m=map.find(x=>x.path===path);assert.deepEqual(before.spans[path],s,path);assert.deepEqual(r.after.spans[path],e,path);assert.deepEqual(m.source,{path,...s});assert.deepEqual({start:m.start,end:m.end},e,path);}
  for(const m of map){assert.deepEqual(m.source,{path:m.path,...before.spans[m.path]});assert.deepEqual({start:m.start,end:m.end},r.after.spans[m.path]);}
  return r;
}
function invoke(s,args){const exports={};new Function('exports',ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);return exports.f(...args);}
test('ordinary direct block arrows preserve exact lexical body ownership, primitive returns and deferred bindings',()=>{
  const X=[['x','number']],p='/body/0/init',q='/body/1/init',u='/body/2/init',b=p+'/body/0',model=(params,body,returns=null)=>({params,body,returns});
  const f=(root,tail,earlier=[])=>[...earlier,event('constant','f','/body/'+root),event('lambda','lexical','/body/'+root+'/init'),...tail];
  const rd=(name,at,scope=p)=>event('read',name,at,scope),rtn=(name,at=b,scope=p)=>event('return',name,at,scope),local=(name,at=b,scope=p)=>event('constant',name,at,scope);
  const cases=[
    ['export const f=()=>{return 1;};',model([],[ret(num(1))]),[],1,'number',[],f(0,[rtn('1')]),'() => number'],
    ['export const f=(x:number)=>{return x;};',model(X,[ret(ref('x'))]),[7],7,'number',[link('x',b+'/value',p+'/params/0')],f(0,[rd('x',b+'/value'),rtn('x')]),'(x: number) => number'],
    ['export const f=(a:number,b:number)=>{return a;};',model([['a','number'],['b','number']],[ret(ref('a'))]),[2,3],2,'number',[link('a',b+'/value',p+'/params/0')],f(0,[rd('a',b+'/value'),rtn('a')]),'(a: number, b: number) => number'],
    ['export const f=()=>{};',model([],[]),[],undefined,'void',[],f(0,[]),'() => void'],
    ['export const f=()=>{return;};',model([],[ret(null)]),[],undefined,'void',[],f(0,[rtn('')]),'() => void'],
    ['export const f=(x:number)=>{const a=x;return a;};',model(X,[constant('a',ref('x')),ret(ref('a'))]),[4],4,'number',[link('x',b+'/init',p+'/params/0'),link('a',p+'/body/1/value',b)],f(0,[local('a'),rd('x',b+'/init'),rd('a',p+'/body/1/value'),rtn('a',p+'/body/1')]),'(x: number) => number'],
    ['const a=2;export const f=()=>{return a;};',model([],[ret(ref('a'))]),[],2,'number',[link('a',q+'/body/0/value','/body/0')],f(1,[rd('a',q+'/body/0/value',q),rtn('a',q+'/body/0',q)],[event('constant','a','/body/0')]),'() => number'],
    ['export const f=(x:number):number=>{return x;};',model(X,[ret(ref('x'))],'number'),[8],8,'number',[link('x',b+'/value',p+'/params/0')],f(0,[rd('x',b+'/value'),rtn('x')]),'(x: number) => number'],
    ['export const f=():void=>{return;};',model([],[ret(null)],'void'),[],undefined,'void',[],f(0,[rtn('')]),'() => void'],
    ['export const f=(x:number)=>{return (x+1);};',model(X,[ret(bin(ref('x'),num(1)))]),[3],4,'number',[link('x',b+'/value/left',p+'/params/0')],f(0,[rd('x',b+'/value/left'),rtn('(x + 1)')]),'(x: number) => number'],
    ['const a=1+2;const b=a;export const f=(x:number)=>{const y=b;const z=y;return (x+z);};',model(X,[constant('y',ref('b')),constant('z',ref('y')),ret(bin(ref('x'),ref('z')))]),[5],8,'number',[link('a','/body/1/init','/body/0'),link('b',u+'/body/0/init','/body/1'),link('y',u+'/body/1/init',u+'/body/0'),link('x',u+'/body/2/value/left',u+'/params/0'),link('z',u+'/body/2/value/right',u+'/body/1')],f(2,[local('y',u+'/body/0',u),rd('b',u+'/body/0/init',u),local('z',u+'/body/1',u),rd('y',u+'/body/1/init',u),rd('x',u+'/body/2/value/left',u),rd('z',u+'/body/2/value/right',u),rtn('(x + z)',u+'/body/2',u)],[event('constant','a','/body/0'),event('constant','b','/body/1'),rd('a','/body/1/init','')]),'(x: number) => number'],
    ['export const f=(x:boolean):boolean=>{const y=x;return y;};',model([['x','boolean']],[constant('y',ref('x')),ret(ref('y'))],'boolean'),[false],false,'boolean',[link('x',b+'/init',p+'/params/0'),link('y',p+'/body/1/value',b)],f(0,[local('y'),rd('x',b+'/init'),rd('y',p+'/body/1/value'),rtn('y',p+'/body/1')]),'(x: boolean) => boolean'],
    ['export const f=(x:string)=>{return x;};',model([['x','string']],[ret(ref('x'))]),['hi'],'hi','string',[link('x',b+'/value',p+'/params/0')],f(0,[rd('x',b+'/value'),rtn('x')]),'(x: string) => string'],
  ];
  for(const [s,model,args,want,type,refs,facts,declType]of cases){
    const r=exact(s,model,refs,facts,type);assert.deepEqual(r.after.diagnostics,[]);assert.equal(invoke(s,args),want);assert.equal(invoke(r.code,args),want);
    const decl=declaration(s);assert.equal(declaration(r.code),decl);assert.equal(decl,`export declare const f: ${declType};\n`);
    const prior=roundTrip(s,undefined,old);assert.equal(prior.ok,false,s);assert.equal(prior.before.ir.module.tsTrivia.ordinaryBlockArrowSyntax,undefined,s);
    if(s.startsWith('const a=1+2;')){assert.equal(r.before.ir.module.tsTrivia.topLevelBinaryInitializerSyntax,'direct-top-level-binary-initializer-v1');assert.deepEqual(r.before.ir.body.slice(0,2),prior.before.ir.body.slice(0,2));}
  }
  const diagnostic=cases[0][0]+'type Z=Missing;',r=roundTrip(diagnostic,undefined,strict);assert.ok(r.ok);assert.deepEqual(raw(diagnostic),raw(r.code));assert.deepEqual(fingerprint(r.before.diagnostics),[JSON.stringify([2304,"Cannot find name 'Missing'.","Missing"])]);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
  const oldExact=['export const f=((x:number)=>{return x;});','export const f=(x:number)=>x;','export const f=(x:number)=>x+1;','export function f(x:number){return x;}'];
  const negative=[
    'export const f=(x:number)=>{return x+1;};','export const f=(a:boolean)=>{if(a){return 1;}return 2;};','export const f=(x:number)=>{return x;}', 'export const f=(x:number)=>{return x};',
    'export const f:(x:number)=>number=(x:number)=>{return x;};','export const f=async(x:number)=>{return x;};','export const f=<T>(x:T)=>{return x;};','export const f=(x?:number)=>{return x;};','export const f=(x:number=1)=>{return x;};','export const f=(...x:number[])=>{return 1;};','export const f=({x}:{x:number})=>{return x;};','export const f=(x)=>{return x;};','export const f=(x:any)=>{return x;};','export const f=(x:number):any=>{return x;};',
    'export const f=(x:number)=>{return x;const y=1;};','export const f=(x:number)=>{let y=x;return y;};','export const f=(x:number)=>{const y=x+1;return y;};','export const f=(x:number)=>{const a=b;const b=x;return a;};','export const f=(x:number)=>{const a=x;const a=1;return a;};','export const f=(x:number)=>{const a:number="bad";return a;};','export const f=(x:number)=>{return missing;};',
    'const a=2;export const f=()=>{return a;};const a=3;','export const f=()=>{return a;};const a=2;','let a=1;export const f=()=>{return a;};','const a=1 as number;const b=a;export const f=()=>{return b;};','type T=Missing;const a:T=1;export const f=()=>{return a;};',
    'function h(){return 1;}export const f=()=>{return h();};','const o={n:1};export const f=()=>{return o.n;};','function f(){const g=(x:number)=>{return x;};return g;}',
    '// head\nexport const f=()=>{return 1;};','export const f=()=>{return 1;};\u00a0// tail','export const f=()=>{return /* actual */1;};',
  ];
  for(const s of [...oldExact,...negative]){
    const current=importTypeScript(s,undefined,strict),prior=importTypeScript(s,undefined,old);assert.deepEqual(current,prior,s);assert.equal(current.ir?.module.tsTrivia?.ordinaryBlockArrowSyntax,undefined,s);
    if(oldExact.includes(s))assert.ok(roundTrip(s,undefined,strict).ok,s);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:s,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),s);}
  }
  const doc=JSON.parse(serializeIR(importTypeScript(cases[5][0],undefined,strict).ir).code);
  for(const change of [ir=>delete ir.module.tsTrivia.ordinaryBlockArrowSyntax,ir=>ir.module.tsTrivia.ordinaryBlockArrowSyntax='wrong',ir=>ir.module.tsTrivia.ordinaryBlockArrowSyntax=false,ir=>delete ir.body[0].init.bareOrdinaryBlockArrowInitializer,ir=>ir.body[0].init.bareOrdinaryBlockArrowInitializer=false,ir=>ir.body[0].init.params[0].default=num(1),ir=>ir.body[0].init.returns='string',ir=>ir.body[0].init.body[0].kind='variable',ir=>ir.body[0].init.body[1].value=ref('missing'),ir=>ir.body[0].kind='variable',ir=>ir.body[0].type='number']){
    const bad=structuredClone(doc.ir);change(bad);assert.equal(serializeIR(bad).code,null);assert.equal(emit(bad,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:bad})).ir,null);
  }
  const noOp=importTypeScript(oldExact[0],undefined,strict).ir;noOp.module.tsTrivia.ordinaryBlockArrowSyntax=profile;assert.equal(serializeIR(noOp).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:noOp})).ir,null);
});
