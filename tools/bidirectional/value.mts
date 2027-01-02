// @ts-check
import { bindingLeaves } from "./binding-leaves.mts";
import type { ArrayElement } from "../../api/ir.mts";
/** @param {never} expression @returns {never} */
function unhandled(expression: never): never {
  throw Error("Unknown expression " + JSON.stringify(expression));
}

/** LIRA-118: one chain segment as written. @param {import("../../api/ir.mts").ChainSegment} s @returns {string} */
export function segment(s: any): string {
  const q = s.optional ? "?." : "";
  if (s.segment === "property") return (s.optional ? "?." : ".") + s.name;
  if (s.segment === "element") return q + "[" + value(s.index) + "]";
  if (s.segment === "non-null") return "!";
  return q + (s.typeArgs ? "<type arguments>" : "") + "(" + s.args.map(value).join(", ") + ")";
}

/** @param {{params: import("../../api/ir.mts").Parameter[]}} n */
export function params(n: any): string {
  return "(" + n.params.map((p: any) => p.kind === "ts.binding_parameter"
    ? bindingLeaves(p.pattern, "").map((l: any) => l.name).join(", ")
    : "name" in p ? p.name : p.text).join(", ") + ")";
}

/** @param {import("../../api/ir.mts").ArrayElement} e @returns {string} */
export function value(e: ArrayElement): string {
  /** @param {import("../../api/ir.mts").ArrayElement[]} a */
  const args = (a: any) => a.map(value).join(", ");
  switch (e.kind) {
    case "literal": return JSON.stringify(e.value);
    case "ref": return e.name;
    case "member": return e.parts.join(".");
    case "index": return value(e.target) + "[" + value(e.index) + "]";
    case "call": return value(e.callee) + "(" + args(e.args) + ")";
    case "await": case "ts.await": return "await " + value(e.expr);
    case "ts.yield": case "ts.generator_expression": case "ts.native_callable": case "ts.iife": case "ts.iife_chain": return e.text;
    case "invoke": return value(e.receiver) + "." + e.name + "(" + args(e.args) + ")";
    case "construct": return "new " + e.type + "(" + args(e.args) + ")";
    case "unary": return e.op + " (" + value(e.expr) + ")";
    case "binary": return "(" + value(e.left) + " " + e.op + " " + value(e.right) + ")";
    case "ts.spread": return e.text ?? "..." + value(e.expr);
    case "ts.array_hole": return "";
    case "list": return "[" + args(e.elements) + (e.elements.at(-1)?.kind === "ts.array_hole" ? "," : "") + "]";
    case "map": return "{}";
    case "record": return "{" + e.fields.map((f: any) => f.name + ": " + value(f.value)).join(", ") + "}";
    case "template": return "template(" + args(e.parts) + ")";
    case "conditional": return "(if " + value(e.condition) + " then " + value(e.then) + " else " + value(e.else) + ")";
    case "lambda": return "a function " + params(e);
    case "opaque": case "ts.instantiation": return e.text;
    // LIRA-118: the chain as written; a group keeps its parentheses.
    case "ts.chain": return (e.base.kind === "ts.chain" ? "(" + value(e.base) + ")" : value(e.base)) + e.segments.map(segment).join("");
    // LIRA-119: native type tests.
    case "ts.as": case "ts.satisfies": case "ts.angle": return value(e.expr) + " (" + e.kind.slice(3) + " type)";
    case "ts.non_null": return value(e.expr) + "!";
    case "ts.new": return "new " + value(e.target) + (e.typeArgs ? "<type arguments>" : "") + "(" + args(e.args) + ")";
    case "ts.typeof": return "typeof " + value(e.expr);
    case "ts.instanceof": case "ts.in": case "ts.nullish": return "(" + value(e.left) + " " + (e.kind === "ts.nullish" ? "??" : e.kind.slice(3)) + " " + value(e.right) + ")";
    case "ts.regex_literal": case "ts.bigint_literal": case "ts.signed_number_literal": case "ts.signed_bigint_literal": return e.text;
    case "ts.grouped_binary": case "ts.grouped_unary": case "ts.grouped_conditional": case "ts.expression_group":
    case "ts.binary_operator": case "ts.assignment_expression": case "ts.update_expression": case "ts.delete": case "ts.bitwise_not": case "ts.unary_plus": case "ts.void": case "ts.comma": case "ts.template": return e.text;
    case "ts.object": return "{" + e.properties.map((p: any) => p.property === "spread" ? "..."+value(p.value) : p.property === "shorthand" ? value(p.value) : (p.property === "computed" ? "["+value(p.key)+"]" : p.key.form === "number" ? String(p.key.value) : p.key.form === "name" ? p.key.text : JSON.stringify(p.key.text)) + ": "+value(p.value)).join(", ") + "}";
    default: return unhandled(e);
  }
}
