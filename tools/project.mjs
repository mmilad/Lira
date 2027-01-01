// Project input (LIRA-28). Resolves imports between the files of an explicit
// file map. Nothing is read from disk or the network: a path outside the map
// is reported, never looked up. Each file is parsed on its own by the
// caller's single-file parsers, so the isolated compiler host is unchanged.

import { isNativeDefaultFunctionShape, isNativeDefaultClassShape } from "./bidirectional/native-projections.mjs";
import { isPackagePath as packageFile, suppliedPathProblem, directoryPrefixes, foldedFileGroups, packageObject, supportedPackageType } from "./bidirectional/project-map-admission.mjs";

const EXTENSIONS = { ".lira": "lira", ".ts": "ts", ".mts": "ts", ".py": "py" };
export const DECLARATION_RESOLUTION = "NodeNext-declarations";
const languageOf = (file,declarationMode=false) => declarationMode && file.endsWith(".cts") ? "ts" : Object.entries(EXTENSIONS).find(([ext]) => file.endsWith(ext))?.[1];
const declarationFile = file => /\.d\.(?:ts|mts|cts)$/.test(file??"");

function problem(file, code, message, extra = {}) {
  return { origin: "api", code, severity: "error", blocking: extra.blocking ?? true, message, file,
    ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== "blocking")) };
}

// POSIX-normalize a project-relative path; null if it leaves the project.
function normalize(path) {
  const parts = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { if (!parts.length) return null; parts.pop(); } else parts.push(part);
  }
  return parts.join("/");
}

const dirname = file => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";

