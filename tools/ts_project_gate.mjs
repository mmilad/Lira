#!/usr/bin/env node
// Frozen TypeScript project gate (LIRA-100, umbrella LIRA-99). A measurement,
// not a readiness claim. For each slice of a manifest it:
// - verifies every file against its pinned git blob SHA-1 (fetched only by
//   the explicit `fetch` command, from raw.githubusercontent.com at the
//   exact commit; `measure` reads only the cache paths the manifest names);
// - compiles the explicit file map with a read-only TypeScript 5.9.3 host
//   (strict, NodeNext, explicit libs, a synthetic package.json with the
//   manifest's package type, no disk, no node_modules, no @types, no emit);
// - reads each file with Lira (tools/ts_directive_gate.mjs evaluate) and
//   reports modeled/opaque/refused files, declaration/statement/expression/
//   type keyword counts, top opaque families, raw AST shape and the strict
//   single-file round trip separately;
// - compiles the project again with each file replaced by its checked
//   TypeScript output and compares project diagnostics raw ([file, code,
//   message, excerpt]) and canonically (compiler.mjs diagnosticIdentity),
//   with multiplicity and exact spans;
// - compares the native module graph and import bindings with Lira's
//   resolveProject edges and links, and classifies unresolved specifiers as
//   intentionally omitted (manifest) or unexpected;
// - LIRA-117: reports compareNativeImports (nativeEvidence: the checker's
//   actual targets and declaration spans per edge and item against the
//   virtual links), separately from graphRoundTrip (virtual graph stability).
// No user source is executed. Usage:
//   node tools/ts_project_gate.mjs fetch <manifest> --cache <dir>
//   node tools/ts_project_gate.mjs measure <manifest> --cache <dir> [--slice id]
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { resolveProject, compareNativeImports } from "@mmilad/lira/typescript";
import { ts, readLib } from "./bidirectional/platform.mjs";
import { compileUnit, diagnostic, diagnosticIdentity } from "./bidirectional/compiler.mjs";
import { mixedRuntimeDefaultImport, provedMixedRuntimeDefaultImport, ordinaryRuntimeDefaultImport, provedRuntimeDefaultImport } from "./bidirectional/native-projections.mjs";
import { keywordsOf, isOpaqueKeyword } from "./keywords.mjs";
import { evaluate } from "./ts_directive_gate.mjs";

// ---- Manifest, fetch and verification ----

export const gitBlobSha = bytes => createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes])).digest("hex");
export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const HEX40 = /^[0-9a-f]{40}$/;
const safePath = p => typeof p === "string" && /^[\w.-]+(\/[\w.-]+)*$/.test(p) && !p.split("/").some(s => s === "." || s === "..");

export function checkManifest(manifest) {
  const fail = message => { throw Error("Invalid manifest: " + message); };
  if (manifest?.version !== 1 || !Array.isArray(manifest.slices)) fail("expected { version: 1, slices: [...] }");
  const ids = new Set();
  for (const s of manifest.slices) {
    if (typeof s.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(s.id) || ids.has(s.id)) fail("slice ids must be unique lowercase slugs");
    ids.add(s.id);
    if (!/^[\w.-]+\/[\w.-]+$/.test(s.repository ?? "")) fail(`${s.id}: repository must be owner/name`);
    if (!HEX40.test(s.commit ?? "")) fail(`${s.id}: commit must be a full 40-character SHA`);
    if (!s.license?.spdx || !safePath(s.license.path) || !HEX40.test(s.license.gitBlob ?? "")) fail(`${s.id}: license needs SPDX, path and pinned blob`);
    if (!["module", "commonjs"].includes(s.compiler?.packageType)) fail(`${s.id}: compiler.packageType must be module or commonjs`);
    if (!Array.isArray(s.compiler.lib) || !s.compiler.lib.every(l => /^lib\.[\w.]+\.d\.ts$/.test(l))) fail(`${s.id}: compiler.lib must list lib.*.d.ts names`);
    if (!Array.isArray(s.files) || !s.files.length) fail(`${s.id}: files must be a non-empty list`);
    for (const f of s.files) {
      if (!safePath(f.path) || !/\.m?ts$/.test(f.path)) fail(`${s.id}: ${f.path} must be a relative .ts or .mts path`);
      if (!HEX40.test(f.gitBlob ?? "")) fail(`${s.id}: ${f.path} gitBlob must be a 40-character SHA`);
      if (!/^[0-9a-f]{64}$/.test(f.sha256 ?? "")) fail(`${s.id}: ${f.path} sha256 must have 64 hex digits`);
      if (!Number.isInteger(f.bytes) || f.bytes <= 0) fail(`${s.id}: ${f.path} bytes must be a positive integer`);
    }
    if (!Array.isArray(s.omitted) || !s.omitted.every(o => typeof o.from === "string" && typeof o.specifier === "string" && typeof o.reason === "string"))
      fail(`${s.id}: omitted entries need from, specifier and reason`);
  }
  return manifest;
}

