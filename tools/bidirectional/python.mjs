// D067. Lezer offsets and Lira spans both count UTF-16 code units.
import { parser } from "@lezer/python";
import { equalData } from "./equal.mjs";
import { issue } from "./issues.mjs";

const types = new Map([["float", "number"], ["bool", "boolean"], ["str", "string"],
  ["None", "void"], ["int", "py.int"]]);
const spelling = new Map([...types].map(([k, v]) => [v, k]));
const unsupported = Symbol("preserve declaration");
function expect(condition) {
  if (!condition) throw unsupported;
}
function children(node) {
  const result = [];
  for (let c = node.firstChild; c; c = c.nextSibling) result.push(c);
  return result;
}

export function importPython(source, name = "input") {
  const tree = parser.parse(source);
  const issues = [], spans = {};
  const text = n => source.slice(n.from, n.to);
  tree.iterate({ enter(n) {
    if (!n.type.isError) return;
    const prefix = source.slice(0, n.from).split(/\r\n|[\r\n]/);
    issues.push(issue("python", "py-syntax", "Python parser encountered invalid syntax.",
      { start: n.from, end: n.to, line: prefix.length, column: prefix.at(-1).length + 1 }));
  } });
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

  // A native statement can stay inside a modeled suite when moving it
  // cannot change indentation inside its text (including multiline strings).
  function native(n, path, depth) {
    const raw = text(n).replace(/[\r\n]+$/, "");
    if (/[\r\n]/.test(raw)) {
      const start = source.lastIndexOf("\n", n.from - 1) + 1;
      expect(source.slice(start, n.from) === "    ".repeat(depth));
    }
    spans[path] = { start: n.from, end: n.from + raw.length };
    pending.push(path);
    return { op: "opaque", language: "py", syntax: n.name, text: raw };
  }

  function block(n, path, depth) {
    expect(n?.name === "Body");
    const statements = children(n).slice(1);
    if (statements.length === 1 && statements[0].name === "PassStatement") return [];
    return statements.map((s, i) => {
      const at = path + "/" + i;
      mark(s, at);
      const parts = children(s);
      switch (s.name) {
        case "ReturnStatement":
          expect(parts.length <= 2);
          return { op: "return", value: parts[1] ? expr(parts[1], at + "/value") : null };
        case "BreakStatement": return { op: "break" };
        case "ContinueStatement": return { op: "continue" };
        case "IfStatement":
          expect(parts.length === 3 || (parts.length === 5 && parts[3].name === "else"));
          return { op: "if", condition: expr(parts[1], at + "/condition"),
            then: block(parts[2], at + "/then", depth + 1), else: parts[4] ? block(parts[4], at + "/else", depth + 1) : null };
        case "WhileStatement":
          expect(parts.length === 3);
          return { op: "while", condition: expr(parts[1], at + "/condition"), body: block(parts[2], at + "/body", depth + 1) };
        default: return native(s, at, depth);
      }
    });
  }

  function annotation(n, path) {
    expect(n?.name === "TypeDef");
    const type = n.lastChild;
    mark(type, path);
    return types.get(text(type)) ?? { kind: "opaque", language: "py", syntax: "Annotation", text: text(type) };
  }
  function callable(n, path, method = false) {
    mark(n, path);
    const parts = children(n);
    expect(n.name === "FunctionDefinition" && parts.length === 5 && parts[0].name === "def");
    const [, id, args, result, suite] = parts;
    expect(args.name === "ParamList");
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
      const type = self ? "py.self" : annotation(items[i++], at + "/type");
      params.push({ name: text(p), type });
      if (i < items.length) expect(items[i++].name === ",");
    }
    return { op: "define", kind: method ? "method" : "function", name: text(id), modifiers: {},
      params, returns: annotation(result, path + "/returns"), body: block(suite, path + "/body", method ? 2 : 1) };
  }
  function declaration(n, path) {
    if (n.name === "FunctionDefinition") return callable(n, path);
    expect(n.name === "ClassDefinition");
    const parts = children(n);
    expect(parts.length === 3 && parts[2].name === "Body");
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
  for (const n of children(tree.topNode)) {
    const path = "/body/" + body.length;
    gaps.push(source.slice(end, n.from));
    const raw = text(n).replace(/[\r\n]+$/, "");
    end = n.from + raw.length;
    pending = [];
    try {
      expect(!raw.includes("#"));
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
      if (n.kind === "class") return pad + "class " + n.name + ":\n" + suite(n.members);
      const args = n.params.map(p => p.type === "py.self" ? "self" : p.name + ": " + typeName(p.type));
      return pad + `def ${n.name}(${args.join(", ")}) -> ${typeName(n.returns)}:\n` + suite(n.body);
    }
    case "return": return pad + "return" + (n.value ? " " + expression(n.value) : "");
    case "break": case "continue": return pad + n.op;
    case "while": return pad + "while " + expression(n.condition) + ":\n" + suite(n.body);
    case "if": return pad + "if " + expression(n.condition) + ":\n" + suite(n.then)
      + (n.else ? "\n" + pad + "else:\n" + suite(n.else) : "");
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
