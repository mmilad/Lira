import type { Node, TypeNode } from "typescript";
import type { NativeFunctionParameter, NativeInterfaceHeritage, NativeTupleElement, NativeTypeMember, NativeTypeParameter, TypeRef } from "../../api/ir.mts";
import { ts } from "./platform.mjs";
import { kindName } from "./ts-syntax-kind.mjs";
import { identifier, opaque, reject, Unsupported } from "./reader-helpers.mts";
import { validNativeTypeLiteral } from "./native-type-literals.mjs";
import { emitTsType, emitNativeTypeMember, emitNativeHeritageEntry } from "./ts-type-spelling.mjs";

const K = ts.SyntaxKind;
export const primitive = new Map<number, TypeRef>([
  [K.NumberKeyword, "number"], [K.StringKeyword, "string"],
  [K.BooleanKeyword, "boolean"], [K.VoidKeyword, "void"],
]);

export interface TypeReadContext {
  origins: WeakMap<object, Node>;
  hasInternalTypeTrivia(n: Node): boolean;
  ownsTypeBinder(n: Node): boolean;
  ownsComputedTypeKey(n: Node): boolean;
  sameTypeSyntax(n: Node, spelling: string): boolean;
  hasExternalTypeUse(n: Node): boolean;
  inExternalTypeApplication(n: Node): boolean;
  hasStructuralDiagnostic(n: Node): boolean;
  hasFunctionFormDiagnostic(n: Node): boolean;
  hasGenericFormDiagnostic(n: Node): boolean;
  tupleHasFormDiagnostic(n: Node): boolean;
}

export function exactStructuralType(context: TypeReadContext, n: TypeNode, uncertain: boolean): TypeRef {
  const value=type(context, n,true);
  if(!uncertain || emitTsType(value)===n.getText()) return value;
  const retained=opaque(n,"kind");context.origins.set(retained,n);return retained;
}
// LIRA-107: TypeScript-only type kinds (`ts.` prefix) record their exact
// source range; portable kinds keep their earlier, span-free form.
// Everything below a TypeScript-only kind is read `exact`: the writer must
// reprint the same native syntax there. Parentheses become an explicit group
// (ts.paren), and a form the writer would respell (a function type, whose
// parameter names it renames, or a list or nullable type with an opaque
// part, which it would parenthesize) stays opaque text instead.
export const TS_TYPE_KINDS = new Set(["ts.any", "ts.unknown", "ts.undefined", "ts.generic", "ts.union", "ts.readonly", "ts.paren", "ts.keyof", "ts.indexed", "ts.object", "ts.never", "ts.symbol", "ts.bigint", "ts.literal", "ts.intersection", "ts.tuple", "ts.readonly_tuple", "ts.function", "ts.type_literal", "ts.conditional", "ts.mapped", "ts.infer"]);
export function type(context: TypeReadContext, n: undefined, exact?: boolean): null;
export function type(context: TypeReadContext, n: TypeNode, exact?: boolean): TypeRef;
export function type(context: TypeReadContext, n: TypeNode | undefined, exact = false): TypeRef | null {
  if (!n) return null;
  try {
    const value = modeledType(context, n, exact);
    // Outside exact parts a parenthesized type keeps the range inside the parentheses.
    if (typeof value === "object" && value && TS_TYPE_KINDS.has(value.kind) && !context.origins.has(value)) context.origins.set(value, n);
    return value;
  } catch (error) {
    if (!(error instanceof Unsupported)) throw error;
    const value = opaque(n, "kind");
    context.origins.set(value, n);
    return value;
  }
}

