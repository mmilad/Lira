// @ts-nocheck
import { issue } from "./issues.mts";
import { types, unsupported, omitted, expect, children, hasComment, cpythonChecks } from "./python-checks.mts";

let parser: any;
export function bindPythonParser(value: any) { parser = value; }

export function importPython(source: any, name: any = "input"): any {
  const tree = parser.parse(source);
  const issues = [], spans = {};
  const text = (n: any) => source.slice(n.from, n.to);
  const located = (start: any, end: any, message: any) => {
    const prefix = source.slice(0, start).split(/\r\n|[\r\n]/);
    return issue("python", "py-syntax", message, { start, end, line: prefix.length, column: prefix.at(-1).length + 1 });
  };
  tree.iterate({ enter(n) {
    if (!n.type.isError) return;
    issues.push(located(n.from, n.to, "Python parser encountered invalid syntax."));
  } });
  if (!issues.length) {
    const problem = cpythonChecks(source, tree);
    if (problem) issues.push(located(problem.start, problem.start, "Invalid Python: " + problem.message + "."));
  }
  if (issues.length) return { ir: null, issues, source };
  let pending = [];
  function mark(n: any, path: any): any {
    pending.push(path);
    spans[path] = { start: n.from, end: n.from + text(n).trimEnd().length };
  }
  function expr(n: any, path: any): any {
    mark(n, path);
    const raw = text(n), parts = children(n);
    const literal = (type: any, value: any) => ({ kind: "literal", type, value });
    if (n.name === "VariableName") return { kind: "ref", name: raw };
    if (n.name === "Boolean") return literal("boolean", raw === "True");
    if (n.name === "None") return literal("null", null);
    if (n.name === "Number" && /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw) && /[.eE]/.test(raw) && Number.isFinite(Number(raw))) {
      return literal("number", Number(raw));
    }
    // Only decode strings whose literal content has identical meaning.
    if (n.name === "String" && !/[\x00-\x1f]/.test(raw) && /^(?:"[^"\\\r\n]*"|'[^'\\\r\n]*')$/.test(raw)) {
      return literal("string", raw.slice(1, -1));
    }
    if (n.name === "ParenthesizedExpression" && parts.length === 3) return expr(parts[1], path);
    // D094: an expression with a comment keeps its exact text. The structure
    // checks below (boolean grouping, chained comparisons) would misread it.
    // This follows the unwrap above: the writer adds parentheses around opaque text.
    if (hasComment(n)) return { kind: "opaque", language: "py", syntax: n.name, text: raw };
    // D092: a positional call of a plain name. print and append stay native:
    // Lira's builtins format and mutate differently from Python's.
    const call = callParts(n);
    if (call) return { kind: "call", callee: { kind: "ref", name: call.name },
      args: call.args.map((a: any, k: any) => expr(a, path + "/args/" + k)) };
    if (n.name === "UnaryExpression" && parts.length === 2 && ["-", "not"].includes(text(parts[0]))) {
      // Lezer 1.1.22 can group "not a and b" as "not (a and b)".
      // Preserve the entire unparenthesized expression before printing adds parentheses.
      const op = text(parts[0]);
      let operand = parts[1];
      // The outermost not must retain the entire chain, even for "not not a and b".
      while (operand.name === "UnaryExpression" && text(operand.firstChild) === "not") {
        operand = operand.lastChild;
      }
      if (op === "not" && operand.name === "BinaryExpression" &&
          ["and", "or"].includes(text(children(operand)[1]))) {
        return { kind: "opaque", language: "py", syntax: n.name, text: raw };
      }
      return { kind: "unary", op, expr: expr(parts[1], path + "/expr") };
    }
    if (n.name === "BinaryExpression" && parts.length === 3) {
      const op = text(parts[1]);
      // Chained comparisons evaluate their middle operand only once in Python.
      const cmp = ["==", "!=", "<", ">", "<=", ">="];
      const chain = parts[0].name === "BinaryExpression" && cmp.includes(text(children(parts[0])[1]));
      if (["+", "-", "*"].includes(op) || (cmp.includes(op) && !chain)) {
        return { kind: "binary", op, left: expr(parts[0], path + "/left"), right: expr(parts[2], path + "/right") };
      }
    }
    // Keep Python integers, division, calls and other native expressions exact.
    return { kind: "opaque", language: "py", syntax: n.name, text: raw };
  }

  function callParts(n: any): any {
    if (n?.name !== "CallExpression" || hasComment(n)) return null;
    const [callee, list, ...rest] = children(n);
    if (rest.length || callee?.name !== "VariableName" || list?.name !== "ArgList") return null;
    const name = text(callee);
    if (["print", "append"].includes(name)) return null;
    const tokens = children(list);
    // Only "(" a, b ")": no keywords, stars, comprehensions or trailing comma.
    let cursor = list.from;
    for (const t of tokens) { if (source.slice(cursor, t.from).trim()) return null; cursor = t.to; }
    if (source.slice(cursor, list.to).trim()) return null;
    const items = tokens.slice(1, -1), args = [];
    for (let k = 0; k < items.length; k++) {
      if (k % 2) { if (items[k].name !== "," || k === items.length - 1) return null; continue; }
      if (["AssignOp", "*", "**", "for", "async", "if"].includes(items[k].name)) return null;
      args.push(items[k]);
    }
    if (items.length && items.length % 2 === 0) return null;
    return { name, args };
  }

  // A native statement can stay inside a modeled suite when moving it
  // cannot change indentation inside its text (including multiline strings).
  // end extends the text over a comment on the statement's last line (D094).
  function native(n: any, path: any, depth: any, end: any = n.to): any {
    const raw = source.slice(n.from, end).replace(/[\r\n]+$/, "");
    if (/[\r\n]/.test(raw)) {
      const start = source.lastIndexOf("\n", n.from - 1) + 1;
      expect(source.slice(start, n.from) === "    ".repeat(depth));
    }
    spans[path] = { start: n.from, end: n.from + raw.length };
    pending.push(path);
    return { op: "opaque", language: "py", syntax: n.name, text: raw };
  }

  // D092: Python locals belong to the function, Lira locals to their block.
  // The first assignment of a name defines it in the current block; later
  // assignments where it is visible write it. Reading it outside that block
  // stays an unresolved name for the checker, never a silent rebinding.
  let scopes = [];
  const visible = (name: any) => scopes.some((sc: any) => sc.has(name));
  function branchIf(parts: any, k: any, at: any, depth: any): any {
    // if/elif chains read as nested ifs in the else branch (same CPython AST).
    const condition = expr(parts[k + 1], at + "/condition");
    const then = block(parts[k + 2], at + "/then", depth + 1);
    const next = parts[k + 3];
    let otherwise = null;
    if (next?.name === "else") { expect(parts.length === k + 5); otherwise = block(parts[k + 4], at + "/else", depth + 1); }
    else if (next?.name === "elif") {
      const inner = at + "/else/0";
      spans[inner] = { start: next.from, end: parts.at(-1).to };
      pending.push(inner);
      otherwise = [branchIf(parts, k + 3, inner, depth)];
    } else expect(!next);
    return { op: "if", condition, then, else: otherwise };
  }
  function block(n: any, path: any, depth: any): any {
    expect(n?.name === "Body");
    const statements = children(n).slice(1);
    if (statements.length === 1 && statements[0].name === "PassStatement") return [];
    // D094: Lezer places a comment line between two statements of a suite
    // into its Body, and a comment after code into the Body that holds that
    // line. A comment on its own line at the suite's indentation becomes an
    // opaque Comment statement; a comment after a statement stays in that
    // statement's native text. Any other placement (after a header colon,
    // another column, before else) keeps the declaration opaque.
    const first = statements.find((s: any) => s.name !== "Comment");
    expect(first);
    const lineStart = (at: any) => Math.max(source.lastIndexOf("\n", at - 1), source.lastIndexOf("\r", at - 1)) + 1;
    const indent = source.slice(lineStart(first.from), first.from);
    const items = [];
    for (const s of statements) {
      if (s.name !== "Comment") { items.push({ node: s, end: null }); continue; }
      const prefix = source.slice(lineStart(s.from), s.from);
      if (!/\S/.test(prefix)) { expect(prefix === indent); items.push({ comment: s }); continue; }
      const prev = items.at(-1);
      expect(prev?.node && prev.end === null);
      const between = source.slice(prev.node.from + text(prev.node).trimEnd().length, s.from);
      expect(!/\S|[\r\n]/.test(between));
      prev.end = s.to;
    }
    scopes.push(new Set());
    const out = items.map((item: any, i: any) => {
      const at = path + "/" + i;
      if (item.comment) {
        spans[at] = { start: item.comment.from, end: item.comment.to };
        pending.push(at);
        return { op: "opaque", language: "py", syntax: "Comment", text: text(item.comment) };
      }
      const s = item.node;
      mark(s, at);
      if (item.end !== null) return native(s, at, depth, item.end);
      const parts = children(s);
      switch (s.name) {
        case "AssignStatement": {
          const typed = parts[1]?.name === "TypeDef";
          const [target, op, value] = typed ? [parts[0], parts[2], parts[3]] : parts;
          if (parts.length !== (typed ? 4 : 3) || target.name !== "VariableName" || text(op) !== "=" ||
              moduleNames.has(text(target))) return native(s, at, depth);
          const name = text(target);
          const saved = pending.length;
          const v = expr(value, at + "/value");
          if (v.kind === "opaque") { pending.length = saved; return native(s, at, depth); }
          if (!typed && visible(name)) return { op: "assign", name, value: v };
          if (visible(name)) { pending.length = saved; return native(s, at, depth); }
          scopes.at(-1).add(name);
          const node = { op: "define", kind: "variable", name, modifiers: {} };
          if (typed) node.type = annotation(parts[1], at + "/type");
          node.init = v;
          return node;
        }
        case "ExpressionStatement": {
          if (!callParts(parts[0])) return native(s, at, depth);
          const e = expr(parts[0], at);
          return { op: "call", callee: e.callee, args: e.args };
        }
        case "ReturnStatement":
          // D094: return a, b has no single value node (Lezer lists the
          // items); the statement keeps its exact text.
          if (parts.length > 2) return native(s, at, depth);
          return { op: "return", value: parts[1] ? expr(parts[1], at + "/value") : null };
        case "BreakStatement": return { op: "break" };
        case "ContinueStatement": return { op: "continue" };
        case "IfStatement": return branchIf(parts, 0, at, depth);
        case "WhileStatement":
          expect(parts.length === 3);
          return { op: "while", condition: expr(parts[1], at + "/condition"), body: block(parts[2], at + "/body", depth + 1) };
        default: return native(s, at, depth);
      }
    });
    scopes.pop();
    return out;
  }

  function annotation(n: any, path: any): any {
    expect(n?.name === "TypeDef");
    const type = n.lastChild;
    mark(type, path);
    return types.get(text(type)) ?? { kind: "opaque", language: "py", syntax: "Annotation", text: text(type) };
  }
  // The omitted annotation is located where it would be written: the
  // parameter name, or an empty range after the parameter list.
  function missing(start: any, end: any, path: any): any {
    spans[path] = { start, end };
    pending.push(path);
    return omitted();
  }
  function callable(n: any, path: any, method: any = false): any {
    mark(n, path);
    const parts = children(n);
    expect(n.name === "FunctionDefinition" && [4, 5].includes(parts.length) && parts[0].name === "def");
    const [, id, args] = parts, result = parts.length === 5 ? parts[3] : null, suite = parts.at(-1);
    expect(args.name === "ParamList" && (!result || result.name === "TypeDef"));
    // The writer regenerates the signature, so a comment in it would be lost.
    expect(!hasComment(args) && !(result && hasComment(result)));
    // Lezer may omit positional-only "/" from the children. Never
    // reconstruct a signature if any non-whitespace token is unaccounted for.
    const tokens = children(args);
    let cursor = args.from;
    for (const token of tokens) {
      expect(!source.slice(cursor, token.from).trim());
      cursor = token.to;
    }
    expect(!source.slice(cursor, args.to).trim());
    const items = tokens.slice(1, -1);
    const params = [];
    for (let i = 0; i < items.length;) {
      const p = items[i++], at = path + "/params/" + params.length;
      expect(p.name === "VariableName");
      mark(p, at);
      const self = method && !params.length && text(p) === "self";
      const type = self ? "py.self" : items[i]?.name === "TypeDef" ? annotation(items[i++], at + "/type")
        : missing(p.from, p.to, at + "/type");
      params.push({ name: text(p), type });
      if (i < items.length) expect(items[i++].name === ",");
    }
    scopes = [new Set(params.map((p: any) => p.name))];
    const returns = result ? annotation(result, path + "/returns") : missing(args.to, args.to, path + "/returns");
    return { op: "define", kind: method ? "method" : "function", name: text(id), modifiers: {},
      params, returns, body: block(suite, path + "/body", method ? 2 : 1) };
  }
  function declaration(n: any, path: any): any {
    if (n.name === "FunctionDefinition") return callable(n, path);
    expect(n.name === "ClassDefinition");
    const parts = children(n);
    expect(parts.length === 3 && parts[2].name === "Body");
    // D094: comments directly in a class body keep the class opaque; comments
    // inside method bodies and native members are handled there.
    expect(!children(parts[2]).some((m: any) => m.name === "Comment"));
    return { op: "define", kind: "class", name: text(parts[1]), modifiers: {}, extends: null,
      implements: [], members: children(parts[2]).slice(1).map((m: any, i: any) => {
        const at = path + "/members/" + i;
        if (m.name !== "FunctionDefinition" || m.firstChild.name !== "def" || !m.getChild("TypeDef")) {
          return native(m, at, 1);
        }
        return callable(m, at, true);
      }) };
  }

  // Gaps preserve blank lines and inline comment placement without caching
  // a second copy of the modeled program. Unsupported suites stay together.
  const body = [], gaps = [];
  let end = 0;
  // Assigning a module name inside a function makes it local in Python for
  // the whole function; such assignments stay native.
  const moduleNames = new Set(children(tree.topNode).flatMap((n: any) =>
    ["FunctionDefinition", "ClassDefinition"].includes(n.name) && n.getChild("VariableName") ? [text(n.getChild("VariableName"))] : []));
  for (const n of children(tree.topNode)) {
    const path = "/body/" + body.length;
    gaps.push(source.slice(end, n.from));
    const raw = text(n).replace(/[\r\n]+$/, "");
    end = n.from + raw.length;
    pending = [];
    try {
      body.push(declaration(n, path));
    } catch (e) {
      if (e !== unsupported) throw e;
      for (const k of pending) delete spans[k];
      body.push({ op: "opaque", language: "py", syntax: n.name, text: raw });
    }
    spans[path] = { start: n.from, end };
  }
  gaps.push(source.slice(end));
  return { ir: { module: { op: "module", name, sourceKind: "python", gaps }, body }, spans, issues, source };
}
