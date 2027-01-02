// @ts-nocheck
// Pure facts about an explicitly supplied project map. No IO, compiler,
// resolution mode or issue policy. Callers retain their own admission order,
// accepted file kinds and collision-reporting semantics (including whether
// invalid paths and unsupported source kinds participate in collisions).
export const isPackagePath = (file: any) => file==="package.json" || file.endsWith("/package.json");

// Precedence is significant for the native comparator's diagnostic category.
export function suppliedPathProblem(file: any): any {
  if(file!==file.normalize("NFC")) return "nfc";
  if(!file.length||file.startsWith("/")||/[\u0000-\u001f\u007f\\:*?"<>|]/.test(file)) return "spelling";
  if(file.split("/").some((s: any) =>s===""||s==="."||s===".."||/[. ]$/.test(s))) return "segment";
  return null;
}

// Do not normalize these prefixes: the native comparator observes even
// malformed names; the virtual declaration resolver calls this on admitted
// paths only. A complete file name is not a directory prefix.
export function directoryPrefixes(file: any): any {
  const out=[];
  for(let at=file.indexOf("/");at>=0;at=file.indexOf("/",at+1)) out.push(file.slice(0,at));
  return out;
}

export function foldedFileGroups(names: any): any {
  const folded=new Map();
  for(const file of names) {
    const key=file.toLowerCase(),group=folded.get(key);
    if(group) group.push(file);
    else folded.set(key,[file]);
  }
  return folded;
}

export function packageObject(source: any): any {
  let parsed;
  try { parsed=JSON.parse(source); } catch { parsed=null; }
  return !parsed||typeof parsed!=="object"||Array.isArray(parsed)?null:parsed;
}

// The native legacy wrapper admits other package types; only the opt-in
// declaration wrappers require this fact. No metadata is modified.
export const supportedPackageType = (parsed: any) => !Object.hasOwn(parsed,"type")||["module","commonjs"].includes(parsed.type);
