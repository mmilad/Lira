import test from "node:test";
import fs from "node:fs";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,dirname,resolve} from "node:path";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import ts from "typescript";
import {keywordsOf} from "../../tools/keywords.mjs";
import {convert as rootConvert} from "../../api/index.mjs";
import {symbolsOf,typescript,convert as legacyTs,compareNativeImports} from "../../api/typescript.mjs";
import {createLira} from "../../api/plugin.mjs";
import {runHistoricalReader} from "../../tools/ts_receipt_history.mjs";
import {collectPinned,pinnedReceipts,pinnedCases} from "../helpers/lira-189-matrix-pinned.mjs";
import {collectMatrix,receipts} from "../helpers/lira-189-matrix.mjs";
import {cases,projects,jsonCases} from "../fixtures/lira-189-matrix-cases.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url));
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),"utf8"));
const baseline=json("../fixtures/lira-189-matrix-baseline.json");
const matrix=json("../../docs/planning/typescript-feature-matrix.json");
const fixtureKeys={
  lexical:["decl.constant"],"nested-doc":["ts.source_trivia","ts.nested_function"],
  "ordinary-binding":["ts.variable_group","ts.syntax.VariableStatement","stmt.assign"],
  patterns:["ts.binding_parameter","ts.syntax.VariableStatement"],loops:["ts.for_of","ts.for","stmt.break","stmt.continue"],
  "ordinary-callable":["ts.native_callable","ts.iife","ts.lambda"],class:["decl.class","decl.getter","decl.setter","decl.constructor","decl.method"],
  "generic-class":["ts.type_parameter","stmt.super"],"parameter-property":["ts.param.property"],
  "computed-member":["ts.computed_member"],async:["ts.native_callable"],
  generator:["ts.generator","ts.yield"],"primitive-types":["ts.type.never","ts.type.symbol","ts.type.bigint","ts.type.object","ts.type.union"],
  "tuple-types":["ts.type.readonly_tuple","ts.type.tuple.label","ts.type.tuple.rest","ts.type.intersection"],
  aliases:["ts.type_alias","ts.type.generic"],interfaces:["ts.interface","ts.type.index_signature","ts.type.call_signature","ts.type.construct_signature"],
  "function-types":["ts.type.function","ts.type.function.this","ts.type.function.rest"],
  "type-computations":["ts.type.conditional","ts.type.infer","ts.type.mapped","ts.type.indexed","ts.type.keyof"],
  assertions:["ts.as","ts.angle","ts.satisfies","ts.non_null"],operators:["ts.binary_operator"],chain:["ts.chain","ts.update_expression"],
  "generic-spread":["ts.new","ts.spread","ts.object.spread","ts.object.computed"],
  "native-operators":["ts.nullish","ts.in","ts.delete","ts.update_expression"],flow:["stmt.while","stmt.if","ts.throw","stmt.assign"],
  "opaque-fallback":["ts.syntax.DoStatement"],namespace:["ts.namespace"],
};
function outputKinds(code){
  const tree=ts.createSourceFile("output.ts",code,ts.ScriptTarget.ES2022,true);
  assert.deepEqual(tree.parseDiagnostics,[]);
  const names=new Set();
  function visit(node){names.add(ts.SyntaxKind[node.kind]);ts.forEachChild(node,visit);}
  visit(tree);return names;
}
function assertMap(result,source,context){
  const f=result.files.find(x=>x.target==="ts");
  assert.ok(f?.map?.length,context+" TS map");
  for(const entry of f.map){
    assert.ok(entry.start>=0&&entry.end>=entry.start&&entry.end<=f.code.length,context+" generated range");
    if(entry.source){
      const {path,start,end}=entry.source;
      assert.deepEqual({start,end},result.spans[path],context+" authentic source span");
      assert.ok(start>=0&&end>=start&&end<=source.length,context+" original range");
    }
  }
}
function graphIdentity(r){
  return {
    diagnostics:r.diagnostics.map(d=>[d.file,d.code,d.category,d.message,d.text]),
    edges:r.edges.map(e=>[e.from,e.specifier,e.kind,e.typeOnly,e.native.status,e.native.file,e.virtual.status,e.virtual.to,e.status,e.reason]),
    bindings:r.bindings.map(b=>[b.from,b.name,b.imported,b.typeOnly,b.native.state,b.native.declarations.map(d=>d.file),b.native.module,b.virtual.state,b.virtual.declaration?.file,b.virtual.declaration?.path,b.virtual.module,b.status,b.reason,b.relation,b.matched?.file]),
    omissions:r.omissions.map(o=>[o.from,o.specifier,o.diagnostics]),
    counts:r.counts,
    reachable:r.virtual.reachable,
    cycles:r.virtual.issues.filter(i=>i.code==="import-cycle").map(i=>[i.file,i.cycle])
  };
}
const resultPromise=collectMatrix(root);
test("versioned LIRA-189 routing crosswalk references only real matrix IDs and reports unsampled cases",t=>{
  const all=[...cases,...projects,...jsonCases,...pinnedCases,{id:"physical-host-isolation",cases:["API-03.host-isolation"]}], ids=all.flatMap(f=>f.cases);
  const known=new Map(matrix.cases.map(c=>[c.id,c]));
  assert.equal(new Set(all.map(c=>c.id)).size,all.length);
  assert.equal(new Set(ids).size,ids.length);
  for(const id of ids)assert.ok(known.has(id),"Unknown case reference "+id);
  const declared=matrix.cases.filter(c=>c.evidence.length);
  const covered=new Set(ids), remaining=matrix.cases.filter(c=>!covered.has(c.id));
  const summary={scope:"bounded routing samples only, no matrix axis or readiness evidence",
    references:covered.size,families:new Set(ids.map(id=>known.get(id).family)).size,inventory:known.size,
    declaredReferences:declared.filter(c=>covered.has(c.id)).length,declaredInventory:declared.length,
    remainingDeclared:declared.filter(c=>!covered.has(c.id)).map(c=>c.id),
    unsampled:remaining.map(c=>c.id)};
  assert.ok(remaining.length>0,"Do not interpret this routing suite as exhaustive");
  t.diagnostic(JSON.stringify(summary));
});
test("registered and legacy TS matrix results match exact frozen pre-change receipts",async()=>{
  assert.equal(baseline.baseline,"c1a4ac517a4e686d26d982b3ea5bf128a18d2037");
  const result=await resultPromise;
  assert.deepEqual(receipts(result),{units:baseline.units,maps:baseline.maps,jsons:baseline.jsons,calls:baseline.calls});
  assert.equal(result.calls,0,"Native input must never invoke portable writer");
  for(const {case:c,native,legacy,mixed,json,legacyJson} of result.units){
    assert.deepEqual(native,legacy,c.id);
    assert.deepEqual(json,legacyJson,c.id+" JSON");
    assert.ok(native.ok&&json?.ok,c.id);
    assert.equal(mixed.ok,false,c.id);
    assert.ok(mixed.issues.some(i=>i.target==="matrix-probe"&&i.blocking),c.id+" external refusal");
    assert.deepEqual(mixed.files,native.files,c.id+" independent target files");
    assertMap(native,c.source,c.id);
    const file=native.files.find(f=>f.target==="ts");
    const kinds=outputKinds(file.code);
    for(const k of c.kinds)assert.ok(kinds.has(k),c.id+" emitted "+k);
    const keys=new Set(keywordsOf(native.ir).map(o=>o.keyword));
    for(const key of fixtureKeys[c.id]??[])assert.ok(keys.has(key),c.id+" expected IR observation "+key);
    // Actual opaque preservation is not modeled support.
    if(c.opaque){assert.ok(keys.has("ts.syntax.DoStatement"));assert.ok(file.code.includes("do {} while(false);"));}
    if(c.id==="lexical"){
      assert.equal(c.source.slice(native.spans["/body/0"].start,native.spans["/body/0"].end),"const café = \"😀\";");
      assert.ok(file.code.includes("café")&&file.code.includes("😀"));
    }
    if(c.id==="nested-doc")assert.ok(file.code.includes("/** docs */")&&file.code.includes("// note"));
    if(c.id==="scoped-lexical"){
      assert.deepEqual(native.links.map(l=>[l.name,l.binding,l.capture]),[
        ["x","/body/0/init/expression/params/0",false],["x","/body/1/init/params/0",true],
        ["y","/body/1/init/expression/params/0",false],
        ["this","/body/2/members/0",false],["this","/body/3/members/0",false]
      ]);
    }
    if(c.id==="per-iteration"){
      assert.deepEqual(native.links.filter(l=>l.name==="i"&&l.capture).map(l=>l.binding),
        ["/body/0/body/1/init/0","/body/0/body/2/init/0"]);
      // Only this self-authored, closed control is executed; no upstream code.
      for(const source of [c.source,file.code]){
        const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
        const exports={};new Function("exports",compiled)(exports);
        assert.deepEqual(exports.capture(),[1,2,3,7]);
      }
    }
    if(c.id==="authentic-facts"){
      const facts=JSON.parse(native.files.find(f=>f.target==="facts").code);
      assert.deepEqual(facts.operations.filter(o=>o.action==="forward").map(o=>[o.name,o.at,o.scope]),[
        ["name","/body/1/body/0/args/0","/body/1"],
        ["v","/body/2/body/0/value/args/0","/body/2"],
        ["y","/body/3/init/expression/args/0","/body/3/init"],
        ["this.k","/body/4/members/1/body/0/args/0","/body/4/members/1"]
      ]);
    }
    if(c.id==="callback-binders"){
      const type=native.ir.body[0].type;
      assert.deepEqual(type.typeParameters,[{name:"T",constraint:{kind:"ts.object"}},{name:"U",default:"T"}]);
      assert.deepEqual(type.params,[{name:"this",type:"T"},{name:"x",type:"U",optional:true},{name:"rest",type:{kind:"list",element:"U"},rest:true}]);
    }
  }
  const symbols=id=>symbolsOf(result.units.find(u=>u.case.id===id).native.ir);
  const a=symbols("stable-symbols"),b=symbols("stable-symbols-edited");
  assert.deepEqual(a.map(s=>s.id),["input:outer","input:outer.x","input:outer.value"]);
  for(const old of a)assert.equal(b.find(s=>s.id===old.id)?.kind,old.kind);
  assert.equal(a.find(s=>s.id==="input:outer.value").path,"/body/0/body/0");
  assert.equal(b.find(s=>s.id==="input:outer.value").path,"/body/1/body/1");
  assert.ok(b.some(s=>s.id==="input:helper")&&b.some(s=>s.id==="input:outer.pad"));
  for(const id of ["stable-symbols","stable-symbols-edited"]){
    const u=result.units.find(x=>x.case.id===id);
    assert.deepEqual(symbolsOf(u.native.ir),symbolsOf(u.json.ir));
  }
  for(const {case:c,input,native,legacy,mixed} of result.jsons){
    // Malformed JSON cannot establish a native profile. The historical scoped
    // API invokes the portable root decoder, not the registered TS decoder.
    if(c.id==="malformed-json") {
      assert.deepEqual(native,rootConvert(input,{target:["ts","json","facts","keywords"],sourceMap:true}),c.id);
      assert.deepEqual(native.issues,legacy.issues,c.id+" shared diagnostics");
    } else assert.deepEqual(native,legacy,c.id);
    if(c.refused)for(const result of [native,mixed]){
      assert.equal(result.ok,false,c.id);
      assert.equal(result.files.length,0,c.id);
      assert.equal(result.ir,null,c.id);
      if(c.code)assert.ok(result.issues.some(i=>i.code===c.code&&i.blocking),c.id+" specific version refusal");
    }else{
      assert.ok(native.ok&&native.ir,c.id);
      assert.equal(mixed.ok,false,c.id+" external native refusal");
      assert.deepEqual(mixed.files,native.files,c.id);
    }
  }
});
test("registered native writers produce genuine multi-file graphs with compiler and independent resolution controls",async()=>{
  const result=await resultPromise;
  for(const p of result.maps){
    const c=p.case;
    assert.deepEqual(p.generated,p.legacyGenerated,c.id);
    for(const [name,{native,legacy}] of Object.entries(p.results)){
      assert.deepEqual(native,legacy,c.id+" "+name);
      assertMap(native,c.sources[name],c.id+" "+name);
      outputKinds(p.generated[name]);
    }
    for(const [graph,files] of [[p.original,p.files],[p.native,p.generated]]){
      assert.equal(graph.status,"measured",c.id);
      assert.deepEqual(graph.diagnostics.map(d=>d.code),c.diagnostics,c.id);
      for(const d of graph.diagnostics)assert.equal(files[d.file].slice(d.start,d.end),d.text,c.id+" compiler diagnostic range");
      for(const e of c.bindings){
        const matches=graph.bindings.filter(b=>b.from===e.from&&b.name===e.name);
        assert.equal(matches.length,1,c.id+" "+e.name);
        const b=matches[0];
        assert.equal(b.virtual.state,e.state,c.id+" "+e.name);
        assert.equal(b.status,e.status,c.id+" "+e.name);
        if(e.typeOnly!==undefined)assert.equal(b.typeOnly,e.typeOnly,c.id+" type lane");
        if(e.file){
          assert.equal(b.relation,e.relation??"exact",c.id);
          assert.equal(b.matched.file,e.file,c.id+" exact declaration");
          assert.ok(files[e.file].slice(b.matched.start,b.matched.end).startsWith(e.text),c.id+" native declaration source");
          assert.deepEqual(b.native.declarations,[b.matched],c.id+" unique native declaration");
          if(e.declarationOnly){
            assert.equal(b.virtual.declarationOnly,true,c.id+" declaration-only target");
            assert.ok(!graph.virtual.reachable.includes(e.file),c.id+" no fabricated runtime dependency");
          }
          if(e.ambient){
            assert.deepEqual(b.virtual.ambientMember,b.matched,c.id+" actual ambient member span");
            assert.equal(b.virtual.declaration,undefined,c.id+" no fabricated IR child");
          }else if(e.relation==="contains"){
            const d=b.virtual.declaration;
            assert.equal(d.file,e.file);
            assert.ok(d.start<=b.matched.start&&d.end>=b.matched.end,c.id+" containing virtual declaration");
          }
        }else if(e.module){
          assert.equal(b.relation,"module",c.id);
          assert.equal(b.native.module,e.module,c.id);
          assert.equal(b.virtual.module,e.module,c.id);
          assert.equal(b.matched,undefined,c.id+" no fabricated member");
        }else{
          assert.equal(b.matched,undefined,c.id+" not a verified target");
          if(e.state!=="linked"){
            assert.equal(b.virtual.declaration,undefined,c.id+" no guessed virtual declaration");
            assert.ok(!graph.virtual.links.some(l=>l.from===e.from&&l.name===e.name));
          }
        }
      }
      if(c.id==="cycle")assert.ok(graph.virtual.issues.some(i=>i.code==="import-cycle"));
      if(c.id==="compiler-config"){
        assert.equal(graph.compiler.strict,false);
        assert.equal(graph.compiler.verbatimModuleSyntax,true);
        assert.deepEqual(graph.diagnostics.map(d=>[d.file,d.code,d.text]),[["dep.ts",1287,"export"]]);
      }
      if(c.id.startsWith("extensionless")){
        assert.deepEqual(graph.diagnostics.map(d=>[d.code,d.text]),[[2835,"'./dep'"]]);
        assert.equal(graph.edges[0].native.status,"missing");
        assert.equal(graph.edges[0].virtual.status,c.id==="extensionless"?"resolved":"missing");
      }

    }
    assert.deepEqual(p.native,p.legacy,c.id+" generated legacy compiler graph");
    assert.deepEqual(p.native.virtual,p.virtual,c.id+" independently obtained resolver");
    assert.deepEqual(graphIdentity(p.original),graphIdentity(p.native),c.id+" original vs registered graph");
  }
});

