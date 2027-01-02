// Define headers, keyword matrix and modifier validation.
import { issue, topLevelIndex } from "./parser-helpers.mts";
import { parseExpression } from "./parser-expressions.mts";
import { INFERRED, parseReturnType, parseType, splitTrailingType } from "./parser-types.mts";
import { splitParamsAndRest, parseParams } from "./parser-params.mts";

const KINDS = new Set([
  "class",
  "interface",
  "function",
  "method",
  "constructor",
  "getter",
  "setter",
  "property",
  "variable",
  "constant",
]);
const MODIFIERS = new Set([
  "export",
  "abstract",
  "static",
  "async",
  "public",
  "protected",
  "private",
  "readonly",
]);
const VISIBILITY = new Set(["public", "protected", "private"]);
const MEMBER_KINDS = new Set(["method", "getter", "setter", "property", "constructor"]);
const MODULE_ONLY_KINDS = new Set(["class", "function", "interface"]);
const CALLABLE_KINDS = new Set(["function", "method", "getter", "setter", "constructor"]);
const BODY_OWNER_SCOPES = new Set([
  "function",
  "method",
  "getter",
  "setter",
  "constructor",
  "if_then",
  "if_else",
  "for_body",
  "while_body",
  "try_body",
  "catch_body",
  "finally_body",
]);

const MATRIX: any = {
  export: {
    module: "invalid",
    class: "allowed",
    interface: "allowed",
    function: "allowed",
    method: "invalid",
    constructor: "invalid",
    property: "invalid",
    getter: "invalid",
    setter: "invalid",
    variable: "allowed",
    constant: "allowed",
  },
  abstract: {
    module: "invalid",
    class: "allowed",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "invalid",
    property: "invalid",
    getter: "invalid",
    setter: "invalid",
    variable: "invalid",
    constant: "invalid",
  },
  static: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "invalid",
    property: "allowed",
    getter: "deferred",
    setter: "deferred",
    variable: "deferred",
    constant: "deferred",
  },
  async: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "allowed",
    method: "allowed",
    constructor: "invalid",
    property: "invalid",
    getter: "invalid",
    setter: "invalid",
    variable: "invalid",
    constant: "invalid",
  },
  public: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "allowed",
    property: "allowed",
    getter: "allowed",
    setter: "allowed",
    variable: "invalid",
    constant: "invalid",
  },
  protected: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "allowed",
    property: "allowed",
    getter: "allowed",
    setter: "allowed",
    variable: "invalid",
    constant: "invalid",
  },
  private: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "allowed",
    constructor: "allowed",
    property: "allowed",
    getter: "allowed",
    setter: "allowed",
    variable: "invalid",
    constant: "invalid",
  },
  readonly: {
    module: "invalid",
    class: "invalid",
    interface: "invalid",
    function: "invalid",
    method: "invalid",
    constructor: "invalid",
    property: "allowed",
    getter: "invalid",
    setter: "invalid",
    variable: "allowed",
    constant: "invalid",
  },
};

