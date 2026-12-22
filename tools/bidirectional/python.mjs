// D067. Lezer offsets and Lira spans both count UTF-16 code units.
import { parser } from "@lezer/python";
import { equalData } from "./equal.mjs";
import { issue } from "./issues.mjs";

const types = new Map([["float", "number"], ["bool", "boolean"], ["str", "string"],
  ["None", "void"], ["int", "py.int"]]);
const spelling = new Map([...types].map(([k, v]) => [v, k]));
const unsupported = Symbol("preserve declaration");
// A parameter or result written without an annotation. Its type is unknown:
// the reader never guesses one. As an opaque py type it keeps Python output
// and blocks TypeScript and Lira (py.syntax.OmittedAnnotation).
const omitted = () => ({ kind: "opaque", language: "py", syntax: "OmittedAnnotation", text: "" });
const isOmittedAnnotation =t => t?.kind === "opaque" && t.language === "py" && t.syntax === "OmittedAnnotation";
function expect(condition) {
  if (!condition) throw unsupported;
}
function children(node) {
  const result = [];
  for (let c = node.firstChild; c; c = c.nextSibling) result.push(c);
  return result;
}
// D094: a comment inside brackets is a child of the node around it.
function hasComment(node) {
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === "Comment" || hasComment(c)) return true;
  return false;
}

