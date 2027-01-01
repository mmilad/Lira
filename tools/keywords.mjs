import { portableSignedNumber } from "./bidirectional/native-projections.mjs";
// Keyword sets for language plugins (D056, docs/planning/language-plugins.md).
// Every IR node and modifier maps to exactly one keyword. Shared keywords have
// no prefix; language keywords carry the plugin id (ts.*, py.*).

const PRIMITIVES = new Set(["number", "string", "boolean", "null", "void"]);

const opaqueKeyword = n => `${n.language}.syntax.${n.syntax}`;
export const isOpaqueKeyword = k => /^[a-z]+\.syntax\.[A-Za-z]+(\.[A-Za-z]+)?$/.test(k);

function nativeTypeParameterKeywords(ps,path,out) {
  (ps??[]).forEach((p,i)=>{
    const at=`${path}/typeParameters/${i}`;
    out.push({keyword:"ts.type.parameter",path:at});
    if(p.constraint!==undefined) {out.push({keyword:"ts.type_parameter.constraint",path:at+"/constraint"});typeKeywords(p.constraint,at+"/constraint",out);}
    if(p.default!==undefined) {out.push({keyword:"ts.type_parameter.default",path:at+"/default"});typeKeywords(p.default,at+"/default",out);}
  });
}
function nativeSignatureParameterKeywords(p,at,out) {
  out.push({keyword:"ts.type.function.parameter",path:at});
  if(p.optional) out.push({keyword:"ts.type.function.optional",path:at});
  if(p.rest) out.push({keyword:"ts.type.function.rest",path:at});
  if(p.name==="this") out.push({keyword:"ts.type.function.this",path:at});
  typeKeywords(p.type,at+"/type",out);
}
function nativeTypeMemberKeywords(members,path,out) {
  members.forEach((m,i)=>{
    const at=`${path}/members/${i}`;
    if(m.kind==="opaque") {out.push({keyword:opaqueKeyword(m),path:at});return;}
    out.push({keyword:"ts.type."+m.kind.slice(3),path:at});
    if(m.kind==="ts.computed_property_signature")out.push({keyword:"ts.type.computed_key",path:at+"/key"});
    if(m.readonly) out.push({keyword:"ts.type.member.readonly",path:at});
    if(m.optional) out.push({keyword:"ts.type.member.optional",path:at});
    nativeTypeParameterKeywords(m.typeParameters,at,out);
    if(m.parameter) nativeSignatureParameterKeywords(m.parameter,at+"/parameter",out);
    (m.params??[]).forEach((p,j)=>nativeSignatureParameterKeywords(p,`${at}/params/${j}`,out));
    typeKeywords(m.type,at+"/type",out);
    typeKeywords(m.returns,at+"/returns",out);
  });
}
function typeKeywords(type, path, out) {
  // D060: an omitted result type is the shared inferred result; an omitted
  // parameter or field type has no portable meaning (TypeScript any).
  if (type === null) return out.push({ keyword: path.endsWith("/returns") ? "type.inferred" : "ts.annotation.omitted", path });
  if (type === undefined) return;
  if (type.kind === "opaque") return out.push({ keyword: opaqueKeyword(type), path });
  if (type === "py.int" || type === "py.self") return out.push({ keyword: "py.type." + type.slice(3), path });
  if (typeof type === "string") {
    out.push({ keyword: PRIMITIVES.has(type) ? "type." + type : "type.named", path });
    return;
  }
  // LIRA-107: TypeScript-only kinds (ts.any, ts.unknown, ts.generic,
  // ts.union, ts.readonly, ts.paren) have language keywords.
  out.push({ keyword: type.kind.startsWith("ts.") ? "ts.type." + type.kind.slice(3) : "type." + type.kind, path });
  (type.args ?? []).forEach((a, i) => typeKeywords(a, `${path}/args/${i}`, out));
  (type.types ?? []).forEach((m, i) => typeKeywords(m, `${path}/types/${i}`, out));
  if (["ts.paren","ts.keyof","ts.readonly_tuple"].includes(type.kind)) typeKeywords(type.type, path + "/type", out);
  // LIRA-114 (D112): a type predicate, an assertion, and its optional operand.
  if (type.kind === "ts.predicate") {
    if (type.asserts === true) out.push({ keyword: "ts.type.asserts", path });
    typeKeywords(type.type, path + "/type", out);
  }
  // LIRA-112: T[K] has an object and an index type.
  if (type.kind === "ts.indexed") {
    typeKeywords(type.object, path + "/object", out);
    typeKeywords(type.index, path + "/index", out);
  }
  if (type.kind === "ts.tuple") type.elements.forEach((e,i)=>{
    const at = `${path}/elements/${i}`;
    if (e.label !== undefined) out.push({keyword:"ts.type.tuple.label",path:at});
    if (e.optional) out.push({keyword:"ts.type.tuple.optional",path:at});
    if (e.rest) out.push({keyword:"ts.type.tuple.rest",path:at});
    typeKeywords(e.type,at+"/type",out);
  });
  if(type.kind==="ts.conditional") {
    for(const k of ["check","extends","whenTrue","whenFalse"])typeKeywords(type[k],path+"/"+k,out);
    return;
  }
  if(type.kind==="ts.mapped"||type.kind==="ts.infer") {
    out.push({keyword:"ts.type.computation_binder",path:path+"/binder"});
    typeKeywords(type.binder?.constraint,path+"/binder/constraint",out);
    if(type.kind==="ts.mapped"){
      if(type.readonly)out.push({keyword:"ts.type.mapped.readonly",path});
      if(type.optional)out.push({keyword:"ts.type.mapped.optional",path});
      if(type.nameType){out.push({keyword:"ts.type.mapped.remap",path:path+"/nameType"});typeKeywords(type.nameType,path+"/nameType",out);}
      typeKeywords(type.value,path+"/value",out);
    }
    return;
  }
  if(type.kind==="ts.type_literal") {nativeTypeMemberKeywords(type.members,path,out);return;}
  if(type.kind==="ts.function") {
    nativeTypeParameterKeywords(type.typeParameters,path,out);
    type.params.forEach((p,i)=>{
      const at=`${path}/params/${i}`;
      nativeSignatureParameterKeywords(p,at,out);
    });
    typeKeywords(type.returns,path+"/returns",out);
    return;
  }
  (type.params ?? []).forEach((p, i) => typeKeywords(p, `${path}/params/${i}`, out));
  if (type.kind === "function") typeKeywords(type.returns, path + "/returns", out);
  typeKeywords(type.inner, path + "/inner", out);
  typeKeywords(type.element, path + "/element", out);
  typeKeywords(type.key, path + "/key", out);
  typeKeywords(type.value, path + "/value", out);
  (type.fields ?? []).forEach((f, i) => typeKeywords(f.type, `${path}/fields/${i}/type`, out));
}

