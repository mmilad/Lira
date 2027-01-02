// @ts-nocheck
// Exact module-string provenance is not executable syntax. Decode one token
// without the optional compiler, eval, or a general JS parser. Raw newlines,
// legacy numeric escapes and invalid Unicode/hex escapes are not accepted.
export function moduleTokenValue(text: any): any {
  if (typeof text !== "string" || text.length < 2 || !["'", '"'].includes(text[0]) || text.at(-1) !== text[0]) throw Error("Invalid module string token");
  const end=text.length-1, quote=text[0]; let result="";
  for(let i=1;i<end;i++){
    const c=text[i];
    if(c===quote||c==='\r'||c==='\n') throw Error("Invalid module string token");
    if(c!=='\\'){result+=c;continue;}
    if(++i>=end) throw Error("Invalid module string escape");
    const e=text[i];
    if(e==='\r'||e==='\n'||e==='\u2028'||e==='\u2029'){if(e==='\r'&&text[i+1]==='\n')i++;continue;}
    if(e==='x'||e==='u'){
      if(e==='u'&&text[i+1]==='{'){
        const close=text.indexOf('}',i+2),digits=text.slice(i+2,close);
        if(close<0||close>=end||!/^\p{ASCII_Hex_Digit}+$/u.test(digits)||Number.parseInt(digits,16)>0x10ffff)throw Error("Invalid Unicode module string escape");
        result+=String.fromCodePoint(Number.parseInt(digits,16));i=close;continue;
      }
      const n=e==='x'?2:4,digits=text.slice(i+1,i+1+n);
      if(i+n>=end||digits.length!==n||!/^\p{ASCII_Hex_Digit}+$/u.test(digits))throw Error("Invalid hex module string escape");
      result+=String.fromCharCode(Number.parseInt(digits,16));i+=n;continue;
    }
    if(e==='0'&&!/[0-9]/.test(text[i+1])){result+='\0';continue;}
    if(/[0-9]/.test(e))throw Error("Legacy numeric module string escape is not supported");
    const simple={b:'\b',f:'\f',n:'\n',r:'\r',t:'\t',v:'\v'};
    result+=Object.hasOwn(simple,e)?simple[e]:e;
  }
  return result;
}
export function needsModuleSpelling(source: any,text: any): any{return typeof source==='string'&&typeof text==='string'&&text!==JSON.stringify(source);}
export function checkedModuleSpelling(node: any,imported: any): any{
  const spelling=node.sourceSpelling;
  if(!imported||!['import','export'].includes(node.op)||!spelling||spelling.kind!=='ts.module_spelling'||Object.keys(spelling).length!==2||!needsModuleSpelling(node.source,spelling.text)||moduleTokenValue(spelling.text)!==node.source)throw Error('Invalid module specifier spelling');
  return spelling.text;
}
// A spelling field may appear only on a native top-level static module
// declaration. Raw writers must not silently ignore unexpected metadata.
export function checkModuleSpellings(ir: any, allowNative: any): any {
  let found=false;
  function visit(n: any,top: any=false): any{
    if(!n||typeof n!=="object")return;
    if(Object.hasOwn(n,"sourceSpelling")){
      if(!allowNative||!top)throw Error("Unexpected module specifier spelling");
      checkedModuleSpelling(n,["module","script"].includes(ir.module.sourceKind));found=true;
    }
    for(const child of Object.values(n))visit(child);
  }
  for(const [key,value] of Object.entries(ir)){
    if(key==="body"&&Array.isArray(value)){for(const statement of value)visit(statement,true);}
    else visit(value);
  }
  if(Object.hasOwn(ir,"sourceSpelling"))throw Error("Unexpected module specifier spelling");
  return found;
}
// Portable semantic IR uses the cooked source; provenance is checked before
// removal, and every remaining field must pass the existing DSL round trip.
export function portableModuleSources(ir: any): any{
  if(!checkModuleSpellings(ir,true))return ir;
  return {...ir,body:ir.body.map((n: any) =>{
    if(!Object.hasOwn(n,'sourceSpelling'))return n;
    const {sourceSpelling,...semantic}=n;return semantic;
  })};
}
