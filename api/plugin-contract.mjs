// LIRA-177: external writer contracts, intentionally bounded. Each revision
// is a fixed catalog, not a renaming of today's evolving general IR. LIRA-208:
// a published revision never changes; more constructs need a successor.
import { parse } from "./index.mjs";
import { equalData } from "../tools/bidirectional/equal.mjs";
import { exchangeVersion } from "../tools/bidirectional/dsl.mjs";
import { issue } from "../tools/bidirectional/issues.mjs";
import { lowerNativeSignedNumbers } from "../tools/bidirectional/native-projections.mjs";
import { keywordsOf } from "../tools/keywords.mjs";
import { freeze, position } from "./plugin-data.mjs";

// Each catalog entry is a contextual variant. Every object rejects additional
// fields; the optional id is derived by the legacy checked DSL reader.
const catalog = freeze({
  module: { required: ["op", "name"], optional: ["id"], op: "module" },
  root: { required: ["module", "body"], optional: [] },
  function: { required: ["op", "kind", "name", "modifiers", "params", "returns", "body"], optional: ["id"], op: "define", kind: "function" },
  modifiers: { required: [], optional: ["export"], export: true },
  parameter: { required: ["name", "type"], optional: [] },
  return: { required: ["op", "value"], optional: ["id"], op: "return" },
  literal: { required: ["kind", "type", "value"], optional: [], types: ["number", "string", "boolean"], valueRule: "typeof(value) === type; finite number and not negative zero" },
  ref: { required: ["kind", "name"], optional: [] },
  binary: { required: ["kind", "op", "left", "right"], optional: [], operators: ["+", "-", "*", "/", "<", ">", "<=", ">=", "and", "or"] },
  primitiveTypes: ["number", "string", "boolean"],
  identifiers: "^[A-Za-z_][\\w]*$",
  semantics: "LIRA portable checked DSL; finite numbers; strict checked bindings; no native, opaque, equality, generic, inferred, import or implicit execution",
  slots: { root: "module and ordered functions", function: "typed primitive parameters, explicit primitive result, ordered value returns", return: "expression", binary: "recursive expressions in left/right", parameter: "primitive type", ref: "checked lexical name", id: "optional input string; reader derives canonical ID" },
});
export const portableV1 = freeze({
  profile: "portable",
  documentVersion: 1,
  revision: "lira.portable.v1.r1",
  features: ["decl.function", "mod.export", "stmt.return", "type.number", "type.string", "type.boolean", "expr.literal.number", "expr.literal.string", "expr.literal.boolean", "expr.ref", ...catalog.binary.operators.map(op => "expr.binary." + op)],
  catalog,
});

// LIRA-208: r1 plus if/else. Adding a revision here is all the host needs.
const catalogR2 = freeze({
  ...catalog,
  if: { required: ["op", "condition", "then", "else"], optional: ["id"], op: "if", elseRule: "ordered statements, or null without an else branch" },
  slots: { ...catalog.slots,
    function: "typed primitive parameters, explicit primitive result, ordered statements that return a value on every path",
    statement: "return or if",
    if: "checked boolean expression in condition; ordered statements in then and else; an else-if is a nested if in else",
  },
});
export const portableV1R2 = freeze({
  ...portableV1,
  revision: "lira.portable.v1.r2",
  features: [...portableV1.features, "stmt.if"],
  catalog: catalogR2,
});

// LIRA-208: r2 plus local variables, constants and assignment.
export const portableV1R3 = freeze({
  ...portableV1R2,
  revision: "lira.portable.v1.r3",
  features: [...portableV1R2.features, "decl.variable", "decl.constant", "stmt.assign"],
  catalog: { ...catalogR2,
    semantics: "LIRA portable checked DSL; finite numbers; strict checked bindings; inferred primitive locals allowed, function parameter and result types explicit; no native, opaque, equality, generic, import or implicit execution",
    variable: { required: ["op", "kind", "name", "modifiers"], optional: ["id", "type", "init"], op: "define", kind: "variable", presenceRule: "type, init or both" },
    constant: { required: ["op", "kind", "name", "modifiers", "init"], optional: ["id", "type"], op: "define", kind: "constant" },
    assign: { required: ["op", "name", "value"], optional: ["id"], op: "assign" },
    localModifiers: { required: [], optional: [] },
    slots: { ...catalogR2.slots,
      statement: "return, if, variable, constant or assign",
      variable: "local to its statement list and the lists nested in it; an inner list may shadow it; primitive type, or the type of init when omitted; assigned on every path before a read",
      constant: "scoped like variable; never assigned",
      assign: "checked name of a parameter or variable in scope; expression of its type",
    },
  },
});

