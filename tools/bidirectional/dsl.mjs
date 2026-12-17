import { equalData } from "./equal.mjs";
import { reviewSource } from "../lira_parser.mjs";

function type(t) {
  if (!t) throw Error("Lira needs explicit parameter and return types. Try function double(x: number): number { return x * 2; }");
  if (t === "void") throw Error("Lira v0 cannot preserve an explicit void annotation.");
  if (typeof t === "string") return t;
  if (t.kind === "nullable") return type(t.inner) + "?";
  if (t.kind === "list") return `list[${type(t.element)}]`;
  if (t.kind === "map") return `map[${type(t.key)}, ${type(t.value)}]`;
  throw Error("Unsupported DSL type");
}

function expression(e) {
  const args = values => "(" + values.map(expression).join(", ") + ")";
  switch (e.kind ?? e.op) {
    case "ref":
      if (e.ordinary) throw Error("Call would collide with a DSL builtin");
      return e.name;
    case "member": return e.parts.join(".");
    case "index": return expression(e.target) + "[" + expression(e.index) + "]";
    case "literal": return JSON.stringify(e.value);
    case "list": return "list" + args(e.elements);
    case "map": return "map()";
    case "construct": return "construct " + e.type + args(e.args);
    case "call": return "call " + expression(e.callee) + args(e.args);
    case "unary": return e.op + " (" + expression(e.expr) + ")";
    case "binary": return `(${expression(e.left)} ${e.op} ${expression(e.right)})`;
    default: throw Error("Unsupported DSL expression " + e.kind);
  }
}

function items(n) {
  return n.items.map(i => i.name + (i.alias ? " as " + i.alias : "")).join(", ");
}

function header(n) {
  if (["getter", "setter"].includes(n.kind)) throw Error("DSL v0 has no accessors");
  const modifiers = Object.keys(n.modifiers).sort();
  let s = ["define", ...modifiers, n.kind].join(" ");
  if (n.kind !== "constructor") s += " " + n.name;
  if (n.extends) s += " extends " + n.extends;
  if (n.implements?.length) s += " implements " + n.implements.join(", ");
  if (n.params) s += "(" + n.params.map(p => p.name + ": " + type(p.type)).join(", ") + ")";
  if ("returns" in n) s += " -> " + type(n.returns);
  if (n.type) s += ": " + type(n.type);
  if (n.init) s += " = " + expression(n.init);
  return s;
}

function statement(n) {
  switch (n.op) {
    case "define": return header(n);
    case "import": return n.style === "namespace"
      ? "import all from " + JSON.stringify(n.source) + " as " + n.alias
      : "import " + items(n) + " from " + JSON.stringify(n.source);
    case "export": return "export " + items(n);
    case "assign": return "assign " + n.name + " = " + expression(n.value);
    case "set": return "set " + expression(n.target) + " = " + expression(n.value);
    case "call": return expression(n);
    case "return": return n.value ? "return " + expression(n.value) : "return";
    case "throw": return "throw " + expression(n.value);
    case "if": return "if " + expression(n.condition);
    case "for": return "for " + n.name + " in " + expression(n.iterable);
    default: throw Error("Unsupported DSL statement " + n.op);
  }
}

function stripIds(value) {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(stripIds);
  return Object.fromEntries(Object.entries(value).filter(([k]) => k !== "id")
    .map(([k, v]) => [k, stripIds(v)]));
}

export function printDSL(ir) {
  const lines = ["module " + ir.module.name];
  function write(nodes, pad) {
    for (const n of nodes) {
      lines.push(pad + statement(n));
      write(n.members ?? n.body ?? n.then ?? [], pad + "  ");
      if (n.else) {
        lines.push(pad + "else");
        write(n.else, pad + "  ");
      }
    }
  }
  write(ir.body, "");
  const code = lines.join("\n") + "\n";
  const parsed = reviewSource(code);
  if (!parsed.legal) throw Error(parsed.issues[0].message);
  const expected = stripIds(ir);
  // For the import subset, sourceKind is recoverable from the export flags.
  if ("sourceKind" in expected.module) {
    const external = parsed.ir.body.some(n => n.op === "import" || n.op === "export" || n.modifiers?.export);
    if (expected.module.sourceKind !== (external ? "module" : "script")) throw Error("Module kind mismatch");
    delete expected.module.sourceKind;
  }
  if (!equalData(stripIds(parsed.ir), expected)) throw Error("DSL would change the IR");
  return code;
}

// In the common subset, export flags determine TS module detection. Preserve
// the existing parser's ID scheme on its public API. The new API uses paths.
export function importDSL(source) {
  const result = reviewSource(source);
  if (!result.legal) return { ir: null, errors: result.issues.map(i => i.toDict()) };
  const ir = stripIds(result.ir);
  ir.module.sourceKind = ir.body.some(n => n.op === "import" || n.op === "export" || n.modifiers?.export)
    ? "module" : "script";
  return { ir, errors: [] };
}
