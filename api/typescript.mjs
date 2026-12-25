import { createAPI } from "./conversion.mjs";
import { importTypeScript, importJSON, emit, roundTrip } from "../tools/bidirectional/index.mjs";

export const { parse, validate, convert, compile } = createAPI({ importTypeScript, importJSON, emit });
export { roundTrip };
import { resolveProject as resolve } from "../tools/project.mjs";
/** LIRA-28 legacy resolver, or opt-in LIRA-133 NodeNext-declarations on an explicit file map. */
export const resolveProject = input => resolve({ lira: parse, ts: parse, suppliedBareOracle }, input);
import { compareNativeImports as compareNative, suppliedBareOracle } from "../tools/bidirectional/native-project.mjs";
/**
 * LIRA-117 (D116): opt-in compiler evidence for the imports of an explicit
 * map, compiled by TypeScript with explicit module options and a virtual-only
 * host, compared with resolveProject. Legacy is unchanged; explicit
 * NodeNext-declarations passes the same metadata to the bounded resolver.
 */
export const compareNativeImports = input => compareNative(resolveProject, input);
export { symbolsOf } from "../tools/symbols.mjs";

import { builtinAdapter } from "./builtin-adapter.mjs";
export const typescript = builtinAdapter("typescript", { parse, convert });
