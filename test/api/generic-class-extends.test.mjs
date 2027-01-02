// LIRA-279: one ordinary local generic extends. Historical documents below
// were captured by the actual previous reader on published 2df87bdd, before edits.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import ts from 'typescript';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit} from '../../tools/bidirectional/index.mts';
import {nativeClassExtendsReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,assertRawAstEqual,assertDiagnosticIdentity,exactNodeAt,assertDeclaration,assertReceiverOwner,executeAuthored} from '../helpers/ts-authored-oracle.mts';
const source='export class Base<T> { value(x:T):T{return x;} }\nexport class Child<T> extends Base<T> { more(x:T):T{return this.value(x);} }\n';
const canonical='// module input\nexport class Base<T> {\n  value(x: T): T {\n    return x;\n  }\n}\n\nexport class Child<T> extends Base<T> {\n  more(x: T): T {\n    return this.value(x);\n  }\n}\n';
const plain='export class Plain {}\nexport class Ordinary<T> extends Plain {}\n';
const empty='export class Base<T> {\n}\nexport class Derived<T> extends Base<T> {\n}\n';
const oldDocs=[
  ["{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Base\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": [\n          {\n            \"op\": \"define\",\n            \"kind\": \"method\",\n            \"name\": \"value\",\n            \"modifiers\": {},\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              }\n            ]\n          }\n        ],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Child<T> extends Base<T> { more(x:T):T{return this.value(x);} }\"\n      }\n    ]\n  }\n}", "03e4ed8c0146269de6338eca0e924913ee1bfb7258e8dd12af17caa8d36c1c6b", "23ba57cb62ab5eac2fd8eac136706dc9827aad51b7a7bd6356b06cec92d4821e"],
  ["{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Base\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": [\n          {\n            \"op\": \"define\",\n            \"kind\": \"method\",\n            \"name\": \"value\",\n            \"modifiers\": {},\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              }\n            ]\n          }\n        ],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Child<T> extends Base<T> { more(x:T):T{return this.value(x);} }\"\n      }\n    ]\n  }\n}", "1f99b9550618384b45ec4f3ddb165958e5dcc783a432b58cb6c6c00622206fbb", "23ba57cb62ab5eac2fd8eac136706dc9827aad51b7a7bd6356b06cec92d4821e"],
  ["{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Plain\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": []\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Ordinary\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": \"Plain\",\n        \"implements\": [],\n        \"members\": [],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Base\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": [\n          {\n            \"op\": \"define\",\n            \"kind\": \"method\",\n            \"name\": \"value\",\n            \"modifiers\": {},\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              }\n            ]\n          }\n        ],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Child<T> extends Base<T> { more(x:T):T{return this.value(x);} }\"\n      }\n    ]\n  }\n}", "c7c4ccf658994172377f0fdbbbb5ec0b03af829b0da1be3d6a72bd040a7eab24", "a6a315a82b8c7534359a1f10643c9600ee28327dac8338854d08381891e86be8"],
  ["{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Plain\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": []\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Ordinary\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": \"Plain\",\n        \"implements\": [],\n        \"members\": [],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Base\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": [\n          {\n            \"op\": \"define\",\n            \"kind\": \"method\",\n            \"name\": \"value\",\n            \"modifiers\": {},\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              }\n            ]\n          }\n        ],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Child<T> extends Base<T> { more(x:T):T{return this.value(x);} }\"\n      }\n    ]\n  }\n}", "29eced048e018f4f919e94fe1038414b8b61bc79cdd18744aa7a404893eeb307", "a6a315a82b8c7534359a1f10643c9600ee28327dac8338854d08381891e86be8"],
  ["{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Base\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": [],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Derived<T> extends Base<T> {\\n}\"\n      }\n    ]\n  }\n}", "af951eb8005801c8684d943daefeb2b55729137aa2c24812726759e2a247eeaa", "4c446fc0a164f3ee7cdb950ec8d2fa6121ff9be464a24b0c68a5f0a3fd59d077"],
  ["{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Base\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": [],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Derived<T> extends Base<T> {\\n}\"\n      }\n    ]\n  }\n}", "b4ed3ea758cba49e599beb7548f609e3b303f3c73ee443e155e03a1fe45f742f", "4c446fc0a164f3ee7cdb950ec8d2fa6121ff9be464a24b0c68a5f0a3fd59d077"],
];
const sha=s=>createHash('sha256').update(s).digest('hex');
const range=(start,end)=>({start,end});
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const model={kind:'ts.generic',name:'Base',args:['T']};
const links=[
  {at:'/body/0/members/0/body/0/value',name:'x',binding:'/body/0/members/0/params/0',capture:false},
  {at:'/body/1/members/0/body/0/value/callee',name:'this',binding:'/body/1/members/0',capture:false},
  {at:'/body/1/members/0/body/0/value/args/0',name:'x',binding:'/body/1/members/0/params/0',capture:false}
];
const registered=createLira({plugins:[typescript]});
const dx=u=>u.semantic.map(({code,start,end,text})=>[code,start,end,text]);
function proveCompiler(text,generated){
  const u=compileAuthored(text,CHECK_MODE);
  assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  const spans=generated?[[109,116],[109,113],[114,115],[16,77],[98,99],[41,75],[148,161],[148,152],[121,166],[159,160],[126,130]]:
    [[79,86],[79,83],[84,85],[0,48],[68,69],[23,46],[108,121],[108,112],[89,123],[119,120],[94,97]];
  const [heritage,base,arg,baseDecl,tp,method,call,receiver,owner,x,formal]=spans.map(([a,b])=>range(a,b));
  const h=exactNodeAt(u,heritage,ts.isExpressionWithTypeArguments);
  assert.equal(h.expression,exactNodeAt(u,base,ts.isIdentifier));
  assert.equal(h.typeArguments[0].typeName,exactNodeAt(u,arg,ts.isIdentifier));
  assertDeclaration(u,h.expression,ts.SyntaxKind.ClassDeclaration,baseDecl);
  assertDeclaration(u,h.typeArguments[0].typeName,ts.SyntaxKind.TypeParameter,tp);
  const c=exactNodeAt(u,call,ts.isCallExpression);
  assertDeclaration(u,c.expression.name,ts.SyntaxKind.MethodDeclaration,method);
  assertReceiverOwner(u,exactNodeAt(u,receiver,n=>n.kind===ts.SyntaxKind.ThisKeyword),owner);
  assertDeclaration(u,exactNodeAt(u,x,ts.isIdentifier),ts.SyntaxKind.Parameter,formal);
  return u;
}
function runtime(text,mode){
  const {Base,Child}=executeAuthored(text,mode),obj={value:1},child=new Child();
  return [child instanceof Base,child instanceof Child,child.more(obj)===obj,child.more(7)];
}

test('one ordinary same-file generic class extends preserves native heritage and local links while historical checked classes replay',()=>{
  assert.equal(sha(canonical),'60109677bcb69fc7650c5a971c5c46ae2f0e5254c1c9636387c2c914f26b5975');
  const original=proveCompiler(source,false);
  for(const [index,options] of [{},{sourceTrivia:'preserve'}].entries()){
    const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options);
    const child=parsed.ir.body[1];assert.deepEqual([child.op,child.kind,child.extends,child.typeParams,child.nativeExtends],['define','class','Base',['T'],model]);
    assert.deepEqual(child.members.map(m=>[m.kind,m.name]),[['method','more']]);assert.deepEqual(child.members[0].body[0].value.callee,{kind:'member',parts:['this','value']});
    assert.deepEqual(parsed.links,links);assert.deepEqual(parsed.diagnostics,[]);assert.equal(trip.ok,true);assert.equal(trip.code,canonical);
    assert.deepEqual(trip.after.links,links);assert.deepEqual(trip.after.ir,parsed.ir);assert.deepEqual(trip.after.diagnostics,[]);
    for(const [path,a,b,c,d] of [
      ['/body/0',0,48,16,77],['/body/1',49,125,79,168],['/body/1/nativeExtends',79,86,109,116],
      ['/body/1/members/0',89,123,121,166],['/body/1/members/0/params/0',94,97,126,130],
      ['/body/1/members/0/body/0',101,122,141,162],['/body/1/members/0/body/0/value',108,121,148,161],
      ['/body/1/members/0/body/0/value/callee',108,118,148,158],['/body/1/members/0/body/0/value/args/0',119,120,159,160]
    ]){assert.deepEqual(parsed.spans[path],range(a,b));assert.deepEqual(trip.after.spans[path],range(c,d));}
    assert.equal(source.slice(79,86),'Base<T>');assert.equal(trip.code.slice(109,116),'Base<T>');assert.equal(parsed.spans['/body/1/nativeExtends/args/0'],undefined);
    const regenerated=proveCompiler(trip.code,true);assertRawAstEqual(original,regenerated);assertDiagnosticIdentity(original,regenerated);
    for(const mode of RUNTIME_MODES){assert.deepEqual(runtime(source,mode),[true,true,true,7]);assert.deepEqual(runtime(trip.code,mode),[true,true,true,7]);}
    const request={from:'ts',source,...options},targets={target:['json','ts'],sourceMap:true};
    const out=convert(request,targets);assert.equal(out.ok,true);assert.deepEqual(out,registered.convert(request,targets));assert.equal(codeOf(out,'ts'),canonical);
    const doc=codeOf(out,'json');assert.equal(JSON.parse(doc).version,index+2);assert.deepEqual(importJSON(doc).ir,parsed.ir);assert.deepEqual(importJSON(doc).links,links);
    const replay=checked(doc);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),doc);assert.equal(codeOf(replay,'ts'),canonical);
    const maps=out.files.find(f=>f.target==='ts').map;for(const [path,start,end,a,b] of [['/body/1',79,168,49,125],['/body/1/nativeExtends',109,116,79,86]]){
      assert.deepEqual(maps.find(m=>m.path===path),{path,start,end,source:{path,start:a,end:b}});
      for(const result of [compile(parsed.ir,{target:'ts',sourceMap:true}),replay]){assert.equal(result.ok,true);const m=result.files.find(f=>f.target==='ts').map;assert.deepEqual(m.find(v=>v.path===path),{path,start,end});assert.ok(m.every(v=>!Object.hasOwn(v,'source')));assert.ok(!m.some(v=>v.path==='/body/1/nativeExtends/args/0'));}
    }
    const saved=JSON.parse(doc);const edited=structuredClone(saved);edited.ir.body[0].name='Origin';edited.ir.body[1].extends='Origin';edited.ir.body[1].nativeExtends.name='Origin';
    const written=checked(JSON.stringify(edited));assert.equal(written.ok,true);assert.ok(codeOf(written,'ts').includes('Child<T> extends Origin<T>'));assert.deepEqual(compileAuthored(codeOf(written,'ts'),CHECK_MODE).semantic,[]);
    if(index===1)assert.equal(emit(edited.ir,'ts',{source}).code,null);
    const bad=[d=>d.version=1,d=>d.ir.body[1].extends='Other',d=>d.ir.body[1].nativeExtends=null,d=>d.ir.body[1].nativeExtends.name='Other',
      d=>d.ir.body[1].nativeExtends.args=[],d=>d.ir.body[1].nativeExtends.args=['T','T'],d=>d.ir.body[1].nativeExtends.args=['U'],d=>d.ir.body[1].nativeExtends.args=[{kind:'ts.generic',name:'T',args:['T']}],
      d=>d.ir.body[1].nativeExtends.text='Base<T>',d=>d.ir.body[1].nativeExtends.sourceSpan=range(79,86),d=>d.ir.body[1].nativeExtends.binding='/body/0',d=>d.ir.body[1].typeBounds=[{}],d=>d.ir.body[1].nativeExtends.extra=true,d=>d.ir.body[1].implements=['Face'],d=>d.ir.body[1].kind='interface'];
    if(index===1)bad.push(d=>d.ir.module.tsTrivia.forged=true);
    for(const edit of bad){const forged=structuredClone(saved);edit(forged);const result=checked(JSON.stringify(forged));assert.equal(result.ok,false,JSON.stringify(forged));assert.deepEqual(result.files,[]);}
    // An unambiguously old opaque document replays. A hybrid that supplies
    // new metadata but asks the same reader to preserve another eligible
    // class as old opaque text must refuse rather than silently reinterpret it.
    const other=source.replaceAll('Base','SecondBase').replaceAll('Child','SecondChild');
    const hybrid=JSON.parse(codeOf(convert({from:'ts',source:source+other,...options},{target:'json'}),'json'));
    const oldOther=importTypeScript(other,undefined,{...options,[nativeClassExtendsReadMode]:false});
    hybrid.ir.body[3]=oldOther.ir.body[1];const hybridResult=checked(JSON.stringify(hybrid));
    assert.equal(hybridResult.ok,false);assert.deepEqual(hybridResult.files,[]);
    const literal=source.replace('more(x:T):T{return this.value(x);}','more(x:T):T{return this.value(x);} marker():string{return "/*inside*/";}');
    const literalTrip=roundTrip(literal,undefined,options);assert.equal(literalTrip.ok,true);
    assert.deepEqual(literalTrip.before.ir.body[1].nativeExtends,model);assert.ok(literalTrip.code.includes('"/*inside*/"'));
    for(const [bundle,at] of [[source,1],[plain+source,3],[empty,1]]){
      const slot=[source,plain+source,empty].indexOf(bundle)*2+index,[historical,hash,textHash]=oldDocs[slot];
      assert.equal(sha(historical),hash);const old=importJSON(historical);assert.equal(old.ir.body[at].op,'opaque');
      const previous=importTypeScript(bundle,undefined,{...options,[nativeClassExtendsReadMode]:false});assert.deepEqual(old.ir,previous.ir);assert.deepEqual(old.links,previous.links);
      const back=checked(historical);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),historical);assert.equal(sha(codeOf(back,'ts')),textHash);
      const fresh=roundTrip(bundle,undefined,options);assert.equal(fresh.ok,true);assert.deepEqual(fresh.before.ir.body[at].nativeExtends,model);
    }
  }
  const portable=convert({from:'ts',source},{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);
  for(const target of ['lira','py'])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword==='ts.type.generic'&&i.path==='/body/1/nativeExtends'));
  const base=source.slice(0,49),child=source.slice(49);
  for(const [text,at,expected] of [
    [child.replace('Base<T>','Missing<T>'),0,[[2304,30,37,'Missing'],[2339,67,72,'value']]],
    [base+child.replace('Base<T>','Base<T, T>'),1,[[2314,79,89,'Base<T, T>'],[2339,116,121,'value']]],
    [base.replace('Base<T>','Base<T extends string>')+child,1,[[2344,99,100,'T']]],
    [base+base+child,2,[[2300,13,17,'Base'],[2300,62,66,'Base']]],
    [source+'const fail: number = "x";\n',1,[[2322,132,136,'fail']]],
    [source+'export namespace Base { export const n=1; }\n',1,[]],
    [base+child.replace('Base<T>','Base<number>').replace('more(x:T):T','more(x:number):number'),1,[]],
    [base+child.replace('Base<T>','Base<(T)>'),1,[]],
    [base+child.replace('Child<T>','Child<Base>').replace('extends Base<T>','extends Base<Base>').replace('more(x:T):T','more(x:Base):Base'),1,[]],
    [base+child.replace('Base<T>','Base</*note*/T>'),1,[]],
    [source.replace('this.value','this./*call*/value'),1,[]],
    [source.replace('Child<T> extends','Child<T> /*header*/ extends'),1,[]],
    ['export interface Face<T> { v:T }\nexport class Child<T> implements Face<T> { v!:T }\n',1,[]],
    ['function mix<T>(x:T):T{return x;}\nexport class Base {}\nexport class Child extends mix(Base) {}\n',2,[]],
    ['import { Base } from "./dep.mjs";\n'+child,1,[[2792,21,32,'"./dep.mjs"'],[2339,98,103,'value']]],
    [child+base,0,[[2449,30,34,'Base']]],
    [base+child.replace('{ more','{ constructor(){super();} more'),1,[]],
    ['class Root {}\n'+base.replace('Base<T>','Base<T> extends Root')+child,2,[]],
  ]){
    const before=compileAuthored(text,CHECK_MODE);assert.deepEqual(before.syntax,[]);assert.deepEqual(dx(before),expected,text);
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const fresh=roundTrip(text,undefined,options),prior=roundTrip(text,undefined,{...options,[nativeClassExtendsReadMode]:false});
      assert.deepEqual(fresh,prior,text);assert.equal(fresh.ok,true,text);assert.equal(fresh.before.ir.body[at].op,'opaque',text);
      assert.equal(fresh.before.ir.body[at].text,text.slice(fresh.before.spans['/body/'+at].start,fresh.before.spans['/body/'+at].end));
      assertDiagnosticIdentity(before,compileAuthored(fresh.code,CHECK_MODE));
    }
  }
});