export function tupleElement(context: TypeReadContext, n: TypeNode): NativeTupleElement {
  const entry: { type?: TypeRef; label?: string; optional?: true; rest?: true } = {};
  let value = n;
  if (ts.isNamedTupleMember(n)) {
    entry.label = identifier(n.name);
    if (n.questionToken) entry.optional = true;
    if (n.dotDotDotToken) entry.rest = true;
    value = n.type;
  } else if (ts.isOptionalTypeNode(n)) { entry.optional = true; value = n.type; }
  else if (ts.isRestTypeNode(n)) { entry.rest = true; value = n.type; }
  entry.type = type(context, value, true);
  context.origins.set(entry,n);
  return entry as NativeTupleElement;
}
export function nativeLiteralType(n: import("typescript").LiteralTypeNode): TypeRef {
  const literal = n.literal;
  const value = ts.isPrefixUnaryExpression(literal) && literal.operator === K.MinusToken ? literal.operand : literal;
  const form = ts.isStringLiteral(value) ? "string" : ts.isNumericLiteral(value) ? "number" : ts.isBigIntLiteral(value) ? "bigint" :
    value.kind === K.TrueKeyword || value.kind === K.FalseKeyword ? "boolean" : ts.isNoSubstitutionTemplateLiteral(value) ? "template" : null;
  const text = literal.getText();
  if (!form || !validNativeTypeLiteral(form,text)) reject(n,"Literal type stays exact opaque text");
  return { kind:"ts.literal", form, text };
}
// LIRA-128: these binders are type syntax, not executable parameter or
// type declarations in the lexical runtime graph. Their original nodes own
// their spans, including unbounded type parameters and named callback inputs.
export function nativeTypeParameters(context: TypeReadContext, n: Node & { typeParameters?: readonly import("typescript").TypeParameterDeclaration[] }, structural=false): { typeParameters?: NativeTypeParameter[] } {
  if (!n.typeParameters) return {};
  if (!simpleTypeParameters({ ...n, typeParameters: n.typeParameters })) reject(n,"Unsupported native type parameter modifier");
  const uncertain=structural && n.typeParameters.some(context.hasExternalTypeUse);
  return {typeParameters:n.typeParameters.map(p=>{
    const entry: NativeTypeParameter = {name:identifier(p.name)};
    if(p.constraint) entry.constraint=exactStructuralType(context, p.constraint,uncertain);
    if(p.default) entry.default=exactStructuralType(context, p.default,uncertain);
    context.origins.set(entry,p);
    return entry;
  })};
}
export function nativeSignatureParameters(context: TypeReadContext, n: Node & { parameters: readonly import('typescript').ParameterDeclaration[]; type?: TypeNode }): NativeFunctionParameter[] {
  if (context.hasFunctionFormDiagnostic(n) || !n.type || n.parameters.some(p=>p.initializer || p.modifiers?.length || !p.type || !ts.isIdentifier(p.name))) reject(n,"Unsupported or invalid type signature stays exact text");
  return n.parameters.map(p=>{
    const entry: NativeFunctionParameter = {name:identifier(p.name),type:type(context, p.type!,true)};
    if(p.dotDotDotToken) entry.rest=true;
    if(p.questionToken) entry.optional=true;
    context.origins.set(entry,p);
    return entry;
  });
}
export function nativeFunctionType(context: TypeReadContext, n: import('typescript').FunctionTypeNode | import('typescript').SignatureDeclaration): TypeRef {
  return {kind:"ts.function",...nativeTypeParameters(context, n),params:nativeSignatureParameters(context, n),returns:returnType(context, n, n.type, true)!};
}
// LIRA-130: type-only members preserve order, exact binder and member ranges.
// A member has no executable body, declaration in the runtime graph, or
// synthesized default. An unsupported member is an explicit opaque child.
export function nativeTypeMember(context: TypeReadContext, n: Node): NativeTypeMember {
  let value: NativeTypeMember | undefined;
  try {
    if (context.hasStructuralDiagnostic(n)) reject(n,"Compiler-diagnosed signature stays exact text");
    if (ts.isPropertySignature(n) && n.type && !("initializer" in n && n.initializer)) {
      const modifiers=flags(n,["readonly"]);
      if(ts.isComputedPropertyName(n.name)) {
        const name=n.name.expression;
        if(!context.ownsComputedTypeKey(name))reject(n,"Unsupported computed type key stays exact text");
        const identifierValue={name:identifier(name)};
        const key={kind:"ts.computed_type_key" as const,identifier:identifierValue};
        const computedType=type(context,n.type,true);
        if(!computedType || (typeof computedType === "object" && computedType.kind==="opaque"))reject(n,"Unsupported computed member type stays exact text");
        // Type-only syntax: do not record a reference in the runtime lexical
        // graph or claim a property symbol/value. Both original compiler spans
        // are real; the full member spelling preserves uncertain diagnostics.
        context.origins.set(identifierValue,name);context.origins.set(key,n.name);
        value={kind:"ts.computed_property_signature",key,type:computedType,...(modifiers.readonly?{readonly:true}:{}),...(n.questionToken?{optional:true}:{}),text:n.getText()};
      } else value={kind:"ts.property_signature",name:identifier(n.name),type:type(context, n.type,true),...(modifiers.readonly?{readonly:true}:{}),...(n.questionToken?{optional:true}:{})};
    } else if (ts.isIndexSignatureDeclaration(n) && n.parameters.length===1 && !n.typeParameters) {
      const modifiers=flags(n,["readonly"]);
      const parameter=nativeSignatureParameters(context, n)[0];
      if(parameter.optional || parameter.rest || parameter.name==="this") reject(n,"Unsupported index binder");
      value={kind:"ts.index_signature",parameter,type:type(context, n.type!,true),...(modifiers.readonly?{readonly:true}:{})};
    } else if (ts.isMethodSignature(n) || ts.isCallSignatureDeclaration(n) || ts.isConstructSignatureDeclaration(n)) {
      flags(n,[]);
      const method=ts.isMethodSignature(n);
      value={kind:method?"ts.method_signature":ts.isCallSignatureDeclaration(n)?"ts.call_signature":"ts.construct_signature",...(method?{name:identifier(n.name),...(n.questionToken?{optional:true}:{})}:{}),...nativeTypeParameters(context, n,true),params:nativeSignatureParameters(context, n),returns:returnType(context, n,n.type,true)!} as NativeTypeMember;
    } else reject(n,"Unsupported structural type member");
    if((context.hasExternalTypeUse(n)||context.inExternalTypeApplication(n)) && emitNativeTypeMember(value)!==n.getText()) reject(n,"Project-dependent signature spelling stays exact text");
  } catch(error) {
    if(!(error instanceof Unsupported)) throw error;
    value=opaque(n,"kind");
  }
  context.origins.set(value!,n);
  return value!;
}
export function plainRecord(n: import('typescript').TypeLiteralNode): boolean {
  return n.members.length>0 && n.members.every(m=>ts.isPropertySignature(m) && !m.questionToken && !m.modifiers?.length && !!m.type && ts.isIdentifier(m.name) && m.name.getText()===m.name.text);
}
export function nativeTypeLiteral(context: TypeReadContext, n: import('typescript').TypeLiteralNode): TypeRef {
  if (context.hasStructuralDiagnostic(n)) reject(n,"Compiler-diagnosed structural type stays exact text");
  const value: TypeRef = {kind:"ts.type_literal",members:n.members.map(n=>nativeTypeMember(context,n))};
  if(context.inExternalTypeApplication(n) && emitTsType(value)!==n.getText()) reject(n,"Project-dependent type literal spelling stays exact text");
  return value;
}
export function needsNativeInterface(n: import('typescript').InterfaceDeclaration): boolean {
  return !!n.typeParameters || !!n.heritageClauses?.length || n.modifiers?.some(t=>t.kind!==K.ExportKeyword) || n.members.some(m=>
    ts.isPropertySignature(m) ? !m.type || !!m.questionToken || !!m.modifiers?.length || !ts.isIdentifier(m.name) :
    !ts.isMethodSignature(m) || !!m.questionToken || !ts.isIdentifier(m.name));
}
export function nativeInterfaceHeritage(context: TypeReadContext, n: import('typescript').InterfaceDeclaration): NativeInterfaceHeritage[] {
  return (n.heritageClauses??[]).flatMap(clause=>{
    if(clause.token!==K.ExtendsKeyword) reject(clause,"Unsupported interface heritage");
    return clause.types.map(h=>{
      let entry: NativeInterfaceHeritage = {name:identifier(h.expression),...(h.typeArguments?.length?{args:h.typeArguments.map(a=>type(context, a,true))}:{})};
      if(context.hasExternalTypeUse(h) && emitNativeHeritageEntry(entry)!==h.getText()) entry=opaque(h,"kind");
      context.origins.set(entry,h);
      return entry;
    });
  });
}
export const nativeTypeShape = (value: unknown): boolean => !!value && typeof value === "object" && ("kind" in value && (value.kind === "opaque" || (typeof value.kind === "string" && value.kind.startsWith("ts."))) || Object.values(value).some(nativeTypeShape));
// LIRA-170: first bounded computation roots are type-alias RHS syntax,
// including nested operands, not arbitrary annotations or inferred types.
// A type binder is compiler-proven and spans its declaration, never a runtime
// declaration or fabricated link.
export function inTypeAliasValue(n: Node): boolean {
  for(let child=n;child.parent;child=child.parent) {
    if(ts.isTypeAliasDeclaration(child.parent)) return child.parent.type===child;
    if(ts.isStatement(child)) break;
  }
  return false;
}
export function computationType(context: TypeReadContext, n: import("typescript").ConditionalTypeNode | import("typescript").MappedTypeNode | import("typescript").InferTypeNode): TypeRef {
  if(!inTypeAliasValue(n) || context.hasStructuralDiagnostic(n) || context.hasInternalTypeTrivia(n))
    reject(n,"Unproven or diagnostic/trivia-bearing type computation stays exact text");
  const part=(c: TypeNode)=>type(context,c,true);
  let value: TypeRef;
  if(ts.isConditionalTypeNode(n)) {
    value={kind:"ts.conditional",check:part(n.checkType),extends:part(n.extendsType),whenTrue:part(n.trueType),whenFalse:part(n.falseType)};
  } else {
    const p=n.typeParameter;
    if(!context.ownsTypeBinder(p) || p.default || p.modifiers?.length) reject(n,"Unproven computation binder");
    const binder: { name: string; constraint?: TypeRef } = {name:identifier(p.name)};
    if(p.constraint) binder.constraint=part(p.constraint);
    context.origins.set(binder,p);
    if(ts.isInferTypeNode(n)) {
      let owner: Node=n;
      while(owner.parent&&!ts.isConditionalTypeNode(owner.parent))owner=owner.parent;
      if(!owner.parent||owner.parent.extendsType!==owner) reject(n,"Infer binder must belong to a conditional extends operand");
      value={kind:"ts.infer",binder};
    } else {
      if(!p.constraint||!n.type||n.members?.length) reject(n,"Unsupported mapped type body");
      const modifier=(token: import("typescript").Modifier | import("typescript").Token<import("typescript").SyntaxKind> | undefined, plain: import("typescript").SyntaxKind)=> {
        if(!token)return undefined;
        if(token.kind===plain)return "plain";
        if(token.kind===K.PlusToken)return "add";
        if(token.kind===K.MinusToken)return "remove";
        reject(token,"Unknown mapped modifier");
      };
      const readonly=modifier(n.readonlyToken,K.ReadonlyKeyword),optional=modifier(n.questionToken,K.QuestionToken);
      value={kind:"ts.mapped",binder:{name:binder.name,constraint:binder.constraint!},...(readonly?{readonly}:{}),...(n.nameType?{nameType:part(n.nameType)}:{}),...(optional?{optional}:{}),value:part(n.type!)};
    }
  }
  const spelling=emitTsType(value);
  // A project-dependent diagnostic can quote even whitespace in its type.
  // Never normalize an uncertain computation spelling or a changed raw AST.
  if((context.hasExternalTypeUse(n)||context.inExternalTypeApplication(n))&&spelling!==n.getText() || !context.sameTypeSyntax(n,spelling))
    reject(n,"Uncertain or changed computation spelling stays exact text");
  return value;
}
export function modeledType(context: TypeReadContext, n: TypeNode, exact: boolean): TypeRef {
  const part = (c: TypeNode) => type(context, c, exact);
  // A list or nullable part kept as opaque text would be parenthesized by
  // the writer; below a TypeScript-only kind the whole list or nullable stays opaque.
  const plain = (c: TypeNode, owner: TypeNode) => {
    const value = part(c);
    if (exact && typeof value === "object" && value?.kind === "opaque") reject(owner, "Exact type part kept as text");
    return value;
  };
  // LIRA-107: explicit parentheses below a TypeScript-only kind.
    if (exact && ts.isParenthesizedTypeNode(n)) return { kind: "ts.paren", type: part(n.type)! };
  if (exact && ts.isFunctionTypeNode(n)) return nativeFunctionType(context, n);
  if (ts.isConditionalTypeNode(n)||ts.isMappedTypeNode(n)||ts.isInferTypeNode(n)) return computationType(context,n);
  if (ts.isTypeReferenceNode(n) && !n.typeArguments) return identifier(n.typeName);
  if (ts.isTypeReferenceNode(n) && ts.isIdentifier(n.typeName) && n.typeName.text === "Record" &&
      n.typeArguments?.length === 2) {
    return { kind: "map", key: part(n.typeArguments[0]), value: part(n.typeArguments[1]) };
  }
  // LIRA-107: Name<A, B> keeps its plain name and ordered arguments
  // (TypeScript only; Array<T> stays distinct from T[]). A qualified name
  // stays opaque; an argument the reader cannot model is an opaque argument.
  if (ts.isTypeReferenceNode(n) && n.typeArguments?.length) {
    return { kind: "ts.generic", name: identifier(n.typeName), args: n.typeArguments.map(a => type(context, a, true)) };
  }
  if (ts.isArrayTypeNode(n)) return { kind: "list", element: plain(n.elementType, n) };
  // LIRA-107: `readonly T[]` (TypeScript only). Other readonly operands
  // (tuples) and other type operators (keyof, unique) stay opaque.
  if (ts.isTypeOperatorNode(n) && n.operator === K.ReadonlyKeyword && ts.isArrayTypeNode(n.type)) {
    return { kind: "ts.readonly", element: type(context, n.type.elementType, true) };
  }
  if (ts.isTypeOperatorNode(n) && n.operator === K.ReadonlyKeyword && ts.isTupleTypeNode(n.type)) {
    const inner=type(context, n.type,true);
    if (!inner || typeof inner !== "object" || inner.kind !== "ts.tuple") reject(n,"Readonly tuple operand stays exact opaque text");
    return {kind:"ts.readonly_tuple",type:inner};
  }
  if (ts.isTupleTypeNode(n)) {
    if (context.tupleHasFormDiagnostic(n)) reject(n,"Compiler-diagnosed tuple modifier/order stays exact opaque text");
    return {kind:"ts.tuple",elements:n.elements.map(n=>tupleElement(context,n))};
  }
  if (ts.isIntersectionTypeNode(n)) return {kind:"ts.intersection", types:n.types.map(t=>type(context, t,true))};
  // LIRA-112 (D110): `keyof T` and `T[K]` (TypeScript only), with exact
  // operands: `keyof (A | B)` keeps its group, `keyof A | keyof B` is a union
  // of two keyof types, and `T[K][J]` nests indexed types. No keys or
  // property types are computed. Other type operators (unique) stay opaque.
  if (ts.isTypeOperatorNode(n) && n.operator === K.KeyOfKeyword) return { kind: "ts.keyof", type: type(context, n.type, true) };
  if (ts.isIndexedAccessTypeNode(n)) {
    return { kind: "ts.indexed", object: type(context, n.objectType, true), index: type(context, n.indexType, true) };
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
  if (ts.isUnionTypeNode(n)) return { kind: "ts.union", types: n.types.map(m => type(context, m, true)) };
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
    return { kind: "record", fields: n.members.map(m => {
      if (!ts.isPropertySignature(m) || !m.type) reject(n, "Unsupported record field");
      return { name: identifier(m.name), type: part(m.type) };
    }) };
  }
  if (ts.isTypeLiteralNode(n)) return nativeTypeLiteral(context, n);
  if (ts.isParenthesizedTypeNode(n)) return type(context, n.type);
  // Keep the existing proven portable D071 subset unchanged; a native
  // callback cannot use that spelling because parameter names are significant
  // for predicates, exact diagnostic excerpts, and native AST identity.
  if (ts.isFunctionTypeNode(n)) {
    if (context.hasFunctionFormDiagnostic(n) || (n.type && ts.isTypePredicateNode(n.type)) || n.typeParameters || n.parameters.some(p=>p.dotDotDotToken || p.questionToken || p.initializer || p.modifiers?.length || !p.type || !ts.isIdentifier(p.name) || p.name.text === "this")) return nativeFunctionType(context, n);
    const shared={kind:"function" as const,params:n.parameters.map(p=>type(context, p.type!)),returns:type(context, n.type!)};
    if(nativeTypeShape(shared)) return nativeFunctionType(context, n);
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
  const boundNames = (name: import("typescript").BindingName): string[] => ts.isIdentifier(name) ? [name.text]
  : name.elements.flatMap(e => ts.isOmittedExpression(e) ? [] : boundNames(e.name));
export function returnType(context: TypeReadContext, owner: Node, n: TypeNode | undefined, exact = false): TypeRef | null {
  if (!n || !ts.isTypePredicateNode(n)) return n ? type(context, n, exact) : null;
  let value;
  try {
    value = predicate(context, owner as Node & { type?: TypeNode; parent: Node; parameters: readonly import("typescript").ParameterDeclaration[]; modifiers?: readonly import("typescript").Modifier[] }, n);
  } catch (error) {
    if (!(error instanceof Unsupported)) throw error;
    value = opaque(n, "kind");
  }
  if (value && typeof value === "object") context.origins.set(value, n);
  return value;
}
export function predicate(context: TypeReadContext, owner: Node & { type?: TypeNode; parent: Node; parameters: readonly import("typescript").ParameterDeclaration[]; modifiers?: readonly import("typescript").Modifier[] }, n: import('typescript').TypePredicateNode): TypeRef {
  if (n.parent !== owner || owner.type !== n) reject(n, "A type predicate outside a result type");
  const value: { kind: "ts.predicate"; parameter?: string; receiver?: true; asserts?: true; type?: TypeRef } = { kind: "ts.predicate" };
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
  if (n.type) value.type = type(context, n.type, true);
  else if (!n.assertsModifier) reject(n, "A predicate needs a type");
  return value as TypeRef;
}

// D091, LIRA-108: `<T, U>`; LIRA-109: also `<T extends C = D>`. A modifier
// (in, out, const) keeps the callable opaque.
export const simpleTypeParameters = (n: Node & { typeParameters: readonly import('typescript').TypeParameterDeclaration[] }): boolean => n.typeParameters.length > 0 &&
  n.typeParameters.every(t => !t.modifiers?.length);

export function flags(n: Node & { modifiers?: readonly Node[] }, allowed: readonly string[]): Record<string, true> {
  const result: Record<string, true> = {};
  for (const token of n.modifiers ?? []) {
    const key = token.getText();
    if (!allowed.includes(key) || result[key]) reject(token, "Unsupported modifier");
    result[key] = true;
  }
  return result;
}
