// @ts-nocheck
// LIRA-161: pure TypeScript type and signature spelling; compiler-backed
// uncertainty, source/diagnostic recording, expression, parameter default and
// declaration tracing remain with their current callers. No compiler import.
import { validNativeTypeLiteral } from "./native-type-literals.mts";

// Existing native chain/name spelling rule, shared with the TS expression
// and declaration writers. This is not a compiler identifier/keyword check.
const CHAIN_NAME = /^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u;
export const nativeNameSpelling = (name: any) => CHAIN_NAME.test(name);

// Opaque TypeScript keeps its exact text (D059). Parenthesize it where an
// operator could bind into it; the reader removes the parentheses again.
const wrapOpaque = (t: any) => t?.kind === "opaque" ? `(${t.text})` : emitTsType(t);
// `T | null[]` would mean a union with an array of null (LIRA-64); the same
// holds for any union, and `readonly T[][]` differs from `(readonly T[])[]`.
// LIRA-107: below a TypeScript-only kind the reader keeps parentheses as
// explicit ts.paren groups, so such parts are printed as they are.
const grouped = (t: any) => ["ts.union","nullable","ts.function","ts.conditional"].includes(t?.kind);
// LIRA-112: `(keyof T)[]` differs from `keyof T[]`; above TypeScript-only
// kinds the reader drops parentheses, so the writer restores them.
const arrayElement = (t: any) => grouped(t) || ["ts.readonly", "ts.keyof", "ts.intersection", "ts.readonly_tuple"].includes(t?.kind) ? `(${emitTsType(t)})` : wrapOpaque(t);

