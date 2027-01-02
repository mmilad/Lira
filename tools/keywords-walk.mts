// IR keyword traversal. Registry and target blockers live in keywords-policy.mts.
// Keyword sets for language plugins (D056, docs/planning/language-plugins.md).
// Every IR node and modifier maps to exactly one keyword. Shared keywords have
// no prefix; language keywords carry the plugin id (ts.*, py.*).

const PRIMITIVES = new Set(["number", "string", "boolean", "null", "void"]);

const opaqueKeyword = (n: any) => `${n.language}.syntax.${n.syntax}`;
export const isOpaqueKeyword = (k: any) => /^[a-z]+\.syntax\.[A-Za-z]+(\.[A-Za-z]+)?$/.test(k);

function nativeTypeParameterKeywords(ps: any,path: any,out: any) {
  (ps??[]).forEach((p: any, i: any) =>{
    const at=`${path}/typeParameters/${i}`;
    out.push({keyword:"ts.type.parameter",path:at});
    if(p.constraint!==undefined) {out.push({keyword:"ts.type_parameter.constraint",path:at+"/constraint"});typeKeywords(p.constraint,at+"/constraint",out);}
    if(p.default!==undefined) {out.push({keyword:"ts.type_parameter.default",path:at+"/default"});typeKeywords(p.default,at+"/default",out);}
  });
}
function nativeSignatureParameterKeywords(p: any,at: any,out: any) {
  out.push({keyword:"ts.type.function.parameter",path:at});
  if(p.optional) out.push({keyword:"ts.type.function.optional",path:at});
  if(p.rest) out.push({keyword:"ts.type.function.rest",path:at});
  if(p.name==="this") out.push({keyword:"ts.type.function.this",path:at});
  typeKeywords(p.type,at+"/type",out);
}
function nativeTypeMemberKeywords(members: any,path: any,out: any) {
  members.forEach((m: any, i: any) =>{
    const at=`${path}/members/${i}`;
    if(m.kind==="opaque") {out.push({keyword:opaqueKeyword(m),path:at});return;}
    out.push({keyword:"ts.type."+m.kind.slice(3),path:at});
    if(m.kind==="ts.computed_property_signature")out.push({keyword:"ts.type.computed_key",path:at+"/key"});
    if(m.readonly) out.push({keyword:"ts.type.member.readonly",path:at});
    if(m.optional) out.push({keyword:"ts.type.member.optional",path:at});
    nativeTypeParameterKeywords(m.typeParameters,at,out);
    if(m.parameter) nativeSignatureParameterKeywords(m.parameter,at+"/parameter",out);
    (m.params??[]).forEach((p: any, j: any) =>nativeSignatureParameterKeywords(p,`${at}/params/${j}`,out));
    typeKeywords(m.type,at+"/type",out);
    typeKeywords(m.returns,at+"/returns",out);
  });
}
function typeKeywords(type: any, path: any, out: any) {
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
  (type.args ?? []).forEach((a: any, i: any) => typeKeywords(a, `${path}/args/${i}`, out));
  (type.types ?? []).forEach((m: any, i: any) => typeKeywords(m, `${path}/types/${i}`, out));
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
  if (type.kind === "ts.tuple") type.elements.forEach((e: any, i: any) =>{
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
    type.params.forEach((p: any, i: any) =>{
      const at=`${path}/params/${i}`;
      nativeSignatureParameterKeywords(p,at,out);
    });
    typeKeywords(type.returns,path+"/returns",out);
    return;
  }
  (type.params ?? []).forEach((p: any, i: any) => typeKeywords(p, `${path}/params/${i}`, out));
  if (type.kind === "function") typeKeywords(type.returns, path + "/returns", out);
  typeKeywords(type.inner, path + "/inner", out);
  typeKeywords(type.element, path + "/element", out);
  typeKeywords(type.key, path + "/key", out);
  typeKeywords(type.value, path + "/value", out);
  (type.fields ?? []).forEach((f: any, i: any) => typeKeywords(f.type, `${path}/fields/${i}/type`, out));
}

function expressionKeyword(e: any) {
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
export function keywordsOf(ir: any) {
  const out: any[] = [];
  function expression(e: any, path: any) {
    if (!e || typeof e !== "object") return;
    out.push({ keyword: expressionKeyword(e), path });
    if (e.kind === "opaque") return;
    if (e.kind === "lambda"||e.kind==="ts.native_callable"||e.kind==="ts.generator_expression") {
      // LIRA-86: an untyped lambda parameter is typed by its call (the checker
      // refuses it anywhere else).
      // LIRA-108: plain type parameters of a lambda are TypeScript only.
      (e.typeParams ?? []).forEach((_: any, i: any) => out.push({ keyword: "ts.type_parameter", path: `${path}/typeParams/${i}` }));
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
      (e.segments ?? []).forEach((s: any, i: any) => {
        expression(s?.index, `${path}/segments/${i}/index`);
        (s?.typeArgs ?? []).forEach((a: any, k: any) => typeKeywords(a.type, `${path}/segments/${i}/typeArgs/${k}/type`, out));
        (s?.args ?? []).forEach((x: any, k: any) => expression(x, `${path}/segments/${i}/args/${k}`));
      });
      return;
    }
    if (e.kind === "ts.object") {
      e.properties.forEach((p: any, i: any) => {
        const at = `${path}/properties/${i}`;
        if (p.property === "spread" || p.property === "computed") out.push({keyword: "ts.object."+p.property, path:at});
        if (p.property === "computed") expression(p.key,at+"/key");
        expression(p.value,at+"/value");
      });
      return;
    }
    if(e.kind==="ts.iife")expression(e.callee,path+"/callee");
    if (e.annotation) typeKeywords(e.annotation.type, path + "/annotation/type", out);
    (e.typeArgs ?? []).forEach((a: any, i: any) => typeKeywords(a.type, `${path}/typeArgs/${i}/type`, out));
    for (const key of ["expr", "receiver", "left", "right", "target", "index", "condition", "then", "else"]) expression(e[key], path + "/" + key);
    (e.kind === "record" ? e.fields : []).forEach((f: any, i: any) => expression(f.value, `${path}/fields/${i}/value`));
    for (const key of ["args", "elements", "parts"]) (e[key] ?? []).forEach((x: any, i: any) => expression(x, `${path}/${key}/${i}`));
  }
  function param(p: any, path: any) {
    if (p.kind === "opaque") return out.push({ keyword: opaqueKeyword(p), path });
    if (p.kind === "ts.this_parameter") return out.push({ keyword: "ts.param.this", path });
    // D115: a TypeScript parameter property (its modifiers are part of it).
    if (p.kind === "ts.parameter_property") out.push({ keyword: "ts.param.property", path });
    typeKeywords(p.type, path + "/type", out);
    paramForm(p, path);
  }
  // LIRA-109 (D107): type parameter constraints and defaults are TypeScript only.
  function typeBounds(n: any, path: any) {
    (n.typeBounds ?? []).forEach((b: any, i: any) => {
      for (const key of ["constraint", "default"]) {
        if (b[key] === undefined) continue;
        out.push({ keyword: "ts.type_parameter." + key, path: `${path}/typeBounds/${i}/${key}` });
        typeKeywords(b[key], `${path}/typeBounds/${i}/${key}`, out);
      }
    });
  }
  // LIRA-108 (D106): rest, optional and default parameters are TypeScript only.
  function pattern(node: any, path: any) {
    node.elements.forEach((e: any, i: any) => {
      if (e.kind === "ts.hole") return;
      const at = path + "/elements/" + i;
      expression(e.computed, at + "/computed");
      expression(e.default, at + "/default");
      if (e.target.elements) pattern(e.target, at + "/target");
    });
  }
  function paramForm(p: any, path: any) {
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
  function define(n: any, path: any) {
    if (n.op === "opaque") return out.push({ keyword: opaqueKeyword(n), path });
    if(n.op==="ts.computed_member") {
      out.push({keyword:n.op,path});
      for(const m of Object.keys(n.modifiers??{}).sort())out.push({keyword:"mod."+m,path});
      expression(n.key,path+"/key"); expression(n.init,path+"/init");
      if("type" in n)typeKeywords(n.type,path+"/type",out);
      if("returns" in n)typeKeywords(n.returns,path+"/returns",out);
      (n.params??[]).forEach((p: any, i: any) =>param(p,`${path}/params/${i}`));
      if(n.body)statements(n.body,path+"/body");
      return;
    }
    out.push({ keyword: "decl." + n.kind, path });
    for (const m of Object.keys(n.modifiers ?? {}).sort()) out.push({ keyword: "mod." + m, path });
    if (n.extends) out.push({ keyword: "rel.extends", path });
    if(n.nativeExtends)typeKeywords(n.nativeExtends,path+"/nativeExtends",out);
    if (n.implements?.length) out.push({ keyword: "rel.implements", path });
    (n.nativeImplements??[]).forEach((h: any, i: any) =>typeKeywords(h,`${path}/nativeImplements/${i}`,out));
    // D091: type parameters of generic functions.
    // LIRA-108 (D106): type parameters of a method are TypeScript only.
    // LIRA-115 (D113): so are those of a class.
    const typeParameter = n.kind === "function" ? "decl.type_parameter" : "ts.type_parameter";
    (n.typeParams ?? []).forEach((_: any, i: any) => out.push({ keyword: typeParameter, path: `${path}/typeParams/${i}` }));
    typeBounds(n, path);
    for (const [i, p] of (n.params ?? []).entries()) param(p, `${path}/params/${i}`);
    if ("returns" in n) typeKeywords(n.returns, path + "/returns", out);
    if ("type" in n) typeKeywords(n.type, path + "/type", out);
    expression(n.init, path + "/init");
    (n.members ?? []).forEach((m: any, i: any) => define(m, `${path}/members/${i}`));
    if (n.body) statements(n.body, path + "/body");
  }
  function statements(list: any, base: any) {
    (list ?? []).forEach((n: any, i: any) => statement(n, `${base}/${i}`));
  }
  function statement(n: any, path: any) {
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
        n.params.forEach((p: any, i: any) =>param(p,`${path}/params/${i}`));
        typeKeywords(n.returns,path+"/returns",out);
        statements(n.body,path+"/body");return;
      case "import":
        out.push({ keyword: n.style === "namespace" ? "decl.import.namespace" : "decl.import", path });
        // LIRA-102: TypeScript type-only imports, whole clause or per item.
        if (n.typeOnly === true) out.push({ keyword: "ts.import.type", path });
        // LIRA-106: a default import (import type D from) has its own keyword.
        if (n.style === "default") out.push({ keyword: "ts.import.default", path });
        (n.items ?? []).forEach((item: any, i: any) => { if (item.typeOnly === true) out.push({ keyword: "ts.import.type", path: `${path}/items/${i}` }); });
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
        (n.items ?? []).forEach((item: any, i: any) => { if (item.typeOnly === true) out.push({ keyword: "ts.export.type", path: `${path}/items/${i}` }); });
        return;
      case "for": out.push({ keyword: "stmt.for_each", path }); break;
      // LIRA-113 (D111): a bodyless function signature with its annotations.
      case "ts.interface":
        out.push({keyword:"ts.interface",path});
        if(n.modifiers?.export) out.push({keyword:"mod.export",path});
        if(n.modifiers?.declare) out.push({keyword:"ts.declare",path});
        nativeTypeParameterKeywords(n.typeParameters,path,out);
        (n.heritage??[]).forEach((h: any, i: any) =>{
          const at=`${path}/heritage/${i}`;
          if(h.kind==="opaque") {out.push({keyword:opaqueKeyword(h),path:at});return;}
          out.push({keyword:"ts.type.interface.heritage",path:at});
          (h.args??[]).forEach((a: any, j: any) =>typeKeywords(a,`${at}/args/${j}`,out));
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
        (n.typeParams ?? []).forEach((_: any, i: any) => out.push({ keyword: "ts.type_parameter", path: `${path}/typeParams/${i}` }));
        typeBounds(n, path);
        n.params.forEach((p: any, i: any) => param(p, `${path}/params/${i}`));
        typeKeywords(n.returns, path + "/returns", out);
        return;
      case "ts.destructuring_assign":
        out.push({keyword:n.op,path});expression(n.value,path+"/value");
        if(n.pattern.kind==="array")n.pattern.targets.forEach((t: any, i: any) =>expression(t,path+"/pattern/targets/"+i));
        else n.pattern.fields.forEach((f: any, i: any) =>expression(f.target,path+"/pattern/fields/"+i+"/target"));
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
        n.caseBlock.clauses.forEach((c: any, i: any) =>{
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
    (n.args ?? []).forEach((x: any, i: any) => expression(x, `${path}/args/${i}`));
    for (const key of ["then", "else", "body", "finally"]) statements(n[key], path + "/" + key);
    if (n.catch) { if(n.catch.pattern){out.push({keyword:"ts.catch_pattern",path:path+"/catch/pattern"});pattern(n.catch.pattern,path+"/catch/pattern");} typeKeywords(n.catch.type,path + "/catch/type",out); statements(n.catch.body, path + "/catch/body"); }
  }
  if (ir.module.sourceKind === "python") {
    ir.body.forEach((n: any, i: any) => {
      if (n.kind === "class") out.push({ keyword: "py.class", path: "/body/" + i });
    });
  }
  if(Object.hasOwn(ir.module,"tsTrivia"))out.push({keyword:"ts.source_trivia",path:"/module/tsTrivia"});
  (ir.module.externals ?? []).forEach((x: any, i: any) => out.push({ keyword: "decl.external", path: "/module/externals/" + i }));
  statements(ir.body, "/body");
  return out;
}
