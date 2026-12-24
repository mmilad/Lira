import { checkedModuleSpelling, checkModuleSpellings } from "./bidirectional/module-spelling.mjs";
import { validNativeTypeLiteral } from "./bidirectional/native-type-literals.mjs";
import { checkBindings } from "./lira_semantics.mjs";
/**
 * Deterministic IR → source emitters for the test pipeline.
 */

function mod(node, name) {
  return Boolean(node.modifiers && node.modifiers[name]);
}

// Lira `./a/b` → `.a.b`, `../a` → `..a`, `pkg/sub` → `pkg.sub`. Refuse any
// specifier that has no valid Python module spelling instead of emitting it raw.
const PY_KEYWORDS = new Set(("False None True and as assert async await break class continue def del elif else " +
  "except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield").split(" "));
function emitPyImportModule(source) {
  let rest = source, dots = "";
  if (rest.startsWith("./")) { dots = "."; rest = rest.slice(2); }
  else while (rest.startsWith("../")) { dots = dots ? dots + "." : ".."; rest = rest.slice(3); }
  const segments = rest.split("/");
  if (!segments.every(s => /^[A-Za-z_]\w*$/.test(s) && !PY_KEYWORDS.has(s))) {
    throw Error(`Python has no module name for import specifier ${JSON.stringify(source)}`);
  }
  return dots + segments.join(".");
}

/** Lira `./foo` → TS sibling specifier (compiled with local TypeScript) */
function emitTsImportSpecifier(source) {
  return source;
}

// Native spelling is validated against the cooked source without invoking
// a compiler; checked public emission also compares every reimported field.
function emitModuleSpelling(node, imported) {
  if (node.sourceSpelling === undefined) return JSON.stringify(emitTsImportSpecifier(node.source));
  return checkedModuleSpelling(node, imported);
}
const emitModuleSpellingTraced = (node, imported) => node.sourceSpelling ? emitModuleTokenTraced(node.sourceSpelling, node, imported) : emitModuleSpelling(node, imported);
function isPrintCallee(callee) {
  return callee?.kind === "ref" && !callee.ordinary && callee.name === "print";
}

function isAppendCallee(callee) {
  return callee?.kind === "ref" && !callee.ordinary && callee.name === "append";
}

// Opaque TypeScript keeps its exact text (D059). Parenthesize it where an
// operator could bind into it; the reader removes the parentheses again.
const wrapOpaque = t => t?.kind === "opaque" ? `(${t.text})` : emitTsType(t);
// `T | null[]` would mean a union with an array of null (LIRA-64); the same
// holds for any union, and `readonly T[][]` differs from `(readonly T[])[]`.
// LIRA-107: below a TypeScript-only kind the reader keeps parentheses as
// explicit ts.paren groups, so such parts are printed as they are.
const grouped = t => ["ts.union","nullable","ts.function"].includes(t?.kind);
// LIRA-112: `(keyof T)[]` differs from `keyof T[]`; above TypeScript-only
// kinds the reader drops parentheses, so the writer restores them.
const arrayElement = t => grouped(t) || ["ts.readonly", "ts.keyof", "ts.intersection", "ts.readonly_tuple"].includes(t?.kind) ? `(${emitTsType(t)})` : wrapOpaque(t);

function emitTsTupleElement(e) {
  if (!e || !e.type || Object.keys(e).some(k=>!["type","label","optional","rest"].includes(k)) || (e.optional !== undefined && e.optional !== true) || (e.rest !== undefined && e.rest !== true)) throw Error("Invalid tuple element");
  if (e.label !== undefined) {
    if (typeof e.label !== "string" || !CHAIN_NAME.test(e.label)) throw Error("Invalid tuple label");
    return `${e.rest ? "..." : ""}${e.label}${e.optional ? "?" : ""}: ${emitTsType(e.type)}`;
  }
  if (e.optional && e.rest) throw Error("Invalid unnamed tuple modifiers");
  return `${e.rest ? "..." : ""}${emitTsType(e.type)}${e.optional ? "?" : ""}`;
}
function emitNativeTypeParameters(ps) {
  if (ps === undefined) return "";
  if (!Array.isArray(ps) || !ps.length) throw Error("Native type parameters need an ordered nonempty list");
  return `<${ps.map(p=>{
    if (!p || typeof p.name!=="string" || !CHAIN_NAME.test(p.name) || Object.keys(p).some(k=>!["name","constraint","default"].includes(k))) throw Error("Invalid native type parameter");
    return p.name+(p.constraint===undefined?"":` extends ${emitTsType(p.constraint)}`)+(p.default===undefined?"":` = ${emitTsType(p.default)}`);
  }).join(", ")}>`;
}
function emitNativeFunctionParameter(p) {
  if(!p || typeof p.name!=="string" || !CHAIN_NAME.test(p.name) || !p.type || Object.keys(p).some(k=>!["name","type","rest","optional"].includes(k)) || (p.rest!==undefined&&p.rest!==true) || (p.optional!==undefined&&p.optional!==true) || (p.rest&&p.optional) || (p.name==="this"&&(p.rest||p.optional))) throw Error("Invalid native function type parameter");
  return `${p.rest?"...":""}${p.name}${p.optional?"?":""}: ${emitTsType(p.type)}`;
}
export function emitNativeTypeMember(m) {
  if (!m || typeof m!=="object") throw Error("Invalid native type member");
  if (m.kind==="opaque" && m.language==="ts") return m.text;
  const keys=(...allowed)=>Object.keys(m).every(k=>["kind",...allowed].includes(k));
  const bool=k=>m[k]===undefined || m[k]===true;
  const name=typeof m.name==="string" && CHAIN_NAME.test(m.name);
  if (m.kind==="ts.property_signature") {
    if(!keys("name","type","readonly","optional") || !name || !m.type || !bool("readonly") || !bool("optional")) throw Error("Invalid native property signature");
    return `${m.readonly?"readonly ":""}${m.name}${m.optional?"?":""}: ${emitTsType(m.type)};`;
  }
  if (m.kind==="ts.index_signature") {
    if(!keys("parameter","type","readonly") || !m.type || !bool("readonly") || !m.parameter || m.parameter.name==="this" || m.parameter.optional || m.parameter.rest) throw Error("Invalid native index signature");
    return `${m.readonly?"readonly ":""}[${emitNativeFunctionParameter(m.parameter)}]: ${emitTsType(m.type)};`;
  }
  if (["ts.method_signature","ts.call_signature","ts.construct_signature"].includes(m.kind)) {
    const method=m.kind==="ts.method_signature";
    if(!keys("typeParameters","params","returns",...(method?["name","optional"]:[])) || (method&&(!name||!bool("optional"))) || !Array.isArray(m.params) || !m.returns) throw Error("Invalid native callable signature");
    const head=method?m.name+(m.optional?"?":""):m.kind==="ts.construct_signature"?"new ":"";
    return `${head}${emitNativeTypeParameters(m.typeParameters)}(${m.params.map(emitNativeFunctionParameter).join(", ")}): ${emitTsType(m.returns)};`;
  }
  throw Error("Unsupported native type member");
}
function emitNativeTypeMembers(members) {
  if(!Array.isArray(members)) throw Error("Native structural type needs ordered members");
  return members.length?`{\n${members.map(m=>"  "+emitNativeTypeMember(m)).join("\n")}\n}`:"{}";
}
export function emitNativeHeritageEntry(h) {
  if(h?.kind==="opaque" && h.language==="ts") return h.text;
  if(!h||typeof h.name!=="string"||!CHAIN_NAME.test(h.name)||Object.keys(h).some(k=>!["name","args"].includes(k))||(h.args!==undefined&&(!Array.isArray(h.args)||!h.args.length))) throw Error("Invalid native interface heritage");
  return h.name+(h.args?`<${h.args.map(emitTsType).join(", ")}>`:"");
}
function emitNativeInterfaceHeritage(heritage) {
  if(heritage===undefined) return "";
  if(!Array.isArray(heritage)||!heritage.length) throw Error("Native interface heritage needs ordered entries");
  return " extends "+heritage.map(emitNativeHeritageEntry).join(", ");
}
export function emitTsType(t) {
  if (!t) return "void";
  if (typeof t === "object" && t) {
    if (t.kind === "opaque") return t.text;
    if (t.kind === "nullable") return `${grouped(t.inner) ? `(${emitTsType(t.inner)})` : wrapOpaque(t.inner)} | null`;
    if (t.kind === "list") return `${arrayElement(t.element)}[]`;
    // LIRA-107: TypeScript-only structural annotations.
    if (t.kind === "ts.any") return "any";
    if (t.kind === "ts.unknown") return "unknown";
    if (t.kind === "ts.undefined") return "undefined";
    if (["ts.object","ts.never","ts.symbol","ts.bigint"].includes(t.kind)) return t.kind.slice(3);
    if (t.kind === "ts.literal") {
      if (!validNativeTypeLiteral(t.form,t.text)) throw Error("Invalid native literal type");
      return t.text;
    }
    if (t.kind === "ts.intersection") {
      if (!Array.isArray(t.types) || t.types.length < 2) throw Error("Intersection needs two or more operand types");
      return t.types.map(emitTsType).join(" & ");
    }
    if (t.kind === "ts.tuple") {
      if (!Array.isArray(t.elements)) throw Error("Tuple needs ordered elements");
      return `[${t.elements.map(emitTsTupleElement).join(", ")}]`;
    }
    if (t.kind === "ts.readonly_tuple") {
      if (t.type?.kind !== "ts.tuple") throw Error("Readonly tuple requires a tuple operand");
      return `readonly ${emitTsType(t.type)}`;
    }
    if (t.kind === "ts.type_literal") {
      if(Object.keys(t).some(k=>!["kind","members"].includes(k))) throw Error("Invalid native type literal");
      return emitNativeTypeMembers(t.members);
    }
    if (t.kind === "ts.function") {
      if (!Array.isArray(t.params) || !t.returns) throw Error("Native function type needs parameters and return type");
      return `${emitNativeTypeParameters(t.typeParameters)}(${t.params.map(emitNativeFunctionParameter).join(", ")}) => ${emitTsType(t.returns)}`;
    }
    if (t.kind === "ts.generic") return `${t.name}<${t.args.map(emitTsType).join(", ")}>`;
    if (t.kind === "ts.union") return t.types.map(emitTsType).join(" | ");
    if (t.kind === "ts.readonly") return `readonly ${emitTsType(t.element)}[]`;
    if (t.kind === "ts.paren") return `(${emitTsType(t.type)})`;
    // LIRA-112 (D110): operands are exact parts, so they print as written.
    if (t.kind === "ts.keyof") return `keyof ${emitTsType(t.type)}`;
    if (t.kind === "ts.indexed") return `${emitTsType(t.object)}[${emitTsType(t.index)}]`;
    // LIRA-114 (D112): a result type predicate; its operand is an exact part.
    if (t.kind === "ts.predicate") {
      // A malformed predicate is refused, never printed as another type.
      if ((t.receiver === true) === (typeof t.parameter === "string") || (t.asserts !== true && t.type === undefined) ||
          (t.asserts !== undefined && t.asserts !== true) || (t.receiver !== undefined && t.receiver !== true))
        throw Error("A type predicate names one parameter or the receiver, and has a type unless it asserts");
      const subject = (t.asserts ? "asserts " : "") + (t.receiver ? "this" : t.parameter);
      return t.type === undefined ? subject : `${subject} is ${emitTsType(t.type)}`;
    }
    if (t.kind === "map") {
      return `Record<${emitTsType(t.key)}, ${emitTsType(t.value)}>`;
    }
    if (t.kind === "named") return t.name;
    if (t.kind === "function") return `((${t.params.map((p, k) => `p${k}: ${emitTsType(p)}`).join(", ")}) => ${emitTsType(t.returns)})`;
    if (t.kind === "record") return `{ ${t.fields.map(f => `${f.name}: ${emitTsType(f.type)}`).join("; ")} }`;
  }
  if (t === "string" || t === "number" || t === "boolean") return t;
  if (t === "null") return "null";
  return t;
}

