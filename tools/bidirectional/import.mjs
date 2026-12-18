import { typeScriptIssues } from "./issues.mjs";
import { ts } from "./platform.mjs";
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
  if (!ts.isIdentifier(n) || n.getText() !== n.text) reject(n, "Expected identifier");
  return n.text;
}

function type(n) {
  if (!n) return null;
  if (ts.isTypeReferenceNode(n) && !n.typeArguments) return identifier(n.typeName);
  if (ts.isArrayTypeNode(n)) return { kind: "list", element: type(n.elementType) };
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

export function importTypeScript(source, moduleName) {
  const unit = analyze(source, moduleName);
  return { ...unit, issues: typeScriptIssues(unit) };
}

function analyze(source, moduleName) {
  // Honor the exact first-line marker written by the TS backend. An explicit
  // caller-provided name always wins.
  moduleName ??= /^\/\/ module ([A-Za-z_]\w*)[ \t]*(?:\r?\n|$)/.exec(source)?.[1] ?? "input";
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

  function access(n) {
    const parts = [];
    let root = n;
    while (ts.isPropertyAccessExpression(root)) {
      if (root.questionDotToken) reject(root.questionDotToken, "Optional access");
      parts.unshift(identifier(root.name));
      root = root.expression;
    }
    if (!ts.isIdentifier(root) && root.kind !== K.ThisKeyword) reject(root, "Expected a named receiver");
    const name = root.kind === K.ThisKeyword ? "this" : identifier(root);
    const value = parts.length ? { kind: "member", parts: [name, ...parts] } : { kind: "ref", name };
    return mark(n, ref(root, value));
  }

  function call(n, standalone = false) {
    if (n.questionDotToken || n.typeArguments) reject(n, "Optional or generic call");
    const callee = access(n.expression);
    if (["print", "append"].includes(callee.name)) callee.ordinary = true;
    return mark(n, {
      ...(standalone ? { op: "call" } : { kind: "call" }),
      callee, args: n.arguments.map(expr),
    });
  }

  function expr(n) {
    if (ts.isArrowFunction(n)) {
      if (n.typeParameters || n.modifiers) reject(n, "Generic or modified lambda");
      const lambda = declare(n, {
        kind: "lambda", receiver: "lexical", params: n.parameters.map(parameter), returns: type(n.type),
      });
      if (ts.isBlock(n.body)) lambda.body = n.body.statements.map(statement);
      else lambda.expression = expr(n.body);
      return lambda;
    }
    if (ts.isParenthesizedExpression(n)) return expr(n.expression);
    if (ts.isIdentifier(n) || ts.isPropertyAccessExpression(n) || n.kind === K.ThisKeyword) return access(n);
    if (ts.isCallExpression(n)) return call(n);
    if (ts.isNewExpression(n) && !n.typeArguments) {
      return mark(n, ref(n.expression, { kind: "construct", type: identifier(n.expression), args: (n.arguments ?? []).map(expr) }));
    }
    if (ts.isArrayLiteralExpression(n)) return mark(n, { kind: "list", elements: n.elements.map(expr) });
    if (ts.isElementAccessExpression(n) && !n.questionDotToken) {
      return mark(n, { kind: "index", target: access(n.expression), index: expr(n.argumentExpression) });
    }
    if (ts.isStringLiteral(n)) return mark(n, { kind: "literal", type: "string", value: n.text });
    if (ts.isNumericLiteral(n) && Number.isFinite(Number(n.text)))
      return mark(n, { kind: "literal", type: "number", value: Number(n.text) });
    if ([K.TrueKeyword, K.FalseKeyword, K.NullKeyword].includes(n.kind)) {
      const value = n.kind === K.NullKeyword ? null : n.kind === K.TrueKeyword;
      return mark(n, { kind: "literal", type: value === null ? "null" : "boolean", value });
    }
    if (ts.isPrefixUnaryExpression(n) && [K.ExclamationToken, K.MinusToken].includes(n.operator))
      return mark(n, { kind: "unary", op: n.operator === K.MinusToken ? "-" : "not", expr: expr(n.operand) });
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.getText();
      if (op === "==" || op === "!=")
        reject(n.operatorToken, `Loose ${op} coerces its operands. Use ${op}= for Lira equality.`);
      if (!["+", "-", "*", "/", "<", ">", "<=", ">=", "===", "!==", "&&", "||"].includes(op))
        reject(n.operatorToken, `Unsupported binary operator ${op}`);
      const names = { "&&": "and", "||": "or", "===": "==", "!==": "!=" };
      return mark(n, {
        kind: "binary", op: names[op] ?? op,
        left: expr(n.left), right: expr(n.right),
      });
    }
    reject(n);
  }

  function variable(n) {
    const list = n.declarationList;
    const token = list.getFirstToken();
    if (list.declarations.length !== 1 || ![K.LetKeyword, K.ConstKeyword].includes(token.kind))
      reject(list, "Expected a single let or const");
    const d = list.declarations[0];
    if (d.exclamationToken || (token.kind === K.ConstKeyword && !d.initializer)) reject(d);
    const value = declare(d, {
      op: "define", kind: token.kind === K.ConstKeyword ? "constant" : "variable",
      name: identifier(d.name), modifiers: flags(n, ["export"]),
    });
    if (d.type) value.type = type(d.type);
    if (d.initializer) value.init = expr(d.initializer);
    return mark(n, value);
  }

  function branch(n) {
    return ts.isBlock(n) ? n.statements.map(statement) : [statement(n)];
  }

  function statement(n) {
    if (ts.isReturnStatement(n)) {
      return mark(n, { op: "return", value: n.expression ? expr(n.expression) : null });
    }
    if (ts.isVariableStatement(n)) return variable(n);
    if (ts.isIfStatement(n)) {
      return mark(n, { op: "if", condition: expr(n.expression), then: branch(n.thenStatement),
        else: n.elseStatement ? branch(n.elseStatement) : null });
    }
    if (ts.isExpressionStatement(n)) {
      const e = n.expression;
      if (ts.isCallExpression(e)) return mark(n, call(e, true));
      if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.EqualsToken) {
        if (ts.isIdentifier(e.left)) return mark(n, ref(e.left,
          { op: "assign", name: identifier(e.left), value: expr(e.right) }));
        if (ts.isPropertyAccessExpression(e.left) || ts.isElementAccessExpression(e.left))
          return mark(n, { op: "set", target: expr(e.left), value: expr(e.right) });
      }
    }
    reject(n);
  }

  function callable(n, kind, allowed) {
    const signature = ts.isMethodSignature(n);
    if ((!signature && !n.body) || n.typeParameters || n.asteriskToken || n.questionToken) reject(n);
    if (!n.name && kind !== "constructor") reject(n, "Anonymous declaration");
    const modifiers = flags(n, allowed);
    if (modifiers.async && n.type) reject(n.type, "Explicit async result");
    const value = declare(n, {
      op: "define", kind, name: kind === "constructor" ? "constructor" : identifier(n.name),
      modifiers, params: n.parameters.map(parameter),
    });
    if (kind !== "constructor" && kind !== "setter") value.returns = type(n.type);
    value.body = signature ? null : n.body.statements.map(statement);
    return value;
  }

  function member(n) {
    const visibility = ["public", "private", "protected"];
    if (ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n)) {
      const getter = ts.isGetAccessorDeclaration(n);
      if (n.parameters.length !== (getter ? 0 : 1) || (!getter && n.type))
        reject(n, "Invalid accessor signature");
      return callable(n, getter ? "getter" : "setter", [...visibility, "static"]);
    }
    if (ts.isConstructorDeclaration(n)) return callable(n, "constructor", visibility);
    if (ts.isMethodSignature(n) || ts.isMethodDeclaration(n))
      return callable(n, "method", [...visibility, "static", "async"]);
    if (ts.isPropertyDeclaration(n) && !n.questionToken && !n.exclamationToken) {
      const value = declare(n, { op: "define", kind: "property", name: identifier(n.name),
        modifiers: flags(n, [...visibility, "static", "readonly"]) });
      if (n.type) value.type = type(n.type);
      if (n.initializer) value.init = expr(n.initializer);
      return value;
    }
    reject(n);
  }

  function declaration(n) {
    if (ts.isFunctionDeclaration(n)) return callable(n, "function", ["export", "async"]);
    if (ts.isVariableStatement(n)) return variable(n);
    if (ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n)) {
      if (!n.name || n.typeParameters || n.heritageClauses) reject(n);
      return declare(n, { op: "define", kind: ts.isClassDeclaration(n) ? "class" : "interface",
        name: identifier(n.name), modifiers: flags(n, ["export"]),
        extends: null, implements: [], members: n.members.map(member) });
    }
    reject(n);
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
      const receiver = token.kind === K.ThisKeyword;
      const owner = ts.findAncestor(token, n => ts.isFunctionLike(n) || ts.isClassLike(n));
      const origin = receiver
        ? ts.findAncestor(token, n => (ts.isFunctionLike(n) && !ts.isArrowFunction(n)) || ts.isClassLike(n))
        : symbol?.valueDeclaration;
      const target = scopeNames.get(origin);
      const binding = target ? paths.get(target) : symbol ? "external" : "unresolved";
      const localOwner = origin && (receiver ? origin : ts.findAncestor(origin.parent, ts.isFunctionLike));
      const capture = !!(target && owner && ts.isArrowFunction(owner) && localOwner && owner !== localOwner);
      return { at: paths.get(value), name: token.getText(), binding, capture };
    });
    return { ...base, ir, spans, links, errors: [] };
  } catch (error) {
    if (!(error instanceof Unsupported)) throw error;
    return { ...base, ir: null, errors: [error.diagnostic] };
  }
}
