import type { Input as PortableInput, Options, Parsed, Result, Issue, Span, Link, IR } from "./index.mjs";
export type * from "./index.mjs";
export { validate, compile, symbolsOf } from "./index.mjs";
/** Explicit opt-in for the bounded relative NodeNext declaration-file resolver. */
export type DeclarationResolution = "NodeNext-declarations";
export type TypeScriptProjectInput = import("./index.mjs").ProjectInput & {
  /** Supply package.json in files; the default no-option resolver remains legacy. */
  resolution?: DeclarationResolution;
};
export function resolveProject(input: TypeScriptProjectInput): import("./index.mjs").Project;

/**
 * LIRA-117 (D116): explicit compiler options for compareNativeImports. module
 * and moduleResolution are required and name one supported module system
 * (only NodeNext/NodeNext). Every other key is refused. Fixed: noEmit,
 * skipLibCheck, types: [], allowJs: false.
 */
export interface NativeCompilerOptions {
  module: "NodeNext";
  moduleResolution: "NodeNext";
  target?: "ES2022";
  /** Pinned standard library file names such as "lib.es2022.d.ts"; default ["lib.es2022.d.ts"]. */
  lib?: readonly string[];
  /** Default true. */
  strict?: boolean;
  verbatimModuleSyntax?: boolean;
  allowImportingTsExtensions?: boolean;
}
/**
 * files: .ts, .mts, .d.ts and .d.mts sources (read by the compiler and by
 * resolveProject), .lira sources (resolveProject only) and package.json files
 * (compiler only in legacy mode). Explicit resolution enables .cts/.d.cts and
 * supplies package metadata to the independently bounded virtual resolver.
 * Paths are canonical project-relative POSIX paths.
 */
