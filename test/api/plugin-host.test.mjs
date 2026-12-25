import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { defineWriter, createLira, portableV1, PLUGIN_API_VERSION } from "../../api/plugin.mjs";
import { convert as root } from "../../api/index.mjs";
import { convert as ts, typescript } from "../../api/typescript.mjs";
import { convert as py, python } from "../../api/python.mjs";

const input={from:"lira",source:"module math\ndefine export function twice(x: number) -> number\n  return x * 2"};
const definition=(id="mock",extra={})=>({id,accepts:portableV1,supports:portableV1.features,emit:ctx=>({files:[{name:ctx.ir.module.name+".txt",code:ctx.ir.body[0].name}]}),...extra});
const host=(extra={})=>createLira({plugins:[defineWriter(definition("mock",extra))]});
const refused=(result,target="mock",code="plugin-invalid-result")=>{
  assert.equal(result.ok,false,JSON.stringify(result));assert.ok(result.issues.some(i=>i.target===target&&i.code===code&&i.blocking),JSON.stringify(result.issues));assert.equal(result.files.some(f=>f.target===target),false);
};
test("scoped writer definition is minimal, frozen, isolated and public snapshot is useful",()=>{
  const seen=[];
  const raw=definition("mock",{supports:[...portableV1.features],emit(ctx){
    seen.push(ctx); assert.equal(ctx.contract,portableV1);
    assert.equal(ctx.at("/body/0"),ctx.ir.body[0]);
    assert.equal(ctx.symbolAt("/body/0").name,"twice");
    assert.equal(ctx.at("/body/0/constructor"),undefined);
    assert.equal(ctx.at("/body/length"),undefined);
    assert.equal(ctx.provenance.text,input.source);
    assert.ok(Object.isFrozen(ctx.document.ir.body[0].params));
    assert.ok(Object.isFrozen(ctx.options));
    return {files:[{name:"math.txt",code:ctx.options.prefix+ctx.ir.body[0].name}]};
  }});
  const writer=defineWriter(raw), plugins=[writer], lira=createLira({plugins});
  assert.equal(writer.apiVersion,PLUGIN_API_VERSION);
  assert.equal(writer.version,"0.0.0");
  assert.ok(Object.isFrozen(writer.supports));
  raw.supports.length=0; raw.emit=()=>{throw Error("wrong hook")}; plugins.length=0;
  const opts={target:["mock","json"],pluginOptions:{mock:{prefix:"hello "}}};
  const r=lira.convert(input,opts);
  assert.equal(r.ok,true,JSON.stringify(r.issues));assert.equal(r.files[0].target,"mock");
  assert.deepEqual(r.files[0],{name:"math.txt",code:"hello twice",target:"mock",plugin:"mock",contractRevision:portableV1.revision,module:"math"});
  assert.deepEqual(r.files[1],root(input,{target:"json"}).files[0]);
  opts.pluginOptions.mock.prefix="changed";
  assert.equal(seen[0].options.prefix,"hello ");
  const different=host({emit:()=>({files:[{name:"math.txt",code:"different"}]})}).convert(input,{target:"mock"});
  assert.equal(different.files[0].code,"different");
  assert.equal(lira.convert(input,{target:"mock",pluginOptions:{mock:{prefix:"again "}}}).files[0].code,"again twice");
});

test("registration rejects invalid metadata and duplicate/reserved IDs without invoking accessors",()=>{
  for(const id of ["ts","py","json","typescript","python","constructor","prototype","bad ID","__proto__","a/b","a--b","UPPER",""]){
    assert.throws(()=>defineWriter(definition(id)));
  }
  for(const x of [{apiVersion:2},{apiVersion:"1"},{version:"v1"},{version:"1.2.3-01"},
    {supports:["made-up"]},{supports:["decl.function","decl.function"]},
    {accepts:{...portableV1,catalog:{}}},{accepts:{...portableV1,revision:"fake"}},
    {check:async()=>[]},{emit:async()=>({files:[]})},{emit:123},{project:true}]){
    assert.throws(()=>defineWriter(definition("mock",x)));
  }
  let reads=0;
  const accessor={...definition(),get accepts(){reads++;return portableV1;}};
  assert.throws(()=>defineWriter(accessor));assert.equal(reads,0);
  const sparse=[];sparse.length=1;
  assert.throws(()=>defineWriter(definition("mock",{supports:sparse})));
  const w=defineWriter(definition());
  assert.throws(()=>createLira({plugins:[w,w]}));
  assert.throws(()=>createLira({plugins:[typescript,typescript]}));
  assert.throws(()=>createLira({plugins:[{role:"builtin-reader",id:"typescript"}]}));
  assert.throws(()=>createLira({plugins:[w],discover:true}));
  // A descriptor from another copy may be structurally identical, but no
  // revision-only impersonation or mutable unvalidated metadata is trusted.
  assert.equal(defineWriter(definition("copy",{accepts:structuredClone(portableV1)})).accepts,portableV1);
});

