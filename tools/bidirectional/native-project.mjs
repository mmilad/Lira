// LIRA-117 (D116): opt-in, compiler-aware evidence for the imports of an
// explicit TypeScript project map. The TypeScript 5.9.3 checker compiles the
// map with a strictly virtual host and its actual module targets and
// declaration spans are compared, edge by edge and item by item, with the
// virtual links of resolveProject. Legacy mode keeps the exact old virtual
// input without package.json. Explicit NodeNext-declarations mode passes the
// same metadata to the bounded resolver (LIRA-133). For LIRA-141 its bare
// package/ambient target selection is a fixed compiler oracle over the same
// virtual map; the comparator independently compiles and checks spans.
//
// The host serves only the supplied map (TypeScript sources and package.json
// files) and the pinned standard library already loaded by compiler.mjs.
// Nothing else is read: no disk, no network, no node_modules or @types
// outside the map, no user path. No source is executed and nothing is emitted.
import { ts } from "./platform.mjs";
import { diagnostic, librarySources } from "./compiler.mjs";
import { DECLARATION_RESOLUTION } from "../project.mjs";
import { isPackagePath, suppliedPathProblem, directoryPrefixes, foldedFileGroups, packageObject, supportedPackageType } from "./project-map-admission.mjs";

const ROOT = "/project/", LIB = "/typescript-lib/";
const key = name => name.startsWith(ROOT) ? name.slice(ROOT.length) : null;

// Supported module systems: module and moduleResolution are named together
// and explicitly. Another system (Node16, Bundler, Deno ...) needs its own
// entry here, its own host rules and its own tests; none is implemented.
const MODULE_SYSTEMS = [
  { module: "NodeNext", moduleResolution: "NodeNext",
    options: { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext } },
];
const TARGETS = { ES2022: ts.ScriptTarget.ES2022 };
const BOOLEAN_OPTIONS = ["strict", "verbatimModuleSyntax", "allowImportingTsExtensions"];
const OPTION_KEYS = ["module", "moduleResolution", "target", "lib", ...BOOLEAN_OPTIONS];
const INPUT_KEYS = ["files", "entry", "compiler", "resolution"];

const refusal = (code, message, extra = {}) => ({ origin: "api", code, severity: "error", blocking: true, message, ...extra });

// What a map key is: a TypeScript source the compiler reads (.ts, .mts and
// their .d.ts/.d.mts declarations), a Lira source only the virtual resolver
// reads, or a package.json the compiler may consult for module format.
function kindOf(file,declarationMode=false) {
  if (isPackagePath(file)) return "package";
  if (file.endsWith(".lira")) return "lira";
  if (/\.m?ts$/.test(file) || (declarationMode && file.endsWith(".cts"))) return "ts";
  return null;
}

// A path is accepted only in one canonical spelling: NFC, POSIX separators,
// relative, no empty, `.` or `..` segment, no characters that some file
// systems reinterpret (backslash, drive colon, wildcards, control characters)
// and no segment ending in a dot or space.
function pathProblem(file) {
  const fact=suppliedPathProblem(file);
  if (fact==="nfc") return ["path-not-canonical", `${JSON.stringify(file)} is not NFC-normalized.`];
  if (fact==="spelling")
    return ["invalid-native-path", `${JSON.stringify(file)} must be a project-relative POSIX path such as src/a.mts.`];
  if (fact==="segment")
    return ["invalid-native-path", `${JSON.stringify(file)} has an empty, dot or trailing-dot segment.`];
  return null;
}

function checkFiles(files, issues,declarationMode=false) {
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
    for (const file of group) issues.push(refusal("path-collision", `${file} differs from ${group.filter(f => f !== file).join(", ")} only by letter case.`, { file }));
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
    const mixed = directoryPrefixes(file).find(dir => spellings.get(dir.toLowerCase()).size > 1);
    if (mixed) issues.push(refusal("path-collision", `${file} is under ${mixed}, which differs from ${[...spellings.get(mixed.toLowerCase())].filter(d => d !== mixed).sort().join(", ")} only by letter case.`, { file }));
  }
  return accepted;
}

function checkCompiler(compiler, issues, suppliedLibs) {
  if (!compiler || typeof compiler !== "object" || Array.isArray(compiler)) {
    issues.push(refusal("invalid-compiler-options", "Expected compiler: { module, moduleResolution, ... }; both are required.", { option: "compiler" }));
    return null;
  }
  for (const name of Object.keys(compiler).sort()) if (!OPTION_KEYS.includes(name))
    issues.push(refusal("unsupported-compiler-option", `compiler.${name} is not supported. Supported: ${OPTION_KEYS.join(", ")}.`, { option: name }));
  for (const name of ["module", "moduleResolution"]) if (!Object.hasOwn(compiler, name))
    issues.push(refusal("missing-compiler-option", `compiler.${name} must be given explicitly.`, { option: name }));
  const system = MODULE_SYSTEMS.find(s => s.module === compiler.module && s.moduleResolution === compiler.moduleResolution);
  if (Object.hasOwn(compiler, "module") && Object.hasOwn(compiler, "moduleResolution") && !system)
    issues.push(refusal("unsupported-module-system", `module ${JSON.stringify(compiler.module)} with moduleResolution ${JSON.stringify(compiler.moduleResolution)} is not supported. Supported: ${MODULE_SYSTEMS.map(s => s.module + "/" + s.moduleResolution).join(", ")}.`, { option: "module" }));
  if (Object.hasOwn(compiler, "target") && !Object.hasOwn(TARGETS, compiler.target))
    issues.push(refusal("unsupported-compiler-option", `compiler.target must be one of ${Object.keys(TARGETS).join(", ")}.`, { option: "target" }));
  for (const name of BOOLEAN_OPTIONS) if (Object.hasOwn(compiler, name) && typeof compiler[name] !== "boolean")
    issues.push(refusal("unsupported-compiler-option", `compiler.${name} must be a boolean.`, { option: name }));
  const libs = suppliedLibs ?? librarySources();
  const lib = compiler.lib ?? ["lib.es2022.d.ts"];
  if (!Array.isArray(lib) || !lib.length || new Set(lib).size !== lib.length || !lib.every(l => typeof l === "string" && Object.hasOwn(libs, l)))
    issues.push(refusal("unsupported-compiler-option", `compiler.lib must list distinct pinned library files: ${Object.keys(libs).sort().join(", ")}.`, { option: "lib" }));
  if (issues.length) return null;
  const settings = { module: system.module, moduleResolution: system.moduleResolution, target: compiler.target ?? "ES2022",
    strict: compiler.strict ?? true, lib: [...lib], verbatimModuleSyntax: compiler.verbatimModuleSyntax ?? false,
    allowImportingTsExtensions: compiler.allowImportingTsExtensions ?? false };
  const options = { ...system.options, target: TARGETS[settings.target], strict: settings.strict, lib: settings.lib,
    verbatimModuleSyntax: settings.verbatimModuleSyntax, allowImportingTsExtensions: settings.allowImportingTsExtensions,
    noEmit: true, skipLibCheck: true, types: [], allowJs: false, libReplacement: false };
  return { settings, options };
}

