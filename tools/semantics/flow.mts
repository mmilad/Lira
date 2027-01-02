// LIRA-70: statement-level control-flow facts used by the checker in
// lira_semantics.mts. Both helpers only read the IR statement shape; the
// second also updates the checker's scope chain in place.

// A statement list exits when control can never fall off its end. break and
// continue only occur inside loop bodies, which this never descends into, so
// they cannot make a function body count as returning.
export function exits(stmts: any) {
  return (stmts || []).some((s: any) => s.op === "return" || s.op === "throw" || s.op === "break" || s.op === "continue" ||
    (s.op === "if" && s.else && exits(s.then) && exits(s.else)) ||
    // D090: a try exits when its body and catch both exit, or its finally does.
    (s.op === "try" && ((exits(s.body) && (!s.catch || exits(s.catch.body))) || exits(s.finally))));
}

// LIRA-65: a loop body runs again after its own writes. A name it may set
// to null is not narrowed at loop entry, including in the condition.
// Values that cannot be null by their form keep the narrowing.
export function widenLoopWrites(statements: any, scopes: any) {
  const cannotBeNull = (v: any) => v && (v.kind === "literal" ? v.type !== "null"
    : ["construct", "list", "map", "binary", "unary"].includes(v.kind));
  const written = new Set();
  (function collect(value) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) return value.forEach(collect);
    if (value.op === "assign" && !cannotBeNull(value.value)) written.add(value.name);
    Object.values(value).forEach(collect);
  })(statements);
  for (const name of written) for (const scope of scopes) {
    const entry = scope.get(name);
    if (entry?.narrowed !== undefined) {
      const wide = { ...entry };
      delete wide.narrowed;
      scope.set(name, wide);
    }
  }
}
