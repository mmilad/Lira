// DSL textual printer: types, expressions, headers, statements and indent.
export function type(t: any): string {
  if (!t) throw Error("Lira needs explicit parameter and return types. Try function double(x: number): number { return x * 2; }");
  if (t === "void") throw Error("Lira v0 cannot preserve an explicit void annotation.");
  if (typeof t === "string") return t;
  if (t.kind === "nullable") return type(t.inner) + "?";
  if (t.kind === "list") return `list[${type(t.element)}]`;
  if (t.kind === "map") return `map[${type(t.key)}, ${type(t.value)}]`;
  if (t.kind === "function") return `function(${t.params.map(type).join(", ")}) -> ${type(t.returns)}`;
  if (t.kind === "record") return `record[${t.fields.map((f: any) => f.name + ": " + type(f.type)).join(", ")}]`;
  throw Error("Unsupported DSL type");
}

export function expression(e: any): string {
  const args = (values: any[]) => "(" + values.map(expression).join(", ") + ")";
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
    case "await": return "await " + expression(e.expr);
    // LIRA-29 (D087): call a.b().c() continues a chain; any other receiver is parenthesized.
    case "invoke": {
      const receiver = ["call", "invoke"].includes(e.receiver.kind) ? expression(e.receiver)
        : ["binary", "conditional"].includes(e.receiver.kind) ? "call " + expression(e.receiver) : "call (" + expression(e.receiver) + ")";
      return receiver + "." + e.name + args(e.args);
    }
    case "unary": return e.op + " (" + expression(e.expr) + ")";
    case "binary": return `(${expression(e.left)} ${e.op} ${expression(e.right)})`;
    // LIRA-83: always parenthesized, because the else branch extends as far as possible.
    case "template": return "template" + args(e.parts);
    // LIRA-84: a bare name is a shorthand field.
    case "record": return "record(" + e.fields.map((f: any) => f.shorthand ? f.name : f.name + ": " + expression(f.value)).join(", ") + ")";
    case "conditional": return `(if ${expression(e.condition)} then ${expression(e.then)} else ${expression(e.else)})`;
    case "lambda":
      if (e.params.some((p: any) => p.kind === "ts.binding_parameter")) throw Error("Lira cannot express ts.binding_parameter");
      // D071: always parenthesized, because the body extends as far as possible.
      if (!e.expression) throw Error("Lira lambdas have one expression as their body (LIRA-27)");
      return `(lambda(${e.params.map((p: any) => p.type === null ? p.name : p.name + ": " + type(p.type)).join(", ")}) -> ${e.returns === null ? "inferred" : type(e.returns)}: ${expression(e.expression)})`;
    default: throw Error("Unsupported DSL expression " + e.kind);
  }
}

function items(n: any) {
  return n.items.map((i: any) => i.name + (i.alias ? " as " + i.alias : "")).join(", ");
}

function header(n: any) {
  if (n.kind === "type") return `define ${n.modifiers.export ? "export " : ""}type ${n.name} = ${type(n.type)}`;
  const modifiers = Object.keys(n.modifiers).sort();
  let s = ["define", ...modifiers, n.kind].join(" ");
  if (n.kind !== "constructor") s += " " + n.name;
  if (n.typeParams) s += "[" + n.typeParams.join(", ") + "]";
  if (n.extends) s += " extends " + n.extends;
  if (n.implements?.length) s += " implements " + n.implements.join(", ");
  // D115: a TypeScript parameter property has no Lira form (ts.param.property);
  // the keyword check refuses it first, and this writer never drops its modifiers.
  if (n.params?.some((p: any) => p.kind === "ts.binding_parameter")) throw Error("Lira cannot express ts.binding_parameter");
  if (n.params?.some((p: any) => p.kind === "ts.parameter_property")) throw Error("Lira cannot express ts.param.property (D115)");
  if (n.params) s += "(" + n.params.map((p: any) => p.name + ": " + type(p.type)).join(", ") + ")";
  // Lira spells a void result by omitting the arrow (legacy default, D039).
  // An inferred result (D060) is spelled -> inferred.
  if (n.returns === null) s += " -> inferred";
  else if ("returns" in n && n.returns !== "void") s += " -> " + type(n.returns);
  if (n.type) s += ": " + type(n.type);
  if (n.init) s += " = " + expression(n.init);
  return s;
}

export function statement(n: any): string {
  switch (n.op) {
    case "define": return header(n);
    case "import": return n.style === "namespace"
      ? "import all from " + JSON.stringify(n.source) + " as " + n.alias
      : "import " + items(n) + " from " + JSON.stringify(n.source);
    case "export": return "export " + items(n);
    case "assign": return "assign " + n.name + " = " + expression(n.value);
    case "set": return "set " + expression(n.target) + " = " + expression(n.value);
    case "update": return (n.target.kind === "ref" ? "assign " : "set ") + expression(n.target) + " " + n.operator + "= " + expression(n.value);
    case "call": return expression(n);
    case "await": return "await " + expression(n.value);
    case "super": return "call super(" + n.args.map(expression).join(", ") + ")";
    case "return": return n.value ? "return " + expression(n.value) : "return";
    case "throw": return "throw " + expression(n.value);
    case "if": return "if " + expression(n.condition);
    case "for": return "for " + n.name + " in " + expression(n.iterable);
    case "while": return "while " + expression(n.condition);
    case "try": return "try";
    case "break": case "continue": return n.op;
    default: throw Error("Unsupported DSL statement " + n.op);
  }
}