// LIRA-208: r3 plus calls between the functions of the module.
export const portableV1R4 = freeze({
  ...portableV1R3,
  revision: "lira.portable.v1.r4",
  features: [...portableV1R3.features, "expr.call"],
  catalog: { ...portableV1R3.catalog,
    semantics: portableV1R3.catalog.semantics + "; every value has a checked primitive type; a function name occurs only as a callee",
    call: { required: ["kind", "callee", "args"], optional: [], kind: "call" },
    slots: { ...portableV1R3.catalog.slots,
      callee: "ref to a function of this module, declared before or after the call or the calling function itself; never hidden by a parameter or local",
      args: "one expression for each parameter, in order and of its type",
      call: "has the result type of the function",
    },
  },
});

/** Every published revision, oldest first. */
export const contracts = Object.freeze([portableV1, portableV1R2, portableV1R3, portableV1R4]);
const bad = (path, message) => { throw Object.assign(Error(message), { path }); };
function fields(value, spec, path) {
  if (!value || typeof value !== "object" || Array.isArray(value)) bad(path, "Expected an object");
  for (const key of Object.keys(value)) if (!spec.required.includes(key) && !spec.optional.includes(key)) bad(path, "Unsupported field: " + key);
  for (const key of spec.required) if (!Object.hasOwn(value, key)) bad(path, "Missing field: " + key);
  if (Object.hasOwn(value, "id") && typeof value.id !== "string") bad(path + "/id", "Expected derived string id");
}
const list = (value, path, visit) => {
  if (!Array.isArray(value)) bad(path, "Expected an array");
  value.forEach((v, i) => visit(v, path + "/" + i));
};
const identifier = (value, path) => {
  if (typeof value !== "string" || !new RegExp(catalog.identifiers).test(value)) bad(path, "Expected portable identifier");
};
const oneOf = (value, values, path) => {
  if (!values.includes(value)) bad(path, "Unsupported contract variant");
};

/** Match the exact frozen field/variant catalog and derive feature occurrences.
 * Internal to the SDK; this is shape admission, not semantic validation. */
