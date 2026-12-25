const [lib,...compilerEnv]=Deno.args;
if(!lib||!compilerEnv.length)throw Error("Expected explicit compiler permissions");
const result:Record<string,string>={};
for(const name of ["run","net","write","ffi","sys"] as const){
  result[name]=(await Deno.permissions.query({name})).state;
  if(result[name]!=="denied")throw Error("Unexpected native permission: "+name);
}
const read=(await Deno.permissions.query({name:"read",path:lib})).state;
const allowedEnv=await Promise.all(compilerEnv.map(async variable=>({
  variable,state:(await Deno.permissions.query({name:"env",variable})).state,
  unset:Deno.env.get(variable)===undefined,
})));
let outsideRead=false,outsideEnv=false;
try{await Deno.readTextFile("./deno.json");outsideRead=true;}catch(error){if(!(error instanceof Deno.errors.NotCapable))throw error;}
try{Deno.env.get("HOME");outsideEnv=true;}catch(error){if(!(error instanceof Deno.errors.NotCapable))throw error;}
if(read!=="granted"||allowedEnv.some(x=>x.state!=="granted"||!x.unset)||outsideRead||outsideEnv)
  throw Error("Native compiler allowance not narrowly scoped");
console.log(JSON.stringify({denied:result,compilerRead:read,compilerEnv:allowedEnv,outsideRead,outsideEnv}));
