// @ts-nocheck
import { checkBindings, displayType } from "../lira_semantics.mts";
import { hasNativeInferenceProjection } from "./native-projections.mts";

/**
 * LIRA-87: the checked type of each expression, keyed by IR path, in Lira
 * type syntax. Paths the checker cannot type are absent (unknown). Types come
 * from this module alone, like every check (D053).
 */
export function expressionTypes(ir: any): any {
  // Shared Lira type inference has no native grouped/hoisted lexical model.
  // Do not infer a type for a same-named outer value or an uncalled helper.
  if(hasNativeInferenceProjection(ir))return {};
  const exprTypes = new WeakMap();
  try {
    checkBindings(ir.body, () => {}, { exprTypes, externals: ir.module?.externals });
  } catch {
    return {};
  }
  const found = [];
  (function walk(node: any, path: any): any {
    if (!node || typeof node !== "object") return;
    if (!Array.isArray(node) && exprTypes.has(node)) found.push([path, exprTypes.get(node)]);
    for (const [key, child] of Object.entries(node)) walk(child, path + "/" + key);
  })(ir.body, "/body");
  // A Python parameter or result without an annotation has an unknown type.
  // The checker would still derive types from it with portable rules (x * 2.0
  // as number), which Python does not guarantee. Facts therefore leave out
  // every type in a top-level declaration that declares, calls or reads such
  // a callable, or whose types mention one: missing a type, never inventing one.
  const unknownCallables = new Set();
  const declaresOmitted = (n: any) => !!n && typeof n === "object" && (Array.isArray(n) ? n.some(declaresOmitted)
    : (n.op === "define" && n.params && (n.params.some((p: any) => isOmitted(p.type)) || isOmitted(n.returns))) ||
      Object.values(n).some(declaresOmitted));
  ir.body.forEach((n: any) => { if (n.op === "define" && n.params && declaresOmitted(n)) unknownCallables.add(n.name); });
  const readsUnknown = (n: any) => !!n && typeof n === "object" && (Array.isArray(n) ? n.some(readsUnknown)
    : (n.kind === "ref" && unknownCallables.has(n.name)) || Object.values(n).some(readsUnknown));
  const tainted = new Set();
  ir.body.forEach((n: any, i: any) => { if (declaresOmitted(n) || readsUnknown(n)) tainted.add("/body/" + i); });
  for (const [path, type] of found) if (mentionsOmitted(type)) tainted.add(path.split("/").slice(0, 3).join("/"));
  const out = {};
  for (const [path, type] of found) {
    if (!tainted.has(path.split("/").slice(0, 3).join("/"))) out[path] = displayType(type);
  }
  return out;
}

// The Python reader's sentinel for an omitted annotation (portable entry: no parser import).
const isOmitted = (t: any) => t?.kind === "opaque" && t.language === "py" && t.syntax === "OmittedAnnotation";
function mentionsOmitted(t: any, seen: any = new Set()) {
  if (!t || typeof t !== "object" || seen.has(t)) return false;
  if (isOmitted(t)) return true;
  seen.add(t);
  return [t.inner, t.element, t.key, t.value, t.returns, ...(t.params ?? []).map((p: any) => p?.type ?? p), ...(t.fields ?? []).map((f: any) => f.type)]
    .some((x: any) => mentionsOmitted(x, seen));
}
