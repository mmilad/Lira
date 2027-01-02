// Precedence parsers from parseExpression through primary atoms.
import { tokenizeExpr } from "./parser-tokens.mts";

const COMPARE_OPS = new Set(["==", "!=", "<=", ">=", "<", ">"]);
const ADD_OPS = new Set(["+", "-"]);
const MUL_OPS = new Set(["*", "/"]);

function parseExpression(input: any) {
  const tokens = tokenizeExpr(input);
  if (!tokens.length) throw new Error("empty expression");
  const parser = {
    tokens,
    i: 0,
    peek() {
      return this.tokens[this.i] || null;
    },
    take() {
      return this.tokens[this.i++] || null;
    },
    match(...types: any[]) {
      const t = this.peek();
      if (!t) return null;
      if (types.includes(t.type) || (t.type === "op" && types.includes(t.value))) {
        return this.take();
      }
      return null;
    },
  };
  const expr = parseOr(parser);
  if (parser.peek()) {
    throw new Error(`unexpected token in expression: ${JSON.stringify(parser.peek())}`);
  }
  return expr;
}

function parseOr(p: any): any {
  let left: any = parseAnd(p);
  while (p.peek()?.type === "op" && p.peek().value === "or") {
    p.take();
    left = { kind: "binary", op: "or", left, right: parseAnd(p) };
  }
  return left;
}

function parseAnd(p: any): any {
  let left: any = parseCompare(p);
  while (p.peek()?.type === "op" && p.peek().value === "and") {
    p.take();
    left = { kind: "binary", op: "and", left, right: parseCompare(p) };
  }
  return left;
}

function parseCompare(p: any): any {
  let left: any = parseAdd(p);
  while (p.peek()?.type === "op" && COMPARE_OPS.has(p.peek().value)) {
    const op = p.take().value;
    left = { kind: "binary", op, left, right: parseAdd(p) };
  }
  return left;
}

function parseAdd(p: any): any {
  let left: any = parseMul(p);
  while (p.peek()?.type === "op" && ADD_OPS.has(p.peek().value)) {
    const op = p.take().value;
    left = { kind: "binary", op, left, right: parseMul(p) };
  }
  return left;
}

function parseMul(p: any): any {
  let left: any = parseUnary(p);
  while (p.peek()?.type === "op" && MUL_OPS.has(p.peek().value)) {
    const op = p.take().value;
    left = { kind: "binary", op, left, right: parseUnary(p) };
  }
  return left;
}

function parseUnary(p: any): any {
  if (p.peek()?.type === "op" && p.peek().value === "not") {
    p.take();
    return { kind: "unary", op: "not", expr: parseUnary(p) };
  }
  if (p.peek()?.type === "op" && p.peek().value === "-") {
    p.take();
    return { kind: "unary", op: "-", expr: parseUnary(p) };
  }
  return parsePostfix(p);
}

function parseArgListFromTokens(p: any) {
  const args: any[] = [];
  if (p.peek()?.type === ")") return args;
  args.push(parseOr(p));
  while (p.match(",")) {
    args.push(parseOr(p));
  }
  return args;
}

function parseCalleeFromParts(parts: any) {
  if (!parts.length) throw new Error("empty callee");
  if (parts.length === 1) return { kind: "ref", name: parts[0] };
  return { kind: "member", parts };
}

/** Member names may reuse expression keywords (e.g. this.store.list). */
function takeMemberName(p: any) {
  const next = p.peek();
  if (!next) return null;
  if (next.type === "id") return p.take().value;
  if (next.type === "keyword") return p.take().value;
  return null;
}

function parsePostfix(p: any): any {
  if (p.peek()?.type === "keyword" && p.peek().value === "construct") {
    p.take();
    const typeTok = p.take();
    if (!typeTok || typeTok.type !== "id") throw new Error("construct requires a type name");
    let args = [];
    if (p.match("(")) {
      args = parseArgListFromTokens(p);
      if (!p.match(")")) throw new Error("expected ) after construct args");
    }
    return { kind: "construct", type: typeTok.value, args };
  }

  if (p.peek()?.type === "keyword" && p.peek().value === "call") {
    p.take();
    return parseCallTail(p);
  }

  // LIRA-31 (D082): await suspends on one direct call: await call load(id).
  if (p.peek()?.type === "keyword" && p.peek().value === "await") {
    p.take();
    if (!(p.peek()?.type === "keyword" && p.peek().value === "call")) throw new Error("await needs a call: await call load(id)");
    p.take();
    return { kind: "await", expr: parseCallTail(p) };
  }

  if (p.peek()?.type === "keyword" && p.peek().value === "list") {
    p.take();
    if (!p.match("(")) throw new Error("list literal requires ()");
    const elements = parseArgListFromTokens(p);
    if (!p.match(")")) throw new Error("expected ) after list elements");
    return { kind: "list", elements };
  }

  // LIRA-84: record(name: value, shorthand) builds a record.
  if (p.peek()?.type === "keyword" && p.peek().value === "record") {
    p.take();
    if (!p.match("(")) throw new Error("record requires ()");
    const fields: any[] = [];
    while (p.peek() && p.peek().type !== ")") {
      const name = p.take();
      if (name.type !== "id") throw new Error("record fields are name: value or a shorthand name");
      if (p.match(":")) fields.push({ name: name.value, value: parseOr(p) });
      else fields.push({ name: name.value, value: { kind: "ref", name: name.value }, shorthand: true });
      if (!p.match(",")) break;
    }
    if (!p.match(")")) throw new Error("expected ) after record fields");
    if (!fields.length) throw new Error("a record needs at least one field; use map() for an empty map");
    return { kind: "record", fields };
  }

  // LIRA-83: template(parts...) joins text and String(v) of the other parts.
  if (p.peek()?.type === "keyword" && p.peek().value === "template") {
    p.take();
    if (!p.match("(")) throw new Error("template requires ()");
    const parts = parseArgListFromTokens(p);
    if (!p.match(")")) throw new Error("expected ) after template parts");
    return { kind: "template", parts };
  }

  if (p.peek()?.type === "keyword" && p.peek().value === "map") {
    p.take();
    if (!p.match("(")) throw new Error("map literal requires ()");
    if (!p.match(")")) {
      throw new Error("map() only supports empty literals in v1; populate with set");
    }
    return { kind: "map", entries: [] };
  }

  let expr: any = parsePrimaryAtom(p);

  while (true) {
    if (p.peek()?.type === "(") {
      p.take();
      const args = parseArgListFromTokens(p);
      if (!p.match(")")) throw new Error("expected ) after call args");
      const callee =
        expr.kind === "ref"
          ? { kind: "ref", name: expr.name }
          : expr.kind === "member"
            ? { kind: "member", parts: expr.parts }
            : null;
      if (!callee) throw new Error("invalid call target");
      expr = { kind: "call", callee, args };
      continue;
    }
    if (p.peek()?.type === "[") {
      p.take();
      const index = parseOr(p);
      if (!p.match("]")) throw new Error("expected ] after index");
      expr = { kind: "index", target: expr, index };
      continue;
    }
    break;
  }
  return expr;
}

