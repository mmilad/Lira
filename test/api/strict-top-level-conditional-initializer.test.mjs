// A single feature-first shared assertion for native EXPR-01.conditional.
// This pure primitive initializer lane does not prove runtime side effects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {strictTopLevelConditionalInitializerReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
const strict={sourceTrivia:'preserve'},old={...strict,[strictTopLevelConditionalInitializerReadMode]:false},profile='direct-top-level-conditional-initializer-v1',registered=createLira({plugins:[typescript]});
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const c=(condition,then,otherwise,text)=>({kind:'ts.grouped_conditional',condition,question:'?',then,colon:':',else:otherwise,text});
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
  assert.equal(before.ir.module.tsTrivia.topLevelConditionalInitializerSyntax,profile);assert.deepEqual(before.ir.body.at(-1).init,expected);assert.deepEqual(before.links,expectedLinks);assert.deepEqual(operations(before.ir),expectedFacts);assert.deepEqual(operations(r.after.ir),expectedFacts);
  const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));
  assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
  const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
  function nodes(unit){
    const {file:f,checker}=unit,mapped={},refs=[];
    function walk(n,m,path){
      mapped[path]=n;
      if(ts.isParenthesizedExpression(n)){assert.equal(m.kind,'ts.expression_group');assert.equal(n.expression.parent,n);assert.equal(n.getText(f),m.text);mapped[path+'/open']=n.getFirstToken(f);mapped[path+'/close']=n.getLastToken(f);walk(n.expression,m.expr,path+'/expr');return;}
      if(ts.isConditionalExpression(n)){
        assert.equal(m.kind,'ts.grouped_conditional');assert.equal(n.getText(f),m.text);assert.equal(n.questionToken.getText(f),'?');assert.equal(n.colonToken.getText(f),':');assert.ok([n.condition,n.questionToken,n.whenTrue,n.colonToken,n.whenFalse].every(x=>x.parent===n));
        mapped[path+'/question']=n.questionToken;mapped[path+'/colon']=n.colonToken;walk(n.condition,m.condition,path+'/condition');walk(n.whenTrue,m.then,path+'/then');walk(n.whenFalse,m.else,path+'/else');return;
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

test('ordinary top-level const conditionals preserve actual nested branches, homogeneous inference and authored groups',()=>{
  const cases=[
    ['export const x=true?1:2;',c(bool(true),num(1),num(2),'true?1:2'),1,'1 | 2',[],[]],
    ['export const x=false?1:2;',c(bool(false),num(1),num(2),'false?1:2'),2,'1 | 2',[],[]],
    ['const cond:boolean=true;export const x=cond?1:2;',c(ref('cond'),num(1),num(2),'cond?1:2'),1,'1 | 2',['cond'],[['cond','/condition',0]]],
    ['const cond=false;export const x=cond?"yes":"no";',c(ref('cond'),str('yes'),str('no'),'cond?"yes":"no"'),'no','"yes" | "no"',['cond'],[['cond','/condition',0]]],
    ['const c=true;export const x=c?true:false;',c(ref('c'),bool(true),bool(false),'c?true:false'),true,'boolean',['c'],[['c','/condition',0]]],
    ['const a=2;export const x=a<3?10:20;',c(b('<',ref('a'),num(3),'a<3'),num(10),num(20),'a<3?10:20'),10,'10 | 20',['a'],[['a','/condition/left',0]]],
    ['const a=2;export const x=a<3?a+1:a-1;',c(b('<',ref('a'),num(3),'a<3'),b('+',ref('a'),num(1),'a+1'),b('-',ref('a'),num(1),'a-1'),'a<3?a+1:a-1'),3,'number',['a'],[['a','/condition/left',0],['a','/then/left',0,true],['a','/else/left',0,true]]],
    ['const a=1;const b=2;const c:boolean=true;export const x=c?a:b;',c(ref('c'),ref('a'),ref('b'),'c?a:b'),1,'1 | 2',['a','b','c'],[['c','/condition',2],['a','/then',0,true],['b','/else',1,true]]],
    ['const a=true;const b=false;export const x=a?1:b?2:3;',c(ref('a'),num(1),c(ref('b'),num(2),num(3),'b?2:3'),'a?1:b?2:3'),1,'1 | 2 | 3',['a','b'],[['a','/condition',0],['b','/else/condition',1,true]]],
    ['const a=true;const b=false;export const x=a?(b?1:2):3;',c(ref('a'),g(c(ref('b'),num(1),num(2),'b?1:2'),'(b?1:2)'),num(3),'a?(b?1:2):3'),2,'1 | 2 | 3',['a','b'],[['a','/condition',0],['b','/then/expr/condition',1,true]]],
    ['const a=true;const b=false;export const x=(a?1:b?2:3);',g(c(ref('a'),num(1),c(ref('b'),num(2),num(3),'b?2:3'),'a?1:b?2:3'),'(a?1:b?2:3)'),1,'1 | 2 | 3',['a','b'],[['a','/expr/condition',0],['b','/expr/else/condition',1,true]]],
    ['const a=true;const b=false;export const x=(a&&b)?a:b;',c(g(b('&&',ref('a'),ref('b'),'a&&b'),'(a&&b)'),ref('a'),ref('b'),'(a&&b)?a:b'),false,'boolean',['a','b'],[['a','/condition/expr/left',0],['b','/condition/expr/right',1,true],['a','/then',0,true],['b','/else',1,true]]],
    ['const n=1+2;const m=n;export const x=m<4?m+1:m-1;',c(b('<',ref('m'),num(4),'m<4'),b('+',ref('m'),num(1),'m+1'),b('-',ref('m'),num(1),'m-1'),'m<4?m+1:m-1'),4,'number',['n','m'],[['m','/condition/left',1],['m','/then/left',1,true],['m','/else/left',1,true]],[['n','/body/1/init',0]]],
    ['const p:boolean=true;const q:boolean=false;export const x=p?q?1:2:3;',c(ref('p'),c(ref('q'),num(1),num(2),'q?1:2'),num(3),'p?q?1:2:3'),2,'1 | 2 | 3',['p','q'],[['p','/condition',0],['q','/then/condition',1,true]]],
  ];
  for(const [source,model,want,type,names,refs,earlier]of cases){
    const expected=evidence(names,refs,earlier),r=exact(source,model,type,expected.links,expected.facts);assert.deepEqual(r.before.diagnostics,[]);assert.deepEqual(r.after.diagnostics,[]);
    assert.equal(value(source),want);assert.equal(value(r.code),want);
    // TS5.9.3 reports a literal union at the actual const declaration but
    // its declaration-only emitter widens that union. Preserve and assert
    // these separately observed compiler results, not a guessed equality.
    const declaredType={"1 | 2":"number","10 | 20":"number","1 | 2 | 3":"number",'"yes" | "no"':"string",number:"number",boolean:"boolean"}[type];
    const d=declaration(source);assert.ok(declaredType);assert.equal(declaration(r.code),d);assert.equal(d,`export declare const x: ${declaredType};\n`);
    const prior=roundTrip(source,undefined,old);assert.equal(prior.ok,false,source);assert.equal(prior.before.ir.module.tsTrivia.topLevelConditionalInitializerSyntax,undefined,source);
    if(earlier){assert.equal(r.before.ir.module.tsTrivia.topLevelBinaryInitializerSyntax,'direct-top-level-binary-initializer-v1');assert.deepEqual(r.before.ir.body.slice(0,2),prior.before.ir.body.slice(0,2));}
  }
  // The earlier independently admitted LIRA-211 binary dependency may
  // have null operands; this conditional reads only its proved Boolean
  // result. Do not silently narrow that historical binary classifier, or
  // admit a null operand directly in the new conditional subtree.
  const priorNull='const a=null;const b=a===null;export const x=b?1:2;',priorProof=evidence(['a','b'],[['b','/condition',1]],[['a','/body/1/init/left',0]]),priorExact=exact(priorNull,c(ref('b'),num(1),num(2),'b?1:2'),'1 | 2',priorProof.links,priorProof.facts);
  assert.equal(priorExact.before.ir.module.tsTrivia.topLevelBinaryInitializerSyntax,'direct-top-level-binary-initializer-v1');assert.equal(value(priorNull),1);assert.equal(value(priorExact.code),1);assert.deepEqual(priorExact.before.diagnostics,[]);assert.equal(declaration(priorNull),declaration(priorExact.code));assert.deepEqual(priorExact.before.ir.body.slice(0,2),importTypeScript(priorNull,undefined,old).ir.body.slice(0,2));
  const diagnostic='export const x=true?1:2;type Z=Missing;',r=roundTrip(diagnostic,undefined,strict);assert.ok(r.ok);assert.deepEqual(raw(diagnostic),raw(r.code));assert.deepEqual(fingerprint(r.before.diagnostics),[JSON.stringify([2304,"Cannot find name 'Missing'.","Missing"])]);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
  const oldExact=['export const x=(true?1:2);','const a=true;const b=false;export const x=(a?1:(b?2:3));','export function f(a:boolean,b:number,c:number){return a?b:c;}','export const x=1+2;','export const f=(a:number)=>a+1;'];
  const negative=[
    'export const x=1?1:2;','export const x=true?1:"no";','export const x=true?1:null;','export const x=true?null:null;','const a=null;export const x=a===null?1:2;',
    'const f=(x:boolean)=>x?1:2;','export const x=(true?1:2)+3;','export const x=true?1:2','export const x:number=true?1:2;','let x=true?1:2;',
    'export const x=true?1:/*comment*/2;','// head\nexport const x=true?1:2;','export const x=true?1:2;\u00a0// tail',
    'const a=2;export const x=true?a+"two":3;','export const x=true?1:-2;','export const x=true?1:2**3;','export const x=1===1?null:2;',
    'const a=1 as number;const b=a;export const x=true?b:2;','const a:number="bad";export const x=true?a:2;','let a=1;export const x=true?a:2;',
    'export const x=true?a:2;const a=1;','export const x=true?x:2;','export const x=true?missing:2;','const a=b;const b=a;export const x=true?a:2;',
    'const a=1;const a=2;export const x=true?a:2;','const a=1;export const x=true?a:2;const a=2;',
    'function h(){return 1;}export const x=true?h():2;','const o={n:1};export const x=true?o.n:2;','const a=[1];export const x=true?a[0]:2;',
    'const a=true?1:2;export const x=true?a:2;','const a=true?1+2:3+4;export const x=true?a:2;',
  ];
  for(const s of [...oldExact,...negative]){
    const current=importTypeScript(s,undefined,strict),prior=importTypeScript(s,undefined,old);
    // Prior conditional dependencies are outside the binary dependency proof;
    // an independently eligible earlier root may still have the new marker.
    if(s.startsWith('const a=true?')){assert.equal(current.ir?.body.at(-1).init.kind,'conditional',s);assert.equal(current.ir?.module.tsTrivia.topLevelConditionalInitializerSyntax,profile,s);assert.deepEqual(current.ir.body.at(-1),prior.ir.body.at(-1),s);}
    else{assert.deepEqual(current,prior,s);assert.equal(current.ir?.module.tsTrivia?.topLevelConditionalInitializerSyntax,undefined,s);}
    if(oldExact.includes(s))assert.ok(roundTrip(s,undefined,strict).ok,s);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:s,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),s);}
  }
  const doc=JSON.parse(serializeIR(importTypeScript(cases[9][0],undefined,strict).ir).code);
  for(const change of [ir=>delete ir.module.tsTrivia.topLevelConditionalInitializerSyntax,ir=>ir.module.tsTrivia.topLevelConditionalInitializerSyntax='wrong',ir=>ir.module.tsTrivia.topLevelConditionalInitializerSyntax=false,ir=>ir.body.at(-1).init.text='a?(b?1:2):4',ir=>ir.body.at(-1).init.question='!',ir=>ir.body.at(-1).init.colon=';',ir=>ir.body.at(-1).init.then.open='[',ir=>ir.body.at(-1).init.then.expr.text='b?/* hidden */1:2',ir=>ir.body.at(-1).kind='variable',ir=>ir.body.at(-1).type='number']){
    const bad=structuredClone(doc.ir);change(bad);assert.equal(serializeIR(bad).code,null);assert.equal(emit(bad,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:bad})).ir,null);
  }
  const noOp=importTypeScript(oldExact[0],undefined,strict).ir;noOp.module.tsTrivia.topLevelConditionalInitializerSyntax=profile;assert.equal(serializeIR(noOp).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:noOp})).ir,null);
});
