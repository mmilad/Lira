// A single feature-first shared assertion for native EXPR-01.template.
// This pure primitive initializer lane does not prove runtime side effects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mts';
import {strictRawTemplateReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,librarySources,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {ts} from '../../tools/bidirectional/platform.mts';
const strict={sourceTrivia:'preserve'},old={...strict,[strictRawTemplateReadMode]:false},profile='direct-top-level-raw-template-v1',registered=createLira({plugins:[typescript]});
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const b=(operator,left,right,text)=>({kind:'ts.grouped_binary',operator,left,right,text});
const g=(expr,text)=>({kind:'ts.expression_group',open:'(',expr,close:')',text});
const ref=name=>({kind:'ref',name}),num=value=>({kind:'literal',type:'number',value}),str=value=>({kind:'literal',type:'string',value}),bool=value=>({kind:'literal',type:'boolean',value});
const link=(name,at,i)=>({name,at,binding:'/body/'+i,capture:false}),constant=(name,i)=>({action:'constant',name,at:'/body/'+i,scope:''}),read=(name,at,conditional=false)=>({action:'read',name,at,scope:'',...(conditional?{conditional:true}:{})});
function evidence(names,refs,earlier=[]){
  const i=names.length,p='/body/'+i+'/init';
  const links=[...earlier.map(([name,at,binding])=>link(name,at,binding)),...refs.map(([name,path,binding])=>link(name,p+path,binding))];
  const facts=[...names.flatMap((name,j)=>[constant(name,j),...earlier.filter(([,at])=>at==='/body/'+j+'/init'||at.startsWith('/body/'+j+'/init/')).map(([n,at])=>read(n,at))]),constant('t',i),...refs.map(([name,path,,conditional])=>read(name,p+path,conditional))];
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
  assert.equal(before.ir.module.tsTrivia.rawTemplateSyntax,profile);assert.deepEqual(before.ir.body.at(-1).init,expected);assert.deepEqual(before.links,expectedLinks);assert.deepEqual(operations(before.ir),expectedFacts);assert.deepEqual(operations(r.after.ir),expectedFacts);
  const req={from:'ts',source,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));
  assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
  const free=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(free.ok);assert.deepEqual(raw(free.files[0].code),raw(source));assert.deepEqual(free.files[0].map,out.files[0].map.map(({source,...m})=>m));
  function nodes(unit){
    const {file:f,checker}=unit,mapped={},refs=[];
    function walk(n,m,path){
      mapped[path]=n;
      if(ts.isParenthesizedExpression(n)){assert.equal(m.kind,'ts.expression_group');assert.equal(n.expression.parent,n);assert.equal(n.getText(f),m.text);mapped[path+'/open']=n.getFirstToken(f);mapped[path+'/close']=n.getLastToken(f);walk(n.expression,m.expr,path+'/expr');return;}
      if(ts.isNoSubstitutionTemplateLiteral(n)||ts.isTemplateExpression(n)){
        assert.equal(m.kind,'ts.template');assert.equal(n.getText(f),m.text);
        const noSub=ts.isNoSubstitutionTemplateLiteral(n),ss=noSub?[]:n.templateSpans,tokens=noSub?[n]:[n.head,...ss.map(s=>s.literal)],tick=String.fromCharCode(96),interpolation="$"+"{";
        assert.deepEqual(tokens.map(t=>t.text),m.chunks);assert.deepEqual(tokens.map(t=>t.getText(f)),m.rawTokens);assert.equal(ss.length,m.parts.length);
        for(const [i,t]of tokens.entries()){
          const first=i===0,last=i===tokens.length-1,open=first?tick:"}",close=last?tick:interpolation;
          assert.equal(t.kind,noSub?ts.SyntaxKind.NoSubstitutionTemplateLiteral:first?ts.SyntaxKind.TemplateHead:last?ts.SyntaxKind.TemplateTail:ts.SyntaxKind.TemplateMiddle);
          assert.equal(t.getText(f),open+t.rawText+close);assert.equal(t.text,m.chunks[i]);assert.equal(t.getText(f),m.rawTokens[i]);assert.ok(t.end>t.getStart(f));mapped[path+'/rawTokens/'+i]=t;
          if(!noSub){assert.equal(t.parent,first?n:ss[i-1]);if(!first){const sp=ss[i-1];assert.equal(sp.parent,n);assert.equal(sp.expression.parent,sp);walk(sp.expression,m.parts[i-1],path+'/parts/'+(i-1));}}
        }
        return;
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
      mapped[p]=s;walk(d.initializer,model.init,p+'/init');if(i===before.ir.body.length-1){const ty=checker.getTypeAtLocation(d.name);if(expectedType!==null){assert.ok(ty.flags&ts.TypeFlags.StringLiteral);assert.equal(ty.value,expectedType);}else{assert.ok(ty.flags&ts.TypeFlags.String);assert.equal(checker.typeToString(ty),'string');}}
    });
    assert.deepEqual(refs,expectedLinks);return mapped;
  }
  const a=compileUnit(source),z=compileUnit(r.code),original=nodes(a),printed=nodes(z),map=out.files[0].map;
  for(const [path,n] of Object.entries(original)){const s=span(n,a.file),e=span(printed[path],z.file),m=map.find(x=>x.path===path);assert.deepEqual(before.spans[path],s,path);assert.deepEqual(r.after.spans[path],e,path);assert.deepEqual(m.source,{path,...s});assert.deepEqual({start:m.start,end:m.end},e);}
  for(const m of map){assert.deepEqual(m.source,{path:m.path,...before.spans[m.path]});assert.deepEqual({start:m.start,end:m.end},r.after.spans[m.path]);}
  return r;
}
function value(s){const exports={};new Function('exports',ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);return exports.t;}

