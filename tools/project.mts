// Virtual project resolution entry.
import { isPackagePath as packageFile } from "./bidirectional/project-map-admission.mts";
import { DECLARATION_RESOLUTION, declarationFile, dirname, languageOf, normalize, problem } from "./project-paths.mts";
import { prepareDeclarationResolution, resolveDeclarationSource } from "./project-declarations.mts";
import { collide, exportsOf, implicitDeclarationExports, mayProvide, opaqueExportsOf, opaqueLocalsOf, serves } from "./project-exports.mts";
import { createProjectLinks } from "./project-links.mts";

export { DECLARATION_RESOLUTION };

/**
 * parsers: { lira?, ts? } single-file parse functions of the public API.
 * input: { files: Record<string, string>, entry?: string }
 */
export function resolveProject(parsers: any, input: any): any {
  if (!input || typeof input !== "object" || !input.files || typeof input.files !== "object" || Array.isArray(input.files)) {
    throw TypeError("Expected { files: { [path]: source }, entry? }");
  }
  const issues: any[] = [];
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
      stars: unit.ir && language === "ts" ? unit.ir.body.flatMap((n: any, i: any) => n.op === "export" && n.style === "star"
        ? [{ path: "/body/" + i, source: n.source, typeOnly: n.typeOnly === true }] : []) : [],
      opaqueLocals: unit.ir && language === "ts" ? opaqueLocalsOf(unit.ir,declaration) : [] });
    if (!unit.ir) issues.push(problem(file, "unreadable-module", unit.issues[0]?.message ?? "The file could not be read."));
  }
  for (const m of modules.values()) {
    const seen: any[] = [];
    for (const e of m.exports) {
      // LIRA-106: opaque default declarations keep their compiler
      // diagnostics (overloads and merges are legal, TS2528 is reported natively).
      if (e.typeProof) continue;
      // LIRA-102: a type and a value may share a name; two exports of one
      // meaning (or of one export item) may not.
      const where = e.at ?? e.path;
      if (seen.some((s: any) => s.name === e.name && (s.at ?? s.path) !== where && collide(s.meaning, e.meaning)) &&
          !seen.some((s: any) => s.name === e.name && (s.at ?? s.path) === where))
        issues.push(problem(m.file, "duplicate-export", m.declaration?`${e.name} is exported twice; no single declaration is proven.`:`${e.name} is exported twice.`, { path: where, ...(m.declaration?{blocking:false}:{}) }));
      seen.push(e);
      if (e.path === null) {
        const opaque = m.opaqueLocals.filter((o: any) => mayProvide(o, e.local)).map((o: any) => o.path);
        if (opaque.length) issues.push(problem(m.file, "import-unverified",
          e.local + " is exported but its local declaration may be opaque.",
          { path: e.at, blocking: false, to: m.file, opaque }));
        else issues.push(problem(m.file, "unresolved-export", e.local + " is exported but not declared in this module.", { path: e.at }));
      }
    }
  }

  const edges: any[] = [], links: any[] = [];
  const declarationProvenance=(...files: any[])=>declarationMode&&files.some((f: any) =>declarationFile(f))?{declarationOnly:true}:{};
  const edgeFields=(m: any,r: any)=>({...declarationProvenance(m.file,r.to),...(r.declarationOnly?{declarationOnly:true}:{}),...(r.resolutionMode?{resolutionMode:r.resolutionMode}:{}),...(r.reason?{reason:r.reason}:{}),...(r.packageRoot?{packageRoot:r.packageRoot}:{}),...(r.ambientModule?{ambientModule:r.ambientModule}:{})});
  const unresolvedProblem=(m: any,path: any,r: any,source: any)=>{
    if(r.status==="unverified") issues.push(problem(m.file,"import-unverified",`${source} is outside the bounded NodeNext ${/^(package|ambient)-/.test(r.reason)?"supplied declaration":"relative declaration"} search (${r.reason}); no target was guessed.`,{path,blocking:false,reason:r.reason}));
  };
  const missingProblem=(m: any,path: any,r: any,source: any)=>{
    const message=r.reason==="package-export-unresolved"?`${source} has no resolved declaration in the supplied package export map.`:r.reason==="esm-extension-required"?`${source} needs an explicit relative extension in NodeNext ESM.`:r.reason==="declaration-not-module"?`${source} selects a declaration script, not an external module.`:`${source} is not in the file map (tried ${r.tried.join(", ")}).`;
    issues.push(problem(m.file,"import-missing",message,{path,...(r.reason?{reason:r.reason}:{})}));
  };
  let bareOracle;
  const resolveSource = (from: any, source: any) => {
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
          const root=target.unit.ir.body.findIndex((n: any, i: any) =>n.op==="opaque"&&n.syntax==="ModuleDeclaration"&&target.unit.spans[`/body/${i}`]?.start===start&&target.unit.spans[`/body/${i}`]?.end===end);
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
      : [".lira", ".ts", ".mts"].map((ext: any) => base + ext);
    const to = candidates.find((c: any) => modules.has(c));
    return to ? { status: "resolved", to } : { status: "missing", tried: candidates };
  };

  const { bind } = createProjectLinks({ modules, resolveSource, mayProvide, serves, problem, issues, links, declarationProvenance });

  for (const m of modules.values()) {
    if (!m.unit.ir) continue;
    m.unit.ir.body.forEach((n: any, i: any) => {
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
        n.items.forEach((item: any, k: any) => {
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
          const declarations=r.ambientMembers.filter((d: any) =>d.name===item.name),d=declarations.length===1?declarations[0]:null;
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
      n.items.forEach((item: any, k: any) => {
        const at = `${path}/items/${k}`;
        const lane = typeEdge || item.typeOnly === true ? "type" : "value";
        // LIRA-103: TypeScript follows explicit named export chains (lookup).
        if (m.language === "ts" && target.language === "ts") return bind(m, at, item, lane, r.to, "export", []);
        // A Lira file on either side has no lanes: the first export is the binding.
        const exported = target.exports.find((e: any) => e.name === item.name && !e.typeProof);
        const opaque = target.opaqueExports.filter((o: any) => mayProvide(o, item.name)).map((o: any) => o.path);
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
  const graph = new Map([...modules.keys()].map((f: any) => [f, edges.filter((e: any) => e.from === f && e.to && e.lane !== "type" && e.declarationOnly!==true).map((e: any) => e.to)]));
  const state = new Map(), stack: any[] = [], cycles: any[] = [];
  const visit = (f: any) => {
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

  let reachable: any = null;
  if (input.entry !== undefined) {
    if (!modules.has(input.entry)) issues.push(problem(input.entry, "missing-entry", "The entry is not a readable file of the project."));
    else if(declarationMode&&modules.get(input.entry).declaration) {reachable=[];issues.push(problem(input.entry,"declaration-entry","A declaration file has no runtime entry; reachable is empty.",{blocking:false}));}
    else {
      reachable = new Set();
      const walk = (f: any) => { if (reachable.has(f)) return; reachable.add(f); for (const n of graph.get(f) ?? []) walk(n); };
      walk(input.entry);
      reachable = [...reachable].sort();
    }
  }
  const sortedIssues = issues.sort((a: any, b: any) => a.file.localeCompare(b.file) || (a.path ?? "").localeCompare(b.path ?? "") || a.code.localeCompare(b.code));
  return {
    ok: !sortedIssues.some((i: any) => i.blocking),
    issues: sortedIssues,
    modules: [...modules.values()].map((m: any) => ({ file: m.file, language: m.language, ok: m.unit.ok, ir: m.unit.ir,
      issues: m.unit.issues, links: m.unit.links, spans: m.unit.spans,
      ...(m.declaration?{declarationOnly:true}:{}),
      // LIRA-106: type-only proofs of opaque defaults are not listed (the list is unchanged).
      exports: m.exports.filter((e: any) => !e.typeProof).map(({ name, path }: any) => ({ name, path })) })),
    edges, links, ...(reachable ? { reachable } : {}),
  };
}