function expressionKeyword(e) {
  switch (e.kind) {
    case "opaque": return opaqueKeyword(e);
    case "literal": return "expr.literal." + e.type;
    case "unary": return "expr.unary." + e.op;
    case "binary": return "expr.binary." + e.op;
    // D071: expression lambdas are shared; block bodies stay TypeScript-only.
    case "lambda": return e.expression ? "expr.lambda" : "ts.lambda";
    case "call":
      if (e.callee.kind === "ref" && ["print", "append"].includes(e.callee.name)) {
        return e.callee.ordinary ? "ts.call.ordinary" : "builtin." + e.callee.name;
      }
      return "expr.call";
    // LIRA-118, LIRA-119: TypeScript-only expressions (ts.chain, ts.typeof,
    // ts.instanceof) are their own language keywords.
    default: return typeof e.kind === "string" && e.kind.startsWith("ts.") ? e.kind : "expr." + e.kind;
  }
}

/** List { keyword, path } for every node and modifier in document order. */
export function keywordsOf(ir) {
  const out = [];
  function expression(e, path) {
    if (!e || typeof e !== "object") return;
    out.push({ keyword: expressionKeyword(e), path });
    if (e.kind === "opaque") return;
    if (e.kind === "lambda"||e.kind==="ts.native_callable"||e.kind==="ts.generator_expression") {
      // LIRA-86: an untyped lambda parameter is typed by its call (the checker
      // refuses it anywhere else).
      // LIRA-108: plain type parameters of a lambda are TypeScript only.
      (e.typeParams ?? []).forEach((_, i) => out.push({ keyword: "ts.type_parameter", path: `${path}/typeParams/${i}` }));
      typeBounds(e, path);
      for (const [i, p] of (e.params ?? []).entries()) {
        if (p.type === null) {
          out.push({ keyword: "type.contextual", path: `${path}/params/${i}/type` });
          paramForm(p, `${path}/params/${i}`);
        } else param(p, `${path}/params/${i}`);
      }
      typeKeywords(e.returns, path + "/returns", out);
      if (e.expression) expression(e.expression, path + "/expression");
      else statements(e.body, path + "/body");
      return;
    }
    if (e.kind === "call" && e.callee.kind === "member") out.push({ keyword: "expr.member", path: path + "/callee" });
    // LIRA-118 (D117): the base, then each segment's index or arguments.
    if (e.kind === "ts.chain"||e.kind==="ts.iife_chain") {
      expression(e.base, path + "/base");
      (e.segments ?? []).forEach((s, i) => {
        expression(s?.index, `${path}/segments/${i}/index`);
        (s?.typeArgs ?? []).forEach((a,k) => typeKeywords(a.type, `${path}/segments/${i}/typeArgs/${k}/type`, out));
        (s?.args ?? []).forEach((x, k) => expression(x, `${path}/segments/${i}/args/${k}`));
      });
      return;
    }
    if (e.kind === "ts.object") {
      e.properties.forEach((p,i) => {
        const at = `${path}/properties/${i}`;
        if (p.property === "spread" || p.property === "computed") out.push({keyword: "ts.object."+p.property, path:at});
        if (p.property === "computed") expression(p.key,at+"/key");
        expression(p.value,at+"/value");
      });
      return;
    }
    if(e.kind==="ts.iife")expression(e.callee,path+"/callee");
    if (e.annotation) typeKeywords(e.annotation.type, path + "/annotation/type", out);
    (e.typeArgs ?? []).forEach((a,i) => typeKeywords(a.type, `${path}/typeArgs/${i}/type`, out));
    for (const key of ["expr", "receiver", "left", "right", "target", "index", "condition", "then", "else"]) expression(e[key], path + "/" + key);
    (e.kind === "record" ? e.fields : []).forEach((f, i) => expression(f.value, `${path}/fields/${i}/value`));
    for (const key of ["args", "elements", "parts"]) (e[key] ?? []).forEach((x, i) => expression(x, `${path}/${key}/${i}`));
  }
  function param(p, path) {
    if (p.kind === "opaque") return out.push({ keyword: opaqueKeyword(p), path });
    if (p.kind === "ts.this_parameter") return out.push({ keyword: "ts.param.this", path });
    // D115: a TypeScript parameter property (its modifiers are part of it).
    if (p.kind === "ts.parameter_property") out.push({ keyword: "ts.param.property", path });
    typeKeywords(p.type, path + "/type", out);
    paramForm(p, path);
  }
  // LIRA-109 (D107): type parameter constraints and defaults are TypeScript only.
  function typeBounds(n, path) {
    (n.typeBounds ?? []).forEach((b, i) => {
      for (const key of ["constraint", "default"]) {
        if (b[key] === undefined) continue;
        out.push({ keyword: "ts.type_parameter." + key, path: `${path}/typeBounds/${i}/${key}` });
        typeKeywords(b[key], `${path}/typeBounds/${i}/${key}`, out);
      }
    });
  }
  // LIRA-108 (D106): rest, optional and default parameters are TypeScript only.
  function pattern(node, path) {
    node.elements.forEach((e, i) => {
      if (e.kind === "ts.hole") return;
      const at = path + "/elements/" + i;
      expression(e.computed, at + "/computed");
      expression(e.default, at + "/default");
      if (e.target.elements) pattern(e.target, at + "/target");
    });
  }
  function paramForm(p, path) {
    if (p.kind === "ts.binding_parameter") {
      out.push({ keyword: p.kind, path });
      pattern(p.pattern, path + "/pattern");
    }
    if (p.rest === true) out.push({ keyword: "ts.param.rest", path });
    if (p.optional === true) out.push({ keyword: "ts.param.optional", path });
    if (p.default) {
      out.push({ keyword: "ts.param.default", path });
      expression(p.default, path + "/default");
    }
  }
  function define(n, path) {
    if (n.op === "opaque") return out.push({ keyword: opaqueKeyword(n), path });
    if(n.op==="ts.computed_member") {
      out.push({keyword:n.op,path});
      for(const m of Object.keys(n.modifiers??{}).sort())out.push({keyword:"mod."+m,path});
      expression(n.key,path+"/key"); expression(n.init,path+"/init");
      if("type" in n)typeKeywords(n.type,path+"/type",out);
      if("returns" in n)typeKeywords(n.returns,path+"/returns",out);
      (n.params??[]).forEach((p,i)=>param(p,`${path}/params/${i}`));
      if(n.body)statements(n.body,path+"/body");
      return;
    }
    out.push({ keyword: "decl." + n.kind, path });
    for (const m of Object.keys(n.modifiers ?? {}).sort()) out.push({ keyword: "mod." + m, path });
    if (n.extends) out.push({ keyword: "rel.extends", path });
    if(n.nativeExtends)typeKeywords(n.nativeExtends,path+"/nativeExtends",out);
    if (n.implements?.length) out.push({ keyword: "rel.implements", path });
    (n.nativeImplements??[]).forEach((h,i)=>typeKeywords(h,`${path}/nativeImplements/${i}`,out));
    // D091: type parameters of generic functions.
    // LIRA-108 (D106): type parameters of a method are TypeScript only.
    // LIRA-115 (D113): so are those of a class.
    const typeParameter = n.kind === "function" ? "decl.type_parameter" : "ts.type_parameter";
    (n.typeParams ?? []).forEach((_, i) => out.push({ keyword: typeParameter, path: `${path}/typeParams/${i}` }));
    typeBounds(n, path);
    for (const [i, p] of (n.params ?? []).entries()) param(p, `${path}/params/${i}`);
    if ("returns" in n) typeKeywords(n.returns, path + "/returns", out);
    if ("type" in n) typeKeywords(n.type, path + "/type", out);
    expression(n.init, path + "/init");
    (n.members ?? []).forEach((m, i) => define(m, `${path}/members/${i}`));
    if (n.body) statements(n.body, path + "/body");
  }
  function statements(list, base) {
    (list ?? []).forEach((n, i) => statement(n, `${base}/${i}`));
  }
  function statement(n, path) {
    switch (n.op) {
      case "opaque": return out.push({ keyword: opaqueKeyword(n), path });
      case "define": if(n.nativeGeneratorText||n.nativeAsyncGeneratorText)out.push({keyword:"ts.generator",path}); if((Object.hasOwn(n,"nativeDefaultFunctionText")||Object.hasOwn(n,"nativeDefaultClassText")))out.push({keyword:"ts.export.default",path}); if(Object.hasOwn(n,"nativeConstGenericText"))out.push({keyword:"ts.type.const_parameter",path}); return define(n, path);
      case "ts.namespace":
        out.push({keyword:n.op,path});
        if(n.modifiers.export) out.push({keyword:"mod.export",path});
        statements(n.body,path+"/body");return;
      case "ts.variable_group":
        out.push({keyword:n.op,path});
        if(n.modifiers.export) out.push({keyword:"mod.export",path});
        statements(n.declarations,path+"/declarations");return;
      case "ts.nested_function":
        out.push({keyword:n.op,path});
        n.params.forEach((p,i)=>param(p,`${path}/params/${i}`));
        typeKeywords(n.returns,path+"/returns",out);
        statements(n.body,path+"/body");return;
      case "import":
        out.push({ keyword: n.style === "namespace" ? "decl.import.namespace" : "decl.import", path });
        // LIRA-102: TypeScript type-only imports, whole clause or per item.
        if (n.typeOnly === true) out.push({ keyword: "ts.import.type", path });
        // LIRA-106: a default import (import type D from) has its own keyword.
        if (n.style === "default") out.push({ keyword: "ts.import.default", path });
        (n.items ?? []).forEach((item, i) => { if (item.typeOnly === true) out.push({ keyword: "ts.import.type", path: `${path}/items/${i}` }); });
        return;
      case "export":
        out.push({ keyword: "decl.export", path });
        // LIRA-103: TypeScript type-only exports and static named re-exports.
        // LIRA-104: a star re-export has its own keyword.
        // LIRA-105: so does a namespace export (export * as ns from).
        if (n.style === "star") out.push({ keyword: "ts.export.star", path });
        else if (n.style === "namespace") out.push({ keyword: "ts.export.namespace", path });
        else if (typeof n.source === "string") out.push({ keyword: "ts.export.from", path });
        if (n.typeOnly === true) out.push({ keyword: "ts.export.type", path });
        (n.items ?? []).forEach((item, i) => { if (item.typeOnly === true) out.push({ keyword: "ts.export.type", path: `${path}/items/${i}` }); });
        return;
      case "for": out.push({ keyword: "stmt.for_each", path }); break;
      // LIRA-113 (D111): a bodyless function signature with its annotations.
      case "ts.interface":
        out.push({keyword:"ts.interface",path});
        if(n.modifiers?.export) out.push({keyword:"mod.export",path});
        if(n.modifiers?.declare) out.push({keyword:"ts.declare",path});
        nativeTypeParameterKeywords(n.typeParameters,path,out);
        (n.heritage??[]).forEach((h,i)=>{
          const at=`${path}/heritage/${i}`;
          if(h.kind==="opaque") {out.push({keyword:opaqueKeyword(h),path:at});return;}
          out.push({keyword:"ts.type.interface.heritage",path:at});
          (h.args??[]).forEach((a,j)=>typeKeywords(a,`${at}/args/${j}`,out));
        });
        nativeTypeMemberKeywords(n.members,path,out);
        return;
      case "ts.type_alias":
        out.push({keyword:"ts.type_alias",path});
        if(n.modifiers?.export) out.push({keyword:"mod.export",path});
        if(n.modifiers?.declare) out.push({keyword:"ts.declare",path});
        nativeTypeParameterKeywords(n.typeParameters,path,out);
        typeKeywords(n.type,path+"/type",out);
        return;
      case "ts.signature":
        out.push({ keyword: "ts.signature", path });
        if (n.modifiers?.export) out.push({ keyword: "mod.export", path });
        if (n.modifiers?.declare) out.push({ keyword: "ts.declare", path });
        (n.typeParams ?? []).forEach((_, i) => out.push({ keyword: "ts.type_parameter", path: `${path}/typeParams/${i}` }));
        typeBounds(n, path);
        n.params.forEach((p, i) => param(p, `${path}/params/${i}`));
        typeKeywords(n.returns, path + "/returns", out);
        return;
      case "ts.destructuring_assign":
        out.push({keyword:n.op,path});expression(n.value,path+"/value");
        if(n.pattern.kind==="array")n.pattern.targets.forEach((t,i)=>expression(t,path+"/pattern/targets/"+i));
        else n.pattern.fields.forEach((f,i)=>expression(f.target,path+"/pattern/fields/"+i+"/target"));
        return;
      case "ts.do_while":
        out.push({keyword:n.op,path});statements(n.body,path+"/body");expression(n.condition,path+"/condition");return;
      case "ts.for_await_of":
        out.push({keyword:n.op,path});expression(n.iterable,path+"/iterable");statements(n.body,path+"/body");return;
      case "ts.for_in":
        out.push({keyword:n.op,path});expression(n.object,path+"/object");statements(n.body,path+"/body");return;
      case "ts.switch":
        out.push({keyword:n.op,path});
        expression(n.selector,path+"/selector");
        n.caseBlock.clauses.forEach((c,i)=>{
          const at=path+"/caseBlock/clauses/"+i;
          if(c.kind==="case")expression(c.test,at+"/test");
          statements(c.body,at+"/body");
        });
        return;
      case "ts.side_effect_import":
      case "ts.switch_break":
        out.push({keyword:n.op,path});
        return;
      case "ts.expression":
      case "ts.lexical_block":
      case "ts.native_expression_statement":
      case "ts.operator_statement":
      case "ts.throw":
      case "ts.for_of":
        out.push({ keyword: n.op, path });
        if (n.pattern) pattern(n.pattern, path + "/pattern");
        break;
      // LIRA-111 (D108): a C-style for loop and its clauses; ++ and -- keep their form.
      case "ts.for":
        out.push({ keyword: "ts.for", path });
        statements(n.init, path + "/init");
        statements(n.update, path + "/update");
        break;
      case "call":
        out.push({ keyword: "stmt.call", path });
        return expression({ ...n, kind: "call" }, path);
      default: out.push({ keyword: "stmt." + n.op, path });
    }
    if (n.op === "set" || n.op === "update") expression(n.target, path + "/target");
    for (const key of ["value", "condition", "iterable"]) expression(n[key], path + "/" + key);
    (n.args ?? []).forEach((x, i) => expression(x, `${path}/args/${i}`));
    for (const key of ["then", "else", "body", "finally"]) statements(n[key], path + "/" + key);
    if (n.catch) { if(n.catch.pattern){out.push({keyword:"ts.catch_pattern",path:path+"/catch/pattern"});pattern(n.catch.pattern,path+"/catch/pattern");} typeKeywords(n.catch.type,path + "/catch/type",out); statements(n.catch.body, path + "/catch/body"); }
  }
  if (ir.module.sourceKind === "python") {
    ir.body.forEach((n, i) => {
      if (n.kind === "class") out.push({ keyword: "py.class", path: "/body/" + i });
    });
  }
  if(Object.hasOwn(ir.module,"tsTrivia"))out.push({keyword:"ts.source_trivia",path:"/module/tsTrivia"});
  (ir.module.externals ?? []).forEach((x, i) => out.push({ keyword: "decl.external", path: "/module/externals/" + i }));
  statements(ir.body, "/body");
  return out;
}