test("all feature preflight refuses before check/emit; invalid input, profile, version and options fail closed",()=>{
  let checks=0,emits=0;
  const w=defineWriter(definition("mock",{supports:[],check(){checks++;},emit(){emits++;return {files:[{name:"x",code:"x"}]};}}));
  const lira=createLira({plugins:[w,typescript,python]});
  const r=lira.convert(input,{target:["mock","ts"]});
  refused(r,"mock","unsupported-output");
  assert.equal(r.issues.filter(i=>i.target==="mock").length,8);
  assert.ok(r.issues.some(i=>i.path==="/body/0"&&i.start===12));
  assert.deepEqual(r.files,root(input,{target:"ts"}).files);
  for(const opts of [{documentVersion:2},{documentVersion:3},{contractRevision:"wrong"},{entry:true},{sourceMap:true}]){
    assert.equal(lira.convert(input,{target:"mock",...opts}).ok,false);
  }
  const bad={from:"lira",source:"module math\ndefine function f() -> number\n  return missing"};
  assert.equal(lira.convert(bad,{target:["mock","ts"]}).files.length,0);
  for(const native of [{from:"ts",source:"function f(x:number){return x%2;}"},{from:"ts",source:"function f(){ do {} while(false); }"},{from:"py",source:"def f(x: float) -> float: return x"}]){
    const target=native.from;
    const mixed=lira.convert(native,{target:["mock",target]});
    refused(mixed,"mock","plugin-contract-incompatible");
    assert.deepEqual(mixed.files,(target==="ts"?ts:py)(native,{target}).files);
  }
  assert.equal(checks,0);assert.equal(emits,0);
});

test("contextual refusal, host spans and independent target outcomes",()=>{
  let emits=0;
  const lira=host({check:()=>[{code:"unsupported-number",message:"Not supported here",path:"/body/0"}],
    emit:()=>{emits++;return {files:[{name:"never",code:"never"}]};}});
  const r=lira.convert(input,{target:["ts","mock","json"]});
  refused(r,"mock","unsupported-number");assert.equal(emits,0);
  assert.deepEqual(r.files.map(f=>f.target),["ts","json"]);
  const i=r.issues.find(i=>i.target==="mock");
  assert.equal(i.start,12);assert.equal(i.line,2);assert.equal(i.column,1);assert.equal(i.plugin,"mock");
  const success=host({check:()=>[{code:"narrow-rule",message:"Note",blocking:false}],emit:()=>({files:[{name:"ok.txt",code:"ok"}],issues:[{code:"emit-note",message:"Note",blocking:false}]})})
    .convert(input,{target:"mock"});
  assert.equal(success.ok,true);assert.equal(success.issues.length,2);
  const blocked=host({emit:()=>({files:[{name:"bad.txt",code:"partial"}],issues:[{code:"late-blocker",message:"Cannot preserve target semantics"}]})})
    .convert(input,{target:["mock","json"]});
  refused(blocked,"mock","late-blocker");
  assert.equal(blocked.files.length,1);
});

test("malformed hook results are refused atomically without executing getters or leaking exceptions",async()=>{
  let reads=0;
  const cycle={};cycle.files=[cycle];
  const sparse=[];sparse.length=1;
  const invalid = [
    null, undefined, [], {}, {files:[]}, {files:sparse}, {files:[{name:"ok",code:1}]},
    {files:[{name:"ok",code:"x",target:"ts"}]}, {files:[{name:"ok",code:"x",map:[]}]},
    {files:[{name:"ok",code:"x"}],extra:true}, {files:[{name:"ok",code:"x"}],issues:[{code:"bad",message:"bad",path:"/body/99"}]},
    {files:[{name:"ok",code:"x"}],issues:[{code:"bad",message:"bad",target:"ts"}]},
    {files:[{name:"ok",get code(){reads++;return "x";}}]},
    {get files(){reads++;return [{name:"ok",code:"x"}];}},
    {files:[{name:"ok",code:"x"}],toJSON(){reads++;return {};}},
    {files:[{name:"ok",code:"x"}],[Symbol("x")]:true},
    Object.create({files:[{name:"ok",code:"x"}]}),cycle,
    {then(){reads++;}}, Promise.resolve({files:[{name:"ok",code:"x"}]}),
  ];
  for(const raw of invalid) refused(host({emit:()=>raw}).convert(input,{target:["mock","json"]}));
  let called=0;
  refused(host({check:()=>[{code:"bad",message:"bad",get path(){reads++;return "/body/0";}}],emit(){called++;}}).convert(input,{target:"mock"}));
  assert.equal(called,0);
  assert.equal(reads,0);
  const r=host({emit:()=>{throw Error("SECRET C:\\Users\\hidden");}}).convert(input,{target:["mock","json"]});
  refused(r,"mock","plugin-exception");assert.doesNotMatch(JSON.stringify(r.issues),/SECRET|hidden/);
  refused(host({emit:()=>Promise.reject(Error("async secret"))}).convert(input,{target:"mock"}));
  refused(host({emit:()=>vm.runInNewContext('Promise.reject(Error("cross-realm emit secret"))')}).convert(input,{target:"mock"}));
  refused(host({check:()=>vm.runInNewContext('Promise.reject(Error("cross-realm check secret"))')}).convert(input,{target:"mock"}));
  refused(host({emit:()=>({files:[{name:"x",code:Promise.reject(Error("nested secret"))}]})}).convert(input,{target:"mock"}));
  await new Promise(resolve=>setImmediate(resolve));
});

