import ts from "typescript";
import { compileUnit } from "./compiler.mjs";

const K = ts.SyntaxKind;
const range = n => ({ start: n.getStart(), end: n.end });
const primitive = new Map([
  [K.NumberKeyword, "number"], [K.StringKeyword, "string"],
  [K.BooleanKeyword, "boolean"], [K.VoidKeyword, "void"],
]);

class Unsupported extends Error {
  constructor(node, message) {
    super(message);
    this.diagnostic = { code: "unsupported", kind: K[node.kind], message, ...range(node) };
  }
}

function reject(node, reason = "Outside the supported source subset") {
  throw new Unsupported(node, reason);
}

function identifier(n) {
  if (!ts.isIdentifier(n)) reject(n, "Expected identifier");
  return n.text;
}

function type(n) {
  if (!n) return null;
  return primitive.get(n.kind) ?? reject(n, "Unsupported type");
}

function flags(n, allowed) {
  const result = {};
  for (const token of n.modifiers ?? []) {
    const key = token.getText();
    if (!allowed.includes(key) || result[key]) reject(token, "Unsupported modifier");
    result[key] = true;
  }
  return result;
}

export function importTypeScript(source, moduleName = "input") {
  if (!/^[A-Za-z_]\w*$/.test(moduleName)) throw new TypeError("Invalid module name");
  const { file, checker, syntax, diagnostics } = compileUnit(source);
  const base = { source, fileName: file.fileName, diagnostics };
  if (syntax.length) return { ...base, ir: null, errors: syntax.map(d => ({ ...d, kind: "syntax" })) };

  // Build plain data first, then assign addresses once the full tree exists.
  const origins = new WeakMap();
  const scopeNames = new Map();
  const references = [];
  function mark(n, value) {
    origins.set(value, n);
    return value;
  }
  function declare(n, value) {
    scopeNames.set(n, value);
    return mark(n, value);
  }
  function ref(n, value) {
    references.push({ value, token: n, symbol: checker.getSymbolAtLocation(n) });
    return mark(n, value);
  }

  function parameter(n) {
    if (n.modifiers || n.dotDotDotToken || n.questionToken || n.initializer || n.name.getText() === "this")
      reject(n, "Expected a plain parameter");
    return declare(n, { name: identifier(n.name), type: type(n.type) });
  }

  function expr(n) {
    if (ts.isParenthesizedExpression(n)) return expr(n.expression);
    if (ts.isIdentifier(n)) return ref(n, { kind: "ref", name: identifier(n) });
    if (ts.isBinaryExpression(n) && ["+", "-"].includes(n.operatorToken.getText())) {
      return mark(n, { kind: "binary", op: n.operatorToken.getText(), left: expr(n.left), right: expr(n.right) });
    }
    reject(n);
  }

  function statement(n) {
    if (ts.isReturnStatement(n)) {
      return mark(n, { op: "return", value: n.expression ? expr(n.expression) : null });
    }
    reject(n);
  }

  function declaration(n) {
    if (!ts.isFunctionDeclaration(n) || !n.body || !n.name || n.typeParameters || n.asteriskToken) reject(n);
    return declare(n, {
      op: "define", kind: "function", name: identifier(n.name),
      modifiers: flags(n, ["export"]), params: n.parameters.map(parameter),
      returns: type(n.type), body: n.body.statements.map(statement),
    });
  }

  try {
    if (/^#!|^\s*\/\/\/\s*<|@ts-|@jsx|@sourceMappingURL/m.test(source)) reject(file, "Source directives");
    const ir = {
      module: { op: "module", name: moduleName, sourceKind: ts.isExternalModule(file) ? "module" : "script" },
      body: file.statements.map(declaration),
    };
    const paths = new WeakMap();
    const spans = {};
    function index(value, path) {
      if (!value || typeof value !== "object") return;
      paths.set(value, path);
      if (origins.has(value)) spans[path] = range(origins.get(value));
      for (const [k, child] of Object.entries(value)) index(child, path + "/" + k);
    }
    index(ir, "");
    const links = references.map(({ value, token, symbol }) => {
      const target = scopeNames.get(symbol?.valueDeclaration);
      return {
        at: paths.get(value), name: token.getText(),
        binding: target ? paths.get(target) : symbol ? "external" : "unresolved",
      };
    });
    return { ...base, ir, spans, links, errors: [] };
  } catch (error) {
    if (!(error instanceof Unsupported)) throw error;
    return { ...base, ir: null, errors: [error.diagnostic] };
  }
}