// The shared set. Each writer declares which keywords it can emit.
export const SHARED = new Set([
  "decl.class", "decl.interface", "decl.function", "decl.method", "decl.getter", "decl.setter", "decl.constructor", "decl.property",
  "decl.variable", "decl.constant", "decl.type_parameter", "decl.import", "decl.import.namespace", "decl.export", "decl.external", "decl.type",
  "mod.export", "mod.abstract", "mod.static", "mod.async", "mod.public", "mod.protected", "mod.private", "mod.readonly",
  "rel.extends", "rel.implements",
  "type.number", "type.string", "type.boolean", "type.null", "type.void", "type.named",
  "type.list", "type.map", "type.nullable", "type.inferred", "type.function", "type.record", "type.contextual",
  "stmt.return", "stmt.throw", "stmt.assign", "stmt.set", "stmt.update", "stmt.call", "stmt.if", "stmt.for_each", "stmt.while", "stmt.break", "stmt.continue", "stmt.try", "stmt.super", "stmt.await",
  "expr.literal.string", "expr.literal.number", "expr.literal.boolean", "expr.literal.null",
  "expr.ref", "expr.member", "expr.index", "expr.call", "expr.construct", "expr.list", "expr.map",
  "expr.unary.-", "expr.unary.not", "expr.lambda", "expr.conditional", "expr.template", "expr.record", "expr.await", "expr.invoke",
  ...["+", "-", "*", "/", "==", "!=", "<", ">", "<=", ">=", "and", "or"].map(op => "expr.binary." + op),
  "builtin.print", "builtin.append",
]);

