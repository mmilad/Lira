import type { Input as PortableInput, Options, Parsed, Result, Issue, Span, Link, IR } from "./index.mjs";
export type * from "./index.mjs";
export { validate, compile, symbolsOf } from "./index.mjs";
export function resolveProject(input: import("./index.mjs").ProjectInput): import("./index.mjs").Project;
/** externals (LIRA-85): record names TypeScript cannot find as module.externals instead of refusing them. */
export type Input = PortableInput | { from: "ts"; source: string; moduleName?: string; externals?: boolean };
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
export function roundTrip(source: string, moduleName?: string): {
  before: SourceUnit;
  after?: SourceUnit;
  issues: Issue[];
  errors: unknown[];
} & ({ ok: true; code: string } | { ok: false; code: null });
