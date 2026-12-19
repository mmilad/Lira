// @ts-check
/** @param {never} expression @returns {never} */
function unhandled(expression) {
  throw Error("Unknown expression " + JSON.stringify(expression));
}

/** @param {{params: import("../../api/ir.mjs").Parameter[]}} n */
export function params(n) {
  return "(" + n.params.map(p => "name" in p ? p.name : p.text).join(", ") + ")";
}

/** @param {import("../../api/ir.mjs").Expression} e @returns {string} */
export function value(e) {
  /** @param {import("../../api/ir.mjs").Expression[]} a */
  const args = a => a.map(value).join(", ");
  switch (e.kind) {
    case "literal": return JSON.stringify(e.value);
    case "ref": return e.name;
    case "member": return e.parts.join(".");
    case "index": return value(e.target) + "[" + value(e.index) + "]";
    case "call": return value(e.callee) + "(" + args(e.args) + ")";
    case "await": return "await " + value(e.expr);
    case "invoke": return value(e.receiver) + "." + e.name + "(" + args(e.args) + ")";
    case "construct": return "new " + e.type + "(" + args(e.args) + ")";
    case "unary": return e.op + " (" + value(e.expr) + ")";
    case "binary": return "(" + value(e.left) + " " + e.op + " " + value(e.right) + ")";
    case "list": return "[" + args(e.elements) + "]";
    case "map": return "{}";
    case "record": return "{" + e.fields.map(f => f.name + ": " + value(f.value)).join(", ") + "}";
    case "template": return "template(" + args(e.parts) + ")";
    case "conditional": return "(if " + value(e.condition) + " then " + value(e.then) + " else " + value(e.else) + ")";
    case "lambda": return "a function " + params(e);
    case "opaque": return e.text;
    default: return unhandled(e);
  }
}
