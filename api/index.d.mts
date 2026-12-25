import type { IR } from "./ir.mjs";
export type * from "./ir.mjs";

export interface Input { from: "lira" | "json"; source: string; moduleName?: never }
export type Target = "ts" | "py" | "lira" | "ir" | "json" | "description" | "facts" | "keywords";
/** sourceMap adds File.map for ts and py targets (LIRA-36). */
export interface Options { target: Target | readonly [Target, ...Target[]]; entry?: boolean; sourceMap?: boolean; /** Exact JSON exchange envelope version; refusal if not lossless. */ documentVersion?: 1 | 2 | 3 }
export interface Span { start: number; end: number }
export interface Issue extends Partial<Span> {
  code: string;
  message: string;
  severity: "error";
  blocking: boolean;
  origin: "api" | "emitter" | "lira" | "typescript" | "python" | "json";
  target?: Target;
  path?: string;
  /** The blocking keyword, such as `py.type.int` or `ts.syntax.<Kind>`, on unsupported-output issues. */
  keyword?: string;
  line?: number;
  column?: number;
  tsCode?: number;
  kind?: string;
  rules?: string[];
}
/**
 * binding is an IR path or "external", "unresolved" or "opaque". LIRA-113:
 * a function with overload signatures binds to its implementation; with no
 * implementation in the file (declare function, or TS2391) it is "signature".
 */
export interface Link { at: string; name: string; binding: string; capture: boolean }
/**
 * One generated range (half-open UTF-16 offsets into File.code) and the IR
 * path of the innermost node that produced it. source is the input range of
 * that node or of its nearest ancestor with a recorded range (source.path).
 * Lira input records declarations and statements; TypeScript input records
 * expressions as well. Output with no entry is synthetic (helpers, headers).
 */
export interface MapEntry extends Span { path: string; source?: Span & { path: string } }
export interface File { name: string; target: Target; code: string; map?: MapEntry[] }
export interface Unit {
  issues: Issue[];
  links: Link[];
  spans: Record<string, Span>;
  source?: string;
  jsonSource?: string;
}
export type Parsed = Unit & ({ ok: true; ir: IR } | { ok: false; ir: null });
export type Result = Unit & ({ ok: true; ir: IR; files: [File, ...File[]] }
  | { ok: false; ir: IR | null; files: File[] });
export function parse(input: Input): Parsed;
export function validate(ir: unknown): Parsed;
export function convert(input: Input, options: Options): Result;
export function compile(ir: IR, options: Options): Result;

/** LIRA-28: an explicit file map. Paths are project-relative POSIX paths; nothing else is read. */
export interface ProjectInput { files: Record<string, string>; entry?: string }
/**
 * path is set when the issue has an IR location in file; invalid-project-path,
 * unreadable-module and missing-entry have none. import-unverified names the
 * imported module (to) and the IR paths of its opaque export text (opaque).
 */
export interface ProjectIssue extends Issue {
  file: string; cycle?: string[]; to?: string; opaque?: string[];
  /**
   * LIRA-103: why an import-unverified through re-exports is not proven: cycle
   * (also sets cycle), unresolved (a hop's module or name is missing, external
   * or unreadable; that hop has its own issue) or opaque (opaque export text in
   * a deeper module; opaque is set only for the imported module itself).
   */
  reason?: "cycle" | "unresolved" | "opaque" | "outside-resolution-subset" | "package-entry-unmodeled" | "declaration-unreadable" | "declaration-not-module" | "esm-extension-required";
}
export interface ProjectModule {
  file: string; language: "lira" | "ts"; ok: boolean; ir: IR | null;
  issues: Issue[]; links: Link[]; spans: Record<string, Span>;
  exports: { name: string; path: string | null }[];
  /** Explicit NodeNext-declarations mode: a declaration source, not a runtime module. */
  declarationOnly?: true;
}
/**
 * LIRA-102: lane "type" marks an `import type` (LIRA-103: or `export type { } from`)
 * edge; it is not part of the runtime graph, cycles or reachable. path is the
 * import or re-export statement (LIRA-104/105: also star and namespace
 * re-exports; `export type *` and `export type * as ns` are type edges).
 */
/** Actual compiler-proven opaque ambient module root. The member span has no fabricated IR child path. */
export interface ProjectAmbientModule extends Span { file:string; path:string; opaque:true }
export interface ProjectAmbientMember extends Span { file:string }
export interface ProjectEdge {
  from: string; path: string; source: string | null; to?: string;
  status: "resolved" | "external" | "missing" | "outside" | "opaque" | "unverified"; syntax?: string; lane?: "type";
  /** Explicit NodeNext-declarations mode only. This edge has a declaration endpoint, not an actual runtime dependency. */
  declarationOnly?: true;
  resolutionMode?: "esm" | "cjs";
  reason?: "esm-extension-required" | "outside-resolution-subset" | "package-entry-unmodeled" | "declaration-unreadable" | "declaration-not-module" | "package-map-unverified" | "package-specifier-unverified" | "package-target-ambiguous" | "package-exports-unverified" | "package-target-unverified" | "package-export-unresolved" | "ambient-module-unverified";
  packageRoot?:string; ambientModule?:ProjectAmbientModule;
}
/**
 * LIRA-102: a link with lane "type" comes from a type-only import; meaning is
 * what the declaration provides ("value" can be queried through typeof, "any" a namespace
 * or re-exported import). Links without lane are value links.
 * LIRA-103: binding "reexport" is an item of `export { } from`; it binds no
 * local name. to and declaration are the first hop. When that hop forwards
 * the name (a re-exported import or a named re-export), origin is the proven
 * declaration and via lists each forwarding hop, starting with to/declaration.
 * LIRA-104: through `export * from`, the hop path is the star statement.
 * LIRA-106: `import type D from` links D (lane "type", imported "default") to
 * the default declaration: `export { X as default }`, or an `export default`
 * class, interface or function statement (kept as opaque text, its path is
 * the statement). Such opaque defaults prove nothing for value imports.
 * LIRA-105: a name defined by `export * as ns from` (or `export type * as ns
 * from`) has namespaceModule, the module whose namespace object it names.
 * Its declaration (or origin.declaration) is the defining export statement,
 * not a declaration in namespaceModule; no member of the namespace is linked.
 */
export interface ProjectLink {
  from: string; at: string; name: string; to: string; binding: "export" | "namespace" | "reexport";
  imported?: string; declaration?: string; lane?: "type"; meaning?: "type" | "value" | "both" | "any";
  origin?: { file: string; declaration?: string; name: string };
  via?: { file: string; path: string }[];
  namespaceModule?: string;
  /** Explicit NodeNext-declarations mode: a declaration-only source, target or forwarding hop; lane remains syntactic. */
  declarationOnly?: true;
  ambientModule?:ProjectAmbientModule; ambientMember?:ProjectAmbientMember;
}
export interface Project {
  ok: boolean; issues: ProjectIssue[]; modules: ProjectModule[]; edges: ProjectEdge[]; links: ProjectLink[];
  reachable?: string[];
}
export function resolveProject(input: ProjectInput): Project;

/** LIRA-75: a declaration with an id that survives unrelated edits. */
export interface SymbolInfo { id: string; kind: string; name: string; path: string; container: string | null }
export function symbolsOf(ir: IR): SymbolInfo[];