test('ordinary top-level templates preserve actual raw and cooked tokens, substitutions and literal inference',()=>{
  const cases=[
    ["export const t=`x\\ny`;",{"kind":"ts.template","chunks":["x\ny"],"parts":[],"text":"`x\\ny`","rawTokens":["`x\\ny`"]},"x\ny","x\ny","\"x\\ny\"",[],[],[]],
    ["export const t=`x\\ty`;",{"kind":"ts.template","chunks":["x\ty"],"parts":[],"text":"`x\\ty`","rawTokens":["`x\\ty`"]},"x\ty","x\ty","\"x\\ty\"",[],[],[]],
    ["export const t=`x\\x41y`;",{"kind":"ts.template","chunks":["xAy"],"parts":[],"text":"`x\\x41y`","rawTokens":["`x\\x41y`"]},"xAy","xAy","\"xAy\"",[],[],[]],
    ["export const t=`x\\u0041y`;",{"kind":"ts.template","chunks":["xAy"],"parts":[],"text":"`x\\u0041y`","rawTokens":["`x\\u0041y`"]},"xAy","xAy","\"xAy\"",[],[],[]],
    ["export const t=`x\\u{1F600}y`;",{"kind":"ts.template","chunks":["x\ud83d\ude00y"],"parts":[],"text":"`x\\u{1F600}y`","rawTokens":["`x\\u{1F600}y`"]},"x\ud83d\ude00y","x\ud83d\ude00y","\"x\\uD83D\\uDE00y\"",[],[],[]],
    ["export const t=`x\\\ny`;",{"kind":"ts.template","chunks":["xy"],"parts":[],"text":"`x\\\ny`","rawTokens":["`x\\\ny`"]},"xy","xy","\"xy\"",[],[],[]],
    ["export const t=`x\r\ny`;",{"kind":"ts.template","chunks":["x\ny"],"parts":[],"text":"`x\r\ny`","rawTokens":["`x\r\ny`"]},"x\ny","x\ny","\"x\\ny\"",[],[],[]],
    ["export const t=`x\\0y`;",{"kind":"ts.template","chunks":["x\u0000y"],"parts":[],"text":"`x\\0y`","rawTokens":["`x\\0y`"]},"x\u0000y","x\u0000y","\"x\\0y\"",[],[],[]],
    ["const a=2;export const t=`x\\n${a}y`;",{"kind":"ts.template","chunks":["x\n","y"],"parts":[{"kind":"ref","name":"a"}],"text":"`x\\n${a}y`","rawTokens":["`x\\n${","}y`"]},"x\n2y","x\n2y","\"x\\n2y\"",["a"],[["a","/parts/0",0]],[]],
    ["const a=2;export const t=`${a}x\\n${a}`;",{"kind":"ts.template","chunks":["","x\n",""],"parts":[{"kind":"ref","name":"a"},{"kind":"ref","name":"a"}],"text":"`${a}x\\n${a}`","rawTokens":["`${","}x\\n${","}`"]},"2x\n2","2x\n2","\"2x\\n2\"",["a"],[["a","/parts/0",0],["a","/parts/1",0]],[]],
    ["export const t=`\\x41${1}\\u0042`;",{"kind":"ts.template","chunks":["A","B"],"parts":[{"kind":"literal","type":"number","value":1}],"text":"`\\x41${1}\\u0042`","rawTokens":["`\\x41${","}\\u0042`"]},"A1B","A1B","\"A1B\"",[],[],[]],
    ["export const t=`${1}\\t${2}`;",{"kind":"ts.template","chunks":["","\t",""],"parts":[{"kind":"literal","type":"number","value":1},{"kind":"literal","type":"number","value":2}],"text":"`${1}\\t${2}`","rawTokens":["`${","}\\t${","}`"]},"1\t2","1\t2","\"1\\t2\"",[],[],[]],
    ["const a=1+2;const b=a;export const t=`x\\n${b}`;",{"kind":"ts.template","chunks":["x\n",""],"parts":[{"kind":"ref","name":"b"}],"text":"`x\\n${b}`","rawTokens":["`x\\n${","}`"]},"x\n3","x\n3","\"x\\n3\"",["a","b"],[["b","/parts/0",1]],[["a","/body/1/init",0]]],
    ["const a=\"A\";export const t=`x\\n${a}`;",{"kind":"ts.template","chunks":["x\n",""],"parts":[{"kind":"ref","name":"a"}],"text":"`x\\n${a}`","rawTokens":["`x\\n${","}`"]},"x\nA","x\nA","\"x\\nA\"",["a"],[["a","/parts/0",0]],[]],
    ["export const t=`${true}\\n${null}`;",{"kind":"ts.template","chunks":["","\n",""],"parts":[{"kind":"literal","type":"boolean","value":true},{"kind":"literal","type":"null","value":null}],"text":"`${true}\\n${null}`","rawTokens":["`${","}\\n${","}`"]},"true\nnull",null,null,[],[],[]],
  ];
  for(const [source,model,want,type,decl,names,refs,earlier]of cases){
    const expected=evidence(names,refs,earlier),r=exact(source,model,type,expected.links,expected.facts);assert.deepEqual(r.before.diagnostics,[]);assert.deepEqual(r.after.diagnostics,[]);
    assert.equal(value(source),want);assert.equal(value(r.code),want);
    const d=declaration(source);assert.equal(declaration(r.code),d);assert.equal(d,'export declare const t'+(decl===null?': string;':' = '+decl+';')+'\n');
    const prior=roundTrip(source,undefined,old);assert.equal(prior.ok,false,source);assert.equal(prior.before.ir.module.tsTrivia.rawTemplateSyntax,undefined,source);
    if(earlier.length){assert.equal(r.before.ir.module.tsTrivia.topLevelBinaryInitializerSyntax,'direct-top-level-binary-initializer-v1');assert.deepEqual(r.before.ir.body.slice(0,2),prior.before.ir.body.slice(0,2));}
  }
  const diagnostic=cases[0][0]+'type Z=Missing;',r=roundTrip(diagnostic,undefined,strict);assert.ok(r.ok);assert.deepEqual(raw(diagnostic),raw(r.code));assert.deepEqual(fingerprint(r.before.diagnostics),[JSON.stringify([2304,"Cannot find name 'Missing'.","Missing"])]);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
  const tick=String.fromCharCode(96),source=(contents,prefix='')=>prefix+'export const t='+tick+contents+tick+';';
  const oldExact=[source('x'),source('x\ny'),source('x\\ry'),source('x\\'+tick+'y'),source('x\\${y}'),source('x${1}y'),source('x${a}y','const a=2;'),'export const t=('+tick+'${"x"}'+tick+');'];
  const negative=[
    source('x\\n${"x"}'),source('x\\n${(1)}'),source('x\\n${1+2}'),source('x\\n${-1}'),source('x\\n${0x1}'),
    source('x\\n${missing}'),source('x\\n${a}','let a=1;'),source('x\\n${a}','const a=1;const a=2;'),source('x\\n${a}')+'const a=2;',
    source('x\\n${a}','const a:number="bad";'),source('x\\n${a}','const a=1 as number;'),source('x\\n${a}','type T=Missing;const a:T=1;'),
    source('x\\n${a}','const a=true?1:2;'),source('x\\n${a}','const n=2;const a=-n;'),
    source('x\\n${h()}','function h(){return 1;}'),source('x\\n${o.n}','const o={n:1};'),source('x\\n${a[0]}','const a=[1];'),
    source('x\\n${/* comment */1}'),'// head\n'+source('x\\ny'),source('x\\ny')+'\u00a0// tail',
    'export const t='+tick+'x\\ny'+tick,'export const t:string='+tick+'x\\ny'+tick+';','let t='+tick+'x\\ny'+tick+';',
    'export const t=('+tick+'x\\ny'+tick+');','export function f(){return '+tick+'x\\ny'+tick+';}','const tag=(s:TemplateStringsArray)=>s;export const t=tag'+tick+'x\\ny'+tick+';',
    source('x\\uZZZZy'),source('x\\08y'),source('x\\xZZy'),source('x\\u{110000}y'),
  ];
  for(const s of [...oldExact,...negative]){
    const current=importTypeScript(s,undefined,strict),prior=importTypeScript(s,undefined,old);assert.deepEqual(current,prior,s);assert.equal(current.ir?.module.tsTrivia?.rawTemplateSyntax,undefined,s);
    if(oldExact.includes(s))assert.ok(roundTrip(s,undefined,strict).ok,s);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:s,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),s);}
  }
  const doc=JSON.parse(serializeIR(importTypeScript(cases[9][0],undefined,strict).ir).code);
  for(const change of [ir=>delete ir.module.tsTrivia.rawTemplateSyntax,ir=>ir.module.tsTrivia.rawTemplateSyntax='wrong',ir=>ir.module.tsTrivia.rawTemplateSyntax=false,ir=>delete ir.body.at(-1).init.rawTokens,ir=>ir.body.at(-1).init.rawTokens[0]=tick+'invalid',ir=>ir.body.at(-1).init.rawTokens.pop(),ir=>ir.body.at(-1).init.chunks[1]='wrong',ir=>ir.body.at(-1).init.parts[0].name='missing',ir=>ir.body.at(-1).init.text=tick+'${a}x'+tick,ir=>ir.body.at(-1).kind='variable',ir=>ir.body.at(-1).type='string']){
    const bad=structuredClone(doc.ir);change(bad);assert.equal(serializeIR(bad).code,null);assert.equal(emit(bad,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:bad})).ir,null);
  }
  const noOp=importTypeScript(oldExact[0],undefined,strict).ir;noOp.module.tsTrivia.rawTemplateSyntax=profile;assert.equal(serializeIR(noOp).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:noOp})).ir,null);
  const noTrivia=structuredClone(doc.ir);delete noTrivia.module.tsTrivia;assert.equal(serializeIR(noTrivia).code,null);assert.equal(emit(noTrivia,'ts').code,null);
});
