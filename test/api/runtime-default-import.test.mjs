// LIRA-274: one ordinary default clause, independently verified local alias.
// The two saved opaque documents and prior type-only v1 below are literal
// captures from exact published develop bd368c841903691a5765299478c130c1b8ffb5bd.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {convert,compile,resolveProject,compareNativeImports,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit} from '../../tools/bidirectional/index.mjs';
import {runtimeDefaultImportReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {measureProject} from '../../tools/ts_project_gate.mjs';
const source='import run from "./dep.mjs";\nexport function f(x: number): number { return run(x); }\n';
const dep='function sum(x: number): number { return x + 1; }\nexport { sum as default };\n';
const compiler={module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,verbatimModuleSyntax:true};
const model={op:'import',source:'./dep.mjs',style:'default',items:[{name:'default',alias:'run'}]};
const oldDocs=[
  "{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ImportDeclaration\",\n        \"text\": \"import run from \\\"./dep.mjs\\\";\"\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"f\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"call\",\n              \"callee\": {\n                \"kind\": \"ref\",\n                \"name\": \"run\"\n              },\n              \"args\": [\n                {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              ]\n            }\n          }\n        ]\n      }\n    ]\n  }\n}",
  "{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"opaque\",\n        \"language\": \"ts\",\n        \"syntax\": \"ImportDeclaration\",\n        \"text\": \"import run from \\\"./dep.mjs\\\";\"\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"f\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"call\",\n              \"callee\": {\n                \"kind\": \"ref\",\n                \"name\": \"run\"\n              },\n              \"args\": [\n                {\n                  \"kind\": \"ref\",\n                  \"name\": \"x\"\n                }\n              ]\n            }\n          }\n        ]\n      }\n    ]\n  }\n}",
  "{\n  \"version\": 1,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"import\",\n        \"source\": \"./d.js\",\n        \"style\": \"default\",\n        \"typeOnly\": true,\n        \"items\": [\n          {\n            \"name\": \"default\",\n            \"alias\": \"D\"\n          }\n        ]\n      }\n    ]\n  }\n}"
];
const sha=s=>createHash('sha256').update(s).digest('hex');
const registered=createLira({plugins:[typescript]});
const links=[{at:'/body/1/body/0/value/callee',name:'run',binding:'/body/0/items/0',capture:false},{at:'/body/1/body/0/value/args/0',name:'x',binding:'/body/1/params/0',capture:false}];
const canonical='// module input\nimport run from "./dep.mjs";\n\nexport function f(x: number): number {\n  return run(x);\n}\n';
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
function checkedDocument(doc){return convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});}

