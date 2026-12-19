import { checkBindings } from "./lira_semantics.mjs";
// Pure DSL parser and validator shared by the CLI and the local playground.
const KINDS = new Set([
  "class",
  "interface",
  "function",
  "method",
  "constructor",
  "getter",
  "setter",
  "property",
  "variable",
  "constant",
]);
const MODIFIERS = new Set([
  "export",
  "abstract",
  "static",
  "async",
  "public",
  "protected",
  "private",
  "readonly",
]);
const VISIBILITY = new Set(["public", "protected", "private"]);
const MEMBER_KINDS = new Set(["method", "getter", "setter", "property", "constructor"]);
const MODULE_ONLY_KINDS = new Set(["class", "function", "interface"]);
const CALLABLE_KINDS = new Set(["function", "method", "getter", "setter", "constructor"]);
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

const COMPARE_OPS = new Set(["==", "!=", "<=", ">=", "<", ">"]);
const ADD_OPS = new Set(["+", "-"]);
const MUL_OPS = new Set(["*", "/"]);

/** @type {Record<string, Record<string, "allowed" | "invalid" | "deferred">>} */
const MATRIX = {
  export: {
    module: "invalid",
    class: "allowed",
    interface: "allowed",
    function: "allowed",
    method: "invalid",
    constructor: "invalid",
    property: "invalid",
    getter: "invalid",
    setter: "invalid",
    variable: "allowed",
    constant: "allowed",
  },
  abstract: {
    module: "invalid",
    class: "allowed",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "invalid",
    property: "invalid",
    getter: "invalid",
    setter: "invalid",
    variable: "invalid",
    constant: "invalid",
  },
  static: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "invalid",
    property: "allowed",
    getter: "deferred",
    setter: "deferred",
    variable: "deferred",
    constant: "deferred",
  },
  async: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "allowed",
    method: "allowed",
    constructor: "invalid",
    property: "invalid",
    getter: "invalid",
    setter: "invalid",
    variable: "invalid",
    constant: "invalid",
  },
  public: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "allowed",
    property: "allowed",
    getter: "allowed",
    setter: "allowed",
    variable: "invalid",
    constant: "invalid",
  },
  protected: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "allowed",
    property: "allowed",
    getter: "allowed",
    setter: "allowed",
    variable: "invalid",
    constant: "invalid",
  },
  private: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "allowed",
    property: "allowed",
    getter: "allowed",
    setter: "allowed",
    variable: "invalid",
    constant: "invalid",
  },
  readonly: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "invalid",
    constructor: "invalid",
    property: "allowed",
    getter: "invalid",
    setter: "invalid",
    variable: "allowed",
    constant: "invalid",
  },
};

function issue(message, rules = [], line = null, details = {}) {
  const out = { legal: false, error: message, rules, ...details };
  if (line != null) out.line = line;
  return { message, rules, line, ...details, toDict: () => out };
}

function indentWidth(line) {
  return line.length - line.replace(/^ */, "").length;
}

function makeId(prefix, name) {
  return `${prefix}_${String(name).replace(/[^\w]/g, "_")}`;
}

/* ---------------- expressions ---------------- */

// Index of the first `ch` outside parentheses, brackets and strings, or -1.
function topLevelIndex(text, ch, from = 0) {
  let depth = 0, inString = false;
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (inString) { if (c === "\\") i += 1; else if (c === '"') inString = false; continue; }
    if (c === ch && depth === 0) return i;
    if (c === '"') inString = true;
    else if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
  }
  return -1;
}

function lambdaHeader(src, from) {
  let i = from;
  while (/\s/.test(src[i] ?? "")) i += 1;
  if (src[i] !== "(") throw new Error("lambda needs a parameter list: lambda(x: number) -> number: x * 2");
  const close = topLevelIndex(src, ")", i + 1);
  if (close === -1) throw new Error("unclosed lambda parameter list");
  // LIRA-86: a bare parameter name takes its type from the call it is passed to.
  const params = parseParams(src.slice(i + 1, close).trim(), true);
  let k = close + 1;
  while (/\s/.test(src[k] ?? "")) k += 1;
  if (src.slice(k, k + 2) !== "->") throw new Error("lambda needs a result type: lambda(x: number) -> number: x * 2, or -> inferred");
  const colon = topLevelIndex(src, ":", k + 2);
  if (colon === -1) throw new Error("lambda needs : before its expression");
  const result = parseReturnType(src.slice(k + 2, colon));
  return { params, returns: result === INFERRED ? null : result, end: colon + 1 };
}