export const rawUrl = (slice, file) => `https://raw.githubusercontent.com/${slice.repository}/${slice.commit}/${file}`;
const cachePath = (cache, slice, file) => path.join(cache, slice.id, slice.commit, ...file.split("/"));

async function networkBytes(url) {
  const response = await fetch(url, { redirect: "error" });
  if (!response.ok) throw Error(`${url}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

// A pinned file must match its blob SHA-1 and, when the manifest records
// them, its byte count and SHA-256.
function verification(slice, file, bytes) {
  const blob = gitBlobSha(bytes), digest = sha256(bytes);
  const matches = file.gitBlob === blob && (file.bytes == null || file.bytes === bytes.length) && (file.sha256 == null || file.sha256 === digest);
  const status = file.gitBlob === null ? "unpinned" : matches ? "verified" : "mismatch";
  return { path: file.path, status, gitBlob: blob, expected: file.gitBlob, bytes: bytes.length, sha256: digest };
}

// fetchBytes is injectable so tests never touch the network.
export async function fetchSlice(slice, { fetchBytes = networkBytes, write = null } = {}) {
  const out = [];
  for (const file of [{ ...slice.license, license: true }, ...slice.files]) {
    const bytes = await fetchBytes(rawUrl(slice, file.path));
    const verify = verification(slice, { gitBlob: null, ...file }, bytes);
    if (verify.status === "verified") write?.(file.path, bytes);
    out.push({ ...verify, ...(file.license ? { license: slice.license.spdx } : {}) });
  }
  return out;
}

// readBytes(path) returns the bytes of one manifest file. Text is decoded
// strictly as UTF-8 and kept exactly (including a BOM).
export function loadSlice(slice, readBytes) {
  const sources = [];
  const checks = slice.files.map(f => {
    try {
      const bytes = Buffer.from(readBytes(f.path));
      const check = verification(slice, f, bytes);
      sources.push([f.path, bytes]);
      return check;
    } catch (e) {
      return { path: f.path, status: "unreadable", reason: e.code ?? "missing data" };
    }
  });
  const refused = checks.filter(c => c.status !== "verified");
  if (refused.length) return { files: null, verification: checks, refused };
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const files = Object.fromEntries(sources.map(([file, bytes]) => [file, decoder.decode(bytes)]));
  return { files, verification: checks, refused: [] };
}
// ---- Read-only project compiler ----

const ROOT = "/project/", LIB = "/typescript-lib/";
const key = name => name.startsWith(ROOT) ? name.slice(ROOT.length) : name;

export function compileProject(files, { packageType = "module", lib = ["lib.es2022.d.ts"], verbatimModuleSyntax = false } = {}) {
  const options = {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true, noEmit: true, skipLibCheck: true, types: [], lib, allowJs: false, verbatimModuleSyntax, libReplacement: false,
  };
  const texts = new Map(Object.entries(files).map(([k, v]) => [ROOT + k, v]));
  texts.set(ROOT + "package.json", JSON.stringify({ type: packageType }));
  const dirs = new Set(["/"]);
  for (const name of texts.keys()) for (let d = path.posix.dirname(name); d !== "/"; d = path.posix.dirname(d)) dirs.add(d);
  const libs = new Map();
  const read = name => {
    if (texts.has(name)) return texts.get(name);
    const base = name.startsWith(LIB) ? name.slice(LIB.length) : null;
    if (!base || !/^lib\.[\w.]+\.d\.ts$/.test(base)) return undefined;
    if (!libs.has(base)) { try { libs.set(base, readLib(base)); } catch { libs.set(base, undefined); } }
    return libs.get(base);
  };
  const sources = new Map();
  const host = {
    getSourceFile(name, version) {
      if (!sources.has(name)) { const text = read(name); sources.set(name, text === undefined ? undefined : ts.createSourceFile(name, text, version, true)); }
      return sources.get(name);
    },
    getDefaultLibFileName: () => LIB + "lib.d.ts",
    writeFile() { throw Error("The project gate cannot write files"); },
    getCurrentDirectory: () => ROOT.slice(0, -1), getCanonicalFileName: n => n, useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n", fileExists: n => read(n) !== undefined, readFile: n => read(n),
    directoryExists: d => dirs.has(d.replace(/\/$/, "") || "/"), getDirectories: () => [], realpath: n => n,
  };
  const program = ts.createProgram({ rootNames: Object.keys(files).map(k => ROOT + k), options, host });
  const record = d => {
    const base = diagnostic(d);
    const file = d.file ? key(d.file.fileName) : null;
    const at = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start) : null;
    const identity = d.file && texts.has(d.file.fileName) ? diagnosticIdentity(base, d.file) : JSON.stringify([base.code, base.message, base.text]);
    return { file, code: base.code, message: base.message, text: base.text, start: base.start, end: base.end,
      line: at ? at.line + 1 : null, column: at ? at.character + 1 : null, raw: JSON.stringify([file, base.code, base.message, base.text]),
      canonical: JSON.stringify([file, JSON.parse(identity)]) };
  };
  const diagnostics = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()].map(record);
  for (const name of Object.keys(files)) {
    const sf = program.getSourceFile(ROOT + name);
    diagnostics.push(...program.getSyntacticDiagnostics(sf).map(record), ...program.getSemanticDiagnostics(sf).map(record));
  }
  return { program, options, host, diagnostics, sourceFile: name => program.getSourceFile(ROOT + name) };
}

const summary = list => ({ count: list.length,
  byCode: Object.fromEntries([...list.reduce((m, d) => m.set(d.code, (m.get(d.code) ?? 0) + 1), new Map())].sort((a, b) => a[0] - b[0])),
  diagnostics: list.map(({ raw, canonical, ...d }) => d) });

function multisetDifference(left, right, field) {
  const counts = new Map();
  for (const d of right) counts.set(d[field], (counts.get(d[field]) ?? 0) + 1);
  return left.filter(d => { const n = counts.get(d[field]) ?? 0; if (!n) return true; counts.set(d[field], n - 1); return false; })
    .map(({ raw, canonical, ...d }) => d);
}
function compare(original, generated, field) {
  const onlyOriginal = multisetDifference(original, generated, field), onlyGenerated = multisetDifference(generated, original, field);
  return onlyOriginal.length || onlyGenerated.length ? { status: "changed", onlyOriginal, onlyGenerated } : { status: "equal" };
}

// ---- Native graph and bindings ----

function nativeGraph(project, files) {
  const checker = project.program.getTypeChecker();
  const edges = [], bindings = [];
  const span = n => ({ file: key(n.getSourceFile().fileName), start: n.getStart(), end: n.end });
  for (const from of Object.keys(files)) {
    const sf = project.sourceFile(from);
    let localDefaults;
    function runtimeDefaultClause(statement){
      if(!ordinaryRuntimeDefaultImport(ts,statement)&&!mixedRuntimeDefaultImport(ts,statement))return false;
      // Match the native single-unit admission, not Lira's virtual graph.
      // The target below still comes solely from the actual project checker.
      // Recovered/ambiguous local imports remain outside this legacy list.
      if(!localDefaults){
        const local=compileUnit(sf.text);
        localDefaults=new Set(local.syntax.length?[]:local.file.statements.filter(n=>ts.isImportDeclaration(n)&&(provedRuntimeDefaultImport(ts,n,local.checker,local.diagnostics)||provedMixedRuntimeDefaultImport(ts,n,local.checker,local.diagnostics))).map(n=>n.getStart(local.file)));
      }
      return localDefaults.has(statement.getStart(sf));
    }
    for (const statement of sf.statements) {
      if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) || !statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      const specifier = statement.moduleSpecifier;
      const mode = ts.getModeForUsageLocation(sf, specifier, project.options);
      const resolved = ts.resolveModuleName(specifier.text, ROOT + from, project.options, project.host, undefined, undefined, mode).resolvedModule;
      const inProject = resolved && resolved.resolvedFileName.startsWith(ROOT) ? key(resolved.resolvedFileName) : null;
      const typeOnly = ts.isImportDeclaration(statement) ? !!statement.importClause?.isTypeOnly : statement.isTypeOnly;
      edges.push({ from, start: statement.getStart(), end: statement.end, specifier: specifier.text, kind: ts.SyntaxKind[statement.kind], typeOnly,
        native: inProject ?? (resolved ? "outside-map" : null) });
      // LIRA-103: named re-export items are bindings too; the compiler
      // resolves their alias chain to the final declarations.
      const reexport = ts.isExportDeclaration(statement);
      // LIRA-106 / LIRA-274: existing type-only default and the bounded
      // ordinary runtime default use the compiler's actual alias target.
      const clause = reexport ? null : statement.importClause;
      if (clause?.name && ((!clause.namedBindings&&clause.isTypeOnly) || runtimeDefaultClause(statement))) {
        const symbol = checker.getSymbolAtLocation(clause.name);
        const target = symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : null;
        bindings.push({ from, name: clause.name.text, imported: "default", at: { start: clause.name.getStart(), end: clause.name.end },
          typeOnly: !!clause.isTypeOnly, declarations: (target?.declarations ?? []).map(span) });
      }
      const named = reexport ? statement.exportClause : statement.importClause?.namedBindings;
      if (!named || !(reexport ? ts.isNamedExports(named) : ts.isNamedImports(named))) continue;
      for (const element of named.elements) {
        const symbol = checker.getSymbolAtLocation(element.name);
        const target = symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : null;
        // LIRA-105: through `export * as ns`, the alias chain ends at a module symbol (its source file).
        const moduleFile = target && target.flags & ts.SymbolFlags.ValueModule ? target.declarations?.find(ts.isSourceFile) : null;
        bindings.push({ from, name: element.name.text, imported: (element.propertyName ?? element.name).text, at: { start: element.getStart(), end: element.end },
          typeOnly: typeOnly || element.isTypeOnly, declarations: (target?.declarations ?? []).map(span), ...(reexport ? { binding: "reexport" } : {}),
          ...(moduleFile ? { module: key(moduleFile.fileName) } : {}) });
      }
    }
  }
  return { edges, bindings };
}

function graphReport(files, project, omitted) {
  const native = nativeGraph(project, files);
  const lira = resolveProject({ files });
  const moduleOf = file => lira.modules.find(m => m.file === file);
  const spanOf = (file, at) => moduleOf(file)?.spans?.[at] ?? null;
  const edges = native.edges.map(e => {
    const l = lira.edges.find(x => x.from === e.from && spanOf(x.from, x.path)?.start === e.start);
    const liraTo = l ? (l.to ?? null) : null, status = l?.status ?? "absent";
    const parity = status === "opaque" ? "lira-unsupported" : status === "absent" ? "lira-absent"
      : e.native && e.native !== "outside-map" ? (liraTo === e.native ? "equal" : "different")
      : status === "resolved" ? "different" : "equal-unresolved";
    return { ...e, lira: { status, to: liraTo, path: l?.path ?? null }, parity };
  });
  const issueList = code => lira.issues.filter(i => i.code === code).map(i => ({ file: i.file, path: i.path ?? null, span: i.path ? spanOf(i.file, i.path) : null, message: i.message }));
  // LIRA-103: a forwarded link is compared at its origin, like the compiler's alias resolution.
  const bindings = lira.links.filter(l => l.binding === "export" || l.binding === "reexport").map(l => {
    const at = spanOf(l.from, l.at);
    const file = l.origin ? l.origin.file : l.to, path = l.origin ? l.origin.declaration : l.declaration;
    const declaration = path ? spanOf(file, path) : null;
    const n = native.bindings.find(b => b.from === l.from && at && b.at.start === at.start);
    const decl = declaration && { file, ...declaration };
    // LIRA-105: a namespace link is compared by the module it names, not by a declaration span.
    const parity = !n ? "native-absent" : l.namespaceModule ? (n.module === l.namespaceModule ? "exact" : "different")
      : !decl ? "lira-no-declaration"
      : n.declarations.some(d => d.file === decl.file && d.start === decl.start && d.end === decl.end) ? "exact"
      : n.declarations.some(d => d.file === decl.file && decl.start <= d.start && d.end <= decl.end) ? "contains" : "different";
    return { from: l.from, name: l.name, imported: l.imported, at, lira: decl, native: n?.declarations ?? null, parity,
      ...(l.lane ? { lane: l.lane, meaning: l.meaning } : {}), ...(l.binding === "reexport" ? { binding: "reexport" } : {}),
      ...(l.via ? { via: l.via.map(v => v.file) } : {}),
      ...(l.namespaceModule ? { namespaceModule: l.namespaceModule, nativeModule: n?.module ?? null } : {}) };
  });
  const nativeOnly = native.bindings.filter(b => !bindings.some(x => x.from === b.from && x.at?.start === b.at.start));
  const unresolved = edges.filter(e => !e.native);
  const listed = o => unresolved.some(e => e.from === o.from && e.specifier === o.specifier);
  return {
    edges, bindings, nativeOnly,
    resolverIdentity: { edges: lira.edges, links: lira.links, issues: lira.issues.map(i => [i.code, i.file, i.path ?? null, i.to ?? null, i.blocking]) },
    counts: { edges: edges.length, parity: Object.fromEntries([...edges.reduce((m, e) => m.set(e.parity, (m.get(e.parity) ?? 0) + 1), new Map())].sort()),
      bindings: Object.fromEntries([...bindings.reduce((m, b) => m.set(b.parity, (m.get(b.parity) ?? 0) + 1), new Map())].sort()) },
    lira: { missing: issueList("import-missing"), unverified: issueList("import-unverified"), unsupported: issueList("unsupported-import"),
      notExported: issueList("import-not-exported"), outside: issueList("import-outside-project"),
      ambiguous: { count: null, status: "unmeasured", note: "resolveProject has no ambiguity outcome; disagreements with the compiler are edges with parity different" } },
    omitted: {
      supplied: Object.keys(files).sort(),
      intentional: unresolved.filter(e => omitted.some(o => o.from === e.from && o.specifier === e.specifier))
        .map(e => ({ from: e.from, specifier: e.specifier, reason: omitted.find(o => o.from === e.from && o.specifier === e.specifier).reason })),
      unexpected: unresolved.filter(e => !omitted.some(o => o.from === e.from && o.specifier === e.specifier)).map(e => ({ from: e.from, specifier: e.specifier, start: e.start, end: e.end })),
      stale: omitted.filter(o => !listed(o)),
    },
  };
}

// ---- Lira coverage ----

// LIRA-118/119: native chains and type tests are expressions, like the opaque roots they replace.
const EXPRESSION = /^(expr\.|builtin\.|ts\.call\.ordinary$|ts\.lambda$|ts\.chain$|ts\.typeof$|ts\.instanceof$)/;
// Categories follow the IR path: any type or returns segment is a type
// position; op nodes are declarations at module or member level (and every
// decl/mod/rel keyword), statements below; parameters count as declarations.
export function categoryOf({ keyword, path: at }, ir) {
  const segments = at.split("/").slice(1);
  if (keyword.startsWith("type.") || keyword.startsWith("ts.type.") || keyword === "ts.annotation.omitted" || segments.includes("type") || segments.includes("returns")) return "type";
  // Native interface members are type-only syntax; an opaque child here
  // is a type coverage gap, not an executable expression.
  if (segments[0]==="body" && ["members","heritage"].includes(segments[2]) && ir.body[segments[1]]?.op==="ts.interface") return "type";
  if (EXPRESSION.test(keyword)) return "expression";
  if (/^(decl|mod|rel)\./.test(keyword) || /^ts\.(import\.(type|default)|export\.(type|from|star|namespace))$/.test(keyword)) return "declaration";
  const node = segments.reduce((v, k) => v?.[k], ir);
  const parent = segments.at(-2);
  if (node && typeof node === "object" && "op" in node) return (segments.length === 2 && parent === "body") || parent === "members" ? "declaration" : "statement";
  if (parent === "params") return "declaration";
  return "expression";
}

function coverage(ir) {
  const categories = Object.fromEntries(["declaration", "statement", "expression", "type"].map(c => [c, { modeled: 0, opaque: 0 }]));
  const families = new Map();
  for (const entry of keywordsOf(ir)) {
    const c = categoryOf(entry, ir), opaque = isOpaqueKeyword(entry.keyword);
    categories[c][opaque ? "opaque" : "modeled"]++;
    if (opaque) families.set(`${c} ${entry.keyword}`, (families.get(`${c} ${entry.keyword}`) ?? 0) + 1);
  }
  return { categories, families };
}

// ---- Project measurement ----

export function measureProject(files, { compiler = {}, omitted = [] } = {}) {
  const names = Object.keys(files).sort();
  files = Object.fromEntries(names.map(name => [name, files[name]]));
  const original = compileProject(files, compiler);
  const generatedFiles = {}, substituted = [], perFile = [];
  const totals = Object.fromEntries(["declaration", "statement", "expression", "type"].map(c => [c, { modeled: 0, opaque: 0 }]));
  const families = new Map();
  for (const name of names) {
    const { report, ir, code } = evaluate(files[name]);
    generatedFiles[name] = code ?? files[name];
    if (code === null) substituted.push(name);
    const status = report.status === "refused" ? "refused" : report.status === "opaque" ? "opaque" : "modeled";
    const cov = ir ? coverage(ir) : null;
    if (cov) {
      for (const [c, v] of Object.entries(cov.categories)) { totals[c].modeled += v.modeled; totals[c].opaque += v.opaque; }
      for (const [k, n] of cov.families) families.set(k, (families.get(k) ?? 0) + n);
    }
    perFile.push({ file: name, status, roundTrip: report.roundTrip, nativeAst: report.nativeAst ?? null,
      singleFileRawDiagnostics: report.rawDiagnostics?.status ?? null, singleFileCanonicalDiagnostics: report.canonicalDiagnostics?.status ?? null,
      categories: cov?.categories ?? null, directives: report.directives, errors: report.errors });
  }
  const generated = compileProject(generatedFiles, compiler);
  const graph = graphReport(files, original, omitted);
  const generatedGraph = graphReport(generatedFiles, generated, omitted);
  // Offsets are deliberately not identity: each report carries its own
  // exact source or generated declaration spans. Preserve multiplicity.
  const graphIdentity = g => JSON.stringify({
    resolver: g.resolverIdentity,
    edges: g.edges.map(e => [e.from, e.specifier, e.kind, e.typeOnly, e.native, e.lira.status, e.lira.to, e.lira.path, e.parity]),
    bindings: g.bindings.map(b => [b.from, b.name, b.imported, b.lira?.file ?? null, b.native.map(d => d.file), b.parity]),
    nativeOnly: g.nativeOnly.map(b => [b.from, b.name, b.imported, b.typeOnly, b.declarations.map(d => d.file)]),
  });
  const graphEqual = graphIdentity(graph) === graphIdentity(generatedGraph);
  // LIRA-117 (D116): the checker's targets and declarations against the
  // virtual links of the original files, under the same caps (the synthetic
  // package.json included). This is measured native evidence; graphRoundTrip
  // only says the virtual graph survives regeneration.
  const { packageType = "module", lib = ["lib.es2022.d.ts"], verbatimModuleSyntax = false } = compiler;
  const nativeEvidence = compareNativeImports({
    files: { ...files, "package.json": JSON.stringify({ type: packageType }) },
    compiler: { module: "NodeNext", moduleResolution: "NodeNext", strict: true, lib, verbatimModuleSyntax },
  });
  return {
    files: perFile,
    coverage: {
      files: Object.fromEntries(["modeled", "opaque", "refused"].map(s => [s, perFile.filter(f => f.status === s).map(f => f.file)])),
      categories: totals,
      topOpaque: [...families].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 15).map(([k, n]) => ({ family: k, count: n })),
    },
    diagnostics: {
      original: summary(original.diagnostics),
      generated: summary(generated.diagnostics),
      substituted,
      raw: compare(original.diagnostics, generated.diagnostics, "raw"),
      canonical: compare(original.diagnostics, generated.diagnostics, "canonical"),
    },
    graph,
    generatedGraph,
    graphRoundTrip: { status: substituted.length ? "partial" : graphEqual ? "equal" : "changed",
      comparedMapsEqual: graphEqual, substituted },
    nativeEvidence: nativeSummary(nativeEvidence),
  };
}

// LIRA-117: the native comparison without the embedded virtual project.
function nativeSummary(e) {
  if (e.status !== "measured") return { status: e.status, issues: e.issues };
  return { status: e.status, counts: e.counts, edges: e.edges, bindings: e.bindings, nativeOnly: e.nativeOnly,
    virtualOnly: e.virtualOnly, omissions: e.omissions, diagnostics: e.diagnostics };
}

// The recordable part of nativeEvidence: per edge and binding the native
// target, the virtual answer, status and reason; exact spans for bindings.
export function nativeEvidenceSummary(report) {
  const e = report.nativeEvidence;
  if (e.status !== "measured") return { status: e.status, issues: e.issues.map(i => [i.code, i.file ?? i.option ?? null]) };
  return {
    status: e.status, counts: e.counts,
    edges: e.edges.map(x => [x.from, x.specifier, x.native.status, x.native.file ?? null, x.virtual.status, x.virtual.to, x.status, x.reason]),
    bindings: [...e.bindings, ...e.nativeOnly].map(b => [b.from, b.name, b.native.state, b.native.module ?? b.native.declarations,
      b.virtual.state, b.virtual.module ?? b.virtual.declaration ?? null, b.status, b.reason, b.relation ?? null]),
  };
}

export function measureSlice(slice, readBytes) {
  const loaded = loadSlice(slice, readBytes);
  const head = { slice: slice.id, repository: slice.repository, commit: slice.commit, license: slice.license.spdx,
    compiler: { typescript: ts.version, strict: true, module: "NodeNext", moduleResolution: "NodeNext", ...slice.compiler },
    verification: loaded.verification };
  if (!loaded.files) return { ...head, status: "unverified", refused: loaded.refused };
  return { ...head, status: "verified",
    ...measureProject(loaded.files, { compiler: slice.compiler, omitted: slice.omitted }) };
}

export function baselineSummary(report) {
  return {
    commit: report.commit,
    fileStatus: report.files.map(f => [f.file, f.status, f.roundTrip, f.nativeAst]),
    categories: report.coverage.categories,
    topOpaque: report.coverage.topOpaque,
    diagnosticParity: [report.diagnostics.original.count, report.diagnostics.generated.count,
      report.diagnostics.raw.status, report.diagnostics.canonical.status, report.diagnostics.substituted],
    graphParity: report.graphRoundTrip,
    bindings: report.graph.bindings.map(b => [b.from, b.name, b.lira, b.native, b.parity]),
    unresolved: {
      missing: report.graph.lira.missing.length,
      unverified: report.graph.lira.unverified.length,
      unsupported: report.graph.lira.unsupported.length,
      ambiguous: report.graph.lira.ambiguous.status,
      intentional: report.graph.omitted.intentional.length,
      unexpected: report.graph.omitted.unexpected.length,
      stale: report.graph.omitted.stale.length,
    },
  };
}

// ---- CLI ----

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [command, manifestPath, ...rest] = process.argv.slice(2);
  const flag = name => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
  const cache = flag("--cache");
  if (!["fetch", "measure"].includes(command) || !manifestPath || !cache) {
    throw Error("Usage: node tools/ts_project_gate.mjs fetch|measure <manifest> --cache <dir> [--slice id] [--baseline <report>]");
  }
  const manifest = checkManifest(JSON.parse(readFileSync(manifestPath, "utf8")));
  const baseline = flag("--baseline");
  const expected = baseline ? JSON.parse(readFileSync(baseline, "utf8")) : null;
  if (expected && expected.version !== 1) throw Error("Unsupported baseline version");
  const slices = manifest.slices.filter(s => !flag("--slice") || s.id === flag("--slice"));
  if (!slices.length) throw Error("No matching frozen slice");
  for (const slice of slices) {
    if (command === "fetch") {
      const write = (file, bytes) => { const to = cachePath(cache, slice, file); mkdirSync(path.dirname(to), { recursive: true }); writeFileSync(to, bytes); };
      const fetched = await fetchSlice(slice, { write });
      console.log(JSON.stringify({ slice: slice.id, fetched }));
      if (fetched.some(file => file.status !== "verified")) process.exitCode = 1;
    } else {
      const report = measureSlice(slice, file => readFileSync(cachePath(cache, slice, file)));
      console.log(JSON.stringify(report));
      if (report.status !== "verified") process.exitCode = 1;
      else if (expected) {
        // LIRA-117: native evidence is compared only once it is recorded
        // under nativeEvidence; the rest of the snapshot is compared as before.
        const { nativeEvidence: recorded, ...rest } = expected.slices[slice.id] ?? {};
        if (JSON.stringify(rest) !== JSON.stringify(baselineSummary(report))) {
          console.error(slice.id + ": changed from the recorded measurement baseline");
          process.exitCode = 1;
        }
        if (recorded === undefined) console.error(slice.id + ": native evidence measured but not recorded: " + JSON.stringify(nativeEvidenceSummary(report)));
        else if (JSON.stringify(recorded) !== JSON.stringify(nativeEvidenceSummary(report))) {
          console.error(slice.id + ": native evidence changed from the recorded baseline");
          process.exitCode = 1;
        }
      }
    }
  }
}
