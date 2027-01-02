// NodeNext declaration resolution for the virtual project map.
import { isPackagePath as packageFile, suppliedPathProblem, directoryPrefixes, foldedFileGroups, packageObject, supportedPackageType } from "./bidirectional/project-map-admission.mts";
import { declarationFile, dirname, normalize, problem } from "./project-paths.mts";

export function prepareDeclarationResolution(files: any,names: any,issues: any): any {
  const packages=new Map(), spellings=new Map(), whole=foldedFileGroups(names);
  for(const name of names){
    if(suppliedPathProblem(name)) {
      issues.push(problem(name,"invalid-project-path","NodeNext requires canonical project-relative POSIX paths."));continue;
    }
    if(typeof files[name]!=="string") {issues.push(problem(name,"invalid-project-path","A project source must be a string."));continue;}
    for(const prefix of [...directoryPrefixes(name),name]){
      const fold=prefix.toLowerCase(),previous=spellings.get(fold);
      if(previous&&previous!==prefix) issues.push(problem(name,"project-path-collision",`${prefix} and ${previous} differ only by letter case.`));
      spellings.set(fold,prefix);
      if(prefix!==name&&whole.has(fold)) issues.push(problem(name,"project-path-collision",`${prefix} is both a file and directory.`));
    }
    if(packageFile(name)){
      const json=packageObject(files[name]);
      if(!json||!supportedPackageType(json)) {
        issues.push(problem(name,"invalid-project-package","NodeNext package metadata must be a JSON object; type, if present, must be module or commonjs."));continue;
      }
      packages.set(dirname(name),json);
    }
  }
  const modeOf=(file: any) =>{
    if(file.endsWith(".mts")) return "esm";
    if(file.endsWith(".cts")) return "cjs";
    for(let dir=dirname(file);;dir=dirname(dir)){
      if(packages.has(dir)) return packages.get(dir).type==="module"?"esm":"cjs";
      if(!dir) return "cjs";
    }
  };
  return {packages,modeOf};
}
export function resolveDeclarationSource(modules: any,setup: any,from: any,source: any): any {
  const mode=setup.modeOf(from), withMode=(r: any) =>({...r,resolutionMode:mode});
  if(!source.startsWith("./")&&!source.startsWith("../")&&source!=="."&&source!=="..") return withMode({status:"external"});
  if(source.includes("//")||source!==source.normalize("NFC")||/[\u0000-\u001f\u007f\\:*?"<>|#]/.test(source)||/%[0-9a-f]{2}/i.test(source)) return withMode({status:"unverified",reason:"outside-resolution-subset",tried:[]});
  const base=normalize((dirname(from)?dirname(from)+"/":"")+source);
  if(base===null) return withMode({status:"outside"});
  const find=(candidates: any) =>{
    const to=candidates.find((c: any) =>modules.get(c)?.language==="ts");
    if(!to) return null;
    const target=modules.get(to);
    // Declaration scripts are not implicit external modules (even .d.mts
    // and .d.cts), and an unreadable declaration file proves no module.
    if(target.declaration&&!target.unit.ir) return withMode({status:"unverified",reason:"declaration-unreadable",tried:candidates,declarationOnly:true});
    if(target.declaration&&target.unit.ir.module.sourceKind!=="module") return withMode({status:"missing",reason:"declaration-not-module",tried:candidates,declarationOnly:true});
    return withMode({status:"resolved",to});
  };
  const directoryLookup=(prior: any=[])=>{
    if(setup.packages.has(base)) return withMode({status:"unverified",reason:"package-entry-unmodeled",tried:prior});
    const prefix=base?base+"/":"",directory=[prefix+"index.ts",prefix+"index.d.ts"];
    return find(directory)??withMode({status:"missing",tried:[...prior,...directory]});
  };
  // A slash or terminal dot segment names a directory, not a same-stem
  // source file. Do not lose that information in POSIX normalization.
  const directoryOnly=source.endsWith("/")||source==="."||source===".."||source.endsWith("/.")||source.endsWith("/..");
  if(directoryOnly) return mode==="esm"?withMode({status:"missing",reason:"esm-extension-required",tried:[]}):directoryLookup();
  // NodeNext also substitutes TypeScript extensions themselves, removing
  // the optional declaration suffix before applying source-first priority.
  const explicit=/\.(?:d\.)?(ts|mts|cts)$/.exec(base);
  if(explicit){
    const ext=explicit[1],stem=base.slice(0,-explicit[0].length),candidates=[`${stem}.${ext}`,`${stem}.d.${ext}`];
    const result=find(candidates);
    if(result)return result;
    if(mode==="cjs"&&[".ts",".d.ts"].some((ext: any) =>modules.has(base+ext))) return withMode({status:"unverified",reason:"outside-resolution-subset",tried:candidates});
    return withMode({status:"missing",tried:candidates});
  }
  const suffix=/\.(?:js|mjs|cjs)$/.exec(base)?.[0];
  if(suffix){
    const ext=suffix===".mjs"?"mts":suffix===".cjs"?"cts":"ts",stem=base.slice(0,-suffix.length),candidates=[`${stem}.${ext}`,`${stem}.d.${ext}`];
    // The pinned TS resolver prefers source .ts/.mts/.cts to declarations
    // of the same stem; the physical .js.ts or .mjs.ts is not that mapping.
    const result=find(candidates);
    if(result)return result;
    if(mode==="cjs"&&[".ts",".d.ts"].some((ext: any) =>modules.has(base+ext))) return withMode({status:"unverified",reason:"outside-resolution-subset",tried:candidates});
    return withMode({status:"missing",tried:candidates});
  }
  if(mode==="esm") return withMode({status:"missing",reason:"esm-extension-required",tried:[]});
  // NodeNext CJS allows extensionless relative TypeScript lookup. No .mts,
  // .cts or .lira sibling is appended. Directory package entry algorithms
  // are intentionally not guessed; without a package boundary simple index
  // .ts/.d.ts is supported. A package entry remains an explicit unknown.
  const candidates=[base+".ts",base+".d.ts"];
  if(base.split("/").at(-1).includes(".")) return withMode({status:"unverified",reason:"outside-resolution-subset",tried:candidates});
  const result=find(candidates);
  if(result)return result;
  return directoryLookup(candidates);
}
// or a re-exported value import gets its meaning from another module ("any");
