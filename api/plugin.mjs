// LIRA-177: first external writer contract, intentionally bounded. This
// is a fixed catalog, not a renaming of today's evolving general IR.
import { parse } from "./index.mjs";
import { equalData } from "../tools/bidirectional/equal.mjs";
import { exchangeVersion } from "../tools/bidirectional/dsl.mjs";
import { issue } from "../tools/bidirectional/issues.mjs";

const freeze = x => {
  if (x && typeof x === "object") {
    for (const value of Object.values(x)) freeze(value);
    Object.freeze(x);
  }
  return x;
};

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
function inventory(ir) {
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
      default: bad(path, "Unsupported expression variant");
    }
  }
  fields(ir, catalog.root, "");
  fields(ir.module, catalog.module, "/module");
  oneOf(ir.module.op, ["module"], "/module/op");
  identifier(ir.module.name, "/module/name");
  list(ir.body, "/body", (fn, path) => {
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
    list(fn.body, path + "/body", (statement, at) => {
      fields(statement, catalog.return, at);
      oneOf(statement.op, ["return"], at + "/op");
      add("stmt.return", at); expr(statement.value, at + "/value");
    });
  });
  return found;
}

function refusal(message, path, code = "plugin-contract-incompatible") {
  return freeze({ ok: false, snapshot: null, issues: [issue("api", code, message, path === undefined ? {} : { path })] });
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
  try {
    options = plainRecord(options, ["documentVersion", "contractRevision"]);
    if (options.documentVersion !== undefined && options.documentVersion !== 1) return refusal("This contract requires document version 1.", undefined, "ir-version-not-representable");
    if (options.contractRevision !== undefined && options.contractRevision !== portableV1.revision) return refusal("Unsupported contract revision");
    input = plainRecord(input, ["from", "source"]);
    if (typeof input.source !== "string" || !["lira", "json"].includes(input.from)) return refusal("Expected portable source or JSON input");
    const { from, source } = input;
    if (from === "json") {
      const raw = JSON.parse(source);
      if (raw && Object.hasOwn(raw, "version")) {
        if (raw.version !== 1) return refusal("This contract accepts only version 1 JSON envelopes.", undefined, "ir-version-not-representable");
        fields(raw, { required: ["version", "ir"], optional: [] }, "");
        inventory(raw.ir);
      } else inventory(raw);
    }
    const unit = parse({ from, source });
    if (!unit.ok || unit.issues.some(i => i.blocking)) return freeze({ ok: false, snapshot: null, issues: unit.issues });
    if (exchangeVersion(unit.ir) !== 1) return refusal("This contract requires a losslessly representable version 1.", undefined, "ir-version-not-representable");
    const features = inventory(unit.ir);
    // Verify the canonical normalized payload survives its actual versioned
    // decoder unchanged. IDs are reader-derived, not original source facts.
    const document = { version: 1, ir: unit.ir };
    const again = parse({ from: "json", source: JSON.stringify(document) });
    if (!again.ok || !equalData(again.ir, document.ir)) return refusal("Contract payload does not survive checked decoding");
    return freeze({ ok: true, snapshot: {
      contract: portableV1, document, features,
      provenance: { input: from === "lira" ? "source" : "json", text: source, spans: unit.spans, links: unit.links },
    }, issues: unit.issues });
  } catch (error) {
    return refusal(error.message, error.path);
  }
}

