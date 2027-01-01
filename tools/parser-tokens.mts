// Expression tokens, including lambda headers.
import { topLevelIndex } from "./parser-helpers.mts";
import { INFERRED, parseReturnType } from "./parser-types.mts";
import { parseParams } from "./parser-params.mts";

const COMPARE_OPS = new Set(["==", "!=", "<=", ">=", "<", ">"]);
const ADD_OPS = new Set(["+", "-"]);
const MUL_OPS = new Set(["*", "/"]);

function lambdaHeader(src: any, from: any) {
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

function tokenizeExpr(input: any) {
  const src = input.trim();
  const tokens: any[] = [];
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
      const text = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(src.slice(i))![0];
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

export { tokenizeExpr };
