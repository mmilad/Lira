// Python statement, declaration and module emission.
import { checkModuleSpellings } from "./bidirectional/module-spelling.mts";
import { checkBindings } from "./lira_semantics.mts";
import { hasNativePythonProjection } from "./bidirectional/native-projections.mjs";
import { mod, pyContext, setPyContext, trace } from "./emitter-state.mts";
import { indexPaths, traced } from "./emitter-trace.mts";
import { PY_BUILTINS_IMPORT, PY_HELPERS, pyHelper } from "./emitter-py-helpers.mts";
import { hasExportedMain, hasEffects } from "./emitter-shared.mts";
import { emitPyImportModule } from "./emitter-spelling.mts";
import { emitPyType, emitPyExpr, pyOrderedWrite, pyText } from "./emitter-py-expr.mts";

function emitPyParams(params: any, { staticMethod = false, isCtor = false }: any = {}) {
  const ps = (params || []).map((p: any) => `${p.name}: ${emitPyType(p.type)}`);
  if (staticMethod) return ps.join(", ");
  return ["self", ...ps].join(", ");
}
function emitPyStmtRaw(stmt: any, indent: any) {
  const pad = "    ".repeat(indent);
  if (stmt.op === "return") {
    if (stmt.value == null) return `${pad}return`;
    return `${pad}return ${emitPyExpr(stmt.value)}`;
  }
  if (stmt.op === "throw") {
    return `${pad}raise Exception(${emitPyExpr(stmt.value)})`;
  }
  if (stmt.op === "assign") {
    return `${pad}${stmt.name} = ${emitPyExpr(stmt.value)}`;
  }
  if (stmt.op === "set") {
    const ordered = pyOrderedWrite(stmt);
    if (ordered) return pad + ordered;
    return `${pad}${emitPyExpr(stmt.target)} = ${emitPyExpr(stmt.value)}`;
  }
  if (stmt.op === "update") {
    // LIRA-83: Python division by zero raises, so /= goes through _lira_div.
    if (stmt.operator === "/") {
      return `${pad}${emitPyExpr(stmt.target)} = ${emitPyExpr({ kind: "binary", op: "/", left: stmt.target, right: stmt.value })}`;
    }
    return `${pad}${emitPyExpr(stmt.target)} ${stmt.operator}= ${pyText(stmt.value)}`;
  }
  if (stmt.op === "call") {
    return `${pad}${emitPyExpr({ kind: "call", callee: stmt.callee, args: stmt.args })}`;
  }
  if (stmt.op === "await") {
    return `${pad}await ${emitPyExpr(stmt.value)}`;
  }
  if (stmt.op === "super") {
    return `${pad}super().__init__(${(stmt.args || []).map(emitPyExpr).join(", ")})`;
  }
  if (stmt.op === "if") {
    const thenBody = emitPyBody(stmt.then, indent + 1);
    let out = `${pad}if ${emitPyExpr(stmt.condition)}:\n${thenBody}`;
    if (stmt.else) {
      const elseBody = emitPyBody(stmt.else, indent + 1);
      out += `${pad}else:\n${elseBody}`;
    }
    return out.replace(/\n$/, "");
  }
  if (stmt.op === "for") {
    const body = emitPyBody(stmt.body, indent + 1);
    return `${pad}for ${stmt.name} in ${emitPyExpr(stmt.iterable)}:\n${body}`.replace(/\n$/, "");
  }
  if (stmt.op === "break" || stmt.op === "continue") return `${pad}${stmt.op}`;
  if (stmt.op === "while") {
    const body = emitPyBody(stmt.body, indent + 1);
    return `${pad}while ${emitPyExpr(stmt.condition)}:\n${body}`.replace(/\n$/, "");
  }
  // D090: TypeScript catches every thrown value; Lira programs only fail with
  // exceptions, so except Exception catches the same failures.
  if (stmt.op === "try") {
    let out = `${pad}try:\n${emitPyBody(stmt.body, indent + 1)}`;
    if (stmt.catch) out += `${pad}except Exception${stmt.catch.name ? ` as ${stmt.catch.name}` : ""}:\n${emitPyBody(stmt.catch.body, indent + 1)}`;
    if (stmt.finally) out += `${pad}finally:\n${emitPyBody(stmt.finally, indent + 1)}`;
    return out.replace(/\n$/, "");
  }
  if (stmt.op === "define") {
    return emitPyNestedDefine(stmt, indent);
  }
  throw Error("Unsupported Python statement " + stmt.op);
}
function emitPyBody(body: any, indent: any) {
  if (!body || !body.length) return `${"    ".repeat(indent)}pass\n`;
  return body.map((s: any) => emitPyStmt(s, indent)).join("\n") + "\n";
}
function emitPyNestedDefine(node: any, indent: any) {
  const pad = "    ".repeat(indent);
  if (node.kind === "variable" || node.kind === "constant") {
    const init = node.init ? emitPyExpr(node.init) : "None";
    return `${pad}${node.name} = ${init}`;
  }
  throw Error("Unsupported nested Python declaration " + node.kind);
}
function checkInitializerScope(ctor: any, defaults: any) {
  const local = new Set(["self", ...(ctor.params || []).map((p: any) => p.name)]);
  function collect(body: any) {
    for (const n of body || []) {
      if (n.op === "define" || n.op === "for" || n.op === "assign") local.add(n.name);
      if (n.op === "update" && n.target.kind === "ref") local.add(n.target.name);
      collect(n.then);
      collect(n.else);
      collect(n.body);
    }
  }
  collect(ctor.body);
  function check(expr: any) {
    if (!expr || typeof expr !== "object") return;
    const name = expr.kind === "ref" ? expr.name : expr.kind === "member" ? expr.parts[0]
      : expr.kind === "construct" ? expr.type : null;
    if (local.has(name)) throw Error("Python field initializer would capture local " + name);
    for (const child of Object.values(expr)) check(child);
  }
  for (const field of defaults) check(field.init);
}