function emitPyType(t) {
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

// Lira equality never coerces (D054). TypeScript loose equality would.
function emitTsBinaryOp(op) {
  if (op === "==") return "===";
  if (op === "!=") return "!==";
  if (op === "and") return "&&";
  if (op === "or") return "||";
  return op;
}

function emitTsLambda(expr) {
  // LIRA-108 (D106): plain type parameters `<T>(...) =>` (TypeScript only).
  const signature = `${emitTsTypeParams(expr)}(${emitTsParams(expr.params)})${emitTsCallableReturn(expr)} => `;
  // LIRA-84: an object literal body needs parentheses, or it reads as a block.
  const body = expr.expression ? (["record", "ts.object"].includes(expr.expression.kind) ? `(${emitTsExpr(expr.expression)})` : emitTsExpr(expr.expression)) : `{\n${emitTsBody(expr.body, 1)}}`;
  return signature + body;
}

// LIRA-131: lexical spread text is optional only when the normal expression
// printer differs. Checked emission re-imports it and compares every field,
// so edited or inconsistent source spelling cannot override the operand.
export function nativeSpreadSpelling(operand) { return `...${emitTsExpr(operand)}`; }
function emitTsArgumentRaw(arg) {
  if (arg?.kind !== "ts.spread") return emitTsExpr(arg);
  if (!arg.expr || typeof arg.expr !== "object" || Object.keys(arg).some(k => !["kind", "expr", "text"].includes(k))) throw Error("Invalid native spread");
  if (arg.text === undefined) return nativeSpreadSpelling(arg.expr);
  if (typeof arg.text !== "string" || !arg.text.startsWith("...") || arg.text.length <= 3) throw Error("Invalid native spread spelling");
  return arg.text;
}
const emitTsArgument = arg => arg?.kind === "ts.spread" ? emitTsSpreadTraced(arg) : emitTsExpr(arg);
function emitTsElements(elements) {
  if (!elements.some(e => e?.kind === "ts.spread")) return elements.map(emitTsExpr).join(", ");
  const slots = elements.map(e => {
    if (e?.kind !== "ts.array_hole") return emitTsArgument(e);
    if (Object.keys(e).length !== 1) throw Error("Invalid native array hole");
    return "";
  });
  return slots.join(", ") + (elements.at(-1)?.kind === "ts.array_hole" ? "," : "");
}

// Exact native syntax is a checked spelling, not an independently editable
// code payload. The TypeScript-profile reader reparses the entire output and
// compares every IR field including each structured operand.
function nativeOperatorText(e) {
  const shape = {
    "ts.binary_operator": ["kind","operator","left","right","text"],
    "ts.assignment_expression": ["kind","operator","target","right","text"],
    "ts.update_expression": ["kind","operator","prefix","target","text"],
    "ts.delete": ["kind","expr","text"], "ts.bitwise_not": ["kind","expr","text"],
  }[e.kind];
  if (!shape || Object.keys(e).length !== shape.length || !shape.every(k=>Object.hasOwn(e,k)) || typeof e.text !== "string" || !e.text.trim()) throw Error("Invalid native operator shape");
  return e.text;
}
function emitTsExprRaw(expr) {
  if (!expr) return "undefined";
  switch (expr.kind) {
    case "opaque":
      // Spread and holes are list syntax, not expressions: never wrap them.
      return ["SpreadElement", "OmittedExpression"].includes(expr.syntax) ? expr.text : `(${expr.text})`;
    case "lambda":
      return `(${emitTsLambda(expr)})`;
    case "literal":
      if (expr.type === "string") return JSON.stringify(expr.value);
      if (expr.type === "null") return "null";
      return String(expr.value);
    case "ref":
      return expr.name;
    case "member":
      return expr.parts.join(".");
    case "unary":
      if (expr.op === "not") return `!(${emitTsExpr(expr.expr)})`;
      return `${expr.op}(${emitTsExpr(expr.expr)})`;
    case "binary":
      return `(${emitTsExpr(expr.left)} ${emitTsBinaryOp(expr.op)} ${emitTsExpr(expr.right)})`;
    case "conditional":
      return `(${emitTsExpr(expr.condition)} ? ${emitTsExpr(expr.then)} : ${emitTsExpr(expr.else)})`;
    // LIRA-31 (D082): await on one direct call.
    case "await":
      return `(await ${emitTsExpr(expr.expr)})`;
    // LIRA-29 (D087): a method on a computed receiver.
    case "invoke":
      return `${chainReceiver(expr.receiver, emitTsExpr)}.${expr.name}(${(expr.args || []).map(emitTsArgument).join(", ")})`;
    case "record":
      return `{ ${expr.fields.map(f => f.shorthand ? f.name : `${f.name}: ${emitTsExpr(f.value)}`).join(", ")} }`;
    case "template":
      // LIRA-83: text parts are escaped for a template literal; a raw CR would read back as LF.
      return "`" + expr.parts.map(part => part.kind === "literal" && part.type === "string"
        ? part.value.replace(/[\\`]|\$\{|\r/g, m => m === "\r" ? "\\r" : "\\" + m)
        : "${" + emitTsExpr(part) + "}").join("") + "`";
    case "call": {
      if (isPrintCallee(expr.callee)) {
        if (expr.args?.length !== 1 || expr.args.some(a => a.kind === "ts.spread")) throw Error("print requires one ordinary argument");
        const args = (expr.args || []).map(emitTsArgument).join(", ");
        return `console.log(${args})`;
      }
      if (isAppendCallee(expr.callee)) {
        if (expr.args?.length !== 2 || expr.args.some(a => a.kind === "ts.spread")) throw Error("append requires two ordinary arguments");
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
      return expr.kind === "ts.angle" ? `(<${annotation}>${operand})` : `(${operand} ${expr.kind === "ts.as" ? "as" : "satisfies"} ${annotation})`;
    }
    case "ts.non_null": return `${emitTsExpr(expr.expr)}!`;
    case "ts.new": {
      if (!["ref", "member"].includes(expr.target?.kind) || typeof expr.parens !== "boolean" || !Array.isArray(expr.args) || (!expr.parens && expr.args.length)) throw Error("Invalid native construction");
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
      return `(${emitTsExpr(expr.left)} ${op} ${emitTsExpr(expr.right)})`;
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
const CHAIN_NAME = /^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u;
const CHAIN_KEYS = { property: ["segment", "name", "optional"], element: ["segment", "index", "optional"], call: ["segment", "args", "optional"], "non-null": ["segment", "optional"] };
function emitNativeObject(expr) {
  if (!Array.isArray(expr.properties) || !expr.properties.length) throw Error("Native object requires properties");
  const keys = (value, wanted) => value && typeof value === "object" && Object.keys(value).length === wanted.length && wanted.every(k=>Object.hasOwn(value,k));
  return `{ ${expr.properties.map(p => {
    if (!p?.value) throw Error("Native object property requires value");
    if (p.property === "spread" && keys(p,["property","value"])) return `...${emitTsExpr(p.value)}`;
    if (p.property === "shorthand" && keys(p,["property","value"]) && p.value.kind === "ref" && CHAIN_NAME.test(p.value.name) && !p.value.ordinary) return p.value.name;
    if (p.property === "computed" && p.key && typeof p.key === "object" && keys(p,["property","key","value"])) return `[${emitTsExpr(p.key)}]: ${emitTsExpr(p.value)}`;
    if (p.property !== "named" || !keys(p,["property","key","value"])) throw Error("Invalid native object property");
    const k = p.key;
    const name = k?.form === "name" && keys(k,["form","text"]) && typeof k.text === "string" && CHAIN_NAME.test(k.text) ? k.text
      : k?.form === "string" && keys(k,["form","text"]) && typeof k.text === "string" ? JSON.stringify(k.text)
      : k?.form === "number" && keys(k,["form","value"]) && typeof k.value === "number" && Number.isFinite(k.value) && k.value >= 0 ? String(k.value) : null;
    if (name === null) throw Error("Invalid native object static key");
    return `${name}: ${emitTsExpr(p.value)}`;
  }).join(", ")} }`;
}
function emitNativeTypeArgs(args) {
  if (args === undefined) return "";
  if (!Array.isArray(args) || !args.length || args.some(a => !a?.type || Object.keys(a).length !== 1)) throw Error("Invalid generic type arguments");
  return `<${args.map(a => emitTsType(a.type)).join(", ")}>`;
}
function emitTsChain(chain) {
  const { base, segments } = chain;
  if (!Array.isArray(segments) || !segments.length) throw Error("A chain needs at least one segment");
  let out;
  if (base?.kind === "ts.chain") out = `(${emitTsExpr(base)})`;
  else if (["ts.as", "ts.satisfies", "ts.angle"].includes(base?.kind)) out = emitTsExpr(base);
  else if (base?.kind === "ref" && typeof base.name === "string" && CHAIN_NAME.test(base.name) && !base.ordinary) out = emitTsExpr(base);
  else throw Error("A chain starts at a name, this or a parenthesized chain");
  for (const s of segments) {
    const keys = s?.segment === "call" && Object.hasOwn(s, "typeArgs") ? [...CHAIN_KEYS.call, "typeArgs"] : CHAIN_KEYS[s?.segment];
    if (!keys || Object.keys(s).length !== keys.length || !keys.every(k => Object.hasOwn(s, k)) || typeof s.optional !== "boolean")
      throw Error("A chain segment is a property, element or call with an explicit optional flag");
    const q = s.optional ? "?." : "";
    if (s.segment === "non-null") {
      if (s.optional) throw Error("Non-null assertion is not optional");
      out += "!";
    } else if (s.segment === "property") {
      if (typeof s.name !== "string" || !CHAIN_NAME.test(s.name)) throw Error("A property segment needs a plain name");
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
function chainOperand(chain, ends) {
  const text = emitTsExpr(chain);
  const segments = Array.isArray(chain.segments) ? chain.segments : [];
  return segments.some(s => s?.optional === true) || !ends.includes(segments.at(-1)?.segment) ? `(${text})` : text;
}

// LIRA-81 (D084): TypeScript returns undefined for a list or string position
// outside [0, length) and writes a property for a list. Lira-authored output
// checks positions like Python does. The TypeScript reader recognizes these
// exact declarations and turns the calls back into index nodes.
export const TS_HELPERS = {
  _lira_at: `function _lira_at<T>(xs: readonly T[], i: number): T {
  if (!Number.isInteger(i) || i < 0 || i >= xs.length) throw new RangeError("list index " + i + " is out of range");
  return xs[i];
}`,
  _lira_char: `function _lira_char(s: string, i: number): string {
  if (!Number.isInteger(i) || i < 0 || i >= s.length) throw new RangeError("string index " + i + " is out of range");
  return s[i];
}`,
  _lira_put: `function _lira_put<T>(xs: T[], i: number, v: T): void {
  if (!Number.isInteger(i) || i < 0 || i >= xs.length) throw new RangeError("list index " + i + " is out of range");
  xs[i] = v;
}`,
};
let tsContext = null;
function tsHelper(name) {
  tsContext.helpers.add(name);
  return name;
}

// D058: Python helpers that give numbers and printed values TypeScript's meaning.
// LIRA-83: helpers reach Python builtins only through _lira_builtins, bound
// before any user declaration. A user function named all, abs, len, ... is
// valid Lira and must not change a helper. Lira reserves every `_lira_` name.
// Annotations stay bare: `from __future__ import annotations` never evaluates them.
// `import builtins` resolves through sys.modules, so no global or local file
// named builtins can replace the module itself.
const PY_BUILTINS_IMPORT = "import builtins as _lira_builtins";
let pyContext = null;
const PY_HELPERS = {
  div: `def _lira_div(a: float, b: float) -> float:
    # IEEE division as in TypeScript: a zero divisor gives Infinity or NaN
    # with the sign of both operands, including a negative zero.
    a, b = _lira_builtins.float(a), _lira_builtins.float(b)
    if b == 0:
        import math
        if a == 0 or a != a:
            return math.nan
        return math.copysign(math.inf, a) * math.copysign(1.0, b)
    return a / b`,
  index: `def _lira_index(i: float) -> int:
    # Lira numbers are floats; a list or string position must be a
    # non-negative integer. Python would count a negative one from the end.
    if not _lira_builtins.float(i).is_integer() or i < 0:
        raise _lira_builtins.IndexError("index " + _lira_builtins.repr(i) + " is not a non-negative integer")
    return _lira_builtins.int(i)`,
  utf16: `def _lira_utf16(v: object) -> object:
    # Order strings by UTF-16 code units as TypeScript does. Big-endian
    # UTF-16 bytes compare in the same order as the code units.
    if _lira_builtins.isinstance(v, _lira_builtins.str):
        return v.encode("utf-16-be", "surrogatepass")
    return v`,
  // LIRA-86: list callbacks see the elements present when the call starts,
  // like TypeScript; a list that shrinks meanwhile raises instead of
  // silently differing (TypeScript would skip the missing positions).
  list: `def _lira_items(xs: list) -> object:
    n = _lira_builtins.len(xs)
    for i in _lira_builtins.range(n):
        if i >= _lira_builtins.len(xs):
            raise _lira_builtins.RuntimeError("list shrank during a callback")
        yield xs[i]`,
  map: `def _lira_map(xs: list, f: object) -> list:
    return [f(x) for x in _lira_items(xs)]`,
  filter: `def _lira_filter(xs: list, f: object) -> list:
    return [x for x in _lira_items(xs) if f(x)]`,
  some: `def _lira_some(xs: list, f: object) -> bool:
    return _lira_builtins.any(f(x) for x in _lira_items(xs))`,
  every: `def _lira_every(xs: list, f: object) -> bool:
    return _lira_builtins.all(f(x) for x in _lira_items(xs))`,
  reduce: `def _lira_reduce(xs: list, f: object, start: object) -> object:
    acc = start
    for x in _lira_items(xs):
        acc = f(acc, x)
    return acc`,
  // LIRA-86 part 2 (D081): standard members with TypeScript's results.
  // Strings are measured, cut and searched in UTF-16 code units.
  u16: `def _lira_u16(s: str) -> bytes:
    return s.encode("utf-16-le", "surrogatepass")


def _lira_from_u16(b: bytes) -> str:
    return b.decode("utf-16-le", "surrogatepass")


def _lira_find16(a: bytes, b: bytes, start: int) -> int:
    # Only matches that start on a code unit boundary count.
    i = a.find(b, start)
    while i != -1 and i % 2:
        i = a.find(b, i + 1)
    return i`,
  len: `def _lira_len(xs: list) -> float:
    return _lira_builtins.float(_lira_builtins.len(xs))`,
  str_len: `def _lira_str_len(s: str) -> float:
    return _lira_builtins.float(_lira_builtins.len(_lira_u16(s)) // 2)`,
  // TypeScript's WhiteSpace and LineTerminator characters; Python's own
  // whitespace set differs (U+001C..U+001F, U+0085, U+FEFF).
  trim: String.raw`def _lira_trim(s: str) -> str:
    return s.strip("\t\n\v\f\r \xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff")`,
  lower: `def _lira_lower(s: str) -> str:
    return s.lower()`,
  upper: `def _lira_upper(s: str) -> str:
    return s.upper()`,
  str_includes: `def _lira_str_includes(s: str, part: str) -> bool:
    return _lira_find16(_lira_u16(s), _lira_u16(part), 0) != -1`,
  starts_with: `def _lira_starts_with(s: str, part: str) -> bool:
    return _lira_u16(s).startswith(_lira_u16(part))`,
  ends_with: `def _lira_ends_with(s: str, part: str) -> bool:
    return _lira_u16(s).endswith(_lira_u16(part))`,
  split: `def _lira_split(s: str, sep: str) -> list:
    a, b = _lira_u16(s), _lira_u16(sep)
    if not b:
        return [_lira_from_u16(a[i:i + 2]) for i in _lira_builtins.range(0, _lira_builtins.len(a), 2)]
    out, start = [], 0
    i = _lira_find16(a, b, 0)
    while i != -1:
        out.append(_lira_from_u16(a[start:i]))
        start = i + _lira_builtins.len(b)
        i = _lira_find16(a, b, start)
    out.append(_lira_from_u16(a[start:]))
    return out`,
  span: `def _lira_span(n: int, start: float, end: object) -> object:
    # slice(start, end) positions as in TypeScript: truncated, negative
    # values count from the end, then clamped to the length.
    def pos(v: float) -> int:
        if v != v:
            return 0
        if v in (_lira_builtins.float("inf"), _lira_builtins.float("-inf")):
            return n if v > 0 else 0
        v = _lira_builtins.int(v)
        return _lira_builtins.max(n + v, 0) if v < 0 else _lira_builtins.min(v, n)
    a = pos(start)
    b = n if end is None else pos(end)
    return a, _lira_builtins.max(a, b)`,
  str_slice: `def _lira_str_slice(s: str, start: float, end: object = None) -> str:
    a = _lira_u16(s)
    i, j = _lira_span(_lira_builtins.len(a) // 2, start, end)
    return _lira_from_u16(a[2 * i:2 * j])`,
  list_slice: `def _lira_list_slice(xs: list, start: float, end: object = None) -> list:
    i, j = _lira_span(_lira_builtins.len(xs), start, end)
    return xs[i:j]`,
  join: `def _lira_join(xs: list, sep: str) -> str:
    return sep.join(xs)`,
  list_includes: `def _lira_list_includes(xs: list, v: object) -> bool:
    # SameValueZero: NaN is found, and 0 equals -0.
    for x in xs:
        if x == v or (x != x and v != v):
            return True
    return False`,
  to_fixed: `def _lira_to_fixed(x: float, digits: float) -> str:
    # Number.prototype.toFixed: the exact binary value, halves away from zero.
    import decimal
    import math
    if digits != digits:
        digits = 0.0
    if digits in (_lira_builtins.float("inf"), _lira_builtins.float("-inf")) or not 0 <= math.trunc(digits) <= 100:
        raise _lira_builtins.ValueError("toFixed() digits argument must be between 0 and 100")
    f = math.trunc(digits)
    if x != x or _lira_builtins.abs(x) >= 1e21:
        return _lira_str(x)
    if x == 0:
        x = 0.0
    q = decimal.Decimal(x).quantize(decimal.Decimal(1).scaleb(-f), rounding=decimal.ROUND_HALF_UP, context=decimal.Context(prec=250))
    return _lira_builtins.format(q, "f")`,
  min: `def _lira_min(*xs: float) -> float:
    import math
    r = _lira_builtins.float("inf")
    for x in xs:
        if x != x:
            return x
        if x < r or (x == 0 and r == 0 and math.copysign(1.0, x) < 0):
            r = x
    return r`,
  max: `def _lira_max(*xs: float) -> float:
    import math
    r = _lira_builtins.float("-inf")
    for x in xs:
        if x != x:
            return x
        if x > r or (x == 0 and r == 0 and math.copysign(1.0, r) < 0):
            r = x
    return r`,
  // Math.floor and friends keep NaN, infinities and the sign of a zero result.
  whole: `def _lira_whole(x: float, r: object) -> float:
    import math
    if x != x or x in (_lira_builtins.float("inf"), _lira_builtins.float("-inf")):
        return x
    r = _lira_builtins.float(r)
    return math.copysign(0.0, x) if r == 0 else r`,
  floor: `def _lira_floor(x: float) -> float:
    import math
    return _lira_whole(x, math.floor(x) if math.isfinite(x) else 0)`,
  ceil: `def _lira_ceil(x: float) -> float:
    import math
    return _lira_whole(x, math.ceil(x) if math.isfinite(x) else 0)`,
  trunc: `def _lira_trunc(x: float) -> float:
    import math
    return _lira_whole(x, math.trunc(x) if math.isfinite(x) else 0)`,
  round: `def _lira_round(x: float) -> float:
    # Halves round up (toward +Infinity), as Math.round does.
    import math
    if not math.isfinite(x):
        return x
    r = math.floor(x)
    if x - r >= 0.5:
        r += 1
    return _lira_whole(x, r)`,
  abs: `def _lira_abs(x: float) -> float:
    return _lira_builtins.abs(x)`,
  is_integer: `def _lira_is_integer(x: float) -> bool:
    import math
    return math.isfinite(x) and _lira_builtins.float(x).is_integer()`,
  is_finite: `def _lira_is_finite(x: float) -> bool:
    import math
    return math.isfinite(x)`,
  // LIRA-90: TypeScript evaluates an assignment's target, then its key, then
  // the value; Python evaluates the value first. A call's arguments run in
  // order, so writes whose value may have effects go through these helpers.
  char: `def _lira_char(s: str, i: float) -> str:
    a, k = _lira_u16(s), _lira_index(i)
    if 2 * k >= _lira_builtins.len(a):
        raise _lira_builtins.IndexError("string index out of range")
    return _lira_from_u16(a[2 * k:2 * k + 2])`,
  put_at: `def _lira_put_at(xs: list, i: float, v: object) -> None:
    xs[_lira_index(i)] = v`,
  put: `def _lira_put(target: object, key: object, v: object) -> None:
    target[key] = v`,
  put_attr: `def _lira_put_attr(target: object, name: str, v: object) -> None:
    _lira_builtins.setattr(target, name, v)`,
  str: `def _lira_str(v: object) -> str:
    # Format like TypeScript's String(v) for booleans and numbers.
    if v is True or v is False:
        return "true" if v else "false"
    if _lira_builtins.isinstance(v, _lira_builtins.int):
        return _lira_builtins.str(v)
    if _lira_builtins.isinstance(v, _lira_builtins.float):
        if v != v:
            return "NaN"
        if v in (_lira_builtins.float("inf"), _lira_builtins.float("-inf")):
            return "Infinity" if v > 0 else "-Infinity"
        if v == 0:
            return "0"
        sign = "-" if v < 0 else ""
        mantissa, _, exp = _lira_builtins.repr(_lira_builtins.abs(v)).partition("e")
        whole, _, frac = mantissa.partition(".")
        digits = (whole + frac.rstrip("0")).lstrip("0") or "0"
        point = _lira_builtins.len(whole) + (_lira_builtins.int(exp) if exp else 0)
        if whole == "0":
            point = (_lira_builtins.int(exp) if exp else 0) - (_lira_builtins.len(frac) - _lira_builtins.len(frac.lstrip("0")))
        k, n = _lira_builtins.len(digits), point
        if k <= n <= 21:
            return sign + digits + "0" * (n - k)
        if 0 < n <= 21:
            return sign + digits[:n] + "." + digits[n:]
        if -6 < n <= 0:
            return sign + "0." + "0" * -n + digits
        e = n - 1
        tail = ("." + digits[1:]) if k > 1 else ""
        return sign + digits[0] + tail + "e" + ("+" if e >= 0 else "-") + _lira_builtins.str(_lira_builtins.abs(e))
    return _lira_builtins.str(v)`,
};

// LIRA-86 part 2: helpers that other helpers call.
const PY_HELPER_NEEDS = {
  str_len: ["u16"], str_includes: ["u16"], starts_with: ["u16"], ends_with: ["u16"], split: ["u16"],
  char: ["u16", "index"], str_slice: ["u16", "span"], list_slice: ["span"], to_fixed: ["str"], put_at: ["index"],
  floor: ["whole"], ceil: ["whole"], trunc: ["whole"], round: ["whole"],
};
function pyHelper(name) {
  for (const need of PY_HELPER_NEEDS[name] ?? []) pyContext.helpers.add(need);
  pyContext.helpers.add(name);
  return "_lira_" + name;
}

// LIRA-29: a receiver that is not a call, name or index is parenthesized,
// so 1.5 or a * b keep their meaning before ".method(...)".
function chainReceiver(receiver, emit) {
  // LIRA-118: a native chain receiver (TypeScript only) is bare only when
  // the reader reads the method call back as an invoke on it.
  if (receiver.kind === "ts.chain" && emit === emitTsExpr) return chainOperand(receiver, ["element", "call"]);
  const text = emit(receiver);
  // Binary and conditional expressions are always printed in parentheses.
  return ["call", "invoke", "ref", "member", "index", "binary", "conditional"].includes(receiver.kind) ? text : `(${text})`;
}

// LIRA-90: whether evaluating an expression can run code (a call, a
// construction or an await). Lambda bodies run later, not here.
function hasEffects(e) {
  if (!e || typeof e !== "object") return false;
  if (Array.isArray(e)) return e.some(hasEffects);
  if (e.kind === "lambda") return false;
  if (e.kind === "call" || e.kind === "invoke" || e.kind === "construct" || e.kind === "await") return true;
  return Object.values(e).some(v => v && typeof v === "object" && hasEffects(v));
}
// A write whose value may have effects, to a target Python would evaluate
// after the value: an index, or a member of something other than a plain
// name (a.b.c, whose a.b the value could replace). Returns null otherwise.
function pyOrderedWrite(stmt) {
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
function pyMember(expr, record = pyContext?.recordParts?.get(expr)) {
  return expr.parts.map((p, k) => k === 0 ? (p === "this" ? "self" : p === "super" ? "super()" : p)
    : record?.has(k) ? `[${JSON.stringify(p)}]` : "." + p).join("");
}

// LIRA-83, D074: a number or boolean joined to text is formatted like String(v).
function pyText(expr) {
  if (!pyContext?.textTypes?.has(expr)) return emitPyExpr(expr);
  pyContext.helpers.add("str");
  return `_lira_str(${emitPyExpr(expr)})`;
}

// D066: every Lira number is a Python float, as in TypeScript. Integer
// arithmetic would lose the sign of zero (0 * -1) and precision past 2^53.
function pyFloat(value) {
  const text = String(value);
  if (/^-?\d+$/.test(text)) return text + ".0";
  return text; // 1.5, 1e+21 and 1e-7 are Python float literals too
}

function emitPyExprRaw(expr) {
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
      return `{${expr.fields.map(f => `${JSON.stringify(f.name)}: ${emitPyExpr(f.value)}`).join(", ")}}`;
    case "lambda":
      // D071: an expression lambda; captures bind late in both targets.
      if (!expr.expression) throw Error("Python output supports expression lambdas only");
      return `(lambda${expr.params.length ? " " + expr.params.map(p => p.name).join(", ") : ""}: ${emitPyExpr(expr.expression)})`;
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

// D115: a parameter property keeps its modifiers in source order: one
// accessibility modifier, then readonly, as TypeScript requires (TS1029).
const PARAMETER_PROPERTY_MODIFIERS = ["public", "protected", "private", "readonly"];
const PARAMETER_PROPERTY_ORDERS = new Set(["public", "protected", "private", "readonly",
  "public readonly", "protected readonly", "private readonly"]);
function emitTsParameterProperty(p, inConstructor) {
  // TS2369: only a constructor implementation declares parameter properties.
  if (!inConstructor) throw Error("A ts.parameter_property belongs only to a constructor implementation");
  const { modifiers } = p;
  if (!Array.isArray(modifiers) || !modifiers.every(m => PARAMETER_PROPERTY_MODIFIERS.includes(m)) ||
      !PARAMETER_PROPERTY_ORDERS.has(modifiers.join(" ")))
    throw Error("A ts.parameter_property has an ordered public, protected or private modifier and/or readonly");
  if (typeof p.name !== "string" || p.name === "this" || !/^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u.test(p.name) ||
      !Object.hasOwn(p, "type") || p.rest !== undefined || (p.optional !== undefined && p.optional !== true) ||
      (p.optional === true && p.default !== undefined))
    throw Error("A ts.parameter_property is a named, typed parameter: neither rest nor both optional and defaulted");
  return modifiers.join(" ") + " ";
}

function emitTsPattern(pattern) {
  if (pattern.kind === "ts.binding_name") return pattern.name;
  const array = pattern.kind === "ts.array_pattern";
  const items = pattern.elements.map(e => {
    if (e.kind === "ts.hole") return "";
    const key = e.computed ? "[" + emitTsDefault(e.computed) + "]" : e.key;
    return (e.rest ? "..." : "") + (key ? key + ": " : "") + emitTsPattern(e.target) +
      (e.default ? " = " + emitTsDefault(e.default) : "");
  });
  const tail = pattern.elements.at(-1)?.kind === "ts.hole" ? "," : "";
  return array ? "[" + items.join(", ") + tail + "]" : "{" + items.join(", ") + "}";
}

function emitTsParams(params, inConstructor = false) {
  return (params || [])
    .map((p) => {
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
function emitTsDefaultRaw(expr) {
  if (expr.kind === "opaque" && !["SpreadElement", "OmittedExpression"].includes(expr.syntax)) return expr.text;
  if (expr.kind === "lambda") return emitTsLambda(expr);
  return emitTsExprRaw(expr);
}
function emitTsDefault(expr) {
  return emitTsDefaultTraced(expr);
}

// LIRA-111 (D108): a for clause value is printed without the outer
// parentheses the writer adds elsewhere (the reader keeps a loop whose clause
// had its own parentheses opaque); opaque text keeps its parentheses.
function emitTsClauseValueRaw(expr) {
  if (expr.kind === "binary") return `${emitTsExpr(expr.left)} ${emitTsBinaryOp(expr.op)} ${emitTsExpr(expr.right)}`;
  if (expr.kind === "conditional") return `${emitTsExpr(expr.condition)} ? ${emitTsExpr(expr.then)} : ${emitTsExpr(expr.else)}`;
  // LIRA-119: instanceof at the root of a clause, like binary, without its parentheses.
  if (["ts.instanceof","ts.in","ts.nullish"].includes(expr.kind)) return `${emitTsExpr(expr.left)} ${expr.kind === "ts.instanceof" ? "instanceof" : expr.kind === "ts.in" ? "in" : "??"} ${emitTsExpr(expr.right)}`;
  if (expr.kind === "lambda") return emitTsLambda(expr);
  return emitTsExprRaw(expr);
}
function emitTsClauseValue(expr) {
  return emitTsClauseValueTraced(expr);
}
// One step of a for clause, as written: i++, ++i, i += n, i = v, o.p = v, f().
function emitTsForStepRaw(step) {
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
function emitTsForStep(step) {
  return emitTsForStepTraced(step);
}

// LIRA-109 (D107): `T extends C = D`, in declaration order.
const emitTsTypeParam = (name, bound) => name +
  (bound?.constraint !== undefined ? ` extends ${emitTsType(bound.constraint)}` : "") +
  (bound?.default !== undefined ? ` = ${emitTsType(bound.default)}` : "");
const emitTsTypeParams = node => node.typeParams?.length
  ? `<${node.typeParams.map((t, i) => emitTsTypeParam(t, node.typeBounds?.[i])).join(", ")}>` : "";

function emitPyParams(params, { staticMethod = false, isCtor = false } = {}) {
  const ps = (params || []).map((p) => `${p.name}: ${emitPyType(p.type)}`);
  if (staticMethod) return ps.join(", ");
  return ["self", ...ps].join(", ");
}

function emitTsStmtRaw(stmt, indent) {
  const pad = "  ".repeat(indent);
  if (stmt.op === "opaque") return pad + stmt.text;
  if (stmt.op === "ts.variable_group" || stmt.op === "ts.nested_function") return pad + nativeDeclarationText(stmt);
  if (stmt.op === "return") {
    if (stmt.value == null) return `${pad}return;`;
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
    const thenBody = emitTsBody(stmt.then, indent + 1);
    let out = `${pad}if (${emitTsExpr(stmt.condition)}) {\n${thenBody}${pad}}`;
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
      ? `${stmt.init[0].kind === "constant" ? "const" : "let"} ${stmt.init.map(d =>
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
    if (stmt.catch) out += ` catch${stmt.catch.name ? ` (${stmt.catch.name})` : ""} {\n${emitTsBody(stmt.catch.body, indent + 1)}${pad}}`;
    if (stmt.finally) out += ` finally {\n${emitTsBody(stmt.finally, indent + 1)}${pad}}`;
    return out;
  }
  if (stmt.op === "define") {
    return emitTsNestedDefine(stmt, indent);
  }
  throw Error("Unsupported TS statement " + stmt.op);
}

function emitPyStmtRaw(stmt, indent) {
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

function emitTsBody(body, indent) {
  if (!body || !body.length) return `${"  ".repeat(indent)}\n`;
  return body.map((s) => emitTsStmt(s, indent)).join("\n") + "\n";
}

function emitPyBody(body, indent) {
  if (!body || !body.length) return `${"    ".repeat(indent)}pass\n`;
  return body.map((s) => emitPyStmt(s, indent)).join("\n") + "\n";
}

function emitTsNestedDefine(node, indent) {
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

function emitPyNestedDefine(node, indent) {
  const pad = "    ".repeat(indent);
  if (node.kind === "variable" || node.kind === "constant") {
    const init = node.init ? emitPyExpr(node.init) : "None";
    return `${pad}${node.name} = ${init}`;
  }
  throw Error("Unsupported nested Python declaration " + node.kind);
}

function emitTsVisibility(node) {
  if (mod(node, "private")) return "private ";
  if (mod(node, "protected")) return "protected ";
  if (mod(node, "public")) return "public ";
  return "";
}

function emitTsCallableReturn(node) {
  if (node.returns === null) return "";
  const ret = emitTsType(node.returns);
  if (mod(node, "async")) return `: Promise<${ret}>`;
  return `: ${ret}`;
}

function emitTsMemberRaw(member, indent, imported) {
  const pad = "  ".repeat(indent);
  if (member.op === "opaque") return pad + member.text;
  const vis = emitTsVisibility(member);
  const abs = mod(member, "abstract") ? "abstract " : "";
  const st = mod(member, "static") ? "static " : "";
  const asy = mod(member, "async") ? "async " : "";
  const ro = mod(member, "readonly") ? "readonly " : "";
  // D115: parameter properties only in a constructor implementation.
  const params = emitTsParams(member.params, member.kind === "constructor" && Array.isArray(member.body));
  const ret = emitTsCallableReturn(member);

  if (member.kind === "getter" || member.kind === "setter") {
    const keyword = member.kind === "getter" ? "get" : "set";
    const result = member.kind === "getter" ? ret : "";
    const body = emitTsBody(member.body, indent + 1);
    return `${pad}${vis}${st}${keyword} ${member.name}(${params})${result} {\n${body}${pad}}`;
  }
  if (member.kind === "constructor") {
    const body = emitTsBody(member.body, indent + 1);
    return `${pad}${vis}constructor(${params}) {\n${body}${pad}}`;
  }
  if (member.kind === "method") {
    // LIRA-108 (D106): plain method type parameters (TypeScript only).
    const generic = emitTsTypeParams(member);
    if (member.body === null) {
      return `${pad}${vis}${abs}${st}${asy}${member.name}${generic}(${params})${ret};`;
    }
    const body = emitTsBody(member.body, indent + 1);
    return `${pad}${vis}${st}${asy}${member.name}${generic}(${params})${ret} {\n${body}${pad}}`;
  }
  if (member.kind === "property") {
    // A field with neither type nor value is declared unknown in both profiles (D042).
    // TS implicit any (null) keeps its omission and diagnostic.
    const type = member.type ? `: ${emitTsType(member.type)}`
      : member.init || member.type === null ? "" : ": unknown";
    const init = member.init ? ` = ${emitTsExpr(member.init)}` : "";
    return `${pad}${vis}${st}${ro}${member.name}${type}${init};`;
  }
  throw Error("Unsupported TS member " + member.kind);
}

// Exact text is an immutable source projection: checked native JSON is
// printed and imported again, so child edits inconsistent with text refuse.
function nativeDeclarationText(node) {
  if(typeof node.text!=="string"||!node.text.trim()) throw Error("Missing native declaration spelling");
  if(node.op==="ts.variable_group") {
    if(!["let","const","var"].includes(node.mode)||!Array.isArray(node.declarations)||node.declarations.length<2) throw Error("Invalid grouped declaration");
  } else if(!Array.isArray(node.params)||!Array.isArray(node.body)||typeof node.name!=="string") throw Error("Invalid nested function");
  return node.text;
}
function emitTsDeclRaw(node, imported) {
  if(node.op==="ts.variable_group") return nativeDeclarationText(node);
  if (node.op === "opaque") return node.text;
  if (node.op === "ts.interface") {
    if(typeof node.name!=="string" || !CHAIN_NAME.test(node.name) || !node.modifiers || Object.keys(node.modifiers).some(k=>!["export","declare"].includes(k)||node.modifiers[k]!==true)) throw Error("Invalid native interface");
    const mods=(node.modifiers.export?"export ":"")+(node.modifiers.declare?"declare ":"");
    return `${mods}interface ${node.name}${emitNativeTypeParameters(node.typeParameters)}${emitNativeInterfaceHeritage(node.heritage)} ${emitNativeTypeMembers(node.members)}`;
  }
  if (node.op === "ts.type_alias") {
    if(typeof node.name!=="string" || !CHAIN_NAME.test(node.name) || !node.type || !node.modifiers || Object.keys(node.modifiers).some(k=>!["export","declare"].includes(k)||node.modifiers[k]!==true)) throw Error("Invalid native type alias");
    const mods=(node.modifiers.export?"export ":"")+(node.modifiers.declare?"declare ":"");
    return `${mods}type ${node.name}${emitNativeTypeParameters(node.typeParameters)} = ${emitTsType(node.type)};`;
  }
  // LIRA-84: a named record type.
  if (node.op === "define" && node.kind === "type") return `${node.modifiers?.export ? "export " : ""}type ${node.name} = ${emitTsType(node.type)};`;
  if (node.op === "import") {
    const from = emitModuleSpellingTraced(node, imported);
    // LIRA-102: whole-clause `import type` and per-item `type` keep their form.
    const whole = node.typeOnly === true ? "type " : "";
    if (node.style === "namespace") {
      return `import ${whole}* as ${node.alias} from ${from};`;
    }
    // LIRA-106: `import type D from`.
    if (node.style === "default") return `import ${whole}${node.items[0].alias} from ${from};`;
    const parts = node.items.map((it) =>
      (it.typeOnly === true ? "type " : "") + (it.alias ? `${it.name} as ${it.alias}` : it.name),
    );
    return `import ${whole}{ ${parts.join(", ")} } from ${from};`;
  }
  if (node.op === "export") {
    if (node.sourceSpelling !== undefined && typeof node.source !== "string") throw Error("A local export cannot carry a module specifier spelling");
    // LIRA-103: `export type`, per-item `type` and `from` keep their form.
    const whole = node.typeOnly === true ? "type " : "";
    const from = typeof node.source === "string" ? ` from ${emitModuleSpellingTraced(node, imported)}` : "";
    // LIRA-104: `export * from` and `export type * from`.
    if (node.style === "star") return `export ${whole}*${from};`;
    // LIRA-105: `export * as ns from` and `export type * as ns from`.
    if (node.style === "namespace") return `export ${whole}* as ${node.namespace.name}${from};`;
    const parts = node.items.map((it) =>
      (it.typeOnly === true ? "type " : "") + (it.alias ? `${it.name} as ${it.alias}` : it.name),
    );
    return `export ${whole}{ ${parts.join(", ")} }${from};`;
  }
  // LIRA-113 (D111): a bodyless function signature, printed as declared.
  if (node.op === "ts.signature") {
    const mods = (node.modifiers?.export ? "export " : "") + (node.modifiers?.declare ? "declare " : "");
    const ret = node.returns === null ? "" : `: ${emitTsType(node.returns)}`;
    return `${mods}function ${node.name}${emitTsTypeParams(node)}(${emitTsParams(node.params)})${ret};`;
  }
  if (node.op !== "define") throw Error("Unsupported TS operation " + node.op);

  if (node.kind === "interface") {
    const exp = mod(node, "export") ? "export " : "";
    const members = (node.members || []).map((m) => emitTsMember(m, 1, imported)).join("\n");
    return `${exp}interface ${node.name} {\n${members}${members ? "\n" : ""}}`;
  }
  if (node.kind === "class") {
    const exp = mod(node, "export") ? "export " : "";
    const abs = mod(node, "abstract") ? "abstract " : "";
    const ext = node.extends ? ` extends ${node.extends}` : "";
    const impl = node.implements?.length
      ? ` implements ${node.implements.join(", ")}`
      : "";
    const members = (node.members || []).map((m) => emitTsMember(m, 1, imported)).join("\n");
    // LIRA-115 (D113): type parameters of a class (TypeScript only).
    return `${exp}${abs}class ${node.name}${emitTsTypeParams(node)}${ext}${impl} {\n${members}${members ? "\n" : ""}}`;
  }
  if (node.kind === "function") {
    const exp = mod(node, "export") ? "export " : "";
    const asy = mod(node, "async") ? "async " : "";
    const params = emitTsParams(node.params);
    const ret = emitTsCallableReturn(node);
    const body = emitTsBody(node.body, 1);
    const generic = emitTsTypeParams(node);
    return `${exp}${asy}function ${node.name}${generic}(${params})${ret} {\n${body}}\n`;
  }
  if (node.kind === "variable") {
    const exp = mod(node, "export") ? "export " : "";
    const type = node.type ? `: ${emitTsType(node.type)}` : "";
    const init = node.init ? ` = ${emitTsExpr(node.init)}` : "";
    return `${exp}let ${node.name}${type}${init};`;
  }
  if (node.kind === "constant") {
    const exp = mod(node, "export") ? "export " : "";
    const type = node.type ? `: ${emitTsType(node.type)}` : "";
    const init = node.init ? ` = ${emitTsExpr(node.init)}` : "";
    return `${exp}const ${node.name}${type}${init};`;
  }
  throw Error("Unsupported TS declaration " + node.kind);
}

function hasExportedMain(ir) {
  return (ir.body || []).some(
    (n) =>
      n.op === "define" &&
      n.kind === "function" &&
      n.name === "main" &&
      mod(n, "export"),
  );
}

// Source-analysis registers the pinned compiler-backed verifier. The portable
// writer remains dependency-free; without a verifier these exact projections
// cannot be emitted, including by the raw writer. No caller-supplied bypass.
let verifyNativeProjection;
export function registerNativeProjectionVerifier(verify) {
  if(verifyNativeProjection || typeof verify!=="function") throw Error("Native projection verifier already registered or invalid");
  verifyNativeProjection=verify;
}
const hasNativeProjection=n=>!!n&&typeof n==="object"&&(["ts.variable_group","ts.nested_function"].includes(n.op)||Object.values(n).some(hasNativeProjection));
export function emitTypeScript(ir, options = {}) {
  const projected=hasNativeProjection(ir);
  if(projected&&(!verifyNativeProjection||!ir.module?.sourceKind)) throw Error("Native declaration projection requires compiler validation");
  checkModuleSpellings(ir,true);
  if (trace) trace.paths = indexPaths(ir);
  const lines = [];
  lines.push(`// module ${ir.module.name}`);
  // LIRA-81: positions are checked in Lira-authored output only; TypeScript
  // input keeps its own indexing when printed back.
  const positions = new WeakMap();
  if (!ir.module.sourceKind) {
    try { checkBindings(ir.body, () => {}, { positions, externals: ir.module.externals }); } catch { /* invalid IR: the caller reports it */ }
  }
  tsContext = { positions, helpers: new Set() };
  const declarations = [];
  try {
    for (const node of ir.body || []) {
      declarations.push(emitTsDecl(node, !!ir.module.sourceKind));
      declarations.push("");
    }
  } finally {
    const used = tsContext.helpers;
    tsContext = null;
    // Helpers follow the leading imports (two lines per declaration).
    const imports = (ir.body ?? []).findIndex(n => n.op !== "import");
    const head = imports === -1 ? declarations.length : 2 * imports;
    lines.push(...declarations.slice(0, head));
    for (const name of Object.keys(TS_HELPERS)) if (used.has(name)) lines.push(TS_HELPERS[name], "");
    lines.push(...declarations.slice(head));
  }
  if (!ir.module.sourceKind && options.entry && hasExportedMain(ir)) {
    lines.push("main();");
    lines.push("");
  }
  const code=lines.join("\n").replace(/\n+$/, "\n");
  if(projected&&!verifyNativeProjection(ir,code)) throw Error("Native declaration projection disagrees with source text or structure");
  return code;
}

// Moving field initializers into __init__ must not capture a parameter
// or a function-local binding that shadows a module name.
function checkInitializerScope(ctor, defaults) {
  const local = new Set(["self", ...(ctor.params || []).map(p => p.name)]);
  function collect(body) {
    for (const n of body || []) {
      if (n.op === "define" || n.op === "for" || n.op === "assign") local.add(n.name);
      if (n.op === "update" && n.target.kind === "ref") local.add(n.target.name);
      collect(n.then);
      collect(n.else);
      collect(n.body);
    }
  }
  collect(ctor.body);
  function check(expr) {
    if (!expr || typeof expr !== "object") return;
    const name = expr.kind === "ref" ? expr.name : expr.kind === "member" ? expr.parts[0]
      : expr.kind === "construct" ? expr.type : null;
    if (local.has(name)) throw Error("Python field initializer would capture local " + name);
    for (const child of Object.values(expr)) check(child);
  }
  for (const field of defaults) check(field.init);
}

function emitPyMemberRaw(member, indent, { protocol = false, defaults = [], accessorFirst = true } = {}) {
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
    const initializers = defaults.map(field => {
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

function emitPyDeclRaw(node) {
  // LIRA-84: a named record type is a dict alias; Lira checks its fields.
  if (node.op === "define" && node.kind === "type") return `${node.name} = _lira_builtins.dict[_lira_builtins.str, _lira_builtins.object]`;
  if (node.op === "import") {
    if (node.style === "namespace") {
      throw Error("Unsupported Python namespace import");
    }
    const moduleName = emitPyImportModule(node.source);
    const spell = (it) => it.alias ? `${it.name} as ${it.alias}` : it.name;
    const runtime = node.items.filter(it => pyContext.runtime.has(it.alias || it.name));
    const typeOnly = node.items.filter(it => !runtime.includes(it));
    const lines = [];
    if (runtime.length) lines.push(`from ${moduleName} import ${runtime.map(spell).join(", ")}`);
    if (typeOnly.length) {
      pyContext.typeChecking = true;
      lines.push(`if TYPE_CHECKING:\n    from ${moduleName} import ${typeOnly.map(spell).join(", ")}`);
    }
    return lines.join("\n");
  }
  if (node.op === "export") {
    const names = node.items.map((it) => it.alias || it.name);
    // Python has no export list. Bind each alias so the public name exists.
    const aliases = node.items.filter(it => it.alias && it.alias !== it.name)
      .map(it => `\n${it.alias} = ${it.name}`).join("");
    return `# export: ${names.join(", ")}${aliases}`;
  }
  if (node.op !== "define") throw Error("Unsupported Python operation " + node.op);

  if (node.kind === "interface") {
    const members = node.members || [];
    if (!members.length) {
      return `class ${node.name}(Protocol):\n    pass`;
    }
    const body = members.map((m) => emitPyMember(m, 1, { protocol: true })).join("\n\n");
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
    const defaults = members.filter(m => m.kind === "property" && m.init && !mod(m, "static"));
    const declarations = members.filter(m => !defaults.includes(m));
    if (defaults.length) {
      if (members.some(m => m.name === "__init__")) throw Error("Python member conflicts with __init__");
      if (!members.some(m => m.kind === "constructor")) {
        // An implicit derived constructor forwards its arguments, as in TypeScript.
        declarations.unshift(node.extends
          ? { kind: "constructor", params: [], forward: true, modifiers: {},
              body: [{ op: "super", args: [{ kind: "ref", name: "*args" }, { kind: "ref", name: "**kwargs" }] }] }
          : { kind: "constructor", params: [], body: [], modifiers: {} });
      }
    }
    const accessorFirst = m => !members.some(o => o !== m && o.name === m.name && (o.kind === "getter" || o.kind === "setter") && members.indexOf(o) < members.indexOf(m));
    const body = declarations.map(m => emitPyMember(m, 1, { defaults, accessorFirst: accessorFirst(m) })).join("\n\n");
    return `class ${node.name}${baseList}:\n${body}`;
  }
  if (node.kind === "function") {
    const asy = mod(node, "async") ? "async " : "";
    const params = (node.params || [])
      .map((p) => `${p.name}: ${emitPyType(p.type)}`)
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
function hoistFunctions(body) {
  const runs = n => n.op === "define" && (n.kind === "variable" || n.kind === "constant") && n.init ||
    n.op === "define" && n.kind === "class" && (n.extends || (n.members ?? []).some(m => m.kind === "property" && m.modifiers?.static && m.init)) ||
    n.op === "export" && n.items.some(it => it.alias && it.alias !== it.name);
  const first = body.findIndex(runs);
  if (first < 0) return body;
  const late = body.slice(first).filter(n => n.op === "define" && n.kind === "function");
  if (!late.length) return body;
  return [...body.slice(0, first), ...late, ...body.slice(first).filter(n => !late.includes(n))];
}

// Names that Python evaluates when the module runs. Annotations are lazy
// (`from __future__ import annotations`), so an import used only in type
// positions must not become an eager runtime import (LIRA-58).
function runtimeNames(ir) {
  const names = new Set(), typeNames = new Set();
  const typeWalk = t => {
    if (typeof t === "string") typeNames.add(t);
    else if (t && typeof t === "object" && t.kind !== "opaque") [t.inner, t.element, t.key, t.value].forEach(typeWalk);
  };
  (function walk(value, key) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(v => walk(v, key)); return; }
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
  return { has: name => names.has(name) || !typeNames.has(name) };
}

function needsTypingProtocol(ir) {
  return (ir.body || []).some((n) => n.op === "define" && n.kind === "interface");
}

function needsAbc(ir) {
  return (ir.body || []).some(
    (n) =>
      n.op === "define" &&
      n.kind === "class" &&
      (mod(n, "abstract") ||
        (n.members || []).some((m) => m.body === null || mod(m, "abstract"))),
  );
}

export function emitPython(ir, options = {}) {
  checkModuleSpellings(ir,false);
  if (ir.module.sourceKind) throw Error("Use checked emission for imported Python output");
  // LIRA-85: Python has no portable way to receive environment-provided names.
  if (ir.module.externals?.length) throw Object.assign(Error("Python cannot know how the external " + ir.module.externals[0].name + " is provided"), { path: "/module/externals/0" });
  if (trace) trace.paths = indexPaths(ir);
  const printTypes = new WeakMap(), indexTypes = new WeakMap(), orderTypes = new WeakMap(), textTypes = new WeakMap(), recordParts = new WeakMap(), listCalls = new WeakMap(), stdCalls = new WeakMap(), positions = new WeakMap();
  checkBindings(ir.body, (_node, path, code, message) => {
    if (code === "unsupported-shadow" || code === "unsupported-global-write" || code === "python-identifier-normalization") throw Object.assign(Error(message), { path });
  }, { python: true, printTypes, indexTypes, orderTypes, textTypes, recordParts, listCalls, stdCalls, positions });
  pyContext = { helpers: new Set(), printTypes, indexTypes, orderTypes, textTypes, recordParts, listCalls, stdCalls, positions, runtime: runtimeNames(ir), typeChecking: false };
  let declarations;
  try {
    declarations = hoistFunctions(ir.body || []).map(emitPyDecl);
  } finally {
    var helpers = pyContext.helpers;
    var typeChecking = pyContext.typeChecking;
    var callable = pyContext.callable;
    pyContext = null;
  }
  const lines = [];
  lines.push(`# module ${ir.module.name}`);
  lines.push("from __future__ import annotations");
  const imports = [];
  if (needsAbc(ir)) imports.push("from abc import ABC, abstractmethod");
  if (callable) imports.push("from collections.abc import Callable");
  // D091: one module-level TypeVar per type parameter name.
  const typeVars = [...new Set(ir.body.flatMap(n => n.op === "define" && n.kind === "function" ? n.typeParams ?? [] : []))];
  const typing = [typeChecking && "TYPE_CHECKING", needsTypingProtocol(ir) && "Protocol", typeVars.length && "TypeVar"].filter(Boolean);
  if (typing.length) imports.push(`from typing import ${typing.join(", ")}`);
  for (const imp of imports) lines.push(imp);
  for (const t of typeVars) lines.push(`${t} = TypeVar(${JSON.stringify(t)})`);
  if (imports.length) lines.push("");
  if (helpers.size || ir.body.some(n => n.op === "define" && n.kind === "type")) {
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
    const main = ir.body.find(n => n.op === "define" && n.kind === "function" && n.name === "main");
    // An async main returns a coroutine; calling it alone runs nothing (LIRA-62).
    if (mod(main, "async")) lines.push("    import asyncio as _lira_asyncio", "    _lira_asyncio.run(main())");
    else lines.push("    main()");
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}


// LIRA-36: source maps. While `trace` is set, each traced emitter wraps its
// output in private-use markers that carry the IR path of its node. The
// markers are removed afterwards and their offsets become the map. Output
// without tracing is never touched; callers compare both texts.
const OPEN = "\uE000", MID = "\uE001", CLOSE = "\uE002";
const MARKERS = /[\uE000-\uE002]/;
let trace = null;
function indexPaths(ir) {
  const paths = new WeakMap();
  (function index(value, path) {
    if (!value || typeof value !== "object") return;
    paths.set(value, path);
    for (const [k, child] of Object.entries(value)) index(child, path + "/" + k);
  })(ir, "");
  return paths;
}
const traced = emit => (node, ...rest) => {
  const out = emit(node, ...rest);
  const path = trace?.paths?.get(node);
  if (path === undefined) return out;
  // Keep surrounding whitespace outside the markers, so code that trims or
  // tests line ends behaves exactly as without tracing.
  const lead = /^\s*/.exec(out)[0], tail = /\s*$/.exec(out.slice(lead.length))[0];
  return lead + OPEN + path + MID + out.slice(lead.length, out.length - tail.length) + CLOSE + tail;
};
const emitModuleTokenTraced = traced((_spelling, node, imported) => emitModuleSpelling(node, imported));
const emitTsExpr = traced(emitTsExprRaw), emitPyExpr = traced(emitPyExprRaw);
const emitTsSpreadTraced = traced(emitTsArgumentRaw);
const emitTsDefaultTraced = traced(emitTsDefaultRaw);
const emitTsClauseValueTraced = traced(emitTsClauseValueRaw), emitTsForStepTraced = traced(emitTsForStepRaw);
const emitTsStmt = traced(emitTsStmtRaw), emitPyStmt = traced(emitPyStmtRaw);
const emitTsMember = traced(emitTsMemberRaw), emitPyMember = traced(emitPyMemberRaw);
const emitTsDecl = traced(emitTsDeclRaw), emitPyDecl = traced(emitPyDeclRaw);

/**
 * Run an emission with tracing and return { code, map }. Each map entry is a
 * half-open UTF-16 range of the output, trimmed of surrounding whitespace,
 * with the IR path of the innermost node that produced it. Returns null when
 * the IR itself contains marker characters.
 */
export function traceEmission(ir, run) {
  if (MARKERS.test(JSON.stringify(ir))) return null;
  trace = { paths: null };
  let raw;
  try { raw = run(); } finally { trace = null; }
  let code = "";
  const stack = [], map = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === OPEN) {
      const mid = raw.indexOf(MID, i);
      stack.push({ path: raw.slice(i + 1, mid), start: code.length });
      i = mid;
    } else if (ch === CLOSE) {
      const { path, start } = stack.pop();
      let a = start, b = code.length;
      while (a < b && /\s/.test(code[a])) a++;
      while (b > a && /\s/.test(code[b - 1])) b--;
      if (a < b) map.push({ start: a, end: b, path });
    } else code += ch;
  }
  map.sort((x, y) => x.start - y.start || y.end - x.end);
  return { code, map };
}

export const TARGETS = [
  { namespace: "ts", extension: ".ts", emit: emitTypeScript },
  { namespace: "py", extension: ".py", emit: emitPython },
];
