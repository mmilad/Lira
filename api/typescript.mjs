import { createAPI } from "./conversion.mjs";
import { importTypeScript, importJSON, emit, roundTrip } from "../tools/bidirectional/index.mjs";

export const { parse, validate, convert, compile } = createAPI({ importTypeScript, importJSON, emit });
export { roundTrip };
import { resolveProject as resolve } from "../tools/project.mjs";
/** LIRA-28: resolve imports between the .lira, .ts and .mts files of an explicit file map. */
export const resolveProject = input => resolve({ lira: parse, ts: parse }, input);
export { symbolsOf } from "../tools/symbols.mjs";