test('ordinary runtime default imports preserve local alias identity and only proven default targets while old checked documents replay',()=>{
  assert.equal(sha(oldDocs[0]),'c294da099007402e074bfaa66bbda6fbcaa44c70d6593636ccfe4fb332b4fa72');
  assert.equal(sha(oldDocs[1]),'b1548fa47ca0f92e574fa7caab999da3be8e42222ed2fd81f6464f21a0497b5e');
  assert.equal(sha(oldDocs[2]),'4ad43c5ac9aba472ce88713d623ef55c15fb1bca32f37cac556453acccd9ca4b');
  for(const [index,options] of [{},{sourceTrivia:'preserve'}].entries()){
    const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options);
    assert.deepEqual(parsed.ir.body[0],model);
    assert.deepEqual(parsed.spans['/body/0'],{start:0,end:28});assert.deepEqual(parsed.spans['/body/0/items/0'],{start:7,end:10});
    assert.equal(source.slice(7,10),'run');assert.deepEqual(parsed.links,links);
    assert.equal(trip.ok,true);assert.equal(trip.code,canonical);assert.deepEqual(trip.after.links,links);assert.deepEqual(trip.after.spans['/body/0/items/0'],{start:23,end:26});
    const request={from:'ts',source,...options},targets={target:['json','ts'],sourceMap:true};
    const out=convert(request,targets);assert.equal(out.ok,true);assert.deepEqual(out,registered.convert(request,targets));assert.equal(codeOf(out,'ts'),canonical);
    const doc=codeOf(out,'json');assert.equal(JSON.parse(doc).version,index+2);assert.deepEqual(importJSON(doc).ir,parsed.ir);assert.deepEqual(importJSON(doc).links,links);
    assert.equal(codeOf(checkedDocument(doc),'ts'),canonical);
    const rootMap=out.files.find(f=>f.target==='ts').map.find(m=>m.path==='/body/0');
    assert.deepEqual(rootMap,{start:16,end:44,path:'/body/0',source:{start:0,end:28,path:'/body/0'}});
    const generated=compile(parsed.ir,{target:'ts',sourceMap:true});assert.equal(generated.ok,true);assert.equal(codeOf(generated,'ts'),canonical);
    // Only the represented root mapping is promised here, not a fabricated
    // item map or original source provenance on source-free compilation.
    const gm=generated.files[0].map.find(m=>m.path==='/body/0');assert.deepEqual([gm.start,gm.end],[16,44]);
    const old=importJSON(oldDocs[index]);assert.equal(old.ir.body[0].op,'opaque');assert.equal(old.links[0].binding,'opaque');
    assert.deepEqual(old.ir,importTypeScript(source,undefined,{...options,[runtimeDefaultImportReadMode]:false}).ir);
    const replay=checkedDocument(oldDocs[index]);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),oldDocs[index]);assert.equal(sha(codeOf(replay,'ts')),'6b5f388b78fc502b1cb8bf53efaadd494358fb1ae896ac532210f513bcc3901f');
    const base=JSON.parse(doc);
    // Checked JSON is editable IR, not an attestation of the old source. A
    // valid renamed alias may produce an authored diagnosed unit, but cannot
    // impersonate the old lexical association or original source-backed IR.
    const edited=structuredClone(base);edited.ir.body[0].items[0].alias='wrong';
    const editedDoc=JSON.stringify(edited),editedUnit=importJSON(editedDoc),editedResult=checkedDocument(editedDoc);
    assert.equal(editedResult.ok,true);assert.equal(editedUnit.links[0].binding,'unresolved');assert.ok(editedUnit.diagnostics.some(d=>d.code===2304&&d.text==='run'));assert.ok(codeOf(editedResult,'ts').includes('import wrong from'));
    if(index===1)assert.equal(emit(edited.ir,'ts',{source}).code,null);
    const bad=[d=>d.version=1,d=>d.ir.body[0].typeOnly=false,d=>d.ir.body[0].items[0].alias=null,d=>d.ir.body[0].items[0].alias='invalid-name',d=>d.ir.body[0].items.push({name:'default',alias:'another'}),d=>d.ir.body[0].items[0].name='other',d=>d.ir.body[0].items[0].typeOnly=true,d=>d.ir.body[0].items[0].sourceSpan={start:7,end:10},d=>d.ir.body[0].items[0].binding='/body/1/params/0',d=>d.ir.body[0].extra=true];
    if(index===1)bad.push(d=>d.ir.module.tsTrivia.forged=true);

    for(const edit of bad){const forged=structuredClone(base);edit(forged);const result=checkedDocument(JSON.stringify(forged));assert.equal(result.ok,false,JSON.stringify(forged));assert.deepEqual(result.files,[]);}
  }
  assert.equal(JSON.parse(oldDocs[2]).version,1);assert.equal(codeOf(checkedDocument(oldDocs[2]),'json'),oldDocs[2]);
  const downgrade=convert({from:'ts',source},{target:'json',documentVersion:1});assert.equal(downgrade.ok,false);assert.deepEqual(downgrade.files,[]);
  const portable=convert({from:'ts',source},{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);
  for(const target of ['lira','py'])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword==='ts.import.default'&&i.path==='/body/0'));
  const named=importTypeScript(source.replace('import run','import { default as run }'));assert.equal(named.ir.body[0].style,'named');assert.deepEqual(named.links,links);
  // Interior comment trivia is not an owned slot in this narrow model.
  // Both ordinary and strict readers keep the previously valid opaque text.
  for(const clause of ['import run /* comment */ from "./dep.js";', 'import /* comment */ run from "./dep.js";', 'import run from /* comment */ "./dep.js";', 'import run from "./dep.js" /* comment */;', 'import run // comment\nfrom "./dep.js";']){
    const text=clause+'\n';
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const fresh=roundTrip(text,undefined,options),prior=roundTrip(text,undefined,{...options,[runtimeDefaultImportReadMode]:false});
      assert.deepEqual(fresh,prior);assert.equal(fresh.ok,true);assert.equal(fresh.before.ir.body[0].op,'opaque');assert.equal(fresh.before.ir.body[0].text,clause);assert.ok(fresh.code.includes(clause));
      const result=convert({from:'ts',source:text,...options},{target:['json','ts'],sourceMap:true});assert.equal(result.ok,true);assert.equal(codeOf(result,'ts'),fresh.code);assert.deepEqual(importJSON(codeOf(result,'json')).ir,fresh.before.ir);
    }
    const graph=measureProject({'app.mts':text,'dep.ts':dep},{compiler:{verbatimModuleSyntax:true}}).graph;
    assert.ok(![...graph.bindings,...graph.nativeOnly].some(b=>b.name==='run'&&b.imported==='default'));
  }
  for(const text of ['import run from "./slash//dep.js";\n','import run from "./stars/*dep.js";\n','import run from "./dep.js"; /* trailing */\n']){
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const trip=roundTrip(text,undefined,options);assert.equal(trip.ok,true);assert.equal(trip.before.ir.body[0].style,'default');assert.equal(trip.before.ir.body[0].items[0].alias,'run');
      assert.ok(trip.code.includes(text.slice(0,text.indexOf(';')+1)));if(options.sourceTrivia&&text.includes('/* trailing */'))assert.ok(trip.code.includes('/* trailing */'));
    }
  }

  for(const line of ['import run, * as ns from "./dep.mjs";','import type run, { Input } from "./dep.mjs";','import type run, * as ns from "./dep.mjs";','import \\u0072un from "./dep.mjs";','import run from "./dep.mjs" with { type: "json" };','import run from "pkg";','import run from "./dep";','import run from "./dep.ts";','import run from "./dep.mjs"; const run=1;']){
    const u=importTypeScript(line);assert.ok(!u.ir||u.ir.body[0].op==='opaque',line);
  }
  for(const [target,kind] of [[dep,'good'],['export function sum(x: number): number { return x + 1; }\n','no-default'],[null,'missing'],['export default function sum(x: number): number { return x + 1; }\n','native-default'],['export default function sum<T>(x:T):T{return x;}\n','opaque']]){
    const files={'app.mts':source,...(target?{'dep.mts':target}:{})};
    const generated=Object.fromEntries(Object.entries(files).map(([k,v])=>[k,roundTrip(v).code]));
    for(const [i,map] of [files,generated].entries()){
      const p=resolveProject({files:map,entry:'app.mts'}),r=compareNativeImports({files:map,compiler});
      assert.equal(r.status,'measured');assert.deepEqual(r.nativeOnly,[]);assert.equal(r.bindings.length,1);assert.equal(r.edges.length,1);
      const [b]=r.bindings,[e]=r.edges;assert.deepEqual([b.name,b.imported,b.binding,b.typeOnly,b.at],['run','default','default',false,{start:7+16*i,end:10+16*i}]);
      assert.deepEqual([e.status,e.virtual.status],kind==='missing'?['missing','missing']:['verified','resolved']);
      assert.deepEqual(p.reachable,kind==='missing'?['app.mts']:['app.mts','dep.mts']);
      const dx=r.diagnostics.map(({code,start,end,text,file})=>[code,start,end,text,file]);
      const expected=kind==='no-default'?[[1192,7+16*i,10+16*i,'run','app.mts']]:kind==='missing'?[[2307,16+16*i,27+16*i,'"./dep.mjs"','app.mts']]:[];assert.deepEqual(dx,expected);
      if(kind==='good'||kind==='native-default'){
        const decl={file:'dep.mts',start:i?16:0,end:kind==='native-default'?(i?80:64):(i?69:49)};assert.deepEqual(b.native.declarations,[decl]);assert.deepEqual(b.virtual.declaration,{...decl,path:'/body/0'});assert.deepEqual([b.status,b.relation,b.matched],['verified','exact',decl]);
        assert.deepEqual(p.issues,[]);assert.deepEqual(p.links,[{from:'app.mts',at:'/body/0/items/0',name:'run',to:'dep.mts',binding:'export',imported:'default',declaration:'/body/0'}]);
      }else{
        assert.deepEqual(p.links,[]);assert.ok(!b.virtual.declaration&&!b.matched);assert.equal(b.status,kind==='opaque'?'unverified':'missing');assert.equal(b.virtual.state,kind==='opaque'?'opaque':kind==='missing'?'edge-unresolved':'not-exported');
      }
    }
  }
  for(const rejected of ['import run from "./dep.mjs"; const run=1;', 'import run from "./dep.mjs"; import run from "./dep.mjs";', 'import run, { type Input as I } from "./dep.mjs";']){
    const graph=measureProject({'app.mts':rejected,'dep.mts':dep},{compiler:{verbatimModuleSyntax:true}}).graph;
    assert.ok(![...graph.bindings,...graph.nativeOnly].some(b=>b.name==='run'&&b.imported==='default'));
  }
  const oldGraph=measureProject({'app.mts':source,'dep.mts':dep},{compiler:{verbatimModuleSyntax:true}}).graph;
  assert.deepEqual(oldGraph.bindings,[{from:'app.mts',name:'run',imported:'default',at:{start:7,end:10},lira:{file:'dep.mts',start:0,end:49},native:[{file:'dep.mts',start:0,end:49}],parity:'exact'}]);
});