// A read-only host over the map. fileExists, readFile and directoryExists
// answer only for map entries (TypeScript sources and package.json files)
// and the pinned library files, so module and package lookups never leave
// the supplied map.
function virtualHost(texts, libs = librarySources()) {
  const dirs = new Set(["/", LIB.slice(0, -1)]);
  for (const name of texts.keys()) for (let d = name.slice(0, name.lastIndexOf("/")); d; d = d.slice(0, d.lastIndexOf("/"))) dirs.add(d);
  const read = name => {
    if (texts.has(name)) return texts.get(name);
    const base = name.startsWith(LIB) ? name.slice(LIB.length) : null;
    return base !== null && Object.hasOwn(libs, base) ? libs[base] : undefined;
  };
  const sources = new Map();
  return {
    getSourceFile(name, languageVersionOrOptions) {
      if (!sources.has(name)) { const text = read(name); sources.set(name, text === undefined ? undefined : ts.createSourceFile(name, text, languageVersionOrOptions, true)); }
      return sources.get(name);
    },
    getDefaultLibFileName: () => LIB + "lib.d.ts",
    writeFile() { throw Error("Native project evidence cannot write files"); },
    getCurrentDirectory: () => ROOT.slice(0, -1), getCanonicalFileName: n => n, useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n", fileExists: n => read(n) !== undefined, readFile: n => read(n),
    directoryExists: d => dirs.has(d.replace(/\/$/, "") || "/"), getDirectories: () => [], realpath: n => n,
  };
}

// Both the existing comparator and the private context precursor build the
// actual compiler program from the same admitted paths, kinds and options.
function projectCompiler(accepted, kinds, files, tsFiles, compiler, libs) {
  const texts = new Map(accepted.filter(f => kinds.get(f) !== "lira").map(f => [ROOT + f, files[f]]));
  const host = virtualHost(texts, libs);
  const program = ts.createProgram({ rootNames: tsFiles.map(f => ROOT + f), options: compiler.options, host });
  return { program, checker: program.getTypeChecker() };
}
function projectDiagnostics(program, tsFiles) {
  const diagnostics = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()].map(nativeDiagnostic);
  for (const file of tsFiles) {
    const sf = program.getSourceFile(ROOT + file);
    diagnostics.push(...program.getSyntacticDiagnostics(sf).map(nativeDiagnostic), ...program.getSemanticDiagnostics(sf).map(nativeDiagnostic));
  }
  return diagnostics;
}

