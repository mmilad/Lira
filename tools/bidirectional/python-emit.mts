// @ts-nocheck
import { equalData } from "./equal.mts";
import { spelling, isOmittedAnnotation } from "./python-checks.mts";
import { importPython } from "./python-import.mts";

function expression(e: any): any {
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

const typeName = (t: any) => t?.kind === "opaque" ? t.text : spelling.get(t);
function write(n: any, pad: any = ""): any {
  const suite = (body: any) => body.length ? body.map((s: any) => write(s, pad + "    ")).join("\n") : pad + "    pass";
  switch (n.op) {
    case "opaque": return pad + n.text;
    case "define": {
      if (n.kind === "variable") return pad + n.name + (n.type ? ": " + typeName(n.type) : "") + " = " + expression(n.init);
      if (n.kind === "class") return pad + "class " + n.name + ":\n" + suite(n.members);
      const args = n.params.map((p: any) => p.type === "py.self" ? "self" : isOmittedAnnotation(p.type) ? p.name : p.name + ": " + typeName(p.type));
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

export function emitPython(ir: any): any {
  const { name, gaps } = ir.module;
  if (typeof name !== "string" || !/^[A-Za-z_]\w*$/.test(name) ||
      !Array.isArray(gaps) || gaps.some((s: any) => typeof s !== "string" || /\S/.test(s))) throw Error("Invalid Python module");
  const code = ir.body.map((n: any, i: any) => gaps[i] + write(n)).join("") + gaps.at(-1);
  const checked = importPython(code, name);
  if (!equalData(ir, checked.ir)) throw Error("Python emission would change the IR");
  return { code, spans: checked.spans };
}