function tokenizeExpr(input) {
  const src = input.trim();
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '"') {
      // Lira string literals use JSON escapes, so printed IR strings reparse
      // to the same value. Never drop a backslash silently.
      let j = i + 1;
      while (j < src.length && src[j] !== '"') j += src[j] === "\\" ? 2 : 1;
      if (j >= src.length) throw new Error("unterminated string");
      let value;
      try {
        value = JSON.parse(src.slice(i, j + 1));
      } catch {
        throw new Error("invalid string escape; use JSON escapes such as \\n, \\t, \\\", \\\\ or \\u00e9");
      }
      tokens.push({ type: "string", value });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "-" && /[0-9]/.test(src[i + 1] || ""))) {
      const text = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(src.slice(i))[0];
      if (/[0-9.A-Za-z_]/.test(src[i + text.length] ?? "")) {
        throw Error("Expected a finite number representable in JSON");
      }
      const value = Number(text);
      if (!Number.isFinite(value) || Object.is(value, -0)) throw Error("Expected a finite number representable in JSON");
      tokens.push({ type: "number", value });
      i += text.length;
      continue;
    }
    if ("(),.[]:".includes(ch)) {
      tokens.push({ type: ch });
      i += 1;
      continue;
    }
    if (ch === "=" || ch === "!" || ch === "<" || ch === ">") {
      const two = src.slice(i, i + 2);
      if (COMPARE_OPS.has(two)) {
        tokens.push({ type: "op", value: two });
        i += 2;
        continue;
      }
      if (ch === "<" || ch === ">") {
        tokens.push({ type: "op", value: ch });
        i += 1;
        continue;
      }
      throw new Error(`invalid operator near ${JSON.stringify(src.slice(i))}`);
    }
    if (ADD_OPS.has(ch) || MUL_OPS.has(ch)) {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z_0-9]/.test(src[j])) j += 1;
      const word = src.slice(i, j);
      if (word === "lambda") {
        // D071: lambda(params) -> result: expression. The header is read from
        // the raw text so parameter types keep their own syntax.
        const header = lambdaHeader(src, j);
        tokens.push({ type: "lambda", params: header.params, returns: header.returns });
        i = header.end;
        continue;
      }
      if (word === "if") {
        // LIRA-83: if c then a else b is a conditional expression.
        tokens.push({ type: "if" });
      } else if (word === "and" || word === "or" || word === "not") {
        tokens.push({ type: "op", value: word });
      } else if (word === "true" || word === "false") {
        tokens.push({ type: "boolean", value: word === "true" });
      } else if (word === "null") {
        tokens.push({ type: "null" });
      } else if (
        word === "construct" ||
        word === "call" ||
        word === "await" ||
        word === "list" ||
        word === "map" ||
        word === "template" ||
        word === "record"
      ) {
        tokens.push({ type: "keyword", value: word });
      } else {
        tokens.push({ type: "id", value: word });
      }
      i = j;
      continue;
    }
    throw new Error(`unexpected character ${JSON.stringify(ch)} in expression`);
  }
  return tokens;
}

