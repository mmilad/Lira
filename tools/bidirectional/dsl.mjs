import {hasNativeCatchPattern,hasNativeBigint,hasNativeRegex} from "./native-projections.mjs";
import {portableModuleSources} from "./module-spelling.mjs";
import { checkBindings } from "../lira_semantics.mjs";
import { liraIssues } from "./issues.mjs";
import { TARGETS } from "../emitters.mjs";
import { equalData } from "./equal.mjs";
import { normalizeIr, reviewSource } from "../lira_parser.mjs";

function type(t) {
  if (!t) throw Error("Lira needs explicit parameter and return types. Try function double(x: number): number { return x * 2; }");
  if (t === "void") throw Error("Lira v0 cannot preserve an explicit void annotation.");
  if (typeof t === "string") return t;
  if (t.kind === "nullable") return type(t.inner) + "?";
  if (t.kind === "list") return `list[${type(t.element)}]`;
  if (t.kind === "map") return `map[${type(t.key)}, ${type(t.value)}]`;
  if (t.kind === "function") return `function(${t.params.map(type).join(", ")}) -> ${type(t.returns)}`;
  if (t.kind === "record") return `record[${t.fields.map(f => f.name + ": " + type(f.type)).join(", ")}]`;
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
    case "record": return "record(" + e.fields.map(f => f.shorthand ? f.name : f.name + ": " + expression(f.value)).join(", ") + ")";
    case "conditional": return `(if ${expression(e.condition)} then ${expression(e.then)} else ${expression(e.else)})`;
    case "lambda":
      if (e.params.some(p => p.kind === "ts.binding_parameter")) throw Error("Lira cannot express ts.binding_parameter");
      // D071: always parenthesized, because the body extends as far as possible.
      if (!e.expression) throw Error("Lira lambdas have one expression as their body (LIRA-27)");
      return `(lambda(${e.params.map(p => p.type === null ? p.name : p.name + ": " + type(p.type)).join(", ")}) -> ${e.returns === null ? "inferred" : type(e.returns)}: ${expression(e.expression)})`;
    default: throw Error("Unsupported DSL expression " + e.kind);
  }
}

function items(n) {
  return n.items.map(i => i.name + (i.alias ? " as " + i.alias : "")).join(", ");
}

