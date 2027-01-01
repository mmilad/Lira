// Module specifier spelling and portable print/append callees.
import { checkedModuleSpelling } from "./bidirectional/module-spelling.mjs";

// Lira `./a/b` → `.a.b`, `../a` → `..a`, `pkg/sub` → `pkg.sub`. Refuse any
// specifier that has no valid Python module spelling instead of emitting it raw.
const PY_KEYWORDS = new Set(("False None True and as assert async await break class continue def del elif else " +
  "except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield").split(" "));
function emitPyImportModule(source: any) {
  let rest = source, dots = "";
  if (rest.startsWith("./")) { dots = "."; rest = rest.slice(2); }
  else while (rest.startsWith("../")) { dots = dots ? dots + "." : ".."; rest = rest.slice(3); }
  const segments = rest.split("/");
  if (!segments.every((s: any) => /^[A-Za-z_]\w*$/.test(s) && !PY_KEYWORDS.has(s))) {
    throw Error(`Python has no module name for import specifier ${JSON.stringify(source)}`);
  }
  return dots + segments.join(".");
}

/** Lira `./foo` → TS sibling specifier (compiled with local TypeScript) */
function emitTsImportSpecifier(source: any) {
  return source;
}

// Native spelling is validated against the cooked source without invoking
// a compiler; checked public emission also compares every reimported field.
function emitModuleSpelling(node: any, imported: any) {
  if (node.sourceSpelling === undefined) return JSON.stringify(emitTsImportSpecifier(node.source));
  return checkedModuleSpelling(node, imported);
}
function isPrintCallee(callee: any) {
  return callee?.kind === "ref" && !callee.ordinary && callee.name === "print";
}

function isAppendCallee(callee: any) {
  return callee?.kind === "ref" && !callee.ordinary && callee.name === "append";
}

export { emitPyImportModule, emitTsImportSpecifier, emitModuleSpelling, isPrintCallee, isAppendCallee };