function emitPyMemberRaw(member: any, indent: any, { protocol = false, defaults = [], accessorFirst = true }: any = {}) {
  const pad = "    ".repeat(indent);
  const st = mod(member, "static");
  const asy = mod(member, "async") ? "async " : "";
  const params = emitPyParams(member.params, {
    staticMethod: st,
    isCtor: member.kind === "constructor",
  });
  // D060: an inferred result has no Python annotation.
  const ret = member.returns === null ? "" : ` -> ${emitPyType(member.returns)}`;

  if (member.kind === "constructor") {
    if (defaults.length) checkInitializerScope(member, defaults);
    // TypeScript order: base constructor, then field initializers, then the body.
    const initializers = defaults.map((field: any) => {
      const type = field.type ? `: ${emitPyType(field.type)}` : "";
      return `${pad}    self.${field.name}${type} = ${emitPyExpr(field.init)}\n`;
    }).join("");
    const body = member.body ?? [];
    const head = body[0]?.op === "super" ? emitPyStmt(body[0], indent + 1) + "\n" : "";
    const rest = head ? body.slice(1) : body;
    const statements = (initializers || head) && !rest.length ? "" : emitPyBody(rest, indent + 1);
    const signature = member.forward ? "self, *args: object, **kwargs: object" : params;
    return `${pad}def __init__(${signature}) -> None:\n${head}${initializers}${statements}`;
  }
  // D088: an accessor is a property(). The first of a pair creates it; a
  // setter without a getter starts from an empty property().
  if (member.kind === "getter" || member.kind === "setter") {
    const body = emitPyBody(member.body, indent + 1);
    if (member.kind === "getter") {
      const deco = accessorFirst ? "@property" : `@${member.name}.getter`;
      return `${pad}${deco}\n${pad}def ${member.name}(${params})${ret}:\n${body}`;
    }
    const start = accessorFirst ? `${pad}${member.name} = property()\n\n` : "";
    return `${start}${pad}@${member.name}.setter\n${pad}def ${member.name}(${params}) -> None:\n${body}`;
  }
  if (member.kind === "method") {
    if (member.body === null) {
      if (protocol) {
        return `${pad}${asy}def ${member.name}(${params})${ret}:\n${pad}    ...`;
      }
      return `${pad}@abstractmethod\n${pad}${asy}def ${member.name}(${params})${ret}:\n${pad}    ...`;
    }
    const deco = st ? `${pad}@staticmethod\n` : "";
    const body = emitPyBody(member.body, indent + 1);
    return `${deco}${pad}${asy}def ${member.name}(${params})${ret}:\n${body}`;
  }
  if (member.kind === "property") {
    const type = member.type ? `: ${emitPyType(member.type)}` : "";
    if (member.init) {
      return `${pad}${member.name}${type} = ${emitPyExpr(member.init)}`;
    }
    // An annotation declares the field without reading it or assigning None.
    return `${pad}${member.name}${type || ": object"}`;
  }
  throw Error("Unsupported Python member " + member.kind);
}

