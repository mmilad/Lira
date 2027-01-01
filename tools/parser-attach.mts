// Attach declarations and statements to the indent-owned tree.
import { issue } from "./parser-helpers.mts";

const BODY_OWNER_SCOPES = new Set([
  "function",
  "method",
  "getter",
  "setter",
  "constructor",
  "if_then",
  "if_else",
  "for_body",
  "while_body",
  "try_body",
  "catch_body",
  "finally_body",
]);

function findBodyOwner(stack: any) {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const frame = stack[i];
    if (!BODY_OWNER_SCOPES.has(frame.scope)) continue;
    if (Array.isArray(frame.bodyRef)) return frame;
    if (Array.isArray(frame.node?.body)) {
      return { ...frame, bodyRef: frame.node.body };
    }
  }
  return null;
}

function attachNode(stack: any, body: any, node: any, indent: any, issues: any, lineNo: any) {
  const owner = stack.length ? stack[stack.length - 1].node : null;
  const ownerFrame = stack.length ? stack[stack.length - 1] : null;
  if (owner && Array.isArray(owner.members) && ownerFrame && indent > ownerFrame.indent) {
    owner.members.push(node);
    return;
  }
  if (indent !== 0 && !owner) {
    issues.push(issue("indented declaration without an owning type", ["D005"], lineNo));
  }
  const bodyOwner = findBodyOwner(stack);
  if (bodyOwner && indent > bodyOwner.indent && Array.isArray(bodyOwner.bodyRef)) {
    bodyOwner.bodyRef.push(node);
    return;
  }
  body.push(node);
}

function attachStatement(stack: any, body: any, stmt: any, indent: any, issues: any, lineNo: any) {
  const bodyOwner = findBodyOwner(stack);
  if (!bodyOwner || indent <= bodyOwner.indent || !Array.isArray(bodyOwner.bodyRef)) {
    const rule =
      stmt.op === "if"
        ? "F10"
        : stmt.op === "for" || stmt.op === "while"
          ? "F13"
          : stmt.op === "throw"
            ? "F15"
            : "F1";
    issues.push(
      issue(
        `${stmt.op} is only valid inside a function, method, constructor, or if body`,
        [rule],
        lineNo,
      ),
    );
    return;
  }
  bodyOwner.bodyRef.push(stmt);
}

export { findBodyOwner, attachNode, attachStatement };
