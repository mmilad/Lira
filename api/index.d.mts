import type { IR } from "./ir.mjs";
export type * from "./ir.mjs";

export interface Input { from: "lira" | "json"; source: string; moduleName?: never }
export type Target = "ts" | "py" | "lira" | "ir" | "json" | "description" | "facts" | "keywords";
export interface Options { target: Target | readonly [Target, ...Target[]]; entry?: boolean }
export interface Span { start: number; end: number }
export interface Issue extends Partial<Span> {
  code: string;
  message: string;
  severity: "error";
  blocking: boolean;
  origin: "api" | "emitter" | "lira" | "typescript" | "json";
  target?: Target;
  path?: string;
  line?: number;
  column?: number;
  tsCode?: number;
  kind?: string;
  rules?: string[];
}
export interface Link { at: string; name: string; binding: string; capture: boolean }
export interface File { name: string; target: Target; code: string }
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
