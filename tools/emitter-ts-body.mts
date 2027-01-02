// TypeScript parameters, statements and callable bodies.
import { emitTsType, emitTsTypeParams } from "./bidirectional/ts-type-spelling.mts";
import { isNativeCatchPatternShape, isNativeAnyCatchShape, isNativeUnknownCatchShape, isStrictBareReturnedArrowCandidate, isStrictUnbracedThenCandidate, isStrictDirectElseIfCandidate, isStrictBareElseIfThenCandidate, isStrictBareElseIfFinalElseCandidate } from "./bidirectional/native-projections.mjs";
import { mod, tsContext } from "./emitter-state.mts";
import { traced } from "./emitter-trace.mts";
import { tsHelper } from "./emitter-ts-helpers.mts";
import { emitTsExpr, emitTsExprRaw, emitTsLambda, emitTsBinaryOp, emitTsSpreadTraced } from "./emitter-ts-expr.mts";

const emitTsArgument = (arg: any) => arg?.kind === "ts.spread" ? emitTsSpreadTraced(arg) : emitTsExpr(arg);
// D115: a parameter property keeps its modifiers in source order: one
// accessibility modifier, then readonly, as TypeScript requires (TS1029).
const PARAMETER_PROPERTY_MODIFIERS = ["public", "protected", "private", "readonly"];
const PARAMETER_PROPERTY_ORDERS = new Set(["public", "protected", "private", "readonly",
  "public readonly", "protected readonly", "private readonly"]);
function emitTsParameterProperty(p: any, inConstructor: any) {
  // TS2369: only a constructor implementation declares parameter properties.
  if (!inConstructor) throw Error("A ts.parameter_property belongs only to a constructor implementation");
  const { modifiers } = p;
  if (!Array.isArray(modifiers) || !modifiers.every((m: any) => PARAMETER_PROPERTY_MODIFIERS.includes(m)) ||
      !PARAMETER_PROPERTY_ORDERS.has(modifiers.join(" ")))
    throw Error("A ts.parameter_property has an ordered public, protected or private modifier and/or readonly");
  if (typeof p.name !== "string" || p.name === "this" || !/^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u.test(p.name) ||
      !Object.hasOwn(p, "type") || p.rest !== undefined || (p.optional !== undefined && p.optional !== true) ||
      (p.optional === true && p.default !== undefined))
    throw Error("A ts.parameter_property is a named, typed parameter: neither rest nor both optional and defaulted");
  return modifiers.join(" ") + " ";
}

function emitTsPattern(pattern: any) {
  if (pattern.kind === "ts.binding_name") return pattern.name;
  const array = pattern.kind === "ts.array_pattern";
  const items = pattern.elements.map((e: any) => {
    if (e.kind === "ts.hole") return "";
    const key = e.computed ? "[" + emitTsDefault(e.computed) + "]" : e.key;
    return (e.rest ? "..." : "") + (key ? key + ": " : "") + emitTsPattern(e.target) +
      (e.default ? " = " + emitTsDefault(e.default) : "");
  });
  const tail = pattern.elements.at(-1)?.kind === "ts.hole" ? "," : "";
  return array ? "[" + items.join(", ") + tail + "]" : "{" + items.join(", ") + "}";
}

function emitTsParams(params: any, inConstructor: any = false) {
  return (params || [])
    .map((p: any) => {
      if (p.kind === "opaque") return p.text;
      const property = p.kind === "ts.parameter_property" ? emitTsParameterProperty(p, inConstructor) : "";
      // LIRA-108 (D106): TypeScript-only rest, optional and default parameters.
      const name = p.kind === "ts.binding_parameter" ? emitTsPattern(p.pattern) : p.name;
      const head = `${property}${p.rest === true ? "..." : ""}${name}${p.optional === true ? "?" : ""}`;
      const typed = p.type === null ? head : `${head}: ${emitTsType(p.type)}`;
      return p.default ? `${typed} = ${emitTsDefault(p.default)}` : typed;
    })
    .join(", ");
}

// A default is an initializer: opaque text and a lambda are valid there as
// they are, so the writer adds no parentheses of its own around them.
function emitTsDefaultRaw(expr: any) {
  if (expr.kind === "opaque" && !["SpreadElement", "OmittedExpression"].includes(expr.syntax)) return expr.text;
  if (expr.kind === "lambda") return emitTsLambda(expr);
  return emitTsExprRaw(expr);
}
function emitTsDefault(expr: any) {
  return emitTsDefaultTraced(expr);
}

