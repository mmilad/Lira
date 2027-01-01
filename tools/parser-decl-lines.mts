// Module items and define declarations.
import { issue, makeId } from "./parser-helpers.mts";
import { parseType } from "./parser-types.mts";
import { parseImportItems } from "./parser-params.mts";
import { INFERRED } from "./parser-types.mts";
import { CALLABLE_KINDS, parseDefineHeader, validateModifiers } from "./parser-declarations.mts";
import { attachNode } from "./parser-attach.mts";

export function reviewDeclLine(state: any): boolean {
  const { issues, stack, locations, counters, body, idx, indent, line, scope, owner } = state;
  const addModuleItem = (node: any) => { locations.set(node, idx); body.push(node); };

  if (line.startsWith("module ")) {
    if (indent !== 0) {
      issues.push(issue("module header must be at top level", ["keyword-dsl-v0"], idx));
    }
    const name = line.slice("module ".length).trim();
    if (!/^[A-Za-z_][\w]*$/.test(name)) {
      issues.push(issue(`invalid module name: ${JSON.stringify(name)}`, ["keyword-dsl-v0"], idx));
      return true;
    }
    if (state.module) {
      issues.push(issue("only one module header allowed in v0", ["keyword-dsl-v0"], idx));
      return true;
    }
    state.module = { id: makeId("mod", name), op: "module", name };
    return true;
  }

  // LIRA-85: external type Name / external value name declare names that
  // the environment provides. Their types and members stay unknown.
  if (line.startsWith("external ")) {
    const m = line.match(/^external\s+(type|value)\s+([A-Za-z_]\w*)$/);
    if (indent !== 0 || !state.module || !m) {
      issues.push(issue(indent !== 0 || !state.module ? "external must follow the module header at top level" : `invalid external syntax: ${line}`, ["keyword-dsl-v0"], idx));
      return true;
    }
    state.module.externals ??= [];
    if (state.module.externals.some((x: any) => x.name === m[2])) issues.push(issue(`${m[2]} is already external`, ["keyword-dsl-v0"], idx));
    else state.module.externals.push({ kind: m[1], name: m[2] });
    return true;
  }

  if (line.startsWith("import ")) {
    if (indent !== 0) {
      issues.push(issue("import must be at module scope", ["keyword-dsl-v0"], idx));
    }

    let m = line.match(/^import\s+all\s+from\s+"([^"]+)"\s+as\s+([A-Za-z_][\w]*)$/);
    if (m) {
      counters.imp += 1;
      addModuleItem({
        id: `imp_${counters.imp}`,
        op: "import",
        source: m[1],
        style: "namespace",
        alias: m[2],
      });
      return true;
    }

    m = line.match(/^import\s+default\s+from\s+"([^"]+)"(?:\s+as\s+[A-Za-z_][\w]*)?$/);
    if (m) {
      issues.push(
        issue("default import is deferred in v0 and must be rejected", [
          "D013",
          "keyword-matrix-v0 import default",
        ], idx),
      );
      return true;
    }

    m = line.match(/^import\s+(.+?)\s+from\s+"([^"]+)"$/);
    if (!m) {
      issues.push(issue(`invalid import syntax: ${line}`, ["keyword-dsl-v0"], idx));
      return true;
    }
    const head = m[1].trim();
    const source = m[2];
    if (head === "all") {
      issues.push(
        issue('namespace import requires: import all from "src" as Name', [
          "keyword-matrix-v0 import all",
        ], idx),
      );
      return true;
    }
    try {
      const items = parseImportItems(head);
      counters.imp += 1;
      addModuleItem({
        id: `imp_${counters.imp}`,
        op: "import",
        source,
        style: "named",
        items,
      });
    } catch (err: any) {
      issues.push(issue(err.message, ["D008"], idx));
    }
    return true;
  }

  if (line.startsWith("export ")) {
    if (indent !== 0) {
      issues.push(issue("export operation must be at module scope", ["D006"], idx));
    }
    const rest = line.slice("export ".length).trim();
    if (rest.startsWith("default")) {
      issues.push(
        issue("default export is deferred in v0 and must be rejected", ["D013"], idx),
      );
      return true;
    }
    if (rest.includes(" from ")) {
      issues.push(
        issue('export Name from "src" is deferred in v0', [
          "D013",
          "keyword-matrix-v0 export from",
        ], idx),
      );
      return true;
    }
    try {
      const items = parseImportItems(rest);
      counters.exp += 1;
      addModuleItem({ id: `exp_${counters.exp}`, op: "export", items });
    } catch (err: any) {
      issues.push(issue(err.message, ["D008"], idx));
    }
    return true;
  }

  // LIRA-84: define [export] type Name = record[...] names a record type.
  const alias = line.match(/^define\s+(export\s+)?type\s+([A-Za-z_]\w*)\s*=\s*(.+)$/);
  if (alias) {
    if (indent !== 0) {
      issues.push(issue("type must be defined at module scope", ["keyword-dsl-v0"], idx));
      return true;
    }
    try {
      const type = parseType(alias[3]);
      if (type?.kind !== "record") throw new Error("a named type stands for a record type: define type User = record[name: string]");
      counters.stmt += 1;
      addModuleItem({ id: makeId("type", alias[2]), op: "define", kind: "type", name: alias[2], modifiers: alias[1] ? { export: true } : {}, type });
    } catch (err: any) {
      issues.push(issue(err.message, ["keyword-dsl-v0"], idx));
    }
    return true;
  }

  if (line.startsWith("define ")) {
    const rest = line.slice("define ".length).trim();
    let parsed;
    try {
      parsed = parseDefineHeader(rest);
    } catch (err: any) {
      let msg = err.message;
      let rules =
        msg.includes("kind") || msg.includes("missing a name")
          ? ["D004"]
          : ["keyword-dsl-v0"];
      if (/\bmethod\b/.test(rest) && !/\bmethod\s+[A-Za-z_]/.test(rest) && rest.split(/\s+/).includes("export")) {
        rules = ["D004", "D006"];
        msg =
          "declaration is incomplete: export is a modifier and method name is missing; also export is invalid on method";
      }
      issues.push(issue(msg, rules, idx));
      return true;
    }

    const {
      typeParams,
      modifiers,
      kind,
      name,
      extendsName,
      implementsList,
      params,
      returnType,
      valueType,
      initExpr,
    } = parsed;
    issues.push(...validateModifiers(kind, modifiers, scope, idx));

    if (kind === "method" && modifiers.has("abstract")) {
      if (scope === "interface") {
        // ok — interface methods are abstract-like
      } else if (!owner || owner.kind !== "class" || !owner.modifiers?.abstract) {
        issues.push(
          issue("abstract method requires an abstract class owner", [
            "keyword-matrix-v0 abstract method note",
          ], idx),
        );
      }
    }

    if (kind === "method" && scope === "interface" && !modifiers.has("abstract")) {
      // treat as abstract-like; body must be null
    }

    if (initExpr && kind !== "variable" && kind !== "constant" && kind !== "property") {
      issues.push(
        issue(`initializer is only valid on variable, constant, or property`, ["F2", "F5"], idx),
      );
    }

    if (
      valueType &&
      kind !== "property" &&
      kind !== "variable" &&
      kind !== "constant"
    ) {
      issues.push(
        issue(`value type annotation is only valid on property, variable, or constant`, ["F5"], idx),
      );
    }

    const node: any = {
      id: makeId("decl", name === "constructor" ? `${owner?.name || "x"}_constructor` : name),
      op: "define",
      kind,
      name,
      modifiers: Object.fromEntries([...modifiers].sort().map((m: any) => [m, true])),
    };

    if (kind === "class" || kind === "interface") {
      node.extends = extendsName;
      node.implements = implementsList;
      node.members = [];
    } else if (CALLABLE_KINDS.has(kind)) {
      if (typeParams) node.typeParams = typeParams;
      // D088: a getter declares its result (or -> inferred); a setter has none.
      if (kind === "getter" && !returnType) {
        issues.push(issue("define getter needs a result type: -> T or -> inferred", ["D088"], idx));
      }
      if (kind === "setter" && returnType) {
        issues.push(issue("define setter has no result type; remove -> ...", ["D088"], idx));
      }
      node.params = params;
      if (returnType === INFERRED) node.returns = null;
      else if (returnType) node.returns = returnType;
      const abstractLike =
        modifiers.has("abstract") || (scope === "interface" && kind === "method");
      node.body = abstractLike ? null : [];
      if (scope === "interface" && kind === "method" && node.body !== null) {
        // force null
        node.body = null;
      }
    } else if (kind === "property") {
      if (returnType) {
        issues.push(issue("property cannot use -> return type; use `name: type`", ["F5"], idx));
      }
      if (params.length) {
        issues.push(issue("property cannot have parameters", ["F5"], idx));
      }
      if (valueType) node.type = valueType;
      if (initExpr) node.init = initExpr;
    } else if (kind === "variable" || kind === "constant") {
      if (valueType) node.type = valueType;
      if (initExpr) node.init = initExpr;
    }

    locations.set(node, idx);
    attachNode(stack, body, node, indent, issues, idx);

    if (kind === "class") stack.push({ indent, node, scope: "class" });
    else if (kind === "interface") stack.push({ indent, node, scope: "interface" });
    else if (CALLABLE_KINDS.has(kind) && node.body !== null) {
      stack.push({
        indent,
        node,
        scope: kind,
        bodyRef: node.body,
      });
    }
    return true;
  }

  return false;
}