function header(n) {
  if (n.kind === "type") return `define ${n.modifiers.export ? "export " : ""}type ${n.name} = ${type(n.type)}`;
  const modifiers = Object.keys(n.modifiers).sort();
  let s = ["define", ...modifiers, n.kind].join(" ");
  if (n.kind !== "constructor") s += " " + n.name;
  if (n.typeParams) s += "[" + n.typeParams.join(", ") + "]";
  if (n.extends) s += " extends " + n.extends;
  if (n.implements?.length) s += " implements " + n.implements.join(", ");
  // D115: a TypeScript parameter property has no Lira form (ts.param.property);
  // the keyword check refuses it first, and this writer never drops its modifiers.
  if (n.params?.some(p => p.kind === "ts.binding_parameter")) throw Error("Lira cannot express ts.binding_parameter");
  if (n.params?.some(p => p.kind === "ts.parameter_property")) throw Error("Lira cannot express ts.param.property (D115)");
  if (n.params) s += "(" + n.params.map(p => p.name + ": " + type(p.type)).join(", ") + ")";
  // Lira spells a void result by omitting the arrow (legacy default, D039).
  // An inferred result (D060) is spelled -> inferred.
  if (n.returns === null) s += " -> inferred";
  else if ("returns" in n && n.returns !== "void") s += " -> " + type(n.returns);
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

function stripIds(value, parsed) {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((child, i) => stripIds(child, parsed?.[i]));
  const derived = typeof value.id === "string" && typeof parsed?.id === "string";
  return Object.fromEntries(Object.entries(value).filter(([k]) => k !== "id" || !derived)
    .map(([k, v]) => [k, stripIds(v, parsed?.[k])]));
}

// An explicit void result and the Lira default mean the same thing.
function voidAsDefault(value) {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(voidAsDefault);
  return Object.fromEntries(Object.entries(value)
    .filter(([k, v]) => !(k === "returns" && v === "void" && Array.isArray(value.params)))
    .map(([k, v]) => [k, voidAsDefault(v)]));
}

function verifyDSL(ir) {
  const lines = ["module " + ir.module.name];
  // LIRA-85: names the environment provides follow the module header.
  for (const x of ir.module.externals ?? []) lines.push(`external ${x.kind} ${x.name}`);
  // Attach the IR path of the node that cannot be printed.
  function write(nodes, pad, base) {
    nodes.forEach((n, i) => {
      const path = base + "/" + i;
      try {
        lines.push(pad + statement(n));
      } catch (error) {
        throw Object.assign(error, { path: error.path ?? path });
      }
      const key = n.members ? "members" : n.body ? "body" : "then";
      write(n[key] ?? [], pad + "  ", path + "/" + key);
      if (n.else) {
        lines.push(pad + "else");
        write(n.else, pad + "  ", path + "/else");
      }
      // D090: catch and finally continue the try at its indent.
      if (n.catch) {
        lines.push(pad + "catch" + (n.catch.name ? " " + n.catch.name : ""));
        write(n.catch.body, pad + "  ", path + "/catch/body");
      }
      if (n.finally) {
        lines.push(pad + "finally");
        write(n.finally, pad + "  ", path + "/finally");
      }
    });
  }
  write(ir.body, "", "/body");
  const code = lines.join("\n") + "\n";
  const parsed = reviewSource(code);
  if (!parsed.legal) {
    const { message, path } = parsed.issues[0];
    throw Object.assign(Error(message), { path });
  }
  const expected = voidAsDefault(stripIds(ir, parsed.ir));
  // For the import subset, sourceKind is recoverable from the export flags.
  if ("sourceKind" in expected.module) {
    const external = parsed.ir.body.some(n => n.op === "import" || n.op === "export" || n.modifiers?.export);
    if (expected.module.sourceKind !== (external ? "module" : "script")) throw Error("Module kind mismatch");
    delete expected.module.sourceKind;
  }
  if (!equalData(stripIds(parsed.ir, parsed.ir), expected)) throw Error("DSL would change the IR");
  return { code, ir: normalizeIr(parsed.ir) };
}

export function printDSL(ir) {
  if(hasNativeRegex(ir))throw Error("Native regex literal has no proven portable Lira lowering");
  if(hasNativeBigint(ir))throw Error("Native bigint literal has no proven portable Lira lowering");
  if(hasNativeCatchPattern(ir))throw Error("Native catch pattern has no proven portable Lira lowering");
  if(Object.hasOwn(ir.module??{},"tsTrivia"))throw Error("Native source trivia has no proven portable Lira lowering");
  return verifyDSL(portableModuleSources(ir)).code;
}

// Authored Lira uses the parser's normalized IR, including derived IDs.
// Source profiles add module.sourceKind.
export function importDSL(source) {
  const result = reviewSource(source);
  const errors = result.issues.map(i => i.toDict());
  return { source, ir: result.legal ? normalizeIr(result.ir) : null, errors, issues: liraIssues(source, errors),
    ...(result.legal ? { spans: result.spans } : {}) };
}

function validateDSL(ir) {
  if ("sourceKind" in ir.module) throw Error("Imported units require checked TypeScript emission");
  return verifyDSL(ir).ir;
}

// Share the same reparse check across edited IR, CLI and browser output.
// The raw backends remain available for the trusted fixture pipeline.
export function emitDSL(ir, target, { entry = false } = {}) {
  const backend = TARGETS.find(t => t.namespace === target);
  if (!backend) throw Error("Unsupported output");
  return backend.emit(validateDSL(ir), { entry });
}

export const IR_VERSION = 1;
// D059: exchange version 2 adds opaque nodes. A document without them is
// still written as version 1, so existing readers keep working.
export const IR_VERSIONS = [1, 2, 3];
export function hasOpaque(value) {
  if (!value || typeof value !== "object") return false;
  if (value.kind === "opaque" || value.op === "opaque") return true;
  return Object.values(value).some(hasOpaque);
}
// LIRA-60: version 2 also fixes the meaning of == and != as strict equality
// (D054). Version 1 wrote them as loose TypeScript equality.
export function hasEquality(value) {
  if (!value || typeof value !== "object") return false;
  if (value.kind === "binary" && (value.op === "==" || value.op === "!=")) return true;
  return Object.values(value).some(hasEquality);
}
// LIRA-107: TypeScript-only type kinds (ts.any, ts.union, ...) were opaque
// types before, so they keep needing version 2; a version 1 reader cannot know them.
// LIRA-108: so do rest, optional and default parameters and type parameters
// of lambdas and methods, which were opaque parameters or callables before.
// D115: a ts.parameter_property parameter (kind prefix ts.) is version 2 as
// well, like the opaque constructor it replaces. Version 2 suffices: a reader
// of the prior package checks a TypeScript-profile document by printing and
// re-reading it, and its reader keeps the constructor opaque, so the IR
// differs and the document is refused; its Lira writer re-parses and refuses too.
export function hasTsTypes(value) {
  if (!value || typeof value !== "object") return false;
  if (typeof value.kind === "string" && value.kind.startsWith("ts.")) return true;
  if (Object.hasOwn(value,"nativeDefaultFunctionText")||Object.hasOwn(value,"nativeDefaultClassText")||Object.hasOwn(value,"nativeConstGenericText")) return true;
  // LIRA-274: an ordinary runtime default import used to be opaque (v2).
  // The earlier type-only default shape remains a valid v1 representation.
  if (value.op === "import" && value.style === "default" && value.typeOnly !== true) return true;
  if (typeof value.name === "string" && (value.rest === true || value.optional === true || Object.hasOwn(value, "default"))) return true;
  // LIRA-115: so do type parameters of classes, which kept the class opaque before.
  if (value.typeParams && (value.kind === "lambda" || value.kind === "method" || value.kind === "class")) return true;
  // LIRA-109: type parameter constraints and defaults (also on module functions).
  if (value.typeBounds) return true;
  // LIRA-118, LIRA-119: TypeScript-only expressions (ts.chain, ts.typeof,
  // ts.instanceof) are covered by the kind prefix above; they were opaque
  // expressions before, which needed version 2 too.
  // LIRA-111: TypeScript-only statements (ts.for), which were opaque before.
  if (typeof value.op === "string" && value.op.startsWith("ts.")) return true;
  return Object.values(value).some(hasTsTypes);
}
export const exchangeVersion = ir => Object.hasOwn(ir.module??{},"tsTrivia") ? 3 : ir.module?.sourceKind === "python" || hasOpaque(ir) || hasEquality(ir) || hasTsTypes(ir) ? 2 : IR_VERSION;

// JSON may represent any frontend. Always dispatch source units to the
// checked path before exposing any result. Rebuild derived IDs after DSL edits.
export function readJSON(source, onDSL, onTypeScript, onPython) {
  const document = JSON.parse(source);
  let ir = document;
  if (document && typeof document === "object" && Object.hasOwn(document, "version")) {
    const strictTrivia=Object.hasOwn(document.ir?.module??{},"tsTrivia");
    if(strictTrivia&&(document.version!==3||!["script","module"].includes(document.ir?.module?.sourceKind)))throw Object.assign(Error("Strict TypeScript trivia requires version 3 and a TypeScript source profile."), {code:"unsupported-ir-version"});
    if (!IR_VERSIONS.includes(document.version)||document.version===3&&!strictTrivia) {
      throw Object.assign(Error("Unsupported IR version. Expected 1 or 2."), { code: "unsupported-ir-version" });
    }
    if (document.version === 1 && hasOpaque(document.ir)) {
      throw Object.assign(Error("Opaque nodes require IR version 2."), { code: "unsupported-ir-version" });
    }
    if (document.version === 1 && hasTsTypes(document.ir)) {
      throw Object.assign(Error("TypeScript-only type kinds require IR version 2."), { code: "unsupported-ir-version" });
    }
    if (!Object.hasOwn(document, "ir") || Object.keys(document).length !== 2) {
      throw Error("A versioned document must contain only version and ir.");
    }
    ir = document.ir;
  }
  if (ir?.module?.op !== "module" || !Array.isArray(ir.body) ||
      typeof ir.module.name !== "string" || !/^[A-Za-z_]\w*$/.test(ir.module.name)) {
    throw Error("Expected a Lira module with a name and a body array.");
  }
  // Only saved exchange documents (always versioned) carry version 1
  // semantics. Bare IR is the in-memory form and has current semantics.
  if(Object.hasOwn(ir.module,"tsTrivia")&&!["script","module"].includes(ir.module.sourceKind))throw Error("Strict source trivia requires TypeScript IR");
  if (ir.module.sourceKind === "python") {
    if (document.version === 1) throw Error("Python input requires version 2");
    if (!onPython) throw Error("Use @mmilad/lira/python for Python IR");
    return onPython(ir);
  }
  const legacy = document?.version === 1 && hasEquality(ir);
  if ("sourceKind" in ir.module) {
    if (legacy) throw Object.assign(Error("This version 1 TypeScript-profile document uses == or !=, which then meant loose equality. Re-import the TypeScript source."), { code: "legacy-equality" });
    return onTypeScript(ir);
  }
  const checked = validateDSL(ir);
  if (legacy) {
    const issues = [];
    checkBindings(structuredClone(checked.body), (_node, path, code, message) => {
      if (code === "legacy-equality") issues.push({ path, message });
    }, { legacyEquality: true, externals: checked.module?.externals });
    if (issues.length) throw Object.assign(Error(`${issues[0].message} (at ${issues[0].path})`), { code: "legacy-equality", path: issues[0].path });
  }
  return onDSL(checked);
}