function parseCallTail(p: any): any {
  // LIRA-29 (D087): call (expr).m(...) calls a method on a computed value.
  if (p.peek()?.type === "(") {
    p.take();
    const receiver: any = parseOr(p);
    if (!p.match(")")) throw new Error("expected ) after the receiver of call (...)");
    if (p.peek()?.type !== ".") throw new Error("call (value) needs a method: call (a * b).toFixed(2)");
    return parseChain(p, receiver);
  }
  return parseChain(p, parsePathCall(p));
}

// call a.b().c(): each further .name(...) calls a method on the result.
function parseChain(p: any, expr: any) {
  while (p.peek()?.type === ".") {
    p.take();
    const name = takeMemberName(p);
    if (!name) throw new Error("invalid member in call chain");
    if (!p.match("(")) throw new Error("a chained member must be called: call a.trim().toLowerCase()");
    const args = parseArgListFromTokens(p);
    if (!p.match(")")) throw new Error("expected ) after call args");
    expr = { kind: "invoke", receiver: expr, name, args };
  }
  return expr;
}

function parsePathCall(p: any) {
  const parts: any[] = [];
  const first = p.take();
  if (!first || (first.type !== "id" && first.type !== "keyword")) {
    throw new Error("call requires a callee");
  }
  parts.push(first.value);
  while (p.match(".")) {
    const name = takeMemberName(p);
    if (!name) throw new Error("invalid member in callee");
    parts.push(name);
  }
  let args = [];
  if (p.match("(")) {
    args = parseArgListFromTokens(p);
    if (!p.match(")")) throw new Error("expected ) after call args");
  }
  return { kind: "call", callee: parseCalleeFromParts(parts), args };
}

function parseCallExpr(src: any) {
  return parseExpression(`call ${src}`);
}

function parsePrimaryAtom(p: any): any {
  const t = p.peek();
  if (!t) throw new Error("expected expression");
  if (t.type === "string") {
    p.take();
    return { kind: "literal", type: "string", value: t.value };
  }
  if (t.type === "number") {
    p.take();
    return { kind: "literal", type: "number", value: t.value };
  }
  if (t.type === "boolean") {
    p.take();
    return { kind: "literal", type: "boolean", value: t.value };
  }
  if (t.type === "null") {
    p.take();
    return { kind: "literal", type: "null", value: null };
  }
  if (t.type === "if") {
    p.take();
    const condition: any = parseOr(p);
    if (p.peek()?.type !== "id" || p.peek().value !== "then") throw new Error("expected then in if c then a else b");
    p.take();
    const then: any = parseOr(p);
    if (p.peek()?.type !== "id" || p.peek().value !== "else") throw new Error("expected else in if c then a else b");
    p.take();
    // The else branch extends as far as possible, like a lambda body.
    return { kind: "conditional", condition, then, else: parseOr(p) };
  }
  if (t.type === "lambda") {
    p.take();
    // The expression extends as far as possible, like a TypeScript arrow body.
    return { kind: "lambda", receiver: "lexical", params: t.params, returns: t.returns, expression: parseOr(p) };
  }
  if (t.type === "(") {
    p.take();
    const inner: any = parseOr(p);
    if (!p.match(")")) throw new Error("expected )");
    return inner;
  }
  if (t.type === "id") {
    p.take();
    const parts = [t.value];
    while (p.peek()?.type === ".") {
      p.take();
      const name = takeMemberName(p);
      if (!name) throw new Error("expected identifier after .");
      parts.push(name);
    }
    if (parts.length === 1) return { kind: "ref", name: parts[0] };
    return { kind: "member", parts };
  }
  throw new Error(`invalid expression atom: ${JSON.stringify(t)}`);
}

export { parseExpression, parseCallExpr };