const pythonKeywords = [
  { id: "py.type.int", description: "Python arbitrary precision integer" },
  { id: "py.type.self", description: "Explicit Python receiver" },
  { id: "py.class", description: "Python class binding and method descriptors" },
  { id: "py.str.order", description: "Ordering that is not between two numbers: Python compares strings by code point (found by the type checker)" },
];
export const LANGUAGE_KEYWORDS = [
  ...pythonKeywords,
  { id: "ts.annotation.omitted", description: "A parameter or field type left out, which TypeScript reads as any" },
  { id: "ts.lambda", description: "An arrow function with a block body" },
  { id: "ts.call.ordinary", description: "An ordinary call to a function named like a Lira builtin" },
  { id: "ts.import.type", description: "A TypeScript type-only import (import type, or type on one imported name)" },
  { id: "ts.export.type", description: "A TypeScript type-only export (export type, or type on one exported name)" },
  { id: "ts.export.from", description: "A TypeScript named re-export (export { name } from a module)" },
  { id: "ts.export.star", description: "A TypeScript star re-export (export * from a module, or export type * from)" },
  { id: "ts.type.any", description: "An explicit TypeScript any annotation" },
  { id: "ts.type.unknown", description: "An explicit TypeScript unknown annotation (outside an untyped field)" },
  { id: "ts.type.generic", description: "A TypeScript type reference with type arguments, such as Map<K, V> or Array<T>" },
  { id: "ts.type.object", description: "TypeScript nonprimitive object type" },
  { id: "ts.type.never", description: "TypeScript never type" },
  { id: "ts.type.symbol", description: "TypeScript symbol type" },
  { id: "ts.type.bigint", description: "TypeScript bigint type" },
  { id: "ts.type.literal", description: "TypeScript exact literal type" },
  { id: "ts.type.intersection", description: "TypeScript intersection type" },
  { id: "ts.type.tuple", description: "TypeScript ordered tuple type" },
  { id: "ts.type.tuple.label", description: "TypeScript tuple element label" },
  { id: "ts.type.tuple.optional", description: "TypeScript optional tuple element" },
  { id: "ts.type.tuple.rest", description: "TypeScript rest tuple element" },
  { id: "ts.type.readonly_tuple", description: "TypeScript readonly tuple type" },
  { id: "ts.type_alias", description: "A native TypeScript type alias declaration" },
  { id: "ts.interface", description: "Native TypeScript interface declaration" },
  { id: "ts.type.interface.heritage", description: "Native TypeScript interface base type" },
  { id: "ts.type.conditional", description: "Native TypeScript conditional type (no evaluated inference)" },
  { id: "ts.type.mapped", description: "Native TypeScript mapped type" },
  { id: "ts.type.infer", description: "Native TypeScript conditional infer binder" },
  { id: "ts.type.computation_binder", description: "Type-only compiler binder in a mapped or infer type" },
  { id: "ts.type.mapped.readonly", description: "Mapped readonly modifier as written" },
  { id: "ts.type.mapped.optional", description: "Mapped optional modifier as written" },
  { id: "ts.type.mapped.remap", description: "Mapped key remapping type" },
  { id: "ts.type.type_literal", description: "Native TypeScript structural type literal" },
  { id: "ts.type.property_signature", description: "TypeScript type-only property signature" },
  { id: "ts.type.computed_property_signature", description: "Exact TypeScript computed identifier property signature" },
  { id: "ts.type.computed_key", description: "Type-only computed property name syntax, not a runtime read or value identity" },
  { id: "ts.type.method_signature", description: "TypeScript type-only method signature" },
  { id: "ts.type.index_signature", description: "TypeScript type-only index signature" },
  { id: "ts.type.call_signature", description: "TypeScript type-only callable signature" },
  { id: "ts.type.construct_signature", description: "TypeScript type-only construct signature" },
  { id: "ts.type.member.readonly", description: "Readonly structural type member" },
  { id: "ts.type.member.optional", description: "Optional structural type member" },
  { id: "ts.type.function", description: "A native binders-preserving TypeScript function type" },
  { id: "ts.type.function.parameter", description: "TypeScript function type parameter binder" },
  { id: "ts.type.function.optional", description: "TypeScript optional function type parameter" },
  { id: "ts.type.function.rest", description: "TypeScript rest function type parameter" },
  { id: "ts.type.function.this", description: "TypeScript function type receiver parameter" },
  { id: "ts.type.parameter", description: "Native TypeScript generic type binder" },
  { id: "ts.type.union", description: "A TypeScript union other than T | null, with its members in source order" },
  { id: "ts.type.readonly", description: "A TypeScript readonly array type (readonly T[])" },
  { id: "ts.type.paren", description: "Explicit parentheses inside a TypeScript-only type, such as (A | B) | C" },
  { id: "ts.side_effect_import", description: "Load a TypeScript sibling module without binding any names" },
  { id: "ts.import.default", description: "A TypeScript default import (import type D from a module)" },
  { id: "ts.export.namespace", description: "A TypeScript namespace re-export (export * as ns from a module, or export type * as ns from)" },
  { id: "ts.type.undefined", description: "An explicit TypeScript undefined annotation" },
  { id: "ts.param.optional", description: "A TypeScript optional parameter (x?: T)" },
  { id: "ts.param.default", description: "A TypeScript parameter with a default value (x: T = value)" },
  { id: "ts.param.rest", description: "A TypeScript rest parameter (...xs: T[])" },
  { id: "ts.param.this", description: "Erased TypeScript receiver annotation of a function declaration" },
  { id: "ts.param.property", description: "A TypeScript constructor parameter property (public, protected, private and/or readonly x: T)" },
  { id: "ts.type.const_parameter", description: "Native const generic type parameter retaining compiler inference" },
  { id: "ts.type_parameter", description: "A TypeScript type parameter of a class, a method or an arrow function" },
  { id: "ts.type_parameter.constraint", description: "A TypeScript type parameter constraint (T extends C)" },
  { id: "ts.type_parameter.default", description: "A TypeScript type parameter default (T = D)" },
  { id: "ts.catch_pattern", description: "A native TypeScript catch binding pattern" },
  { id: "ts.binding_parameter", description: "A destructured TypeScript parameter" },
  { id: "ts.expression", description: "A TypeScript call statement on a computed receiver or chain" },
  { id: "ts.for_of", description: "A TypeScript for-of loop with a binding pattern" },
  { id: "ts.for", description: "A TypeScript C-style for loop (for (init; condition; update))" },
  { id: "ts.signature", description: "A TypeScript function signature without a body (an overload or a declare function)" },
  { id: "ts.declare", description: "The TypeScript declare modifier (an ambient declaration)" },
  { id: "ts.type.keyof", description: "A TypeScript keyof type (keyof T)" },
  { id: "ts.type.indexed", description: "A TypeScript indexed access type (T[K])" },
  { id: "ts.type.predicate", description: "A TypeScript type predicate result (x is T, this is T)" },
  { id: "ts.type.asserts", description: "A TypeScript assertion result (asserts x, asserts x is T)" },
  { id: "ts.chain", description: "A TypeScript access chain with optional (?.) or computed segments, such as a?.b, f()[0] or (a?.b).c" },
  { id: "ts.as", description: "TypeScript as assertion" },
  { id: "ts.satisfies", description: "TypeScript satisfies constraint" },
  { id: "ts.angle", description: "TypeScript angle bracket assertion" },
  { id: "ts.non_null", description: "TypeScript non-null assertion" },
  { id: "ts.new", description: "TypeScript native generic or qualified construction" },
  { id: "ts.typeof", description: "A TypeScript typeof expression (typeof x)" },
  { id: "ts.in", description: "Native TypeScript property-presence test (in)" },
  { id: "ts.nullish", description: "Native TypeScript nullish coalescing (??)" },
  { id: "ts.signed_number_literal", description: "Direct native signed numeric literal with compiler token spelling" },
  { id: "ts.signed_bigint_literal", description: "Direct native signed bigint literal with compiler token spelling" },
  { id: "ts.grouped_binary", description: "Strict TypeScript binary syntax and authored grouping" },
  { id: "ts.grouped_unary", description: "Strict TypeScript prefix syntax and authored grouping" },
  { id: "ts.grouped_conditional", description: "Strict TypeScript conditional syntax and authored grouping" },
  { id: "ts.expression_group", description: "Explicit TypeScript expression parentheses" },
  { id: "ts.binary_operator", description: "Native TypeScript loose equality, bitwise, remainder or exponentiation operator" },
  { id: "ts.bitwise_not", description: "Native TypeScript bitwise complement" },
  { id: "ts.regex_literal", description: "Exact native TypeScript regular expression token, pattern and flags" },
  { id: "ts.bigint_literal", description: "Exact positive native TypeScript bigint literal token" },
  { id: "ts.comma", description: "Evaluate a native TypeScript left expression then return the right value" },
  { id: "ts.void", description: "Evaluate a TypeScript operand once and discard its value" },
  { id: "ts.unary_plus", description: "Native TypeScript unary plus coercion" },
  { id: "ts.template", description: "Native TypeScript template with distinct text and interpolation slots" },
  { id: "ts.assignment_expression", description: "Native TypeScript assignment expression" },
  { id: "ts.update_expression", description: "Native TypeScript prefix or postfix increment/decrement expression" },
  { id: "ts.delete", description: "Native TypeScript delete expression" },
  { id: "ts.operator_statement", description: "Native TypeScript operator expression statement" },
  { id: "ts.variable_group", description: "Ordered native TypeScript grouped declaration" },
  { id: "ts.nested_function", description: "Native ordinary nested TypeScript function declaration" },
  { id: "ts.native_callable", description: "Native ordinary function expression or async arrow with own lexical scope" },
  { id: "ts.iife", description: "Native immediately invoked callable expression" },
  { id: "ts.iife_chain", description: "Native access chain of immediately invoked callable" },
  { id: "ts.source_trivia", description: "Strict native TypeScript source trivia" },
  { id: "ts.namespace", description: "Native instantiated namespace with ordered members" },
  { id: "ts.export.default", description: "Native named default function or class preserving local identity and default export" },
  { id: "ts.generator", description: "Native generator declaration" },
  { id: "ts.generator_expression", description: "Native generator expression" },
  { id: "ts.yield", description: "Native generator suspension and delegation" },
  { id: "ts.instantiation", description: "Native bare generic value specialization without invocation" },
  { id: "ts.await", description: "Native await of a general operand" },
  { id: "ts.destructuring_assign", description: "Native destructuring assignment to existing mutable local bindings" },
  { id: "ts.do_while", description: "Native body-first do-while with retained checked syntax" },
  { id: "ts.for_await_of", description: "Native const for-await-of sequential async iteration with retained checked syntax" },
  { id: "ts.for_in", description: "Native const for-in enumeration with retained checked syntax" },
  { id: "ts.switch", description: "Native ordered switch clauses with retained checked fallthrough" },
  { id: "ts.switch_break", description: "Native direct switch-owned break" },
  { id: "ts.lexical_block", description: "Native standalone lexical block with ordered statements and its own lexical scope" },
  { id: "ts.native_expression_statement", description: "Exact native IIFE or await expression statement" },
  { id: "ts.computed_member", description: "Native class element with a computed key and unknown member identity" },
  { id: "ts.throw", description: "Native TypeScript throw of an actual value" },
  { id: "ts.spread", description: "Native TypeScript iterable argument or array element spread" },
  { id: "ts.array_hole", description: "Native TypeScript array elision in an iterable spread array" },
  { id: "ts.object", description: "Native TypeScript object literal with ordered property entries" },
  { id: "ts.object.spread", description: "Native TypeScript object spread" },
  { id: "ts.object.computed", description: "Native TypeScript computed object property" },
  { id: "ts.instanceof", description: "A TypeScript instanceof expression (x instanceof C)" },
];

