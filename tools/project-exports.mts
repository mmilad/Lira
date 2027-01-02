// Export scanning and the opaque export tokenizer.
import { isNativeDefaultFunctionShape, isNativeDefaultClassShape } from "./bidirectional/native-projections.mjs";

export const meaningOf = (n: any) => n.kind === "class" ? "both" : n.kind === "interface" || n.kind === "type" || (n.op === "ts.type_alias" || n.op === "ts.interface") ? "type" : "value";
export const itemMeaning = (n: any, item?: any) => n.typeOnly === true || item?.typeOnly === true ? "type" : "any";
// A type use accepts every meaning (a value through typeof); a value use
// needs a value.
export const serves = (meaning: any, lane: any) => meaning === "any" || meaning === "both" || meaning === lane;
export const collide = (a: any, b: any) => a === "any" || b === "any" || a === "both" || b === "both" || a === b;

// Each export entry: name, local, path (the declaration, or the import or
// re-export item that forwards it), at (the export item), meaning, and for
// LIRA-103 `forward` ({ source, imported }: follow that module's export) and
// `exportLane: "type"` (export type, a type item, or a type-only import:
// TypeScript erases the name at run time, so only type uses can reach it).
export const typeLane = (flag: any) => flag ? { exportLane: "type" } : {};
// Ambient external declaration files implicitly export named declarations
// only in the absence of an explicit export declaration/assignment. Export
// modifiers do not disable that binder rule. Imports are never implicitly
// re-exported. Unsupported ambient text is an uncertain provider, not proof.
export function implicitDeclarationExports(ir: any): any {
  return ir.module.sourceKind==="module"&&!ir.body.some((n: any) =>n.op==="export"||(n.op==="opaque"&&/^(ExportDeclaration|ExportAssignment|NamespaceExportDeclaration)$/.test(n.syntax)));
}
export function exportsOf(ir: any, includeDeclarationSignatures: any=false, implicit: any=false): any {
  const declaredShape=(n: any) =>n.op==="define"||n.op==="ts.type_alias"||n.op==="ts.interface"||n.op==="ts.namespace"||(includeDeclarationSignatures&&n.op==="ts.signature");
  const declared = new Map();
  const add = (name: any, entry: any) => declared.set(name, [...(declared.get(name) ?? []), entry]);
  ir.body.forEach((n: any, i: any) => {
    if (declaredShape(n) && n.name) add(n.name, { path: "/body/" + i, meaning: meaningOf(n) });
    if(n.op==="ts.variable_group") n.declarations.forEach((d: any, j: any) =>add(d.name,{path:`/body/${i}/declarations/${j}`,meaning:"value"}));
    // A re-exported import points at its import item; follow the import edge
    // from there. LIRA-106: so does `import type D from` (item name "default").
    if (n.op === "import" && (n.style === "named" || n.style === "default")) n.items.forEach((item: any, k: any) => add(item.alias ?? item.name, {
      path: `/body/${i}/items/${k}`, meaning: itemMeaning(n, item), forward: { source: n.source, imported: item.name },
      ...typeLane(n.typeOnly === true || item.typeOnly === true) }));
    // Namespace objects are not followed (namespace barrels stay separate).
    if (n.op === "import" && n.style === "namespace") add(n.alias, { path: "/body/" + i, meaning: itemMeaning(n), ...typeLane(n.typeOnly === true) });
  });
  const out: any[] = [];
  ir.body.forEach((n: any, i: any) => {
    if (isNativeDefaultFunctionShape(n)) out.push({name:"default",local:n.name,path:"/body/"+i,meaning:"value"});
    else if (isNativeDefaultClassShape(n)) out.push({name:"default",local:n.name,path:"/body/"+i,meaning:"both"});
    else if (declaredShape(n) && (n.modifiers?.export || implicit)) out.push({ name: n.name, local: n.name, path: "/body/" + i, meaning: meaningOf(n) });
    if(n.op==="ts.variable_group"&&(n.modifiers.export||implicit)) n.declarations.forEach((d: any, j: any) =>out.push({name:d.name,local:d.name,path:`/body/${i}/declarations/${j}`,meaning:"value"}));
    // LIRA-106: `export default class|interface|function` kept as opaque
    // text is still a default declaration of a known kind (typeProof: it
    // proves the default for type uses only; value uses stay as before).
    const kind = opaqueDefaultKind(n);
    if (kind) out.push({ name: "default", local: null, path: "/body/" + i, meaning: kind, typeProof: true });
    if (n.op !== "export") return;
    // LIRA-105: `export * as ns from "./m.js"` exports one name, m's
    // namespace object; it is never flattened to m's member names. path is
    // the defining statement; nothing in m is a declaration of ns.
    if (n.style === "namespace") {
      out.push({ name: n.namespace.name, local: null, path: "/body/" + i, at: `/body/${i}/namespace`, meaning: "any",
        namespace: { source: n.source }, ...typeLane(n.typeOnly === true) });
      return;
    }
    n.items.forEach((item: any, k: any) => {
      const at = `/body/${i}/items/${k}`, name = item.alias ?? item.name, type = n.typeOnly === true || item.typeOnly === true;
      // export { a as b } from "./m.js" forwards m's export a; it binds nothing here.
      if (typeof n.source === "string") {
        out.push({ name, local: null, path: at, at, meaning: type ? "type" : "any", forward: { source: n.source, imported: item.name }, ...typeLane(type) });
        return;
      }
      const found = declared.get(item.name);
      // export { X } exports every local meaning of X (a type and a value of the same name).
      if (!found) out.push({ name, local: item.name, path: null, at, meaning: "any", ...typeLane(type) });
      else for (const d of found) out.push({ name, local: item.name, path: d.path, at, meaning: d.meaning,
        ...(d.forward ? { forward: d.forward } : {}), ...typeLane(type || d.exportLane === "type") });
    });
  });
  return out;
}