function inventory(ir, { catalog }) {
  const found = [];
  const add = (keyword, path) => found.push({ keyword, path });
  const type = (value, path) => {
    oneOf(value, catalog.primitiveTypes, path);
    add("type." + value, path);
  };
  function expr(value, path) {
    switch (value?.kind) {
      case "literal":
        fields(value, catalog.literal, path);
        oneOf(value.type, catalog.literal.types, path + "/type");
        if (typeof value.value !== value.type || (value.type === "number" && (!Number.isFinite(value.value) || Object.is(value.value, -0)))) bad(path + "/value", "Literal type/value mismatch or nonrepresentable number");
        add("expr.literal." + value.type, path);
        break;
      case "ref":
        fields(value, catalog.ref, path); identifier(value.name, path + "/name");
        add("expr.ref", path); break;
      case "binary":
        fields(value, catalog.binary, path); oneOf(value.op, catalog.binary.operators, path + "/op");
        add("expr.binary." + value.op, path); expr(value.left, path + "/left"); expr(value.right, path + "/right"); break;
      case "call":
        if (!catalog.call) bad(path, "Unsupported expression variant");
        fields(value, catalog.call, path);
        fields(value.callee, catalog.ref, path + "/callee"); oneOf(value.callee.kind, ["ref"], path + "/callee/kind"); identifier(value.callee.name, path + "/callee/name");
        add("expr.call", path); list(value.args, path + "/args", expr); break;
      default: bad(path, "Unsupported expression variant");
    }
  }
  function statement(value, path) {
    if (value?.op === "if" && catalog.if) {
      fields(value, catalog.if, path);
      add("stmt.if", path); expr(value.condition, path + "/condition");
      list(value.then, path + "/then", statement);
      if (value.else !== null) list(value.else, path + "/else", statement);
      return;
    }
    const local = value?.op === "define" && ["variable", "constant"].includes(value.kind) && catalog[value.kind];
    if (local) {
      fields(value, local, path); identifier(value.name, path + "/name");
      fields(value.modifiers, catalog.localModifiers, path + "/modifiers");
      const typed = Object.hasOwn(value, "type"), initialized = Object.hasOwn(value, "init");
      if (!typed && !initialized) bad(path, "A variable needs a type or an initial value");
      add("decl." + value.kind, path);
      if (typed) type(value.type, path + "/type");
      if (initialized) expr(value.init, path + "/init");
      return;
    }
    if (value?.op === "assign" && catalog.assign) {
      fields(value, catalog.assign, path); identifier(value.name, path + "/name");
      add("stmt.assign", path); expr(value.value, path + "/value");
      return;
    }
    fields(value, catalog.return, path);
    oneOf(value.op, ["return"], path + "/op");
    add("stmt.return", path); expr(value.value, path + "/value");
  }
  fields(ir, catalog.root, "");
  fields(ir.module, catalog.module, "/module");
  oneOf(ir.module.op, ["module"], "/module/op");
  identifier(ir.module.name, "/module/name");
  list(ir.body, "/body", (fn, path) => {
    if (catalog[fn?.kind] && fn.kind !== "function") bad(path, `Module-level ${fn.kind} is not part of this contract`);
    fields(fn, catalog.function, path);
    oneOf(fn.op, ["define"], path + "/op"); oneOf(fn.kind, ["function"], path + "/kind");
    identifier(fn.name, path + "/name");
    add("decl.function", path);
    fields(fn.modifiers, catalog.modifiers, path + "/modifiers");
    if (Object.hasOwn(fn.modifiers, "export")) {
      oneOf(fn.modifiers.export, [true], path + "/modifiers/export");
      add("mod.export", path);
    }
    list(fn.params, path + "/params", (p, at) => {
      fields(p, catalog.parameter, at); identifier(p.name, at + "/name"); type(p.type, at + "/type");
    });
    type(fn.returns, path + "/returns");
    list(fn.body, path + "/body", statement);
  });
  return found;
}

