// Shared type algebra for the Lira checker.
// Resolve and type-check authored Lira after parsing. TS source analysis uses
// the compiler checker and its own diagnostics.
//
// Policy (D053): report every problem that is *provable from this module*.
// Anything that depends on an imported declaration stays unknown and is not
// guessed. A program this pass accepts must either compile in strict
// TypeScript or depend on an unknown (imported) declaration, and must not rely
// on a construct whose TypeScript and Python behavior is known to diverge.
export const primitive = new Set(["number", "string", "boolean", "null", "void"]);
export const ordering = new Set(["<=", ">=", "<", ">"]);
export const arithmetic = new Set(["-", "*", "/"]);
// LIRA-84: named record types (define type User = record[...]) of the
// module being checked. Set for the duration of one checkPass.
export let aliases: any = null;
export function setAliases(value: any) { aliases = value; }
export const expand = (type: any): any => typeof type === "string" && aliases?.has(type) ? aliases.get(type) : type;
export const family = (type: any): any => typeof type === "string" ? (aliases?.has(type) ? "record" : type) : type?.kind;

// Names a declaration cannot take because one target reserves them or the
// emitters rely on them. Member names only need to avoid Python keywords.
const pythonKeywords = ("False None True and as assert async await break class continue def del elif else " +
  "except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield").split(" ");
const tsReserved = ("break case catch class const continue debugger default delete do else enum export extends " +
  "false finally for function if import in instanceof new null return super switch this throw true try typeof " +
  "var void while with implements interface let package private protected public static yield await arguments eval").split(" ");
const emitterNames = ["self", "print", "append", "console", "Error", "Exception", "Promise", "Record",
  "ABC", "abstractmethod", "Protocol", "TYPE_CHECKING", "annotations", "undefined"];
// D060: `inferred` is the Lira spelling of an inferred result type.
export const RESERVED = new Set([...pythonKeywords, ...tsReserved, ...emitterNames, "inferred"]);
export const RESERVED_MEMBER = new Set([...pythonKeywords, "constructor", "__init__"]);

// Only reject a known mismatch. Do not guess nominal subtyping or the
// contents of a collection whose element type is unknown.
// D091: does a type mention the type parameter t?
export function mentions(type: any, t: any): any {
  if (!type) return false;
  if (typeof type === "string") return type === t;
  return [type.inner, type.element, type.key, type.value, type.returns, ...(type.params ?? []), ...(type.fields ?? []).map((f: any) => f.type)]
    .some((x: any) => mentions(x, t));
}
// Replace type parameters by their arguments.
export function substitute(type: any, args: any): any {
  if (!type) return type;
  if (typeof type === "string") return args.has(type) ? args.get(type) : type;
  const out = { ...type };
  for (const k of ["inner", "element", "key", "value", "returns"]) if (type[k] !== undefined) out[k] = substitute(type[k], args);
  if (type.params) out.params = type.params.map((p: any) => substitute(p, args));
  if (type.fields) out.fields = type.fields.map((f: any) => ({ ...f, type: substitute(f.type, args) }));
  // A nullable argument for T in T? stays one level deep.
  if (out.kind === "nullable" && out.inner?.kind === "nullable") return out.inner;
  return out;
}
export function mismatch(expected: any, actual: any): any {
  if (!expected || !actual || actual === "void" && expected === "void") return false;
  if (expected === actual) return false;
  expected = expand(expected);
  actual = expand(actual);
  if (actual.kind === "nullable") {
    return expected.kind === "nullable" ? mismatch(expected.inner, actual.inner) : true;
  }
  if (expected.kind === "nullable") return actual !== "null" && mismatch(expected.inner, actual);
  const a = family(expected), b = family(actual);
  // D071: function types match when arity, parameters and results match.
  if (a === "function" && b === "function") {
    if (expected.params.length !== actual.params.length) return true;
    if (expected.params.some((p: any, k: any) => mismatch(p, actual.params[k]) || mismatch(actual.params[k], p))) return true;
    return mismatch(expected.returns, actual.returns);
  }
  // LIRA-84: records match when they have the same field names and each
  // field type matches both ways (fields are mutable).
  if (a === "record" && b === "record") {
    if (expected.fields.length !== actual.fields.length) return true;
    return expected.fields.some((f: any) => {
      const other = actual.fields.find((g: any) => g.name === f.name);
      return !other || mismatch(f.type, other.type) || mismatch(other.type, f.type);
    });
  }
  if (a !== b && (a === "record" || b === "record")) return known(expected) && known(actual);
  if (a !== b && (a === "function" || b === "function")) return known(expected) && known(actual) && (primitive.has(a) || primitive.has(b) || ["list", "map", "function"].includes(a) && ["list", "map", "function"].includes(b));
  if (a === b && (a === "list" || a === "map")) {
    if (a === "list") return !!(expected.element && actual.element) && mismatch(expected.element, actual.element);
    return !!(expected.value && actual.value) && mismatch(expected.value, actual.value);
  }
  return a !== b && (primitive.has(a) || primitive.has(b) || ["list", "map"].includes(a) || ["list", "map"].includes(b));
}

