import { createAPI } from "./conversion.mjs";
import { importPython, emitPython } from "../tools/bidirectional/python.mjs";

export const { parse, validate, convert, compile } = createAPI(undefined, { importPython, emitPython });