// r3 adds write/initialization slots, not a new meaning for older returns or
// conditions. The legacy checker can leave a function reference's value type
// unknown. Independently prove just the new slots from the checked IR's
// lexical declarations and primitive expressions before any writer hook.
// r4 proves every value, so that a function is only ever called.
function primitiveError(ir, contract) {
  if (!contract.features.includes("stmt.assign")) return null;
  const every = contract.features.includes("expr.call");
  const functions = new Map(ir.body.map(fn => [fn.name, fn]));
  const noun = text => every ? text[0].toUpperCase() + text.slice(1) : "Local " + text;
  const primitive = type => catalog.primitiveTypes.includes(type);
  function expr(value, path, scope) {
    if (value.kind === "literal") return value.type;
    if (value.kind === "ref") {
      const binding = scope.get(value.name);
      if (!binding || !primitive(binding.type)) bad(path, `${noun("value")} requires a checked primitive binding: ${value.name}.`);
      return binding.type;
    }
    if (value.kind === "call") {
      const { name } = value.callee, fn = scope.has(name) ? undefined : functions.get(name);
      if (!fn) bad(path + "/callee", `Call requires a function of this module: ${name}.`);
      if (value.args.length !== fn.params.length) bad(path, `Call of ${name} expected ${fn.params.length} arguments, got ${value.args.length}.`);
      value.args.forEach((arg, i) => {
        const actual = expr(arg, `${path}/args/${i}`, scope), expected = fn.params[i].type;
        if (actual !== expected) bad(`${path}/args/${i}`, `Argument ${fn.params[i].name} of ${name} expected ${expected}, got ${actual}.`);
      });
      return fn.returns;
    }
    const left = expr(value.left, path + "/left", scope), right = expr(value.right, path + "/right", scope);
    if (value.op === "+") {
      if (left === "string" || right === "string") return "string";
      if (left === "number" && right === "number") return "number";
    } else if (["-", "*", "/"].includes(value.op)) {
      if (left === "number" && right === "number") return "number";
    } else if (["<", ">", "<=", ">="].includes(value.op)) {
      if (left === right && ["number", "string"].includes(left)) return "boolean";
    } else if (["and", "or"].includes(value.op)) {
      // Checked portable and/or return one of their operands, not a coerced bool.
      if (left === right && ["boolean", "string"].includes(left)) return left;
    }
    bad(path, `${noun("expression")} ${value.op} has incompatible primitive operands: ${left} and ${right}.`);
  }
  function block(body, path, outer, returns, parameters = false) {
    const scope = new Map(outer), declared = new Set(parameters ? outer.keys() : []);
    // The checked DSL's block-local declaration hides its outer namesake
    // throughout the block, before the declaration is reached as well.
    for (const [i, node] of body.entries()) if (node.op === "define") {
      if (declared.has(node.name)) bad(path + "/" + i, `Duplicate local binding: ${node.name}.`);
      declared.add(node.name); scope.set(node.name, { kind: node.kind, type: null });
    }
    for (const [i, node] of body.entries()) {
      const at = path + "/" + i;
      if (node.op === "define") {
        const inferred = Object.hasOwn(node, "init") ? expr(node.init, at + "/init", scope) : undefined;
        if (inferred !== undefined && node.type !== undefined && inferred !== node.type) bad(at + "/init", `Local initializer expected ${node.type}, got ${inferred}.`);
        const type = node.type ?? inferred;
        if (!primitive(type)) bad(at, `Local declaration requires a checked primitive type: ${node.name}.`);
        scope.set(node.name, { kind: node.kind, type });
      } else if (node.op === "assign") {
        const binding = scope.get(node.name);
        if (!binding || !primitive(binding.type) || !["parameter", "variable"].includes(binding.kind)) bad(at, `Assignment requires a checked mutable primitive binding: ${node.name}.`);
        const actual = expr(node.value, at + "/value", scope);
        if (actual !== binding.type) bad(at + "/value", `Local assignment expected ${binding.type}, got ${actual}.`);
      } else if (node.op === "if") {
        if (every) {
          const condition = expr(node.condition, at + "/condition", scope);
          if (condition !== "boolean") bad(at + "/condition", `Condition expected boolean, got ${condition}.`);
        }
        block(node.then, at + "/then", scope, returns);
        if (node.else !== null) block(node.else, at + "/else", scope, returns);
      } else if (every) {
        const actual = expr(node.value, at + "/value", scope);
        if (actual !== returns) bad(at + "/value", `Return expected ${returns}, got ${actual}.`);
      }
    }
  }
  try {
    for (const [i, fn] of ir.body.entries()) block(fn.body, `/body/${i}/body`, new Map(fn.params.map(p => [p.name, { kind: "parameter", type: p.type }])), fn.returns, true);
    return null;
  } catch (error) { return error; }
}

// The DSL currently records exact statement spans, not every expression
// token. Report the precise failing IR path and its nearest real source span;
// do not invent subexpression offsets or source spans for JSON documents.
function unprovedRefusal(error, unit) {
  return freeze({ ok: false, snapshot: null, issues: [issue("api", "plugin-contract-incompatible", error.message, { path: error.path, ...nearestRange(unit, error.path) })] });
}
function nearestRange(unit, path) {
  let at = path;
  while (at && !unit.spans[at]) at = at.slice(0, at.lastIndexOf("/"));
  return range(unit, at);
}

function refusal(message, path, code = "plugin-contract-incompatible", unit) {
  return freeze({ ok: false, snapshot: null, issues: [issue("api", code, message, path === undefined ? {} : { path, ...range(unit, path) })] });
}
const range = (unit, path) => unit?.ok && unit.spans[path] ? position(unit.source, unit.spans[path]) : {};