// D093 (LIRA-77): Lezer recovers from some input CPython rejects. These
// checks refuse it: indentation and tabs, unterminated strings and bracket
// pairs, decimal literals with leading zeros, and grammar rules Lezer does
// not enforce. Returns { start, message } for the first problem, or null.
function cpythonChecks(source, tree) {
  const width = (ws, tab) => { let w = 0; for (const c of ws) w = c === "\t" ? (Math.floor(w / tab) + 1) * tab : c === "\f" ? 0 : w + 1; return w; };
  const cmp = (a, b) => Math.sign(a - b);
  const stack = [[0, 0]];
  let depth = 0, i = 0, lineStart = true, expectIndent = false, last = "";
  const n = source.length;
  while (i < n) {
    if (lineStart) {
      lineStart = false;
      let j = i;
      while (j < n && " \t\f".includes(source[j])) j++;
      // Blank, comment-only and continuation lines do not change indentation.
      if (j >= n || "\r\n#".includes(source[j]) || source.startsWith("\\\n", j) || source.startsWith("\\\r", j)) { i = j; if (j < n && source[j] !== "#") { if (source[j] === "\\") i = j + 1; } continue; }
      const ws = source.slice(i, j), cur = [width(ws, 8), width(ws, 1)], top = stack.at(-1);
      if (cmp(cur[0], top[0]) !== cmp(cur[1], top[1])) return { start: i, message: "inconsistent use of tabs and spaces in indentation" };
      if (expectIndent) {
        if (cur[0] <= top[0]) return { start: j, message: "expected an indented block" };
        stack.push(cur);
      } else if (cur[0] > top[0]) return { start: j, message: "unexpected indent" };
      else {
        while (stack.at(-1)[0] > cur[0]) stack.pop();
        const back = stack.at(-1);
        if (back[0] !== cur[0]) return { start: j, message: "unindent does not match any outer indentation level" };
        if (cmp(cur[1], back[1]) !== 0) return { start: i, message: "inconsistent use of tabs and spaces in indentation" };
      }
      expectIndent = false;
      i = j;
      continue;
    }
    const c = source[i];
    if (c === "#") { while (i < n && !"\r\n".includes(source[i])) i++; continue; }
    if (c === "\\" && "\r\n".includes(source[i + 1] ?? "")) { i += source.startsWith("\r\n", i + 1) ? 3 : 2; continue; }
    if (c === "\r" || c === "\n") {
      i += source.startsWith("\r\n", i) ? 2 : 1;
      if (depth === 0) { lineStart = true; if (last === ":") expectIndent = true; last = ""; }
      continue;
    }
    if (c === "'" || c === '"') {
      const triple = source.startsWith(c.repeat(3), i), close = triple ? c.repeat(3) : c, start = i;
      i += close.length;
      for (;;) {
        if (i >= n) return { start, message: "unterminated string literal" };
        if (source[i] === "\\") { i += source.startsWith("\r\n", i + 1) ? 3 : 2; continue; }
        if (!triple && "\r\n".includes(source[i])) return { start, message: "unterminated string literal" };
        if (source.startsWith(close, i)) { i += close.length; break; }
        i++;
      }
      last = "string";
      continue;
    }
    if (/[0-9]/.test(c) && !/[\w.]/.test(source[i - 1] ?? "")) {
      const m = /^[0-9][0-9_]*(?:\.[0-9_]*)?(?:[eE][+-]?[0-9_]+)?[jJ]?|^0[xXoObB][0-9a-fA-F_]+/.exec(source.slice(i));
      const lit = m[0];
      if (/^0[0-9_]*[1-9]/.test(lit) && /^[0-9_]+$/.test(lit)) return { start: i, message: "leading zeros in decimal integer literals are not permitted" };
      i += lit.length; last = lit; continue;
    }
    if ("([{".includes(c)) depth++;
    if (")]}".includes(c)) { depth--; if (depth < 0) return { start: i, message: "unmatched " + c }; }
    if (!" \t\f".includes(c)) last = c === ":" && depth === 0 ? ":" : /\w/.test(c) ? "word" : c;
    // A string prefix such as rb"..." is part of a word; the quote handles itself next.
    i++;
  }
  if (depth > 0) return { start: n, message: "a bracket was never closed" };
  if (expectIndent) return { start: n, message: "expected an indented block" };
  let found = null;
  const kids = node => { const out = []; for (let c = node.firstChild; c; c = c.nextSibling) out.push(c); return out; };
  tree.iterate({ enter(node) {
    if (found) return false;
    const parts = kids(node.node).filter(p => p.name !== "Comment"), names = parts.map(p => p.name);
    const fail = message => { found = { start: node.from, message }; };
    if (node.name === "PrintStatement") return fail("Missing parentheses in call to 'print'");
    if (node.name === "AssignStatement" && names.includes("TypeDef") && names.filter(x => x === "AssignOp").length > 1) return fail("only single target (not tuple) can be annotated");
    if (node.name === "ArgList") {
      const items = parts.slice(1, -1), args = [];
      let cur = [];
      for (const p of items) { if (p.name === ",") { args.push(cur); cur = []; } else cur.push(p); }
      if (cur.length) args.push(cur);
      // Lezer flattens a bare generator into the argument list: no other
      // argument may precede it or follow its last in clause.
      const firstFor = names.indexOf("for"), lastIn = names.lastIndexOf("in");
      if (firstFor > 0 && (names.slice(0, firstFor).includes(",") || (lastIn > firstFor && names.slice(lastIn).includes(","))))
        return fail("Generator expression must be parenthesized");
      if (firstFor > 0) return;
      let keyword = false, doubleStar = false;
      for (const a of args) {
        if (a[0]?.name === "**") doubleStar = true;
        else if (a[0]?.name === "*") { if (doubleStar) return fail("iterable argument unpacking follows keyword argument unpacking"); }
        else if (a[1]?.name === "AssignOp" && source.slice(a[1].from, a[1].to) === "=") keyword = true;
        else if (keyword || doubleStar) return fail("positional argument follows keyword argument");
      }
    }
    if (node.name === "ParamList" && node.node.parent?.name === "FunctionDefinition") {
      let defaulted = false;
      for (let k = 1; k < parts.length - 1; k++) {
        const p = parts[k];
        if (p.name === "*" || p.name === "**") break;
        if (p.name !== "VariableName") continue;
        let m = k + 1;
        if (parts[m]?.name === "TypeDef") m++;
        if (parts[m]?.name === "AssignOp") { defaulted = true; k = m + 1; }
        else if (defaulted) return fail("parameter without a default follows parameter with a default");
      }
    }
    const target = t => ["VariableName", "MemberExpression"].includes(t.name);
    if (node.name === "UpdateStatement" && !target(parts[0])) return fail("illegal expression for augmented assignment");
    if (node.name === "DeleteStatement") {
      const bad = t => !(target(t) || ((t.name === "TupleExpression" || t.name === "ArrayExpression" || t.name === "ParenthesizedExpression") && kids(t).every(x => "(),[]".includes(x.name) || !bad(x))));
      if (parts.slice(1).some(t => t.name !== "," && bad(t))) return fail("cannot delete this expression");
    }
  } });
  return found;
}

