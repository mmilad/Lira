import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,resolveProject,compareNativeImports,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR} from '../../tools/bidirectional/index.mts';
import {nativeDefaultClassReadMode,nativeDefaultFunctionReadMode,runtimeDefaultImportReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,rawAst,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mts';
const sources={
  "C": "function normalize(x:number):number{return x;}\nexport default class Service {value:number;constructor(x:number){this.value=normalize(x);}read():number{return this.value;}}\nexport function make(x:number):Service{return new Service(x);}\n",
  "E": "function normalize(x:number):number{return x;}\nexport default class Service {value:number;constructor(x:number){this.value=normalize(x);}read():number{return this.value;}}\nexport function make(x:number):Service{return new Service(x);}\nexport { Service };\n",
  "S": "function normalize(x:number):number{return x;}\nexport default class Service {value:number;constructor(x:number){this.value=x;}read():number{return this.value;}}\nexport function make(x:number):Service{return new Service(x);}\n",
  "KC": "const key=\"other\";\nexport class Other {[key](n:number):number{return n;}}\nfunction normalize(x:number):number{return x;}\nexport default class Service {value:number;constructor(x:number){this.value=normalize(x);}read():number{return this.value;}}\nexport function make(x:number):Service{return new Service(x);}\n",
  "CK": "function normalize(x:number):number{return x;}\nexport default class Service {value:number;constructor(x:number){this.value=normalize(x);}read():number{return this.value;}}\nexport function make(x:number):Service{return new Service(x);}\nconst key=\"other\";\nexport class Other {[key](n:number):number{return n;}}\n",
  "IKC": "import helper from \"./dep.mjs\";\nconst key=\"other\";\nexport class Other {[key](n:number):number{return n;}}\nfunction normalize(x:number):number{return x;}\nexport default class Service {value:number;constructor(x:number){this.value=normalize(x);}read():number{return this.value;}}\nexport function make(x:number):Service{return new Service(x);}\n",
  "CKI": "function normalize(x:number):number{return x;}\nexport default class Service {value:number;constructor(x:number){this.value=normalize(x);}read():number{return this.value;}}\nexport function make(x:number):Service{return new Service(x);}\nconst key=\"other\";\nexport class Other {[key](n:number):number{return n;}}\nimport helper from \"./dep.mjs\";\n",
  "D": "function normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\n"
};
const archive=JSON.parse(gunzipSync(Buffer.from("H4sIAAAAAAAAA+1cTW/jNhD9KwRPCWAkQHuzsaekCwQ+9JC9xUHBleiEtUSpFOXaNfTfC4n6pKjY2cRxrLzkYnNG4pCc4bw3lPywoyshfTqlN3RCo1gndLrLJtSPPDqlu4UkZEHXXCUikgs6Jb9NTJNQ+bdCnn8NIz8NeKspb4zivKERThqRZCE3QiHjVHdkSZQqj8+F9LuXG41sUvX5M/K3ucZDdWnddbtzny+FbHeeC1f1zZep9HQxto5CY5+MVMgC8Z99izDyxVJwlRSDzjqymCkWJh3bLPvsXjaduxup3saVDWn4k6tqBsxf1nx57HSuuE6VTLpXdjR6E+c0rppAcz+HfWsWpN0ld02w4svetb2xd8XZ0Dirj81sO5c8itk/qb1eAZNPKXsq+9SJJU62UrONEd4ELEluuRcwxRy+oflGG0W+iSOlic+XLA008fLryD1Xa+FxsivmZ2pWYOZFMtEq9XSkLjZl4+VOP4vkqtD7VvvZxeZylinO/IvLUm9nloA02rMsayZtz2y8NQBCtnrZ99urVc1JLtAq5Y3ss0ZIuVynDJHaN5yB0gzSZWqlxdRTfzqdZvf7d4co2RemxA5V0o5Rh9wZyuZD8T1byIxOqBf5nE7p9TUxOz8xKUJWnkpaoTIlZShVH8xoy4DZzBYyW8j8/6Sh2vRfjyGPqo75tS0t+yX/t2rPuyoGQ7OJK2WXWfOHEmvB6JTGiidcrTl9IZf/frpc3lLRiTHaCpO2g+rkSpc6nSh9YrFx+m58e9GaK+4bieVogA/9WAR8AHwYnA3AB8AHuwnwYRTw4Q8wfpenImUjZSNlI2UjZR8nZb/svJU3dRZHaP463xmauAVlgWDFrWQaBIAX7wwvWjfb1Rdls0HcgbJF04yyBTCQa5zAQMBAbSkwUK0FDAQMdJ4Y6B61F5fPAncAd3wE7tgAbDhdA2BjhGDjDBP4YfF5rIORexQoUKAAUABQAFAYcg0ABQAFAIX513xpolgVJu0KVWPfim9fkZeFFNqxezX9BUJzxQIrMNrhmGgl5FNPoY75BY30c3dTqiPgbXt24b2DE/Gn6fWdd2y+0Vz6dQWvO5lhHPCQS+1CcCHPnf2Avb4avE6uvCiMU839v8zFjp21WO03443iLtaO1evK2NByc66fI99h07C/kZeSnmMybDv7uYUckABJf4N+7Bm1DyOS4Xw4aPievEj25EbyS/lJHpSf7Pk4CDBIpsWa35RO+cMGfSaZFGFHdg8rvn28kFXesFKE/EjkBr4CvoIDVVAXUJdTU5dimsiKb8m3BhbOWhThtSlEfiI69GmeLZ/j3bRT11DB0sDS2gsFlgaWBpYGlgaWBpYGlgaW1tcCS/tiLO1m/iXPr4ADhowDDgAOAA4ADjjp6y+oa6GuhbqW207UtcZZ1zqcGYHFVIN5f444xI1wgtU04y0A8DTXOMHTwNPaUvC0Wgs8DTwNPA08DTwNPA087Z152t1YX8ISoeNXgEwXRuHq2ufxVfh3Dy7rbcDrtJQ7kKXw6p8Sct3G6NQ/JbSgzzyIX4J5QBVAFUAVQBWWElAFnmpElcyyGFUyVMlQJRsyu9//mTzVaCA9MUiZLFUUdmH87Dh0CWS0/+jjHd5QO/75Hiisa0FAYUFh2wsFCgsKCwoLCgsKCwoLCnuqEAGFBYU9Lwp7M78b58kn0ALQAtAC0ALQwmD/eCy0lKH6VctQ/WqLUf1C9euTVL9GewyyOJg2gr0d72nYg0j5IHHE2WfTjHcbQWJd4zxwnweJBYkFiR0yu98/SGwpA4mtZSCxbTFILEgsSKw9uSCxILH0FmefrtgAbTw72vjWJVepLRsTTzq9S3gssJG3UckFfAg1HIIZBgK3BxNGwLscEObWpMLvpX/3kEyVKuuUpVLZ5MNplW6rNNLJiR9WpQgiz+JlCD9ris8i/IpNdIyBd2Kc+0vB64CrRZztM6Pow/Gk3C2OO3DcMe5dErgVLgHcCtwK3Pq1wg+4dXS49fF/1TGEiZW1AAA=","base64")).toString());
const historical=[["3471f99b08c0ebc1a417a682ac3357753dd75d4083e19e287ed059dbc9c21561","342ea8565d305b523460838b919b6cfec8c2771bb62f6294bd0f3983df59f804"],["cb90dcf9d60dbff2bad916616042cf55db7010a0dbca7e8f12dc22e67e5fb8f5","342ea8565d305b523460838b919b6cfec8c2771bb62f6294bd0f3983df59f804"],["30d8d552186675ceeb0d60cbe4d3bfb70d3388f85d00d4232e0bb840bfdc7215","3ef4aea1772491e31bdd90529791250c1b9bce3d1fff12fbeae9b1bee7bf96c2"],["ce3ef89a85857118f112be10ac81b31a75d9e0b755d1c5179124725ee0c50937","3ef4aea1772491e31bdd90529791250c1b9bce3d1fff12fbeae9b1bee7bf96c2"],["67db0371ca1da81291e749c32cf26a8597fba70486bbb2c41e28a173ecc0b5c7","40271d0b0059ec1fef6f9f856e5e6c6b835febb7edfa3fc9dabd5eb54ebd34a4"],["a77aa1f71b35265a6b47d4d017363e9bfe33dca9da53d41370f2dac1862cf15d","40271d0b0059ec1fef6f9f856e5e6c6b835febb7edfa3fc9dabd5eb54ebd34a4"],["c7df9bc0d73bdead063f4a9e8b88b64f3590bebc5ab417834c37a9874483d249","32845b152620de8480994eca77ed7a3b4c8747d3b3c9136b3e1a3a661513d9cb"],["245d3e8e30929161fbe52e53d63f528f4ff7a4d956334c6468ac425f54c14c21","32845b152620de8480994eca77ed7a3b4c8747d3b3c9136b3e1a3a661513d9cb"],["1f18a39ca202e3b7d796f9fe0d9913e1f43893e93c939a46009b371afb2f3c63","c52fb2f7affc9609316abf1b3e726a6ec46912fd6d79fe99d4592f0d76c0ac21"],["fa407b31f9ce597ecdc723d029ce6dd5c7392595b933836d88ff01eb40718a33","c52fb2f7affc9609316abf1b3e726a6ec46912fd6d79fe99d4592f0d76c0ac21"],["fdf5c26963c8dc9299a312df99b229ebbe00968c57dde214eda472ace0a09b83","830140ce0f044c3ebdcc2e2e9a878494fd4149358ed6fe8a948d03b763129a8c"],["254b09c10e3cdb13d107cb0d450c1c2fa61fcc58fb916f7fdfa9490ea59d633b","830140ce0f044c3ebdcc2e2e9a878494fd4149358ed6fe8a948d03b763129a8c"],["cf13c3463ffd19c56af0761927489c2e6fb1be0e19074c36e389fc0b6da993d9","bb273ba9f92d52e286201e7aaa79e79b00101a3f0c3160041bea9066896e51b8"],["9e44bc485ac2eecb98a032e1720d4031fa4510573713bfc7744441ee0e612f76","bb273ba9f92d52e286201e7aaa79e79b00101a3f0c3160041bea9066896e51b8"],["7004258aad8da56abcbfa06a2fa01dc7b534a26fed90334c7afaa3450e394dad","274507e17e1d6ef22259276f0b1994183f2e2b6f67898f87e9be3234e31e55fb"],["4a3caa84aec3cd69b180b140be8769b80e6cc7e17ddf003acc55d0331b09ea3a","274507e17e1d6ef22259276f0b1994183f2e2b6f67898f87e9be3234e31e55fb"]];
const sha=s=>createHash('sha256').update(s).digest('hex');
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const span=(u,n)=>({start:n.getStart(u.file),end:n.end});
const has=n=>!!n&&typeof n==='object'&&(Object.hasOwn(n,'nativeDefaultClassText')||Object.values(n).some(has));
function refused(doc){
  const text=JSON.stringify(doc),r=checked(text);assert.equal(r.ok,false);assert.deepEqual(r.files,[]);
  assert.equal(importJSON(text).ir,null);assert.equal(serializeIR(doc.ir).code,null);assert.equal(emit(doc.ir,'ts').code,null);
  for(const target of ['ts','json','facts','description','ir','lira','py']){
    const c=compile(doc.ir,{target});assert.equal(c.ok,false);assert.deepEqual(c.files,[]);
    const v=convert({from:'json',source:text},{target});assert.equal(v.ok,false);assert.deepEqual(v.files,[]);
  }
}
function compiler(source,kind){
  const u=compileAuthored(source,CHECK_MODE),c=u.file.statements.find(s=>ts.isClassDeclaration(s)&&s.modifiers?.some(t=>t.kind===ts.SyntaxKind.DefaultKeyword));
  assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic.map(d=>d.code),['IKC','CKI'].includes(kind)?[2792]:[]);
  const sym=u.checker.getSymbolAtLocation(c.name),ex=u.checker.getExportsOfModule(u.checker.getSymbolAtLocation(u.file));
  assert.equal(sym,ex.find(x=>x.name==='default'));assert.equal(sym.flags,ts.SymbolFlags.Class);assert.equal(sym.valueDeclaration,c);assert.deepEqual(sym.declarations,[c]);assert.equal(u.checker.resolveName(c.name.text,c,ts.SymbolFlags.Value,false),sym);
  const [f,ctor,m]=c.members,p=ctor.parameters[0],w=ctor.body.statements[0],r=m.body.statements[0],v=w.expression.right,make=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='make');
  assert.equal(u.checker.getSymbolAtLocation(make.type.typeName),sym);assert.equal(u.checker.getSymbolAtLocation(make.body.statements[0].expression.expression),sym);
  assertDeclaration(u,w.expression.left.name,ts.SyntaxKind.PropertyDeclaration,span(u,f));assertDeclaration(u,r.expression.name,ts.SyntaxKind.PropertyDeclaration,span(u,f));
  if(ts.isCallExpression(v)){const h=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='normalize');assertDeclaration(u,v.expression,ts.SyntaxKind.FunctionDeclaration,span(u,h));assertDeclaration(u,v.arguments[0],ts.SyntaxKind.Parameter,span(u,p));}
  else assertDeclaration(u,v,ts.SyntaxKind.Parameter,span(u,p));
  if(kind==='E')assert.equal(u.checker.getAliasedSymbol(ex.find(x=>x.name==='Service')),sym);else assert.equal(ex.find(x=>x.name==='Service'),undefined);
  return {u,c,f,ctor,m,p,w,r,v};
}
function paths(o,root){
  const {u,c,f,ctor,m,p,w,r,v}=o,a=root+'/members/1/body/0',b=root+'/members/2/body/0';
  const pairs=[[root,c],[root+'/members/0',f],[root+'/members/1',ctor],[root+'/members/1/params/0',p],[root+'/members/2',m],[a,w],[a+'/target',w.expression.left],[a+'/value',v],[b,r],[b+'/value',r.expression]];
  if(ts.isCallExpression(v))pairs.push([a+'/value/callee',v.expression],[a+'/value/args/0',v.arguments[0]]);
  return pairs.map(([path,n])=>[path,span(u,n)]);
}
test('native named default class preserves local identity and exact default export through retained checked replay',()=>{
  for(const [i,{kind,opts,doc,code}] of archive.entries()){
    const source=sources[kind],old=importJSON(doc),prior=importTypeScript(source,undefined,{...opts,[nativeDefaultClassReadMode]:false});
    assert.equal(sha(doc),historical[i][0]);assert.equal(sha(code),historical[i][1]);assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const back=checked(doc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),doc);assert.equal(codeOf(back,'ts'),code);
    const fresh=roundTrip(source,undefined,opts);assert.equal(fresh.ok,true);assert.equal(fresh.code,code);
    const request={from:'ts',source,...opts},targets={target:['json','ts','facts','description'],sourceMap:true},out=convert(request,targets);
    assert.deepEqual(out,registered.convert(request,targets));assert.equal(out.ok,true);
    const newDoc=codeOf(out,'json');assert.equal(checked(newDoc).ok,true);
    if(kind==='D'){assert.equal(newDoc,doc);assert.equal(has(fresh.before.ir),false);continue;}
    const o=compiler(source,kind),g=compiler(fresh.code,kind),root='/body/'+o.u.file.statements.indexOf(o.c),n=fresh.before.ir.body[o.u.file.statements.indexOf(o.c)];
    assert.equal(n.nativeDefaultClassText,o.c.getText(o.u.file));assert.equal(n.kind,'class');assert.deepEqual(importJSON(newDoc).ir,fresh.before.ir);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    if(['C','E','S'].includes(kind)){
      const link=(at,name,binding)=>({at,name,binding,capture:false}),a=root+'/members/1/body/0',b=root+'/members/2/body/0';
      const links=[link('/body/0/body/0/value','x','/body/0/params/0'),link(a+'/target','this',root+'/members/1'),
        ...(kind==='S'?[link(a+'/value','x',root+'/members/1/params/0')]:[link(a+'/value/callee','normalize','/body/0'),link(a+'/value/args/0','x',root+'/members/1/params/0')]),
        link(b+'/value','this',root+'/members/2'),link('/body/2/body/0/value/args/0','x','/body/2/params/0'),link('/body/2/body/0/value','Service',root)];
      assert.deepEqual(fresh.before.links,links);assert.deepEqual(fresh.after.links,links);
      if(kind==='C')assert.deepEqual(span(o.u,o.c),{start:47,end:171});
    }
    assertDiagnosticIdentity(o.u,g.u);assert.deepEqual(rawAst(o.c,o.u.file),rawAst(g.c,g.u.file));
    if(['C','E','S'].includes(kind)){
      assertRawAstEqual(o.u,g.u);
      for(const mode of RUNTIME_MODES)for(const text of [source,fresh.code]){const e=executeAuthored(text,mode),z=new e.default(7);assert.deepEqual(Object.keys(e).sort(),kind==='E'?['Service','default','make']:['default','make']);assert.equal(e.default.name,'Service');assert.deepEqual(Object.keys(z),['value']);assert.equal(z.constructor,e.default);assert.equal(z.read(),7);assert.equal(e.make(8).read(),8);assert.ok(e.make(8) instanceof e.default);assert.equal(e.Service,kind==='E'?e.default:undefined);}
    }
    const generated=paths(g,root),actual=out.files.find(f=>f.target==='ts').map;
    for(const [path,r] of paths(o,root)){
      const gen=generated.find(([p])=>p===path)[1];assert.deepEqual(actual.find(m=>m.path===path),{path,...gen,source:{path,...r}});
      for(const result of [compile(fresh.before.ir,{target:'ts',sourceMap:true}),checked(newDoc)]){assert.equal(result.ok,true);const map=result.files.find(f=>f.target==='ts').map;assert.deepEqual(map.find(m=>m.path===path),{path,...gen});assert.ok(map.every(m=>!Object.hasOwn(m,'source')));}
    }
    const portable=convert(request,{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(x=>x.target===target&&x.keyword==='ts.export.default'&&x.path===root));
    if(kind==='C'){
      const saved=JSON.parse(newDoc);const old=structuredClone(saved);old.version=1;assert.equal(checked(JSON.stringify(old)).ok,false);
      for(const edit of [n=>n.nativeDefaultClassText=null,n=>n.nativeDefaultClassText=n.nativeDefaultClassText.replace('normalize(x)','x'),n=>n.members[1].params[0].name='y',n=>n.name='Other',n=>n.modifiers.export=false,n=>n.members[0].extra=true,n=>n.members[1].params[0].sourceSpan={start:102,end:110},n=>n.members[2].body[0].value.parts[1]='other',n=>n.nativeDefaultFunctionText=n.nativeDefaultClassText]){
        const bad=structuredClone(saved);edit(bad.ir.body[1]);refused(bad);
      }
      const edited=structuredClone(saved),cls=edited.ir.body[1];cls.nativeDefaultClassText=cls.nativeDefaultClassText.replace('constructor(x:number)','constructor(y:number)').replace('normalize(x)','normalize(y)');cls.members[1].params[0].name='y';cls.members[1].body[0].value.args[0].name='y';
      const result=checked(JSON.stringify(edited));assert.equal(result.ok,true);assert.ok(codeOf(result,'ts').includes('constructor(y:number)'));if(opts.sourceTrivia)assert.equal(emit(edited.ir,'ts',{source}).code,null);
    }
  }
  const A='import Service from "./dep.mjs";\nexport function use(x:number):Service{return new Service(x);}\n',T='import type Service from "./dep.mjs";\nexport type Instance=Service;\n',N=A.replace('import Service','import { Service }');
  for(const [kind,a,d] of [['runtime',A,sources.C],['type',T,sources.C],['named',N,sources.C],['alias',N,sources.E]]){
    const original={'app.mts':a,'dep.mts':d};
    for(const [i,map] of [[0,original],...[{}, {sourceTrivia:'preserve'}].map(opts=>[1,Object.fromEntries(Object.entries(original).map(([k,v])=>[k,roundTrip(v,undefined,opts).code]))])]){
      const p=resolveProject({files:map,entry:'app.mts'}),r=compareNativeImports({files:map,compiler:{module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,verbatimModuleSyntax:true}});
      assert.equal(r.status,'measured');assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);assert.equal(r.bindings.length,1);assert.equal(r.edges[0].status,'verified');assert.deepEqual(p.reachable,kind==='type'?['app.mts']:['app.mts','dep.mts']);
      const [b]=r.bindings,offset=kind==='runtime'?7:kind==='type'?12:9,decl={file:'dep.mts',start:i?72:47,end:i?196:171};assert.deepEqual(b.at,{start:offset+i*16,end:offset+i*16+7});assert.equal(b.typeOnly,kind==='type');
      if(kind==='named'){assert.equal(b.native.state,'export-missing');assert.equal(b.virtual.state,'not-exported');assert.equal(b.status,'missing');assert.deepEqual(p.links,[]);assert.deepEqual(r.diagnostics.map(({code,start,end,text})=>[code,start,end,text]),[[2614,offset+i*16,offset+i*16+7,'Service']]);}
      else{assert.deepEqual(r.diagnostics,[]);assert.deepEqual(b.native.declarations,[decl]);assert.deepEqual(b.virtual.declaration,{...decl,path:'/body/1'});assert.deepEqual([b.status,b.relation,b.matched],['verified','exact',decl]);assert.deepEqual(p.links,[{from:'app.mts',at:'/body/0/items/0',name:'Service',to:'dep.mts',binding:'export',imported:kind==='alias'?'Service':'default',declaration:'/body/1',...(kind==='type'?{lane:'type',meaning:'both'}:{})}]);}
    }
  }
  const C=sources.C,controls=[C.replace('class Service','class').replace('function make(x:number):Service{return new Service(x);}','function make(x:number):number{return x;}'),C.replace('class Service','class Service<T>').replace(':Service{return new Service(x);}',':Service<number>{return new Service<number>(x);}'),C.replace('value:number;','value:number;/*comment*/'),C.replace('value:number;','value:number;static extra=1;'),C.replace('class Service {','class Service extends Object {'),C+'export default class Other {}\n',C+'class Service {}\n',C.replace('normalize(x)','normalize("x")')];
  for(const source of controls)for(const opts of [{},{sourceTrivia:'preserve'}]){const a=roundTrip(source,undefined,opts),b=roundTrip(source,undefined,{...opts,[nativeDefaultClassReadMode]:false});assert.deepEqual(a,b);assert.equal(has(a.before.ir),false);if(a.ok)assertDiagnosticIdentity(compileAuthored(source,CHECK_MODE),compileAuthored(a.code,CHECK_MODE));}
  const exterior=A.replace(':Service{return new Service(x);}',':number{return new Service(x).read();}');assert.equal(roundTrip(exterior,undefined,{sourceTrivia:'preserve'}).ok,false);
});
