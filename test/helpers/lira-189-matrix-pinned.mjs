import {readFileSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {digest,compiler} from "./lira-189-matrix.mjs";
export const pinnedCases=[
  {id:"actual-frozen-generated-maps",cases:["API-04.frozen-slices"],cache:"frozen"},
  {id:"actual-date-fns-generated-map",cases:["API-04.closed-real-maps"],cache:"date-fns"},
];
export async function collectPinned(root,caches) {
  const load=path=>import(pathToFileURL(join(root,path)));
  const {createLira}=await load("api/plugin.mjs");
  const {typescript,convert,compareNativeImports,resolveProject}=await load("api/typescript.mjs");
  const host=createLira({plugins:[typescript]});
  const groups=[];
  function group(id,files,config,entry,resolution){
    const generated={},legacyGenerated={},sourceResults=[];
    for(const [name,source] of Object.entries(files)){
      if(name.endsWith("package.json")){generated[name]=source;legacyGenerated[name]=source;continue;}
      const input={from:"ts",source},opts={target:["ts","json"],sourceMap:true};
      const native=host.convert(input,opts),legacy=convert(input,opts);
      const n=native.files.find(f=>f.target==="ts"),l=legacy.files.find(f=>f.target==="ts");
      if(!n||!l)throw Error("No projected code "+id+" "+name);
      generated[name]=n.code;legacyGenerated[name]=l.code;
      sourceResults.push({name,native,legacy});
    }
    const routing=resolution?{resolution}:{};
    const run=files=>compareNativeImports({files,compiler:{...compiler,...config},...(entry?{entry}:{}),...routing});
    const virtual=resolveProject({files:Object.fromEntries(Object.entries(generated).filter(([f])=>resolution||!f.endsWith("package.json"))),...(entry?{entry}:{}),...routing});
    return {id,files,generated,legacyGenerated,sourceResults,original:run(files),native:run(generated),legacy:run(legacyGenerated),virtual};
  }
  if(caches.frozen){
    const {checkManifest,loadSlice}=await load("tools/ts_project_gate.mjs");
    const manifest=checkManifest(JSON.parse(readFileSync(join(root,"test/frozen/typescript-slices.json"),"utf8")));
    for(const slice of manifest.slices){
      const loaded=loadSlice(slice,p=>readFileSync(join(caches.frozen,slice.id,slice.commit,p)));
      if(loaded.refused.length)throw Error("Pinned source refused "+slice.id);
      groups.push(group(slice.id,{"package.json":JSON.stringify({type:slice.compiler.packageType}),...loaded.files},
        {lib:slice.compiler.lib,verbatimModuleSyntax:!!slice.compiler.verbatimModuleSyntax}));
    }
  }
  if(caches["date-fns"]){
    const {loadRealMap,slice}=await load("tools/ts_real_closed_gate.mjs");
    const files=loadRealMap(p=>readFileSync(join(caches["date-fns"],p)));
    groups.push(group("date-fns",files,{lib:slice.compiler.lib,verbatimModuleSyntax:false},slice.entry));
  }
  if(caches["type-fest"]){
    const {loadTypeFestMap,slice}=await load("tools/ts_type_fest_gate.mjs");
    const files=loadTypeFestMap(p=>readFileSync(join(caches["type-fest"],p)));
    groups.push(group("type-fest",files,{lib:slice.compiler.lib,verbatimModuleSyntax:false},slice.entry,"NodeNext-declarations"));
  }
  return groups;
}
export function pinnedReceipts(groups) {
  return groups.map(g=>({id:g.id,inputs:digest(g.files),original:digest(g.original),native:digest(g.native),
    legacy:digest(g.legacy),virtual:digest(g.virtual),sourceResults:g.sourceResults.map(f=>
      ({name:f.name,native:digest(f.native),legacy:digest(f.legacy)}))}));
}