// LIRA-111 (D108): a for clause value is printed without the outer
// parentheses the writer adds elsewhere (the reader keeps a loop whose clause
// had its own parentheses opaque); opaque text keeps its parentheses.
function emitTsClauseValueRaw(expr: any) {
  if (expr.kind === "binary") return `${emitTsExpr(expr.left)} ${emitTsBinaryOp(expr.op)} ${emitTsExpr(expr.right)}`;
  if (expr.kind === "conditional") return `${emitTsExpr(expr.condition)} ? ${emitTsExpr(expr.then)} : ${emitTsExpr(expr.else)}`;
  // LIRA-119: instanceof at the root of a clause, like binary, without its parentheses.
  if (["ts.instanceof","ts.in","ts.nullish"].includes(expr.kind)) return `${emitTsExpr(expr.left)} ${expr.kind === "ts.instanceof" ? "instanceof" : expr.kind === "ts.in" ? "in" : "??"} ${emitTsExpr(expr.right)}`;
  if (expr.kind === "lambda") return emitTsLambda(expr);
  return emitTsExprRaw(expr);
}
function emitTsClauseValue(expr: any) {
  return emitTsClauseValueTraced(expr);
}
// One step of a for clause, as written: i++, ++i, i += n, i = v, o.p = v, f().
function emitTsForStepRaw(step: any) {
  if (step.op === "update" && step.form) {
    const op = step.operator === "+" ? "++" : "--";
    return step.form === "prefix" ? op + emitTsExpr(step.target) : emitTsExpr(step.target) + op;
  }
  if (step.op === "update") return `${emitTsExpr(step.target)} ${step.operator}= ${emitTsClauseValue(step.value)}`;
  if (step.op === "assign") return `${step.name} = ${emitTsClauseValue(step.value)}`;
  if (step.op === "set") return `${emitTsExpr(step.target)} = ${emitTsClauseValue(step.value)}`;
  if (step.op === "call") return emitTsExpr({ kind: "call", callee: step.callee, args: step.args });
  throw Error("Unsupported TS for clause " + step.op);
}
function emitTsForStep(step: any) {
  return emitTsForStepTraced(step);
}

function emitTsStmtRaw(stmt: any, indent: any) {
  const pad = "  ".repeat(indent);
  if (stmt.op === "opaque") return pad + stmt.text;
  if (stmt.op === "return") {
    if (stmt.value == null) return `${pad}return;`;
    if(isStrictBareReturnedArrowCandidate(stmt))return `${pad}return ${emitTsLambda(stmt.value)};`;
    return `${pad}return ${emitTsExpr(stmt.value)};`;
  }
  if (stmt.op === "throw") {
    return `${pad}throw new Error(${emitTsExpr(stmt.value)});`;
  }
  if (stmt.op === "ts.throw") {
    if (Object.keys(stmt).length !== 3 || !stmt.value || typeof stmt.text !== "string" || !stmt.text.trim()) throw Error("Invalid native throw");
    return `${pad}throw ${stmt.text};`;
  }
  if (stmt.op === "assign") {
    return `${pad}${stmt.name} = ${emitTsExpr(stmt.value)};`;
  }
  if (stmt.op === "set") {
    if (stmt.target.kind === "index" && tsContext?.positions.get(stmt.target) === "list") {
      return `${pad}${tsHelper("_lira_put")}(${emitTsExpr(stmt.target.target)}, ${emitTsExpr(stmt.target.index)}, ${emitTsExpr(stmt.value)});`;
    }
    return `${pad}${emitTsExpr(stmt.target)} = ${emitTsExpr(stmt.value)};`;
  }
  if (stmt.op === "update") {
    return `${pad}${emitTsExpr(stmt.target)} ${stmt.operator}= ${emitTsExpr(stmt.value)};`;
  }
  if (stmt.op === "call") {
    return `${pad}${emitTsExpr({ kind: "call", callee: stmt.callee, args: stmt.args })};`;
  }
  if (stmt.op === "await") {
    return `${pad}await ${emitTsExpr(stmt.value)};`;
  }
  if (stmt.op === "super") {
    return `${pad}super(${(stmt.args || []).map(emitTsArgument).join(", ")});`;
  }
  if (stmt.op === "if") {
    if(isStrictUnbracedThenCandidate(stmt))return `${pad}if (${emitTsExpr(stmt.condition)})\n${emitTsStmt(stmt.then[0], indent + 1)}`;
    if(isStrictDirectElseIfCandidate(stmt)&&isStrictBareElseIfThenCandidate(stmt))return `${pad}if (${emitTsExpr(stmt.condition)})\n${emitTsStmt(stmt.then[0],indent+1)}\n${pad}else ${emitTsStmt(stmt.else[0],indent).slice(pad.length)}`;
    const thenBody = emitTsBody(stmt.then, indent + 1);
    let out = `${pad}if (${emitTsExpr(stmt.condition)}) {\n${thenBody}${pad}}`;
    if(isStrictDirectElseIfCandidate(stmt))return out + " else " + emitTsStmt(stmt.else[0],indent).slice(pad.length);
    if(isStrictBareElseIfFinalElseCandidate(stmt))return out + " else\n" + emitTsStmt(stmt.else[0],indent+1);
    if (stmt.else) {
      const elseBody = emitTsBody(stmt.else, indent + 1);
      out += ` else {\n${elseBody}${pad}}`;
    }
    return out;
  }
  if (stmt.op === "ts.expression") return pad + emitTsExpr(stmt.value) + ";";
  if (stmt.op === "ts.operator_statement") {
    if (Object.keys(stmt).length !== 3 || !stmt.value || typeof stmt.text !== "string" || !stmt.text.trim()) throw Error("Invalid native operator statement");
    return pad + stmt.text + ";";
  }
  if (stmt.op === "ts.for_of") {
    const body = emitTsBody(stmt.body, indent + 1);
    return `${pad}for (${stmt.mode} ${emitTsPattern(stmt.pattern)} of ${emitTsExpr(stmt.iterable)}) {\n${body}${pad}}`;
  }
  if (stmt.op === "for") {
    const body = emitTsBody(stmt.body, indent + 1);
    return `${pad}for (const ${stmt.name} of ${emitTsExpr(stmt.iterable)}) {\n${body}${pad}}`;
  }
  if (stmt.op === "break" || stmt.op === "continue") return `${pad}${stmt.op};`;
  if (stmt.op === "while") {
    const body = emitTsBody(stmt.body, indent + 1);
    return `${pad}while (${emitTsExpr(stmt.condition)}) {\n${body}${pad}}`;
  }
  // LIRA-111 (D108): for (init; condition; update), clauses as written.
  if (stmt.op === "ts.for") {
    const declared = stmt.init[0]?.op === "define";
    const init = declared
      ? `${stmt.init[0].kind === "constant" ? "const" : "let"} ${stmt.init.map((d: any) =>
        d.name + (d.type ? `: ${emitTsType(d.type)}` : "") + (d.init ? ` = ${emitTsClauseValue(d.init)}` : "")).join(", ")}`
      : stmt.init.map(emitTsForStep).join(", ");
    const condition = stmt.condition ? ` ${emitTsClauseValue(stmt.condition)}` : "";
    const update = stmt.update.length ? ` ${stmt.update.map(emitTsForStep).join(", ")}` : "";
    const body = emitTsBody(stmt.body, indent + 1);
    return `${pad}for (${init};${condition};${update}) {\n${body}${pad}}`;
  }
  // D090: try, catch and finally.
  if (stmt.op === "try") {
    let out = `${pad}try {\n${emitTsBody(stmt.body, indent + 1)}${pad}}`;
    if (stmt.catch) {
      if(Object.hasOwn(stmt.catch,"pattern")&&!isNativeCatchPatternShape(stmt))throw Error("Unsupported native catch pattern");
      if(Object.hasOwn(stmt.catch,"type")&&!isNativeUnknownCatchShape(stmt)&&!isNativeAnyCatchShape(stmt)&&!isNativeCatchPatternShape(stmt))throw Error("Unsupported native typed catch shape");
      const annotation=stmt.catch.type===undefined?"":`: ${emitTsType(stmt.catch.type)}`;
      out += ` catch${stmt.catch.pattern ? ` (${emitTsPattern(stmt.catch.pattern)}${annotation})` : stmt.catch.name ? ` (${stmt.catch.name}${annotation})` : ""} {\n${emitTsBody(stmt.catch.body, indent + 1)}${pad}}`;
    }
    if (stmt.finally) out += ` finally {\n${emitTsBody(stmt.finally, indent + 1)}${pad}}`;
    return out;
  }
  if (stmt.op === "define") {
    return emitTsNestedDefine(stmt, indent);
  }
  throw Error("Unsupported TS statement " + stmt.op);
}

