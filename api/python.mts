import { createAPI } from "./conversion.mts";
import { importPython, emitPython } from "../tools/bidirectional/python.mts";
import { symbolsOf as symbols } from "../tools/symbols.mts";
import type { IR, Options, Parsed, Result, SymbolInfo } from "./index.mts";
import type { Input as PortableInput } from "./index.mts";

export type * from "./index.mts";
export type Input = PortableInput | { from: "py"; source: string; moduleName?: string };
const api = createAPI(undefined, { importPython, emitPython });
export const parse = (input: Input): Parsed => api.parse(input) as Parsed;
export const validate = (ir: unknown): Parsed => api.validate(ir as { module?: unknown }) as Parsed;
export const convert = (input: Input, options: Options): Result => api.convert(input, options) as Result;
export const compile = (ir: IR, options: Options): Result => api.compile(ir, options) as Result;
export const symbolsOf = (ir: IR): SymbolInfo[] => symbols(ir) as SymbolInfo[];

import { builtinAdapter } from "./builtin-adapter.mts";
export const python = builtinAdapter("python", { parse: api.parse });
