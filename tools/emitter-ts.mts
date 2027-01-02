// TypeScript declaration emission and the public emitTypeScript entry.
import { checkModuleSpellings } from "./bidirectional/module-spelling.mts";
import { emitTsType, emitNativeTypeParameters, emitNativeTypeMembers, emitNativeInterfaceHeritage, emitTsTypeParams, nativeNameSpelling } from "./bidirectional/ts-type-spelling.mts";
import { checkBindings } from "./lira_semantics.mts";
import { isNativeClassImplementsShape, isNativeClassExtendsShape, isMixedRuntimeDefaultImportShape, hasNativeDeclarationProjection, hasNativeCatchPattern } from "./bidirectional/native-projections.mjs";
import { mod, setTsContext, tsContext, trace } from "./emitter-state.mts";
import { indexPaths, traced } from "./emitter-trace.mts";
import { TS_HELPERS } from "./emitter-ts-helpers.mts";
import { hasExportedMain } from "./emitter-shared.mts";
import { emitTsExpr, emitModuleTokenTraced } from "./emitter-ts-expr.mts";
import { emitModuleSpelling as emitModuleSpellingFallback } from "./emitter-spelling.mts";
import { emitTsParams, emitTsCallableReturn, emitTsBody, emitTsStmt, emitTsVisibility } from "./emitter-ts-body.mts";

const emitModuleSpellingTraced = (node: any, imported: any) => node.sourceSpelling ? emitModuleTokenTraced(node.sourceSpelling, node, imported) : emitModuleSpellingFallback(node, imported);

function emitTsMemberRaw(member: any, indent: any, imported: any) {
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

function emitTsDeclRaw(node: any, imported: any) {
  if (node.op === "opaque") return node.text;
  if (node.op === "ts.interface") {
    if(typeof node.name!=="string" || !nativeNameSpelling(node.name) || !node.modifiers || Object.keys(node.modifiers).some((k: any) =>!["export","declare"].includes(k)||node.modifiers[k]!==true)) throw Error("Invalid native interface");
    const mods=(node.modifiers.export?"export ":"")+(node.modifiers.declare?"declare ":"");
    return `${mods}interface ${node.name}${emitNativeTypeParameters(node.typeParameters)}${emitNativeInterfaceHeritage(node.heritage)} ${emitNativeTypeMembers(node.members)}`;
  }
  if (node.op === "ts.type_alias") {
    if(typeof node.name!=="string" || !nativeNameSpelling(node.name) || !node.type || !node.modifiers || Object.keys(node.modifiers).some((k: any) =>!["export","declare"].includes(k)||node.modifiers[k]!==true)) throw Error("Invalid native type alias");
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
    if (node.style === "default") {
      if(node.items.length===1)return `import ${whole}${node.items[0].alias} from ${from};`;
      if(!isMixedRuntimeDefaultImportShape(node))throw Error("Invalid mixed runtime default import");
      return `import ${node.items[0].alias}, { type ${node.items[1].name} } from ${from};`;
    }
    const parts = node.items.map((it: any) =>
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
    const parts = node.items.map((it: any) =>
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
    const members = (node.members || []).map((m: any) => emitTsMember(m, 1, imported)).join("\n");
    return `${exp}interface ${node.name} {\n${members}${members ? "\n" : ""}}`;
  }
  if (node.kind === "class") {
    const exp = mod(node, "export") ? "export " : "";
    const abs = mod(node, "abstract") ? "abstract " : "";
    if(Object.hasOwn(node,"nativeExtends")&&!isNativeClassExtendsShape(node))throw Error("Unsupported native generic class extends shape");
    const ext = node.extends ? ` extends ${node.nativeExtends?emitTsType(node.nativeExtends):node.extends}` : "";
    if(Object.hasOwn(node,"nativeImplements")&&!isNativeClassImplementsShape(node))throw Error("Unsupported native generic class implements shape");
    const impl = node.implements?.length
      ? ` implements ${node.nativeImplements?emitTsType(node.nativeImplements[0]):node.implements.join(", ")}`
      : "";
    const members = (node.members || []).map((m: any) => emitTsMember(m, 1, imported)).join("\n");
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

export function emitTypeScript(ir: any, options: any = {}) {
  if(!ir.module?.sourceKind&&hasNativeCatchPattern(ir))throw Error("Native catch pattern requires TypeScript source profile");
  if(hasNativeDeclarationProjection(ir)) throw Error("Native projection requires compiler validation");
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
  setTsContext({ positions, helpers: new Set() });
  const declarations = [];
  try {
    for (const node of ir.body || []) {
      declarations.push(emitTsDecl(node, !!ir.module.sourceKind));
      declarations.push("");
    }
  } finally {
    const used = tsContext.helpers;
    setTsContext(null);
    // Helpers follow the leading imports (two lines per declaration).
    const imports = (ir.body ?? []).findIndex((n: any) => n.op !== "import");
    const head = imports === -1 ? declarations.length : 2 * imports;
    lines.push(...declarations.slice(0, head));
    for (const name of Object.keys(TS_HELPERS)) if (used.has(name)) lines.push(TS_HELPERS[name], "");
    lines.push(...declarations.slice(head));
  }
  if (!ir.module.sourceKind && options.entry && hasExportedMain(ir)) {
    lines.push("main();");
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

export const emitTsMember = traced(emitTsMemberRaw);
export const emitTsDecl = traced(emitTsDeclRaw);
