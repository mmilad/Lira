import {needsModuleSpelling,moduleTokenValue} from "./module-spelling.mjs";
import { validNativeTypeLiteral } from "./native-type-literals.mjs";
import { typeScriptIssues } from "./issues.mjs";
import { ts } from "./platform.mjs";
import { compileUnit } from "./compiler.mjs";
import { TS_HELPERS, emitTsType, emitNativeTypeMember, emitNativeHeritageEntry, nativeSpreadSpelling } from "../emitters.mjs";

const K = ts.SyntaxKind;
// ts.SyntaxKind maps some values to range markers such as FirstStatement.
// Name each kind by its first real member instead.
const KIND_NAMES = new Map();
for (const [name, value] of Object.entries(K)) {
  if (typeof value === "number" && !/^(First|Last)[A-Z]/.test(name) && !KIND_NAMES.has(value)) KIND_NAMES.set(value, name);
}
const kindName = kind => KIND_NAMES.get(kind) ?? String(kind);
// D059: the syntax of an opaque node names its kind, refined by the operator
// where one kind covers many constructs, so refusal reports stay precise.
function syntaxOf(n) {
  if (ts.isBinaryExpression(n)) return `BinaryExpression.${kindName(n.operatorToken.kind)}`;
  if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) return `${kindName(n.kind)}.${kindName(n.operator)}`;
  if ((ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n) || ts.isCallExpression(n)) && n.questionDotToken)
    return `${kindName(n.kind)}.QuestionDotToken`;
  return kindName(n.kind);
}
const opaque = (n, key) => ({ [key]: "opaque", language: "ts", syntax: syntaxOf(n), text: n.getText() });
const range = n => ({ start: n.getStart(), end: n.end });
const primitive = new Map([
  [K.NumberKeyword, "number"], [K.StringKeyword, "string"],
  [K.BooleanKeyword, "boolean"], [K.VoidKeyword, "void"],
]);

class Unsupported extends Error {
  constructor(node, message) {
    super(message);
    this.diagnostic = { code: "unsupported", kind: kindName(node.kind), message, ...range(node) };
  }
}

