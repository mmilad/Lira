import { convert as builtin } from "@mmilad/lira";
import { defineWriter, createLira, portableV1, PLUGIN_API_VERSION, type ScopedResult } from "@mmilad/lira/plugin";
import { mock, checks, emits } from "./writer.mts";

function assert(condition:unknown,message:string):asserts condition {
  if(!condition)throw Error(message);
}
function blocked(r:ScopedResult,target:string,code:string){
  assert(!r.ok,`Expected blocking result for ${target}`);
  assert(!r.files.some(f=>f.target===target),`Blocked target ${target} emitted a file`);
  assert(r.issues.some(i=>i.target===target&&i.code===code&&i.blocking),`Expected ${code}: ${JSON.stringify(r.issues)}`);
}
const input={from:"lira",source:"module math\ndefine export function twice(x: number) -> number\n  return x * 2"} as const;
const converter=createLira({plugins:[mock]});
assert(PLUGIN_API_VERSION===1&&portableV1.revision==="lira.portable.v1.r1","Contract identity");
const success=converter.convert(input,{target:["mock-tree","json"]});
assert(success.ok&&success.files.length===2,"Positive mock conversion");
assert(success.files[0].name==="math.tree"&&success.files[0].code==="(function twice (x:number) number (return (* x 2)))","Deterministic mock output");
assert(JSON.stringify(success.files[1])===JSON.stringify(builtin(input,{target:"json"}).files[0]),"Builtin JSON parity");
assert(checks===1&&emits===1,"Positive hook counts");
const capability=converter.convert({...input,source:input.source.replace("x * 2","x + 2")},{target:["mock-tree","json"]});
blocked(capability,"mock-tree","unsupported-output");
assert(capability.files.length===1&&capability.files[0].target==="json","Capability partial success");
assert(checks===1&&emits===1,"Capability blocked before hooks");
const numeric=converter.convert({...input,source:input.source.replace("x * 2","x * 1.5")},{target:["mock-tree","json"]});
blocked(numeric,"mock-tree","mock-numeric-domain");
assert(numeric.files.length===1&&Number(checks)===2&&Number(emits)===1,"Numeric check restricts emit");
const numericIssue=numeric.issues.find(i=>i.code==="mock-numeric-domain");
assert(numericIssue?.path==="/body/0/body/0/value/right","Context path from actual IR");
const version=converter.convert(input,{target:["mock-tree","json"],documentVersion:2});
blocked(version,"mock-tree","ir-version-not-representable");
assert(version.files.length===1&&JSON.parse(version.files[0].code).version===2,"Version partial output");
assert(Number(checks)===2&&Number(emits)===1,"Version blocked before hooks");
const unknown=converter.convert({from:"json",source:JSON.stringify({version:99,ir:JSON.parse(success.files[1].code).ir})},{target:["mock-tree","json"]});
assert(!unknown.ok&&!unknown.files.length&&Number(checks)===2&&Number(emits)===1,"Unknown version refuses all");
const native=converter.convert({from:"ts",source:"const x=1;"},{target:["mock-tree","json"]});
assert(!native.ok&&!native.files.length&&Number(emits)===1,"Optional parser is not loaded by portable SDK");
const malformed=converter.convert({from:"lira",source:"module math\ndefine function f() -> number\n  return missing"},{target:["mock-tree","json"]});
assert(!malformed.ok&&!malformed.files.length&&Number(checks)===2&&Number(emits)===1,"Invalid source blocks all");
const old=JSON.parse(success.files[1].code);old.ir.body[0].params[0].extra=true;
const invalidJson=converter.convert({from:"json",source:JSON.stringify(old)},{target:["mock-tree","json"]});
assert(!invalidJson.ok&&!invalidJson.files.some(f=>f.target==="mock-tree")&&Number(emits)===1,"Malformed raw JSON never invokes writer");

const invalidPath=defineWriter({id:"bad-path",accepts:portableV1,supports:mock.supports,
  emit(){return {files:[{name:"good.txt",code:"good"},{name:"../outside",code:"bad"}]};}});
const collision=defineWriter({id:"collision",accepts:portableV1,supports:mock.supports,
  emit(){return {files:[{name:"MATH.TREE",code:"collision"}]};}});
const corrupt=defineWriter({id:"corrupt",accepts:portableV1,supports:mock.supports,
  emit(){throw Error("private-path-secret");}});
const mixed=createLira({plugins:[mock,invalidPath,collision,corrupt]}).convert(input,
  {target:["mock-tree","bad-path","collision","corrupt","json"]});
blocked(mixed,"bad-path","plugin-invalid-result");
blocked(mixed,"collision","plugin-invalid-result");
blocked(mixed,"corrupt","plugin-exception");
assert(mixed.files.length===2&&mixed.files[0].target==="mock-tree"&&mixed.files[1].target==="json","Independent target order");
assert(!JSON.stringify(mixed.issues).includes("private-path-secret"),"Exceptions sanitized");
assert(Number(checks)===3&&Number(emits)===2,"Only valid writer was invoked in mixed request");
console.log(JSON.stringify({contract:portableV1.revision, success:success.files,
  capability:capability.issues,numeric:numeric.issues,version:version.issues,
  unknown:unknown.issues,native:native.issues,malformed:malformed.issues,invalidJson:invalidJson.issues,mixed:{files:mixed.files,issues:mixed.issues},hooks:{checks,emits}}));
