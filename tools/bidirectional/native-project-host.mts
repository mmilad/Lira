// Virtual compiler host, input checks and supplied-package oracle.
import { ts } from "./platform.mjs";
import { diagnostic, librarySources } from "./compiler.mjs";
import { isPackagePath, suppliedPathProblem, directoryPrefixes, foldedFileGroups, packageObject, supportedPackageType } from "./project-map-admission.mjs";

export const ROOT = "/project/", LIB = "/typescript-lib/";
export const key = (name: any) => name.startsWith(ROOT) ? name.slice(ROOT.length) : null;

// Supported module systems: module and moduleResolution are named together
// and explicitly. Another system (Node16, Bundler, Deno ...) needs its own
// entry here, its own host rules and its own tests; none is implemented.
export const MODULE_SYSTEMS = [
  { module: "NodeNext", moduleResolution: "NodeNext",
    options: { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext } },
];
export const TARGETS = { ES2022: ts.ScriptTarget.ES2022 };
export const BOOLEAN_OPTIONS = ["strict", "verbatimModuleSyntax", "allowImportingTsExtensions"];
export const OPTION_KEYS = ["module", "moduleResolution", "target", "lib", ...BOOLEAN_OPTIONS];
export const INPUT_KEYS = ["files", "entry", "compiler", "resolution"];

export const refusal = (code: any, message: any, extra: any = {}) => ({ origin: "api", code, severity: "error", blocking: true, message, ...extra });

// What a map key is: a TypeScript source the compiler reads (.ts, .mts and
// their .d.ts/.d.mts declarations), a Lira source only the virtual resolver
// reads, or a package.json the compiler may consult for module format.
export function kindOf(file: any,declarationMode: any=false): any {
  if (isPackagePath(file)) return "package";
  if (file.endsWith(".lira")) return "lira";
  if (/\.m?ts$/.test(file) || (declarationMode && file.endsWith(".cts"))) return "ts";
  return null;
}

// A path is accepted only in one canonical spelling: NFC, POSIX separators,
// relative, no empty, `.` or `..` segment, no characters that some file
// systems reinterpret (backslash, drive colon, wildcards, control characters)
// and no segment ending in a dot or space.
export function pathProblem(file: any): any {
  const fact=suppliedPathProblem(file);
  if (fact==="nfc") return ["path-not-canonical", `${JSON.stringify(file)} is not NFC-normalized.`];
  if (fact==="spelling")
    return ["invalid-native-path", `${JSON.stringify(file)} must be a project-relative POSIX path such as src/a.mts.`];
  if (fact==="segment")
    return ["invalid-native-path", `${JSON.stringify(file)} has an empty, dot or trailing-dot segment.`];
  return null;
}

export function checkFiles(files: any, issues: any,declarationMode: any=false): any {
  if (!files || typeof files !== "object" || Array.isArray(files)) {
    issues.push(refusal("invalid-native-input", "Expected files: { [path]: source }."));
    return [];
  }
  const names = Object.keys(files).sort();
  const accepted = [];
  for (const file of names) {
    const problem = pathProblem(file);
    if (problem) { issues.push(refusal(problem[0], problem[1], { file })); continue; }
    if (typeof files[file] !== "string") { issues.push(refusal("invalid-native-source", `${file} must have a string source.`, { file })); continue; }
    const kind = kindOf(file,declarationMode);
    if (!kind) { issues.push(refusal("unsupported-native-file", `${file} is not a .ts, .mts, .d.ts, .d.mts${declarationMode?", .cts, .d.cts":""}, .lira or package.json file.`, { file })); continue; }
    if (kind === "package") {
      const parsed = packageObject(files[file]);
      if (!parsed) {
        issues.push(refusal("invalid-package-json", `${file} must be a JSON object.`, { file }));
        continue;
      }
      if(declarationMode&&!supportedPackageType(parsed)){
        issues.push(refusal("invalid-package-json",`${file} type must be module or commonjs in declaration resolution mode.`,{file}));continue;
      }
    }
    accepted.push(file);
  }
  // Case-insensitive file systems would merge these; a path cannot be both
  // a file and a directory. Every colliding path is reported.
  const folded = foldedFileGroups(names);
  for (const group of folded.values()) if (group.length > 1)
    for (const file of group) issues.push(refusal("path-collision", `${file} differs from ${group.filter((f: any) => f !== file).join(", ")} only by letter case.`, { file }));
  // Directory prefixes too: `A/x.ts` and `a/y.ts` would share one directory
  // on such a file system. Each file under a prefix spelled more than one way
  // is reported once, at its first such prefix.
  const spellings = new Map();
  for (const file of names) for (const dir of directoryPrefixes(file)) {
    const fold = dir.toLowerCase();
    spellings.set(fold, new Set([...(spellings.get(fold) ?? []), dir]));
  }
  for (const file of names) {
    for (const dir of directoryPrefixes(file)) {
      const clash = folded.get(dir.toLowerCase());
      if (clash) issues.push(refusal("path-collision", `${file} needs ${dir} as a directory, but ${clash.join(", ")} is a file.`, { file }));
    }
    const mixed = directoryPrefixes(file).find((dir: any) => spellings.get(dir.toLowerCase()).size > 1);
    if (mixed) issues.push(refusal("path-collision", `${file} is under ${mixed}, which differs from ${[...spellings.get(mixed.toLowerCase())].filter((d: any) => d !== mixed).sort().join(", ")} only by letter case.`, { file }));
  }
  return accepted;
}