test("registered-generated project never resolves actual authored outside-map decoy",t=>{
  const dir=mkdtempSync(join(tmpdir(),"lira-sdk-isolation-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,"outside.ts"),"export function found(){return 1;}");
  writeFileSync(join(dir,"package.json"),'{"type":"module"}');
  const abs=dir.replaceAll("\\","/");
  const source=`import {found} from "${abs}/outside.js";import {found as up} from "../outside.js";`;
  const input={from:"ts",source};
  const host=createLira({plugins:[typescript]});
  const generated=host.convert(input,{target:"ts",sourceMap:true});
  assert.deepEqual(generated,legacyTs(input,{target:"ts",sourceMap:true}));
  const libDir=dirname(fileURLToPath(import.meta.resolve("typescript"))).replaceAll("\\","/");
  const methods=["readFileSync","existsSync","statSync","lstatSync","readdirSync","realpathSync","openSync","accessSync"];
  const saved=methods.map(n=>[n,fs[n]]), touched=[];
  for(const [name,fn] of saved)fs[name]=function(path,...rest){touched.push(String(path).replaceAll("\\","/"));return fn.call(this,path,...rest);};
  let a,b;
  try {
    const run=code=>compareNativeImports({files:{"app.mts":code},compiler:{module:"NodeNext",moduleResolution:"NodeNext"}});
    a=run(source);b=run(generated.files[0].code);
  } finally {for(const [name,fn] of saved)fs[name]=fn;}
  assert.ok(!touched.some(path=>path.startsWith(abs)),JSON.stringify(touched));
  assert.ok(touched.every(path=>path.startsWith(libDir)),JSON.stringify(touched));
  for(const r of [a,b]){
    assert.equal(r.status,"measured");
    assert.deepEqual(r.edges.map(e=>[e.native.status,e.virtual.status,e.status]),[["missing","external","missing"],["missing","outside","missing"]]);
    assert.deepEqual(r.diagnostics.map(d=>d.code),[2307,2307]);
    assert.deepEqual(r.virtual.links,[]);
  }
  assert.deepEqual(graphIdentity(a),graphIdentity(b));
});

const caches={frozen:process.env.LIRA_FROZEN_CACHE,"date-fns":process.env.LIRA_REAL_CLOSED_CACHE,"type-fest":process.env.LIRA_TYPE_FEST_CACHE};
if(Object.values(caches).some(Boolean))test("actual pinned corpus generated-map receipts remain exact through registered TS writers",async()=>{
  const expected=json("../fixtures/lira-189-matrix-pinned-baseline.json");
  assert.equal(expected.baseline,baseline.baseline);
  const groups=await collectPinned(root,caches);
  const expectedGroups=expected.groups.filter(g=>g.id==="date-fns"?caches["date-fns"]:g.id==="type-fest"?caches["type-fest"]:caches.frozen);
  assert.deepEqual(pinnedReceipts(groups),expectedGroups);
  assert.equal(groups.length,(caches.frozen?3:0)+(caches["date-fns"]?1:0)+(caches["type-fest"]?1:0));
  for(const g of groups){
    assert.deepEqual(g.generated,g.legacyGenerated,g.id);
    for(const f of g.sourceResults){assert.deepEqual(f.native,f.legacy,f.name);assertMap(f.native,g.files[f.name],g.id+" "+f.name);}
    assert.deepEqual(g.native,g.legacy,g.id);
    assert.deepEqual(g.native.virtual,g.virtual,g.id);
    assert.equal(g.native.status,"measured",g.id);assert.equal(g.original.status,"measured",g.id);
    assert.deepEqual(g.native.counts,g.original.counts,g.id);
    for(const r of [g.original,g.native]){
      const map=r===g.original?g.files:g.generated;
      for(const d of r.diagnostics)assert.equal(map[d.file].slice(d.start,d.end),d.text,g.id+" diagnostic excerpt");
      if(g.id==="date-fns"){
        assert.equal(r.counts.edges.verified,14);assert.equal(r.counts.bindings.verified,28);
        assert.equal(r.counts.diagnostics,0);assert.equal(r.omissions.length,0);
        const binding=r.bindings.find(b=>b.from==="src/roundToNearestMinutes/index.ts"&&b.name==="toDate");
        assert.ok(binding?.status==="verified"&&binding.relation==="exact"&&binding.matched.file==="src/toDate/index.ts");
        assert.ok(map[binding.matched.file].slice(binding.matched.start,binding.matched.end).startsWith("export function toDate"));
      }else if(g.id==="type-fest"){
        assert.equal(r.counts.edges.verified,3);assert.equal(r.counts.bindings.verified,3);assert.equal(r.diagnostics.length,0);
        assert.ok(r.virtual.links.every(l=>l.declarationOnly));
      }else assert.ok(r.omissions.length>0,g.id+" deliberate missing upstream files");
    }
  }
});

if(process.env.LIRA_HISTORICAL_NPM_CACHE)test("actual pinned previous v2 reader originals enter current registered JSON path, newer form refused by old reader",async()=>{
  const r=await resultPromise;
  const cases=r.jsons.filter(x=>x.case.id.startsWith("previous-reader-"));
  assert.equal(cases.length,3);
  const docs=cases.map(x=>x.input.source),oldSources=cases.slice(0,2).map(x=>x.case.nativeSource);
  const previous=runHistoricalReader(docs,oldSources);
  assert.equal(previous.version,"5.9.3");
  const host=createLira({plugins:[typescript]});
  for(let i=0;i<2;i++){
    assert.deepEqual(JSON.parse(previous.originals[i]),JSON.parse(docs[i]));
    assert.deepEqual(previous.observations[i],{ir:JSON.parse(docs[i]).ir,errors:[]});
    const result=host.convert({from:"json",source:previous.originals[i]},{target:["ts","json","facts","keywords"],sourceMap:true});
    assert.deepEqual(result,cases[i].native);
  }
  assert.deepEqual(previous.observations[2],{ir:null,errors:["invalid-json-ir"]});
  assert.ok(cases[2].native.ok);
});