const without = (set, ...removed) => new Set([...set].filter(k => !removed.includes(k)));

// The TS writer reprints opaque TypeScript text verbatim.
export const WRITERS = {
  ts: { supports: new Set([...SHARED, ...LANGUAGE_KEYWORDS.filter(k => k.id.startsWith("ts.")).map(k => k.id)]), opaque: "ts" },
  // D041: no Python package mapping for namespace imports yet.
  // LIRA-85: Python has no portable way to receive environment-provided names.
  py: { supports: new Set([...without(SHARED, "decl.import.namespace", "decl.external"), ...pythonKeywords.map(k => k.id)]), opaque: "py" },
  lira: { supports: SHARED },
};

const HINTS = {
  "ts.variable_group": "Grouped native declarations retain TypeScript initialization order, hoisting and TDZ; splitting them is not a proven portable transformation (LIRA-139).",
  "ts.nested_function": "An ordinary nested function has native hoisting, receiver and arguments semantics with lexical captures; no proven portable lowering exists (LIRA-139).",
  "ts.native_callable": "Native async arrows and ordinary function expressions have distinct receiver, arguments and callable semantics; portable lowering is not proven (LIRA-147).",
  "ts.iife": "Native immediate invocation has no proven portable lowering (LIRA-147).",
  "ts.iife_chain": "Native immediate invocation access chain has no proven portable lowering (LIRA-147).",
  "ts.source_trivia": "Strict native source trivia has no proven portable lowering; comments may not be silently dropped (LIRA-155).",
  "ts.namespace": "Native namespace object creation and lexical member scope have no proven portable lowering (LIRA-152).",
  "ts.export.default": "Native named default function or class preserves distinct default export and local name; no proven portable lowering.",
  "ts.generator": "Native generator execution and iterator protocol have no proven portable lowering (LIRA-149).",
  "ts.generator_expression": "Native generator expression has no proven portable lowering (LIRA-149).",
  "ts.yield": "Native generator suspension has no proven portable lowering (LIRA-149).",
  "ts.instantiation": "Native generic function value specialization has no proven portable lowering.",
  "ts.await": "Await of a general native operand has no proven portable promise or suspension lowering (LIRA-147).",
  "ts.destructuring_assign": "Native destructuring assignment preserves evaluation order; no proven portable lowering.",
  "ts.do_while": "Native do-while runs its body before the condition; no proven portable lowering.",
  "ts.for_await_of": "Native for-await-of preserves async iteration and lexical binding; no proven portable lowering.",
  "ts.for_in": "Native for-in preserves enumeration and lexical key scope; no proven portable lowering.",
  "ts.switch": "Native ordered switch retains fallthrough and shared case scope; no proven portable lowering.",
  "ts.switch_break": "Native switch-owned break is not a loop exit; no proven portable lowering.",
  "ts.lexical_block": "Native standalone lexical blocks require checked TypeScript scope and cannot be flattened for portable output.",
  "ts.native_expression_statement": "Exact native invocation or await statement has no proven portable lowering (LIRA-147).",
  "ts.computed_member": "Computed native class keys have class-definition evaluation, receiver and field-initialization semantics with no proven portable lowering (LIRA-145).",
  "ts.interface": "Native TypeScript generic or structural interface syntax has no portable form (LIRA-130).",
  "ts.type.interface.heritage": "Native interface heritage cannot be converted to a shared type (LIRA-130).",
  "ts.type.type_literal": "Native structural type literals have no equivalent portable type (LIRA-130).",
  "ts.type.property_signature": "Native structural property signatures are TypeScript-only (LIRA-130).",
  "ts.type.computed_property_signature": "Native computed type property signatures retain their exact TypeScript spelling (LIRA-187).",
  "ts.type.computed_key": "A computed type name has no portable property identity (LIRA-187).",
  "ts.type.method_signature": "Native type-only method signatures are TypeScript-only (LIRA-130).",
  "ts.type.index_signature": "An index signature describes a TypeScript structural type; no portable equivalent is proven (LIRA-130).",
  "ts.type.call_signature": "TypeScript type-only call signatures are not portable callables (LIRA-130).",
  "ts.type.construct_signature": "TypeScript type-only construct signatures are not executable constructors (LIRA-130).",
  "ts.type.member.readonly": "Readonly structural type members have no confirmed portable semantics (LIRA-130).",
  "ts.type.member.optional": "Optional structural type members have no confirmed portable semantics (LIRA-130).",
  "ts.annotation.omitted": "Lira needs explicit parameter and field types. Try function double(x: number) { return x * 2; }",
  "py.syntax.OmittedAnnotation": "Without an annotation the type is unknown; Lira needs explicit parameter and result types. Try def double(x: float) -> float:",
  "py.syntax.Comment": "Comments inside a Python function are kept as Python text; Lira and TypeScript output cannot carry them yet (D094).",
  "ts.lambda": "Lira lambdas have one expression as their body (LIRA-27, D071).",
  "ts.call.ordinary": "The call would collide with a Lira builtin of the same name.",
  "ts.import.type": "Lira has no type-only import yet: a plain import would load the module or bind a value that TypeScript erases (LIRA-102).",
  "ts.export.type": "Lira has no type-only export yet: a plain export would make a name TypeScript erases a runtime export (LIRA-103).",
  "ts.export.from": "Lira has no re-export from another module yet; a plain export would name a binding this module does not declare (LIRA-103).",
  "ts.export.star": "Lira has no star re-export yet; a plain export would drop every name the other module provides (LIRA-104).",
  "ts.type.any": "Lira has no any type; checks would silently stop at this value. Give it a concrete type (LIRA-107).",
  "ts.type.unknown": "Lira has no unknown type outside an untyped field (D042). Give the value a concrete type (LIRA-107).",
  "ts.type.generic": "Lira has no generic type references yet; only list, map (Record<K, V>) and nullable types take type arguments (LIRA-107).",
  "ts.type.union": "Lira's only union is T | null (a nullable type); other unions have no portable meaning yet (LIRA-107).",
  "ts.type.readonly": "Lira lists are mutable; a plain list would drop the readonly guarantee (LIRA-107).",
  "ts.type.paren": "These parentheses group part of a TypeScript-only type that Lira cannot express (LIRA-107).",
  "ts.side_effect_import": "Loading a module for side effects requires native TypeScript module evaluation.",
  "ts.import.default": "Lira has no default imports yet (D013); a named import would bind a different export of the module (LIRA-106).",
  "ts.export.namespace": "Lira has no namespace re-export yet; a plain export would name a binding this module does not declare instead of the other module's namespace object (LIRA-105).",
  "ts.type.undefined": "Lira has no undefined type; null is a different value and void a missing result (LIRA-108).",
  "ts.param.optional": "Lira parameters are always passed; an optional parameter has no portable meaning yet (LIRA-108).",
  "ts.param.default": "Lira has no default parameter values yet; callers would have to pass every argument (LIRA-108).",
  "ts.param.rest": "Lira has no rest parameters yet; a list parameter would change how callers pass arguments (LIRA-108).",
  "ts.param.this": "A typed TypeScript receiver is erased and cannot be passed as a portable argument.",
  "ts.param.property": "Lira has no parameter properties; declared fields and writes would change TypeScript's initialization order, own keys, diagnostics or property definitions. Write the fields and writes explicitly in the source (D115, D114).",
  "ts.type.const_parameter": "Native const generic type inference has no proven portable lowering.",
  "ts.type_parameter": "Lira type parameters belong to module functions only (D091); classes, methods and lambdas cannot declare them yet (LIRA-108, LIRA-115).",
  "ts.type_parameter.constraint": "Lira type parameters take any type; a constraint has no portable meaning yet (LIRA-109).",
  "ts.type_parameter.default": "Lira infers type parameters at each call and has no type parameter defaults yet (LIRA-109).",
  "ts.signature": "Lira has no overloads or bodyless function declarations yet; each function has one signature and a body (LIRA-113).",
  "ts.declare": "Lira has no ambient declarations; a declared name has no definition in this module (LIRA-113).",
  "ts.type.keyof": "Lira types have no key-set operator; keyof has no portable meaning yet (LIRA-112).",
  "ts.type.indexed": "Lira types cannot look up a property type by key yet; write the property's type instead (LIRA-112).",
  "ts.type.predicate": "Lira functions return values and have no type predicates; a boolean result would drop the narrowing callers rely on (LIRA-114).",
  "ts.type.asserts": "Lira has no assertion functions; a void result would drop the narrowing after the call (LIRA-114).",
  "ts.catch_pattern": "Native catch binding patterns have no proven portable lowering (LIRA-318).",
  "ts.binding_parameter": "A destructured parameter requires TypeScript binding semantics (LIRA-120).",
  "ts.expression": "This call statement requires TypeScript receiver semantics (LIRA-120).",
  "ts.signed_number_literal": "This signed number cannot be represented by an exact checked portable negative literal (negative zero, nonfinite/unsafe integer or unsupported token spelling; LIRA-197).",
  "ts.signed_bigint_literal": "Direct native TypeScript bigint literal has no proven portable representation (LIRA-197).",
  "ts.grouped_binary": "Strict native expression grouping is TypeScript-only.",
  "ts.grouped_unary": "Strict native expression grouping is TypeScript-only.",
  "ts.grouped_conditional": "Strict native expression grouping is TypeScript-only.",
  "ts.expression_group": "Strict native expression grouping is TypeScript-only.",
  "ts.binary_operator": "This native operator coerces or applies JavaScript bitwise semantics, not Lira strict equality (LIRA-132).",
  "ts.regex_literal": "Native TypeScript regex literal has no proven portable lowering.",
  "ts.bigint_literal": "Native TypeScript bigint literal has no proven portable lowering.",
  "ts.comma": "TypeScript comma evaluates its left operand and returns its right operand. No portable lowering is defined.",
  "ts.void": "TypeScript void evaluates its operand and returns undefined. No portable lowering is defined.",
  "ts.unary_plus": "Native unary plus applies JavaScript ToNumber, including BigInt refusal (LIRA-143).",
  "ts.template": "Native template text and interpolation slots cannot be collapsed into shared template parts (LIRA-143).",
  "ts.for_of": "This loop requires TypeScript iteration and destructuring semantics (LIRA-120).",
  "ts.for": "Lira has no C-style for loop yet; use for each over a list or a while loop (LIRA-111).",
  "ts.chain": "Lira has no optional access and no access on a call or index result yet; a plain member, index or call would drop the short-circuit or evaluate differently (LIRA-118).",
  "ts.as": "TypeScript assertion preserves compile-time type information without a runtime conversion (LIRA-122).",
  "ts.satisfies": "TypeScript satisfies retains native compile-time checking (LIRA-122).",
  "ts.angle": "TypeScript angle assertion preserves compile-time type information (LIRA-122).",
  "ts.non_null": "TypeScript non-null assertion is erased, not a runtime null check (LIRA-122).",
  "ts.new": "TypeScript generic and qualified constructor syntax is native-only (LIRA-122).",
  "ts.typeof": "Lira has no runtime type test; typeof answers with TypeScript's own type names and reads undeclared names without throwing (LIRA-119).",
  "ts.instanceof": "Lira has no instanceof; TypeScript checks the prototype chain or a custom Symbol.hasInstance, which Python's isinstance does not (LIRA-119).",
  "decl.import.namespace": "Python has no namespace package mapping yet (D041).",
  "decl.external": "Python cannot know how a name the environment provides is defined, for example whether a value is an object or a dict (LIRA-85).",
  "ts.syntax.Constructor": "This constructor keeps its TypeScript text. Its signature has no Lira form; parameter properties in particular have no exact explicit form, since declared fields and writes would change TypeScript's initialization order, own keys, diagnostics or property definitions (D114, LIRA-116).",
  "ts.syntax.BinaryExpression.EqualsEqualsToken": "Loose equality coerces its operands; write === instead (D054).",
  "ts.syntax.BinaryExpression.ExclamationEqualsToken": "Loose inequality coerces its operands; write !== instead (D054).",
};
const described = new Map(LANGUAGE_KEYWORDS.map(k => [k.id, k.description]));
// Every refusal names a reason: a specific hint, the language keyword's
// description, or the generic reason for opaque syntax (LIRA-52).
const hint = k => Object.hasOwn(HINTS, k) ? HINTS[k]
  : isOpaqueKeyword(k) ? "Lira recognizes this construct but has no shared keyword for it yet (D059)."
  : described.has(k) ? `${described.get(k)} has no shared keyword.` : "";

