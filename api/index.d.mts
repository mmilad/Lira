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
