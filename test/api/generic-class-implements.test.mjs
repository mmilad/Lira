// LIRA-280: one ordinary local generic implements. Historical documents below
// were captured by the actual previous reader on published a6e606e2, before edits.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import ts from 'typescript';
import {convert,compile,compareNativeImports,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit} from '../../tools/bidirectional/index.mjs';
import {nativeClassImplementsReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,assertRawAstEqual,assertDiagnosticIdentity,exactNodeAt,assertDeclaration,assertReceiverOwner,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const face='export interface Face<T> { read(x:T):T; }\n';
const impl='export class Impl<T> implements Face<T> { read(x:T):T{return this.keep(x);} keep(x:T):T{return x;} }\n';
const source=face+impl;
const extendsSource='export class Base<T> { value(x:T):T{return x;} }\nexport class Child<T> extends Base<T> { more(x:T):T{return this.value(x);} }\n';
const canonical='// module input\nexport interface Face<T> {\n  read(x: T): T;\n}\n\nexport class Impl<T> implements Face<T> {\n  read(x: T): T {\n    return this.keep(x);\n  }\n  keep(x: T): T {\n    return x;\n  }\n}\n';
const oldDocs=[
  ["{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"ts.interface\",\n        \"name\": \"Face\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"typeParameters\": [\n          {\n            \"name\": \"T\"\n          }\n        ],\n        \"members\": [\n          {\n            \"kind\": \"ts.method_signature\",\n            \"name\": \"read\",\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\"\n          }\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Impl<T> implements Face<T> { read(x:T):T{return this.keep(x);} keep(x:T):T{return x;} }\"\n      }\n    ]\n  }\n}", "be872465a21757051ea3a7264fe4b6a15ec967526ac057cef7116ae18cee7c95", "f866b65cdd33f4776fc3c41851ac33d60997d51fa77927a000423fa98c243001"],
  ["{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"ts.interface\",\n        \"name\": \"Face\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"typeParameters\": [\n          {\n            \"name\": \"T\"\n          }\n        ],\n        \"members\": [\n          {\n            \"kind\": \"ts.method_signature\",\n            \"name\": \"read\",\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\"\n          }\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Impl<T> implements Face<T> { read(x:T):T{return this.keep(x);} keep(x:T):T{return x;} }\"\n      }\n    ]\n  }\n}", "e913f09cd14c86afbe4c24dcd0c7a52556046241a85f020d7dc51a3a648df6de", "f866b65cdd33f4776fc3c41851ac33d60997d51fa77927a000423fa98c243001"],
  ["{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Base\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": [\n          {\n            \"op\": \"define\",\n            \"kind\": \"method\",\n            \"name\": \"value\",\n            \"modifiers\": {},\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              }\n            ]\n          }\n        ],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Child\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": \"Base\",\n        \"implements\": [],\n        \"members\": [\n          {\n            \"op\": \"define\",\n            \"kind\": \"method\",\n            \"name\": \"more\",\n            \"modifiers\": {},\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"call\",\n                  \"callee\": {\n                    \"kind\": \"member\",\n                    \"parts\": [\n                      \"this\",\n                      \"value\"\n                    ]\n                  },\n                  \"args\": [\n                    {\n                      \"kind\": \"ref\",\n                      \"name\": \"x\"\n                    }\n                  ]\n                }\n              }\n            ]\n          }\n        ],\n        \"typeParams\": [\n          \"T\"\n        ],\n        \"nativeExtends\": {\n          \"kind\": \"ts.generic\",\n          \"name\": \"Base\",\n          \"args\": [\n            \"T\"\n          ]\n        }\n      },\n      {\n        \"op\": \"ts.interface\",\n        \"name\": \"Face\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"typeParameters\": [\n          {\n            \"name\": \"T\"\n          }\n        ],\n        \"members\": [\n          {\n            \"kind\": \"ts.method_signature\",\n            \"name\": \"read\",\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\"\n          }\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Impl<T> implements Face<T> { read(x:T):T{return this.keep(x);} keep(x:T):T{return x;} }\"\n      }\n    ]\n  }\n}", "633a9a87362be26e109f8b0832a76714d50445d9d1ebf4f28d2c9a714f6ef7bd", "2c02abaf339957ee4b112ded6fee72df8a2836865ab51cae21844f2663d6a25e"],
  ["{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Base\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": null,\n        \"implements\": [],\n        \"members\": [\n          {\n            \"op\": \"define\",\n            \"kind\": \"method\",\n            \"name\": \"value\",\n            \"modifiers\": {},\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              }\n            ]\n          }\n        ],\n        \"typeParams\": [\n          \"T\"\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"class\",\n        \"name\": \"Child\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"extends\": \"Base\",\n        \"implements\": [],\n        \"members\": [\n          {\n            \"op\": \"define\",\n            \"kind\": \"method\",\n            \"name\": \"more\",\n            \"modifiers\": {},\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"call\",\n                  \"callee\": {\n                    \"kind\": \"member\",\n                    \"parts\": [\n                      \"this\",\n                      \"value\"\n                    ]\n                  },\n                  \"args\": [\n                    {\n                      \"kind\": \"ref\",\n                      \"name\": \"x\"\n                    }\n                  ]\n                }\n              }\n            ]\n          }\n        ],\n        \"typeParams\": [\n          \"T\"\n        ],\n        \"nativeExtends\": {\n          \"kind\": \"ts.generic\",\n          \"name\": \"Base\",\n          \"args\": [\n            \"T\"\n          ]\n        }\n      },\n      {\n        \"op\": \"ts.interface\",\n        \"name\": \"Face\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"typeParameters\": [\n          {\n            \"name\": \"T\"\n          }\n        ],\n        \"members\": [\n          {\n            \"kind\": \"ts.method_signature\",\n            \"name\": \"read\",\n            \"params\": [\n              {\n                \"name\": \"x\",\n                \"type\": \"T\"\n              }\n            ],\n            \"returns\": \"T\"\n          }\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ClassDeclaration\",\n        \"text\": \"export class Impl<T> implements Face<T> { read(x:T):T{return this.keep(x);} keep(x:T):T{return x;} }\"\n      }\n    ]\n  }\n}", "6e3b4ae23fdcf7545997af87e7f4a06ea8b9f68d009a28d849085bb850192777", "2c02abaf339957ee4b112ded6fee72df8a2836865ab51cae21844f2663d6a25e"],
];
const sha=s=>createHash('sha256').update(s).digest('hex');
const range=(start,end)=>({start,end});
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const model=[{kind:'ts.generic',name:'Face',args:['T']}];
const links=[
  {at:'/body/1/members/0/body/0/value/callee',name:'this',binding:'/body/1/members/0',capture:false},
  {at:'/body/1/members/0/body/0/value/args/0',name:'x',binding:'/body/1/members/0/params/0',capture:false},
  {at:'/body/1/members/1/body/0/value',name:'x',binding:'/body/1/members/1/params/0',capture:false}
];
const registered=createLira({plugins:[typescript]});
const dx=u=>u.semantic.map(({code,start,end,text})=>[code,start,end,text]);
function proveCompiler(text,generated){
  const u=compileAuthored(text,CHECK_MODE);
  assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  const spans=generated?[[95,102],[95,99],[100,101],[16,61],[81,82],[45,59],[154,187],[134,146],[134,138],[107,151],[144,145],[112,116],[181,182],[159,163]]:
    [[74,81],[74,78],[79,80],[0,41],[60,61],[27,39],[118,140],[103,115],[103,107],[84,117],[113,114],[89,92],[137,138],[123,126]];
  const [heritage,faceName,arg,faceDecl,tp,signature,method,call,receiver,owner,x,formal,retX,keepFormal]=spans.map(([a,b])=>range(a,b));
  const h=exactNodeAt(u,heritage,ts.isExpressionWithTypeArguments);
  assert.equal(h.parent.token,ts.SyntaxKind.ImplementsKeyword);
  assert.equal(h.expression,exactNodeAt(u,faceName,ts.isIdentifier));
  assert.equal(h.typeArguments[0].typeName,exactNodeAt(u,arg,ts.isIdentifier));
  const target=assertDeclaration(u,h.expression,ts.SyntaxKind.InterfaceDeclaration,faceDecl);
  const symbol=u.checker.getSymbolAtLocation(h.expression);assert.ok(symbol.flags&ts.SymbolFlags.Interface);assert.equal(symbol.valueDeclaration,undefined);
  assert.equal(target.members[0],exactNodeAt(u,signature,ts.isMethodSignature));
  assertDeclaration(u,h.typeArguments[0].typeName,ts.SyntaxKind.TypeParameter,tp);
  const c=exactNodeAt(u,call,ts.isCallExpression);
  const own=assertDeclaration(u,c.expression.name,ts.SyntaxKind.MethodDeclaration,method);
  assert.notEqual(own,target.members[0]);
  assertReceiverOwner(u,exactNodeAt(u,receiver,n=>n.kind===ts.SyntaxKind.ThisKeyword),owner);
  assertDeclaration(u,exactNodeAt(u,x,ts.isIdentifier),ts.SyntaxKind.Parameter,formal);
  assertDeclaration(u,exactNodeAt(u,retX,ts.isIdentifier),ts.SyntaxKind.Parameter,keepFormal);
  return u;
}
function runtime(text,mode){
  const exports=executeAuthored(text,mode),{Impl}=exports,obj={value:1},instance=new Impl();
  return [Object.keys(exports),Object.getPrototypeOf(Impl.prototype)===Object.prototype,Object.getPrototypeOf(Impl)===Function.prototype,instance.read(obj)===obj,instance.read(7),Object.hasOwn(exports,'Face')];
}

test('one ordinary same-file generic class implements preserves type-only native heritage and local links while historical checked classes replay',()=>{
  assert.equal(sha(canonical),'ed15cdca8a95e9f4c81d816fad27ff51479ecc4f42b9345ffffcb6a3c411667b');
  const original=proveCompiler(source,false);
  for(const [index,options] of [{},{sourceTrivia:'preserve'}].entries()){
    const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options),target=parsed.ir.body[0],child=parsed.ir.body[1];
    assert.deepEqual([target.op,target.name,target.members[0].kind],['ts.interface','Face','ts.method_signature']);
    assert.deepEqual([child.op,child.kind,child.extends,child.implements,child.typeParams,child.nativeImplements],['define','class',null,['Face'],['T'],model]);
    assert.ok(!Object.hasOwn(child,'nativeExtends'));assert.deepEqual(child.members.map(m=>[m.kind,m.name]),[['method','read'],['method','keep']]);
    assert.deepEqual(child.members[0].body[0].value.callee,{kind:'member',parts:['this','keep']});
    assert.deepEqual(parsed.links,links);assert.deepEqual(parsed.diagnostics,[]);assert.equal(trip.ok,true);assert.equal(trip.code,canonical);
    assert.deepEqual(trip.after.links,links);assert.deepEqual(trip.after.ir,parsed.ir);assert.deepEqual(trip.after.diagnostics,[]);
    for(const [path,a,b,c,d] of [
      ['/body/0',0,41,16,61],['/body/0/members/0',27,39,45,59],['/body/1',42,142,63,189],['/body/1/nativeImplements/0',74,81,95,102],
      ['/body/1/members/0',84,117,107,151],['/body/1/members/0/params/0',89,92,112,116],
      ['/body/1/members/0/body/0/value',103,115,134,146],['/body/1/members/0/body/0/value/callee',103,112,134,143],['/body/1/members/0/body/0/value/args/0',113,114,144,145],
      ['/body/1/members/1',118,140,154,187],['/body/1/members/1/params/0',123,126,159,163],['/body/1/members/1/body/0/value',137,138,181,182]
    ]){assert.deepEqual(parsed.spans[path],range(a,b));assert.deepEqual(trip.after.spans[path],range(c,d));}
    assert.equal(source.slice(74,81),'Face<T>');assert.equal(trip.code.slice(95,102),'Face<T>');assert.equal(parsed.spans['/body/1/nativeImplements/0/args/0'],undefined);
    const regenerated=proveCompiler(trip.code,true);assertRawAstEqual(original,regenerated);assertDiagnosticIdentity(original,regenerated);
    for(const mode of RUNTIME_MODES){assert.deepEqual(runtime(source,mode),[['Impl'],true,true,true,7,false]);assert.deepEqual(runtime(trip.code,mode),[['Impl'],true,true,true,7,false]);}
    const request={from:'ts',source,...options},targets={target:['json','ts'],sourceMap:true};
    const out=convert(request,targets);assert.equal(out.ok,true);assert.deepEqual(out,registered.convert(request,targets));assert.equal(codeOf(out,'ts'),canonical);
    const doc=codeOf(out,'json');assert.equal(JSON.parse(doc).version,index+2);assert.deepEqual(importJSON(doc).ir,parsed.ir);assert.deepEqual(importJSON(doc).links,links);
    const replay=checked(doc);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),doc);assert.equal(codeOf(replay,'ts'),canonical);
    const maps=out.files.find(f=>f.target==='ts').map;for(const [path,start,end,a,b] of [['/body/1',63,189,42,142],['/body/1/nativeImplements/0',95,102,74,81]]){
      assert.deepEqual(maps.find(m=>m.path===path),{path,start,end,source:{path,start:a,end:b}});
      for(const result of [compile(parsed.ir,{target:'ts',sourceMap:true}),replay]){assert.equal(result.ok,true);const m=result.files.find(f=>f.target==='ts').map;assert.deepEqual(m.find(v=>v.path===path),{path,start,end});assert.ok(m.every(v=>!Object.hasOwn(v,'source')));assert.ok(!m.some(v=>v.path==='/body/1/nativeImplements/0/args/0'));}
    }
    const saved=JSON.parse(doc);const edited=structuredClone(saved);edited.ir.body[0].name='Contract';edited.ir.body[1].implements=['Contract'];edited.ir.body[1].nativeImplements[0].name='Contract';
    const written=checked(JSON.stringify(edited));assert.equal(written.ok,true);assert.ok(codeOf(written,'ts').includes('Impl<T> implements Contract<T>'));assert.deepEqual(compileAuthored(codeOf(written,'ts'),CHECK_MODE).semantic,[]);
    if(index===1)assert.equal(emit(edited.ir,'ts',{source}).code,null);
    const bad=[d=>d.version=1,d=>d.ir.body[1].extends='Base',d=>d.ir.body[1].nativeExtends={kind:'ts.generic',name:'Base',args:['T']},d=>d.ir.body[1].implements=['Other'],d=>d.ir.body[1].implements.push('Other'),d=>d.ir.body[1].nativeImplements=null,d=>d.ir.body[1].nativeImplements=[],d=>d.ir.body[1].nativeImplements.push(model[0]),d=>d.ir.body[1].nativeImplements[0].name='Other',
      d=>d.ir.body[1].nativeImplements[0].args=[],d=>d.ir.body[1].nativeImplements[0].args=['T','T'],d=>d.ir.body[1].nativeImplements[0].args=['U'],d=>d.ir.body[1].nativeImplements[0].args=[{kind:'ts.generic',name:'T',args:['T']}],d=>d.ir.body[1].nativeImplements[0].text='Face<T>',d=>d.ir.body[1].nativeImplements[0].sourceSpan=range(74,81),d=>d.ir.body[1].nativeImplements[0].binding='/body/0',d=>d.ir.body[1].typeBounds=[{}],d=>d.ir.body[1].nativeImplements[0].extra=true,d=>d.ir.body[1].kind='interface'];
    if(index===1)bad.push(d=>d.ir.module.tsTrivia.forged=true);
    for(const edit of bad){const forged=structuredClone(saved);edit(forged);const result=checked(JSON.stringify(forged));assert.equal(result.ok,false,JSON.stringify(forged));assert.deepEqual(result.files,[]);}
    // The existing extends reader mode must not upgrade old opaque implements.
    for(const [bundle,at,slot] of [[source,1,index],[extendsSource+source,3,2+index]]){
      const [historical,hash,textHash]=oldDocs[slot];assert.equal(sha(historical),hash);
      const old=importJSON(historical);assert.equal(old.ir.body[at].op,'opaque');
      const previous=importTypeScript(bundle,undefined,{...options,[nativeClassImplementsReadMode]:false});assert.deepEqual(old.ir,previous.ir);assert.deepEqual(old.links,previous.links);
      if(at===3){assert.deepEqual(old.ir.body[1].nativeExtends,{kind:'ts.generic',name:'Base',args:['T']});assert.equal(old.links.length,3);}
      const back=checked(historical);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),historical);assert.equal(sha(codeOf(back,'ts')),textHash);
      const fresh=roundTrip(bundle,undefined,options);assert.equal(fresh.ok,true);assert.deepEqual(fresh.before.ir.body[at].nativeImplements,model);
      if(at===3)assert.deepEqual(fresh.before.ir.body[1].nativeExtends,{kind:'ts.generic',name:'Base',args:['T']});
    }
    const other=source.replaceAll('Face','SecondFace').replaceAll('Impl','SecondImpl');
    const hybrid=JSON.parse(codeOf(convert({from:'ts',source:source+other,...options},{target:'json'}),'json'));
    hybrid.ir.body[3]=importTypeScript(other,undefined,{...options,[nativeClassImplementsReadMode]:false}).ir.body[1];
    const hybridResult=checked(JSON.stringify(hybrid));assert.equal(hybridResult.ok,false);assert.deepEqual(hybridResult.files,[]);
    const plain=face.replace('Face<T>','Face').replaceAll(':T',':number')+impl.replace('Face<T>','Face').replaceAll(':T',':number');
    const plainTrip=roundTrip(plain,undefined,options),plainPrior=roundTrip(plain,undefined,{...options,[nativeClassImplementsReadMode]:false});
    assert.deepEqual(plainTrip,plainPrior);assert.equal(plainTrip.ok,true);assert.equal(plainTrip.before.ir.body[1].extends,null);assert.deepEqual(plainTrip.before.ir.body[1].implements,['Face']);assert.ok(!Object.hasOwn(plainTrip.before.ir.body[1],'nativeImplements'));assert.deepEqual(plainTrip.before.links,links);
    const literal=source.replace('keep(x:T):T{return x;}','keep(x:T):T{return x;} marker():string{return "/*inside*/";}');
    const literalTrip=roundTrip(literal,undefined,options);assert.equal(literalTrip.ok,true);assert.deepEqual(literalTrip.before.ir.body[1].nativeImplements,model);assert.ok(literalTrip.code.includes('"/*inside*/"'));
  }
  const portable=convert({from:'ts',source},{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);
  for(const target of ['lira','py'])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword==='ts.type.generic'&&i.path==='/body/1/nativeImplements/0'));
  for(const [text,at,expected] of [
    [impl.replace('Face<T>','Missing<T>'),0,[[2304,32,39,'Missing']]],
    [face+impl.replace('Face<T>','Face<T, T>'),1,[[2314,74,84,'Face<T, T>']]],
    [face.replace('Face<T>','Face<T extends string>')+impl,1,[[2344,94,95,'T']]],
    [face+impl.replace('read(x:T):T','read(x:number):number').replace('return this.keep(x);','return x;'),1,[[2416,84,88,'read']]],
    [face+impl.replace('Impl<T>','Impl<Face>').replace('Face<T>','Face<Face>').replaceAll('x:T','x:Face').replaceAll('):T','):Face'),1,[[2315,77,87,'Face<Face>']]],
    [face+face+impl,2,[]],
    [face+'export const Face=1;\n'+impl,2,[]],
    [source+'const fail: number = "x";\n',1,[[2322,149,153,'fail']]],
    [impl+face,0,[]],
    [face+impl.replace('Face<T>','Face<number>').replaceAll('x:T','x:number').replaceAll('):T','):number'),1,[]],
    [face+impl.replace('Face<T>','Face<(T)>'),1,[]],
    [face+impl.replace('Face<T>','Face</*type*/T>'),1,[]],
    [source.replace('this.keep','this./*call*/keep'),1,[]],
    [face+'interface Other<T>{keep(x:T):T;}\n'+impl.replace('Face<T>','Face<T>, Other<T>'),2,[]],
    [face+'type Alias<T>=Face<T>;\n'+impl.replace('Face<T>','Alias<T>'),2,[]],
    ['export class Face<T>{read(x:T):T{return x;}}\n'+impl,1,[]],
    [face+impl.replace('{ read','{ constructor(){} read'),1,[]],
    [face+impl.replace('{ read','{ extra!:T; read'),1,[]],
    [face+'class Parent {}\n'+impl.replace('implements','extends Parent implements'),2,[]],
    [face+impl.replace('Impl<T>','Impl<const T>'),1,[]],
    [face+impl.replace('Face<T>','Face<T,>'),1,[[1009,80,81,',']]],
    ['interface Root<T>{read(x:T):T;}\n'+face.replace('Face<T>','Face<T> extends Root<T>')+impl,2,[]],
    ['type Face<T>={read(x:T):T};\n'+impl,1,[]],
    [source+'export namespace Face { export const tag=1; }\n',1,[]],
    ['import type { Face } from "./face.mjs";\n'+impl,1,[[2792,26,38,'"./face.mjs"']]]
  ]){
    const before=compileAuthored(text,CHECK_MODE);assert.deepEqual(before.syntax,[]);assert.deepEqual(dx(before),expected,text);
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const fresh=roundTrip(text,undefined,options),prior=roundTrip(text,undefined,{...options,[nativeClassImplementsReadMode]:false});
      assert.deepEqual(fresh,prior,text);assert.equal(fresh.ok,true,text);assert.equal(fresh.before.ir.body[at].op,'opaque',text);
      assert.equal(fresh.before.ir.body[at].text,text.slice(fresh.before.spans['/body/'+at].start,fresh.before.spans['/body/'+at].end));
      assertDiagnosticIdentity(before,compileAuthored(fresh.code,CHECK_MODE));
    }
  }
  // Separate existing explicit-map import evidence does not authorize the
  // local reader to model an imported generic interface's class heritage.
  const imported='import type { Face } from "./face.mjs";\n'+impl;
  const compiler={module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,verbatimModuleSyntax:true};
  const linked=compareNativeImports({files:{'app.mts':imported,'face.mts':face},compiler});
  assert.deepEqual(linked.diagnostics,[]);assert.equal(linked.bindings.length,1);assert.deepEqual(linked.nativeOnly,[]);
  const binding=linked.bindings[0];assert.deepEqual([binding.name,binding.typeOnly,binding.status,binding.native.declarations,binding.virtual.declaration],['Face',true,'verified',[{file:'face.mts',start:0,end:41}],{file:'face.mts',path:'/body/0',start:0,end:41}]);
  const missing=compareNativeImports({files:{'app.mts':imported},compiler});
  assert.deepEqual(missing.diagnostics.map(({code,start,end,text})=>[code,start,end,text]),[[2307,26,38,'"./face.mjs"']]);
  assert.equal(missing.bindings[0].status,'missing');assert.deepEqual(missing.bindings[0].native.declarations,[]);assert.equal(missing.bindings[0].virtual.declaration,undefined);
  assert.equal(importTypeScript(imported).ir.body[1].op,'opaque');
  const mergeUnit=compileAuthored(face+face+impl,CHECK_MODE),mergeHeritage=mergeUnit.file.statements[2].heritageClauses[0].types[0];
  const mergeSymbol=mergeUnit.checker.getSymbolAtLocation(mergeHeritage.expression);assert.deepEqual(mergeSymbol.declarations.map(d=>[d.getStart(mergeUnit.file),d.end]),[[0,41],[42,83]]);assert.equal(mergeSymbol.valueDeclaration,undefined);
  const valueUnit=compileAuthored(face+'export const Face=1;\n'+impl,CHECK_MODE),valueHeritage=valueUnit.file.statements[2].heritageClauses[0].types[0];
  const valueSymbol=valueUnit.checker.getSymbolAtLocation(valueHeritage.expression);assert.deepEqual(valueSymbol.declarations.map(d=>[d.getStart(valueUnit.file),d.end]),[[0,41],[55,61]]);assert.ok(valueSymbol.valueDeclaration);
});