function emitPyDeclRaw(node: any) {
  // LIRA-84: a named record type is a dict alias; Lira checks its fields.
  if (node.op === "define" && node.kind === "type") return `${node.name} = _lira_builtins.dict[_lira_builtins.str, _lira_builtins.object]`;
  if (node.op === "import") {
    if (node.style === "namespace") {
      throw Error("Unsupported Python namespace import");
    }
    const moduleName = emitPyImportModule(node.source);
    const spell = (it: any) => it.alias ? `${it.name} as ${it.alias}` : it.name;
    const runtime = node.items.filter((it: any) => pyContext.runtime.has(it.alias || it.name));
    const typeOnly = node.items.filter((it: any) => !runtime.includes(it));
    const lines = [];
    if (runtime.length) lines.push(`from ${moduleName} import ${runtime.map(spell).join(", ")}`);
    if (typeOnly.length) {
      pyContext.typeChecking = true;
      lines.push(`if TYPE_CHECKING:\n    from ${moduleName} import ${typeOnly.map(spell).join(", ")}`);
    }
    return lines.join("\n");
  }
  if (node.op === "export") {
    const names = node.items.map((it: any) => it.alias || it.name);
    // Python has no export list. Bind each alias so the public name exists.
    const aliases = node.items.filter((it: any) => it.alias && it.alias !== it.name)
      .map((it: any) => `\n${it.alias} = ${it.name}`).join("");
    return `# export: ${names.join(", ")}${aliases}`;
  }
  if (node.op !== "define") throw Error("Unsupported Python operation " + node.op);

  if (node.kind === "interface") {
    const members = node.members || [];
    if (!members.length) {
      return `class ${node.name}(Protocol):\n    pass`;
    }
    const body = members.map((m: any) => emitPyMember(m, 1, { protocol: true })).join("\n\n");
    return `class ${node.name}(Protocol):\n${body}`;
  }
  if (node.kind === "class") {
    const bases = [];
    if (node.extends) bases.push(node.extends);
    if (node.implements?.length) bases.push(...node.implements);
    if (mod(node, "abstract")) bases.unshift("ABC");
    const baseList = bases.length ? `(${bases.join(", ")})` : "";
    const members = node.members || [];
    if (!members.length) {
      return `class ${node.name}${baseList}:\n    pass`;
    }
    // Evaluate instance defaults in declaration order on every construction.
    // Leaving even an empty list in the class body shares it across instances.
    const defaults = members.filter((m: any) => m.kind === "property" && m.init && !mod(m, "static"));
    const declarations = members.filter((m: any) => !defaults.includes(m));
    if (defaults.length) {
      if (members.some((m: any) => m.name === "__init__")) throw Error("Python member conflicts with __init__");
      if (!members.some((m: any) => m.kind === "constructor")) {
        // An implicit derived constructor forwards its arguments, as in TypeScript.
        declarations.unshift(node.extends
          ? { kind: "constructor", params: [], forward: true, modifiers: {},
              body: [{ op: "super", args: [{ kind: "ref", name: "*args" }, { kind: "ref", name: "**kwargs" }] }] }
          : { kind: "constructor", params: [], body: [], modifiers: {} });
      }
    }
    const accessorFirst = (m: any) => !members.some((o: any) => o !== m && o.name === m.name && (o.kind === "getter" || o.kind === "setter") && members.indexOf(o) < members.indexOf(m));
    const body = declarations.map((m: any) => emitPyMember(m, 1, { defaults, accessorFirst: accessorFirst(m) })).join("\n\n");
    return `class ${node.name}${baseList}:\n${body}`;
  }
  if (node.kind === "function") {
    const asy = mod(node, "async") ? "async " : "";
    const params = (node.params || [])
      .map((p: any) => `${p.name}: ${emitPyType(p.type)}`)
      .join(", ");
    const ret = node.returns === null ? "" : ` -> ${emitPyType(node.returns)}`;
    const body = emitPyBody(node.body, 1);
    return `${asy}def ${node.name}(${params})${ret}:\n${body}`;
  }
  if (node.kind === "variable" || node.kind === "constant") {
    const init = node.init ? emitPyExpr(node.init) : "None";
    return `${node.name} = ${init}`;
  }
  throw Error("Unsupported Python declaration " + node.kind);
}

