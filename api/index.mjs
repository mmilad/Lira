import { createAPI } from "./conversion.mjs";
import { resolveProject as resolve } from "../tools/project.mjs";
export const { parse, validate, convert, compile } = createAPI();
/** LIRA-28: resolve imports between the .lira files of an explicit file map. */
export const resolveProject = input => resolve({ lira: parse }, input);
export { symbolsOf } from "../tools/symbols.mjs";