// LIRA-133: explicitly bounded relative NodeNext source/declaration search.
// This is an independent virtual-map policy, NOT the native compiler's
// result. compareNativeImports measures the latter separately. Preserve the
// legacy no-option resolver: it has no package metadata or module format.
// No disk, network, package discovery or actual runtime file is consulted.
function prepareDeclarationResolution(files,names,issues) {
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
  const modeOf=file=>{
    if(file.endsWith(".mts")) return "esm";
    if(file.endsWith(".cts")) return "cjs";
    for(let dir=dirname(file);;dir=dirname(dir)){
      if(packages.has(dir)) return packages.get(dir).type==="module"?"esm":"cjs";
      if(!dir) return "cjs";
    }
  };
  return {packages,modeOf};
}
function resolveDeclarationSource(modules,setup,from,source) {
  const mode=setup.modeOf(from), withMode=r=>({...r,resolutionMode:mode});
  if(!source.startsWith("./")&&!source.startsWith("../")&&source!=="."&&source!=="..") return withMode({status:"external"});
  if(source.includes("//")||source!==source.normalize("NFC")||/[\u0000-\u001f\u007f\\:*?"<>|#]/.test(source)||/%[0-9a-f]{2}/i.test(source)) return withMode({status:"unverified",reason:"outside-resolution-subset",tried:[]});
  const base=normalize((dirname(from)?dirname(from)+"/":"")+source);
  if(base===null) return withMode({status:"outside"});
  const find=candidates=>{
    const to=candidates.find(c=>modules.get(c)?.language==="ts");
    if(!to) return null;
    const target=modules.get(to);
    // Declaration scripts are not implicit external modules (even .d.mts
    // and .d.cts), and an unreadable declaration file proves no module.
    if(target.declaration&&!target.unit.ir) return withMode({status:"unverified",reason:"declaration-unreadable",tried:candidates,declarationOnly:true});
    if(target.declaration&&target.unit.ir.module.sourceKind!=="module") return withMode({status:"missing",reason:"declaration-not-module",tried:candidates,declarationOnly:true});
    return withMode({status:"resolved",to});
  };
  const directoryLookup=(prior=[])=>{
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
    if(mode==="cjs"&&[".ts",".d.ts"].some(ext=>modules.has(base+ext))) return withMode({status:"unverified",reason:"outside-resolution-subset",tried:candidates});
    return withMode({status:"missing",tried:candidates});
  }
  const suffix=/\.(?:js|mjs|cjs)$/.exec(base)?.[0];
  if(suffix){
    const ext=suffix===".mjs"?"mts":suffix===".cjs"?"cts":"ts",stem=base.slice(0,-suffix.length),candidates=[`${stem}.${ext}`,`${stem}.d.${ext}`];
    // The pinned TS resolver prefers source .ts/.mts/.cts to declarations
    // of the same stem; the physical .js.ts or .mjs.ts is not that mapping.
    const result=find(candidates);
    if(result)return result;
    if(mode==="cjs"&&[".ts",".d.ts"].some(ext=>modules.has(base+ext))) return withMode({status:"unverified",reason:"outside-resolution-subset",tried:candidates});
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


// LIRA-102: what a declaration means. Interfaces and type aliases are types,
// functions and variables are values, a class is both. A namespace import
// or a re-exported value import gets its meaning from another module ("any");
// a type-only import item is a type.
const meaningOf = n => n.kind === "class" ? "both" : n.kind === "interface" || n.kind === "type" || (n.op === "ts.type_alias" || n.op === "ts.interface") ? "type" : "value";
const itemMeaning = (n, item) => n.typeOnly === true || item?.typeOnly === true ? "type" : "any";
// A type use accepts every meaning (a value through typeof); a value use
// needs a value.
const serves = (meaning, lane) => meaning === "any" || meaning === "both" || meaning === lane;
const collide = (a, b) => a === "any" || b === "any" || a === "both" || b === "both" || a === b;

// Each export entry: name, local, path (the declaration, or the import or
// re-export item that forwards it), at (the export item), meaning, and for
// LIRA-103 `forward` ({ source, imported }: follow that module's export) and
// `exportLane: "type"` (export type, a type item, or a type-only import:
// TypeScript erases the name at run time, so only type uses can reach it).
const typeLane = flag => flag ? { exportLane: "type" } : {};
// Ambient external declaration files implicitly export named declarations
// only in the absence of an explicit export declaration/assignment. Export
// modifiers do not disable that binder rule. Imports are never implicitly
// re-exported. Unsupported ambient text is an uncertain provider, not proof.
function implicitDeclarationExports(ir) {
  return ir.module.sourceKind==="module"&&!ir.body.some(n=>n.op==="export"||(n.op==="opaque"&&/^(ExportDeclaration|ExportAssignment|NamespaceExportDeclaration)$/.test(n.syntax)));
}
function exportsOf(ir, includeDeclarationSignatures=false, implicit=false) {
  const declaredShape=n=>n.op==="define"||n.op==="ts.type_alias"||n.op==="ts.interface"||n.op==="ts.namespace"||(includeDeclarationSignatures&&n.op==="ts.signature");
  const declared = new Map();
  const add = (name, entry) => declared.set(name, [...(declared.get(name) ?? []), entry]);
  ir.body.forEach((n, i) => {
    if (declaredShape(n) && n.name) add(n.name, { path: "/body/" + i, meaning: meaningOf(n) });
    if(n.op==="ts.variable_group") n.declarations.forEach((d,j)=>add(d.name,{path:`/body/${i}/declarations/${j}`,meaning:"value"}));
    // A re-exported import points at its import item; follow the import edge
    // from there. LIRA-106: so does `import type D from` (item name "default").
    if (n.op === "import" && (n.style === "named" || n.style === "default")) n.items.forEach((item, k) => add(item.alias ?? item.name, {
      path: `/body/${i}/items/${k}`, meaning: itemMeaning(n, item), forward: { source: n.source, imported: item.name },
      ...typeLane(n.typeOnly === true || item.typeOnly === true) }));
    // Namespace objects are not followed (namespace barrels stay separate).
    if (n.op === "import" && n.style === "namespace") add(n.alias, { path: "/body/" + i, meaning: itemMeaning(n), ...typeLane(n.typeOnly === true) });
  });
  const out = [];
  ir.body.forEach((n, i) => {
    if (isNativeDefaultFunctionShape(n)) out.push({name:"default",local:n.name,path:"/body/"+i,meaning:"value"});
    else if (isNativeDefaultClassShape(n)) out.push({name:"default",local:n.name,path:"/body/"+i,meaning:"both"});
    else if (declaredShape(n) && (n.modifiers?.export || implicit)) out.push({ name: n.name, local: n.name, path: "/body/" + i, meaning: meaningOf(n) });
    if(n.op==="ts.variable_group"&&(n.modifiers.export||implicit)) n.declarations.forEach((d,j)=>out.push({name:d.name,local:d.name,path:`/body/${i}/declarations/${j}`,meaning:"value"}));
    // LIRA-106: `export default class|interface|function` kept as opaque
    // text is still a default declaration of a known kind (typeProof: it
    // proves the default for type uses only; value uses stay as before).
    const kind = opaqueDefaultKind(n);
    if (kind) out.push({ name: "default", local: null, path: "/body/" + i, meaning: kind, typeProof: true });
    if (n.op !== "export") return;
    // LIRA-105: `export * as ns from "./m.js"` exports one name, m's
    // namespace object; it is never flattened to m's member names. path is
    // the defining statement; nothing in m is a declaration of ns.
    if (n.style === "namespace") {
      out.push({ name: n.namespace.name, local: null, path: "/body/" + i, at: `/body/${i}/namespace`, meaning: "any",
        namespace: { source: n.source }, ...typeLane(n.typeOnly === true) });
      return;
    }
    n.items.forEach((item, k) => {
      const at = `/body/${i}/items/${k}`, name = item.alias ?? item.name, type = n.typeOnly === true || item.typeOnly === true;
      // export { a as b } from "./m.js" forwards m's export a; it binds nothing here.
      if (typeof n.source === "string") {
        out.push({ name, local: null, path: at, at, meaning: type ? "type" : "any", forward: { source: n.source, imported: item.name }, ...typeLane(type) });
        return;
      }
      const found = declared.get(item.name);
      // export { X } exports every local meaning of X (a type and a value of the same name).
      if (!found) out.push({ name, local: item.name, path: null, at, meaning: "any", ...typeLane(type) });
      else for (const d of found) out.push({ name, local: item.name, path: d.path, at, meaning: d.meaning,
        ...(d.forward ? { forward: d.forward } : {}), ...typeLane(type || d.exportLane === "type") });
    });
  });
  return out;
}

// Tokens of opaque TypeScript text, read lazily and only as far as needed.
// Whitespace and comments are skipped. A token the reader cannot classify
// safely (template, escape, unterminated comment) yields null, which callers
// treat as "any name may come from here".
const SPACE = /\s+|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?\*\//y;
const NAME = /[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*/uy;
const STRING = /(["'])((?:(?!\1)[^\\\n\r])*)\1/y;
function tokens(text) {
  let i = 0;
  const at = re => { re.lastIndex = i; const m = re.exec(text); if (m) i = re.lastIndex; return m; };
  return () => {
    while (at(SPACE));
    if (i >= text.length) return { type: "end" };
    if (text.startsWith("/*", i)) return null;
    let m;
    if ((m = at(NAME))) return { type: "name", value: m[0] };
    if ((m = at(STRING))) return { type: "string", value: m[2] };
    if (/[\\`"']/.test(text[i])) return null;
    return { type: "punct", value: text[i++] };
  };
}
const isPunct = (t, value) => t?.type === "punct" && t.value === value;
const isWord = (t, value) => t?.type === "name" && t.value === value;

// Names one top-level opaque statement may export: undefined when it is not
// an export, { names: [...] } for a finite list, { names: null } when any
// name may come from it and { names: null, default: false } for `export *`,
// which never re-exports `default`.
const ANY = { names: null };
function exportedNames(text) {
  const next = tokens(text);
  let t = next();
  // Decorators may precede `export` on a class: `@a.b(...)` or `@(...)`.
  // A decorator this reader cannot skip leaves the statement uncertain.
  const skipCall = () => {
    for (let depth = 1; depth;) {
      t = next();
      if (!t || t.type === "end") return false;
      if (isPunct(t, "(")) depth++;
      if (isPunct(t, ")")) depth--;
    }
    t = next();
    return true;
  };
  const decorated = isPunct(t, "@");
  while (isPunct(t, "@")) {
    t = next();
    if (isPunct(t, "(")) { if (!skipCall()) return ANY; continue; }
    for (;;) {
      if (t?.type !== "name") return ANY;
      t = next();
      if (!isPunct(t, ".")) break;
      t = next();
    }
    if (isPunct(t, "(") && !skipCall()) return ANY;
  }
  if (!t) return decorated ? ANY : undefined;
  if (!isWord(t, "export")) return;
  t = next();
  if (isWord(t, "default")) return { names: ["default"] };
  // `export type { T }` and `export type * from` list names like their value forms.
  if (isWord(t, "type")) { t = next(); if (!isPunct(t, "{") && !isPunct(t, "*")) return ANY; }
  if (isPunct(t, "*")) {
    t = next();
    if (isWord(t, "from")) return { names: null, default: false };
    if (!isWord(t, "as")) return ANY;
    t = next();
    return t?.type === "name" || t?.type === "string" ? { names: [t.value] } : ANY;
  }
  if (!isPunct(t, "{")) return ANY;
  // `{ [type] local [as exported], ... }`; the exported name is always last.
  const names = [];
  for (;;) {
    const parts = [];
    for (t = next(); t?.type === "name" || t?.type === "string"; t = next()) parts.push(t);
    if (!isPunct(t, ",") && !isPunct(t, "}")) return ANY;
    const word = k => parts[k].type === "name" ? parts[k].value : null;
    if (parts.length) {
      const shaped = parts.length === 1 || (parts.length === 2 && word(0) === "type") ||
        (parts.length === 3 && word(1) === "as") || (parts.length === 4 && word(0) === "type" && word(2) === "as");
      if (!shaped) return ANY;
      names.push(parts.at(-1).value);
    } else if (isPunct(t, ",")) return ANY;
    if (isPunct(t, "}")) return { names };
  }
}

// LIRA-106: the kind of a default declaration kept as opaque text. The
// compiler's statement kind fixes what the declaration means (a class is a
// type and a value, an interface a type, a function a value); the text must
// start with `export default` (decorators allowed). Anything else, including
// `export default <expression>`, is not a proven default.
const DEFAULT_KINDS = { ClassDeclaration: "both", InterfaceDeclaration: "type", FunctionDeclaration: "value" };
function opaqueDefaultKind(n) {
  if (n.op !== "opaque" || n.language !== "ts" || !Object.hasOwn(DEFAULT_KINDS, n.syntax)) return null;
  const found = exportedNames(typeof n.text === "string" ? n.text : "");
  return found?.names?.length === 1 && found.names[0] === "default" ? DEFAULT_KINDS[n.syntax] : null;
}

// Top-level opaque text that may add exports the IR does not list, such as
// `export { f as g } from "./a"`, `export * from`, `export =` or an exported
// declaration the reader could not model.
function opaqueExportsOf(ir, includeDeclarationSignatures=false, implicit=false) {
  const out = [];
  ir.body.forEach((n, i) => {
    // LIRA-113 (D111): an exported bodyless signature provides its name as
    // its opaque text did before; it proves no binding on its own.
    if (n.op === "ts.signature" && n.modifiers?.export && !includeDeclarationSignatures) return out.push({ path: "/body/" + i, names: [n.name] });
    if (n.op !== "opaque") return;
    const declared = /^(ExportDeclaration|ExportAssignment)$/.test(n.syntax);
    const found = exportedNames(typeof n.text === "string" ? n.text : "") ?? (declared ? ANY : undefined);
    if (found) out.push({ path: "/body/" + i, ...found });
  });
  if(implicit) for(const local of opaqueLocalsOf(ir,includeDeclarationSignatures)){
    const root=ir.body[Number(local.path.split("/").at(-1))];
    if(!/^(ImportDeclaration|ImportEqualsDeclaration)$/.test(root?.syntax??"")&&!out.some(o=>o.path===local.path)) out.push(local);
  }
  return out;
}

const mayProvide = (o, name) => o.names ? o.names.includes(name) : !(o.default === false && name === "default");

// Some opaque top-level declarations still have a plainly spelled one-name
// header. Only use that name to rule out unrelated opaque locals; never use
// it as proof of a binding or namespace. Lists, imports and tricky headers
// remain possible providers of any name.
function opaqueLocalsOf(ir, includeDeclarationSignatures=false) {
  const out = [];
  ir.body.forEach((n, i) => {
    // LIRA-113 (D111): a bodyless signature names one local, as its opaque text did.
    if (n.op === "ts.signature" && !includeDeclarationSignatures) return out.push({ path: "/body/" + i, names: [n.name] });
    if (n.op !== "opaque" || !/^(ClassDeclaration|FunctionDeclaration|TypeAliasDeclaration|InterfaceDeclaration|VariableStatement|EnumDeclaration|ModuleDeclaration|ImportDeclaration|ImportEqualsDeclaration)$/.test(n.syntax)) return;
    const next = tokens(typeof n.text === "string" ? n.text : "");
    let t = next();
    while (t?.type === "name" && /^(export|default|declare|abstract|async|const)$/.test(t.value)) t = next();
    const prefix = t?.type === "name" ? t.value : "";
    const expected = { ClassDeclaration: ["class"], FunctionDeclaration: ["function"], TypeAliasDeclaration: ["type"],
      InterfaceDeclaration: ["interface"], EnumDeclaration: ["enum"], ModuleDeclaration: ["namespace", "module"] }[n.syntax];
    let names = null;
    if (expected?.includes(prefix)) {
      t = next();
      if (prefix === "function" && isPunct(t, "*")) t = next();
      // The name only rules others out when it is a complete plain ASCII
      // token. An escape (`F\u006fo` is `Foo` to TypeScript) stops the name
      // pattern early, and non-ASCII identifier tables may differ from
      // TypeScript's: such a prefix proves nothing, so the text stays a
      // possible provider of any name. The next token must start cleanly
      // (`extends`, `<`, `=`, `{`, `(`...): the scanner yields null at an
      // escape, and a non-ASCII character there may continue the name.
      const after = t?.type === "name" && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(t.value) ? next() : null;
      if (after && !(after.type === "punct" && after.value.charCodeAt(0) >= 0x80)) names = [t.value];
    }
    out.push({ path: "/body/" + i, names });
  });
  return out;
}

/**
 * parsers: { lira?, ts? } single-file parse functions of the public API.
 * input: { files: Record<string, string>, entry?: string }
 */
export function resolveProject(parsers, input) {
  if (!input || typeof input !== "object" || !input.files || typeof input.files !== "object" || Array.isArray(input.files)) {
    throw TypeError("Expected { files: { [path]: source }, entry? }");
  }
  const issues = [];
  const names = Object.keys(input.files).sort();
  const declarationMode=input.resolution===DECLARATION_RESOLUTION;
  if(input.resolution!==undefined && (!declarationMode || !parsers.ts)) return {ok:false,issues:[problem("<project>","unsupported-project-resolution",`Only the TypeScript entry supports resolution ${DECLARATION_RESOLUTION}.`)],modules:[],edges:[],links:[]};
  if(declarationMode&&input.entry!==undefined&&typeof input.entry!=="string") return {ok:false,issues:[problem("<project>","invalid-project-entry","NodeNext entry must be a project-relative path string.")],modules:[],edges:[],links:[]};
  const setup=declarationMode?prepareDeclarationResolution(input.files,names,issues):null;
  if(declarationMode&&issues.length) return {ok:false,issues,modules:[],edges:[],links:[]};
  const modules = new Map();
  for (const file of names) {
    const source = input.files[file];
    if(declarationMode&&packageFile(file)) continue;
    const normal = normalize(file);
    if (typeof source !== "string" || normal !== file) {
      issues.push(problem(file, "invalid-project-path", "Use project-relative POSIX paths such as src/a.ts with string sources."));
      continue;
    }
    const language = languageOf(file,declarationMode);
    const parse = language && parsers[language];
    if (!parse) {
      issues.push(problem(file, "unsupported-project-file", `No reader for ${file} in this entry. Use .lira${parsers.ts ? ", .ts or .mts" : ""} files.`, { blocking: false }));
      continue;
    }
    const unit = parse({ from: language, source });
    const declaration=declarationMode&&language==="ts"&&declarationFile(file);
    const implicit=declaration&&unit.ir&&implicitDeclarationExports(unit.ir);
    modules.set(file, { file, language, unit, declaration, exports: unit.ir ? exportsOf(unit.ir,declaration,implicit) : [],
      opaqueExports: unit.ir ? opaqueExportsOf(unit.ir,declaration,implicit) : [],
      // LIRA-104: `export * from` and `export type * from`, in source order.
      stars: unit.ir && language === "ts" ? unit.ir.body.flatMap((n, i) => n.op === "export" && n.style === "star"
        ? [{ path: "/body/" + i, source: n.source, typeOnly: n.typeOnly === true }] : []) : [],
      opaqueLocals: unit.ir && language === "ts" ? opaqueLocalsOf(unit.ir,declaration) : [] });
    if (!unit.ir) issues.push(problem(file, "unreadable-module", unit.issues[0]?.message ?? "The file could not be read."));
  }
  for (const m of modules.values()) {
    const seen = [];
    for (const e of m.exports) {
      // LIRA-106: opaque default declarations keep their compiler
      // diagnostics (overloads and merges are legal, TS2528 is reported natively).
      if (e.typeProof) continue;
      // LIRA-102: a type and a value may share a name; two exports of one
      // meaning (or of one export item) may not.
      const where = e.at ?? e.path;
      if (seen.some(s => s.name === e.name && (s.at ?? s.path) !== where && collide(s.meaning, e.meaning)) &&
          !seen.some(s => s.name === e.name && (s.at ?? s.path) === where))
        issues.push(problem(m.file, "duplicate-export", m.declaration?`${e.name} is exported twice; no single declaration is proven.`:`${e.name} is exported twice.`, { path: where, ...(m.declaration?{blocking:false}:{}) }));
      seen.push(e);
      if (e.path === null) {
        const opaque = m.opaqueLocals.filter(o => mayProvide(o, e.local)).map(o => o.path);
        if (opaque.length) issues.push(problem(m.file, "import-unverified",
          e.local + " is exported but its local declaration may be opaque.",
          { path: e.at, blocking: false, to: m.file, opaque }));
        else issues.push(problem(m.file, "unresolved-export", e.local + " is exported but not declared in this module.", { path: e.at }));
      }
    }
  }

  const edges = [], links = [];
  const declarationProvenance=(...files)=>declarationMode&&files.some(f=>declarationFile(f))?{declarationOnly:true}:{};
  const edgeFields=(m,r)=>({...declarationProvenance(m.file,r.to),...(r.declarationOnly?{declarationOnly:true}:{}),...(r.resolutionMode?{resolutionMode:r.resolutionMode}:{}),...(r.reason?{reason:r.reason}:{}),...(r.packageRoot?{packageRoot:r.packageRoot}:{}),...(r.ambientModule?{ambientModule:r.ambientModule}:{})});
  const unresolvedProblem=(m,path,r,source)=>{
    if(r.status==="unverified") issues.push(problem(m.file,"import-unverified",`${source} is outside the bounded NodeNext ${/^(package|ambient)-/.test(r.reason)?"supplied declaration":"relative declaration"} search (${r.reason}); no target was guessed.`,{path,blocking:false,reason:r.reason}));
  };
  const missingProblem=(m,path,r,source)=>{
    const message=r.reason==="package-export-unresolved"?`${source} has no resolved declaration in the supplied package export map.`:r.reason==="esm-extension-required"?`${source} needs an explicit relative extension in NodeNext ESM.`:r.reason==="declaration-not-module"?`${source} selects a declaration script, not an external module.`:`${source} is not in the file map (tried ${r.tried.join(", ")}).`;
    issues.push(problem(m.file,"import-missing",message,{path,...(r.reason?{reason:r.reason}:{})}));
  };
  let bareOracle;
  const resolveSource = (from, source) => {
    if(declarationMode&&modules.get(from)?.language==="ts") {
      if(!source.startsWith("./")&&!source.startsWith("../")&&source!=="."&&source!==".."&&parsers.suppliedBareOracle) {
        bareOracle??=parsers.suppliedBareOracle(input.files);
        const r=bareOracle(from,source);
        if(r.status!=="resolved")return r;
        const target=modules.get(r.to);
        if(!target?.unit.ir)return {status:"unverified",reason:"package-target-unverified",resolutionMode:r.resolutionMode,declarationOnly:true};
        if(r.ambientModule) {
          // The original opaque root is an actual IR path; the member is
          // deliberately a separate compiler span, not an invented path.
          const {file,start,end}=r.ambientModule;
          const root=target.unit.ir.body.findIndex((n,i)=>n.op==="opaque"&&n.syntax==="ModuleDeclaration"&&target.unit.spans[`/body/${i}`]?.start===start&&target.unit.spans[`/body/${i}`]?.end===end);
          if(root<0)return {status:"unverified",reason:"ambient-module-unverified",resolutionMode:r.resolutionMode,declarationOnly:true};
          return {...r,ambientModule:{file,path:`/body/${root}`,start,end,opaque:true}};
        }
        if(!target.declaration||target.unit.ir.module.sourceKind!=="module")return {status:"unverified",reason:"package-target-unverified",resolutionMode:r.resolutionMode,declarationOnly:true};
        return r;
      }
      return resolveDeclarationSource(modules,setup,from,source);
    }
    if (!source.startsWith("./") && !source.startsWith("../")) return { status: "external" };
    const base = normalize((dirname(from) ? dirname(from) + "/" : "") + source);
    if (base === null) return { status: "outside" };
    // LIRA-96: TypeScript ESM writes the emitted name (`./is.js`) for the
    // source `./is.ts` (`.mjs` for `.mts`). Such a specifier names exactly
    // that source of the map; no extension is appended (`is.js.ts` is a
    // different file), and nothing else is looked up.
    const emitted = /\.m?js$/.exec(base)?.[0];
    const candidates = languageOf(base) ? [base]
      : emitted ? [base.slice(0, -emitted.length) + (emitted === ".mjs" ? ".mts" : ".ts")]
      : [".lira", ".ts", ".mts"].map(ext => base + ext);
    const to = candidates.find(c => modules.has(c));
    return to ? { status: "resolved", to } : { status: "missing", tried: candidates };
  };

  // LIRA-103: what `name` means in `file` for one lane, following explicit
  // named exports (local forwarding of imports and `export { } from`) to
  // the declaration. Outcomes:
  // - found: { file, path, meaning, name, via } (via lists each forwarding hop;
  //   LIRA-105: for a namespace export, path is its statement and
  //   namespaceModule the module it names);
  // - type-as-value: the name is only reachable by type uses;
  // - not-exported;
  // - unverified, with a reason: ambiguous (several possible declarations),
  //   opaque (opaque export text may provide it), cycle (a lookup key of
  //   lane, file and name repeats) or unresolved (a hop names a missing,
  //   external or unreadable module, or a name its module does not export;
  //   that hop reports its own issue).
  // Nothing is guessed: any unproven hop leaves the whole lookup unverified.
  // LIRA-104: a finished lookup is memoized only when no lookup key on the
  // stack was hit while computing it; a result that depends on an
  // in-progress key (a cycle) is recomputed, so the order of lookups never
  // changes an outcome.
  const memo = new Map();
  let stackHits = 0;
  // What a found result denotes. LIRA-105: every namespace export of one
  // module denotes that module's namespace object, as the compiler resolves
  // both aliases to the same module symbol; other results are their declaration.
  const identity = x => x.namespaceModule ? "namespace\n" + x.namespaceModule : x.file + "\n" + x.path;
  const onStack = (stack, lane, file, name) => stack.findIndex(s => s.lane === lane && s.file === file && s.name === name);
  // Each stack frame records how it was entered: `star` through a star
  // export, otherwise through an import, named re-export or seed item.
  const lookup = (file, name, lane, stack, entered = "named") => {
    const seen = onStack(stack, lane, file, name);
    if (seen >= 0) { stackHits++; return { kind: "unverified", reason: "cycle", cycle: stack.slice(seen).map(s => s.file) }; }
    const key = lane + "\n" + file + "\n" + name;
    if (memo.has(key)) return memo.get(key);
    const hits = stackHits;
    const result = lookupOnce(file, name, lane, stack, entered);
    if (stackHits === hits) memo.set(key, result);
    return result;
  };
  const lookupOnce = (file, name, lane, stack, entered) => {
    const m = modules.get(file);
    if (!m.unit.ir) return { kind: "unverified", reason: "unresolved" };
    // LIRA-106: an opaque default declaration proves the default only for
    // type uses; for value uses its text stays an unproven opaque export.
    const named = m.exports.filter(e => e.name === name && (lane === "type" || !e.typeProof));
    const proven = new Set(named.filter(e => e.typeProof).map(e => e.path));
    const opaque = m.opaqueExports.filter(o => mayProvide(o, name) && !proven.has(o.path)).map(o => o.path);
    // Lira has no lanes and no re-export syntax: its first export is the binding.
    if (m.language !== "ts") {
      const e = named[0];
      return e?.path ? { kind: "found", file, path: e.path, meaning: e.meaning, name: e.local ?? e.name, via: [] }
        : opaque.length ? { kind: "unverified", reason: "opaque", opaque } : { kind: "not-exported" };
    }
    // A type-only alias may refer to a type or, through typeof, to a value:
    // with an opaque export that may provide the name, nothing is proven.
    if (lane === "type" && opaque.length) return { kind: "unverified", reason: "opaque", opaque };
    const inner = [...stack, { lane, file, name, entered }];
    const found = [];
    let typeOnly = false;
    for (const e of named) {
      // export type, a type item or a type-only import: erased at run time.
      if (lane === "value" && e.exportLane === "type") { typeOnly = true; continue; }
      const x = expand(m, e, lane, inner);
      if (x.kind === "type-as-value") typeOnly = true;
      else if (x.kind !== "found") return x;
      else if (lane === "value" && !serves(x.meaning, "value")) typeOnly = true;
      else found.push(x);
    }
    // Without usage-specific linking, a known type and a known value of one
    // name are both viable for a type use; distinct declarations stay unverified.
    const distinct = [...new Map(found.map(x => [identity(x), x])).values()];
    if (distinct.length > 1) return { kind: "unverified", reason: "ambiguous" };
    if (distinct.length) return distinct[0];
    if (opaque.length) return { kind: "unverified", reason: "opaque", opaque };
    // LIRA-104: an explicit export of the name (in any lane) shadows every
    // star export, and `export *` never provides `default`.
    if (!named.length && name !== "default" && m.stars.length) {
      const x = starLookup(m, name, lane, inner);
      if (x) return x;
    }
    return { kind: typeOnly ? "type-as-value" : "not-exported" };
  };
  // What the star exports of m provide for name: found (one proven origin;
  // via starts with the star statement), type-as-value, unverified or null
  // (no star provides it). Every star is consulted: one known origin is not
  // proof while another star's module is missing, external, unreadable or
  // uncertain. Stars reaching the same declaration (a diamond) are one
  // origin, with the via of the first star in source order; distinct
  // origins are ambiguous. A star that leads back to a lookup on the stack
  // provides nothing on that path (ECMAScript resolveSet), so pure star
  // cycles terminate and still find origins reachable from them. Only a
  // route made of star frames is skipped: when a named re-export, import or
  // seed item lies on the repeated route, the cycle stays unverified.
  // A value lookup that reaches a declaration only through `export type *`
  // is type-as-value with internal `starOrigin` (the declaration's identity),
  // so the same declaration reached by a runtime star is one origin, not a
  // collision. Explicit type-only names (`export type { }`) carry no origin
  // and stay conservative.
  const starLookup = (m, name, lane, stack) => {
    const found = [], typeHits = [];
    let uncertain = null;
    const at = identity;
    for (const s of m.stars) {
      const r = resolveSource(m.file, s.source);
      const t = r.status === "resolved" && !r.ambientModule ? modules.get(r.to) : null;
      if (!t?.unit.ir || t.language !== "ts") { uncertain ??= { kind: "unverified", reason: "unresolved" }; continue; }
      // export type * provides only type uses; a type use may reach a value through typeof.
      const sub = s.typeOnly ? "type" : lane;
      const seen = onStack(stack, sub, r.to, name);
      if (seen >= 0) {
        stackHits++;
        if (stack.slice(seen + 1).every(f => f.entered === "star")) continue;
        uncertain ??= { kind: "unverified", reason: "cycle", cycle: stack.slice(seen).map(f => f.file) };
        continue;
      }
      const x = lookup(r.to, name, sub, stack, "star");
      if (x.kind === "found") {
        if (lane === "value" && s.typeOnly) typeHits.push(at(x));
        else found.push({ ...x, via: [{ file: m.file, path: s.path }, ...x.via] });
      } else if (x.kind === "type-as-value") typeHits.push(x.starOrigin ?? null); // null: a type of unknown origin
      else if (x.kind !== "not-exported") uncertain ??= { kind: "unverified", reason: x.reason, ...(x.cycle ? { cycle: x.cycle } : {}) };
    }
    const distinct = [];
    for (const x of found) if (!distinct.some(d => at(d) === at(x))) distinct.push(x);
    // A type-only provider of another declaration next to a value provider
    // is a star conflict as well: TypeScript excludes the name.
    if (distinct.length > 1 || (distinct.length && typeHits.some(k => k !== at(distinct[0])))) return { kind: "unverified", reason: "ambiguous" };
    // LIRA-105: an erased and a runtime route to one module's namespace are
    // distinct aliases, and the compiler keeps the one it meets first (type
    // first: TS1485/TS1362 for a value use). That order is not modeled, so
    // the choice stays unverified.
    if (distinct[0]?.namespaceModule && typeHits.length) return { kind: "unverified", reason: "ambiguous" };
    if (uncertain) return uncertain;
    if (distinct.length) return distinct[0];
    if (!typeHits.length) return null;
    const origin = typeHits[0] !== null && typeHits.every(k => k === typeHits[0]) ? { starOrigin: typeHits[0] } : {};
    return { kind: "type-as-value", ...origin };
  };
  const expand = (m, e, lane, stack) => {
    const opaque = e.at && e.local ? m.opaqueLocals.filter(o => mayProvide(o, e.local)).map(o => o.path) : [];
    if (opaque.length) return { kind: "unverified", reason: "opaque", opaque };
    if (!e.path) return { kind: "unverified", reason: "unresolved" };
    // LIRA-105: a namespace export is found at its statement and names the
    // resolved module (namespaceModule). A missing, external, outside or
    // unreadable module proves nothing: no target is synthesized.
    if (e.namespace) {
      const r = resolveSource(m.file, e.namespace.source);
      if (r.status !== "resolved" || r.ambientModule || !modules.get(r.to).unit.ir) return { kind: "unverified", reason: "unresolved" };
      return { kind: "found", file: m.file, path: e.path, meaning: e.meaning, name: e.name, via: [], namespaceModule: r.to };
    }
    if (!e.forward) return { kind: "found", file: m.file, path: e.path, meaning: e.meaning, name: e.local ?? e.name, via: [] };
    const r = resolveSource(m.file, e.forward.source);
    if (r.status !== "resolved" || r.ambientModule) return { kind: "unverified", reason: "unresolved" };
    const x = lookup(r.to, e.forward.imported, lane, stack);
    if (x.kind === "found") return { ...x, via: [{ file: m.file, path: e.path }, ...x.via] };
    if (x.kind === "not-exported") return { kind: "unverified", reason: "unresolved" };
    // Opaque paths belong to the deeper module; the reason is enough here.
    if (x.kind === "unverified") return { kind: "unverified", reason: x.reason, ...(x.cycle ? { cycle: x.cycle } : {}) };
    return x;
  };
  // Resolve one TypeScript import item (binding "export") or named re-export
  // item (binding "reexport", which binds no local name) against module `to`.
  // `to` and `declaration` stay the first hop, as before LIRA-103; a link
  // that reaches its declaration through forwarding hops adds `origin`
  // (the declaration's file, path and name) and `via` (each hop's file and
  // export entry path, starting with `to` and `declaration`).
  const bind = (m, at, item, lane, to, binding, stack) => {
    const x = lookup(to, item.name, lane, stack);
    const name = item.name, verb = binding === "reexport" ? "re-export" : "import";
    if (x.kind === "found") {
      const first = x.via[0] ?? { file: x.file, path: x.path };
      links.push({ from: m.file, at, name: item.alias ?? item.name, to, binding, imported: name,
        ...(first.path ? { declaration: first.path } : {}),
        ...(lane === "type" ? { lane: "type", meaning: x.meaning } : {}),
        ...(x.via.length ? { origin: { file: x.file, ...(x.path ? { declaration: x.path } : {}), name: x.name }, via: x.via } : {}),
        ...(x.namespaceModule ? { namespaceModule: x.namespaceModule } : {}),
        ...declarationProvenance(m.file,to,x.file,x.namespaceModule,...x.via.map(h=>h.file)) });
      return;
    }
    if (x.kind === "not-exported") {
      issues.push(problem(m.file, "import-not-exported", to + " does not export " + name + ".", { path: at }));
    } else if (x.kind === "type-as-value") {
      issues.push(problem(m.file, "import-type-as-value", name + " is only a type in " + to + "; " + verb + " it with " + verb.replace("re-", "") + " type or a type specifier.",
        { path: at, blocking: false, to }));
    } else if (x.reason === "ambiguous") {
      issues.push(problem(m.file, "import-unverified", to + " has multiple possible declarations for " + name + "; the " + verb + " is not verified.",
        { path: at, blocking: false, to }));
    } else if (x.reason === "opaque") {
      issues.push(problem(m.file, "import-unverified", to + " does not prove a declaration for " + name + " in this lane; an opaque export may provide it.",
        { path: at, blocking: false, to, ...(x.opaque ? { opaque: x.opaque } : { reason: "opaque" }) }));
    } else if (x.reason === "cycle") {
      issues.push(problem(m.file, "import-unverified", name + " is re-exported in a cycle (" + [...x.cycle, x.cycle[0]].join(" -> ") + "); the " + verb + " is not verified.",
        { path: at, blocking: false, to, reason: "cycle", cycle: x.cycle }));
    } else {
      issues.push(problem(m.file, "import-unverified", to + " forwards " + name + " through a re-export that does not resolve to a declaration; the " + verb + " is not verified.",
        { path: at, blocking: false, to, reason: x.reason }));
    }
  };
  for (const m of modules.values()) {
    if (!m.unit.ir) continue;
    m.unit.ir.body.forEach((n, i) => {
      const path = "/body/" + i;
      if (n.op === "opaque" && /^(ImportDeclaration|ExportDeclaration|ImportEqualsDeclaration|ExportAssignment)$/.test(n.syntax)) {
        edges.push({ from: m.file, path, source: null, status: "opaque", syntax: n.syntax, ...declarationProvenance(m.file) });
        issues.push(problem(m.file, "unsupported-import", `${n.language}.syntax.${n.syntax} is kept as text; its edge is not resolved.`, { path, blocking: false }));
        return;
      }
      // LIRA-103: `export { a as b } from "./m.js"`. Like an import, a whole
      // `export type` list is erased with its module load; an ordinary list
      // loads the module even when every item is a type (`export {} from`).
      // LIRA-104: a star re-export is an edge without items: `export type *`
      // is a type edge, `export *` a runtime edge, whatever it provides.
      // LIRA-105: likewise `export type * as ns` (type) and `export * as ns`
      // (runtime: it loads the module even when only types are used).
      if (n.op === "export" && typeof n.source === "string") {
        const r = resolveSource(m.file, n.source);
        const typeEdge = n.typeOnly === true;
        edges.push({ from: m.file, path, source: n.source, status: r.status, ...(r.to ? { to: r.to } : {}), ...(typeEdge ? { lane: "type" } : {}), ...edgeFields(m,r) });
        unresolvedProblem(m,path,r,n.source);
        if (r.status === "outside") issues.push(problem(m.file, "import-outside-project", `${n.source} leaves the project root.`, { path }));
        if (r.status === "missing") missingProblem(m,path,r,n.source);
        if (r.status !== "resolved" || !modules.get(r.to).unit.ir) return;
        n.items.forEach((item, k) => {
          const lane = typeEdge || item.typeOnly === true ? "type" : "value";
          // The re-exported name itself starts the chain, so a self or
          // longer re-export cycle is found at its first repeated key.
          bind(m, `${path}/items/${k}`, item, lane, r.to, "reexport", [{ lane, file: m.file, name: item.alias ?? item.name }]);
        });
        return;
      }
      const sideEffect = n.op === "ts.side_effect_import";
      if (n.op !== "import" && !sideEffect) return;
      const r = resolveSource(m.file, n.source);
      // LIRA-102: `import type` is erased with its module load (a type edge).
      // An ordinary clause loads the module even when every item is a type.
      const typeEdge = n.typeOnly === true;
      edges.push({ from: m.file, path, source: n.source, status: r.status, ...(r.to ? { to: r.to } : {}), ...(typeEdge ? { lane: "type" } : {}), ...edgeFields(m,r) });
      unresolvedProblem(m,path,r,n.source);
      if (r.status === "outside") issues.push(problem(m.file, "import-outside-project", `${n.source} leaves the project root.`, { path }));
      if (r.status === "missing") missingProblem(m,path,r,n.source);
      if (sideEffect || r.status !== "resolved") return;
      const target = modules.get(r.to);
      if (!target.unit.ir) return;
      if(r.ambientModule) {
        if(n.style!=="named")return;
        for(const [k,item] of n.items.entries()) {
          const at=`${path}/items/${k}`,lane=typeEdge||item.typeOnly===true?"type":"value";
          const declarations=r.ambientMembers.filter(d=>d.name===item.name),d=declarations.length===1?declarations[0]:null;
          if(!d)issues.push(problem(m.file,"import-unverified",`${item.name} has no unique supported direct ambient declaration.`,{path:at,to:r.to,blocking:false,reason:"opaque"}));
          else if(lane==="value"&&d.meaning==="type") issues.push(problem(m.file,"import-type-as-value",`${item.name} is only a type in ${n.source}.`,{path:at,to:r.to,blocking:false}));
          else links.push({from:m.file,at,name:item.alias??item.name,to:r.to,binding:"export",imported:item.name,...(lane==="type"?{lane:"type",meaning:d.meaning}:{}),declarationOnly:true,ambientModule:r.ambientModule,ambientMember:{file:d.file,start:d.start,end:d.end}});
        }
        return;
      }
      if (n.style === "namespace") {
        links.push({ from: m.file, at: path, name: n.alias, to: r.to, binding: "namespace", ...(typeEdge ? { lane: "type" } : {}), ...declarationProvenance(m.file,r.to) });
        return;
      }
      n.items.forEach((item, k) => {
        const at = `${path}/items/${k}`;
        const lane = typeEdge || item.typeOnly === true ? "type" : "value";
        // LIRA-103: TypeScript follows explicit named export chains (lookup).
        if (m.language === "ts" && target.language === "ts") return bind(m, at, item, lane, r.to, "export", []);
        // A Lira file on either side has no lanes: the first export is the binding.
        const exported = target.exports.find(e => e.name === item.name && !e.typeProof);
        const opaque = target.opaqueExports.filter(o => mayProvide(o, item.name)).map(o => o.path);
        if (!exported) {
          if (opaque.length) {
            issues.push(problem(m.file, "import-unverified", r.to + " does not prove a declaration for " + item.name + " in this lane; an opaque export may provide it.",
              { path: at, blocking: false, to: r.to, opaque }));
          } else {
            issues.push(problem(m.file, "import-not-exported", r.to + " does not export " + item.name + ".", { path: at }));
          }
          return;
        }
        // LIRA-105: a namespace export names a module, not a declaration; link it only when that module resolves.
        // A portable value import must not revive an erased TS namespace.
        if (exported.namespace && exported.exportLane === "type" && lane === "value") {
          issues.push(problem(m.file, "import-type-as-value", item.name + " is only a type in " + r.to + ".",
            { path: at, blocking: false, to: r.to }));
          return;
        }
        const ns = exported.namespace ? resolveSource(r.to, exported.namespace.source) : null;
        if (ns && (ns.status !== "resolved" || !modules.get(ns.to).unit.ir)) {
          issues.push(problem(m.file, "import-unverified", r.to + " forwards " + item.name + " through a re-export that does not resolve to a declaration; the import is not verified.",
            { path: at, blocking: false, to: r.to, reason: "unresolved" }));
          return;
        }
        links.push({ from: m.file, at, name: item.alias ?? item.name, to: r.to, binding: "export",
          imported: item.name, ...(exported.path ? { declaration: exported.path } : {}),
          ...(lane === "type" ? { lane: "type", meaning: exported.meaning } : {}),
          ...(ns ? { namespaceModule: ns.to } : {}), ...declarationProvenance(m.file,r.to,ns?.to) });
      });
    });
  }

  // Cycles are legal ES modules but initialize partially; report each once.
  // Only runtime-source edges count: type edges load nothing, and explicit
  // declaration-only endpoints do not prove an executable module.
  const graph = new Map([...modules.keys()].map(f => [f, edges.filter(e => e.from === f && e.to && e.lane !== "type" && e.declarationOnly!==true).map(e => e.to)]));
  const state = new Map(), stack = [], cycles = [];
  const visit = f => {
    state.set(f, 1); stack.push(f);
    for (const next of [...new Set(graph.get(f))].sort()) {
      if (state.get(next) === 1) cycles.push(stack.slice(stack.indexOf(next)));
      else if (!state.has(next)) visit(next);
    }
    stack.pop(); state.set(f, 2);
  };
  for (const f of graph.keys()) if (!state.has(f)) visit(f);
  for (const cycle of cycles) {
    issues.push(problem(cycle[0], "import-cycle", `Import cycle: ${[...cycle, cycle[0]].join(" -> ")}. Modules in a cycle can observe each other before initialization.`, { blocking: false, cycle }));
  }

  let reachable = null;
  if (input.entry !== undefined) {
    if (!modules.has(input.entry)) issues.push(problem(input.entry, "missing-entry", "The entry is not a readable file of the project."));
    else if(declarationMode&&modules.get(input.entry).declaration) {reachable=[];issues.push(problem(input.entry,"declaration-entry","A declaration file has no runtime entry; reachable is empty.",{blocking:false}));}
    else {
      reachable = new Set();
      const walk = f => { if (reachable.has(f)) return; reachable.add(f); for (const n of graph.get(f)) walk(n); };
      walk(input.entry);
      reachable = [...reachable].sort();
    }
  }
  const sortedIssues = issues.sort((a, b) => a.file.localeCompare(b.file) || (a.path ?? "").localeCompare(b.path ?? "") || a.code.localeCompare(b.code));
  return {
    ok: !sortedIssues.some(i => i.blocking),
    issues: sortedIssues,
    modules: [...modules.values()].map(m => ({ file: m.file, language: m.language, ok: m.unit.ok, ir: m.unit.ir,
      issues: m.unit.issues, links: m.unit.links, spans: m.unit.spans,
      ...(m.declaration?{declarationOnly:true}:{}),
      // LIRA-106: type-only proofs of opaque defaults are not listed (the list is unchanged).
      exports: m.exports.filter(e => !e.typeProof).map(({ name, path }) => ({ name, path })) })),
    edges, links, ...(reachable ? { reachable } : {}),
  };
}
