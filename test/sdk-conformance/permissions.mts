const checks=["run","net","write","read","env","ffi","sys"] as const;
const permissions:Record<string,string>={};
for(const name of checks)permissions[name]=(await Deno.permissions.query({name})).state;
console.log(JSON.stringify({deno:Deno.version.deno,permissions}));
