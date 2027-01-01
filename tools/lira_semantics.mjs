import { checkInitOrder } from "./semantics/init_order.mjs";
import { exits, widenLoopWrites } from "./semantics/flow.mjs";
// Resolve and type-check authored Lira after parsing. TS source analysis uses
// the compiler checker and its own diagnostics.
//
// Policy (D053): report every problem that is *provable from this module*.
// Anything that depends on an imported declaration stays unknown and is not
// guessed. A program this pass accepts must either compile in strict
// TypeScript or depend on an unknown (imported) declaration, and must not rely
// on a construct whose TypeScript and Python behavior is known to diverge.
const primitive = new Set(["number", "string", "boolean", "null", "void"]);
const ordering = new Set(["<=", ">=", "<", ">"]);
const arithmetic = new Set(["-", "*", "/"]);
// LIRA-84: named record types (define type User = record[...]) of the
// module being checked. Set for the duration of one checkPass.
let aliases = null;
const expand = type => typeof type === "string" && aliases?.has(type) ? aliases.get(type) : type;
const family = type => typeof type === "string" ? (aliases?.has(type) ? "record" : type) : type?.kind;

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
const RESERVED = new Set([...pythonKeywords, ...tsReserved, ...emitterNames, "inferred"]);
const RESERVED_MEMBER = new Set([...pythonKeywords, "constructor", "__init__"]);

