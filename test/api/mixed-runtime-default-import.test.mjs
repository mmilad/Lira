// LIRA-276: exact bounded mixed runtime default/type-only named import.
// All four saved documents below are actual reader output at published
// develop 6620be59e1b4527638a081fa454b4371a810ac85 (not reconstructed IR).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {convert,compile,resolveProject,compareNativeImports,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit} from '../../tools/bidirectional/index.mts';
import {mixedRuntimeDefaultImportReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {measureProject} from '../../tools/ts_project_gate.mjs';
const oldDocs=[
  "{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ImportDeclaration\",\n        \"text\": \"import run, { type Input } from \\\"./dep.mjs\\\";\"\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"f\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"Input\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"call\",\n              \"callee\": {\n                \"kind\": \"ref\",\n                \"name\": \"run\"\n              },\n              \"args\": [\n                {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              ]\n            }\n          }\n        ]\n      }\n    ]\n  }\n}",
  "{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ImportDeclaration\",\n        \"text\": \"import run, { type Input } from \\\"./dep.mjs\\\";\"\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"f\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"Input\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"call\",\n              \"callee\": {\n                \"kind\": \"ref\",\n                \"name\": \"run\"\n              },\n              \"args\": [\n                {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              ]\n            }\n          }\n        ]\n      }\n    ]\n  }\n}",
  "{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"import\",\n        \"source\": \"./base.mjs\",\n        \"style\": \"default\",\n        \"items\": [\n          {\n            \"name\": \"default\",\n            \"alias\": \"base\"\n          }\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ImportDeclaration\",\n        \"text\": \"import run, { type Input } from \\\"./dep.mjs\\\";\"\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"f\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"Input\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"call\",\n              \"callee\": {\n                \"kind\": \"ref\",\n                \"name\": \"base\"\n              },\n              \"args\": [\n                {\n                  \"kind\": \"call\",\n                  \"callee\": {\n                    \"kind\": \"ref\",\n                    \"name\": \"run\"\n                  },\n                  \"args\": [\n                    {\n                      \"kind\": \"ref\",\n                      \"name\": \"x\"\n                    }\n                  ]\n                }\n              ]\n            }\n          }\n        ]\n      }\n    ]\n  }\n}",
  "{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"import\",\n        \"source\": \"./base.mjs\",\n        \"style\": \"default\",\n        \"items\": [\n          {\n            \"name\": \"default\",\n            \"alias\": \"base\"\n          }\n        ]\n      },\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ImportDeclaration\",\n        \"text\": \"import run, { type Input } from \\\"./dep.mjs\\\";\"\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"f\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"Input\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"call\",\n              \"callee\": {\n                \"kind\": \"ref\",\n                \"name\": \"base\"\n              },\n              \"args\": [\n                {\n                  \"kind\": \"call\",\n                  \"callee\": {\n                    \"kind\": \"ref\",\n                    \"name\": \"run\"\n                  },\n                  \"args\": [\n                    {\n                      \"kind\": \"ref\",\n                      \"name\": \"x\"\n                    }\n                  ]\n                }\n              ]\n            }\n          }\n        ]\n      }\n    ]\n  }\n}"
];
const source='import run, { type Input } from "./dep.mjs";\nexport function f(x: Input): number { return run(x); }\n';
const combined='import base from "./base.mjs";\nimport run, { type Input } from "./dep.mjs";\nexport function f(x: Input): number { return base(run(x)); }\n';
const dep='export interface Input { x: number; }\nfunction sum(x: Input): number { return x.x + 1; }\nexport { sum as default };\n';
const compiler={module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,verbatimModuleSyntax:true};
const model={op:'import',source:'./dep.mjs',style:'default',items:[{name:'default',alias:'run'},{name:'Input',alias:null,typeOnly:true}]};
const links=[{at:'/body/1/body/0/value/callee',name:'run',binding:'/body/0/items/0',capture:false},{at:'/body/1/body/0/value/args/0',name:'x',binding:'/body/1/params/0',capture:false}];
const canonical='// module input\nimport run, { type Input } from "./dep.mjs";\n\nexport function f(x: Input): number {\n  return run(x);\n}\n';
const sha=s=>createHash('sha256').update(s).digest('hex');
const registered=createLira({plugins:[typescript]});
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const checkedDocument=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const profiles=[{},{sourceTrivia:'preserve'}];

test('one runtime default and one named type-only item preserve separate native lanes and historical checked imports',()=>{
  const goldens=[
    [996,'52c5b38cff6e01d8e8878ee2c54cd7a5163a7128abfd86d7ba6bbb9c1a0df2c8'],
    [1096,'0ee456999703b70508337bc6baf555e8f521313ee0859ec7c07485a53c88f3e5'],
    [1464,'73ac084beb579ad33de96bb9e22814788322aa8a8c63f7b46a7b5c959d2249b5'],
    [1564,'78e175347a8a36a25c98a820f7fe8c6a4fb0a5c0abeb85abd5b7192e95e8b7db']
  ];
  for(const [i,doc] of oldDocs.entries()){
    assert.deepEqual([doc.length,sha(doc)],goldens[i]);
    const old=importJSON(doc),prior=importTypeScript(i<2?source:combined,undefined,{...profiles[i%2],[mixedRuntimeDefaultImportReadMode]:false});
    assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    assert.equal(old.ir.body[i<2?0:1].op,'opaque');assert.equal(old.links.find(l=>l.name==='run').binding,'opaque');
    if(i>=2){assert.equal(old.ir.body[0].style,'default');assert.equal(old.links.find(l=>l.name==='base').binding,'/body/0/items/0');}
    const replay=checkedDocument(doc);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),doc);
    assert.equal(sha(codeOf(replay,'ts')),i<2?'b0db8796bbac8f7eb710a488fcc8c049a00e8fe5aa20644d7f38d4234963c30b':'cd2710798320262a8196ee800ed996deeea28d56e6596130dc3849af7148f763');
  }
  for(const [i,options] of profiles.entries()){
    const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options);
    assert.deepEqual(parsed.ir.body[0],model);assert.deepEqual(parsed.links,links);
    const paths=['/body/0','/body/0/items/0','/body/0/items/1'],original=[[0,44],[7,10],[14,24]],generated=[[16,60],[23,26],[30,40]];
    for(const [k,path] of paths.entries()){
      assert.deepEqual(parsed.spans[path],{start:original[k][0],end:original[k][1]});
      assert.deepEqual(trip.after.spans[path],{start:generated[k][0],end:generated[k][1]});
    }
    assert.equal(source.slice(7,10),'run');assert.equal(source.slice(14,24),'type Input');
    assert.equal(trip.ok,true);assert.equal(trip.code,canonical);assert.deepEqual(trip.after.links,links);
    const request={from:'ts',source,...options},targets={target:['json','ts'],sourceMap:true};
    const out=convert(request,targets);assert.equal(out.ok,true);assert.deepEqual(out,registered.convert(request,targets));assert.equal(codeOf(out,'ts'),canonical);
    const doc=codeOf(out,'json');assert.equal(JSON.parse(doc).version,i+2);assert.deepEqual(importJSON(doc).ir,parsed.ir);assert.deepEqual(importJSON(doc).links,links);
    assert.equal(codeOf(checkedDocument(doc),'ts'),canonical);
    const maps=out.files.find(f=>f.target==='ts').map;
    const generatedResult=compile(parsed.ir,{target:'ts',sourceMap:true});assert.equal(generatedResult.ok,true);assert.equal(codeOf(generatedResult,'ts'),canonical);
    for(const [k,path] of paths.entries()){
      if(i===0&&k>0)continue; // ordinary writer promises only root map, not item maps
      assert.deepEqual(maps.find(m=>m.path===path),{path,start:generated[k][0],end:generated[k][1],source:{path,start:original[k][0],end:original[k][1]}});
      const gm=generatedResult.files[0].map.find(m=>m.path===path);assert.deepEqual([gm.start,gm.end],generated[k]);
      if(i===1)assert.equal(Object.hasOwn(gm,'source'),false);
    }
    const base=JSON.parse(doc),itemNode=d=>d.ir.body[0];
    const malformed=[d=>d.version=1,d=>delete itemNode(d).items,d=>itemNode(d).items=[],d=>itemNode(d).items.reverse(),d=>itemNode(d).items.push({name:'Other',alias:null,typeOnly:true}),d=>itemNode(d).typeOnly=false,d=>itemNode(d).typeOnly=true,d=>itemNode(d).items[0].typeOnly=true,d=>itemNode(d).items[1].typeOnly=false,d=>delete itemNode(d).items[1].typeOnly,d=>itemNode(d).items[1].alias='I',d=>itemNode(d).items[0].alias='invalid-name',d=>itemNode(d).items[1]=null,d=>itemNode(d).items[1].sourceSpan={start:14,end:24},d=>itemNode(d).items[1].binding='/body/1/params/0',d=>itemNode(d).items[1].extra=true,d=>itemNode(d).extra=true];
    if(i===1)malformed.push(d=>d.ir.module.tsTrivia.forged=true);
    for(const change of malformed){const d=structuredClone(base);change(d);const result=checkedDocument(JSON.stringify(d));assert.equal(result.ok,false,JSON.stringify(d));assert.deepEqual(result.files,[]);}
    // Authored edits may change the program; they are not a forged proof of
    // old source identity. A prior-supported plain default is still valid IR.
    for(const [change,unresolved] of [[d=>itemNode(d).items[0].alias='wrong','run'],[d=>itemNode(d).items.pop(),'Input']]){
      const edited=structuredClone(base);change(edited);const d=JSON.stringify(edited),result=checkedDocument(d),u=importJSON(d);
      assert.equal(result.ok,true);assert.ok(u.diagnostics.some(x=>x.code===2304&&x.text===unresolved));
      if(unresolved==='run')assert.equal(u.links.find(l=>l.name==='run').binding,'unresolved');
      if(i===1)assert.equal(emit(edited.ir,'ts',{source}).code,null);
    }
    const freshCombined=roundTrip(combined,undefined,options);assert.equal(freshCombined.ok,true);assert.deepEqual(freshCombined.before.ir.body.slice(0,2).map(n=>n.items.length),[1,2]);assert.equal(freshCombined.before.links.find(l=>l.name==='run').binding,'/body/1/items/0');
  }
  const downgrade=convert({from:'ts',source},{target:'json',documentVersion:1});assert.equal(downgrade.ok,false);assert.deepEqual(downgrade.files,[]);
  const portable=convert({from:'ts',source},{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);
  for(const target of ['lira','py'])for(const [keyword,path] of [['ts.import.default','/body/0'],['ts.import.type','/body/0/items/1']])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword===keyword&&i.path===path));

  const excluded=['import run, { type Input as I } from "./dep.mjs";','import run, { type Input, type Other } from "./dep.mjs";','import run, { type Input, } from "./dep.mjs";','import run, { /* x */ type Input } from "./dep.mjs";','import run, { type Input // x\n } from "./dep.mjs";','import run, /* x */ { type Input } from "./dep.mjs";','import run, { type Input } from /* x */ "./dep.mjs";','import run, { type Input } from "./dep.mjs" /* x */;','import run, { type Input } from "./dep.mjs"; const Input=1;','import run, { type Input } from "./dep.mjs"; type Input=number;','import run, { type Input } from "./dep.mjs"; const run=1;','import run, { type run } from "./dep.mjs";','import run, { type \\u0049nput } from "./dep.mjs";','import \\u0072un, { type Input } from "./dep.mjs";','import run, { type Input } from "./dep.mjs" with { type:"json" };','import run, { Input } from "./dep.mjs";','import type run, { Input } from "./dep.mjs";','import run, * as ns from "./dep.mjs";','import run, { type Input } from "pkg";','import run, { type Input } from "./dep.ts";','import run, { type Input } from "./dep";'];
  for(const text of excluded){
    for(const options of profiles){
      const current=roundTrip(text,undefined,options),prior=roundTrip(text,undefined,{...options,[mixedRuntimeDefaultImportReadMode]:false});
      assert.deepEqual(current,prior,text);assert.ok(!current.before.ir||current.before.ir.body[0].op==='opaque',text);
    }
    const graph=measureProject({'app.mts':text,'dep.mts':dep},{compiler:{verbatimModuleSyntax:true}}).graph;
    assert.ok(![...graph.bindings,...graph.nativeOnly].some(b=>b.name==='run'&&b.imported==='default'),text);
  }
  // Distinct local declarations may legally occupy both TypeScript lanes.
  // Their isolated import binding is not unique, even on a diagnosed-free map.
  for(const [suffix,diagnostics] of [
    [' const Input=1;',[]],
    [' type Input=number;',[[2440,14,24,'type Input']]],
    [' const run=1;',[[2440,7,26,'run, { type Input }']]]
  ]){
    const files={'app.mts':'import run, { type Input } from "./dep.mjs";'+suffix,'dep.mts':dep};
    const r=compareNativeImports({files,compiler});
    assert.deepEqual(r.diagnostics.map(({code,start,end,text})=>[code,start,end,text]),diagnostics);
    assert.deepEqual(r.bindings,[]);assert.deepEqual(r.virtual.links,[]);
    assert.deepEqual(r.nativeOnly.map(b=>[b.name,b.status,b.native.state]),[['run','unverified','resolved'],['Input','unverified','resolved']]);
    // The historical native-only named measurement is retained; no new
    // default is measured on the rejected mixed clause.
    const g=measureProject(files,{compiler:{verbatimModuleSyntax:true}}).graph;
    assert.ok([...g.bindings,...g.nativeOnly].some(b=>b.name==='Input'&&b.imported==='Input'));
    assert.ok(![...g.bindings,...g.nativeOnly].some(b=>b.name==='run'&&b.imported==='default'));
  }
  for(const text of ['import run, { type Input } from "./slash//dep.js";','import run, { type Input } from "./stars/*dep.js";','import run, { type Input } from "./dep.mjs"; /* trailing */']){
    for(const options of profiles){const t=roundTrip(text,undefined,options);assert.equal(t.ok,true);assert.equal(t.before.ir.body[0].items.length,2);}
  }

  const noDefault=dep.replace('function sum','export function sum').replace('export { sum as default };\n','');
  const noType=dep.replace('export interface','interface');
  const opaque=dep.replace('function sum','export default function sum').replace('export { sum as default };\n','');
  for(const [kind,target] of [['good',dep],['no-default',noDefault],['no-type',noType],['missing',null],['opaque',opaque]]){
    const files={'app.mts':source,...(target?{'dep.mts':target}:{})};
    const generated=Object.fromEntries(Object.entries(files).map(([k,v])=>[k,roundTrip(v).code]));
    for(const [i,map] of [files,generated].entries()){
      const p=resolveProject({files:map,entry:'app.mts'}),r=compareNativeImports({files:map,compiler});
      assert.equal(r.status,'measured');assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);assert.equal(r.bindings.length,2);assert.equal(r.edges.length,1);
      const [run,input]=r.bindings;assert.deepEqual([run.name,run.imported,run.binding,run.typeOnly,run.at],['run','default','default',false,{start:7+i*16,end:10+i*16}]);
      assert.deepEqual([input.name,input.imported,input.binding,input.typeOnly,input.at],['Input','Input','import',true,{start:14+i*16,end:24+i*16}]);
      assert.deepEqual([r.edges[0].status,r.edges[0].typeOnly],kind==='missing'?['missing',false]:['verified',false]);
      assert.deepEqual(p.reachable,kind==='missing'?['app.mts']:['app.mts','dep.mts']);
      const dx=r.diagnostics.map(({code,start,end,text,file})=>[code,start,end,text,file]);
      const expected=kind==='no-default'?[[1192,7+16*i,10+16*i,'run','app.mts']]:kind==='no-type'?[[2614,19+16*i,24+16*i,'Input','app.mts']]:kind==='missing'?[[2307,32+16*i,43+16*i,'"./dep.mjs"','app.mts']]:[];
      assert.deepEqual(dx,expected);
      const verified=(b,span,path)=>{
        const declaration={file:'dep.mts',start:span[0],end:span[1]};
        assert.deepEqual(b.native.declarations,[declaration]);assert.deepEqual(b.virtual.declaration,{...declaration,path});
        assert.deepEqual([b.status,b.relation,b.matched],['verified','exact',declaration]);
      };
      const missing=(b,state,status='missing')=>{assert.equal(b.status,status);assert.equal(b.virtual.state,state);assert.ok(!b.matched&&!b.virtual.declaration);if(status==='missing')assert.deepEqual(b.native.declarations,[]);};
      const value=kind==='good'||kind==='no-type',type=kind==='good'||kind==='no-default'||kind==='opaque';
      if(value)verified(run,kind==='no-type'?(i?[50,104]:[31,81]):(i?[57,111]:[38,88]),'/body/1');
      else missing(run,kind==='missing'?'edge-unresolved':kind==='opaque'?'opaque':'not-exported',kind==='opaque'?'unverified':'missing');
      if(type)verified(input,i?[16,55]:[0,37],'/body/0');else missing(input,kind==='missing'?'edge-unresolved':'not-exported');
      assert.deepEqual(p.links.map(l=>[l.at,l.name,l.imported,l.declaration,l.lane??'value']),[...(value?[['/body/0/items/0','run','default','/body/1','value']]:[]),...(type?[['/body/0/items/1','Input','Input','/body/0','type']]:[])]);
    }
  }
  const named=source.replace('import run, { type Input }','import { default as run, type Input }');
  const namedR=compareNativeImports({files:{'app.mts':named,'dep.mts':dep},compiler});
  assert.deepEqual(namedR.bindings.map(b=>[b.name,b.status,b.matched]),[['run','verified',{file:'dep.mts',start:38,end:88}],['Input','verified',{file:'dep.mts',start:0,end:37}]]);
  assert.deepEqual(importTypeScript(named).links,links);
  const legacy=measureProject({'app.mts':source,'dep.mts':dep},{compiler:{verbatimModuleSyntax:true}}).graph;
  assert.deepEqual(legacy.bindings.map(b=>[b.name,b.parity,b.lira,b.native]),[['run','exact',{file:'dep.mts',start:38,end:88},[{file:'dep.mts',start:38,end:88}]],['Input','exact',{file:'dep.mts',start:0,end:37},[{file:'dep.mts',start:0,end:37}]]]);
});