// A bounded bare-package name. No package imports, URL/drive path, relative
// segments, encoded traversal or wildcard. Exact subpaths only in this tranche.
function packageName(specifier) {
  const parts=specifier.split("/");
  const segment=p=>/^[A-Za-z0-9_.-]+$/.test(p)&&p!=="."&&p!==".."&&p!=="node_modules"&&!p.endsWith(".");
  if(specifier!==specifier.normalize("NFC"))return null;
  if(parts[0]?.startsWith("@")) {
    if(!segment(parts[0].slice(1))||parts.length<2||!parts.slice(1).every(segment))return null;
    return parts.slice(0,2).join("/");
  }
  return parts.every(segment)?parts[0]:null;
}
function nearestPackage(files,from,pkg) {
  const dirs=from.split("/").slice(0,-1);
  for(;;) {
    const root=[...dirs,"node_modules",pkg].join("/");
    if(Object.hasOwn(files,root+"/package.json"))return root;
    if(!dirs.length)return null;dirs.pop();
  }
}
function safeTarget(text) {
  return typeof text==="string"&&text.startsWith("./")&&text.slice(2).split("/").every(p=>/^[A-Za-z0-9_.-]+$/.test(p)&&p!=="."&&p!==".."&&p!=="node_modules"&&!p.endsWith("."));
}
function safeExportMap(value,root=true) {
  if(value===null||typeof value==="string")return value===null||(safeTarget(value)&&/\.(?:[mc]?ts|[mc]?js)$/.test(value));
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const keys=Object.keys(value);
  if(root&&keys.every(k=>k==="."||(k.startsWith("./")&&safeTarget(k))))return keys.every(k=>safeExportMap(value[k],false));
  return keys.every(k=>["types","import","require","default"].includes(k)&&safeExportMap(value[k],false));
}
function duplicateJsonKeys(text) {
  const sf=ts.parseJsonText("package.json",text);let duplicate=false;
  const walk=n=>{if(ts.isObjectLiteralExpression(n)){const names=new Set();for(const prop of n.properties){if(!ts.isPropertyAssignment(prop)||!ts.isStringLiteral(prop.name)||names.has(prop.name.text)){duplicate=true;break;}names.add(prop.name.text);}}ts.forEachChild(n,walk);};walk(sf);return duplicate;
}
function suppliedExports(files,root,pkg) {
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
export function suppliedBareOracle(files) {
  const issues=[],accepted=checkFiles(files,issues,true),compiler=checkCompiler({module:"NodeNext",moduleResolution:"NodeNext",target:"ES2022",strict:true},issues);
  if(issues.length||!compiler)return ()=>({status:"unverified",reason:"package-map-unverified"});
  const tsFiles=accepted.filter(f=>kindOf(f,true)==="ts"),texts=new Map(accepted.filter(f=>kindOf(f,true)!=="lira").map(f=>[ROOT+f,files[f]]));
  const program=ts.createProgram({rootNames:tsFiles.map(f=>ROOT+f),options:compiler.options,host:virtualHost(texts)}),checker=program.getTypeChecker();
  const span=n=>({file:key(n.getSourceFile().fileName),start:n.getStart(),end:n.end});
  const cache=new Map();
  return (from,source)=>{
    const id=from+"\n"+source;if(cache.has(id))return cache.get(id);
    const result=resolve(from,source);cache.set(id,result);return result;
  };
  function resolve(from,source) {
    const pkg=packageName(source);if(!pkg)return {status:"unverified",reason:"package-specifier-unverified"};
    const sf=program.getSourceFile(ROOT+from);if(!sf)return {status:"unverified",reason:"package-map-unverified"};
    const statements=sf.statements.filter(n=>(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)&&n.moduleSpecifier.text===source);
    if(!statements.length)return {status:"external"};
    const modes=statements.map(n=>formatName(ts.getModeForUsageLocation(sf,n.moduleSpecifier,compiler.options)));
    const mode=modes[0],withMode=r=>({...r,...(mode?{resolutionMode:mode}:{})});
    if(!mode||modes.some(m=>m!==mode)||statements.some(n=>n.attributes))return withMode({status:"unverified",reason:"package-specifier-unverified"});
    const symbols=statements.map(n=>checker.getSymbolAtLocation(n.moduleSpecifier)),symbol=symbols[0];
    if(symbols.some(s=>s!==symbol))return withMode({status:"unverified",reason:"package-target-ambiguous"});
    const declarations=symbol?.declarations??[],sourceFile=declarations.find(ts.isSourceFile);
    const matchingModules=tsFiles.flatMap(f=>program.getSourceFile(ROOT+f)?.statements.filter(n=>ts.isModuleDeclaration(n)&&ts.isStringLiteral(n.name)&&n.name.text===source)??[]);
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
      const names=sourceFile.statements.flatMap(n=>ts.isVariableStatement(n)?n.declarationList.declarations.filter(d=>ts.isIdentifier(d.name)).map(d=>d.name.text):n.name&&ts.isIdentifier(n.name)?[n.name.text]:[]);
      if(new Set(names).size!==names.length)return withMode({status:"unverified",reason:"package-target-ambiguous"});
      return withMode({status:"resolved",to:file,declarationOnly:true,packageRoot:root});
    }
    const ambient=declarations.find(ts.isModuleDeclaration);
    if(ambient) {
      // A script string-module declaration is not a module augmentation. A
      // wildcard or merged declaration has no single authentic module/member.
      if(declarations.length!==1||matchingModules.length!==1||matchingModules[0]!==ambient||ambient.modifiers?.length!==1||ambient.modifiers[0].kind!==ts.SyntaxKind.DeclareKeyword||!ts.isStringLiteral(ambient.name)||ambient.name.text!==source||ts.isExternalModule(ambient.getSourceFile())||!ambient.body||!ts.isModuleBlock(ambient.body)||!key(ambient.getSourceFile().fileName))return withMode({status:"unverified",reason:"ambient-module-unverified"});
      if(statements.some(n=>!ts.isImportDeclaration(n)||!n.importClause||n.importClause.name||!n.importClause.namedBindings||!ts.isNamedImports(n.importClause.namedBindings)))return withMode({status:"unverified",reason:"ambient-module-unverified"});
      const members=[];
      for(const exported of checker.getExportsOfModule(symbol)) {
        const ds=exported.declarations??[];if(ds.length!==1)continue;
        const d=ds[0];if(d.parent!==ambient.body||!d.name||!ts.isIdentifier(d.name)||d.name.text!==exported.name)continue;
        const sameName=ambient.body.statements.flatMap(n=>ts.isVariableStatement(n)?n.declarationList.declarations.filter(d=>ts.isIdentifier(d.name)).map(d=>d.name.text):n.name&&ts.isIdentifier(n.name)?[n.name.text]:[]).filter(n=>n===exported.name);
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
export function nativeDiagnostic(d) {
  const located = !!d.file && Number.isInteger(d.start);
  const base = diagnostic(d);
  const at = located ? d.file.getLineAndCharacterOfPosition(d.start) : null;
  return { file: d.file ? key(d.file.fileName) : null, code: base.code, category: ts.DiagnosticCategory[d.category].toLowerCase(), message: base.message,
    ...(located ? { text: base.text, start: base.start, end: base.end, line: at.line + 1, column: at.character + 1 } : {}) };
}

const formatName = mode => mode === ts.ModuleKind.ESNext ? "esm" : mode === ts.ModuleKind.CommonJS ? "cjs" : null;
const countBy = list => Object.fromEntries(["verified", "mismatch", "missing", "unverified"].map(s => [s, list.filter(x => x.status === s).length]));

/**
 * resolve: the public resolveProject of the TypeScript entry.
 * input: { files, entry?, compiler: { module, moduleResolution, target?, lib?, strict?, verbatimModuleSyntax?, allowImportingTsExtensions? } }
 */
export function compareNativeImports(resolve, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw TypeError("Expected { files, entry?, compiler: { module, moduleResolution } }");
  const issues = [];
  for (const name of Object.keys(input).sort()) if (!INPUT_KEYS.includes(name))
    issues.push(refusal("unsupported-native-input", `${name} is not an input of compareNativeImports. Supported: ${INPUT_KEYS.join(", ")}.`, { option: name }));
  if (input.entry !== undefined && typeof input.entry !== "string") issues.push(refusal("invalid-native-input", "entry must be a path string.", { option: "entry" }));
  const declarationMode=input.resolution===DECLARATION_RESOLUTION;
  if(input.resolution!==undefined&&!declarationMode) issues.push(refusal("unsupported-native-input",`resolution must be ${DECLARATION_RESOLUTION} when supplied.`,{option:"resolution"}));
  const accepted = checkFiles(input.files, issues,declarationMode);
  const compiler = checkCompiler(input.compiler, issues);
  if (issues.length || !compiler) {
    return { status: "refused", issues, compiler: null, files: [], diagnostics: [], edges: [], bindings: [], nativeOnly: [],
      virtualOnly: [], omissions: [], counts: null, virtual: null };
  }
  const kinds = new Map(accepted.map(f => [f, kindOf(f,declarationMode)]));
  const tsFiles = accepted.filter(f => kinds.get(f) === "ts");
  // The virtual side is the project resolver; relative policy is independent,
  // while explicit bare declaration target selection uses a second fixed
  // compiler program over these supplied bytes. Only explicit mode forwards metadata.
  const virtualInput = { files: Object.fromEntries(accepted.filter(f => declarationMode || kinds.get(f) !== "package").map(f => [f, input.files[f]])),...(declarationMode?{resolution:DECLARATION_RESOLUTION}:{}) };
  if (input.entry !== undefined) virtualInput.entry = input.entry;
  const virtual = resolve(virtualInput);

  const { program, checker } = projectCompiler(accepted, kinds, input.files, tsFiles, compiler);

  // Native diagnostics, kept apart from the virtual graph.
  const diagnostics = projectDiagnostics(program, tsFiles);
  const within = (file, start, end) => diagnostics.filter(d => d.file === file && d.start >= start && d.end <= end).map(d => d.code);
  const span = n => {
    const name = n.getSourceFile().fileName, file = key(name);
    return { file, start: n.getStart(), end: n.end, ...(file === null && name.startsWith(LIB) ? { library: name.slice(LIB.length) } : {}) };
  };

  const moduleOf = file => virtual.modules.find(m => m.file === file);
  const spanOf = (file, path) => moduleOf(file)?.spans?.[path] ?? null;
  const edges = [], bindings = [], nativeOnly = [], matchedLinks = new Set();

  // The checker's target of one module specifier: the source file it binds
  // to, an ambient module declaration, or nothing.
  const nativeEdge = (sf, specifier) => {
    const symbol = checker.getSymbolAtLocation(specifier);
    const fileDecl = symbol?.declarations?.find(ts.isSourceFile);
    const ambient = fileDecl ? null : symbol?.declarations?.find(ts.isModuleDeclaration);
    const mode = formatName(ts.getModeForUsageLocation(sf, specifier, compiler.options));
    const codes = within(key(sf.fileName), specifier.getStart(), specifier.end);
    if (fileDecl && key(fileDecl.fileName) !== null)
      return { symbol, native: { status: "resolved", file: key(fileDecl.fileName), format: formatName(fileDecl.impliedNodeFormat), mode, diagnostics: codes } };
    if (ambient) return { symbol, native: { status: "ambient", declaration: span(ambient), mode, diagnostics: codes } };
    return { symbol: null, native: { status: "missing", mode, diagnostics: codes } };
  };

  const edgeStatus = (native, v) => {
    if (v.status === "opaque") return ["unverified", "virtual-unsupported"];
    if (v.status === "absent") return ["unverified", "virtual-absent"];
    if (v.status === "unverified") return ["unverified", "virtual-resolution-unverified"];
    if(declarationMode&&v.resolutionMode&&native.mode&&v.resolutionMode!==native.mode) return ["mismatch","different-resolution-mode"];
    if (native.status === "ambient") {
      if(declarationMode&&v.status==="resolved"&&v.ambientModule) {
        const a=v.ambientModule,d=native.declaration;
        return a.file===d.file&&a.start===d.start&&a.end===d.end&&v.to===d.file?["verified",null]:["mismatch","different-target"];
      }
      return v.status === "resolved" ? ["mismatch", "different-target"] : ["unverified", "native-ambient"];
    }
    if (native.status === "resolved") {
      if (v.status === "resolved") return v.to === native.file ? ["verified", null] : ["mismatch", "different-target"];
      if (v.status === "external") return ["unverified", "virtual-external"];
      return ["mismatch", "virtual-edge-unresolved"];
    }
    return v.status === "resolved" ? ["mismatch", "native-module-missing"] : ["missing", "native-module-missing"];
  };

  // The checker's answer for one imported or re-exported name. Diagnostics
  // are those inside the whole item (`a as b`: TS2305 is reported on `a`).
  const nativeBinding = (nameNode, rangeNode, imported, edge) => {
    const base = { diagnostics: within(key(rangeNode.getSourceFile().fileName), rangeNode.getStart(), rangeNode.end) };
    if (edge.native.status === "missing") return { state: "module-missing", declarations: [], ...base };
    const alias = checker.getSymbolAtLocation(nameNode);
    const target = alias && alias.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(alias) : null;
    const moduleFile = target?.declarations?.find(ts.isSourceFile);
    if (moduleFile) return { state: "resolved", module: key(moduleFile.fileName), declarations: [], ...base };
    const declarations = (target?.declarations ?? []).map(span);
    if (declarations.length) return { state: "resolved", declarations, ...base };
    if (imported !== null && edge.symbol && !checker.tryGetMemberInModuleExports(imported, edge.symbol))
      return { state: "export-missing", declarations: [], ...base };
    return { state: "alias-unresolved", declarations: [], ...base };
  };

  // What resolveProject said about one item, from its documented link and
  // issue contract (D100-D105). Nothing is inferred beyond those fields.
  const edgeState = vEdge => vEdge.status === "absent" ? { state: "absent" } : vEdge.status === "opaque" ? { state: "unsupported" }
    : vEdge.status === "missing" || vEdge.status === "outside" ? { state: "edge-unresolved" }
    : vEdge.status === "external" ? { state: "edge-external" } : vEdge.status === "unverified" ? {state:"edge-unverified"} : null;
  // `export * as ns from "./m.js"` (D103): the module exports ns at the
  // statement and its `* as ns` clause is recorded at /namespace; ns names
  // the resolved module. It binds no link, so it is read from the module's
  // export list and its edge, never guessed.
  const virtualNamespaceExport = (from, vEdge, name, startOfClause) => {
    const early = edgeState(vEdge);
    if (early) return early;
    if (spanOf(from, `${vEdge.path}/namespace`)?.start !== startOfClause) return { state: "absent" };
    if (!moduleOf(from).exports.some(e => e.name === name && e.path === vEdge.path)) return { state: "absent" };
    if (!moduleOf(vEdge.to)?.ir) return { state: "target-unreadable" };
    return { state: "namespace-export", module: vEdge.to };
  };
  const virtualBinding = (from, vEdge, itemPath, startOfName, namespace) => {
    const early = edgeState(vEdge);
    if (early) return early;
    if (!namespace && spanOf(from, itemPath)?.start !== startOfName) return { state: "absent" };
    const link = virtual.links.find(l => l.from === from && (namespace ? l.binding === "namespace" && l.at === vEdge.path : l.binding !== "namespace" && l.at === itemPath));
    if (link) {
      matchedLinks.add(link);
      if (link.binding === "namespace") return { state: "linked", link, module: link.to };
      if (link.namespaceModule) return { state: "linked", link, module: link.namespaceModule };
      if(link.ambientMember)return {state:"linked",link,ambientMember:link.ambientMember,ambientModule:link.ambientModule};
      const file = link.origin ? link.origin.file : link.to, path = link.origin ? link.origin.declaration : link.declaration;
      const at = path ? spanOf(file, path) : null;
      return { state: "linked", link, declaration: at ? { file, path, start: at.start, end: at.end } : null };
    }
    const issue = virtual.issues.find(i => i.file === from && i.path === itemPath && /^import-(not-exported|unverified|type-as-value)$/.test(i.code));
    if (issue?.code === "import-not-exported") return { state: "not-exported", issue: issue.code };
    if (issue?.code === "import-type-as-value") return { state: "type-as-value", issue: issue.code };
    // import-unverified: reason is set for cycle and unresolved hops, opaque
    // lists opaque export text; the remaining case is several possible declarations.
    if (issue) return { state: issue.reason ?? (issue.opaque ? "opaque" : "ambiguous"), issue: issue.code };
    if (!moduleOf(vEdge.to)?.ir) return { state: "target-unreadable" };
    return { state: "absent" };
  };

  // [status, reason, relation, matched]. matched is the one native
  // declaration the relation is about; the other native declarations of the
  // symbol (overload signatures, merged declarations) stay listed in
  // native.declarations and are not claimed to equal the virtual one.
  const bindingStatus = (n, v) => {
    const nativeReason = "native-" + n.state;
    if (v.state === "linked" || v.state === "namespace-export") {
      if (n.state !== "resolved") return ["mismatch", nativeReason, null];
      if (v.module !== undefined) return n.module === v.module ? ["verified", null, "module"] : ["mismatch", "different-module", null];
      if (n.module !== undefined) return ["mismatch", "different-declaration", null];
      if(v.ambientMember) {
        const a=v.ambientMember,d=n.declarations.length===1?n.declarations[0]:null;
        return d&&d.file===a.file&&d.start===a.start&&d.end===a.end?["verified",null,"exact",d]:["mismatch","different-declaration",null];
      }
      if (!v.declaration) return ["unverified", "virtual-no-span", null];
      const d = v.declaration;
      const exact = n.declarations.find(x => x.file === d.file && x.start === d.start && x.end === d.end);
      if (exact) return ["verified", null, "exact", exact];
      // Source containment: the virtual declaration (such as a whole
      // `export const` statement) encloses exactly one compiler declaration.
      const inside = n.declarations.filter(x => x.file === d.file && d.start <= x.start && x.end <= d.end);
      if (inside.length === 1) return ["verified", null, "contains", inside[0]];
      if (inside.length > 1) return ["unverified", "ambiguous-containment", null];
      return ["mismatch", "different-declaration", null];
    }
    if (v.state === "not-exported") return n.state === "resolved" ? ["mismatch", "virtual-not-exported", null] : ["missing", nativeReason, null];
    if (v.state === "edge-unresolved") return n.state === "resolved" ? ["mismatch", "virtual-edge-unresolved", null] : ["missing", nativeReason, null];
    if (v.state === "edge-external") return n.state === "resolved" ? ["unverified", "virtual-external", null] : ["missing", nativeReason, null];
    const reason = { unresolved: "virtual-unresolved-hop" }[v.state] ?? "virtual-" + v.state;
    return ["unverified", reason, null];
  };

  for (const from of tsFiles) {
    const sf = program.getSourceFile(ROOT + from);
    for (const statement of sf.statements) {
      const importEquals = ts.isImportEqualsDeclaration(statement) && ts.isExternalModuleReference(statement.moduleReference) ? statement.moduleReference.expression : null;
      const specifier = importEquals ?? ((ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) ? statement.moduleSpecifier : null);
      if (!specifier || !ts.isStringLiteral(specifier)) continue;
      const start = statement.getStart();
      // A virtual edge belongs to the statement whose source range holds its
      // recorded span (a namespace import records `* as ns`, not the whole statement).
      const inside = s => s && s.start >= start && s.end <= statement.end;
      const vFound = virtual.edges.find(e => e.from === from && inside(spanOf(from, e.path)));
      const vEdge = vFound ? { status: vFound.status, to: vFound.to ?? null, path: vFound.path, ...(vFound.declarationOnly?{declarationOnly:true}:{}), ...(vFound.resolutionMode?{resolutionMode:vFound.resolutionMode}:{}), ...(vFound.reason?{reason:vFound.reason}:{}),...(vFound.packageRoot?{packageRoot:vFound.packageRoot}:{}),...(vFound.ambientModule?{ambientModule:vFound.ambientModule}:{}) } : { status: "absent", to: null, path: null };
      const edge = nativeEdge(sf, specifier);
      const typeOnly = ts.isImportDeclaration(statement) ? !!statement.importClause?.isTypeOnly : !!statement.isTypeOnly;
      const [status, reason] = edgeStatus(edge.native, vEdge);
      edges.push({ from, start, end: statement.end, specifier: specifier.text, kind: ts.SyntaxKind[statement.kind], typeOnly,
        native: edge.native, virtual: vEdge, status, reason });

      const items = [];
      if (ts.isImportDeclaration(statement) && statement.importClause) {
        const clause = statement.importClause;
        if (clause.name) items.push({ node: clause.name, imported: "default", index: 0, binding: "default" });
        const named = clause.namedBindings;
        if (named && ts.isNamespaceImport(named)) items.push({ node: named.name, imported: null, namespace: true, binding: "namespace" });
        // Offset only the genuinely modeled mixed clause; unsupported
        // mixed syntax retains its old native-only measurement.
        const mixed=clause.name&&named&&ts.isNamedImports(named)&&named.elements.length===1&&
          vEdge.path&&spanOf(from,vEdge.path+"/items/0")?.start===clause.name.getStart()&&
          spanOf(from,vEdge.path+"/items/1")?.start===named.elements[0].getStart();
        if (named && ts.isNamedImports(named)) named.elements.forEach((e, k) => items.push({ node: e.name, imported: (e.propertyName ?? e.name).text, index: k+(mixed?1:0), at: e, binding: "import", typeOnly: e.isTypeOnly }));
      } else if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        statement.exportClause.elements.forEach((e, k) => items.push({ node: e.name, imported: (e.propertyName ?? e.name).text, index: k, at: e, binding: "reexport", typeOnly: e.isTypeOnly }));
      } else if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamespaceExport(statement.exportClause)) {
        // `export * as ns from`: one exported name for the whole module (D103); its range is `* as ns`.
        items.push({ node: statement.exportClause.name, at: statement.exportClause, imported: null, binding: "namespace-reexport" });
      } else if (importEquals) items.push({ node: statement.name, imported: null, namespace: true, binding: "import-equals" });

      for (const item of items) {
        const n = nativeBinding(item.node, item.at ?? item.node, item.imported, edge);
        // The item span is the whole specifier (`a as b`) for named items, as in resolveProject.
        const itemStart = (item.at ?? item.node).getStart();
        const itemPath = vEdge.path && item.index !== undefined ? `${vEdge.path}/items/${item.index}` : null;
        const v = item.binding === "import-equals" ? { state: vEdge.status === "absent" ? "absent" : "unsupported" }
          : item.binding === "namespace-reexport" ? virtualNamespaceExport(from, vEdge, item.node.text, itemStart)
          : virtualBinding(from, vEdge, itemPath, itemStart, !!item.namespace);
        const [bStatus, bReason, relation, matched] = reason==="different-resolution-mode" ? ["unverified",reason,null] : bindingStatus(n, v);
        const entry = { from, name: item.node.text, imported: item.imported, binding: item.binding,
          typeOnly: typeOnly || !!item.typeOnly, at: { start: itemStart, end: (item.at ?? item.node).end },
          native: { state: n.state, declarations: n.declarations, ...(n.module !== undefined ? { module: n.module } : {}), diagnostics: n.diagnostics },
          virtual: { state: v.state, ...(v.link ? { to: v.link.to, ...(v.link.origin ? { origin: v.link.origin } : {}) } : {}),
            ...(v.declaration !== undefined ? { declaration: v.declaration } : {}), ...(v.module !== undefined ? { module: v.module } : {}),
            ...(v.issue ? { issue: v.issue } : {}), ...(v.ambientMember?{ambientMember:v.ambientMember,ambientModule:v.ambientModule}:{}), ...(v.link?.declarationOnly || vEdge.declarationOnly ? {declarationOnly:true}: {}) },
          status: bStatus, reason: bReason, ...(relation ? { relation } : {}), ...(matched ? { matched } : {}) };
        // Names the virtual resolver did not model at all are listed separately.
        (v.state === "absent" || v.state === "unsupported" ? nativeOnly : bindings).push(entry);
      }
    }
  }

  const virtualOnly = virtual.links.filter(l => !matchedLinks.has(l) && kinds.get(l.from) === "ts")
    .map(l => ({ from: l.from, at: l.at, name: l.name, to: l.to, binding: l.binding }));
  const omissions = edges.filter(e => e.native.status === "missing")
    .map(e => ({ from: e.from, specifier: e.specifier, start: e.start, end: e.end, diagnostics: e.native.diagnostics }));
  const files = accepted.map(file => {
    const sf = kinds.get(file) === "ts" ? program.getSourceFile(ROOT + file) : null;
    return { file, kind: kinds.get(file), ...(sf ? { format: formatName(sf.impliedNodeFormat) } : {}) };
  });
  return {
    status: "measured", issues: [],
    compiler: { typescript: ts.version, ...compiler.settings, fixed: { noEmit: true, skipLibCheck: true, types: [], allowJs: false } },
    files, diagnostics, edges, bindings, nativeOnly, virtualOnly, omissions,
    counts: { edges: countBy(edges), bindings: countBy(bindings), nativeOnly: nativeOnly.length, virtualOnly: virtualOnly.length,
      omissions: omissions.length, diagnostics: diagnostics.length },
    virtual,
  };
}

// LIRA-270, internal precursor only. No public reader, writer or JSON mode
// consumes this evidence. A context digest identifies input, not attestation.
const contextDomain = "lira-native-project-context", contextVersion = "1";
const contextFieldLimit = 16 * 1024 * 1024, contextTotalLimit = 64 * 1024 * 1024, contextFileLimit = 4096;
function contextError(message) { throw Error(message); }
// An own-descriptor snapshot; never invoke an ordinary accessor. Proxies
// can trap descriptor/prototype operations, so no claim of side-effect-free
// inspection or universal proxy detection is made. Exceptions refuse.
function dataRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) contextError("Expected plain data record");
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) contextError("Expected plain data record");
  const descriptors = Object.getOwnPropertyDescriptors(value), result = Object.create(null);
  for (const name of Reflect.ownKeys(descriptors)) {
    const d = descriptors[name];
    if (typeof name !== "string" || !d.enumerable || !Object.hasOwn(d, "value")) contextError("Expected own enumerable string data fields");
    result[name] = d.value;
  }
  return result;
}
function dataLibList(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) contextError("Expected plain library array");
  const descriptors = Object.getOwnPropertyDescriptors(value), length = descriptors.length?.value;
  if (!Number.isSafeInteger(length) || length < 1 || length > contextFileLimit || Reflect.ownKeys(descriptors).length !== length + 1) contextError("Invalid library array");
  const list = [];
  for (let i=0; i<length; i++) {
    const d = descriptors[String(i)];
    if (!d?.enumerable || !Object.hasOwn(d, "value") || typeof d.value !== "string") contextError("Expected own library data items");
    list.push(d.value);
  }
  return Object.freeze(list);
}
function freezeData(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const v of Object.values(value)) freezeData(v);
    Object.freeze(value);
  }
  return value;
}
function immutableContext(input) {
  // All caller reads finish before the first await. Both hash and compiler
  // consume the same copied, frozen primitive text/configuration snapshot.
  const request = dataRecord(input);
  for (const name of Object.keys(request)) if (!["files","entry","unitPath","compiler"].includes(name)) contextError("Unsupported private context field");
  if (typeof request.entry !== "string" || typeof request.unitPath !== "string") contextError("Explicit entry and unitPath required");
  const files = dataRecord(request.files), rawCompiler = dataRecord(request.compiler);
  if (Object.keys(files).length > contextFileLimit) contextError("Too many context files");
  for (const text of Object.values(files)) if (typeof text !== "string") contextError("Expected context source text");
  for (const [name,value] of Object.entries(rawCompiler)) {
    if (name === "lib") rawCompiler.lib = dataLibList(value);
    else if (typeof value !== "string" && typeof value !== "boolean") contextError("Expected scalar compiler field");
  }
  const libs = Object.freeze(librarySources());
  const issues = [], accepted = checkFiles(files, issues), compiler = checkCompiler(rawCompiler, issues, libs);
  if (issues.length || !compiler) contextError("Invalid supplied project admission: " + issues.map(i => i.code).join(", "));
  const kinds = new Map(accepted.map(f => [f, kindOf(f)])), tsFiles = accepted.filter(f => kinds.get(f) === "ts");
  for (const file of [request.entry,request.unitPath]) {
    if (!tsFiles.includes(file) || /\.d\.m?ts$/.test(file)) contextError("Entry and unit must be admitted non-declaration TypeScript roots");
  }
  if (ts.version !== "5.9.3") contextError("Unexpected compiler version");
  return { files: Object.freeze(files), entry: request.entry, unitPath: request.unitPath,
    accepted: Object.freeze(accepted), kinds, tsFiles: Object.freeze(tsFiles), compiler: freezeData(compiler), libs };
}
// Count before allocating UTF-8 bytes for either context frames or a
// bounded canonical candidate. Strings must be losslessly representable.
function contextUtf8Length(field) {
  if(typeof field!=="string"||!field.isWellFormed())contextError("Context requires well-formed Unicode");
  if(field.length>contextFieldLimit)contextError("Context field too large");
  let n=0;
  for(let i=0;i<field.length;i++){
    const c=field.charCodeAt(i);
    if(c<=0x7f)n+=1;
    else if(c<=0x7ff)n+=2;
    else if(c>=0xd800&&c<=0xdbff){n+=4;i++;}
    else n+=3;
    if(n>contextFieldLimit)contextError("Context field too large");
  }
  return n;
}
function encodeContext(snapshot) {
  const { files, entry, unitPath, accepted, kinds, tsFiles, compiler, libs } = snapshot;
  const {settings:q}=compiler;
  // Fixed version-one length framing, exact UTF-8 of well-formed JS strings.
  // Selected lib option order stays as normalized by the actual compiler.
  const fields = [contextDomain,contextVersion,ts.version,"legacy",unitPath,"entry-present",entry,
    q.module,q.moduleResolution,q.target,String(q.strict),String(q.verbatimModuleSyntax),String(q.allowImportingTsExtensions),
    "noEmit=true","skipLibCheck=true","types=[]","allowJs=false","libReplacement=false",String(q.lib.length),...q.lib,
    String(tsFiles.length),...tsFiles,String(accepted.length),...accepted.flatMap(f=>[f,kinds.get(f),files[f]]),
    String(Object.keys(libs).length),...Object.keys(libs).sort().flatMap(k=>[k,libs[k]])];
  // Count exact UTF-8 bytes before allocating any encoded field or
  // aggregate. A UTF-16 length guard alone would allow an oversized BMP
  // string to allocate up to three times the allowed bytes.
  const lengths = [];
  let size = 0;
  for (const field of fields) {
    const n=contextUtf8Length(field);
    if(n>contextTotalLimit-size-4)contextError("Context encoding too large");
    lengths.push(n);size+=4+n;
  }
  const encoder=new TextEncoder(),out=new Uint8Array(size),view=new DataView(out.buffer);let offset=0;
  for(const [i,field]of fields.entries()){
    const n=lengths[i];view.setUint32(offset,n);offset+=4;
    const {read,written}=encoder.encodeInto(field,out.subarray(offset,offset+n));
    if(read!==field.length||written!==n)contextError("Context encoding length changed");
    offset+=n;
  }
  if(offset!==size)contextError("Context framing length changed");
  return out;
}
const rowSpan = n => ({file:key(n.getSourceFile().fileName), start:n.getStart(), end:n.end});
function finiteRowEvidence(snapshot, program, checker) {
  // A deliberately finite two-source dependency/capture proof, not a
  // generalized project checker or closure analysis. Never inspect a name
  // alone as authority; check actual Selected declarations in this program.
  const {unitPath,entry,tsFiles,accepted,kinds,compiler} = snapshot;
  if (unitPath !== entry || tsFiles.length < 1 || tsFiles.length > 2 || accepted.length !== tsFiles.length ||
      tsFiles.some(f=>/\.d\.m?ts$/.test(f)) || !compiler.settings.strict) return null;
  const peerPath=tsFiles.find(f=>f!==unitPath), file=program.getSourceFile(ROOT+unitPath),
    peer=peerPath===undefined?null:program.getSourceFile(ROOT+peerPath);
  if(!file||file.statements.length!==2||peerPath!==undefined&&(!peer||peer.statements.length!==1)) return null;
  const [imp,owner]=file.statements,iface=peer?.statements[0];
  const ident=n=>!!n&&ts.isIdentifier(n), numberType=n=>!!n&&n.kind===ts.SyntaxKind.NumberKeyword,
    typeOf=n=>checker.getTypeAtLocation(n), number=n=>!!n&&typeOf(n).flags===ts.TypeFlags.Number;
  const selected=(n,d,flags)=> {
    if(!ident(n)||!d||!ident(d.name))return false;
    const s=checker.getSymbolAtLocation(n);
    return !!s&&s.declarations?.length===1&&s.declarations[0]===d&&checker.getSymbolAtLocation(d.name)===s&&
      checker.resolveName(n.text,n,flags,false)===s&&(flags!==ts.SymbolFlags.Value||s.valueDeclaration===d);
  };
  const onlyExport=n=>n.modifiers?.length===1&&n.modifiers[0].kind===ts.SyntaxKind.ExportKeyword;
  const required=(p,owner)=>!!p&&p.parent===owner&&ident(p.name)&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&!p.modifiers?.length&&selected(p.name,p,ts.SymbolFlags.Value);
  if(!ts.isImportDeclaration(imp)||!ts.isStringLiteral(imp.moduleSpecifier)||!imp.moduleSpecifier.text.startsWith("./")||
      imp.attributes||imp.modifiers?.length||!imp.importClause?.isTypeOnly||imp.importClause.name||
      !imp.importClause.namedBindings||!ts.isNamedImports(imp.importClause.namedBindings)||imp.importClause.namedBindings.elements.length!==1||
      imp.importClause.namedBindings.elements.hasTrailingComma||
      (peer&&(!ts.isInterfaceDeclaration(iface)||!onlyExport(iface)||iface.parent!==peer||iface.typeParameters?.length||
        iface.heritageClauses?.length||iface.members.length!==1||!selected(iface.name,iface,ts.SymbolFlags.Type)))||
      !ts.isFunctionDeclaration(owner)||owner.parent!==file||!onlyExport(owner)||!owner.name||!selected(owner.name,owner,ts.SymbolFlags.Value)||
      owner.asteriskToken||owner.typeParameters?.length||owner.parameters.length!==1||owner.parameters.hasTrailingComma||
      !numberType(owner.type)||!owner.body||owner.body.parent!==owner||owner.body.statements.length!==2) return null;
  const binding=imp.importClause.namedBindings.elements[0],member=iface?.members[0],outer=owner.parameters[0];
  if(!ident(binding.name)||binding.propertyName||binding.isTypeOnly||
      (peer&&(!ts.isPropertySignature(member)||member.parent!==iface||!ident(member.name)||member.questionToken||member.modifiers?.length||!member.type))||
      !required(outer,owner)||
      !outer.type||!ts.isTypeReferenceNode(outer.type)||outer.type.typeArguments||!ident(outer.type.typeName))return null;
  const alias=checker.getSymbolAtLocation(binding.name), moduleSymbol=checker.getSymbolAtLocation(imp.moduleSpecifier);
  const target=alias&&(alias.flags&ts.SymbolFlags.Alias)?checker.getAliasedSymbol(alias):null;
  const resolvedModule=!!peer&&moduleSymbol?.declarations?.length===1&&moduleSymbol.declarations[0]===peer;
  const importedInterface=!!iface&&target===checker.getSymbolAtLocation(iface.name)&&target?.declarations?.length===1&&target.declarations[0]===iface;
  const ownAlias=!!alias&&alias.declarations?.length===1&&alias.declarations[0]===binding&&checker.getSymbolAtLocation(outer.type.typeName)===alias&&checker.resolveName(outer.type.typeName.text,outer.type,ts.SymbolFlags.Type,false)===alias;
  if(!ownAlias)return null;
  const [helper,ret]=owner.body.statements;
  if(!ts.isFunctionDeclaration(helper)||helper.parent!==owner.body||!helper.name||!selected(helper.name,helper,ts.SymbolFlags.Value)||
      helper.modifiers?.length||helper.asteriskToken||helper.typeParameters?.length||helper.parameters.length!==1||
      helper.parameters.hasTrailingComma||!numberType(helper.type)||!helper.body||helper.body.parent!==helper||helper.body.statements.length!==1||
      !ts.isReturnStatement(ret)||ret.parent!==owner.body||!ret.expression||!ts.isCallExpression(ret.expression))return null;
  const param=helper.parameters[0], hr=helper.body.statements[0],call=ret.expression, sig=checker.getResolvedSignature(call);
  if(!required(param,helper)||!numberType(param.type)||!ts.isReturnStatement(hr)||hr.parent!==helper.body||!hr.expression||
      !ts.isBinaryExpression(hr.expression)||call.parent!==ret||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||
      call.arguments.length!==1||call.arguments.hasTrailingComma||!selected(call.expression,helper,ts.SymbolFlags.Value)||
      !ts.isNumericLiteral(call.arguments[0])||call.arguments[0].getText(file)!=="1"||sig?.declaration!==helper||
      sig.parameters.length!==1||sig.parameters[0].valueDeclaration!==param||sig.typeParameters?.length||
      checker.getTypeOfSymbolAtLocation(sig.parameters[0],call).flags!==ts.TypeFlags.Number||
      checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number) return null;
  const binary=hr.expression, access=binary.left;
  if(binary.parent!==hr||binary.operatorToken.kind!==ts.SyntaxKind.PlusToken||!ts.isPropertyAccessExpression(access)||
      access.parent!==binary||access.questionDotToken||ts.isOptionalChain(access)||!selected(access.expression,outer,ts.SymbolFlags.Value)||
      !ident(access.name)||member&&access.name.text!==member.name.text||!selected(binary.right,param,ts.SymbolFlags.Value)||
      !number(param.name)||!number(binary.right))return null;
  const ms=checker.getSymbolAtLocation(access.name);
  const selectedMember=!!member&&!!ms&&ms===checker.getSymbolAtLocation(member.name)&&ms.declarations?.length===1&&ms.declarations[0]===member;
  const observations={ import:rowSpan(imp), alias:rowSpan(binding.name), interface:iface?rowSpan(iface):null, member:member?rowSpan(member):null,
    owner:rowSpan(owner), outerFormal:rowSpan(outer), capturedReference:rowSpan(access.expression),
    helper:rowSpan(helper), helperFormal:rowSpan(param), memberAccess:rowSpan(access), call:rowSpan(call),
    selectedModule:resolvedModule?key(peer.fileName):null, importedInterface:!!importedInterface, selectedMember,
    memberType:checker.typeToString(typeOf(access)), binaryType:checker.typeToString(typeOf(binary)),
    helperSignature:checker.signatureToString(sig) };
  // No body/signature inference or semantic claim on diagnosed/recovered
  // inputs; the caller checks whole-program diagnostics before granting proof.
  const proven=!!resolvedModule&&!!importedInterface&&selectedMember&&numberType(member.type)&&
    typeOf(outer.name)===checker.getDeclaredTypeOfSymbol(target)&&number(access)&&number(binary)&&number(call);
  return { observations, proven };
}
function validExpectedDigest(expectedDigest){
  if(expectedDigest!==undefined&&(typeof expectedDigest!=="string"||!(/^[0-9a-f]{64}$/).test(expectedDigest)))contextError("Invalid expected context digest");
}
async function contextDigest(bytes){
  if(typeof globalThis.crypto?.subtle?.digest!=="function")contextError("WebCrypto SHA-256 unavailable");
  return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
}
async function proveRowSnapshot(snapshot,expectedDigest){
  const digest=await contextDigest(encodeContext(snapshot));
  if(expectedDigest!==undefined&&expectedDigest!==digest)return freezeData({status:"refused",reason:"context-mismatch",digest});
  const {program,checker}=projectCompiler(snapshot.accepted,snapshot.kinds,snapshot.files,snapshot.tsFiles,snapshot.compiler,snapshot.libs);
  const diagnostics=projectDiagnostics(program,snapshot.tsFiles), evidence=finiteRowEvidence(snapshot,program,checker);
  if(diagnostics.length||!evidence?.proven)return freezeData({status:"refused",reason:diagnostics.length?"diagnosed-context":"unproved-row-shape",digest,diagnostics,observations:evidence?.observations??null});
  return freezeData({status:"proved",digest,diagnostics,observations:evidence.observations});
}
// Internal module export for the bounded precursor test/host only. Not
// exported by any public package entry, and never an IR or checked token.
export async function proveInternalRowDependency(input,expectedDigest){
  try{
    validExpectedDigest(expectedDigest);
    return await proveRowSnapshot(immutableContext(input),expectedDigest);
  }catch{
    // Do not inspect a thrown hostile object or invoke its message/prototype traps.
    return freezeData({status:"refused",reason:"invalid-context"});
  }
}