export function checkCompiler(compiler: any, issues: any, suppliedLibs?: any): any {
  if (!compiler || typeof compiler !== "object" || Array.isArray(compiler)) {
    issues.push(refusal("invalid-compiler-options", "Expected compiler: { module, moduleResolution, ... }; both are required.", { option: "compiler" }));
    return null;
  }
  for (const name of Object.keys(compiler).sort()) if (!OPTION_KEYS.includes(name))
    issues.push(refusal("unsupported-compiler-option", `compiler.${name} is not supported. Supported: ${OPTION_KEYS.join(", ")}.`, { option: name }));
  for (const name of ["module", "moduleResolution"]) if (!Object.hasOwn(compiler, name))
    issues.push(refusal("missing-compiler-option", `compiler.${name} must be given explicitly.`, { option: name }));
  const system: any = MODULE_SYSTEMS.find((s: any) => s.module === compiler.module && s.moduleResolution === compiler.moduleResolution);
  if (Object.hasOwn(compiler, "module") && Object.hasOwn(compiler, "moduleResolution") && !system)
    issues.push(refusal("unsupported-module-system", `module ${JSON.stringify(compiler.module)} with moduleResolution ${JSON.stringify(compiler.moduleResolution)} is not supported. Supported: ${MODULE_SYSTEMS.map((s: any) => s.module + "/" + s.moduleResolution).join(", ")}.`, { option: "module" }));
  if (Object.hasOwn(compiler, "target") && !Object.hasOwn(TARGETS, compiler.target))
    issues.push(refusal("unsupported-compiler-option", `compiler.target must be one of ${Object.keys(TARGETS).join(", ")}.`, { option: "target" }));
  for (const name of BOOLEAN_OPTIONS) if (Object.hasOwn(compiler, name) && typeof compiler[name] !== "boolean")
    issues.push(refusal("unsupported-compiler-option", `compiler.${name} must be a boolean.`, { option: name }));
  const libs = suppliedLibs ?? librarySources();
  const lib = compiler.lib ?? ["lib.es2022.d.ts"];
  if (!Array.isArray(lib) || !lib.length || new Set(lib).size !== lib.length || !lib.every((l: any) => typeof l === "string" && Object.hasOwn(libs, l)))
    issues.push(refusal("unsupported-compiler-option", `compiler.lib must list distinct pinned library files: ${Object.keys(libs).sort().join(", ")}.`, { option: "lib" }));
  if (issues.length) return null;
  const settings = { module: system.module, moduleResolution: system.moduleResolution, target: compiler.target ?? "ES2022",
    strict: compiler.strict ?? true, lib: [...lib], verbatimModuleSyntax: compiler.verbatimModuleSyntax ?? false,
    allowImportingTsExtensions: compiler.allowImportingTsExtensions ?? false };
  const options = { ...system.options, target: (TARGETS as any)[settings.target], strict: settings.strict, lib: settings.lib,
    verbatimModuleSyntax: settings.verbatimModuleSyntax, allowImportingTsExtensions: settings.allowImportingTsExtensions,
    noEmit: true, skipLibCheck: true, types: [], allowJs: false, libReplacement: false };
  return { settings, options };
}

