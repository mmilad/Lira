import { createAPI } from "./conversion.mjs";
import { importTypeScript, importJSON, emit, roundTrip } from "../tools/bidirectional/index.mjs";

export const { parse, validate, convert, compile } = createAPI({ importTypeScript, importJSON, emit });
export { roundTrip };