/** Name every construct of a checked program that the contract leaves out, or
 * return null when the program is refused for another reason. */
function missingConstructs(unit, contract) {
  if (!unit.ok) return null;
  // An omitted result type is the legacy void default and has no own node.
  const defaults = unit.ir.body.flatMap((n, i) => n.kind === "function" && !Object.hasOwn(n, "returns") ? [{ keyword: "type.void", path: "/body/" + i }] : []);
  const missing = [...keywordsOf(unit.ir), ...defaults].filter(k => !contract.features.includes(k.keyword));
  if (!missing.length) return null;
  // Keywords alone are not proof of admission: module declarations,
  // incomplete local shapes and unproved primitive values are out of scope.
  const admitting = !unit.issues.some(i => i.blocking) && exchangeVersion(unit.ir) === 1
    ? contracts.find(c => !fit(unit.ir, c).error && !primitiveError(unit.ir, c)) : undefined;
  return freeze({ ok: false, snapshot: null, issues: missing.map(({ keyword, path }) => {
    // D054: strict equality is only representable in document version 2.
    const code = ["expr.binary.==", "expr.binary.!="].includes(keyword) ? "ir-version-not-representable" : "plugin-contract-incompatible";
    // Keep established r2 hints. For later constructs, recommend only the
    // first revision that admits the whole program.
    const wider = portableV1R2.features.includes(keyword) ? portableV1R2 : admitting;
    return issue("api", code, `Contract ${contract.revision} does not include ${keyword}.` + (wider ? ` Contract ${wider.revision} does.` : ""),
      { path, keyword, ...range(unit, path) });
  }) });
}

function fit(ir, contract) {
  try { return { features: inventory(ir, contract) }; }
  catch (error) { return { error }; }
}

function plainRecord(record, allowed) {
  if (!record || typeof record !== "object" || ![Object.prototype, null].includes(Object.getPrototypeOf(record))) throw Error("Expected plain input/options record");
  const result = {};
  for (const key of Reflect.ownKeys(record)) {
    const d = Object.getOwnPropertyDescriptor(record, key);
    if (!allowed.includes(key) || !d.enumerable || !Object.hasOwn(d, "value") || !["string", "number"].includes(typeof d.value)) throw Error("Invalid input/options field");
    result[key] = d.value;
  }
  return result;
}

/** Checked admission from original text, never from a caller-asserted Unit or
 * descriptor. JSON is validated before normalization and rechecked afterwards.
 * The resulting snapshot is immutable data; this is not a security sandbox. */
export function preparePortableV1(input, options = {}) {
  return admit(input, options);
}

function negotiate(options, contract) {
  options = plainRecord(options, ["documentVersion", "contractRevision"]);
  if (options.documentVersion !== undefined && options.documentVersion !== 1) return { refused: refusal("This contract requires document version 1.", undefined, "ir-version-not-representable") };
  const requested = options.contractRevision;
  contract ??= requested === undefined ? portableV1 : contracts.find(c => c.revision === requested);
  if (!contract) return { refused: refusal("Unsupported contract revision") };
  if (requested !== undefined && requested !== contract.revision) return { refused: refusal(`Unsupported contract revision: the writer accepts ${contract.revision}.`) };
  return { contract };
}

/** LIRA-207: admission of a checked TypeScript unit. `portable` is the result
 * of the built-in Lira writer for that same unit, so there is no second
 * conversion. The program is admitted as Lira text, and its original ranges
 * stay valid because both IRs must have the same nodes at the same paths. */
