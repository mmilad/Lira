import {readFileSync,readdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {withOriginalRefusal} from "./lira-207-refusal.mjs";
export const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const sourceDigest=bytes=>createHash("sha256").update(bytes).digest("hex");
const options=[{target:["ts","json","facts","keywords"],sourceMap:true},
  {target:["ts","probe","json"],sourceMap:true}];
const readJson=file=>JSON.parse(readFileSync(file,"utf8"));
export async function collectCorpus(root,caches={}) {
  const load=path=>import(pathToFileURL(join(root,path)));
  const {createLira,defineWriter,portableV1}=await load("api/plugin.mjs");
  const {typescript}=await load("api/typescript.mjs");
  const probe=defineWriter({id:"probe",accepts:portableV1,supports:portableV1.features,
    emit:()=>({files:[{name:"report.txt",code:"report"}]})});
  const host=createLira({plugins:[typescript,probe]});
  const cases=[];
  function add(group,path,bytes,pin){
    const sha256=sourceDigest(bytes);
    if(pin && (bytes.length!==pin.bytes || sha256!==pin.sha256 ||
      createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==pin.gitBlob))
      throw Error("Pinned bytes mismatch: "+path);
    const source=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
    const input={from:"ts",source};
    cases.push({group,path,sha256,digests:options.map(o=>{
      const result=host.convert(input,o);
      return digest(o.target.includes("probe")?withOriginalRefusal(result,input,"probe"):result);
    })});
  }
  for(const dir of ["examples","test/lira_output/ts"]){
    for(const file of readdirSync(join(root,dir),{recursive:true}).map(f=>f.replaceAll("\\","/")).filter(f=>f.endsWith(".ts")).sort())
      add("authored",dir+"/"+file,readFileSync(join(root,dir,file)));
  }
  for(const [group,manifest,nested] of [
    ["frozen","typescript-slices.json",true],
    ["date-fns","typescript-closed-real.json",false],
    ["type-fest","typescript-closed-type-fest.json",false],
  ]) {
    if(!caches[group])continue;
    for(const slice of readJson(join(root,"test/frozen",manifest)).slices)
      for(const pin of slice.files){
        const path=nested?slice.id+"/"+slice.commit+"/"+pin.path:pin.path;
        add(group,path,readFileSync(join(caches[group],path)),pin);
      }
  }
  return cases;
}
