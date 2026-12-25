import type { Input as PortableInput, Options, Parsed, Result } from "./index.mjs";
export type * from "./index.mjs";
export { validate, compile, symbolsOf } from "./index.mjs";
export type Input = PortableInput | { from: "py"; source: string; moduleName?: string };
export function parse(input: Input): Parsed;
export function convert(input: Input, options: Options): Result;

export const python: import("./plugin.mjs").BuiltinReader<"python">;