test("output path safety, duplicate and cross-target collision policy",()=>{
  for(const path of ["../out","a/../b","./a","a//b","a/","/a","C:x","a\\b","https://x","a\0b","a.","a ","CON.txt","nul","COM1.py","LPT9","CON .txt","CONIN$","CONOUT$.txt","CLOCK$","a:b","a\u0080b","a\ud800b"]){
    refused(host({emit:()=>({files:[{name:"good.txt",code:"good"},{name:path,code:"bad"}]})}).convert(input,{target:["mock","json"]}));
  }
  for(const names of [["a","A"],["a","a/b"],["a/b","A"],["caf\u00e9","cafe\u0301"],["x","x"]]){
    refused(host({emit:()=>({files:names.map(name=>({name,code:"x"}))})}).convert(input,{target:"mock"}));
  }
  const writer=defineWriter(definition("mock",{emit:()=>({files:[{name:"MATH.JSON",code:"custom"}]})}));
  const lira=createLira({plugins:[writer]});
  const firstBuiltin=lira.convert(input,{target:["json","mock"]});
  refused(firstBuiltin,"mock");assert.equal(firstBuiltin.files[0].target,"json");
  const firstExternal=lira.convert(input,{target:["mock","json"]});
  refused(firstExternal,"json");assert.equal(firstExternal.files[0].target,"mock");
});

test("immutable context and input/options data refuse mutation without contaminating subsequent conversions",()=>{
  const r=host({emit:ctx=>{ctx.ir.body[0].name="corrupt";return {files:[{name:"a",code:"bad"}]};}}).convert(input,{target:["mock","ts"]});
  refused(r,"mock","plugin-exception");assert.deepEqual(r.files,root(input,{target:"ts"}).files);
  let reads=0;
  const evil={get source(){reads++;return input.source;},from:"lira"};
  assert.equal(host().convert(evil,{target:"mock"}).ok,false);
  const options={target:"mock",pluginOptions:{mock:{get data(){reads++;}}}};
  assert.equal(host().convert(input,options).ok,false);
  assert.equal(reads,0);
  const circular={};circular.x=circular;
  for(const x of [circular,{x:undefined},{x:Infinity},{x:-0},new Date(),{x:()=>1}]){
    assert.equal(host().convert(input,{target:"mock",pluginOptions:{mock:x}}).ok,false);
  }
  assert.equal(host().convert(input,{target:["mock","mock"]}).ok,false);
});

test("built-in adapter composition preserves existing APIs without advertising native external contracts",()=>{
  const lira=createLira({plugins:[typescript,python]});
  assert.deepEqual(lira.convert(input,{target:["ts","py","json"]}),root(input,{target:["ts","py","json"]}));
  const tsi={from:"ts",source:"function f(x:number){return x%2;}",sourceTrivia:"preserve"};
  assert.deepEqual(lira.convert(tsi,{target:["ts","json"]}),ts(tsi,{target:["ts","json"]}));
  const pyi={from:"py",source:"def f(x: float) -> float: return x"};
  assert.deepEqual(lira.convert(pyi,{target:["py","json"]}),py(pyi,{target:["py","json"]}));
  const noParser=createLira();
  assert.equal(noParser.convert(tsi,{target:"ts"}).issues[0].code,"requires-typescript");
  const unknown=host().convert(input,{target:["unknown","json"]});
  refused(unknown,"unknown","unsupported-output");
});