// Only reject a known mismatch. Do not guess nominal subtyping or the
// contents of a collection whose element type is unknown.
// D091: does a type mention the type parameter t?
function mentions(type, t) {
  if (!type) return false;
  if (typeof type === "string") return type === t;
  return [type.inner, type.element, type.key, type.value, type.returns, ...(type.params ?? []), ...(type.fields ?? []).map(f => f.type)]
    .some(x => mentions(x, t));
}
// Replace type parameters by their arguments.
function substitute(type, args) {
  if (!type) return type;
  if (typeof type === "string") return args.has(type) ? args.get(type) : type;
  const out = { ...type };
  for (const k of ["inner", "element", "key", "value", "returns"]) if (type[k] !== undefined) out[k] = substitute(type[k], args);
  if (type.params) out.params = type.params.map(p => substitute(p, args));
  if (type.fields) out.fields = type.fields.map(f => ({ ...f, type: substitute(f.type, args) }));
  // A nullable argument for T in T? stays one level deep.
  if (out.kind === "nullable" && out.inner?.kind === "nullable") return out.inner;
  return out;
}
function mismatch(expected, actual) {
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
    if (expected.params.some((p, k) => mismatch(p, actual.params[k]) || mismatch(actual.params[k], p))) return true;
    return mismatch(expected.returns, actual.returns);
  }
  // LIRA-84: records match when they have the same field names and each
  // field type matches both ways (fields are mutable).
  if (a === "record" && b === "record") {
    if (expected.fields.length !== actual.fields.length) return true;
    return expected.fields.some(f => {
      const other = actual.fields.find(g => g.name === f.name);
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

function display(type) {
  if (!type) return "unknown";
  if (type.kind === "nullable") return display(type.inner) + "?";
  if (type.kind === "list") return type.element ? `list[${display(type.element)}]` : "list";
  if (type.kind === "map") return type.value ? `map[${display(type.key)}, ${display(type.value)}]` : "map";
  if (type.kind === "function") return `function(${type.params.map(display).join(", ")}) -> ${display(type.returns)}`;
  if (type.kind === "record") return `record[${type.fields.map(f => f.name + ": " + display(f.type)).join(", ")}]`;
  // LIRA-114 (D112): a type predicate is a result annotation, not a value's
  // type. It displays as the opaque text it was before; nothing is inferred.
  if (type.kind === "ts.predicate") return "opaque";
  return family(type);
}

const nonNull = type => type?.kind === "nullable" ? type.inner : type === "null" ? undefined : type;
const isNullable = type => type?.kind === "nullable";
const known = type => type !== undefined && type !== null;
const isAccessor = m => m?.kind === "getter" || m?.kind === "setter";

// LIRA-86 part 2 (D081): standard members spelled as in TypeScript. Each maps
// to a Python helper that reproduces the TypeScript result exactly (strings
// as UTF-16 code units). `args` lists the parameter types; `optional` how many
// trailing ones may be left out; `rest` takes any number of numbers.
// "element" stands for the receiver list's element type.
const STRING_LIST = { kind: "list", element: "string" };
export const STD_METHODS = {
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
export const STD_STATICS = {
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
const STD_NAMES = new Set(Object.values(STD_METHODS).flatMap(Object.keys));
const LIST_CALLBACKS = new Set(["map", "filter", "some", "every", "reduce"]);

// D060: a callable with `-> inferred` (IR returns null) gets the result type
// its return statements agree on. Inference runs as silent passes until no new
// result is learned, so a call may precede the callee's definition. A result
// that depends on a callable still being inferred (recursion) never settles
// and is reported, like TypeScript's TS7023.
const UNKNOWN = Symbol("unknown result");
const sameType = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const complete = t => typeof t === "string" ||
  (t.kind === "nullable" ? complete(t.inner) : t.kind === "list" ? !!t.element && complete(t.element)
    : t.kind === "map" ? !!t.value && complete(t.key) && complete(t.value)
    : t.kind === "function" ? t.params.every(complete) && !!t.returns && complete(t.returns)
    : t.kind === "record" ? t.fields.every(f => known(f.type) && complete(f.type)) : false);
// A named record type must not contain itself (directly or through another name).
function recursiveAlias(name, type, seen = new Set()) {
  if (typeof type === "string") {
    if (type === name) return true;
    if (!aliases?.has(type) || seen.has(type)) return false;
    seen.add(type);
    return recursiveAlias(name, aliases.get(type), seen);
  }
  if (!type || typeof type !== "object") return false;
  return [type.inner, type.element, type.key, type.value, type.returns, ...(type.params ?? []), ...(type.fields ?? []).map(f => f.type)]
    .some(t => recursiveAlias(name, t, seen));
}

export function checkBindings(body, report, options = {}) {
  checkInitOrder(body, report);
  const inferredCallables = body.flatMap(n => [n, ...(n.members ?? [])]).filter(n => n.returns === null && n.params);
  if (!inferredCallables.length) return checkPass(body, report, options, null);
  const results = new Map();
  for (let k = 0; k <= inferredCallables.length; k++) {
    const learned = results.size;
    checkPass(body, () => {}, { ...options, printTypes: null, indexTypes: null, orderTypes: null, exprTypes: null, textTypes: null, recordParts: null, listCalls: null, stdCalls: null, positions: null }, { results, final: false });
    if (results.size === learned) break;
  }
  checkPass(body, report, options, { results, final: true });
}

function checkPass(body, report, { python = false, printTypes = null, indexTypes = null, orderTypes = null, exprTypes = null, textTypes = null, recordParts = null, externals = null, listCalls = null, stdCalls = null, positions = null, legacyEquality = false } = {}, inference) {
  const indexed = new WeakMap(); // index expression -> type of its target
  const globals = new Map();
  // D091: type parameters of generic functions. A type parameter is in scope
  // in its function's signature and body; its values are opaque there.
  const typeParamNames = new Set();
  let typeScope = new Set();
  const isTypeParam = t => typeof t === "string" && typeParamNames.has(t);
  const types = new Map(); // local class and interface declarations
  const imported = new Set();
  aliases = new Map(body.filter(n => n.op === "define" && n.kind === "type").map(n => [n.name, n.type]));
  function declare(scope, name, binding, node, path) {
    if (scope.has(name)) report(node, path, "duplicate-name", "Duplicate declaration of " + name, name);
    else scope.set(name, binding);
  }
  function reserved(name, node, path, member = false) {
    // Python applies NFKC to identifiers, unlike TypeScript. Do not emit a
    // spelling that can silently change a binding or capture a generated name.
    if (python && typeof name === "string" && name.normalize("NFKC") !== name) {
      report(node, path, "python-identifier-normalization", "Python normalizes the identifier " + name + " to " + name.normalize("NFKC") + ". Choose a name whose spelling stays the same.", name);
    }
    // `_lira_` names belong to generated helpers (_lira_str, _lira_div, ...).
    if (typeof name === "string" && ((member ? RESERVED_MEMBER : RESERVED).has(name) || !member && name.startsWith("_lira_"))) {
      report(node, path, "reserved-name", `${name} is reserved in a target language. Choose another name.`, name);
    }
  }

  // LIRA-85: external names are provided by the environment. Like imports,
  // their types and members stay unknown and they cannot be reassigned.
  (externals ?? []).forEach((x, i) => {
    const path = "/module/externals/" + i;
    reserved(x.name, null, path);
    imported.add(x.name);
    declare(globals, x.name, { kind: "external" }, null, path);
  });
  body.forEach((node, i) => {
    const path = "/body/" + i;
    const bind = name => {
      reserved(name, node, path);
      imported.add(name);
      declare(globals, name, { kind: "import" }, node, path);
    };
    if (node.op === "define") {
      reserved(node.name, node, path);
      declare(globals, node.name, { ...node, decl: node }, node, path);
      if (node.kind === "class" || node.kind === "interface") types.set(node.name, node);
      for (const t of node.typeParams ?? []) typeParamNames.add(t);
    }
    if (node.op === "import") {
      if (node.style === "namespace") bind(node.alias);
      else for (const item of node.items) bind(item.alias ?? item.name);
    }
  });

  // Walk a local class chain. Returns null when any ancestor is unknown.
  function chain(name) {
    const out = [];
    const seen = new Set();
    let current = types.get(name);
    while (current) {
      if (seen.has(current.name)) return null;
      seen.add(current.name);
      out.push(current);
      if (!current.extends) return out;
      current = types.get(current.extends);
      if (!current) return null;
    }
    return null;
  }
  // Look up an instance or static member by name in a known type.
  // Returns { member, owner } or { unknown: true } or null when absent.
  function findMember(typeName, name) {
    const classes = chain(typeName);
    if (!classes) return { unknown: true };
    for (const owner of classes) {
      const member = owner.members?.find(m => m.name === name && m.kind !== "constructor");
      if (member) return { member, owner };
    }
    return null;
  }
  function constructorOf(typeName) {
    const classes = chain(typeName);
    if (!classes) return { unknown: true };
    for (const owner of classes) {
      const ctor = owner.members?.find(m => m.kind === "constructor");
      if (ctor) return { member: ctor, owner };
    }
    return { member: { params: [] } };
  }
  // D088: accessors. Python spells them with property(), which has no static
  // or abstract form here; a pair shares its name, type and modifiers.
  const accessorPair = (owner, name) => ({
    getter: owner.members?.find(m => m.kind === "getter" && m.name === name),
    setter: owner.members?.find(m => m.kind === "setter" && m.name === name),
  });
  const category = m => isAccessor(m) ? "accessor" : m.kind;
  function checkAccessor(owner, m, path) {
    const bad = message => report(m, path, "invalid-accessor", message, m.name);
    if (owner.kind !== "class" || m.body === null || m.body === undefined || m.modifiers?.abstract) {
      report(m, path, "unsupported-accessor", `${m.name} must be a concrete accessor of a class. Abstract and interface accessors are not supported yet.`, m.name);
    } else if (m.modifiers?.static) {
      report(m, path, "unsupported-accessor", `Static accessor ${m.name} has no portable Python form. Use a static method.`, m.name);
    } else if (m.modifiers?.async) {
      bad(`Accessor ${m.name} cannot be async.`);
    }
    if (m.kind === "getter") {
      if (m.params?.length) bad(`Getter ${m.name} takes no parameters.`);
      if (m.returns === "void") bad(`Getter ${m.name} must return a value.`);
      return;
    }
    if (m.params?.length !== 1 || !m.params[0].type) bad(`Setter ${m.name} takes exactly one typed parameter.`);
    if (m.returns !== undefined) bad(`Setter ${m.name} has no result type.`);
    const { getter } = accessorPair(owner, m.name);
    if (!getter) return;
    if (getter.returns && m.params?.[0]?.type && !sameType(getter.returns, m.params[0].type)) {
      bad(`The getter of ${m.name} returns ${display(getter.returns)}, but its setter takes ${display(m.params[0].type)}. Use one type for both.`);
    }
    const level = x => x.modifiers?.private ? "private" : x.modifiers?.protected ? "protected" : "public";
    if (level(getter) !== level(m)) bad(`The getter and setter of ${m.name} need the same access level.`);
  }
  function isSubclass(name, base) {
    return !!chain(name)?.some(c => c.name === base);
  }

  function checkTypeNames(type, node, path) {
    if (!type) return;
    if (typeof type === "string") {
      if (!primitive.has(type) && !types.has(type) && !imported.has(type) && !aliases.has(type) && !typeScope.has(type)) {
        report(node, path, "unresolved-type", "Unknown type " + type + ". Declare or import it.", type);
      }
      return;
    }
    checkTypeNames(type.inner, node, path);
    checkTypeNames(type.element, node, path);
    checkTypeNames(type.key, node, path);
    checkTypeNames(type.value, node, path);
    for (const p of type.params ?? []) checkTypeNames(p, node, path);
    // LIRA-84: TypeScript Record keys are strings or numbers; Python dict keys must hash.
    if (type.kind === "map" && known(type.key) && !["string", "number"].includes(type.key)) {
      report(node, path, "map-key-type", `A map key must be a string or a number, got ${display(type.key)}.`);
    }
    if (type.kind === "record") {
      const names = type.fields.map(f => f.name);
      if (new Set(names).size !== names.length) report(node, path, "duplicate-field", "A record type names each field once.");
      if (names.includes("__proto__")) report(node, path, "reserved-name", "__proto__ sets the prototype in TypeScript and cannot be a field.");
      for (const f of type.fields) checkTypeNames(f.type, node, path);
    }
    checkTypeNames(type.returns, node, path);
    if (type.kind === "named") checkTypeNames(type.name, node, path);
  }

  function checkTypeParams(node, path) {
    if (node.kind !== "function") {
      report(node, path, "unsupported-generic", `Only functions can have type parameters, not ${node.kind} ${node.name}.`, node.name);
    }
    node.typeParams.forEach((t, k) => {
      reserved(t, node, path);
      if (node.typeParams.indexOf(t) !== k) report(node, path, "duplicate-name", "Duplicate type parameter " + t, t);
      // Python declares type variables at module level, so they share the module's names.
      if (globals.has(t) || aliases.has(t)) report(node, path, "duplicate-name", `Type parameter ${t} has the name of a module declaration. Choose another name.`, t);
    });
    const missing = node.typeParams.filter(t => !(node.params ?? []).some(p => mentions(p.type, t)));
    if (missing.length) report(node, path, "unsupported-generic", `${node.name} must take ${missing.join(", ")} from a parameter, so each call can infer it.`, node.name);
  }
  function inferable(n, path) {
    if (n.returns !== null || !n.params) return;
    if (n.kind === "constructor") report(n, path, "invalid-inferred-result", "A constructor has no result type to infer.");
    else if (n.body === null) {
      report(n, path, "invalid-inferred-result", `${n.name} has no body to infer its result from. Write its result type.`, n.name);
    }
  }

  // Class-level structure: names, implementations and inheritance.
  body.forEach((node, i) => {
    const path = "/body/" + i;
    if (node.op !== "define") return;
    if (node.typeParams) checkTypeParams(node, path);
    typeScope = new Set(node.typeParams ?? []);
    checkTypeNames(node.type, node, path);
    checkTypeNames(node.returns, node, path);
    inferable(node, path);
    for (const p of node.params ?? []) {
      reserved(p.name, node, path);
      checkTypeNames(p.type, node, path);
    }
    typeScope = new Set();
    if (node.kind !== "class" && node.kind !== "interface") return;
    for (const base of [node.extends, ...(node.implements ?? [])].filter(Boolean)) {
      if (!types.has(base) && !imported.has(base)) {
        report(node, path, "unresolved-type", "Unknown type " + base + ". Declare or import it.", base);
      }
    }
    if (node.extends && types.get(node.extends)?.kind === "interface") {
      report(node, path, "invalid-inheritance", `${node.name} cannot extend interface ${node.extends}. Use implements.`, node.extends);
    }
    for (const name of node.implements ?? []) {
      if (types.get(name)?.kind === "class") {
        report(node, path, "invalid-inheritance", `${node.name} cannot implement class ${name}. Use extends.`, name);
      }
    }
    if (node.extends) {
      const seen = new Set([node.name]);
      let c = types.get(node.extends);
      while (c && !seen.has(c.name)) { seen.add(c.name); c = c.extends ? types.get(c.extends) : null; }
      if (c) report(node, path, "invalid-inheritance", "Inheritance cycle through " + node.name, node.extends);
    }
    (node.members ?? []).forEach((m, j) => {
      const mpath = path + "/members/" + j;
      if (isAccessor(m)) checkAccessor(node, m, mpath);
      if (m.kind !== "constructor") reserved(m.name, m, mpath, true);
      checkTypeNames(m.type, m, mpath);
      checkTypeNames(m.returns, m, mpath);
      inferable(m, mpath);
      for (const p of m.params ?? []) {
        reserved(p.name, m, mpath);
        checkTypeNames(p.type, m, mpath);
      }
    });
    if (node.kind === "class" && node.extends) {
      // D088: Python would replace an inherited field, accessor or method by
      // a member of another kind without the checks TypeScript applies.
      (node.members ?? []).forEach((m, j) => {
        if (m.kind === "constructor") return;
        const base = findMember(node.extends, m.name);
        if (base?.member && (isAccessor(m) || isAccessor(base.member)) && category(base.member) !== category(m)) {
          report(m, path + "/members/" + j, "invalid-inheritance", `${node.name}.${m.name} is ${category(m) === "accessor" ? "an accessor" : "a " + category(m)}, but ${base.owner.name}.${m.name} is ${category(base.member) === "accessor" ? "an accessor" : "a " + category(base.member)}. Keep the same kind of member.`, m.name);
        }
      });
    }
    if (node.kind === "class") {
      const ctor = (node.members ?? []).findIndex(m => m.kind === "constructor");
      const first = node.members?.[ctor]?.body?.[0];
      if (ctor >= 0 && node.extends && first?.op !== "super") {
        report(node.members[ctor], path + "/members/" + ctor, "missing-super-call",
          `${node.name} extends ${node.extends}, so its constructor must start with call super(...).`);
      }
    }
    if (node.kind !== "class" || node.modifiers?.abstract) return;
    // A concrete class must implement everything a known base or interface requires.
    const classes = chain(node.name);
    const have = name => classes?.some(c => c.members?.some(m => m.name === name && m.body !== null));
    if (classes) {
      for (const owner of classes.slice(1)) {
        for (const m of owner.members ?? []) {
          if (m.body === null && !have(m.name)) {
            report(node, path, "missing-implementation", `${node.name} must implement abstract method ${owner.name}.${m.name}.`, node.name);
          }
        }
      }
    }
    for (const name of node.implements ?? []) {
      const iface = types.get(name);
      if (iface?.kind !== "interface") continue;
      for (const m of iface.members ?? []) {
        const found = classes ? classes.flatMap(c => c.members ?? []).find(x => x.name === m.name) : node.members?.find(x => x.name === m.name);
        if (!found && classes) {
          report(node, path, "missing-implementation", `${node.name} must implement ${name}.${m.name}.`, node.name);
        }
      }
    }
  });

  // LIRA-50: definite assignment. `flow.assigned` holds the local variables
  // (by declaring node) and, inside a constructor, the fields assigned on
  // every path to the current point. Branches intersect; loops may not run.
  const flow = { assigned: new Set() };
  // A typed field without a value must be assigned (TypeScript TS2564). An
  // untyped one is a bare declaration: TypeScript types it unknown and
  // Python has no attribute until it is written, so Lira never reads it.
  const needsInit = m => m.op === "define" && m.kind === "property" && !m.init && m.type != null;
  const bareField = m => m?.op === "define" && m.kind === "property" && !m.init && m.type == null;
  // A property without a declared type has the type of its initializer, as in
  // TypeScript. Literals are known before the class body is visited; other
  // initializers are recorded when the checker reaches them (inferredFields).
  const inferredFields = new Map();
  const fieldType = m => m.type ?? (m.init?.kind === "literal" && m.init.type !== "null" ? m.init.type : inferredFields.get(m));
  const unassignedFields = cls => (cls?.members ?? []).filter(m => needsInit(m) && !m.modifiers?.static && !flow.assigned.has(m));

  function fieldsAssigned(cls, error) {
    const missing = unassignedFields(cls);
    if (missing.length) error("uninitialized-field", `The constructor can finish before ${missing.map(m => cls.name + "." + m.name).join(", ")} ${missing.length === 1 ? "is" : "are"} assigned. Assign ${missing.length === 1 ? "it" : "them"} on every path or give ${missing.length === 1 ? "it" : "them"} an initial value.`);
  }

  const inferring = new Map();
  function settle(fn, error) {
    const { values, pending } = inferring.get(fn);
    if (pending) {
      if (inference.final) error("uninferable-result", `${fn.name} depends on a call whose result is still being inferred, such as itself. Write its result type.`, fn.name);
      return;
    }
    const fail = message => { error("uninferable-result", `${fn.name}: ${message} Write its result type.`, fn.name); return UNKNOWN; };
    // Report on every pass (only the last one is visible); keep the first result.
    const result = (() => {
      const typed = values.filter(v => v !== null);
      if (!typed.length) return "void";
      if (typed.length !== values.length) return fail("some returns have a value and others do not.");
      if (!exits(fn.body)) return fail("it can finish without returning a value, so TypeScript would add undefined.");
      if (typed.some(t => !known(t))) return UNKNOWN;
      if (!typed.every(complete)) return fail("the element type of a returned collection is unknown.");
      const inner = typed.filter(t => t !== "null").map(t => t.kind === "nullable" ? t.inner : t);
      if (!inner.length) return "null";
      if (!inner.every(t => sameType(t, inner[0]))) {
        return fail(`its returns have different types (${[...new Set(typed.map(display))].join(", ")}), which TypeScript would join into a union Lira cannot express.`);
      }
      return inner.length === typed.length && !typed.some(isNullable) ? inner[0] : { kind: "nullable", inner: inner[0] };
    })();
    if (!inference.results.has(fn)) inference.results.set(fn, result);
  }

  // D071: TypeScript gives each loop iteration fresh block bindings, Python
  // has one binding per function, so a lambda must not capture them.
  const loopScope = scope => Object.assign(scope, { loop: true });
  function visit(nodes, base, scopes, fn, members, owner) {
    const current = scopes.at(-1);
    const resolve = name => {
      for (let i = scopes.length - 1; i >= 0; i--) {
        if (!scopes[i].has(name)) continue;
        const floor = scopes.findLastIndex(scope => scope.lambda);
        if (floor > i && scopes.slice(0, i + 1).some(scope => scope.loop)) {
          report(scopes[floor].lambda.node, scopes[floor].lambda.path, "unsupported-capture",
            `The lambda captures ${name}, which is declared inside a loop. TypeScript gives each iteration its own ${name}, Python shares one. Move the lambda out of the loop or pass ${name} as an argument.`, name);
        }
        return scopes[i].get(name);
      }
    };
    // A block-local declaration hides its outer namesake throughout the
    // block. Reading it before initialization would fail in TypeScript.
    if (fn) nodes.forEach((node, i) => {
      if (node.op !== "define") return;
      reserved(node.name, node, base + "/" + i);
      checkTypeNames(node.type, node, base + "/" + i);
      if (python && scopes.length > 2 && resolve(node.name) && !current.has(node.name)) {
        report(node, base + "/" + i, "unsupported-shadow", "Python cannot preserve block shadowing of " + node.name, node.name);
      }
      declare(current, node.name, { pending: node }, node, base + "/" + i);
    });
    // LIRA-88: in a class body, properties are checked before methods and
    // constructors, so a method reads the inferred type of a field declared
    // below it. TypeScript types a class body independent of member order.
    const order = nodes.map((node, i) => [node, i]);
    if (members && !fn) order.sort(([a], [b]) => (a.kind !== "property") - (b.kind !== "property"));
    order.forEach(([node, i]) => {
      const path = base + "/" + i;
      const error = (code, message, token) => report(node, path, code, message, token);
      const inStatic = !!(fn ?? node).modifiers?.static;
      const inConstructor = fn?.kind === "constructor";
      // A constructor may not hand out this (method call, value) before every
      // field is assigned: TypeScript would read undefined, Python would fail.
      // LIRA-91: a field initializer runs in declaration order before the
      // constructor body, so it may read only fields initialized above it.
      const inInitializer = !fn && members && node.kind === "property" && !node.modifiers?.static;
      const fieldIndex = inInitializer ? owner.members.indexOf(node) : -1;
      const ready = m => m.op === "define" && m.kind === "property" && !m.modifiers?.static && !!m.init && owner.members.indexOf(m) < fieldIndex;
      // The field being initialized is not ready either: a method it calls could read it.
      const notReady = () => owner.members.filter(m => m.op === "define" && m.kind === "property" && !m.modifiers?.static && !ready(m));
      const initializing = node;
      const earlyThis = what => {
        const missing = inConstructor ? unassignedFields(owner) : inInitializer ? notReady() : [];
        if (missing.length) error("unassigned-read", `${inConstructor ? "The constructor" : `The initializer of ${initializing.name}`} ${what} before ${missing.map(m => m.name).join(", ")} ${missing.length === 1 ? "is" : "are"} ${inConstructor ? "assigned" : "initialized"}.`, "this");
      };
      const lookup = name => {
        if (name === "this" && members) {
          if (!inStatic) return { kind: "receiver", type: owner.name };
          error("unresolved-name", "this is not available in a static member. Use " + owner.name + " instead.", name);
          return;
        }
        const binding = resolve(name);
        if (!binding) error("unresolved-name", "Undeclared name " + name, name);
        if (binding?.pending) {
          error("uninitialized-name", "Use before declaration of " + name, name);
          return;
        }
        if (binding?.kind === "caught error") {
          error("unsupported-catch-binding", `The caught error ${name} cannot be read yet: TypeScript and Python describe errors differently.`, name);
          return;
        }
        if (binding?.needsInit && !flow.assigned.has(binding.needsInit)) {
          error("unassigned-read", `${name} is read before it is assigned on every path. Give it an initial value or assign it first in every branch.`, name);
        }
        return binding;
      };
      const bindingType = b => b?.narrowed ?? b?.type;
      // The class whose private members this code may access.
      const accessible = (m, holder) => {
        if (m.modifiers?.private) return owner?.name === holder.name;
        if (m.modifiers?.protected) return !!owner && isSubclass(owner.name, holder.name);
        return true;
      };
      // Resolve a.b.c. Returns { type, member, holder, static } for the last part.
      function memberPath(parts, write = false, node = null) {
        if (parts[0] === "super") {
          error("invalid-super-call", `${parts.join(".")} can only be called: call super.name(...).`, parts.join("."));
          return {};
        }
        const root = lookup(parts[0]);
        if (!root) return {};
        if (root.kind === "receiver" && inConstructor) {
          const field = owner.members?.find(m => m.name === parts[1] && needsInit(m) && !m.modifiers?.static);
          const found = findMember(owner.name, parts[1]);
          // Initialized fields and base fields are ready before the body runs.
          if (!field) { if (found?.member?.kind !== "property") earlyThis(`calls this.${parts[1]}`); }
          else if (!(write && parts.length === 2) && !flow.assigned.has(field)) {
            error("unassigned-read", `this.${field.name} is read before the constructor assigns it.`, "this." + field.name);
          }
        }
        if (root.kind === "receiver" && inInitializer) {
          const field = owner.members?.find(m => m.op === "define" && m.kind === "property" && m.name === parts[1] && !m.modifiers?.static);
          if (field && !ready(field)) {
            error("unassigned-read", `The initializer of ${initializing.name} reads this.${field.name}, which is ${field.init ? "initialized below it" : "only assigned in the constructor"}. Field initializers run in order, before the constructor.`, "this." + field.name);
          } else if (!field && ["method", "getter", "setter"].includes(findMember(owner.name, parts[1])?.member?.kind)) {
            earlyThis(`calls this.${parts[1]}`);
          }
        }
        let type, isStatic = false;
        if (root.kind === "receiver") type = owner.name;
        else if ((root.kind === "class") && types.has(parts[0])) { type = parts[0]; isStatic = true; }
        else type = bindingType(root);
        let last = {};
        for (let k = 1; k < parts.length; k++) {
          const text = parts.slice(0, k + 1).join(".");
          if (isNullable(type) || type === "null") {
            error("nullable-access", `${parts.slice(0, k).join(".")} can be null. Check it with != null before reading ${parts[k]}.`, text);
            return {};
          }
          // LIRA-84: a record field. Python reads it with ["name"] (recordParts).
          type = expand(type);
          if (type?.kind === "record") {
            const field = type.fields.find(f => f.name === parts[k]);
            if (!field) {
              error("unresolved-member", `${display(type)} has no field ${parts[k]}.`, text);
              return {};
            }
            if (node && recordParts) {
              if (!recordParts.has(node)) recordParts.set(node, new Set());
              recordParts.get(node).add(k);
            }
            type = field.type;
            last = { record: true };
            continue;
          }
          if (isTypeParam(type)) {
            error("unresolved-member", `${parts.slice(0, k).join(".")} has the type parameter ${type}, so its members are unknown.`, text);
            return {};
          }
          if (typeof type !== "string" || !types.has(type)) {
            // LIRA-86 part 2: length of a list or string (UTF-16 code units).
            if (parts[k] === "length" && k === parts.length - 1 && ["list", "string"].includes(family(type))) {
              if (write) {
                error("immutable-binding", `Cannot assign to ${text}. TypeScript would resize the list or ignore the write.`, text);
                return {};
              }
              // Only a full read is emitted as a length; a call receiver ending
              // in length is reported by the call (see standardCall).
              if (node?.kind === "member" && node.parts.length === parts.length) stdCalls?.set(node, { helper: family(type) === "list" ? "len" : "str_len" });
              return { type: "number", length: true };
            }
            if (known(type) && (primitive.has(family(type)) || ["list", "map"].includes(family(type)))) {
              error("unresolved-member", `${display(type)} has no portable member ${parts[k]}.`, text);
            }
            return {};
          }
          const found = findMember(type, parts[k]);
          if (found?.unknown) return {};
          if (!found) {
            error("unresolved-member", `${type} has no member ${parts[k]}.`, text);
            return {};
          }
          const { member, owner: holder } = found;
          if (!!member.modifiers?.static !== isStatic) {
            error("unresolved-member", `${parts[k]} is ${isStatic ? "an instance" : "a static"} member of ${holder.name}.`, text);
            return {};
          }
          if (!accessible(member, holder)) {
            const level = member.modifiers.private ? "private" : "protected";
            error("inaccessible-member", `${holder.name}.${parts[k]} is ${level}.`, text);
            return {};
          }
          if (bareField(member) && !(write && k === parts.length - 1)) {
            error("untyped-field-read", `${holder.name}.${parts[k]} has neither a type nor an initial value, so TypeScript reads undefined and Python has no attribute. Give it a type and assign it in the constructor, or give it a value.`, text);
          }
          last = { member, holder, static: isStatic };
          isStatic = false;
          type = member.kind === "property" ? fieldType(member) : undefined;
          if (isAccessor(member)) {
            const { getter, setter } = accessorPair(holder, parts[k]);
            last.accessor = { getter, setter };
            if (!(write && k === parts.length - 1) && !getter) {
              error("unresolved-member", `${holder.name}.${parts[k]} has a setter but no getter, so TypeScript reads undefined. Add a getter.`, text);
              return {};
            }
            type = getter ? callResult(getter, text) : setter.params?.[0]?.type;
          }
          if (member.kind === "method" && k < parts.length - 1) return {};
        }
        return { ...last, type };
      }
      // LIRA-86: parameter types a lambda takes from the call it is passed to.
      let lambdaContext = null;
      function callback(arg, params, what) {
        lambdaContext = arg?.kind === "lambda" ? params : null;
        const t = expression(arg);
        lambdaContext = null;
        if (family(t) !== "function") {
          if (known(t)) error("argument-type-mismatch", `${what} expects a function, got ${display(t)}.`);
          return;
        }
        if (t.params.length !== params.length) {
          error("argument-count-mismatch", `${what} passes ${params.length} argument${params.length === 1 ? "" : "s"} to its callback, which takes ${t.params.length}. TypeScript would also pass the position and the list.`);
          return;
        }
        params.forEach((p, k) => {
          if (mismatch(t.params[k], p)) error("argument-type-mismatch", `The callback of ${what} takes ${display(t.params[k])}, but receives ${display(p)}.`);
        });
        return t.returns;
      }
      // Standard calls are recorded by their callee: a call statement is
      // checked and emitted as a copy of the node, but shares its callee.
      // LIRA-86 part 2 (D081): the receiver of a member call such as s.trim().
      function callReceiver(e) {
        const parts = e.callee.parts;
        if (parts.length === 2) return { type: bindingType(lookup(parts[0])) };
        return memberPath(parts.slice(0, -1), false, e.callee);
      }
      // Standard members of strings, lists and numbers, and Math and Number
      // functions. Returns undefined when the call is not one of them.
      function standardCall(e) {
        const parts = e.callee.parts, method = parts[parts.length - 1], what = parts.join(".");
        let spec, receiver, kind;
        if (parts.length === 2 && STD_STATICS[parts[0]] && !resolve(parts[0])) {
          spec = STD_STATICS[parts[0]][method];
          if (!spec) {
            error("unresolved-member", `${parts[0]} has no portable member ${method}.`, what);
            e.args.forEach(expression);
            return { type: undefined };
          }
        } else {
          if (!STD_NAMES.has(method)) return;
          const found = callReceiver(e);
          receiver = found.type;
          // An unknown receiver was already reported (or is external); do not
          // resolve the path a second time.
          if (!known(receiver)) { e.args.forEach(expression); return { type: undefined }; }
          if (found.length && STD_METHODS[family(nonNull(receiver))]?.[method]) {
            error("unsupported-member-value", `Read ${parts.slice(0, -1).join(".")} into a constant before calling ${method} on it.`, what);
            e.args.forEach(expression);
            return { type: undefined };
          }
          return standardMethod(e, receiver, method, parts.slice(0, -1).join("."), e.callee);
        }
        stdCalls?.set(e.callee, { helper: spec.helper, static: true });
        notAsync(e);
        return standardArgs(e, spec, what);
      }
      // LIRA-86 part 2, LIRA-29: a standard method of a known receiver type.
      // `key` records the helper for the emitter (the callee of a path call,
      // the node itself for a chained call).
      function standardMethod(e, receiver, method, receiverText, key) {
        const kind = family(nonNull(receiver)), spec = STD_METHODS[kind]?.[method];
        if (!spec) return;
        const what = receiverText + "." + method;
        if (isNullable(receiver)) error("nullable-access", `${receiverText} can be null. Check it with != null before calling ${method}.`, what);
        stdCalls?.set(key, { helper: spec.helper, static: false });
        notAsync(e);
        return standardArgs(e, spec, what, receiver, kind, method);
      }
      function standardArgs(e, spec, what, receiver, kind, method) {
        const element = nonNull(receiver)?.element;
        const actual = e.args.map(expression);
        if (spec.rest) {
          actual.forEach((t, k) => {
            if (known(t) && t !== "number") error("argument-type-mismatch", `Argument ${k + 1} of ${what} must be a number, got ${display(t)}.`);
          });
        } else {
          const min = spec.args.length - (spec.optional ?? 0);
          if (actual.length < min || actual.length > spec.args.length) {
            const count = min === spec.args.length ? `${min}` : `${min} or ${spec.args.length}`;
            error("argument-count-mismatch", `${what} expects ${count} argument${spec.args.length === 1 ? "" : "s"}, got ${actual.length}.`);
          }
          actual.forEach((t, k) => {
            if (k >= spec.args.length) return;
            const expected = spec.args[k] === "element" ? element : spec.args[k];
            if (known(expected) && known(t) && (mismatch(expected, t) || (isNullable(t) && !isNullable(expected)))) {
              error("argument-type-mismatch", `Argument ${k + 1} of ${what} must be ${display(expected)}, got ${display(t)}.`);
            }
          });
        }
        // join and includes compare or format elements; only text joins and
        // only primitive values compare the same way in both targets.
        if (kind === "list" && ["join", "includes"].includes(method) && !known(element)) {
          error("unknown-element-type", `${what} needs a list whose element type is known. Give the list a type such as list[string].`);
        } else if (kind === "list" && method === "join" && element !== "string") {
          error("argument-type-mismatch", `${what} joins text only, got ${display(receiver)}. TypeScript and Python format other values differently.`);
        }
        if (kind === "list" && method === "includes" && known(element) && !primitive.has(family(nonNull(element)) ?? "null")) {
          error("comparison-type-mismatch", `${what} on ${display(receiver)} compares identity in TypeScript and contents in Python.`);
        }
        return { type: spec.returns === "receiver" ? nonNull(receiver) : spec.returns };
      }
      // LIRA-86: map, filter, some, every and reduce on lists, called with a
      // callback of exactly the arity Lira passes. Returns undefined when the
      // receiver is not known to be a list.
      function listMethod(e) {
        const parts = e.callee.parts, method = parts[parts.length - 1];
        if (!LIST_CALLBACKS.has(method)) return;
        const receiver = callReceiver(e).type;
        if (!known(receiver)) { e.args.forEach(expression); return { type: undefined }; }
        return listCallback(e, receiver, method, parts.slice(0, -1).join("."), e.callee);
      }
      function listCallback(e, receiver, method, receiverText, key) {
        if (family(nonNull(receiver)) !== "list") return;
        const what = receiverText + "." + method;
        if (isNullable(receiver)) error("nullable-access", `${receiverText} can be null. Check it with != null before calling ${method}.`, what);
        listCalls?.set(key, method);
        notAsync(e);
        const element = nonNull(receiver).element;
        const count = method === "reduce" ? 2 : 1;
        if (e.args.length !== count) {
          error("argument-count-mismatch", `${what} expects ${count} argument${count === 1 ? "" : "s"}${method === "reduce" ? " (a callback and a start value)" : ""}, got ${e.args.length}.`);
          // Still type the callback, so its parameters are not reported twice.
          e.args.forEach((a, k) => k === 0 ? callback(a, method === "reduce" ? [undefined, element] : [element], what) : expression(a));
          return { type: undefined };
        }
        if (method === "reduce") {
          const start = expression(e.args[1]);
          const result = callback(e.args[0], [start, element], what);
          if (known(start) && mismatch(start, result)) error("argument-type-mismatch", `The callback of ${what} returns ${display(result)}, but the start value is ${display(start)}.`);
          return { type: start };
        }
        const result = callback(e.args[0], [element], what);
        if (method === "map") {
          if (result === "void") error("argument-type-mismatch", `The callback of ${what} must produce a value.`);
          return { type: { kind: "list", ...(known(result) && result !== "void" ? { element: result } : {}) } };
        }
        // TypeScript tests the callback result for truthiness; only booleans agree.
        if (known(result) && result !== "boolean") error("condition-type-mismatch", `The callback of ${what} must return a boolean, got ${display(result)}.`);
        return { type: method === "filter" ? nonNull(receiver) : "boolean" };
      }
      // LIRA-29 (D087): a method called on a computed receiver, such as
      // s.trim().toLowerCase() or (a * b).toFixed(2). The receiver runs once.
      function invoke(e) {
        const receiver = expression(e.receiver);
        const text = e.receiver.kind === "call" || e.receiver.kind === "invoke" ? `${describeCall(e.receiver)}` : "(...)";
        const what = text + "." + e.name;
        if (!known(receiver)) { e.args.forEach(expression); return; }
        const standard = standardMethod(e, receiver, e.name, text, e) ?? listCallback(e, receiver, e.name, text, e);
        if (standard) return standard.type;
        const type = expand(nonNull(receiver));
        if (isNullable(receiver)) error("nullable-access", `${text} can be null. Check it with != null before calling ${e.name}.`, what);
        if (typeof type === "string" && types.has(type)) {
          const found = findMember(type, e.name);
          if (found?.unknown) { e.args.forEach(expression); return; }
          const member = found?.member;
          if (!member || member.modifiers?.static || member.kind !== "method") {
            error(member ? "invalid-call" : "unresolved-member", member ? `${type}.${e.name} is not an instance method.` : `${type} has no member ${e.name}.`, e.name);
            e.args.forEach(expression);
            return;
          }
          if (!accessible(member, found.owner)) {
            error("inaccessible-member", `${found.owner.name}.${e.name} is ${member.modifiers.private ? "private" : "protected"}.`, e.name);
          }
          checkArgs(member.params ?? [], e.args, what);
          return callResult(member, what, e);
        }
        if (known(type)) error("unresolved-member", `${display(type)} has no portable member ${e.name}.`, e.name);
        e.args.forEach(expression);
      }
      const describeCall = c => c.kind === "invoke" ? describeCall(c.receiver) + "." + c.name + "()" : (c.callee.kind === "ref" ? c.callee.name : c.callee.parts.join(".")) + "()";
      function checkArgs(params, args, what) {
        const actual = args.map(expression);
        if (!params) return;
        if (params.length !== args.length) {
          error("argument-count-mismatch", `${what} expects ${params.length} argument${params.length === 1 ? "" : "s"}, got ${args.length}.`);
          return;
        }
        params.forEach((p, k) => {
          if (mismatch(p.type, actual[k])) {
            error("argument-type-mismatch", `Argument ${p.name} of ${what} expects ${display(p.type)}, got ${display(actual[k])}.`);
          }
        });
      }
      // LIRA-31 (D082): the call an enclosing await suspends on, and whether
      // its callee turned out to be async (undefined while unknown).
      let awaiting = null;
      const awaitedBy = e => awaiting && awaiting.callee === (e.callee ?? e) ? awaiting : null;
      const notAsync = e => { const a = awaitedBy(e); if (a) a.async = false; };
      function awaitCall(call) {
        const what = call.kind === "invoke" ? call.name : call.callee.kind === "ref" ? call.callee.name : call.callee.parts.join(".");
        if (!fn?.modifiers?.async || scopes.some(scope => scope.lambda)) {
          error("invalid-await", `await is only allowed in the body of an async function or method${scopes.some(scope => scope.lambda) ? ", not in a lambda" : ""}.`, "await");
        }
        const saved = awaiting;
        const mine = awaiting = { callee: call.callee ?? call, async: undefined };
        let type;
        try { type = expression(call); } finally { awaiting = saved; }
        if (mine.async === false) error("invalid-await", `${what} is not async. TypeScript would await the plain value, but Python can only await an async call.`, what);
        return type;
      }
      // D089: call super.name(...) runs the base class method on this. Python's
      // super() needs the method's own receiver, so not in lambdas or static methods.
      function superCall(e) {
        const parts = e.callee.parts, what = parts.join(".");
        const fail = message => { error("invalid-super-call", message, what); e.args.forEach(expression); };
        if (parts.length !== 2) return fail(`${what} is not supported. Call a base method directly: call super.name(...).`);
        if (!members || !owner?.extends || !fn || fn.kind === "constructor") return fail(`call ${what}(...) is only allowed in a method or accessor of a derived class.`);
        if (inStatic) return fail(`call ${what}(...) is not supported in a static method: Python's super() needs an instance.`);
        if (scopes.some(scope => scope.lambda)) return fail(`call ${what}(...) is not supported in a lambda: Python's super() would not find the receiver.`);
        const found = findMember(owner.extends, parts[1]);
        if (found?.unknown) { e.args.forEach(expression); return; }
        if (!found || found.member.kind !== "method" || found.member.modifiers?.static) {
          return fail(`${owner.extends} has no instance method ${parts[1]} to call through super.`);
        }
        if (found.member.body === null || found.member.body === undefined) {
          return fail(`${found.owner.name}.${parts[1]} is abstract, so super has no implementation to call.`);
        }
        if (!accessible(found.member, found.owner)) return fail(`${found.owner.name}.${parts[1]} is private.`);
        checkArgs(found.member.params ?? [], e.args, what);
        return callResult(found.member, what, e);
      }
      // D091: infer each type parameter from the argument types, then check
      // the arguments and the result with the inferred types.
      function genericCall(called, e) {
        const what = e.callee.name;
        const actual = e.args.map(expression);
        if (called.params.length !== e.args.length) {
          error("argument-count-mismatch", `${what} expects ${called.params.length} argument${called.params.length === 1 ? "" : "s"}, got ${e.args.length}.`);
          return;
        }
        const args = new Map();
        let conflict = null;
        const unify = (p, a) => {
          if (!p || !known(a)) return;
          if (typeof p === "string") {
            if (!called.typeParams.includes(p)) return;
            if (args.has(p) && !sameType(args.get(p), a)) conflict ??= `${p} would be both ${display(args.get(p))} and ${display(a)}`;
            else args.set(p, a);
            return;
          }
          a = expand(a);
          if (p.kind === "nullable") {
            if (a === "null") return;
            return unify(p.inner, a.kind === "nullable" ? a.inner : a);
          }
          if (p.kind !== a.kind) return;
          if (p.kind === "list") unify(p.element, a.element);
          if (p.kind === "map") { unify(p.key, a.key); unify(p.value, a.value); }
          if (p.kind === "function" && p.params.length === a.params.length) {
            p.params.forEach((x, k) => unify(x, a.params[k]));
            unify(p.returns, a.returns);
          }
          if (p.kind === "record") for (const f of p.fields) unify(f.type, a.fields.find(g => g.name === f.name)?.type);
        };
        called.params.forEach((p, k) => unify(p.type, actual[k]));
        if (conflict) {
          error("argument-type-mismatch", `${what}: ${conflict}. TypeScript would infer a union Lira cannot express.`);
          return;
        }
        const missing = called.typeParams.filter(t => !args.has(t) || !complete(args.get(t)));
        if (missing.length) {
          if (actual.every(known)) error("uninferable-type-argument", `Cannot infer ${missing.join(", ")} for ${what} from its arguments. Give them known element types.`, what);
          return;
        }
        called.params.forEach((p, k) => {
          const expected = substitute(p.type, args);
          if (mismatch(expected, actual[k])) {
            error("argument-type-mismatch", `Argument ${p.name} of ${what} expects ${display(expected)}, got ${display(actual[k])}.`);
          }
        });
        const result = callResult(called, what, e);
        return result && substitute(result, args);
      }
      function callResult(callable, what, e) {
        if (callable.modifiers?.async) {
          const a = e && awaitedBy(e);
          if (a) a.async = true;
          else {
            error("unsupported-async-call", `${what} is async. Write await call ${what}(...): without await, Python would never run the call.`);
            return;
          }
        } else if (e) notAsync(e);
        const decl = callable.decl ?? callable;
        if (decl.returns !== null) return callable.returns ?? "void";
        if (!inference?.results.has(decl)) {
          const rec = fn && inferring.get(fn);
          if (rec) rec.pending = true;
          return;
        }
        const result = inference.results.get(decl);
        return result === UNKNOWN ? undefined : result;
      }
      function condition(e, where) {
        const type = expression(e);
        if (family(nonNull(type)) === "record") {
          error("condition-type-mismatch", `${where} uses a ${display(type)} as a condition. Lira only tests booleans; compare it with null explicitly.`);
        }
        if (["list", "map"].includes(family(nonNull(type)))) {
          error("condition-type-mismatch", `${where} uses a ${display(type)} as a condition. Empty collections are true in TypeScript and false in Python. Compare explicitly.`);
        }
        // D091: a type parameter may stand for a list, a number or a record.
        if (isTypeParam(nonNull(type))) {
          error("condition-type-mismatch", `${where} uses a value of the type parameter ${nonNull(type)} as a condition. Its truth differs between the targets for lists and numbers. Compare explicitly.`);
        }
        // NaN is falsy in TypeScript and truthy in Python (D064).
        if (family(nonNull(type)) === "number") {
          error("condition-type-mismatch", `${where} uses a ${display(type)} as a condition. NaN is false in TypeScript and true in Python. Compare explicitly, for example x != 0.`);
        }
        return type;
      }
      // LIRA-87: record the checked type of every expression for facts.
      function expression(e) {
        const type = typeOf(e);
        if (e && exprTypes && known(type)) exprTypes.set(e, type);
        return type;
      }
      function typeOf(e) {
        if (!e) return;
        switch (e.kind) {
          case "literal": return e.type;
          case "lambda": {
            if (!e.expression) {
              error("unsupported-lambda", "Lira lambdas have one expression as their body.");
              return;
            }
            const params = new Map();
            const context = lambdaContext;
            lambdaContext = null;
            const types = e.params.map((p, k) => p.type ?? context?.[k]);
            e.params.forEach((p, k) => {
              reserved(p.name, node, path);
              checkTypeNames(p.type, node, path);
              if (p.type === null && !context) error("unsupported-lambda", `Give lambda parameter ${p.name} a type. Only list callbacks such as map take it from their call.`, p.name);
              declare(params, p.name, { kind: "parameter", type: types[k] }, node, path);
            });
            params.lambda = { node, path };
            scopes.push(params);
            let result;
            try { result = expression(e.expression); } finally { scopes.pop(); }
            if (result === "void") error("unsupported-lambda", "A lambda must produce a value; call the function directly instead.");
            if (e.returns !== null && mismatch(e.returns, result)) {
              error("return-type-mismatch", `The lambda returns ${display(result)}, but its result type is ${display(e.returns)}.`);
            }
            return { kind: "function", params: types, returns: e.returns ?? result };
          }
          case "ref": {
            const b = lookup(e.name);
            if (b?.kind === "receiver") { earlyThis("uses this as a value"); return owner.name; }
            if (b?.kind === "function" && b.typeParams?.length) {
              error("unsupported-generic", `${e.name} is generic and can only be called, not used as a value.`, e.name);
              return;
            }
            return bindingType(b);
          }
          case "member": {
            const { member, type } = memberPath(e.parts, false, e);
            if (member?.kind === "method") {
              error("unsupported-member-value", `${e.parts.join(".")} is a method. Call it with call.`, e.parts.join("."));
              return;
            }
            return type;
          }
          case "list": {
            const items = e.elements.map(expression);
            if (!items.length || !items.every(known)) return { kind: "list" };
            // LIRA-67: all items share one base type; null items make it
            // nullable. Anything else has no portable element type.
            const bases = items.map(nonNull).filter(known);
            if (!bases.length) return { kind: "list", element: "null" };
            if (!bases.every(t => !mismatch(bases[0], t) && !mismatch(t, bases[0]))) {
              error("mixed-list", `List items have different types (${items.map(display).join(", ")}). Use one element type.`);
              return { kind: "list" };
            }
            const nullable = items.some(t => t === "null" || isNullable(t));
            return { kind: "list", element: nullable && !isNullable(bases[0]) ? { kind: "nullable", inner: bases[0] } : bases[0] };
          }
          case "map": return { kind: "map" };
          case "index": {
            const type = expression(e.target);
            indexed.set(e, type);
            const index = expression(e.index);
            if (isNullable(type)) {
              error("nullable-access", "Indexed value can be null. Check it with != null first.");
              return;
            }
            const f = family(type);
            if (isTypeParam(type)) {
              error("index-type-mismatch", `A value of the type parameter ${type} cannot be indexed.`);
              return;
            }
            if (f === "list" || f === "string") {
              // D069: only list and string positions go through _lira_index; map keys stay values.
              indexTypes?.set(e, index);
              positions?.set(e, f);
              if (known(index) && index !== "number") error("index-type-mismatch", `${display(type)} index must be a number, got ${display(index)}.`);
              const literal = e.index.kind === "literal" ? e.index.value
                : e.index.kind === "unary" && e.index.op === "-" && e.index.expr.kind === "literal" ? -e.index.expr.value : null;
              if (typeof literal === "number" && (literal < 0 || !Number.isInteger(literal))) {
                error("invalid-index", `Index ${literal} is not a non-negative integer. TypeScript and Python disagree on its meaning.`);
              }
              return f === "string" ? "string" : type.element;
            }
            if (f === "map") {
              if (mismatch(type.key, index)) error("index-type-mismatch", `Map key must be ${display(type.key)}, got ${display(index)}.`);
              return type.value;
            }
            if (known(type) && type !== undefined && (primitive.has(f) || types.has(f))) {
              error("index-type-mismatch", `${display(type)} cannot be indexed.`);
            }
            return;
          }
          case "unary": {
            if (e.op === "not") {
              condition(e.expr, "not");
              return "boolean";
            }
            const t = expression(e.expr);
            if (known(t) && t !== "number") error("operand-type-mismatch", `Unary - expects a number, got ${display(t)}.`);
            return "number";
          }
          case "record": {
            // LIRA-84: a record literal; TypeScript object, Python dict.
            const names = e.fields.map(f => f.name);
            if (new Set(names).size !== names.length) error("duplicate-field", "A record literal names each field once.");
            if (names.includes("__proto__")) error("reserved-name", "__proto__ sets the prototype in TypeScript and cannot be a field.");
            return { kind: "record", fields: e.fields.map(f => ({ name: f.name, type: expression(f.value) })) };
          }
          case "template": {
            // LIRA-83, D074: text parts and String(v) of numbers and booleans.
            let previous = false;
            e.parts.forEach(part => {
              const t = expression(part);
              const literal = part?.kind === "literal" && part.type === "string";
              if (literal && (part.value === "" || previous)) {
                error("template-form", "A template has no empty or adjacent text parts. Join them into one string.");
              }
              previous = literal;
              if (!["string", "number", "boolean"].includes(t)) {
                error("template-part-type", `A template part must be a string, number or boolean, got ${known(t) ? display(t) : "an unknown type"}. TypeScript and Python format other values differently.`);
              } else if (t !== "string") textTypes?.set(part, t);
            });
            return "string";
          }
          case "await": return awaitCall(e.expr);
          case "invoke": return invoke(e);
          case "conditional": {
            // LIRA-83: both targets evaluate the condition, then one branch.
            condition(e.condition, "if ... then ... else");
            const a = expression(e.then), b = expression(e.else);
            if (!known(a) || !known(b)) return;
            const l = nonNull(a), r = nonNull(b);
            if (!l && !r) return "null";
            if (!l || !r) return { kind: "nullable", inner: l ?? r };
            if (mismatch(l, r) || mismatch(r, l)) {
              error("operand-type-mismatch", `Both branches of if ... then ... else need the same type, got ${display(a)} and ${display(b)}.`);
              return;
            }
            return isNullable(a) || isNullable(b) ? { kind: "nullable", inner: l } : l;
          }
          case "binary": {
            if (e.op === "and" || e.op === "or") {
              const left = condition(e.left, e.op), right = condition(e.right, e.op);
              if (!known(left) || !known(right)) return;
              // LIRA-68: and/or return one of their operands in both targets,
              // so the operands must share a base type.
              const l = nonNull(left), r = nonNull(right);
              if (!l) return e.op === "or" ? right : "null";
              if (!r) return e.op === "or" ? (isNullable(left) ? left : { kind: "nullable", inner: l }) : { kind: "nullable", inner: l };
              if (mismatch(l, r) || mismatch(r, l)) {
                error("operand-type-mismatch", `${e.op} returns one of its operands, so both need the same type, got ${display(left)} and ${display(right)}.`);
                return;
              }
              // `a or b` is b when a is falsy; `a and b` is a when a is falsy.
              const nullable = e.op === "or" ? isNullable(right) : isNullable(left) || isNullable(right);
              return nullable ? { kind: "nullable", inner: l } : l;
            }
            const left = expression(e.left), right = expression(e.right);
            const l = nonNull(left), r = nonNull(right);
            const both = known(left) && known(right);
            if (e.op === "==" || e.op === "!=") {
              // LIRA-60: version 1 documents were written when == meant loose
              // TypeScript equality. It equals strict equality only when both
              // operand types are known, so nothing can coerce.
              if (legacyEquality && !both) {
                error("legacy-equality", `${e.op} meant loose equality in IR version 1 and its operand types are unknown here. Re-save the document as version 2 after checking the comparison.`);
              }
              // A null check on a nullable collection is the same in both targets.
              if (left !== "null" && right !== "null" && (isTypeParam(l) || isTypeParam(r))) {
                error("comparison-type-mismatch", `${e.op} on a value of a type parameter could compare lists or records, which TypeScript compares by identity and Python by contents.`);
              } else if (left !== "null" && right !== "null" && (["list", "map", "record"].includes(family(l)) || ["list", "map", "record"].includes(family(r)))) {
                error("comparison-type-mismatch", `${e.op} on collections and records compares identity in TypeScript and contents in Python.`);
              } else if (both && left !== "null" && right !== "null" && l && r && family(l) !== family(r) &&
                  (primitive.has(family(l)) || primitive.has(family(r)))) {
                error("comparison-type-mismatch", `Cannot compare ${display(left)} with ${display(right)}.`);
              }
              return "boolean";
            }
            if (both && (isNullable(left) || isNullable(right) || left === "null" || right === "null")) {
              error("operand-type-mismatch", `${e.op} cannot use a value that can be null.`);
            }
            if (ordering.has(e.op)) {
              // LIRA-79: string order differs between the runtimes; record the operand types.
              orderTypes?.set(e, l === r && (l === "number" || l === "string") ? l : undefined);
              if (both && !((l === "number" && r === "number") || (l === "string" && r === "string"))) {
                error("operand-type-mismatch", `${e.op} expects two numbers or two strings, got ${display(left)} and ${display(right)}.`);
              }
              return "boolean";
            }
            if (e.op === "+") {
              if (l === "string" && r === "string") return "string";
              if (l === "number" && r === "number") return "number";
              // LIRA-83, D074: text plus a number or boolean formats it as String(v) does.
              const text = t => ["string", "number", "boolean"].includes(t);
              if (both && (l === "string") !== (r === "string") && text(l) && text(r)) {
                textTypes?.set(l === "string" ? e.right : e.left, l === "string" ? r : l);
                return "string";
              }
              if ((known(l) && l !== "string" && l !== "number") || (known(r) && r !== "string" && r !== "number") ||
                  (both && l !== r)) {
                error("operand-type-mismatch", `+ expects two numbers or two strings, got ${display(left)} and ${display(right)}. Python cannot add them.`);
              }
              return l === "string" || r === "string" ? "string" : l === "number" || r === "number" ? "number" : undefined;
            }
            if (arithmetic.has(e.op)) {
              for (const t of [l, r]) {
                if (known(t) && t !== "number") {
                  error("operand-type-mismatch", `${e.op} expects numbers, got ${display(left)} and ${display(right)}.`);
                  break;
                }
              }
              return "number";
            }
            return;
          }
          case "construct": {
            const target = lookup(e.type);
            const type = types.get(e.type);
            if (target && type?.kind === "interface") {
              error("invalid-construct", `${e.type} is an interface and cannot be constructed.`, e.type);
              e.args.forEach(expression);
              return e.type;
            }
            if (target && type && target.kind !== "class" && target.kind !== "import") {
              error("invalid-construct", `${e.type} is not a class.`, e.type);
            }
            if (type?.modifiers?.abstract) {
              error("abstract-instantiation", `${e.type} is abstract and cannot be constructed.`, e.type);
            }
            if (!type) { e.args.forEach(expression); return target ? e.type : undefined; }
            const ctor = constructorOf(e.type);
            if (ctor.unknown) e.args.forEach(expression);
            else {
              if (ctor.member.modifiers?.private && owner?.name !== ctor.owner?.name) {
                error("inaccessible-member", `The constructor of ${e.type} is private.`, e.type);
              }
              checkArgs(ctor.member.params ?? [], e.args, "construct " + e.type);
            }
            return e.type;
          }
          case "call": {
            const builtin = e.callee.kind === "ref" && !e.callee.ordinary && ["print", "append"].includes(e.callee.name);
            if (builtin) {
              const args = e.args.map(expression);
              if (e.callee.name === "append" && args.length === 2) {
                const list = args[0];
                if (known(list) && family(list) !== "list") {
                  error("argument-type-mismatch", `append expects a list, got ${display(list)}.`);
                } else if (list?.element && mismatch(list.element, args[1])) {
                  error("argument-type-mismatch", `append to ${display(list)} expects ${display(list.element)}, got ${display(args[1])}.`);
                }
              }
              notAsync(e);
              if (e.callee.name === "print" && args.length === 1) printTypes?.set(e.args[0], args[0]);
              if (e.callee.name === "print" && args.length === 1 && known(args[0]) &&
                  !["string", "number", "boolean"].includes(args[0])) {
                error("unsupported-print", `print accepts a string, number or boolean, got ${display(args[0])}. TypeScript and Python format other values differently.`);
              }
              return "void";
            }
            if (e.callee.kind === "ref") {
              const called = lookup(e.callee.name);
              if (!called) { e.args.forEach(expression); return; }
              if (called.kind === "function" && called.typeParams?.length) return genericCall(called, e);
              if (called.kind === "function") {
                checkArgs(called.params, e.args, e.callee.name);
                return callResult(called, e.callee.name, e);
              }
              const fnType = bindingType(called);
              if (family(fnType) === "function" && called.kind !== "class" && called.kind !== "interface") {
                // Lambdas and function values are never async.
                notAsync(e);
                checkArgs(fnType.params.map((type, k) => ({ name: "#" + (k + 1), type })), e.args, e.callee.name);
                return fnType.returns;
              }
              if (["class", "interface", "variable", "constant", "parameter", "loop binding"].includes(called.kind)) {
                if (called.kind === "class" || called.kind === "interface") {
                  error("invalid-call", `${e.callee.name} is a type. Use construct ${e.callee.name}(...).`, e.callee.name);
                } else if (known(bindingType(called))) {
                  error("invalid-call", `${e.callee.name} is not callable.`, e.callee.name);
                }
              }
              e.args.forEach(expression);
              return;
            }
            if (e.callee.parts[0] === "super") return superCall(e);
            const standard = standardCall(e);
            if (standard) return standard.type;
            const listed = listMethod(e);
            if (listed) return listed.type;
            const { member, record } = memberPath(e.callee.parts, false, e.callee);
            const what = e.callee.parts.join(".");
            if (record) {
              error("invalid-call", `${what} is a record field. Read it into a local function first.`, what);
              e.args.forEach(expression);
              return;
            }
            if (!member) { e.args.forEach(expression); return; }
            if (member.kind !== "method") {
              error("invalid-call", `${what} is a ${member.kind}, not a method.`, what);
              e.args.forEach(expression);
              return;
            }
            checkArgs(member.params ?? [], e.args, what);
            return callResult(member, what, e);
          }
        }
      }
      function checkWrite(name, expected, actual) {
        if (mismatch(expected, actual)) error("assignment-type-mismatch",
          `Assignment to ${name} expected ${display(expected)}, got ${display(actual)}.`, name);
      }

      if (node.op === "define" && node.kind === "type") {
        // LIRA-84: a named record type; checked once, never a value.
        checkTypeNames(node.type, node, path);
        if (recursiveAlias(node.name, node.type)) error("recursive-type", `${node.name} contains itself. Recursive record types are not supported yet.`, node.name);
      } else if (node.op === "define") {
        if (node.members) {
          const fields = new Map();
          // D088: a getter and a setter of the same name form one accessor.
          node.members.forEach((m, j) => {
            if (isAccessor(m) && isAccessor(fields.get(m.name)) && fields.get(m.name).kind !== m.kind) return;
            declare(fields, m.name, m, m, path + "/members/" + j);
          });
          visit(node.members, path + "/members", scopes, null, fields, node);
          if (node.kind === "class") {
            const hasConstructor = node.members.some(m => m.kind === "constructor");
            node.members.forEach((m, j) => {
              if (needsInit(m) && (m.modifiers?.static || !hasConstructor)) {
                report(m, path + "/members/" + j, "uninitialized-field", `${node.name}.${m.name} has no initial value${m.modifiers?.static ? "" : " and no constructor assigns it"}. TypeScript would leave it undefined and Python would have no attribute.`, m.name);
              }
            });
          }
        } else if (node.params) {
          const savedScope = typeScope;
          if (node.typeParams) typeScope = new Set([...typeScope, ...node.typeParams]);
          const params = new Map();
          for (const p of node.params) declare(params, p.name, { kind: "parameter", type: p.type }, node, path);
          if (node.body) {
            if (node.returns === null) inferring.set(node, { values: [], pending: false });
            flow.assigned = new Set();
            visit(node.body, path + "/body", [...scopes, params], node, members, owner);
            if (node.kind === "constructor" && !exits(node.body)) fieldsAssigned(owner, error);
            if (node.returns === null) settle(node, error);
            const returns = node.returns;
            if (returns && returns !== "void" && node.kind !== "constructor" && !exits(node.body)) {
              error("missing-return", `${node.name} must return ${display(returns)} on every path.`, node.name);
            }
          }
          typeScope = savedScope;
        } else {
          const actual = expression(node.init);
          if (node.init && (node.init.kind === "call" || node.init.kind === "await") && actual === "void") {
            error("assignment-type-mismatch", `${node.name} cannot store the result of a call that returns nothing.`, node.name);
          }
          checkWrite(node.name, node.type, actual);
          const empty = node.init?.kind === "map" || (node.init?.kind === "list" && !node.init.elements.length);
          if (empty && !node.type) {
            const kind = node.init.kind;
            error("untyped-empty-collection", `${node.name} starts as an empty ${kind}, so TypeScript cannot know its ${kind === "map" ? "value" : "element"} type. Write it, for example ${node.name}: ${kind === "map" ? "map[string, number]" : "list[number]"}.`, node.name);
          }
          if (!fn && !members && !node.init) {
            error("missing-initializer", `Module ${node.kind} ${node.name} needs an initial value. TypeScript would start with undefined and Python with None.`, node.name);
          }
          if (fn) {
            if (current.get(node.name)?.pending === node) {
              const entry = { ...node, type: node.type ?? actual };
              if (!node.init) entry.needsInit = node;
              if (isNullable(node.type) && known(actual) && actual !== "null" && !isNullable(actual)) entry.narrowed = node.type.inner;
              current.set(node.name, entry);
            }
          } else if (!members && !node.type) globals.get(node.name).type = actual;
          else if (members && !node.type && known(actual) && actual !== "null") inferredFields.set(node, actual);
        }
      } else if (node.op === "return") {
        if (scopes.some(scope => scope.finally)) error("unsupported-finally-exit", "return cannot leave a finally block: it would discard an error or an earlier return. Python 3.14 warns about it.");
        const expected = fn.returns ?? "void";
        const actual = node.value ? expression(node.value) : "void";
        if (fn.returns === null) inferring.get(fn)?.values.push(node.value ? actual : null);
        if (fn.kind === "constructor") fieldsAssigned(owner, error);
        if (fn.returns === null) {
          // inferred: no declared type to compare
        } else if (fn.kind === "constructor" && node.value) {
          error("return-type-mismatch", "A constructor cannot return a value.");
        } else if (mismatch(expected, actual)) error("return-type-mismatch",
          `Return type mismatch in ${fn.name}. Expected ${display(expected)}, got ${display(actual)}.`);
      } else if (node.op === "throw") {
        const t = expression(node.value);
        // LIRA-32: an unknown message could format differently in each target.
        if (t !== "string") error("throw-type-mismatch", `throw expects a string message, got ${display(t)}.`);
      } else if (node.op === "assign" || node.op === "set" || node.op === "update") {
        const target = node.target ?? { kind: "ref", name: node.name };
        if (node.op === "update") {
          if (!["+", "-", "*", "/"].includes(node.operator) || !["ref", "member"].includes(target.kind)) {
            error("unsupported-update", "An update needs +, -, * or / and a name or property target.");
            return;
          }
          // Python spells x /= y as x = _lira_div(x, y), reading the receiver twice.
          if (node.operator === "/" && target.kind === "member" && target.parts.length > 2) {
            error("unsupported-update", "/= on a nested property would read its receiver twice in Python. Use a local.");
          }
        }
        const name = target.name ?? target.parts?.join(".") ?? "index";
        let expected;
        if (target.kind === "member") {
          const { member, type, accessor } = memberPath(target.parts, true, target);
          expected = accessor?.setter ? accessor.setter.params?.[0]?.type : type;
          if (accessor && !accessor.setter) {
            error("immutable-binding", `Cannot assign to ${name}: it has a getter but no setter.`, name);
          } else if (accessor && node.op === "update" && !accessor.getter) {
            error("unresolved-member", `${name} has a setter but no getter, so it cannot be updated.`, name);
          } else if (member && member.kind !== "property" && !accessor) {
            error("immutable-binding", `Cannot assign to ${member.kind} ${name}`, name);
          }
          if (member?.modifiers?.readonly && !(fn.kind === "constructor" && target.parts[0] === "this" && target.parts.length === 2)) {
            error("immutable-binding", "Cannot assign to property " + name, name);
          }
        } else if (target.kind === "index") {
          expected = expression(target);
          // Strings are immutable in both targets (LIRA-66).
          if (family(indexed.get(target)) === "string") error("immutable-binding", "Cannot assign to a string index. Strings are immutable.", name);
        } else {
          const binding = resolve(name);
          expected = binding?.type;
          if (!binding || binding.pending) lookup(name);
        }
        const binding = target.kind === "ref" ? resolve(name) : null;
        if (python && binding?.kind === "variable" && (binding.origin ?? binding) === globals.get(name)) {
          error("unsupported-global-write", "Python requires an explicit global declaration to rebind " + name, name);
        }
        if (binding && !binding.pending && !["variable", "parameter"].includes(binding.kind)) {
          error("immutable-binding", "Cannot assign to " + binding.kind + " " + name, name);
        }
        // LIRA-83: an update reads the target, then evaluates the value.
        const actual = expression(node.op === "update" ? { kind: "binary", op: node.operator, left: target, right: node.value } : node.value);
        checkWrite(name, expected, actual);
        if (binding?.needsInit) flow.assigned.add(binding.needsInit);
        if (target.kind === "member" && inConstructor && target.parts[0] === "this" && target.parts.length === 2) {
          const field = owner.members?.find(m => m.name === target.parts[1] && needsInit(m));
          if (field) flow.assigned.add(field);
        }
        // A write replaces any narrowing. A known non-null value narrows again.
        if (binding && !binding.pending && fn && isNullable(binding.type)) {
          const next = { ...binding, origin: binding.origin ?? binding };
          delete next.narrowed;
          if (known(actual) && actual !== "null" && !isNullable(actual)) next.narrowed = binding.type.inner;
          else {
            // A possibly-null write inside a branch widens the name in every enclosing block.
            for (const scope of scopes) {
              const entry = scope.get(name);
              if (entry?.narrowed !== undefined && (entry.origin ?? entry) === next.origin) {
                const wide = { ...entry };
                delete wide.narrowed;
                scope.set(name, wide);
              }
            }
          }
          current.set(name, next);
        }
      } else if (node.op === "super") {
        if (fn?.kind !== "constructor" || !owner?.extends || i !== 0 || nodes !== fn.body) {
          error("invalid-super-call", "call super(...) is only allowed as the first statement of a derived constructor.");
          node.args.forEach(expression);
        } else {
          const ctor = constructorOf(owner.extends);
          if (ctor.unknown || !types.has(owner.extends)) node.args.forEach(expression);
          else checkArgs(ctor.member.params ?? [], node.args, "super");
        }
      } else if (node.op === "call") expression({ ...node, kind: "call" });
      else if (node.op === "await") awaitCall(node.value);
      else if (node.op === "if") {
        condition(node.condition, "if");
        // x != null narrows x in the then branch; x == null narrows the else
        // branch and, when the then branch always exits, the rest of the block.
        const test = node.condition;
        let narrowName = null, positive = false;
        if (test?.kind === "binary" && (test.op === "==" || test.op === "!=")) {
          const [a, b] = [test.left, test.right];
          const ref = a.kind === "ref" && b.kind === "literal" && b.type === "null" ? a
            : b.kind === "ref" && a.kind === "literal" && a.type === "null" ? b : null;
          if (ref) { narrowName = ref.name; positive = test.op === "!="; }
        }
        const binding = narrowName && resolve(narrowName);
        const narrowable = binding && !binding.pending && isNullable(binding.type);
        const narrowed = () => ({ ...binding, origin: binding.origin ?? binding, narrowed: binding.type.inner });
        const narrowScope = () => narrowable ? new Map([[narrowName, narrowed()]]) : new Map();
        const before = flow.assigned;
        flow.assigned = new Set(before);
        visit(node.then, path + "/then", [...scopes, positive ? narrowScope() : new Map()], fn, members, owner);
        const afterThen = exits(node.then) ? null : flow.assigned;
        flow.assigned = new Set(before);
        const elseScope = positive ? new Map() : narrowScope();
        if (node.else) visit(node.else, path + "/else", [...scopes, elseScope], fn, members, owner);
        const afterElse = node.else && exits(node.else) ? null : flow.assigned;
        // A branch that always exits does not constrain what follows.
        flow.assigned = !afterThen ? afterElse ?? before : !afterElse ? afterThen
          : new Set([...afterThen].filter(x => afterElse.has(x)));
        // The rest of the block only stays narrowed if the else branch did not
        // write a possibly-null value (LIRA-65).
        if (narrowable && !positive && exits(node.then) && fn && elseScope.get(narrowName)?.narrowed !== undefined) {
          current.set(narrowName, narrowed());
        }
      } else if (node.op === "try") {
        // D090: any statement of the try body may be the one that fails, so
        // the catch and finally bodies only rely on what held before it.
        if (!fn) error("invalid-try", "try is only allowed in the body of a function, method, accessor or constructor.");
        widenLoopWrites([node.body, node.catch?.body ?? [], node.finally ?? []], scopes);
        const before = flow.assigned;
        flow.assigned = new Set(before);
        visit(node.body, path + "/body", [...scopes, new Map()], fn, members, owner);
        const afterTry = exits(node.body) ? null : flow.assigned;
        let after = afterTry ?? before;
        if (node.catch) {
          const caught = new Map();
          if(Object.hasOwn(node.catch,"pattern"))error("unsupported-catch-pattern","Native catch patterns require checked TypeScript source.");
          const name = node.catch.name;
          if (name) {
            reserved(name, node, path);
            if (python && resolve(name)) error("unsupported-shadow", "Python cannot preserve catch shadowing of " + name, name);
            caught.set(name, { kind: "caught error" });
          }
          flow.assigned = new Set(before);
          visit(node.catch.body, path + "/catch/body", [...scopes, caught], fn, members, owner);
          const afterCatch = exits(node.catch.body) ? null : flow.assigned;
          after = !afterTry ? afterCatch ?? before : !afterCatch ? afterTry
            : new Set([...afterTry].filter(x => afterCatch.has(x)));
        }
        if (node.finally) {
          flow.assigned = new Set(before);
          visit(node.finally, path + "/finally", [...scopes, Object.assign(new Map(), { finally: true })], fn, members, owner);
          after = new Set([...after, ...flow.assigned]);
        }
        flow.assigned = after;
      } else if (node.op === "break" || node.op === "continue") {
        // D090: Python 3.14 warns when break or continue leaves a finally block.
        const loop = scopes.findLastIndex(scope => scope.loop), fin = scopes.findLastIndex(scope => scope.finally);
        if (fin > loop) error("unsupported-finally-exit", `${node.op} cannot leave a finally block. Python 3.14 warns about it and the result is easy to misread.`);
      } else if (node.op === "while") {
        widenLoopWrites(node.body, scopes);
        condition(node.condition, "while");
        const before = flow.assigned;
        flow.assigned = new Set(before);
        visit(node.body, path + "/body", [...scopes, loopScope(new Map())], fn, members, owner);
        flow.assigned = before; // the body may not run
      } else if (node.op === "for") {
        const iterable = expression(node.iterable);
        widenLoopWrites(node.body, scopes);
        const f = family(iterable);
        if (isNullable(iterable)) error("nullable-access", "The loop collection can be null. Check it with != null first.");
        else if (f === "map") error("unsupported-iteration", "Iterating a map is not portable. TypeScript records are not iterable.");
        else if (known(iterable) && f !== "list" && f !== "string") error("unsupported-iteration", `Cannot iterate ${display(iterable)}.`);
        reserved(node.name, node, path);
        if (python && resolve(node.name)) {
          error("unsupported-shadow", "Python cannot preserve loop shadowing of " + node.name, node.name);
        }
        const loop = new Map([[node.name, { kind: "loop binding", type: f === "string" ? "string" : iterable?.element }]]);
        const before = flow.assigned;
        flow.assigned = new Set(before);
        visit(node.body, path + "/body", [...scopes, loopScope(loop)], fn, members, owner);
        flow.assigned = before; // the loop may not run

      } else if (node.op === "export") {
        for (const item of node.items) {
          // LIRA-103: a re-export names a binding of another module.
          if (typeof node.source !== "string") lookup(item.name);
          if (item.alias) reserved(item.alias, node, path);
        }
      }
    });
  }
  visit(body, "/body", [globals], null, null);
}

export { display as displayType };