/**
 * The language plugin contract (D056, LIRA-52). A plugin owns the keywords
 * with its id as prefix. Its reader turns source into IR using shared
 * keywords, its own keywords and opaque `<id>.syntax.<Kind>` nodes. Its
 * writer emits exactly the keywords in `writes`; any other keyword disables
 * the target with one located refusal per use. Bump `version` when what a
 * plugin reads or writes changes, so reports stay comparable.
 */
export const PLUGINS = Object.freeze({
  lira: { id: "lira", version: "1", entry: "@mmilad/lira", keywords: [], writes: WRITERS.lira.supports, opaque: false },
  ts: { id: "ts", version: "1", entry: "@mmilad/lira/typescript", optional: "typescript",
    keywords: LANGUAGE_KEYWORDS.filter(k => k.id.startsWith("ts.")), writes: WRITERS.ts.supports, opaque: true },
  py: { id: "py", version: "1", entry: "@mmilad/lira/python", optional: "@lezer/python",
    keywords: LANGUAGE_KEYWORDS.filter(k => k.id.startsWith("py.")), writes: WRITERS.py.supports, opaque: true },
});

/** Every keyword the target cannot write, with its first path. */
export function blockers(ir, target) {
  const writer = WRITERS[target];
  if (!writer) return [];
  const seen = new Map();
  for (const { keyword, path } of keywordsOf(ir)) {
    // A validated native numeric token may bridge to an EXISTING portable
    // number literal. The target never writes the native keyword itself.
    const node=keyword==="ts.signed_number_literal"&&["lira","py"].includes(target)&&["script","module"].includes(ir.module?.sourceKind)&&!Object.hasOwn(ir.module,"tsTrivia")
      ?path.split("/").slice(1).reduce((v,k)=>v&&Object.hasOwn(v,k)?v[k]:undefined,ir):undefined;
    const supported = writer.supports.has(keyword) || (isOpaqueKeyword(keyword) && keyword.startsWith(writer.opaque + ".")) || portableSignedNumber(node)!==undefined;
    if (!supported && !seen.has(keyword + " " + path)) seen.set(keyword + " " + path, { keyword, path });
  }
  return [...seen.values()].map(b => ({ ...b, message: `${target} cannot express ${b.keyword}. ${hint(b.keyword)}`.trim() }));
}

/** Issues for every blocker, shared by the API and the experimental emit entry. */
export function blockerIssues(ir, target, outputIssue, label = target) {
  return blockers(ir, target).map(b =>
    outputIssue(label, Object.assign(Error(b.message), { path: b.path }), { keyword: b.keyword }));
}

/** Per-target analysis used by the keywords target and the coverage report. */
export function keywordReport(ir) {
  const found = keywordsOf(ir);
  return {
    keywords: [...new Set(found.map(k => k.keyword))].sort(),
    targets: Object.fromEntries(Object.keys(WRITERS).map(t => [t, blockers(ir, t).map(({ keyword, path }) => ({ keyword, path }))])),
  };
}
