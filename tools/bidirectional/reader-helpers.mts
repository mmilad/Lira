import type { Node } from "typescript";
import type { Span } from "../../api/index.mts";
import type { OpaqueExpression, OpaqueStatement, OpaqueType } from "../../api/ir.mts";
import { ts } from "./platform.mjs";
import { kindName } from "./ts-syntax-kind.mjs";

// D059: the syntax of an opaque node names its kind, refined by the operator
// where one kind covers many constructs, so refusal reports stay precise.
export function syntaxOf(n: Node): string {
  if (ts.isBinaryExpression(n)) return `BinaryExpression.${kindName(n.operatorToken.kind)}`;
  if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) return `${kindName(n.kind)}.${kindName(n.operator)}`;
  if ((ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n) || ts.isCallExpression(n)) && n.questionDotToken)
    return `${kindName(n.kind)}.QuestionDotToken`;
  return kindName(n.kind);
}

export function opaque(n: Node, key: "kind"): OpaqueType | OpaqueExpression;
export function opaque(n: Node, key: "op"): OpaqueStatement;
export function opaque(n: Node, key: "kind" | "op"): OpaqueType | OpaqueExpression | OpaqueStatement {
  const syntax = syntaxOf(n), text = n.getText();
  return key === "op"
    ? { op: "opaque", language: "ts", syntax, text }
    : { kind: "opaque", language: "ts", syntax, text };
}

export function range(n: Node): Span {
  return { start: n.getStart(), end: n.end };
}

export class Unsupported extends Error {
  diagnostic: { code: "unsupported"; kind: string; message: string; start: number; end: number };
  constructor(node: Node, message: string) {
    super(message);
    this.diagnostic = { code: "unsupported", kind: kindName(node.kind), message, ...range(node) };
  }
}

// Name the construct so a reader need not look up the kind field.
export function reject(node: Node, reason?: string): never {
  throw new Unsupported(node, reason ?? `${kindName(node.kind)} is outside the supported TypeScript subset`);
}

export function identifier(n: Node): string {
  if (!ts.isIdentifier(n) || n.getText() !== n.text) reject(n, "Expected identifier");
  return n.text;
}