function emitTsTupleElement(e: any): any {
  if (!e || !e.type || Object.keys(e).some((k: any) =>!["type","label","optional","rest"].includes(k)) || (e.optional !== undefined && e.optional !== true) || (e.rest !== undefined && e.rest !== true)) throw Error("Invalid tuple element");
  if (e.label !== undefined) {
    if (typeof e.label !== "string" || !CHAIN_NAME.test(e.label)) throw Error("Invalid tuple label");
    return `${e.rest ? "..." : ""}${e.label}${e.optional ? "?" : ""}: ${emitTsType(e.type)}`;
  }
  if (e.optional && e.rest) throw Error("Invalid unnamed tuple modifiers");
  return `${e.rest ? "..." : ""}${emitTsType(e.type)}${e.optional ? "?" : ""}`;
}
export function emitNativeTypeParameters(ps: any): any {
  if (ps === undefined) return "";
  if (!Array.isArray(ps) || !ps.length) throw Error("Native type parameters need an ordered nonempty list");
  return `<${ps.map((p: any) =>{
    if (!p || typeof p.name!=="string" || !CHAIN_NAME.test(p.name) || Object.keys(p).some((k: any) =>!["name","constraint","default"].includes(k))) throw Error("Invalid native type parameter");
    return p.name+(p.constraint===undefined?"":` extends ${emitTsType(p.constraint)}`)+(p.default===undefined?"":` = ${emitTsType(p.default)}`);
  }).join(", ")}>`;
}
function emitNativeFunctionParameter(p: any): any {
  if(!p || typeof p.name!=="string" || !CHAIN_NAME.test(p.name) || !p.type || Object.keys(p).some((k: any) =>!["name","type","rest","optional"].includes(k)) || (p.rest!==undefined&&p.rest!==true) || (p.optional!==undefined&&p.optional!==true) || (p.rest&&p.optional) || (p.name==="this"&&(p.rest||p.optional))) throw Error("Invalid native function type parameter");
  return `${p.rest?"...":""}${p.name}${p.optional?"?":""}: ${emitTsType(p.type)}`;
}
export function emitNativeTypeMember(m: any): any {
  if (!m || typeof m!=="object") throw Error("Invalid native type member");
  if (m.kind==="opaque" && m.language==="ts") return m.text;
  const keys=(...allowed)=>Object.keys(m).every((k: any) =>["kind",...allowed].includes(k));
  const bool=(k: any) =>m[k]===undefined || m[k]===true;
  const name=typeof m.name==="string" && CHAIN_NAME.test(m.name);
  if (m.kind==="ts.property_signature") {
    if(!keys("name","type","readonly","optional") || !name || !m.type || !bool("readonly") || !bool("optional")) throw Error("Invalid native property signature");
    return `${m.readonly?"readonly ":""}${m.name}${m.optional?"?":""}: ${emitTsType(m.type)};`;
  }
  // Only for the reader's exact spelling checks. The public raw unit
  // emitter guards this projection; the fixed checked candidate substitutes
  // the retained text and reimports the complete original IR.
  if(m.kind==="ts.computed_property_signature") {
    const key=m.key, id=key?.identifier;
    if(!keys("key","type","readonly","optional","text") || !m.type || !bool("readonly") || !bool("optional") ||
       key?.kind!=="ts.computed_type_key" || Object.keys(key).some((k: any) =>!["kind","identifier"].includes(k)) ||
       !id || Object.keys(id).some((k: any) =>k!=="name") || typeof id.name!=="string" || !CHAIN_NAME.test(id.name) ||
       typeof m.text!=="string" || !m.text.trim())throw Error("Invalid native computed type member");
    return m.text;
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
export function emitNativeTypeMembers(members: any): any {
  if(!Array.isArray(members)) throw Error("Native structural type needs ordered members");
  return members.length?`{\n${members.map((m: any) =>"  "+emitNativeTypeMember(m)).join("\n")}\n}`:"{}";
}
export function emitNativeHeritageEntry(h: any): any {
  if(h?.kind==="opaque" && h.language==="ts") return h.text;
  if(!h||typeof h.name!=="string"||!CHAIN_NAME.test(h.name)||Object.keys(h).some((k: any) =>!["name","args"].includes(k))||(h.args!==undefined&&(!Array.isArray(h.args)||!h.args.length))) throw Error("Invalid native interface heritage");
  return h.name+(h.args?`<${h.args.map(emitTsType).join(", ")}>`:"");
}
export function emitNativeInterfaceHeritage(heritage: any): any {
  if(heritage===undefined) return "";
  if(!Array.isArray(heritage)||!heritage.length) throw Error("Native interface heritage needs ordered entries");
  return " extends "+heritage.map(emitNativeHeritageEntry).join(", ");
}
export function emitTsType(t: any): any {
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
    if(t.kind==="ts.conditional") {
      if(Object.keys(t).some((k: any) =>!["kind","check","extends","whenTrue","whenFalse"].includes(k))||![t.check,t.extends,t.whenTrue,t.whenFalse].every(Boolean))throw Error("Invalid native conditional type");
      return `${emitTsType(t.check)} extends ${emitTsType(t.extends)} ? ${emitTsType(t.whenTrue)} : ${emitTsType(t.whenFalse)}`;
    }
    if(t.kind==="ts.mapped"||t.kind==="ts.infer") {
      const mapped=t.kind==="ts.mapped",b=t.binder;
      if(Object.keys(t).some((k: any) =>!(mapped?["kind","binder","readonly","nameType","optional","value"]:["kind","binder"]).includes(k))||!b||typeof b.name!=="string"||!CHAIN_NAME.test(b.name)||Object.keys(b).some((k: any) =>!["name","constraint"].includes(k))||(b.constraint!==undefined&&!b.constraint))throw Error("Invalid native computation binder");
      if(!mapped)return "infer "+b.name+(b.constraint!==undefined?" extends "+emitTsType(b.constraint):"");
      const mod=(v: any,token: any)=>v===undefined?"":v==="plain"?token:v==="add"?"+"+token:v==="remove"?"-"+token:(()=>{throw Error("Invalid mapped modifier");})();
      if(!b.constraint||!t.value||(t.nameType!==undefined&&!t.nameType))throw Error("Invalid native mapped type");
      const ro=mod(t.readonly,"readonly"),opt=mod(t.optional,"?");
      return "{ "+(ro?ro+" ":"")+"["+b.name+" in "+emitTsType(b.constraint)+(t.nameType?" as "+emitTsType(t.nameType):"")+"]"+opt+": "+emitTsType(t.value)+"; }";
    }
    if (t.kind === "ts.type_literal") {
      if(Object.keys(t).some((k: any) =>!["kind","members"].includes(k))) throw Error("Invalid native type literal");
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
    if (t.kind === "function") return `((${t.params.map((p: any, k: any) => `p${k}: ${emitTsType(p)}`).join(", ")}) => ${emitTsType(t.returns)})`;
    if (t.kind === "record") return `{ ${t.fields.map((f: any) => `${f.name}: ${emitTsType(f.type)}`).join("; ")} }`;
  }
  if (t === "string" || t === "number" || t === "boolean") return t;
  if (t === "null") return "null";
  return t;
}

export function emitNativeTypeArgs(args: any): any {
  if (args === undefined) return "";
  if (!Array.isArray(args) || !args.length || args.some((a: any) => !a?.type || Object.keys(a).length !== 1)) throw Error("Invalid generic type arguments");
  return `<${args.map((a: any) => emitTsType(a.type)).join(", ")}>`;
}
// LIRA-109 (D107): `T extends C = D`, in declaration order.
const emitTsTypeParam = (name: any, bound: any) => name +
  (bound?.constraint !== undefined ? ` extends ${emitTsType(bound.constraint)}` : "") +
  (bound?.default !== undefined ? ` = ${emitTsType(bound.default)}` : "");
export const emitTsTypeParams = (node: any) => node.typeParams?.length
  ? `<${node.typeParams.map((t: any, i: any) => emitTsTypeParam(t, node.typeBounds?.[i])).join(", ")}>` : "";
