import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,resolveProject,compareNativeImports,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR} from '../../tools/bidirectional/index.mjs';
import {nativeConstGenericReadMode,nativeDefaultClassReadMode,nativeDefaultFunctionReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,rawAst,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const sources={
  "A": "function normalize<T>(x:T):T{return x;}\nexport function keep<const T>(x:T):T{return normalize(x);}\nexport function local(x:number):number{return keep(x);}\n",
  "B": "export function keep<const T extends readonly string[]>(x:T):T{return x;}\nexport const tags=keep([\"a\",\"b\"]);\n",
  "C": "export function keep<const T>(x:T):T{return x;}\nexport const tags=keep([\"a\",\"b\"]);\n",
  "MA": "export default function sum(x:number):number{return x+1;}\nfunction normalize<T>(x:T):T{return x;}\nexport function keep<const T>(x:T):T{return normalize(x);}\nexport function local(x:number):number{return keep(x);}\n",
  "AM": "function normalize<T>(x:T):T{return x;}\nexport function keep<const T>(x:T):T{return normalize(x);}\nexport function local(x:number):number{return keep(x);}\nexport default function sum(x:number):number{return x+1;}\n",
  "KC": "export default class Service {value:number;constructor(x:number){this.value=x;}read():number{return this.value;}}\nexport function keep<const T>(x:T):T{return x;}\nexport const tags=keep([\"a\",\"b\"]);\n",
  "CK": "export function keep<const T>(x:T):T{return x;}\nexport const tags=keep([\"a\",\"b\"]);\nexport default class Service {value:number;constructor(x:number){this.value=x;}read():number{return this.value;}}\n",
  "P": "export function c<const T>(x: T): T {\n  return x\n}\nexport class G<T extends string> {\n  v(x: T): T {\n    return x\n  }\n}\nexport function each<T extends object>(obj: T, iter: (key: string, value: unknown) => void): void\nexport function each<T>(obj: T[], iter: (index: number, value: T) => void): void\nexport function each(obj: any, iter: any): void {\n}\n"
};
const archive=JSON.parse(gunzipSync(Buffer.from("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","base64")).toString());
const historical=[["f0c45e703b909d7a0a453875ab8b4c4a0e4fdfabef06d4f866a5ac93493a067f","f871b095cd500c3f7058b13b10826b98776ec792c210bfddbc5a84e678e39b95"],["9fb5724355b4b84b152b35f3a4f3cbce5de6fa76fef1292d99192b68f97e56c8","f871b095cd500c3f7058b13b10826b98776ec792c210bfddbc5a84e678e39b95"],["3dbd48363a1c7991bc50b4f6e3217a610fbb78c5081e66083da20811f13be106","375d5f87256066c3863ee12547cca019ec47fc62be32f088efc5cb3b03053551"],["7e1a4d62b106461400b169e95be8973a98c5590f8ceb68c41bf467ed45b9ffe6","375d5f87256066c3863ee12547cca019ec47fc62be32f088efc5cb3b03053551"],["2992568f54b125d8cef5010d26f1e0aee22723b13084d00946dcb0c138c5f407","0d05cdc0da02c3e83d43304f7244eb54b0c8916a40291743a1e3a69b743a2ae0"],["ff9b928a91108785845a7978d14452e492c5bb90f9a4d3cd5f7ee6732da138db","0d05cdc0da02c3e83d43304f7244eb54b0c8916a40291743a1e3a69b743a2ae0"],["76dbcb7fe1f3397bf6db28b02de806e48cb7f4cdbd195a98800e4b0da4d5bec2","0aa5c861b2dd010cadbf139834463e902785471017e30512d3a2212d1bd66a4d"],["1c8188ceff8618e570ee4ec0669d94c72667af95a4d0ae1fdc132173115787e2","0aa5c861b2dd010cadbf139834463e902785471017e30512d3a2212d1bd66a4d"],["24314cbedc1a6a811f352e007f20fe5160bc3eb0d9b3b12a272af3d56986d492","0f90bd9a9b5d9068d7a07cf59b7afe193676d0d5d8c8a637b84267b3927d3e8b"],["fbd68a6047eccd01fe32517b5f2b4e70bbd00558249f14256d0a90b27da183d9","0f90bd9a9b5d9068d7a07cf59b7afe193676d0d5d8c8a637b84267b3927d3e8b"],["fafbab320a1818f7c741eb3db9d020a8e014c48f8c2d316b77b52e1f61d33cb2","5d697ab39219870f1229a5a54f6b4a8d54b20684b6903a9372609fb70b8d7456"],["8af97f187dddbf2441ce016dea7e8e9d07faddc4612778932bd46fe9c727cdc2","5d697ab39219870f1229a5a54f6b4a8d54b20684b6903a9372609fb70b8d7456"],["7760039bc5a24e12bfb6e74058f7e82d14734d03f25deaba391597639bd5ac4f","ccc1d04cd82dadefeb05dc5eb342fdaf12bb94198f27f01a3f7143afda5f0819"],["7ad38601d8c0ffc6443c82d4dd3cd7184ed98968984954ca718266dd71ec5dfb","ccc1d04cd82dadefeb05dc5eb342fdaf12bb94198f27f01a3f7143afda5f0819"],["83502afc6137ec95809075883aef48921710423921cb5598e2966a9550b78e66","488622c94136421cbb19e0250afed141e708543e99cbf5b644edc6b59bf43678"],["e6d24989bee8f9362f0a96f9b296166404d90d1b6c39d78b2b36582b73a165c4","488622c94136421cbb19e0250afed141e708543e99cbf5b644edc6b59bf43678"]];
const sha=s=>createHash('sha256').update(s).digest('hex');
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const span=(u,n)=>({start:n.getStart(u.file),end:n.end});
const has=n=>!!n&&typeof n==='object'&&(Object.hasOwn(n,'nativeConstGenericText')||Object.values(n).some(has));
function refused(doc){
  const text=JSON.stringify(doc),r=checked(text);assert.equal(r.ok,false);assert.deepEqual(r.files,[]);
  assert.equal(importJSON(text).ir,null);assert.equal(serializeIR(doc.ir).code,null);assert.equal(emit(doc.ir,'ts').code,null);
  for(const target of ['ts','json','facts','description','ir','lira','py']){
    const c=compile(doc.ir,{target});assert.equal(c.ok,false);assert.deepEqual(c.files,[]);
    const v=convert({from:'json',source:text},{target});assert.equal(v.ok,false);assert.deepEqual(v.files,[]);
  }
}
function compiler(source,kind){
  const u=compileAuthored(source,CHECK_MODE),f=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text===(kind==='P'?'c':'keep'));
  assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  const sym=u.checker.getSymbolAtLocation(f.name),t=f.typeParameters[0],p=f.parameters[0],r=f.body.statements[0],v=r.expression,tsym=u.checker.getSymbolAtLocation(t.name),typ=u.checker.getTypeAtLocation(t),sig=u.checker.getSignatureFromDeclaration(f);
  assert.equal(sym.flags,ts.SymbolFlags.Function);assert.equal(sym.valueDeclaration,f);assert.deepEqual(sym.declarations,[f]);assert.equal(tsym.flags,ts.SymbolFlags.TypeParameter);assert.deepEqual(tsym.declarations,[t]);assert.deepEqual(t.modifiers.map(x=>x.kind),[ts.SyntaxKind.ConstKeyword]);
  assert.equal(u.checker.getSymbolAtLocation(p.type.typeName),tsym);assert.equal(u.checker.getSymbolAtLocation(f.type.typeName),tsym);assert.equal(u.checker.getTypeAtLocation(p),typ);assert.equal(u.checker.getReturnTypeOfSignature(sig),typ);assert.equal(sig.typeParameters[0],typ);
  if(ts.isCallExpression(v)){const h=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='normalize');assertDeclaration(u,v.expression,ts.SyntaxKind.FunctionDeclaration,span(u,h));assertDeclaration(u,v.arguments[0],ts.SyntaxKind.Parameter,span(u,p));assert.equal(u.checker.getReturnTypeOfSignature(u.checker.getResolvedSignature(v)),typ);}
  else assertDeclaration(u,v,ts.SyntaxKind.Parameter,span(u,p));
  const tags=u.file.statements.filter(ts.isVariableStatement).flatMap(n=>[...n.declarationList.declarations]).find(n=>n.name.getText(u.file)==='tags');
  if(tags){assert.equal(u.checker.typeToString(u.checker.getTypeAtLocation(tags.name)),'readonly ["a", "b"]');assert.equal(u.checker.getSymbolAtLocation(tags.initializer.expression),sym);}
  const local=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='local');if(local)assert.equal(u.checker.getSymbolAtLocation(local.body.statements[0].expression.expression),sym);
  return {u,f,t,p,r,v};
}
function paths(o,root){
  const {u,f,t,p,r,v}=o,a=root+'/body/0',pairs=[[root,f],[root+'/params/0',p],[a,r],[a+'/value',v]];
  if(t.constraint)pairs.push([root+'/typeBounds/0',t],[root+'/typeBounds/0/constraint',t.constraint]);
  if(ts.isCallExpression(v))pairs.push([a+'/value/callee',v.expression],[a+'/value/args/0',v.arguments[0]]);
  return pairs.map(([path,n])=>[path,span(u,n)]);
}
test('native const generic function preserves compiler type identity and readonly inference through checked retained replay',()=>{
  for(const [i,{kind,opts,doc,code}] of archive.entries()){
    const source=sources[kind],old=importJSON(doc),prior=importTypeScript(source,undefined,{...opts,[nativeConstGenericReadMode]:false});
    assert.equal(sha(doc),historical[i][0]);assert.equal(sha(code),historical[i][1]);assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const back=checked(doc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),doc);assert.equal(codeOf(back,'ts'),code);
    const fresh=roundTrip(source,undefined,opts);assert.equal(fresh.ok,true);assert.equal(fresh.code,code);
    const request={from:'ts',source,...opts},targets={target:['json','ts','facts','description'],sourceMap:true},out=convert(request,targets);
    assert.deepEqual(out,registered.convert(request,targets));assert.equal(out.ok,true);
    const newDoc=codeOf(out,'json');assert.equal(checked(newDoc).ok,true);
    const o=compiler(source,kind),g=compiler(fresh.code,kind),root='/body/'+o.u.file.statements.indexOf(o.f),n=fresh.before.ir.body[o.u.file.statements.indexOf(o.f)];
    assert.equal(n.nativeConstGenericText,o.f.getText(o.u.file));assert.equal(n.kind,'function');assert.deepEqual(n.typeParams,['T']);assert.equal(n.params[0].type,'T');assert.equal(n.returns,'T');assert.deepEqual(importJSON(newDoc).ir,fresh.before.ir);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    assertDiagnosticIdentity(o.u,g.u);assert.deepEqual(rawAst(o.f,o.u.file),rawAst(g.f,g.u.file));
    if(['A','B','C'].includes(kind)){
      assertRawAstEqual(o.u,g.u);
      const link=(at,name,binding)=>({at,name,binding,capture:false}),a=root+'/body/0/value';
      const links=kind==='A'?[link('/body/0/body/0/value','x','/body/0/params/0'),link(a+'/callee','normalize','/body/0'),link(a+'/args/0','x',root+'/params/0'),link('/body/2/body/0/value/callee','keep',root),link('/body/2/body/0/value/args/0','x','/body/2/params/0')]:[link(a,'x',root+'/params/0'),link('/body/1/init/callee','keep',root)];
      assert.deepEqual(fresh.before.links,links);assert.deepEqual(fresh.after.links,links);
      if(kind!=='A'){let other=compileAuthored(source.replace('const T','T'),CHECK_MODE),decl=other.file.statements.find(ts.isVariableStatement).declarationList.declarations[0];assert.equal(other.checker.typeToString(other.checker.getTypeAtLocation(decl.name)),'string[]');}
      for(const mode of RUNTIME_MODES)for(const text of [source,fresh.code]){const e=executeAuthored(text,mode);if(kind==='A')assert.deepEqual([e.keep(7),e.local(8)],[7,8]);else assert.deepEqual(e.tags,['a','b']);}
    }
    const generated=paths(g,root),actual=out.files.find(f=>f.target==='ts').map;
    for(const [path,r] of paths(o,root)){
      const gen=generated.find(([p])=>p===path)[1];assert.deepEqual(actual.find(m=>m.path===path),{path,...gen,source:{path,...r}});
      for(const result of [compile(fresh.before.ir,{target:'ts',sourceMap:true}),checked(newDoc)]){assert.equal(result.ok,true);const map=result.files.find(f=>f.target==='ts').map;assert.deepEqual(map.find(m=>m.path===path),{path,...gen});assert.ok(map.every(m=>!Object.hasOwn(m,'source')));}
    }
    const portable=convert(request,{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(x=>x.target===target&&x.keyword==='ts.type.const_parameter'&&x.path===root));
    if(kind==='A'||kind==='B'){
      const saved=JSON.parse(newDoc);const old=structuredClone(saved);old.version=1;assert.equal(checked(JSON.stringify(old)).ok,false);
      for(const edit of [n=>n.nativeConstGenericText=null,n=>n.nativeConstGenericText=n.nativeConstGenericText.replace('const T','T'),n=>n.params[0].name='y',n=>n.name='Other',n=>n.modifiers.export=false,n=>n.typeParams[0]='U',n=>n.returns='string',n=>n.params[0].sourceSpan={start:70,end:73},n=>n.nativeDefaultFunctionText=n.nativeConstGenericText]){
        const bad=structuredClone(saved);edit(bad.ir.body[o.u.file.statements.indexOf(o.f)]);refused(bad);
      }
      const edited=structuredClone(saved),fn=edited.ir.body[o.u.file.statements.indexOf(o.f)];fn.nativeConstGenericText=fn.nativeConstGenericText.replace('(x:T)','(y:T)').replace(kind==='A'?'normalize(x)':'return x',kind==='A'?'normalize(y)':'return y');fn.params[0].name='y';if(kind==='A')fn.body[0].value.args[0].name='y';else fn.body[0].value.name='y';
      const result=checked(JSON.stringify(edited));assert.equal(result.ok,true);assert.ok(codeOf(result,'ts').includes('(y:T)'));if(opts.sourceTrivia)assert.equal(emit(edited.ir,'ts',{source}).code,null);
    }
  }
  const A='import {keep} from "./dep.mjs";\nexport function use(x:number):number{return keep(x);}\n',original={'app.mts':A,'dep.mts':sources.A};
  for(const [i,map] of [[0,original],...[{}, {sourceTrivia:'preserve'}].map(opts=>[1,Object.fromEntries(Object.entries(original).map(([k,v])=>[k,roundTrip(v,undefined,opts).code]))])]){
    const p=resolveProject({files:map,entry:'app.mts'}),r=compareNativeImports({files:map,compiler:{module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,verbatimModuleSyntax:true}});
    assert.equal(r.status,'measured');assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);assert.deepEqual(r.diagnostics,[]);assert.equal(r.bindings.length,1);assert.equal(r.edges[0].status,'verified');assert.deepEqual(p.reachable,['app.mts','dep.mts']);
    const [b]=r.bindings;assert.deepEqual(b.at,i?{start:25,end:29}:{start:8,end:12});assert.deepEqual(b.matched,{file:'dep.mts',start:i?65:40,end:i?123:98});assert.equal(b.status,'verified');assert.equal(b.relation,'exact');assert.equal(b.virtual.declaration.path,'/body/1');assert.deepEqual(b.native.declarations,[b.matched]);assert.deepEqual(b.virtual.declaration,{...b.matched,path:'/body/1'});
    assert.deepEqual(p.links,[{from:'app.mts',at:'/body/0/items/0',name:'keep',to:'dep.mts',binding:'export',imported:'keep',declaration:'/body/1'}]);
  }
  const B=sources.B,C=sources.C,controls=[C.replace('const T','const T = number'),C.replace('const T','const T, U'),C.replace('const T','const T extends number').replace('["a","b"]','1'),C.replace('return x','return 1 as T'),C.replace('export function','export async function').replace('):T','):Promise<T>'),C.replace('export function','function'),'export function keep<const keep>(x:keep):keep{return x;}\n','export function keep<const T>(T:T):T{return T;}\n',C.replace('(x:T):T{return x;}','(keep:T):T{return keep;}'),C.replace('const T','const /*comment*/ T'),C.replace('const T','out T'),C.replace('):T{return x;}','):T{return 1;}'),B.replace('["a","b"]','[1]'),sources.A.replace('normalize(x)','normalize(1)'),C.replace('):T{return x;}','){return x;}'),'export function keep<const T>(x:T):T{return x;}\nexport function keep<const T>(x:T):T{return x;}\n','export function keep<const T>(x:T):T;\nexport function keep<const T>(x:T):T{return x;}\n'];
  for(const source of controls)for(const opts of [{},{sourceTrivia:'preserve'}]){const a=roundTrip(source,undefined,opts),b=roundTrip(source,undefined,{...opts,[nativeConstGenericReadMode]:false});assert.deepEqual(a,b);assert.equal(has(a.before.ir),false);if(a.ok)assertDiagnosticIdentity(compileAuthored(source,CHECK_MODE),compileAuthored(a.code,CHECK_MODE));}
});