// A read-only host over the map. fileExists, readFile and directoryExists
// answer only for map entries (TypeScript sources and package.json files)
// and the pinned library files, so module and package lookups never leave
// the supplied map.
export function virtualHost(texts: any, libs: any = librarySources()): any {
  const dirs = new Set(["/", LIB.slice(0, -1)]);
  for (const name of texts.keys()) for (let d = name.slice(0, name.lastIndexOf("/")); d; d = d.slice(0, d.lastIndexOf("/"))) dirs.add(d);
  const read = (name: any) => {
    if (texts.has(name)) return texts.get(name);
    const base = name.startsWith(LIB) ? name.slice(LIB.length) : null;
    return base !== null && Object.hasOwn(libs, base) ? libs[base] : undefined;
  };
  const sources = new Map();
  return {
    getSourceFile(name: any, languageVersionOrOptions: any) {
      if (!sources.has(name)) { const text = read(name); sources.set(name, text === undefined ? undefined : ts.createSourceFile(name, text, languageVersionOrOptions, true)); }
      return sources.get(name);
    },
    getDefaultLibFileName: () => LIB + "lib.d.ts",
    writeFile() { throw Error("Native project evidence cannot write files"); },
    getCurrentDirectory: () => ROOT.slice(0, -1), getCanonicalFileName: (n: any) => n, useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n", fileExists: (n: any) => read(n) !== undefined, readFile: (n: any) => read(n),
    directoryExists: (d: any) => dirs.has(d.replace(/\/$/, "") || "/"), getDirectories: () => [], realpath: (n: any) => n,
  };
}

// Both the existing comparator and the private context precursor build the
// actual compiler program from the same admitted paths, kinds and options.
export function projectCompiler(accepted: any, kinds: any, files: any, tsFiles: any, compiler: any, libs?: any): any {
  const texts = new Map(accepted.filter((f: any) => kinds.get(f) !== "lira").map((f: any) => [ROOT + f, files[f]]));
  const host = virtualHost(texts, libs);
  const program = ts.createProgram({ rootNames: tsFiles.map((f: any) => ROOT + f), options: compiler.options, host });
  return { program, checker: program.getTypeChecker() };
}
export function projectDiagnostics(program: any, tsFiles: any): any {
  const diagnostics = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()].map(nativeDiagnostic);
  for (const file of tsFiles) {
    const sf = program.getSourceFile(ROOT + file);
    diagnostics.push(...program.getSyntacticDiagnostics(sf).map(nativeDiagnostic), ...program.getSemanticDiagnostics(sf).map(nativeDiagnostic));
  }
  return diagnostics;
}

// A bounded bare-package name. No package imports, URL/drive path, relative
// segments, encoded traversal or wildcard. Exact subpaths only in this tranche.
export function packageName(specifier: any): any {
  const parts=specifier.split("/");
  const segment=(p: any) =>/^[A-Za-z0-9_.-]+$/.test(p)&&p!=="."&&p!==".."&&p!=="node_modules"&&!p.endsWith(".");
  if(specifier!==specifier.normalize("NFC"))return null;
  if(parts[0]?.startsWith("@")) {
    if(!segment(parts[0].slice(1))||parts.length<2||!parts.slice(1).every(segment))return null;
    return parts.slice(0,2).join("/");
  }
  return parts.every(segment)?parts[0]:null;
}
export function nearestPackage(files: any,from: any,pkg: any): any {
  const dirs=from.split("/").slice(0,-1);
  for(;;) {
    const root=[...dirs,"node_modules",pkg].join("/");
    if(Object.hasOwn(files,root+"/package.json"))return root;
    if(!dirs.length)return null;dirs.pop();
  }
}
export function safeTarget(text: any): any {
  return typeof text==="string"&&text.startsWith("./")&&text.slice(2).split("/").every((p: any) =>/^[A-Za-z0-9_.-]+$/.test(p)&&p!=="."&&p!==".."&&p!=="node_modules"&&!p.endsWith("."));
}
export function safeExportMap(value: any,root: any=true): any {
  if(value===null||typeof value==="string")return value===null||(safeTarget(value)&&/\.(?:[mc]?ts|[mc]?js)$/.test(value));
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const keys=Object.keys(value);
  if(root&&keys.every((k: any) =>k==="."||(k.startsWith("./")&&safeTarget(k))))return keys.every((k: any) =>safeExportMap(value[k],false));
  return keys.every((k: any) =>["types","import","require","default"].includes(k)&&safeExportMap(value[k],false));
}
export function duplicateJsonKeys(text: any): any {
  const sf=ts.parseJsonText("package.json",text);let duplicate=false;
  const walk=(n: any) =>{if(ts.isObjectLiteralExpression(n)){const names=new Set();for(const prop of n.properties){if(!ts.isPropertyAssignment(prop)||!ts.isStringLiteral(prop.name)||names.has(prop.name.text)){duplicate=true;break;}names.add(prop.name.text);}}ts.forEachChild(n,walk);};walk(sf);return duplicate;
}
export function suppliedExports(files: any,root: any,pkg: any): any {
  const text=files[root+"/package.json"],json=JSON.parse(text);
  if(!Object.hasOwn(json,"exports"))return "absent";
  if(duplicateJsonKeys(text)||(Object.hasOwn(json,"name")&&json.name!==pkg)||!safeExportMap(json.exports))return "unsupported";
  return "bounded";
}

