// @ts-nocheck
// Public Python reader and writer entry.
import { parser } from "@lezer/python";
import { bindPythonParser, importPython } from "./python-import.mts";
bindPythonParser(parser);
export { importPython };
export { emitPython } from "./python-emit.mts";
