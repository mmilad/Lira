// Python type and expression emission.
import { pyContext } from "./emitter-state.mts";
import { traced } from "./emitter-trace.mts";
import { pyHelper } from "./emitter-py-helpers.mts";
import { chainReceiver } from "./emitter-shared.mts";
import { isPrintCallee, isAppendCallee } from "./emitter-spelling.mts";
import { hasEffects } from "./emitter-shared.mts";

function emitPyType(t: any): any {
  if (!t) return "None";
  if (typeof t === "object" && t) {
    if (t.kind === "nullable") return `${emitPyType(t.inner)} | None`;
    if (t.kind === "list") return `list[${emitPyType(t.element)}]`;
    if (t.kind === "map") {
      return `dict[${emitPyType(t.key)}, ${emitPyType(t.value)}]`;
    }
    if (t.kind === "named") return t.name;
    // LIRA-84: records are dicts with string keys; field types are checked by Lira.
    if (t.kind === "record") return "dict[str, object]";
    if (t.kind === "function") {
      if (pyContext) pyContext.callable = true;
      return `Callable[[${t.params.map(emitPyType).join(", ")}], ${emitPyType(t.returns)}]`;
    }
  }
  if (t === "null") return "None";
  if (t === "string") return "str";
  if (t === "number") return "float";
  if (t === "boolean") return "bool";
  return t;
}

// after the value: an index, or a member of something other than a plain
// name (a.b.c, whose a.b the value could replace). Returns null otherwise.
function pyOrderedWrite(stmt: any) {
  const { target, value } = stmt;
  if (!pyContext || !hasEffects(value)) return null;
  if (target.kind === "index") {
    const object = emitPyExpr(target.target), key = emitPyExpr(target.index);
    // A list position (D069) is checked after the value, as in TypeScript.
    if (pyContext.indexTypes.has(target)) {
      return `${pyHelper("put_at")}(${object}, ${key}, ${emitPyExpr(value)})`;
    }
    return `${pyHelper("put")}(${object}, ${key}, ${emitPyExpr(value)})`;
  }
  if (target.kind === "member" && target.parts.length > 2) {
    const record = pyContext.recordParts.get(target);
    const last = target.parts.length - 1;
    const object = pyMember({ kind: "member", parts: target.parts.slice(0, -1) }, record);
    const name = JSON.stringify(target.parts[last]);
    return record?.has(last) ? `${pyHelper("put")}(${object}, ${name}, ${emitPyExpr(value)})`
      : `${pyHelper("put_attr")}(${object}, ${name}, ${emitPyExpr(value)})`;
  }
  return null;
}

// LIRA-84: record fields are dict entries in Python; other parts are attributes.
function pyMember(expr: any, record: any = pyContext?.recordParts?.get(expr)) {
  return expr.parts.map((p: any, k: any) => k === 0 ? (p === "this" ? "self" : p === "super" ? "super()" : p)
    : record?.has(k) ? `[${JSON.stringify(p)}]` : "." + p).join("");
}

// LIRA-83, D074: a number or boolean joined to text is formatted like String(v).
function pyText(expr: any) {
  if (!pyContext?.textTypes?.has(expr)) return emitPyExpr(expr);
  pyContext.helpers.add("str");
  return `_lira_str(${emitPyExpr(expr)})`;
}

// D066: every Lira number is a Python float, as in TypeScript. Integer
// arithmetic would lose the sign of zero (0 * -1) and precision past 2^53.
function pyFloat(value: any) {
  const text = String(value);
  if (/^-?\d+$/.test(text)) return text + ".0";
  return text; // 1.5, 1e+21 and 1e-7 are Python float literals too
}