function parseExpression(input) {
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
    match(...types) {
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

function parseOr(p) {
  let left = parseAnd(p);
  while (p.peek()?.type === "op" && p.peek().value === "or") {
    p.take();
    left = { kind: "binary", op: "or", left, right: parseAnd(p) };
  }
  return left;
}

function parseAnd(p) {
  let left = parseCompare(p);
  while (p.peek()?.type === "op" && p.peek().value === "and") {
    p.take();
    left = { kind: "binary", op: "and", left, right: parseCompare(p) };
  }
  return left;
}

function parseCompare(p) {
  let left = parseAdd(p);
  while (p.peek()?.type === "op" && COMPARE_OPS.has(p.peek().value)) {
    const op = p.take().value;
    left = { kind: "binary", op, left, right: parseAdd(p) };
  }
  return left;
}

function parseAdd(p) {
  let left = parseMul(p);
  while (p.peek()?.type === "op" && ADD_OPS.has(p.peek().value)) {
    const op = p.take().value;
    left = { kind: "binary", op, left, right: parseMul(p) };
  }
  return left;
}

function parseMul(p) {
  let left = parseUnary(p);
  while (p.peek()?.type === "op" && MUL_OPS.has(p.peek().value)) {
    const op = p.take().value;
    left = { kind: "binary", op, left, right: parseUnary(p) };
  }
  return left;
}

function parseUnary(p) {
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

function parseArgListFromTokens(p) {
  const args = [];
  if (p.peek()?.type === ")") return args;
  args.push(parseOr(p));
  while (p.match(",")) {
    args.push(parseOr(p));
  }
  return args;
}

function parseCalleeFromParts(parts) {
  if (!parts.length) throw new Error("empty callee");
  if (parts.length === 1) return { kind: "ref", name: parts[0] };
  return { kind: "member", parts };
}

/** Member names may reuse expression keywords (e.g. this.store.list). */
function takeMemberName(p) {
  const next = p.peek();
  if (!next) return null;
  if (next.type === "id") return p.take().value;
  if (next.type === "keyword") return p.take().value;
  return null;
}

function parsePostfix(p) {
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
    const fields = [];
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

  let expr = parsePrimaryAtom(p);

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

function parseCallTail(p) {
  // LIRA-29 (D087): call (expr).m(...) calls a method on a computed value.
  if (p.peek()?.type === "(") {
    p.take();
    const receiver = parseOr(p);
    if (!p.match(")")) throw new Error("expected ) after the receiver of call (...)");
    if (p.peek()?.type !== ".") throw new Error("call (value) needs a method: call (a * b).toFixed(2)");
    return parseChain(p, receiver);
  }
  return parseChain(p, parsePathCall(p));
}

// call a.b().c(): each further .name(...) calls a method on the result.
function parseChain(p, expr) {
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

function parsePathCall(p) {
  const parts = [];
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

function parseCallExpr(src) {
  return parseExpression(`call ${src}`);
}

function parsePrimaryAtom(p) {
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
    const condition = parseOr(p);
    if (p.peek()?.type !== "id" || p.peek().value !== "then") throw new Error("expected then in if c then a else b");
    p.take();
    const then = parseOr(p);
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
    const inner = parseOr(p);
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

/* ---------------- types + headers ---------------- */

function splitTopLevel(text, sep) {
  const parts = [];
  let depthParen = 0;
  let depthBracket = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "(") depthParen += 1;
    else if (ch === ")") depthParen -= 1;
    else if (ch === "[") depthBracket += 1;
    else if (ch === "]") depthBracket -= 1;
    else if (ch === sep && depthParen === 0 && depthBracket === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter((p) => p.length);
}

// D060: `-> inferred` asks the checker to infer the result type from the
// return statements, like an omitted TypeScript annotation. IR: returns null.
const INFERRED = Symbol("inferred");
function parseReturnType(text) {
  return text.trim() === "inferred" ? INFERRED : parseType(text);
}

function parseType(text) {
  const s = text.trim();
  if (!s) throw new Error("empty type");
  // D071: function(number, string) -> boolean. A trailing ? belongs to the result.
  if (s.startsWith("function(")) {
    const close = topLevelIndex(s, ")", 9);
    const rest = close === -1 ? "" : s.slice(close + 1).trim();
    if (!rest.startsWith("->")) throw new Error(`function type needs -> result: ${JSON.stringify(s)}`);
    return { kind: "function", params: splitTopLevel(s.slice(9, close), ",").map(parseType), returns: parseType(rest.slice(2)) };
  }
  if (s.endsWith("?") && s.length > 1) {
    return { kind: "nullable", inner: parseType(s.slice(0, -1).trim()) };
  }
  // LIRA-84: record[name: type, ...]
  if (s.startsWith("record[") && s.endsWith("]")) {
    const fields = splitTopLevel(s.slice(7, -1), ",").map(part => {
      const colon = topLevelIndex(part, ":");
      if (colon === -1 || !/^[A-Za-z_]\w*$/.test(part.slice(0, colon).trim())) throw new Error(`record type fields are name: type: ${JSON.stringify(s)}`);
      return { name: part.slice(0, colon).trim(), type: parseType(part.slice(colon + 1)) };
    });
    return { kind: "record", fields };
  }
  if (s.startsWith("list[") && s.endsWith("]")) {
    return { kind: "list", element: parseType(s.slice(5, -1)) };
  }
  if (s.startsWith("map[") && s.endsWith("]")) {
    const inner = s.slice(4, -1);
    const parts = splitTopLevel(inner, ",");
    if (parts.length !== 2) {
      throw new Error(`map type requires key and value: ${JSON.stringify(s)}`);
    }
    return { kind: "map", key: parseType(parts[0]), value: parseType(parts[1]) };
  }
  if (/^[A-Za-z_][\w]*$/.test(s)) return s;
  throw new Error(`invalid type: ${JSON.stringify(s)}`);
}

function splitTrailingType(header) {
  let depthParen = 0;
  let depthBracket = 0;
  let colon = -1;
  for (let i = 0; i < header.length; i += 1) {
    const ch = header[i];
    if (ch === "(") depthParen += 1;
    else if (ch === ")") depthParen -= 1;
    else if (ch === "[") depthBracket += 1;
    else if (ch === "]") depthBracket -= 1;
    else if (ch === ":" && depthParen === 0 && depthBracket === 0) {
      colon = i;
      break;
    }
  }
  if (colon === -1) return { header, valueType: null };
  const left = header.slice(0, colon).trim();
  const right = header.slice(colon + 1).trim();
  if (!/(?:^|\s)[A-Za-z_][\w]*$/.test(left)) return { header, valueType: null };
  return { header: left, valueType: parseType(right) };
}

function parseImportItems(chunk) {
  const items = [];
  for (const raw of chunk.split(",")) {
    const part = raw.trim();
    if (!part) continue;
    let m = part.match(/^([A-Za-z_][\w]*)\s+as\s+([A-Za-z_][\w]*)$/);
    if (m) {
      items.push({ name: m[1], alias: m[2] });
      continue;
    }
    m = part.match(/^([A-Za-z_][\w]*)$/);
    if (m) {
      items.push({ name: m[1], alias: null });
      continue;
    }
    throw new Error(`invalid import item: ${JSON.stringify(part)}`);
  }
  return items;
}

function splitParamsAndRest(text) {
  // returns { beforeParams, paramsText, afterParams } if (...) present at top level
  const open = text.indexOf("(");
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") {
      depth -= 1;
      if (depth === 0) {
        return {
          before: text.slice(0, open).trim(),
          paramsText: text.slice(open + 1, i).trim(),
          after: text.slice(i + 1).trim(),
        };
      }
    }
  }
  throw new Error("unclosed parameter list");
}

function parseParams(paramsText, contextual = false) {
  if (!paramsText) return [];
  return splitTopLevel(paramsText, ",").map((part) => {
    const colon = part.indexOf(":");
    if (colon === -1 && contextual && /^[A-Za-z_]\w*$/.test(part.trim())) return { name: part.trim(), type: null };
    if (colon === -1) throw new Error(`invalid parameter: ${JSON.stringify(part)}`);
    const name = part.slice(0, colon).trim();
    const typeText = part.slice(colon + 1).trim();
    if (!/^[A-Za-z_][\w]*$/.test(name)) {
      throw new Error(`invalid parameter name: ${JSON.stringify(name)}`);
    }
    return { name, type: parseType(typeText) };
  });
}

function parseDefineHeader(rest) {
  let working = rest.trim();
  let initExpr = null;
  const eq = working.indexOf("=");
  // only treat = as init when not inside quotes; simple scan
  if (eq !== -1) {
    let inStr = null;
    let depth = 0;
    for (let i = 0; i < working.length; i += 1) {
      const ch = working[i];
      if (inStr) {
        if (ch === "\\" && i + 1 < working.length) {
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
      if (ch === "(") depth += 1;
      else if (ch === ")") depth -= 1;
      else if (ch === "=" && depth === 0) {
        initExpr = parseExpression(working.slice(i + 1));
        working = working.slice(0, i).trim();
        break;
      }
    }
  }

  let params = [];
  let returnType = null;
  // A ( after a top-level : belongs to a function type annotation, not to parameters.
  const typeColon = topLevelIndex(working, ":");
  const open = working.indexOf("(");
  const split = open !== -1 && (typeColon === -1 || open < typeColon) ? splitParamsAndRest(working) : null;
  let header = working;
  if (split) {
    header = split.before;
    params = parseParams(split.paramsText);
    if (split.after.startsWith("->")) {
      returnType = parseReturnType(split.after.slice(2));
    } else if (split.after) {
      throw new Error(`unexpected tokens after parameters: ${JSON.stringify(split.after)}`);
    }
  } else {
    const arrowAt = header.indexOf("->");
    if (arrowAt !== -1 && (typeColon === -1 || arrowAt < typeColon)) {
      returnType = parseReturnType(header.slice(arrowAt + 2));
      header = header.slice(0, arrowAt).trim();
    }
  }

  const splitType = splitTrailingType(header);
  header = splitType.header;
  const valueType = splitType.valueType;

  // D091: define function name[T, U](...) declares type parameters.
  let typeParams = null;
  const generic = /^(.*\S)\[([^\]]*)\]$/.exec(header.trim());
  if (generic) {
    header = generic[1];
    typeParams = generic[2].split(",").map(t => t.trim());
    if (typeParams.some(t => !/^[A-Za-z_]\w*$/.test(t))) throw new Error("type parameters are names: name[T, U]");
  }
  const tokens = header.split(/\s+/).filter(Boolean);
  if (!tokens.length) throw new Error("empty define");

  const modifiers = new Set();
  let i = 0;
  while (i < tokens.length && MODIFIERS.has(tokens[i])) {
    modifiers.add(tokens[i]);
    i += 1;
  }

  if (i >= tokens.length || !KINDS.has(tokens[i])) {
    throw new Error(
      `declaration kind missing or kind-before-name violated (saw ${JSON.stringify(tokens.slice(i))})`,
    );
  }
  const kind = tokens[i++];

  let name;
  if (kind === "constructor") {
    name = "constructor";
  } else {
    if (i >= tokens.length) throw new Error(`${kind} declaration is missing a name`);
    name = tokens[i++];
  }

  let extendsName = null;
  let implementsList = [];
  while (i < tokens.length) {
    if (tokens[i] === "extends") {
      i += 1;
      if (i >= tokens.length) throw new Error("extends requires a type name");
      extendsName = tokens[i++];
      continue;
    }
    if (tokens[i] === "implements") {
      i += 1;
      if (i >= tokens.length) throw new Error("implements requires at least one type name");
      implementsList = tokens
        .slice(i)
        .join(" ")
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      i = tokens.length;
      continue;
    }
    throw new Error(`unexpected token in define header: ${JSON.stringify(tokens[i])}`);
  }

  if (typeParams && kind !== "function") throw new Error("only functions take type parameters");
  return {
    typeParams,
    modifiers,
    kind,
    name,
    extendsName,
    implementsList,
    params,
    returnType,
    valueType,
    initExpr,
  };
}

function validateModifiers(kind, modifiers, scope, lineNo) {
  const issues = [];
  const row = MATRIX;
  for (const mod of [...modifiers].sort()) {
    const status = row[mod]?.[kind];
    if (!status) {
      issues.push(issue(`${mod} is not defined for ${kind}`, ["keyword-matrix-v0"], lineNo));
      continue;
    }
    if (status === "invalid") {
      issues.push(issue(`${mod} is invalid on ${kind}`, [`keyword-matrix-v0 ${mod}/${kind}`], lineNo));
    } else if (status === "deferred") {
      issues.push(
        issue(`${mod} on ${kind} is deferred in v0 and must be rejected`, [
          `keyword-matrix-v0 ${mod}/${kind}`,
          "D010",
        ], lineNo),
      );
    }
    if (mod === "export" && scope !== "module") {
      issues.push(issue("export is only valid at module/exportable scope", ["D006"], lineNo));
    }
    if (VISIBILITY.has(mod) && scope !== "class" && scope !== "interface") {
      issues.push(
        issue("visibility modifiers are only valid on type members", ["D007"], lineNo),
      );
    }
    if (VISIBILITY.has(mod) && scope === "interface") {
      issues.push(
        issue("interface members are always public; remove the visibility modifier", ["D007", "D053"], lineNo),
      );
    }
  }

  if (MODULE_ONLY_KINDS.has(kind) && scope !== "module") {
    issues.push(
      issue(`define ${kind} is only valid at module scope in v0`, [
        "keyword-matrix-v0 scope validity",
      ], lineNo),
    );
  }
  if (MEMBER_KINDS.has(kind) && scope !== "class" && scope !== "interface") {
    if (kind === "method") {
      issues.push(
        issue("define method is invalid at module scope; use define function", [
          "D009",
          "keyword-matrix-v0 scope validity",
        ], lineNo),
      );
    } else if (kind === "constructor") {
      issues.push(
        issue("define constructor is only valid inside a class", ["F6", "keyword-matrix-v0"], lineNo),
      );
    } else {
      issues.push(
        issue(`define ${kind} is only valid inside a class`, [
          "keyword-matrix-v0 scope validity",
        ], lineNo),
      );
    }
  }
  if (kind === "constructor" && scope === "interface") {
    issues.push(issue("constructor is invalid inside interface", ["F7"], lineNo));
  }
  return issues;
}

function findBodyOwner(stack) {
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

function attachNode(stack, body, node, indent, issues, lineNo) {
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

function attachStatement(stack, body, stmt, indent, issues, lineNo) {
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

/* ---------------- main review ---------------- */

function reviewSource(text) {
  const issues = [];
  let module = null;
  const body = [];
  /** @type {{indent: number, node: any, scope: string}[]} */
  const stack = [];
  const locations = new WeakMap();
  const counters = { imp: 0, exp: 0, stmt: 0 };

  const lines = text.split(/\r?\n/);
  for (let idx = 1; idx <= lines.length; idx += 1) {
    const raw = lines[idx - 1];
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    if (raw.includes("\t")) {
      issues.push(issue("tabs are not allowed; use spaces", ["D005"], idx));
      continue;
    }

    const indent = indentWidth(raw);
    const line = raw.trim();
    // D090: catch and finally continue a try at the same indent, like else.
    const catchMatch = /^catch(?:\s+([A-Za-z_]\w*))?$/.exec(line);
    const isElse = line === "else" || line === "finally" || !!catchMatch;
    const addModuleItem = node => { locations.set(node, idx); body.push(node); };
    const addStatement = stmt => {
      locations.set(stmt, idx);
      attachStatement(stack, body, stmt, indent, issues, idx);
    };

    if (isElse) {
      while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
    } else {
      while (stack.length && indent <= stack[stack.length - 1].indent) stack.pop();
    }

    const scope = stack.length ? stack[stack.length - 1].scope : "module";
    const owner = stack.length ? stack[stack.length - 1].node : null;

    if (isElse && line !== "else") {
      const frame = stack.length ? stack[stack.length - 1] : null;
      const inTry = frame && frame.indent === indent && ["try_body", "catch_body"].includes(frame.scope);
      if (!inTry || (catchMatch && frame.scope !== "try_body")) {
        issues.push(issue(`${catchMatch ? "catch" : "finally"} without matching try`, ["D090"], idx));
        continue;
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
      continue;
    }

    if (line === "try") {
      counters.stmt += 1;
      const tryNode = { id: `stmt_${counters.stmt}`, op: "try", body: [], catch: null, finally: null };
      addStatement(tryNode);
      const bodyOwner = findBodyOwner(stack);
      if (bodyOwner && Array.isArray(bodyOwner.bodyRef) && bodyOwner.bodyRef.includes(tryNode)) {
        stack.push({ indent, node: tryNode, scope: "try_body", bodyRef: tryNode.body });
      }
      continue;
    }

    if (isElse) {
      const frame = stack.length ? stack[stack.length - 1] : null;
      if (!frame || frame.scope !== "if_then" || frame.indent !== indent) {
        issues.push(issue("else without matching if", ["F10"], idx));
        continue;
      }
      if (frame.node.else) {
        issues.push(issue("if already has an else branch", ["F10"], idx));
        continue;
      }
      frame.node.else = [];
      frame.scope = "if_else";
      frame.bodyRef = frame.node.else;
      continue;
    }

    if (line.startsWith("if ")) {
      let condition;
      try {
        condition = parseExpression(line.slice("if ".length));
      } catch (err) {
        issues.push(issue(err.message, ["F10", "F9"], idx));
        continue;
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
      // Only push if attach succeeded (node present in some body)
      const bodyOwner = findBodyOwner(stack);
      if (bodyOwner && Array.isArray(bodyOwner.bodyRef) && bodyOwner.bodyRef.includes(ifNode)) {
        stack.push({
          indent,
          node: ifNode,
          scope: "if_then",
          bodyRef: ifNode.then,
        });
      }
      continue;
    }

    if (line.startsWith("module ")) {
      if (indent !== 0) {
        issues.push(issue("module header must be at top level", ["keyword-dsl-v0"], idx));
      }
      const name = line.slice("module ".length).trim();
      if (!/^[A-Za-z_][\w]*$/.test(name)) {
        issues.push(issue(`invalid module name: ${JSON.stringify(name)}`, ["keyword-dsl-v0"], idx));
        continue;
      }
      if (module) {
        issues.push(issue("only one module header allowed in v0", ["keyword-dsl-v0"], idx));
        continue;
      }
      module = { id: makeId("mod", name), op: "module", name };
      continue;
    }

    // LIRA-85: external type Name / external value name declare names that
    // the environment provides. Their types and members stay unknown.
    if (line.startsWith("external ")) {
      const m = line.match(/^external\s+(type|value)\s+([A-Za-z_]\w*)$/);
      if (indent !== 0 || !module || !m) {
        issues.push(issue(indent !== 0 || !module ? "external must follow the module header at top level" : `invalid external syntax: ${line}`, ["keyword-dsl-v0"], idx));
        continue;
      }
      module.externals ??= [];
      if (module.externals.some(x => x.name === m[2])) issues.push(issue(`${m[2]} is already external`, ["keyword-dsl-v0"], idx));
      else module.externals.push({ kind: m[1], name: m[2] });
      continue;
    }

    if (line.startsWith("import ")) {
      if (indent !== 0) {
        issues.push(issue("import must be at module scope", ["keyword-dsl-v0"], idx));
      }

      let m = line.match(/^import\s+all\s+from\s+"([^"]+)"\s+as\s+([A-Za-z_][\w]*)$/);
      if (m) {
        counters.imp += 1;
        addModuleItem({
          id: `imp_${counters.imp}`,
          op: "import",
          source: m[1],
          style: "namespace",
          alias: m[2],
        });
        continue;
      }

      m = line.match(/^import\s+default\s+from\s+"([^"]+)"(?:\s+as\s+[A-Za-z_][\w]*)?$/);
      if (m) {
        issues.push(
          issue("default import is deferred in v0 and must be rejected", [
            "D013",
            "keyword-matrix-v0 import default",
          ], idx),
        );
        continue;
      }

      m = line.match(/^import\s+(.+?)\s+from\s+"([^"]+)"$/);
      if (!m) {
        issues.push(issue(`invalid import syntax: ${line}`, ["keyword-dsl-v0"], idx));
        continue;
      }
      const head = m[1].trim();
      const source = m[2];
      if (head === "all") {
        issues.push(
          issue('namespace import requires: import all from "src" as Name', [
            "keyword-matrix-v0 import all",
          ], idx),
        );
        continue;
      }
      try {
        const items = parseImportItems(head);
        counters.imp += 1;
        addModuleItem({
          id: `imp_${counters.imp}`,
          op: "import",
          source,
          style: "named",
          items,
        });
      } catch (err) {
        issues.push(issue(err.message, ["D008"], idx));
      }
      continue;
    }

    if (line.startsWith("export ")) {
      if (indent !== 0) {
        issues.push(issue("export operation must be at module scope", ["D006"], idx));
      }
      const rest = line.slice("export ".length).trim();
      if (rest.startsWith("default")) {
        issues.push(
          issue("default export is deferred in v0 and must be rejected", ["D013"], idx),
        );
        continue;
      }
      if (rest.includes(" from ")) {
        issues.push(
          issue('export Name from "src" is deferred in v0', [
            "D013",
            "keyword-matrix-v0 export from",
          ], idx),
        );
        continue;
      }
      try {
        const items = parseImportItems(rest);
        counters.exp += 1;
        addModuleItem({ id: `exp_${counters.exp}`, op: "export", items });
      } catch (err) {
        issues.push(issue(err.message, ["D008"], idx));
      }
      continue;
    }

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
        continue;
      }
      counters.stmt += 1;
      addStatement({ id: `stmt_${counters.stmt}`, op: line });
      continue;
    }

    if (line.startsWith("return")) {
      if (line !== "return" && !line.startsWith("return ")) {
        issues.push(issue(`invalid return statement: ${line}`, ["F1"], idx));
        continue;
      }
      counters.stmt += 1;
      let value = null;
      if (line.startsWith("return ")) {
        try {
          value = parseExpression(line.slice("return ".length));
        } catch (err) {
          issues.push(issue(err.message, ["F3"], idx));
          continue;
        }
      }
      addStatement({ id: `stmt_${counters.stmt}`, op: "return", value });
      continue;
    }

    if (line.startsWith("throw")) {
      if (!line.startsWith("throw ")) {
        issues.push(issue(`invalid throw statement: ${line}`, ["F15"], idx));
        continue;
      }
      try {
        // LIRA-32: any expression; the checker requires a known string.
        const value = parseExpression(line.slice("throw ".length));
        counters.stmt += 1;
        addStatement({ id: `stmt_${counters.stmt}`, op: "throw", value });
      } catch (err) {
        issues.push(issue(err.message, ["F15"], idx));
      }
      continue;
    }

    if (line.startsWith("assign ")) {
      const m = line.match(/^assign\s+([A-Za-z_][\w]*)\s*([-+*/]?)=(?!=)\s*(.+)$/);
      if (!m) {
        issues.push(issue(`invalid assign syntax: ${line}`, ["F2"], idx));
        continue;
      }
      try {
        const value = parseExpression(m[3]);
        counters.stmt += 1;
        // LIRA-83: assign x += v updates x in place.
        if (m[2]) addStatement({ id: `stmt_${counters.stmt}`, op: "update", target: { kind: "ref", name: m[1] }, operator: m[2], value });
        else addStatement({ id: `stmt_${counters.stmt}`, op: "assign", name: m[1], value });
      } catch (err) {
        issues.push(issue(err.message, ["F2", "F3"], idx));
      }
      continue;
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
        continue;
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
          continue;
        }
        addStatement({
          id: `stmt_${counters.stmt}`,
          op: "set",
          target,
          value,
        });
      } catch (err) {
        issues.push(issue(err.message, ["F6", "F12"], idx));
      }
      continue;
    }

    // LIRA-30: while repeats its body as long as the condition holds.
    if (line.startsWith("while ")) {
      let condition;
      try {
        condition = parseExpression(line.slice("while ".length));
      } catch (err) {
        issues.push(issue(err.message, ["F13", "F9"], idx));
        continue;
      }
      counters.stmt += 1;
      const whileNode = { id: `stmt_${counters.stmt}`, op: "while", condition, body: [] };
      addStatement(whileNode);
      const bodyOwner = findBodyOwner(stack);
      if (bodyOwner && Array.isArray(bodyOwner.bodyRef) && bodyOwner.bodyRef.includes(whileNode)) {
        stack.push({ indent, node: whileNode, scope: "while_body", bodyRef: whileNode.body });
      }
      continue;
    }

    if (line.startsWith("for ")) {
      const m = line.match(/^for\s+([A-Za-z_][\w]*)\s+in\s+(.+)$/);
      if (!m) {
        issues.push(issue(`invalid for syntax: ${line}`, ["F13"], idx));
        continue;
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
      } catch (err) {
        issues.push(issue(err.message, ["F13"], idx));
      }
      continue;
    }

    // LIRA-31 (D082): await call f(x) as a statement.
    if (line.startsWith("await ")) {
      try {
        const expr = parseExpression(line);
        if (expr.kind !== "await") throw new Error("an await statement is await call f(...)");
        counters.stmt += 1;
        addStatement({ id: `stmt_${counters.stmt}`, op: "await", value: expr.expr });
      } catch (err) {
        issues.push(issue(err.message, ["F4"], idx));
      }
      continue;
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
      } catch (err) {
        issues.push(issue(err.message, ["F4"], idx));
      }
      continue;
    }

    // LIRA-84: define [export] type Name = record[...] names a record type.
    const alias = line.match(/^define\s+(export\s+)?type\s+([A-Za-z_]\w*)\s*=\s*(.+)$/);
    if (alias) {
      if (indent !== 0) {
        issues.push(issue("type must be defined at module scope", ["keyword-dsl-v0"], idx));
        continue;
      }
      try {
        const type = parseType(alias[3]);
        if (type?.kind !== "record") throw new Error("a named type stands for a record type: define type User = record[name: string]");
        counters.stmt += 1;
        addModuleItem({ id: makeId("type", alias[2]), op: "define", kind: "type", name: alias[2], modifiers: alias[1] ? { export: true } : {}, type });
      } catch (err) {
        issues.push(issue(err.message, ["keyword-dsl-v0"], idx));
      }
      continue;
    }

    if (line.startsWith("define ")) {
      const rest = line.slice("define ".length).trim();
      let parsed;
      try {
        parsed = parseDefineHeader(rest);
      } catch (err) {
        let msg = err.message;
        let rules =
          msg.includes("kind") || msg.includes("missing a name")
            ? ["D004"]
            : ["keyword-dsl-v0"];
        if (/\bmethod\b/.test(rest) && !/\bmethod\s+[A-Za-z_]/.test(rest) && rest.split(/\s+/).includes("export")) {
          rules = ["D004", "D006"];
          msg =
            "declaration is incomplete: export is a modifier and method name is missing; also export is invalid on method";
        }
        issues.push(issue(msg, rules, idx));
        continue;
      }

      const {
        typeParams,
        modifiers,
        kind,
        name,
        extendsName,
        implementsList,
        params,
        returnType,
        valueType,
        initExpr,
      } = parsed;
      issues.push(...validateModifiers(kind, modifiers, scope, idx));

      if (kind === "method" && modifiers.has("abstract")) {
        if (scope === "interface") {
          // ok — interface methods are abstract-like
        } else if (!owner || owner.kind !== "class" || !owner.modifiers?.abstract) {
          issues.push(
            issue("abstract method requires an abstract class owner", [
              "keyword-matrix-v0 abstract method note",
            ], idx),
          );
        }
      }

      if (kind === "method" && scope === "interface" && !modifiers.has("abstract")) {
        // treat as abstract-like; body must be null
      }

      if (initExpr && kind !== "variable" && kind !== "constant" && kind !== "property") {
        issues.push(
          issue(`initializer is only valid on variable, constant, or property`, ["F2", "F5"], idx),
        );
      }

      if (
        valueType &&
        kind !== "property" &&
        kind !== "variable" &&
        kind !== "constant"
      ) {
        issues.push(
          issue(`value type annotation is only valid on property, variable, or constant`, ["F5"], idx),
        );
      }

      const node = {
        id: makeId("decl", name === "constructor" ? `${owner?.name || "x"}_constructor` : name),
        op: "define",
        kind,
        name,
        modifiers: Object.fromEntries([...modifiers].sort().map((m) => [m, true])),
      };

      if (kind === "class" || kind === "interface") {
        node.extends = extendsName;
        node.implements = implementsList;
        node.members = [];
      } else if (CALLABLE_KINDS.has(kind)) {
        if (typeParams) node.typeParams = typeParams;
        // D088: a getter declares its result (or -> inferred); a setter has none.
        if (kind === "getter" && !returnType) {
          issues.push(issue("define getter needs a result type: -> T or -> inferred", ["D088"], idx));
        }
        if (kind === "setter" && returnType) {
          issues.push(issue("define setter has no result type; remove -> ...", ["D088"], idx));
        }
        node.params = params;
        if (returnType === INFERRED) node.returns = null;
        else if (returnType) node.returns = returnType;
        const abstractLike =
          modifiers.has("abstract") || (scope === "interface" && kind === "method");
        node.body = abstractLike ? null : [];
        if (scope === "interface" && kind === "method" && node.body !== null) {
          // force null
          node.body = null;
        }
      } else if (kind === "property") {
        if (returnType) {
          issues.push(issue("property cannot use -> return type; use `name: type`", ["F5"], idx));
        }
        if (params.length) {
          issues.push(issue("property cannot have parameters", ["F5"], idx));
        }
        if (valueType) node.type = valueType;
        if (initExpr) node.init = initExpr;
      } else if (kind === "variable" || kind === "constant") {
        if (valueType) node.type = valueType;
        if (initExpr) node.init = initExpr;
      }

      // interface method with body statements later will fail when attaching

      locations.set(node, idx);
      attachNode(stack, body, node, indent, issues, idx);

      if (kind === "class") stack.push({ indent, node, scope: "class" });
      else if (kind === "interface") stack.push({ indent, node, scope: "interface" });
      else if (CALLABLE_KINDS.has(kind) && node.body !== null) {
        stack.push({
          indent,
          node,
          scope: kind,
          bodyRef: node.body,
        });
      }
      continue;
    }

    issues.push(issue(`unsupported keyword statement: ${line}`, ["keyword-dsl-v0"], idx));
  }

  if (!module) issues.push(issue("missing module header", ["keyword-dsl-v0"]));

  // Check structural errors before resolving names.
  function walk(nodes, inInterface = false) {
    for (const n of nodes || []) {
      if (n.op === "define" && n.kind === "interface") {
        for (const m of n.members || []) {
          if (m.kind === "method" && m.body !== null && m.body !== undefined) {
            issues.push(
              issue("interface methods must not have bodies", ["F7"], null),
            );
          }
          if (m.kind === "constructor") {
            issues.push(issue("constructor is invalid inside interface", ["F7"], null));
          }
        }
        walk(n.members, true);
      } else if (n.op === "define" && (n.kind === "class" || n.kind === "interface")) {
        walk(n.members, n.kind === "interface");
      } else if (n.op === "define" && Array.isArray(n.body)) {
        walk(n.body, inInterface);
      }
    }
  }
  walk(body);
  if (!issues.length) checkBindings(body, (node, path, code, message, token) => {
    if (!node) {
      issues.push(issue(message, ["D046"], 1, { code, severity: "error", path }));
      return;
    }
    const line = locations.get(node);
    const raw = lines[line - 1];
    const words = raw.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*/g);
    const match = token && Array.from(words).find(m => m[0] === token || m[0].startsWith(token + "."));
    const column = code === "return-type-mismatch" && node.value
      ? raw.match(/^\s*return\s+/)[0].length + 1
      : (match?.index ?? indentWidth(raw)) + 1;
    const rules = code === "return-type-mismatch" ? ["F1", "D043"]
      : code === "immutable-binding" ? ["F2", "D020"]
      : ["unresolved-name", "uninitialized-name", "duplicate-name", "unsupported-shadow", "unsupported-global-write"].includes(code)
        ? ["D046"] : ["D053"];
    const endColumn = match ? column + token.length : raw.trimEnd().length + 1;
    issues.push(issue(message, rules, line, { code, severity: "error", path, column, endColumn }));
  }, { externals: module?.externals });

  if (issues.length) {
    return {
      legal: false,
      issues,
      toDict: () => ({ legal: false, issues: issues.map((i) => i.toDict()) }),
    };
  }
  return { legal: true, ir: { module, body }, issues: [], spans: lineSpans(text, body, locations),
    toDict: () => ({ legal: true, ir: { module, body } }) };
}

// LIRA-36: the source range of each declaration and statement, keyed by IR
// path: its line without indentation and trailing spaces, in UTF-16 offsets.
function lineSpans(text, body, locations) {
  const starts = [0];
  for (const match of text.matchAll(/\r?\n/g)) starts.push(match.index + match[0].length);
  const spans = {};
  (function walk(value, path) {
    if (!value || typeof value !== "object") return;
    const line = locations.get(value);
    if (line) {
      const start = starts[line - 1];
      const raw = text.slice(start, starts[line] ?? text.length).replace(/\r?\n$/, "");
      const indent = raw.length - raw.trimStart().length;
      spans[path] = { start: start + indent, end: start + raw.trimEnd().length };
    }
    for (const [k, child] of Object.entries(value)) walk(child, path + "/" + k);
  })(body, "/body");
  return spans;
}

function normalizeIr(node) {
  if (Array.isArray(node)) return node.map(normalizeIr);
  if (node && typeof node === "object") {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === "modifiers" && v && typeof v === "object") {
        out[k] = Object.fromEntries(
          Object.entries(v)
            .filter(([, mv]) => mv)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([mk]) => [mk, true]),
        );
      } else {
        out[k] = normalizeIr(v);
      }
    }
    return out;
  }
  return node;
}

export { reviewSource, normalizeIr, parseExpression };