// LIRA-97: source directives as the compiler itself finds them, never by
// matching string, template or ordinary comment content. The compiler's
// scanner records @ts-ignore and @ts-expect-error comments
// (file.commentDirectives) and its pragma table records leading-comment
// pragmas such as /// <reference>, @ts-nocheck, @ts-check, amd-* and @jsx*
// (file.pragmas). Both are internal fields of the pinned TypeScript 5.9.3
// (compiler.mjs refuses any other version); an absent field means none.
// Source map comments have no compiler meaning but locate the generated
// file for tools; they are found among real comment tokens only.
const SOURCE_MAP_COMMENT = /^\/[/*][#@][ \t]*source(?:Mapping)?URL=/;
const EXPECT_ERROR = ts.CommentDirectiveType?.ExpectError ?? 0;
function commentsOf(file) {
  const text = file.text, found = new Map();
  const add = list => list?.forEach(c => found.set(c.pos, c));
  (function visit(n) {
    if (n.kind >= K.FirstJSDocNode && n.kind <= K.LastJSDocNode) return;
    if (n.kind <= K.LastToken) { add(ts.getLeadingCommentRanges(text, n.pos)); add(ts.getTrailingCommentRanges(text, n.end)); return; }
    for (const c of n.getChildren(file)) visit(c);
  })(file);
  return [...found.values()];
}
const commentKind = (text, start) => text.startsWith("//", start) ? "SingleLineCommentTrivia" : "MultiLineCommentTrivia";
export function sourceDirectives(file) {
  const text = file.text, out = [];
  const shebang = ts.getShebang(text);
  if (shebang) out.push({ directive: "shebang", kind: "ShebangTrivia", start: 0, end: shebang.length });
  for (const [name, value] of file.pragmas ?? []) {
    for (const p of [value].flat()) out.push({ directive: name, kind: commentKind(text, p.range.pos), start: p.range.pos, end: p.range.end });
  }
  for (const d of file.commentDirectives ?? []) {
    out.push({ directive: d.type === EXPECT_ERROR ? "ts-expect-error" : "ts-ignore", kind: commentKind(text, d.range.pos), start: d.range.pos, end: d.range.end });
  }
  for (const c of commentsOf(file)) {
    if (SOURCE_MAP_COMMENT.test(text.slice(c.pos, c.end))) out.push({ directive: "source-map", kind: kindName(c.kind), start: c.pos, end: c.end });
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

// The checker applies @ts-ignore and @ts-expect-error to the first later line
// that is neither blank nor a // comment line, counting from the line where
// the directive ends (checker markPrecedingCommentDirectiveLine). Returns the
// end of that line's content, or the directive's end when no line follows.
function governedEnd(file, end) {
  const starts = file.getLineStarts(), text = file.text;
  for (let line = file.getLineAndCharacterOfPosition(end).line + 1; line < starts.length; line++) {
    const raw = text.slice(starts[line], starts[line + 1] ?? text.length);
    const trimmed = raw.trim();
    if (trimmed !== "" && !/^\s*\/\/.*$/.test(trimmed)) return starts[line] + raw.trimEnd().length;
  }
  return end;
}

// A @ts-ignore or @ts-expect-error comment keeps its exact meaning when it
// and the line it governs lie inside the text of one top-level statement:
// that statement is then kept opaque with its exact text, so the directive
// governs the same code in the output. Every other directive (file pragmas,
// a shebang, source map comments, a directive in leading trivia or one that
// governs code outside its statement) cannot be kept and is refused at its
// own range. Returns the statements to keep opaque and the refusals.
export function directivePlan(file) {
  const keep = new Set(), refused = [], accepted = [];
  for (const d of sourceDirectives(file)) {
    if (d.directive === "ts-ignore" || d.directive === "ts-expect-error") {
      const governs = governedEnd(file, d.end);
      const owner = file.statements.find(n => n.getStart() <= d.start && governs <= n.end);
      if (owner) { keep.add(owner); accepted.push({ ...d, statement: file.statements.indexOf(owner) }); continue; }
      refused.push({ ...d, message: `// @${d.directive} must lie, with the line it governs, inside one top-level statement to be kept` });
      continue;
    }
    const what = d.directive === "shebang" ? "A shebang line" : d.directive === "source-map" ? "A source map comment" : `The ${d.directive} pragma`;
    refused.push({ ...d, message: `${what} cannot be kept in its position; source directives are outside the supported TypeScript subset` });
  }
  return { keep, accepted, refused };
}

// Name the construct so a reader need not look up the kind field.
function reject(node, reason) {
  throw new Unsupported(node, reason ?? `${kindName(node.kind)} is outside the supported TypeScript subset`);
}

function identifier(n) {
  if (!ts.isIdentifier(n) || n.getText() !== n.text) reject(n, "Expected identifier");
  return n.text;
}

// D059: an unmodeled type is kept as an opaque type with its original text.
// The analysis that is running records its source range (synchronous only).
let typeOrigins = null;
// LIRA-126: only compiler-proven tuple modifier/order errors keep their
// exact native tuple text. This preserves raw diagnostic excerpts without
// guessing whether a variadic generic rest is legal.
const TUPLE_FORM_DIAGNOSTICS = new Set([1257,1265,1266,2574,5085,5086,5087]);
const tupleDiagnosticsByFile = new WeakMap();
// Compiler diagnostics can include the literal type syntax as their source
// excerpt. Keep affected newly modeled native forms exact, never normalize
// or suppress their diagnostic facts.
const NATIVE_GENERIC_FORM_DIAGNOSTICS = new Set([2314,2344,2707]);
const FUNCTION_TYPE_FORM_DIAGNOSTICS = new Set([1013,1014,1015,1016,1047,1048,1229,2369,2370,2371,2677,2680,2706,...NATIVE_GENERIC_FORM_DIAGNOSTICS]);
const functionTypeDiagnosticsByFile = new WeakMap();
// Native structural forms preserve exact syntax when the isolated compiler
// diagnoses any part of the newly modeled form. Do not normalize excerpts.
const structuralDiagnosticsByFile = new WeakMap();
const structuralCheckersByFile = new WeakMap();
// The single-unit compiler deliberately does not resolve other files. A
// checker alias to an external module can hide a constraint error (TS2344)
// or a structural incompatibility from this pass. Keep the newly modeled
// native syntax exact at the smallest uncertain boundary when its writer
// would respell any token/trivia that a project diagnostic might quote.
function inferredClassShape(d) {
  return d.members.some(m=>{
    if(ts.isPropertyDeclaration(m)) return !m.type;
    if(ts.isMethodDeclaration(m)||ts.isGetAccessorDeclaration(m)) return !m.type || m.parameters.some(p=>!p.type);
    if(ts.isConstructorDeclaration(m)||ts.isSetAccessorDeclaration(m)) return m.parameters.some(p=>!p.type);
    return false;
  });
}
function externalTypeReference(n,seen=new Set()) {
  const checker=structuralCheckersByFile.get(n.getSourceFile());
  if(!checker) return false;
  if(ts.isImportTypeNode(n)) return true;
  let name=ts.isTypeReferenceNode(n)?n.typeName:ts.isExpressionWithTypeArguments(n)?n.expression:ts.isTypeQueryNode(n)?n.exprName:ts.isComputedPropertyName(n)?n.expression:null;
  if(!name) return false;
  while(ts.isQualifiedName(name)||ts.isPropertyAccessExpression(name)) name=ts.isQualifiedName(name)?name.left:name.expression;
  if(!ts.isIdentifier(name)) return true;
  const symbol=checker.getSymbolAtLocation(name);
  if(!symbol || (symbol.flags&ts.SymbolFlags.Alias)) return true;
  const local=(symbol.declarations??[]).filter(d=>d.getSourceFile()===n.getSourceFile());
  // Check query-dependent uncertainty before the visited-type guard: a
  // prior ordinary type reference to a class is not proof of its value type.
  if(local.length&&(ts.isTypeQueryNode(n)||ts.isComputedPropertyName(n))) return true;
  if(seen.has(symbol)) return false;
  seen.add(symbol);
  // Local value types can be inferred through arbitrarily many initializer,
  // factory and function-body references. The isolated checker cannot prove
  // their project-dependent types. A local typeof/computed-key symbol or a
  // class with inferred member types is uncertain, not a guessed constraint.
  // The caller still keeps valid original spellings structured when exact.
  // Local named type declarations can also transitively carry a constraint;
  // follow same-file type syntax only, with a visited set for recursion.
  return local.some(d=>{
    if(ts.isModuleDeclaration(d)) return true;
    if(ts.isClassDeclaration(d)&&inferredClassShape(d)) return true;
    return (ts.isTypeAliasDeclaration(d)||ts.isTypeParameterDeclaration(d)||ts.isInterfaceDeclaration(d)||ts.isClassDeclaration(d)) && searchExternalTypeUse(d,seen);
  });
}
function searchExternalTypeUse(n,seen) { return externalTypeReference(n,seen) || !!ts.forEachChild(n,c=>searchExternalTypeUse(c,seen)); }
function hasExternalTypeUse(n) { return searchExternalTypeUse(n,new Set()); }
function inExternalTypeApplication(n) {
  for(let parent=n.parent;parent;parent=parent.parent) {
    if((ts.isTypeReferenceNode(parent)||ts.isExpressionWithTypeArguments(parent)) && parent.typeArguments?.some(a=>a.pos<=n.pos&&a.end>=n.end) && externalTypeReference(parent)) return true;
    if(ts.isStatement(parent)) break;
  }
  return false;
}
function exactStructuralType(n,uncertain) {
  const value=type(n,true);
  if(!uncertain || emitTsType(value)===n.getText()) return value;
  const retained=opaque(n,"kind");typeOrigins?.set(retained,n);return retained;
}
const hasStructuralDiagnostic = n => structuralDiagnosticsByFile.get(n.getSourceFile())?.some(d => d.start < n.end && d.end > n.getStart());
const hasFunctionFormDiagnostic = n => functionTypeDiagnosticsByFile.get(n.getSourceFile())?.some(d=>d.start>=n.getStart() && d.end<=n.end);
const hasGenericFormDiagnostic = n => functionTypeDiagnosticsByFile.get(n.getSourceFile())?.some(d=>NATIVE_GENERIC_FORM_DIAGNOSTICS.has(d.code) && d.start>=n.getStart() && d.end<=n.end);
function tupleHasFormDiagnostic(n) {
  return tupleDiagnosticsByFile.get(n.getSourceFile())?.some(d=>d.start>=n.getStart() && d.end<=n.end);
}
// LIRA-107: TypeScript-only type kinds (`ts.` prefix) record their exact
// source range; portable kinds keep their earlier, span-free form.
// Everything below a TypeScript-only kind is read `exact`: the writer must
// reprint the same native syntax there. Parentheses become an explicit group
// (ts.paren), and a form the writer would respell (a function type, whose
// parameter names it renames, or a list or nullable type with an opaque
// part, which it would parenthesize) stays opaque text instead.
const TS_TYPE_KINDS = new Set(["ts.any", "ts.unknown", "ts.undefined", "ts.generic", "ts.union", "ts.readonly", "ts.paren", "ts.keyof", "ts.indexed", "ts.object", "ts.never", "ts.symbol", "ts.bigint", "ts.literal", "ts.intersection", "ts.tuple", "ts.readonly_tuple", "ts.function", "ts.type_literal"]);
function type(n, exact = false) {
  if (!n) return null;
  try {
    const value = modeledType(n, exact);
    // Outside exact parts a parenthesized type keeps the range inside the parentheses.
    if (TS_TYPE_KINDS.has(value?.kind) && !typeOrigins?.has(value)) typeOrigins?.set(value, n);
    return value;
  } catch (error) {
    if (!(error instanceof Unsupported)) throw error;
    const value = opaque(n, "kind");
    typeOrigins?.set(value, n);
    return value;
  }
}

function tupleElement(n) {
  const entry = {};
  let value = n;
  if (ts.isNamedTupleMember(n)) {
    entry.label = identifier(n.name);
    if (n.questionToken) entry.optional = true;
    if (n.dotDotDotToken) entry.rest = true;
    value = n.type;
  } else if (ts.isOptionalTypeNode(n)) { entry.optional = true; value = n.type; }
  else if (ts.isRestTypeNode(n)) { entry.rest = true; value = n.type; }
  entry.type = type(value, true);
  typeOrigins?.set(entry,n);
  return entry;
}
function nativeLiteralType(n) {
  const literal = n.literal;
  const value = ts.isPrefixUnaryExpression(literal) && literal.operator === K.MinusToken ? literal.operand : literal;
  const form = ts.isStringLiteral(value) ? "string" : ts.isNumericLiteral(value) ? "number" : ts.isBigIntLiteral(value) ? "bigint" :
    value.kind === K.TrueKeyword || value.kind === K.FalseKeyword ? "boolean" : ts.isNoSubstitutionTemplateLiteral(value) ? "template" : null;
  const text = literal.getText();
  if (!validNativeTypeLiteral(form,text)) reject(n,"Literal type stays exact opaque text");
  return { kind:"ts.literal", form, text };
}
// LIRA-128: these binders are type syntax, not executable parameter or
// type declarations in the lexical runtime graph. Their original nodes own
// their spans, including unbounded type parameters and named callback inputs.
function nativeTypeParameters(n, structural=false) {
  if (!n.typeParameters) return {};
  if (!simpleTypeParameters(n)) reject(n,"Unsupported native type parameter modifier");
  const uncertain=structural && n.typeParameters.some(hasExternalTypeUse);
  return {typeParameters:n.typeParameters.map(p=>{
    const entry={name:identifier(p.name)};
    if(p.constraint) entry.constraint=exactStructuralType(p.constraint,uncertain);
    if(p.default) entry.default=exactStructuralType(p.default,uncertain);
    typeOrigins?.set(entry,p);
    return entry;
  })};
}
function nativeSignatureParameters(n) {
  if (hasFunctionFormDiagnostic(n) || !n.type || n.parameters.some(p=>p.initializer || p.modifiers?.length || !p.type || !ts.isIdentifier(p.name))) reject(n,"Unsupported or invalid type signature stays exact text");
  return n.parameters.map(p=>{
    const entry={name:identifier(p.name),type:type(p.type,true)};
    if(p.dotDotDotToken) entry.rest=true;
    if(p.questionToken) entry.optional=true;
    typeOrigins?.set(entry,p);
    return entry;
  });
}
function nativeFunctionType(n) {
  return {kind:"ts.function",...nativeTypeParameters(n),params:nativeSignatureParameters(n),returns:returnType(n,n.type,true)};
}
// LIRA-130: type-only members preserve order, exact binder and member ranges.
// A member has no executable body, declaration in the runtime graph, or
// synthesized default. An unsupported member is an explicit opaque child.
function nativeTypeMember(n) {
  let value;
  try {
    if (hasStructuralDiagnostic(n)) reject(n,"Compiler-diagnosed signature stays exact text");
    if (ts.isPropertySignature(n) && n.type && !n.initializer) {
      const modifiers=flags(n,["readonly"]);
      value={kind:"ts.property_signature",name:identifier(n.name),type:type(n.type,true),...(modifiers.readonly?{readonly:true}:{}),...(n.questionToken?{optional:true}:{})};
    } else if (ts.isIndexSignatureDeclaration(n) && n.parameters.length===1 && !n.typeParameters) {
      const modifiers=flags(n,["readonly"]);
      const parameter=nativeSignatureParameters(n)[0];
      if(parameter.optional || parameter.rest || parameter.name==="this") reject(n,"Unsupported index binder");
      value={kind:"ts.index_signature",parameter,type:type(n.type,true),...(modifiers.readonly?{readonly:true}:{})};
    } else if (ts.isMethodSignature(n) || ts.isCallSignatureDeclaration(n) || ts.isConstructSignatureDeclaration(n)) {
      flags(n,[]);
      const method=ts.isMethodSignature(n);
      value={kind:method?"ts.method_signature":ts.isCallSignatureDeclaration(n)?"ts.call_signature":"ts.construct_signature",...(method?{name:identifier(n.name),...(n.questionToken?{optional:true}:{})}:{}),...nativeTypeParameters(n,true),params:nativeSignatureParameters(n),returns:returnType(n,n.type,true)};
    } else reject(n,"Unsupported structural type member");
    if((hasExternalTypeUse(n)||inExternalTypeApplication(n)) && emitNativeTypeMember(value)!==n.getText()) reject(n,"Project-dependent signature spelling stays exact text");
  } catch(error) {
    if(!(error instanceof Unsupported)) throw error;
    value=opaque(n,"kind");
  }
  typeOrigins?.set(value,n);
  return value;
}
function plainRecord(n) {
  return n.members.length>0 && n.members.every(m=>ts.isPropertySignature(m) && !m.questionToken && !m.modifiers?.length && !!m.type && ts.isIdentifier(m.name) && m.name.getText()===m.name.text);
}
function nativeTypeLiteral(n) {
  if (hasStructuralDiagnostic(n)) reject(n,"Compiler-diagnosed structural type stays exact text");
  const value={kind:"ts.type_literal",members:n.members.map(nativeTypeMember)};
  if(inExternalTypeApplication(n) && emitTsType(value)!==n.getText()) reject(n,"Project-dependent type literal spelling stays exact text");
  return value;
}
function needsNativeInterface(n) {
  return !!n.typeParameters || !!n.heritageClauses?.length || n.modifiers?.some(t=>t.kind!==K.ExportKeyword) || n.members.some(m=>
    ts.isPropertySignature(m) ? !m.type || !!m.questionToken || !!m.modifiers?.length || !ts.isIdentifier(m.name) :
    !ts.isMethodSignature(m) || !!m.questionToken || !ts.isIdentifier(m.name));
}
function nativeInterfaceHeritage(n) {
  return (n.heritageClauses??[]).flatMap(clause=>{
    if(clause.token!==K.ExtendsKeyword) reject(clause,"Unsupported interface heritage");
    return clause.types.map(h=>{
      let entry={name:identifier(h.expression),...(h.typeArguments?.length?{args:h.typeArguments.map(a=>type(a,true))}:{})};
      if(hasExternalTypeUse(h) && emitNativeHeritageEntry(entry)!==h.getText()) entry=opaque(h,"kind");
      typeOrigins?.set(entry,h);
      return entry;
    });
  });
}
const nativeTypeShape = value => value && typeof value === "object" && (value.kind === "opaque" || value.kind?.startsWith("ts.") || Object.values(value).some(nativeTypeShape));
function modeledType(n, exact) {
  const part = c => type(c, exact);
  // A list or nullable part kept as opaque text would be parenthesized by
  // the writer; below a TypeScript-only kind the whole list or nullable stays opaque.
  const plain = (c, owner) => {
    const value = part(c);
    if (exact && value?.kind === "opaque") reject(owner, "Exact type part kept as text");
    return value;
  };
  // LIRA-107: explicit parentheses below a TypeScript-only kind.
  if (exact && ts.isParenthesizedTypeNode(n)) return { kind: "ts.paren", type: part(n.type) };
  if (exact && ts.isFunctionTypeNode(n)) return nativeFunctionType(n);
  if (ts.isTypeReferenceNode(n) && !n.typeArguments) return identifier(n.typeName);
  if (ts.isTypeReferenceNode(n) && ts.isIdentifier(n.typeName) && n.typeName.text === "Record" &&
      n.typeArguments?.length === 2) {
    return { kind: "map", key: part(n.typeArguments[0]), value: part(n.typeArguments[1]) };
  }
  // LIRA-107: Name<A, B> keeps its plain name and ordered arguments
  // (TypeScript only; Array<T> stays distinct from T[]). A qualified name
  // stays opaque; an argument the reader cannot model is an opaque argument.
  if (ts.isTypeReferenceNode(n) && n.typeArguments?.length) {
    return { kind: "ts.generic", name: identifier(n.typeName), args: n.typeArguments.map(a => type(a, true)) };
  }
  if (ts.isArrayTypeNode(n)) return { kind: "list", element: plain(n.elementType, n) };
  // LIRA-107: `readonly T[]` (TypeScript only). Other readonly operands
  // (tuples) and other type operators (keyof, unique) stay opaque.
  if (ts.isTypeOperatorNode(n) && n.operator === K.ReadonlyKeyword && ts.isArrayTypeNode(n.type)) {
    return { kind: "ts.readonly", element: type(n.type.elementType, true) };
  }
  if (ts.isTypeOperatorNode(n) && n.operator === K.ReadonlyKeyword && ts.isTupleTypeNode(n.type)) {
    const inner=type(n.type,true);
    if (inner.kind !== "ts.tuple") reject(n,"Readonly tuple operand stays exact opaque text");
    return {kind:"ts.readonly_tuple",type:inner};
  }
  if (ts.isTupleTypeNode(n)) {
    if (tupleHasFormDiagnostic(n)) reject(n,"Compiler-diagnosed tuple modifier/order stays exact opaque text");
    return {kind:"ts.tuple",elements:n.elements.map(tupleElement)};
  }
  if (ts.isIntersectionTypeNode(n)) return {kind:"ts.intersection", types:n.types.map(t=>type(t,true))};
  // LIRA-112 (D110): `keyof T` and `T[K]` (TypeScript only), with exact
  // operands: `keyof (A | B)` keeps its group, `keyof A | keyof B` is a union
  // of two keyof types, and `T[K][J]` nests indexed types. No keys or
  // property types are computed. Other type operators (unique) stay opaque.
  if (ts.isTypeOperatorNode(n) && n.operator === K.KeyOfKeyword) return { kind: "ts.keyof", type: type(n.type, true) };
  if (ts.isIndexedAccessTypeNode(n)) {
    return { kind: "ts.indexed", object: type(n.objectType, true), index: type(n.indexType, true) };
  }
  // T | null is the only union with a portable meaning (nullable).
  if (ts.isUnionTypeNode(n) && n.types.length === 2 && ts.isLiteralTypeNode(n.types[1]) &&
      n.types[1].literal.kind === K.NullKeyword && !ts.isUnionTypeNode(n.types[0])) {
    const inner = plain(n.types[0], n);
    if (inner === "void") reject(n, "Unsupported type void | null");
    return { kind: "nullable", inner };
  }
  // LIRA-107: any other union keeps its members in source order (TypeScript
  // only). The parser makes `A | B | C` one union; a parenthesized member is
  // an explicit ts.paren group.
  if (ts.isUnionTypeNode(n)) return { kind: "ts.union", types: n.types.map(m => type(m, true)) };
  if (ts.isLiteralTypeNode(n) && n.literal.kind === K.NullKeyword) return "null";
  if (ts.isLiteralTypeNode(n)) return nativeLiteralType(n);
  if (n.kind === K.ObjectKeyword) return {kind:"ts.object"};
  if (n.kind === K.NeverKeyword) return {kind:"ts.never"};
  if (n.kind === K.SymbolKeyword) return {kind:"ts.symbol"};
  if (n.kind === K.BigIntKeyword) return {kind:"ts.bigint"};
  // LIRA-107: explicit any and unknown (TypeScript only); an omitted
  // annotation stays null. An untyped field is still `name: unknown` (D042).
  if (n.kind === K.AnyKeyword) return { kind: "ts.any" };
  if (n.kind === K.UnknownKeyword) return { kind: "ts.unknown" };
  // LIRA-108 (D106): explicit `undefined` (TypeScript only), distinct from
  // null, void (a missing result) and an omitted annotation (null).
  if (n.kind === K.UndefinedKeyword) return { kind: "ts.undefined" };
  // LIRA-84: { a: T; b: U } with plain required fields is a record type.
  if (ts.isTypeLiteralNode(n) && plainRecord(n)) {
    return { kind: "record", fields: n.members.map(m => ({ name: identifier(m.name), type: part(m.type) })) };
  }
  if (ts.isTypeLiteralNode(n)) return nativeTypeLiteral(n);
  if (ts.isParenthesizedTypeNode(n)) return type(n.type);
  // Keep the existing proven portable D071 subset unchanged; a native
  // callback cannot use that spelling because parameter names are significant
  // for predicates, exact diagnostic excerpts, and native AST identity.
  if (ts.isFunctionTypeNode(n)) {
    if (hasFunctionFormDiagnostic(n) || (n.type && ts.isTypePredicateNode(n.type)) || n.typeParameters || n.parameters.some(p=>p.dotDotDotToken || p.questionToken || p.initializer || p.modifiers?.length || !p.type || !ts.isIdentifier(p.name) || p.name.text === "this")) return nativeFunctionType(n);
    const shared={kind:"function",params:n.parameters.map(p=>type(p.type)),returns:type(n.type)};
    if(nativeTypeShape(shared)) return nativeFunctionType(n);
    return shared;
  }
  return primitive.get(n.kind) ?? reject(n, `Unsupported type ${kindName(n.kind)}`);
}

// LIRA-114 (D112): the result type of a function, method, arrow function or
// signature (`owner`) may be a type predicate: `x is T`, `asserts x`,
// `asserts x is T` or `this is T`. It is { kind: "ts.predicate", parameter
// or receiver, asserts?, type? } with an exact operand, only when the
// compiler grammar holds and the subject is proven: a parameter of this
// same callable, by its unique plain name (not a rest element, not a name
// inside a destructuring pattern, never an outer or global name), or `this`
// in a non-static method of a class or interface (never a function, an arrow
// with a lexical this, or a static method). Anything else stays opaque text,
// as before, so its diagnostics reprint unchanged. Nothing is read at runtime:
// the predicate adds no references, facts or narrowing.
const boundNames = name => ts.isIdentifier(name) ? [name.text]
  : name.elements.flatMap(e => ts.isOmittedExpression(e) ? [] : boundNames(e.name));
function returnType(owner, n, exact = false) {
  if (!n || !ts.isTypePredicateNode(n)) return type(n, exact);
  let value;
  try {
    value = predicate(owner, n);
  } catch (error) {
    if (!(error instanceof Unsupported)) throw error;
    value = opaque(n, "kind");
  }
  typeOrigins?.set(value, n);
  return value;
}
function predicate(owner, n) {
  if (n.parent !== owner || owner.type !== n) reject(n, "A type predicate outside a result type");
  const value = { kind: "ts.predicate" };
  const subject = n.parameterName;
  if (ts.isThisTypeNode(subject)) {
    const host = owner.parent;
    if (!(ts.isMethodDeclaration(owner) || ts.isMethodSignature(owner)) ||
        !(ts.isClassLike(host) || ts.isInterfaceDeclaration(host) || ts.isTypeLiteralNode(host)) ||
        (owner.modifiers ?? []).some(m => m.kind === K.StaticKeyword)) reject(n, "A this predicate needs a non-static method");
    value.receiver = true;
  } else {
    const name = subject.text;
    const own = owner.parameters.filter(p => boundNames(p.name).includes(name));
    if (subject.getText() !== name || own.length !== 1 || !ts.isIdentifier(own[0].name) || own[0].dotDotDotToken)
      reject(n, "A predicate names one plain parameter of its own callable");
    value.parameter = name;
  }
  if (n.assertsModifier) value.asserts = true;
  if (n.type) value.type = type(n.type, true);
  else if (!n.assertsModifier) reject(n, "A predicate needs a type");
  return value;
}

// D091, LIRA-108: `<T, U>`; LIRA-109: also `<T extends C = D>`. A modifier
// (in, out, const) keeps the callable opaque.
const simpleTypeParameters = n => n.typeParameters.length > 0 &&
  n.typeParameters.every(t => !t.modifiers?.length);

function flags(n, allowed) {
  const result = {};
  for (const token of n.modifiers ?? []) {
    const key = token.getText();
    if (!allowed.includes(key) || result[key]) reject(token, "Unsupported modifier");
    result[key] = true;
  }
  return result;
}

export function importTypeScript(source, moduleName, options = {}) {
  const unit = analyze(source, moduleName, options);
  return { ...unit, issues: typeScriptIssues(unit) };
}

// LIRA-85: names TypeScript cannot find (TS2304, TS2552) that the caller
// asked to assume external, in order of first use. A name used as a value
// anywhere is a value; otherwise it is a type.
function externalNames(file, diagnostics) {
  const found = new Map();
  const starts = new Set(diagnostics.filter(d => d.code === 2304 || d.code === 2552).map(d => d.start));
  (function walk(n) {
    if (ts.isIdentifier(n) && starts.has(n.getStart()) && n.text !== "console") {
      const kind = ts.isTypeReferenceNode(n.parent) && n.parent.typeName === n ? "type" : "value";
      if (!found.has(n.text) || kind === "value") found.set(n.text, found.get(n.text) === "value" ? "value" : kind);
    }
    ts.forEachChild(n, walk);
  })(file);
  return [...found].map(([name, kind]) => ({ kind, name }));
}

function analyze(source, moduleName, { externals = false } = {}) {
  // Honor the exact first-line marker written by the TS backend. An explicit
  // caller-provided name always wins.
  moduleName ??= /^\/\/ module ([A-Za-z_]\w*)[ \t]*(?:\r?\n|$)/.exec(source)?.[1] ?? "input";
  if (!/^[A-Za-z_]\w*$/.test(moduleName)) throw new TypeError("Invalid module name");
  const { file, checker, syntax, diagnostics } = compileUnit(source);
  tupleDiagnosticsByFile.set(file,diagnostics.filter(d=>TUPLE_FORM_DIAGNOSTICS.has(d.code)));
  functionTypeDiagnosticsByFile.set(file,diagnostics.filter(d=>FUNCTION_TYPE_FORM_DIAGNOSTICS.has(d.code)));
  structuralDiagnosticsByFile.set(file,diagnostics);
  structuralCheckersByFile.set(file,checker);
  const base = { source, fileName: file.fileName, diagnostics };
  // True when an identifier resolves to the standard library, not to user code.
  const isGlobal = (n, name) => {
    if (!ts.isIdentifier(n) || n.text !== name) return false;
    const symbol = checker.getSymbolAtLocation(n);
    // An unresolved name is also accepted: the isolated environment has no DOM
    // or Node typings, so console is undeclared unless the file declares it.
    return !symbol || symbol.declarations?.every(d => d.getSourceFile() !== file);
  };
  if (syntax.length) return { ...base, ir: null, errors: syntax.map(d => ({ ...d, kind: "syntax" })) };

  // Build plain data first, then assign addresses once the full tree exists.
  const origins = new WeakMap();
  typeOrigins = origins;
  const scopeNames = new Map();
  const references = [];
  const ambiguousNativeSymbols = new Set();
  const nestedNativeNodes = new Set();
  const computedNativeNodes = new Set();
  const nativeCallableNodes = new Set();
  const nativeNamespaceNodes = new Set();
  function moduleSpelling(n) {
    if (!n || !needsModuleSpelling(n.text, n.getText())) return {};
    try { if(moduleTokenValue(n.getText())!==n.text) reject(n,"Unsupported module string token"); } catch(error) { reject(n,"Unsupported module string token"); }
    return {sourceSpelling:mark(n,{kind:"ts.module_spelling",text:n.getText()})};
  }
  function mark(n, value) {
    origins.set(value, n);
    return value;
  }
  function declare(n, value) {
    scopeNames.set(n, value);
    declaredNodes.push(n);
    return mark(n, value);
  }
  function ref(n, value, symbol = checker.getSymbolAtLocation(n)) {
    references.push({ value, token: n, symbol });
    return mark(n, value);
  }
  // D059: a construct the reader cannot model becomes an opaque node that
  // keeps its syntax kind and exact text. Facts recorded while trying to
  // model it are rolled back, so links never point into a discarded tree.
  const declaredNodes = [];
  const opaqueNodes = new Set();
  // LIRA-118: opaque nodes in the order they were added, so a discarded
  // modeling attempt can remove the ones it added (see ordinaryOrChain).
  const opaqueOrder = [];
  const signatureNodes = new Set();
  const nativeTypeDeclarationNodes = new Set();
  const insideOpaque = n => !!n && !!ts.findAncestor(n, a => opaqueNodes.has(a));
  const checkpoint = () => ({ refs: references.length, decls: declaredNodes.length, kept: opaqueOrder.length });
  function rollback({ refs, decls, kept }) {
    references.length = refs;
    for (const d of declaredNodes.splice(decls)) scopeNames.delete(d);
    for (const o of opaqueOrder.splice(kept)) opaqueNodes.delete(o);
  }
  function guard(model, key) {
    return n => {
      const refs = references.length, decls = declaredNodes.length;
      try {
        return model(n);
      } catch (error) {
        if (!(error instanceof Unsupported)) throw error;
        references.length = refs;
        for (const d of declaredNodes.splice(decls)) scopeNames.delete(d);
        opaqueNodes.add(n);
        opaqueOrder.push(n);
        return mark(n, opaque(n, key));
      }
    };
  }

  // LIRA-109 (D107): type parameter names in declaration order (typeParams,
  // as before) and, when any has a constraint or a default, one bound per
  // type parameter (typeBounds). A bound spans its whole declaration; its
  // types are read exactly, so grouping reprints as written. Bounds are
  // annotations only: they add no reads, links or instantiations.
  function typeParameters(n, value) {
    value.typeParams = n.typeParameters.map(t => identifier(t.name));
    if (!n.typeParameters.some(t => t.constraint || t.default)) return;
    value.typeBounds = n.typeParameters.map(t => {
      const bound = {};
      if (t.constraint) bound.constraint = type(t.constraint, true);
      if (t.default) bound.default = type(t.default, true);
      return mark(t, bound);
    });
  }

  const parameter = guard(n => modelParameter(n), "kind");
  // LIRA-113 (D111): a signature's parameters have exactly read types.
  const exactParameter = guard(n => modelParameter(n, true), "kind");
  // BindingElement owns the symbol, but only its identifier spells the local.
  function bindingPattern(n) {
    const array = ts.isArrayBindingPattern(n);
    const elements = n.elements.map((e, i) => {
      if (ts.isOmittedExpression(e)) return mark(e, { kind: "ts.hole" });
      const element = { kind: "ts.binding_element" };
      if (e.dotDotDotToken) {
        if (e.propertyName || e.initializer || i !== n.elements.length - 1 ||
            n.elements.hasTrailingComma || (!array && !ts.isIdentifier(e.name))) reject(e);
        element.rest = true;
      }
      const key = e.propertyName;
      if (key) {
        if (ts.isComputedPropertyName(key)) element.computed = bindingExpression(key.expression);
        else if (ts.isIdentifier(key) || ts.isStringLiteral(key) || ts.isNumericLiteral(key)) element.key = key.getText();
        else reject(key);
      }
      element.target = ts.isIdentifier(e.name)
        ? mark(e.name, declare(e, { kind: "ts.binding_name", name: identifier(e.name) }))
        : bindingPattern(e.name);
      if (e.initializer) element.default = bindingExpression(e.initializer);
      return mark(e, element);
    });
    return mark(n, { kind: array ? "ts.array_pattern" : "ts.object_pattern", elements });
  }

  function bindingExpression(n) {
    const result = expr(n);
    if (containsOpaque(result)) reject(n);
    return result;
  }

  function inputParameter(n) {
    if (ts.isIdentifier(n.name)) return parameter(n);
    if (n.modifiers || n.dotDotDotToken || n.questionToken) reject(n);
    const value = { kind: "ts.binding_parameter", pattern: bindingPattern(n.name), type: type(n.type) };
    if (n.initializer) value.default = bindingExpression(n.initializer);
    return mark(n, value);
  }

  // LIRA-108: ordinary identifier parameters may be optional, defaulted or rest.
  function modelParameter(n, exact = false) {
    if (n.modifiers || !ts.isIdentifier(n.name) || n.name.getText() === "this" ||
        (n.questionToken && n.initializer) || (n.dotDotDotToken && (n.questionToken || n.initializer)))
      reject(n, "Expected a plain parameter");
    const value = declare(n, { name: identifier(n.name), type: type(n.type, exact) });
    if (n.dotDotDotToken) value.rest = true;
    if (n.questionToken) value.optional = true;
    if (n.initializer) {
      value.default = expr(n.initializer);
      // Opaque text starts inside parentheses; printing it bare can turn a
      // comma expression into two parameters. Keep the whole parameter in
      // that case; structured defaults may receive safe printer grouping.
      if (ts.isParenthesizedExpression(n.initializer) && value.default.kind === "opaque")
        reject(n, "A parenthesized opaque default keeps its text");
    }
    return value;
  }

  function access(n) {
    const parts = [];
    let root = n;
    while (ts.isPropertyAccessExpression(root)) {
      if (root.questionDotToken) reject(root.questionDotToken, "Optional access");
      parts.unshift(identifier(root.name));
      root = root.expression;
    }
    // D089: super.name(...) calls a base class method; the checker allows it only as a call.
    if (root.kind === K.SuperKeyword && parts.length !== 1) reject(root, "Expected a named receiver");
    if (!ts.isIdentifier(root) && root.kind !== K.ThisKeyword && root.kind !== K.SuperKeyword) reject(root, "Expected a named receiver");
    const name = root.kind === K.ThisKeyword ? "this" : root.kind === K.SuperKeyword ? "super" : identifier(root);
    const value = parts.length ? { kind: "member", parts: [name, ...parts] } : { kind: "ref", name };
    return mark(n, ref(root, value));
  }

  const skipParens = n => ts.isParenthesizedExpression(n) ? skipParens(n.expression) : n;

  // LIRA-81 (D084): checked positions printed by Lira's TypeScript writer.
  // Only calls to the exact helper declarations of this file count.
  function positionCall(n, standalone) {
    const name = ts.isIdentifier(n.expression) ? n.expression.text : null;
    if (!name || !liraHelpers.has(name) || n.questionDotToken || n.typeArguments || n.arguments.some(ts.isSpreadElement)) return null;
    if (name === "_lira_put") {
      if (!standalone || n.arguments.length !== 3) return null;
      const [target, index, value] = n.arguments;
      return mark(n, { op: "set", target: { kind: "index", target: expr(target), index: expr(index) }, value: expr(value) });
    }
    if (standalone || n.arguments.length !== 2) return null;
    return mark(n, { kind: "index", target: expr(n.arguments[0]), index: expr(n.arguments[1]) });
  }

  // LIRA-131: a spread is a contextual argument/array element, never a
  // standalone expression. Keep exact spelling when the usual expression
  // printer would change it (including diagnostic excerpts in other files).
  function argument(n) {
    if (!ts.isSpreadElement(n)) return expr(n);
    const operand = expr(n.expression);
    const text = n.getText();
    return mark(n, { kind: "ts.spread", expr: operand, ...(nativeSpreadSpelling(operand) === text ? {} : { text }) });
  }
  function arrayLiteral(n) {
    const spread = n.elements.some(ts.isSpreadElement);
    return mark(n, { kind: "list", elements: n.elements.map(e =>
      spread && ts.isOmittedExpression(e) ? mark(e, {kind:"ts.array_hole"}) : argument(e)) });
  }

  const isComputed = n => ts.isCallExpression(n) || ts.isParenthesizedExpression(n) || ts.isElementAccessExpression(n);
  function call(n, standalone = false) {
    const position = positionCall(n, standalone);
    if (position) return position;
    if (n.questionDotToken || n.typeArguments) reject(n, "Optional or generic call");
    const target = n.expression;
    // console.log(x) and list.push(x) are the TS spellings of the Lira builtins.
    // Optional access (console?.log, xs?.push) is never lowered: the builtin
    // would run unconditionally and drop the short-circuit.
    const chained = ts.isOptionalChain(target);
    if (!chained && ts.isPropertyAccessExpression(target) && target.name.text === "log" &&
        isGlobal(target.expression, "console") && n.arguments.length === 1 && !n.arguments.some(ts.isSpreadElement)) {
      return mark(n, { ...(standalone ? { op: "call" } : { kind: "call" }),
        callee: { kind: "ref", name: "print" }, args: n.arguments.map(argument) });
    }
    if (!chained && standalone && ts.isPropertyAccessExpression(target) && target.name.text === "push" &&
        n.arguments.length === 1 && !n.arguments.some(ts.isSpreadElement) && checker.isArrayType(checker.getTypeAtLocation(target.expression))) {
      return mark(n, { op: "call", callee: { kind: "ref", name: "append" },
        args: [access(target.expression), expr(n.arguments[0])] });
    }
    // LIRA-29 (D087): a method on a computed receiver (a call, an index or a
    // parenthesized value) is an invoke node; a name path stays a callee.
    // LIRA-118: never inside an optional chain (`a?.[0].m()`, `a?.b().m()`):
    // an invoke would evaluate the receiver as a value and drop the
    // short-circuit, so such a call is read as one ts.chain instead.
    if (ts.isPropertyAccessExpression(target) && !chained && !target.questionDotToken && isComputed(target.expression)) {
      if (standalone) reject(n, "A chained call cannot be a statement yet");
      return mark(n, { kind: "invoke", receiver: expr(target.expression), name: identifier(target.name), args: n.arguments.map(argument) });
    }
    const callee = access(n.expression);
    if (["print", "append"].includes(callee.name)) callee.ordinary = true;
    return mark(n, {
      ...(standalone ? { op: "call" } : { kind: "call" }),
      callee, args: n.arguments.map(argument),
    });
  }

  // LIRA-118 (D117): native access chains. A property access, element
  // access or call that the ordinary forms (ref, member, call, invoke,
  // index) cannot express, and every node of an optional chain, is
  //   { kind: "ts.chain", base, segments }
  // read purely from the syntax tree. `base` is the name or `this` the chain
  // starts at, or a parenthesized optional chain: a nested ts.chain base is
  // always a group `( ... )`, the boundary where a short-circuit ends. Each
  // segment is { segment: "property", name } | { segment: "element", index }
  // | { segment: "call", args }, with `optional` true for `?.` and false
  // otherwise, in source (evaluation) order. One chain is one short-circuit
  // unit, exactly as TypeScript parses it: `a?.b.c` is one chain with an
  // optional and a plain segment, `(a?.b).c` a plain segment on a group. The
  // writer reprints the same native syntax, so the receiver of a call, the
  // single evaluation of the base, indices and arguments, and the skipped
  // rest of the chain stay TypeScript's. No member, target or call result
  // is resolved: only the base name and names inside indices and arguments
  // link. A generic call (`f<T>()`), `super`, a non-null assertion, a
  // private name, a tagged template and any other base keep their text.
  function ordinaryOrChain(n, ordinary) {
    if (!ts.isOptionalChain(n)) {
      const before = checkpoint();
      try {
        return ordinary();
      } catch (error) {
        if (!(error instanceof Unsupported)) throw error;
        rollback(before);
      }
    }
    return chain(n);
  }
  function typeUse(n) { return mark(n, { type: type(n, true) }); }
  const assertionNode = n => ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isTypeAssertionExpression(n);
  function chain(n) {
    const steps = [];
    let node = n;
    while (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isCallExpression(node) || ts.isNonNullExpression(node)) {
      steps.unshift(node);
      node = node.expression;
    }
    if (!steps.length) reject(n, "Expected an access chain");
    let base;
    if (ts.isIdentifier(node) || node.kind === K.ThisKeyword) base = access(node);
    else if (ts.isParenthesizedExpression(node) && ts.isOptionalChain(skipParens(node))) base = chain(skipParens(node));
    else if (ts.isParenthesizedExpression(node) && assertionNode(skipParens(node))) base = expr(skipParens(node));
    else reject(node, "A chain starts at a name, this or a parenthesized optional chain");
    const segments = steps.map(step => {
      const optional = !!step.questionDotToken;
      if (ts.isPropertyAccessExpression(step)) return mark(step, { segment: "property", name: identifier(step.name), optional });
      if (ts.isElementAccessExpression(step)) return mark(step, { segment: "element", index: expr(step.argumentExpression), optional });
      if (ts.isNonNullExpression(step)) return mark(step, { segment: "non-null", optional: false });
      return mark(step, { segment: "call", ...(step.typeArguments ? { typeArgs: step.typeArguments.map(typeUse) } : {}), args: step.arguments.map(argument), optional });
    });
    return mark(n, { kind: "ts.chain", base, segments });
  }

  // LIRA-124: property order is native, including prototype setters,
  // computed keys and spreads. A literal property name is not a value read.
  function objectProperty(p) {
    if (ts.isSpreadAssignment(p)) return mark(p, { property: "spread", value: expr(p.expression) });
    if (ts.isShorthandPropertyAssignment(p) && !p.objectAssignmentInitializer) {
      const name = identifier(p.name);
      return mark(p, { property: "shorthand", value: ref(p.name, { kind: "ref", name }, checker.getShorthandAssignmentValueSymbol(p)??null) });
    }
    if (!ts.isPropertyAssignment(p)) reject(p, "Native object methods/accessors stay opaque");
    if (ts.isComputedPropertyName(p.name)) return mark(p, { property: "computed", key: expr(p.name.expression), value: expr(p.initializer) });
    let key;
    if (ts.isIdentifier(p.name)) key = { form: "name", text: identifier(p.name) };
    else if (ts.isStringLiteral(p.name)) key = { form: "string", text: p.name.text };
    else if (ts.isNumericLiteral(p.name) && Number.isFinite(Number(p.name.text))) key = { form: "number", value: Number(p.name.text) };
    else reject(p.name);
    return mark(p, { property: "named", key: mark(p.name,key), value: expr(p.initializer) });
  }
  const logical = n => ts.isBinaryExpression(n) && [K.AmpersandAmpersandToken,K.BarBarToken].includes(n.operatorToken.kind);
  const nullish = n => ts.isBinaryExpression(n) && n.operatorToken.kind === K.QuestionQuestionToken;
  // Native operator syntax carries its exact spelling as well as modeled
  // children. This retains grouping, token spelling and diagnostic excerpts
  // (even where imported values make isolated type checking inconclusive).
  const nativeBinary = new Set(["==", "!=", "&", "|", "^", "<<", ">>", ">>>", "%", "**"]);
  const nativeAssignment = new Set(["=", "+=", "-=", "*=", "/=", "%=", "**=", "&=", "|=", "^=", "<<=", ">>=", ">>>=", "&&=", "||=", "??="]);
  const assignable = n => ts.isIdentifier(skipParens(n)) || ts.isPropertyAccessExpression(skipParens(n)) || ts.isElementAccessExpression(skipParens(n));
  // The checked for-header grammar remains separate: this tranche does not
  // expand its direct or nested clause-expression forms.
  let forClauseDepth = 0;
  function nativeOperator(n) {
    if (forClauseDepth) return null;
    if (ts.isBinaryExpression(n)) {
      const operator = n.operatorToken.getText();
      if (nativeBinary.has(operator)) return mark(n, {kind:"ts.binary_operator", operator, left:expr(n.left), right:expr(n.right), text:n.getText()});
      if (nativeAssignment.has(operator) && assignable(n.left)) return mark(n, {kind:"ts.assignment_expression", operator, target:expr(n.left), right:expr(n.right), text:n.getText()});
    }
    if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && [K.PlusPlusToken,K.MinusMinusToken].includes(n.operator) && assignable(n.operand))
      return mark(n, {kind:"ts.update_expression", operator:n.operator === K.PlusPlusToken ? "++" : "--", prefix:ts.isPrefixUnaryExpression(n), target:expr(n.operand), text:n.getText()});
    if (ts.isDeleteExpression(n)) return mark(n, {kind:"ts.delete", expr:expr(n.expression), text:n.getText()});
    if (ts.isPrefixUnaryExpression(n) && n.operator === K.TildeToken) return mark(n, {kind:"ts.bitwise_not", expr:expr(n.operand), text:n.getText()});
    if (ts.isPrefixUnaryExpression(n) && n.operator === K.PlusToken) return mark(n, {kind:"ts.unary_plus", expr:expr(n.operand), text:n.getText()});
    return null;
  }
  // Native expression projections keep exact source. Ordinary expressions
  // have dynamic receivers; an async arrow keeps its lexical receiver. An
  // explicit function-expression name is a local self-binding, not an export.
  function nativeGenerator(n) {
    if(forClauseDepth||!n.asteriskToken||!n.body||n.modifiers?.some(m=>m.kind===K.AsyncKeyword)||
       (n.typeParameters&&!simpleTypeParameters(n)))reject(n,"Unsupported native generator");
    const expression=ts.isFunctionExpression(n),named=!!n.name;
    if(!expression&&!named)reject(n);
    if((named&&!uniqueBinding(n))||!n.parameters.filter(p=>p.name.getText()!=="this").map(uniqueBinding).every(Boolean)||
       duplicateDiagnostics.some(d=>d.start>=n.getStart()&&d.end<=n.end)||recoveredAmbiguousReference(n))reject(n,"Ambiguous generator binder");
    const modifiers=flags(n,expression?[]:["export"]);
    const value=declare(n,{...(expression?{kind:"ts.generator_expression",receiver:"dynamic",text:n.getText()}:{op:"define",kind:"function",modifiers,nativeGeneratorText:n.getText()}),
      ...(named?{name:identifier(n.name)}:{}),params:n.parameters.map(inputParameter),returns:returnType(n,n.type,true)});
    nativeCallableNodes.add(n);
    if(n.typeParameters)typeParameters(n,value);
    value.body=n.body.statements.map(statement);
    return value;
  }
  function nativeYield(n) {
    const owner=ts.findAncestor(n,ts.isFunctionLike);
    if(forClauseDepth||!owner?.asteriskToken||!nativeCallableNodes.has(owner))reject(n,"Yield outside modeled generator");
    return mark(n,{kind:"ts.yield",delegate:!!n.asteriskToken,expr:n.expression?expr(n.expression):null,text:n.getText()});
  }
  function nativeCallable(n) {
    if(forClauseDepth||n.asteriskToken||n.typeParameters||!n.body)reject(n);
    const arrow=ts.isArrowFunction(n),modifiers=flags(n,["async"]);
    if(arrow&&!modifiers.async)reject(n);
    const named=!arrow&&!!n.name;
    const ordinaryParams=n.parameters.filter(p=>p.name.getText()!=="this");
    if((named&&!uniqueBinding(n))||!ordinaryParams.map(uniqueBinding).every(Boolean))reject(n,"Ambiguous native callable binder");
    if(duplicateDiagnostics.some(d=>d.start>=n.getStart()&&d.end<=n.end)||recoveredAmbiguousReference(n))reject(n,"Recovered ambiguous native callable stays opaque");
    const value=declare(n,{kind:"ts.native_callable",form:arrow?"arrow":"function",receiver:arrow?"lexical":"dynamic",
      async:!!modifiers.async,...(named?{name:identifier(n.name)}:{}),params:n.parameters.map(inputParameter),returns:returnType(n,n.type,true),text:n.getText()});
    nativeCallableNodes.add(n);
    if(ts.isBlock(n.body))value.body=n.body.statements.map(statement);
    else value.expression=expr(n.body);
    return value;
  }
  // Only an immediate parenthesized callable invocation, optionally followed
  // by ordinary property/element/call segments. No inferred call or promise
  // target; the original spelling is authoritative and checked in full scope.
  function nativeIife(n) {
    if(forClauseDepth)return null;
    const steps=[];let base=n;
    while(ts.isPropertyAccessExpression(base)||ts.isElementAccessExpression(base)||ts.isCallExpression(base)){
      steps.unshift(base);base=base.expression;
    }
    if(!ts.isParenthesizedExpression(base)||!steps.length||!ts.isCallExpression(steps[0]))return null;
    const inner=skipParens(base);
    if(!ts.isFunctionExpression(inner)&&!(ts.isArrowFunction(inner)&&inner.modifiers?.some(m=>m.kind===K.AsyncKeyword)))return null;
    if(steps.some(s=>s.questionDotToken||s.typeArguments))reject(n,"Unsupported IIFE chain stays opaque");
    const first=steps[0],callee=nativeCallable(inner);
    const call=mark(first,{kind:"ts.iife",callee,args:first.arguments.map(argument),text:first.getText()});
    if(steps.length===1)return call;
    const segments=steps.slice(1).map(s=>ts.isPropertyAccessExpression(s)?mark(s,{segment:"property",name:identifier(s.name),optional:false}):
      ts.isElementAccessExpression(s)?mark(s,{segment:"element",index:expr(s.argumentExpression),optional:false}):
      mark(s,{segment:"call",args:s.arguments.map(argument),optional:false}));
    return mark(n,{kind:"ts.iife_chain",base:call,segments,text:n.getText()});
  }
  function nativeAwait(n) {
    if(forClauseDepth)reject(n,"Await in unsupported loop header");
    return mark(n,{kind:"ts.await",expr:expr(n.expression),text:n.getText()});
  }
  const expr = guard(modelExpr, "kind");
  function modelExpr(n) {
    if(ts.isFunctionExpression(n)&&n.asteriskToken)return nativeGenerator(n);
    if(ts.isYieldExpression(n))return nativeYield(n);
    if(ts.isFunctionExpression(n)||(ts.isArrowFunction(n)&&n.modifiers?.some(m=>m.kind===K.AsyncKeyword)))return nativeCallable(n);
    if(ts.isCallExpression(n)||ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n)){
      const immediate=nativeIife(n);if(immediate)return immediate;
    }
    if (ts.isArrowFunction(n)) {
      // LIRA-108 (D106): type parameters `<T, U>(...) =>` are TypeScript only;
      // LIRA-109 (D107): with constraints and defaults too; modifiers keep the lambda opaque.
      if (n.modifiers || (n.typeParameters && !simpleTypeParameters(n))) reject(n, "Generic or modified lambda");
      const lambda = declare(n, {
        kind: "lambda", receiver: "lexical", params: n.parameters.map(inputParameter), returns: returnType(n, n.type),
      });
      if (n.typeParameters) typeParameters(n, lambda);
      if (ts.isBlock(n.body)) lambda.body = n.body.statements.map(statement);
      else lambda.expression = expr(n.body);
      return lambda;
    }
    if (ts.isParenthesizedExpression(n)) return expr(n.expression);
    // LIRA-31 (D082): await suspends on one direct call; anything else stays opaque.
    if (ts.isAwaitExpression(n)) {
      const operand = skipParens(n.expression);
      if (ts.isCallExpression(operand)) {
        const before=checkpoint();try{
          const immediate=nativeIife(operand);if(immediate)return mark(n,{kind:"ts.await",expr:immediate,text:n.getText()});
          return mark(n,{kind:"await",expr:call(operand)});
        }catch(error){if(!(error instanceof Unsupported))throw error;rollback(before);}
      }
      return nativeAwait(n);
    }
    if (ts.isIdentifier(n) || n.kind === K.ThisKeyword) return access(n);
    // LIRA-118 (D117): a property access, element access or call keeps its
    // ordinary form when the reader models it as before; otherwise (and
    // always inside an optional chain) it is one native ts.chain.
    if (ts.isPropertyAccessExpression(n)) return ordinaryOrChain(n, () => access(n));
    if (ts.isCallExpression(n)) return ordinaryOrChain(n, () => call(n));
    if (ts.isElementAccessExpression(n)) {
      return ordinaryOrChain(n, () => {
        // LIRA-81: a nested position (grid[i][j]) indexes the inner result.
        const target = ts.isElementAccessExpression(n.expression) ? expr(n.expression) : access(n.expression);
        return mark(n, { kind: "index", target, index: expr(n.argumentExpression) });
      });
    }
    // LIRA-119 (D118): native type tests, kept as written. `typeof x` reads
    // its operand as an ordinary expression, so a name links to the
    // compiler's symbol (or stays unresolved); nothing is evaluated here.
    if (assertionNode(n)) return mark(n, { kind: ts.isAsExpression(n) ? "ts.as" : ts.isSatisfiesExpression(n) ? "ts.satisfies" : "ts.angle", expr: expr(n.expression), annotation: typeUse(n.type) });
    if (ts.isNonNullExpression(n)) return ts.isOptionalChain(n) ? chain(n) : mark(n, { kind: "ts.non_null", expr: expr(n.expression) });
    if (ts.isTypeOfExpression(n)) return mark(n, { kind: "ts.typeof", expr: expr(n.expression) });
    const nativeOp = nativeOperator(n);
    if (nativeOp) return nativeOp;
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind;
      // Do not repair TS5076 by inserting parentheses around an invalid mix.
      if ((nullish(n) && [n.left,n.right].some(logical)) || (logical(n) && [n.left,n.right].some(nullish))) reject(n, "Invalid unparenthesized nullish/logical mix");
      if (op === K.InKeyword && ts.isPrivateIdentifier(n.left)) reject(n, "Private-brand test remains authentic native text");
      if ([K.InstanceOfKeyword,K.InKeyword,K.QuestionQuestionToken].includes(op))
        return mark(n, { kind: op === K.InstanceOfKeyword ? "ts.instanceof" : op === K.InKeyword ? "ts.in" : "ts.nullish", left: expr(n.left), right: expr(n.right) });
    }
    if (ts.isNewExpression(n)) {
      if (!n.typeArguments && ts.isIdentifier(n.expression)) return mark(n, ref(n.expression, { kind: "construct", type: identifier(n.expression), args: (n.arguments ?? []).map(argument) }));
      if (!ts.isIdentifier(n.expression) && !ts.isPropertyAccessExpression(n.expression)) reject(n);
      return mark(n, { kind: "ts.new", target: access(n.expression), ...(n.typeArguments ? { typeArgs: n.typeArguments.map(typeUse) } : {}), args: (n.arguments ?? []).map(argument), parens: !!n.arguments });
    }
    if (ts.isArrayLiteralExpression(n)) return arrayLiteral(n);
    if (ts.isObjectLiteralExpression(n)) {
      if (!n.properties.length) return mark(n, { kind: "map", entries: [] });
      // Preserve the portable record path for simple fields. Proto setter,
      // spread or computed syntax requires a separate native-only object.
      if (n.properties.some(p => ts.isSpreadAssignment(p) || (ts.isPropertyAssignment(p) && (ts.isComputedPropertyName(p.name) || p.name.text === "__proto__"))))
        return mark(n, { kind: "ts.object", properties: n.properties.map(objectProperty) });
      // Other quoted keys and methods remain opaque outside this bounded form.
      const fields = n.properties.map(p => {
        if (ts.isShorthandPropertyAssignment(p) && !p.objectAssignmentInitializer) {
          const name=identifier(p.name);
          // The compiler's symbol on the shorthand name itself is the record
          // property, not the lexical value. New native callable scopes must
          // not advertise that property as an external binding. Keep the
          // established shared record path outside this native scope.
          const nativeScope=ts.findAncestor(p,t=>nativeCallableNodes.has(t)||nativeNamespaceNodes.has(t));
          return {name,value:nativeScope?ref(p.name,{kind:"ref",name},checker.getShorthandAssignmentValueSymbol(p)??null):access(p.name),shorthand:true};
        }
        if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name))
          return { name: identifier(p.name), value: expr(p.initializer) };
        reject(p, "Record fields are name: value or a shorthand name");
      });
      return mark(n, { kind: "record", fields });
    }
    if (ts.isStringLiteral(n)) return mark(n, { kind: "literal", type: "string", value: n.text });
    if (ts.isNumericLiteral(n) && Number.isFinite(Number(n.text)))
      return mark(n, { kind: "literal", type: "number", value: Number(n.text) });
    if ([K.TrueKeyword, K.FalseKeyword, K.NullKeyword].includes(n.kind)) {
      const value = n.kind === K.NullKeyword ? null : n.kind === K.TrueKeyword;
      return mark(n, { kind: "literal", type: value === null ? "null" : "boolean", value });
    }
    if (ts.isPrefixUnaryExpression(n) && [K.ExclamationToken, K.MinusToken].includes(n.operator))
      return mark(n, { kind: "unary", op: n.operator === K.MinusToken ? "-" : "not", expr: expr(n.operand) });
    // LIRA-83: untagged template literals keep their cooked text parts.
    if (ts.isNoSubstitutionTemplateLiteral(n)) {
      return mark(n, { kind: "template", parts: n.text ? [{ kind: "literal", type: "string", value: n.text }] : [] });
    }
    if (ts.isTemplateExpression(n)) {
      const text = value => value ? [{ kind: "literal", type: "string", value }] : [];
      const chunks = [n.head.text, ...n.templateSpans.map(span=>span.literal.text)];
      const substitutions = n.templateSpans.map(span=>expr(span.expression));
      const parts = [...text(chunks[0])];
      for (const [i, substitution] of substitutions.entries()) parts.push(substitution, ...text(chunks[i+1]));
      // Shared parts cannot distinguish literal substitutions from cooked
      // text, even when reprinting happens to keep the runtime value.
      // Preserve every direct string literal substitution, including groups.
      if(substitutions.some(p=>p.kind==="literal"&&p.type==="string"))
        return mark(n,{kind:"ts.template",chunks,parts:substitutions,text:n.getText()});
      return mark(n, { kind: "template", parts });
    }
    // LIRA-83: c ? a : b evaluates c, then exactly one branch, in both targets.
    if (ts.isConditionalExpression(n)) {
      return mark(n, { kind: "conditional", condition: expr(n.condition), then: expr(n.whenTrue), else: expr(n.whenFalse) });
    }
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.getText();
      if (op === "==" || op === "!=")
        reject(n.operatorToken, `Loose ${op} coerces its operands. Use ${op}= for Lira equality.`);
      if (!["+", "-", "*", "/", "<", ">", "<=", ">=", "===", "!==", "&&", "||"].includes(op))
        reject(n.operatorToken, `Unsupported binary operator ${op}`);
      const names = { "&&": "and", "||": "or", "===": "==", "!==": "!=" };
      return mark(n, {
        kind: "binary", op: names[op] ?? op,
        left: expr(n.left), right: expr(n.right),
      });
    }
    reject(n);
  }

  // Native group is an exact-source projection. Each plain declarator owns its
  // compiler binding and span; the list is not split into separate statements.
  // In particular `var`, TDZ and same-list references remain native semantics.
  // The compiler can recover duplicate lexical binders as separate symbols,
  // each with one declaration. Its duplicate-name diagnostics are authoritative
  // evidence that selecting either recovered symbol is not a unique binding.
  const duplicateCodes=new Set([2300,2393,2403,2440,2451]);
  const duplicateDiagnostics=diagnostics.filter(d=>duplicateCodes.has(d.code));
  const diagnosedName=id=>duplicateDiagnostics.some(d=>d.start===id.getStart()&&d.end===id.end);
  function markDuplicateSymbols(id) {
    const matching=duplicateDiagnostics.filter(d=>d.text===id.getText());
    const walk=n=>{
      if(ts.isIdentifier(n)&&matching.some(d=>d.start===n.getStart()&&d.end===n.end)) {
        const symbol=checker.getSymbolAtLocation(n);if(symbol)ambiguousNativeSymbols.add(symbol);
      }
      ts.forEachChild(n,walk);
    };
    walk(file);
  }
  function bindingNames(name) {
    if(ts.isIdentifier(name))return [name];
    if(ts.isBindingPattern(name))return name.elements.flatMap(e=>ts.isBindingElement(e)?bindingNames(e.name):[]);
    return [];
  }
  function recoveredAmbiguousReference(n) {
    let found=false;
    function inspectReference(t) {
      if(ts.isIdentifier(t)) {
        const sym=ts.isShorthandPropertyAssignment(t.parent)&&t.parent.name===t?checker.getShorthandAssignmentValueSymbol(t.parent):checker.getSymbolAtLocation(t);
        for(const d of sym?.declarations??[])for(const id of d.name?bindingNames(d.name):[]) {
          if(diagnosedName(id)) {markDuplicateSymbols(id);found=true;}
        }
      }
      ts.forEachChild(t,inspectReference);
    }
    inspectReference(n);return found;
  }
  function uniqueBinding(n) {
    if(!n.name)return false;
    const ids=bindingNames(n.name);
    // Visit every name before rejecting any unsupported pattern or duplicate.
    const valid=ids.map(id=>{
      const symbol=checker.getSymbolAtLocation(id), diagnosed=diagnosedName(id);
      if(diagnosed)markDuplicateSymbols(id);
      if(!symbol||symbol.declarations?.length!==1||diagnosed) {
        if(symbol)ambiguousNativeSymbols.add(symbol);
        return false;
      }
      return symbol.declarations[0]===n;
    });
    return ids.length===1&&valid.every(Boolean);
  }
  function variableGroup(n) {
    const list=n.declarationList, mode=list.getFirstToken().getText();
    // Validate all symbols before recording any reads or rejecting modifiers,
    // including ambiguities in otherwise unsupported grouped syntax.
    const unique=list.declarations.map(uniqueBinding).every(Boolean);
    if(!unique)reject(n,"Ambiguous declaration keeps authentic source");
    if(!["let","const","var"].includes(mode)||list.declarations.length<2) reject(n);
    const modifiers=flags(n,["export"]);
    if(modifiers.export && !ts.isSourceFile(n.parent)) reject(n);
    for(const d of list.declarations) {
      if(!ts.isIdentifier(d.name)||d.exclamationToken||(mode==="const"&&!d.initializer)) reject(d);
    }
    const declarations=list.declarations.map(d=>{
      const value=declare(d,{op:"define",kind:mode==="const"?"constant":"variable",name:identifier(d.name),modifiers:{}});
      if(d.type) value.type=type(d.type,true);
      if(d.initializer) value.init=expr(d.initializer);
      return value;
    });
    return mark(n,{op:"ts.variable_group",mode,modifiers,declarations,text:n.getText()});
  }
  function variable(n) {
    const list = n.declarationList;
    const token = list.getFirstToken();
    if (list.declarations.length > 1) return variableGroup(n);
    if (list.declarations.length !== 1 || ![K.LetKeyword, K.ConstKeyword].includes(token.kind))
      reject(list, "Expected a single let or const");
    const d = list.declarations[0];
    if (d.exclamationToken || (token.kind === K.ConstKeyword && !d.initializer)) reject(d);
    const value = declare(d, {
      op: "define", kind: token.kind === K.ConstKeyword ? "constant" : "variable",
      name: identifier(d.name), modifiers: flags(n, ["export"]),
    });
    if (d.type) value.type = type(d.type);
    if (d.initializer) value.init = expr(d.initializer);
    return mark(n, value);
  }

  function branch(n) {
    return ts.isBlock(n) ? n.statements.map(statement) : [statement(n)];
  }

  const statement = guard(modelStatement, "op");
  function modelStatement(n) {
    if(ts.isFunctionDeclaration(n)) return nestedFunction(n);
    if (ts.isReturnStatement(n)) {
      return mark(n, { op: "return", value: n.expression ? expr(n.expression) : null });
    }
    if (ts.isVariableStatement(n)) return variable(n);
    if (ts.isForOfStatement(n) && !n.awaitModifier && ts.isVariableDeclarationList(n.initializer)) {
      const list = n.initializer;
      const d = list.declarations[0];
      if (d && !ts.isIdentifier(d.name)) {
        const mode = list.getFirstToken().getText();
        if (!["const", "let"].includes(mode) || list.declarations.length !== 1 || d.type || d.initializer || d.exclamationToken) reject(n);
        return mark(n, { op: "ts.for_of", mode, iterable: expr(n.expression),
          pattern: bindingPattern(d.name), body: branch(n.statement) });
      }
      if (list.getFirstToken().kind !== K.ConstKeyword || list.declarations.length !== 1 || d.type || d.initializer)
        reject(list, "Expected for (const name of items)");
      const loop = declare(d, { op: "for", name: identifier(d.name) });
      loop.iterable = expr(n.expression);
      loop.body = branch(n.statement);
      return mark(n, loop);
    }
    // LIRA-111 (D108): for (init; condition; update) body, TypeScript only.
    // A let or const initializer declares its names as define nodes (links
    // bind to them; TypeScript gives each iteration its own let binding).
    // Clauses are kept as written, never desugared into a while loop.
    if (ts.isForStatement(n)) {
      const loop = { op: "ts.for", init: [], condition: null, update: [], body: [] };
      const init = n.initializer;
      if (init && ts.isVariableDeclarationList(init)) {
        const token = init.getFirstToken();
        if (![K.LetKeyword, K.ConstKeyword].includes(token.kind)) reject(init, "Expected let or const");
        const kind = token.kind === K.ConstKeyword ? "constant" : "variable";
        loop.init = init.declarations.map(d => {
          if (!ts.isIdentifier(d.name) || d.exclamationToken || (kind === "constant" && !d.initializer)) reject(d, "Expected a plain declarator");
          const value = declare(d, { op: "define", kind, name: identifier(d.name), modifiers: {} });
          if (d.type) value.type = type(d.type);
          if (d.initializer) value.init = clauseValue(d.initializer);
          return value;
        });
      } else if (init) loop.init = forClause(init);
      if (n.condition) loop.condition = clauseValue(n.condition);
      if (n.incrementor) loop.update = forClause(n.incrementor);
      loop.body = branch(n.statement);
      return mark(n, loop);
    }
    if ((ts.isBreakStatement(n) || ts.isContinueStatement(n)) && !n.label) {
      return mark(n, { op: ts.isBreakStatement(n) ? "break" : "continue" });
    }
    if (ts.isWhileStatement(n)) {
      return mark(n, { op: "while", condition: expr(n.expression), body: branch(n.statement) });
    }
    // D090: try with catch and/or finally. A catch binding is a plain name.
    if (ts.isTryStatement(n)) {
      const node = { op: "try", body: branch(n.tryBlock), catch: null, finally: null };
      const c = n.catchClause;
      if (c) {
        const d = c.variableDeclaration;
        if (d && (!ts.isIdentifier(d.name) || d.type || d.initializer)) reject(d, "A catch binding needs a plain name");
        node.catch = d ? declare(d, { name: identifier(d.name), body: branch(c.block) }) : { name: null, body: branch(c.block) };
      }
      if (n.finallyBlock) node.finally = branch(n.finallyBlock);
      return mark(n, node);
    }
    if (ts.isThrowStatement(n)) {
      const e = n.expression;
      // LIRA-32: Error(m) and new Error(m) build the same error. The message
      // is any expression; the checker requires a string.
      if ((ts.isNewExpression(e) || ts.isCallExpression(e)) && isGlobal(e.expression, "Error") && !e.typeArguments &&
          e.arguments?.length === 1 && !ts.isSpreadElement(e.arguments[0])) {
        return mark(n, { op: "throw", value: expr(e.arguments[0]) });
      }
      if (e) return mark(n, {op:"ts.throw", value:expr(e), text:e.getText()});
      reject(n, "Throw requires an expression");
    }
    if (ts.isIfStatement(n)) {
      return mark(n, { op: "if", condition: expr(n.expression), then: branch(n.thenStatement),
        else: n.elseStatement ? branch(n.elseStatement) : null });
    }
    if (ts.isExpressionStatement(n)) {
      const e = n.expression;
      if(ts.isYieldExpression(e))return mark(n,{op:"ts.native_expression_statement",value:nativeYield(e),text:n.getText()});
      if(ts.isCallExpression(e)) {
        const immediate=nativeIife(e);
        if(immediate)return mark(n,{op:"ts.native_expression_statement",value:immediate,text:n.getText()});
      }
      if (ts.isCallExpression(e) && e.expression.kind === K.SuperKeyword && !e.typeArguments)
        return mark(n, { op: "super", args: e.arguments.map(argument) });
      if (ts.isCallExpression(e)) {
        const before = checkpoint();
        try {
          return mark(n, call(e, true));
        } catch (error) {
          if (!(error instanceof Unsupported)) throw error;
          rollback(before);
        }
        const value = modelExpr(e);
        if (value.kind !== "invoke" && value.kind !== "ts.chain") reject(n);
        // (obj).method() and (obj.field).method() lose their grouping
        // in an invoke and would reparse as ordinary name-path calls.
        if (value.kind === "invoke" && ["ref", "member", "opaque"].includes(value.receiver.kind)) reject(n);
        return mark(n, { op: "ts.expression", value });
      }
      // LIRA-31 (D082): await on one direct call, as a statement.
      if(ts.isAwaitExpression(e)) {
        if(ts.isCallExpression(skipParens(e.expression))) {
          const before=checkpoint();try{
            const immediate=nativeIife(skipParens(e.expression));
            if(immediate)return mark(n,{op:"ts.native_expression_statement",value:mark(e,{kind:"ts.await",expr:immediate,text:e.getText()}),text:n.getText()});
            return mark(n,{op:"await",value:call(skipParens(e.expression))});
          }catch(error){if(!(error instanceof Unsupported))throw error;rollback(before);}
        }
        return mark(n,{op:"ts.native_expression_statement",value:nativeAwait(e),text:n.getText()});
      }
      // LIRA-83: shared compound assignment retains its exact native operator.
      // LIRA-132: ++/-- must not lower to += 1/-= 1 (coercion and BigInt).
      const compound = { [K.PlusEqualsToken]: "+", [K.MinusEqualsToken]: "-", [K.AsteriskEqualsToken]: "*", [K.SlashEqualsToken]: "/" };
      if (ts.isBinaryExpression(e) && compound[e.operatorToken.kind] && (ts.isIdentifier(e.left) || (ts.isPropertyAccessExpression(e.left) && !e.left.questionDotToken))) {
        return mark(n, update(e.left, compound[e.operatorToken.kind], expr(e.right)));
      }
      if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.EqualsToken) {
        if (ts.isIdentifier(e.left)) return mark(n, ref(e.left,
          { op: "assign", name: identifier(e.left), value: expr(e.right) }));
        if (ts.isPropertyAccessExpression(e.left) || ts.isElementAccessExpression(e.left))
          return mark(n, { op: "set", target: expr(e.left), value: expr(e.right) });
      }
      const native = nativeOperator(skipParens(e));
      if (native) return mark(n, {op:"ts.operator_statement", value:native, text:e.getText()});
    }
    reject(n);
  }

  // LIRA-111 (D108): a for clause is a comma list of simple steps in source
  // order: ++ and -- (with their prefix or postfix form), compound and plain
  // assignment and calls. Anything else, and explicit parentheses, keep the
  // whole loop opaque.
  function forClause(e) {
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.CommaToken) return [...forClause(e.left), ...forClause(e.right)];
    const compound = { [K.PlusEqualsToken]: "+", [K.MinusEqualsToken]: "-", [K.AsteriskEqualsToken]: "*", [K.SlashEqualsToken]: "/" };
    if ((ts.isPrefixUnaryExpression(e) || ts.isPostfixUnaryExpression(e)) && [K.PlusPlusToken, K.MinusMinusToken].includes(e.operator)) {
      const step = update(e.operand, e.operator === K.PlusPlusToken ? "+" : "-", { kind: "literal", type: "number", value: 1 });
      return [mark(e, { ...step, form: ts.isPrefixUnaryExpression(e) ? "prefix" : "postfix" })];
    }
    if (ts.isBinaryExpression(e) && compound[e.operatorToken.kind]) return [mark(e, update(e.left, compound[e.operatorToken.kind], clauseValue(e.right)))];
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.EqualsToken) {
      if (ts.isIdentifier(e.left)) return [mark(e, ref(e.left, { op: "assign", name: identifier(e.left), value: clauseValue(e.right) }))];
      if (ts.isPropertyAccessExpression(e.left) && !e.left.questionDotToken)
        return [mark(e, { op: "set", target: access(e.left), value: clauseValue(e.right) })];
    }
    if (ts.isCallExpression(e) && e.expression.kind !== K.SuperKeyword) return [mark(e, call(e, true))];
    reject(e, "Unsupported for clause");
  }
  // A clause value the writer prints bare: parentheses there would be dropped,
  // so a parenthesized value keeps the loop opaque. So does a value the reader
  // cannot model at the root of a clause (a?.[0], i in a): the writer would
  // parenthesize its text, and the reprint would read back differently. An
  // unmodeled part below a modeled value is still opaque text there.
  function clauseValue(e) {
    if (ts.isParenthesizedExpression(e)) reject(e, "A parenthesized for clause keeps its text");
    let value;
    forClauseDepth++;
    try { value = expr(e); } finally { forClauseDepth--; }
    if (value.kind === "opaque") reject(e, "An unmodeled for clause keeps the loop's text");
    return value;
  }

  function update(target, operator, value) {
    if (ts.isIdentifier(target) || (ts.isPropertyAccessExpression(target) && !target.questionDotToken))
      return { op: "update", target: access(target), operator, value };
    reject(target, "Compound assignment needs a name or a property as its target");
  }

  // Only an ordinary direct function-body declaration. Block-level function
  // declarations have distinct Annex B/strict-mode rules and remain opaque.
  // The text is authoritative for native emission; projected children and
  // bindings are rechecked on JSON read, never treated as edited native code.
  function nestedFunction(n) {
    const unique=[n,...n.parameters].map(uniqueBinding).every(Boolean);
    if(!unique)reject(n,"Ambiguous nested declaration keeps authentic source");
    if(!n.name||!n.body||n.asteriskToken||n.typeParameters||n.modifiers?.length||
       !ts.isBlock(n.parent)||!ts.isFunctionLike(n.parent.parent)||n.parent.parent.body!==n.parent) reject(n);
    if(n.parameters.some(p=>!ts.isIdentifier(p.name)||p.modifiers?.length)) reject(n);
    const value=declare(n,{op:"ts.nested_function",name:identifier(n.name),params:n.parameters.map(inputParameter),returns:returnType(n,n.type,true),body:n.body.statements.map(statement),text:n.getText()});
    nestedNativeNodes.add(n);
    return value;
  }
  function callable(n, kind, allowed, readParameter = parameter) {
    const modifiers = flags(n, allowed);
    const signature = ts.isMethodSignature(n) || (modifiers.abstract && !n.body);
    // D091: plain type parameters of functions.
    // LIRA-108 (D106): methods too (TypeScript only), with or without a body.
    // LIRA-109 (D107): constraints and defaults are kept as typeBounds.
    const generic = n.typeParameters && (kind === "function" || kind === "method") && simpleTypeParameters(n);
    if ((!signature && !n.body) || (n.typeParameters && !generic) || n.asteriskToken || n.questionToken) reject(n);
    if (!n.name && kind !== "constructor") reject(n, "Anonymous declaration");
    let result = n.type;
    if (modifiers.async && result) {
      // Lira async callables declare their resolved type. TS spells it Promise<T>.
      if (!ts.isTypeReferenceNode(result) || !ts.isIdentifier(result.typeName) ||
          result.typeName.text !== "Promise" || result.typeArguments?.length !== 1) {
        reject(result, "An async result must be Promise<T>");
      }
      result = result.typeArguments[0];
    }
    const value = declare(n, {
      op: "define", kind, name: kind === "constructor" ? "constructor" : identifier(n.name),
      modifiers, params: n.parameters.map(!signature && (kind === "function" || kind === "method")
        ? inputParameter : readParameter),
    });
    // LIRA-114 (D112): a function or method result may be a type predicate;
    // an accessor's or an async result's predicate stays opaque.
    if (kind !== "constructor" && kind !== "setter") {
      value.returns = result === n.type && (kind === "function" || kind === "method") ? returnType(n, result) : type(result);
    }
    if (generic) typeParameters(n, value);
    value.body = signature ? null : n.body.statements.map(statement);
    return value;
  }

  // LIRA-116 (D114, replacing the D085 lowering): a constructor with
  // parameter properties keeps its exact text as an opaque member, in every
  // class. The explicit form (a declared field plus `this.x = x` after
  // super(...)) is not the same program: it changes own-key order and the
  // field initializers' view of the property (LIRA-115, D113), a parameter
  // default's diagnostics (LIRA-110), and, with ES2015 define semantics, the
  // definition itself (once with the value versus undefined and then a
  // write), which a replaced Object.defineProperty or a Proxy receiver from
  // any base or re-prototyped constructor observes. No static class shape
  // proves those away, so no field, write, link or fact is synthesized.
  // Lira and Python refuse the kept constructor (ts.syntax.Constructor).
  // Saved documents in the explicit form are ordinary classes and still load.
  //
  // D115: a constructor implementation whose parameter properties have a
  // supported native form is modeled as written instead. Each such parameter
  // is { kind: "ts.parameter_property", name, type, modifiers, optional?,
  // default? } with its modifiers in source order; the TypeScript writer
  // prints them back in the actual constructor signature, so the program
  // keeps TypeScript's own initialization semantics in every configuration.
  // Still nothing is synthesized: no field, no write, no write fact; a
  // `this.x` read links only its receiver, and reads of `x` link to the real
  // parameter. The whole constructor keeps its exact text (D114) when any
  // part is outside that form or not fully modeled: a decorator, a
  // destructured, rest or `this` parameter, another modifier or order
  // (`override`, `readonly public`, a repeated one), a default reading
  // `this` or `super` (LIRA-110, conservatively also inside nested
  // functions), an overload signature, or any opaque type, default or body
  // part, whose reprint could not be proven to be the same native program.
  const PROPERTY_ORDERS = new Set(["public", "protected", "private", "readonly",
    "public readonly", "protected readonly", "private readonly"]);
  function readsReceiver(n) {
    if (n.kind === K.ThisKeyword || n.kind === K.SuperKeyword) return true;
    return !!ts.forEachChild(n, c => readsReceiver(c) || undefined);
  }
  const containsOpaque = value => !!value && typeof value === "object" &&
    (value.kind === "opaque" || value.op === "opaque" || Object.values(value).some(containsOpaque));
  function modelParameterProperty(n) {
    if (n.modifiers.some(m => m.kind === K.Decorator)) reject(n, "A decorated parameter keeps its constructor's text");
    const modifiers = n.modifiers.map(m => m.getText());
    if (!PROPERTY_ORDERS.has(modifiers.join(" "))) reject(n, "Unsupported parameter-property modifiers");
    if (!ts.isIdentifier(n.name) || n.name.getText() === "this" || n.dotDotDotToken || (n.questionToken && n.initializer))
      reject(n, "Expected a plain parameter property");
    const value = declare(n, { kind: "ts.parameter_property", name: identifier(n.name), type: type(n.type), modifiers });
    if (n.questionToken) value.optional = true;
    if (n.initializer) value.default = expr(n.initializer);
    return value;
  }
  // Only plain parameters and supported parameter properties; anything else
  // makes the parameter opaque, which keeps the whole constructor as text.
  const constructorParameter = guard(n => n.modifiers?.length ? modelParameterProperty(n) : modelParameter(n), "kind");
  function parameterPropertyConstructor(n, visibility) {
    if (!n.body) reject(n, "A constructor signature cannot have parameter properties");
    if (n.parameters.some(p => p.initializer && readsReceiver(p.initializer)))
      reject(n, "A parameter-property constructor whose default reads this or super keeps its exact text");
    const value = callable(n, "constructor", visibility, constructorParameter);
    if (containsOpaque(value)) reject(n, "A parameter-property constructor with unmodeled parts keeps its exact text");
    // New native projections are not evidence about constructor field/default
    // initialization; preserve the previously reviewed constructor boundary.
    const newDeclaration=v=>!!v&&typeof v==="object"&&(["ts.variable_group","ts.nested_function","ts.native_expression_statement"].includes(v.op)||["ts.native_callable","ts.generator_expression","ts.yield","ts.iife","ts.iife_chain","ts.await"].includes(v.kind)||Object.hasOwn(v,"nativeGeneratorText")||Object.values(v).some(newDeclaration));
    if(newDeclaration(value))reject(n,"A parameter-property constructor with grouped or nested declarations keeps its exact text");
    // LIRA-132 does not widen the independently reviewed constructor-default
    // boundary. Native operators are useful structured expressions elsewhere,
    // but no constructor initialization/diagnostic evidence was added here.
    const newOperatorDefault = v => !!v && typeof v === "object" &&
      (["ts.binary_operator","ts.bitwise_not","ts.unary_plus","ts.template","ts.assignment_expression","ts.update_expression","ts.delete"].includes(v.kind) || v.op === "ts.operator_statement" || Object.values(v).some(newOperatorDefault));
    if (value.params.some(p => newOperatorDefault(p.default))) reject(n, "A parameter-property constructor with a new native operator default keeps its exact text");
    return value;
  }

  // A computed class element has an expression, not a proven static member
  // name. Keep the key's lexical expression and separately scoped body, and
  // preserve the containing class's exact spelling for checked re-emission.
  // In particular no symbol ID or member target is inferred from that key.
  function computedMember(n) {
    const visibility=["public","private","protected"];
    const keyNode=n.name.expression;
    // These expressions have special lexical receiver/arguments semantics in
    // a computed name (not the member body). Do not use the ordinary member
    // receiver finder for them or claim a property identity.
    const uncertainKey=t=>readsReceiver(t)||!!ts.forEachChild(t,c=>
      (ts.isIdentifier(c)&&c.text==="arguments")||uncertainKey(c)||undefined);
    if((ts.isIdentifier(keyNode)&&keyNode.text==="arguments")||uncertainKey(keyNode))reject(n,"Computed receiver or arguments key stays opaque");
    // A reference to a compiler-recovered duplicate outer binder is not an
    // authentic unique origin, even when the checker selected one singleton.
    if(recoveredAmbiguousReference(n))reject(n,"Recovered ambiguous lexical reference stays opaque");
    const key=expr(keyNode);
    if(containsOpaque(key))reject(n,"Unsupported computed key stays opaque");
    const result={op:"ts.computed_member",key};
    if(ts.isPropertyDeclaration(n)) {
      if(n.questionToken||n.exclamationToken)reject(n);
      result.memberKind="property";
      result.modifiers=flags(n,[...visibility,"static","readonly"]);
      if(n.type)result.type=type(n.type,true);
      if(!n.type&&!n.initializer)result.type=null;
      if(n.initializer)result.init=expr(n.initializer);
      return mark(n,result);
    }
    const getter=ts.isGetAccessorDeclaration(n),setter=ts.isSetAccessorDeclaration(n);
    if(!getter&&!setter&&!ts.isMethodDeclaration(n))reject(n);
    if(!n.body||n.typeParameters||n.asteriskToken||n.questionToken||
       (getter&&n.parameters.length!==0)||(setter&&(n.parameters.length!==1||n.type)))reject(n);
    // Refuse recovered duplicate local binders before modeling their body.
    if(!n.parameters.map(uniqueBinding).every(Boolean))reject(n,"Ambiguous computed callable parameter stays opaque");
    const duplicate=duplicateDiagnostics.some(d=>d.start>=n.getStart()&&d.end<=n.end);
    if(duplicate)reject(n,"Compiler-diagnosed ambiguous computed member stays opaque");
    result.memberKind=getter?"getter":setter?"setter":"method";
    result.modifiers=flags(n,[...visibility,"static"]);
    result.params=n.parameters.map(inputParameter);
    if(!setter)result.returns=type(n.type,true);
    result.body=n.body.statements.map(statement);
    // This is a genuine receiver scope, never a named member declaration.
    // Only the special `this` link may target this anonymous IR path.
    computedNativeNodes.add(n);
    return declare(n,result);
  }
  const member = guard(modelMember, "op");
  function modelMember(n) {
    const visibility = ["public", "private", "protected"];
    if (ts.isClassDeclaration(n.parent) && n.name && ts.isComputedPropertyName(n.name)) return computedMember(n);
    if (ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n)) {
      const getter = ts.isGetAccessorDeclaration(n);
      if (n.parameters.length !== (getter ? 0 : 1) || (!getter && n.type))
        reject(n, "Invalid accessor signature");
      return callable(n, getter ? "getter" : "setter", [...visibility, "static"]);
    }
    if (ts.isConstructorDeclaration(n)) {
      if (!n.parameters.some(p => p.modifiers?.length)) return callable(n, "constructor", visibility);
      return parameterPropertyConstructor(n, visibility);
    }
    if (ts.isMethodSignature(n)) return callable(n, "method", []);
    if (ts.isMethodDeclaration(n)) return callable(n, "method", [...visibility, "static", "async", "abstract"]);
    if (ts.isPropertySignature(n) && !n.questionToken && n.type) {
      return declare(n, { op: "define", kind: "property", name: identifier(n.name), modifiers: flags(n, []), type: type(n.type) });
    }
    if (ts.isPropertyDeclaration(n) && !n.questionToken && !n.exclamationToken) {
      // Lira declares an untyped field without a value as `name: unknown` (D042).
      // An implicit-any field keeps an explicit null annotation, like parameters (D039).
      const untyped = n.type?.kind === K.UnknownKeyword;
      if (untyped && n.initializer) reject(n.type, "unknown has no Lira type. Give the property a type.");
      const value = declare(n, { op: "define", kind: "property", name: identifier(n.name),
        modifiers: flags(n, [...visibility, "static", "readonly"]) });
      if (n.type && !untyped) value.type = type(n.type);
      if (!n.type && !n.initializer) value.type = null;
      if (n.initializer) value.init = expr(n.initializer);
      return value;
    }
    reject(n);
  }

  const declaration = guard(modelDeclaration, "op");
  // LIRA-113 (D111): a top-level function signature without a body (an
  // overload or a `declare function`) is a non-executable ts.signature in
  // source order. It is never merged with its implementation and declares
  // no binding; reads of the name bind to the implementation (see links).
  // `default`, `async`, generators, parameter initializers (TS2371) and
  // type parameter modifiers keep the signature opaque.
  // Its types are read exactly, so the writer reprints them as written: a
  // function type stays text (D071 would rename its parameters, which a
  // type predicate such as `input is string` refers to). `declare export`
  // (TS1029) keeps its text, since the writer prints `export declare`.
  function signature(n) {
    const modifiers = flags(n, ["export", "declare"]);
    const order = (n.modifiers ?? []).map(t => t.getText());
    if (!n.name || n.asteriskToken || n.parameters.some(p => p.initializer) ||
        (n.typeParameters && !simpleTypeParameters(n)) ||
        (order.includes("declare") && order.indexOf("declare") < order.indexOf("export"))) reject(n, "Unsupported signature");
    const value = { op: "ts.signature", name: identifier(n.name), modifiers, params: n.parameters.map(exactParameter), returns: returnType(n, n.type, true) };
    if (n.typeParameters) typeParameters(n, value);
    signatureNodes.add(n);
    return mark(n, value);
  }
  function directRecursiveAlias(n) {
    const alias=checker.getSymbolAtLocation(n.name);
    if (!alias) return false;
    function self(t) {
      if(ts.isTypeReferenceNode(t) && checker.getSymbolAtLocation(t.typeName) === alias) return true;
      return ts.forEachChild(t,self) || false;
    }
    return self(n.type);
  }
  // Native instantiated namespace, with an ordered declaration/statement body.
  // Only a unique ModuleDeclaration value binder is represented. A single
  // same-scope type alias may share the name (separate type/value lanes).
  // Reopened namespaces, value merges, augmentation and ambient modules
  // retain opaque source instead of inventing merged object/member identity.
  function nativeNamespace(n) {
    if(!ts.isIdentifier(n.name)||!n.body||!ts.isModuleBlock(n.body)||n.flags&ts.NodeFlags.GlobalAugmentation)reject(n);
    const modifiers=flags(n,["export"]);
    const symbol=checker.getSymbolAtLocation(n.name);
    const declarations=symbol?.declarations??[];
    if(symbol?.valueDeclaration!==n||declarations.filter(d=>d===n).length!==1||
       declarations.length>2||declarations.some(d=>d!==n&&(!ts.isTypeAliasDeclaration(d)||d.parent!==n.parent||
         !!d.modifiers?.some(m=>m.kind===K.ExportKeyword)!==!!modifiers.export)))reject(n,"Unproven namespace merge stays opaque");
    if(duplicateDiagnostics.some(d=>d.start>=n.getStart()&&d.end<=n.end)||recoveredAmbiguousReference(n))reject(n,"Ambiguous namespace binder");
    const value=declare(n,{op:"ts.namespace",name:identifier(n.name),modifiers,text:n.getText(),body:[]});
    nativeNamespaceNodes.add(n);
    for(const child of n.body.statements){
      let member;
      if(ts.isFunctionDeclaration(child)&&child.body&&!child.asteriskToken&&child.name&&uniqueBinding(child)) {
        // Namespace functions own the ordinary receiver and arguments
        // even when a nested shared arrow refers to them. Mark before
        // descending so shorthand reads are resolved as lexical values.
        nativeCallableNodes.add(child);
        member=declaration(child);
      } else if(ts.isVariableStatement(child)&&child.declarationList.declarations.length===1&&uniqueBinding(child.declarationList.declarations[0])) {
        member=declaration(child);
      } else if(ts.isExpressionStatement(child)) member=statement(child);
      else reject(n,"Unsupported namespace member declaration");
      if(member.op==="opaque")reject(n,"Unmodeled namespace member root");
      value.body.push(member);
    }
    if(!value.body.some(m=>m.op==="define"&&m.modifiers.export))reject(n,"No modeled exported runtime member");
    return value;
  }
  function modelDeclaration(n) {
    if(ts.isModuleDeclaration(n))return nativeNamespace(n);
    if(ts.isExpressionStatement(n)&&ts.isCallExpression(n.expression)) {
      const immediate=nativeIife(n.expression);
      if(immediate)return mark(n,{op:"ts.native_expression_statement",value:immediate,text:n.getText()});
    }
    if (ts.isFunctionDeclaration(n) && !n.body) return signature(n);
    if (ts.isFunctionDeclaration(n)&&n.asteriskToken) return nativeGenerator(n);
    if (ts.isFunctionDeclaration(n)) return callable(n, "function", ["export", "async"]);
    if (ts.isVariableStatement(n)) return variable(n);
    // LIRA-84: type User = { ... } names a record type.
    if (ts.isTypeAliasDeclaration(n)) {
      // Preserve the established portable record aliases. Other structural
      // member forms use a native alias, with explicit opaque children.
      if (!n.typeParameters && ts.isTypeLiteralNode(n.type) && plainRecord(n.type) && !directRecursiveAlias(n)) {
        try {
          const value=declare(n,{op:"define",kind:"type",name:identifier(n.name),modifiers:flags(n,["export"]),type:modeledType(n.type)});
          return mark(n,value);
        } catch(error) { if(!(error instanceof Unsupported)) throw error; }
      }
      if (hasGenericFormDiagnostic(n)) reject(n,"Invalid generic alias type stays exact text");
      const modifiers=flags(n,["export","declare"]);
      const order=(n.modifiers??[]).map(t=>t.getText());
      if (order.includes("declare") && order.indexOf("declare") < order.indexOf("export")) reject(n,"Unsupported type alias modifier order");
      const value={op:"ts.type_alias",name:identifier(n.name),modifiers,...nativeTypeParameters(n),type:type(n.type,true)};
      // A type alias is not a runtime declaration. Project type-only exports
      // have a separate declaration lane; value reads must not bind here.
      nativeTypeDeclarationNodes.add(n);
      return mark(n,value);
    }
    if (ts.isInterfaceDeclaration(n) && needsNativeInterface(n)) {
      if (hasStructuralDiagnostic(n)) reject(n,"Compiler-diagnosed interface stays exact text");
      const modifiers=flags(n,["export","declare"]);
      const order=(n.modifiers??[]).map(t=>t.getText());
      if(order.includes("declare") && order.indexOf("declare")<order.indexOf("export")) reject(n,"Unsupported interface modifier order");
      const heritage=nativeInterfaceHeritage(n);
      const value={op:"ts.interface",name:identifier(n.name),modifiers,...nativeTypeParameters(n,true),...(heritage.length?{heritage}:{}),members:n.members.map(nativeTypeMember)};
      nativeTypeDeclarationNodes.add(n);
      return mark(n,value);
    }
    if (ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n)) {
      const isClass = ts.isClassDeclaration(n);
      // LIRA-115 (D113): a class may declare plain, constrained and defaulted
      // type parameters (TypeScript only); modifiers (in, out, const) and
      // class heritage with type arguments stay opaque. Native interfaces
      // were handled above; the legacy portable interface subset is retained.
      if (!n.name || (n.typeParameters && (!isClass || !simpleTypeParameters(n)))) reject(n);
      let base = null;
      const implemented = [];
      for (const clause of n.heritageClauses ?? []) {
        for (const h of clause.types) {
          if (h.typeArguments || !ts.isIdentifier(h.expression)) reject(h, "Expected a named base type");
          const name = identifier(h.expression);
          if (clause.token === K.ExtendsKeyword && isClass && clause.types.length === 1) base = name;
          else if (clause.token === K.ImplementsKeyword && isClass) implemented.push(name);
          else reject(h, "Interfaces cannot extend in Lira yet");
        }
      }
      // Members are read first, as before, so declarations keep their order.
      const members = n.members.map(member);
      const value = declare(n, { op: "define", kind: isClass ? "class" : "interface",
        name: identifier(n.name), modifiers: flags(n, isClass ? ["export", "abstract"] : ["export"]),
        extends: base, implements: implemented, members });
      if (n.typeParameters) typeParameters(n, value);
      if (isClass && members.some(m=>m.op==="ts.computed_member")) value.nativeComputedText=n.getText();
      return value;
    }
    if (ts.isImportDeclaration(n)) {
      const clause = n.importClause;
      // `import defer` changes when the module loads; a plain import would
      // make it eager (LIRA-58). LIRA-102: `import type` (whole clause,
      // erased with the module load) and `type` on single items (the module
      // still loads) keep their exact form as typeOnly flags.
      if (!clause || (clause.phaseModifier && clause.phaseModifier !== K.TypeKeyword) || n.attributes || !ts.isStringLiteral(n.moduleSpecifier))
        reject(n, "Only named or namespace imports are supported");
      const source = n.moduleSpecifier.text;
      const bindings = clause.namedBindings;
      const whole = clause.isTypeOnly ? { typeOnly: true } : {};
      // LIRA-106: whole-clause `import type D from "./m.js"` binds the
      // module's default export for type uses (style "default", one item
      // { name: "default", alias: D }). The item's span is the local name;
      // the clause declares it for references. A runtime default import, and
      // a type default next to named or namespace bindings (TS1363), stay
      // opaque.
      if (clause.name) {
        if (!clause.isTypeOnly || bindings) reject(n, "Only type-only default imports without other bindings are supported");
        const item = { name: "default", alias: identifier(clause.name) };
        scopeNames.set(clause, item);
        declaredNodes.push(clause);
        mark(clause.name, item);
        return mark(n, { op: "import", source, ...moduleSpelling(n.moduleSpecifier), style: "default", typeOnly: true, items: [item] });
      }
      if (ts.isNamespaceImport(bindings)) {
        return declare(bindings, { op: "import", source, ...moduleSpelling(n.moduleSpecifier), style: "namespace", ...whole, alias: identifier(bindings.name) });
      }
      const items = bindings.elements.map(e => {
        // `import type { type A }` is a TypeScript error (TS2206).
        if (e.isTypeOnly && clause.isTypeOnly) reject(e, "A type modifier inside import type is not allowed");
        const item = { name: identifier(e.propertyName ?? e.name), alias: e.propertyName ? identifier(e.name) : null,
          ...(e.isTypeOnly ? { typeOnly: true } : {}) };
        return declare(e, item);
      });
      if (!items.length) reject(n, "Empty import");
      return mark(n, { op: "import", source, ...moduleSpelling(n.moduleSpecifier), style: "named", ...whole, items });
    }
    if (ts.isExportDeclaration(n)) {
      // LIRA-103: `export type { A }` (whole list, erased) and `type` on one
      // item keep their exact form as typeOnly flags, like imports (LIRA-102).
      // A static named re-export `export { a as b } from "./m.js"` records
      // its source. An empty list, attributes and `default` re-exports stay
      // opaque.
      const from = n.moduleSpecifier;
      // LIRA-104: static `export * from "./m.js"` and whole `export type *
      // from` are star re-exports (style "star", no items).
      if (!n.exportClause && from && ts.isStringLiteral(from) && !n.attributes) {
        return mark(n, { op: "export", source: from.text, ...moduleSpelling(from), style: "star", ...(n.isTypeOnly ? { typeOnly: true } : {}), items: [] });
      }
      // LIRA-105: `export * as ns from "./m.js"` and `export type * as ns
      // from` export one name, the namespace object of m (style "namespace",
      // no items). `namespace` keeps the `* as ns` clause and its span; ns
      // binds nothing in this module. A string or escaped name, `as default`
      // and attributes stay opaque.
      if (n.exportClause && ts.isNamespaceExport(n.exportClause) && from && ts.isStringLiteral(from) && !n.attributes) {
        const name = identifier(n.exportClause.name);
        if (name === "default") reject(n, "Default re-exports are outside the subset");
        return mark(n, { op: "export", source: from.text, ...moduleSpelling(from), style: "namespace", ...(n.isTypeOnly ? { typeOnly: true } : {}),
          namespace: mark(n.exportClause, { name }), items: [] });
      }
      if (!n.exportClause || !ts.isNamedExports(n.exportClause) || n.attributes || (from && !ts.isStringLiteral(from)))
        reject(n, "Only export { name } lists are supported");
      if (from && !n.exportClause.elements.length) reject(n, "Empty re-export");
      const items = n.exportClause.elements.map(e => {
        // `export type { type A }` is a TypeScript error (TS2207).
        if (e.isTypeOnly && n.isTypeOnly) reject(e, "A type modifier inside export type is not allowed");
        const item = { name: identifier(e.propertyName ?? e.name), alias: e.propertyName ? identifier(e.name) : null,
          ...(e.isTypeOnly ? { typeOnly: true } : {}) };
        if (from && (item.name === "default" || item.alias === "default")) reject(e, "Default re-exports are outside the subset");
        return mark(e, item);
      });
      return mark(n, { op: "export", ...(from ? { source: from.text, ...moduleSpelling(from) } : {}), ...(n.isTypeOnly ? { typeOnly: true } : {}), items });
    }
    reject(n);
  }

  // LIRA-81: helper declarations exactly as Lira prints them.
  const liraHelpers = new Map(file.statements
    .filter(n => ts.isFunctionDeclaration(n) && n.name && Object.hasOwn(TS_HELPERS, n.name.text) && n.getText() === TS_HELPERS[n.name.text])
    .map(n => [n.name.text, n]));
  // LIRA-97: directives come from compiler tokens; see directivePlan.
  const directives = directivePlan(file);
  if (directives.refused.length) {
    return { ...base, ir: null, errors: directives.refused.map(({ kind, message, start, end }) => ({ code: "unsupported", kind, message, start, end })) };
  }
  const topLevel = n => {
    if (!directives.keep.has(n)) return declaration(n);
    opaqueNodes.add(n);
    return mark(n, opaque(n, "op"));
  };
  try {
    const ir = {
      module: { op: "module", name: moduleName, sourceKind: ts.isExternalModule(file) ? "module" : "script" },
      body: file.statements.filter(n => !liraHelpers.has(n.name?.text) || n !== liraHelpers.get(n.name.text)).map(topLevel),
    };
    // If a newly rejected ambiguous group collided with an earlier top-level
    // declaration, that earlier declaration must not advertise a recovered
    // singleton as an exact module export. Keep the actual declaration text.
    ir.body=ir.body.map(value=>{
      if(value.op==="opaque"||value.op==="import"||value.op==="export")return value;
      const n=origins.get(value);
      if(!n)return value;
      const names=ts.isVariableStatement(n)?n.declarationList.declarations.flatMap(d=>bindingNames(d.name)):
        n.name&&ts.isIdentifier(n.name)?[n.name]:[];
      if(!names.some(id=>ambiguousNativeSymbols.has(checker.getSymbolAtLocation(id))))return value;
      opaqueNodes.add(n);return mark(n,opaque(n,"op"));
    });
    if (externals) {
      const names = externalNames(file, diagnostics);
      if (names.length) ir.module.externals = names;
    }
    const paths = new WeakMap();
    const spans = {};
    function index(value, path) {
      if (!value || typeof value !== "object") return;
      paths.set(value, path);
      if (origins.has(value)) spans[path] = range(origins.get(value));
      for (const [k, child] of Object.entries(value)) index(child, path + "/" + k);
    }
    index(ir, "");
    const links = references.filter(({value})=>paths.has(value)).map(({ value, token, symbol }) => {
      const receiver = token.kind === K.ThisKeyword;
      const owner = ts.findAncestor(token, n => ts.isFunctionLike(n) || ts.isClassLike(n));
      const argumentsName=token.getText()==="arguments";
      const argumentsOwner=argumentsName?ts.findAncestor(token,n=>ts.isFunctionLike(n)&&!ts.isArrowFunction(n)):undefined;
      // A shared arrow nested under a native callable can still reference the
      // actual outer ordinary arguments pseudo-symbol. It has no declaration
      // span; consult every callable ancestor up to the ordinary owner, not
      // merely the nearest (possibly shared) arrow.
      let nativeArgumentsContext=false;
      if(argumentsName)for(let p=token.parent;p;p=p.parent){
        if(nativeCallableNodes.has(p)){nativeArgumentsContext=true;break;}
        if(p===argumentsOwner)break;
      }
      let origin = receiver
        ? ts.findAncestor(token, n => (ts.isFunctionLike(n) && !ts.isArrowFunction(n)) || ts.isClassLike(n))
        : symbol?.valueDeclaration ?? symbol?.declarations?.[0];
      // LIRA-113 (D111): a function with overloads binds to its one
      // implementation (the compiler symbol's only declaration with a body),
      // never to a signature. With none (declare function, TS2389, TS2391)
      // or several (TS2393) the binding is "signature": nothing is guessed.
      // This holds whenever the symbol has a modeled signature, whichever
      // declaration comes first (a body before its signatures included).
      let unresolvedOverload = false;
      if (!receiver && symbol?.declarations?.some(d => signatureNodes.has(d))) {
        const bodies = symbol.declarations.filter(d => ts.isFunctionDeclaration(d) && d.body);
        if (bodies.length === 1) origin = bodies[0];
        else unresolvedOverload = true;
      }
      const ambiguous = ambiguousNativeSymbols.has(symbol);
      const target = unresolvedOverload || ambiguous || (!receiver && computedNativeNodes.has(origin)) ? undefined : scopeNames.get(origin);
      // A name declared inside opaque text is "opaque", never "external".
      const binding = ambiguous ? "opaque" : !receiver && computedNativeNodes.has(origin) ? "unresolved" : nativeTypeDeclarationNodes.has(origin) && !symbol?.valueDeclaration ? "unresolved" : unresolvedOverload ? "signature"
        : target ? paths.get(target) ?? "opaque"
        : signatureNodes.has(origin) ? "signature"
        : insideOpaque(origin) ? "opaque" : (nestedNativeNodes.has(argumentsOwner)||computedNativeNodes.has(argumentsOwner)||nativeArgumentsContext) && !origin ? "unresolved" : symbol ? "external" : "unresolved";
      const localOwner = origin && (receiver ? origin : ts.findAncestor(origin.parent, ts.isFunctionLike));
      const capture = !!(target && owner && (ts.isArrowFunction(owner)||((nestedNativeNodes.has(owner)||nativeCallableNodes.has(owner))&&owner!==origin)) && localOwner && owner !== localOwner);
      return { at: paths.get(value), name: token.getText(), binding, capture };
    });
    return { ...base, ir, spans, links, errors: [] };
  } catch (error) {
    if (!(error instanceof Unsupported)) throw error;
    return { ...base, ir: null, errors: [error.diagnostic] };
  }
}
