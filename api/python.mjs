import { createAPI } from "./conversion.mjs";
import { importPython, emitPython } from "../tools/bidirectional/python.mjs";

export const { parse, validate, convert, compile } = createAPI(undefined, { importPython, emitPython });
export { symbolsOf } from "../tools/symbols.mjs";

import { builtinAdapter } from "./builtin-adapter.mjs";
export const python = builtinAdapter("python", { parse, convert });