// TypeScript hoists function declarations; Python binds a def when it runs.
// Move later functions above the first statement that executes code while
// the module loads, so a module initializer may call them (LIRA-63). A def
// has no side effects in the subset: no decorators, defaults or eager
// annotations. The checker refuses reads of later classes and variables.
function hoistFunctions(body: any) {
  const runs = (n: any) => n.op === "define" && (n.kind === "variable" || n.kind === "constant") && n.init ||
    n.op === "define" && n.kind === "class" && (n.extends || (n.members ?? []).some((m: any) => m.kind === "property" && m.modifiers?.static && m.init)) ||
    n.op === "export" && n.items.some((it: any) => it.alias && it.alias !== it.name);
  const first = body.findIndex(runs);
  if (first < 0) return body;
  const late = body.slice(first).filter((n: any) => n.op === "define" && n.kind === "function");
  if (!late.length) return body;
  return [...body.slice(0, first), ...late, ...body.slice(first).filter((n: any) => !late.includes(n))];
}

// Names that Python evaluates when the module runs. Annotations are lazy
// (`from __future__ import annotations`), so an import used only in type
// positions must not become an eager runtime import (LIRA-58).
function runtimeNames(ir: any) {
  const names = new Set(), typeNames = new Set();
  const typeWalk = (t: any) => {
    if (typeof t === "string") typeNames.add(t);
    else if (t && typeof t === "object" && t.kind !== "opaque") [t.inner, t.element, t.key, t.value].forEach(typeWalk);
  };
  (function walk(value: any, key: any = "") {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach((v: any) => walk(v, key)); return; }
    if (value.kind === "ref") names.add(value.name);
    if (value.kind === "member") names.add(value.parts[0]);
    if (value.kind === "construct") names.add(value.type);
    if (value.op === "define" && value.kind === "class") {
      if (value.extends) names.add(value.extends);
      for (const name of value.implements ?? []) names.add(name);
    }
    if (value.op === "export") for (const it of value.items) names.add(it.name);
    for (const [k, v] of Object.entries(value)) {
      if (k === "type" || k === "returns") { if (value.kind !== "literal") typeWalk(v); continue; }
      walk(v, k);
    }
  })(ir.body);
  // Unused imports stay eager: their only effect is loading the module.
  return { has: (name: any) => names.has(name) || !typeNames.has(name) };
}

function needsTypingProtocol(ir: any) {
  return (ir.body || []).some((n: any) => n.op === "define" && n.kind === "interface");
}

function needsAbc(ir: any) {
  return (ir.body || []).some(
    (n: any) =>
      n.op === "define" &&
      n.kind === "class" &&
      (mod(n, "abstract") ||
        (n.members || []).some((m: any) => m.body === null || mod(m, "abstract"))),
  );
}

