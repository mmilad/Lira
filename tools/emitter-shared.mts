// Shared expression helpers used by both dialects.
import { emitTsExpr, chainOperand } from "./emitter-ts-expr.mts";

function chainReceiver(receiver: any, emit: any) {
  // LIRA-118: a native chain receiver (TypeScript only) is bare only when
  // the reader reads the method call back as an invoke on it.
  if (receiver.kind === "ts.chain" && emit === emitTsExpr) return chainOperand(receiver, ["element", "call"]);
  const text = emit(receiver);
  // Binary and conditional expressions are always printed in parentheses.
  return ["call", "invoke", "ref", "member", "index", "binary", "conditional"].includes(receiver.kind) ? text : `(${text})`;
}

// LIRA-90: whether evaluating an expression can run code (a call, a
// construction or an await). Lambda bodies run later, not here.
function hasEffects(e: any): any {
  if (!e || typeof e !== "object") return false;
  if (Array.isArray(e)) return e.some(hasEffects);
  if (e.kind === "lambda") return false;
  if (e.kind === "call" || e.kind === "invoke" || e.kind === "construct" || e.kind === "await") return true;
  return Object.values(e).some((v: any) => v && typeof v === "object" && hasEffects(v));
}

export function hasExportedMain(ir: any) {
  return (ir.body || []).some(
    (n: any) =>
      n.op === "define" &&
      n.kind === "function" &&
      n.name === "main" &&
      Boolean(n.modifiers && n.modifiers.export),
  );
}

export { chainReceiver, hasEffects };
