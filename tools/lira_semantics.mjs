// Resolve authored Lira after parsing so module functions can refer to each
// other. TS source analysis uses the compiler checker and its own diagnostics.
const primitive = new Set(["number", "string", "boolean", "null", "void"]);
const comparisons = new Set(["==", "!=", "<=", ">=", "<", ">"]);
const family = type => typeof type === "string" ? type : type?.kind;

// Only reject a known mismatch. A nullable binding may have been narrowed by
// control flow. Do not guess nominal subtyping or the contents of a collection.
function mismatch(expected, actual) {
  if (!expected || !actual || actual.kind === "nullable") return false;
  if (expected.kind === "nullable") return actual !== "null" && mismatch(expected.inner, actual);
  const a = family(expected), b = family(actual);
  return a !== b && (primitive.has(a) || primitive.has(b) || (a === "list" && b === "map") || (a === "map" && b === "list"));
}

function display(type) {
  return type.kind === "nullable" ? display(type.inner) + "?" : family(type);
}

export function checkBindings(body, report, { python = false } = {}) {
  const globals = new Map();
  function declare(scope, name, binding, node, path) {
    if (scope.has(name)) report(node, path, "duplicate-name", "Duplicate declaration of " + name, name);
    else scope.set(name, binding);
  }

  body.forEach((node, i) => {
    const bind = name => declare(globals, name, { kind: "import" }, node, "/body/" + i);
    if (node.op === "define") declare(globals, node.name, { ...node }, node, "/body/" + i);
    if (node.op === "import") {
      if (node.style === "namespace") bind(node.alias);
      else for (const item of node.items) bind(item.alias ?? item.name);
    }
  });

  function visit(nodes, base, scopes, fn, members, owner) {
    const current = scopes.at(-1);
    const resolve = name => {
      for (let i = scopes.length - 1; i >= 0; i--) {
        if (scopes[i].has(name)) return scopes[i].get(name);
      }
    };
    // A block-local declaration hides its outer namesake throughout the
    // block. Reading it before initialization would fail in TypeScript.
    if (fn) nodes.forEach((node, i) => {
      if (node.op !== "define") return;
      if (python && scopes.length > 2 && resolve(node.name) && !current.has(node.name)) {
        report(node, base + "/" + i, "unsupported-shadow", "Python cannot preserve block shadowing of " + node.name, node.name);
      }
      declare(current, node.name, { pending: node }, node, base + "/" + i);
    });
    nodes.forEach((node, i) => {
      const path = base + "/" + i;
      const error = (code, message, token) => report(node, path, code, message, token);
      const lookup = name => {
        if (name === "this" && members && !(fn ?? node).modifiers?.static) return { kind: "receiver" };
        const binding = resolve(name);
        if (!binding) error("unresolved-name", "Undeclared name " + name, name);
        if (binding?.pending) {
          error("uninitialized-name", "Use before declaration of " + name, name);
          return;
        }
        return binding;
      };
      function expression(e) {
        if (!e) return;
        switch (e.kind) {
          case "literal": return e.type;
          case "ref": return lookup(e.name)?.type;
          case "member": {
            const root = lookup(e.parts[0]);
            if (root?.kind === "receiver") {
              const field = members.get(e.parts[1]);
              if ((!field && !owner.extends) || field?.modifiers?.static) {
                error("unresolved-name", "Unknown instance member " + e.parts[1], e.parts.slice(0, 2).join("."));
              }
              if (e.parts.length === 2) return field?.type;
            }
            return;
          }
          case "list": e.elements.forEach(expression); return { kind: "list" };
          case "map": return { kind: "map" };
          case "index": {
            const type = expression(e.target);
            expression(e.index);
            return type?.element ?? type?.value;
          }
          case "unary": expression(e.expr); return e.op === "not" ? "boolean" : "number";
          case "binary": {
            const left = expression(e.left), right = expression(e.right);
            if (comparisons.has(e.op)) return "boolean";
            if (e.op === "and" || e.op === "or") return left === right ? left : undefined;
            if (e.op === "+" && (left === "string" || right === "string")) return "string";
            if (left === "number" && right === "number") return "number";
            return;
          }
          case "construct": lookup(e.type); e.args.forEach(expression); return e.type;
          case "call": {
            const builtin = e.callee.kind === "ref" && ["print", "append"].includes(e.callee.name);
            if (!builtin) expression(e.callee);
            e.args.forEach(expression);
            if (!builtin && e.callee.kind === "ref") {
              const called = resolve(e.callee.name);
              if (called?.kind === "function" && !called.modifiers?.async) return called.returns ?? "void";
            }
          }
        }
      }
      function checkWrite(name, expected, actual) {
        if (mismatch(expected, actual)) error("assignment-type-mismatch",
          `Assignment to ${name} expected ${display(expected)}, got ${display(actual)}.`, name);
      }

      if (node.op === "define") {
        if (node.members) {
          const fields = new Map();
          node.members.forEach((m, j) => declare(fields, m.name, m, m, path + "/members/" + j));
          visit(node.members, path + "/members", scopes, null, fields, node);
        } else if (node.params) {
          const params = new Map();
          for (const p of node.params) declare(params, p.name, { kind: "parameter", type: p.type }, node, path);
          if (node.body) visit(node.body, path + "/body", [...scopes, params], node, members, owner);
        } else {
          const actual = expression(node.init);
          checkWrite(node.name, node.type, actual);
          if (fn) {
            if (current.get(node.name)?.pending === node) {
              current.set(node.name, { ...node, type: node.type ?? actual });
            }
          } else if (!members && !node.type) globals.get(node.name).type = actual;
        }
      } else if (node.op === "return") {
        const expected = fn.returns ?? "void";
        const actual = node.value ? expression(node.value) : "void";
        if (mismatch(expected, actual)) error("return-type-mismatch",
          `Return type mismatch in ${fn.name}. Expected ${display(expected)}, got ${display(actual)}.`);
      } else if (node.op === "assign" || node.op === "set") {
        const target = node.target ?? { kind: "ref", name: node.name };
        const name = target.name ?? target.parts?.join(".") ?? "index";
        const expected = expression(target);
        const binding = target.kind === "ref" ? resolve(name)
          : target.parts?.length === 2 && target.parts[0] === "this" ? members?.get(target.parts[1]) : null;
        if (python && binding?.kind === "variable" && binding === globals.get(name)) {
          error("unsupported-global-write", "Python requires an explicit global declaration to rebind " + name, name);
        }
        if (binding && !binding.pending && (!["variable", "parameter", "property"].includes(binding.kind) ||
            (binding.modifiers?.readonly && !(binding.kind === "property" && fn.kind === "constructor")))) {
          error("immutable-binding", "Cannot assign to " + binding.kind + " " + name, name);
        }
        checkWrite(name, expected, expression(node.value));
      } else if (node.op === "call") expression({ ...node, kind: "call" });
      else if (node.op === "if") {
        expression(node.condition);
        visit(node.then, path + "/then", [...scopes, new Map()], fn, members, owner);
        if (node.else) visit(node.else, path + "/else", [...scopes, new Map()], fn, members, owner);
      } else if (node.op === "for") {
        const iterable = expression(node.iterable);
        if (python && resolve(node.name)) {
          error("unsupported-shadow", "Python cannot preserve loop shadowing of " + node.name, node.name);
        }
        const loop = new Map([[node.name, { kind: "loop binding", type: iterable?.element }]]);
        visit(node.body, path + "/body", [...scopes, loop], fn, members, owner);
      } else if (node.op === "export") {
        for (const item of node.items) lookup(item.name);
      }
    });
  }
  visit(body, "/body", [globals], null, null);
}