// LIRA-271: the exact canonical unit substitution only. The existing
// standalone checked writer is the sole source of candidate bytes and maps;
// it is not promoted to a project-aware reader. No metadata or report replay.
export async function proveInternalRowCandidate(input,expectedDigest,suppliedCandidate){
  try{
    validExpectedDigest(expectedDigest);
    if(suppliedCandidate!==undefined)contextUtf8Length(suppliedCandidate);
    const snapshot=Object.freeze(immutableContext(input)); // no caller reads after this
    const original=await proveRowSnapshot(snapshot,expectedDigest);
    if(original.status!=="proved")return original;
    const source=snapshot.files[snapshot.unitPath];
    // Internal services only; no extra registration of a public lifecycle,
    // target, profile or writer, no new module loader on the ordinary path.
    const [analysis,{createDispatcher},{typescriptLanguage},{triviaAstShape},{equalData},{compileUnit,fingerprint}]=await Promise.all([
      import("./index.mjs"),import("../../api/conversion.mts"),import("../../api/languages.mts"),import("./ts-trivia-preserve.mjs"),import("./equal.mjs"),import("./compiler.mjs")]);
    const refused=reason=>freezeData({status:"refused",reason,originalDigest:original.digest});
    const {roundTrip,serializeIR,importJSON,emit,operations}=analysis;
    const strict={sourceTrivia:"preserve"},trip=roundTrip(source,undefined,strict);
    if(!trip.ok||!trip.before.ir||!trip.after.ir||
        !equalData(trip.before.ir,trip.after.ir)||!equalData(trip.before.links,trip.after.links)||
        !equalData(operations(trip.before.ir),operations(trip.after.ir))||
        !equalData(fingerprint(trip.before.diagnostics),fingerprint(trip.after.diagnostics))||
        !equalData(triviaAstShape(compileUnit(source).file),triviaAstShape(compileUnit(trip.code).file)))return refused("canonical-unit-refused");
    const code=trip.code,byteLength=contextUtf8Length(code);
    if(suppliedCandidate!==undefined&&suppliedCandidate!==code)return refused("candidate-mismatch");
    const doc=serializeIR(trip.before.ir),replay=doc.code&&importJSON(doc.code);
    if(!replay?.ir||!equalData(replay.ir,trip.before.ir)||serializeIR(trip.after.ir).code!==doc.code||
        emit(replay.ir,"ts").code!==code||roundTrip(code,undefined,strict).code!==code)return refused("canonical-unit-refused");
    const dispatcher=createDispatcher([typescriptLanguage(analysis)],{jsonReader:"ts"});
    const backed=dispatcher.generate(dispatcher.parse({from:"ts",source,...strict}),{target:"ts",sourceMap:true});
    const free=dispatcher.generate(dispatcher.validate(trip.before.ir),{target:"ts",sourceMap:true});
    const mapped=backed.files?.[0],generated=free.files?.[0];
    if(!backed.ok||!free.ok||backed.files.length!==1||free.files.length!==1||
        mapped?.target!=="ts"||generated?.target!=="ts"||mapped.code!==code||generated.code!==code||
        !equalData(backed.ir,trip.before.ir)||!equalData(free.ir,trip.before.ir)||
        !equalData(backed.links,trip.before.links)||!equalData(free.links,trip.before.links)||
        !Array.isArray(mapped.map)||!Array.isArray(generated.map)||mapped.map.length!==Object.keys(trip.before.spans).length||
        mapped.map.length!==Object.keys(trip.after.spans).length||mapped.map.length!==generated.map.length)return refused("canonical-map-refused");
    const paths=new Map();
    for(const [i,m]of mapped.map.entries()){
      const {source:origin,...range}=m,originalSpan=trip.before.spans[m.path],generatedSpan=trip.after.spans[m.path];
      if(paths.has(m.path)||!originalSpan||!generatedSpan||!equalData(origin,{path:m.path,...originalSpan})||
        !equalData(range,{path:m.path,...generatedSpan})||!equalData(range,generated.map[i]))return refused("canonical-map-refused");
      paths.set(m.path,m);
    }
    // Derive only the selected unit text; all accepted paths, kinds, options,
    // entry, roots and actual library bytes are the very same snapshot.
    const files=Object.assign(Object.create(null),snapshot.files);
    files[snapshot.unitPath]=code;
    const derived=Object.freeze({...snapshot,files:Object.freeze(files)});
    const candidate=await proveRowSnapshot(derived);
    if(candidate.status!=="proved")return refused("candidate-context-refused");
    const o=original.observations,c=candidate.observations;
    // Both programs independently proved actual selected identities. Compare
    // role facts, not symbol objects or absolute source offsets across them.
    for(const k of ["selectedModule","importedInterface","selectedMember","memberType","binaryType","helperSignature","interface","member"]){
      if(!equalData(o[k],c[k]))return refused("candidate-evidence-mismatch");
    }
    for(const [role,path]of Object.entries({import:"/body/0",alias:"/body/0/items/0",owner:"/body/1",outerFormal:"/body/1/params/0",
      helper:"/body/1/body/0",helperFormal:"/body/1/body/0/params/0",memberAccess:"/body/1/body/0/body/0/value/left",call:"/body/1/body/1/value"})){
      const m=paths.get(path);
      if(!m||!equalData(o[role],{file:snapshot.unitPath,start:m.source.start,end:m.source.end})||
         !equalData(c[role],{file:snapshot.unitPath,start:m.start,end:m.end}))return refused("candidate-evidence-mismatch");
    }
    // The compiler capture is an observed subrange of member access; no
    // extra scalar capture map path exists or is invented.
    const captureInside=(x)=>x.capturedReference.file===snapshot.unitPath&&x.capturedReference.start===x.memberAccess.start&&x.capturedReference.end<=x.memberAccess.end;
    if(!captureInside(o)||!captureInside(c)||source.slice(o.capturedReference.start,o.capturedReference.end)!==code.slice(c.capturedReference.start,c.capturedReference.end))return refused("candidate-evidence-mismatch");
    // Encoding allocation only after the byte count and full derived context
    // preflight succeeded, using the same lossless UTF-8 discipline.
    const bytes=new Uint8Array(byteLength),written=new TextEncoder().encodeInto(code,bytes);
    if(written.read!==code.length||written.written!==byteLength)return refused("candidate-evidence-mismatch");
    const textDigest=await contextDigest(bytes);
    return freezeData({status:"proved",original,candidate:{...candidate,source:code,textDigest},
      sourceBackedMap:mapped.map,sourceFreeMap:generated.map,
      standalone:{links:trip.before.links.length,operations:operations(trip.before.ir).length,diagnosticFingerprint:fingerprint(trip.before.diagnostics)}});
  }catch{return freezeData({status:"refused",reason:"invalid-context"});}
}

