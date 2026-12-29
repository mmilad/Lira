import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,resolveProject,compareNativeImports,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR} from '../../tools/bidirectional/index.mjs';
import {nativeInstantiationReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const sources={
  "A": "function id<T>(x:T):T{return x;}\nexport const numberId=id<number>;\nexport function use(x:number):number{return numberId(x);}\n",
  "B": "export function id<T>(x:T):T{return x;}\nexport const stringId=id<string>;\nexport function use(x:string):string{return stringId(x);}\n",
  "C": "function id<T>(x:T):T{return x;}\nexport function use(x:number):number{return id<number>(x);}\n",
  "AP": "function id<T>(x:T):T{return x;}\nexport const numberId=(id<number>);\nexport function use(x:number):number{return numberId(x);}\n",
  "BP": "export function id<T>(x:T):T{return x;}\nexport const stringId=(id<string>);\nexport function use(x:string):string{return stringId(x);}\n",
  "MA": "export default function sum(x:number):number{return x+1;}\nfunction id<T>(x:T):T{return x;}\nexport const numberId=id<number>;\nexport function use(x:number):number{return numberId(x);}\n",
  "AM": "function id<T>(x:T):T{return x;}\nexport const numberId=id<number>;\nexport function use(x:number):number{return numberId(x);}\nexport default function sum(x:number):number{return x+1;}\n",
  "KB": "export function keep<const T>(x:T):T{return x;}\nexport function id<T>(x:T):T{return x;}\nexport const stringId=id<string>;\nexport function use(x:string):string{return stringId(x);}\n",
  "BK": "export function id<T>(x:T):T{return x;}\nexport const stringId=id<string>;\nexport function use(x:string):string{return stringId(x);}\nexport function keep<const T>(x:T):T{return x;}\n"
};
// Actual previous reader v2/v3 documents, including identical bare/grouped bytes.
const archive=JSON.parse(gunzipSync(Buffer.from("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","base64")).toString());
const sha=s=>createHash('sha256').update(s).digest('hex');
const historical={
 A:['43829fc4630fff80fc3a356b26fe71fb5a57aca43d2432ab9a3439d7ac1b3643','a64402326546cf69e147a0030c98efb066d20c7d30998eb4a26a91d129f109f1','fc7d5adf7e5e68d6d99da72cb7a718c233be6a98865b2a16f0d5052cfb5319ac'],
 B:['3fab897246b346f4d80d83bfb464d518b18735cb675a7012f8cdc45dbe676132','f9e8828087452d5662f9b07cd51e76e54f2918aaddba2d50d2a823dbacb30dac','e0bf5351c38620e5c550707a57e4f64ed9a17f00415304a6e2e47bd6dbb21354'],
 C:['e3cddbdc887a2aef7ed62d510eda332c0e83483491acdf871d26ed5a4fe7aebe','c011b875fc669b00b50b5e05d276e189fa704966f2d243fcf78b892eb7b56902','3d4ecfc2eea4427ed30befb7f529cf082259227e327f77b2dfd6e110085a3500'],
 MA:['051b27183597178f960e67f14383371909f5182d38d32514cba1fa7b08c45ab5','c3ebbec0c2769f5ec6823e4f6f19086f043fe2229370e89c03ae46409b006d9d','ac75cd9eb1560304cc42cf4b6c9bb1548dd380b29180b5f76278e16a8114023c'],
 AM:['11c4619e59055ccacc755ef4417f38d53c71497c7fa6338c21f161c6276b291d','6fe8d3affcf24657e11fdb2b70bef7c066999d5f325abae7f7d8d130489a3ef9','37c6dd1d83be6a6afac739e7b612b421b1cddae52ce50d6844a10f2f88db35ab'],
 KB:['c2145870c945cc7d9d30b7191b0120270dbcbd73b96035bc9885386c0e79de1f','c0a55019d3db5143bb7a218ec0b8ae0c04f13d4b12ba8f30dc432bce26b37da0','c9b7e6faeda7ec8efd4fed2c20416af6f8cd68833a67a9f6887591f884f5b7d7'],
 BK:['7820daa80be880c6cb86dc27dcb5084f3e93bf2a5e5ac5de95774195f63afe07','99615cb573cddad67db69cfd6dd6ec1d161817c18040ae6113d203bf4f63ce5b','b09be6a2a3b37c06047935fa765d1250f9b3887e13c04add32e9d108b2f2094b']
};
historical.AP=historical.A;historical.BP=historical.B;
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const span=(u,n)=>({start:n.getStart(u.file),end:n.end});
const has=n=>!!n&&typeof n==='object'&&(n.kind==='ts.instantiation'||Object.values(n).some(has));
function refused(doc){
  const text=JSON.stringify(doc),r=checked(text);assert.equal(r.ok,false);assert.deepEqual(r.files,[]);
  assert.equal(importJSON(text).ir,null);assert.equal(serializeIR(doc.ir).code,null);assert.equal(emit(doc.ir,'ts').code,null);
  for(const target of ['ts','json','facts','description','ir','lira','py']){
    const c=compile(doc.ir,{target});assert.equal(c.ok,false);assert.deepEqual(c.files,[]);
    const v=convert({from:'json',source:text},{target});assert.equal(v.ok,false);assert.deepEqual(v.files,[]);
  }
}
function compiler(source){
  const u=compileAuthored(source,CHECK_MODE),f=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='id'),
    decl=u.file.statements.find(s=>ts.isVariableStatement(s)&&s.declarationList.declarations.some(d=>ts.isExpressionWithTypeArguments(d.initializer))),
    d=decl.declarationList.declarations[0],n=d.initializer,consumer=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='use'),
    call=consumer.body.statements[0].expression;
  assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  const sym=u.checker.getSymbolAtLocation(n.expression),orig=u.checker.getSignaturesOfType(u.checker.getTypeAtLocation(n.expression),ts.SignatureKind.Call),
    specialized=u.checker.getSignaturesOfType(u.checker.getTypeAtLocation(n),ts.SignatureKind.Call),
    t=f.typeParameters[0],p=f.parameters[0],typ=u.checker.getTypeAtLocation(t);
  assert.equal(sym.flags,ts.SymbolFlags.Function);assert.equal(sym.valueDeclaration,f);assert.deepEqual(sym.declarations,[f]);
  assert.equal(sym,u.checker.getSymbolAtLocation(f.name));assert.equal(orig.length,1);assert.equal(specialized.length,1);
  assert.equal(orig[0].declaration,f);assert.equal(specialized[0].declaration,f);assert.equal(orig[0].typeParameters[0],typ);
  assert.equal(specialized[0].typeParameters,undefined);assert.equal(u.checker.getTypeAtLocation(p),typ);
  assert.equal(u.checker.getReturnTypeOfSignature(orig[0]),typ);
  const arg=u.checker.getTypeAtLocation(n.typeArguments[0]);
  assert.equal(u.checker.getTypeOfSymbolAtLocation(specialized[0].parameters[0],n),arg);
  assert.equal(u.checker.getReturnTypeOfSignature(specialized[0]),arg);
  assertDeclaration(u,f.body.statements[0].expression,ts.SyntaxKind.Parameter,span(u,p));
  assert.equal(u.checker.getSymbolAtLocation(call.expression),u.checker.getSymbolAtLocation(d.name));
  return {u,f,decl,d,n,consumer,call};
}
function paths(o){
  const {u,f,decl,n,consumer,call}=o,i=u.file.statements.indexOf(f),j=u.file.statements.indexOf(decl),k=u.file.statements.indexOf(consumer),
    froot='/body/'+i,droot='/body/'+j,croot='/body/'+k;
  return [[froot,f],[froot+'/params/0',f.parameters[0]],[droot,decl],[droot+'/init',n],[droot+'/init/target',n.expression],
    [croot,consumer],[croot+'/body/0/value/callee',call.expression],[croot+'/body/0/value/args/0',call.arguments[0]]].map(([path,node])=>[path,span(u,node)]);
}
test('native bare generic instantiation preserves function identity, lexical target and checked historical grouping',()=>{
  for(const {kind,opts,doc,code,ok} of archive){
    const source=sources[kind],old=importJSON(doc),prior=importTypeScript(source,'input',{...opts,[nativeInstantiationReadMode]:false});
    assert.equal(sha(doc),historical[kind][opts.sourceTrivia?1:0]);assert.equal(sha(code),historical[kind][2]);
    assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const back=checked(doc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),doc);assert.equal(codeOf(back,'ts'),code);
    const previous=roundTrip(source,'input',{...opts,[nativeInstantiationReadMode]:false});assert.equal(previous.ok,ok);
    const fresh=roundTrip(source,'input',opts);assert.equal(fresh.ok,true);
    if(['AP','BP','C'].includes(kind)){
      assert.deepEqual(fresh,previous);assert.equal(fresh.code,code);assert.equal(has(fresh.before.ir),false);continue;
    }
    const o=compiler(source),g=compiler(fresh.code),root='/body/'+o.u.file.statements.indexOf(o.decl),fn='/body/'+o.u.file.statements.indexOf(o.f),use='/body/'+o.u.file.statements.indexOf(o.consumer);
    const arg=o.n.typeArguments[0].getText(o.u.file),alias=o.d.name.text,init={kind:'ts.instantiation',target:{kind:'ref',name:'id'},typeArg:arg,text:'id<'+arg+'>'};
    assert.deepEqual(fresh.before.ir.body[o.u.file.statements.indexOf(o.decl)].init,init);
    assertRawAstEqual(o.u,g.u);assertDiagnosticIdentity(o.u,g.u);
    if(kind==='A'||kind==='B')assert.equal(sha(fresh.code),kind==='A'?'bf4dbc718eca167f4de7e922bba2f5a549a4b450a15878cb13894ce675186c31':'aee8162ff321f7b679861f86aa211f7b996285f35473b618a8cce49cb1dfe139');
    const link=(at,name,binding)=>({at,name,binding,capture:false}),expected=[link(fn+'/body/0/value','x',fn+'/params/0'),link(root+'/init/target','id',fn),link(use+'/body/0/value/callee',alias,root),link(use+'/body/0/value/args/0','x',use+'/params/0')];
    for(const l of expected){assert.ok(fresh.before.links.some(x=>JSON.stringify(x)===JSON.stringify(l)));assert.ok(fresh.after.links.some(x=>JSON.stringify(x)===JSON.stringify(l)));}
    assert.deepEqual(fresh.before.links,fresh.after.links);
    const request={from:'ts',source,...opts},targets={target:['json','ts','facts','description'],sourceMap:true},out=convert(request,targets);
    assert.deepEqual(out,registered.convert(request,targets));assert.equal(out.ok,true);
    const newDoc=codeOf(out,'json');assert.deepEqual(importJSON(newDoc).ir,fresh.before.ir);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    const replay=checked(newDoc);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),newDoc);assert.equal(codeOf(replay,'ts'),fresh.code);
    const actual=out.files.find(f=>f.target==='ts').map,generated=paths(g);
    for(const [path,r] of paths(o)){
      const gen=generated.find(([p])=>p===path)[1];assert.deepEqual(actual.find(m=>m.path===path),{path,...gen,source:{path,...r}});
      for(const result of [compile(fresh.before.ir,{target:'ts',sourceMap:true}),replay]){assert.equal(result.ok,true);const map=result.files.find(f=>f.target==='ts').map;assert.deepEqual(map.find(m=>m.path===path),{path,...gen});assert.ok(map.every(m=>!Object.hasOwn(m,'source')));}
    }
    assert.ok(!actual.some(m=>m.path===root+'/init/typeArg'));
    const portable=convert(request,{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(x=>x.target===target&&x.keyword==='ts.instantiation'&&x.path===root+'/init'));
    if(kind==='A'||kind==='B'){
      assert.deepEqual(fresh.before.links,expected);
      for(const mode of RUNTIME_MODES)for(const text of [source,fresh.code]){const e=executeAuthored(text,mode);if(kind==='A')assert.deepEqual([e.numberId(7),e.use(7)],[7,7]);else assert.deepEqual([e.stringId('hi'),e.use('hi'),e.stringId===e.id],['hi','hi',true]);}
      const saved=JSON.parse(newDoc);const oldVersion=structuredClone(saved);oldVersion.version=1;assert.equal(checked(JSON.stringify(oldVersion)).ok,false);
      for(const edit of [n=>n.text=null,n=>n.text='(id<'+arg+'>)',n=>n.target.name='nope',n=>n.typeArg='boolean',n=>n.typeArg=arg==='number'?'string':'number',n=>n.text='id<'+(arg==='number'?'string':'number')+'>',n=>n.target.sourceSpan={start:55,end:57},n=>n.extra=true]){
        const bad=structuredClone(saved);edit(bad.ir.body[o.u.file.statements.indexOf(o.decl)].init);refused(bad);
      }
      const edited=structuredClone(saved);edited.ir.body[0].name='identity';edited.ir.body[1].init.target.name='identity';edited.ir.body[1].init.text='identity<'+arg+'>';
      const result=checked(JSON.stringify(edited));assert.equal(result.ok,true);assert.ok(codeOf(result,'ts').includes('identity<'+arg+'>'));if(opts.sourceTrivia)assert.equal(emit(edited.ir,'ts',{source}).code,null);
    }
  }
  const A=sources.A,app='import {numberId} from "./dep.mjs";\nexport function external(x:number):number{return numberId(x);}\n',original={'app.mts':app,'dep.mts':A};
  for(const [i,map] of [[0,original],...[{}, {sourceTrivia:'preserve'}].map(opts=>[1,Object.fromEntries(Object.entries(original).map(([k,v])=>[k,roundTrip(v,'input',opts).code]))])]){
    const p=resolveProject({files:map,entry:'app.mts'}),r=compareNativeImports({files:map,compiler:{module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,verbatimModuleSyntax:true}});
    assert.equal(r.status,'measured');assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);assert.deepEqual(r.diagnostics,[]);assert.equal(r.bindings.length,1);assert.equal(r.edges[0].status,'verified');assert.deepEqual(p.reachable,['app.mts','dep.mts']);
    const [b]=r.bindings;assert.deepEqual(b.at,i?{start:25,end:33}:{start:8,end:16});assert.deepEqual(b.matched,{file:'dep.mts',start:i?71:46,end:i?92:65});assert.equal(b.status,'verified');assert.equal(b.relation,'contains');assert.deepEqual(b.native.declarations,[b.matched]);assert.deepEqual(b.virtual.declaration,{file:'dep.mts',path:'/body/1',start:i?58:33,end:i?93:66});
    assert.deepEqual(p.links,[{from:'app.mts',at:'/body/0/items/0',name:'numberId',to:'dep.mts',binding:'export',imported:'numberId',declaration:'/body/1'}]);
  }
  const controls=[A.replace('numberId(x)','numberId("bad")'),A.replace('id<number>','id<number,string>'),A.replace('id<T>(x:T):T','id(x:number):number'),A.replace('<T>','<T extends string>'),A.replace('id<number>','id<unknown>'),'import {id} from "./dep.mjs";\n'+A.slice(A.indexOf('export const')),A.replace('id<number>','id<number[]>').replace('use(x:number):number','use(x:number[]):number[]'),A.split('\n').slice(1,2).concat(A.split('\n').slice(0,1),A.split('\n').slice(2)).join('\n'),'function id<T>(x:T):T;\n'+A,A.replace('numberId=','numberId:(x:number)=>number='),A.replace('const numberId','let numberId'),A.replace('id<number>;','id<number>, other=1;'),'class C {static id<T>(x:T):T{return x;}}\n'+A.slice(A.indexOf('export const')).replace('id<number>','C.id<number>'),A.replace('id<number>','id</*comment*/number>'),'function id<T>(x:T):T{return x;}\nfunction use(x:number):number{const numberId=id<number>;return numberId(x);}\n',sources.AP,sources.BP];
  for(const source of controls)for(const opts of [{},{sourceTrivia:'preserve'}]){const a=roundTrip(source,'input',opts),b=roundTrip(source,'input',{...opts,[nativeInstantiationReadMode]:false});assert.deepEqual(a,b);assert.equal(has(a.before.ir),false);if(a.ok)assertDiagnosticIdentity(compileAuthored(source,CHECK_MODE),compileAuthored(a.code,CHECK_MODE));}
});