export function emitPython(ir: any, options: any = {}) {
  if(hasNativePythonProjection(ir)) throw Error("Native projection has no proven Python lowering");
  checkModuleSpellings(ir,false);
  if (ir.module.sourceKind) throw Error("Use checked emission for imported Python output");
  // LIRA-85: Python has no portable way to receive environment-provided names.
  if (ir.module.externals?.length) throw Object.assign(Error("Python cannot know how the external " + ir.module.externals[0].name + " is provided"), { path: "/module/externals/0" });
  if (trace) trace.paths = indexPaths(ir);
  const printTypes = new WeakMap(), indexTypes = new WeakMap(), orderTypes = new WeakMap(), textTypes = new WeakMap(), recordParts = new WeakMap(), listCalls = new WeakMap(), stdCalls = new WeakMap(), positions = new WeakMap();
  checkBindings(ir.body, (_node: any, path: any, code: any, message: any) => {
    if (code === "unsupported-shadow" || code === "unsupported-global-write" || code === "python-identifier-normalization") throw Object.assign(Error(message), { path });
  }, { python: true, printTypes, indexTypes, orderTypes, textTypes, recordParts, listCalls, stdCalls, positions });
  setPyContext({ helpers: new Set(), printTypes, indexTypes, orderTypes, textTypes, recordParts, listCalls, stdCalls, positions, runtime: runtimeNames(ir), typeChecking: false });
  let declarations;
  try {
    declarations = hoistFunctions(ir.body || []).map(emitPyDecl);
  } finally {
    var helpers = pyContext.helpers;
    var typeChecking = pyContext.typeChecking;
    var callable = pyContext.callable;
    setPyContext(null);
  }
  const lines = [];
  lines.push(`# module ${ir.module.name}`);
  lines.push("from __future__ import annotations");
  const imports = [];
  if (needsAbc(ir)) imports.push("from abc import ABC, abstractmethod");
  if (callable) imports.push("from collections.abc import Callable");
  // D091: one module-level TypeVar per type parameter name.
  const typeVars = [...new Set(ir.body.flatMap((n: any) => n.op === "define" && n.kind === "function" ? n.typeParams ?? [] : []))];
  const typing = [typeChecking && "TYPE_CHECKING", needsTypingProtocol(ir) && "Protocol", typeVars.length && "TypeVar"].filter(Boolean);
  if (typing.length) imports.push(`from typing import ${typing.join(", ")}`);
  for (const imp of imports) lines.push(imp);
  for (const t of typeVars) lines.push(`${t} = TypeVar(${JSON.stringify(t)})`);
  if (imports.length) lines.push("");
  if (helpers.size || ir.body.some((n: any) => n.op === "define" && n.kind === "type")) {
    if (!imports.length) lines.push("");
    // Helpers and runtime type aliases need builtins before user declarations.
    lines.push(PY_BUILTINS_IMPORT, "", "");
  }
  const order = ["div", "index", "utf16", "str", "list", "map", "filter", "some", "every", "reduce"];
  for (const name of new Set([...order, ...Object.keys(PY_HELPERS)])) {
    if (helpers.has(name)) lines.push(PY_HELPERS[name], "", "");
  }
  for (const code of declarations) {
    lines.push(code);
    lines.push("");
  }
  if (!ir.module.sourceKind && options.entry && hasExportedMain(ir)) {
    lines.push("if __name__ == \"__main__\":");
    const main = ir.body.find((n: any) => n.op === "define" && n.kind === "function" && n.name === "main");
    // An async main returns a coroutine; calling it alone runs nothing (LIRA-62).
    if (mod(main, "async")) lines.push("    import asyncio as _lira_asyncio", "    _lira_asyncio.run(main())");
    else lines.push("    main()");
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

export const emitPyStmt = traced(emitPyStmtRaw);
export const emitPyMember = traced(emitPyMemberRaw);
export const emitPyDecl = traced(emitPyDeclRaw);