export function display(type: any): any {
  if (!type) return "unknown";
  if (type.kind === "nullable") return display(type.inner) + "?";
  if (type.kind === "list") return type.element ? `list[${display(type.element)}]` : "list";
  if (type.kind === "map") return type.value ? `map[${display(type.key)}, ${display(type.value)}]` : "map";
  if (type.kind === "function") return `function(${type.params.map(display).join(", ")}) -> ${display(type.returns)}`;
  if (type.kind === "record") return `record[${type.fields.map((f: any) => f.name + ": " + display(f.type)).join(", ")}]`;
  // LIRA-114 (D112): a type predicate is a result annotation, not a value's
  // type. It displays as the opaque text it was before; nothing is inferred.
  if (type.kind === "ts.predicate") return "opaque";
  return family(type);
}

export const nonNull = (type: any): any => type?.kind === "nullable" ? type.inner : type === "null" ? undefined : type;
export const isNullable = (type: any): any => type?.kind === "nullable";
export const known = (type: any): any => type !== undefined && type !== null;
export const isAccessor = (m: any): any => m?.kind === "getter" || m?.kind === "setter";

// LIRA-86 part 2 (D081): standard members spelled as in TypeScript. Each maps
// to a Python helper that reproduces the TypeScript result exactly (strings
// as UTF-16 code units). `args` lists the parameter types; `optional` how many
// trailing ones may be left out; `rest` takes any number of numbers.
// "element" stands for the receiver list's element type.
const STRING_LIST = { kind: "list", element: "string" };
export const STD_METHODS: any = {
  string: {
    trim: { args: [], returns: "string", helper: "trim" },
    toLowerCase: { args: [], returns: "string", helper: "lower" },
    toUpperCase: { args: [], returns: "string", helper: "upper" },
    includes: { args: ["string"], returns: "boolean", helper: "str_includes" },
    startsWith: { args: ["string"], returns: "boolean", helper: "starts_with" },
    endsWith: { args: ["string"], returns: "boolean", helper: "ends_with" },
    split: { args: ["string"], returns: STRING_LIST, helper: "split" },
    slice: { args: ["number", "number"], optional: 1, returns: "receiver", helper: "str_slice" },
  },
  list: {
    join: { args: ["string"], returns: "string", helper: "join" },
    includes: { args: ["element"], returns: "boolean", helper: "list_includes" },
    slice: { args: ["number", "number"], optional: 1, returns: "receiver", helper: "list_slice" },
  },
  number: {
    toFixed: { args: ["number"], returns: "string", helper: "to_fixed" },
  },
};
export const STD_STATICS: any = {
  Math: {
    min: { rest: true, returns: "number", helper: "min" },
    max: { rest: true, returns: "number", helper: "max" },
    floor: { args: ["number"], returns: "number", helper: "floor" },
    ceil: { args: ["number"], returns: "number", helper: "ceil" },
    round: { args: ["number"], returns: "number", helper: "round" },
    trunc: { args: ["number"], returns: "number", helper: "trunc" },
    abs: { args: ["number"], returns: "number", helper: "abs" },
  },
  Number: {
    isInteger: { args: ["number"], returns: "boolean", helper: "is_integer" },
    isFinite: { args: ["number"], returns: "boolean", helper: "is_finite" },
  },
};
export const STD_NAMES = new Set(Object.values(STD_METHODS).flatMap((o: any) => Object.keys(o)));
export const LIST_CALLBACKS = new Set(["map", "filter", "some", "every", "reduce"]);

// D060: a callable with `-> inferred` (IR returns null) gets the result type
// its return statements agree on. Inference runs as silent passes until no new
// result is learned, so a call may precede the callee's definition. A result
// that depends on a callable still being inferred (recursion) never settles
// and is reported, like TypeScript's TS7023.
export const UNKNOWN = Symbol("unknown result");
export const sameType = (a: any, b: any): any => JSON.stringify(a) === JSON.stringify(b);
export const complete = (t: any): any => typeof t === "string" ||
  (t.kind === "nullable" ? complete(t.inner) : t.kind === "list" ? !!t.element && complete(t.element)
    : t.kind === "map" ? !!t.value && complete(t.key) && complete(t.value)
    : t.kind === "function" ? t.params.every(complete) && !!t.returns && complete(t.returns)
    : t.kind === "record" ? t.fields.every((f: any) => known(f.type) && complete(f.type)) : false);
// A named record type must not contain itself (directly or through another name).
export function recursiveAlias(name: any, type: any, seen: any = new Set()): any {
  if (typeof type === "string") {
    if (type === name) return true;
    if (!aliases?.has(type) || seen.has(type)) return false;
    seen.add(type);
    return recursiveAlias(name, aliases.get(type), seen);
  }
  if (!type || typeof type !== "object") return false;
  return [type.inner, type.element, type.key, type.value, type.returns, ...(type.params ?? []), ...(type.fields ?? []).map((f: any) => f.type)]
    .some((t: any) => recursiveAlias(name, t, seen));
}
