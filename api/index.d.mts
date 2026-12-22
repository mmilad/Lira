import type { IR } from "./ir.mjs";
export type * from "./ir.mjs";

export interface Input { from: "lira" | "json"; source: string; moduleName?: never }
export type Target = "ts" | "py" | "lira" | "ir" | "json" | "description" | "facts" | "keywords";
/** sourceMap adds File.map for ts and py targets (LIRA-36). */
export interface Options { target: Target | readonly [Target, ...Target[]]; entry?: boolean; sourceMap?: boolean }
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
export interface ProjectIssue extends Issue { file: string; cycle?: string[]; to?: string; opaque?: string[] }
export interface ProjectModule {
  file: string; language: "lira" | "ts"; ok: boolean; ir: IR | null;
  issues: Issue[]; links: Link[]; spans: Record<string, Span>;
  exports: { name: string; path: string | null }[];
}
/** LIRA-102: lane "type" marks an `import type` edge; it is not part of the runtime graph, cycles or reachable. */
export interface ProjectEdge {
  from: string; path: string; source: string | null; to?: string;
  status: "resolved" | "external" | "missing" | "outside" | "opaque"; syntax?: string; lane?: "type";
}
/**
 * LIRA-102: a link with lane "type" comes from a type-only import; meaning is
 * what the declaration provides ("value" can be queried through typeof, "any" a namespace
 * or re-exported import). Links without lane are value links.
 */
export interface ProjectLink {
  from: string; at: string; name: string; to: string; binding: "export" | "namespace";
  imported?: string; declaration?: string; lane?: "type"; meaning?: "type" | "value" | "both" | "any";
}
export interface Project {
  ok: boolean; issues: ProjectIssue[]; modules: ProjectModule[]; edges: ProjectEdge[]; links: ProjectLink[];
  reachable?: string[];
}
export function resolveProject(input: ProjectInput): Project;

/** LIRA-75: a declaration with an id that survives unrelated edits. */
export interface SymbolInfo { id: string; kind: string; name: string; path: string; container: string | null }
export function symbolsOf(ir: IR): SymbolInfo[];
