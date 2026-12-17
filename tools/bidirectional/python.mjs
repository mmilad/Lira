import { emitPython } from "../emitters.mjs";

// A small positive list for imported programs. The existing DSL pipeline
// retains its broader target mapping and independent regression suite.
const reserved = new Set(("False None True and as assert async await break class continue def del " +
  "elif else except finally for from global if import in is lambda nonlocal not or pass raise " +
  "return try while with yield").split(" "));
const validName = s => /^[A-Za-z_]\w*$/.test(s) && !reserved.has(s);

export function checkedPython(ir) {
  function supported(e, names) {
    if (e?.kind === "literal") return e.type === "number" && Number.isFinite(e.value);
    if (e?.kind === "ref") return names.has(e.name);
    return e?.kind === "binary" && ["+", "-", "*"].includes(e.op) &&
      supported(e.left, names) && supported(e.right, names);
  }
  for (const [i, f] of ir.body.entries()) {
    const names = new Set(f.params?.map(p => p.name));
    if (f.kind !== "function" || Object.keys(f.modifiers).length || !validName(f.name) ||
        f.returns !== "number" || f.params.some(p => p.type !== "number" || !validName(p.name)) ||
        names.size !== f.params.length || f.body.length !== 1 || f.body[0].op !== "return" ||
        !supported(f.body[0].value, names)) {
      throw Object.assign(Error("Python import support requires a typed numeric function"), { path: "/body/" + i });
    }
  }
  return emitPython({ module: { op: "module", name: ir.module.name }, body: ir.body });
}