export function importPython(source, name = "input") {
  const tree = parser.parse(source);
  const issues = [], spans = {};
  const text = n => source.slice(n.from, n.to);
  const located = (start, end, message) => {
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
  function mark(n, path) {
    pending.push(path);
    spans[path] = { start: n.from, end: n.from + text(n).trimEnd().length };
  }
  function expr(n, path) {
    mark(n, path);
    const raw = text(n), parts = children(n);
    const literal = (type, value) => ({ kind: "literal", type, value });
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
      args: call.args.map((a, k) => expr(a, path + "/args/" + k)) };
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

  function callParts(n) {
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
  function native(n, path, depth, end = n.to) {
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
  const visible = name => scopes.some(sc => sc.has(name));
  function branchIf(parts, k, at, depth) {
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
  function block(n, path, depth) {
    expect(n?.name === "Body");
    const statements = children(n).slice(1);
    if (statements.length === 1 && statements[0].name === "PassStatement") return [];
    // D094: Lezer places a comment line between two statements of a suite
    // into its Body, and a comment after code into the Body that holds that
    // line. A comment on its own line at the suite's indentation becomes an
    // opaque Comment statement; a comment after a statement stays in that
    // statement's native text. Any other placement (after a header colon,
    // another column, before else) keeps the declaration opaque.
    const first = statements.find(s => s.name !== "Comment");
    expect(first);
    const lineStart = at => Math.max(source.lastIndexOf("\n", at - 1), source.lastIndexOf("\r", at - 1)) + 1;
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
    const out = items.map((item, i) => {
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

  function annotation(n, path) {
    expect(n?.name === "TypeDef");
    const type = n.lastChild;
    mark(type, path);
    return types.get(text(type)) ?? { kind: "opaque", language: "py", syntax: "Annotation", text: text(type) };
  }
  // The omitted annotation is located where it would be written: the
  // parameter name, or an empty range after the parameter list.
  function missing(start, end, path) {
    spans[path] = { start, end };
    pending.push(path);
    return omitted();
  }
  function callable(n, path, method = false) {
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
    scopes = [new Set(params.map(p => p.name))];
    const returns = result ? annotation(result, path + "/returns") : missing(args.to, args.to, path + "/returns");
    return { op: "define", kind: method ? "method" : "function", name: text(id), modifiers: {},
      params, returns, body: block(suite, path + "/body", method ? 2 : 1) };
  }
  function declaration(n, path) {
    if (n.name === "FunctionDefinition") return callable(n, path);
    expect(n.name === "ClassDefinition");
    const parts = children(n);
    expect(parts.length === 3 && parts[2].name === "Body");
    // D094: comments directly in a class body keep the class opaque; comments
    // inside method bodies and native members are handled there.
    expect(!children(parts[2]).some(m => m.name === "Comment"));
    return { op: "define", kind: "class", name: text(parts[1]), modifiers: {}, extends: null,
      implements: [], members: children(parts[2]).slice(1).map((m, i) => {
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
  const moduleNames = new Set(children(tree.topNode).flatMap(n =>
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

function expression(e) {
  switch (e.kind) {
    case "opaque": return "(" + e.text + ")";
    case "ref": return e.name;
    case "binary": return `(${expression(e.left)} ${e.op} ${expression(e.right)})`;
    case "call": return expression(e.callee) + "(" + e.args.map(expression).join(", ") + ")";
    case "unary": return `(${e.op} ${expression(e.expr)})`;
    case "literal":
      if (e.type === "null") return "None";
      if (e.type === "boolean") return e.value ? "True" : "False";
      if (e.type === "string") return e.value.includes('"') ? "'" + e.value + "'" : JSON.stringify(e.value);
      return /^\d+$/.test(String(e.value)) ? e.value + ".0" : String(e.value);
    default: throw Error("Unsupported Python expression");
  }
}

const typeName = t => t?.kind === "opaque" ? t.text : spelling.get(t);
function write(n, pad = "") {
  const suite = body => body.length ? body.map(s => write(s, pad + "    ")).join("\n") : pad + "    pass";
  switch (n.op) {
    case "opaque": return pad + n.text;
    case "define": {
      if (n.kind === "variable") return pad + n.name + (n.type ? ": " + typeName(n.type) : "") + " = " + expression(n.init);
      if (n.kind === "class") return pad + "class " + n.name + ":\n" + suite(n.members);
      const args = n.params.map(p => p.type === "py.self" ? "self" : isOmittedAnnotation(p.type) ? p.name : p.name + ": " + typeName(p.type));
      const returns = isOmittedAnnotation(n.returns) ? "" : " -> " + typeName(n.returns);
      return pad + `def ${n.name}(${args.join(", ")})${returns}:\n` + suite(n.body);
    }
    case "return": return pad + "return" + (n.value ? " " + expression(n.value) : "");
    case "break": case "continue": return pad + n.op;
    case "while": return pad + "while " + expression(n.condition) + ":\n" + suite(n.body);
    case "if": {
      let out = pad + "if " + expression(n.condition) + ":\n" + suite(n.then);
      let rest = n.else;
      // An else holding exactly one if prints as elif (identical CPython AST).
      while (rest?.length === 1 && rest[0].op === "if") {
        out += "\n" + pad + "elif " + expression(rest[0].condition) + ":\n" + suite(rest[0].then);
        rest = rest[0].else;
      }
      return out + (rest ? "\n" + pad + "else:\n" + suite(rest) : "");
    }
    case "assign": return pad + n.name + " = " + expression(n.value);
    case "call": return pad + expression({ ...n, kind: "call" });
    default: throw Error("Unsupported Python statement");
  }
}

export function emitPython(ir) {
  const { name, gaps } = ir.module;
  if (typeof name !== "string" || !/^[A-Za-z_]\w*$/.test(name) ||
      !Array.isArray(gaps) || gaps.some(s => typeof s !== "string" || /\S/.test(s))) throw Error("Invalid Python module");
  const code = ir.body.map((n, i) => gaps[i] + write(n)).join("") + gaps.at(-1);
  const checked = importPython(code, name);
  if (!equalData(ir, checked.ir)) throw Error("Python emission would change the IR");
  return { code, spans: checked.spans };
}