function emitPyExprRaw(expr: any) {
  if (!expr) return "None";
  switch (expr.kind) {
    case "literal":
      if (expr.type === "string") return JSON.stringify(expr.value);
      if (expr.type === "null") return "None";
      if (expr.type === "boolean") return expr.value ? "True" : "False";
      return pyFloat(expr.value);
    case "ref":
      return expr.name === "this" ? "self" : expr.name;
    case "member": {
      // LIRA-86 part 2: xs.length and s.length (UTF-16 code units).
      const length = pyContext?.stdCalls?.get(expr);
      if (length && ["len", "str_len"].includes(length.helper)) return `${pyHelper(length.helper)}(${pyMember({ kind: "member", parts: expr.parts.slice(0, -1) }, pyContext.recordParts.get(expr))})`;
      return pyMember(expr);
    }
    case "record":
      return `{${expr.fields.map((f: any) => `${JSON.stringify(f.name)}: ${emitPyExpr(f.value)}`).join(", ")}}`;
    case "lambda":
      // D071: an expression lambda; captures bind late in both targets.
      if (!expr.expression) throw Error("Python output supports expression lambdas only");
      return `(lambda${expr.params.length ? " " + expr.params.map((p: any) => p.name).join(", ") : ""}: ${emitPyExpr(expr.expression)})`;
    case "unary":
      if (expr.op === "not") return `(not ${emitPyExpr(expr.expr)})`;
      return `(${expr.op}${emitPyExpr(expr.expr)})`;
    case "conditional":
      return `(${emitPyExpr(expr.then)} if ${emitPyExpr(expr.condition)} else ${emitPyExpr(expr.else)})`;
    case "await":
      return `(await ${emitPyExpr(expr.expr)})`;
    case "invoke": {
      const receiver = chainReceiver(expr.receiver, emitPyExpr);
      const args = (expr.args || []).map(emitPyExpr);
      const standard = pyContext?.stdCalls?.get(expr);
      if (standard) return `${pyHelper(standard.helper)}(${[receiver, ...args].join(", ")})`;
      const method = pyContext?.listCalls?.get(expr);
      if (method) {
        pyContext.helpers.add("list");
        return `${pyHelper(method)}(${[receiver, ...args].join(", ")})`;
      }
      return `${receiver}.${expr.name}(${args.join(", ")})`;
    }
    case "template":
      if (!expr.parts.length) return '""';
      return expr.parts.length === 1 ? pyText(expr.parts[0]) : `(${expr.parts.map(pyText).join(" + ")})`;
    case "binary":
      if (expr.op === "/" && pyContext) {
        pyContext.helpers.add("div");
        return `_lira_div(${emitPyExpr(expr.left)}, ${emitPyExpr(expr.right)})`;
      }
      // LIRA-79: TypeScript orders strings by UTF-16 code unit, Python by
      // code point. Anything not known to be two numbers compares UTF-16 keys.
      if (["<", ">", "<=", ">="].includes(expr.op) && pyContext && pyContext.orderTypes.get(expr) !== "number") {
        pyContext.helpers.add("utf16");
        return `(_lira_utf16(${emitPyExpr(expr.left)}) ${expr.op} _lira_utf16(${emitPyExpr(expr.right)}))`;
      }
      if (expr.op === "+") return `(${pyText(expr.left)} + ${pyText(expr.right)})`;
      return `(${emitPyExpr(expr.left)} ${expr.op} ${emitPyExpr(expr.right)})`;
    case "call": {
      if (isPrintCallee(expr.callee)) {
        if (expr.args?.length !== 1) throw Error("print requires one argument");
        const [arg] = expr.args;
        if (pyContext && pyContext.printTypes.get(arg) !== "string") {
          pyContext.helpers.add("str");
          return `print(_lira_str(${emitPyExpr(arg)}))`;
        }
        return `print(${emitPyExpr(arg)})`;
      }
      if (isAppendCallee(expr.callee)) {
        if (expr.args?.length !== 2) throw Error("append requires two arguments");
        const [list, item] = expr.args || [];
        return `${emitPyExpr(list)}.append(${emitPyExpr(item)})`;
      }
      const standard = pyContext?.stdCalls?.get(expr.callee);
      if (standard) {
        // LIRA-86 part 2: Math.max(a, b) -> _lira_max(a, b); s.trim() -> _lira_trim(s).
        const receiver = standard.static ? []
          : [pyMember({ kind: "member", parts: expr.callee.parts.slice(0, -1) }, pyContext.recordParts.get(expr.callee))];
        return `${pyHelper(standard.helper)}(${[...receiver, ...expr.args.map(emitPyExpr)].join(", ")})`;
      }
      const method = pyContext?.listCalls?.get(expr.callee);
      if (method) {
        pyContext.helpers.add("list");
        pyContext.helpers.add(method);
        const receiver = pyMember({ kind: "member", parts: expr.callee.parts.slice(0, -1) }, pyContext.recordParts.get(expr.callee));
        return `_lira_${method}(${[receiver, ...expr.args.map(emitPyExpr)].join(", ")})`;
      }
      let callee;
      if (expr.callee.kind === "member") {
        callee = pyMember(expr.callee);
      } else {
        callee = expr.callee.name === "this" ? "self" : expr.callee.name;
      }
      const args = (expr.args || []).map(emitPyExpr).join(", ");
      return `${callee}(${args})`;
    }
    case "construct": {
      const args = (expr.args || []).map(emitPyExpr).join(", ");
      return `${expr.type}(${args})`;
    }
    case "list":
      return `[${(expr.elements || []).map(emitPyExpr).join(", ")}]`;
    case "map":
      return "{}";
    case "index": {
      // LIRA-81 (D084): a string position counts UTF-16 code units, as in TypeScript.
      if (pyContext?.positions?.get(expr) === "string") {
        pyContext.helpers.add("index");
        return `${pyHelper("char")}(${emitPyExpr(expr.target)}, ${emitPyExpr(expr.index)})`;
      }
      // A literal index is a checked non-negative integer. Any other number
      // is a float in Python and goes through _lira_index.
      const literal = expr.index.kind === "literal" && expr.index.type === "number";
      if (literal) return `${emitPyExpr(expr.target)}[${String(expr.index.value)}]`;
      if (pyContext?.indexTypes.get(expr) === "number") {
        pyContext.helpers.add("index");
        return `${emitPyExpr(expr.target)}[_lira_index(${emitPyExpr(expr.index)})]`;
      }
      return `${emitPyExpr(expr.target)}[${emitPyExpr(expr.index)}]`;
    }
    default:
      throw Error("Unsupported Python expression " + expr.kind);
  }
}

export const emitPyExpr = traced(emitPyExprRaw);
export { emitPyType, pyOrderedWrite, pyMember, pyText, pyFloat, emitPyExprRaw };
