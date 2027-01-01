import { createAPI } from "./conversion.mts";
import { resolveProject as resolve } from "../tools/project.mjs";
import { symbolsOf as symbols } from "../tools/symbols.mjs";
import type { IR } from "./ir.mts";

export type { IR } from "./ir.mts";
export type * from "./ir.mts";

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
export interface Link { at: string; name: string; binding: string; capture: boolean }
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

const api = createAPI();
export const parse = (input: Input): Parsed => api.parse(input) as Parsed;
export const validate = (ir: unknown): Parsed => api.validate(ir as { module?: unknown }) as Parsed;
export const convert = (input: Input, options: Options): Result => api.convert(input, options) as Result;
export const compile = (ir: IR, options: Options): Result => api.compile(ir, options) as Result;

/** LIRA-28: an explicit file map. Paths are project-relative POSIX paths; nothing else is read. */
export interface ProjectInput { files: Record<string, string>; entry?: string }
export interface ProjectIssue extends Issue {
  file: string; cycle?: string[]; to?: string; opaque?: string[];
  reason?: "cycle" | "unresolved" | "opaque" | "outside-resolution-subset" | "package-entry-unmodeled" | "declaration-unreadable" | "declaration-not-module" | "esm-extension-required";
}
export interface ProjectModule {
  file: string; language: "lira" | "ts"; ok: boolean; ir: IR | null;
  issues: Issue[]; links: Link[]; spans: Record<string, Span>;
  exports: { name: string; path: string | null }[];
  declarationOnly?: true;
}
export interface ProjectAmbientModule extends Span { file: string; path: string; opaque: true }
export interface ProjectAmbientMember extends Span { file: string }
export interface ProjectEdge {
  from: string; path: string; source: string | null; to?: string;
  status: "resolved" | "external" | "missing" | "outside" | "opaque" | "unverified"; syntax?: string; lane?: "type";
  declarationOnly?: true;
  resolutionMode?: "esm" | "cjs";
  reason?: "esm-extension-required" | "outside-resolution-subset" | "package-entry-unmodeled" | "declaration-unreadable" | "declaration-not-module" | "package-map-unverified" | "package-specifier-unverified" | "package-target-ambiguous" | "package-exports-unverified" | "package-target-unverified" | "package-export-unresolved" | "ambient-module-unverified";
  packageRoot?: string; ambientModule?: ProjectAmbientModule;
}
export interface ProjectLink {
  from: string; at: string; name: string; to: string; binding: "export" | "namespace" | "reexport";
  imported?: string; declaration?: string; lane?: "type"; meaning?: "type" | "value" | "both" | "any";
  origin?: { file: string; declaration?: string; name: string };
  via?: { file: string; path: string }[];
  namespaceModule?: string;
  declarationOnly?: true;
  ambientModule?: ProjectAmbientModule; ambientMember?: ProjectAmbientMember;
}
export interface Project {
  ok: boolean; issues: ProjectIssue[]; modules: ProjectModule[]; edges: ProjectEdge[]; links: ProjectLink[];
  reachable?: string[];
}
/** LIRA-28: resolve imports between the .lira files of an explicit file map. */
export const resolveProject = (input: ProjectInput): Project => resolve({ lira: parse }, input) as Project;

/** LIRA-75: a declaration with an id that survives unrelated edits. */
export interface SymbolInfo { id: string; kind: string; name: string; path: string; container: string | null }
export const symbolsOf = (ir: IR): SymbolInfo[] => symbols(ir) as SymbolInfo[];