export function admitTypeScript(unit, portable, options, contract) {
  try {
    const { refused } = negotiate(options, contract);
    if (refused) return refused;
    // JSON input has reconstructed TypeScript ranges, never original ones.
    const fromJSON = unit.jsonSource !== undefined;
    const relocate = issues => freeze({ ok: false, snapshot: null, issues: issues.filter(i => i.blocking).map(({ code, message, path, keyword }) =>
      issue("api", code, message, { ...(path === undefined ? {} : { path }), ...(keyword === undefined ? {} : { keyword }), ...(fromJSON || path === undefined ? {} : nearestRange(unit, path)) })) });
    if (!portable.files.length) return relocate(portable.issues.map(i => ({ ...i, code: "plugin-contract-incompatible",
      message: i.keyword ? `Contract ${contract.revision} does not include ${i.keyword}.` : i.message })));
    const admission = admit({ from: "lira", source: portable.files[0].code }, options, contract);
    if (!admission.ok) return relocate(admission.issues);
    // LIRA-51: Lira accepts some programs that TypeScript rejects. No contract
    // has imports or globals, so every compiler diagnostic is about the program.
    const diagnostics = unit.issues.filter(i => i.code === "ts-diagnostic");
    if (diagnostics.length) return relocate(diagnostics.map(i => ({ ...i, blocking: true, code: "plugin-contract-incompatible",
      message: `An external writer requires a type-correct program. TS${i.tsCode}: ${i.message}` })));
    const { document } = admission.snapshot;
    const native = lowerNativeSignedNumbers(unit.ir), { sourceKind, ...module } = native.module;
    if (!equalData(withoutIds({ ...native, module }), withoutIds(document.ir))) return refusal("The portable program does not match the TypeScript program.");
    return freeze({ ...admission, issues: unit.issues, snapshot: { ...admission.snapshot, provenance: {
      input: fromJSON ? "json" : "source", language: "typescript", text: fromJSON ? unit.jsonSource : unit.source,
      spans: fromJSON ? {} : unit.spans, links: unit.links } } });
  } catch (error) {
    return refusal(error.message, error.path);
  }
}
// IDs are derived by each reader and carry no program meaning.
function withoutIds(value) {
  if (Array.isArray(value)) return value.map(withoutIds);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "id").map(([key, child]) => [key, withoutIds(child)]));
}

/** Admission for one writer's contract. Without a contract, the requested
 * revision selects it and the first revision stays the default. */
export function admit(input, options, contract) {
  try {
    const negotiated = negotiate(options, contract);
    if (negotiated.refused) return negotiated.refused;
    contract = negotiated.contract;
    input = plainRecord(input, ["from", "source"]);
    if (typeof input.source !== "string" || !["lira", "json"].includes(input.from)) return refusal("Expected portable source or JSON input");
    const { from, source } = input;
    let rejected;
    if (from === "json") {
      const raw = JSON.parse(source);
      if (raw && Object.hasOwn(raw, "version")) {
        if (raw.version !== 1) return refusal("This contract accepts only version 1 JSON envelopes.", undefined, "ir-version-not-representable");
        fields(raw, { required: ["version", "ir"], optional: [] }, "");
        rejected = fit(raw.ir, contract).error;
      } else rejected = fit(raw, contract).error;
    }
    const unit = parse({ from, source });
    // A valid program outside this contract is described by its constructs,
    // anything else by the field that does not fit.
    if (rejected) return missingConstructs(unit, contract) ?? refusal(rejected.message, rejected.path);
    if (!unit.ok || unit.issues.some(i => i.blocking)) return freeze({ ok: false, snapshot: null, issues: unit.issues });
    const missing = missingConstructs(unit, contract);
    if (missing) return missing;
    if (exchangeVersion(unit.ir) !== 1) return refusal("This contract requires a losslessly representable version 1.", undefined, "ir-version-not-representable");
    const { features, error } = fit(unit.ir, contract);
    if (error) return refusal(error.message, error.path, undefined, unit);
    const unproved = primitiveError(unit.ir, contract);
    if (unproved) return unprovedRefusal(unproved, unit);
    // Verify the canonical normalized payload survives its actual versioned
    // decoder unchanged. IDs are reader-derived, not original source facts.
    const document = { version: 1, ir: unit.ir };
    const again = parse({ from: "json", source: JSON.stringify(document) });
    if (!again.ok || !equalData(again.ir, document.ir)) return refusal("Contract payload does not survive checked decoding");
    return freeze({ ok: true, snapshot: {
      contract, document, features,
      provenance: { input: from === "lira" ? "source" : "json", language: "lira", text: source, spans: unit.spans, links: unit.links },
    }, issues: unit.issues });
  } catch (error) {
    return refusal(error.message, error.path);
  }
}
