// @ts-nocheck
// The playground supplies an in-memory implementation of this module.
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";

export { ts };
const directory = path.dirname(ts.getDefaultLibFilePath({}));
export const readLib = (name: any) => fs.readFileSync(path.join(directory, name), "utf8");