export interface NativeImportsInput {
  files: Record<string, string>;
  entry?: string;
  compiler: NativeCompilerOptions;
  resolution?: DeclarationResolution;
}
export interface NativeIssue {
  origin: "api"; severity: "error"; blocking: true; message: string;
  code: "invalid-native-input" | "unsupported-native-input" | "invalid-native-path" | "path-not-canonical" | "path-collision"
    | "invalid-native-source" | "unsupported-native-file" | "invalid-package-json" | "invalid-compiler-options"
    | "missing-compiler-option" | "unsupported-compiler-option" | "unsupported-module-system";
  file?: string;
  option?: string;
}
export interface NativeDiagnostic {
  file: string | null; code: number; category: "error" | "warning" | "suggestion" | "message"; message: string;
  /** Present only when the diagnostic has a file and a start: the exact excerpt, half-open UTF-16 offsets and 1-based line and column. */
  text?: string; start?: number; end?: number; line?: number; column?: number;
}
/** A declaration span. file is null (with library) for a pinned library declaration. */
export interface NativeSpan { file: string | null; start: number; end: number; library?: string }
export type NativeStatus = "verified" | "mismatch" | "missing" | "unverified";
export interface NativeEdge {
  from: string; start: number; end: number; specifier: string;
  kind: "ImportDeclaration" | "ExportDeclaration" | "ImportEqualsDeclaration"; typeOnly: boolean;
  /** The checker's target of the specifier. diagnostics lists the codes reported on the specifier (such as 2307, 2834, 2835, 5097). */
  native: { mode: "esm" | "cjs" | null; diagnostics: number[] } & (
    | { status: "resolved"; file: string; format: "esm" | "cjs" | null }
    | { status: "ambient"; declaration: NativeSpan }
    | { status: "missing" });
  /** The resolveProject edge of the same statement, or absent when it has none. */
  virtual: { status: import("./index.mjs").ProjectEdge["status"] | "absent"; to: string | null; path: string | null; declarationOnly?: true; resolutionMode?: "esm" | "cjs"; reason?: import("./index.mjs").ProjectEdge["reason"]; packageRoot?:string; ambientModule?:import("./index.mjs").ProjectAmbientModule };
  status: NativeStatus;
  reason: null | "different-target" | "virtual-edge-unresolved" | "virtual-external" | "virtual-unsupported" | "virtual-absent"
    | "native-module-missing" | "native-ambient" | "virtual-resolution-unverified" | "different-resolution-mode";
}
export interface NativeBinding {
  from: string; name: string; imported: string | null;
  /** namespace-reexport: `export * as ns from` (D103); at is the `* as ns` clause. */
  binding: "import" | "default" | "namespace" | "reexport" | "namespace-reexport" | "import-equals"; typeOnly: boolean;
  at: Span;
  /**
   * resolved: the checker's alias target (declarations, or module for a
   * namespace); module-missing: the specifier does not resolve; export-missing:
   * the module does not export the name; alias-unresolved: it does, but the
   * alias chain reaches no declaration.
   */
  native: { state: "resolved" | "module-missing" | "export-missing" | "alias-unresolved"; declarations: NativeSpan[]; module?: string; diagnostics: number[] };
  virtual: {
    /** namespace-export: the module's export list has `ns` at the statement; module is its resolved edge target. */
    state: "linked" | "namespace-export" | "not-exported" | "type-as-value" | "edge-unresolved" | "edge-external" | "edge-unverified" | "opaque" | "ambiguous" | "cycle"
      | "unresolved" | "target-unreadable" | "unsupported" | "absent";
    to?: string; origin?: { file: string; declaration?: string; name: string };
    /** The proven declaration (origin when forwarded) with its source span, or null without one. */
    declaration?: { file: string; path: string; start: number; end: number } | null;
    module?: string; issue?: string; declarationOnly?: true; ambientModule?:import("./index.mjs").ProjectAmbientModule; ambientMember?:import("./index.mjs").ProjectAmbientMember;
  };
  status: NativeStatus;
  reason: string | null;
  /** For verified: exact span, a virtual declaration that contains exactly one of the compiler's, or the same module. */
  relation?: "exact" | "contains" | "module";
  /**
   * With relation exact or contains: the one entry of native.declarations the
   * relation is about (for an overloaded function, its implementation). The
   * other native declarations stay listed and are not claimed equal.
   */
  matched?: NativeSpan;
}
export interface NativeCounts { verified: number; mismatch: number; missing: number; unverified: number }
interface NativeImportsBase {
  issues: NativeIssue[];
}
export type NativeImports = NativeImportsBase & ({
  status: "measured";
  compiler: Required<Omit<NativeCompilerOptions, "lib">> & { lib: string[]; typescript: string;
    fixed: { noEmit: true; skipLibCheck: true; types: []; allowJs: false } };
  files: { file: string; kind: "ts" | "lira" | "package"; format?: "esm" | "cjs" | null }[];
  diagnostics: NativeDiagnostic[];
  edges: NativeEdge[];
  bindings: NativeBinding[];
  /** Native names with no virtual item (opaque or unmodeled statements). */
  nativeOnly: NativeBinding[];
  /** Virtual links from TypeScript files that match no native item. */
  virtualOnly: { from: string; at: string; name: string; to: string; binding: import("./index.mjs").ProjectLink["binding"] }[];
  /** Specifiers the compiler could not resolve in the bounded map. No link is invented for them. */
  omissions: { from: string; specifier: string; start: number; end: number; diagnostics: number[] }[];
  counts: { edges: NativeCounts; bindings: NativeCounts; nativeOnly: number; virtualOnly: number; omissions: number; diagnostics: number };
  /** Legacy: resolveProject without package.json. Explicit mode: resolveProject on the supplied full map and resolution option. */
  virtual: import("./index.mjs").Project;
} | {
  status: "refused";
  compiler: null; files: []; diagnostics: []; edges: []; bindings: []; nativeOnly: []; virtualOnly: []; omissions: [];
  counts: null; virtual: null;
});
/** LIRA-117: compare the compiler's import targets and declarations with resolveProject. Opt-in; nothing else changes. */
export function compareNativeImports(input: NativeImportsInput): NativeImports;
/** externals (LIRA-85): record names TypeScript cannot find as module.externals instead of refusing them. */
export type Input = PortableInput | { from: "ts"; source: string; moduleName?: string; externals?: boolean; sourceTrivia?: "preserve" };
export function parse(input: Input): Parsed;
export function convert(input: Input, options: Options): Result;
interface SourceUnit {
  source: string;
  ir: IR | null;
  links?: Link[];
  spans?: Record<string, Span>;
  issues: Issue[];
  diagnostics: (Span & { code: number; message: string; text: string })[];
}
export function roundTrip(source: string, moduleName?: string, options?: {sourceTrivia?: "preserve"}): {
  before: SourceUnit;
  after?: SourceUnit;
  issues: Issue[];
  errors: unknown[];
} & ({ ok: true; code: string } | { ok: false; code: null });

export const typescript: import("./plugin.mjs").BuiltinReader<"typescript">;