// LIRA-272: strict private replay metadata is only an identity assertion,
// not a saved proof, public exchange document or source-backed provenance.
const rowReplayVersion = "row-candidate-replay-v1";
function rowReplayMetadata(metadata){
  const copy=dataRecord(metadata),fields=["version","originalDigest","candidateDigest","candidateTextDigest"];
  if(Object.keys(copy).length!==fields.length||!fields.every(f=>Object.hasOwn(copy,f))||copy.version!==rowReplayVersion)
    contextError("Invalid replay metadata shape");
  for(const name of fields.slice(1))if(typeof copy[name]!=="string"||!(/^[0-9a-f]{64}$/).test(copy[name]))
    contextError("Invalid replay metadata digest");
  return Object.freeze(copy);
}
export async function replayInternalRowCandidate(input,metadata){
  try{
    if(arguments.length!==2)contextError("Expected input and replay metadata");
    const copied=rowReplayMetadata(metadata);
    // The existing private candidate operation synchronously snapshots the
    // original input before its first await. Starting it here means neither
    // caller object is read again after asynchronous processing begins.
    const pending=proveInternalRowCandidate(input,copied.originalDigest);
    const proof=await pending;
    if(proof.status!=="proved")return freezeData({status:"refused",reason:proof.reason});
    if(proof.original.digest!==copied.originalDigest||proof.candidate.digest!==copied.candidateDigest||
       proof.candidate.textDigest!==copied.candidateTextDigest)return freezeData({status:"refused",reason:"candidate-mismatch"});
    // Project generated-only ranges from the checked substitution proof.
    // No original observations, map, source-backed report or checked token
    // crosses this private replay boundary.
    const map=proof.sourceFreeMap;
    if(!Array.isArray(map)||map.some(m=>Object.hasOwn(m,"source")))return freezeData({status:"refused",reason:"canonical-map-refused"});
    return freezeData({status:"proved",version:rowReplayVersion,originalDigest:proof.original.digest,
      candidateDigest:proof.candidate.digest,candidateTextDigest:proof.candidate.textDigest,
      code:proof.candidate.source,sourceFreeMap:map});
  }catch{return freezeData({status:"refused",reason:"invalid-metadata"});}
}
