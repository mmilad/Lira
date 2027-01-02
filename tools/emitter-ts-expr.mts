// TypeScript expression emission.
import { emitTsType, emitNativeTypeArgs, emitTsTypeParams, nativeNameSpelling } from "./bidirectional/ts-type-spelling.mjs";
import { isStrictExpressionCandidate, isStrictBareReturnedArrowCandidate, isStrictOrdinaryExpressionArrowCandidate, isStrictOrdinaryBlockArrowCandidate, isStrictTypedDefaultBlockArrowCandidate, isStrictGenericRestBlockArrowCandidate, isStrictGenericRestBlockUnaryOperandCandidate, isStrictGenericRestBlockAndConditionCandidate, isStrictGenericRestBlockInOperandCandidate, isStrictConstructorAssertionArgumentCandidate, isStrictBlockInstanceofInitializerCandidate, isStrictBlockCompoundConditionCandidate } from "./bidirectional/native-projections.mjs";
import { tsContext } from "./emitter-state.mts";
import { emitModuleSpelling, isPrintCallee, isAppendCallee } from "./emitter-spelling.mts";
import { tsHelper } from "./emitter-ts-helpers.mts";
import { traced } from "./emitter-trace.mts";
import { chainReceiver } from "./emitter-shared.mts";
import { emitTsParams, emitTsCallableReturn, emitTsBody, emitTsArgument, emitTsDefault } from "./emitter-ts-body.mts";

function emitTsBinaryOp(op: any) {
  if (op === "==") return "===";
  if (op === "!=") return "!==";
  if (op === "and") return "&&";
  if (op === "or") return "||";
  return op;
}

function emitTsLambda(expr: any) {
  // LIRA-108 (D106): plain type parameters `<T>(...) =>` (TypeScript only).
  const signature = `${emitTsTypeParams(expr)}(${emitTsParams(expr.params)})${emitTsCallableReturn(expr)} => `;
  // LIRA-84: an object literal body needs parentheses, or it reads as a block.
  const body = expr.expression ? (["map", "record", "ts.object"].includes(expr.expression.kind) ? `(${emitTsExpr(expr.expression)})` : emitTsExpr(expr.expression)) : `{\n${emitTsBody(expr.body, 1)}}`;
  return signature + body;
}

// LIRA-131: lexical spread text is optional only when the normal expression
// printer differs. Checked emission re-imports it and compares every field,
// so edited or inconsistent source spelling cannot override the operand.
export function nativeSpreadSpelling(operand: any) { return `...${emitTsExpr(operand)}`; }
function emitTsArgumentRaw(arg: any) {
  if (arg?.kind !== "ts.spread") return emitTsExpr(arg);
  if (!arg.expr || typeof arg.expr !== "object" || Object.keys(arg).some((k: any) => !["kind", "expr", "text"].includes(k))) throw Error("Invalid native spread");
  if (arg.text === undefined) return nativeSpreadSpelling(arg.expr);
  if (typeof arg.text !== "string" || !arg.text.startsWith("...") || arg.text.length <= 3) throw Error("Invalid native spread spelling");
  return arg.text;
}
function emitTsElements(elements: any) {
  if (!elements.some((e: any) => e?.kind === "ts.spread")) return elements.map(emitTsExpr).join(", ");
  const slots = elements.map((e: any) => {
    if (e?.kind !== "ts.array_hole") return emitTsArgument(e);
    if (Object.keys(e).length !== 1) throw Error("Invalid native array hole");
    return "";
  });
  return slots.join(", ") + (elements.at(-1)?.kind === "ts.array_hole" ? "," : "");
}

