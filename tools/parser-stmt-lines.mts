// Callable-body statements: return, assign, set, loops, await and call.
import { issue } from "./parser-helpers.mts";
import { parseExpression, parseCallExpr } from "./parser-expressions.mts";
import { CALLABLE_KINDS } from "./parser-declarations.mts";
import { findBodyOwner, attachStatement } from "./parser-attach.mts";

export function reviewStatementLine(state: any): boolean {
  const { issues, stack, locations, counters, body, idx, indent, line } = state;
  const addStatement = (stmt: any) => {
    locations.set(stmt, idx);
    attachStatement(stack, body, stmt, indent, issues, idx);
  };

  // LIRA-30: break and continue act on the nearest enclosing loop of the
  // same callable.
  if (line === "break" || line === "continue") {
    let inLoop = false;
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (["for_body", "while_body"].includes(stack[i].scope)) { inLoop = true; break; }
      if (CALLABLE_KINDS.has(stack[i].scope)) break;
    }
    if (!inLoop) {
      issues.push(issue(`${line} is only valid inside a for or while body`, ["F13"], idx));
      return true;
    }
    counters.stmt += 1;
    addStatement({ id: `stmt_${counters.stmt}`, op: line });
    return true;
  }

  if (line.startsWith("return")) {
    if (line !== "return" && !line.startsWith("return ")) {
      issues.push(issue(`invalid return statement: ${line}`, ["F1"], idx));
      return true;
    }
    counters.stmt += 1;
    let value = null;
    if (line.startsWith("return ")) {
      try {
        value = parseExpression(line.slice("return ".length));
      } catch (err: any) {
        issues.push(issue(err.message, ["F3"], idx));
        return true;
      }
    }
    addStatement({ id: `stmt_${counters.stmt}`, op: "return", value });
    return true;
  }

  if (line.startsWith("throw")) {
    if (!line.startsWith("throw ")) {
      issues.push(issue(`invalid throw statement: ${line}`, ["F15"], idx));
      return true;
    }
    try {
      // LIRA-32: any expression; the checker requires a known string.
      const value = parseExpression(line.slice("throw ".length));
      counters.stmt += 1;
      addStatement({ id: `stmt_${counters.stmt}`, op: "throw", value });
    } catch (err: any) {
      issues.push(issue(err.message, ["F15"], idx));
    }
    return true;
  }

  if (line.startsWith("assign ")) {
    const m = line.match(/^assign\s+([A-Za-z_][\w]*)\s*([-+*/]?)=(?!=)\s*(.+)$/);
    if (!m) {
      issues.push(issue(`invalid assign syntax: ${line}`, ["F2"], idx));
      return true;
    }
    try {
      const value = parseExpression(m[3]);
      counters.stmt += 1;
      // LIRA-83: assign x += v updates x in place.
      if (m[2]) addStatement({ id: `stmt_${counters.stmt}`, op: "update", target: { kind: "ref", name: m[1] }, operator: m[2], value });
      else addStatement({ id: `stmt_${counters.stmt}`, op: "assign", name: m[1], value });
    } catch (err: any) {
      issues.push(issue(err.message, ["F2", "F3"], idx));
    }
    return true;
  }

  if (line.startsWith("set ")) {
    const rest = line.slice("set ".length);
    let eq = -1;
    let depthParen = 0;
    let depthBracket = 0;
    let inStr = null;
    for (let i = 0; i < rest.length; i += 1) {
      const ch = rest[i];
      if (inStr) {
        if (ch === "\\" && i + 1 < rest.length) {
          i += 1;
          continue;
        }
        if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inStr = ch;
        continue;
      }
      if (ch === "(") depthParen += 1;
      else if (ch === ")") depthParen -= 1;
      else if (ch === "[") depthBracket += 1;
      else if (ch === "]") depthBracket -= 1;
      else if (ch === "=" && depthParen === 0 && depthBracket === 0) {
        eq = i;
        break;
      }
    }
    if (eq === -1) {
      issues.push(issue(`invalid set syntax: ${line}`, ["F6", "F12"], idx));
      return true;
    }
    try {
      // LIRA-83: set a.b += v updates a property in place.
      const operator = "+-*/".includes(rest[eq - 1]) ? rest[eq - 1] : null;
      if (rest[eq + 1] === "=") throw new Error("set needs = between target and value");
      const target = parseExpression(rest.slice(0, operator ? eq - 1 : eq));
      // One spelling per meaning: a plain name is rebound with assign, so
      // TypeScript round trips cannot turn set into assign (LIRA-50).
      if (target.kind === "ref") {
        throw new Error(`set changes a member or an index; rebind a variable with assign ${target.name} = value`);
      }
      if (target.kind !== "member" && target.kind !== "index") {
        throw new Error("set target must be a member or an index");
      }
      const value = parseExpression(rest.slice(eq + 1));
      counters.stmt += 1;
      if (operator) {
        if (target.kind !== "member") throw new Error("set ... " + operator + "= updates a member; update a variable with assign");
        addStatement({ id: `stmt_${counters.stmt}`, op: "update", target, operator, value });
        return true;
      }
      addStatement({
        id: `stmt_${counters.stmt}`,
        op: "set",
        target,
        value,
      });
    } catch (err: any) {
      issues.push(issue(err.message, ["F6", "F12"], idx));
    }
    return true;
  }

  // LIRA-30: while repeats its body as long as the condition holds.
  if (line.startsWith("while ")) {
    let condition;
    try {
      condition = parseExpression(line.slice("while ".length));
    } catch (err: any) {
      issues.push(issue(err.message, ["F13", "F9"], idx));
      return true;
    }
    counters.stmt += 1;
    const whileNode = { id: `stmt_${counters.stmt}`, op: "while", condition, body: [] };
    addStatement(whileNode);
    const bodyOwner = findBodyOwner(stack);
    if (bodyOwner && Array.isArray(bodyOwner.bodyRef) && bodyOwner.bodyRef.includes(whileNode)) {
      stack.push({ indent, node: whileNode, scope: "while_body", bodyRef: whileNode.body });
    }
    return true;
  }

  if (line.startsWith("for ")) {
    const m = line.match(/^for\s+([A-Za-z_][\w]*)\s+in\s+(.+)$/);
    if (!m) {
      issues.push(issue(`invalid for syntax: ${line}`, ["F13"], idx));
      return true;
    }
    try {
      const iterable = parseExpression(m[2]);
      counters.stmt += 1;
      const forNode = {
        id: `stmt_${counters.stmt}`,
        op: "for",
        name: m[1],
        iterable,
        body: [],
      };
      addStatement(forNode);
      const bodyOwner = findBodyOwner(stack);
      if (bodyOwner && Array.isArray(bodyOwner.bodyRef) && bodyOwner.bodyRef.includes(forNode)) {
        stack.push({
          indent,
          node: forNode,
          scope: "for_body",
          bodyRef: forNode.body,
        });
      }
    } catch (err: any) {
      issues.push(issue(err.message, ["F13"], idx));
    }
    return true;
  }

  // LIRA-31 (D082): await call f(x) as a statement.
  if (line.startsWith("await ")) {
    try {
      const expr = parseExpression(line);
      if (expr.kind !== "await") throw new Error("an await statement is await call f(...)");
      counters.stmt += 1;
      addStatement({ id: `stmt_${counters.stmt}`, op: "await", value: expr.expr });
    } catch (err: any) {
      issues.push(issue(err.message, ["F4"], idx));
    }
    return true;
  }

  if (line.startsWith("call ")) {
    try {
      const expr = parseCallExpr(line.slice("call ".length).trim());
      if (expr.kind === "invoke") throw new Error("a chained call cannot be a statement yet; store its result: define constant x = call ...");
      counters.stmt += 1;
      // `call super(...)` runs the base constructor (D057).
      if (expr.callee.kind === "ref" && expr.callee.name === "super") {
        addStatement({ id: `stmt_${counters.stmt}`, op: "super", args: expr.args });
      } else {
        addStatement({ id: `stmt_${counters.stmt}`, op: "call", callee: expr.callee, args: expr.args });
      }
    } catch (err: any) {
      issues.push(issue(err.message, ["F4"], idx));
    }
    return true;
  }

  return false;
}
