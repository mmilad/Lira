import {createLira,defineWriter,portableV1,type ScopedInput} from "@mmilad/lira/plugin";
import {typescript,convert as legacy} from "@mmilad/lira/typescript";
const assert=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
let hooks=0;
const probe=defineWriter({id:"native-refusal",accepts:portableV1,supports:portableV1.features,
  emit(){hooks++;return {files:[{name:"never",code:"never"}]};}});
const host=createLira({plugins:[typescript,probe]});
const inputs:readonly ScopedInput[]=[
  {from:"ts",source:"export function f(x:number){return x+1;}"},
  {from:"ts",source:"function f(){ do {} while(false); }"},
  {from:"ts",source:"export function f(){\n /** docs */\n function nested(){return 1}\n return nested()\n}",sourceTrivia:"preserve"},
];
const results=inputs.map((input,i)=>{
  if(input.from!=="ts")throw Error("Expected TS fixture");
  const expected=legacy(input,{target:["ts","json"],sourceMap:true});
  assert(expected.ok&&expected.files.length===2,"Native legacy fixture failed");
  const result=host.convert(input,{target:["ts","json"],sourceMap:true});
  assert(JSON.stringify(result)===JSON.stringify(expected),"Scoped native result differs");
  const json=result.files.find(f=>f.target==="json");
  assert(json&&JSON.parse(json.code).version===i+1,"Native document version mismatch");
  const parsed=host.convert({from:"json",source:json!.code},{target:["ts","json"],sourceMap:true});
  assert(parsed.ok&&parsed.files.length===2,"Native JSON admission failed");
  const mixed=host.convert(input,{target:["native-refusal","ts","json"],sourceMap:true});
  assert(!mixed.ok&&mixed.files.length===2&&mixed.issues.some(x=>x.target==="native-refusal"&&x.blocking),"Native external refusal changed");
  assert(JSON.stringify(mixed.files)===JSON.stringify(expected.files),"Mixed native output differs");
  return {source:result,fromJSON:parsed,mixedIssues:mixed.issues};
});
assert(hooks===0,"Native input invoked external hook");
console.log(JSON.stringify({results,hooks}));