// Exact native syntax is a checked spelling, not an independently editable
// code payload. The TypeScript-profile reader reparses the entire output and
// compares every IR field including each structured operand.
function nativeOperatorText(e: any) {
  const shape: any = ({
    "ts.binary_operator": ["kind","operator","left","right","text"],
    "ts.assignment_expression": ["kind","operator","target","right","text"],
    "ts.update_expression": ["kind","operator","prefix","target","text"],
    "ts.delete": ["kind","expr","text"], "ts.bitwise_not": ["kind","expr","text"],
  } as any)[e.kind];
  if (!shape || Object.keys(e).length !== shape.length || !shape.every((k: any) =>Object.hasOwn(e,k)) || typeof e.text !== "string" || !e.text.trim()) throw Error("Invalid native operator shape");
  return e.text;
}
function emitTsExprRaw(expr: any) {
  if (!expr) return "undefined";
  switch (expr.kind) {
    case "opaque":
      // Spread and holes are list syntax, not expressions: never wrap them.
      return isStrictExpressionCandidate(expr) || ["SpreadElement", "OmittedExpression"].includes(expr.syntax) ? expr.text : `(${expr.text})`;
    case "lambda":
      return (isStrictOrdinaryBlockArrowCandidate(expr)||isStrictOrdinaryExpressionArrowCandidate(expr)||isStrictTypedDefaultBlockArrowCandidate(expr)||isStrictGenericRestBlockArrowCandidate(expr))?emitTsLambda(expr):`(${emitTsLambda(expr)})`;
    case "literal":
      if (expr.type === "string") return JSON.stringify(expr.value);
      if (expr.type === "null") return "null";
      return String(expr.value);
    case "ref":
      return expr.name;
    case "member":
      return expr.parts.join(".");
    case "unary":
      if (expr.op === "not") return isStrictGenericRestBlockUnaryOperandCandidate(expr)?`!${emitTsExpr(expr.expr)}`:`!(${emitTsExpr(expr.expr)})`;
      return `${expr.op}(${emitTsExpr(expr.expr)})`;
    case "binary":
      return (isStrictBlockCompoundConditionCandidate(expr)||isStrictGenericRestBlockAndConditionCandidate(expr))?`${emitTsExpr(expr.left)} ${emitTsBinaryOp(expr.op)} ${emitTsExpr(expr.right)}`:`(${emitTsExpr(expr.left)} ${emitTsBinaryOp(expr.op)} ${emitTsExpr(expr.right)})`;
    case "conditional":
      return `(${emitTsExpr(expr.condition)} ? ${emitTsExpr(expr.then)} : ${emitTsExpr(expr.else)})`;
    // LIRA-31 (D082): await on one direct call.
    case "await":
      return `(await ${emitTsExpr(expr.expr)})`;
    // LIRA-29 (D087): a method on a computed receiver.
    case "invoke":
      return `${chainReceiver(expr.receiver, emitTsExpr)}.${expr.name}(${(expr.args || []).map(emitTsArgument).join(", ")})`;
    case "record":
      return `{ ${expr.fields.map((f: any) => f.shorthand ? f.name : `${f.name}: ${emitTsExpr(f.value)}`).join(", ")} }`;
    case "template":
      // LIRA-83: text parts are escaped for a template literal; a raw CR would read back as LF.
      return "`" + expr.parts.map((part: any) => part.kind === "literal" && part.type === "string"
        ? part.value.replace(/[\\`]|\$\{|\r/g, (m: any) => m === "\r" ? "\\r" : "\\" + m)
        : "${" + emitTsExpr(part) + "}").join("") + "`";
    case "call": {
      if (isPrintCallee(expr.callee)) {
        if (expr.args?.length !== 1 || expr.args.some((a: any) => a.kind === "ts.spread")) throw Error("print requires one ordinary argument");
        const args = (expr.args || []).map(emitTsArgument).join(", ");
        return `console.log(${args})`;
      }
      if (isAppendCallee(expr.callee)) {
        if (expr.args?.length !== 2 || expr.args.some((a: any) => a.kind === "ts.spread")) throw Error("append requires two ordinary arguments");
        const [list, item] = expr.args || [];
        return `${emitTsExpr(list)}.push(${emitTsExpr(item)})`;
      }
      const callee =
        expr.callee.kind === "member"
          ? expr.callee.parts.join(".")
          : expr.callee.name;
      const args = (expr.args || []).map(emitTsArgument).join(", ");
      return `${callee}(${args})`;
    }
    case "construct": {
      const args = (expr.args || []).map(emitTsArgument).join(", ");
      return `new ${expr.type}(${args})`;
    }
    case "list":
      return `[${emitTsElements(expr.elements || [])}]`;
    case "map":
      return "{}";
    case "index": {
      const position = tsContext?.positions.get(expr);
      if (position) return `${tsHelper(position === "list" ? "_lira_at" : "_lira_char")}(${emitTsExpr(expr.target)}, ${emitTsExpr(expr.index)})`;
      // LIRA-118: a chain target is bare only where the reader reads the
      // index back as an index on it; anything else keeps its own value.
      const target = expr.target?.kind === "ts.chain" ? chainOperand(expr.target, ["element"])
        : ["ts.typeof", "ts.instanceof"].includes(expr.target?.kind) ? `(${emitTsExpr(expr.target)})` : emitTsExpr(expr.target);
      return `${target}[${emitTsExpr(expr.index)}]`;
    }
    // LIRA-118 (D117): a native access chain, reprinted as written.
    case "ts.chain":
      return emitTsChain(expr);
    case "ts.as": case "ts.satisfies": case "ts.angle": {
      if (!expr.annotation?.type) throw Error("Missing assertion type");
      const operand = emitTsExpr(expr.expr), annotation = emitTsType(expr.annotation.type);
      return expr.kind === "ts.angle" ? `(<${annotation}>${operand})` : isStrictConstructorAssertionArgumentCandidate(expr) ? `${operand} as ${annotation}` : `(${operand} ${expr.kind === "ts.as" ? "as" : "satisfies"} ${annotation})`;
    }
    case "ts.non_null": return `${emitTsExpr(expr.expr)}!`;
    case "ts.new": {
      const direct = ["ref", "member"].includes(expr.target?.kind);
      const asserted = expr.target?.kind === "ts.as" && ["ref", "member"].includes(expr.target.expr?.kind) && expr.parens === true && expr.typeArgs === undefined;
      if ((!direct && !asserted) || typeof expr.parens !== "boolean" || !Array.isArray(expr.args) || (!expr.parens && expr.args.length)) throw Error("Invalid native construction");
      return `new ${emitTsExpr(expr.target)}${emitNativeTypeArgs(expr.typeArgs)}${expr.parens ? `(${expr.args.map(emitTsArgument).join(", ")})` : ""}`;
    }
    // LIRA-119 (D118): native type tests. typeof binds tighter than every
    // operand the writer prints bare; instanceof is parenthesized like binary.
    case "ts.typeof":
      if (!expr.expr || typeof expr.expr !== "object") throw Error("typeof needs an operand");
      return `typeof ${emitTsExpr(expr.expr)}`;
    case "ts.instanceof": case "ts.in": case "ts.nullish": {
      if (!expr.left || typeof expr.left !== "object" || !expr.right || typeof expr.right !== "object") throw Error("Native binary expression needs two operands");
      const op = expr.kind === "ts.instanceof" ? "instanceof" : expr.kind === "ts.in" ? "in" : "??";
      return (expr.kind==="ts.instanceof"&&isStrictBlockInstanceofInitializerCandidate(expr)||expr.kind==="ts.in"&&isStrictGenericRestBlockInOperandCandidate(expr))?`${emitTsExpr(expr.left)} ${op} ${emitTsExpr(expr.right)}`:`(${emitTsExpr(expr.left)} ${op} ${emitTsExpr(expr.right)})`;
    }
    case "ts.binary_operator": case "ts.assignment_expression": case "ts.update_expression": case "ts.delete": case "ts.bitwise_not": return `(${nativeOperatorText(expr)})`;
    case "ts.object": return emitNativeObject(expr);
    default:
      throw Error("Unsupported TS expression " + expr.kind);
  }
}

// LIRA-118 (D117): base, then each segment in order. A base that is itself a
// chain is a group and always keeps its parentheses. A malformed chain is
// refused, never printed as another program.
const CHAIN_KEYS: any = { property: ["segment", "name", "optional"], element: ["segment", "index", "optional"], call: ["segment", "args", "optional"], "non-null": ["segment", "optional"] };
function emitNativeObject(expr: any) {
  if (!Array.isArray(expr.properties) || !expr.properties.length) throw Error("Native object requires properties");
  const keys = (value: any, wanted: any) => value && typeof value === "object" && Object.keys(value).length === wanted.length && wanted.every((k: any) =>Object.hasOwn(value,k));
  return `{ ${expr.properties.map((p: any) => {
    if (!p?.value) throw Error("Native object property requires value");
    if (p.property === "spread" && keys(p,["property","value"])) return `...${emitTsExpr(p.value)}`;
    if (p.property === "shorthand" && keys(p,["property","value"]) && p.value.kind === "ref" && nativeNameSpelling(p.value.name) && !p.value.ordinary) return p.value.name;
    if (p.property === "computed" && p.key && typeof p.key === "object" && keys(p,["property","key","value"])) return `[${emitTsExpr(p.key)}]: ${emitTsExpr(p.value)}`;
    if (p.property !== "named" || !keys(p,["property","key","value"])) throw Error("Invalid native object property");
    const k = p.key;
    const name = k?.form === "name" && keys(k,["form","text"]) && typeof k.text === "string" && nativeNameSpelling(k.text) ? k.text
      : k?.form === "string" && keys(k,["form","text"]) && typeof k.text === "string" ? JSON.stringify(k.text)
      : k?.form === "number" && keys(k,["form","value"]) && typeof k.value === "number" && Number.isFinite(k.value) && k.value >= 0 ? String(k.value) : null;
    if (name === null) throw Error("Invalid native object static key");
    return `${name}: ${emitTsExpr(p.value)}`;
  }).join(", ")} }`;
}
function emitTsChain(chain: any) {
  const { base, segments } = chain;
  if (!Array.isArray(segments) || !segments.length) throw Error("A chain needs at least one segment");
  let out;
  if (base?.kind === "ts.chain") out = `(${emitTsExpr(base)})`;
  else if (["ts.as", "ts.satisfies", "ts.angle"].includes(base?.kind)) out = emitTsExpr(base);
  else if (base?.kind === "ref" && typeof base.name === "string" && nativeNameSpelling(base.name) && !base.ordinary) out = emitTsExpr(base);
  else throw Error("A chain starts at a name, this or a parenthesized chain");
  for (const s of segments) {
    const keys = s?.segment === "call" && Object.hasOwn(s, "typeArgs") ? [...CHAIN_KEYS.call, "typeArgs"] : CHAIN_KEYS[s?.segment];
    if (!keys || Object.keys(s).length !== keys.length || !keys.every((k: any) => Object.hasOwn(s, k)) || typeof s.optional !== "boolean")
      throw Error("A chain segment is a property, element or call with an explicit optional flag");
    const q = s.optional ? "?." : "";
    if (s.segment === "non-null") {
      if (s.optional) throw Error("Non-null assertion is not optional");
      out += "!";
    } else if (s.segment === "property") {
      if (typeof s.name !== "string" || !nativeNameSpelling(s.name)) throw Error("A property segment needs a plain name");
      out += (s.optional ? "?." : ".") + s.name;
    } else if (s.segment === "element") {
      if (!s.index || typeof s.index !== "object") throw Error("An element segment needs an index");
      out += `${q}[${emitTsExpr(s.index)}]`;
    } else {
      if (!Array.isArray(s.args)) throw Error("A call segment needs arguments");
      out += `${q}${emitNativeTypeArgs(s.typeArgs)}(${s.args.map(emitTsArgument).join(", ")})`;
    }
  }
  return out;
}
// A chain used as a receiver or index target: bare only when it has no
// optional segment (which would extend the short-circuit) and ends with a
// segment after which the reader keeps the outer node separate.
function chainOperand(chain: any, ends: any) {
  const text = emitTsExpr(chain);
  const segments = Array.isArray(chain.segments) ? chain.segments : [];
  return segments.some((s: any) => s?.optional === true) || !ends.includes(segments.at(-1)?.segment) ? `(${text})` : text;
}

export const emitModuleTokenTraced = traced((_spelling: any, node: any, imported: any) => emitModuleSpelling(node, imported));
export const emitTsExpr = traced(emitTsExprRaw);
export const emitTsSpreadTraced = traced(emitTsArgumentRaw);
export { emitTsBinaryOp, emitTsLambda, emitTsArgumentRaw, emitTsElements, nativeOperatorText, emitTsExprRaw, emitNativeObject, emitTsChain, chainOperand };
