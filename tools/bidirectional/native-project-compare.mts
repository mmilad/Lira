// Compiler comparison of virtual project import links.
import { ts } from "./platform.mts";
import { DECLARATION_RESOLUTION } from "../project.mts";
import { ROOT, LIB, key, INPUT_KEYS, refusal, kindOf, checkFiles, checkCompiler, projectCompiler, projectDiagnostics, formatName, countBy } from "./native-project-host.mts";

/**
 * resolve: the public resolveProject of the TypeScript entry.
 * input: { files, entry?, compiler: { module, moduleResolution, target?, lib?, strict?, verbatimModuleSyntax?, allowImportingTsExtensions? } }
 */
export function compareNativeImports(resolve: any, input: any): any {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw TypeError("Expected { files, entry?, compiler: { module, moduleResolution } }");
  const issues: any[] = [];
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
  const kinds = new Map(accepted.map((f: any) => [f, kindOf(f,declarationMode)]));
  const tsFiles = accepted.filter((f: any) => kinds.get(f) === "ts");
  // The virtual side is the project resolver; relative policy is independent,
  // while explicit bare declaration target selection uses a second fixed
  // compiler program over these supplied bytes. Only explicit mode forwards metadata.
  const virtualInput: any = { files: Object.fromEntries(accepted.filter((f: any) => declarationMode || kinds.get(f) !== "package").map((f: any) => [f, input.files[f]])),...(declarationMode?{resolution:DECLARATION_RESOLUTION}:{}) };
  if (input.entry !== undefined) virtualInput.entry = input.entry;
  const virtual = resolve(virtualInput);

  const { program, checker } = projectCompiler(accepted, kinds, input.files, tsFiles, compiler);

  // Native diagnostics, kept apart from the virtual graph.
  const diagnostics = projectDiagnostics(program, tsFiles);
  const within = (file: any, start: any, end: any) => diagnostics.filter((d: any) => d.file === file && d.start >= start && d.end <= end).map((d: any) => d.code);
  const span = (n: any) => {
    const name = n.getSourceFile().fileName, file = key(name);
    return { file, start: n.getStart(), end: n.end, ...(file === null && name.startsWith(LIB) ? { library: name.slice(LIB.length) } : {}) };
  };

  const moduleOf = (file: any) => virtual.modules.find((m: any) => m.file === file);
  const spanOf = (file: any, path: any) => moduleOf(file)?.spans?.[path] ?? null;
  const edges: any[] = [], bindings: any[] = [], nativeOnly: any[] = [], matchedLinks = new Set();

  // The checker's target of one module specifier: the source file it binds
  // to, an ambient module declaration, or nothing.
  const nativeEdge = (sf: any, specifier: any) => {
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

  const edgeStatus = (native: any, v: any) => {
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
  const nativeBinding = (nameNode: any, rangeNode: any, imported: any, edge: any) => {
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
  const edgeState = (vEdge: any) => vEdge.status === "absent" ? { state: "absent" } : vEdge.status === "opaque" ? { state: "unsupported" }
    : vEdge.status === "missing" || vEdge.status === "outside" ? { state: "edge-unresolved" }
    : vEdge.status === "external" ? { state: "edge-external" } : vEdge.status === "unverified" ? {state:"edge-unverified"} : null;
  // `export * as ns from "./m.js"` (D103): the module exports ns at the
  // statement and its `* as ns` clause is recorded at /namespace; ns names
  // the resolved module. It binds no link, so it is read from the module's
  // export list and its edge, never guessed.
  const virtualNamespaceExport = (from: any, vEdge: any, name: any, startOfClause: any) => {
    const early = edgeState(vEdge);
    if (early) return early;
    if (spanOf(from, `${vEdge.path}/namespace`)?.start !== startOfClause) return { state: "absent" };
    if (!moduleOf(from).exports.some((e: any) => e.name === name && e.path === vEdge.path)) return { state: "absent" };
    if (!moduleOf(vEdge.to)?.ir) return { state: "target-unreadable" };
    return { state: "namespace-export", module: vEdge.to };
  };
  const virtualBinding = (from: any, vEdge: any, itemPath: any, startOfName: any, namespace: any) => {
    const early = edgeState(vEdge);
    if (early) return early;
    if (!namespace && spanOf(from, itemPath)?.start !== startOfName) return { state: "absent" };
    const link = virtual.links.find((l: any) => l.from === from && (namespace ? l.binding === "namespace" && l.at === vEdge.path : l.binding !== "namespace" && l.at === itemPath));
    if (link) {
      matchedLinks.add(link);
      if (link.binding === "namespace") return { state: "linked", link, module: link.to };
      if (link.namespaceModule) return { state: "linked", link, module: link.namespaceModule };
      if(link.ambientMember)return {state:"linked",link,ambientMember:link.ambientMember,ambientModule:link.ambientModule};
      const file = link.origin ? link.origin.file : link.to, path = link.origin ? link.origin.declaration : link.declaration;
      const at = path ? spanOf(file, path) : null;
      return { state: "linked", link, declaration: at ? { file, path, start: at.start, end: at.end } : null };
    }
    const issue = virtual.issues.find((i: any) => i.file === from && i.path === itemPath && /^import-(not-exported|unverified|type-as-value)$/.test(i.code));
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
  const bindingStatus = (n: any, v: any) => {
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
      const exact = n.declarations.find((x: any) => x.file === d.file && x.start === d.start && x.end === d.end);
      if (exact) return ["verified", null, "exact", exact];
      // Source containment: the virtual declaration (such as a whole
      // `export const` statement) encloses exactly one compiler declaration.
      const inside = n.declarations.filter((x: any) => x.file === d.file && d.start <= x.start && x.end <= d.end);
      if (inside.length === 1) return ["verified", null, "contains", inside[0]];
      if (inside.length > 1) return ["unverified", "ambiguous-containment", null];
      return ["mismatch", "different-declaration", null];
    }
    if (v.state === "not-exported") return n.state === "resolved" ? ["mismatch", "virtual-not-exported", null] : ["missing", nativeReason, null];
    if (v.state === "edge-unresolved") return n.state === "resolved" ? ["mismatch", "virtual-edge-unresolved", null] : ["missing", nativeReason, null];
    if (v.state === "edge-external") return n.state === "resolved" ? ["unverified", "virtual-external", null] : ["missing", nativeReason, null];
    const reason = ({ unresolved: "virtual-unresolved-hop" } as any)[v.state] ?? "virtual-" + v.state;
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
      const inside = (s: any) => s && s.start >= start && s.end <= statement.end;
      const vFound = virtual.edges.find((e: any) => e.from === from && inside(spanOf(from, e.path)));
      const vEdge = vFound ? { status: vFound.status, to: vFound.to ?? null, path: vFound.path, ...(vFound.declarationOnly?{declarationOnly:true}:{}), ...(vFound.resolutionMode?{resolutionMode:vFound.resolutionMode}:{}), ...(vFound.reason?{reason:vFound.reason}:{}),...(vFound.packageRoot?{packageRoot:vFound.packageRoot}:{}),...(vFound.ambientModule?{ambientModule:vFound.ambientModule}:{}) } : { status: "absent", to: null, path: null };
      const edge = nativeEdge(sf, specifier);
      const typeOnly = ts.isImportDeclaration(statement) ? !!statement.importClause?.isTypeOnly : !!statement.isTypeOnly;
      const [status, reason] = edgeStatus(edge.native, vEdge);
      edges.push({ from, start, end: statement.end, specifier: specifier.text, kind: ts.SyntaxKind[statement.kind], typeOnly,
        native: edge.native, virtual: vEdge, status, reason });

      const items: any[] = [];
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
        if (named && ts.isNamedImports(named)) named.elements.forEach((e: any, k: any) => items.push({ node: e.name, imported: (e.propertyName ?? e.name).text, index: k+(mixed?1:0), at: e, binding: "import", typeOnly: e.isTypeOnly }));
      } else if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        statement.exportClause.elements.forEach((e: any, k: any) => items.push({ node: e.name, imported: (e.propertyName ?? e.name).text, index: k, at: e, binding: "reexport", typeOnly: e.isTypeOnly }));
      } else if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamespaceExport(statement.exportClause)) {
        // `export * as ns from`: one exported name for the whole module (D103); its range is `* as ns`.
        items.push({ node: statement.exportClause.name, at: statement.exportClause, imported: null, binding: "namespace-reexport" });
      } else if (importEquals) items.push({ node: statement.name, imported: null, namespace: true, binding: "import-equals" });

      for (const item of items) {
        const n: any = nativeBinding(item.node, item.at ?? item.node, item.imported, edge);
        // The item span is the whole specifier (`a as b`) for named items, as in resolveProject.
        const itemStart = (item.at ?? item.node).getStart();
        const itemPath = vEdge.path && item.index !== undefined ? `${vEdge.path}/items/${item.index}` : null;
        const v: any = item.binding === "import-equals" ? { state: vEdge.status === "absent" ? "absent" : "unsupported" }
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

  const virtualOnly = virtual.links.filter((l: any) => !matchedLinks.has(l) && kinds.get(l.from) === "ts")
    .map((l: any) => ({ from: l.from, at: l.at, name: l.name, to: l.to, binding: l.binding }));
  const omissions = edges.filter((e: any) => e.native.status === "missing")
    .map((e: any) => ({ from: e.from, specifier: e.specifier, start: e.start, end: e.end, diagnostics: e.native.diagnostics }));
  const files = accepted.map((file: any) => {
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