// Fixed compiler oracle for bare specifiers in the opt-in resolver. It uses
// the same strictly virtual host as compareNativeImports, never a package
// manager, host resolution, disk or network. Its selected file or ambient
// declaration is provenance, not a separately inferred runtime provider.
// The resolver still checks the supplied IR/spans for every linked member.
export function suppliedBareOracle(files: any): any {
  const issues: any[] = [],accepted=checkFiles(files,issues,true),compiler=checkCompiler({module:"NodeNext",moduleResolution:"NodeNext",target:"ES2022",strict:true},issues);
  if(issues.length||!compiler)return ()=>({status:"unverified",reason:"package-map-unverified"});
  const tsFiles=accepted.filter((f: any) =>kindOf(f,true)==="ts"),texts=new Map(accepted.filter((f: any) =>kindOf(f,true)!=="lira").map((f: any) =>[ROOT+f,files[f]]));
  const program=ts.createProgram({rootNames:tsFiles.map((f: any) =>ROOT+f),options:compiler.options,host:virtualHost(texts)}),checker=program.getTypeChecker();
  const span=(n: any) =>({file:key(n.getSourceFile().fileName),start:n.getStart(),end:n.end});
  const cache=new Map();
  return (from: any,source: any)=>{
    const id=from+"\n"+source;if(cache.has(id))return cache.get(id);
    const result=resolve(from,source);cache.set(id,result);return result;
  };
  function resolve(from: any,source: any): any {
    const pkg=packageName(source);if(!pkg)return {status:"unverified",reason:"package-specifier-unverified"};
    const sf=program.getSourceFile(ROOT+from);if(!sf)return {status:"unverified",reason:"package-map-unverified"};
    const statements=sf.statements.filter((n: any) =>(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)&&n.moduleSpecifier.text===source);
    if(!statements.length)return {status:"external"};
    const modes=statements.map((n: any) =>formatName(ts.getModeForUsageLocation(sf,n.moduleSpecifier,compiler.options)));
    const mode=modes[0],withMode=(r: any) =>({...r,...(mode?{resolutionMode:mode}:{})});
    if(!mode||modes.some((m: any) =>m!==mode)||statements.some((n: any) =>n.attributes))return withMode({status:"unverified",reason:"package-specifier-unverified"});
    const symbols=statements.map((n: any) =>checker.getSymbolAtLocation(n.moduleSpecifier)),symbol=symbols[0];
    if(symbols.some((s: any) =>s!==symbol))return withMode({status:"unverified",reason:"package-target-ambiguous"});
    const declarations=symbol?.declarations??[],sourceFile=declarations.find(ts.isSourceFile);
    const matchingModules=tsFiles.flatMap((f: any) =>program.getSourceFile(ROOT+f)?.statements.filter((n: any) =>ts.isModuleDeclaration(n)&&ts.isStringLiteral(n.name)&&n.name.text===source)??[]);
    if(sourceFile) {
      if(matchingModules.length)return withMode({status:"unverified",reason:"ambient-module-unverified"});
      const root=nearestPackage(files,from,pkg);
      if(!root)return {status:"external"};
      const exports=suppliedExports(files,root,pkg);
      if(exports==="absent")return {status:"external"};
      if(exports!=="bounded")return withMode({status:"unverified",reason:"package-exports-unverified"});
      const file=key(sourceFile.fileName);
      if(declarations.length!==1||!file||!file.startsWith(root+"/")||!Object.hasOwn(files,file)||!/\.d\.(?:ts|mts|cts)$/.test(file))return withMode({status:"unverified",reason:"package-target-unverified"});
      // Do not certify a recovered singleton in a declaration package with
      // duplicate direct names (including valid overloads/merges for now).
      const names=sourceFile.statements.flatMap((n: any) =>ts.isVariableStatement(n)?n.declarationList.declarations.filter((d: any) =>ts.isIdentifier(d.name)).map((d: any) =>d.name.text):n.name&&ts.isIdentifier(n.name)?[n.name.text]:[]);
      if(new Set(names).size!==names.length)return withMode({status:"unverified",reason:"package-target-ambiguous"});
      return withMode({status:"resolved",to:file,declarationOnly:true,packageRoot:root});
    }
    const ambient=declarations.find(ts.isModuleDeclaration);
    if(ambient) {
      // A script string-module declaration is not a module augmentation. A
      // wildcard or merged declaration has no single authentic module/member.
      if(declarations.length!==1||matchingModules.length!==1||matchingModules[0]!==ambient||ambient.modifiers?.length!==1||ambient.modifiers[0].kind!==ts.SyntaxKind.DeclareKeyword||!ts.isStringLiteral(ambient.name)||ambient.name.text!==source||ts.isExternalModule(ambient.getSourceFile())||!ambient.body||!ts.isModuleBlock(ambient.body)||!key(ambient.getSourceFile().fileName))return withMode({status:"unverified",reason:"ambient-module-unverified"});
      if(statements.some((n: any) =>!ts.isImportDeclaration(n)||!n.importClause||n.importClause.name||!n.importClause.namedBindings||!ts.isNamedImports(n.importClause.namedBindings)))return withMode({status:"unverified",reason:"ambient-module-unverified"});
      const members=[];
      for(const exported of checker.getExportsOfModule(symbol as any)) {
        const ds=exported.declarations??[];if(ds.length!==1)continue;
        const d: any=ds[0];if(d.parent!==ambient.body||!d.name||!ts.isIdentifier(d.name)||d.name.text!==exported.name)continue;
        const sameName=ambient.body.statements.flatMap((n: any) =>ts.isVariableStatement(n)?n.declarationList.declarations.filter((d: any) =>ts.isIdentifier(d.name)).map((d: any) =>d.name.text):n.name&&ts.isIdentifier(n.name)?[n.name.text]:[]).filter((n: any) =>n===exported.name);
        if(sameName.length!==1)continue;
        const meaning=ts.isFunctionDeclaration(d)&&!d.body?"value":ts.isTypeAliasDeclaration(d)||ts.isInterfaceDeclaration(d)?"type":null;
        if(meaning)members.push({name:exported.name,meaning,...span(d)});
      }
      return withMode({status:"resolved",to:key(ambient.getSourceFile().fileName),declarationOnly:true,ambientModule:span(ambient),ambientMembers:members});
    }
    if(matchingModules.length)return withMode({status:"unverified",reason:"ambient-module-unverified"});
    const root=nearestPackage(files,from,pkg);
    if(!root)return {status:"external"};
    const exports=suppliedExports(files,root,pkg);
    if(exports==="absent")return {status:"external"};
    if(exports!=="bounded")return withMode({status:"unverified",reason:"package-exports-unverified"});
    // A native missing bare target is a missing supplied-map declaration,
    // not evidence about installed packages outside the map.
    return withMode({status:"missing",reason:"package-export-unresolved",tried:[]});
  }
}

// One native diagnostic. Provenance is added only as far as the compiler
// gives it: a file without a start (possible for file-level diagnostics)
// keeps its file but has no excerpt, offsets, line or column, rather than
// invented ones. A file outside the map (a library) is null.
export function nativeDiagnostic(d: any): any {
  const located = !!d.file && Number.isInteger(d.start);
  const base = diagnostic(d);
  const at = located ? d.file.getLineAndCharacterOfPosition(d.start) : null;
  return { file: d.file ? key(d.file.fileName) : null, code: base.code, category: ts.DiagnosticCategory[d.category].toLowerCase(), message: base.message,
    ...(located ? { text: base.text, start: base.start, end: base.end, line: at.line + 1, column: at.character + 1 } : {}) };
}

export const formatName = (mode: any) => mode === ts.ModuleKind.ESNext ? "esm" : mode === ts.ModuleKind.CommonJS ? "cjs" : null;
export const countBy = (list: any) => Object.fromEntries(["verified", "mismatch", "missing", "unverified"].map((s: any) => [s, list.filter((x: any) => x.status === s).length]));
