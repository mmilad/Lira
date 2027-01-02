// Control-flow lines: else, catch, finally, try and if.
import { issue } from "./parser-helpers.mts";
import { parseExpression } from "./parser-expressions.mts";
import { findBodyOwner, attachStatement } from "./parser-attach.mts";

export function reviewFlowLine(state: any): boolean {
  const { issues, stack, locations, counters, body, idx, indent, line, catchMatch, isElse } = state;
  const addStatement = (stmt: any) => {
    locations.set(stmt, idx);
    attachStatement(stack, body, stmt, indent, issues, idx);
  };

  if (isElse && line !== "else") {
    const frame = stack.length ? stack[stack.length - 1] : null;
    const inTry = frame && frame.indent === indent && ["try_body", "catch_body"].includes(frame.scope);
    if (!inTry || (catchMatch && frame.scope !== "try_body")) {
      issues.push(issue(`${catchMatch ? "catch" : "finally"} without matching try`, ["D090"], idx));
      return true;
    }
    if (catchMatch) {
      frame.node.catch = { name: catchMatch[1] ?? null, body: [] };
      frame.scope = "catch_body";
      frame.bodyRef = frame.node.catch.body;
    } else {
      frame.node.finally = [];
      frame.scope = "finally_body";
      frame.bodyRef = frame.node.finally;
    }
    return true;
  }

  if (line === "try") {
    counters.stmt += 1;
    const tryNode = { id: `stmt_${counters.stmt}`, op: "try", body: [], catch: null, finally: null };
    addStatement(tryNode);
    const bodyOwner = findBodyOwner(stack);
    if (bodyOwner && Array.isArray(bodyOwner.bodyRef) && bodyOwner.bodyRef.includes(tryNode)) {
      stack.push({ indent, node: tryNode, scope: "try_body", bodyRef: tryNode.body });
    }
    return true;
  }

  if (isElse) {
    const frame = stack.length ? stack[stack.length - 1] : null;
    if (!frame || frame.scope !== "if_then" || frame.indent !== indent) {
      issues.push(issue("else without matching if", ["F10"], idx));
      return true;
    }
    if (frame.node.else) {
      issues.push(issue("if already has an else branch", ["F10"], idx));
      return true;
    }
    frame.node.else = [];
    frame.scope = "if_else";
    frame.bodyRef = frame.node.else;
    return true;
  }

  if (line.startsWith("if ")) {
    let condition;
    try {
      condition = parseExpression(line.slice("if ".length));
    } catch (err: any) {
      issues.push(issue(err.message, ["F10", "F9"], idx));
      return true;
    }
    counters.stmt += 1;
    const ifNode = {
      id: `stmt_${counters.stmt}`,
      op: "if",
      condition,
      then: [],
      else: null,
    };
    addStatement(ifNode);
    const bodyOwner = findBodyOwner(stack);
    if (bodyOwner && Array.isArray(bodyOwner.bodyRef) && bodyOwner.bodyRef.includes(ifNode)) {
      stack.push({
        indent,
        node: ifNode,
        scope: "if_then",
        bodyRef: ifNode.then,
      });
    }
    return true;
  }

  return false;
}