function parseDefineHeader(rest: any) {
  let working = rest.trim();
  let initExpr = null;
  const eq = working.indexOf("=");
  // only treat = as init when not inside quotes; simple scan
  if (eq !== -1) {
    let inStr = null;
    let depth = 0;
    for (let i = 0; i < working.length; i += 1) {
      const ch = working[i];
      if (inStr) {
        if (ch === "\\" && i + 1 < working.length) {
          i += 1;
          continue;
        }
        if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inStr = ch;
        continue;
      }
      if (ch === "(") depth += 1;
      else if (ch === ")") depth -= 1;
      else if (ch === "=" && depth === 0) {
        initExpr = parseExpression(working.slice(i + 1));
        working = working.slice(0, i).trim();
        break;
      }
    }
  }

  let params: any[] = [];
  let returnType = null;
  // A ( after a top-level : belongs to a function type annotation, not to parameters.
  const typeColon = topLevelIndex(working, ":");
  const open = working.indexOf("(");
  const split = open !== -1 && (typeColon === -1 || open < typeColon) ? splitParamsAndRest(working) : null;
  let header = working;
  if (split) {
    header = split.before;
    params = parseParams(split.paramsText);
    if (split.after.startsWith("->")) {
      returnType = parseReturnType(split.after.slice(2));
    } else if (split.after) {
      throw new Error(`unexpected tokens after parameters: ${JSON.stringify(split.after)}`);
    }
  } else {
    const arrowAt = header.indexOf("->");
    if (arrowAt !== -1 && (typeColon === -1 || arrowAt < typeColon)) {
      returnType = parseReturnType(header.slice(arrowAt + 2));
      header = header.slice(0, arrowAt).trim();
    }
  }

  const splitType = splitTrailingType(header);
  header = splitType.header;
  const valueType = splitType.valueType;

  // D091: define function name[T, U](...) declares type parameters.
  let typeParams = null;
  const generic = /^(.*\S)\[([^\]]*)\]$/.exec(header.trim());
  if (generic) {
    header = generic[1];
    typeParams = generic[2].split(",").map(t => t.trim());
    if (typeParams.some(t => !/^[A-Za-z_]\w*$/.test(t))) throw new Error("type parameters are names: name[T, U]");
  }
  const tokens = header.split(/\s+/).filter(Boolean);
  if (!tokens.length) throw new Error("empty define");

  const modifiers = new Set();
  let i = 0;
  while (i < tokens.length && MODIFIERS.has(tokens[i])) {
    modifiers.add(tokens[i]);
    i += 1;
  }

  if (i >= tokens.length || !KINDS.has(tokens[i])) {
    throw new Error(
      `declaration kind missing or kind-before-name violated (saw ${JSON.stringify(tokens.slice(i))})`,
    );
  }
  const kind = tokens[i++];

  let name;
  if (kind === "constructor") {
    name = "constructor";
  } else {
    if (i >= tokens.length) throw new Error(`${kind} declaration is missing a name`);
    name = tokens[i++];
  }

  let extendsName = null;
  let implementsList: any[] = [];
  while (i < tokens.length) {
    if (tokens[i] === "extends") {
      i += 1;
      if (i >= tokens.length) throw new Error("extends requires a type name");
      extendsName = tokens[i++];
      continue;
    }
    if (tokens[i] === "implements") {
      i += 1;
      if (i >= tokens.length) throw new Error("implements requires at least one type name");
      implementsList = tokens
        .slice(i)
        .join(" ")
        .split(",")
        .map((p: any) => p.trim())
        .filter(Boolean);
      i = tokens.length;
      continue;
    }
    throw new Error(`unexpected token in define header: ${JSON.stringify(tokens[i])}`);
  }

  if (typeParams && kind !== "function") throw new Error("only functions take type parameters");
  return {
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
  };
}

function validateModifiers(kind: any, modifiers: any, scope: any, lineNo: any) {
  const issues: any[] = [];
  const row = MATRIX;
  for (const mod of [...modifiers].sort()) {
    const status = row[mod]?.[kind];
    if (!status) {
      issues.push(issue(`${mod} is not defined for ${kind}`, ["keyword-matrix-v0"], lineNo));
      continue;
    }
    if (status === "invalid") {
      issues.push(issue(`${mod} is invalid on ${kind}`, [`keyword-matrix-v0 ${mod}/${kind}`], lineNo));
    } else if (status === "deferred") {
      issues.push(
        issue(`${mod} on ${kind} is deferred in v0 and must be rejected`, [
          `keyword-matrix-v0 ${mod}/${kind}`,
          "D010",
        ], lineNo),
      );
    }
    if (mod === "export" && scope !== "module") {
      issues.push(issue("export is only valid at module/exportable scope", ["D006"], lineNo));
    }
    if (VISIBILITY.has(mod) && scope !== "class" && scope !== "interface") {
      issues.push(
        issue("visibility modifiers are only valid on type members", ["D007"], lineNo),
      );
    }
    if (VISIBILITY.has(mod) && scope === "interface") {
      issues.push(
        issue("interface members are always public; remove the visibility modifier", ["D007", "D053"], lineNo),
      );
    }
  }

  if (MODULE_ONLY_KINDS.has(kind) && scope !== "module") {
    issues.push(
      issue(`define ${kind} is only valid at module scope in v0`, [
        "keyword-matrix-v0 scope validity",
      ], lineNo),
    );
  }
  if (MEMBER_KINDS.has(kind) && scope !== "class" && scope !== "interface") {
    if (kind === "method") {
      issues.push(
        issue("define method is invalid at module scope; use define function", [
          "D009",
          "keyword-matrix-v0 scope validity",
        ], lineNo),
      );
    } else if (kind === "constructor") {
      issues.push(
        issue("define constructor is only valid inside a class", ["F6", "keyword-matrix-v0"], lineNo),
      );
    } else {
      issues.push(
        issue(`define ${kind} is only valid inside a class`, [
          "keyword-matrix-v0 scope validity",
        ], lineNo),
      );
    }
  }
  if (kind === "constructor" && scope === "interface") {
    issues.push(issue("constructor is invalid inside interface", ["F7"], lineNo));
  }
  return issues;
}

export {
  KINDS, MODIFIERS, VISIBILITY, MEMBER_KINDS, MODULE_ONLY_KINDS, CALLABLE_KINDS,
  parseDefineHeader, validateModifiers,
};