function emitTsBody(body: any, indent: any) {
  if (!body || !body.length) return `${"  ".repeat(indent)}\n`;
  return body.map((s: any) => emitTsStmt(s, indent)).join("\n") + "\n";
}

function emitTsNestedDefine(node: any, indent: any) {
  const pad = "  ".repeat(indent);
  const type = node.type ? `: ${emitTsType(node.type)}` : "";
  if (node.kind === "variable") {
    const init = node.init ? ` = ${emitTsExpr(node.init)}` : "";
    return `${pad}let ${node.name}${type}${init};`;
  }
  if (node.kind === "constant") {
    const init = node.init ? ` = ${emitTsExpr(node.init)}` : "";
    return `${pad}const ${node.name}${type}${init};`;
  }
  throw Error("Unsupported nested TS declaration " + node.kind);
}

function emitTsVisibility(node: any) {
  if (mod(node, "private")) return "private ";
  if (mod(node, "protected")) return "protected ";
  if (mod(node, "public")) return "public ";
  return "";
}

function emitTsCallableReturn(node: any) {
  if (node.returns === null) return "";
  const ret = emitTsType(node.returns);
  if (mod(node, "async")) return `: Promise<${ret}>`;
  return `: ${ret}`;
}

export const emitTsDefaultTraced = traced(emitTsDefaultRaw);
export const emitTsClauseValueTraced = traced(emitTsClauseValueRaw);
export const emitTsForStepTraced = traced(emitTsForStepRaw);
export const emitTsStmt = traced(emitTsStmtRaw);
export { emitTsArgument, emitTsParameterProperty, emitTsPattern, emitTsParams, emitTsDefaultRaw, emitTsDefault, emitTsClauseValueRaw, emitTsClauseValue, emitTsForStepRaw, emitTsForStep, emitTsStmtRaw, emitTsBody, emitTsNestedDefine, emitTsVisibility, emitTsCallableReturn };