// Tokens of opaque TypeScript text, read lazily and only as far as needed.
// Whitespace and comments are skipped. A token the reader cannot classify
// safely (template, escape, unterminated comment) yields null, which callers
// treat as "any name may come from here".
const SPACE = /\s+|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?\*\//y;
const NAME = /[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*/uy;
const STRING = /(["'])((?:(?!\1)[^\\\n\r])*)\1/y;
export function tokens(text: any): any {
  let i = 0;
  const at = (re: any) => { re.lastIndex = i; const m = re.exec(text); if (m) i = re.lastIndex; return m; };
  return () => {
    while (at(SPACE));
    if (i >= text.length) return { type: "end" };
    if (text.startsWith("/*", i)) return null;
    let m;
    if ((m = at(NAME))) return { type: "name", value: m[0] };
    if ((m = at(STRING))) return { type: "string", value: m[2] };
    if (/[\\`"']/.test(text[i])) return null;
    return { type: "punct", value: text[i++] };
  };
}
const isPunct = (t: any, value: any) => t?.type === "punct" && t.value === value;
const isWord = (t: any, value: any) => t?.type === "name" && t.value === value;

// Names one top-level opaque statement may export: undefined when it is not
// an export, { names: [...] } for a finite list, { names: null } when any
// name may come from it and { names: null, default: false } for `export *`,
// which never re-exports `default`.
const ANY = { names: null };
export function exportedNames(text: any): any {
  const next = tokens(text);
  let t = next();
  // Decorators may precede `export` on a class: `@a.b(...)` or `@(...)`.
  // A decorator this reader cannot skip leaves the statement uncertain.
  const skipCall = () => {
    for (let depth = 1; depth;) {
      t = next();
      if (!t || t.type === "end") return false;
      if (isPunct(t, "(")) depth++;
      if (isPunct(t, ")")) depth--;
    }
    t = next();
    return true;
  };
  const decorated = isPunct(t, "@");
  while (isPunct(t, "@")) {
    t = next();
    if (isPunct(t, "(")) { if (!skipCall()) return ANY; continue; }
    for (;;) {
      if (t?.type !== "name") return ANY;
      t = next();
      if (!isPunct(t, ".")) break;
      t = next();
    }
    if (isPunct(t, "(") && !skipCall()) return ANY;
  }
  if (!t) return decorated ? ANY : undefined;
  if (!isWord(t, "export")) return;
  t = next();
  if (isWord(t, "default")) return { names: ["default"] };
  // `export type { T }` and `export type * from` list names like their value forms.
  if (isWord(t, "type")) { t = next(); if (!isPunct(t, "{") && !isPunct(t, "*")) return ANY; }
  if (isPunct(t, "*")) {
    t = next();
    if (isWord(t, "from")) return { names: null, default: false };
    if (!isWord(t, "as")) return ANY;
    t = next();
    return t?.type === "name" || t?.type === "string" ? { names: [t.value] } : ANY;
  }
  if (!isPunct(t, "{")) return ANY;
  // `{ [type] local [as exported], ... }`; the exported name is always last.
  const names = [];
  for (;;) {
    const parts: any[] = [];
    for (t = next(); t?.type === "name" || t?.type === "string"; t = next()) parts.push(t);
    if (!isPunct(t, ",") && !isPunct(t, "}")) return ANY;
    const word = (k: any) => parts[k].type === "name" ? parts[k].value : null;
    if (parts.length) {
      const shaped = parts.length === 1 || (parts.length === 2 && word(0) === "type") ||
        (parts.length === 3 && word(1) === "as") || (parts.length === 4 && word(0) === "type" && word(2) === "as");
      if (!shaped) return ANY;
      names.push(parts.at(-1).value);
    } else if (isPunct(t, ",")) return ANY;
    if (isPunct(t, "}")) return { names };
  }
}

// LIRA-106: the kind of a default declaration kept as opaque text. The
// compiler's statement kind fixes what the declaration means (a class is a
// type and a value, an interface a type, a function a value); the text must
// start with `export default` (decorators allowed). Anything else, including
// `export default <expression>`, is not a proven default.
const DEFAULT_KINDS = { ClassDeclaration: "both", InterfaceDeclaration: "type", FunctionDeclaration: "value" };
export function opaqueDefaultKind(n: any): any {
  if (n.op !== "opaque" || n.language !== "ts" || !Object.hasOwn(DEFAULT_KINDS, n.syntax)) return null;
  const found = exportedNames(typeof n.text === "string" ? n.text : "");
  return found?.names?.length === 1 && found.names[0] === "default" ? (DEFAULT_KINDS as any)[n.syntax] : null;
}

// Top-level opaque text that may add exports the IR does not list, such as
// `export { f as g } from "./a"`, `export * from`, `export =` or an exported
// declaration the reader could not model.
export function opaqueExportsOf(ir: any, includeDeclarationSignatures: any=false, implicit: any=false): any {
  const out: any[] = [];
  ir.body.forEach((n: any, i: any) => {
    // LIRA-113 (D111): an exported bodyless signature provides its name as
    // its opaque text did before; it proves no binding on its own.
    if (n.op === "ts.signature" && n.modifiers?.export && !includeDeclarationSignatures) return out.push({ path: "/body/" + i, names: [n.name] });
    if (n.op !== "opaque") return;
    const declared = /^(ExportDeclaration|ExportAssignment)$/.test(n.syntax);
    const found = exportedNames(typeof n.text === "string" ? n.text : "") ?? (declared ? ANY : undefined);
    if (found) out.push({ path: "/body/" + i, ...found });
  });
  if(implicit) for(const local of opaqueLocalsOf(ir,includeDeclarationSignatures)){
    const root=ir.body[Number(local.path.split("/").at(-1))];
    if(!/^(ImportDeclaration|ImportEqualsDeclaration)$/.test(root?.syntax??"")&&!out.some((o: any) =>o.path===local.path)) out.push(local);
  }
  return out;
}

export const mayProvide = (o: any, name: any) => o.names ? o.names.includes(name) : !(o.default === false && name === "default");

// Some opaque top-level declarations still have a plainly spelled one-name
// header. Only use that name to rule out unrelated opaque locals; never use
// it as proof of a binding or namespace. Lists, imports and tricky headers
// remain possible providers of any name.
export function opaqueLocalsOf(ir: any, includeDeclarationSignatures: any=false): any {
  const out: any[] = [];
  ir.body.forEach((n: any, i: any) => {
    // LIRA-113 (D111): a bodyless signature names one local, as its opaque text did.
    if (n.op === "ts.signature" && !includeDeclarationSignatures) return out.push({ path: "/body/" + i, names: [n.name] });
    if (n.op !== "opaque" || !/^(ClassDeclaration|FunctionDeclaration|TypeAliasDeclaration|InterfaceDeclaration|VariableStatement|EnumDeclaration|ModuleDeclaration|ImportDeclaration|ImportEqualsDeclaration)$/.test(n.syntax)) return;
    const next = tokens(typeof n.text === "string" ? n.text : "");
    let t = next();
    while (t?.type === "name" && /^(export|default|declare|abstract|async|const)$/.test(t.value)) t = next();
    const prefix = t?.type === "name" ? t.value : "";
    const expected = ({ ClassDeclaration: ["class"], FunctionDeclaration: ["function"], TypeAliasDeclaration: ["type"],
      InterfaceDeclaration: ["interface"], EnumDeclaration: ["enum"], ModuleDeclaration: ["namespace", "module"] } as any)[n.syntax];
    let names = null;
    if (expected?.includes(prefix)) {
      t = next();
      if (prefix === "function" && isPunct(t, "*")) t = next();
      // The name only rules others out when it is a complete plain ASCII
      // token. An escape (`F\u006fo` is `Foo` to TypeScript) stops the name
      // pattern early, and non-ASCII identifier tables may differ from
      // TypeScript's: such a prefix proves nothing, so the text stays a
      // possible provider of any name. The next token must start cleanly
      // (`extends`, `<`, `=`, `{`, `(`...): the scanner yields null at an
      // escape, and a non-ASCII character there may continue the name.
      const after = t?.type === "name" && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(t.value) ? next() : null;
      if (after && !(after.type === "punct" && after.value.charCodeAt(0) >= 0x80)) names = [t.value];
    }
    out.push({ path: "/body/" + i, names });
  });
  return out;
}
