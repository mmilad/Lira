import {needsModuleSpelling,moduleTokenValue} from "./module-spelling.mjs";
import { validNativeTypeLiteral } from "./native-type-literals.mjs";
import { typeScriptIssues } from "./issues.mjs";
import { ts } from "./platform.mjs";
import { typedReceiverReadMode, nativeVoidReadMode, sideEffectImportReadMode, nativeCommaReadMode, nativeCatchPatternReadMode, nativeBigintReadMode, bigintToken, nativeRegexReadMode, regexToken } from "./native-projections.mjs";
import { compileUnit } from "./compiler.mjs";
import { kindName } from "./ts-syntax-kind.mjs";
import { directivePlan, moduleMarker, compilerComments } from "./ts-source-trivia.mjs";
import { collectSourceTrivia, TriviaRefusal, overloadConditionSuffixGap, overloadBareCallHeadGap } from "./ts-trivia-preserve.mjs";
import { nativeAsyncGeneratorReadMode, isNativeAsyncGeneratorShape, nativeDestructuringAssignReadMode, nativeInstantiationReadMode, isNativeInstantiationShape, nativeConstGenericReadMode, isNativeConstGenericShape, nativeDefaultClassReadMode, isNativeDefaultClassShape, nativeDefaultFunctionReadMode, nativeForAwaitReadMode, nativeDoWhileReadMode, nativeForInReadMode, nativeMemberSwitchReadMode, nativeStringSwitchReadMode, nativeSwitchReadMode, nativeAnyCatchReadMode, nativeUnknownCatchReadMode, nativeClassImplementsReadMode, nativeClassExtendsReadMode, provedMixedRuntimeDefaultImport, mixedRuntimeDefaultImportReadMode, provedRuntimeDefaultImport, runtimeDefaultImportReadMode, strictCleanComparatorChainProfile, strictCleanComparatorChainReadMode, strictReturnedListGroupingProfile, strictReturnedListGroupingReadMode, strictBareBitwiseSelfAssignmentProfile, strictBareBitwiseSelfAssignmentReadMode, strictArrayLengthElseProfile, strictArrayLengthElseReadMode, strictGenericForOfComparatorProfile, strictGenericForOfComparatorReadMode, strictBareBitwiseInitializerProfile, strictBareBitwiseInitializerReadMode, strictInclusiveWhileProfile, strictInclusiveWhileReadMode, strictDirectElseComparatorProfile, strictDirectElseComparatorReadMode, strictLexicalBlockReadMode, hasNativeConstructorProjection, hasNativeConstructorOperatorDefault, strictBinderProfile, strictBinderReadMode, strictConstructorBinderProfile, strictConstructorBinderReadMode, strictNestedCallbackBinderProfile, strictNestedCallbackBinderReadMode, strictExpressionProfile, strictExpressionReadMode, strictTopLevelBinaryInitializerProfile, strictTopLevelBinaryInitializerReadMode, strictTopLevelConditionalInitializerProfile, strictTopLevelConditionalInitializerReadMode, strictTopLevelUnaryInitializerProfile, strictTopLevelUnaryInitializerReadMode, strictRawTemplateProfile, strictRawTemplateReadMode, strictDefaultExpressionProfile, strictDefaultExpressionReadMode, strictBareReturnedArrowProfile, strictBareReturnedArrowReadMode, strictReturnedArrowConditionalProfile, strictReturnedArrowConditionalReadMode, strictUnbracedThenProfile, strictUnbracedThenReadMode, strictOverloadConditionProfile, strictOverloadConditionReadMode, strictOverloadReturnProfile, strictOverloadReturnReadMode, strictOverloadAssignmentProfile, strictOverloadAssignmentReadMode, strictOverloadArrowArgumentProfile, strictOverloadArrowArgumentReadMode, strictOverloadConditionSuffixReadMode, strictOverloadBareCallProfile, strictOverloadBareCallReadMode, strictOverloadBareCallHeadReadMode, strictDirectElseIfProfile, strictDirectElseIfReadMode, strictDirectElseIfArmsProfile, strictDirectElseIfArmsReadMode, strictPredicateInstanceofProfile, strictPredicateInstanceofReadMode, strictOverloadGuardProfile, strictOverloadGuardReadMode, strictEachArrowProfile, strictEachArrowReadMode, strictBooleanGuardProfile, strictBooleanGuardReadMode, strictCompoundBooleanReturnProfile, strictCompoundBooleanReturnReadMode, strictWhileConditionProfile, strictWhileConditionReadMode, strictComparatorArrowProfile, strictComparatorArrowReadMode, strictObjectPredicateArrowProfile, strictObjectPredicateArrowReadMode, strictObjectRecordArrowProfile, strictObjectRecordArrowReadMode, strictGenericConditionalReturnProfile, strictGenericConditionalReturnReadMode, strictRestValidatorArrowProfile, strictRestValidatorArrowReadMode, strictTypedDefaultBlockArrowProfile, strictTypedDefaultBlockArrowReadMode, strictConstructorAssertionArgumentProfile, strictConstructorAssertionArgumentReadMode, strictBlockInstanceofInitializerProfile, strictBlockInstanceofInitializerReadMode, strictBlockCompoundConditionProfile, strictBlockCompoundConditionReadMode, strictGenericRestBlockArrowProfile, strictGenericRestBlockArrowReadMode, strictGenericRestBlockUnaryOperandProfile, strictGenericRestBlockUnaryOperandReadMode, strictGenericRestBlockCompoundConditionProfile, strictGenericRestBlockCompoundConditionReadMode, strictDirectElseChildProfile, strictDirectElseChildReadMode, strictDirectElseChainProfile, strictDirectElseChainReadMode, strictOrdinaryExpressionArrowProfile, strictOrdinaryExpressionArrowReadMode, strictOrdinaryBlockArrowProfile, strictOrdinaryBlockArrowReadMode, strictOrdinaryExpressionArrowBodyProfile, strictOrdinaryExpressionArrowBodyReadMode, signedLiteralReadMode, signedClauseReadMode } from "./native-projections.mjs";
import { createTypeReadContext } from "./ts-type-read-context.mjs";
import { finalizeLexicalLinks } from "./ts-lexical-evidence.mjs";
export { sourceDirectives, directivePlan } from "./ts-source-trivia.mjs";
import { TS_HELPERS, nativeSpreadSpelling } from "../emitters.mjs";
import { emitTsType, emitNativeTypeMember, emitNativeHeritageEntry } from "./ts-type-spelling.mjs";

const K = ts.SyntaxKind;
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

// Name the construct so a reader need not look up the kind field.
function reject(node, reason) {
  throw new Unsupported(node, reason ?? `${kindName(node.kind)} is outside the supported TypeScript subset`);
}

function identifier(n) {
  if (!ts.isIdentifier(n) || n.getText() !== n.text) reject(n, "Expected identifier");
  return n.text;
}

function exactStructuralType(context, n,uncertain) {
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
const TS_TYPE_KINDS = new Set(["ts.any", "ts.unknown", "ts.undefined", "ts.generic", "ts.union", "ts.readonly", "ts.paren", "ts.keyof", "ts.indexed", "ts.object", "ts.never", "ts.symbol", "ts.bigint", "ts.literal", "ts.intersection", "ts.tuple", "ts.readonly_tuple", "ts.function", "ts.type_literal", "ts.conditional", "ts.mapped", "ts.infer"]);
function type(context, n, exact = false) {
  if (!n) return null;
  try {
    const value = modeledType(context, n, exact);
    // Outside exact parts a parenthesized type keeps the range inside the parentheses.
    if (TS_TYPE_KINDS.has(value?.kind) && !context.origins.has(value)) context.origins.set(value, n);
    return value;
  } catch (error) {
    if (!(error instanceof Unsupported)) throw error;
    const value = opaque(n, "kind");
    context.origins.set(value, n);
    return value;
  }
}

function tupleElement(context, n) {
  const entry = {};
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
function nativeTypeParameters(context, n, structural=false) {
  if (!n.typeParameters) return {};
  if (!simpleTypeParameters(n)) reject(n,"Unsupported native type parameter modifier");
  const uncertain=structural && n.typeParameters.some(context.hasExternalTypeUse);
  return {typeParameters:n.typeParameters.map(p=>{
    const entry={name:identifier(p.name)};
    if(p.constraint) entry.constraint=exactStructuralType(context, p.constraint,uncertain);
    if(p.default) entry.default=exactStructuralType(context, p.default,uncertain);
    context.origins.set(entry,p);
    return entry;
  })};
}
function nativeSignatureParameters(context, n) {
  if (context.hasFunctionFormDiagnostic(n) || !n.type || n.parameters.some(p=>p.initializer || p.modifiers?.length || !p.type || !ts.isIdentifier(p.name))) reject(n,"Unsupported or invalid type signature stays exact text");
  return n.parameters.map(p=>{
    const entry={name:identifier(p.name),type:type(context, p.type,true)};
    if(p.dotDotDotToken) entry.rest=true;
    if(p.questionToken) entry.optional=true;
    context.origins.set(entry,p);
    return entry;
  });
}
function nativeFunctionType(context, n) {
  return {kind:"ts.function",...nativeTypeParameters(context, n),params:nativeSignatureParameters(context, n),returns:returnType(context, n,n.type,true)};
}
// LIRA-130: type-only members preserve order, exact binder and member ranges.
// A member has no executable body, declaration in the runtime graph, or
// synthesized default. An unsupported member is an explicit opaque child.
function nativeTypeMember(context, n) {
  let value;
  try {
    if (context.hasStructuralDiagnostic(n)) reject(n,"Compiler-diagnosed signature stays exact text");
    if (ts.isPropertySignature(n) && n.type && !n.initializer) {
      const modifiers=flags(n,["readonly"]);
      if(ts.isComputedPropertyName(n.name)) {
        const name=n.name.expression;
        if(!context.ownsComputedTypeKey(name))reject(n,"Unsupported computed type key stays exact text");
        const identifierValue={name:identifier(name)};
        const key={kind:"ts.computed_type_key",identifier:identifierValue};
        const computedType=type(context,n.type,true);
        if(!computedType || computedType.kind==="opaque")reject(n,"Unsupported computed member type stays exact text");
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
      value={kind:"ts.index_signature",parameter,type:type(context, n.type,true),...(modifiers.readonly?{readonly:true}:{})};
    } else if (ts.isMethodSignature(n) || ts.isCallSignatureDeclaration(n) || ts.isConstructSignatureDeclaration(n)) {
      flags(n,[]);
      const method=ts.isMethodSignature(n);
      value={kind:method?"ts.method_signature":ts.isCallSignatureDeclaration(n)?"ts.call_signature":"ts.construct_signature",...(method?{name:identifier(n.name),...(n.questionToken?{optional:true}:{})}:{}),...nativeTypeParameters(context, n,true),params:nativeSignatureParameters(context, n),returns:returnType(context, n,n.type,true)};
    } else reject(n,"Unsupported structural type member");
    if((context.hasExternalTypeUse(n)||context.inExternalTypeApplication(n)) && emitNativeTypeMember(value)!==n.getText()) reject(n,"Project-dependent signature spelling stays exact text");
  } catch(error) {
    if(!(error instanceof Unsupported)) throw error;
    value=opaque(n,"kind");
  }
  context.origins.set(value,n);
  return value;
}
function plainRecord(n) {
  return n.members.length>0 && n.members.every(m=>ts.isPropertySignature(m) && !m.questionToken && !m.modifiers?.length && !!m.type && ts.isIdentifier(m.name) && m.name.getText()===m.name.text);
}
function nativeTypeLiteral(context, n) {
  if (context.hasStructuralDiagnostic(n)) reject(n,"Compiler-diagnosed structural type stays exact text");
  const value={kind:"ts.type_literal",members:n.members.map(n=>nativeTypeMember(context,n))};
  if(context.inExternalTypeApplication(n) && emitTsType(value)!==n.getText()) reject(n,"Project-dependent type literal spelling stays exact text");
  return value;
}
function needsNativeInterface(n) {
  return !!n.typeParameters || !!n.heritageClauses?.length || n.modifiers?.some(t=>t.kind!==K.ExportKeyword) || n.members.some(m=>
    ts.isPropertySignature(m) ? !m.type || !!m.questionToken || !!m.modifiers?.length || !ts.isIdentifier(m.name) :
    !ts.isMethodSignature(m) || !!m.questionToken || !ts.isIdentifier(m.name));
}
function nativeInterfaceHeritage(context, n) {
  return (n.heritageClauses??[]).flatMap(clause=>{
    if(clause.token!==K.ExtendsKeyword) reject(clause,"Unsupported interface heritage");
    return clause.types.map(h=>{
      let entry={name:identifier(h.expression),...(h.typeArguments?.length?{args:h.typeArguments.map(a=>type(context, a,true))}:{})};
      if(context.hasExternalTypeUse(h) && emitNativeHeritageEntry(entry)!==h.getText()) entry=opaque(h,"kind");
      context.origins.set(entry,h);
      return entry;
    });
  });
}
const nativeTypeShape = value => value && typeof value === "object" && (value.kind === "opaque" || value.kind?.startsWith("ts.") || Object.values(value).some(nativeTypeShape));
// LIRA-170: first bounded computation roots are type-alias RHS syntax,
// including nested operands, not arbitrary annotations or inferred types.
// A type binder is compiler-proven and spans its declaration, never a runtime
// declaration or fabricated link.
function inTypeAliasValue(n) {
  for(let child=n;child.parent;child=child.parent) {
    if(ts.isTypeAliasDeclaration(child.parent)) return child.parent.type===child;
    if(ts.isStatement(child)) break;
  }
  return false;
}
function computationType(context,n) {
  if(!inTypeAliasValue(n) || context.hasStructuralDiagnostic(n) || context.hasInternalTypeTrivia(n))
    reject(n,"Unproven or diagnostic/trivia-bearing type computation stays exact text");
  const part=c=>type(context,c,true);
  let value;
  if(ts.isConditionalTypeNode(n)) {
    value={kind:"ts.conditional",check:part(n.checkType),extends:part(n.extendsType),whenTrue:part(n.trueType),whenFalse:part(n.falseType)};
  } else {
    const p=n.typeParameter;
    if(!context.ownsTypeBinder(p) || p.default || p.modifiers?.length) reject(n,"Unproven computation binder");
    const binder={name:identifier(p.name)};
    if(p.constraint) binder.constraint=part(p.constraint);
    context.origins.set(binder,p);
    if(ts.isInferTypeNode(n)) {
      let owner=n;
      while(owner.parent&&!ts.isConditionalTypeNode(owner.parent))owner=owner.parent;
      if(!owner.parent||owner.parent.extendsType!==owner) reject(n,"Infer binder must belong to a conditional extends operand");
      value={kind:"ts.infer",binder};
    } else {
      if(!p.constraint||!n.type||n.members?.length) reject(n,"Unsupported mapped type body");
      const modifier=(token,plain)=> {
        if(!token)return undefined;
        if(token.kind===plain)return "plain";
        if(token.kind===K.PlusToken)return "add";
        if(token.kind===K.MinusToken)return "remove";
        reject(token,"Unknown mapped modifier");
      };
      const readonly=modifier(n.readonlyToken,K.ReadonlyKeyword),optional=modifier(n.questionToken,K.QuestionToken);
      value={kind:"ts.mapped",binder,...(readonly?{readonly}:{}),...(n.nameType?{nameType:part(n.nameType)}:{}),...(optional?{optional}:{}),value:part(n.type)};
    }
  }
  const spelling=emitTsType(value);
  // A project-dependent diagnostic can quote even whitespace in its type.
  // Never normalize an uncertain computation spelling or a changed raw AST.
  if((context.hasExternalTypeUse(n)||context.inExternalTypeApplication(n))&&spelling!==n.getText() || !context.sameTypeSyntax(n,spelling))
    reject(n,"Uncertain or changed computation spelling stays exact text");
  return value;
}
function modeledType(context, n, exact) {
  const part = c => type(context, c, exact);
  // A list or nullable part kept as opaque text would be parenthesized by
  // the writer; below a TypeScript-only kind the whole list or nullable stays opaque.
  const plain = (c, owner) => {
    const value = part(c);
    if (exact && value?.kind === "opaque") reject(owner, "Exact type part kept as text");
    return value;
  };
  // LIRA-107: explicit parentheses below a TypeScript-only kind.
  if (exact && ts.isParenthesizedTypeNode(n)) return { kind: "ts.paren", type: part(n.type) };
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
    if (inner.kind !== "ts.tuple") reject(n,"Readonly tuple operand stays exact opaque text");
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
    return { kind: "record", fields: n.members.map(m => ({ name: identifier(m.name), type: part(m.type) })) };
  }
  if (ts.isTypeLiteralNode(n)) return nativeTypeLiteral(context, n);
  if (ts.isParenthesizedTypeNode(n)) return type(context, n.type);
  // Keep the existing proven portable D071 subset unchanged; a native
  // callback cannot use that spelling because parameter names are significant
  // for predicates, exact diagnostic excerpts, and native AST identity.
  if (ts.isFunctionTypeNode(n)) {
    if (context.hasFunctionFormDiagnostic(n) || (n.type && ts.isTypePredicateNode(n.type)) || n.typeParameters || n.parameters.some(p=>p.dotDotDotToken || p.questionToken || p.initializer || p.modifiers?.length || !p.type || !ts.isIdentifier(p.name) || p.name.text === "this")) return nativeFunctionType(context, n);
    const shared={kind:"function",params:n.parameters.map(p=>type(context, p.type)),returns:type(context, n.type)};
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
const boundNames = name => ts.isIdentifier(name) ? [name.text]
  : name.elements.flatMap(e => ts.isOmittedExpression(e) ? [] : boundNames(e.name));
function returnType(context, owner, n, exact = false) {
  if (!n || !ts.isTypePredicateNode(n)) return type(context, n, exact);
  let value;
  try {
    value = predicate(context, owner, n);
  } catch (error) {
    if (!(error instanceof Unsupported)) throw error;
    value = opaque(n, "kind");
  }
  context.origins.set(value, n);
  return value;
}
function predicate(context, owner, n) {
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
  if (n.type) value.type = type(context, n.type, true);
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
  const unit = analyze(source, moduleName, options, options[typedReceiverReadMode] ?? true, options[nativeVoidReadMode] ?? true, options[nativeCommaReadMode] ?? true, options[nativeBigintReadMode] ?? true, options[nativeRegexReadMode] ?? true);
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

function analyze(source, moduleName, { externals = false, sourceTrivia, [sideEffectImportReadMode]: sideEffectImports = true, [strictBinderReadMode]: binderMode = sourceTrivia==="preserve", [strictConstructorBinderReadMode]: constructorBinderMode = sourceTrivia==="preserve", [strictNestedCallbackBinderReadMode]: nestedCallbackBinderMode=sourceTrivia==="preserve", [strictExpressionReadMode]: expressionMode = sourceTrivia==="preserve", [strictTopLevelBinaryInitializerReadMode]: topLevelBinaryInitializerMode=sourceTrivia==="preserve", [strictTopLevelConditionalInitializerReadMode]: topLevelConditionalInitializerMode=sourceTrivia==="preserve", [strictTopLevelUnaryInitializerReadMode]: topLevelUnaryInitializerMode=sourceTrivia==="preserve", [strictRawTemplateReadMode]: rawTemplateMode=sourceTrivia==="preserve", [strictDefaultExpressionReadMode]: defaultMode = sourceTrivia==="preserve", [strictBareReturnedArrowReadMode]: bareReturnMode = sourceTrivia==="preserve", [strictReturnedArrowConditionalReadMode]: returnedConditionalMode = sourceTrivia==="preserve", [strictUnbracedThenReadMode]: unbracedThenMode = sourceTrivia==="preserve", [strictOverloadConditionReadMode]: overloadConditionMode = sourceTrivia==="preserve", [strictOverloadReturnReadMode]: overloadReturnMode = sourceTrivia==="preserve", [strictOverloadAssignmentReadMode]: overloadAssignmentMode = sourceTrivia==="preserve", [strictOverloadArrowArgumentReadMode]: overloadArrowArgumentMode = sourceTrivia==="preserve", [strictOverloadConditionSuffixReadMode]: overloadConditionSuffixMode = sourceTrivia==="preserve", [strictOverloadBareCallReadMode]: overloadBareCallMode = sourceTrivia==="preserve", [strictOverloadBareCallHeadReadMode]: overloadBareCallHeadMode = sourceTrivia==="preserve", [strictDirectElseIfReadMode]: directElseIfMode = sourceTrivia==="preserve", [strictDirectElseIfArmsReadMode]: directElseIfArmsMode = sourceTrivia==="preserve", [strictPredicateInstanceofReadMode]: predicateInstanceofMode = sourceTrivia==="preserve", [strictOverloadGuardReadMode]: overloadGuardMode = sourceTrivia==="preserve", [strictEachArrowReadMode]: eachArrowMode = sourceTrivia==="preserve", [strictBooleanGuardReadMode]: booleanGuardMode = sourceTrivia==="preserve", [strictCompoundBooleanReturnReadMode]: compoundBooleanReturnMode = sourceTrivia==="preserve", [strictBareBitwiseSelfAssignmentReadMode]: bareBitwiseSelfAssignmentMode=sourceTrivia==="preserve", [strictBareBitwiseInitializerReadMode]: bareBitwiseInitializerMode=sourceTrivia==="preserve", [strictInclusiveWhileReadMode]: inclusiveWhileMode=sourceTrivia==="preserve", [strictWhileConditionReadMode]: whileConditionMode = sourceTrivia==="preserve", [strictComparatorArrowReadMode]: comparatorArrowMode = sourceTrivia==="preserve", [strictObjectPredicateArrowReadMode]: objectPredicateArrowMode = sourceTrivia==="preserve", [strictObjectRecordArrowReadMode]: objectRecordArrowMode = sourceTrivia==="preserve", [strictGenericConditionalReturnReadMode]: genericConditionalReturnMode = sourceTrivia==="preserve", [strictRestValidatorArrowReadMode]: restValidatorArrowMode = sourceTrivia==="preserve", [strictTypedDefaultBlockArrowReadMode]: typedDefaultBlockArrowMode = sourceTrivia==="preserve", [strictConstructorAssertionArgumentReadMode]: constructorAssertionArgumentMode = sourceTrivia==="preserve", [strictBlockInstanceofInitializerReadMode]: blockInstanceofInitializerMode = sourceTrivia==="preserve", [strictBlockCompoundConditionReadMode]: blockCompoundConditionMode = sourceTrivia==="preserve", [strictGenericRestBlockArrowReadMode]: genericRestBlockArrowMode = sourceTrivia==="preserve", [strictGenericRestBlockUnaryOperandReadMode]: genericRestBlockUnaryOperandMode = sourceTrivia==="preserve", [strictGenericRestBlockCompoundConditionReadMode]: genericRestBlockCompoundConditionMode = sourceTrivia==="preserve", [strictDirectElseChildReadMode]: directElseChildMode=sourceTrivia==="preserve", [strictCleanComparatorChainReadMode]: cleanComparatorChainMode=sourceTrivia==="preserve", [strictReturnedListGroupingReadMode]: returnedListGroupingMode=sourceTrivia==="preserve", [strictArrayLengthElseReadMode]: arrayLengthElseMode=sourceTrivia==="preserve", [strictGenericForOfComparatorReadMode]: genericForOfComparatorMode=sourceTrivia==="preserve", [strictDirectElseComparatorReadMode]: directElseComparatorMode=sourceTrivia==="preserve", [strictDirectElseChainReadMode]: directElseChainMode=sourceTrivia==="preserve", [strictOrdinaryExpressionArrowReadMode]: ordinaryExpressionArrowMode=sourceTrivia==="preserve", [strictLexicalBlockReadMode]: lexicalBlockMode=sourceTrivia==="preserve", [strictOrdinaryBlockArrowReadMode]: ordinaryBlockArrowMode=sourceTrivia==="preserve", [strictOrdinaryExpressionArrowBodyReadMode]: ordinaryExpressionArrowBodyMode=sourceTrivia==="preserve", [runtimeDefaultImportReadMode]: runtimeDefaultImportMode=true, [mixedRuntimeDefaultImportReadMode]: mixedRuntimeDefaultImportMode=true, [nativeClassExtendsReadMode]: nativeClassExtendsMode=true, [nativeClassImplementsReadMode]: nativeClassImplementsMode=true, [nativeUnknownCatchReadMode]: nativeUnknownCatchMode=true, [nativeAnyCatchReadMode]: nativeAnyCatchMode=true, [nativeCatchPatternReadMode]: nativeCatchPatternMode=true, [nativeSwitchReadMode]: nativeSwitchMode=true, [nativeStringSwitchReadMode]: nativeStringSwitchMode=true, [nativeMemberSwitchReadMode]: nativeMemberSwitchMode=true, [nativeForInReadMode]: nativeForInMode=true, [nativeDoWhileReadMode]: nativeDoWhileMode=true, [nativeForAwaitReadMode]: nativeForAwaitMode=true, [nativeDefaultFunctionReadMode]: nativeDefaultFunctionMode=true, [nativeDefaultClassReadMode]: nativeDefaultClassMode=true, [nativeConstGenericReadMode]: nativeConstGenericMode=true, [nativeInstantiationReadMode]: nativeInstantiationMode=true, [nativeDestructuringAssignReadMode]: nativeDestructuringAssignMode=true, [nativeAsyncGeneratorReadMode]: nativeAsyncGeneratorMode=true, [signedLiteralReadMode]: signedMode=true, [signedClauseReadMode]: signedClauseMode=sourceTrivia===undefined } = {}, typedReceivers, nativeVoid, nativeComma, nativeBigint, nativeRegex) {
  if(sourceTrivia!==undefined&&sourceTrivia!=="preserve")throw new TypeError("sourceTrivia must be preserve");
  // Honor the exact first-line marker written by the TS backend. An explicit
  // caller-provided name always wins.
  moduleName ??= moduleMarker(source)?.[1] ?? "input";
  if (!/^[A-Za-z_]\w*$/.test(moduleName)) throw new TypeError("Invalid module name");
  const { file, checker, syntax, diagnostics } = compileUnit(source);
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
  const typeContext = createTypeReadContext({file, checker, diagnostics}, origins);
  const strictBinders=new WeakSet(),strictConstructorBinders=new WeakMap(),strictNestedCallbackBinders=new WeakMap(),strictExpressions=new WeakSet(),strictDefaults=new WeakSet(),strictBareReturns=new WeakSet(),strictReturnedConditionals=new WeakSet(),strictUnbracedThens=new WeakMap(),strictOverloadConditions=new WeakMap(),strictOverloadReturns=new WeakMap(),strictOverloadAssignments=new WeakMap(),strictOverloadArrowArguments=new WeakMap(),strictDirectElseIfConditions=new WeakMap(),directElseIfPriorRoots=new WeakMap(),predicateInstanceofSites=new WeakMap(),predicatePriorRoots=new WeakMap(),guardPriorRoots=new WeakMap(),strictOverloadGuards=new WeakMap(),typeSyntaxLeaves=new WeakMap(),expressionSyntaxLeaves=new WeakMap();
  const scopeNames = new Map();
  const references = [];
  const ambiguousNativeSymbols = new Set();
  const nestedNativeNodes = new Set();
  const computedNativeNodes = new Set();
  const nativeCallableNodes = new Set();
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
      if (t.constraint) bound.constraint = type(typeContext, t.constraint, true);
      if (t.default) bound.default = type(typeContext, t.default, true);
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
    const value = { kind: "ts.binding_parameter", pattern: bindingPattern(n.name), type: type(typeContext, n.type) };
    if (n.initializer) value.default = bindingExpression(n.initializer);
    return mark(n, value);
  }

  // LIRA-192: strict-only direct ordinary callable parameter annotation.
  // Read only the bounded formerly shared D071 shape, using the existing
  // exact native function/paren forms. Never declare its binders as runtime
  // symbols. The marker is determined only from surviving modeled IR.
  function strictCallbackType(p) {
    if(!binderMode||!p.type||p.modifiers?.length||p.initializer||p.questionToken||p.dotDotDotToken||!ts.isIdentifier(p.name)||p.name.getText()!==p.name.text)return null;
    const owner=p.parent,method=ts.isMethodDeclaration(owner),fn=ts.isFunctionDeclaration(owner);
    if(!method&&!fn||!owner.name||!ts.isIdentifier(owner.name)||owner.name.getText()!==owner.name.text||!owner.body||owner.asteriskToken||owner.questionToken||owner.modifiers?.some(m=>m.kind===K.Decorator||m.kind===K.AsyncKeyword))return null;
    if(fn&&owner.parent!==file||method&&(!ts.isClassDeclaration(owner.parent)||owner.parent.parent!==file||owner.parent.members.some(m=>m.name&&ts.isComputedPropertyName(m.name))))return null;
    const symbol=checker.getSymbolAtLocation(owner.name);
    if(symbol?.declarations?.length!==1||symbol.declarations[0]!==owner)return null;
    const root=p.type;let inner=root;
    while(ts.isParenthesizedTypeNode(inner))inner=inner.type;
    if(!ts.isFunctionTypeNode(inner)||inner.typeParameters||!inner.type||typeContext.hasInternalTypeTrivia(root)||typeContext.hasFunctionFormDiagnostic(inner)||typeContext.hasStructuralDiagnostic(root)||typeContext.hasExternalTypeUse(root)||typeContext.inExternalTypeApplication(root))return null;
    function simpleType(n){
      if(primitive.has(n.kind))return true;
      if(!ts.isTypeReferenceNode(n)||n.typeArguments||!ts.isIdentifier(n.typeName)||n.typeName.getText()!==n.typeName.text)return false;
      const s=checker.getSymbolAtLocation(n.typeName),ds=s?.declarations??[];
      return ds.length===1&&ds[0].getSourceFile()===file&&!(s.flags&ts.SymbolFlags.Alias)&&(ts.isTypeParameterDeclaration(ds[0])||ts.isTypeAliasDeclaration(ds[0])||ts.isInterfaceDeclaration(ds[0])||ts.isClassDeclaration(ds[0]));
    }
    if(!simpleType(inner.type)||inner.parameters.some(a=>{
      if(a.parent!==inner||!ts.isIdentifier(a.name)||a.name.getText()!==a.name.text||a.name.text==="this"||a.dotDotDotToken||a.questionToken||a.initializer||a.modifiers?.length||!a.type||!simpleType(a.type))return true;
      const s=checker.getSymbolAtLocation(a.name);return s?.declarations?.length!==1||s.declarations[0]!==a;
    }))return null;
    const value=type(typeContext,root,true);let leaf=value;
    while(leaf?.kind==="ts.paren")leaf=leaf.type;
    if(leaf?.kind!=="ts.function"||containsOpaque(value)||!typeContext.sameTypeSyntax(root,emitTsType(value)))return null;
    // Native type objects already own their exact ranges. Record primitive
    // name/type leaves only for this lane, without changing old type spans.
    leaf.params.forEach((v,i)=>typeSyntaxLeaves.set(v,{name:inner.parameters[i].name,type:inner.parameters[i].type}));
    typeSyntaxLeaves.set(leaf,{returns:inner.type});
    strictBinders.add(value);return value;
  }
  // LIRA-108: ordinary identifier parameters may be optional, defaulted or rest.
  function modelParameter(n, exact = false) {
    if (n.modifiers || !ts.isIdentifier(n.name) || n.name.getText() === "this" ||
        (n.questionToken && n.initializer) || (n.dotDotDotToken && (n.questionToken || n.initializer)))
      reject(n, "Expected a plain parameter");
    const value = declare(n, { name: identifier(n.name), type: (!exact&&strictCallbackType(n))||type(typeContext, n.type, exact) });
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
  function typeUse(n) { return mark(n, { type: type(typeContext, n, true) }); }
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
  // A shorthand property's symbol is its property declaration, not the
  // lexical value. Use the actual checker value symbol in both object paths;
  // explicit null prevents ref() falling back on a missing value's property.
  function shorthandRef(p) {
    const name=identifier(p.name);
    return ref(p.name,{kind:"ref",name},checker.getShorthandAssignmentValueSymbol(p)??null);
  }
  function objectProperty(p) {
    if (ts.isSpreadAssignment(p)) return mark(p, { property: "spread", value: expr(p.expression) });
    if (ts.isShorthandPropertyAssignment(p) && !p.objectAssignmentInitializer) {
      return mark(p, { property: "shorthand", value: shorthandRef(p) });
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
  // LIRA-297: native async generators are not ordinary async functions
  // (their result is an async iterator, not a Promise of the yielded value).
  // Admit only the finite ordinary declaration, with its compiler-owned
  // standard return type and single own-formal yield or awaited local helper.
  function nativeAsyncGenerator(n) {
    const token=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=id=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&
        checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===symbol?decl:undefined;
    };
    const numberType=checker.getNumberType(),numberKeyword=t=>token(t,K.NumberKeyword,"number");
    const numericFormal=(p,owner)=>!!p&&p.parent===owner&&plain(p.name)&&p.name.text!=="this"&&
      !p.modifiers?.length&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&numberKeyword(p.type)&&
      p.getChildren(file).length===3&&selected(p.name)===p&&checker.getTypeAtLocation(p)===numberType;
    const library=(sym,name,expected)=>sym?.name===name&&sym.declarations?.length===expected.length&&
      expected.every(([f,start,end])=>sym.declarations.filter(x=>x.getSourceFile()!==file&&x.getSourceFile().fileName===f&&
        (f==="lib.es2015.promise.d.ts"?ts.isVariableDeclaration(x):ts.isInterfaceDeclaration(x))&&x.getStart()===start&&x.end===end).length===1);
    const asyncLibrary=[["lib.es2018.asyncgenerator.d.ts",899,1410]];
    const promiseLibrary=[["lib.es5.d.ts",71921,72876],["lib.es2015.iterable.d.ts",6841,6864],
      ["lib.es2015.promise.d.ts",3171,3198],["lib.es2015.symbol.wellknown.d.ts",5282,5349],["lib.es2018.promise.d.ts",919,1352]];
    const annotation=(t,name,keywords,expected)=>{
      if(!t||!ts.isTypeReferenceNode(t)||!plain(t.typeName)||t.typeName.text!==name||
        t.typeArguments?.length!==keywords.length||t.typeArguments.hasTrailingComma||
        !t.typeArguments.every((a,i)=>token(a,keywords[i][0],keywords[i][1])))return undefined;
      const sym=checker.getSymbolAtLocation(t.typeName);
      if(!library(sym,name,expected)||checker.resolveName(name,t,ts.SymbolFlags.Type,false)!==sym)return undefined;
      return sym;
    };
    const matches=(t,sym,args)=>!!sym&&t?.target===checker.getDeclaredTypeOfSymbol(sym)&&t.target.symbol===sym&&
      checker.getTypeArguments(t).length===args.length&&checker.getTypeArguments(t).every((a,i)=>a===args[i]);
    actualExpressionComments??=compilerComments(file);
    const clean=t=>!actualExpressionComments.some(c=>c.pos<t.end&&t.getStart(file)<c.end)&&
      !diagnostics.some(d=>d.start<t.end&&t.getStart(file)<d.end);
    const head=n.getChildren(file),mods=n.modifiers,formal=n.parameters[0],stmt=n.body?.statements[0],
      y=stmt&&ts.isExpressionStatement(stmt)?stmt.expression:undefined;
    if(n.parent!==file||!plain(n.name)||n.typeParameters||!n.body||mods?.length!==2||
      !token(mods[0],K.ExportKeyword,"export")||!token(mods[1],K.AsyncKeyword,"async")||
      head.length!==10||head[0]?.kind!==K.SyntaxList||head[0].getChildren(file).length!==2||
      !token(head[1],K.FunctionKeyword,"function")||head[2]!==n.asteriskToken||!token(head[2],K.AsteriskToken,"*")||
      head[3]!==n.name||!token(head[4],K.OpenParenToken,"(")||head[5]?.kind!==K.SyntaxList||
      !token(head[6],K.CloseParenToken,")")||!token(head[7],K.ColonToken,":")||head[8]!==n.type||head[9]!==n.body||
      n.parameters.length!==1||n.parameters.hasTrailingComma||!numericFormal(formal,n)||formal.name.text===n.name.text||
      n.body.statements.length!==1||!y||!ts.isYieldExpression(y)||y.parent!==stmt||y.asteriskToken||!y.expression||
      y.getChildren(file).length!==2||!token(y.getChildren(file)[0],K.YieldKeyword,"yield")||!clean(n))reject(n);
    const sym=checker.getSymbolAtLocation(n.name),mod=checker.getSymbolAtLocation(file);
    if(selected(n.name)!==n||sym.flags!==ts.SymbolFlags.Function||!mod||checker.getExportsOfModule(mod).filter(s=>s.name===n.name.text&&s===sym).length!==1||
      checker.resolveName(n.name.text,n.body,ts.SymbolFlags.Value,false)!==sym)reject(n);
    const generator=annotation(n.type,"AsyncGenerator",[[K.NumberKeyword,"number"],[K.VoidKeyword,"void"],[K.UnknownKeyword,"unknown"]],asyncLibrary),
      args=[numberType,checker.getVoidType(),checker.getUnknownType()],sig=checker.getSignatureFromDeclaration(n);
    if(!sig||sig.declaration!==n||!matches(checker.getTypeAtLocation(n.type),generator,args)||
      !matches(checker.getReturnTypeOfSignature(sig),generator,args)||checker.getTypeAtLocation(y)!==args[2]||
      checker.getTypeAtLocation(y.expression)!==numberType)reject(n);
    const own=id=>selected(id)===formal&&checker.getTypeAtLocation(id)===numberType;
    const operand=y.expression,awaited=ts.isAwaitExpression(operand);
    if(awaited){
      const c=operand.expression;
      if(!ts.isCallExpression(c)||c.parent!==operand||c.questionDotToken||ts.isOptionalChain(c)||c.typeArguments||
        c.arguments.hasTrailingComma||c.arguments.length!==1||!own(c.arguments[0])||!plain(c.expression)||
        operand.getChildren(file).length!==2||!token(operand.getChildren(file)[0],K.AwaitKeyword,"await"))reject(n);
      const helper=selected(c.expression),prior=helper&&scopeNames.get(helper),actual=checker.getResolvedSignature(c);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||
        helper.asteriskToken||helper.typeParameters||helper.modifiers?.length!==1||!token(helper.modifiers[0],K.AsyncKeyword,"async")||
        helper.parameters.length!==1||helper.parameters.hasTrailingComma||!numericFormal(helper.parameters[0],helper)||
        !helper.body||!clean(helper)||prior?.op!=="define"||prior.kind!=="function"||prior.modifiers.async!==true||
        prior.returns!=="number"||containsOpaque(prior)||!actual||actual.declaration!==helper||actual.parameters.length!==1||
        checker.getTypeOfSymbolAtLocation(actual.parameters[0],c)!==numberType)reject(n);
      const promise=annotation(helper.type,"Promise",[[K.NumberKeyword,"number"]],promiseLibrary);
      if(!matches(checker.getTypeAtLocation(helper.type),promise,[numberType])||
        !matches(checker.getReturnTypeOfSignature(actual),promise,[numberType])||
        !matches(checker.getTypeAtLocation(c),promise,[numberType])||
        checker.getAwaitedType(checker.getTypeAtLocation(c))!==numberType)reject(n);
    }else if(!own(operand))reject(n);
    const before=checkpoint();
    try{
      const model=declare(n,{op:"define",kind:"function",modifiers:flags(n,["export","async"]),
        nativeAsyncGeneratorText:n.getText(file),name:identifier(n.name),params:[inputParameter(formal)],returns:returnType(typeContext,n,n.type,true)});
      const value=mark(y,{kind:"ts.yield",delegate:false,expr:awaited?nativeAwait(operand):expr(operand),text:y.getText(file)});
      model.body=[mark(stmt,{op:"ts.native_expression_statement",value,text:stmt.getText(file)})];
      if(containsOpaque(model)||!isNativeAsyncGeneratorShape(model))reject(n);
      nativeCallableNodes.add(n);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  function nativeGenerator(n) {
    if(forClauseDepth||!n.asteriskToken||!n.body||n.modifiers?.some(m=>m.kind===K.AsyncKeyword)||
       (n.typeParameters&&!simpleTypeParameters(n)))reject(n,"Unsupported native generator");
    const expression=ts.isFunctionExpression(n),named=!!n.name;
    if(!expression&&!named)reject(n);
    if((named&&!uniqueBinding(n))||!n.parameters.filter(p=>p.name.getText()!=="this").map(uniqueBinding).every(Boolean)||
       duplicateDiagnostics.some(d=>d.start>=n.getStart()&&d.end<=n.end)||recoveredAmbiguousReference(n))reject(n,"Ambiguous generator binder");
    const modifiers=flags(n,expression?[]:["export"]);
    const value=declare(n,{...(expression?{kind:"ts.generator_expression",receiver:"dynamic",text:n.getText()}:{op:"define",kind:"function",modifiers,nativeGeneratorText:n.getText()}),
      ...(named?{name:identifier(n.name)}:{}),params:n.parameters.map(inputParameter),returns:returnType(typeContext, n,n.type,true)});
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
      async:!!modifiers.async,...(named?{name:identifier(n.name)}:{}),params:n.parameters.map(inputParameter),returns:returnType(typeContext, n,n.type,true),text:n.getText()});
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
  // Strict native expression islands: only the regular operands of proven
  // ordinary expression sites participate. A receiver, assignment target,
  // default parameter, unsupported operator or nested callable is not a site.
  const strictBinaryTokens=new Set(["+","-","*","/","<",">","<=",">=","===","!==","&&","||"]);
  const strictIdentifier=n=>ts.isIdentifier(n)&&n.getText(file)===n.text;
  const strictOperator=n=>ts.isBinaryExpression(n)&&strictBinaryTokens.has(n.operatorToken.getText(file));
  const strictPrefix=n=>ts.isPrefixUnaryExpression(n)&&[K.ExclamationToken,K.MinusToken].includes(n.operator);
  const strictRootKind=n=>strictOperator(n)||strictPrefix(n)||ts.isConditionalExpression(n)||ts.isParenthesizedExpression(n);
  function strictSimpleReceiver(n){
    return strictIdentifier(n)||n.kind===K.ThisKeyword||ts.isPropertyAccessExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&strictIdentifier(n.name)&&strictSimpleReceiver(n.expression);
  }
  function strictSyntax(n) {
    if(strictOperator(n))return strictSyntax(n.left)&&strictSyntax(n.right);
    if(strictPrefix(n))return strictSyntax(n.operand);
    if(ts.isConditionalExpression(n))return strictSyntax(n.condition)&&strictSyntax(n.whenTrue)&&strictSyntax(n.whenFalse);
    if(ts.isParenthesizedExpression(n))return strictSyntax(n.expression);
    if(strictSimpleReceiver(n))return true;
    if(ts.isCallExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&!n.typeArguments&&strictSimpleReceiver(n.expression))return n.arguments.every(strictSyntax);
    if(ts.isElementAccessExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&strictSimpleReceiver(n.expression))return strictSyntax(n.argumentExpression);
    return ts.isStringLiteral(n)||ts.isNumericLiteral(n)&&Number.isFinite(Number(n.text))||[K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.kind);
  }
  // A default parameter has its own temporal environment. Admission uses
  // the compiler's real symbol and declaration rather than name matching in
  // the function body. Later/self parameter references may be diagnosed by
  // the compiler and are kept as-is; recovered body-only locals are not.
  function strictDefaultReferences(root,owner) {
    let ok=true;
    function walk(n){
      if(!ok)return;
      if(n.kind===K.ThisKeyword){ok=false;return;}
      if(ts.isIdentifier(n)&&!(ts.isPropertyAccessExpression(n.parent)&&n.parent.name===n)){
        if(n.text==="arguments"){ok=false;return;}
        const symbol=checker.getSymbolAtLocation(n),ds=symbol?.declarations??[];
        if(n.text==="undefined"&&symbol?.name==="undefined"&&!symbol.valueDeclaration&&!ds.length)return;
        if(!symbol||!(symbol.flags&ts.SymbolFlags.Value)||ds.length!==1||ds[0].getSourceFile()!==file||symbol.flags&ts.SymbolFlags.Alias){ok=false;return;}
        if(ts.findAncestor(ds[0],x=>x===owner.body)){ok=false;return;}
        if(ts.isParameter(ds[0])&&ds[0].parent!==owner){ok=false;return;}
      }
      ts.forEachChild(n,walk);
    }
    walk(root);return ok;
  }
  const strictExpressionSites=new WeakMap();
  let actualExpressionComments;
  // Only a direct single const initializer or direct explicit-semicolon
  // return conditional in the exact LIRA-222 returned block-arrow owner.
  function returnedArrowConditionalSite(root,p){
    if(!returnedConditionalMode||!bareReturnMode)return false;
    let conditional=root;while(ts.isParenthesizedExpression(conditional))conditional=conditional.expression;
    if(!ts.isConditionalExpression(conditional))return false;
    let statement;
    if(ts.isReturnStatement(p)&&p.expression===root)statement=p;
    else if(ts.isVariableDeclaration(p)&&p.initializer===root&&strictIdentifier(p.name)&&!p.exclamationToken&&ts.isVariableDeclarationList(p.parent)&&p.parent.declarations.length===1&&p.parent.getFirstToken(file)?.kind===K.ConstKeyword&&ts.isVariableStatement(p.parent.parent)&&!p.parent.parent.modifiers?.length){
      const sym=checker.getSymbolAtLocation(p.name);if(sym?.declarations?.length!==1||sym.declarations[0]!==p)return false;
      statement=p.parent.parent;
    }else return false;
    const block=statement.parent,arrow=block?.parent;
    if(!ts.isBlock(block)||!arrow||!ts.isArrowFunction(arrow)||arrow.body!==block||!block.statements.includes(statement)||statement.getLastToken(file)?.kind!==K.SemicolonToken||!ts.isReturnStatement(arrow.parent)||arrow.parent.expression!==arrow||!bareReturnedArrowSyntax(arrow.parent))return false;
    // Do not admit a conditional chain or a second conditional under an
    // operand. Only the single actual root and its ordinary operands.
    let count=0;function countConditional(n){if(ts.isConditionalExpression(n))count++;ts.forEachChild(n,countConditional);}countConditional(root);
    actualExpressionComments??=compilerComments(file);
    return count===1&&strictSyntax(root)&&!actualExpressionComments.some(c=>c.pos<root.end&&root.getStart(file)<c.end);
  }
  // LIRA-215: direct If condition in one actual contiguous, coherent
  // overload declaration group. A function symbol's valueDeclaration may
  // be its first signature; the sole compiler body proves implementation.
  const overloadGroups=new WeakMap(),overloadHeaderModels=new WeakMap();
  // Structural header diagnostics are shared by the overload group and
  // a selected ordinary same-source function value binder. Do not treat
  // unrelated body/use-site diagnostics or missing type names as recovery.
  const strictStructuralHeaderCodes=new Set([1014,1015,1016,1047,1048,1090,1098,1138,1139,1225,1229,1273,1274,1277,1346,1390,2313,2368,2369,2370,2371,2372,2373,2396,2463,2523,2524,2677,2680,2706,2744]);
  const inDeclarationHeader=(diag,d)=>diag.start<(d.body?.getStart(file)??d.end)&&d.getStart(file)<diag.end;
  const structurallyDiagnosedHeader=d=>diagnostics.some(diag=>strictStructuralHeaderCodes.has(diag.code)&&inDeclarationHeader(diag,d));

  function overloadGroup(owner){
    if(overloadGroups.has(owner))return overloadGroups.get(owner);
    const check=()=>{
      if(!owner.name||!strictIdentifier(owner.name)||owner.parent!==file||!owner.body||!ts.isBlock(owner.body)||owner.body.parent!==owner)return null;
      const symbol=checker.getSymbolAtLocation(owner.name),decls=symbol?.declarations;
      if(!symbol||!(symbol.flags&ts.SymbolFlags.Function)||!decls||decls.length<2||decls.at(-1)!==owner)return null;
      const index=file.statements.indexOf(owner),first=index-decls.length+1,mods=owner.modifiers??[];
      if(first<0||mods.some(m=>m.kind!==K.ExportKeyword)||mods.length>1)return null;
      for(const [i,d]of decls.entries()){
        const implementation=d===owner,dm=d.modifiers??[];
        if(d!==file.statements[first+i]||!ts.isFunctionDeclaration(d)||d.parent!==file||d.getSourceFile()!==file||!d.name||!strictIdentifier(d.name)||d.name.text!==owner.name.text||checker.getSymbolAtLocation(d.name)!==symbol||!!d.body!==implementation||d.asteriskToken||dm.length!==mods.length||dm.some(m=>m.kind!==K.ExportKeyword)||d.typeParameters&&!simpleTypeParameters(d))return null;
        if(!d.parameters.every(p=>{
          if(p.parent!==d||!strictIdentifier(p.name)||p.name.text==="this"||p.modifiers?.length||!implementation&&p.initializer)return false;
          const binder=checker.getSymbolAtLocation(p.name);return binder?.declarations?.length===1&&binder.declarations[0]===p;
        })||!checker.getSignatureFromDeclaration(d))return null;
      }
      // The earlier signatures and the implementation header have already
      // been modeled before the implementation body is read. Unsupported
      // header types/parameters remain in their exact prior reader lane.
      if(!decls.every(d=>{
        const item=overloadHeaderModels.get(d);
        return item?.op===(d===owner?"define":"ts.signature")&&origins.get(item)===d&&item.name===owner.name.text&&Array.isArray(item.params)&&item.params.length===d.parameters.length&&item.params.every((param,i)=>origins.get(param)===d.parameters[i]&&param.name===d.parameters[i].name.text)&&!containsOpaque({params:item.params,returns:item.returns,typeBounds:item.typeBounds});
      }))return null;
      const signatures=checker.getSignaturesOfType(checker.getTypeOfSymbolAtLocation(symbol,owner.name),ts.SignatureKind.Call);
      if(signatures.length!==decls.length-1||!signatures.every((s,i)=>s.declaration===decls[i]))return null;
      const badGroup=new Set([2300,2383,2384,2385,2386,2387,2388,2389,2390,2391,2392,2393,2394,2395,2403,2434,2440,2451]);
      if(diagnostics.some(d=>badGroup.has(d.code)&&d.start<owner.end&&decls[0].getStart(file)<d.end))return null;
      // Header grammar and invalid binder order/shape can leave apparently
      // coherent compiler overload signatures after recovery. Keep those
      // declarations in the previous reader lane. This is deliberately
      // limited to actual declaration headers, not unrelated use-site or
      // nested body diagnostics (including unresolved types/names).
      if(decls.some(structurallyDiagnosedHeader))return null;
      return decls;
    };
    const accepted=check();overloadGroups.set(owner,accepted);return accepted;
  }
  function overloadConditionSite(root,p){
    if(!overloadConditionMode||!ts.isIfStatement(p)||p.expression!==root||root.parent!==p)return null;
    const block=p.parent,owner=block?.parent;
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.body!==block||!block.statements.includes(p))return null;
    const declarations=overloadGroup(owner);if(!declarations)return null;
    let bare=root;while(ts.isParenthesizedExpression(bare))bare=bare.expression;
    if(!strictOperator(bare)||!strictSyntax(root)||recoveredAmbiguousReference(root))return null;
    let conditional=false;function visit(n){if(ts.isConditionalExpression(n))conditional=true;ts.forEachChild(n,visit);}visit(root);
    actualExpressionComments??=compilerComments(file);
    if(conditional||actualExpressionComments.some(c=>c.pos<root.end&&root.getStart(file)<c.end))return null;
    return {root,statement:p,owner,declarations};
  }
  // LIRA-232: one actual direct else-if at a proven top-level plain
  // function. Do not relax the ordinary Block-only grouped-expression site.
  function directElseIfSite(root,inner){
    if(!directElseIfMode||!expressionMode||!ts.isIfStatement(inner)||inner.expression!==root)return null;
    const outer=inner.parent,block=outer?.parent,owner=block?.parent;
    if(!ts.isIfStatement(outer)||outer.elseStatement!==inner||!ts.isBlock(block)||!ts.isFunctionDeclaration(owner)||owner.body!==block||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||owner.asteriskToken||owner.typeParameters||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||owner.parameters.length!==3||owner.parameters.hasTrailingComma||!owner.parameters.every(p=>strictIdentifier(p.name)&&p.type&&!p.modifiers&&!p.questionToken&&!p.dotDotDotToken&&!p.initializer)||!unique(owner.name,owner)||owner.parameters.some(p=>!unique(p.name,p))||structurallyDiagnosedHeader(owner)||duplicateDiagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end))return null;
    // The owner header has already been modeled, even during private
    // re-import with the unrelated overload-condition mode disabled.
    const modeledHeader=overloadHeaderModels.get(owner);
    if(modeledHeader?.op!=="define"||modeledHeader.kind!=="function"||origins.get(modeledHeader)!==owner||modeledHeader.params.length!==owner.parameters.length||!modeledHeader.params.every((p,k)=>origins.get(p)===owner.parameters[k]&&p.name===owner.parameters[k].name.text)||containsOpaque({params:modeledHeader.params,returns:modeledHeader.returns}))return null;
    function unique(id,d){const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function clean(a,b){return /^\s*$/u.test(source.slice(a,b));}
    function real(t,k,text){return t?.kind===k&&t.getText(file)===text;}
    function exactCall(n){
      if(!ts.isCallExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||n.typeArguments||n.arguments.hasTrailingComma)return false;
      const c=n.getChildren(file),list=c[2],parts=list?.getChildren(file);
      return c.length===4&&c[0]===n.expression&&real(c[1],K.OpenParenToken,"(")&&list.kind===K.SyntaxList&&real(c[3],K.CloseParenToken,")")&&list.pos===n.arguments.pos&&list.end===n.arguments.end&&parts.length===Math.max(0,2*n.arguments.length-1)&&parts.every((x,k)=>k%2?real(x,K.CommaToken,","):x===n.arguments[k/2]);
    }
    function member(n){return ts.isPropertyAccessExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&strictIdentifier(n.expression)&&strictIdentifier(n.name)&&n.getChildren(file).length===3&&real(n.getChildren(file)[1],K.DotToken,".");}
    function condition(n){const e=n.expression,c=n.getChildren(file);return c.length===7&&real(c[0],K.IfKeyword,"if")&&real(c[1],K.OpenParenToken,"(")&&c[2]===e&&real(c[3],K.CloseParenToken,")")&&c[4]===n.thenStatement&&real(c[5],K.ElseKeyword,"else")&&c[6]===n.elseStatement&&n.elseStatement.parent===n&&n.thenStatement.parent===n&&e.parent===n&&clean(c[3].end,c[4].getStart(file))&&clean(c[4].end,c[5].getStart(file))&&clean(c[5].end,c[6].getStart(file))&&ts.isBinaryExpression(e)&&real(e.operatorToken,K.EqualsEqualsEqualsToken,"===")&&e.getChildren(file).length===3&&strictIdentifier(e.left)&&member(e.right)&&e.left.parent===e&&e.right.parent===e;}
    if(!inner.elseStatement||!condition(outer)||!condition(inner)||outer.end!==inner.end||inner.end!==inner.elseStatement.end||!ts.isBlock(inner.thenStatement))return null;
    const j=block.statements.indexOf(outer),declaration=block.statements[j-1];
    if(j<1||!ts.isVariableStatement(declaration)||declaration.parent!==block||declaration.modifiers||!(declaration.declarationList.flags&ts.NodeFlags.Const)||declaration.declarationList.declarations.length!==1||!clean(declaration.end,outer.getStart(file))||(!real(declaration.getLastToken(file),K.SemicolonToken,";")&&!/[\r\n\u2028\u2029]/u.test(source.slice(declaration.end,outer.getStart(file)))))return null;
    const local=declaration.declarationList.declarations[0],init=local.initializer,formals=owner.parameters;
    if(!strictIdentifier(local.name)||local.type||local.exclamationToken||!unique(local.name,local)||!init||!exactCall(init)||!strictIdentifier(init.expression)||init.arguments.length!==1||!strictIdentifier(init.arguments[0])||!unique(init.arguments[0],formals[0])||!unique(outer.expression.left,local)||!unique(root.left,local))return null;
    const left=outer.expression.right,right=root.right;
    const sameReceiver=checker.getSymbolAtLocation(left.expression),receiver=sameReceiver?.declarations?.[0],helperSymbol=checker.getSymbolAtLocation(init.expression),helper=helperSymbol?.declarations?.[0];
    if(!receiver||!helper||!unique(left.expression,receiver)||!unique(right.expression,receiver)||!unique(init.expression,helper)||left.name.text===right.name.text||receiver.getSourceFile()!==file||helper.getSourceFile()!==file)return null;
    function importBinding(d){
      if(!ts.isImportSpecifier(d)||d.isTypeOnly||d.propertyName||!strictIdentifier(d.name))return false;
      const clause=d.parent?.parent,im=clause?.parent,prior=im&&directElseIfPriorRoots.get(im);
      // A genuine selected compiler specifier is insufficient when another
      // sibling makes the whole import opaque. Use the actual earlier
      // modeled root and item, never a speculative second import traversal.
      return ts.isImportClause(clause)&&!clause.name&&!clause.isTypeOnly&&ts.isImportDeclaration(im)&&im.parent===file&&ts.isStringLiteral(im.moduleSpecifier)&&!im.attributes&&!im.assertClause&&prior?.op==="import"&&prior.style==="named"&&origins.get(prior)===im&&prior.items?.some(x=>origins.get(x)===d&&x.name===d.name.text&&x.alias===null&&!x.typeOnly)&&!diagnostics.some(x=>x.start<im.end&&im.getStart(file)<x.end&&!( [2307,2792].includes(x.code)&&x.start===im.moduleSpecifier.getStart(file)&&x.end===im.moduleSpecifier.end));
    }
    if(ts.isEnumDeclaration(receiver)){
      if(receiver.parent!==file||directElseIfPriorRoots.get(receiver)?.op!=="opaque"||directElseIfPriorRoots.get(receiver)?.syntax!=="EnumDeclaration"||!unique(receiver.name,receiver)||diagnostics.some(d=>d.start<receiver.end&&receiver.getStart(file)<d.end)||![left,right].every(m=>{const members=receiver.members.filter(e=>strictIdentifier(e.name)&&e.name.text===m.name.text);return members.length===1&&unique(m.name,members[0]);}))return null;
    }else if(!importBinding(receiver))return null;
    if(ts.isFunctionDeclaration(helper)){
      if(helper.parent!==file||!helper.body||directElseIfPriorRoots.get(helper)!==overloadHeaderModels.get(helper)||!Array.isArray(overloadHeaderModels.get(helper)?.body)||origins.get(overloadHeaderModels.get(helper))!==helper||helper.asteriskToken||helper.modifiers?.some(t=>t.kind!==K.ExportKeyword)||!unique(helper.name,helper)||structurallyDiagnosedHeader(helper)||duplicateDiagnostics.some(d=>inDeclarationHeader(d,helper))||checker.getResolvedSignature(init)?.declaration!==helper)return null;
    }else if(!importBinding(helper))return null;
    // Exact bare/braced equivalents of the existing ordinary printer. Each
    // real direct statement owns a compiler-proven terminal boundary.
    function sole(branch,parent,next){
      if(branch.parent!==parent)return null;
      let statement=branch,lastBoundary=next;
      if(ts.isBlock(branch)){
        const c=branch.getChildren(file);if(c.length!==3||!real(c[0],K.OpenBraceToken,"{")||c[1].kind!==K.SyntaxList||!real(c[2],K.CloseBraceToken,"}")||branch.statements.length!==1||c[1].getChildren(file)[0]!==branch.statements[0]||c[1].getChildren(file).length!==1)return null;
        statement=branch.statements[0];lastBoundary=c[2];if(statement.parent!==branch||!clean(c[0].end,statement.getStart(file)))return null;
      }
      if(!ts.isExpressionStatement(statement)||statement.expression.parent!==statement||!lastBoundary||!clean(statement.end,lastBoundary.getStart(file)))return null;
      const last=statement.getLastToken(file);
      if(!real(last,K.SemicolonToken,";")||last.end!==statement.end){
        if(statement.expression.end!==statement.end||!(lastBoundary.kind===K.CloseBraceToken||/[\r\n\u2028\u2029]/u.test(source.slice(statement.end,lastBoundary.getStart(file)))))return null;
      }
      return statement;
    }
    const next=block.statements[j+1]??block.getLastToken(file);
    const a=sole(outer.thenStatement,outer,outer.getChildren(file)[5]),b=sole(inner.thenStatement,inner,inner.getChildren(file)[5]),c=sole(inner.elseStatement,inner,next);
    if(!a||!b||!c)return null;
    function call(e,params){return exactCall(e)&&member(e.expression)&&unique(e.expression.expression,formals[0])&&e.arguments.length===params.length&&e.arguments.every((x,k)=>strictIdentifier(x)&&unique(x,formals[params[k]]));}
    const e=c.expression;
    if(!call(a.expression,[1,2])||!call(b.expression,[2])||b.expression.expression.name.text==="push"&&checker.isArrayType(checker.getTypeAtLocation(b.expression.expression.expression))||!ts.isBinaryExpression(e)||!real(e.operatorToken,K.EqualsToken,"=")||!ts.isElementAccessExpression(e.left)||e.left.questionDotToken||ts.isOptionalChain(e.left)||!strictIdentifier(e.left.expression)||!strictIdentifier(e.left.argumentExpression)||!strictIdentifier(e.right)||!unique(e.left.expression,formals[0])||!unique(e.left.argumentExpression,formals[1])||!unique(e.right,formals[2]))return null;
    // Reject actual diagnostics within the proved declaration and site, not
    // unrelated body/use-site diagnostics or genuine unresolved import dx.
    if(diagnostics.some(d=>d.start<outer.end&&declaration.getStart(file)<d.end)||recoveredAmbiguousReference(outer)||recoveredAmbiguousReference(init))return null;
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<outer.end&&declaration.getStart(file)<c.end))return null;
    return {directElseIf:true,root,inner,outer,owner,block,j,declaration,local,init,formals,receiver,helper,a,b,c};
  }
  // LIRA-233: independently prove the exact two bare arms only under
  // the existing actual direct else-if site. No change to its ordinary
  // braced alternatives or to the earlier generic unbraced-then lane.
  function directElseIfArmFlags(site){
    if(!directElseIfArmsMode||!directElseIfMode)return {};
    const {outer,inner,block,a,c}=site,flags={};
    const real=(n,k,text)=>n?.kind===k&&n.getText(file)===text;
    function boundary(stmt,end,bound){
      if(!end||!bound||end.end>stmt.end||stmt.end>bound.getStart(file))return false;
      const gap=source.slice(stmt.end,bound.getStart(file)),last=stmt.getLastToken(file);
      if(!/^\s*$/u.test(gap))return false;
      if(real(last,K.SemicolonToken,";")&&last.end===stmt.end)return true;
      return end.end===stmt.end&&last===end&&/[\r\n\u2028\u2029]/u.test(gap);
    }
    const tokens=outer.getChildren(file),call=a.expression,close=call.getLastToken(file),nextElse=tokens[5];
    if(outer.thenStatement===a&&a.parent===outer&&tokens.length===7&&tokens[4]===a&&real(nextElse,K.ElseKeyword,"else")&&tokens[6]===inner&&real(close,K.CloseParenToken,")")&&close.end===call.end&&boundary(a,close,nextElse))flags.bareElseIfThen=true;
    const innerTokens=inner.getChildren(file),set=c.expression,target=set.left,rhs=set.right,parts=target.getChildren(file),bodyTokens=block.getChildren(file),bodyClose=bodyTokens[2];
    if(inner.elseStatement===c&&c.parent===inner&&innerTokens.length===7&&real(innerTokens[5],K.ElseKeyword,"else")&&innerTokens[6]===c&&c.end===inner.end&&inner.end===outer.end&&outer.parent===block&&block.statements.at(-1)===outer&&block.statements.end===outer.end&&bodyTokens.length===3&&real(bodyTokens[0],K.OpenBraceToken,"{")&&bodyTokens[1].kind===K.SyntaxList&&bodyTokens[1].getChildren(file).at(-1)===outer&&real(bodyClose,K.CloseBraceToken,"}")&&bodyClose.end===block.end&&ts.isElementAccessExpression(target)&&parts.length===4&&parts[0]===target.expression&&real(parts[1],K.OpenBracketToken,"[")&&parts[2]===target.argumentExpression&&real(parts[3],K.CloseBracketToken,"]")&&real(set.operatorToken,K.EqualsToken,"=")&&strictIdentifier(rhs)&&rhs.end===set.end&&boundary(c,rhs,bodyClose))flags.bareElseIfFinalElse=true;
    return flags;
  }
  function strictExpressionSite(n) {
    let root=n,p=n.parent;
    for(;p;root=p,p=p.parent){
      if(strictOperator(p)&&(root===p.left||root===p.right)||strictPrefix(p)&&root===p.operand||ts.isConditionalExpression(p)&&[p.condition,p.whenTrue,p.whenFalse].includes(root)||ts.isParenthesizedExpression(p)&&root===p.expression)continue;
      if(ts.isCallExpression(p)&&p.arguments.includes(root)&&strictSimpleReceiver(p.expression)&&!p.typeArguments&&!ts.isOptionalChain(p)||ts.isElementAccessExpression(p)&&root===p.argumentExpression&&strictSimpleReceiver(p.expression)&&!ts.isOptionalChain(p))continue;
      break;
    }
    if(!p)return false;
    if(strictExpressionSites.has(root))return strictExpressionSites.get(root);
    const safe=()=>{
      if(returnedArrowConditionalSite(root,p))return "returned-conditional";
      const overload=overloadConditionSite(root,p);if(overload)return overload;
      const directElseIf=directElseIfSite(root,p);if(directElseIf)return directElseIf;
      if(!expressionMode)return false;
      const parameterDefault=ts.isParameter(p)&&p.initializer===root;
      if(parameterDefault){
        if(!defaultMode||!strictRootKind(root)||p.modifiers||p.questionToken||p.dotDotDotToken||!strictIdentifier(p.name)||p.name.text==="this")return false;
        if(!ts.isFunctionDeclaration(p.parent)||p.parent.parent!==file||!p.parent.parameters.includes(p))return false;
        const binder=checker.getSymbolAtLocation(p.name);
        if(!binder||binder.declarations?.length!==1||binder.declarations[0]!==p)return false;
      }else{
        if(!(ts.isReturnStatement(p)&&p.expression===root||ts.isIfStatement(p)&&p.expression===root||ts.isVariableDeclaration(p)&&p.initializer===root&&ts.isVariableDeclarationList(p.parent)&&ts.isVariableStatement(p.parent.parent)||ts.isBinaryExpression(p)&&p.operatorToken.kind===K.EqualsToken&&root===p.right&&ts.isExpressionStatement(p.parent)&&strictSimpleReceiver(p.left)))return false;
        const statement=ts.isVariableDeclaration(p)?p.parent.parent:ts.isBinaryExpression(p)?p.parent:p;
        if(!ts.isBlock(statement.parent))return false;
      }
      let owner=p;
      while(owner&&!ts.isFunctionLike(owner))owner=owner.parent;
      if(!owner||!owner.body||!ts.isBlock(owner.body)||!owner.name||!strictIdentifier(owner.name)||owner.asteriskToken||owner.modifiers?.some(m=>[K.AsyncKeyword,K.Decorator].includes(m.kind)))return false;
      if(!(ts.isFunctionDeclaration(owner)&&owner.parent===file||ts.isMethodDeclaration(owner)&&ts.isClassDeclaration(owner.parent)&&owner.parent.parent===file))return false;
      const symbol=checker.getSymbolAtLocation(owner.name);
      if(!symbol||symbol.declarations?.length!==1||symbol.declarations[0]!==owner)return false;
      if(duplicateDiagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end))return false;
      actualExpressionComments??=compilerComments(file);
      if(actualExpressionComments.some(c=>c.pos<root.end&&root.getStart(file)<c.end))return false;
      if(!strictSyntax(root)||parameterDefault&&!strictDefaultReferences(root,owner))return false;
      return parameterDefault?"default":"body";
    };
    const accepted=safe();strictExpressionSites.set(root,accepted);return accepted;
  }
  const strictExpressionKinds=new Set(["ts.grouped_binary","ts.grouped_unary","ts.grouped_conditional","ts.expression_group","ref","member","literal","call","index"]);
  function strictExpression(n) {
    if(!expressionMode&&!returnedConditionalMode&&!overloadConditionMode||!strictRootKind(n))return null;
    const site=strictExpressionSite(n);if(!site)return null;
    const before=checkpoint();
    const child=node=>{
      const v=expr(node);
      if(!strictExpressionKinds.has(v.kind)||containsOpaque(v))reject(node,"Unproved native grouped operand");
      return v;
    };
    try{
      let v, leaves;
      if(strictOperator(n)){
        v={kind:"ts.grouped_binary",operator:n.operatorToken.getText(file),left:child(n.left),right:child(n.right),text:n.getText(file)};
        leaves={operator:n.operatorToken};
      }else if(strictPrefix(n)){
        const token=n.getFirstToken(file);
        v={kind:"ts.grouped_unary",operator:token.getText(file),expr:child(n.operand),text:n.getText(file)};
        leaves={operator:token};
      }else if(ts.isConditionalExpression(n)){
        v={kind:"ts.grouped_conditional",condition:child(n.condition),question:"?",then:child(n.whenTrue),colon:":",else:child(n.whenFalse),text:n.getText(file)};
        leaves={question:n.questionToken,colon:n.colonToken};
      }else{
        v={kind:"ts.expression_group",open:"(",expr:child(n.expression),close:")",text:n.getText(file)};
        leaves={open:n.getFirstToken(file),close:n.getLastToken(file)};
      }
      if(site?.directElseIf)strictDirectElseIfConditions.set(v,site);else if(typeof site==="object")strictOverloadConditions.set(v,site);else if(site==="returned-conditional")strictReturnedConditionals.add(v);else strictExpressions.add(v);if(site==="default")strictDefaults.add(v);expressionSyntaxLeaves.set(v,leaves);return mark(n,v);
    }catch(error){if(!(error instanceof Unsupported))throw error;rollback(before);return null;}
  }
  const expr = guard(modelExpr, "kind");
  // LIRA-234: actual bare Map/Set type test returned by its own named
  // type-predicate formal, no arbitrary type test or grouping normalization.
  function predicateInstanceofSite(n,value){
    if(!predicateInstanceofMode||!ts.isBinaryExpression(n)||n.operatorToken.kind!==K.InstanceOfKeyword||n.operatorToken.getText(file)!=="instanceof"||!strictIdentifier(n.left)||!strictIdentifier(n.right)||!["Map","Set"].includes(n.right.text)||n.left.parent!==n||n.right.parent!==n)return null;
    const ret=n.parent,block=ret?.parent,owner=block?.parent;
    if(!ts.isReturnStatement(ret)||ret.expression!==n||!ts.isBlock(block)||block.statements.length!==1||block.statements[0]!==ret||!ts.isFunctionDeclaration(owner)||owner.body!==block||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||owner.typeParameters||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||owner.parameters.length!==1||owner.parameters.hasTrailingComma)return null;
    const p=owner.parameters[0],pred=owner.type;
    if(!strictIdentifier(p.name)||p.name.text==="this"||!p.type||p.modifiers||p.questionToken||p.dotDotDotToken||p.initializer||!pred||!ts.isTypePredicateNode(pred)||pred.parent!==owner||pred.assertsModifier||!strictIdentifier(pred.parameterName)||!pred.type||!ts.isTypeReferenceNode(pred.type)||!strictIdentifier(pred.type.typeName)||pred.type.typeArguments)return null;
    function selected(id,d){const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    if(!selected(owner.name,owner)||!selected(p.name,p)||!selected(pred.parameterName,p)||!selected(n.left,p))return null;
    const header=overloadHeaderModels.get(owner);
    if(header?.op!=="define"||header.kind!=="function"||origins.get(header)!==owner||header.params?.length!==1||origins.get(header.params[0])!==p||header.params[0].name!==p.name.text||containsOpaque(header.params)||header.returns?.kind!=="ts.predicate"||header.returns.parameter!==p.name.text||header.returns.asserts||header.returns.receiver||header.returns.type!==pred.type.typeName.text||origins.get(header.returns)!==pred)return null;
    const signature=checker.getSignatureFromDeclaration(owner),predicate=signature&&checker.getTypePredicateOfSignature(signature);
    if(signature?.declaration!==owner||predicate?.kind!==ts.TypePredicateKind.Identifier||predicate.parameterIndex!==0||predicate.parameterName!==p.name.text)return null;
    const rt=ret.getChildren(file),bt=block.getChildren(file),pt=pred.getChildren(file),et=n.getChildren(file),last=ret.getLastToken(file);
    const real=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    if(rt.length!==2&&rt.length!==3||!real(rt[0],K.ReturnKeyword,"return")||rt[1]!==n||!/^[ \t]*$/u.test(source.slice(rt[0].end,n.getStart(file)))||bt.length!==3||!real(bt[0],K.OpenBraceToken,"{")||bt[1].kind!==K.SyntaxList||bt[1].getChildren(file).length!==1||bt[1].getChildren(file)[0]!==ret||!real(bt[2],K.CloseBraceToken,"}")||bt[2].end!==block.end||!/^\s*$/u.test(source.slice(bt[0].end,ret.getStart(file)))||!/^\s*$/u.test(source.slice(ret.end,bt[2].getStart(file)))||pt.length!==3||pt[0]!==pred.parameterName||!real(pt[1],K.IsKeyword,"is")||pt[2]!==pred.type||et.length!==3||et[0]!==n.left||et[1]!==n.operatorToken||et[2]!==n.right)return null;
    if(rt.length===3){if(!real(rt[2],K.SemicolonToken,";")||rt[2]!==last||last.end!==ret.end)return null;}
    else if(last!==n.right||n.end!==ret.end||!/[\r\n\u2028\u2029]/u.test(source.slice(ret.end,bt[2].getStart(file))))return null;
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<owner.end&&owner.getStart(file)<c.end)||diagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end)||recoveredAmbiguousReference(n))return null;
    // The pinned compiler contributes exactly one value declaration and the
    // standard merged interfaces. A source/global augmentation is not that
    // closed library binder, even when it produces no diagnostic.
    const rhs=checker.getSymbolAtLocation(n.right),name=n.right.text,decl=rhs?.valueDeclaration,lib="lib.es2015.collection.d.ts",iter="lib.es2015.iterable.d.ts",well="lib.es2015.symbol.wellknown.d.ts",ds=rhs?.declarations;
    if(!rhs||!(rhs.flags&ts.SymbolFlags.Value)||!decl||!ts.isVariableDeclaration(decl)||decl.getSourceFile().fileName!==lib||!ts.isIdentifier(decl.name)||decl.name.text!==name||!decl.type||!ts.isTypeReferenceNode(decl.type)||!ts.isIdentifier(decl.type.typeName)||decl.type.typeName.text!==name+"Constructor"||ds?.length!==4||!ds.includes(decl))return null;
    const interfaces=ds.filter(d=>d!==decl);
    if(![lib,iter,well].every(f=>interfaces.filter(d=>d.getSourceFile().fileName===f&&ts.isInterfaceDeclaration(d)&&ts.isIdentifier(d.name)&&d.name.text===name).length===1))return null;
    const ctorSymbol=checker.getSymbolAtLocation(decl.type.typeName),ctorDeclarations=ctorSymbol?.declarations;
    if(ctorDeclarations?.length!==3||![lib,iter,well].every(f=>ctorDeclarations.filter(d=>d.getSourceFile().fileName===f&&ts.isInterfaceDeclaration(d)&&ts.isIdentifier(d.name)&&d.name.text===name+"Constructor").length===1))return null;
    const ctors=checker.getSignaturesOfType(checker.getTypeAtLocation(n.right),ts.SignatureKind.Construct);
    if(ctors.length!==(name==="Map"?4:2)||!ctors.every(s=>{const d=s.declaration;return d&&ts.isConstructSignatureDeclaration(d)&&ctorDeclarations.includes(d.parent)&&[lib,iter].includes(d.getSourceFile().fileName);}))return null;
    // The checker may recover the library symbol despite a duplicated
    // top-level source binder of the same name. Only actual diagnosed
    // declaration names in the global lexical scope invalidate it; do not
    // reject unrelated diagnostics in a separate function/block.
    function recoveredLibraryBinder(statements){
      function bad(id){return id&&strictIdentifier(id)&&[name,name+"Constructor"].includes(id.text)&&diagnosedName(id);}
      return statements.some(s=>{
        if(ts.isVariableStatement(s))return s.declarationList.declarations.some(d=>bindingNames(d.name).some(bad));
        if(ts.isImportDeclaration(s)){const c=s.importClause,b=c?.namedBindings;return bad(c?.name)||!!b&&(ts.isNamespaceImport(b)?bad(b.name):b.elements.some(e=>bad(e.name)));}
        if(ts.isModuleDeclaration(s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&ts.isModuleBlock(s.body))return recoveredLibraryBinder(s.body.statements);
        return bad(s.name);
      });
    }
    if(recoveredLibraryBinder(file.statements))return null;
    const typeSymbol=checker.getSymbolAtLocation(pred.type.typeName),binding=typeSymbol?.declarations?.[0];
    if(!binding||binding.getSourceFile()!==file||!selected(pred.type.typeName,binding))return null;
    let prior,importRoot;
    if(ts.isImportSpecifier(binding)){
      const clause=binding.parent?.parent,im=clause?.parent,from=im?.moduleSpecifier;prior=im&&predicatePriorRoots.get(im);importRoot=im;
      // Exact already-modeled import, including all sibling specifiers;
      // unresolved module diagnostics stay explicit, no export identity.
      if(!ts.isImportClause(clause)||!ts.isImportDeclaration(im)||im.parent!==file||!from||!ts.isStringLiteral(from)||im.attributes||im.assertClause||prior?.op!=="import"||prior.style!=="named"||origins.get(prior)!==im||!prior.items?.some(x=>origins.get(x)===binding&&x.name===(binding.propertyName??binding.name).text&&x.alias===(binding.propertyName?binding.name.text:null))||diagnostics.some(d=>d.start<im.end&&im.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===from.getStart(file)&&d.end===from.end)))return null;
    }else if(ts.isTypeAliasDeclaration(binding)){
      prior=predicatePriorRoots.get(binding);const t=binding.type;
      const primitives=new Set([K.AnyKeyword,K.UnknownKeyword,K.StringKeyword,K.NumberKeyword,K.BooleanKeyword,K.BigIntKeyword,K.SymbolKeyword,K.NeverKeyword,K.UndefinedKeyword]);
      if(binding.parent!==file||binding.typeParameters||prior?.op!=="ts.type_alias"||origins.get(prior)!==binding||prior.name!==binding.name.text||prior.type?.kind!=="ts.generic"||prior.type.name!==name||containsOpaque(prior.type)||!ts.isTypeReferenceNode(t)||!strictIdentifier(t.typeName)||checker.getSymbolAtLocation(t.typeName)!==rhs||t.typeArguments?.length!==(name==="Map"?2:1)||!t.typeArguments.every(a=>primitives.has(a.kind))||prior.type.args?.length!==t.typeArguments.length||diagnostics.some(d=>d.start<binding.end&&binding.getStart(file)<d.end))return null;
    }else return null;
    if(value.kind!=="ts.instanceof"||value.left?.kind!=="ref"||value.left.name!==p.name.text||origins.get(value.left)!==n.left||value.right?.kind!=="ref"||value.right.name!==name||origins.get(value.right)!==n.right)return null;
    return {n,ret,block,owner,p,pred,header,binding,prior,importRoot};
  }
  function modelExpr(n) {
    const grouped=strictExpression(n);if(grouped)return grouped;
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
        kind: "lambda", receiver: "lexical", params: n.parameters.map(inputParameter), returns: returnType(typeContext, n, n.type),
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
      if ([K.InstanceOfKeyword,K.InKeyword,K.QuestionQuestionToken].includes(op)){
        const value=mark(n, { kind: op === K.InstanceOfKeyword ? "ts.instanceof" : op === K.InKeyword ? "ts.in" : "ts.nullish", left: expr(n.left), right: expr(n.right) });
        if(op===K.InstanceOfKeyword){
          const site=predicateInstanceofSite(n,value);
          if(site){Object.assign(value,{operator:"instanceof",text:n.getText(file),barePredicateInstanceof:true});predicateInstanceofSites.set(value,site);expressionSyntaxLeaves.set(value,{operator:n.operatorToken});}
        }
        return value;
      }
    }
    if (ts.isNewExpression(n)) {
      // LIRA-174: a single explicit parenthesized as-assertion on a direct
      // constructor reference/member, with an explicit argument list. Do not
      // turn arbitrary parenthesized expressions into guessed constructors.
      if (ts.isParenthesizedExpression(n.expression) && ts.isAsExpression(n.expression.expression) && !n.typeArguments && n.arguments) {
        const assertion = n.expression.expression;
        let root = assertion.expression;
        while (ts.isPropertyAccessExpression(root) && !root.questionDotToken) root = root.expression;
        if (!ts.isIdentifier(root) && root.kind !== K.ThisKeyword && root.kind !== K.SuperKeyword) reject(n);
        const target = expr(assertion);
        if (target.kind !== "ts.as" || !["ref", "member"].includes(target.expr.kind) || containsOpaque(target)) reject(n);
        return mark(n, { kind: "ts.new", target, args: n.arguments.map(argument), parens: true });
      }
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
          return {name,value:shorthandRef(p),shorthand:true};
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
    if(signedMode&&ts.isPrefixUnaryExpression(n)&&n.operator===K.MinusToken&&(ts.isNumericLiteral(n.operand)||ts.isBigIntLiteral(n.operand))){
      // The compiler's direct operand token is authoritative. Never fold to
      // a JSON number: -0, bigint, precision and radix/spelling are native.
      // Parenthesized operands intentionally remain the old shared unary.
      const operand=mark(n.operand,{text:n.operand.getText(file)});
      const value=mark(n,{kind:ts.isNumericLiteral(n.operand)?"ts.signed_number_literal":"ts.signed_bigint_literal",operator:"-",operand,text:n.getText(file)});
      expressionSyntaxLeaves.set(value,{operator:n.getFirstToken(file)});return value;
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
      if(d.type) value.type=type(typeContext, d.type,true);
      if(d.initializer) value.init=expr(d.initializer);
      return value;
    });
    return mark(n,{op:"ts.variable_group",mode,modifiers,declarations,text:n.getText()});
  }
  // LIRA-295: a value specialization never executes its target. Admit only
  // this actual direct declaration site and an already-modeled earlier owner.
  function nativeInstantiation(n,d,stmt){
    const plain=x=>!!x&&strictIdentifier(x)&&/^[A-Za-z_$][\w$]*$/.test(x.text);
    const token=(x,k,t)=>x?.kind===k&&x.getText(file)===t;
    if(!nativeInstantiationMode||stmt.parent!==file||!ts.isExpressionWithTypeArguments(n)||n.parent!==d||
      d.initializer!==n||d.type||!plain(d.name)||stmt.declarationList.declarations.length!==1||
      !token(stmt.declarationList.getFirstToken(file),K.ConstKeyword,"const")||
      stmt.modifiers?.some(t=>t.kind!==K.ExportKeyword)||diagnostics.length||file.parseDiagnostics?.length||
      !plain(n.expression)||n.typeArguments?.length!==1||n.typeArguments.hasTrailingComma)return null;
    const a=n.typeArguments[0],arg=token(a,K.NumberKeyword,"number")?"number":token(a,K.StringKeyword,"string")?"string":null;
    const parts=n.getChildren(file);
    if(!arg||parts.length!==4||parts[0]!==n.expression||!token(parts[1],K.LessThanToken,"<")||
      parts[2].kind!==K.SyntaxList||parts[2].getChildren(file).length!==1||parts[2].getChildren(file)[0]!==a||
      !token(parts[3],K.GreaterThanToken,">"))return null;
    const selected=(id,lane)=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.declarations?.[0];
      return decl&&symbol.declarations.length===1&&checker.resolveName(id.text,id,lane,false)===symbol?decl:undefined;
    };
    const owner=selected(n.expression,ts.SymbolFlags.Value),sym=checker.getSymbolAtLocation(n.expression),
      alias=checker.getSymbolAtLocation(d.name);
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.end>stmt.getStart(file)||
      sym.flags!==ts.SymbolFlags.Function||sym.valueDeclaration!==owner||selected(owner.name,ts.SymbolFlags.Value)!==owner||
      !owner.body||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||
      owner.typeParameters?.length!==1||owner.typeParameters.hasTrailingComma||
      owner.parameters.length!==1||owner.parameters.hasTrailingComma||
      selected(d.name,ts.SymbolFlags.Value)!==d||alias?.valueDeclaration!==d)return null;
    const t=owner.typeParameters[0],p=owner.parameters[0],ret=owner.body.statements[0],v=ret&&ts.isReturnStatement(ret)?ret.expression:undefined;
    if(!plain(t.name)||t.modifiers?.length||t.constraint||t.default||!plain(p.name)||p.modifiers?.length||
      p.dotDotDotToken||p.questionToken||p.initializer||owner.body.statements.length!==1||
      !plain(v)||selected(p.name,ts.SymbolFlags.Value)!==p||selected(v,ts.SymbolFlags.Value)!==p||
      selected(t.name,ts.SymbolFlags.Type)!==t)return null;
    const typ=checker.getTypeAtLocation(t),typeSym=checker.getSymbolAtLocation(t.name),
      ownType=x=>!!x&&ts.isTypeReferenceNode(x)&&!x.typeArguments&&plain(x.typeName)&&
        checker.getSymbolAtLocation(x.typeName)===typeSym&&checker.getTypeAtLocation(x)===typ;
    if(typeSym?.flags!==ts.SymbolFlags.TypeParameter||!ownType(p.type)||!ownType(owner.type)||
      checker.getTypeAtLocation(p)!==typ||checker.getTypeAtLocation(v)!==typ)return null;
    const original=checker.getSignaturesOfType(checker.getTypeAtLocation(n.expression),ts.SignatureKind.Call),
      specialized=checker.getSignaturesOfType(checker.getTypeAtLocation(n),ts.SignatureKind.Call),
      primitive=checker.getTypeAtLocation(a);
    if(original.length!==1||specialized.length!==1||original[0].declaration!==owner||
      specialized[0].declaration!==owner||original[0].typeParameters?.length!==1||original[0].typeParameters[0]!==typ||
      specialized[0].typeParameters?.length||original[0].parameters.length!==1||specialized[0].parameters.length!==1||
      checker.getReturnTypeOfSignature(original[0])!==typ||checker.getReturnTypeOfSignature(specialized[0])!==primitive||
      primitive.flags!==(arg==="number"?ts.TypeFlags.Number:ts.TypeFlags.String)||
      checker.getTypeOfSymbolAtLocation(specialized[0].parameters[0],n)!==primitive)return null;
    const prior=scopeNames.get(owner);
    if(prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||origins.get(prior)!==owner||
      prior.typeParams?.length!==1||prior.typeParams[0]!==t.name.text||prior.params?.length!==1||
      prior.params[0].name!==p.name.text||prior.params[0].type!==t.name.text||prior.returns!==t.name.text||
      prior.body?.length!==1||prior.body[0].op!=="return"||prior.body[0].value?.kind!=="ref"||
      prior.body[0].value.name!==p.name.text)return null;
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<stmt.end&&stmt.getStart(file)<c.end||
      c.pos<owner.end&&owner.getStart(file)<c.end))return null;
    const model={kind:"ts.instantiation",target:{kind:"ref",name:n.expression.text},typeArg:arg,text:n.getText(file)};
    if(!isNativeInstantiationShape(model))return null;
    ref(n.expression,model.target,sym);return mark(n,model);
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
    if (d.type) value.type = type(typeContext, d.type);
    if (d.initializer) value.init = nativeInstantiation(d.initializer,d,n)??expr(d.initializer);
    return mark(n, value);
  }

  function branch(n) {
    return ts.isBlock(n) ? n.statements.map(statement) : [statement(n)];
  }

  // LIRA-222: exact immediate bare returned block arrow, only a sole direct
  // ReturnStatement in a unique ordinary inferred-return top-level function.
  // Never project an authored parenthesized arrow or recurse into new sites.
  function bareReturnedArrowSyntax(n){
    if(!bareReturnMode||!n.expression||!ts.isArrowFunction(n.expression)||n.expression.parent!==n)return false;
    const arrow=n.expression,block=n.parent,owner=block?.parent;
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.body!==block||owner.parent!==file||block.statements.length!==1||block.statements[0]!==n||!owner.name||!strictIdentifier(owner.name)||owner.type||owner.typeParameters||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword))return false;
    const symbol=checker.getSymbolAtLocation(owner.name);
    if(symbol?.declarations?.length!==1||symbol.declarations[0]!==owner||duplicateDiagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end))return false;
    const token=n.getFirstToken(file),last=n.getLastToken(file);
    if(token?.kind!==K.ReturnKeyword||last?.kind!==K.SemicolonToken||!/^[ \t]*$/u.test(source.slice(token.end,arrow.getStart(file)))||arrow.modifiers?.length||arrow.typeParameters||!ts.isBlock(arrow.body)||arrow.body.parent!==arrow)return false;
    const plain=(p,host)=>p.parent===host&&strictIdentifier(p.name)&&p.name.text!=="this"&&!p.modifiers?.length&&!p.initializer&&!p.dotDotDotToken&&!p.questionToken&&checker.getSymbolAtLocation(p.name)?.declarations?.length===1&&checker.getSymbolAtLocation(p.name).declarations[0]===p;
    if(!owner.parameters.every(p=>plain(p,owner)))return false;
    return arrow.parameters.every(p=>plain(p,arrow)&&!!p.type&&p.type.parent===p);
  }
  function bareReturnedArrow(n,value){
    if(!bareReturnedArrowSyntax(n))return false;
    const arrow=n.expression;
    if(!value||value.kind!=="lambda"||value.receiver!=="lexical"||origins.get(value)!==arrow||!Array.isArray(value.body)||value.body.length!==arrow.body.statements.length||!value.body.every((s,i)=>origins.get(s)===arrow.body.statements[i])||containsOpaque(value)||arrow.parameters.length!==value.params.length)return false;
    return arrow.parameters.every((p,i)=>{
      const m=value.params[i];
      return m.name===p.name.text&&origins.get(m)===p&&m.type!==null&&m.type!==undefined&&typeContext.sameTypeSyntax(p.type,emitTsType(m.type));
    });
  }
  // LIRA-225: only actual direct unbraced then statements in the ordinary
  // top-level function's real Block ancestry. The semantic branch lists and
  // all references stay as modeled; the independent mode only saves shape.
  function strictUnbracedThenSite(n,value){
    if(!unbracedThenMode||n.elseStatement||ts.isBlock(n.thenStatement)||n.thenStatement.parent!==n||n.expression.parent!==n||value.then.length!==1||origins.get(value.condition)!==n.expression||origins.get(value.then[0])!==n.thenStatement||containsOpaque(value))return null;
    const then=n.thenStatement,child=value.then[0],block=n.parent;
    if(!ts.isBlock(block)||!block.statements.includes(n)||then.end!==n.end)return null;
    // The ordinary printer adds groups around shared binary/conditional and
    // several other expressions. If that changed the direct compiler root,
    // checked reimport would lose this marker. Admit only stable direct
    // expression forms, or the pre-existing independently checked exact
    // grouped condition. Never widen expression grouping in this lane.
    function stableDirect(node,model,grouped=false){
      if(!node||!model||origins.get(model)!==node)return false;
      if(grouped&&strictExpressions.has(model))return model.text===node.getText(file);
      if(model.kind==="literal")return ts.isStringLiteral(node)||ts.isNumericLiteral(node)&&Number.isFinite(Number(node.text))||[K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(node.kind);
      if(model.kind==="ref")return (strictIdentifier(node)||node.kind===K.ThisKeyword)&&model.name===node.getText(file);
      if(model.kind==="member")return ts.isPropertyAccessExpression(node)&&strictSimpleReceiver(node)&&model.parts.join(".")===node.getText(file);
      if(model.kind==="call")return ts.isCallExpression(node)&&!node.questionDotToken&&!ts.isOptionalChain(node)&&!node.typeArguments&&["ref","member"].includes(model.callee?.kind)&&stableDirect(node.expression,model.callee)&&node.arguments.length===model.args.length&&node.arguments.every((arg,i)=>stableDirect(arg,model.args[i]));
      if(model.kind==="index")return ts.isElementAccessExpression(node)&&!node.questionDotToken&&!ts.isOptionalChain(node)&&stableDirect(node.expression,model.target)&&stableDirect(node.argumentExpression,model.index);
      return false;
    }
    if(!stableDirect(n.expression,value.condition,true))return null;
    const blank=text=>/^\s*$/u.test(text),lineBreak=text=>/[\r\n\u2028\u2029]/u.test(text);
    // The existing compiler tree, not a guessed semicolon, proves this
    // original branch boundary. For ASI admit only an actual next variable
    // statement or the enclosing Block's actual close brace.
    const last=then.getLastToken(file);
    if(last?.kind!==K.SemicolonToken||last.getText(file)!==";"||last.end!==then.end){
      const next=block.statements[block.statements.indexOf(n)+1],close=block.getLastToken(file);
      if(next?(!ts.isVariableStatement(next)||next.parent!==block):(!close||close.kind!==K.CloseBraceToken||close.getText(file)!=="}"||close.end!==block.end))return null;
      const gap=source.slice(n.end,(next??close).getStart(file));if(!blank(gap)||!lineBreak(gap))return null;
    }
    const head=source.slice(n.expression.end,then.getStart(file));
    if(!/^\s*\)\s*$/u.test(head))return null;
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<then.getStart(file)&&n.getStart(file)<c.end))return null;
    if(ts.isReturnStatement(then)){
      const keyword=then.getFirstToken(file);
      if(child.op!=="return"||!then.expression||then.expression.parent!==then||!stableDirect(then.expression,child.value)||keyword?.kind!==K.ReturnKeyword||!/^[ \t]*$/u.test(source.slice(keyword.end,then.expression.getStart(file)))||actualExpressionComments.some(c=>c.pos<then.end&&then.getStart(file)<c.end))return null;
    }else if(ts.isExpressionStatement(then)){
      const e=then.expression;
      if(child.op!=="set"||child.target?.kind!=="index"||child.value?.kind!=="record"||!ts.isBinaryExpression(e)||e.parent!==then||e.operatorToken.kind!==K.EqualsToken||!ts.isElementAccessExpression(e.left)||!ts.isObjectLiteralExpression(e.right)||e.left.parent!==e||e.right.parent!==e||!stableDirect(e.left,child.target)||origins.get(child.value)!==e.right||!e.right.properties.length||e.right.properties.length!==child.value.fields.length||!e.right.properties.every((p,i)=>ts.isPropertyAssignment(p)&&strictIdentifier(p.name)&&child.value.fields[i].name===p.name.text&&stableDirect(p.initializer,child.value.fields[i].value))||actualExpressionComments.some(c=>c.pos<e.right.getStart(file)&&then.getStart(file)<c.end))return null;
    }else return null;
    // Build the exact real Block ancestry now; verify that its corresponding
    // modeled child lists still survive in lockstep after root modeling.
    const trail=[];let current=n,list=block,fn;
    for(;;){
      if(!ts.isBlock(list)||current.parent!==list)return null;
      const i=list.statements.indexOf(current),owner=list.parent;if(i<0||!owner)return null;
      let field;
      if(ts.isFunctionDeclaration(owner)&&owner.body===list&&owner.parent===file){
        const symbol=owner.name&&checker.getSymbolAtLocation(owner.name);
        if(!owner.name||!strictIdentifier(owner.name)||symbol?.declarations?.length!==1||symbol.declarations[0]!==owner||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||duplicateDiagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end))return null;
        field="body";fn=owner;
      }else if(ts.isIfStatement(owner)&&ts.isBlock(owner.thenStatement)&&(!owner.elseStatement||ts.isBlock(owner.elseStatement))){
        field=owner.thenStatement===list?"then":owner.elseStatement===list?"else":null;
      }else if(ts.isForStatement(owner)&&owner.statement===list)field="body";
      if(!field)return null;
      trail.unshift({owner,field,list,i});if(fn)break;
      current=owner;list=owner.parent;
    }
    // Compiler recovery can expose a single declaration for a duplicate
    // referenced name. Do not select either recovered declaration here.
    let ambiguous=false;
    function inspect(t){if(ts.isIdentifier(t)){const sym=checker.getSymbolAtLocation(t);for(const d of sym?.declarations??[])for(const id of d.name?bindingNames(d.name):[])if(diagnosedName(id))ambiguous=true;}if(!ambiguous)ts.forEachChild(t,inspect);}
    inspect(n);if(ambiguous)return null;
    return {n,fn,trail};
  }
  // LIRA-226: exact already-proved direct overload condition plus sole
  // same-line return of its own implementation formal. No widening of the
  // earlier singleton then lane or general overload statements.
  // LIRA-235: exactly the first direct guard of a proven two-statement
  // overload body. Both native projections are independently admitted.
  function strictOverloadGuardSite(n,value){
    if(!overloadGuardMode||n.elseStatement||value.else!==null||value.then.length!==1||containsOpaque(value))return null;
    const block=n.parent,owner=block?.parent,root=n.expression;
    if(!ts.isBlock(block)||!ts.isFunctionDeclaration(owner)||owner.body!==block||block.statements.length!==2||block.statements[0]!==n||!ts.isReturnStatement(block.statements[1])||!ts.isPrefixUnaryExpression(root)||root.operator!==K.ExclamationToken||root.parent!==n)return null;
    const declarations=overloadGroup(owner),header=overloadHeaderModels.get(owner);
    const plainFormal=d=>d.parameters.length===1&&!d.parameters.hasTrailingComma&&d.parameters.every(p=>strictIdentifier(p.name)&&p.name.text!=="this"&&p.type&&!p.initializer&&!p.questionToken&&!p.dotDotDotToken&&!p.modifiers?.length);
    if(declarations?.length!==2||!declarations.every(plainFormal))return null;
    const formal=owner.parameters[0];
    function selected(id,d){const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    const real=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    const grouped=ts.isParenthesizedExpression(root.operand),operand=grouped?root.operand.expression:root.operand;
    if(grouped){const g=root.operand.getChildren(file);if(g.length!==3||!real(g[0],K.OpenParenToken,"(")||g[1]!==operand||!real(g[2],K.CloseParenToken,")")||operand.parent!==root.operand)return null;}
    const rt=root.getChildren(file),it=n.getChildren(file),bt=block.getChildren(file);
    if(rt.length!==2||!real(rt[0],K.ExclamationToken,"!")||rt[1]!==root.operand||root.operand.parent!==root||it.length!==5||!real(it[0],K.IfKeyword,"if")||!real(it[1],K.OpenParenToken,"(")||it[2]!==root||!real(it[3],K.CloseParenToken,")")||it[4]!==n.thenStatement||bt.length!==3||!real(bt[0],K.OpenBraceToken,"{")||bt[1].kind!==K.SyntaxList||bt[1].getChildren(file).length!==2||!bt[1].getChildren(file).every((x,i)=>x===block.statements[i])||!real(bt[2],K.CloseBraceToken,"}"))return null;
    function exactCall(e,argc){
      if(!ts.isCallExpression(e)||e.questionDotToken||e.typeArguments||!strictIdentifier(e.expression)||e.arguments.length!==argc||e.arguments.hasTrailingComma||e.expression.parent!==e||!e.arguments.every(a=>a.parent===e))return false;
      const t=e.getChildren(file),l=t[2]?.getChildren(file);
      return t.length===4&&t[0]===e.expression&&real(t[1],K.OpenParenToken,"(")&&t[2].kind===K.SyntaxList&&l.length===argc*2-1&&l.every((x,i)=>i%2?real(x,K.CommaToken,","):x===e.arguments[i/2])&&real(t[3],K.CloseParenToken,")");
    }
    const bare=!ts.isBlock(n.thenStatement),statement=bare?n.thenStatement:n.thenStatement.statements[0];
    if(!statement||!ts.isExpressionStatement(statement)||bare&&statement.parent!==n||!bare&&(n.thenStatement.statements.length!==1||statement.parent!==n.thenStatement)||!exactCall(operand,1)||!exactCall(statement.expression,2)||statement.expression.parent!==statement||!strictIdentifier(operand.arguments[0])||!selected(operand.arguments[0],formal))return null;
    const call=statement.expression,number=call.arguments[0],arg=call.arguments[1],next=block.statements[1];
    if(!ts.isNumericLiteral(number)||!/^(?:0|[1-9][0-9]*)$/u.test(number.getText(file))||!Number.isSafeInteger(Number(number.getText(file)))||!strictIdentifier(arg)||!selected(arg,formal))return null;
    const st=statement.getChildren(file);
    if(st[0]!==call||st.length!==1&&st.length!==2)return null;
    if(st.length===2){if(!real(st[1],K.SemicolonToken,";")||st[1].end!==statement.end)return null;}
    else if(bare){const gap=source.slice(statement.end,next.getStart(file));if(call.end!==statement.end||!real(call.getLastToken(file),K.CloseParenToken,")")||!real(next.getFirstToken(file),K.ReturnKeyword,"return")||!/^\s*$/u.test(gap)||!/[\r\n\u2028\u2029]/u.test(gap))return null;}
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end||bare&&c.pos<next.getStart(file)&&statement.end<=c.pos)||diagnostics.some(d=>d.start<n.end&&n.getStart(file)<d.end))return null;
    const hs=checker.getSymbolAtLocation(operand.expression),helper=hs?.valueDeclaration,helperModel=helper&&guardPriorRoots.get(helper),sig=checker.getResolvedSignature(operand);
    if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||!helper.body||helper.asteriskToken||helper.typeParameters||helper.modifiers?.some(t=>t.kind!==K.ExportKeyword)||!plainFormal(helper)||!selected(helper.parameters[0].name,helper.parameters[0])||!helper.type||helper.type.kind!==K.BooleanKeyword||!selected(operand.expression,helper)||structurallyDiagnosedHeader(helper)||duplicateDiagnostics.some(d=>inDeclarationHeader(d,helper))||sig?.declaration!==helper||!(checker.getReturnTypeOfSignature(sig).flags&ts.TypeFlags.Boolean)||helperModel?.op!=="define"||helperModel.kind!=="function"||origins.get(helperModel)!==helper||containsOpaque({params:helperModel.params,returns:helperModel.returns}))return null;
    const cs=checker.getSymbolAtLocation(call.expression),binding=cs?.declarations?.[0],clause=binding?.parent?.parent,im=clause?.parent,prior=im&&guardPriorRoots.get(im),from=im?.moduleSpecifier;
    if(!binding||!ts.isImportSpecifier(binding)||!selected(call.expression,binding)||binding.isTypeOnly||!ts.isImportClause(clause)||clause.isTypeOnly||!ts.isImportDeclaration(im)||im.parent!==file||!from||!ts.isStringLiteral(from)||prior?.op!=="import"||prior.style!=="named"||origins.get(prior)!==im||!prior.items?.some(x=>origins.get(x)===binding&&x.name===(binding.propertyName??binding.name).text&&x.alias===(binding.propertyName?binding.name.text:null))||diagnostics.some(d=>d.start<im.end&&im.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===from.getStart(file)&&d.end===from.end)))return null;
    function ref(m,a){return m?.kind==="ref"&&m.name===a.text&&origins.get(m)===a;}
    const condition=value.condition,cm=condition?.expr,child=value.then[0];
    if(condition?.kind!=="unary"||condition.op!=="not"||origins.get(condition)!==root||cm?.kind!=="call"||origins.get(cm)!==operand||!ref(cm.callee,operand.expression)||cm.args?.length!==1||!ref(cm.args[0],operand.arguments[0])||child?.op!=="call"||origins.get(child)!==statement||!ref(child.callee,call.expression)||child.args?.length!==2||child.args[0]?.kind!=="literal"||child.args[0].type!=="number"||child.args[0].value!==Number(number.getText(file))||origins.get(child.args[0])!==number||!ref(child.args[1],arg))return null;
    if(grouped&&!bare)return null;
    return {n,value,owner,header,declarations,formal,root,operand,statement,helper,helperModel,binding,prior,im,grouped,bare,operator:rt[0]};
  }
  function strictOverloadReturnSite(n,value){
    if(!overloadReturnMode||!overloadConditionMode||!unbracedThenMode||n.elseStatement||value.else!==null||value.then.length!==1||containsOpaque(value))return null;
    const condition=strictOverloadConditions.get(value.condition),then=n.thenStatement,child=value.then[0],operand=then.expression;
    if(!condition||condition.root!==n.expression||condition.statement!==n||origins.get(value.condition)!==n.expression||value.condition.text!==n.expression.getText(file)||!ts.isReturnStatement(then)||then.parent!==n||then.end!==n.end||child.op!=="return"||origins.get(child)!==then||!operand||operand.parent!==then||!strictIdentifier(operand)||child.value?.kind!=="ref"||child.value.name!==operand.text||origins.get(child.value)!==operand)return null;
    const {owner,declarations}=condition,block=n.parent;
    if(!ts.isBlock(block)||block!==owner.body||block.parent!==owner)return null;
    const i=block.statements.indexOf(n);if(i<0)return null;
    const symbol=checker.getSymbolAtLocation(operand),formal=symbol?.declarations?.[0],paramIndex=owner.parameters.indexOf(formal);
    if(symbol?.declarations?.length!==1||paramIndex<0||formal.parent!==owner||!strictIdentifier(formal.name)||formal.name.text!==operand.text||checker.getSymbolAtLocation(formal.name)!==symbol||recoveredAmbiguousReference(operand))return null;
    const tokens=n.getChildren(file),keyword=then.getFirstToken(file),last=then.getLastToken(file);
    if(tokens.length!==5||tokens[0].kind!==K.IfKeyword||tokens[0].getText(file)!=="if"||tokens[1].kind!==K.OpenParenToken||tokens[1].getText(file)!=="("||tokens[2]!==n.expression||tokens[3].kind!==K.CloseParenToken||tokens[3].getText(file)!==")"||tokens[4]!==then||!/^\s*$/u.test(source.slice(tokens[1].end,n.expression.getStart(file)))||!/^\s*$/u.test(source.slice(n.expression.end,tokens[3].getStart(file)))||!/^\s*$/u.test(source.slice(tokens[3].end,then.getStart(file)))||keyword?.kind!==K.ReturnKeyword||keyword.getText(file)!=="return"||!/^[ \t]*$/u.test(source.slice(keyword.end,operand.getStart(file))))return null;
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end))return null;
    if(last?.kind!==K.SemicolonToken||last.getText(file)!==";"||last.end!==then.end){
      const next=block.statements[i+1],nextKeyword=next?.getFirstToken(file);
      if(last?.kind!==K.Identifier||last.getText(file)!==operand.text||last.end!==operand.end||operand.end!==then.end||!next||!ts.isIfStatement(next)||next.parent!==block||nextKeyword?.kind!==K.IfKeyword||nextKeyword.getText(file)!=="if"||nextKeyword.getStart(file)!==next.getStart(file))return null;
      const gap=source.slice(n.end,nextKeyword.getStart(file));
      if(!/^\s*$/u.test(gap)||!/[\r\n\u2028\u2029]/u.test(gap))return null;
    }
    return {n,then,operand,formal,paramIndex,condition,owner,declarations,i};
  }
  // LIRA-227: the already modeled native assignment chain is not a
  // general expression island. Prove only the exact bare right operand
  // of the sole direct member set in this marked overload If's real Block.
  function strictOverloadAssignmentSite(n,value){
    if(!overloadAssignmentMode||!overloadConditionMode||n.elseStatement||value.else!==null||value.then.length!==1||containsOpaque(value))return null;
    const condition=strictOverloadConditions.get(value.condition),block=n.thenStatement,set=value.then[0];
    if(!condition||condition.root!==n.expression||condition.statement!==n||origins.get(value.condition)!==n.expression||!ts.isBlock(block)||block.parent!==n||block.statements.length!==1||set.op!=="set")return null;
    const {owner,declarations}=condition,statement=block.statements[0],root=statement.expression;
    const tokens=block.getChildren(file),open=tokens[0],list=tokens[1],close=tokens[2];
    if(tokens.length!==3||open.kind!==K.OpenBraceToken||open.getText(file)!=="{"||close.kind!==K.CloseBraceToken||close.getText(file)!=="}"||open.end!==block.statements.pos||block.statements.end!==statement.end||close.end!==block.end||list.kind!==K.SyntaxList||list.pos!==block.statements.pos||list.end!==block.statements.end||list.getChildren(file).length!==1||list.getChildren(file)[0]!==statement||statement.parent!==block||!ts.isExpressionStatement(statement)||origins.get(set)!==statement||!root||root.parent!==statement||!ts.isBinaryExpression(root)||!/^\s*$/u.test(source.slice(open.end,statement.getStart(file)))||!/^\s*$/u.test(source.slice(statement.end,close.getStart(file))))return null;
    const last=statement.getLastToken(file);
    if(last?.kind!==K.SemicolonToken||last.getText(file)!==";"||last.end!==statement.end){
      if(root.end!==statement.end||!/[\r\n\u2028\u2029]/u.test(source.slice(statement.end,close.getStart(file))))return null;
    }
    actualExpressionComments??=compilerComments(file);
    const inside=actualExpressionComments.filter(c=>c.pos<n.end&&n.getStart(file)<c.end);
    if(inside.length){
      const suffix=overloadConditionSuffixMode&&overloadConditionSuffixGap(file,n,actualExpressionComments);
      if(!suffix?.comment||inside.length!==1||inside[0]!==suffix.comment)return null;
    }
    const names=new Set();let formal,symbol;
    function targetProof(e,model){
      if(!ts.isBinaryExpression(e)||e.operatorToken.kind!==K.EqualsToken||e.operatorToken.getText(file)!=="="||e.left.parent!==e||e.right.parent!==e)return false;
      const children=e.getChildren(file);
      if(children.length!==3||children[0]!==e.left||children[1]!==e.operatorToken||children[2]!==e.right||!ts.isPropertyAccessExpression(e.left)||e.left.questionDotToken||ts.isOptionalChain(e.left)||!strictIdentifier(e.left.expression)||!strictIdentifier(e.left.name)||e.left.expression.parent!==e.left||e.left.name.parent!==e.left||model?.kind!=="member"||model.parts.length!==2||model.parts[0]!==e.left.expression.text||model.parts[1]!==e.left.name.text||origins.get(model)!==e.left||names.has(e.left.name.text))return false;
      const parts=e.left.getChildren(file);
      if(parts.length!==3||parts[0]!==e.left.expression||parts[1].kind!==K.DotToken||parts[1].getText(file)!=="."||parts[2]!==e.left.name)return false;
      const binder=checker.getSymbolAtLocation(e.left.expression),d=binder?.declarations?.[0];
      if(binder?.declarations?.length!==1||!owner.parameters.includes(d)||d.parent!==owner||!strictIdentifier(d.name)||checker.getSymbolAtLocation(d.name)!==binder||d.name.text!==model.parts[0]||symbol&&symbol!==binder)return false;
      symbol=binder;formal=d;names.add(e.left.name.text);return true;
    }
    if(!targetProof(root,set.target))return null;
    const chain=[];let e=root.right,model=set.value;
    while(ts.isBinaryExpression(e)){
      if(model?.kind!=="ts.assignment_expression"||model.operator!=="="||origins.get(model)!==e||model.text!==e.getText(file)||!targetProof(e,model.target))return null;
      chain.push({node:e,model,target:model.target});e=e.right;model=model.right;
    }
    if(!chain.length||!ts.isAsExpression(e)||!strictIdentifier(e.expression)||e.expression.parent!==e||e.type.parent!==e||e.type.kind!==K.AnyKeyword||model?.kind!=="ts.as"||model.expr?.kind!=="ref"||model.expr.name!==e.expression.text||model.annotation?.type?.kind!=="ts.any"||origins.get(model)!==e||origins.get(model.expr)!==e.expression||origins.get(model.annotation)!==e.type||origins.get(model.annotation.type)!==e.type)return null;
    const leaf=e.getChildren(file);
    if(leaf.length!==3||leaf[0]!==e.expression||leaf[1].kind!==K.AsKeyword||leaf[1].getText(file)!=="as"||leaf[2]!==e.type)return null;
    const bindingSymbol=checker.getSymbolAtLocation(e.expression),binding=bindingSymbol?.declarations?.[0],paramIndex=owner.parameters.indexOf(formal),leafParam=owner.parameters.indexOf(binding);
    if(!bindingSymbol||!(bindingSymbol.flags&ts.SymbolFlags.Value)||bindingSymbol.declarations?.length!==1||!binding||binding.getSourceFile()!==file||!binding.name||!strictIdentifier(binding.name)||binding.name.text!==e.expression.text||checker.getSymbolAtLocation(binding.name)!==bindingSymbol||paramIndex<0||recoveredAmbiguousReference(root))return null;
    if(leafParam<0&&(!ts.isFunctionDeclaration(binding)||binding.parent!==file||!binding.body||!ts.isBlock(binding.body)||binding.body.parent!==binding||binding.asteriskToken||binding.modifiers?.some(t=>t.kind!==K.ExportKeyword)||bindingSymbol.valueDeclaration!==binding||!checker.getSignatureFromDeclaration(binding)||binding.typeParameters&&!simpleTypeParameters(binding)||structurallyDiagnosedHeader(binding)||duplicateDiagnostics.some(d=>inDeclarationHeader(d,binding))))return null;
    return {n,condition,owner,declarations,block,statement,set,root,chain,terminal:e,terminalModel:model,formal,paramIndex,binding,leafParam};
  }
  // LIRA-228: exact known library call/member context, not arbitrary
  // callback syntax or a change to the shared lambda emitter.
  function strictOverloadArrowArgumentSite(n,value){
    if(!overloadArrowArgumentMode||!overloadConditionMode||n.elseStatement||value.else!==null||value.then.length!==1||containsOpaque(value)||!strictIdentifier(n.expression))return null;
    const owner=n.parent?.parent,ownerBlock=n.parent,declarations=owner&&ts.isFunctionDeclaration(owner)&&owner.body===ownerBlock&&ts.isBlock(ownerBlock)&&ownerBlock.statements.includes(n)&&overloadGroup(owner);
    if(!declarations)return null;
    // The independent argument mode requires the earlier actual grouped
    // overload scope; do not manufacture its marker for a lone plain guard.
    const earlier=ownerBlock.statements.slice(0,ownerBlock.statements.indexOf(n)).filter(x=>ts.isIfStatement(x)&&overloadConditionSite(x.expression,x));
    if(!earlier.length)return null;
    const formalOf=id=>{
      if(!strictIdentifier(id)||recoveredAmbiguousReference(id))return null;
      const sym=checker.getSymbolAtLocation(id),d=sym?.declarations?.[0];
      return sym?.declarations?.length===1&&owner.parameters.includes(d)&&d.parent===owner&&strictIdentifier(d.name)&&checker.getSymbolAtLocation(d.name)===sym?d:null;
    };
    const guard=formalOf(n.expression);
    if(!guard||checker.typeToString(checker.getTypeAtLocation(n.expression))!=="boolean"||value.condition?.kind!=="ref"||value.condition.name!==n.expression.text||origins.get(value.condition)!==n.expression)return null;
    const then=n.thenStatement,bare=!ts.isBlock(then),block=bare?null:then,stmt=value.then[0];
    if(stmt.op!=="ts.expression"||then.parent!==n||bare&&(!overloadBareCallMode||!unbracedThenMode)||!bare&&block.statements.length!==1)return null;
    const statement=bare?then:block.statements[0],root=statement.expression,invoke=stmt.value,head=n.getChildren(file);
    if(!ts.isExpressionStatement(statement)||origins.get(stmt)!==statement||!root||root.parent!==statement||head.length!==5||head[0].kind!==K.IfKeyword||head[1].kind!==K.OpenParenToken||head[2]!==n.expression||head[3].kind!==K.CloseParenToken||head[4]!==then)return null;
    const last=statement.getLastToken(file);
    let next,provedHead;
    if(bare){
      // LIRA-230: actual direct no-else sole expression statement only.
      // No braced owner is synthesized; ASI requires the real next sibling
      // ReturnKeyword, not an arbitrary token or a writer-added boundary.
      if(statement.parent!==n||statement.end!==n.end||head[0].getText(file)!=="if"||head[1].getText(file)!=="("||head[3].getText(file)!==")"||!/^\s*$/u.test(source.slice(head[1].end,n.expression.getStart(file)))||!/^\s*$/u.test(source.slice(n.expression.end,head[3].getStart(file))))return null;
      if(!/^\s*$/u.test(source.slice(head[3].end,statement.getStart(file)))){
        actualExpressionComments??=compilerComments(file);
        provedHead=overloadBareCallHeadMode&&overloadBareCallHeadGap(file,n,actualExpressionComments);
        if(!provedHead?.comments?.length)return null;
      }
      if(last?.kind!==K.SemicolonToken||last.getText(file)!==";"||last.end!==statement.end){
        next=ownerBlock.statements[ownerBlock.statements.indexOf(n)+1];
        const keyword=next?.getFirstToken(file);
        if(last?.kind!==K.CloseParenToken||last.getText(file)!==")"||last.end!==root.end||root.end!==statement.end||!next||!ts.isReturnStatement(next)||next.parent!==ownerBlock||keyword?.kind!==K.ReturnKeyword||keyword.getText(file)!=="return"||keyword.getStart(file)!==next.getStart(file))return null;
        const gap=source.slice(n.end,keyword.getStart(file));
        if(!/^\s*$/u.test(gap)||!/[\r\n\u2028\u2029]/u.test(gap))return null;
      }
    }else{
      const b=block.getChildren(file),open=b[0],list=b[1],close=b[2];
      if(b.length!==3||open.kind!==K.OpenBraceToken||close.kind!==K.CloseBraceToken||open.end!==block.statements.pos||block.statements.end!==statement.end||close.end!==block.end||list.kind!==K.SyntaxList||list.pos!==block.statements.pos||list.end!==block.statements.end||list.getChildren(file).length!==1||list.getChildren(file)[0]!==statement||statement.parent!==block)return null;
      if(last?.kind!==K.SemicolonToken||last.end!==statement.end)if(root.end!==statement.end||!/^\s*$/u.test(source.slice(statement.end,close.getStart(file)))||!/[\r\n\u2028\u2029]/u.test(source.slice(statement.end,close.getStart(file))))return null;
    }
    const directCall=(call,count)=>{
      if(!ts.isCallExpression(call)||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==count||call.arguments.hasTrailingComma||call.arguments.some(a=>a.parent!==call))return false;
      const t=call.getChildren(file),args=t[2]?.getChildren(file);
      return t.length===4&&t[0]===call.expression&&t[1].kind===K.OpenParenToken&&t[2].kind===K.SyntaxList&&t[3].kind===K.CloseParenToken&&t[1].end===call.arguments.pos&&t[2].pos===call.arguments.pos&&t[2].end===call.arguments.end&&args.length===2*count-1&&args.every((a,i)=>i%2?a.kind===K.CommaToken:a===call.arguments[i/2]);
    };
    const member=(node,name)=>{
      if(!ts.isPropertyAccessExpression(node)||node.questionDotToken||ts.isOptionalChain(node)||!strictIdentifier(node.name)||node.name.text!==name||node.expression.parent!==node||node.name.parent!==node)return false;
      const t=node.getChildren(file);return t.length===3&&t[0]===node.expression&&t[1].kind===K.DotToken&&t[2]===node.name;
    };
    const library=(node,name,files)=>{
      const symbol=checker.getSymbolAtLocation(node),ds=symbol?.declarations;
      return !!ds?.length&&symbol.name===name&&ds.every(d=>d.getSourceFile()!==file&&d.getSourceFile().isDeclarationFile&&files.includes(d.getSourceFile().fileName)&&d.name?.text===name);
    };
    const selected=(call,name,fileName)=>{
      const sig=checker.getResolvedSignature(call),d=sig?.declaration;
      return d&&d.getSourceFile().fileName===fileName&&d.getSourceFile().isDeclarationFile&&d.name?.text===name&&checker.getSymbolAtLocation(call.expression.name)?.declarations?.includes(d)?sig:null;
    };
    if(!directCall(root,1)||!member(root.expression,"forEach")||!library(root.expression.name,"forEach",["lib.es5.d.ts"])||invoke?.kind!=="invoke"||invoke.name!=="forEach"||origins.get(invoke)!==root||invoke.args.length!==1)return null;
    const receiver=root.expression.expression,receiverModel=invoke.receiver;
    if(!directCall(receiver,1)||!member(receiver.expression,"entries")||!strictIdentifier(receiver.expression.expression)||receiver.expression.expression.text!=="Object"||!library(receiver.expression.expression,"Object",["lib.es5.d.ts"])||!library(receiver.expression.name,"entries",["lib.es2017.object.d.ts"])||receiverModel?.kind!=="call"||origins.get(receiverModel)!==receiver||receiverModel.callee?.kind!=="member"||receiverModel.callee.parts.join(".")!=="Object.entries"||origins.get(receiverModel.callee)!==receiver.expression||receiverModel.args.length!==1)return null;
    const formal=formalOf(receiver.arguments[0]),arg=receiverModel.args[0];
    if(!formal||arg?.kind!=="ref"||arg.name!==receiver.arguments[0].text||origins.get(arg)!==receiver.arguments[0])return null;
    const entries=selected(receiver,"entries","lib.es2017.object.d.ts"),foreach=selected(root,"forEach","lib.es5.d.ts");
    if(!entries||!foreach||checker.typeToString(checker.getReturnTypeOfSignature(entries))!=="[string, unknown][]")return null;
    const arrow=root.arguments[0],lambda=invoke.args[0];
    if(!ts.isArrowFunction(arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.type||arrow.parameters.length!==1||arrow.parameters.hasTrailingComma||ts.isBlock(arrow.body)||arrow.body.parent!==arrow||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||origins.get(lambda)!==arrow||lambda.params.length!==1||lambda.body||lambda.typeParams)return null;
    const param=arrow.parameters[0],pat=param.name,mp=lambda.params[0],pt=arrow.getChildren(file);
    if(param.parent!==arrow||param.type||param.modifiers?.length||param.dotDotDotToken||param.questionToken||param.initializer||!ts.isArrayBindingPattern(pat)||pat.parent!==param||pat.elements.length!==2||pat.elements.hasTrailingComma||mp?.kind!=="ts.binding_parameter"||mp.type!==null||origins.get(mp)!==param||mp.pattern?.kind!=="ts.array_pattern"||origins.get(mp.pattern)!==pat||mp.pattern.elements.length!==2||pt.length!==5||pt[0].kind!==K.OpenParenToken||pt[1].kind!==K.SyntaxList||pt[1].getChildren(file).length!==1||pt[1].getChildren(file)[0]!==param||pt[2].kind!==K.CloseParenToken||pt[3]!==arrow.equalsGreaterThanToken||pt[4]!==arrow.body)return null;
    const bt=pat.getChildren(file),elements=bt[1]?.getChildren(file);
    if(bt.length!==3||bt[0].kind!==K.OpenBracketToken||bt[1].kind!==K.SyntaxList||bt[2].kind!==K.CloseBracketToken||elements.length!==3||elements[0]!==pat.elements[0]||elements[1].kind!==K.CommaToken||elements[2]!==pat.elements[1])return null;
    const symbols=[],names=new Set();
    for(const [i,e]of pat.elements.entries()){
      const m=mp.pattern.elements[i];
      if(!ts.isBindingElement(e)||e.parent!==pat||e.propertyName||e.dotDotDotToken||e.initializer||!strictIdentifier(e.name)||names.has(e.name.text)||m.kind!=="ts.binding_element"||m.target?.kind!=="ts.binding_name"||m.target.name!==e.name.text||origins.get(m)!==e||origins.get(m.target)!==e.name)return null;
      const sym=checker.getSymbolAtLocation(e.name);
      if(sym?.declarations?.length!==1||sym.declarations[0]!==e||recoveredAmbiguousReference(e.name))return null;
      names.add(e.name.text);symbols.push(sym);
    }
    const contextual=checker.getContextualType(arrow),signatures=contextual&&checker.getSignaturesOfType(contextual,ts.SignatureKind.Call);
    if(signatures?.length!==1||checker.typeToString(contextual)!=="(value: [string, unknown], index: number, array: [string, unknown][]) => void"||checker.typeToString(checker.getTypeAtLocation(param))!=="[string, unknown]")return null;
    const body=arrow.body,bodyModel=lambda.expression,ownerSymbol=checker.getSymbolAtLocation(owner.name);
    if(!directCall(body,2)||!strictIdentifier(body.expression)||checker.getSymbolAtLocation(body.expression)!==ownerSymbol||!declarations.slice(0,-1).includes(checker.getResolvedSignature(body)?.declaration)||bodyModel?.kind!=="call"||origins.get(bodyModel)!==body||bodyModel.callee?.kind!=="ref"||bodyModel.callee.name!==owner.name.text||origins.get(bodyModel.callee)!==body.expression||bodyModel.args.length!==2||!strictIdentifier(body.arguments[0])||checker.getSymbolAtLocation(body.arguments[0])!==symbols[1]||bodyModel.args[0]?.kind!=="ref"||bodyModel.args[0].name!==pat.elements[1].name.text||origins.get(bodyModel.args[0])!==body.arguments[0]||![K.TrueKeyword,K.FalseKeyword].includes(body.arguments[1].kind)||bodyModel.args[1]?.kind!=="literal"||bodyModel.args[1].type!=="boolean"||bodyModel.args[1].value!==(body.arguments[1].kind===K.TrueKeyword)||origins.get(bodyModel.args[1])!==body.arguments[1])return null;
    // A selected overload can be a compiler recovery signature even when
    // declaration identity is exact. Reject actual call-resolution
    // diagnostics in this call tree only, not unrelated source/body errors.
    const callRecovery=new Set([2345,2349,2554,2555,2556,2575,2635,2684,2769]);
    if(diagnostics.some(d=>callRecovery.has(d.code)&&d.start<root.end&&root.getStart(file)<d.end))return null;
    actualExpressionComments??=compilerComments(file);
    const inside=actualExpressionComments.filter(c=>c.pos<n.end&&n.getStart(file)<c.end);
    if(inside.length){
      const headGap=bare&&provedHead;
      if(!headGap?.comments?.length||inside.length!==headGap.comments.length||!inside.every((c,i)=>c===headGap.comments[i]))return null;
    }
    if(recoveredAmbiguousReference(n))return null;
    return {n,value,owner,declarations,earlier,guard,formal,bare,block,next,statement,stmt,root,invoke,receiver,receiverModel,arrow,lambda,param,pat,mp,body,bodyModel};
  }
  // LIRA-236: deferred admission, after every actual top-level root
  // (including the forward helper) has survived ordinary modeling.
  // LIRA-237: deferred proof of three ordinary boolean guard shapes.
  // Never reinterpret a pre-existing semicolon-marked unbraced then, nor
  // general expression grouping or arbitrary ASI boundaries.
  function strictBooleanGuardSites(ownerModel){
    if(!booleanGuardMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||ownerModel.returns!=="boolean"||!Array.isArray(ownerModel.body))return [];
    const owner=origins.get(ownerModel),out=[];
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||owner.asteriskToken||owner.typeParameters||owner.type?.kind!==K.BooleanKeyword||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||owner.parameters.length!==1||owner.parameters.hasTrailingComma||!owner.body||owner.body.parent!==owner||ownerModel.body.length!==owner.body.statements.length||!ownerModel.body.every((m,i)=>origins.get(m)===owner.body.statements[i])||file.parseDiagnostics?.some(d=>d.start<owner.end&&owner.getStart(file)<d.start+d.length)||structurallyDiagnosedHeader(owner)||duplicateDiagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end))return out;
    function selected(id,d){const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    const formal=owner.parameters[0];
    if(!selected(owner.name,owner)||!strictIdentifier(formal.name)||!selected(formal.name,formal)||formal.name.text==="this"||formal.type?.kind!==K.AnyKeyword||formal.modifiers?.length||formal.initializer||formal.questionToken||formal.dotDotDotToken||ownerModel.params?.length!==1||origins.get(ownerModel.params[0])!==formal||ownerModel.params[0].name!==formal.name.text)return out;
    const real=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    function ref(m,a,d){return strictIdentifier(a)&&selected(a,d)&&m?.kind==="ref"&&m.name===a.text&&origins.get(m)===a;}
    function unary(node,model){
      if(!ts.isPrefixUnaryExpression(node)||node.operator!==K.ExclamationToken||node.operand.parent!==node||!ref(model?.expr,node.operand,formal)||origins.get(model)!==node)return null;
      const t=node.getChildren(file);return t.length===2&&real(t[0],K.ExclamationToken,"!")&&t[1]===node.operand?t[0]:null;
    }
    function library(symbol,name,expected){
      const ds=symbol?.declarations;return symbol?.name===name&&ds?.length===expected.length&&ds.every(d=>d.getSourceFile().isDeclarationFile&&d.name?.text===name)&&expected.every(([f,k,start,end])=>ds.some(d=>d.getSourceFile().fileName===f&&d.kind===k&&d.getStart()===start&&d.end===end));
    }
    function diagnosedLibraryBinder(statements){
      function bad(id){return id&&strictIdentifier(id)&&["Object","ObjectConstructor"].includes(id.text)&&diagnosedName(id);}
      return statements.some(s=>{if(ts.isVariableStatement(s))return s.declarationList.declarations.some(d=>bindingNames(d.name).some(bad));if(ts.isImportDeclaration(s)){const c=s.importClause,b=c?.namedBindings;return bad(c?.name)||!!b&&(ts.isNamespaceImport(b)?bad(b.name):b.elements.some(e=>bad(e.name)));}if(ts.isModuleDeclaration(s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&ts.isModuleBlock(s.body))return diagnosedLibraryBinder(s.body.statements);return bad(s.name);});
    }
    for(const [i,n]of owner.body.statements.entries()){
      const value=ownerModel.body[i],root=n.expression;
      if(!ts.isIfStatement(n)||n.elseStatement||n.parent!==owner.body||value.op!=="if"||value.else!==null||value.then?.length!==1||containsOpaque(value)||value.unbracedThen||origins.get(value.condition)!==root||root.parent!==n)continue;
      const bare=!ts.isBlock(n.thenStatement),statement=bare?n.thenStatement:n.thenStatement.statements[0],child=value.then[0],tokens=n.getChildren(file),ct=statement?.getChildren(file);
      if(!statement||!ts.isReturnStatement(statement)||!statement.expression||statement.expression.parent!==statement||origins.get(child)!==statement||child.op!=="return"||child.value?.kind!=="literal"||child.value.type!=="boolean"||origins.get(child.value)!==statement.expression||!real(statement.expression,child.value.value?K.TrueKeyword:K.FalseKeyword,child.value.value?"true":"false")||tokens.length!==5||!real(tokens[0],K.IfKeyword,"if")||!real(tokens[1],K.OpenParenToken,"(")||tokens[2]!==root||!real(tokens[3],K.CloseParenToken,")")||tokens[4]!==n.thenStatement||!real(ct[0],K.ReturnKeyword,"return")||ct[1]!==statement.expression||!/^[ \t]*$/u.test(source.slice(ct[0].end,statement.expression.getStart(file))))continue;
      if(bare){
        const next=owner.body.statements[i+1],keyword=next?.getFirstToken(file),gap=next&&source.slice(statement.end,next.getStart(file));
        if(statement.parent!==n||ct.length!==2||statement.end!==statement.expression.end||statement.end!==n.end||!next||next.parent!==owner.body||!(ts.isReturnStatement(next)&&real(keyword,K.ReturnKeyword,"return")||ts.isVariableStatement(next)&&real(keyword,K.ConstKeyword,"const")&&next.declarationList.declarations.length===1&&ownerModel.body[i+1]?.op==="define"&&ownerModel.body[i+1].kind==="constant"&&strictIdentifier(next.declarationList.declarations[0].name)&&ownerModel.body[i+1].name===next.declarationList.declarations[0].name.text)||!/^\s*$/u.test(gap)||!/[\r\n\u2028\u2029]/u.test(gap))continue;
      }else{
        const b=n.thenStatement,t=b.getChildren(file),l=t[1]?.getChildren(file);
        if(b.parent!==n||statement.parent!==b||b.statements.length!==1||t.length!==3||!real(t[0],K.OpenBraceToken,"{")||t[1].kind!==K.SyntaxList||l.length!==1||l[0]!==statement||!real(t[2],K.CloseBraceToken,"}")||ct.length!==2&&ct.length!==3||ct.length===3&&!real(ct[2],K.SemicolonToken,";"))continue;
      }
      actualExpressionComments??=compilerComments(file);
      if(actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end||bare&&c.pos<owner.body.statements[i+1].getStart(file)&&statement.end<=c.pos)||diagnostics.some(d=>d.start<n.end&&n.getStart(file)<d.end))continue;
      const model=value.condition;
      if(bare&&model.kind==="ts.grouped_unary"&&model.operator==="!"&&strictExpressions.has(model)&&unary(root,model)){
        out.push({value,bare,compound:false});continue;
      }
      if(ts.isBinaryExpression(root)&&root.operatorToken.getText(file)==="||"&&model.kind==="binary"&&model.op==="or"&&root.left.parent===root&&root.right.parent===root&&model.left?.kind==="unary"&&model.left.op==="not"&&unary(root.left,model.left)&&ts.isBinaryExpression(root.right)&&root.right.operatorToken.getText(file)==="!=="&&model.right?.kind==="binary"&&model.right.op==="!="&&origins.get(model.right)===root.right&&ts.isTypeOfExpression(root.right.left)&&model.right.left?.kind==="ts.typeof"&&origins.get(model.right.left)===root.right.left&&ref(model.right.left.expr,root.right.left.expression,formal)&&ts.isStringLiteral(root.right.right)&&root.right.right.text==="object"&&model.right.right?.kind==="literal"&&model.right.right.type==="string"&&model.right.right.value==="object"&&origins.get(model.right.right)===root.right.right){
        const t=root.getChildren(file),rt=root.right.getChildren(file),tt=root.right.left.getChildren(file);
        if(t.length!==3||t[0]!==root.left||t[1]!==root.operatorToken||t[2]!==root.right||rt.length!==3||rt[0]!==root.right.left||rt[1]!==root.right.operatorToken||rt[2]!==root.right.right||tt.length!==2||!real(tt[0],K.TypeOfKeyword,"typeof")||tt[1]!==root.right.left.expression)continue;
        out.push({value,bare,compound:true,root,leaves:[[model,root.operatorToken,"||"],[model.left,unary(root.left,model.left),"!"],[model.right,root.right.operatorToken,"!=="],[model.right.left,tt[0],"typeof"]]});continue;
      }
      if(!bare||!ts.isBinaryExpression(root)||root.operatorToken.getText(file)!=="==="||model.kind!=="ts.grouped_binary"||model.operator!=="==="||!strictExpressions.has(model)||!strictIdentifier(root.left)||!strictIdentifier(root.right)||root.right.text!=="Object")continue;
      const ls=checker.getSymbolAtLocation(root.left),local=ls?.valueDeclaration,list=local?.parent,decl=list?.parent,localIndex=owner.body.statements.indexOf(decl),lm=ownerModel.body[localIndex];
      if(!local||!ts.isVariableDeclaration(local)||!selected(root.left,local)||!local.initializer||!ts.isVariableDeclarationList(list)||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||!ts.isVariableStatement(decl)||decl.parent!==owner.body||localIndex<0||localIndex>=i||lm?.op!=="define"||lm.kind!=="constant"||lm.name!==local.name.text||origins.get(lm)!==decl||!lm.init||origins.get(lm.init)!==local.initializer||containsOpaque(lm)||!ref(model.left,root.left,local))continue;
      const obj=checker.getSymbolAtLocation(root.right),vd=obj?.valueDeclaration,ctor=vd?.type&&ts.isTypeReferenceNode(vd.type)&&checker.getSymbolAtLocation(vd.type.typeName);
      if(!library(obj,"Object",[["lib.es5.d.ts",K.InterfaceDeclaration,4043,5012],["lib.es5.d.ts",K.VariableDeclaration,9862,9887]])||!vd||!ts.isVariableDeclaration(vd)||vd.getStart()!==9862||vd.end!==9887||!library(ctor,"ObjectConstructor",[["lib.es5.d.ts",K.InterfaceDeclaration,5014,9780],["lib.es2015.core.d.ts",K.InterfaceDeclaration,10378,13064],["lib.es2017.object.d.ts",K.InterfaceDeclaration,853,2472],["lib.es2019.object.d.ts",K.InterfaceDeclaration,894,1472],["lib.es2022.object.d.ts",K.InterfaceDeclaration,853,1084]])||checker.resolveName("Object",owner.body,ts.SymbolFlags.Value,false)!==obj||checker.resolveName("Object",owner.body,ts.SymbolFlags.Type,false)!==obj||checker.resolveName("ObjectConstructor",owner.body,ts.SymbolFlags.Type,false)!==ctor||diagnosedLibraryBinder(file.statements)||model.right?.kind!=="ref"||model.right.name!=="Object"||origins.get(model.right)!==root.right)continue;
      const ctors=checker.getSignaturesOfType(checker.getTypeAtLocation(root.right),ts.SignatureKind.Construct);
      if(ctors.length!==1||ctors[0].declaration?.getSourceFile().fileName!=="lib.es5.d.ts"||ctors[0].declaration.kind!==K.ConstructSignature||ctors[0].declaration.getStart()!==5048||ctors[0].declaration.end!==5074)continue;
      out.push({value,bare,compound:false});
    }
    return out;
  }
  // LIRA-238: the two actual final compound boolean returns. This is
  // intentionally a finite grammar, with no generalized text projection,
  // and executes only after the actual referenced top-level models survived.
  function strictCompoundBooleanReturnSite(ir,ownerModel){
    if(!compoundBooleanReturnMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||ownerModel.returns!=="boolean")return null;
    const owner=origins.get(ownerModel),f=owner?.body,body=ownerModel.body;
    function selected(id,d){const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function ordinary(fn,m,predicate=false){
      if(!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!fn.name||!strictIdentifier(fn.name)||!selected(fn.name,fn)||fn.asteriskToken||fn.typeParameters||fn.modifiers?.some(t=>t.kind!==K.ExportKeyword)||fn.parameters.length!==1||fn.parameters.hasTrailingComma||!fn.body||fn.body.parent!==fn||m?.op!=="define"||m.kind!=="function"||origins.get(m)!==fn||!Array.isArray(m.body)||m.body.length!==fn.body.statements.length||!m.body.every((v,i)=>origins.get(v)===fn.body.statements[i])||containsOpaque(m)||structurallyDiagnosedHeader(fn)||duplicateDiagnostics.some(d=>d.start<fn.end&&fn.getStart(file)<d.end)||file.parseDiagnostics?.some(d=>d.start<fn.end&&fn.getStart(file)<d.start+d.length))return false;
      const p=fn.parameters[0];
      return strictIdentifier(p.name)&&selected(p.name,p)&&p.name.text!=="this"&&p.type?.kind===K.AnyKeyword&&!p.modifiers?.length&&!p.initializer&&!p.questionToken&&!p.dotDotDotToken&&m.params?.length===1&&origins.get(m.params[0])===p&&m.params[0].name===p.name.text&&m.params[0].type?.kind==="ts.any"&&(predicate?!!fn.type&&ts.isTypePredicateNode(fn.type)&&m.returns?.kind==="ts.predicate":fn.type?.kind===K.BooleanKeyword&&m.returns==="boolean");
    }
    if(!ordinary(owner,ownerModel)||!["isDraftable","isPlainObject"].includes(owner.name.text))return null;
    const formal=owner.parameters[0],value=body.at(-1),ret=f.statements.at(-1),group=ret?.expression,root=group?.expression,leaves=[];
    const real=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    if(!ret||!ts.isReturnStatement(ret)||ret.parent!==f||value.op!=="return"||!group||!ts.isParenthesizedExpression(group)||group.parent!==ret||!root||root.parent!==group||!ts.isBinaryExpression(root)||origins.get(value.value)!==root||value.value.kind!=="binary")return null;
    const rt=ret.getChildren(file),gt=group.getChildren(file),bt=f.getChildren(file),bl=bt[1]?.getChildren(file);
    if(rt.length!==2&&rt.length!==3||!real(rt[0],K.ReturnKeyword,"return")||rt[1]!==group||!/^[ \t]*$/u.test(source.slice(rt[0].end,group.getStart(file)))||gt.length!==3||!real(gt[0],K.OpenParenToken,"(")||gt[1]!==root||!real(gt[2],K.CloseParenToken,")")||gt[2].end!==group.end||bt.length!==3||!real(bt[0],K.OpenBraceToken,"{")||bt[1].kind!==K.SyntaxList||bl.length!==f.statements.length||!bl.every((n,i)=>n===f.statements[i])||!real(bt[2],K.CloseBraceToken,"}")||bt[2].end!==f.end||!/^\s*$/u.test(source.slice(ret.end,bt[2].getStart(file))))return null;
    if(rt.length===3?!real(rt[2],K.SemicolonToken,";")||rt[2].end!==ret.end:ret.end!==group.end||!/[\r\n\u2028\u2029]/u.test(source.slice(ret.end,bt[2].getStart(file))))return null;
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<f.end&&f.getStart(file)<c.end)||diagnostics.some(d=>d.start<ret.end&&ret.getStart(file)<d.end))return null;
    function ref(m,n,d){return strictIdentifier(n)&&selected(n,d)&&m?.kind==="ref"&&m.name===n.text&&origins.get(m)===n;}
    function direct(n,m,k,spelling,op){
      if(!ts.isBinaryExpression(n)||!real(n.operatorToken,k,spelling)||n.left.parent!==n||n.right.parent!==n||origins.get(m)!==n||!(m.kind==="binary"&&m.op===op||m.kind==="ts.binary_operator"&&m.operator===spelling))return false;
      const t=n.getChildren(file);if(t.length!==3||t[0]!==n.left||t[1]!==n.operatorToken||t[2]!==n.right)return false;leaves.push([m,n.operatorToken,spelling]);return true;
    }
    function not(n,m){
      if(!ts.isPrefixUnaryExpression(n)||n.operator!==K.ExclamationToken||n.operand.parent!==n||m?.kind!=="unary"||m.op!=="not"||origins.get(m)!==n)return false;
      const t=n.getChildren(file);if(t.length!==2||!real(t[0],K.ExclamationToken,"!")||t[1]!==n.operand)return false;leaves.push([m,t[0],"!"]);return true;
    }
    function call(n,m,count){
      if(!ts.isCallExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||n.typeArguments||n.arguments.length!==count||n.arguments.hasTrailingComma||n.arguments.some(a=>a.parent!==n)||m?.kind!=="call"||origins.get(m)!==n||m.args.length!==count)return false;
      const t=n.getChildren(file),a=t[2]?.getChildren(file);return t.length===4&&t[0]===n.expression&&real(t[1],K.OpenParenToken,"(")&&t[2].kind===K.SyntaxList&&a.length===Math.max(0,2*count-1)&&a.every((x,i)=>i%2?real(x,K.CommaToken,","):x===n.arguments[i/2])&&real(t[3],K.CloseParenToken,")");
    }
    function member(n,name){if(!ts.isPropertyAccessExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||!strictIdentifier(n.name)||n.name.text!==name||n.expression.parent!==n||n.name.parent!==n)return false;const t=n.getChildren(file);return t.length===3&&t[0]===n.expression&&real(t[1],K.DotToken,".")&&t[2]===n.name;}
    function memberPath(n,m,names){
      if(m?.kind!=="member"||m.parts.join(".")!==names.join(".")||origins.get(m)!==n)return null;
      for(let i=names.length-1;i>0;i--){if(!member(n,names[i]))return null;n=n.expression;}
      return strictIdentifier(n)&&n.text===names[0]?n:null;
    }
    const lib5="lib.es5.d.ts",core="lib.es2015.core.d.ts",iter="lib.es2015.iterable.d.ts",well="lib.es2015.symbol.wellknown.d.ts",I=K.InterfaceDeclaration,V=K.VariableDeclaration;
    function library(sym,name,expected){
      const ds=sym?.declarations;return sym?.name===name&&ds?.length===expected.length&&ds.every(d=>d.getSourceFile().isDeclarationFile&&d.name?.text===name)&&expected.every(([f,k,start,end])=>ds.some(d=>d.getSourceFile().fileName===f&&d.kind===k&&d.getStart()===start&&d.end===end));
    }
    function libMember(n,name,start,end,kind=K.MethodSignature){return library(checker.getSymbolAtLocation(n),name,[[lib5,kind,start,end]]);}
    function chosen(n,start,end){const d=checker.getResolvedSignature(n)?.declaration;return d?.getSourceFile().fileName===lib5&&d.kind===K.MethodSignature&&d.getStart()===start&&d.end===end;}
    const libSpecs={
      Array:[[[lib5,I,57628,70549],[lib5,V,70873,70896],[core,I,853,3518],[iter,I,2710,3130],[well,I,3117,3361],["lib.es2016.array.include.d.ts",I,853,1208],["lib.es2019.array.d.ts",I,2152,3162],["lib.es2022.array.d.ts",I,853,1105]],[[lib5,I,70551,70859],[core,I,3520,4271],[iter,I,3132,3728],[well,I,10684,10763]],[[70584,70618],[70623,70657],[70662,70690]],[70873,70896]],
      Object:[[[lib5,I,4043,5012],[lib5,V,9862,9887]],[[lib5,I,5014,9780],[core,I,10378,13064],["lib.es2017.object.d.ts",I,853,2472],["lib.es2019.object.d.ts",I,894,1472],["lib.es2022.object.d.ts",I,853,1084]],[[5048,5074]],[9862,9887]],
      Function:[[[lib5,I,9925,11315],[lib5,V,11580,11609],[core,I,4351,4510],[well,I,4781,5141]],[[lib5,I,11317,11566]],[[11461,11495]],[11580,11609]]
    };
    function diagnosedLibraryBinder(statements,name){
      function bad(id){return id&&strictIdentifier(id)&&[name,name+"Constructor"].includes(id.text)&&diagnosedName(id);}
      return statements.some(s=>{if(ts.isVariableStatement(s))return s.declarationList.declarations.some(d=>bindingNames(d.name).some(bad));if(ts.isImportDeclaration(s)){const c=s.importClause,b=c?.namedBindings;return bad(c?.name)||!!b&&(ts.isNamespaceImport(b)?bad(b.name):b.elements.some(e=>bad(e.name)));}if(ts.isModuleDeclaration(s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&ts.isModuleBlock(s.body))return diagnosedLibraryBinder(s.body.statements,name);return bad(s.name);});
    }
    function libGlobal(n,name,scope=f){
      if(!n||!strictIdentifier(n)||n.text!==name)return false;
      const [ds,cs,sigs,range]=libSpecs[name],sym=checker.getSymbolAtLocation(n),vd=sym?.valueDeclaration,ctor=vd?.type&&ts.isTypeReferenceNode(vd.type)&&checker.getSymbolAtLocation(vd.type.typeName);
      if(!library(sym,name,ds)||!vd||!ts.isVariableDeclaration(vd)||vd.getSourceFile().fileName!==lib5||vd.getStart()!==range[0]||vd.end!==range[1]||!library(ctor,name+"Constructor",cs)||checker.resolveName(name,scope,ts.SymbolFlags.Value,false)!==sym||checker.resolveName(name,scope,ts.SymbolFlags.Type,false)!==sym||checker.resolveName(name+"Constructor",scope,ts.SymbolFlags.Type,false)!==ctor||diagnosedLibraryBinder(file.statements,name))return false;
      const actual=checker.getSignaturesOfType(checker.getTypeAtLocation(n),ts.SignatureKind.Construct);
      return actual.length===sigs.length&&sigs.every(([start,end])=>actual.some(x=>x.declaration?.getSourceFile().fileName===lib5&&x.declaration.kind===K.ConstructSignature&&x.declaration.getStart()===start&&x.declaration.end===end));
    }
    function guard(i,truth,cond){
      const n=f.statements[i],m=body[i];if(!ts.isIfStatement(n)||n.elseStatement||m.op!=="if"||m.else!==null||m.then.length!==1||origins.get(m.condition)!==n.expression||!cond(n.expression,m.condition))return false;
      const b=ts.isBlock(n.thenStatement),r=b?n.thenStatement.statements[0]:n.thenStatement,c=m.then[0];return !!r&&ts.isReturnStatement(r)&&(!b||n.thenStatement.statements.length===1)&&origins.get(c)===r&&c.op==="return"&&c.value?.kind==="literal"&&c.value.type==="boolean"&&c.value.value===truth&&origins.get(c.value)===r.expression&&real(r.expression,truth?K.TrueKeyword:K.FalseKeyword,truth?"true":"false")&&(b||m.bareBooleanGuardThen===true||m.unbracedThen===true);
    }
    function modeledConst(d,scope,idx){
      const list=d?.parent,decl=list?.parent,m=scope===file?ir.body.find(x=>origins.get(x)===decl):body[scope.statements.indexOf(decl)];
      return !!d&&ts.isVariableDeclaration(d)&&strictIdentifier(d.name)&&selected(d.name,d)&&d.initializer&&ts.isVariableDeclarationList(list)&&!!(list.flags&ts.NodeFlags.Const)&&list.declarations.length===1&&ts.isVariableStatement(decl)&&decl.parent===scope&&m?.op==="define"&&m.kind==="constant"&&m.name===d.name.text&&origins.get(m)===decl&&origins.get(m.init)===d.initializer&&!containsOpaque(m)&&!diagnostics.some(x=>x.start<decl.end&&decl.getStart(file)<x.end)&&(idx===undefined||scope.statements.indexOf(decl)===idx)?m:null;
    }
    if(owner.name.text==="isDraftable"){
      if(body.length!==2||!guard(0,false,(n,m)=>ts.isPrefixUnaryExpression(n)&&n.operator===K.ExclamationToken&&m.kind==="ts.grouped_unary"&&m.operator==="!"&&ref(m.expr,n.operand,formal)))return null;
      let n=root,m=value.value;const terms=[];
      for(let i=0;i<5;i++){if(!direct(n,m,K.BarBarToken,"||","or"))return null;terms.unshift([n.right,m.right]);n=n.left;m=m.left;}terms.unshift([n,m]);
      function helper(n,m,name,predicate=false){
        if(!call(n,m,1)||!strictIdentifier(n.expression)||n.expression.text!==name||m.callee?.kind!=="ref"||m.callee.name!==name||origins.get(m.callee)!==n.expression||!ref(m.args[0],n.arguments[0],formal))return false;
        const d=checker.getSymbolAtLocation(n.expression)?.valueDeclaration,hm=ir.body.find(x=>origins.get(x)===d),sig=checker.getResolvedSignature(n);
        if(!ordinary(d,hm,predicate)||d.getStart(file)<owner.end||!selected(n.expression,d)||sig?.declaration!==d||!(checker.getReturnTypeOfSignature(sig).flags&ts.TypeFlags.Boolean))return false;
        if(!predicate)return true;
        const pd=checker.getTypePredicateOfSignature(sig),r=hm.body[0]?.value;
        return hm.body.length===1&&pd?.kind===ts.TypePredicateKind.Identifier&&pd.parameterIndex===0&&r?.barePredicateInstanceof===true&&r.right?.name===(name==="isMap"?"Map":"Set");
      }
      if(!helper(...terms[0],"isPlainObject")||!helper(...terms[4],"isMap",true)||!helper(...terms[5],"isSet",true))return null;
      const [a,am]=terms[1],ar=call(a,am,1)&&memberPath(a.expression,am.callee,["Array","isArray"]);
      if(!ar||!libGlobal(ar,"Array")||!libMember(a.expression.name,"isArray",70794,70826)||!chosen(a,70794,70826)||!ref(am.args[0],a.arguments[0],formal))return null;
      let binding;
      function imported(n,m){
        if(!strictIdentifier(n)||n.text!=="DRAFTABLE")return false;
        const d=checker.getSymbolAtLocation(n)?.declarations?.[0],clause=d?.parent?.parent,im=clause?.parent,from=im?.moduleSpecifier,prior=ir.body.find(x=>origins.get(x)===im);
        if(!d||!ts.isImportSpecifier(d)||d.isTypeOnly||!ts.isImportClause(clause)||clause.isTypeOnly||!ts.isImportDeclaration(im)||im.parent!==file||im.end>owner.getStart(file)||!from||!ts.isStringLiteral(from)||im.attributes||im.assertClause||prior?.op!=="import"||prior.style!=="named"||!prior.items?.some(x=>origins.get(x)===d&&x.name===(d.propertyName??d.name).text&&x.alias===(d.propertyName?d.name.text:null))||diagnostics.some(x=>x.start<im.end&&im.getStart(file)<x.end&&!([2307,2792].includes(x.code)&&x.start===from.getStart(file)&&x.end===from.end))||!ref(m,n,d)||binding&&binding!==d)return false;
        binding=d;return true;
      }
      for(const [j,[x,xm]]of terms.slice(2,4).entries()){
        if(!not(x,xm)||!not(x.operand,xm.expr))return null;
        const e=x.operand.operand,em=xm.expr.expr,t=e.getChildren(file);
        if(!ts.isElementAccessExpression(e)||origins.get(em)!==e||e.argumentExpression.parent!==e||e.expression.parent!==e)return null;
        if(!j){if(ts.isOptionalChain(e)||e.questionDotToken||em.kind!=="index"||t.length!==4||t[0]!==e.expression||!real(t[1],K.OpenBracketToken,"[")||t[2]!==e.argumentExpression||!real(t[3],K.CloseBracketToken,"]")||!ref(em.target,e.expression,formal)||!imported(e.argumentExpression,em.index))return null;}
        else{const [prop,index]=em.segments??[],p=e.expression;if(em.kind!=="ts.chain"||em.segments.length!==2||!real(e.questionDotToken,K.QuestionDotToken,"?.")||!member(p,"constructor")||t.length!==5||t[0]!==p||t[1]!==e.questionDotToken||!real(t[2],K.OpenBracketToken,"[")||t[3]!==e.argumentExpression||!real(t[4],K.CloseBracketToken,"]")||origins.get(prop)!==p||prop.name!=="constructor"||prop.segment!=="property"||prop.optional!==false||origins.get(index)!==e||index.segment!=="element"||index.optional!==true||checker.getSymbolAtLocation(p.name)||checker.getTypeAtLocation(p).flags!==ts.TypeFlags.Any||!ref(em.base,p.expression,formal)||!imported(e.argumentExpression,index.index))return null;}
      }
    }else{
      if(body.length!==6)return null;
      if(!guard(0,false,(n,m)=>m.bareBooleanGuardCondition===true&&ts.isBinaryExpression(n)&&n.operatorToken.kind===K.BarBarToken))return null;
      const v=value.value,a=root.left,b=root.right;
      if(!direct(root,v,K.AmpersandAmpersandToken,"&&","and")||!direct(a,v.left,K.EqualsEqualsToken,"==","==")||!direct(b,v.right,K.EqualsEqualsEqualsToken,"===","==")||!ts.isTypeOfExpression(a.left)||v.left.left?.kind!=="ts.typeof"||origins.get(v.left.left)!==a.left||!ts.isStringLiteral(a.right)||a.right.text!=="function"||v.left.right?.kind!=="literal"||v.left.right.value!=="function"||origins.get(v.left.right)!==a.right)return null;
      const tt=a.left.getChildren(file);if(tt.length!==2||!real(tt[0],K.TypeOfKeyword,"typeof")||tt[1]!==a.left.expression)return null;leaves.push([v.left.left,tt[0],"typeof"]);
      const d=checker.getSymbolAtLocation(a.left.expression)?.valueDeclaration,cm=modeledConst(d,f,3);
      if(!cm||!ref(v.left.left.expr,a.left.expression,d)||!guard(4,true,(n,m)=>ts.isBinaryExpression(n)&&n.operatorToken.kind===K.EqualsEqualsEqualsToken&&m.kind==="ts.grouped_binary"&&m.operator==="==="&&ref(m.left,n.left,d)&&m.right?.kind==="ref"&&origins.get(m.right)===n.right&&libGlobal(n.right,"Object")))return null;
      const pp=f.statements[1]?.declarationList?.declarations?.[0],pm=modeledConst(pp,f,1);
      if(!pm||!guard(2,true,(n,m)=>ts.isBinaryExpression(n)&&n.operatorToken.kind===K.EqualsEqualsEqualsToken&&m.kind==="ts.grouped_binary"&&m.operator==="==="&&ref(m.left,n.left,pp)&&n.right.kind===K.NullKeyword&&m.right?.kind==="literal"&&m.right.value===null&&origins.get(m.right)===n.right))return null;
      const c=b.left,mc=v.right.left,fr=call(c,mc,1)&&memberPath(c.expression,mc.callee,["Function","toString","call"]);
      if(!fr||!libGlobal(fr,"Function")||!libMember(c.expression.expression.name,"toString",11170,11189)||!libMember(c.expression.name,"call",12985,13074)||!chosen(c,12985,13074)||!ref(mc.args[0],c.arguments[0],d))return null;
      const cd=checker.getSymbolAtLocation(b.right)?.valueDeclaration,prior=modeledConst(cd,file);
      if(!prior||cd.end>owner.getStart(file)||!ref(v.right.right,b.right,cd))return null;
      const ci=cd.initializer,mi=prior.init,obj=call(ci,mi,0)&&memberPath(ci.expression,mi.callee,["Object","prototype","constructor","toString"]);
      if(!obj||!libGlobal(obj,"Object",file)||!libMember(ci.expression.name,"toString",11170,11189)||!libMember(ci.expression.expression.name,"constructor",4172,4194,K.PropertySignature)||!libMember(ci.expression.expression.expression.name,"prototype",5180,5207,K.PropertySignature)||!chosen(ci,11170,11189))return null;
    }
    return {value,group,open:gt[0],close:gt[2],leaves};
  }
  // LIRA-195: prove direct ordinary while comparisons after their actual
  // owner and all sibling models survived. Never admit nested/other loop
  // contexts, nor let an earlier grouped-expression profile enable this.
  // LIRA-265: first direct scalar numeric formal self-assignment only.
  // Existing assignment/value children survive; the authored bare bitwise
  // RHS gets its own private exact candidate and genuine operator origin.
  function strictBareBitwiseSelfAssignmentSite(model){
    if(!bareBitwiseSelfAssignmentMode||model?.op!=="define"||model.kind!=="function")return null;
    const owner=origins.get(model),body=owner?.body,st=body?.statements?.[0],m=model.body?.[0],assignment=st?.expression,v=m?.value,rhs=assignment?.right;
    const real=(n,k,spell)=>n?.kind===k&&n.getText(file)===spell,mapped=(n,x)=>!!n&&!!x&&origins.get(x)===n;
    const selected=(n,d,flags)=>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(n)&&checker.resolveName(n.text,n,flags,false)===checker.getSymbolAtLocation(n);
    const number=n=>!!n&&checker.getTypeAtLocation(n).flags===ts.TypeFlags.Number;
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||!owner.name||owner.name.parent!==owner||!selected(owner.name,owner,ts.SymbolFlags.Value)||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||!owner.getChildren(file).some(t=>real(t,K.FunctionKeyword,"function"))||!body||body.parent!==owner||!exactElseChildBlock(body,model.body)||containsOpaque(model)||structurallyDiagnosedHeader(owner)||file.parseDiagnostics?.length||diagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end)||owner.parameters.length!==model.params?.length||!owner.parameters.every((p,i)=>mapped(p,model.params[i]))||file.statements.some(x=>x!==owner&&ts.isFunctionDeclaration(x)&&x.name?.text===owner.name.text))return null;
    if(owner.typeParameters?.length){const tp=owner.typeParameters[0];if(owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!selected(tp.name,tp,ts.SymbolFlags.Type)||checker.getTypeAtLocation(tp.name).flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==tp.name.text||model.typeBounds)return null;}
    else if(model.typeParams?.length||model.typeBounds)return null;
    if(!st||!ts.isExpressionStatement(st)||st.parent!==body||!mapped(st,m)||m.op!=="assign"||!assignment||!ts.isBinaryExpression(assignment)||assignment.parent!==st||!real(assignment.operatorToken,K.EqualsToken,"=")||!strictIdentifier(assignment.left)||assignment.left.parent!==assignment||!rhs||!ts.isBinaryExpression(rhs)||rhs.parent!==assignment||!real(rhs.operatorToken,K.BarToken,"|")||!strictIdentifier(rhs.left)||rhs.left.parent!==rhs||rhs.right.parent!==rhs||!real(rhs.right,K.NumericLiteral,"0")||!number(assignment.left)||!number(rhs.left)||!number(rhs)||!number(assignment)||checker.getTypeAtLocation(rhs.right).flags!==ts.TypeFlags.NumberLiteral||m.name!==assignment.left.text||!mapped(rhs,v)||v.kind!=="ts.binary_operator"||v.operator!=="|"||v.text!==rhs.getText(file)||!mapped(rhs.left,v.left)||v.left.kind!=="ref"||v.left.name!==m.name||!mapped(rhs.right,v.right)||v.right.kind!=="literal"||v.right.type!=="number"||v.right.value!==0)return null;
    const formal=checker.getSymbolAtLocation(assignment.left)?.valueDeclaration,i=owner.parameters.indexOf(formal),fm=model.params[i];
    if(i<0||formal.parent!==owner||!selected(assignment.left,formal,ts.SymbolFlags.Value)||!selected(rhs.left,formal,ts.SymbolFlags.Value)||!selected(formal.name,formal,ts.SymbolFlags.Value)||formal.dotDotDotToken||formal.questionToken||formal.initializer||formal.modifiers?.length||!real(formal.type,K.NumberKeyword,"number")||!mapped(formal,fm)||fm.name!==m.name||fm.type!=="number")return null;
    actualExpressionComments??=compilerComments(file);if(actualExpressionComments.some(c=>c.pos<st.end&&st.getStart(file)<c.end))return null;
    const sc=st.getChildren(file),ac=assignment.getChildren(file),rc=rhs.getChildren(file),pc=formal.getChildren(file);
    if(sc.length!==2||sc[0]!==assignment||!real(sc[1],K.SemicolonToken,";")||sc[1].end!==st.end||ac.length!==3||ac[0]!==assignment.left||ac[1]!==assignment.operatorToken||ac[2]!==rhs||rc.length!==3||rc[0]!==rhs.left||rc[1]!==rhs.operatorToken||rc[2]!==rhs.right||pc.length!==3||pc[0]!==formal.name||!real(pc[1],K.ColonToken,":")||pc[2]!==formal.type)return null;
    return {value:v,node:rhs};
  }
  function strictWhileConditionSites(ownerModel){
    const out=[];
    if(!whileConditionMode&&!inclusiveWhileMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||!Array.isArray(ownerModel.body))return out;
    const owner=origins.get(ownerModel),body=owner?.body;
    const real=(n,k,spelling)=>n?.kind===k&&n.getText(file)===spelling;
    function selected(id,d){const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function numeric(n){return !!n&&checker.getTypeAtLocation(n).flags===ts.TypeFlags.Number;}
    function ref(m,n,d){return !!n&&strictIdentifier(n)&&selected(n,d)&&m?.kind==="ref"&&m.name===n.text&&origins.get(m)===n;}
    function block(n,models){
      if(!n||!ts.isBlock(n)||!Array.isArray(models)||n.statements.length!==models.length||!models.every((m,i)=>origins.get(m)===n.statements[i]&&n.statements[i].parent===n))return false;
      const t=n.getChildren(file),l=t[1]?.getChildren(file);
      return t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[0].end===n.statements.pos&&t[1].kind===K.SyntaxList&&t[1].pos===n.statements.pos&&t[1].end===n.statements.end&&l.length===models.length&&l.every((x,i)=>x===n.statements[i])&&real(t[2],K.CloseBraceToken,"}")&&t[2].end===n.end;
    }
    const diagnosed=n=>diagnostics.some(d=>d.start<n.end&&n.getStart(file)<d.end);
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||!selected(owner.name,owner)||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||!body||body.parent!==owner||!block(body,ownerModel.body)||containsOpaque({params:ownerModel.params,returns:ownerModel.returns,typeBounds:ownerModel.typeBounds})||structurallyDiagnosedHeader(owner)||duplicateDiagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end)||file.parseDiagnostics?.some(d=>d.start<owner.end&&owner.getStart(file)<d.start+d.length)||!Array.isArray(ownerModel.params)||ownerModel.params.length!==owner.parameters.length||!ownerModel.params.every((m,i)=>origins.get(m)===owner.parameters[i]))return out;
    actualExpressionComments??=compilerComments(file);
    const commented=n=>actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end);
    function local(n,m,i){
      if(!n||!strictIdentifier(n)||!numeric(n))return null;
      const d=checker.getSymbolAtLocation(n)?.valueDeclaration,list=d?.parent,decl=list?.parent,j=body.statements.indexOf(decl),model=ownerModel.body[j];
      if(!d||!ts.isVariableDeclaration(d)||!selected(n,d)||!ref(m,n,d)||!numeric(d.name)||!d.initializer||d.exclamationToken||d.type&&d.type.kind!==K.NumberKeyword||!ts.isVariableDeclarationList(list)||!(list.flags&ts.NodeFlags.Let)||list.declarations.length!==1||!ts.isVariableStatement(decl)||decl.modifiers?.length||decl.parent!==body||j<0||j>=i||model?.op!=="define"||model.kind!=="variable"||model.name!==d.name.text||origins.get(model)!==decl||origins.get(model.init)!==d.initializer||containsOpaque(model)||diagnosed(decl)||commented(decl))return null;
      const v=d.initializer,vm=model.init;
      if(ts.isNumericLiteral(v)){
        if(vm?.kind!=="literal"||vm.type!=="number"||typeof vm.value!=="number"||!Number.isFinite(vm.value))return null;
      }else{
        if(!strictIdentifier(v)||!numeric(v))return null;
        const p=checker.getSymbolAtLocation(v)?.valueDeclaration,k=owner.parameters.indexOf(p),pm=ownerModel.params[k];
        if(!p||k<0||!ts.isParameter(p)||p.parent!==owner||!strictIdentifier(p.name)||p.name.text==="this"||p.modifiers?.length||p.dotDotDotToken||p.questionToken||!numeric(p.name)||!ref(vm,v,p)||origins.get(pm)!==p||pm.name!==p.name.text||diagnosed(p)||containsOpaque(pm))return null;
        // The modeled earlier parameter may have an exact ordinary default
        // (including the genuine array.length default), not a guessed type.
        if(p.initializer&&origins.get(pm.default)!==p.initializer)return null;
      }
      return d;
    }
    // LIRA-261: independent inclusive comparison only after one genuine
    // immediately preceding ordered mutable let group. The old separate
    // declaration proof and old < profile remain independent.
    function inclusive(n,e,c,i){
      if(!inclusiveWhileMode||!expressionMode||owner.typeParameters?.length||owner.name.parent!==owner||!owner.getChildren(file).some(t=>real(t,K.FunctionKeyword,"function"))||diagnosed(owner)||checker.resolveName(owner.name.text,owner,ts.SymbolFlags.Value,false)!==checker.getSymbolAtLocation(owner.name)||file.statements.some(x=>x!==owner&&ts.isFunctionDeclaration(x)&&x.name?.text===owner.name.text))return false;
      const st=body.statements[i-1],gm=ownerModel.body[i-1],list=st?.declarationList,ds=list?.declarations;
      if(!st||!ts.isVariableStatement(st)||st.parent!==body||st.end>n.getStart(file)||st.modifiers?.length||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Let)||ds.length!==2||ds.hasTrailingComma||gm?.op!=="ts.variable_group"||gm.mode!=="let"||gm.declarations?.length!==2||gm.text!==st.getText(file)||origins.get(gm)!==st||containsOpaque(gm)||diagnosed(st)||commented(st))return false;
      const sc=st.getChildren(file),lc=list.getChildren(file),ls=lc[1]?.getChildren(file);
      if(sc.length!==2||sc[0]!==list||!real(sc[1],K.SemicolonToken,";")||lc.length!==2||!real(lc[0],K.LetKeyword,"let")||lc[1].kind!==K.SyntaxList||ls.length!==3||ls[0]!==ds[0]||!real(ls[1],K.CommaToken,",")||ls[2]!==ds[1])return false;
      const mapped=(t,m)=>!!t&&!!m&&origins.get(m)===t;
      const unique=(t,d)=>selected(t,d)&&checker.getSymbolAtLocation(t)?.valueDeclaration===d&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(d.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const ownRef=(m,t,d)=>ref(m,t,d)&&unique(t,d);
      for(const [j,d] of ds.entries()){
        const dm=gm.declarations[j],dc=d.getChildren(file),operand=j?e.right:e.left,cm=j?c.right:c.left;
        if(d.parent!==list||!strictIdentifier(d.name)||d.type||d.exclamationToken||!d.initializer||!numeric(d.name)||!numeric(operand)||!ownRef(cm,operand,d)||dm?.op!=="define"||dm.kind!=="variable"||dm.name!==d.name.text||!mapped(d,dm)||!mapped(d.initializer,dm.init)||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==d.initializer||d.initializer.parent!==d)return false;
      }
      if(ds[0]===ds[1]||checker.getSymbolAtLocation(ds[0].name)===checker.getSymbolAtLocation(ds[1].name))return false;
      const zero=ds[0].initializer,zm=gm.declarations[0].init,high=ds[1].initializer,hm=gm.declarations[1].init;
      if(!real(zero,K.NumericLiteral,"0")||zm.kind!=="literal"||zm.type!=="number"||zm.value!==0||!ts.isBinaryExpression(high)||!real(high.operatorToken,K.MinusToken,"-")||!strictIdentifier(high.left)||!real(high.right,K.NumericLiteral,"1")||hm.kind!=="ts.grouped_binary"||hm.operator!=="-"||hm.text!==high.getText(file)||!strictExpressions.has(hm)||!mapped(high.right,hm.right)||hm.right.kind!=="literal"||hm.right.type!=="number"||hm.right.value!==1||high.left.parent!==high||high.right.parent!==high)return false;
      const hc=high.getChildren(file),formal=checker.getSymbolAtLocation(high.left)?.valueDeclaration,j=owner.parameters.indexOf(formal),pm=ownerModel.params[j];
      if(hc.length!==3||hc[0]!==high.left||hc[1]!==high.operatorToken||hc[2]!==high.right||j<0||!ts.isParameter(formal)||formal.parent!==owner||!strictIdentifier(formal.name)||formal.name.text==="this"||formal.modifiers?.length||formal.dotDotDotToken||formal.questionToken||formal.initializer||!real(formal.type,K.NumberKeyword,"number")||!numeric(formal.name)||!numeric(high.left)||!numeric(high)||!ownRef(hm.left,high.left,formal)||!mapped(formal,pm)||pm.name!==formal.name.text||pm.type!=="number")return false;
      const names=new Set([ds[0].name.text,ds[1].name.text,formal.name.text]);let shadow=false;
      function visit(t){if(ts.isVariableDeclaration(t)||ts.isParameter(t)||ts.isFunctionDeclaration(t)||ts.isClassDeclaration(t))if(t.name&&bindingNames(t.name).some(id=>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n.statement);return !shadow;
    }
    // LIRA-262: only the first direct bare midpoint const of an already
    // proved inclusive while can receive the independent checked marker.
    function midpoint(n,m,e){
      if(!bareBitwiseInitializerMode)return null;
      const st=n.statement.statements[0],sm=m.body[0],list=st?.declarationList,ds=list?.declarations,d=ds?.[0],init=d?.initializer,v=sm?.init;
      const mapped=(t,x)=>!!t&&!!x&&origins.get(x)===t;
      const unique=(t,b)=>!!t&&!!b&&strictIdentifier(t)&&selected(t,b)&&checker.getSymbolAtLocation(t)?.valueDeclaration===b&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(b.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      if(!st||!ts.isVariableStatement(st)||st.parent!==n.statement||st.modifiers?.length||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||ds.length!==1||ds.hasTrailingComma||!d||d.parent!==list||!strictIdentifier(d.name)||!unique(d.name,d)||d.type||d.exclamationToken||!numeric(d.name)||!init||init.parent!==d||!numeric(init)||!mapped(st,sm)||sm.op!=="define"||sm.kind!=="constant"||sm.name!==d.name.text||sm.type!==undefined||!mapped(init,v)||v.kind!=="ts.binary_operator"||v.operator!=="|"||v.text!==init.getText(file)||containsOpaque(sm)||diagnosed(st)||commented(st))return null;
      const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file);
      if(sc.length!==2||sc[0]!==list||!real(sc[1],K.SemicolonToken,";")||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==init)return null;
      function binary(t,k,spell){if(!t||!ts.isBinaryExpression(t)||!real(t.operatorToken,k,spell)||t.left.parent!==t||t.right.parent!==t||!numeric(t))return false;const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;}
      function group(t){if(!t||!ts.isParenthesizedExpression(t)||!numeric(t))return null;const c=t.getChildren(file);return c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===t.expression&&t.expression.parent===t&&real(c[2],K.CloseParenToken,")")&&c[2].end===t.end?t.expression:null;}
      const literal=(t,x,text,value)=>real(t,K.NumericLiteral,text)&&mapped(t,x)&&x.kind==="literal"&&x.type==="number"&&x.value===value;
      if(!binary(init,K.BarToken,"|")||!literal(init.right,v.right,"0",0))return null;
      const div=group(init.left),dm=v.left;
      if(!binary(div,K.SlashToken,"/")||!mapped(div,dm)||dm.kind!=="binary"||dm.op!=="/"||!literal(div.right,dm.right,"2",2))return null;
      const add=group(div.left),am=dm.left;
      if(!binary(add,K.PlusToken,"+")||!mapped(add,am)||am.kind!=="binary"||am.op!=="+")return null;
      const low=checker.getSymbolAtLocation(e.left)?.valueDeclaration,high=checker.getSymbolAtLocation(e.right)?.valueDeclaration;
      if(!low||!high||low===high||!unique(add.left,low)||!numeric(add.left)||!ref(am.left,add.left,low)||!unique(add.right,high)||!numeric(add.right)||!ref(am.right,add.right,high))return null;
      return {value:v,node:init};
    }
    for(const [i,n]of body.statements.entries()){
      const m=ownerModel.body[i],e=ts.isWhileStatement(n)?n.expression:null,c=m?.condition;
      if(!e||!ts.isBinaryExpression(e)||e.parent!==n||e.left.parent!==e||e.right.parent!==e||m.op!=="while"||origins.get(m)!==n||c?.kind!=="binary"||origins.get(c)!==e||!n.statement||n.statement.parent!==n||!block(n.statement,m.body)||containsOpaque(m)||diagnosed(n)||commented(n))continue;
      const isLess=whileConditionMode&&real(e.operatorToken,K.LessThanToken,"<")&&c.op==="<",isInclusive=inclusiveWhileMode&&real(e.operatorToken,K.LessThanEqualsToken,"<=")&&c.op==="<=";
      if(!isLess&&!isInclusive)continue;
      const t=n.getChildren(file),b=e.getChildren(file);
      if(t.length!==5||!real(t[0],K.WhileKeyword,"while")||!real(t[1],K.OpenParenToken,"(")||t[2]!==e||!real(t[3],K.CloseParenToken,")")||t[4]!==n.statement||b.length!==3||b[0]!==e.left||b[1]!==e.operatorToken||b[2]!==e.right)continue;
      if(isInclusive){if(inclusive(n,e,c,i))out.push({condition:c,root:e,inclusive:true,midpoint:midpoint(n,m,e)});continue;}
      const a=local(e.left,c.left,i),z=local(e.right,c.right,i);
      if(!a||!z||a===z)continue;
      out.push({condition:c,root:e});
    }
    return out;
  }
  // LIRA-239: two independent grouping facets of a direct comparator
  // callback. The isolated compiler's unresolved import is explicitly
  // distinct from a genuinely selected local function type. No inferred
  // contextual T or selected inner declaration is invented on that route.
  // LIRA-240: exact direct intrinsic object-predicate initializer only. This
  // runs after the old models and all lexical origins have survived; no
  // speculative expression modeling or mutation of recovery state.
  // LIRA-242: exact direct generic conditional return with its four
  // independent written group boundaries, after all modeled owners survive.
  // LIRA-243: direct lexical rest-arrow validator. Only an independently
  // proved surviving whole owner may project its exact four group facets.
  // LIRA-246: a single outer group facet for this narrowly proved direct
  // typed-default lexical block arrow. Inner expressions and statements are
  // unchanged structured models, rendered by the existing writer.
  // LIRA-251: the outer initializer only. This finite owner proof does not
  // select any of the inner expression or else-if grouping decisions.
  // Compiler recovery can expose the original library symbol even when a
  // source-level global declaration competes with it. Require the exact
  // intrinsic declaration set and independently exclude those binders.
  function exactLibrarySymbol(sym,name,expected){const ds=sym?.declarations;return sym?.name===name&&ds?.length===expected.length&&expected.every(([f,k,start,end])=>ds.filter(x=>x.getSourceFile().fileName===f&&x.kind===k&&x.getStart()===start&&x.end===end).length===1);}
  function competingGlobal(statements,name,global,typeOnly=false){
    const named=id=>!!id&&ts.isIdentifier(id)&&id.text===name;
    return statements.some(st=>{
      if(ts.isModuleDeclaration(st)&&(st.flags&ts.NodeFlags.GlobalAugmentation)&&st.body&&ts.isModuleBlock(st.body))return competingGlobal(st.body.statements,name,true,typeOnly);
      if(!global)return false;
      if(ts.isTypeAliasDeclaration(st)||ts.isInterfaceDeclaration(st)||ts.isClassDeclaration(st)||ts.isEnumDeclaration(st)||ts.isModuleDeclaration(st))return named(st.name);
      if(!typeOnly&&ts.isVariableStatement(st))return st.declarationList.declarations.some(d=>bindingNames(d.name).some(named));
      if(!typeOnly&&ts.isFunctionDeclaration(st))return named(st.name);
      return false;
    });
  }
  const L="lib.es5.d.ts",I=K.InterfaceDeclaration,V=K.VariableDeclaration,arrayDs=[[L,I,57628,70549],[L,V,70873,70896],["lib.es2015.core.d.ts",I,853,3518],["lib.es2015.iterable.d.ts",I,2710,3130],["lib.es2015.symbol.wellknown.d.ts",I,3117,3361],["lib.es2016.array.include.d.ts",I,853,1208],["lib.es2019.array.d.ts",I,2152,3162],["lib.es2022.array.d.ts",I,853,1105]];
  // STMT-02 packet 1: preserve a direct compiler Else→If, not an
  // authored Block containing an If. Work only on surviving modeled lists.
  function exactElseChildBlock(n,w){
    if(!n||!ts.isBlock(n)||!Array.isArray(w)||n.statements.length!==w.length)return false;
    const c=n.getChildren(file),parts=c[1]?.getChildren(file);
    return c.length===3&&c[0].kind===K.OpenBraceToken&&c[0].getText(file)==="{"&&c[1].kind===K.SyntaxList&&parts.length===w.length&&c[2].kind===K.CloseBraceToken&&c[2].getText(file)==="}"&&c[2].end===n.end&&w.every((m,i)=>origins.get(m)===n.statements[i]&&parts[i]===n.statements[i]&&n.statements[i].parent===n);
  }
  function exactElseChildSite(a,m){
      if(m?.op!=="if"||origins.get(m)!==a||origins.get(m.condition)!==a.expression||a.expression.parent!==a||a.thenStatement.parent!==a||!exactElseChildBlock(a.thenStatement,m.then)||!!a.elseStatement!==(m.else!==null))return false;
      const c=a.getChildren(file),real=(t,k,x)=>t?.kind===k&&t.getText(file)===x,blank=(x,y)=>x.end<=y.getStart(file)&&/^\s*$/u.test(source.slice(x.end,y.getStart(file)));
      return c.length===(a.elseStatement?7:5)&&real(c[0],K.IfKeyword,"if")&&real(c[1],K.OpenParenToken,"(")&&c[2]===a.expression&&real(c[3],K.CloseParenToken,")")&&c[4]===a.thenStatement&&blank(c[3],c[4])&&(!a.elseStatement||real(c[5],K.ElseKeyword,"else")&&c[6]===a.elseStatement&&c[6].parent===a&&blank(c[4],c[5])&&blank(c[5],c[6]));
  }
  function directElseChildStructure(n,w){
    if(!n||!ts.isIfStatement(n)||!n.elseStatement||!ts.isIfStatement(n.elseStatement)||w?.op!=="if"||w.directElseIf||w.unbracedThen||w.else?.length!==1||containsOpaque(w))return false;
    const inner=n.elseStatement,im=w.else[0];
    if(inner.elseStatement&&!ts.isBlock(inner.elseStatement))return false;
    actualExpressionComments??=compilerComments(file);
    return exactElseChildSite(n,w)&&exactElseChildSite(inner,im)&&n.end===inner.end&&(!inner.elseStatement?im.else===null:exactElseChildBlock(inner.elseStatement,im.else))&&!actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end);
  }
  // LIRA-267: common pure projection for a caller-proved binary shape,
  // optionally enclosed by exactly one real authored group. No owner
  // admission or mutation is performed here. Both roots must stage before
  // any origin, leaf or surviving model is replaced.
  function stageNativeBinaryGroup(root,model,binary,operator){
    const real=(n,k,x)=>n?.kind===k&&n.getText(file)===x;
    if(!binary||!ts.isBinaryExpression(binary)||origins.get(model)!==binary||binary.left.parent!==binary||binary.right.parent!==binary||model?.kind!=="binary"||!model.left||!model.right||origins.get(model.left)!==binary.left||origins.get(model.right)!==binary.right||binary.operatorToken.getText(file)!==operator)return null;
    const c=binary.getChildren(file);if(c.length!==3||c[0]!==binary.left||c[1]!==binary.operatorToken||c[2]!==binary.right)return null;
    const value={kind:"ts.grouped_binary",operator,left:model.left,right:model.right,text:binary.getText(file)},staged=[{node:binary,value,leaves:{operator:binary.operatorToken}}];
    if(root===binary)return {value,staged};
    if(!ts.isParenthesizedExpression(root)||root.expression!==binary||binary.parent!==root)return null;
    const g=root.getChildren(file);if(g.length!==3||!real(g[0],K.OpenParenToken,"(")||g[1]!==binary||!real(g[2],K.CloseParenToken,")")||g[2].end!==root.end)return null;
    const group={kind:"ts.expression_group",open:"(",expr:value,close:")",text:root.getText(file)};
    return {value:group,staged:[...staged,{node:root,value:group,leaves:{open:g[0],close:g[2]}}]};
  }
  // One finite native family: an owned returned list of exactly the two
  // intrinsic array slice/index expressions. The actual AST parent edges,
  // compiler-selected dependencies and existing model must all survive.
  function returnedListGroupingSite(model){
    if(!returnedListGroupingMode||model?.op!=="define"||model.kind!=="function")return null;
    const owner=origins.get(model),body=owner?.body,tp=owner?.typeParameters?.[0],formal=owner?.parameters?.[0],fm=model.params?.[0],rt=owner?.type,ret=body?.statements?.at(-1),rm=model.body?.at(-1),list=ret?.expression,lm=rm?.value;
    const real=(n,k,x)=>n?.kind===k&&n.getText(file)===x,mapped=(n,x)=>!!n&&!!x&&origins.get(x)===n;
    const selected=(n,d,flags)=>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(n)&&checker.resolveName(n.text,n,flags,false)===checker.getSymbolAtLocation(n);
    const typeOf=n=>checker.getTypeAtLocation(n),number=n=>!!n&&typeOf(n).flags===ts.TypeFlags.Number;
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||!owner.name||owner.name.parent!==owner||!selected(owner.name,owner,ts.SymbolFlags.Value)||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||!owner.getChildren(file).some(t=>real(t,K.FunctionKeyword,"function"))||!body||body.parent!==owner||!exactElseChildBlock(body,model.body)||body.statements.length<1||body.statements.length>2||containsOpaque(model)||structurallyDiagnosedHeader(owner)||file.parseDiagnostics?.length||diagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end)||file.statements.some(x=>x!==owner&&ts.isFunctionDeclaration(x)&&x.name?.text===owner.name.text)||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!selected(tp.name,tp,ts.SymbolFlags.Type)||!formal||owner.parameters.length!==1||owner.parameters.hasTrailingComma||formal.parent!==owner||!selected(formal.name,formal,ts.SymbolFlags.Value)||checker.getSymbolAtLocation(formal.name).valueDeclaration!==formal||formal.dotDotDotToken||formal.questionToken||formal.initializer||formal.modifiers?.length||!mapped(formal,fm)||competingGlobal(file.statements,"Array",!ts.isExternalModule(file)))return null;
    const ownerT=typeOf(tp.name),arr=typeOf(formal.name),ft=formal.type;
    const ownT=n=>!!n&&ts.isTypeReferenceNode(n)&&!n.typeArguments&&selected(n.typeName,tp,ts.SymbolFlags.Type)&&typeOf(n)===ownerT;
    function ownArray(n){if(!n||!ts.isArrayTypeNode(n)||!ownT(n.elementType)||n.elementType.parent!==n)return false;const a=n.getChildren(file);return a.length===3&&a[0]===n.elementType&&real(a[1],K.OpenBracketToken,"[")&&real(a[2],K.CloseBracketToken,"]")&&typeOf(n)===arr;}
    if(ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==tp.name.text||model.typeBounds||!ownArray(ft)||ft.parent!==formal||!checker.isArrayType(arr)||!exactLibrarySymbol(arr.target?.symbol,"Array",arrayDs)||checker.getTypeArguments(arr).length!==1||checker.getTypeArguments(arr)[0]!==ownerT||fm.name!==formal.name.text||fm.type?.kind!=="list"||fm.type.element!==tp.name.text||!rt||!ts.isTupleTypeNode(rt)||rt.parent!==owner||rt.elements.length!==2||rt.elements.hasTrailingComma||!ownArray(rt.elements[0])||!ownT(rt.elements[1])||!checker.isTupleType(typeOf(rt))||checker.getTypeArguments(typeOf(rt))[0]!==arr||checker.getTypeArguments(typeOf(rt))[1]!==ownerT||!mapped(rt,model.returns)||model.returns.kind!=="ts.tuple"||model.returns.elements?.length!==2||model.returns.elements[0].type?.kind!=="list"||model.returns.elements[0].type.element!==tp.name.text||model.returns.elements[1].type!==tp.name.text)return null;
    const pc=formal.getChildren(file),tc=rt.getChildren(file),tl=tc[1]?.getChildren(file);if(pc.length!==3||pc[0]!==formal.name||!real(pc[1],K.ColonToken,":")||pc[2]!==ft||tc.length!==3||!real(tc[0],K.OpenBracketToken,"[")||tc[1].kind!==K.SyntaxList||tl.length!==3||tl[0]!==rt.elements[0]||!real(tl[1],K.CommaToken,",")||tl[2]!==rt.elements[1]||!real(tc[2],K.CloseBracketToken,"]"))return null;
    const refId=n=>selected(n,formal,ts.SymbolFlags.Value)&&checker.getSymbolAtLocation(n).valueDeclaration===formal&&typeOf(n)===arr;
    function member(n,m,name,start,end,kind){if(!n||!ts.isPropertyAccessExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||!refId(n.expression)||!real(n.name,K.Identifier,name)||n.expression.parent!==n||n.name.parent!==n||!mapped(n,m)||m.kind!=="member"||m.parts?.length!==2||m.parts[0]!==formal.name.text||m.parts[1]!==name)return false;const c=n.getChildren(file),ds=checker.getSymbolAtLocation(n.name)?.declarations;return c.length===3&&c[0]===n.expression&&real(c[1],K.DotToken,".")&&c[2]===n.name&&ds?.length===1&&ds[0].kind===kind&&ds[0].getSourceFile().fileName===L&&ds[0].getStart()===start&&ds[0].end===end;}
    const length=(n,m)=>member(n,m,"length",57779,57794,K.PropertySignature)&&number(n);
    const lit=(n,m,spell,val)=>real(n,K.NumericLiteral,spell)&&mapped(n,m)&&m.kind==="literal"&&m.type==="number"&&m.value===val&&typeOf(n).flags===ts.TypeFlags.NumberLiteral;
    actualExpressionComments??=compilerComments(file);if(actualExpressionComments.some(c=>c.pos<owner.end&&owner.getStart(file)<c.end))return null;
    // The optional earlier guard is only the existing exact structured empty
    // array throw shape, not an admission of new control or error grammar.
    if(body.statements.length===2){const g=body.statements[0],gm=model.body[0],e=g?.expression,cm=gm?.condition,th=g?.thenStatement?.statements?.[0],tm=gm?.then?.[0],ne=th?.expression,es=ne?.expression,vd=es&&checker.getSymbolAtLocation(es)?.valueDeclaration;
      if(!ts.isIfStatement(g)||g.parent!==body||g.elseStatement||gm.op!=="if"||gm.else!==null||!exactElseChildSite(g,gm)||!e||!ts.isBinaryExpression(e)||!real(e.operatorToken,K.EqualsEqualsEqualsToken,"===")||cm.kind!=="ts.grouped_binary"||cm.operator!=="==="||!length(e.left,cm.left)||!lit(e.right,cm.right,"0",0)||g.thenStatement.statements.length!==1||!th||!ts.isThrowStatement(th)||!mapped(th,tm)||tm.op!=="throw"||!ne||!ts.isNewExpression(ne)||!real(es,K.Identifier,"Error")||ne.typeArguments||ne.arguments?.length!==1||ne.arguments.hasTrailingComma||!ts.isStringLiteral(ne.arguments[0])||!mapped(ne.arguments[0],tm.value)||tm.value.kind!=="literal"||tm.value.type!=="string"||tm.value.value!==ne.arguments[0].text||!vd||vd.getSourceFile().fileName!==L||vd.getStart()!==44357||vd.end!==44380||!exactLibrarySymbol(checker.getSymbolAtLocation(es),"Error",[[L,I,44136,44214],[L,V,44357,44380],["lib.es2022.error.d.ts",I,942,982]])||competingGlobal(file.statements,"Error",!ts.isExternalModule(file)))return null;
      // An intrinsic Error value alone is not proof of the selected new
      // signature: recovery/augmentation of ErrorConstructor can alter it.
      const error=checker.getSymbolAtLocation(es),ct=vd.type,ctor=ct&&ts.isTypeReferenceNode(ct)&&checker.getSymbolAtLocation(ct.typeName),sig=checker.getResolvedSignature(ne),sd=sig?.declaration,returned=sig&&checker.getReturnTypeOfSignature(sig);
      if(!exactLibrarySymbol(ctor,"ErrorConstructor",[[L,I,44216,44343],["lib.es2022.error.d.ts",I,984,1128]])||competingGlobal(file.statements,"ErrorConstructor",!ts.isExternalModule(file),true)||checker.resolveName("ErrorConstructor",ct,ts.SymbolFlags.Type,false)!==ctor||checker.resolveName("Error",es,ts.SymbolFlags.Value,false)!==error||typeOf(es).symbol!==ctor||!sd||sd.kind!==K.ConstructSignature||sd.getSourceFile().fileName!=="lib.es2022.error.d.ts"||sd.getStart()!==1017||sd.end!==1071||!ctor.declarations.includes(sd.parent)||!sd.type||!ts.isTypeReferenceNode(sd.type)||checker.getSymbolAtLocation(sd.type.typeName)!==error||returned?.flags!==ts.TypeFlags.Object||returned.symbol!==error||typeOf(ne)!==returned)return null;
    }
    if(!ret||!ts.isReturnStatement(ret)||ret.parent!==body||!mapped(ret,rm)||rm.op!=="return"||!list||!ts.isArrayLiteralExpression(list)||list.parent!==ret||list.elements.length!==2||list.elements.hasTrailingComma||!mapped(list,lm)||lm.kind!=="list"||lm.elements?.length!==2)return null;
    const [call,ix]=list.elements,[cm,im]=lm.elements,sc=ret.getChildren(file),lc=list.getChildren(file),ll=lc[1]?.getChildren(file);
    if(sc.length!==3||!real(sc[0],K.ReturnKeyword,"return")||sc[1]!==list||!real(sc[2],K.SemicolonToken,";")||lc.length!==3||!real(lc[0],K.OpenBracketToken,"[")||lc[1].kind!==K.SyntaxList||ll.length!==3||ll[0]!==call||!real(ll[1],K.CommaToken,",")||ll[2]!==ix||!real(lc[2],K.CloseBracketToken,"]")||!ts.isCallExpression(call)||call.parent!==list||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==2||call.arguments.hasTrailingComma||!mapped(call,cm)||cm.kind!=="call"||cm.args?.length!==2||!member(call.expression,cm.callee,"slice",60242,60283,K.MethodSignature)||call.expression.parent!==call||!lit(call.arguments[0],cm.args[0],"0",0)||!ts.isElementAccessExpression(ix)||ix.parent!==list||ix.questionDotToken||ts.isOptionalChain(ix)||!refId(ix.expression)||!mapped(ix,im)||im.kind!=="index"||!mapped(ix.expression,im.target)||im.target.kind!=="ref"||im.target.name!==formal.name.text||typeOf(ix)!==ownerT)return null;
    const cc=call.getChildren(file),cl=cc[2]?.getChildren(file),ic=ix.getChildren(file),sig=checker.getResolvedSignature(call),slice=checker.getSymbolAtLocation(call.expression.name);
    if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cl.length!==3||cl[0]!==call.arguments[0]||!real(cl[1],K.CommaToken,",")||cl[2]!==call.arguments[1]||!real(cc[3],K.CloseParenToken,")")||call.arguments.some(n=>n.parent!==call)||ic.length!==4||ic[0]!==ix.expression||!real(ic[1],K.OpenBracketToken,"[")||ic[2]!==ix.argumentExpression||!real(ic[3],K.CloseBracketToken,"]")||ix.expression.parent!==ix||ix.argumentExpression.parent!==ix||sig?.declaration!==slice.declarations[0]||sig.parameters.length!==2||checker.getReturnTypeOfSignature(sig)!==arr||typeOf(call)!==arr)return null;
    function stage(root,m){const binary=ts.isParenthesizedExpression(root)?root.expression:root;if(!ts.isBinaryExpression(binary)||!real(binary.operatorToken,K.MinusToken,"-")||!number(binary)||m.kind!=="binary"||m.op!=="-"||!length(binary.left,m.left)||!lit(binary.right,m.right,"1",1))return null;return stageNativeBinaryGroup(root,m,binary,"-");}
    const a=stage(call.arguments[1],cm.args[1]),b=stage(ix.argumentExpression,im.index);if(!a||!b)return null;
    return [{container:cm.args,key:1,...a},{container:im,key:"index",...b}];
  }
  function ordinaryDirectElseChildren(model,roots){
    const owner=origins.get(model),accepted=[];
    const selected=(n,d)=>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d;
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||!owner.name||!selected(owner.name,owner)||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||!owner.body||model?.op!=="define"||model.kind!=="function"||!exactElseChildBlock(owner.body,model.body)||containsOpaque(model)||owner.parameters.length!==model.params?.length||!owner.parameters.every((p,i)=>p.name&&selected(p.name,p)&&p.type&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&origins.get(model.params[i])===p)||structurallyDiagnosedHeader(owner)||file.parseDiagnostics?.length||diagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end))return accepted;
    // TS recovery may split an inconsistent exported overload group into
    // declaration-local symbols. The read-site symbol alone is insufficient.
    // Require one genuine ordinary top-level name and its actual visible value.
    if(checker.resolveName(owner.name.text,owner,ts.SymbolFlags.Value,false)!==checker.getSymbolAtLocation(owner.name)||file.statements.some(x=>x!==owner&&ts.isFunctionDeclaration(x)&&x.name?.text===owner.name.text))return accepted;
    // A structural marker must not silently activate new binary/grouping
    // projections. Only existing stable condition roots, with actual value
    // identity, qualify. Unproved conditions remain on their prior route.
    function stable(n,m){
      if(!n||!m||origins.get(m)!==n)return false;
      if(strictExpressions.has(m))return m.text===n.getText(file);
      if(m.kind==="literal")return [K.TrueKeyword,K.FalseKeyword,K.NullKeyword,K.StringLiteral,K.NumericLiteral].includes(n.kind);
      if(m.kind==="ref")return selected(n,checker.getSymbolAtLocation(n)?.declarations?.[0])&&m.name===n.text;
      if(m.kind==="call")return ts.isCallExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&!n.typeArguments&&!n.arguments.hasTrailingComma&&m.callee?.kind==="ref"&&stable(n.expression,m.callee)&&n.arguments.length===m.args?.length&&n.arguments.every((a,i)=>stable(a,m.args[i]))&&!!checker.getResolvedSignature(n)?.declaration;
      return false;
    }
    function cleanReferences(n,participants=new Set([n,n.elseStatement])){
      let valid=true;
      function visit(t){
        // This is a one-level structural packet, not an admission of
        // unsupported nested unbraced or chained statements in its arms.
        if(!participants.has(t)&&ts.isIfStatement(t)&&(!ts.isBlock(t.thenStatement)||t.elseStatement&&!ts.isBlock(t.elseStatement)))valid=false;
        if((ts.isForStatement(t)||ts.isForOfStatement(t)||ts.isForInStatement(t)||ts.isWhileStatement(t)||ts.isDoStatement(t))&&!ts.isBlock(t.statement))valid=false;
        if(ts.isIdentifier(t))for(const d of checker.getSymbolAtLocation(t)?.declarations??[])for(const id of d.name?bindingNames(d.name):[])if(diagnosedName(id))valid=false;
        if(valid)ts.forEachChild(t,visit);
      }
      visit(n);return valid;
    }
    // Maximal actual direct chain. Every edge must prove the same existing
    // stable condition and ordinary Block ownership before any marker is set.
    // LIRA-260: prove the actual earlier same-block const whose own required
    // numeric callback supplies both direct relational conditions. Never
    // classify arbitrary non-Block expressions as strict sites.
    function comparatorAt(n,w,block,models,i){
      if(!directElseComparatorMode||!expressionMode||owner.typeParameters?.length||!owner.name||owner.name.parent!==owner||!owner.getChildren(file).some(t=>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||block!==owner.body&&(!ts.isWhileStatement(block.parent)||block.parent.statement!==block||block.parent.parent!==owner.body)||!directElseChildStructure(n,w)||!n.elseStatement.elseStatement||!cleanReferences(n))return null;
      const a=n.expression,b=n.elseStatement.expression,am=w.condition,bm=w.else[0].condition;
      const real=(t,k,x)=>t?.kind===k&&t.getText(file)===x;
      const mapped=(t,m)=>!!t&&!!m&&origins.get(m)===t;
      const unique=(t,d)=>selected(t,d)&&checker.getSymbolAtLocation(t).valueDeclaration===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const number=t=>checker.getTypeAtLocation(t)?.flags===ts.TypeFlags.Number;
      const ref=(t,m,d)=>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const exactBinary=(t,m,k,spell)=>{
        if(!ts.isBinaryExpression(t)||!mapped(t,m)||!real(t.operatorToken,k,spell)||!strictIdentifier(t.left)||!real(t.right,K.NumericLiteral,"0")||!mapped(t.right,m.right)||m.right.kind!=="literal"||m.right.type!=="number"||m.right.value!==0||t.left.parent!==t||t.right.parent!==t)return false;
        const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;
      };
      if(!exactBinary(a,am,K.LessThanToken,"<")||!exactBinary(b,bm,K.GreaterThanToken,">")||am.kind!=="ts.grouped_binary"||am.operator!=="<"||!stable(a,am)||bm.kind!=="binary"||bm.op!==">"||!number(a.left)||!number(b.left))return null;
      const d=checker.getSymbolAtLocation(a.left)?.valueDeclaration,list=d?.parent,st=list?.parent,at=block.statements.indexOf(st),dm=models[at],call=d?.initializer,cm=dm?.init;
      if(!d||!ts.isVariableDeclaration(d)||!list||!ts.isVariableDeclarationList(list)||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!st||!ts.isVariableStatement(st)||st.parent!==block||at<0||at>=i||d.end>=n.getStart(file)||d.exclamationToken||!strictIdentifier(d.name)||!number(d.name)||dm?.op!=="define"||dm.kind!=="constant"||dm.name!==d.name.text||!mapped(st,dm)||!ref(a.left,am.left,d)||!ref(b.left,bm.left,d)||!call||!ts.isCallExpression(call)||call.parent!==d||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==1||call.arguments.hasTrailingComma||!strictIdentifier(call.expression)||!strictIdentifier(call.arguments[0])||cm?.kind!=="call"||cm.args?.length!==1||!mapped(call,cm)||!real(st.getLastToken(file),K.SemicolonToken,";"))return null;
      const cc=call.getChildren(file),lc=list.getChildren(file);
      if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cc[2].getChildren(file).length!==1||cc[2].getChildren(file)[0]!==call.arguments[0]||!real(cc[3],K.CloseParenToken,")")||call.expression.parent!==call||call.arguments[0].parent!==call||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d)return null;
      const formal=checker.getSymbolAtLocation(call.expression)?.valueDeclaration,fi=owner.parameters.indexOf(formal),ft=formal?.type,fp=ft?.parameters?.[0],sig=checker.getResolvedSignature(call);
      if(fi<0||!ref(call.expression,cm.callee,formal)||!ft||!ts.isFunctionTypeNode(ft)||ft.parent!==formal||ft.typeParameters?.length||ft.parameters.length!==1||ft.parameters.hasTrailingComma||!fp||!strictIdentifier(fp.name)||fp.name.text==="this"||fp.questionToken||fp.dotDotDotToken||fp.initializer||fp.modifiers?.length||!real(fp.type,K.NumberKeyword,"number")||!real(ft.type,K.NumberKeyword,"number")||sig?.declaration!==ft||sig.parameters.length!==1||sig.parameters[0].valueDeclaration!==fp||checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number||checker.getTypeAtLocation(call).flags!==ts.TypeFlags.Number||origins.get(model.params[fi])!==formal)return null;
      const arg=call.arguments[0],argd=checker.getSymbolAtLocation(arg)?.valueDeclaration,api=owner.parameters.indexOf(argd);
      if(!number(arg)||!ref(arg,cm.args[0],argd))return null;
      if(api>=0){if(!real(argd.type,K.NumberKeyword,"number")||origins.get(model.params[api])!==argd)return null;}
      else{
        const al=argd?.parent,ast=al?.parent,ai=block.statements.indexOf(ast),av=models[ai];
        if(!argd||!ts.isVariableDeclaration(argd)||!al||!ts.isVariableDeclarationList(al)||!(al.flags&(ts.NodeFlags.Const|ts.NodeFlags.Let))||al.declarations.length!==1||!ast||!ts.isVariableStatement(ast)||ast.parent!==block||ai<0||ai>=at||!argd.initializer||!number(argd.name)||!mapped(ast,av)||av.op!=="define"||!["constant","variable"].includes(av.kind)||av.name!==arg.text)return null;
        // Existing dependency modeling may discard an outer parenthesis
        // around the authentic numeric initializer in its structural writer.
        // Verify its real compiler tokens and surviving origin without
        // projecting, editing or claiming exact raw fidelity for that group.
        let init=argd.initializer;
        while(!mapped(init,av.init)&&ts.isParenthesizedExpression(init)){
          const c=init.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==init.expression||init.expression.parent!==init||!real(c[2],K.CloseParenToken,")"))return null;
          init=init.expression;
        }
        if(!mapped(init,av.init))return null;
      }
      // Do not admit branch-local shadows of any of the proved identities.
      const names=new Set([d.name.text,formal.name.text,argd.name.text]);let shadow=false;
      function visit(t){if(ts.isVariableDeclaration(t)||ts.isParameter(t)||ts.isFunctionDeclaration(t)||ts.isClassDeclaration(t))if(t.name&&bindingNames(t.name).some(id=>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      return {inner:bm,node:b};
    }
    // LIRA-263: independent proof of a same-source instantiated two-argument
    // generic comparator in a real own for-of loop. The prior numeric
    // one-argument proof and the general strict expression site are unchanged.
    function genericComparatorAt(n,w,block,models,i){
      const loop=block.parent,li=owner.body.statements.indexOf(loop),lm=model.body[li],tp=owner.typeParameters?.[0];
      if(!genericForOfComparatorMode||!expressionMode||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!owner.name||owner.name.parent!==owner||!owner.getChildren(file).some(t=>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||li<0||!ts.isForOfStatement(loop)||loop.parent!==owner.body||loop.statement!==block||loop.awaitModifier||lm?.op!=="for"||lm.body!==models||origins.get(lm)!==loop||!directElseChildStructure(n,w)||!n.elseStatement.elseStatement||!cleanReferences(n))return null;
      const a=n.expression,b=n.elseStatement.expression,am=w.condition,bm=w.else[0].condition;
      const real=(t,k,x)=>t?.kind===k&&t.getText(file)===x,mapped=(t,m)=>!!t&&!!m&&origins.get(m)===t;
      const unique=(t,d)=>selected(t,d)&&checker.getSymbolAtLocation(t).valueDeclaration===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const typeSelected=(t,d)=>selected(t,d)&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(d.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Type,false)===checker.getSymbolAtLocation(t);
      const typeRef=(t,d)=>!!t&&ts.isTypeReferenceNode(t)&&!t.typeArguments&&typeSelected(t.typeName,d);
      const ownerT=checker.getTypeAtLocation(tp.name),sameT=t=>!!t&&checker.getTypeAtLocation(t)===ownerT,number=t=>!!t&&checker.getTypeAtLocation(t).flags===ts.TypeFlags.Number;
      const ref=(t,m,d)=>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const diagnosed=t=>diagnostics.some(d=>d.start<t.end&&t.getStart(file)<d.end),commented=t=>actualExpressionComments.some(c=>c.pos<t.end&&t.getStart(file)<c.end);
      if(!typeSelected(tp.name,tp)||ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==tp.name.text||model.typeBounds)return null;
      function binary(t,m,k,spell){
        if(!ts.isBinaryExpression(t)||!mapped(t,m)||!real(t.operatorToken,k,spell)||!strictIdentifier(t.left)||!real(t.right,K.NumericLiteral,"0")||!mapped(t.right,m.right)||m.right.kind!=="literal"||m.right.type!=="number"||m.right.value!==0||t.left.parent!==t||t.right.parent!==t||!number(t.left))return false;
        const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;
      }
      if(!binary(a,am,K.LessThanToken,"<")||!binary(b,bm,K.GreaterThanToken,">")||am.kind!=="ts.grouped_binary"||am.operator!=="<"||!stable(a,am)||bm.kind!=="binary"||bm.op!==">")return null;
      function singleConst(st,sm,parent){const l=st?.declarationList,d=l?.declarations?.[0];if(!st||!ts.isVariableStatement(st)||st.parent!==parent||st.modifiers?.length||!l||l.parent!==st||!(l.flags&ts.NodeFlags.Const)||l.declarations.length!==1||l.declarations.hasTrailingComma||!d||d.parent!==l||d.type||d.exclamationToken||!strictIdentifier(d.name)||!unique(d.name,d)||!d.initializer||d.initializer.parent!==d||!mapped(st,sm)||sm.op!=="define"||sm.kind!=="constant"||sm.name!==d.name.text||sm.type!==undefined||!mapped(d.initializer,sm.init)||containsOpaque(sm)||diagnosed(st)||commented(st))return null;const sc=st.getChildren(file),lc=l.getChildren(file),dc=d.getChildren(file);return sc.length===2&&sc[0]===l&&real(sc[1],K.SemicolonToken,";")&&lc.length===2&&real(lc[0],K.ConstKeyword,"const")&&lc[1].kind===K.SyntaxList&&lc[1].getChildren(file).length===1&&lc[1].getChildren(file)[0]===d&&dc.length===3&&dc[0]===d.name&&real(dc[1],K.EqualsToken,"=")&&dc[2]===d.initializer?d:null;}
      const val=singleConst(block.statements[i-1],models[i-1],block),cm=models[i-1]?.init,call=val?.initializer;
      if(!val||!number(val.name)||!ref(a.left,am.left,val)||!ref(b.left,bm.left,val)||!call||!ts.isCallExpression(call)||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==2||call.arguments.hasTrailingComma||!strictIdentifier(call.expression)||!call.arguments.every(strictIdentifier)||cm.kind!=="call"||cm.args?.length!==2||!number(call))return null;
      const cc=call.getChildren(file),cl=cc[2]?.getChildren(file);
      if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cl.length!==3||cl[0]!==call.arguments[0]||!real(cl[1],K.CommaToken,",")||cl[2]!==call.arguments[1]||!real(cc[3],K.CloseParenToken,")")||call.expression.parent!==call||call.arguments.some(t=>t.parent!==call))return null;
      const formal=checker.getSymbolAtLocation(call.expression)?.valueDeclaration,fi=owner.parameters.indexOf(formal),ft=formal?.type,fm=model.params[fi];
      if(fi<0||!ref(call.expression,cm.callee,formal)||!ft||!ts.isTypeReferenceNode(ft)||ft.parent!==formal||!strictIdentifier(ft.typeName)||ft.typeArguments?.length!==1||ft.typeArguments.hasTrailingComma||!typeRef(ft.typeArguments[0],tp)||!sameT(ft.typeArguments[0])||!mapped(formal,fm)||!mapped(ft,fm.type)||fm.type.kind!=="ts.generic"||fm.type.name!==ft.typeName.text||fm.type.args?.length!==1||fm.type.args[0]!==tp.name.text)return null;
      const alias=checker.getSymbolAtLocation(ft.typeName)?.declarations?.[0],ap=alias?.typeParameters?.[0],af=alias?.type,aliasModel=roots.find(x=>origins.get(x)===alias);
      if(!alias||!ts.isTypeAliasDeclaration(alias)||alias.parent!==file||alias.end>owner.getStart(file)||alias.modifiers?.some(t=>t.kind!==K.ExportKeyword)||!typeSelected(ft.typeName,alias)||!ap||alias.typeParameters.length!==1||alias.typeParameters.hasTrailingComma||ap.constraint||ap.default||ap.modifiers?.length||!typeSelected(ap.name,ap)||checker.getSymbolAtLocation(ap.name)===checker.getSymbolAtLocation(tp.name)||!af||!ts.isFunctionTypeNode(af)||af.parent!==alias||af.typeParameters?.length||af.parameters.length!==2||af.parameters.hasTrailingComma||!real(af.type,K.NumberKeyword,"number")||!real(alias.getLastToken(file),K.SemicolonToken,";")||diagnosed(alias)||commented(alias)||aliasModel?.op!=="ts.type_alias"||aliasModel.name!==alias.name.text||aliasModel.typeParameters?.length!==1||!mapped(ap,aliasModel.typeParameters[0])||aliasModel.typeParameters[0].name!==ap.name.text||!mapped(af,aliasModel.type)||aliasModel.type.kind!=="ts.function"||aliasModel.type.params?.length!==2||aliasModel.type.returns!=="number")return null;
      if(af.parameters[0].name.text===af.parameters[1].name.text||!af.parameters.every((p,j)=>strictIdentifier(p.name)&&p.name.text!=="this"&&selected(p.name,p)&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&!p.modifiers?.length&&typeRef(p.type,ap)&&mapped(p,aliasModel.type.params[j])&&aliasModel.type.params[j].name===p.name.text&&aliasModel.type.params[j].type===ap.name.text))return null;
      const sig=checker.getResolvedSignature(call),ftype=checker.getTypeAtLocation(ft);
      if(ftype.aliasSymbol!==checker.getSymbolAtLocation(alias.name)||ftype.aliasTypeArguments?.length!==1||ftype.aliasTypeArguments[0]!==ownerT||sig?.declaration!==af||sig.parameters.length!==2||sig.typeParameters?.length||!sig.parameters.every((s,j)=>s.valueDeclaration===af.parameters[j]&&checker.getTypeOfSymbolAtLocation(s,call)===ownerT)||checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number)return null;
      const list=loop.initializer,ld=list?.declarations?.[0],lc=loop.getChildren(file),ll=list?.getChildren(file),data=checker.getSymbolAtLocation(loop.expression)?.valueDeclaration,di=owner.parameters.indexOf(data),dt=data?.type,dm=model.params[di];
      if(di<0||di===fi||!strictIdentifier(loop.expression)||!ref(loop.expression,lm.iterable,data)||!dt||!ts.isArrayTypeNode(dt)||!typeRef(dt.elementType,tp)||!sameT(dt.elementType)||!checker.isArrayType(checker.getTypeAtLocation(data.name))||checker.getTypeArguments(checker.getTypeAtLocation(data.name))[0]!==ownerT||!mapped(data,dm)||dm.type?.kind!=="list"||dm.type.element!==tp.name.text||!list||!ts.isVariableDeclarationList(list)||list.parent!==loop||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!ld||ld.parent!==list||!strictIdentifier(ld.name)||ld.type||ld.initializer||ld.exclamationToken||lm.name!==ld.name.text||!sameT(ld.name)||!ref(call.arguments[0],cm.args[0],ld)||lc.length!==7||!real(lc[0],K.ForKeyword,"for")||!real(lc[1],K.OpenParenToken,"(")||lc[2]!==list||!real(lc[3],K.OfKeyword,"of")||lc[4]!==loop.expression||!real(lc[5],K.CloseParenToken,")")||lc[6]!==block||ll.length!==2||!real(ll[0],K.ConstKeyword,"const")||ll[1].getChildren(file).length!==1||ll[1].getChildren(file)[0]!==ld)return null;
      if(!exactLibrarySymbol(checker.getTypeAtLocation(data.name).target?.symbol,"Array",arrayDs)||competingGlobal(file.statements,"Array",!ts.isExternalModule(file)))return null;
      const pivot=checker.getSymbolAtLocation(call.arguments[1])?.valueDeclaration,pi=owner.body.statements.indexOf(pivot?.parent?.parent),pv=model.body[pi],pvNode=singleConst(owner.body.statements[pi],pv,owner.body),index=pivot?.initializer,ix=pv?.init;
      if(pi<0||pi>=li||pivot!==pvNode||pivot===ld||!sameT(pivot.name)||!ref(call.arguments[1],cm.args[1],pivot)||!index||!ts.isElementAccessExpression(index)||index.questionDotToken||ts.isOptionalChain(index)||!strictIdentifier(index.expression)||!ref(index.expression,ix.target,data)||ix.kind!=="index"||!index.argumentExpression||!mapped(index.argumentExpression,ix.index)||!sameT(index)||checker.getBaseTypeOfLiteralType(checker.getTypeAtLocation(index.argumentExpression)).flags!==ts.TypeFlags.Number||!sameT(call.arguments[0])||!sameT(call.arguments[1]))return null;
      const ic=index.getChildren(file);if(ic.length!==4||ic[0]!==index.expression||!real(ic[1],K.OpenBracketToken,"[")||ic[2]!==index.argumentExpression||!real(ic[3],K.CloseBracketToken,"]")||index.expression.parent!==index||index.argumentExpression.parent!==index)return null;
      // Keep the numeric index dependence finite: actual literal zero, an
      // own required number formal, or the exact already-modeled intrinsic
      // Math.floor(data.length * Math.random()) of the pinned source.
      const arg=index.argumentExpression,im=ix.index;
      if(ts.isNumericLiteral(arg)){if(!real(arg,K.NumericLiteral,"0")||im.kind!=="literal"||im.type!=="number"||im.value!==0)return null;}
      else if(strictIdentifier(arg)){
        const d=checker.getSymbolAtLocation(arg)?.valueDeclaration,j=owner.parameters.indexOf(d);
        if(j<0||!ref(arg,im,d)||!number(arg)||!real(d.type,K.NumberKeyword,"number")||!mapped(d,model.params[j]))return null;
      }else{
        const mathDs=[[L,I,25639,29543],[L,V,29644,29654],["lib.es2015.core.d.ts",I,4512,7966],["lib.es2015.symbol.wellknown.d.ts",I,5219,5280]];
        if(competingGlobal(file.statements,"Math",!ts.isExternalModule(file)))return null;
        const sigAt=(t,k,start,end)=>{const s=checker.getResolvedSignature(t),d=s?.declaration;return !!d&&d.getSourceFile().fileName==="lib.es5.d.ts"&&d.kind===k&&d.getStart()===start&&d.end===end&&checker.getReturnTypeOfSignature(s).flags===ts.TypeFlags.Number;};
        const libMember=(t,start,end)=>{const ds=checker.getSymbolAtLocation(t)?.declarations;return ds?.length===1&&ds[0].getSourceFile().fileName==="lib.es5.d.ts"&&ds[0].getStart()===start&&ds[0].end===end;};
        function mathCall(t,m,name,count,start,end){
          if(!t||!ts.isCallExpression(t)||t.questionDotToken||ts.isOptionalChain(t)||t.typeArguments||t.arguments.length!==count||t.arguments.hasTrailingComma||!mapped(t,m)||m.kind!=="call"||m.args?.length!==count||!ts.isPropertyAccessExpression(t.expression)||t.expression.questionDotToken||!real(t.expression.expression,K.Identifier,"Math")||!real(t.expression.name,K.Identifier,name)||!mapped(t.expression,m.callee)||m.callee.kind!=="member"||m.callee.parts?.length!==2||m.callee.parts[0]!=="Math"||m.callee.parts[1]!==name||!libMember(t.expression.name,start,end)||!sigAt(t,K.MethodSignature,start,end))return false;
          const sym=checker.getSymbolAtLocation(t.expression.expression),decl=sym?.valueDeclaration;return exactLibrarySymbol(sym,"Math",mathDs)&&!!decl&&decl.getSourceFile().fileName==="lib.es5.d.ts"&&decl.getStart()===29644&&decl.end===29654&&checker.resolveName("Math",t,ts.SymbolFlags.Value,false)===sym;
        }
        if(!mathCall(arg,im,"floor",1,28060,28085))return null;
        const product=arg.arguments[0],pm=im.args[0],left=product?.left,right=product?.right;
        if(!product||!ts.isBinaryExpression(product)||!mapped(product,pm)||pm.kind!=="ts.grouped_binary"||pm.operator!=="*"||!real(product.operatorToken,K.AsteriskToken,"*")||left.parent!==product||right.parent!==product||!left||!ts.isPropertyAccessExpression(left)||left.questionDotToken||!strictIdentifier(left.expression)||!unique(left.expression,data)||!real(left.name,K.Identifier,"length")||!libMember(left.name,57779,57794)||!mapped(left,pm.left)||pm.left.kind!=="member"||pm.left.parts?.length!==2||pm.left.parts[0]!==data.name.text||pm.left.parts[1]!=="length"||!mathCall(right,pm.right,"random",0,28883,28900))return null;
      }
      const names=new Set([val.name.text,formal.name.text,data.name.text,ld.name.text,pivot.name.text,tp.name.text,alias.name.text]);let shadow=false;
      function visit(t){if(ts.isVariableDeclaration(t)||ts.isParameter(t)||ts.isFunctionDeclaration(t)||ts.isClassDeclaration(t)||ts.isTypeAliasDeclaration(t)||ts.isTypeParameterDeclaration(t))if(t.name&&bindingNames(t.name).some(id=>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      return {inner:bm,node:b,generic:true};
    }
    // LIRA-264: only the direct ordinary final array-rank edge. The two
    // existing shared binaries are promoted only after the entire site proves.
    function arrayLengthElseAt(n,w,block,models,i){
      const tp=owner.typeParameters?.[0];
      if(!arrayLengthElseMode||!expressionMode||block!==owner.body||i!==models.length-1||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!owner.name||owner.name.parent!==owner||!owner.getChildren(file).some(t=>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||!directElseChildStructure(n,w)||!n.elseStatement.elseStatement||!cleanReferences(n))return null;
      const real=(t,k,x)=>t?.kind===k&&t.getText(file)===x,mapped=(t,m)=>!!t&&!!m&&origins.get(m)===t;
      const unique=(t,d)=>selected(t,d)&&checker.getSymbolAtLocation(t).valueDeclaration===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const typeSelected=t=>selected(t,tp)&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(tp.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Type,false)===checker.getSymbolAtLocation(t);
      const typeOf=t=>checker.getTypeAtLocation(t),ownerT=typeOf(tp.name),number=t=>!!t&&typeOf(t).flags===ts.TypeFlags.Number;
      const ref=(t,m,d)=>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const diagnosed=t=>diagnostics.some(d=>d.start<t.end&&t.getStart(file)<d.end),commented=t=>actualExpressionComments.some(c=>c.pos<t.end&&t.getStart(file)<c.end);
      if(!typeSelected(tp.name)||ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==tp.name.text||model.typeBounds||competingGlobal(file.statements,"Array",!ts.isExternalModule(file)))return null;
      const a=n.expression,b=n.elseStatement.expression,am=w.condition,bm=w.else[0].condition;
      function binary(t,m,k,spell){if(!t||!ts.isBinaryExpression(t)||!mapped(t,m)||!real(t.operatorToken,k,spell)||t.left.parent!==t||t.right.parent!==t)return false;const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;}
      if(!binary(a,am,K.LessThanToken,"<")||!binary(b,bm,K.LessThanToken,"<")||am.kind!=="ts.grouped_binary"||am.operator!=="<"||!stable(a,am)||bm.kind!=="binary"||bm.op!=="<"||!strictIdentifier(a.left)||!strictIdentifier(b.left)||!number(a.left)||!number(b.left))return null;
      const formal=checker.getSymbolAtLocation(a.left)?.valueDeclaration,fi=owner.parameters.indexOf(formal),fm=model.params[fi];
      if(fi<0||!ref(a.left,am.left,formal)||!ref(b.left,bm.left,formal)||!real(formal.type,K.NumberKeyword,"number")||!mapped(formal,fm)||fm.type!=="number")return null;
      const plus=b.right,pm=bm.right;
      if(!binary(plus,pm,K.PlusToken,"+")||pm.kind!=="binary"||pm.op!=="+"||!number(plus))return null;
      function arrayDecl(t,m){
        if(!t||!ts.isPropertyAccessExpression(t)||t.questionDotToken||ts.isOptionalChain(t)||!strictIdentifier(t.expression)||!real(t.name,K.Identifier,"length")||!mapped(t,m)||m.kind!=="member"||m.parts?.length!==2||m.parts[0]!==t.expression.text||m.parts[1]!=="length"||!number(t))return null;
        const c=t.getChildren(file),ds=checker.getSymbolAtLocation(t.name)?.declarations;
        if(c.length!==3||c[0]!==t.expression||!real(c[1],K.DotToken,".")||c[2]!==t.name||t.expression.parent!==t||t.name.parent!==t||ds?.length!==1||ds[0].getSourceFile().fileName!==L||ds[0].getStart()!==57779||ds[0].end!==57794||ds[0].kind!==K.PropertySignature)return null;
        const d=checker.getSymbolAtLocation(t.expression)?.valueDeclaration,list=d?.parent,st=list?.parent,j=block.statements.indexOf(st),dm=models[j],dt=d?.type,init=d?.initializer;
        if(j<0||j>=i||!unique(t.expression,d)||!ts.isVariableStatement(st)||st.parent!==block||st.modifiers?.length||!ts.isVariableDeclarationList(list)||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations[0]!==d||list.declarations.hasTrailingComma||d.parent!==list||!strictIdentifier(d.name)||d.exclamationToken||!dt||!ts.isArrayTypeNode(dt)||dt.parent!==d||!ts.isTypeReferenceNode(dt.elementType)||dt.elementType.typeArguments||!typeSelected(dt.elementType.typeName)||typeOf(dt.elementType)!==ownerT||!init||!ts.isArrayLiteralExpression(init)||init.parent!==d||init.elements.length||!mapped(st,dm)||dm.op!=="define"||dm.kind!=="constant"||dm.name!==d.name.text||dm.type?.kind!=="list"||dm.type.element!==tp.name.text||!mapped(init,dm.init)||dm.init.kind!=="list"||dm.init.elements?.length!==0||diagnosed(st)||commented(st))return null;
        const arr=typeOf(d.name),ctx=checker.getContextualType(init),literal=typeOf(init);
        if(!checker.isArrayType(arr)||typeOf(t.expression)!==arr||!exactLibrarySymbol(arr.target?.symbol,"Array",arrayDs)||checker.getTypeArguments(arr).length!==1||checker.getTypeArguments(arr)[0]!==ownerT||ctx!==arr||!checker.isArrayType(literal)||literal.target?.symbol!==arr.target.symbol||checker.getTypeArguments(literal)[0]?.flags!==ts.TypeFlags.Never)return null;
        const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file),tc=dt.getChildren(file),ic=init.getChildren(file);
        if(sc.length!==2||sc[0]!==list||!real(sc[1],K.SemicolonToken,";")||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==5||dc[0]!==d.name||!real(dc[1],K.ColonToken,":")||dc[2]!==dt||!real(dc[3],K.EqualsToken,"=")||dc[4]!==init||tc.length!==3||tc[0]!==dt.elementType||!real(tc[1],K.OpenBracketToken,"[")||!real(tc[2],K.CloseBracketToken,"]")||ic.length!==3||!real(ic[0],K.OpenBracketToken,"[")||ic[1].getChildren(file).length!==0||!real(ic[2],K.CloseBracketToken,"]"))return null;
        return d;
      }
      const lower=arrayDecl(a.right,am.right),again=arrayDecl(plus.left,pm.left),pivots=arrayDecl(plus.right,pm.right);
      if(!lower||again!==lower||!pivots||pivots===lower)return null;
      const names=new Set([formal.name.text,lower.name.text,pivots.name.text,tp.name.text]);let shadow=false;
      function visit(t){if(ts.isVariableDeclaration(t)||ts.isParameter(t)||ts.isFunctionDeclaration(t)||ts.isClassDeclaration(t)||ts.isTypeAliasDeclaration(t)||ts.isTypeParameterDeclaration(t))if(t.name&&bindingNames(t.name).some(id=>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      return {inner:bm,node:b,plus:pm,plusNode:plus,arrayLength:true};
    }
    // LIRA-268: a finite maximal three-arm owner and dependency proof. The
    // earlier shared stage helper handles both bare binary roots; neither
    // condition nor direct edge is committed until the whole site survives.
    function cleanComparatorChainAt(n,w,block,models,i){
      const tp=owner.typeParameters?.[0],loop=block.parent,li=owner.body.statements.indexOf(loop),lm=model.body[li];
      if(!cleanComparatorChainMode||!expressionMode||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||owner.name.parent!==owner||!owner.getChildren(file).some(t=>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||owner.parameters.length!==3||owner.parameters.hasTrailingComma||li<0||!ts.isWhileStatement(loop)||loop.parent!==owner.body||loop.statement!==block||lm?.op!=="while"||lm.body!==models||origins.get(lm)!==loop||loop.expression.kind!==K.TrueKeyword||lm.condition?.kind!=="literal"||lm.condition.value!==true||i<3||competingGlobal(file.statements,"ReadonlyArray",!ts.isExternalModule(file),true))return null;
      const real=(t,k,x)=>t?.kind===k&&t.getText(file)===x,mapped=(t,m)=>!!t&&!!m&&origins.get(m)===t;
      const unique=(t,d,flags=ts.SymbolFlags.Value)=>selected(t,d)&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,flags,false)===checker.getSymbolAtLocation(t)&&(flags!==ts.SymbolFlags.Value||checker.getSymbolAtLocation(t).valueDeclaration===d);
      const typeOf=t=>checker.getTypeAtLocation(t),ownerT=typeOf(tp.name),sameT=t=>!!t&&typeOf(t)===ownerT,number=t=>!!t&&typeOf(t).flags===ts.TypeFlags.Number;
      const ref=(t,m,d)=>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const ownT=t=>!!t&&ts.isTypeReferenceNode(t)&&!t.typeArguments&&unique(t.typeName,tp,ts.SymbolFlags.Type)&&sameT(t);
      const lit=(t,m,spell,val)=>real(t,K.NumericLiteral,spell)&&mapped(t,m)&&m.kind==="literal"&&m.type==="number"&&m.value===val;
      if(!unique(tp.name,tp,ts.SymbolFlags.Type)||ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==tp.name.text||model.typeBounds||!real(owner.type,K.NumberKeyword,"number")||model.returns!=="number")return null;
      const arms=[n,n.elseStatement,n.elseStatement?.elseStatement],wm=[w,w.else?.[0],w.else?.[0]?.else?.[0]];
      if(arms.some(a=>!a||!ts.isIfStatement(a))||arms[2].elseStatement||wm.some(m=>!m||m.directElseIf||m.unbracedThen)||!arms.every((a,j)=>exactElseChildSite(a,wm[j]))||wm[0].else?.length!==1||wm[1].else?.length!==1||wm[2].else!==null||arms[0].end!==arms[1].end||arms[1].end!==arms[2].end||!cleanReferences(n,new Set(arms)))return null;
      // Only a single standalone line comment at each actual arm's first
      // leading gap can coexist with this proof. No bridge or interior
      // comments and no directive semantics are admitted. The existing
      // trivia collector owns and maps these real Block gaps after marking.
      actualExpressionComments??=compilerComments(file);
      const comments=actualExpressionComments.filter(c=>c.pos<owner.end&&owner.getStart(file)<c.end);
      if(comments.length){
        if(comments.length!==3)return null;
        for(const [j,a] of arms.entries()){
          const b=a.thenStatement,first=b.statements[0],opening=b.getChildren(file)[0];if(!first)return null;
          const rs=(ts.getLeadingCommentRanges(source,opening.end)??[]).filter(c=>c.pos>=opening.end&&c.end<=first.getStart(file));
          const c=rs[0],text=c&&source.slice(c.pos,c.end);
          if(rs.length!==1||c.kind!==K.SingleLineCommentTrivia||!c.hasTrailingNewLine||!/^\/\/(?!\s*(?:[@#]|\/))[^\r\n]*$/u.test(text)||!/^\s*$/u.test(source.slice(opening.end,c.pos))||!/[\r\n]/u.test(source.slice(opening.end,c.pos))||!/^\s*$/u.test(source.slice(c.end,first.getStart(file)))||!/[\r\n]/u.test(source.slice(c.end,first.getStart(file)))||comments[j].pos!==c.pos||comments[j].end!==c.end)return null;
        }
      }
      const readonlyDs=[[L,I,47983,57454],["lib.es2015.core.d.ts",I,13066,14683],["lib.es2015.iterable.d.ts",I,3730,4182],["lib.es2015.symbol.wellknown.d.ts",I,3363,3624],["lib.es2016.array.include.d.ts",I,1210,1573],["lib.es2019.array.d.ts",I,1132,2150],["lib.es2022.array.d.ts",I,1107,1367]];
      function ordinaryDecl(st,m,container,kind){
        const list=st?.declarationList,d=list?.declarations?.[0],keyword=kind==="const"?K.ConstKeyword:K.LetKeyword;
        if(!st||!ts.isVariableStatement(st)||st.parent!==container||st.modifiers?.length||!list||list.parent!==st||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!unique(d.name,d)||d.type||d.exclamationToken||!d.initializer||d.initializer.parent!==d||!mapped(st,m)||m?.op!=="define"||m.kind!==(kind==="const"?"constant":"variable")||m.name!==d.name.text||!mapped(d.initializer,m.init)||!real(st.getLastToken(file),K.SemicolonToken,";"))return null;
        const lc=list.getChildren(file),dc=d.getChildren(file);return lc.length===2&&real(lc[0],keyword,kind)&&lc[1].getChildren(file).length===1&&lc[1].getChildren(file)[0]===d&&dc.length===3&&dc[0]===d.name&&real(dc[1],K.EqualsToken,"=")&&dc[2]===d.initializer?d:null;
      }
      const val=ordinaryDecl(block.statements[i-1],models[i-1],block,"const"),call=val?.initializer,cm=models[i-1]?.init;
      const operands=[ordinaryDecl(block.statements[i-3],models[i-3],block,"const"),ordinaryDecl(block.statements[i-2],models[i-2],block,"const")];
      if(!val||!number(val.name)||operands.some(d=>!d||!sameT(d.name))||!call||!ts.isCallExpression(call)||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==2||call.arguments.hasTrailingComma||cm.kind!=="call"||cm.args?.length!==2||!number(call)||!operands.every((d,j)=>ref(call.arguments[j],cm.args[j],d)&&sameT(call.arguments[j])))return null;
      const cc=call.getChildren(file),cl=cc[2]?.getChildren(file);
      if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cl.length!==3||cl[0]!==call.arguments[0]||!real(cl[1],K.CommaToken,",")||cl[2]!==call.arguments[1]||!real(cc[3],K.CloseParenToken,")")||call.expression.parent!==call||call.arguments.some(t=>t.parent!==call))return null;
      const cf=owner.parameters[2],ct=cf.type,cfm=model.params[2],sig=checker.getResolvedSignature(call);
      if(!ref(call.expression,cm.callee,cf)||!ts.isFunctionTypeNode(ct)||ct.parent!==cf||ct.typeParameters?.length||ct.parameters.length!==2||ct.parameters.hasTrailingComma||!real(ct.type,K.NumberKeyword,"number")||!mapped(ct,cfm.type)||cfm.type?.kind!=="ts.function"||cfm.type.params?.length!==2||cfm.type.returns!=="number"||ct.parameters[0].name.text===ct.parameters[1].name.text||!ct.parameters.every((p,j)=>strictIdentifier(p.name)&&p.name.text!=="this"&&selected(p.name,p)&&p.parent===ct&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&!p.modifiers?.length&&ownT(p.type)&&mapped(p,cfm.type.params[j])&&cfm.type.params[j].name===p.name.text&&cfm.type.params[j].type===tp.name.text)||sig?.declaration!==ct||sig.parameters.length!==2||sig.typeParameters?.length||!sig.parameters.every((s,j)=>s.valueDeclaration===ct.parameters[j]&&checker.getTypeOfSymbolAtLocation(s,call)===ownerT)||checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number)return null;
      const indices=[];
      for(const [j,d]of operands.entries()){
        const formal=owner.parameters[j],fm=model.params[j],ft=formal.type,arr=typeOf(formal.name),ix=d.initializer,im=models[i-3+j].init;
        if(!ft||!ts.isTypeReferenceNode(ft)||ft.parent!==formal||!real(ft.typeName,K.Identifier,"ReadonlyArray")||ft.typeArguments?.length!==1||ft.typeArguments.hasTrailingComma||!ownT(ft.typeArguments[0])||!mapped(ft,fm.type)||fm.type?.kind!=="ts.generic"||fm.type.name!=="ReadonlyArray"||fm.type.args?.length!==1||fm.type.args[0]!==tp.name.text||typeOf(ft)!==arr||!exactLibrarySymbol(arr.target?.symbol,"ReadonlyArray",readonlyDs)||checker.getSymbolAtLocation(ft.typeName)!==arr.target.symbol||checker.getTypeArguments(arr).length!==1||checker.getTypeArguments(arr)[0]!==ownerT||!ts.isElementAccessExpression(ix)||ix.questionDotToken||ts.isOptionalChain(ix)||im.kind!=="index"||!ref(ix.expression,im.target,formal)||!sameT(ix)||!number(ix.argumentExpression))return null;
        const ic=ix.getChildren(file);if(ic.length!==4||ic[0]!==ix.expression||!real(ic[1],K.OpenBracketToken,"[")||ic[2]!==ix.argumentExpression||!real(ic[3],K.CloseBracketToken,"]")||ix.expression.parent!==ix||ix.argumentExpression.parent!==ix)return null;
        const idx=checker.getSymbolAtLocation(ix.argumentExpression)?.valueDeclaration,at=owner.body.statements.indexOf(idx?.parent?.parent),idm=model.body[at];
        if(at<0||at>=li||idx!==ordinaryDecl(owner.body.statements[at],idm,owner.body,"let")||!ref(ix.argumentExpression,im.index,idx)||!number(idx.name)||!lit(idx.initializer,idm.init,"0",0))return null;
        indices.push(idx);
      }
      if(indices[0]===indices[1]||indices[0].getStart(file)>=indices[1].getStart(file))return null;
      const names=new Set([tp.name.text,...owner.parameters.map(p=>p.name.text),...indices.map(d=>d.name.text),...operands.map(d=>d.name.text),val.name.text]);let shadow=false;
      function visit(t){if(ts.isVariableDeclaration(t)||ts.isParameter(t)||ts.isFunctionDeclaration(t)||ts.isClassDeclaration(t)||ts.isTypeAliasDeclaration(t)||ts.isTypeParameterDeclaration(t))if(t.name&&bindingNames(t.name).some(id=>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      const stages=[];
      for(const [j,a]of arms.entries()){
        const t=a.expression,m=wm[j].condition,spell=["===","<",">"][j],kind=[K.EqualsEqualsEqualsToken,K.LessThanToken,K.GreaterThanToken][j];
        if(!ts.isBinaryExpression(t)||!mapped(t,m)||!real(t.operatorToken,kind,spell)||!ref(t.left,m.left,val)||!number(t.left)||!lit(t.right,m.right,"0",0)||t.left.parent!==t||t.right.parent!==t)return null;
        if(j===0){if(m.kind!=="ts.grouped_binary"||m.operator!==spell||!stable(t,m))return null;}
        else {if(m.kind!=="binary"||m.op!==spell)return null;const stage=stageNativeBinaryGroup(t,m,t,spell);if(!stage)return null;stages.push({...stage,container:wm[j]});}
      }
      return {edges:[{n:arms[0],w:wm[0]},{n:arms[1],w:wm[1]}],stages};
    }
    function chainAt(n,w){
      if(!directElseChainMode||containsOpaque(w))return null;
      const participants=new Set(),edges=[];
      let a=n,m=w;
      for(;;){
        if(!a||!m||m.directElseIf||m.unbracedThen||!exactElseChildSite(a,m)||!stable(a.expression,m.condition))return null;
        participants.add(a);
        const child=a.elseStatement;
        if(!child||ts.isBlock(child)){
          if(child&&!exactElseChildBlock(child,m.else)||!child&&m.else!==null)return null;
          break;
        }
        if(!ts.isIfStatement(child)||m.else?.length!==1||a.end!==child.end)return null;
        edges.push({n:a,w:m});
        a=child;m=m.else[0];
      }
      actualExpressionComments??=compilerComments(file);
      if(edges.length<2||actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end)||!cleanReferences(n,participants))return null;
      return edges;
    }
    function walk(block,models){
      if(!exactElseChildBlock(block,models))return;
      for(const [i,n] of block.statements.entries()){
        const w=models[i];
        if(ts.isIfStatement(n)&&w.op==="if"){
          if(directElseChildStructure(n,w)&&stable(n.expression,w.condition)&&stable(n.elseStatement.expression,w.else[0].condition)&&cleanReferences(n))accepted.push({n,w});
          else {
            const comparator=comparatorAt(n,w,block,models,i)??genericComparatorAt(n,w,block,models,i)??arrayLengthElseAt(n,w,block,models,i);
            if(comparator)accepted.push({n,w,comparator});
            else {const cleanComparatorChain=cleanComparatorChainAt(n,w,block,models,i);if(cleanComparatorChain)accepted.push({cleanComparatorChain});else {const chain=chainAt(n,w);if(chain)accepted.push({chain});}}
          }
          // Do not descend into direct chains or unbraced arms.
          if(ts.isBlock(n.thenStatement)&&(!n.elseStatement||ts.isBlock(n.elseStatement))){
            walk(n.thenStatement,w.then);
            if(n.elseStatement)walk(n.elseStatement,w.else);
          }
        }else if(ts.isForStatement(n)&&w.op==="ts.for"||ts.isForOfStatement(n)&&["for","ts.for_of"].includes(w.op)||ts.isWhileStatement(n)&&w.op==="while"){
          if(ts.isBlock(n.statement))walk(n.statement,w.body);
        }
      }
    }
    walk(owner.body,model.body);return accepted;
  }
  function strictGenericRestBlockArrowSite(ir,model){
    if(!genericRestBlockArrowMode||model?.op!=="define"||model.kind!=="constant"||model.modifiers?.export!==true||model.type!==undefined)return null;
    const st=origins.get(model),lambda=model.init,list=st?.declarationList,d=list?.declarations?.[0],arrow=d?.initializer;
    const real=(n,k,s)=>n?.kind===k&&n.getText(file)===s;
    const selected=(n,b)=>!!n&&!!b&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===b;
    const dx=(n,end=n.end)=>diagnostics.filter(x=>x.start<end&&n.getStart(file)<x.end);
    const typeOf=n=>checker.getTypeAtLocation(n),any=t=>t?.flags===ts.TypeFlags.Any;
    function lib(sym,name,expected){const ds=sym?.declarations;return sym?.name===name&&ds?.length===expected.length&&expected.every(([f,k,start,end])=>ds.filter(x=>x.getSourceFile().fileName===f&&x.kind===k&&x.getStart()===start&&x.end===end).length===1);}
    const I=K.InterfaceDeclaration,V=K.VariableDeclaration,L="lib.es5.d.ts";
    const arrayDs=[[L,I,57628,70549],[L,V,70873,70896],["lib.es2015.core.d.ts",I,853,3518],["lib.es2015.iterable.d.ts",I,2710,3130],["lib.es2015.symbol.wellknown.d.ts",I,3117,3361],["lib.es2016.array.include.d.ts",I,853,1208],["lib.es2019.array.d.ts",I,2152,3162],["lib.es2022.array.d.ts",I,853,1105]],arrayCtor=[[L,I,70551,70859],["lib.es2015.core.d.ts",I,3520,4271],["lib.es2015.iterable.d.ts",I,3132,3728],["lib.es2015.symbol.wellknown.d.ts",I,10684,10763]],objDs=[[L,I,4043,5012],[L,V,9862,9887]],objCtor=[[L,I,5014,9780],["lib.es2015.core.d.ts",I,10378,13064],["lib.es2017.object.d.ts",I,853,2472],["lib.es2019.object.d.ts",I,894,1472],["lib.es2022.object.d.ts",I,853,1084]];
    function globalValue(n,name,ds,ctors,range){if(!n||!strictIdentifier(n)||n.text!==name)return null;const sym=checker.getSymbolAtLocation(n),vd=sym?.valueDeclaration,ctor=vd?.type&&ts.isTypeReferenceNode(vd.type)&&checker.getSymbolAtLocation(vd.type.typeName);return lib(sym,name,ds)&&vd?.getSourceFile().fileName===L&&vd.getStart()===range[0]&&vd.end===range[1]&&lib(ctor,name+"Constructor",ctors)&&[arrow,n].every(scope=>checker.resolveName(name,scope,ts.SymbolFlags.Value,false)===sym&&checker.resolveName(name,scope,ts.SymbolFlags.Type,false)===sym&&checker.resolveName(name+"Constructor",scope,ts.SymbolFlags.Type,false)===ctor)?sym:null;}
    function mapped(n,w){return !!n&&!!w&&origins.get(w)===n;}
    function ref(n,w,b){return selected(n,b)&&w?.kind==="ref"&&w.name===b.name.text&&mapped(n,w);}
    function block(n,models){if(!n||!ts.isBlock(n)||!Array.isArray(models)||n.statements.length!==models.length||!models.every((m,i)=>mapped(n.statements[i],m)&&n.statements[i].parent===n))return false;const t=n.getChildren(file),l=t[1]?.getChildren(file);return t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[0].end===n.statements.pos&&t[1].kind===K.SyntaxList&&l.length===models.length&&l.every((x,i)=>x===n.statements[i])&&real(t[2],K.CloseBraceToken,"}")&&t[2].end===n.end;}
    function one(n){if(!n)return null;if(!ts.isParenthesizedExpression(n))return n;const c=n.getChildren(file);return c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===n.expression&&n.expression.parent===n&&real(c[2],K.CloseParenToken,")")&&c[2].end===n.end&&!ts.isParenthesizedExpression(n.expression)?n.expression:null;}
    function tokenCall(n,count){if(!n||!ts.isCallExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||n.typeArguments||n.arguments.length!==count||n.arguments.hasTrailingComma)return false;const c=n.getChildren(file),l=c[2]?.getChildren(file);return c.length===4&&c[0]===n.expression&&real(c[1],K.OpenParenToken,"(")&&c[2].kind===K.SyntaxList&&l.length===2*count-1&&l.every((x,j)=>j%2?real(x,K.CommaToken,","):x===n.arguments[j/2]&&x.parent===n)&&real(c[3],K.CloseParenToken,")")&&c[3].end===n.end;}
    function call(n,w,count){return tokenCall(n,count)&&w?.kind==="call"&&w.args?.length===count&&mapped(n,w);}
    function member(n,w,b,name){if(!n||!ts.isPropertyAccessExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||!strictIdentifier(n.expression)||!real(n.name,K.Identifier,name)||w?.kind!=="member"||w.parts?.length!==2||w.parts[0]!==n.expression.text||w.parts[1]!==name||!mapped(n,w)||b&&!selected(n.expression,b))return false;const z=n.getChildren(file);return z.length===3&&z[0]===n.expression&&real(z[1],K.DotToken,".")&&z[2]===n.name;}
    function binary(n,k,spell){if(!n||!ts.isBinaryExpression(n)||!real(n.operatorToken,k,spell))return false;const c=n.getChildren(file);return c.length===3&&c[0]===n.left&&c[1]===n.operatorToken&&c[2]===n.right&&n.left.parent===n&&n.right.parent===n;}
    function semi(n){return real(n?.getLastToken(file),K.SemicolonToken,";")&&n.getLastToken(file).end===n.end;}
    if(!st||!ts.isVariableStatement(st)||st.parent!==file||st.modifiers?.length!==1||!real(st.modifiers[0],K.ExportKeyword,"export")||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||model.name!==d.name.text||d.type||d.exclamationToken||!arrow||!ts.isArrowFunction(arrow)||arrow.parent!==d||arrow.modifiers?.length||arrow.typeParameters?.length!==1||arrow.typeParameters.hasTrailingComma||arrow.parameters.length!==1||arrow.parameters.hasTrailingComma||!arrow.type||!ts.isBlock(arrow.body)||file.parseDiagnostics?.length||dx(st,arrow.body.getStart(file)).length||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||!mapped(arrow,lambda)||lambda.params?.length!==1||lambda.body?.length!==5||lambda.typeParams?.length!==1||lambda.typeBounds||containsOpaque(lambda)||checker.getContextualType(arrow)!==undefined||!block(arrow.body,lambda.body))return null;
    const tp=arrow.typeParameters[0],p=arrow.parameters[0],pm=lambda.params[0],pt=p.type,ret=arrow.type,arr=pt?.typeName&&checker.getSymbolAtLocation(pt.typeName),u=pt?.typeArguments?.[0],part=u?.types?.[0],partial=part?.typeName&&checker.getSymbolAtLocation(part.typeName);
    const ac=arrow.getChildren(file),dc=d.getChildren(file),lc=list.getChildren(file),sc=st.getChildren(file),pc=p.getChildren(file);
    if(sc.length!==3||sc[0].kind!==K.SyntaxList||sc[0].getChildren(file).length!==1||sc[0].getChildren(file)[0]!==st.modifiers[0]||sc[1]!==list||!semi(st)||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==arrow||ac.length!==10||!real(ac[0],K.LessThanToken,"<")||ac[1].kind!==K.SyntaxList||ac[1].getChildren(file).length!==1||ac[1].getChildren(file)[0]!==tp||!real(ac[2],K.GreaterThanToken,">")||!real(ac[3],K.OpenParenToken,"(")||ac[4].kind!==K.SyntaxList||ac[4].getChildren(file).length!==1||ac[4].getChildren(file)[0]!==p||!real(ac[5],K.CloseParenToken,")")||!real(ac[6],K.ColonToken,":")||ac[7]!==ret||ac[8]!==arrow.equalsGreaterThanToken||!real(ac[8],K.EqualsGreaterThanToken,"=>")||ac[9]!==arrow.body||!selected(tp.name,tp)||tp.constraint||tp.default||tp.modifiers?.length||!selected(p.name,p)||p.name.text==="this"||p.modifiers?.length||p.questionToken||p.initializer||!real(p.dotDotDotToken,K.DotDotDotToken,"...")||!pt||pc.length!==4||pc[0]!==p.dotDotDotToken||pc[1]!==p.name||!real(pc[2],K.ColonToken,":")||pc[3]!==pt||!mapped(p,pm)||pm.name!==p.name.text||pm.rest!==true||lambda.typeParams[0]!==tp.name.text||lambda.returns!==tp.name.text)return null;
    actualExpressionComments??=compilerComments(file);if(actualExpressionComments.some(c=>c.pos<st.end&&st.getStart(file)<c.end))return null;
    function ownType(n){return !!n&&ts.isTypeReferenceNode(n)&&!n.typeArguments&&selected(n.typeName,tp);}
    function generic(n,name,sym){return !!n&&ts.isTypeReferenceNode(n)&&strictIdentifier(n.typeName)&&n.typeName.text===name&&checker.getSymbolAtLocation(n.typeName)===sym&&n.typeArguments?.length===1&&!n.typeArguments.hasTrailingComma;}
    if(!lib(arr,"Array",arrayDs)||!lib(partial,"Partial",[[L,K.TypeAliasDeclaration,73752,73801]])||checker.resolveName("Partial",arrow,ts.SymbolFlags.Type,false)!==partial||!generic(pt,"Array",arr)||!u||!ts.isUnionTypeNode(u)||u.types.length!==2||!generic(part,"Partial",partial)||!ownType(part.typeArguments[0])||!real(u.types[1],K.UndefinedKeyword,"undefined")||!ownType(ret)||!mapped(pt,pm.type)||pm.type.kind!=="ts.generic"||pm.type.name!=="Array"||pm.type.args?.length!==1||pm.type.args[0]?.kind!=="ts.union"||pm.type.args[0].types?.length!==2||pm.type.args[0].types[0]?.kind!=="ts.generic"||pm.type.args[0].types[0].name!=="Partial"||pm.type.args[0].types[0].args?.length!==1||pm.type.args[0].types[0].args[0]!==tp.name.text||pm.type.args[0].types[1]?.kind!=="ts.undefined")return null;
    const sig=checker.getSignatureFromDeclaration(arrow),sigs=checker.getSignaturesOfType(typeOf(arrow),ts.SignatureKind.Call);if(sigs.length!==1||sigs[0]!==sig||sig?.declaration!==arrow||sig.parameters.length!==1||sig.parameters[0].valueDeclaration!==p||sig.typeParameters?.length!==1||sig.typeParameters[0]!==typeOf(tp.name)||checker.getReturnTypeOfSignature(sig)!==typeOf(tp.name)||typeOf(ret)!==typeOf(tp.name))return null;
    const [s0,s1,s2,loop,returnStmt]=arrow.body.statements,[m0,m1,m2,lm,rm]=lambda.body;
    function decl(s,w,typed){const l=s?.declarationList,q=l?.declarations?.[0];if(!s||!ts.isVariableStatement(s)||s.modifiers?.length||!l||l.getFirstToken(file).kind!==K.LetKeyword||l.declarations.length!==1||!q||!selected(q.name,q)||q.exclamationToken||!semi(s)||!q.initializer||!ts.isObjectLiteralExpression(q.initializer)||q.initializer.properties.length||(typed?!q.type||!real(q.type,K.AnyKeyword,"any"):!!q.type))return null;return w?.op==="define"&&w.kind==="variable"&&w.name===q.name.text&&mapped(s,w)&&w.init?.kind==="map"&&w.init.entries?.length===0&&mapped(q.initializer,w.init)&&(typed?w.type?.kind==="ts.any":w.type===undefined)?q:null;}
    const acc=decl(s0,m0,true),heads=decl(s1,m1,false),hooks=decl(s2,m2,false);if(!acc||!heads||!hooks)return null;
    function loopDecl(n,mode){const l=n?.initializer,q=l?.declarations?.[0],z=n?.getChildren(file);return n&&ts.isForOfStatement(n)&&!n.awaitModifier&&l&&ts.isVariableDeclarationList(l)&&l.getFirstToken(file).kind===mode&&l.declarations.length===1&&q&&!q.type&&!q.initializer&&!q.exclamationToken&&z.length===7&&real(z[0],K.ForKeyword,"for")&&real(z[1],K.OpenParenToken,"(")&&z[2]===l&&real(z[3],K.OfKeyword,"of")&&z[4]===n.expression&&real(z[5],K.CloseParenToken,")")&&z[6]===n.statement?q:null;}
    const src=loopDecl(loop,K.ConstKeyword);if(!src||!selected(src.name,src)||lm.op!=="for"||lm.name!==src.name.text||!ref(loop.expression,lm.iterable,p)||lm.body?.length!==1||!block(loop.statement,lm.body)||!ts.isReturnStatement(returnStmt)||!semi(returnStmt)||rm.op!=="return"||!ref(returnStmt.expression,rm.value,acc))return null;
    function ifSite(n,w,thenCount,hasElse){if(!n||!ts.isIfStatement(n)||w?.op!=="if"||!mapped(n,w)||!!n.elseStatement!==hasElse||w.then?.length!==thenCount||!block(n.thenStatement,w.then)||(!hasElse&&w.else!==null))return false;const z=n.getChildren(file);return z.length===(hasElse?7:5)&&real(z[0],K.IfKeyword,"if")&&real(z[1],K.OpenParenToken,"(")&&z[2]===n.expression&&real(z[3],K.CloseParenToken,")")&&z[4]===n.thenStatement&&(!hasElse||real(z[5],K.ElseKeyword,"else")&&z[6]===n.elseStatement);}
    const outer=loop.statement.statements[0],om=lm.body[0];if(!ifSite(outer,om,2,true)||om.else?.length!==1)return null;
    const inner=ts.isBlock(outer.elseStatement)?(block(outer.elseStatement,om.else)?outer.elseStatement.statements[0]:null):outer.elseStatement,im=om.else[0],reset=outer.thenStatement.statements[0],resetm=om.then[0];if(!ifSite(inner,im,3,false)||!ifSite(reset,resetm,1,false))return null;
    function arrayCall(n,w,b){if(!call(n,w,1)||!ref(n.arguments[0],w.args[0],b)||!member(n.expression,w.callee,null,"isArray")||globalValue(n.expression.expression,"Array",arrayDs,arrayCtor,[70873,70896])!==arr)return false;const ms=checker.getSymbolAtLocation(n.expression.name),ss=checker.getResolvedSignature(n);return lib(ms,"isArray",[[L,K.MethodSignature,70794,70826]])&&ss?.declaration===ms.declarations[0]&&ss.parameters.length===1&&checker.getReturnTypeOfSignature(ss)===checker.getBooleanType();}
    const un=reset.expression,um=resetm.condition;if(!arrayCall(outer.expression,om.condition,src)||!ts.isPrefixUnaryExpression(un)||un.operator!==K.ExclamationToken||!real(un.getFirstToken(file),K.ExclamationToken,"!")||um?.kind!=="unary"||um.op!=="not"||!mapped(un,um)||!arrayCall(one(un.operand),um.expr,acc))return null;
    function assign(n,w,b){const e=n?.expression;return n&&ts.isExpressionStatement(n)&&semi(n)&&binary(e,K.EqualsToken,"=")&&selected(e.left,b)&&w?.op==="assign"&&w.name===b.name.text&&mapped(n,w)?e.right:null;}
    const empty=assign(reset.thenStatement.statements[0],resetm.then[0],acc),spread=assign(outer.thenStatement.statements[1],om.then[1],acc),em=resetm.then[0].value,sm=om.then[1].value;if(!empty||!ts.isArrayLiteralExpression(empty)||empty.elements.length||em?.kind!=="list"||em.elements?.length!==0||!mapped(empty,em)||!spread||!ts.isArrayLiteralExpression(spread)||spread.elements.length!==2||spread.elements.hasTrailingComma||sm?.kind!=="list"||sm.elements?.length!==2||!mapped(spread,sm)||!spread.elements.every((x,i)=>ts.isSpreadElement(x)&&real(x.getFirstToken(file),K.DotDotDotToken,"...")&&sm.elements[i]?.kind==="ts.spread"&&mapped(x,sm.elements[i])&&ref(x.expression,sm.elements[i].expr,[acc,src][i])))return null;
    const predNode=inner.expression;if(!ts.isCallExpression(predNode)||!strictIdentifier(predNode.expression))return null;
    const pr=checker.getSymbolAtLocation(predNode.expression)?.declarations?.[0];
    if(!pr||!selected(predNode?.expression,pr))return null;
    const unresolved=ts.isImportSpecifier(pr);
    if(unresolved){const cl=pr.parent?.parent,decl=cl?.parent,from=decl?.moduleSpecifier,prior=ir.body.find(x=>origins.get(x)===decl);if(pr.propertyName||pr.isTypeOnly||!cl||!ts.isImportClause(cl)||cl.isTypeOnly||cl.name||!cl.namedBindings||!ts.isNamedImports(cl.namedBindings)||!decl||!ts.isImportDeclaration(decl)||decl.parent!==file||decl.end>st.getStart(file)||decl.attributes||decl.assertClause||!from||!ts.isStringLiteral(from)||prior?.op!=="import"||prior.style!=="named"||prior.typeOnly||prior.items?.length!==cl.namedBindings.elements.length||!cl.namedBindings.elements.every((x,i)=>strictIdentifier(x.name)&&!x.propertyName&&!x.isTypeOnly&&mapped(x,prior.items[i])&&prior.items[i].name===x.name.text&&prior.items[i].alias===null)||dx(decl).length!==1||dx(decl)[0].code!==2792||dx(decl)[0].start!==from.getStart(file)||dx(decl)[0].end!==from.end)return null;}
    else{if(!ts.isFunctionDeclaration(pr))return null;const prior=ir.body.find(x=>origins.get(x)===pr),pp=pr.parameters?.[0],t=pr.type,ps=checker.getSignatureFromDeclaration(pr);if(!ps||pr.parent!==file||pr.end>st.getStart(file)||!pr.body||pr.asteriskToken||pr.modifiers?.some(t=>t.kind!==K.ExportKeyword)||pr.typeParameters||pr.parameters.length!==1||!pp||!selected(pp.name,pp)||pp.initializer||pp.dotDotDotToken||pp.questionToken||!pp.type||!t||!ts.isTypePredicateNode(t)||t.assertsModifier||!selected(t.parameterName,pp)||checker.getTypePredicateOfSignature(ps)?.parameterIndex!==0||checker.getReturnTypeOfSignature(ps)!==checker.getBooleanType()||prior?.op!=="define"||prior.kind!=="function"||!mapped(pp,prior.params?.[0])||containsOpaque(prior)||dx(pr).length)return null;}
    function predicate(n,w,argument){if(!call(n,w,1)||!ref(n.expression,w.callee,pr)||!argument(n.arguments[0],w.args[0]))return false;const s=checker.getResolvedSignature(n);return unresolved?!!s&&!s.declaration&&!s.parameters.length&&any(checker.getReturnTypeOfSignature(s)):s?.declaration===pr&&s.parameters.length===1&&checker.getReturnTypeOfSignature(s)===checker.getBooleanType();}
    if(!predicate(inner.expression,im.condition,(n,w)=>ref(n,w,src)))return null;
    const entries=inner.thenStatement.statements[0],enm=im.then[0],pair=loopDecl(entries,K.LetKeyword),pat=pair?.name,parts=pat?.elements,pm2=enm.pattern;if(!pair||!pat||!ts.isArrayBindingPattern(pat)||parts.length!==2||parts.hasTrailingComma||!parts.every(x=>ts.isBindingElement(x)&&!x.dotDotDotToken&&!x.initializer&&!x.propertyName&&selected(x.name,x))||new Set([d,p,acc,heads,hooks,src,...parts].map(x=>x.name.text)).size!==8||enm.op!=="ts.for_of"||enm.mode!=="let"||pm2?.kind!=="ts.array_pattern"||pm2.elements?.length!==2||!mapped(pat,pm2)||!parts.every((x,i)=>pm2.elements[i]?.kind==="ts.binding_element"&&mapped(x,pm2.elements[i])&&pm2.elements[i].target?.kind==="ts.binding_name"&&pm2.elements[i].target.name===x.name.text&&mapped(x.name,pm2.elements[i].target))||enm.body?.length!==2||!block(entries.statement,enm.body))return null;
    const [key,val]=parts,ec=entries.expression,ecm=enm.iterable;if(!call(ec,ecm,1)||!member(ec.expression,ecm.callee,null,"entries")||!globalValue(ec.expression.expression,"Object",objDs,objCtor,[9862,9887])||!ref(ec.arguments[0],ecm.args[0],src))return null;
    const es=checker.getResolvedSignature(ec),ed=es?.declaration;if(!ed||ed.getSourceFile().fileName!=="lib.es2017.object.d.ts"||ed.kind!==K.MethodSignature||ed.getStart()!==1731||ed.end!==1796)return null;
    const rec=entries.statement.statements[0],recm=enm.body[0];if(!ifSite(rec,recm,1,false))return null;const c=one(rec.expression),cm=recm.condition,inc=one(c?.right),inm=cm?.right;if(!binary(c,K.AmpersandAmpersandToken,"&&")||cm?.kind!=="binary"||cm.op!=="and"||!mapped(c,cm)||!predicate(c.left,cm.left,(n,w)=>ref(n,w,val))||!binary(inc,K.InKeyword,"in")||inm?.kind!=="ts.in"||!mapped(inc,inm)||!ref(inc.left,inm.left,key)||!ref(inc.right,inm.right,acc))return null;
    const rc=assign(rec.thenStatement.statements[0],recm.then[0],val),rcm=recm.then[0].value,ix=rc?.arguments?.[0],ixm=rcm?.args?.[0];if(!call(rc,rcm,2)||!ref(rc.expression,rcm.callee,d)||!ix||!ts.isElementAccessExpression(ix)||ix.questionDotToken||ts.isOptionalChain(ix)||ixm?.kind!=="index"||!mapped(ix,ixm)||!ref(ix.expression,ixm.target,acc)||!ref(ix.argumentExpression,ixm.index,key)||!ref(rc.arguments[1],rcm.args[1],val)||checker.getResolvedSignature(rc)?.declaration!==arrow)return null;
    const ob=assign(entries.statement.statements[1],enm.body[1],acc),obm=enm.body[1].value,props=ob?.properties;if(!ob||!ts.isObjectLiteralExpression(ob)||props.length!==2||props.hasTrailingComma||!ts.isSpreadAssignment(props[0])||!ts.isPropertyAssignment(props[1])||!ts.isComputedPropertyName(props[1].name)||obm?.kind!=="ts.object"||obm.properties?.length!==2||!mapped(ob,obm)||obm.properties[0].property!=="spread"||!ref(props[0].expression,obm.properties[0].value,acc)||obm.properties[1].property!=="computed"||!ref(props[1].name.expression,obm.properties[1].key,key)||!ref(props[1].initializer,obm.properties[1].value,val))return null;
    function cap(n,w,name){const g=n?.expression,a=g?.expression;if(!n||!ts.isPropertyAccessExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||!real(n.name,K.Identifier,name)||!g||!ts.isParenthesizedExpression(g)||one(g)!==a||!a||!ts.isAsExpression(a)||!real(a.type,K.AnyKeyword,"any")||w?.kind!=="ts.chain"||!mapped(n,w)||w.base?.kind!=="ts.as"||!mapped(a,w.base)||w.base.annotation?.type?.kind!=="ts.any"||!ref(a.expression,w.base.expr,src)||w.segments?.length!==1||w.segments[0].segment!=="property"||w.segments[0].name!==name||w.segments[0].optional!==false)return false;return true;}
    const helpers=[];
    function mergeBranch(n,w,local,name){if(!ifSite(n,w,2,false)||!predicate(n.expression,w.condition,(a,b)=>cap(a,b,name)))return false;const c=assign(n.thenStatement.statements[0],w.then[0],local),v=w.then[0].value;if(!call(c,v,2)||!ref(c.arguments[0],v.args[0],local)||!cap(c.arguments[1],v.args[1],name))return false;const b=checker.getSymbolAtLocation(c.expression)?.declarations?.[0],s=checker.getResolvedSignature(c);if(!b||!ref(c.expression,v.callee,b))return false;let fn,prior;if(ts.isFunctionDeclaration(b)){fn=b;prior=ir.body.find(x=>mapped(b,x));if(prior?.op!=="define"||prior.kind!=="function"||b.parent!==file||b.end>st.getStart(file)||!b.body||b.asteriskToken)return false;}else if(ts.isVariableDeclaration(b)){const host=b.parent?.parent;fn=one(b.initializer);prior=ir.body.find(x=>mapped(host,x));if(!fn||!ts.isArrowFunction(fn)||!host||host.parent!==file||host.end>st.getStart(file)||prior?.op!=="define"||prior.kind!=="constant"||!mapped(fn,prior.init)||b.type||b.exclamationToken||!(b.parent.flags&ts.NodeFlags.Const)||b.parent.declarations.length!==1)return false;}else return false;
      if(fn.modifiers?.some(t=>t.kind!==K.ExportKeyword)||fn.parameters.length!==2||!fn.parameters.every(x=>selected(x.name,x))||s?.declaration!==fn||s.parameters.length!==2||containsOpaque(ts.isFunctionDeclaration(fn)?prior:prior.init)||dx(fn,fn.body?.getStart(file)??fn.end).length)return false;helpers.push(b);
      const ss=n.thenStatement.statements[1],set=ss.expression,sw=w.then[1];return ts.isExpressionStatement(ss)&&semi(ss)&&binary(set,K.EqualsToken,"=")&&sw?.op==="set"&&mapped(ss,sw)&&member(set.left,sw.target,acc,name)&&ref(set.right,sw.value,local);
    }
    if(!mergeBranch(inner.thenStatement.statements[1],im.then[1],hooks,"hooks")||!mergeBranch(inner.thenStatement.statements[2],im.then[2],heads,"headers")||helpers[0]===helpers[1]||helpers.includes(pr))return null;
    const bodyDx=dx(st);if(unresolved){if(bodyDx.length!==2||![[2769,ec.arguments[0]],[2345,rc.arguments[1]]].every(([code,n])=>bodyDx.filter(x=>x.code===code&&x.start===n.getStart(file)&&x.end===n.end).length===1))return null;}else if(bodyDx.length)return null;
    const typeNames=new Set(["Array","ArrayConstructor","Object","ObjectConstructor","Partial"]),valueNames=new Set(["Array","Object"]);
    function conflicting(statements,global=false){const bad=(id,names)=>!!id&&ts.isIdentifier(id)&&names.has(id.text)&&(global||diagnosedName(id)||diagnostics.some(d=>d.code===2567&&d.start===id.getStart(file)&&d.end===id.end));return statements.some(s=>{if(ts.isModuleDeclaration(s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&ts.isModuleBlock(s.body))return conflicting(s.body.statements,true);if(ts.isModuleDeclaration(s))return global&&strictIdentifier(s.name)&&(typeNames.has(s.name.text)||valueNames.has(s.name.text))&&diagnosedName(s.name);if(ts.isTypeAliasDeclaration(s)||ts.isInterfaceDeclaration(s))return bad(s.name,typeNames);if(ts.isClassDeclaration(s)||ts.isEnumDeclaration(s))return bad(s.name,typeNames)||bad(s.name,valueNames);if(ts.isVariableStatement(s))return s.declarationList.declarations.some(d=>bindingNames(d.name).some(id=>bad(id,valueNames)));if(ts.isFunctionDeclaration(s))return bad(s.name,valueNames);if(ts.isImportDeclaration(s)){const cl=s.importClause,b=cl?.namedBindings,badImport=id=>bad(id,typeNames)||bad(id,valueNames);return !!cl&&(badImport(cl.name)||!!b&&(ts.isNamespaceImport(b)?badImport(b.name):b.elements.some(e=>badImport(e.name))));}if(ts.isImportEqualsDeclaration(s))return bad(s.name,typeNames)||bad(s.name,valueNames);return false;});}
    if(conflicting(file.statements))return null;
    // The existing owner proof already checks the selected genuine Array
    // method and exact own accumulator reference. The new operand facet
    // additionally requires the real immediate bare compiler child.
    const uc=un.getChildren(file),bareUnary=genericRestBlockUnaryOperandMode&&ts.isCallExpression(un.operand)&&un.operand.parent===un&&uc.length===2&&real(uc[0],K.ExclamationToken,"!")&&uc[1]===un.operand&&typeOf(un)===checker.getBooleanType()&&typeOf(un.operand)===checker.getBooleanType()?um:null;
    // The existing owner has already proved the exact recursive IF,
    // selected predicate, own tuple binders and accumulator. In the actual
    // unresolved-import lane both the call and AND are compiler error-any;
    // never infer a predicate declaration or normalize its diagnostics.
    const bool=checker.getBooleanType(),err=t=>t?.flags===ts.TypeFlags.Any&&t.intrinsicName==="error",predSig=checker.getResolvedSignature(c.left);
    const compoundProof=genericRestBlockCompoundConditionMode&&typeOf(inc)===bool&&typeOf(inc.left).flags===ts.TypeFlags.String&&typeOf(inc.right).flags===ts.TypeFlags.Any&&typeOf(c.left.arguments[0]).flags===ts.TypeFlags.Unknown&&(unresolved?!!predSig&&!predSig.declaration&&!predSig.parameters.length&&err(checker.getReturnTypeOfSignature(predSig))&&err(typeOf(c.left))&&err(typeOf(c)):predSig?.declaration===pr&&predSig.parameters.length===1&&checker.getReturnTypeOfSignature(predSig)===bool&&typeOf(c.left)===bool&&typeOf(c)===bool);
    const bareAnd=compoundProof&&rec.expression===c&&c.parent===rec?cm:null;
    const bareIn=compoundProof&&c.right===inc&&inc.parent===c?inm:null;
    return {lambda,bareUnary,bareAnd,bareIn,outer,om,inner,im};
  }
  function strictTypedDefaultBlockArrowSite(ir,model){
    if(!typedDefaultBlockArrowMode||model?.op!=="define"||model.kind!=="constant"||model.modifiers?.export!==true||model.type!==undefined)return null;
    const st=origins.get(model),lambda=model.init,list=st?.declarationList,d=list?.declarations?.[0],arrow=d?.initializer;
    const real=(n,k,s)=>n?.kind===k&&n.getText(file)===s;
    const selected=(n,d)=>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d;
    const dx=(n,end=n.end)=>diagnostics.filter(x=>x.start<end&&n.getStart(file)<x.end),typeOf=n=>checker.getTypeAtLocation(n),error=t=>t?.flags===ts.TypeFlags.Any&&t.intrinsicName==="error",any=t=>t?.flags===ts.TypeFlags.Any;
    function one(n){if(!n)return null;if(!ts.isParenthesizedExpression(n))return {node:n,grouped:false};const c=n.getChildren(file);return c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===n.expression&&n.expression.parent===n&&real(c[2],K.CloseParenToken,")")&&c[2].end===n.end&&!ts.isParenthesizedExpression(n.expression)?{node:n.expression,grouped:true}:null;}
    function ref(n,w,b){return selected(n,b)&&w?.kind==="ref"&&w.name===b.name.text&&origins.get(w)===n;}
    function block(n,models){if(!n||!ts.isBlock(n)||!Array.isArray(models)||n.statements.length!==models.length||!models.every((m,i)=>origins.get(m)===n.statements[i]&&n.statements[i].parent===n))return false;const t=n.getChildren(file),l=t[1]?.getChildren(file);return t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[0].end===n.statements.pos&&t[1].kind===K.SyntaxList&&t[1].pos===n.statements.pos&&t[1].end===n.statements.end&&l.length===models.length&&l.every((x,i)=>x===n.statements[i])&&real(t[2],K.CloseBraceToken,"}")&&t[2].end===n.end;}
    function tokenCall(n,count,kind=K.CallExpression){if(!n||n.kind!==kind||n.questionDotToken||ts.isOptionalChain(n)||n.typeArguments||n.arguments?.length!==count||n.arguments.hasTrailingComma)return false;const c=n.getChildren(file),i=kind===K.NewExpression?1:0,l=c[i+2]?.getChildren(file);return c.length===i+4&&(!i||real(c[0],K.NewKeyword,"new"))&&c[i]===n.expression&&real(c[i+1],K.OpenParenToken,"(")&&c[i+2].kind===K.SyntaxList&&l.length===Math.max(0,2*count-1)&&l.every((x,j)=>j%2?real(x,K.CommaToken,","):x===n.arguments[j/2]&&x.parent===n)&&real(c[i+3],K.CloseParenToken,")")&&c[i+3].end===n.end;}
    function bin(n,w,k,spell,op){if(!n||!ts.isBinaryExpression(n)||!real(n.operatorToken,k,spell)||n.left.parent!==n||n.right.parent!==n||w?.kind!=="binary"||w.op!==op||origins.get(w)!==n)return false;const z=n.getChildren(file);return z.length===3&&z[0]===n.left&&z[1]===n.operatorToken&&z[2]===n.right;}
    function member(n,w,name,b){if(!n||!ts.isPropertyAccessExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||!real(n.name,K.Identifier,name)||w?.kind!=="member"||origins.get(w)!==n||!strictIdentifier(n.expression)||w.parts?.length!==2||w.parts[0]!==n.expression.text||w.parts[1]!==name||b&&!selected(n.expression,b))return false;const z=n.getChildren(file);return z.length===3&&z[0]===n.expression&&real(z[1],K.DotToken,".")&&z[2]===n.name;}
    function constDecl(s,w){const l=s?.declarationList,q=l?.declarations?.[0],z=s?.getChildren(file),lc=l?.getChildren(file),dc=q?.getChildren(file);return !!q&&ts.isVariableStatement(s)&&!s.modifiers?.length&&l.parent===s&&!!(l.flags&ts.NodeFlags.Const)&&l.declarations.length===1&&q.parent===l&&!q.type&&!q.exclamationToken&&q.initializer&&selected(q.name,q)&&z.length===2&&z[0]===l&&real(z[1],K.SemicolonToken,";")&&z[1].end===s.end&&lc.length===2&&real(lc[0],K.ConstKeyword,"const")&&lc[1].kind===K.SyntaxList&&lc[1].getChildren(file).length===1&&lc[1].getChildren(file)[0]===q&&dc.length===3&&dc[0]===q.name&&real(dc[1],K.EqualsToken,"=")&&dc[2]===q.initializer&&w?.op==="define"&&w.kind==="constant"&&w.name===q.name.text&&origins.get(w)===s&&w.type===undefined?q:null;}
    if(!st||!ts.isVariableStatement(st)||st.parent!==file||st.modifiers?.length!==1||!real(st.modifiers[0],K.ExportKeyword,"export")||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||model.name!==d.name.text||d.type||d.exclamationToken||!arrow||!ts.isArrowFunction(arrow)||arrow.parent!==d||arrow.modifiers?.length||arrow.typeParameters||arrow.parameters.length!==2||arrow.parameters.hasTrailingComma||arrow.type||!ts.isBlock(arrow.body)||file.parseDiagnostics?.length||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||origins.get(lambda)!==arrow||lambda.params?.length!==2||lambda.body?.length!==5||lambda.returns!==null||lambda.typeParams||lambda.typeBounds||containsOpaque(lambda)||checker.getContextualType(arrow)!==undefined||!block(arrow.body,lambda.body))return null;
    const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file),ac=arrow.getChildren(file),[p0,p1]=arrow.parameters,pl=ac[1]?.getChildren(file);
    if(sc.length!==3||sc[0].kind!==K.SyntaxList||sc[0].getChildren(file).length!==1||sc[0].getChildren(file)[0]!==st.modifiers[0]||sc[1]!==list||!real(sc[2],K.SemicolonToken,";")||sc[2].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==arrow||ac.length!==5||!real(ac[0],K.OpenParenToken,"(")||ac[0].end!==arrow.parameters.pos||ac[1].kind!==K.SyntaxList||pl.length!==3||pl[0]!==p0||!real(pl[1],K.CommaToken,",")||pl[2]!==p1||!real(ac[2],K.CloseParenToken,")")||ac[3]!==arrow.equalsGreaterThanToken||!real(ac[3],K.EqualsGreaterThanToken,"=>")||ac[4]!==arrow.body||p0.name.text===p1.name.text)return null;
    actualExpressionComments??=compilerComments(file);if(actualExpressionComments.some(c=>c.pos<st.end&&st.getStart(file)<c.end))return null;
    const ptype=p0.type,td=ptype?.typeName&&checker.getSymbolAtLocation(ptype.typeName)?.declarations?.[0],tn=ptype?.typeName?.text;if(!td||!tn||!selected(ptype.typeName,td))return null;
    function param(p,w){if(!p||p.parent!==arrow||!selected(p.name,p)||p.name.text==="this"||p.modifiers?.length||p.dotDotDotToken||p.questionToken||!p.type||!ts.isTypeReferenceNode(p.type)||p.type.typeArguments||!selected(p.type.typeName,td)||!p.initializer||!ts.isObjectLiteralExpression(p.initializer)||p.initializer.properties.length||w?.name!==p.name.text||w.type!==tn||origins.get(w)!==p||w.default?.kind!=="map"||w.default.entries?.length!==0||origins.get(w.default)!==p.initializer)return false;const z=p.getChildren(file),b=p.initializer.getChildren(file);return z.length===5&&z[0]===p.name&&real(z[1],K.ColonToken,":")&&z[2]===p.type&&real(z[3],K.EqualsToken,"=")&&z[4]===p.initializer&&b.length===3&&real(b[0],K.OpenBraceToken,"{")&&b[1].kind===K.SyntaxList&&!b[1].getChildren(file).length&&real(b[2],K.CloseBraceToken,"}");}
    if(!param(p0,lambda.params[0])||!param(p1,lambda.params[1]))return null;
    const signatures=checker.getSignaturesOfType(typeOf(arrow),ts.SignatureKind.Call),sig=checker.getSignatureFromDeclaration(arrow);if(signatures.length!==1||signatures[0]!==sig||sig?.declaration!==arrow||sig.parameters.length!==2||sig.parameters.some((p,i)=>p.valueDeclaration!==arrow.parameters[i]))return null;
    const unresolved=ts.isImportSpecifier(td);
    if(unresolved){const cl=td.parent?.parent,decl=cl?.parent,from=decl?.moduleSpecifier,im=ir.body.find(x=>origins.get(x)===decl);if(td.propertyName||td.isTypeOnly||!cl||!ts.isImportClause(cl)||!cl.isTypeOnly||cl.name||!cl.namedBindings||!ts.isNamedImports(cl.namedBindings)||!decl||!ts.isImportDeclaration(decl)||decl.parent!==file||decl.end>st.getStart(file)||decl.attributes||decl.assertClause||!from||!ts.isStringLiteral(from)||im?.op!=="import"||im.style!=="named"||im.typeOnly!==true||im.items?.length!==cl.namedBindings.elements.length||!cl.namedBindings.elements.every((x,i)=>strictIdentifier(x.name)&&!x.propertyName&&!x.isTypeOnly&&origins.get(im.items[i])===x&&im.items[i].name===x.name.text&&im.items[i].alias===null)||!error(typeOf(p0.type))||!error(typeOf(p1.type))||!any(checker.getReturnTypeOfSignature(sig)))return null;const ds=dx(decl);if(ds.length!==1||ds[0].code!==2792||ds[0].start!==from.getStart(file)||ds[0].end!==from.end)return null;}
    else{const mt=ir.body.find(x=>origins.get(x)===td);if(!ts.isTypeAliasDeclaration(td)||td.parent!==file||td.end>st.getStart(file)||td.typeParameters||td.modifiers?.length||!ts.isUnionTypeNode(td.type)||td.type.types.length!==2||mt?.op!=="ts.type_alias"||mt.name!==tn||mt.type?.kind!=="ts.union"||origins.get(mt.type)!==td.type||containsOpaque(mt)||dx(td).length||typeOf(p0.type)!==typeOf(td.name)||typeOf(p1.type)!==typeOf(td.name))return null;}
    const [s0,s1,s2,loop,ret]=arrow.body.statements,[m0,m1,m2,lm,rm]=lambda.body,result=constDecl(s0,m0),flag=constDecl(s1,m1),src=constDecl(s2,m2);
    if(!result||!flag||!src||new Set([p0,p1,result,flag,src].map(x=>x.name.text)).size!==5||!ts.isForOfStatement(loop)||loop.awaitModifier||!ts.isReturnStatement(ret)||!ret.expression||rm.op!=="return"||!ref(ret.expression,rm.value,result))return null;
    const rtc=ret.getChildren(file);if(rtc.length!==3||!real(rtc[0],K.ReturnKeyword,"return")||rtc[1]!==ret.expression||!real(rtc[2],K.SemicolonToken,";")||rtc[2].end!==ret.end||!/^[ \t]*$/u.test(source.slice(rtc[0].end,ret.expression.getStart(file))))return null;
    const headers=[],requests=[],constructs=[],calls=[],unknownDx=[],bareAssertionArgs=[];let provenGlobal;
    function hdr(n,w){if(!member(n,w,"Headers")||!real(n.expression,K.Identifier,"globalThis"))return false;const glob=checker.getSymbolAtLocation(n.expression);if(!glob||glob.name!=="globalThis"||glob.declarations?.length||checker.resolveName("globalThis",arrow,ts.SymbolFlags.Value,false)!==glob)return false;headers.push(n);unknownDx.push([7017,n.name]);return true;}
    function construct(q,w,p){const n=q.initializer,ag=one(n.arguments?.[0]),a=ag?.node,o=a?.type?.objectType,ix=a?.type?.indexType,t=w?.args?.[0]?.annotation?.type,z=a?.getChildren(file);if(!tokenCall(n,1,K.NewExpression)||w?.kind!=="ts.new"||origins.get(w)!==n||w.parens!==true||w.args?.length!==1||!hdr(n.expression,w.target)||!a||!ts.isAsExpression(a)||z.length!==3||z[0]!==a.expression||!real(z[1],K.AsKeyword,"as")||z[2]!==a.type||w.args[0]?.kind!=="ts.as"||origins.get(w.args[0])!==a||!ref(a.expression,w.args[0].expr,p)||!ts.isIndexedAccessTypeNode(a.type)||!o||!ts.isTypeReferenceNode(o)||!real(o.typeName,K.Identifier,"RequestInit")||o.typeArguments||!ix||!ts.isLiteralTypeNode(ix)||!ts.isStringLiteral(ix.literal)||ix.literal.text!=="headers"||!['\"headers\"',"'headers'"].includes(ix.literal.getText(file))||t?.kind!=="ts.indexed"||t.object!=="RequestInit"||t.index?.kind!=="ts.literal"||t.index.form!=="string"||t.index.text!==ix.getText(file)||origins.get(t)!==a.type||origins.get(t.index)!==ix)return false;const tc=a.type.getChildren(file);if(tc.length!==4||tc[0]!==o||!real(tc[1],K.OpenBracketToken,"[")||tc[2]!==ix||!real(tc[3],K.CloseBracketToken,"]"))return false;requests.push(o.typeName);unknownDx.push([2304,o.typeName]);constructs.push(n);if(constructorAssertionArgumentMode&&!ag.grouped&&a.parent===n)bareAssertionArgs.push({model:w.args[0],node:a});return true;}
    if(!construct(result,m0.init,p0)||!construct(src,m2.init,p1))return null;
    const fg=one(flag.initializer),f=fg?.node,fm=m1.init,fc=f?.getChildren(file);if(!f||!ts.isBinaryExpression(f)||!real(f.operatorToken,K.InstanceOfKeyword,"instanceof")||fc.length!==3||fc[0]!==f.left||fc[1]!==f.operatorToken||fc[2]!==f.right||fm?.kind!=="ts.instanceof"||origins.get(fm)!==f||!ref(f.left,fm.left,p1)||!hdr(f.right,fm.right)||typeOf(f)!==checker.getBooleanType())return null;
    const dl=loop.initializer,local=dl?.declarations?.[0],pat=local?.name,ib=loop.statement,iff=ib?.statements?.[0],im=lm?.body?.[0],pm=lm?.pattern,args=pat?.elements;
    if(!dl||!ts.isVariableDeclarationList(dl)||!(dl.flags&ts.NodeFlags.Const)||dl.declarations.length!==1||!local||local.initializer||local.type||local.exclamationToken||!pat||!ts.isArrayBindingPattern(pat)||args.length!==2||args.hasTrailingComma||!args.every(a=>ts.isBindingElement(a)&&!a.dotDotDotToken&&!a.initializer&&!a.propertyName&&selected(a.name,a))||new Set([p0,p1,result,flag,src,...args].map(x=>x.name.text)).size!==7||lm?.op!=="ts.for_of"||lm.mode!=="const"||pm?.kind!=="ts.array_pattern"||pm.elements?.length!==2||origins.get(pm)!==pat||!args.every((a,i)=>pm.elements[i]?.kind==="ts.binding_element"&&origins.get(pm.elements[i])===a&&pm.elements[i].target?.kind==="ts.binding_name"&&pm.elements[i].target.name===a.name.text&&origins.get(pm.elements[i].target)===a.name)||lm.body?.length!==1||!block(ib,lm.body)||!iff||!ts.isIfStatement(iff)||!iff.elseStatement||im?.op!=="if"||im.then?.length!==1||im.else?.length!==1||!block(iff.thenStatement,im.then)||!block(iff.elseStatement,im.else))return null;
    const fl=loop.getChildren(file),dt=dl.getChildren(file),pt=pat.getChildren(file),ps=pt[1]?.getChildren(file),it=iff.getChildren(file);if(fl.length!==7||!real(fl[0],K.ForKeyword,"for")||!real(fl[1],K.OpenParenToken,"(")||fl[2]!==dl||!real(fl[3],K.OfKeyword,"of")||fl[4]!==loop.expression||!real(fl[5],K.CloseParenToken,")")||fl[6]!==ib||dt.length!==2||!real(dt[0],K.ConstKeyword,"const")||dt[1].kind!==K.SyntaxList||dt[1].getChildren(file).length!==1||dt[1].getChildren(file)[0]!==local||pt.length!==3||!real(pt[0],K.OpenBracketToken,"[")||pt[1].kind!==K.SyntaxList||ps.length!==3||ps[0]!==args[0]||!real(ps[1],K.CommaToken,",")||ps[2]!==args[1]||!real(pt[2],K.CloseBracketToken,"]")||it.length!==7||!real(it[0],K.IfKeyword,"if")||!real(it[1],K.OpenParenToken,"(")||it[2]!==iff.expression||!real(it[3],K.CloseParenToken,")")||it[4]!==iff.thenStatement||!real(it[5],K.ElseKeyword,"else")||it[6]!==iff.elseStatement)return null;
    const e=loop.expression,em=lm.iterable;if(!tokenCall(e,0)||em?.kind!=="call"||origins.get(em)!==e||em.args?.length!==0||!member(e.expression,em.callee,"entries",src))return null;calls.push(e);
    const cg=one(iff.expression),c=cg?.node,cm=im.condition;if(!bin(c,cm,K.BarBarToken,"||","or"))return null;const lg=one(c.left),o=lg?.node,om=cm.left;if(!lg?.grouped||!bin(o,om,K.AmpersandAmpersandToken,"&&","and")||!ref(o.left,om.left,flag))return null;
    const leg=one(o.right),reg=one(c.right),l=leg?.node,r=reg?.node;if(!bin(l,om.right,K.EqualsEqualsEqualsToken,"===","==")||!ref(l.left,om.right.left,args[1])||!ts.isStringLiteral(l.right)||l.right.text!=="undefined"||om.right.right?.kind!=="literal"||om.right.right.type!=="string"||om.right.right.value!=="undefined"||origins.get(om.right.right)!==l.right||!bin(r,cm.right,K.EqualsEqualsEqualsToken,"===","==")||!ref(r.left,cm.right.left,args[1])||!real(r.right,K.Identifier,"undefined")||cm.right.right?.kind!=="ref"||cm.right.right.name!=="undefined"||origins.get(cm.right.right)!==r.right||typeOf(r.right).flags!==ts.TypeFlags.Undefined)return null;
    const us=checker.getSymbolAtLocation(r.right);if(!us||us.declarations?.length||checker.resolveName("undefined",r.right,ts.SymbolFlags.Value,false)!==us)return null;
    function branch(s,w,name,bs){const z=s?.getChildren(file),c=s?.expression;if(!s||!ts.isExpressionStatement(s)||z.length!==2||z[0]!==c||!real(z[1],K.SemicolonToken,";")||z[1].end!==s.end||w?.op!=="call"||!tokenCall(c,bs.length)||!member(c.expression,w.callee,name,result)||w.args?.length!==bs.length||!bs.every((b,i)=>ref(c.arguments[i],w.args[i],b)))return false;calls.push(c);return true;}
    if(!branch(iff.thenStatement.statements[0],im.then[0],"delete",[args[0]])||!branch(iff.elseStatement.statements[0],im.else[0],"set",args))return null;
    // Prove the actual unresolved diagnostic or concrete prior ambient shape.
    if(unresolved){if(headers.some(n=>checker.getSymbolAtLocation(n.name)||!any(typeOf(n)))||requests.some(n=>checker.getSymbolAtLocation(n)?.declarations?.length)||checker.resolveName("Headers",arrow,ts.SymbolFlags.Value|ts.SymbolFlags.Type,false)||checker.resolveName("RequestInit",arrow,ts.SymbolFlags.Type,false)||constructs.concat(calls).some(n=>{const s=checker.getResolvedSignature(n);return !s||s.declaration||s.parameters.length||!any(checker.getReturnTypeOfSignature(s));}))return null;const ds=dx(st);if(ds.length!==unknownDx.length||!unknownDx.every(([code,n])=>ds.filter(x=>x.code===code&&x.start===n.getStart(file)&&x.end===n.end).length===1))return null;}
    else{
      const hs=checker.getSymbolAtLocation(headers[0].name),vd=hs?.valueDeclaration,hi=hs?.declarations?.find(x=>ts.isInterfaceDeclaration(x)),rs=checker.getSymbolAtLocation(requests[0]),ri=rs?.declarations?.[0],vl=vd?.parent,vs=vl?.parent,gb=vs?.parent,g=gb?.parent,prior=ir.body.find(x=>origins.get(x)===g),ct=vd?.type;
      if(!hs||hs.declarations?.length!==2||!vd||!ts.isVariableDeclaration(vd)||!hi||!ri||rs.declarations.length!==1||!ts.isInterfaceDeclaration(ri)||!vl||!ts.isVariableDeclarationList(vl)||vl.flags&(ts.NodeFlags.Let|ts.NodeFlags.Const)||vl.declarations.length!==1||!vs||!ts.isVariableStatement(vs)||vs.modifiers?.length||!gb||!ts.isModuleBlock(gb)||!g||!ts.isModuleDeclaration(g)||!(g.flags&ts.NodeFlags.GlobalAugmentation)||g.parent!==file||g.end>st.getStart(file)||gb.statements.length!==3||gb.statements[0]!==ri||gb.statements[1]!==hi||gb.statements[2]!==vs||prior?.op!=="opaque"||prior.syntax!=="ModuleDeclaration"||prior.text!==g.getText(file)||dx(g).length||dx(st).length||!ct||!ts.isTypeLiteralNode(ct)||ct.members.length!==1||!ts.isConstructSignatureDeclaration(ct.members[0])||vd.initializer||hi.typeParameters||hi.heritageClauses||ri.typeParameters||ri.heritageClauses||hi.members.length!==3||ri.members.length!==1||!ts.isPropertySignature(ri.members[0])||!real(ri.members[0].name,K.Identifier,"headers")||!ri.members[0].questionToken||!ri.members[0].type||!ts.isTypeReferenceNode(ri.members[0].type)||!selected(ri.members[0].type.typeName,td)||!headers.every(n=>checker.getSymbolAtLocation(n.name)===hs)||!requests.every(n=>checker.getSymbolAtLocation(n)===rs)||checker.resolveName("Headers",arrow,ts.SymbolFlags.Value,false)!==hs||checker.resolveName("Headers",arrow,ts.SymbolFlags.Type,false)!==hs||checker.resolveName("RequestInit",arrow,ts.SymbolFlags.Type,false)!==rs)return null;
      provenGlobal=g;
      const cs=ct.members[0],cp=cs.parameters[0],rt=checker.getDeclaredTypeOfSymbol(hs);if(cs.typeParameters||cs.parameters.length!==1||!cp||!selected(cp.name,cp)||!cp.questionToken||cp.dotDotDotToken||cp.initializer||!cp.type||!ts.isTypeReferenceNode(cp.type)||!selected(cp.type.typeName,td)||!cs.type||!ts.isTypeReferenceNode(cs.type)||checker.getSymbolAtLocation(cs.type.typeName)!==hs||!constructs.every(n=>checker.getResolvedSignature(n)?.declaration===cs&&checker.getReturnTypeOfSignature(checker.getResolvedSignature(n))===rt)||checker.getReturnTypeOfSignature(sig)!==rt)return null;
      const stringOrUndefined=t=>!!t&&ts.isUnionTypeNode(t)&&t.types.length===2&&real(t.types[0],K.StringKeyword,"string")&&real(t.types[1],K.UndefinedKeyword,"undefined");
      if(!calls.every((n,i)=>{const s=checker.getResolvedSignature(n),m=hi.members[i];if(!ts.isMethodSignature(m)||!real(m.name,K.Identifier,["entries","delete","set"][i])||m.questionToken||m.typeParameters||m.parameters.length!==i||!m.type||s?.declaration!==m||s.parameters.length!==i||!m.parameters.every((p,j)=>selected(p.name,p)&&!p.initializer&&!p.dotDotDotToken&&!p.questionToken&&!p.modifiers?.length&&p.type&&(j===0?real(p.type,K.StringKeyword,"string"):stringOrUndefined(p.type))))return false;if(i)return real(m.type,K.VoidKeyword,"void");const t=m.type,tuple=t.typeArguments?.[0],iter=t.typeName&&checker.getSymbolAtLocation(t.typeName);return ts.isTypeReferenceNode(t)&&real(t.typeName,K.Identifier,"IterableIterator")&&iter?.declarations?.length===1&&iter.declarations[0].getSourceFile().fileName==="lib.es2015.iterable.d.ts"&&t.typeArguments?.length===1&&tuple&&ts.isTupleTypeNode(tuple)&&tuple.elements.length===2&&real(tuple.elements[0],K.StringKeyword,"string")&&stringOrUndefined(tuple.elements[1]);}))return null;
      const [a,b]=td.type.types;if(!a||!ts.isTypeReferenceNode(a)||!real(a.typeName,K.Identifier,"Record")||a.typeArguments?.length!==2||!real(a.typeArguments[0],K.StringKeyword,"string")||!ts.isUnionTypeNode(a.typeArguments[1])||a.typeArguments[1].types.length!==2||!real(a.typeArguments[1].types[0],K.StringKeyword,"string")||!real(a.typeArguments[1].types[1],K.UndefinedKeyword,"undefined")||!b||!ts.isTypeReferenceNode(b)||b.typeArguments||checker.getSymbolAtLocation(b.typeName)!==hs)return null;const rec=checker.getSymbolAtLocation(a.typeName);if(rec?.declarations?.length!==1||rec.declarations[0].getSourceFile().fileName!=="lib.es5.d.ts"||!ts.isTypeAliasDeclaration(rec.declarations[0])||rec.declarations[0].getText()!=="type Record<K extends keyof any, T> = {\n    [P in K]: T;\n};")return null;
    }
    // Recovered source/global declarations may not masquerade as an absent
    // external or genuine selected symbol. This check is read-only and local
    // to the named bindings of the proved site.
    const typeNames=new Set(["globalThis","Headers","RequestInit",tn,...(!unresolved?["Record"]:[])]),valueNames=new Set(["globalThis","Headers","undefined"]),names=new Set([...typeNames,...valueNames]);
    function conflicts(statements,global=false){
      const diagnosed=id=>diagnosedName(id)||diagnostics.some(d=>d.code===2567&&d.start===id.getStart(file)&&d.end===id.end);
      const bad=(id,set)=>!!id&&ts.isIdentifier(id)&&set.has(id.text)&&(global||diagnosed(id));
      return statements.some(s=>{
        if(s===provenGlobal)return false;
        if(ts.isModuleDeclaration(s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&ts.isModuleBlock(s.body))return conflicts(s.body.statements,true);
        if(ts.isModuleDeclaration(s))return !!s.name&&ts.isIdentifier(s.name)&&names.has(s.name.text)&&(diagnosed(s.name)||global&&valueNames.has(s.name.text));
        if(ts.isTypeAliasDeclaration(s)||ts.isInterfaceDeclaration(s))return bad(s.name,typeNames);
        if(ts.isClassDeclaration(s)||ts.isEnumDeclaration(s))return bad(s.name,names);
        if(ts.isFunctionDeclaration(s))return bad(s.name,valueNames);
        if(ts.isVariableStatement(s))return s.declarationList.declarations.some(d=>bindingNames(d.name).some(id=>bad(id,valueNames)));
        if(ts.isImportDeclaration(s)){const cl=s.importClause,b=cl?.namedBindings,badImport=id=>bad(id,names);return !!cl&&(badImport(cl.name)||!!b&&(ts.isNamespaceImport(b)?badImport(b.name):b.elements.some(e=>badImport(e.name))));}
        if(ts.isImportEqualsDeclaration(s))return bad(s.name,names);
        return false;
      });
    }
    if(conflicts(file.statements))return null;
    // The existing owner proof establishes both constructors, source
    // formals and indexed type syntax. The new facet independently checks
    // actual selected parameter/property type identity, not a guessed DOM.
    const bareArgs=bareAssertionArgs.filter(({node})=>{
      const selectedSignature=checker.getResolvedSignature(node.parent);
      if(unresolved)return !!selectedSignature&&!selectedSignature.declaration&&selectedSignature.parameters.length===0&&any(checker.getReturnTypeOfSignature(selectedSignature));
      const parameter=selectedSignature?.parameters?.[0],property=checker.getPropertyOfType(typeOf(node.type.objectType),"headers");
      return !!parameter&&!!property&&typeOf(node)===checker.getTypeOfSymbolAtLocation(parameter,node)&&typeOf(node)===checker.getTypeOfSymbolAtLocation(property,node);
    }).map(x=>x.model);
    // This independent facet is selected only at the already-proved direct
    // const initializer and never selects a grouped operand or another site.
    const bareInstanceof=blockInstanceofInitializerMode&&!fg.grouped&&f===flag.initializer&&f.parent===flag?fm:null;
    // Only these three direct compiler-owned sites, with the AND's
    // authored group retained by the existing proof. No general binary
    // grouping inference; older profiles independently leave this off.
    const bareConditionNodes=blockCompoundConditionMode&&[c,o,l,r].every(n=>typeOf(n)===checker.getBooleanType())?[
      [cg,c,iff,iff.expression,cm],[leg,l,o,o.right,om.right],[reg,r,c,c.right,cm.right]
    ].filter(([g,n,parent,direct])=>!g.grouped&&n===direct&&n.parent===parent).map(x=>x[4]):[];
    return {lambda,bareArgs,bareInstanceof,bareConditionNodes};
  }
  function strictRestValidatorArrowSite(ir,model){
    if(!restValidatorArrowMode||model?.op!=="define"||model.kind!=="constant"||model.modifiers?.export!==true||model.type!==undefined)return null;
    const st=origins.get(model),lambda=model.init,list=st?.declarationList,d=list?.declarations?.[0],root=d?.initializer;
    const real=(n,k,s)=>n?.kind===k&&n.getText(file)===s;
    const selected=(n,d)=>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d;
    const typeOf=n=>checker.getTypeAtLocation(n),error=t=>t?.flags===ts.TypeFlags.Any&&t.intrinsicName==="error";
    const dx=(n,end=n.end)=>diagnostics.filter(x=>x.start<end&&n.getStart(file)<x.end);
    function one(n){if(!n)return null;if(!ts.isParenthesizedExpression(n))return {node:n,grouped:false};const c=n.getChildren(file);return c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===n.expression&&n.expression.parent===n&&real(c[2],K.CloseParenToken,")")&&c[2].end===n.end&&!ts.isParenthesizedExpression(n.expression)?{node:n.expression,grouped:true}:null;}
    function lib(sym,name,expected){const ds=sym?.declarations;return sym?.name===name&&ds?.length===expected.length&&expected.every(([f,k,start,end])=>ds.filter(d=>d.getSourceFile().fileName===f&&d.kind===k&&d.getStart()===start&&d.end===end).length===1);}
    const I=K.InterfaceDeclaration,V=K.VariableDeclaration,A=K.TypeAliasDeclaration,L="lib.es5.d.ts";
    const arrayDs=[[L,I,57628,70549],[L,V,70873,70896],["lib.es2015.core.d.ts",I,853,3518],["lib.es2015.iterable.d.ts",I,2710,3130],["lib.es2015.symbol.wellknown.d.ts",I,3117,3361],["lib.es2016.array.include.d.ts",I,853,1208],["lib.es2019.array.d.ts",I,2152,3162],["lib.es2022.array.d.ts",I,853,1105]],arrayCtor=[[L,I,70551,70859],["lib.es2015.core.d.ts",I,3520,4271],["lib.es2015.iterable.d.ts",I,3132,3728],["lib.es2015.symbol.wellknown.d.ts",I,10684,10763]],errorDs=[[L,I,45459,45496],[L,V,45680,45711]],errorCtor=[[L,I,45498,45666],["lib.es2022.error.d.ts",I,1786,1942]];
    function globalValue(n,name,ds,ctors,range,scope){if(!strictIdentifier(n)||n.text!==name)return null;const sym=checker.getSymbolAtLocation(n),vd=sym?.valueDeclaration,ctor=vd?.type&&ts.isTypeReferenceNode(vd.type)&&checker.getSymbolAtLocation(vd.type.typeName);return lib(sym,name,ds)&&vd?.getSourceFile().fileName===L&&vd.getStart()===range[0]&&vd.end===range[1]&&lib(ctor,name+"Constructor",ctors)&&checker.resolveName(name,scope,ts.SymbolFlags.Value,false)===sym&&checker.resolveName(name,scope,ts.SymbolFlags.Type,false)===sym&&checker.resolveName(name+"Constructor",scope,ts.SymbolFlags.Type,false)===ctor?sym:null;}
    function ref(n,w,b){return selected(n,b)&&w?.kind==="ref"&&w.name===b.name.text&&origins.get(w)===n;}
    function block(n,models){if(!n||!ts.isBlock(n)||!Array.isArray(models)||n.statements.length!==models.length||!models.every((m,i)=>origins.get(m)===n.statements[i]&&n.statements[i].parent===n))return false;const t=n.getChildren(file),l=t[1]?.getChildren(file);return t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[0].end===n.statements.pos&&t[1].kind===K.SyntaxList&&t[1].pos===n.statements.pos&&t[1].end===n.statements.end&&l.length===models.length&&l.every((x,i)=>x===n.statements[i])&&real(t[2],K.CloseBraceToken,"}")&&t[2].end===n.end;}
    function tokenCall(n,count,kind=K.CallExpression){if(!n||n.kind!==kind||n.questionDotToken||ts.isOptionalChain(n)||n.typeArguments||n.arguments?.length!==count||n.arguments.hasTrailingComma)return false;const c=n.getChildren(file),i=kind===K.NewExpression?1:0,l=c[i+2]?.getChildren(file);return c.length===i+4&&(!i||real(c[0],K.NewKeyword,"new"))&&c[i]===n.expression&&real(c[i+1],K.OpenParenToken,"(")&&c[i+2].kind===K.SyntaxList&&l.length===2*count-1&&l.every((x,j)=>j%2?real(x,K.CommaToken,","):x===n.arguments[j/2]&&x.parent===n)&&real(c[i+3],K.CloseParenToken,")")&&c[i+3].end===n.end;}
    function bin(n,w,k,spell,op){if(!n||!ts.isBinaryExpression(n)||!real(n.operatorToken,k,spell)||n.left.parent!==n||n.right.parent!==n||w?.kind!=="binary"||w.op!==op||origins.get(w)!==n)return false;const z=n.getChildren(file);return z.length===3&&z[0]===n.left&&z[1]===n.operatorToken&&z[2]===n.right;}
    function returnToken(n){const c=n.getChildren(file);return c.length===3&&real(c[0],K.ReturnKeyword,"return")&&c[1]===n.expression&&real(c[2],K.SemicolonToken,";")&&c[2].end===n.end&&/^[ \t]*$/u.test(source.slice(c[0].end,n.expression.getStart(file)));}
    const og=one(root),arrow=og?.node;
    if(!st||!ts.isVariableStatement(st)||st.parent!==file||st.modifiers?.length!==1||!real(st.modifiers[0],K.ExportKeyword,"export")||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||model.name!==d.name.text||d.type||d.exclamationToken||!root||root.parent!==d||!arrow||!ts.isArrowFunction(arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.parameters.length!==1||arrow.parameters.hasTrailingComma||!arrow.type||!ts.isBlock(arrow.body)||dx(st).length||file.parseDiagnostics?.length||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||origins.get(lambda)!==arrow||lambda.params?.length!==1||lambda.body?.length!==2||lambda.typeParams||lambda.typeBounds||containsOpaque(lambda)||checker.getContextualType(arrow)!==undefined||!block(arrow.body,lambda.body))return null;
    const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file),ac=arrow.getChildren(file),p=arrow.parameters[0],pm=lambda.params[0];
    if(sc.length!==3||sc[0].kind!==K.SyntaxList||sc[0].getChildren(file).length!==1||sc[0].getChildren(file)[0]!==st.modifiers[0]||sc[1]!==list||!real(sc[2],K.SemicolonToken,";")||sc[2].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==root||ac.length!==7||!real(ac[0],K.OpenParenToken,"(")||ac[0].end!==arrow.parameters.pos||ac[1].kind!==K.SyntaxList||ac[1].getChildren(file).length!==1||ac[1].getChildren(file)[0]!==p||!real(ac[2],K.CloseParenToken,")")||!real(ac[3],K.ColonToken,":")||ac[4]!==arrow.type||ac[5]!==arrow.equalsGreaterThanToken||!real(ac[5],K.EqualsGreaterThanToken,"=>")||ac[6]!==arrow.body||!selected(p.name,p)||p.parent!==arrow||!real(p.dotDotDotToken,K.DotDotDotToken,"...")||p.initializer||p.questionToken||p.modifiers?.length||!p.type||origins.get(pm)!==p||pm.name!==p.name.text||pm.rest!==true)return null;
    actualExpressionComments??=compilerComments(file);if(actualExpressionComments.some(c=>c.pos<st.end&&st.getStart(file)<c.end))return null;
    const pt=p.type,ret=arrow.type,partial=ret.typeName&&checker.getSymbolAtLocation(ret.typeName),option=ret.typeArguments?.[0],od=option?.typeName&&checker.getSymbolAtLocation(option.typeName)?.declarations?.[0],on=option?.typeName?.text,arr=pt.typeName&&checker.getSymbolAtLocation(pt.typeName);
    if(!od||!on||!selected(option.typeName,od)||!lib(partial,"Partial",[[L,A,73752,73801]])||!lib(arr,"Array",arrayDs)||checker.resolveName("Partial",arrow,ts.SymbolFlags.Type,false)!==partial)return null;
    function generic(n,name,sym){return !!n&&ts.isTypeReferenceNode(n)&&strictIdentifier(n.typeName)&&n.typeName.text===name&&checker.getSymbolAtLocation(n.typeName)===sym&&n.typeArguments?.length===1&&!n.typeArguments.hasTrailingComma;}
    function part(n,w,b){return generic(n,"Partial",partial)&&ts.isTypeReferenceNode(n.typeArguments[0])&&!n.typeArguments[0].typeArguments&&selected(n.typeArguments[0].typeName,b)&&w?.kind==="ts.generic"&&w.name==="Partial"&&w.args?.length===1&&w.args[0]===b.name.text&&origins.get(w)===n;}
    function restType(n,w,b){const u=n?.typeArguments?.[0],m=w?.args?.[0];return generic(n,"Array",arr)&&u&&ts.isUnionTypeNode(u)&&u.types.length===2&&part(u.types[0],m?.types?.[0],b)&&real(u.types[1],K.UndefinedKeyword,"undefined")&&w?.kind==="ts.generic"&&w.name==="Array"&&w.args?.length===1&&m?.kind==="ts.union"&&m.types?.length===2&&m.types[1]?.kind==="ts.undefined"&&origins.get(w)===n;}
    if(!part(ret,lambda.returns,od)||!restType(pt,pm.type,od))return null;
    const fsig=checker.getSignatureFromDeclaration(arrow);if(fsig?.declaration!==arrow||fsig.parameters.length!==1||fsig.parameters[0].valueDeclaration!==p)return null;
    function namedImport(b,typeOnly){const cl=b?.parent?.parent,decl=cl?.parent,from=decl?.moduleSpecifier,im=ir.body.find(x=>origins.get(x)===decl);if(!b||!ts.isImportSpecifier(b)||b.propertyName||b.isTypeOnly||!cl||!ts.isImportClause(cl)||cl.isTypeOnly!==typeOnly||cl.name||!cl.namedBindings||!ts.isNamedImports(cl.namedBindings)||!decl||!ts.isImportDeclaration(decl)||decl.parent!==file||decl.end>st.getStart(file)||decl.attributes||decl.assertClause||!from||!ts.isStringLiteral(from)||im?.op!=="import"||im.style!=="named"||!!im.typeOnly!==typeOnly||im.items?.length!==cl.namedBindings.elements.length||!cl.namedBindings.elements.every((x,i)=>strictIdentifier(x.name)&&!x.propertyName&&!x.isTypeOnly&&origins.get(im.items[i])===x&&im.items[i].name===x.name.text&&im.items[i].alias===null))return false;const ds=dx(decl);return ds.length===1&&ds[0].code===2792&&ds[0].start===from.getStart(file)&&ds[0].end===from.end;}
    const unresolved=ts.isImportSpecifier(od);if(unresolved){if(!namedImport(od,true)||!error(typeOf(ret))||!error(typeOf(option))||!error(checker.getReturnTypeOfSignature(fsig)))return null;}
    else{const type=ir.body.find(x=>origins.get(x)===od);if(!ts.isTypeAliasDeclaration(od)||od.parent!==file||od.end>st.getStart(file)||od.typeParameters||od.modifiers?.length||!ts.isTypeLiteralNode(od.type)||!od.type.members.length||type?.op!=="ts.type_alias"||type.name!==on||type.type?.kind!=="ts.type_literal"||origins.get(type.type)!==od.type||containsOpaque(type)||dx(od).length||typeOf(option)!==typeOf(od.name)||checker.getReturnTypeOfSignature(fsig)!==typeOf(ret))return null;}
    const [loop,r]=arrow.body.statements,[lm,rm]=lambda.body,dl=loop?.initializer,local=dl?.declarations?.[0],ib=loop?.statement,iff=ib?.statements?.[0],im=lm?.body?.[0];
    if(!ts.isForOfStatement(loop)||loop.awaitModifier||!dl||!ts.isVariableDeclarationList(dl)||!(dl.flags&ts.NodeFlags.Const)||dl.declarations.length!==1||!local||local.initializer||local.type||local.exclamationToken||!selected(local.name,local)||!ref(loop.expression,lm.iterable,p)||lm.op!=="for"||lm.name!==local.name.text||lm.body?.length!==1||!block(ib,lm.body)||!iff||!ts.isIfStatement(iff)||iff.elseStatement||im?.op!=="if"||im.else!==null||im.then?.length!==1||!block(iff.thenStatement,im.then)||!ts.isReturnStatement(r)||rm.op!=="return"||!r.expression||!returnToken(r))return null;
    const fl=loop.getChildren(file),dt=dl.getChildren(file),it=iff.getChildren(file);if(fl.length!==7||!real(fl[0],K.ForKeyword,"for")||!real(fl[1],K.OpenParenToken,"(")||fl[2]!==dl||!real(fl[3],K.OfKeyword,"of")||fl[4]!==loop.expression||!real(fl[5],K.CloseParenToken,")")||fl[6]!==ib||dt.length!==2||!real(dt[0],K.ConstKeyword,"const")||dt[1].kind!==K.SyntaxList||dt[1].getChildren(file).length!==1||dt[1].getChildren(file)[0]!==local||it.length!==5||!real(it[0],K.IfKeyword,"if")||!real(it[1],K.OpenParenToken,"(")||it[2]!==iff.expression||!real(it[3],K.CloseParenToken,")")||it[4]!==iff.thenStatement)return null;
    const cg=one(iff.expression),c=cg?.node,cm=im.condition;if(!bin(c,cm,K.AmpersandAmpersandToken,"&&","and"))return null;const lg=one(c.left),o=lg?.node,om=cm.left;if(!lg?.grouped||!bin(o,om,K.BarBarToken,"||","or"))return null;
    const unary=o.left,um=om.left,ug=one(unary?.operand),u=ug?.node,uc=unary?.getChildren(file),eqg=one(c.right),eq=eqg?.node,em=cm.right;
    if(!unary||!ts.isPrefixUnaryExpression(unary)||unary.operator!==K.ExclamationToken||uc.length!==2||!real(uc[0],K.ExclamationToken,"!")||uc[1]!==unary.operand||um?.kind!=="unary"||um.op!=="not"||origins.get(um)!==unary||!tokenCall(u,1)||um.expr?.kind!=="call"||origins.get(um.expr)!==u||um.expr.args?.length!==1||!ref(u.arguments[0],um.expr.args[0],local)||!bin(eq,em,K.ExclamationEqualsEqualsToken,"!==","!=")||!ref(eq.left,em.left,local)||!strictIdentifier(eq.right)||eq.right.text!=="undefined"||em.right?.kind!=="ref"||em.right.name!=="undefined"||origins.get(em.right)!==eq.right||typeOf(eq.right).flags!==ts.TypeFlags.Undefined)return null;
    const us=checker.getSymbolAtLocation(eq.right);if(!us||us.declarations?.length||checker.resolveName("undefined",eq.right,ts.SymbolFlags.Value,false)!==us)return null;
    const id=checker.getSymbolAtLocation(u.expression)?.declarations?.[0],sig=checker.getResolvedSignature(u);if(!ref(u.expression,um.expr.callee,id)||!sig)return null;
    if(ts.isImportSpecifier(id)){if(!namedImport(id,false)||sig.declaration||sig.parameters.length||!error(checker.getReturnTypeOfSignature(sig)))return null;}
    else{
      const ordinary=ts.isFunctionDeclaration(id),owner=ordinary?id:id.parent?.parent,prior=ir.body.find(x=>origins.get(x)===owner),pred=ordinary?id:one(id.initializer)?.node,ps=pred?.parameters?.[0],pd=checker.getTypePredicateOfSignature(sig);
      if(!owner||owner.parent!==file||owner.end>st.getStart(file)||!pred||!ps||pred.parameters.length!==1||pred.parameters.hasTrailingComma||pred.typeParameters||!selected(ps.name,ps)||ps.type?.kind!==K.UnknownKeyword||ps.dotDotDotToken||ps.initializer||ps.questionToken||ps.modifiers?.length||!pred.type||!ts.isTypePredicateNode(pred.type)||pred.type.assertsModifier||pred.type.type?.kind!==K.ObjectKeyword||!selected(pred.type.parameterName,ps)||prior?.op!=="define"||containsOpaque(prior)||dx(owner).length||sig.declaration!==pred||sig.parameters.length!==1||sig.parameters[0].valueDeclaration!==ps||pd?.kind!==ts.TypePredicateKind.Identifier||pd.parameterIndex!==0||pd.type?.flags!==ts.TypeFlags.NonPrimitive||checker.getReturnTypeOfSignature(sig)!==checker.getBooleanType())return null;
      if(ordinary){if(!pred.body||pred.asteriskToken||pred.modifiers?.some(t=>t.kind!==K.ExportKeyword)||prior.kind!=="function"||prior.params?.length!==1||origins.get(prior.params[0])!==ps||!block(pred.body,prior.body))return null;}
      else if(!ts.isVariableDeclaration(id)||!ts.isVariableStatement(owner)||!(id.parent.flags&ts.NodeFlags.Const)||id.parent.declarations.length!==1||!ts.isArrowFunction(pred)||pred.modifiers?.length||prior.kind!=="constant"||prior.init?.kind!=="lambda"||origins.get(prior.init)!==pred||prior.init.params?.length!==1||origins.get(prior.init.params[0])!==ps)return null;
    }
    const a=o.right,am=om.right,member=a?.expression;if(!tokenCall(a,1)||am?.kind!=="call"||origins.get(am)!==a||am.args?.length!==1||!ref(a.arguments[0],am.args[0],local)||!member||!ts.isPropertyAccessExpression(member)||member.questionDotToken||ts.isOptionalChain(member)||!real(member.name,K.Identifier,"isArray")||am.callee?.kind!=="member"||am.callee.parts?.join(".")!=="Array.isArray"||origins.get(am.callee)!==member||globalValue(member.expression,"Array",arrayDs,arrayCtor,[70873,70896],arrow)!==arr)return null;
    const ats=member.getChildren(file),asig=checker.getResolvedSignature(a),ams=checker.getSymbolAtLocation(member.name),apd=asig&&checker.getTypePredicateOfSignature(asig);if(ats.length!==3||ats[0]!==member.expression||!real(ats[1],K.DotToken,".")||ats[2]!==member.name||!lib(ams,"isArray",[[L,K.MethodSignature,70794,70826]])||asig?.declaration!==ams.declarations[0]||asig.parameters.length!==1||checker.getReturnTypeOfSignature(asig)!==checker.getBooleanType()||apd?.kind!==ts.TypePredicateKind.Identifier||apd.parameterIndex!==0)return null;
    const thr=iff.thenStatement.statements[0],tm=im.then[0],nw=thr?.expression,wm=tm.value,tt=thr.getChildren(file);if(!ts.isThrowStatement(thr)||tm.op!=="ts.throw"||!tokenCall(nw,1,K.NewExpression)||tt.length!==3||!real(tt[0],K.ThrowKeyword,"throw")||tt[1]!==nw||!real(tt[2],K.SemicolonToken,";")||!ts.isStringLiteral(nw.arguments[0])||wm?.kind!=="construct"||wm.type!=="TypeError"||wm.args?.length!==1||wm.args[0]?.kind!=="literal"||wm.args[0].type!=="string"||wm.args[0].value!==nw.arguments[0].text||origins.get(wm.args[0])!==nw.arguments[0]||origins.get(wm)!==nw||tm.text!==nw.getText(file)||!globalValue(nw.expression,"TypeError",errorDs,errorCtor,[45680,45711],arrow))return null;
    // TypeError inherits both the Error instance and constructor. Verify
    // those actual library heritage binders, too, not only selected overloads.
    const errSym=checker.getSymbolAtLocation(nw.expression),errCtor=checker.getSymbolAtLocation(errSym.valueDeclaration.type.typeName),errorBase=errSym.declarations.find(d=>d.kind===K.InterfaceDeclaration)?.heritageClauses?.[0]?.types?.[0],ctorBase=errCtor.declarations.find(d=>d.getSourceFile().fileName===L)?.heritageClauses?.[0]?.types?.[0];
    if(!errorBase||!ctorBase||!lib(checker.getSymbolAtLocation(errorBase.expression),"Error",[[L,I,44136,44214],[L,V,44357,44380],["lib.es2022.error.d.ts",I,942,982]])||!lib(checker.getSymbolAtLocation(ctorBase.expression),"ErrorConstructor",[[L,I,44216,44343],["lib.es2022.error.d.ts",I,984,1128]]))return null;
    const ctorSigs=checker.getSignaturesOfType(typeOf(nw.expression),ts.SignatureKind.Construct),ctorExpected=[[L,45560,45594],["lib.es2022.error.d.ts",1823,1881],[L,44249,44279],["lib.es2022.error.d.ts",1017,1071]],ns=checker.getResolvedSignature(nw);if(ctorSigs.length!==4||!ctorExpected.every(([f,start,end])=>ctorSigs.some(x=>x.declaration?.getSourceFile().fileName===f&&x.declaration.getStart()===start&&x.declaration.end===end))||ns?.declaration?.getSourceFile().fileName!=="lib.es2022.error.d.ts"||ns.declaration.getStart()!==1823||ns.declaration.end!==1881)return null;
    const call=r.expression,w=rm.value;if(!tokenCall(call,2)||w?.kind!=="call"||origins.get(w)!==call||w.args?.length!==2||!ts.isObjectLiteralExpression(call.arguments[0])||call.arguments[0].properties.length||w.args[0]?.kind!=="map"||w.args[0].entries?.length!==0||origins.get(w.args[0])!==call.arguments[0]||!ts.isSpreadElement(call.arguments[1])||w.args[1]?.kind!=="ts.spread"||origins.get(w.args[1])!==call.arguments[1]||!ref(call.arguments[1].expression,w.args[1].expr,p))return null;
    const hd=checker.getSymbolAtLocation(call.expression)?.valueDeclaration,hl=hd?.parent,hs=hl?.parent,helper=one(hd?.initializer)?.node,hm=ir.body.find(x=>origins.get(x)===hs),h=hm?.init,cs=checker.getResolvedSignature(call);
    if(!hd||!ts.isVariableDeclaration(hd)||!ref(call.expression,w.callee,hd)||!ts.isVariableDeclarationList(hl)||!(hl.flags&ts.NodeFlags.Const)||hl.declarations.length!==1||!hs||!ts.isVariableStatement(hs)||hs.parent!==file||hs.getStart(file)<st.end||hs.modifiers?.length!==1||hs.modifiers[0].kind!==K.ExportKeyword||hd.type||hd.exclamationToken||!helper||!ts.isArrowFunction(helper)||helper.modifiers?.length||helper.typeParameters?.length!==1||helper.typeParameters.hasTrailingComma||helper.parameters.length!==1||helper.parameters.hasTrailingComma||!ts.isBlock(helper.body)||!helper.type||hm?.op!=="define"||hm.kind!=="constant"||hm.name!==hd.name.text||hm.modifiers?.export!==true||h?.kind!=="lambda"||h.receiver!=="lexical"||origins.get(h)!==helper||h.params?.length!==1||h.typeParams?.length!==1||h.typeBounds||h.body?.length!==helper.body.statements.length||!h.body.every((x,i)=>origins.get(x)===helper.body.statements[i])||containsOpaque({params:h.params,returns:h.returns})||dx(hs,helper.body.getStart(file)).length||cs?.declaration!==helper||cs.parameters.length!==1||cs.parameters[0].valueDeclaration!==helper.parameters[0]||checker.getContextualType(helper)!==undefined)return null;
    const [tp]=helper.typeParameters,[hp]=helper.parameters;if(!selected(tp.name,tp)||tp.constraint||tp.default||tp.modifiers?.length||!selected(hp.name,hp)||!real(hp.dotDotDotToken,K.DotDotDotToken,"...")||hp.initializer||hp.modifiers?.length||hp.questionToken||!restType(hp.type,h.params[0].type,tp)||h.typeParams[0]!==tp.name.text||h.returns!==tp.name.text||!ts.isTypeReferenceNode(helper.type)||helper.type.typeArguments||!selected(helper.type.typeName,tp)||origins.get(h.params[0])!==hp||h.params[0].name!==hp.name.text||h.params[0].rest!==true||checker.resolveName("Array",helper,ts.SymbolFlags.Type,false)!==arr||checker.resolveName("Partial",helper,ts.SymbolFlags.Type,false)!==partial)return null;
    const result=checker.getReturnTypeOfSignature(cs);if(unresolved?!error(result):!(result===typeOf(ret)||result===typeOf(od.name))||!checker.isTypeAssignableTo(result,typeOf(ret)))return null;
    // Compiler recovery may select a genuine library symbol despite a
    // conflicting global declaration or import. Check actual binders only.
    const typeNames=new Set(["Array","ArrayConstructor","TypeError","TypeErrorConstructor","Error","ErrorConstructor","Partial"]),valueNames=new Set(["Array","TypeError","Error","undefined"]);
    function conflicting(statements,global=false){const bad=(id,names)=>!!id&&ts.isIdentifier(id)&&names.has(id.text)&&(global||diagnosedName(id)||diagnostics.some(d=>d.code===2567&&d.start===id.getStart(file)&&d.end===id.end));return statements.some(s=>{if(ts.isModuleDeclaration(s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&ts.isModuleBlock(s.body))return conflicting(s.body.statements,true);if(ts.isModuleDeclaration(s))return global&&strictIdentifier(s.name)&&(typeNames.has(s.name.text)||valueNames.has(s.name.text))&&diagnosedName(s.name);if(ts.isTypeAliasDeclaration(s)||ts.isInterfaceDeclaration(s))return bad(s.name,typeNames);if(ts.isClassDeclaration(s)||ts.isEnumDeclaration(s))return bad(s.name,typeNames)||bad(s.name,valueNames);if(ts.isVariableStatement(s))return s.declarationList.declarations.some(d=>bindingNames(d.name).some(id=>bad(id,valueNames)));if(ts.isFunctionDeclaration(s))return bad(s.name,valueNames);if(ts.isImportDeclaration(s)){const cl=s.importClause,b=cl?.namedBindings,badImport=id=>bad(id,typeNames)||bad(id,valueNames);return !!cl&&(badImport(cl.name)||!!b&&(ts.isNamespaceImport(b)?badImport(b.name):b.elements.some(e=>badImport(e.name))));}if(ts.isImportEqualsDeclaration(s))return bad(s.name,typeNames)||bad(s.name,valueNames);return false;});}
    if(conflicting(file.statements))return null;
    const flags=[!og.grouped,!cg.grouped,!ug.grouped,!eqg.grouped];if(!flags.some(Boolean))return null;
    return {lambda,arrow,flags,leaves:[[cm,c.operatorToken,"&&"],[om,o.operatorToken,"||"],[um,uc[0],"!"],[em,eq.operatorToken,"!=="]]};
  }
  function strictGenericConditionalReturnSite(ir,model){
    if(!genericConditionalReturnMode||model?.op!=="define"||model.kind!=="function"||model.body?.length!==1)return null;
    const fn=origins.get(model),v=model.body[0],ret=origins.get(v),root=ret?.expression,m=v?.value;
    const real=(n,k,spell)=>n?.kind===k&&n.getText(file)===spell;
    const selected=(n,d)=>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d;
    const dx=(n,end=n.end)=>diagnostics.filter(d=>d.start<end&&n.getStart(file)<d.end);
    const typeOf=n=>checker.getTypeAtLocation(n),error=t=>t?.flags===ts.TypeFlags.Any&&t.intrinsicName==="error";
    function one(n){if(!n)return null;if(!ts.isParenthesizedExpression(n))return {node:n,grouped:false};const c=n.getChildren(file);return c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===n.expression&&n.expression.parent===n&&real(c[2],K.CloseParenToken,")")&&c[2].end===n.end&&!ts.isParenthesizedExpression(n.expression)?{node:n.expression,grouped:true}:null;}
    function typeBinding(n){return n&&ts.isTypeReferenceNode(n)&&!n.typeArguments&&strictIdentifier(n.typeName)?checker.getSymbolAtLocation(n.typeName):undefined;}
    function plain(p,owner){return !!p&&p.parent===owner&&selected(p.name,p)&&p.name.text!=="this"&&!!p.type&&!p.modifiers?.length&&!p.questionToken&&!p.dotDotDotToken&&!p.initializer;}
    function ref(n,w,d){return !!n&&selected(n,d)&&w?.kind==="ref"&&w.name===d.name.text&&origins.get(w)===n;}
    function lib(sym,name,expected){const ds=sym?.declarations;return sym?.name===name&&ds?.length===expected.length&&expected.every(([f,k,start,end])=>ds.filter(d=>d.getSourceFile().fileName===f&&d.kind===k&&d.getStart()===start&&d.end===end).length===1);}
    if(!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!fn.name||!selected(fn.name,fn)||fn.asteriskToken||fn.modifiers?.some(t=>t.kind!==K.ExportKeyword)||fn.typeParameters?.length!==1||fn.typeParameters.hasTrailingComma||fn.parameters.length!==3||fn.parameters.hasTrailingComma||!fn.body||fn.body.parent!==fn||fn.body.statements.length!==1||ret!==fn.body.statements[0]||!ts.isReturnStatement(ret)||ret.parent!==fn.body||v.op!=="return"||!root||root.parent!==ret||m?.kind!=="conditional"||containsOpaque(model)||dx(fn).length||structurallyDiagnosedHeader(fn)||file.parseDiagnostics?.length)return null;
    const rc=ret.getChildren(file),bc=fn.body.getChildren(file);if(rc.length!==3||!real(rc[0],K.ReturnKeyword,"return")||rc[1]!==root||!real(rc[2],K.SemicolonToken,";")||rc[2].end!==ret.end||!/^[ \t]*$/u.test(source.slice(rc[0].end,root.getStart(file)))||bc.length!==3||!real(bc[0],K.OpenBraceToken,"{")||bc[1].kind!==K.SyntaxList||bc[1].getChildren(file).length!==1||bc[1].getChildren(file)[0]!==ret||!real(bc[2],K.CloseBraceToken,"}"))return null;
    actualExpressionComments??=compilerComments(file);if(actualExpressionComments.some(c=>c.pos<fn.end&&fn.getStart(file)<c.end))return null;
    const [tp]=fn.typeParameters,[p0,p1,key]=fn.parameters,hs=typeBinding(p0.type),hd=hs?.declarations?.[0],hn=p0.type?.typeName?.text,kr=checker.getSymbolAtLocation(tp.name),kn=tp.name.text,rt=fn.type;
    if(!hd||hs.declarations.length!==1||!hn||!selected(tp.name,tp)||tp.parent!==fn||tp.default||tp.modifiers?.length||!tp.constraint||!ts.isTypeOperatorNode(tp.constraint)||tp.constraint.operator!==K.KeyOfKeyword||!rt||!ts.isIndexedAccessTypeNode(rt)||!ts.isTypeReferenceNode(rt.objectType)||!strictIdentifier(rt.objectType.typeName))return null;
    const reqSym=checker.getSymbolAtLocation(rt.objectType.typeName),I=K.InterfaceDeclaration,V=K.VariableDeclaration,A=K.TypeAliasDeclaration,L="lib.es5.d.ts";
    if(!lib(reqSym,"Required",[[L,A,73848,73899]])||!lib(checker.resolveName("Required",fn,ts.SymbolFlags.Type,false),"Required",[[L,A,73848,73899]]))return null;
    function hook(n){return typeBinding(n)===hs&&selected(n.typeName,hd);}
    function ownK(n){return typeBinding(n)===kr&&selected(n.typeName,tp)&&typeOf(n)===typeOf(tp.name);}
    function req(n,w){return !!n&&ts.isTypeReferenceNode(n)&&strictIdentifier(n.typeName)&&n.typeName.text==="Required"&&checker.getSymbolAtLocation(n.typeName)===reqSym&&n.typeArguments?.length===1&&!n.typeArguments.hasTrailingComma&&hook(n.typeArguments[0])&&w?.kind==="ts.generic"&&w.name==="Required"&&w.args?.length===1&&w.args[0]===hn&&origins.get(w)===n;}
    function indexed(n,w){return !!n&&ts.isIndexedAccessTypeNode(n)&&req(n.objectType,w?.object)&&ownK(n.indexType)&&w?.kind==="ts.indexed"&&w.index===kn&&origins.get(w)===n;}
    if(!hook(tp.constraint.type)||!fn.parameters.every((p,i)=>plain(p,fn)&&(i===2?ownK(p.type):hook(p.type))&&origins.get(model.params?.[i])===p&&model.params[i].name===p.name.text&&model.params[i].type===(i===2?kn:hn))||new Set(fn.parameters.map(p=>p.name.text)).size!==3||model.params?.length!==3||model.typeParams?.length!==1||model.typeParams[0]!==kn||model.typeBounds?.length!==1||model.typeBounds[0].constraint?.kind!=="ts.keyof"||model.typeBounds[0].constraint.type!==hn||model.typeBounds[0].default!==undefined||!indexed(rt,model.returns))return null;
    const fsig=checker.getSignatureFromDeclaration(fn);if(fsig?.declaration!==fn||fsig.parameters.length!==3||fsig.parameters.some((p,i)=>p.valueDeclaration!==fn.parameters[i]))return null;
    const og=one(root),n=og?.node;if(!n||!ts.isConditionalExpression(n)||origins.get(m)!==n)return null;
    const nc=n.getChildren(file),cg=one(n.condition),c=cg?.node,cm=m.condition;if(!cg?.grouped||!c||!ts.isBinaryExpression(c)||c.parent!==n.condition||nc.length!==5||nc[0]!==n.condition||!real(nc[1],K.QuestionToken,"?")||nc[2]!==n.whenTrue||!real(nc[3],K.ColonToken,":")||nc[4]!==n.whenFalse||n.whenTrue.parent!==n||n.whenFalse.parent!==n)return null;
    function bin(n,w,k,spell,op){if(!n||!ts.isBinaryExpression(n)||!real(n.operatorToken,k,spell)||n.left.parent!==n||n.right.parent!==n||w?.kind!=="binary"||w.op!==op||origins.get(w)!==n)return false;const z=n.getChildren(file);return z.length===3&&z[0]===n.left&&z[1]===n.operatorToken&&z[2]===n.right;}
    function empty(n,w){if(!n||!ts.isArrayLiteralExpression(n)||n.elements.length||w?.kind!=="list"||w.elements?.length!==0||origins.get(w)!==n)return false;const z=n.getChildren(file);return z.length===3&&real(z[0],K.OpenBracketToken,"[")&&z[1].kind===K.SyntaxList&&!z[1].getChildren(file).length&&real(z[2],K.CloseBracketToken,"]");}
    function access(n,w,p){if(!n||!ts.isElementAccessExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||w?.kind!=="index"||origins.get(w)!==n||!ref(n.expression,w.target,p)||!ref(n.argumentExpression,w.index,key))return false;const z=n.getChildren(file);return z.length===4&&z[0]===n.expression&&real(z[1],K.OpenBracketToken,"[")&&z[2]===n.argumentExpression&&real(z[3],K.CloseBracketToken,"]");}
    if(!bin(c,cm,K.AmpersandAmpersandToken,"&&","and")||!empty(n.whenTrue,m.then))return null;
    const eqg=one(c.right),eq=eqg?.node,em=cm.right;if(!bin(eq,em,K.EqualsEqualsEqualsToken,"===","==")||!access(eq.left,em.left,p1)||!strictIdentifier(eq.right)||eq.right.text!=="undefined"||em.right?.kind!=="ref"||em.right.name!=="undefined"||origins.get(em.right)!==eq.right||typeOf(eq.right).flags!==ts.TypeFlags.Undefined)return null;
    const us=checker.getSymbolAtLocation(eq.right);if(!us||us.declarations?.length||checker.resolveName("undefined",eq.right,ts.SymbolFlags.Value,false)!==us)return null;
    const h=c.left,hm=cm.left,member=h?.expression;if(!h||!ts.isCallExpression(h)||h.questionDotToken||ts.isOptionalChain(h)||h.typeArguments||h.arguments.length!==2||h.arguments.hasTrailingComma||hm?.kind!=="call"||origins.get(hm)!==h||hm.args?.length!==2||!ref(h.arguments[0],hm.args[0],p1)||!ref(h.arguments[1],hm.args[1],key)||!member||!ts.isPropertyAccessExpression(member)||member.questionDotToken||ts.isOptionalChain(member)||!strictIdentifier(member.expression)||member.expression.text!=="Object"||!strictIdentifier(member.name)||member.name.text!=="hasOwn"||hm.callee?.kind!=="member"||hm.callee.parts.join(".")!=="Object.hasOwn"||origins.get(hm.callee)!==member)return null;
    const ob=checker.getSymbolAtLocation(member.expression),vd=ob?.valueDeclaration,ctor=vd?.type&&ts.isTypeReferenceNode(vd.type)&&checker.getSymbolAtLocation(vd.type.typeName),hsig=checker.getResolvedSignature(h),has=checker.getSymbolAtLocation(member.name),hdc=hsig?.declaration;
    if(!lib(ob,"Object",[[L,I,4043,5012],[L,V,9862,9887]])||!lib(ctor,"ObjectConstructor",[[L,I,5014,9780],["lib.es2015.core.d.ts",I,10378,13064],["lib.es2017.object.d.ts",I,853,2472],["lib.es2019.object.d.ts",I,894,1472],["lib.es2022.object.d.ts",I,853,1084]])||checker.resolveName("Object",fn,ts.SymbolFlags.Value,false)!==ob||checker.resolveName("Object",fn,ts.SymbolFlags.Type,false)!==ob||checker.resolveName("ObjectConstructor",fn,ts.SymbolFlags.Type,false)!==ctor||!lib(has,"hasOwn",[["lib.es2022.object.d.ts",K.MethodSignature,1039,1082]])||hdc!==has.declarations[0]||hsig.parameters.length!==2||checker.getReturnTypeOfSignature(hsig)!==checker.getBooleanType())return null;
    const mc=member.getChildren(file),hc=h.getChildren(file),hl=hc[2]?.getChildren(file);if(mc.length!==3||mc[0]!==member.expression||!real(mc[1],K.DotToken,".")||mc[2]!==member.name||hc.length!==4||hc[0]!==member||!real(hc[1],K.OpenParenToken,"(")||hc[2].kind!==K.SyntaxList||hl.length!==3||hl[0]!==h.arguments[0]||!real(hl[1],K.CommaToken,",")||hl[2]!==h.arguments[1]||!real(hc[3],K.CloseParenToken,")"))return null;
    const call=n.whenFalse,cm2=m.else,seg=cm2?.segments?.[0];if(!ts.isCallExpression(call)||call.questionDotToken||ts.isOptionalChain(call)||!strictIdentifier(call.expression)||call.typeArguments?.length!==1||call.typeArguments.hasTrailingComma||call.arguments.length!==2||call.arguments.hasTrailingComma||cm2?.kind!=="ts.chain"||origins.get(cm2)!==call||cm2.segments?.length!==1||seg?.segment!=="call"||seg.optional!==false||seg.typeArgs?.length!==1||!indexed(call.typeArguments[0],seg.typeArgs[0].type)||seg.args?.length!==2||origins.get(seg)!==call)return null;
    const ca=call.getChildren(file),tl=ca[2]?.getChildren(file),al=ca[5]?.getChildren(file);if(ca.length!==7||ca[0]!==call.expression||!real(ca[1],K.LessThanToken,"<")||ca[2].kind!==K.SyntaxList||tl.length!==1||tl[0]!==call.typeArguments[0]||!real(ca[3],K.GreaterThanToken,">")||!real(ca[4],K.OpenParenToken,"(")||ca[5].kind!==K.SyntaxList||al.length!==3||al[0]!==call.arguments[0]||!real(al[1],K.CommaToken,",")||al[2]!==call.arguments[1]||!real(ca[6],K.CloseParenToken,")"))return null;
    const args=call.arguments.map(one);if(args.some(x=>!x))return null;
    for(const [i,g]of args.entries()){const z=g.node,w=seg.args[i];if(!ts.isBinaryExpression(z)||!real(z.operatorToken,K.QuestionQuestionToken,"??")||w?.kind!=="ts.nullish"||origins.get(w)!==z||!access(z.left,w.left,i===0?p0:p1)||!empty(z.right,w.right))return null;const t=z.getChildren(file);if(t.length!==3||t[0]!==z.left||t[1]!==z.operatorToken||t[2]!==z.right)return null;}
    const hd2=checker.getSymbolAtLocation(call.expression)?.valueDeclaration,list=hd2?.parent,st=list?.parent,hg=one(hd2?.initializer),arrow=hg?.node,mod=ir.body.find(x=>origins.get(x)===st),lam=mod?.init,cs=checker.getResolvedSignature(call);
    if(!hd2||!ts.isVariableDeclaration(hd2)||!ref(call.expression,cm2.base,hd2)||!ts.isVariableDeclarationList(list)||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||!st||!ts.isVariableStatement(st)||st.parent!==file||st.getStart(file)<fn.end||st.modifiers?.length!==1||st.modifiers[0].kind!==K.ExportKeyword||hd2.type||hd2.exclamationToken||!arrow||!ts.isArrowFunction(arrow)||arrow.modifiers?.length||arrow.typeParameters?.length!==1||arrow.typeParameters.hasTrailingComma||arrow.parameters.length!==1||arrow.parameters.hasTrailingComma||!ts.isBlock(arrow.body)||!arrow.type||mod?.op!=="define"||mod.kind!=="constant"||mod.name!==hd2.name.text||mod.modifiers?.export!==true||lam?.kind!=="lambda"||lam.receiver!=="lexical"||origins.get(lam)!==arrow||lam.params?.length!==1||lam.typeParams?.length!==1||lam.typeBounds||lam.body?.length!==arrow.body.statements.length||!lam.body.every((x,i)=>origins.get(x)===arrow.body.statements[i])||containsOpaque({params:lam.params,returns:lam.returns})||dx(st,arrow.body.getStart(file)).length||cs?.declaration!==arrow||cs.parameters.length!==1||cs.parameters[0].valueDeclaration!==arrow.parameters[0]||checker.getContextualType(arrow)!==undefined)return null;
    const [at]=arrow.typeParameters,[ap]=arrow.parameters,as=checker.getSymbolAtLocation(at.name),ar=ap.type,union=ar?.typeArguments?.[0],part=union?.types?.[0],mt=lam.params[0].type,asym=ar?.typeName&&checker.getSymbolAtLocation(ar.typeName),psym=part?.typeName&&checker.getSymbolAtLocation(part.typeName);
    function ownT(n){return typeBinding(n)===as&&selected(n.typeName,at)&&typeOf(n)===typeOf(at.name);}
    if(!selected(at.name,at)||at.constraint||at.default||at.modifiers?.length||!selected(ap.name,ap)||!ap.dotDotDotToken||ap.initializer||ap.modifiers?.length||ap.questionToken||!ar||!ts.isTypeReferenceNode(ar)||ar.typeArguments?.length!==1||ar.typeArguments.hasTrailingComma||!union||!ts.isUnionTypeNode(union)||union.types.length!==2||!part||!ts.isTypeReferenceNode(part)||part.typeArguments?.length!==1||part.typeArguments.hasTrailingComma||!ownT(part.typeArguments[0])||union.types[1].kind!==K.UndefinedKeyword||!ownT(arrow.type)||!lib(asym,"Array",[[L,I,57628,70549],[L,V,70873,70896],["lib.es2015.core.d.ts",I,853,3518],["lib.es2015.iterable.d.ts",I,2710,3130],["lib.es2015.symbol.wellknown.d.ts",I,3117,3361],["lib.es2016.array.include.d.ts",I,853,1208],["lib.es2019.array.d.ts",I,2152,3162],["lib.es2022.array.d.ts",I,853,1105]])||!lib(psym,"Partial",[[L,A,73752,73801]])||checker.resolveName("Array",arrow,ts.SymbolFlags.Type,false)!==asym||checker.resolveName("Partial",arrow,ts.SymbolFlags.Type,false)!==psym||lam.typeParams[0]!==at.name.text||lam.returns!==at.name.text||origins.get(lam.params[0])!==ap||lam.params[0].name!==ap.name.text||lam.params[0].rest!==true||mt?.kind!=="ts.generic"||mt.name!=="Array"||mt.args?.length!==1||mt.args[0]?.kind!=="ts.union"||mt.args[0].types?.length!==2||mt.args[0].types[0]?.kind!=="ts.generic"||mt.args[0].types[0].name!=="Partial"||mt.args[0].types[0].args?.length!==1||mt.args[0].types[0].args[0]!==at.name.text||mt.args[0].types[1]?.kind!=="ts.undefined"||origins.get(mt)!==ar)return null;
    // Reject actual conflicting global type/value/import binders even where
    // compiler recovery selects a pinned declaration despite the diagnostic.
    const typeNames=new Set(["Object","ObjectConstructor","Required","Array","Partial"]),valueNames=new Set(["Object","undefined"]);
    function conflicting(statements,global=false){const bad=(id,names)=>!!id&&ts.isIdentifier(id)&&names.has(id.text)&&(global||diagnosedName(id)||diagnostics.some(d=>d.code===2567&&d.start===id.getStart(file)&&d.end===id.end));return statements.some(s=>{if(ts.isModuleDeclaration(s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&ts.isModuleBlock(s.body))return conflicting(s.body.statements,true);if(ts.isModuleDeclaration(s))return global&&strictIdentifier(s.name)&&(typeNames.has(s.name.text)||valueNames.has(s.name.text))&&diagnosedName(s.name);if(ts.isTypeAliasDeclaration(s)||ts.isInterfaceDeclaration(s))return bad(s.name,typeNames);if(ts.isClassDeclaration(s)||ts.isEnumDeclaration(s))return bad(s.name,typeNames)||bad(s.name,valueNames);if(ts.isVariableStatement(s))return s.declarationList.declarations.some(d=>bindingNames(d.name).some(id=>bad(id,valueNames)));if(ts.isFunctionDeclaration(s))return bad(s.name,valueNames);if(ts.isImportDeclaration(s)){const cl=s.importClause,b=cl?.namedBindings,badImport=id=>bad(id,typeNames)||bad(id,valueNames);return !!cl&&(badImport(cl.name)||!!b&&(ts.isNamespaceImport(b)?badImport(b.name):b.elements.some(e=>badImport(e.name))));}if(ts.isImportEqualsDeclaration(s))return bad(s.name,typeNames)||bad(s.name,valueNames);return false;});}
    if(conflicting(file.statements))return null;
    if(ts.isImportSpecifier(hd)){
      const cl=hd.parent?.parent,decl=cl?.parent,from=decl?.moduleSpecifier,im=ir.body.find(x=>origins.get(x)===decl);
      if(hd.propertyName||!cl||!ts.isImportClause(cl)||!cl.isTypeOnly||cl.name||!cl.namedBindings||!ts.isNamedImports(cl.namedBindings)||cl.namedBindings.elements.length!==1||cl.namedBindings.elements[0]!==hd||!decl||!ts.isImportDeclaration(decl)||decl.parent!==file||decl.end>fn.getStart(file)||decl.attributes||decl.assertClause||!from||!ts.isStringLiteral(from)||im?.op!=="import"||im.style!=="named"||im.typeOnly!==true||im.items?.length!==1||origins.get(im.items[0])!==hd||im.items[0].name!==hn||im.items[0].alias!==null)return null;
      const ds=dx(decl);if(ds.length!==1||ds[0].code!==2792||ds[0].start!==from.getStart(file)||ds[0].end!==from.end||![p0.type,p1.type,rt,call.typeArguments[0],tp.constraint.type].every(n=>error(typeOf(n)))||!error(checker.getReturnTypeOfSignature(fsig))||!error(checker.getReturnTypeOfSignature(cs)))return null;
    }else if(ts.isTypeAliasDeclaration(hd)){
      const prior=ir.body.find(x=>origins.get(x)===hd),ht=hd.type,hmt=prior?.type;if(hd.parent!==file||hd.end>fn.getStart(file)||hd.typeParameters||hd.modifiers?.length||!ts.isTypeLiteralNode(ht)||!ht.members.length||prior?.op!=="ts.type_alias"||prior.name!==hn||hmt?.kind!=="ts.type_literal"||origins.get(hmt)!==ht||hmt.members?.length!==ht.members.length||dx(hd).length||!ht.members.every((p,i)=>ts.isPropertySignature(p)&&!!p.name&&strictIdentifier(p.name)&&p.questionToken&&!p.modifiers?.length&&p.type&&ts.isArrayTypeNode(p.type)&&p.type.elementType.kind===K.NumberKeyword&&hmt.members[i]?.name===p.name.text&&hmt.members[i].optional===true&&hmt.members[i].type?.kind==="list"&&hmt.members[i].type.element==="number"&&origins.get(hmt.members[i])===p)||typeOf(p0.type)!==typeOf(hd.name)||typeOf(p1.type)!==typeOf(hd.name)||checker.getReturnTypeOfSignature(cs)!==typeOf(rt)||checker.getReturnTypeOfSignature(fsig)!==typeOf(rt))return null;
    }else return null;
    const flags=[!og.grouped,!eqg.grouped,!args[0].grouped,!args[1].grouped];if(!flags.some(Boolean))return null;
    return {v,root,n,flags,leaves:[[cm,c.operatorToken,"&&"],[em,eq.operatorToken,"==="],[seg.args[0],args[0].node.operatorToken,"??"],[seg.args[1],args[1].node.operatorToken,"??"]]};
  }
  // LIRA-196: prove the actual ordinary direct const initializer. A
  // private candidate removes its outer wrapper only; the ordinary body
  // emitter and all existing specialized arrow lanes are unchanged.
  // LIRA-211: prove the existing shared expression and all earlier immutable
  // primitive dependencies before constructing the same native grouped nodes
  // as LIRA-193. Never perturb lexical records during tentative proof.
  function strictPrimitiveExpressionSites(ir){
    if(!topLevelBinaryInitializerMode&&!topLevelConditionalInitializerMode&&!topLevelUnaryInitializerMode&&!rawTemplateMode&&!ordinaryBlockArrowMode&&!ordinaryExpressionArrowBodyMode)return {initializers:false,conditionalInitializers:false,unaryInitializers:false,rawTemplates:false,blockArrows:false,arrowBodies:false,bareArrows:false};
    actualExpressionComments??=compilerComments(file);
    const dx=n=>diagnostics.some(d=>d.start<n.end&&n.getStart(file)<d.end);
    // Existing native trivia gates own leading and same-line trailing
    // comments. This packet is deliberately comment-free at the declaration,
    // including the historical raw-AST refusal with an actual file head.
    const reserved=moduleMarker(source)?.[0].length??0;
    const commented=n=>actualExpressionComments.some(c=>!(c.pos===0&&c.end<=reserved)&&(c.pos<n.end&&n.getFullStart()<c.end||c.pos>=n.end&&file.getLineAndCharacterOfPosition(c.pos).line===file.getLineAndCharacterOfPosition(n.end).line&&/^[^\S\r\n\u2028\u2029]*$/u.test(source.slice(n.end,c.pos))));
    const real=(n,k,spell)=>n?.kind===k&&n.getText(file)===spell;
    function selected(id,d){
      if(!id||!d||!strictIdentifier(id)||diagnosedName(id))return false;
      const sym=checker.getSymbolAtLocation(id);
      return sym?.valueDeclaration===d&&sym.declarations?.length===1&&sym.declarations[0]===d&&checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===sym;
    }
    function primitive(n){
      const f=checker.getTypeAtLocation(n).flags;
      if(f&ts.TypeFlags.NumberLike)return "number";
      if(f&ts.TypeFlags.StringLike)return "string";
      if(f&ts.TypeFlags.BooleanLike)return "boolean";
      if(f&ts.TypeFlags.Null)return "null";
      return null;
    }
    function declaration(st,m,allowAnnotation,arrowOwner=false,conditionalOwner=false){
      const list=st?.declarationList,d=list?.declarations?.[0];
      if(!st||!ts.isVariableStatement(st)||st.parent!==file||st.modifiers?.some(t=>t.kind!==K.ExportKeyword)||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||d.exclamationToken||!d.initializer||d.initializer.parent!==d||m?.op!=="define"||m.kind!=="constant"||m.name!==d.name.text||origins.get(m)!==st||scopeNames.get(d)!==m||!m.init||containsOpaque(m)||dx(st)||commented(st)||!arrowOwner&&!conditionalOwner&&(!primitive(d.name)||!primitive(d.initializer)))return null;
      const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file),off=st.modifiers?.length?1:0;
      if(sc.length!==off+2||sc[off]!==list||!real(sc[off+1],K.SemicolonToken,";")||sc[off+1].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc[0]!==d.name)return null;
      if(d.type){
        const kinds={number:K.NumberKeyword,string:K.StringKeyword,boolean:K.BooleanKeyword};
        if(!allowAnnotation||!real(d.type,kinds[primitive(d.name)],primitive(d.name))||m.type!==primitive(d.name)||primitive(d.name)!==primitive(d.initializer)||dc.length!==5||!real(dc[1],K.ColonToken,":")||dc[2]!==d.type||!real(dc[3],K.EqualsToken,"=")||dc[4]!==d.initializer)return null;
      }else if(m.type!==undefined||dc.length!==3||!real(dc[1],K.EqualsToken,"=")||dc[2]!==d.initializer)return null;
      return d;
    }
    const proven=new WeakMap();
    function dependency(id,seen){
      const d=checker.getSymbolAtLocation(id)?.valueDeclaration;
      if(!d||!ts.isVariableDeclaration(d)||!selected(id,d)||!selected(d.name,d)||d.end>=id.getStart(file)||seen.has(d))return false;
      if(proven.has(d))return proven.get(d);
      const st=d.parent?.parent,m=scopeNames.get(d);
      if(!ir.body.includes(m)||declaration(st,m,true)!==d)return false;
      const verified=!!proof(d.initializer,m.init,new Set([...seen,d]));
      proven.set(d,verified);return verified;
    }
    const sharedOp=op=>({"&&":"and","||":"or","===":"==","!==":"!="})[op]??op;
    function proof(n,m,seen,formals=null){
      if(!n||!m||dx(n)||!primitive(n))return null;
      if(ts.isParenthesizedExpression(n)){
        const c=n.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==n.expression||n.expression.parent!==n||!real(c[2],K.CloseParenToken,")"))return null;
        const inner=proof(n.expression,m,seen,formals);if(!inner)return null;
        // Every shared binary prints exactly one group. An actual single
        // group around every binary and none around leaves is the old shape.
        return {n,m,inner,hasBinary:inner.hasBinary,oldExact:!!inner.left&&inner.left.oldExact&&inner.right.oldExact};
      }
      if(origins.get(m)!==n)return null;
      if(strictOperator(n)){
        const op=n.operatorToken.getText(file),c=n.getChildren(file);
        if(formals&&["===","!=="].includes(op)||m.kind!=="binary"||m.op!==sharedOp(op)||c.length!==3||c[0]!==n.left||c[1]!==n.operatorToken||c[2]!==n.right||n.left.parent!==n||n.right.parent!==n||n.operatorToken.parent!==n)return null;
        const left=proof(n.left,m.left,seen,formals),right=proof(n.right,m.right,seen,formals);
        if(!left||!right)return null;
        // Conservative pure primitive operations, not a new coercion lane.
        const lt=primitive(n.left),rt=primitive(n.right);
        if(["-","*","/"].includes(op)&&(lt!=="number"||rt!=="number")||op==="+"&&(lt!==rt||!["number","string"].includes(lt))||["<",">","<=",">="].includes(op)&&(lt!==rt||!["number","string"].includes(lt))||["&&","||"].includes(op)&&(lt!=="boolean"||rt!=="boolean"))return null;
        return {n,m,left,right,hasBinary:true,oldExact:false};
      }
      if(ts.isIdentifier(n)){
        const actual=checker.getSymbolAtLocation(n)?.valueDeclaration;
        if(m.kind!=="ref"||m.name!==n.text||!(formals?.has(actual)?selected(n,actual):dependency(n,seen)))return null;
      }else if(ts.isNumericLiteral(n)){
        if(m.kind!=="literal"||m.type!=="number"||!Number.isFinite(m.value)||m.value!==Number(n.text)||String(m.value)!==n.getText(file))return null;
      }else if(ts.isStringLiteral(n)){
        if(m.kind!=="literal"||m.type!=="string"||m.value!==n.text||JSON.stringify(m.value)!==n.getText(file))return null;
      }else if([K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.kind)){
        const v=n.kind===K.NullKeyword?null:n.kind===K.TrueKeyword;
        if(m.kind!=="literal"||m.type!==(v===null?"null":"boolean")||m.value!==v||n.getText(file)!==String(v))return null;
      }else return null;
      return {n,m,oldExact:true,hasBinary:false};
    }
    // LIRA-196 packet2: the ordinary arrow owner is separate, but the
    // exact recursive primitive binary proof above is shared. Inferred type
    // predicates and the earlier fully legacy-exact bodies are not this lane.
    function arrowSite(m){
      const st=origins.get(m),d=declaration(st,m,false,true),root=d?.initializer,lambda=m.init;
      if(!root||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||!lambda.expression||containsOpaque(lambda))return null;
      const bare=ts.isArrowFunction(root),arrow=bare?root:ts.isParenthesizedExpression(root)?root.expression:null;
      if(!arrow||!ts.isArrowFunction(arrow)||bare&&!ordinaryExpressionArrowMode||arrow.modifiers?.length||arrow.typeParameters||arrow.type||ts.isBlock(arrow.body)||arrow.body.parent!==arrow||origins.get(lambda)!==arrow||lambda.params?.length!==arrow.parameters.length||arrow.parameters.hasTrailingComma||checker.getContextualType(arrow)!==undefined)return null;
      if(!bare){const c=root.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==arrow||arrow.parent!==root||!real(c[2],K.CloseParenToken,")"))return null;}
      const ac=arrow.getChildren(file),params=arrow.parameters,parts=ac[1]?.getChildren(file);
      if(ac.length!==5||!real(ac[0],K.OpenParenToken,"(")||ac[0].end!==params.pos||ac[1].kind!==K.SyntaxList||ac[1].pos!==params.pos||ac[1].end!==params.end||parts.length!==Math.max(0,params.length*2-1)||!parts.every((x,i)=>i%2?real(x,K.CommaToken,","):x===params[i/2])||!real(ac[2],K.CloseParenToken,")")||ac[3]!==arrow.equalsGreaterThanToken||!real(ac[3],K.EqualsGreaterThanToken,"=>")||ac[4]!==arrow.body)return null;
      const kinds={number:K.NumberKeyword,string:K.StringKeyword,boolean:K.BooleanKeyword};
      for(const [i,p]of params.entries()){
        const mp=lambda.params[i],c=p.getChildren(file),type=primitive(p.name);
        if(p.parent!==arrow||!selected(p.name,p)||p.name.text==="this"||p.modifiers?.length||p.questionToken||p.dotDotDotToken||p.initializer||!p.type||!type||!real(p.type,kinds[type],type)||mp?.name!==p.name.text||mp.type!==type||origins.get(mp)!==p||c.length!==3||c[0]!==p.name||!real(c[1],K.ColonToken,":")||c[2]!==p.type)return null;
      }
      if(new Set(params.map(p=>p.name.text)).size!==params.length)return null;
      const sig=checker.getSignatureFromDeclaration(arrow);
      if(sig?.declaration!==arrow||sig.parameters.length!==params.length||sig.parameters.some((p,i)=>p.valueDeclaration!==params[i])||checker.getTypePredicateOfSignature(sig)!==undefined)return null;
      const tree=proof(arrow.body,lambda.expression,new Set([d]),new Set(params));
      return tree?.hasBinary&&!tree.oldExact?{m,d,tree,lambda,arrow,bare}:null;
    }
    // LIRA-211 packet2: a conditional result may be a genuine homogeneous
    // compiler literal union. This separate domain proof never broadens the
    // existing binary/arrow primitive classifier or dependency grammar.
    function homogeneous(n){
      const type=checker.getTypeAtLocation(n);
      function domain(t){
        if(t.isUnion()){
          const parts=t.types.map(domain),first=parts[0];
          return first&&parts.every(x=>x===first)?first:null;
        }
        if(t.flags&(ts.TypeFlags.Number|ts.TypeFlags.NumberLiteral))return "number";
        if(t.flags&(ts.TypeFlags.String|ts.TypeFlags.StringLiteral))return "string";
        if(t.flags&(ts.TypeFlags.Boolean|ts.TypeFlags.BooleanLiteral))return "boolean";
        return null;
      }
      return domain(type);
    }
    function conditionalProof(n,m,seen){
      if(!n||!m||dx(n))return null;
      const result=homogeneous(n);if(!result)return null;
      if(ts.isParenthesizedExpression(n)){
        const c=n.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==n.expression||n.expression.parent!==n||!real(c[2],K.CloseParenToken,")"))return null;
        const inner=conditionalProof(n.expression,m,seen);if(!inner||homogeneous(n.expression)!==result)return null;
        // The shared writer synthesizes exactly one outer group for every
        // binary or conditional. Do not mark the fully authored old shape.
        const oldExact=inner.condition?inner.condition.oldExact&&inner.yes.oldExact&&inner.no.oldExact:!!inner.left&&inner.left.oldExact&&inner.right.oldExact;
        return {n,m,inner,oldExact};
      }
      if(ts.isConditionalExpression(n)){
        const c=n.getChildren(file);
        if(origins.get(m)!==n||m.kind!=="conditional"||c.length!==5||c[0]!==n.condition||c[1]!==n.questionToken||!real(c[1],K.QuestionToken,"?")||c[2]!==n.whenTrue||c[3]!==n.colonToken||!real(c[3],K.ColonToken,":")||c[4]!==n.whenFalse||[n.condition,n.questionToken,n.whenTrue,n.colonToken,n.whenFalse].some(x=>x.parent!==n)||homogeneous(n.condition)!=="boolean"||homogeneous(n.whenTrue)!==result||homogeneous(n.whenFalse)!==result)return null;
        const condition=conditionalProof(n.condition,m.condition,seen),yes=conditionalProof(n.whenTrue,m.then,seen),no=conditionalProof(n.whenFalse,m.else,seen);
        return condition&&yes&&no?{n,m,condition,yes,no,oldExact:false}:null;
      }
      // Condition/branch binary islands must pass the unchanged finite
      // primitive proof (including its original dependency and operator
      // checks), never a conditional-as-binary operand or a null operand.
      const tree=proof(n,m,seen);
      const nonNull=t=>!!t&&!!homogeneous(t.n)&&(!t.inner||nonNull(t.inner))&&(!t.left||nonNull(t.left)&&nonNull(t.right));
      return nonNull(tree)?tree:null;
    }
    function conditionalSite(m){
      const d=declaration(origins.get(m),m,false,false,true);if(!d)return null;
      let root=d.initializer;while(ts.isParenthesizedExpression(root))root=root.expression;
      if(!ts.isConditionalExpression(root)||!homogeneous(d.name)||homogeneous(d.name)!==homogeneous(d.initializer))return null;
      const tree=conditionalProof(d.initializer,m.init,new Set([d]));
      return tree&&!tree.oldExact?{m,d,tree}:null;
    }
    // LIRA-211 packet3: a shared unary writer wraps its operand, not
    // the entire expression. Keep exact authored legacy operand groups
    // unmarked, and prove only this ordinary root family before projection.
    function unaryProof(n,m,seen){
      if(!n||!m||dx(n)||!homogeneous(n))return null;
      if(ts.isParenthesizedExpression(n)){
        const c=n.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==n.expression||n.expression.parent!==n||!real(c[2],K.CloseParenToken,")"))return null;
        const inner=unaryProof(n.expression,m,seen);if(!inner||homogeneous(n.expression)!==homogeneous(n))return null;
        return {n,m,inner,oldExact:!!inner.left&&inner.left.oldExact&&inner.right.oldExact};
      }
      if(strictPrefix(n)){
        const c=n.getChildren(file),token=n.getFirstToken(file),minus=n.operator===K.MinusToken,domain=minus?"number":"boolean";
        if(minus&&(ts.isNumericLiteral(n.operand)||ts.isBigIntLiteral(n.operand))||origins.get(m)!==n||m.kind!=="unary"||m.op!==(minus?"-":"not")||c.length!==2||c[0]!==token||!real(token,n.operator,minus?"-":"!")||c[1]!==n.operand||n.operand.parent!==n||homogeneous(n.operand)!==domain||homogeneous(n)!==domain)return null;
        const operand=unaryProof(n.operand,m.expr,seen);
        if(!operand)return null;
        // The extra operand group is legacy-exact only when its child
        // itself has exactly the old emitted form (including inner groups).
        return {n,m,operand,oldExact:!!operand.inner&&operand.inner.oldExact};
      }
      const tree=proof(n,m,seen);
      const nonNull=t=>!!t&&!!homogeneous(t.n)&&(!t.inner||nonNull(t.inner))&&(!t.left||nonNull(t.left)&&nonNull(t.right));
      return nonNull(tree)?tree:null;
    }
    function unarySite(m){
      const d=declaration(origins.get(m),m,false);if(!d)return null;
      let root=d.initializer;while(ts.isParenthesizedExpression(root))root=root.expression;
      if(!strictPrefix(root)||!homogeneous(d.name)||homogeneous(d.name)!==homogeneous(d.initializer))return null;
      const tree=unaryProof(d.initializer,m.init,new Set([d]));
      return tree&&!tree.oldExact?{m,d,tree}:null;
    }
    // LIRA-212: only the old shared template's raw lexical token mismatch.
    // No new template/dependency grammar or arbitrary native text lane.
    function templateSite(m){
      const d=declaration(origins.get(m),m,false),n=d?.initializer,v=m.init;
      if(!n||v?.kind!=="template"||origins.get(v)!==n||!Array.isArray(v.parts)||primitive(d.name)!=="string"||primitive(n)!=="string")return null;
      const noSub=ts.isNoSubstitutionTemplateLiteral(n);
      if(!noSub&&!ts.isTemplateExpression(n))return null;
      const spansList=noSub?[]:n.templateSpans,tokens=noSub?[n]:[n.head,...spansList.map(s=>s.literal)],chunks=[],rawTokens=[],parts=[],leaves={};
      if(!noSub&&(!spansList.length||n.head.parent!==n||n.getChildren(file).length!==2||n.getChildren(file)[0]!==n.head||n.getChildren(file)[1].kind!==K.SyntaxList||!n.getChildren(file)[1].getChildren(file).every((s,i)=>s===spansList[i])||n.getChildren(file)[1].getChildren(file).length!==spansList.length))return null;
      const tick=String.fromCharCode(96),interpolation="$"+"{";
      let mismatch=false,at=0;
      for(const [i,t]of tokens.entries()){
        const first=i===0,last=i===tokens.length-1,open=first?tick:"}",close=last?tick:interpolation,kind=noSub?K.NoSubstitutionTemplateLiteral:first?K.TemplateHead:last?K.TemplateTail:K.TemplateMiddle;
        if(t.kind!==kind||typeof t.rawText!=="string"||typeof t.text!=="string"||t.getText(file)!==open+t.rawText+close||t.templateFlags&ts.TokenFlags.ContainsInvalidEscape||dx(t))return null;
        if(i>0){
          const s=spansList[i-1],e=s.expression,c=s.getChildren(file),part=v.parts[at++];
          if(s.parent!==n||t.parent!==s||e.parent!==s||c.length!==2||c[0]!==e||c[1]!==t||!(ts.isIdentifier(e)||ts.isNumericLiteral(e)||[K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(e.kind))||!proof(e,part,new Set([d])))return null;
          parts.push(part);
        }
        if(t.text){
          const chunk=v.parts[at++];if(chunk?.kind!=="literal"||chunk.type!=="string"||chunk.value!==t.text)return null;
        }
        chunks.push(t.text);rawTokens.push(t.getText(file));leaves["rawTokens/"+i]=t;
        // Exact unchanged old shared template escaping, only compare actual
        // raw chunk spelling (substitution leaves are canonical by proof).
        const legacy=t.text.replace(/[\\`]|\$\{|\r/g,m=>m==="\r"?"\\r":"\\"+m);
        mismatch||=legacy!==t.rawText;
      }
      if(at!==v.parts.length||!mismatch)return null;
      return {m,d,n,v,chunks,parts,rawTokens,leaves};
    }
    // LIRA-256: prove an ordinary direct lexical block arrow only when
    // all existing statement and expression spellings already survive.
    // The independently branded writer removes only the outer wrapper.
    function blockArrowSite(m){
      const d=declaration(origins.get(m),m,false,true),arrow=d?.initializer,lambda=m.init;
      if(!arrow||!ts.isArrowFunction(arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.parameters.hasTrailingComma||!ts.isBlock(arrow.body)||arrow.body.parent!==arrow||file.parseDiagnostics?.length||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||origins.get(lambda)!==arrow||lambda.expression||!Array.isArray(lambda.body)||lambda.body.length!==arrow.body.statements.length||lambda.params?.length!==arrow.parameters.length||checker.getContextualType(arrow)!==undefined||containsOpaque(lambda))return null;
      const c=arrow.getChildren(file),params=arrow.parameters,parts=c[1]?.getChildren(file),off=arrow.type?2:0,kinds={number:K.NumberKeyword,string:K.StringKeyword,boolean:K.BooleanKeyword,void:K.VoidKeyword};
      if(c.length!==5+off||!real(c[0],K.OpenParenToken,"(")||c[0].end!==params.pos||c[1].kind!==K.SyntaxList||c[1].pos!==params.pos||c[1].end!==params.end||parts.length!==Math.max(0,params.length*2-1)||!parts.every((x,i)=>i%2?real(x,K.CommaToken,","):x===params[i/2])||!real(c[2],K.CloseParenToken,")")||c[3+off]!==arrow.equalsGreaterThanToken||!real(c[3+off],K.EqualsGreaterThanToken,"=>")||c[4+off]!==arrow.body)return null;
      const own=new Set();
      for(const [i,p]of params.entries()){
        const mp=lambda.params[i],pc=p.getChildren(file),type=primitive(p.name);
        if(p.parent!==arrow||!selected(p.name,p)||p.name.text==="this"||p.modifiers?.length||p.questionToken||p.dotDotDotToken||p.initializer||!p.type||!["number","string","boolean"].includes(type)||!real(p.type,kinds[type],type)||mp?.name!==p.name.text||mp.type!==type||origins.get(mp)!==p||pc.length!==3||pc[0]!==p.name||!real(pc[1],K.ColonToken,":")||pc[2]!==p.type)return null;
        own.add(p);
      }
      if(new Set(params.map(p=>p.name.text)).size!==params.length)return null;
      if(arrow.type){const type=lambda.returns;if(!Object.hasOwn(kinds,type)||!real(c[3],K.ColonToken,":")||c[4]!==arrow.type||!real(arrow.type,kinds[type],type))return null;}
      else if(lambda.returns!==null)return null;
      const sig=checker.getSignatureFromDeclaration(arrow);
      if(sig?.declaration!==arrow||sig.parameters.length!==params.length||sig.parameters.some((p,i)=>p.valueDeclaration!==params[i])||checker.getTypePredicateOfSignature(sig)!==undefined)return null;
      const retType=checker.getReturnTypeOfSignature(sig);
      if(!(retType.flags&(ts.TypeFlags.NumberLike|ts.TypeFlags.StringLike|ts.TypeFlags.BooleanLike|ts.TypeFlags.Null|ts.TypeFlags.Void)))return null;
      const body=arrow.body,bc=body.getChildren(file),items=body.statements;
      if(bc.length!==3||!real(bc[0],K.OpenBraceToken,"{")||bc[1].kind!==K.SyntaxList||bc[1].getChildren(file).length!==items.length||!bc[1].getChildren(file).every((x,i)=>x===items[i])||!real(bc[2],K.CloseBraceToken,"}")||bc[2].end!==body.end)return null;
      const seen=new Set([d]);
      function simple(n,v){return !!n&&(strictIdentifier(n)||ts.isNumericLiteral(n)||ts.isStringLiteral(n)||[K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.kind))&&!!proof(n,v,seen,own);}
      for(const [i,st]of items.entries()){
        const v=lambda.body[i],sc=st.getChildren(file),last=st.getLastToken(file);
        if(st.parent!==body||origins.get(v)!==st||!real(last,K.SemicolonToken,";")||last.end!==st.end)return null;
        if(ts.isVariableStatement(st)){
          const list=st.declarationList,local=list.declarations[0],lc=list.getChildren(file),dc=local?.getChildren(file);
          if(st.modifiers?.length||sc.length!==2||sc[0]!==list||sc[1]!==last||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==local||!local||local.parent!==list||!selected(local.name,local)||local.exclamationToken||!local.initializer||local.initializer.parent!==local||v.op!=="define"||v.kind!=="constant"||v.name!==local.name.text||scopeNames.get(local)!==v||!simple(local.initializer,v.init)||dc[0]!==local.name)return null;
          if(local.type){
            const type=primitive(local.name);if(!["number","string","boolean"].includes(type)||!real(local.type,kinds[type],type)||v.type!==type||primitive(local.initializer)!==type||dc.length!==5||!real(dc[1],K.ColonToken,":")||dc[2]!==local.type||!real(dc[3],K.EqualsToken,"=")||dc[4]!==local.initializer)return null;
          }else if(v.type!==undefined||dc.length!==3||!real(dc[1],K.EqualsToken,"=")||dc[2]!==local.initializer)return null;
          own.add(local);
        }else if(ts.isReturnStatement(st)){
          if(i!==items.length-1||v.op!=="return"||!real(sc[0],K.ReturnKeyword,"return")||sc.at(-1)!==last)return null;
          if(st.expression){
            const e=st.expression;
            if(sc.length!==3||sc[1]!==e||e.parent!==st)return null;
            if(!simple(e,v.value)){
              const tree=proof(e,v.value,seen,own);
              if(!ts.isParenthesizedExpression(e)||!tree?.hasBinary||!tree.oldExact)return null;
            }
          }else if(sc.length!==2||v.value!==null)return null;
        }else return null;
      }
      return {m,d,arrow,lambda};
    }
    const sites=[],conditionals=[],unaries=[],templates=[],blockArrows=[],arrows=[];
    // All proofs finish before any original body/dependency is changed.
    for(const m of ir.body){
      if(topLevelBinaryInitializerMode){
        const d=declaration(origins.get(m),m,false);
        if(d){const tree=proof(d.initializer,m.init,new Set([d]));if(tree?.hasBinary&&!tree.oldExact)sites.push({m,d,tree});}
      }
      if(topLevelConditionalInitializerMode){const site=conditionalSite(m);if(site)conditionals.push(site);}
      if(topLevelUnaryInitializerMode){const site=unarySite(m);if(site)unaries.push(site);}
      if(rawTemplateMode){const site=templateSite(m);if(site)templates.push(site);}
      if(ordinaryBlockArrowMode){const site=blockArrowSite(m);if(site)blockArrows.push(site);}
      if(ordinaryExpressionArrowBodyMode){const site=arrowSite(m);if(site)arrows.push(site);}
    }
    function project(t){
      const {n,m}=t;
      if(t.inner){const value=mark(n,{kind:"ts.expression_group",open:"(",expr:project(t.inner),close:")",text:n.getText(file)});expressionSyntaxLeaves.set(value,{open:n.getFirstToken(file),close:n.getLastToken(file)});return value;}
      if(t.left){const value=mark(n,{kind:"ts.grouped_binary",operator:n.operatorToken.getText(file),left:project(t.left),right:project(t.right),text:n.getText(file)});expressionSyntaxLeaves.set(value,{operator:n.operatorToken});return value;}
      if(t.operand){const token=n.getFirstToken(file),value=mark(n,{kind:"ts.grouped_unary",operator:token.getText(file),expr:project(t.operand),text:n.getText(file)});expressionSyntaxLeaves.set(value,{operator:token});return value;}
      if(t.condition){const value=mark(n,{kind:"ts.grouped_conditional",condition:project(t.condition),question:"?",then:project(t.yes),colon:":",else:project(t.no),text:n.getText(file)});expressionSyntaxLeaves.set(value,{question:n.questionToken,colon:n.colonToken});return value;}
      return m;
    }
    for(const {m,d,tree}of sites){
      if(m.init!==tree.m||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict top-level binary initializer requires its exact surviving declaration");
      m.init=project(tree);
    }
    for(const {m,d,tree}of conditionals){
      if(m.init!==tree.m||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict top-level conditional initializer requires its exact surviving declaration");
      m.init=project(tree);
    }
    for(const {m,d,tree}of unaries){
      if(m.init!==tree.m||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict top-level unary initializer requires its exact surviving declaration");
      m.init=project(tree);
    }
    for(const {m,d,n,v,chunks,parts,rawTokens,leaves}of templates){
      if(m.init!==v||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m||origins.get(v)!==n)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict raw template requires its exact surviving declaration");
      const value=mark(n,{kind:"ts.template",chunks,parts,text:n.getText(file),rawTokens});expressionSyntaxLeaves.set(value,leaves);m.init=value;
    }
    for(const {m,d,arrow,lambda}of blockArrows){
      if(m.init!==lambda||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m||origins.get(lambda)!==arrow)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict ordinary block arrow requires its exact surviving declaration");
      lambda.bareOrdinaryBlockArrowInitializer=true;
    }
    let bareArrows=false;
    for(const {m,d,tree,lambda,arrow,bare}of arrows){
      if(m.init!==lambda||lambda.expression!==tree.m||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m||origins.get(lambda)!==arrow)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict ordinary binary arrow body requires its exact surviving declaration");
      lambda.expression=project(tree);
      if(bare){lambda.bareOrdinaryExpressionArrowInitializer=true;bareArrows=true;}
    }
    return {initializers:sites.length>0,conditionalInitializers:conditionals.length>0,unaryInitializers:unaries.length>0,rawTemplates:templates.length>0,blockArrows:blockArrows.length>0,arrowBodies:arrows.length>0,bareArrows};
  }
  function strictOrdinaryExpressionArrowSite(ir,model){
    if(!ordinaryExpressionArrowMode||model?.op!=="define"||model.kind!=="constant"||model.type!==undefined)return null;
    const st=origins.get(model),list=st?.declarationList,d=list?.declarations?.[0],arrow=d?.initializer,lambda=model.init;
    const real=(n,k,spell)=>n?.kind===k&&n.getText(file)===spell;
    const selected=(n,b)=>!!n&&!!b&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===b;
    const dx=n=>diagnostics.some(x=>x.start<n.end&&n.getStart(file)<x.end);
    const visible=(id,owner)=>checker.resolveName(id.text,owner,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(id);
    // A type spelling alone is not binding proof. A recovered duplicate
    // alias or unresolved dependency can still be selected by the checker
    // without a diagnostic at the arrow. Keep this lane conservative:
    // intrinsic types and simple structural combinations of those types,
    // or a unique genuinely modeled same-source alias with the same proof.
    function provenType(n,seen=new Set()){
      if(!n||dx(n))return false;
      if([K.NumberKeyword,K.StringKeyword,K.BooleanKeyword,K.BigIntKeyword,K.SymbolKeyword,K.UnknownKeyword,K.AnyKeyword,K.NeverKeyword,K.VoidKeyword,K.ObjectKeyword,K.UndefinedKeyword].includes(n.kind))return true;
      if(ts.isLiteralTypeNode(n))return [K.StringLiteral,K.NumericLiteral,K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.literal.kind);
      if(ts.isParenthesizedTypeNode(n))return provenType(n.type,seen);
      if(ts.isArrayTypeNode(n))return provenType(n.elementType,seen);
      if(ts.isUnionTypeNode(n)||ts.isIntersectionTypeNode(n))return n.types.every(t=>provenType(t,seen));
      if(!ts.isTypeReferenceNode(n)||n.typeArguments||!strictIdentifier(n.typeName))return false;
      const symbol=checker.getSymbolAtLocation(n.typeName),b=symbol?.declarations?.[0],prior=ir.body.find(x=>origins.get(x)===b);
      if(!b||!ts.isTypeAliasDeclaration(b)||b.parent!==file||b.typeParameters||!selected(n.typeName,b)||!selected(b.name,b)||checker.resolveName(n.typeName.text,n,ts.SymbolFlags.Type,false)!==symbol||dx(b)||seen.has(b)||prior?.op!=="ts.type_alias"||prior.name!==b.name.text||containsOpaque(prior))return false;
      return provenType(b.type,new Set([...seen,b]));
    }
    function plain(p,m,owner){
      if(!p||p.parent!==owner||!selected(p.name,p)||p.name.text==="this"||!p.type||p.modifiers?.length||p.questionToken||p.dotDotDotToken||p.initializer||m?.name!==p.name.text||origins.get(m)!==p||m.type==null||containsOpaque(m)||!provenType(p.type))return false;
      const c=p.getChildren(file);return c.length===3&&c[0]===p.name&&real(c[1],K.ColonToken,":")&&c[2]===p.type&&typeContext.sameTypeSyntax(p.type,emitTsType(m.type));
    }
    function args(c,items){
      const parts=c?.getChildren(file);return c?.kind===K.SyntaxList&&c.pos===items.pos&&c.end===items.end&&!items.hasTrailingComma&&parts.length===Math.max(0,items.length*2-1)&&parts.every((x,i)=>i%2?real(x,K.CommaToken,","):x===items[i/2]);
    }
    if(!st||!ts.isVariableStatement(st)||st.parent!==file||st.modifiers?.some(t=>t.kind!==K.ExportKeyword)||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||!visible(d.name,d)||model.name!==d.name.text||d.type||d.exclamationToken||!arrow||!ts.isArrowFunction(arrow)||arrow.parent!==d||arrow.modifiers?.length||arrow.typeParameters||arrow.type||ts.isBlock(arrow.body)||arrow.body.parent!==arrow||file.parseDiagnostics?.length||dx(st)||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||origins.get(lambda)!==arrow||lambda.params?.length!==arrow.parameters.length||!lambda.expression||containsOpaque(lambda)||!arrow.parameters.every((p,i)=>plain(p,lambda.params[i],arrow))||new Set(arrow.parameters.map(p=>p.name.text)).size!==arrow.parameters.length)return null;
    const lc=list.getChildren(file),dc=d.getChildren(file),ac=arrow.getChildren(file),sc=st.getChildren(file),off=st.modifiers?.length?1:0;
    if(sc.length!==off+2||sc[off]!==list||!real(sc[off+1],K.SemicolonToken,";")||sc[off+1].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==arrow||ac.length!==5||!real(ac[0],K.OpenParenToken,"(")||ac[0].end!==arrow.parameters.pos||!args(ac[1],arrow.parameters)||!real(ac[2],K.CloseParenToken,")")||ac[3]!==arrow.equalsGreaterThanToken||!real(ac[3],K.EqualsGreaterThanToken,"=>")||ac[4]!==arrow.body)return null;
    const sig=checker.getSignatureFromDeclaration(arrow);
    if(sig?.declaration!==arrow||sig.parameters.length!==arrow.parameters.length||sig.parameters.some((x,i)=>x.valueDeclaration!==arrow.parameters[i])||checker.getContextualType(arrow)!==undefined)return null;
    actualExpressionComments??=compilerComments(file);if(actualExpressionComments.some(c=>c.pos<st.end&&st.getStart(file)<c.end))return null;
    function literal(n,m){
      return origins.get(m)===n&&m?.kind==="literal"&&(
        n.kind===K.NumericLiteral&&m.type==="number"&&String(m.value)===n.getText(file)||
        n.kind===K.StringLiteral&&m.type==="string"&&m.value===n.text||
        n.kind===K.TrueKeyword&&m.type==="boolean"&&m.value===true||
        n.kind===K.FalseKeyword&&m.type==="boolean"&&m.value===false||
        n.kind===K.NullKeyword&&m.type==="null"&&m.value===null);
    }
    function modelAt(value,node){
      if(!value||typeof value!=="object")return undefined;
      if(origins.get(value)===node&&value.op==="define")return value;
      for(const v of Object.values(value)){const found=modelAt(v,node);if(found)return found;}
    }
    function enclosing(n,owner){for(let p=n;p;p=p.parent)if(p===owner)return true;return false;}
    // An inferred selected declaration can itself depend on an erroneous
    // type or assertion without a use-site diagnostic. Follow only the
    // actual simple immutable initializer graph; never infer arbitrary calls
    // or assertion-bearing values. The finite path set prevents cycles.
    function provenConst(b,seen=new Set(),helper=null){
      if(!b||!ts.isVariableDeclaration(b)||!b.initializer||!selected(b.name,b)||!ts.isVariableDeclarationList(b.parent)||!(b.parent.flags&ts.NodeFlags.Const)||b.parent.declarations.length!==1||!ts.isVariableStatement(b.parent.parent)||seen.has(b))return false;
      const st=b.parent.parent,global=st.parent===file,prior=global?ir.body.find(x=>origins.get(x)===st):helper&&enclosing(st,helper.body)?modelAt(ir,st):undefined;
      if(global&&(b.end>arrow.getStart(file)||!visible(b.name,b))||!prior||prior.op!=="define"||prior.kind!=="constant"||prior.name!==b.name.text||!prior.init||containsOpaque(prior)||dx(st)||b.type&&(prior.type===undefined||!provenType(b.type)||!typeContext.sameTypeSyntax(b.type,emitTsType(prior.type))))return false;
      function init(n){
        if(!n)return false;
        if([K.NumericLiteral,K.StringLiteral,K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.kind))return true;
        if(ts.isIdentifier(n)){
          const decl=checker.getSymbolAtLocation(n)?.valueDeclaration;
          return selected(n,decl)&&((helper?.parameters.includes(decl))||decl?.end<n.getStart(file)&&provenConst(decl,new Set([...seen,b]),helper));
        }
        if(ts.isArrayLiteralExpression(n))return n.elements.every(init);
        if(ts.isObjectLiteralExpression(n))return n.properties.every(p=>ts.isPropertyAssignment(p)&&(strictIdentifier(p.name)||ts.isStringLiteral(p.name)||ts.isNumericLiteral(p.name))&&init(p.initializer));
        return false;
      }
      return init(b.initializer);
    }
    function provenHelperBody(fn){
      let valid=true;
      function visit(n){
        if(!valid)return;
        // These are outside this particular inferred-return proof, even
        // when they have an independent existing IR representation.
        if(ts.isAsExpression(n)||ts.isTypeAssertionExpression(n)||ts.isSatisfiesExpression(n)||ts.isNonNullExpression(n)||ts.isFunctionLike(n)||ts.isClassLike(n)){valid=false;return;}
        if(ts.isReturnStatement(n)&&n.expression&&!ts.isIdentifier(n.expression)&&![K.NumericLiteral,K.StringLiteral,K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.expression.kind)){valid=false;return;}
        if(ts.isTypeNode(n)){if(!provenType(n))valid=false;return;}
        if(ts.isVariableDeclaration(n)&&!provenConst(n,new Set(),fn)){valid=false;return;}
        if(ts.isIdentifier(n)){
          const parent=n.parent;
          if(!(ts.isVariableDeclaration(parent)&&parent.name===n)&&!(ts.isPropertyAccessExpression(parent)&&parent.name===n)&&!(ts.isPropertyAssignment(parent)&&parent.name===n)){
            const d=checker.getSymbolAtLocation(n)?.valueDeclaration;
            if(!selected(n,d)||!fn.parameters.includes(d)&&!provenConst(d,new Set(),fn)){valid=false;return;}
          }
        }
        ts.forEachChild(n,visit);
      }
      visit(fn.body);return valid;
    }
    function ref(n,m,ownOnly=false){
      if(!n||!strictIdentifier(n)||m?.kind!=="ref"||origins.get(m)!==n||m.name!==n.text)return false;
      const b=checker.getSymbolAtLocation(n)?.valueDeclaration;
      if(!selected(n,b))return false;
      if(arrow.parameters.includes(b))return true;
      return !ownOnly&&ts.isVariableDeclaration(b)&&!!b.parent?.parent&&b.parent.parent.parent===file&&b.end<st.getStart(file)&&provenConst(b);
    }
    function call(n,m){
      if(!ts.isCallExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||n.typeArguments||!strictIdentifier(n.expression)||m?.kind!=="call"||origins.get(m)!==n||m.callee?.kind!=="ref"||m.callee.name!==n.expression.text||["print","append"].includes(m.callee.name)||origins.get(m.callee)!==n.expression||m.args?.length!==n.arguments.length||!n.arguments.every((a,i)=>ref(a,m.args[i],true)||literal(a,m.args[i])))return false;
      const b=checker.getSymbolAtLocation(n.expression)?.valueDeclaration,prior=ir.body.find(x=>origins.get(x)===b),cs=checker.getResolvedSignature(n);
      if(!b||!ts.isFunctionDeclaration(b)||b.parent!==file||b.end>st.getStart(file)||!b.body||!b.name||!selected(n.expression,b)||!selected(b.name,b)||!visible(b.name,b)||file.statements.some(x=>x!==b&&ts.isFunctionDeclaration(x)&&x.name?.text===b.name.text)||b.asteriskToken||b.modifiers?.some(t=>t.kind!==K.ExportKeyword)||b.typeParameters||b.type&&!provenType(b.type)||structurallyDiagnosedHeader(b)||dx(b)||prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||!b.parameters.every((p,i)=>plain(p,prior.params[i],b))||prior.params?.length!==b.parameters.length||cs?.declaration!==b||cs.parameters.length!==b.parameters.length||cs.parameters.some((x,i)=>x.valueDeclaration!==b.parameters[i])||checker.getSignatureFromDeclaration(b)?.declaration!==b||!provenHelperBody(b))return false;
      const c=n.getChildren(file);return c.length===4&&c[0]===n.expression&&real(c[1],K.OpenParenToken,"(")&&c[1].end===n.arguments.pos&&args(c[2],n.arguments)&&real(c[3],K.CloseParenToken,")");
    }
    const body=arrow.body,m=lambda.expression;
    let valid=literal(body,m)||ref(body,m)||call(body,m);
    // The existing writer already produces one group for a shared binary.
    // Admit only an actual authored single group around the exact stable
    // arithmetic proof; never repair a bare body or add a new group facet.
    if(!valid&&ts.isParenthesizedExpression(body)){
      const n=body.expression,c=body.getChildren(file);
      valid=c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===n&&n.parent===body&&real(c[2],K.CloseParenToken,")")&&ts.isBinaryExpression(n)&&n.operatorToken.kind===K.PlusToken&&m.kind==="binary"&&m.op==="+"&&origins.get(m)===n&&(ref(n.left,m.left)||literal(n.left,m.left))&&(ref(n.right,m.right)||literal(n.right,m.right));
    }
    return valid?lambda:null;
  }

  function strictObjectRecordArrowSite(ir,model){
    if(!objectRecordArrowMode||model?.op!=="define"||model.kind!=="constant"||model.modifiers?.export!==true||model.type!==undefined)return null;
    const st=origins.get(model),list=st?.declarationList,d=list?.declarations?.[0],arrow=d?.initializer,lambda=model.init;
    const real=(n,k,spell)=>n?.kind===k&&n.getText(file)===spell;
    const selected=(id,decl)=>!!id&&strictIdentifier(id)&&!diagnosedName(id)&&checker.getSymbolAtLocation(id)?.declarations?.length===1&&checker.getSymbolAtLocation(id).declarations[0]===decl;
    const dx=(n,end=n.end)=>diagnostics.filter(x=>x.start<end&&n.getStart(file)<x.end);
    function tokenList(n,items,leading,trailing,allowTrailing=false){
      const c=n.getChildren(file),sl=c[1],children=sl?.getChildren(file);
      if(c.length!==3||!real(c[0],leading[0],leading[1])||c[0].end!==items.pos||sl?.kind!==K.SyntaxList||sl.pos!==items.pos||sl.end!==items.end||!real(c[2],trailing[0],trailing[1])||c[2].end!==n.end||(!allowTrailing&&items.hasTrailingComma))return false;
      return children?.length===items.length*2-1+(items.hasTrailingComma?1:0)&&children.every((x,i)=>i%2?real(x,K.CommaToken,","):x===items[i/2]&&x.parent===n);
    }
    function typeBinding(n){return n&&ts.isTypeReferenceNode(n)&&!n.typeArguments&&strictIdentifier(n.typeName)?checker.getSymbolAtLocation(n.typeName):undefined;}
    function plain(p,owner){return !!p&&p.parent===owner&&selected(p.name,p)&&p.name.text!=="this"&&!!p.type&&!p.modifiers?.length&&!p.questionToken&&!p.dotDotDotToken;}
    if(!st||!ts.isVariableStatement(st)||st.parent!==file||st.modifiers?.length!==1||!real(st.modifiers[0],K.ExportKeyword,"export")||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||model.name!==d.name.text||d.type||d.exclamationToken||!arrow||!ts.isArrowFunction(arrow)||arrow.parent!==d||arrow.modifiers?.length||arrow.typeParameters||arrow.parameters.length!==2||arrow.parameters.hasTrailingComma||!arrow.type||!ts.isTypeReferenceNode(arrow.type)||!ts.isParenthesizedExpression(arrow.body)||arrow.body.parent!==arrow||!ts.isObjectLiteralExpression(arrow.body.expression)||arrow.body.expression.parent!==arrow.body||dx(st).length||file.parseDiagnostics?.length||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||origins.get(lambda)!==arrow||lambda.params?.length!==2||lambda.body||lambda.typeParams||lambda.typeBounds||containsOpaque(lambda))return null;
    const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file),ac=arrow.getChildren(file),pl=ac[1]?.getChildren(file),group=arrow.body,obj=group.expression,gc=group.getChildren(file),m=lambda.expression;
    if(sc.length!==3||sc[0].kind!==K.SyntaxList||sc[0].getChildren(file).length!==1||sc[0].getChildren(file)[0]!==st.modifiers[0]||sc[1]!==list||!real(sc[2],K.SemicolonToken,";")||sc[2].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==arrow||ac.length!==7||!real(ac[0],K.OpenParenToken,"(")||ac[0].end!==arrow.parameters.pos||ac[1].kind!==K.SyntaxList||ac[1].pos!==arrow.parameters.pos||ac[1].end!==arrow.parameters.end||pl.length!==3||pl[0]!==arrow.parameters[0]||!real(pl[1],K.CommaToken,",")||pl[2]!==arrow.parameters[1]||!real(ac[2],K.CloseParenToken,")")||!real(ac[3],K.ColonToken,":")||ac[4]!==arrow.type||ac[5]!==arrow.equalsGreaterThanToken||!real(ac[5],K.EqualsGreaterThanToken,"=>")||ac[6]!==group||gc.length!==3||!real(gc[0],K.OpenParenToken,"(")||gc[1]!==obj||!real(gc[2],K.CloseParenToken,")")||gc[2].end!==group.end||obj.properties.length!==4||!tokenList(obj,obj.properties,[K.OpenBraceToken,"{"],[K.CloseBraceToken,"}"],true)||m?.kind!=="record"||origins.get(m)!==obj||m.fields?.length!==4)return null;
    actualExpressionComments??=compilerComments(file);if(actualExpressionComments.some(c=>c.pos<st.end&&st.getStart(file)<c.end))return null;
    const [p0,p1]=arrow.parameters,hookSymbol=typeBinding(p0.type),hookDecl=hookSymbol?.declarations?.[0],typeName=p0.type?.typeName?.text,ret=arrow.type,required=checker.getSymbolAtLocation(ret.typeName);
    if(!hookDecl||hookSymbol.declarations.length!==1||!selected(p0.type.typeName,hookDecl)||!selected(p1.type?.typeName,hookDecl)||!typeName||p0.name.text===p1.name.text||!required||required.declarations?.length!==1||required.declarations[0].getSourceFile().fileName!=="lib.es5.d.ts"||!ts.isTypeAliasDeclaration(required.declarations[0])||required.declarations[0].getText()!=="type Required<T> = {\n    [P in keyof T]-?: T[P];\n};")return null;
    // A diagnosed source type declaration in the global lexical scope can
    // recover to the library alias despite TS2300. Reject that actual type
    // binder (including a global enum, TS2567), not an unrelated value
    // name or nested/use-site diagnostic. The library type alias cannot
    // merge with a source global type declaration.
    function recoveredRequiredBinder(statements,global=false){
      const bad=id=>!!id&&strictIdentifier(id)&&id.text==="Required"&&(global||diagnosedName(id)||diagnostics.some(d=>d.code===2567&&d.start===id.getStart(file)&&d.end===id.end));
      return statements.some(s=>{
        if(ts.isModuleDeclaration(s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&ts.isModuleBlock(s.body))return recoveredRequiredBinder(s.body.statements,true);
        if(ts.isInterfaceDeclaration(s)||ts.isTypeAliasDeclaration(s)||ts.isClassDeclaration(s)||ts.isEnumDeclaration(s))return bad(s.name);
        if(ts.isImportDeclaration(s)){const cl=s.importClause,b=cl?.namedBindings;return !!cl&&((global||cl.isTypeOnly)&&(bad(cl.name)||!!b&&ts.isNamespaceImport(b)&&bad(b.name))||!!b&&ts.isNamedImports(b)&&b.elements.some(e=>(global||cl.isTypeOnly||e.isTypeOnly)&&bad(e.name)));}
        if(ts.isImportEqualsDeclaration(s))return (global||s.isTypeOnly)&&bad(s.name);
        return false;
      });
    }
    if(recoveredRequiredBinder(file.statements))return null;
    function hook(n){return typeBinding(n)===hookSymbol&&selected(n.typeName,hookDecl);}
    function req(n,v){
      if(!n||!ts.isTypeReferenceNode(n)||!strictIdentifier(n.typeName)||n.typeName.text!=="Required"||checker.getSymbolAtLocation(n.typeName)!==required||n.typeArguments?.length!==1||n.typeArguments.hasTrailingComma||!hook(n.typeArguments[0])||v?.kind!=="ts.generic"||v.name!=="Required"||v.args?.length!==1||v.args[0]!==typeName||origins.get(v)!==n)return false;
      const c=n.getChildren(file),a=c[2]?.getChildren(file);return c.length===4&&c[0]===n.typeName&&real(c[1],K.LessThanToken,"<")&&c[2].kind===K.SyntaxList&&a.length===1&&a[0]===n.typeArguments[0]&&real(c[3],K.GreaterThanToken,">");
    }
    function emptyFormal(p,v){if(!plain(p,arrow)||!hook(p.type)||!p.initializer||!ts.isObjectLiteralExpression(p.initializer)||p.initializer.parent!==p||p.initializer.properties.length||v?.name!==p.name.text||v.type!==typeName||origins.get(v)!==p||v.default?.kind!=="map"||v.default.entries?.length!==0||origins.get(v.default)!==p.initializer)return false;const c=p.getChildren(file),z=p.initializer.getChildren(file);return c.length===5&&c[0]===p.name&&real(c[1],K.ColonToken,":")&&c[2]===p.type&&real(c[3],K.EqualsToken,"=")&&c[4]===p.initializer&&z.length===3&&real(z[0],K.OpenBraceToken,"{")&&z[1].kind===K.SyntaxList&&!z[1].getChildren(file).length&&real(z[2],K.CloseBraceToken,"}");}
    if(!emptyFormal(p0,lambda.params[0])||!emptyFormal(p1,lambda.params[1])||!req(ret,lambda.returns))return null;
    const sig=checker.getSignatureFromDeclaration(arrow),rt=sig&&checker.getReturnTypeOfSignature(sig);
    if(sig?.declaration!==arrow||sig.parameters.length!==2||sig.parameters.some((x,i)=>x.valueDeclaration!==arrow.parameters[i])||checker.getContextualType(arrow)!==undefined)return null;
    const first=obj.properties[0],firstCall=first&&ts.isPropertyAssignment(first)?first.initializer:null;
    if(!firstCall||!ts.isCallExpression(firstCall)||!strictIdentifier(firstCall.expression))return null;
    const helper=checker.getSymbolAtLocation(firstCall.expression)?.valueDeclaration,hm=ir.body.find(x=>origins.get(x)===helper);
    if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>st.getStart(file)||!helper.name||!selected(helper.name,helper)||helper.modifiers?.length||helper.asteriskToken||!helper.body||helper.typeParameters?.length!==1||helper.typeParameters.hasTrailingComma||helper.parameters.length!==3||helper.parameters.hasTrailingComma||dx(helper,helper.body.getStart(file)).length||structurallyDiagnosedHeader(helper)||hm?.op!=="define"||hm.kind!=="function"||hm.name!==helper.name.text||hm.params?.length!==3||hm.typeParams?.length!==1||containsOpaque({params:hm.params,returns:hm.returns,typeBounds:hm.typeBounds})||helper.body.statements.length!==hm.body?.length||!hm.body.every((x,i)=>origins.get(x)===helper.body.statements[i]))return null;
    const [tp]=helper.typeParameters,hp=helper.parameters,hr=helper.type,k=tp.name.text;
    function ownK(n){return typeBinding(n)===checker.getSymbolAtLocation(tp.name)&&selected(n.typeName,tp)&&checker.getTypeAtLocation(n)===checker.getTypeAtLocation(tp.name);}
    if(tp.parent!==helper||!selected(tp.name,tp)||tp.modifiers?.length||tp.default||!tp.constraint||!ts.isTypeOperatorNode(tp.constraint)||tp.constraint.operator!==K.KeyOfKeyword||!hook(tp.constraint.type)||hm.typeParams[0]!==k||hm.typeBounds?.length!==1||hm.typeBounds[0].constraint?.kind!=="ts.keyof"||hm.typeBounds[0].constraint.type!==typeName||hm.typeBounds[0].default!==undefined||!hp.every((p,i)=>plain(p,helper)&&!p.initializer&&(i===2?ownK(p.type):hook(p.type))&&origins.get(hm.params[i])===p&&hm.params[i].name===p.name.text&&hm.params[i].type===(i===2?k:typeName))||new Set(hp.map(p=>p.name.text)).size!==3||!hr||!ts.isIndexedAccessTypeNode(hr)||!req(hr.objectType,hm.returns?.object)||!ownK(hr.indexType)||hm.returns?.kind!=="ts.indexed"||hm.returns.index!==k||origins.get(hm.returns)!==hr||checker.getSignatureFromDeclaration(helper)?.declaration!==helper)return null;
    const names=new Set(),calls=[],fields=[];
    function ref(n,v,binder){return !!n&&selected(n,binder)&&v?.kind==="ref"&&v.name===binder.name.text&&origins.get(v)===n;}
    for(const [i,f] of obj.properties.entries()){
      const fld=m.fields[i],c=f.initializer,fc=f.getChildren(file),key=f.name?.text;
      if(!ts.isPropertyAssignment(f)||f.parent!==obj||!f.name||!strictIdentifier(f.name)||!key||key==="__proto__"||names.has(key)||fld?.name!==key||Object.hasOwn(fld,"shorthand")||fc.length!==3||fc[0]!==f.name||!real(fc[1],K.ColonToken,":")||fc[2]!==c||!c||!ts.isCallExpression(c)||c.parent!==f||c.questionDotToken||ts.isOptionalChain(c)||c.typeArguments||c.arguments.length!==3||c.arguments.hasTrailingComma||!ref(c.expression,fld.value?.callee,helper)||fld.value?.kind!=="call"||origins.get(fld.value)!==c||fld.value.args?.length!==3||!ref(c.arguments[0],fld.value.args[0],p0)||!ref(c.arguments[1],fld.value.args[1],p1)||!ts.isStringLiteral(c.arguments[2])||c.arguments[2].text!==key||!["'"+key+"'",'"'+key+'"'].includes(c.arguments[2].getText(file))||fld.value.args[2]?.kind!=="literal"||fld.value.args[2].type!=="string"||fld.value.args[2].value!==key||origins.get(fld.value.args[2])!==c.arguments[2])return null;
      const cc=c.getChildren(file),al=cc[2]?.getChildren(file),cs=checker.getResolvedSignature(c);
      if(cc.length!==4||cc[0]!==c.expression||!real(cc[1],K.OpenParenToken,"(")||cc[1].end!==c.arguments.pos||cc[2].kind!==K.SyntaxList||cc[2].pos!==c.arguments.pos||cc[2].end!==c.arguments.end||al.length!==5||!al.every((x,j)=>j%2?real(x,K.CommaToken,","):x===c.arguments[j/2]&&x.parent===c)||!real(cc[3],K.CloseParenToken,")")||cc[3].end!==c.end||cs?.declaration!==helper||cs.parameters.length!==3||cs.parameters.some((x,j)=>x.valueDeclaration!==hp[j])||checker.getTypeOfSymbolAtLocation(cs.parameters[2],c).flags!==ts.TypeFlags.StringLiteral||checker.getTypeOfSymbolAtLocation(cs.parameters[2],c).value!==key)return null;
      names.add(key);fields.push([fld,f]);calls.push({c,cs});
    }
    const prior=ir.body.find(x=>origins.get(x)===hookDecl);
    const typeOf=n=>checker.getTypeAtLocation(n),error=t=>t?.flags===ts.TypeFlags.Any&&t.intrinsicName==="error";
    if(ts.isImportSpecifier(hookDecl)){
      const cl=hookDecl.parent?.parent,decl=cl?.parent,from=decl?.moduleSpecifier,im=ir.body.find(x=>origins.get(x)===decl);
      if(hookDecl.propertyName||!cl||!ts.isImportClause(cl)||!cl.isTypeOnly||cl.name||!ts.isNamedImports(cl.namedBindings)||cl.namedBindings.elements.length!==1||cl.namedBindings.elements[0]!==hookDecl||!decl||!ts.isImportDeclaration(decl)||decl.parent!==file||decl.end>helper.getStart(file)||decl.attributes||decl.assertClause||!from||!ts.isStringLiteral(from)||im?.op!=="import"||im.style!=="named"||im.typeOnly!==true||im.items?.length!==1||origins.get(im.items[0])!==hookDecl||im.items[0].name!==typeName||im.items[0].alias!==null)return null;
      const ds=dx(decl);if(ds.length!==1||ds[0].code!==2792||ds[0].start!==from.getStart(file)||ds[0].end!==from.end||![p0,p1,p0.type,p1.type,ret,hp[0].type,hp[1].type,hr,tp.constraint.type].every(n=>error(typeOf(n)))||!error(rt)||!calls.every(({c,cs})=>[0,1].every(j=>error(checker.getTypeOfSymbolAtLocation(cs.parameters[j],c)))&&error(checker.getReturnTypeOfSignature(cs))))return null;
    }else if(ts.isTypeAliasDeclaration(hookDecl)){
      const ht=hookDecl.type,mt=prior?.type;
      if(hookDecl.parent!==file||hookDecl.end>helper.getStart(file)||hookDecl.modifiers?.length||hookDecl.typeParameters||!ts.isTypeLiteralNode(ht)||ht.members.length!==4||!prior||prior.op!=="ts.type_alias"||prior.name!==typeName||mt?.kind!=="ts.type_literal"||origins.get(mt)!==ht||mt.members?.length!==4||dx(hookDecl).length)return null;
      if(!ht.members.every((n,i)=>ts.isPropertySignature(n)&&!!n.name&&strictIdentifier(n.name)&&n.name.text===obj.properties[i].name.text&&n.questionToken&&!n.modifiers?.length&&n.type&&ts.isArrayTypeNode(n.type)&&real(n.type.elementType,K.NumberKeyword,"number")&&mt.members[i]?.kind==="ts.property_signature"&&mt.members[i].name===n.name.text&&mt.members[i].optional===true&&mt.members[i].type?.kind==="list"&&mt.members[i].type.element==="number"&&origins.get(mt.members[i])===n))return null;
      const resolved=typeOf(hookDecl.name);if(![p0,p1,p0.type,p1.type,hp[0].type,hp[1].type,tp.constraint.type].every(n=>typeOf(n)===resolved)||rt?.aliasSymbol!==required||!calls.every(({c,cs})=>[0,1].every(j=>checker.getTypeOfSymbolAtLocation(cs.parameters[j],c)===resolved)&&(()=>{const t=checker.getReturnTypeOfSignature(cs);return checker.isArrayType(t)&&checker.getTypeArguments(t).length===1&&checker.getTypeArguments(t)[0]===checker.getNumberType();})()))return null;
    }else return null;
    return {lambda,arrow,fields,params:[p0,p1],ret};
  }
  function strictObjectPredicateArrowSite(model){
    if(!objectPredicateArrowMode||model?.op!=="define"||model.kind!=="constant"||model.modifiers?.export!==true||model.type!==undefined)return null;
    const st=origins.get(model),list=st?.declarationList,d=list?.declarations?.[0],root=d?.initializer,lambda=model.init;
    const real=(n,k,spelling)=>n?.kind===k&&n.getText(file)===spelling;
    const selected=(id,decl)=>!!id&&strictIdentifier(id)&&!diagnosedName(id)&&checker.getSymbolAtLocation(id)?.declarations?.length===1&&checker.getSymbolAtLocation(id).declarations[0]===decl;
    function one(n){
      if(!n)return null;
      if(!ts.isParenthesizedExpression(n))return {node:n,grouped:false};
      const c=n.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==n.expression||n.expression.parent!==n||!real(c[2],K.CloseParenToken,")")||c[2].end!==n.end||ts.isParenthesizedExpression(n.expression))return null;
      return {node:n.expression,grouped:true};
    }
    if(!st||!ts.isVariableStatement(st)||st.parent!==file||st.modifiers?.length!==1||!real(st.modifiers[0],K.ExportKeyword,"export")||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||model.name!==d.name.text||d.type||d.exclamationToken||!root||root.parent!==d||diagnostics.some(x=>x.start<st.end&&st.getStart(file)<x.end)||file.parseDiagnostics?.length)return null;
    const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file);
    if(sc.length!==3||sc[0].kind!==K.SyntaxList||sc[0].getChildren(file).length!==1||sc[0].getChildren(file)[0]!==st.modifiers[0]||sc[1]!==list||!real(sc[2],K.SemicolonToken,";")||sc[2].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==root)return null;
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<st.end&&st.getStart(file)<c.end))return null;
    const ag=one(root),arrow=ag?.node;
    if(!arrow||!ts.isArrowFunction(arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.parameters.length!==1||arrow.parameters.hasTrailingComma||arrow.body.parent!==arrow||ts.isBlock(arrow.body)||!arrow.type||!ts.isTypePredicateNode(arrow.type)||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||origins.get(lambda)!==arrow||lambda.params?.length!==1||lambda.body||lambda.typeParams||lambda.typeBounds||containsOpaque(lambda))return null;
    const [param]=arrow.parameters,pred=arrow.type,mp=lambda.params[0],mr=lambda.returns,ac=arrow.getChildren(file),pc=param.getChildren(file),tc=pred.getChildren(file);
    if(param.parent!==arrow||!selected(param.name,param)||param.name.text==="this"||param.modifiers?.length||param.questionToken||param.dotDotDotToken||param.initializer||!real(param.type,K.UnknownKeyword,"unknown")||pred.parent!==arrow||pred.assertsModifier||!selected(pred.parameterName,param)||!real(pred.type,K.ObjectKeyword,"object")||origins.get(mp)!==param||mp.name!==param.name.text||mp.type?.kind!=="ts.unknown"||origins.get(mp.type)!==param.type||mr?.kind!=="ts.predicate"||mr.parameter!==param.name.text||mr.asserts||mr.receiver||mr.type?.kind!=="ts.object"||origins.get(mr)!==pred||origins.get(mr.type)!==pred.type||ac.length!==7||!real(ac[0],K.OpenParenToken,"(")||ac[1].kind!==K.SyntaxList||ac[1].getChildren(file).length!==1||ac[1].getChildren(file)[0]!==param||!real(ac[2],K.CloseParenToken,")")||!real(ac[3],K.ColonToken,":")||ac[4]!==pred||ac[5]!==arrow.equalsGreaterThanToken||!real(ac[5],K.EqualsGreaterThanToken,"=>")||ac[6]!==arrow.body||pc.length!==3||pc[0]!==param.name||!real(pc[1],K.ColonToken,":")||pc[2]!==param.type||tc.length!==3||tc[0]!==pred.parameterName||!real(tc[1],K.IsKeyword,"is")||tc[2]!==pred.type)return null;
    const signature=checker.getSignatureFromDeclaration(arrow),predicate=signature&&checker.getTypePredicateOfSignature(signature);
    if(signature?.declaration!==arrow||signature.parameters.length!==1||signature.parameters[0].valueDeclaration!==param||checker.getContextualType(arrow)!==undefined||predicate?.kind!==ts.TypePredicateKind.Identifier||predicate.parameterIndex!==0||predicate.parameterName!==param.name.text||predicate.type?.intrinsicName!=="object"||checker.getTypeAtLocation(param).intrinsicName!=="unknown"||checker.getReturnTypeOfSignature(signature)!==checker.getBooleanType())return null;
    const bg=one(arrow.body),b=bg?.node,lg=b&&ts.isBinaryExpression(b)?one(b.left):null,rg=b&&ts.isBinaryExpression(b)?one(b.right):null,l=lg?.node,r=rg?.node,m=lambda.expression;
    function binary(n,v,k,spell,op){if(!n||!ts.isBinaryExpression(n)||!real(n.operatorToken,k,spell)||n.left.parent!==n||n.right.parent!==n||v?.kind!=="binary"||v.op!==op||origins.get(v)!==n)return false;const c=n.getChildren(file);return c.length===3&&c[0]===n.left&&c[1]===n.operatorToken&&c[2]===n.right&&checker.getTypeAtLocation(n)===checker.getBooleanType();}
    function ref(n,v){return !!n&&selected(n,param)&&v?.kind==="ref"&&v.name===param.name.text&&origins.get(v)===n;}
    if(!binary(b,m,K.AmpersandAmpersandToken,"&&","and")||!binary(l,m.left,K.ExclamationEqualsEqualsToken,"!==","!=")||!binary(r,m.right,K.EqualsEqualsEqualsToken,"===","==")||!ref(l.left,m.left.left)||!real(l.right,K.NullKeyword,"null")||m.left.right?.kind!=="literal"||m.left.right.type!=="null"||m.left.right.value!==null||origins.get(m.left.right)!==l.right||!ts.isTypeOfExpression(r.left)||r.left.expression.parent!==r.left||m.right.left?.kind!=="ts.typeof"||origins.get(m.right.left)!==r.left||!ref(r.left.expression,m.right.left.expr)||!ts.isStringLiteral(r.right)||r.right.text!=="object"||!['"object"',"'object'"].includes(r.right.getText(file))||m.right.right?.kind!=="literal"||m.right.right.type!=="string"||m.right.right.value!=="object"||origins.get(m.right.right)!==r.right)return null;
    const t=r.left.getChildren(file);if(t.length!==2||!real(t[0],K.TypeOfKeyword,"typeof")||t[1]!==r.left.expression)return null;
    const facets=[!ag.grouped,!bg.grouped,!lg.grouped,!rg.grouped];if(!facets.some(Boolean))return null;
    return {lambda,arrow,facets,leaves:[[m,b.operatorToken,"&&"],[m.left,l.operatorToken,"!=="],[m.right,r.operatorToken,"==="],[m.right.left,t[0],"typeof"]]};
  }
  function strictComparatorArrowSite(ir,ownerModel){
    if(!comparatorArrowMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||ownerModel.body?.length!==1)return null;
    const owner=origins.get(ownerModel),value=ownerModel.body[0],ret=origins.get(value),root=ret?.expression;
    const real=(n,k,spelling)=>n?.kind===k&&n.getText(file)===spelling;
    function selected(id,d){const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function ref(m,n,d){return !!n&&strictIdentifier(n)&&selected(n,d)&&m?.kind==="ref"&&m.name===n.text&&origins.get(m)===n;}
    function plainParameter(p,owner,type){return !!p&&p.parent===owner&&strictIdentifier(p.name)&&selected(p.name,p)&&p.name.text!=="this"&&!!p.type===type&&!p.modifiers?.length&&!p.initializer&&!p.dotDotDotToken&&!p.questionToken;}
    function typeParameter(t,owner){return !!t&&t.parent===owner&&strictIdentifier(t.name)&&selected(t.name,t)&&!t.constraint&&!t.default&&!t.modifiers?.length;}
    function typeRef(t,param){return !!t&&ts.isTypeReferenceNode(t)&&!t.typeArguments&&strictIdentifier(t.typeName)&&selected(t.typeName,param)&&checker.getTypeAtLocation(t)===checker.getTypeAtLocation(param.name);}
    function block(n,models){
      if(!n||!ts.isBlock(n)||!Array.isArray(models)||n.statements.length!==models.length||!models.every((m,i)=>origins.get(m)===n.statements[i]&&n.statements[i].parent===n))return false;
      const t=n.getChildren(file),l=t[1]?.getChildren(file);return t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[0].end===n.statements.pos&&t[1].kind===K.SyntaxList&&t[1].pos===n.statements.pos&&t[1].end===n.statements.end&&l.length===models.length&&l.every((x,i)=>x===n.statements[i])&&real(t[2],K.CloseBraceToken,"}")&&t[2].end===n.end;
    }
    function header(fn,m){
      if(!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!fn.name||!strictIdentifier(fn.name)||!selected(fn.name,fn)||fn.asteriskToken||fn.modifiers?.some(t=>t.kind!==K.ExportKeyword)||fn.typeParameters?.length!==1||fn.typeParameters.hasTrailingComma||fn.parameters.length!==2||fn.parameters.hasTrailingComma||!fn.body||fn.body.parent!==fn||m?.op!=="define"||m.kind!=="function"||origins.get(m)!==fn||!block(fn.body,m.body)||containsOpaque(m)||structurallyDiagnosedHeader(fn)||duplicateDiagnostics.some(d=>d.start<fn.end&&fn.getStart(file)<d.end)||file.parseDiagnostics?.some(d=>d.start<fn.end&&fn.getStart(file)<d.start+d.length))return null;
      const [tp]=fn.typeParameters,[a,p]=fn.parameters,at=a.type,pt=p.type,rt=fn.type,am=m.params?.[0],pm=m.params?.[1],t=tp.name.text;
      if(!typeParameter(tp,fn)||!plainParameter(a,fn,true)||!plainParameter(p,fn,true)||a.name.text===p.name.text||!at||!ts.isTypeOperatorNode(at)||at.operator!==K.ReadonlyKeyword||!ts.isArrayTypeNode(at.type)||!typeRef(at.type.elementType,tp)||!pt||!ts.isTypeReferenceNode(pt)||!strictIdentifier(pt.typeName)||pt.typeArguments?.length!==1||pt.typeArguments.hasTrailingComma||!typeRef(pt.typeArguments[0],tp)||!rt||!ts.isUnionTypeNode(rt)||rt.types.length!==2||!typeRef(rt.types[0],tp)||rt.types[1].kind!==K.UndefinedKeyword||m.typeParams?.length!==1||m.typeParams[0]!==t||m.typeBounds||m.params?.length!==2||origins.get(am)!==a||am.name!==a.name.text||am.type?.kind!=="ts.readonly"||am.type.element!==t||origins.get(am.type)!==at||origins.get(pm)!==p||pm.name!==p.name.text||pm.type?.kind!=="ts.generic"||pm.type.name!==pt.typeName.text||pm.type.args?.length!==1||pm.type.args[0]!==t||origins.get(pm.type)!==pt||m.returns?.kind!=="ts.union"||m.returns.types.length!==2||m.returns.types[0]!==t||m.returns.types[1]?.kind!=="ts.undefined"||origins.get(m.returns)!==rt)return null;
      const sig=checker.getSignatureFromDeclaration(fn),type=checker.getTypeAtLocation(tp.name),as=checker.getTypeAtLocation(a.name),ps=checker.getTypeAtLocation(p.name);
      if(sig?.declaration!==fn||type.flags!==ts.TypeFlags.TypeParameter||checker.getTypeArguments(as).length!==1||checker.getTypeArguments(as)[0]!==type||ps.aliasTypeArguments?.length!==1||ps.aliasTypeArguments[0]!==type)return null;
      return {tp,a,p,pt,am,pm,type,signature:sig};
    }
    const ow=header(owner,ownerModel);
    if(!ow||!ret||!ts.isReturnStatement(ret)||ret.parent!==owner.body||owner.body.statements.length!==1||value.op!=="return"||!root||root.parent!==ret)return null;
    const rt=ret.getChildren(file),bt=owner.body.getChildren(file);
    if(rt.length!==3||!real(rt[0],K.ReturnKeyword,"return")||rt[1]!==root||!real(rt[2],K.SemicolonToken,";")||rt[2].end!==ret.end||!/^[ \t]*$/u.test(source.slice(rt[0].end,root.getStart(file)))||!/^\s*$/u.test(source.slice(ret.end,bt[2].getStart(file))))return null;
    function call(n,m,count){
      if(!n||!ts.isCallExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||n.typeArguments||n.arguments.length!==count||n.arguments.hasTrailingComma||n.arguments.some(a=>a.parent!==n)||n.expression.parent!==n||m?.kind!=="call"||origins.get(m)!==n||!Array.isArray(m.args)||m.args.length!==count)return false;
      const t=n.getChildren(file),a=t[2]?.getChildren(file);return t.length===4&&t[0]===n.expression&&real(t[1],K.OpenParenToken,"(")&&t[1].end===n.arguments.pos&&t[2].kind===K.SyntaxList&&t[2].pos===n.arguments.pos&&t[2].end===n.arguments.end&&a.length===count*2-1&&a.every((x,i)=>i%2?real(x,K.CommaToken,","):x===n.arguments[i/2])&&real(t[3],K.CloseParenToken,")")&&t[3].end===n.end;
    }
    function oneGroup(n){
      if(!ts.isParenthesizedExpression(n))return {node:n,grouped:false};
      const t=n.getChildren(file);if(t.length!==3||!real(t[0],K.OpenParenToken,"(")||t[1]!==n.expression||n.expression.parent!==n||!real(t[2],K.CloseParenToken,")")||t[2].end!==n.end||ts.isParenthesizedExpression(n.expression))return null;
      return {node:n.expression,grouped:true};
    }
    const outer=value.value;
    if(!call(root,outer,2)||!strictIdentifier(root.expression)||!ref(outer.args[0],root.arguments[0],ow.a))return null;
    const helper=checker.getSymbolAtLocation(root.expression)?.valueDeclaration,hm=ir.body.find(x=>origins.get(x)===helper),h=header(helper,hm),outerSig=checker.getResolvedSignature(root);
    if(!h||helper.end>owner.getStart(file)||helper===owner||!ref(outer.callee,root.expression,helper)||outerSig?.declaration!==helper||outerSig.parameters.length!==2||outerSig.parameters.some((p,i)=>p.valueDeclaration!==helper.parameters[i]))return null;
    const ats=checker.getTypeOfSymbolAtLocation(outerSig.parameters[0],root),ots=checker.getReturnTypeOfSignature(outerSig);
    if(checker.getTypeArguments(ats).length!==1||checker.getTypeArguments(ats)[0]!==ow.type||!(ots.flags&ts.TypeFlags.Union)||ots.types?.length!==2||!ots.types.includes(ow.type)||!ots.types.some(t=>t.flags===ts.TypeFlags.Undefined))return null;
    const argument=root.arguments[1],ag=oneGroup(argument),arrow=ag?.node,lambda=outer.args[1];
    if(!arrow||!ts.isArrowFunction(arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.type||arrow.parameters.length!==2||arrow.parameters.hasTrailingComma||ts.isBlock(arrow.body)||arrow.body.parent!==arrow||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||lambda.typeParams||lambda.typeBounds||lambda.body||origins.get(lambda)!==arrow||lambda.params?.length!==2)return null;
    const [ap,bp]=arrow.parameters,at=arrow.getChildren(file),al=at[1]?.getChildren(file);
    if(!plainParameter(ap,arrow,false)||!plainParameter(bp,arrow,false)||ap.name.text===bp.name.text||!lambda.params.every((p,i)=>origins.get(p)===arrow.parameters[i]&&p.name===arrow.parameters[i].name.text&&p.type===null)||at.length!==5||!real(at[0],K.OpenParenToken,"(")||at[1].kind!==K.SyntaxList||al.length!==3||al[0]!==ap||!real(al[1],K.CommaToken,",")||al[2]!==bp||!real(at[2],K.CloseParenToken,")")||at[3]!==arrow.equalsGreaterThanToken||!real(at[3],K.EqualsGreaterThanToken,"=>")||at[4]!==arrow.body)return null;
    const minus=arrow.body,unary=lambda.expression;
    if(!ts.isPrefixUnaryExpression(minus)||minus.operator!==K.MinusToken||minus.operand.parent!==minus||unary?.kind!=="unary"||unary.op!=="-"||origins.get(unary)!==minus)return null;
    const mt=minus.getChildren(file);if(mt.length!==2||!real(mt[0],K.MinusToken,"-")||mt[1]!==minus.operand)return null;
    const og=oneGroup(minus.operand),inner=og?.node,im=unary.expr;
    if(!inner||!call(inner,im,2)||!ref(im.callee,inner.expression,ow.p)||!ref(im.args[0],inner.arguments[0],ap)||!ref(im.args[1],inner.arguments[1],bp)||checker.getTypeAtLocation(minus).flags!==ts.TypeFlags.Number||ag.grouped&&og.grouped)return null;
    const typeId=ow.pt.typeName,sym=checker.getSymbolAtLocation(typeId),binding=sym?.declarations?.[0],ctx=checker.getContextualType(arrow),innerSig=checker.getResolvedSignature(inner),cmpType=checker.getTypeAtLocation(ow.p.name);
    if(!binding||!binding.name||binding.name.text!=="Comparator"||!selected(typeId,binding)||!selected(h.pt.typeName,binding)||!ctx||ctx!==checker.getTypeOfSymbolAtLocation(outerSig.parameters[1],root)||!innerSig)return null;
    const cs=checker.getSignaturesOfType(ctx,ts.SignatureKind.Call),bs=checker.getSignaturesOfType(cmpType,ts.SignatureKind.Call);
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<owner.body.end&&owner.body.getStart(file)<c.end))return null;
    const siteDx=diagnostics.filter(d=>d.start<owner.end&&owner.getStart(file)<d.end);
    if(ts.isImportSpecifier(binding)){
      const clause=binding.parent?.parent,decl=clause?.parent,from=decl?.moduleSpecifier,prior=ir.body.find(m=>origins.get(m)===decl);
      if(binding.propertyName||binding.isTypeOnly||!ts.isImportClause(clause)||clause.isTypeOnly||clause.name||!ts.isImportDeclaration(decl)||decl.parent!==file||decl.end>helper.getStart(file)||decl.attributes||decl.assertClause||!from||!ts.isStringLiteral(from)||prior?.op!=="import"||prior.style!=="named"||!prior.items?.some(m=>origins.get(m)===binding&&m.name===binding.name.text&&m.alias===null))return null;
      const dx=diagnostics.filter(d=>d.start<decl.end&&decl.getStart(file)<d.end);
      if(dx.length!==1||dx[0].code!==2792||dx[0].start!==from.getStart(file)||dx[0].end!==from.end||siteDx.length!==2||![ap,bp].every(p=>siteDx.some(d=>d.code===7006&&d.start===p.name.getStart(file)&&d.end===p.name.end&&d.text===p.name.text))||ctx.flags!==ts.TypeFlags.Any||ctx.intrinsicName!=="error"||cmpType.flags!==ts.TypeFlags.Any||cmpType.intrinsicName!=="error"||cs.length||bs.length||innerSig.declaration||innerSig.parameters.length!==0||checker.getReturnTypeOfSignature(innerSig).intrinsicName!=="error"||![ap,bp].every(p=>{const t=checker.getTypeAtLocation(p.name);return t.flags===ts.TypeFlags.Any&&t.intrinsicName==="any";}))return null;
      // Do not infer the callback's contextual T from an unresolved alias.
      // Its compiler evidence is the genuine implicit-any diagnostics.
    }else if(ts.isTypeAliasDeclaration(binding)){
      const prior=ir.body.find(m=>origins.get(m)===binding),tp=binding.typeParameters?.[0],ft=binding.type,mt=prior?.type;
      if(binding.parent!==file||binding.end>helper.getStart(file)||binding.typeParameters?.length!==1||binding.typeParameters.hasTrailingComma||!typeParameter(tp,binding)||!ts.isFunctionTypeNode(ft)||ft.typeParameters||ft.parameters.length!==2||ft.parameters.hasTrailingComma||!ft.parameters.every(p=>plainParameter(p,ft,true)&&typeRef(p.type,tp))||ft.parameters[0].name.text===ft.parameters[1].name.text||ft.type?.kind!==K.NumberKeyword||prior?.op!=="ts.type_alias"||prior.name!==binding.name.text||prior.typeParameters?.length!==1||prior.typeParameters[0].name!==tp.name.text||mt?.kind!=="ts.function"||origins.get(mt)!==ft||mt.params.length!==2||!mt.params.every((p,i)=>origins.get(p)===ft.parameters[i]&&p.name===ft.parameters[i].name.text&&p.type===tp.name.text)||mt.returns!=="number"||containsOpaque(prior)||siteDx.length||diagnostics.some(d=>d.start<binding.end&&binding.getStart(file)<d.end)||ctx!==cmpType||ctx.aliasSymbol!==sym||ctx.aliasTypeArguments?.length!==1||ctx.aliasTypeArguments[0]!==ow.type||cs.length!==1||bs.length!==1||cs[0].declaration!==ft||bs[0].declaration!==ft||innerSig.declaration!==ft||![cs[0],innerSig].every(sig=>sig.parameters.length===2&&sig.parameters.every(p=>checker.getTypeOfSymbolAtLocation(p,arrow)===ow.type)&&checker.getReturnTypeOfSignature(sig).flags===ts.TypeFlags.Number)||![ap,bp].every(p=>checker.getTypeAtLocation(p.name)===ow.type))return null;
    }else return null;
    return {lambda,arrow,unary,operator:mt[0],bareArgument:!ag.grouped,bareOperand:!og.grouped};
  }
  function strictEachArrowSite(ir,ownerModel){
    if(!eachArrowMode||!overloadConditionMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||ownerModel.body?.length!==1)return null;
    const owner=origins.get(ownerModel),value=ownerModel.body[0],n=origins.get(value);
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||!n||!ts.isIfStatement(n)||n.parent!==owner.body||owner.body.statements.length!==1||owner.body.statements[0]!==n||value.op!=="if"||!ts.isBlock(n.thenStatement)||!n.elseStatement||!ts.isBlock(n.elseStatement)||value.then?.length!==1||value.else?.length!==1||containsOpaque(value))return null;
    const site=strictOverloadConditions.get(value.condition),root=n.expression,declarations=overloadGroup(owner);
    if(!site||site.root!==root||site.statement!==n||!ts.isBinaryExpression(root)||root.operatorToken.getText(file)!=="==="||value.condition.kind!=="ts.grouped_binary"||value.condition.text!==root.getText(file)||declarations?.length!==2||declarations!==site.declarations)return null;
    const required=p=>strictIdentifier(p.name)&&p.name.text!=="this"&&p.type&&!p.modifiers?.length&&!p.questionToken&&!p.dotDotDotToken&&!p.initializer;
    if(declarations.some(d=>d.parameters.length!==2||d.parameters.hasTrailingComma||!d.parameters.every(required))||owner.parameters.some(p=>p.type.kind!==K.AnyKeyword))return null;
    const [obj,iter]=owner.parameters;
    function selected(id,d){const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function ref(m,a,d){return strictIdentifier(a)&&selected(a,d)&&m?.kind==="ref"&&m.name===a.text&&origins.get(m)===a;}
    const real=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    function directCall(e,count){
      if(!ts.isCallExpression(e)||e.questionDotToken||ts.isOptionalChain(e)||e.typeArguments||e.arguments.length!==count||e.arguments.hasTrailingComma||e.expression.parent!==e||!e.arguments.every(a=>a.parent===e))return false;
      const t=e.getChildren(file),l=t[2]?.getChildren(file);
      return t.length===4&&t[0]===e.expression&&real(t[1],K.OpenParenToken,"(")&&t[2].kind===K.SyntaxList&&l.length===count*2-1&&l.every((x,i)=>i%2?real(x,K.CommaToken,","):x===e.arguments[i/2])&&real(t[3],K.CloseParenToken,")");
    }
    function member(e,name){if(!ts.isPropertyAccessExpression(e)||e.questionDotToken||ts.isOptionalChain(e)||e.expression.parent!==e||e.name.parent!==e||!strictIdentifier(e.name)||e.name.text!==name)return false;const t=e.getChildren(file);return t.length===3&&t[0]===e.expression&&real(t[1],K.DotToken,".")&&t[2]===e.name;}
    function plainBlock(block,statement){
      const t=block.getChildren(file),l=t[1]?.getChildren(file);
      return block.statements.length===1&&block.statements[0]===statement&&statement.parent===block&&t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[1].kind===K.SyntaxList&&l.length===1&&l[0]===statement&&real(t[2],K.CloseBraceToken,"}");
    }
    const gs=root.left,gm=value.condition.left,rs=root.right,rm=value.condition.right;
    if(!directCall(gs,1)||!strictIdentifier(gs.expression)||!member(rs,"Object")||!strictIdentifier(rs.expression)||gm?.kind!=="call"||origins.get(gm)!==gs||gm.callee?.kind!=="ref"||origins.get(gm.callee)!==gs.expression||gm.args.length!==1||!ref(gm.args[0],gs.arguments[0],obj)||rm?.kind!=="member"||origins.get(rm)!==rs||rm.parts.join(".")!==rs.expression.text+".Object")return null;
    const hs=checker.getSymbolAtLocation(gs.expression),helper=hs?.valueDeclaration,hm=ir.body.find(m=>origins.get(m)===helper);
    if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.getStart(file)<owner.end||!helper.body||helper.asteriskToken||helper.typeParameters||helper.modifiers?.some(t=>t.kind!==K.ExportKeyword)||helper.parameters.length!==1||helper.parameters.hasTrailingComma||!helper.parameters.every(required)||!selected(helper.parameters[0].name,helper.parameters[0])||!selected(gs.expression,helper)||checker.getResolvedSignature(gs)?.declaration!==helper||structurallyDiagnosedHeader(helper)||duplicateDiagnostics.some(d=>inDeclarationHeader(d,helper))||hm?.op!=="define"||hm.kind!=="function"||hm.name!==gs.expression.text||!Array.isArray(hm.body)||containsOpaque({params:hm.params,returns:hm.returns})||!hm.params.every((p,i)=>origins.get(p)===helper.parameters[i]))return null;
    const bs=checker.getSymbolAtLocation(rs.expression),binding=bs?.declarations?.[0],clause=binding?.parent?.parent,im=clause?.parent,importModel=ir.body.find(m=>origins.get(m)===im),from=im?.moduleSpecifier;
    if(!binding||!ts.isImportSpecifier(binding)||!selected(rs.expression,binding)||binding.isTypeOnly||!ts.isImportClause(clause)||clause.isTypeOnly||!ts.isImportDeclaration(im)||im.parent!==file||im.end>owner.getStart(file)||!from||!ts.isStringLiteral(from)||importModel?.op!=="import"||importModel.style!=="named"||!importModel.items?.some(x=>origins.get(x)===binding&&x.name===(binding.propertyName??binding.name).text&&x.alias===(binding.propertyName?binding.name.text:null))||diagnostics.some(d=>d.start<im.end&&im.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===from.getStart(file)&&d.end===from.end))||!helper.type||!ts.isTypeReferenceNode(helper.type)||!strictIdentifier(helper.type.typeName)||helper.type.typeArguments||!selected(helper.type.typeName,binding)||hm.returns!==helper.type.typeName.text)return null;
    const arms=[n.thenStatement,n.elseStatement],models=[value.then[0],value.else[0]],sites=[];
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end)||diagnostics.some(d=>d.start<n.end&&n.getStart(file)<d.end))return null;
    const library=(symbol,name,expected)=>{
      const ds=symbol?.declarations;
      return symbol?.name===name&&ds?.length===expected.length&&ds.every(d=>d.getSourceFile().isDeclarationFile&&d.name?.text===name)&&expected.every(([f,k,start,end])=>ds.some(d=>d.getSourceFile().fileName===f&&d.kind===k&&d.getStart()===start&&d.end===end));
    };
    function diagnosedLibraryBinder(statements){
      function bad(id){return id&&strictIdentifier(id)&&["Reflect","Array","ArrayConstructor"].includes(id.text)&&diagnosedName(id);}
      return statements.some(s=>{if(ts.isVariableStatement(s))return s.declarationList.declarations.some(d=>bindingNames(d.name).some(bad));if(ts.isImportDeclaration(s)){const c=s.importClause,b=c?.namedBindings;return bad(c?.name)||!!b&&(ts.isNamespaceImport(b)?bad(b.name):b.elements.some(e=>bad(e.name)));}if(ts.isModuleDeclaration(s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&ts.isModuleBlock(s.body))return diagnosedLibraryBinder(s.body.statements);return bad(s.name);});
    }
    if(diagnosedLibraryBinder(file.statements))return null;
    for(const [i,arm]of arms.entries()){
      const stmt=arm.statements[0],sm=models[i],e=stmt?.expression;
      if(!stmt||!ts.isExpressionStatement(stmt)||!plainBlock(arm,stmt)||!directCall(e,1)||!member(e.expression,"forEach")||origins.get(sm)!==stmt)return null;
      const st=stmt.getChildren(file);
      if(st[0]!==e||st.length!==1&&st.length!==2||st.length===2&&!real(st[1],K.SemicolonToken,";"))return null;
      const argument=e.arguments[0],outerGrouped=ts.isParenthesizedExpression(argument),arrow=outerGrouped?argument.expression:argument;
      if(outerGrouped){const t=argument.getChildren(file);if(t.length!==3||!real(t[0],K.OpenParenToken,"(")||t[1]!==arrow||!real(t[2],K.CloseParenToken,")")||arrow.parent!==argument)return null;}
      if(!ts.isArrowFunction(arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.type||arrow.parameters.hasTrailingComma||arrow.parameters.length!==(i?2:1)||arrow.body.parent!==arrow)return null;
      const lambda=i?sm.args?.[0]:sm.value?.args?.[0],recv=e.expression.expression;
      if(lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||lambda.typeParams||origins.get(lambda)!==arrow||lambda.params?.length!==arrow.parameters.length)return null;
      let body,bodyModel,bareFormal=false;
      if(!i){
        const rm=sm.value?.receiver;
        if(sm.op!=="ts.expression"||sm.value?.kind!=="invoke"||origins.get(sm.value)!==e||sm.value.name!=="forEach"||sm.value.args.length!==1||!directCall(recv,1)||!member(recv.expression,"ownKeys")||!strictIdentifier(recv.expression.expression)||recv.expression.expression.text!=="Reflect"||rm?.kind!=="call"||origins.get(rm)!==recv||rm.callee?.kind!=="member"||rm.callee.parts.join(".")!=="Reflect.ownKeys"||origins.get(rm.callee)!==recv.expression||rm.args.length!==1||!ref(rm.args[0],recv.arguments[0],obj))return null;
        const reflect=checker.getSymbolAtLocation(recv.expression.expression),own=checker.getSymbolAtLocation(recv.expression.name),os=checker.getResolvedSignature(recv),fe=checker.getSymbolAtLocation(e.expression.name),fs=checker.getResolvedSignature(e),at=checker.getTypeAtLocation(recv),ct=checker.getContextualType(arrow),cs=ct&&checker.getSignaturesOfType(ct,ts.SignatureKind.Call);
        if(!library(reflect,"Reflect",[["lib.es2015.reflect.d.ts",K.ModuleDeclaration,853,6492]])||reflect.valueDeclaration!==reflect.declarations[0]||!library(own,"ownKeys",[["lib.es2015.reflect.d.ts",K.FunctionDeclaration,5136,5190]])||own.valueDeclaration!==own.declarations[0]||os?.declaration!==own.declarations[0]||checker.typeToString(checker.getReturnTypeOfSignature(os))!=="(string | symbol)[]"||!library(at.symbol,"Array",[["lib.es5.d.ts",K.InterfaceDeclaration,57628,70549],["lib.es5.d.ts",K.VariableDeclaration,70873,70896],["lib.es2015.core.d.ts",K.InterfaceDeclaration,853,3518],["lib.es2015.iterable.d.ts",K.InterfaceDeclaration,2710,3130],["lib.es2015.symbol.wellknown.d.ts",K.InterfaceDeclaration,3117,3361],["lib.es2016.array.include.d.ts",K.InterfaceDeclaration,853,1208],["lib.es2019.array.d.ts",K.InterfaceDeclaration,2152,3162],["lib.es2022.array.d.ts",K.InterfaceDeclaration,853,1105]])||!library(fe,"forEach",[["lib.es5.d.ts",K.MethodSignature,65620,65708]])||fs?.declaration!==fe.declarations[0]||cs?.length!==1||cs[0].declaration?.getSourceFile().fileName!=="lib.es5.d.ts"||cs[0].declaration.getStart()!==65640||cs[0].declaration.end!==65685||checker.typeToString(ct)!=="(value: string | symbol, index: number, array: (string | symbol)[]) => void"||!ts.isBlock(arrow.body)||lambda.body?.length!==1)return null;
        // The instance Array symbol also exposes its real standard value
        // and constructor-interface symbol. A merged constructor interface
        // can add nondiagnostic members without changing the array result
        // or the selected forEach signature. Prove the whole actual set.
        const av=at.symbol.valueDeclaration,ctor=av?.type&&ts.isTypeReferenceNode(av.type)&&checker.getSymbolAtLocation(av.type.typeName);
        if(!av||!ts.isVariableDeclaration(av)||av.getSourceFile().fileName!=="lib.es5.d.ts"||av.getStart()!==70873||av.end!==70896||!library(ctor,"ArrayConstructor",[["lib.es5.d.ts",K.InterfaceDeclaration,70551,70859],["lib.es2015.core.d.ts",K.InterfaceDeclaration,3520,4271],["lib.es2015.iterable.d.ts",K.InterfaceDeclaration,3132,3728],["lib.es2015.symbol.wellknown.d.ts",K.InterfaceDeclaration,10684,10763]])||![owner.body,helper.body].every(b=>checker.resolveName("Array",b,ts.SymbolFlags.Value,false)===at.symbol&&checker.resolveName("Array",b,ts.SymbolFlags.Type,false)===at.symbol&&checker.resolveName("Reflect",b,ts.SymbolFlags.Value,false)===reflect&&checker.resolveName("ArrayConstructor",b,ts.SymbolFlags.Type,false)===ctor))return null;
        const ctors=checker.getSignaturesOfType(checker.getTypeOfSymbolAtLocation(at.symbol,owner),ts.SignatureKind.Construct);
        if(ctors.length!==3||![[70584,70618],[70623,70657],[70662,70690]].every(([start,end])=>ctors.some(x=>x.declaration?.getSourceFile().fileName==="lib.es5.d.ts"&&x.declaration.kind===K.ConstructSignature&&x.declaration.getStart()===start&&x.declaration.end===end)))return null;
        const p=arrow.parameters[0],mp=lambda.params[0],st=arrow.body.statements[0];
        if(!strictIdentifier(p.name)||p.type||p.modifiers?.length||p.dotDotDotToken||p.questionToken||p.initializer||!selected(p.name,p)||checker.typeToString(checker.getTypeAtLocation(p.name))!=="string | symbol"||mp.name!==p.name.text||mp.type!==null||origins.get(mp)!==p||!st||!ts.isExpressionStatement(st)||!plainBlock(arrow.body,st)||!directCall(st.expression,3))return null;
        const t=arrow.getChildren(file),list=t[t.length===3?0:1];
        bareFormal=t.length===3;
        if(!(bareFormal||t.length===5&&real(t[0],K.OpenParenToken,"(")&&real(t[2],K.CloseParenToken,")"))||list?.kind!==K.SyntaxList||list.getChildren(file).length!==1||list.getChildren(file)[0]!==p||t.at(-2)!==arrow.equalsGreaterThanToken||t.at(-1)!==arrow.body)return null;
        body=st.expression;bodyModel=lambda.body[0];
        if(bodyModel.op!=="call"||origins.get(bodyModel)!==st||!ref(bodyModel.callee,body.expression,iter)||bodyModel.args.length!==3||!ref(bodyModel.args[0],body.arguments[0],p)||!ts.isElementAccessExpression(body.arguments[1])||body.arguments[1].questionDotToken||bodyModel.args[1]?.kind!=="index"||origins.get(bodyModel.args[1])!==body.arguments[1]||!ref(bodyModel.args[1].target,body.arguments[1].expression,obj)||!ref(bodyModel.args[1].index,body.arguments[1].argumentExpression,p)||!ref(bodyModel.args[2],body.arguments[2],obj))return null;
      }else{
        if(sm.op!=="call"||sm.callee?.kind!=="member"||sm.callee.parts.join(".")!==recv.getText(file)+".forEach"||origins.get(sm.callee)!==e.expression||sm.args.length!==1||!strictIdentifier(recv)||!selected(recv,obj)||checker.getTypeAtLocation(recv).flags!==ts.TypeFlags.Any||checker.getSymbolAtLocation(e.expression.name)||checker.getResolvedSignature(e)?.declaration||checker.getContextualType(arrow)?.flags!==ts.TypeFlags.Any||ts.isBlock(arrow.body)||lambda.body)return null;
        const [p0,p1]=arrow.parameters,t=arrow.getChildren(file),l=t[1]?.getChildren(file);
        if(!arrow.parameters.every((p,k)=>required(p)&&p.type.kind===K.AnyKeyword&&selected(p.name,p)&&lambda.params[k].name===p.name.text&&lambda.params[k].type?.kind==="ts.any"&&origins.get(lambda.params[k])===p)||p0.name.text===p1.name.text||t.length!==5||!real(t[0],K.OpenParenToken,"(")||t[1].kind!==K.SyntaxList||l.length!==3||l[0]!==p0||!real(l[1],K.CommaToken,",")||l[2]!==p1||!real(t[2],K.CloseParenToken,")")||t[3]!==arrow.equalsGreaterThanToken||t[4]!==arrow.body)return null;
        body=arrow.body;bodyModel=lambda.expression;
        if(!directCall(body,3)||bodyModel?.kind!=="call"||origins.get(bodyModel)!==body||!ref(bodyModel.callee,body.expression,iter)||bodyModel.args.length!==3||!ref(bodyModel.args[0],body.arguments[0],p1)||!ref(bodyModel.args[1],body.arguments[1],p0)||!ref(bodyModel.args[2],body.arguments[2],obj))return null;
      }
      if(!real(arrow.equalsGreaterThanToken,K.EqualsGreaterThanToken,"=>")||checker.getResolvedSignature(body)?.declaration||checker.getTypeAtLocation(body.expression).flags!==ts.TypeFlags.Any)return null;
      sites.push({lambda,arrow,bareArgument:!outerGrouped,bareFormal,i});
    }
    return sites;
  }
  // LIRA-257: prove the complete finite standalone block before recording
  // any child. Native exact spelling remains the checked writer candidate:
  // a projected child cannot override it and no block is flattened.
  function standaloneLexicalBlock(root) {
    const real=(n,k,spell)=>n?.kind===k&&n.getStart(file)<n.end&&n.getText(file)===spell;
    const blockList=n=>{
      if(!n||!ts.isBlock(n))return false;
      const t=n.getChildren(file),l=t[1]?.getChildren(file);
      return t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[0].end===n.statements.pos&&t[1].kind===K.SyntaxList&&t[1].pos===n.statements.pos&&t[1].end===n.statements.end&&l.length===n.statements.length&&l.every((c,i)=>c===n.statements[i]&&c.parent===n)&&real(t[2],K.CloseBraceToken,"}")&&t[2].end===n.end;
    };
    let body=root.parent;
    if(!body||!ts.isBlock(body)||!body.statements.includes(root))reject(root);
    while(ts.isBlock(body.parent)&&body.parent.statements.includes(body))body=body.parent;
    const fn=body.parent;
    const selected=(id,d)=>!!id&&strictIdentifier(id)&&!!d&&checker.getSymbolAtLocation(id)?.valueDeclaration===d&&checker.getSymbolAtLocation(id)?.declarations?.length===1&&checker.getSymbolAtLocation(id).declarations[0]===d;
    const typeFlags=ts.TypeFlags;
    const primitiveType=t=>t===checker.getBooleanType()||[typeFlags.Number,typeFlags.NumberLiteral,typeFlags.String,typeFlags.StringLiteral,typeFlags.Boolean,typeFlags.BooleanLiteral].includes(t?.flags);
    const primitiveAnnotation=n=>[K.NumberKeyword,K.StringKeyword,K.BooleanKeyword].includes(n?.kind);
    if(!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||fn.body!==body||!selected(fn.name,fn)||fn.name.parent!==fn||!fn.getChildren(file).some(t=>real(t,K.FunctionKeyword,"function"))||fn.asteriskToken||fn.typeParameters||fn.modifiers?.some(t=>t.kind!==K.ExportKeyword)||fn.modifiers?.length>1||fn.type&&!primitiveAnnotation(fn.type)&&fn.type.kind!==K.VoidKeyword||!blockList(body)||fn.parameters.hasTrailingComma||!fn.parameters.every(p=>p.parent===fn&&selected(p.name,p)&&p.name.parent===p&&p.name.text!=="this"&&primitiveAnnotation(p.type)&&p.type.parent===p&&p.getChildren(file).some(t=>real(t,K.ColonToken,":"))&&!p.initializer&&!p.dotDotDotToken&&!p.questionToken&&!p.modifiers?.length&&primitiveType(checker.getTypeAtLocation(p.name)))||new Set(fn.parameters.map(p=>p.name.text)).size!==fn.parameters.length||diagnostics.some(d=>d.start<fn.end&&fn.getStart(file)<d.end)||structurallyDiagnosedHeader(fn))reject(root);
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<fn.end&&fn.getStart(file)<c.end))reject(root);
    const sig=checker.getSignatureFromDeclaration(fn);
    if(sig?.declaration!==fn||sig.parameters.length!==fn.parameters.length||!sig.parameters.every((p,i)=>p.valueDeclaration===fn.parameters[i]))reject(root);
    const prospective=new Set();
    const semi=n=>real(n.getLastToken(file),K.SemicolonToken,";")&&n.getLastToken(file).end===n.end;
    function inScope(d,use) {
      if(ts.isParameter(d))return d.parent===fn&&fn.parameters.includes(d)&&scopeNames.has(d);
      if(!ts.isVariableDeclaration(d)||!d.initializer||!selected(d.name,d))return false;
      const list=d.parent,st=list?.parent,owner=st?.parent;
      if(!ts.isVariableDeclarationList(list)||list.declarations.length!==1||list.declarations[0]!==d||!(list.flags&(ts.NodeFlags.Const|ts.NodeFlags.Let))||!ts.isVariableStatement(st)||st.modifiers?.length||!ts.isBlock(owner)||!owner.statements.includes(st)||st.end>use.getStart(file))return false;
      // The selected binder must be inside the actual owner chain, not a
      // sibling block or a recovered declaration in a different function.
      let found=false;for(let p=use.parent;p&&p!==fn;p=p.parent)if(p===owner){found=true;break;}
      if(!found)return false;
      if(prospective.has(d))return true;
      const m=scopeNames.get(d);
      return m?.op==="define"&&["variable","constant"].includes(m.kind)&&m.name===d.name.text&&origins.get(m)===st&&origins.get(m.init)===d.initializer&&["literal","ref"].includes(m.init?.kind)&&semi(st)&&!d.exclamationToken&&(!d.type||primitiveAnnotation(d.type))&&leaf(d.initializer);
    }
    function leaf(n) {
      if(!n||!primitiveType(checker.getTypeAtLocation(n)))return false;
      if(ts.isIdentifier(n)){
        const d=checker.getSymbolAtLocation(n)?.valueDeclaration;
        return selected(n,d)&&inScope(d,n);
      }
      return ts.isNumericLiteral(n)||ts.isStringLiteral(n)||[K.TrueKeyword,K.FalseKeyword].includes(n.kind);
    }
    function prove(n) {
      if(!blockList(n))return false;
      for(const st of n.statements){
        if(ts.isBlock(st)){if(!prove(st))return false;continue;}
        if(!semi(st))return false;
        if(ts.isVariableStatement(st)){
          const list=st.declarationList,d=list.declarations[0];
          if(st.modifiers?.length||list.parent!==st||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||d.exclamationToken||d.type&&!primitiveAnnotation(d.type)||!d.initializer||d.initializer.parent!==d||!primitiveType(checker.getTypeAtLocation(d.name))||!leaf(d.initializer)||!(real(list.getFirstToken(file),K.ConstKeyword,"const")||real(list.getFirstToken(file),K.LetKeyword,"let")))return false;
          prospective.add(d);continue;
        }
        if(ts.isReturnStatement(st)){if(!real(st.getFirstToken(file),K.ReturnKeyword,"return")||st.expression&&(st.expression.parent!==st||!leaf(st.expression)))return false;continue;}
        if(ts.isExpressionStatement(st)){
          const e=st.expression,d=e&&ts.isBinaryExpression(e)&&checker.getSymbolAtLocation(e.left)?.valueDeclaration;
          if(!e||!ts.isBinaryExpression(e)||e.parent!==st||e.left.parent!==e||e.right.parent!==e||!real(e.operatorToken,K.EqualsToken,"=")||!selected(e.left,d)||!ts.isVariableDeclaration(d)||!(d.parent.flags&ts.NodeFlags.Let)||!inScope(d,e.left)||!leaf(e.right)||!primitiveType(checker.getTypeAtLocation(d.name))||!checker.isTypeAssignableTo(checker.getTypeAtLocation(e.right),checker.getTypeOfSymbolAtLocation(checker.getSymbolAtLocation(e.left),d.name)))return false;
          continue;
        }
        return false;
      }
      return true;
    }
    if(!prove(root))reject(root);
    const before=checkpoint();
    function model(n) {
      return mark(n,{op:"ts.lexical_block",body:n.statements.map(st=>ts.isBlock(st)?model(st):modelStatement(st)),text:n.getText(file)});
    }
    try{
      const m=model(root);
      if(containsOpaque(m))reject(root);
      return m;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-283: finite ordinary switch retained as checked native text. The
  // selector lives outside the single real CaseBlock; no per-case scopes or
  // synthetic branches. Uncertain controls keep the entire switch opaque.
  function nativeSwitch(n){
    const block=n.parent,owner=block?.parent,cb=n.caseBlock;
    const token=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const own=id=>{
      if(!plain(id))return false;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return !!decl&&ts.isParameter(decl)&&decl.parent===owner&&owner.parameters.includes(decl)&&plain(decl.name)&&
        !decl.dotDotDotToken&&!decl.initializer&&!decl.questionToken&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&scopeNames.has(decl);
    };
    const numeric=e=>ts.isNumericLiteral(e)&&/^(?:0|[1-9][0-9]*)$/.test(e.getText(file))&&Number.isSafeInteger(Number(e.getText(file)));
    const leaf=e=>own(e)||numeric(e)||ts.isStringLiteral(e)||[K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(e.kind);
    const directCall=e=>ts.isCallExpression(e)&&!e.questionDotToken&&!ts.isOptionalChain(e)&&!e.typeArguments&&!e.arguments.hasTrailingComma&&own(e.expression)&&e.arguments.every(leaf);
    // A selected property must belong to the actual explicitly annotated
    // own formal's finite same-file record shape. Union property symbols
    // need not have valueDeclaration; each actual declaration is proved.
    const member=e=>{
      if(!ts.isPropertyAccessExpression(e)||e.questionDotToken||ts.isOptionalChain(e)||!own(e.expression)||
        !ts.isIdentifier(e.name)||e.name.getText(file)!==e.name.text||e.expression.parent!==e||e.name.parent!==e)return false;
      const parts=e.getChildren(file);
      if(parts.length!==3||parts[0]!==e.expression||!token(parts[1],K.DotToken,".")||parts[2]!==e.name)return false;
      const param=checker.getSymbolAtLocation(e.expression)?.valueDeclaration;
      let annotation=param?.type;
      if(annotation&&ts.isTypeReferenceNode(annotation)){
        if(!ts.isIdentifier(annotation.typeName)||annotation.typeArguments)return false;
        const ds=checker.getSymbolAtLocation(annotation.typeName)?.declarations;
        if(ds?.length!==1||ds[0].parent!==file)return false;
        const d=ds[0];
        if(ts.isInterfaceDeclaration(d)&&!d.typeParameters&&!d.heritageClauses)annotation=d;
        else if(ts.isTypeAliasDeclaration(d)&&!d.typeParameters)annotation=d.type;
        else return false;
      }
      if(!annotation)return false;
      const records=ts.isUnionTypeNode(annotation)?annotation.types:[annotation];
      if(!records.length||!records.every(r=>ts.isTypeLiteralNode(r)||ts.isInterfaceDeclaration(r)))return false;
      const symbol=checker.getSymbolAtLocation(e.name),ds=symbol?.declarations;
      if(!ds?.length||ds.length!==records.length||!records.every(r=>ds.filter(d=>d.parent===r).length===1)||
        !ds.every(d=>ts.isPropertySignature(d)&&d.getSourceFile()===file&&!d.questionToken&&!!d.type))return false;
      // A genuine discriminant uses distinct primitive literal values
      // on each explicit record constituent, not an arbitrary union property.
      if(records.length>1){
        const values=ds.map(d=>checker.getTypeAtLocation(d));
        if(values.some(t=>!(t.flags&(ts.TypeFlags.StringLiteral|ts.TypeFlags.NumberLiteral)))||
          new Set(values.map(t=>t.value)).size!==values.length)return false;
      }
      return true;
    };
    const head=n.getChildren(file),braces=cb.getChildren(file);
    actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||
      cb.parent!==n||head.length!==5||!token(head[0],K.SwitchKeyword,"switch")||!token(head[1],K.OpenParenToken,"(")||
      head[2]!==n.expression||!token(head[3],K.CloseParenToken,")")||head[4]!==cb||
      braces.length!==3||!token(braces[0],K.OpenBraceToken,"{")||braces[1].kind!==K.SyntaxList||!token(braces[2],K.CloseBraceToken,"}")||
      !cb.clauses.length||(!own(n.expression)&&!(directCall(n.expression)&&n.expression.arguments.length===0)&&!member(n.expression))||
      diagnostics.some(d=>d.start<owner.end&&owner.getStart(file)<d.end)||
      actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end))reject(n);
    const seen=new Set();let defaultSeen=false,labelType;
    for(const c of cb.clauses){
      const parts=c.getChildren(file);
      if(c.parent!==cb)reject(n);
      if(ts.isCaseClause(c)){
        if(parts.length!==4||!token(parts[0],K.CaseKeyword,"case")||parts[1]!==c.expression||!token(parts[2],K.ColonToken,":")||parts[3].kind!==K.SyntaxList||
          !(numeric(c.expression)||ts.isStringLiteral(c.expression)))reject(n);
        const type=ts.isStringLiteral(c.expression)?"string":"number";
        const value=type==="string"?c.expression.text:Number(c.expression.getText(file));
        if(labelType!==undefined&&labelType!==type||seen.has(value))reject(n);
        labelType=type;seen.add(value);
      }else if(ts.isDefaultClause(c)){
        if(defaultSeen||parts.length!==3||!token(parts[0],K.DefaultKeyword,"default")||!token(parts[1],K.ColonToken,":")||parts[2].kind!==K.SyntaxList)reject(n);
        defaultSeen=true;
      }else reject(n);
      for(const [i,s] of c.statements.entries()){
        if(s.parent!==c)reject(n);
        if(ts.isBreakStatement(s)){
          if(s.label||i!==c.statements.length-1||!token(s.getFirstToken(file),K.BreakKeyword,"break")||
             ts.findAncestor(s.parent,a=>ts.isSwitchStatement(a)||ts.isIterationStatement(a,false))!==n)reject(n);
        }else if(ts.isExpressionStatement(s)){
          if(!directCall(s.expression))reject(n);
        }else if(ts.isReturnStatement(s)){
          if(i!==c.statements.length-1||s.expression&&!leaf(s.expression)&&!directCall(s.expression))reject(n);
        }else reject(n);
      }
    }
    const memberSelected=ts.isPropertyAccessExpression(n.expression);
    if(memberSelected){
      if(!nativeMemberSwitchMode||!labelType)reject(n);
      const flags=labelType==="string"?ts.TypeFlags.String|ts.TypeFlags.StringLiteral:ts.TypeFlags.Number|ts.TypeFlags.NumberLiteral;
      const matches=t=>{const types=t.isUnion()?t.types:[t];return types.length>0&&types.every(t=>!!(t.flags&flags));};
      // A flow guard may narrow an unknown, optional or mixed declared
      // property. This finite lane also requires every declared property
      // type itself to match, not only the type at the selector use.
      const ds=checker.getSymbolAtLocation(n.expression.name)?.declarations;
      if(!ds?.length||!matches(checker.getTypeAtLocation(n.expression))||!ds.every(d=>matches(checker.getTypeAtLocation(d))))reject(n);
    }else if(labelType==="string"?!nativeStringSwitchMode:!nativeSwitchMode)reject(n);
    const before=checkpoint();
    try{
      const selector=expr(n.expression);
      const clauses=cb.clauses.map(c=>{
        const body=c.statements.map(s=>ts.isBreakStatement(s)?mark(s,{op:"ts.switch_break"}):modelStatement(s));
        if(body.some(s=>!["call","return","ts.switch_break"].includes(s.op)))reject(n);
        return mark(c,ts.isCaseClause(c)?{kind:"case",test:expr(c.expression),body}:{kind:"default",body});
      });
      const result=mark(n,{op:"ts.switch",selector,caseBlock:mark(cb,{clauses}),text:n.getText(file)});
      if(containsOpaque(result))reject(n);
      return result;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-286: finite native enumeration, not a for-of lowering. The
  // source key declaration and references are actual compiler bindings.
  function nativeForIn(n){
    const block=n.parent,owner=block?.parent,list=n.initializer,d=ts.isVariableDeclarationList(list)?list.declarations[0]:undefined;
    const token=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=id=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl?decl:undefined;
    };
    const own=id=>{
      const decl=selected(id);
      return decl&&ts.isParameter(decl)&&decl.parent===owner&&owner.parameters.includes(decl)&&plain(decl.name)&&
        !decl.dotDotDotToken&&!decl.initializer&&!decl.questionToken&&scopeNames.has(decl)?decl:undefined;
    };
    const head=n.getChildren(file),rhs=n.expression,receiver=own(rhs),body=n.statement;
    actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||
      head.length!==7||!token(head[0],K.ForKeyword,"for")||!token(head[1],K.OpenParenToken,"(")||
      head[2]!==list||!token(head[3],K.InKeyword,"in")||head[4]!==rhs||!token(head[5],K.CloseParenToken,")")||head[6]!==body||
      !ts.isVariableDeclarationList(list)||list.parent!==n||list.declarations.length!==1||list.declarations.hasTrailingComma||
      !d||d.parent!==list||d.type||d.initializer||d.exclamationToken||!plain(d.name)||selected(d.name)!==d||
      !token(list.getFirstToken(file),K.ConstKeyword,"const")||d.getChildren(file).length!==1||
      !(checker.getTypeAtLocation(d.name).flags&ts.TypeFlags.String)||
      !receiver?.type||!ts.isBlock(body)||body.parent!==n||body.statements.length!==1||
      owner.parameters.some(p=>ts.isIdentifier(p.name)&&p.name.text===d.name.text)||
      checker.getSymbolsInScope(block,ts.SymbolFlags.Value).some(s=>s.name===d.name.text)||
      diagnostics.some(x=>x.start<owner.end&&owner.getStart(file)<x.end)||
      actualExpressionComments.some(x=>x.pos<n.end&&n.getStart(file)<x.end))reject(n);
    const types=[checker.getTypeAtLocation(receiver),checker.getTypeAtLocation(rhs)];
    if(types.some(t=>!(t.flags&(ts.TypeFlags.Object|ts.TypeFlags.NonPrimitive))))reject(n);
    const stmt=body.statements[0],call=ts.isExpressionStatement(stmt)?stmt.expression:undefined;
    if(!call||!ts.isCallExpression(call)||call.parent!==stmt||call.questionDotToken||ts.isOptionalChain(call)||
      call.typeArguments||call.arguments.hasTrailingComma||![1,2].includes(call.arguments.length)||
      !own(call.expression)||selected(call.expression)===receiver||selected(call.arguments[0])!==d)reject(n);
    if(call.arguments.length===2){
      const idx=call.arguments[1];
      if(!ts.isElementAccessExpression(idx)||idx.questionDotToken||ts.isOptionalChain(idx)||
        selected(idx.expression)!==receiver||selected(idx.argumentExpression)!==d||
        types.some(t=>{const ix=checker.getIndexTypeOfType(t,ts.IndexKind.String);return !ix||!!(ix.flags&(ts.TypeFlags.Any|ts.TypeFlags.Unknown|ts.TypeFlags.Instantiable|ts.TypeFlags.UnionOrIntersection));}))reject(n);
    }
    const before=checkpoint();
    try{
      const object=expr(rhs),binding=declare(d,{name:identifier(d.name)}),mode="const",statements=[modelStatement(stmt)];
      if(statements[0].op!=="call"||containsOpaque(statements[0]))reject(n);
      return mark(n,{op:"ts.for_in",mode,binding,object,body:statements,text:n.getText(file)});
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-287: two finite native body-first loop profiles. Actual
  // formal ownership and declared/flow types precede retained projection.
  function nativeDoWhile(n){
    const block=n.parent,owner=block?.parent,body=n.statement,condition=n.expression;
    const token=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const own=id=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&ts.isParameter(decl)&&
        decl.parent===owner&&owner.parameters.includes(decl)&&plain(decl.name)&&decl.type&&
        !decl.dotDotDotToken&&!decl.initializer&&!decl.questionToken&&scopeNames.has(decl)?decl:undefined;
    };
    const matches=(t,flags)=>{const types=t.isUnion()?t.types:[t];return types.length>0&&types.every(t=>!!(t.flags&flags));};
    const boolean=t=>matches(t,ts.TypeFlags.Boolean|ts.TypeFlags.BooleanLiteral);
    const number=t=>matches(t,ts.TypeFlags.Number|ts.TypeFlags.NumberLiteral);
    const typed=(id,pred)=>{const d=own(id);return !!d&&pred(checker.getTypeAtLocation(d))&&pred(checker.getTypeAtLocation(id));};
    const call=(e,count,predicate=false)=>{
      if(!e||!ts.isCallExpression(e)||e.questionDotToken||ts.isOptionalChain(e)||e.typeArguments||e.arguments.hasTrailingComma||e.arguments.length!==count)return false;
      const d=own(e.expression);if(!d)return false;
      const signatures=[checker.getTypeAtLocation(d),checker.getTypeAtLocation(e.expression)].map(t=>checker.getSignaturesOfType(t,ts.SignatureKind.Call));
      if(signatures.some(ss=>ss.length!==1||ss[0].parameters.length!==count||ss[0].typeParameters?.length))return false;
      const resolved=checker.getResolvedSignature(e);
      if(!resolved||resolved.parameters.length!==count||resolved.typeParameters?.length)return false;
      return !predicate||signatures.every(ss=>boolean(checker.getReturnTypeOfSignature(ss[0])))&&boolean(checker.getReturnTypeOfSignature(resolved))&&boolean(checker.getTypeAtLocation(e));
    };
    const literal=(e,v)=>ts.isNumericLiteral(e)&&e.getText(file)===String(v);
    const head=n.getChildren(file),braces=body.getChildren(file);
    actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||
      !ts.isBlock(body)||body.parent!==n||condition.parent!==n||
      ![6,7].includes(head.length)||!token(head[0],K.DoKeyword,"do")||head[1]!==body||!token(head[2],K.WhileKeyword,"while")||
      !token(head[3],K.OpenParenToken,"(")||head[4]!==condition||!token(head[5],K.CloseParenToken,")")||
      head.length===7&&!token(head[6],K.SemicolonToken,";")||
      braces.length!==3||!token(braces[0],K.OpenBraceToken,"{")||braces[1].kind!==K.SyntaxList||!token(braces[2],K.CloseBraceToken,"}")||
      ![1,2].includes(body.statements.length)||diagnostics.some(x=>x.start<owner.end&&owner.getStart(file)<x.end)||
      actualExpressionComments.some(x=>x.pos<n.end&&n.getStart(file)<x.end))reject(n);
    const first=body.statements[0],work=ts.isExpressionStatement(first)?first.expression:undefined;
    if(body.statements.length===1){
      if(!call(work,0)||work.parent!==first||
        (!(typed(condition,boolean)&&own(condition)!==own(work.expression))&&
          !(call(condition,0,true)&&own(condition.expression)!==own(work.expression))))reject(n);
    }else{
      const second=body.statements[1],update=ts.isExpressionStatement(second)?second.expression:undefined;
      if(!call(work,1)||work.parent!==first||!update||!ts.isBinaryExpression(update)||update.parent!==second||
        !token(update.operatorToken,K.MinusEqualsToken,"-=")||!literal(update.right,1)||
        !ts.isBinaryExpression(condition)||!token(condition.operatorToken,K.GreaterThanToken,">")||!literal(condition.right,0)||
        !typed(work.arguments[0],number)||!typed(update.left,number)||!typed(condition.left,number)||
        own(work.arguments[0])!==own(update.left)||own(update.left)!==own(condition.left)||own(work.expression)===own(update.left))reject(n);
    }
    const before=checkpoint();
    try{
      const statements=body.statements.map(modelStatement),test=expr(condition);
      const result=mark(n,{op:"ts.do_while",body:statements,condition:test,text:n.getText(file)});
      if(containsOpaque(result))reject(n);
      return result;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-288: finite native async iteration, not sync-for-of lowering.
  function nativeForAwait(n){
    const block=n.parent,owner=block?.parent,list=n.initializer,d=ts.isVariableDeclarationList(list)?list.declarations[0]:undefined;
    const token=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=id=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl?decl:undefined;
    };
    const own=id=>{
      const decl=selected(id);
      return decl&&ts.isParameter(decl)&&decl.parent===owner&&owner.parameters.includes(decl)&&plain(decl.name)&&decl.type&&
        !decl.dotDotDotToken&&!decl.initializer&&!decl.questionToken&&scopeNames.has(decl)?decl:undefined;
    };
    const head=n.getChildren(file),rhs=n.expression,receiver=own(rhs),body=n.statement;
    actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.typeParameters?.length||!owner.modifiers?.some(t=>t.kind===K.AsyncKeyword)||
      owner.modifiers.some(t=>t.kind!==K.ExportKeyword&&t.kind!==K.AsyncKeyword)||
      head.length!==8||!token(head[0],K.ForKeyword,"for")||head[1]!==n.awaitModifier||!token(head[1],K.AwaitKeyword,"await")||
      !token(head[2],K.OpenParenToken,"(")||head[3]!==list||!token(head[4],K.OfKeyword,"of")||head[5]!==rhs||!token(head[6],K.CloseParenToken,")")||head[7]!==body||
      !ts.isVariableDeclarationList(list)||list.parent!==n||list.declarations.length!==1||list.declarations.hasTrailingComma||
      !d||d.parent!==list||d.type||d.initializer||d.exclamationToken||!plain(d.name)||selected(d.name)!==d||
      !token(list.getFirstToken(file),K.ConstKeyword,"const")||d.getChildren(file).length!==1||
      !receiver||!ts.isBlock(body)||body.parent!==n||body.statements.length!==1||
      owner.parameters.some(p=>ts.isIdentifier(p.name)&&p.name.text===d.name.text)||
      checker.getSymbolsInScope(block,ts.SymbolFlags.Value).some(s=>s.name===d.name.text)||
      diagnostics.some(x=>x.start<owner.end&&owner.getStart(file)<x.end)||
      actualExpressionComments.some(x=>x.pos<n.end&&n.getStart(file)<x.end))reject(n);
    const payload=checker.getTypeAtLocation(d.name);
    if(![checker.getNumberType(),checker.getStringType(),checker.getBooleanType()].includes(payload))reject(n);
    const library=(sym,name,expected)=>sym?.name===name&&sym.declarations?.length===expected.length&&
      expected.every(([f,start,end])=>sym.declarations.filter(x=>x.getSourceFile()!==file&&x.getSourceFile().fileName===f&&
        (f==="lib.es2015.promise.d.ts"?ts.isVariableDeclaration(x):ts.isInterfaceDeclaration(x))&&x.getStart()===start&&x.end===end).length===1);
    const iterable=checker.resolveName("AsyncIterable",n,ts.SymbolFlags.Type,false);
    if(!library(iterable,"AsyncIterable",[["lib.es2018.asynciterable.d.ts",1551,1673]]))reject(n);
    const target=checker.getDeclaredTypeOfSymbol(iterable);
    if([checker.getTypeAtLocation(receiver),checker.getTypeAtLocation(rhs)].some(t=>{
      if(t.target!==target||t.target.symbol!==iterable)return true;
      const args=checker.getTypeArguments(t);
      return args.length!==3||args[0]!==payload||args[1].flags!==ts.TypeFlags.Any||args[2].flags!==ts.TypeFlags.Any;
    }))reject(n);
    const stmt=body.statements[0],e=ts.isExpressionStatement(stmt)?stmt.expression:undefined;
    const awaited=!!e&&ts.isAwaitExpression(e),call=awaited?e.expression:e;
    if(!call||!ts.isCallExpression(call)||call.parent!==(awaited?e:stmt)||call.questionDotToken||ts.isOptionalChain(call)||
      call.typeArguments||call.arguments.hasTrailingComma||call.arguments.length!==1||
      !own(call.expression)||selected(call.expression)===receiver||selected(call.arguments[0])!==d)reject(n);
    const callback=own(call.expression);
    const signatures=[checker.getTypeAtLocation(callback),checker.getTypeAtLocation(call.expression)].map(t=>checker.getSignaturesOfType(t,ts.SignatureKind.Call));
    const actual=checker.getResolvedSignature(call);
    const promise=awaited?checker.resolveName("Promise",n,ts.SymbolFlags.Type,false):undefined;
    const promised=awaited&&library(promise,"Promise",[["lib.es5.d.ts",71921,72876],["lib.es2015.iterable.d.ts",6841,6864],
      ["lib.es2015.promise.d.ts",3171,3198],["lib.es2015.symbol.wellknown.d.ts",5282,5349],["lib.es2018.promise.d.ts",919,1352]])?
      checker.getDeclaredTypeOfSymbol(promise):undefined;
    const returns=t=>awaited?!!promised&&t.target===promised&&t.target.symbol===promise&&
      checker.getTypeArguments(t).length===1&&checker.getTypeArguments(t)[0].flags===ts.TypeFlags.Void&&
      checker.getAwaitedType(t)?.flags===ts.TypeFlags.Void:t.flags===ts.TypeFlags.Void;
    const sig=s=>!!s&&s.parameters.length===1&&!s.typeParameters?.length&&
      !!s.parameters[0].valueDeclaration&&ts.isParameter(s.parameters[0].valueDeclaration)&&
      !s.parameters[0].valueDeclaration.dotDotDotToken&&!s.parameters[0].valueDeclaration.questionToken&&!s.parameters[0].valueDeclaration.initializer&&
      checker.getTypeOfSymbolAtLocation(s.parameters[0],call)===payload&&returns(checker.getReturnTypeOfSignature(s));
    if(signatures.some(ss=>ss.length!==1||!sig(ss[0]))||!sig(actual)||!returns(checker.getTypeAtLocation(call)))reject(n);
    const before=checkpoint();
    try{
      const iterable=expr(rhs),binding=declare(d,{name:identifier(d.name)}),statements=[modelStatement(stmt)];
      if(statements[0].op!==(awaited?"await":"call")||containsOpaque(statements[0]))reject(n);
      return mark(n,{op:"ts.for_await_of",mode:"const",binding,iterable,body:statements,text:n.getText(file)});
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-296: direct native assignment, not a binding declaration or
  // a sequence of writes. Prove targets and reads in the actual owner.
  function nativeDestructuringAssign(n){
    const block=n.parent,owner=block?.parent,root=n.expression;
    const paren=ts.isParenthesizedExpression(root),e=paren?root.expression:root;
    if(!ts.isBinaryExpression(e)||e.operatorToken.kind!==K.EqualsToken||
       !(ts.isArrayLiteralExpression(e.left)||ts.isObjectLiteralExpression(e.left)))return undefined;
    const array=ts.isArrayLiteralExpression(e.left),left=e.left,rhs=e.right;
    const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const unique=s=>s?.valueDeclaration&&s.declarations?.length===1&&s.declarations[0]===s.valueDeclaration?s.valueDeclaration:undefined;
    const number=x=>checker.getTypeAtLocation(x).flags===ts.TypeFlags.Number;
    const selected=id=>plain(id)?checker.getSymbolAtLocation(id):undefined;
    const local=(id,s=selected(id))=>{
      const d=unique(s),list=d?.parent,st=list?.parent,m=scopeNames.get(d);
      return plain(id)&&s?.flags===ts.SymbolFlags.BlockScopedVariable&&d&&ts.isVariableDeclaration(d)&&
        plain(d.name)&&d.name.text===id.text&&ts.isVariableDeclarationList(list)&&(list.flags&ts.NodeFlags.Let)&&
        list.declarations.length===1&&ts.isVariableStatement(st)&&st.parent===block&&st.end<=n.getStart(file)&&
        m?.op==="define"&&m.kind==="variable"&&m.name===id.text&&!containsOpaque(m)&&
        checker.getSymbolAtLocation(d.name)===s&&number(d.name)&&number(id)?d:undefined;
    };
    actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||
      paren===array||e.operatorToken.getText(file)!=="="||
      diagnostics.some(x=>x.start<owner.end&&owner.getStart(file)<x.end)||
      actualExpressionComments.some(x=>x.pos<n.end&&n.getStart(file)<x.end))reject(n);
    const makeRef=(id,s)=>ref(id,{kind:"ref",name:id.text},s);
    if(array){
      if(left.elements.length!==2||left.elements.hasTrailingComma||!ts.isArrayLiteralExpression(rhs)||
        rhs.elements.length!==2||rhs.elements.hasTrailingComma)reject(n);
      const ids=[...left.elements],reads=[...rhs.elements],ds=ids.map(id=>local(id)),rs=reads.map(id=>local(id));
      if(ds.some(d=>!d)||ds[0]===ds[1]||rs.some(d=>!d||!ds.includes(d))||rs[0]===rs[1])reject(n);
      return mark(n,{op:"ts.destructuring_assign",pattern:mark(left,{kind:"array",targets:ids.map(id=>makeRef(id,selected(id)))}),
        value:mark(rhs,{kind:"list",elements:reads.map(id=>makeRef(id,selected(id)))}),text:n.getText(file)});
    }
    const source=unique(selected(rhs)),t=source?.type;
    if(!source||!ts.isParameter(source)||source.parent!==owner||!owner.parameters.includes(source)||!scopeNames.has(source)||
      !plain(source.name)||source.dotDotDotToken||source.initializer||source.questionToken||!t||!ts.isTypeLiteralNode(t)||
      t.members.length!==2||left.properties.length!==2||left.properties.hasTrailingComma||
      !t.members.every(p=>ts.isPropertySignature(p)&&plain(p.name)&&!p.questionToken&&!p.modifiers?.length&&p.type?.kind===K.NumberKeyword))reject(n);
    const type=checker.getTypeAtLocation(source),flow=checker.getTypeAtLocation(rhs);
    if(type!==flow||!(type.flags&ts.TypeFlags.Object)||checker.getPropertiesOfType(type).length!==2)reject(n);
    const fields=[];
    for(const p of left.properties){
      const shorthand=ts.isShorthandPropertyAssignment(p);
      if(!plain(p.name)||!(shorthand&&!p.objectAssignmentInitializer||ts.isPropertyAssignment(p)))reject(n);
      const id=shorthand?p.name:p.initializer,s=shorthand?checker.getShorthandAssignmentValueSymbol(p):selected(id);
      // The shorthand token's ordinary symbol is a property symbol, not the
      // mutable local. Its assignment value symbol is the binding authority.
      const d=local(id,s),prop=checker.getPropertyOfType(type,p.name.text),pd=prop?.declarations?.[0];
      if(!d||!pd||prop.declarations.length!==1||!t.members.includes(pd)||pd.name.text!==p.name.text||
        checker.getTypeOfSymbolAtLocation(prop,rhs).flags!==ts.TypeFlags.Number)reject(n);
      fields.push({p,id,s,d,shorthand});
    }
    if(fields[0].d===fields[1].d||fields[0].p.name.text===fields[1].p.name.text||
      fields[0].shorthand!==fields[1].shorthand)reject(n);
    return mark(n,{op:"ts.destructuring_assign",pattern:mark(left,{kind:"object",fields:fields.map(({p,id,s,shorthand})=>
      mark(p,{key:p.name.text,target:makeRef(id,s),shorthand}))}),value:makeRef(rhs,selected(rhs)),text:n.getText(file)});
  }
  const statement = guard(modelStatement, "op");
  function modelStatement(n) {
    if((nativeSwitchMode||nativeStringSwitchMode||nativeMemberSwitchMode)&&ts.isSwitchStatement(n))return nativeSwitch(n);
    if(nativeForInMode&&ts.isForInStatement(n))return nativeForIn(n);
    if(nativeForAwaitMode&&ts.isForOfStatement(n)&&n.awaitModifier)return nativeForAwait(n);
    if(nativeDoWhileMode&&ts.isDoStatement(n))return nativeDoWhile(n);
    if(lexicalBlockMode&&ts.isBlock(n))return standaloneLexicalBlock(n);
    if(ts.isFunctionDeclaration(n)) return nestedFunction(n);
    if (ts.isReturnStatement(n)) {
      const value=n.expression?expr(n.expression):null,result=mark(n,{op:"return",value});
      if(bareReturnedArrow(n,value)){result.bareReturnedArrow=true;strictBareReturns.add(result);}
      else if(bareReturnedArrowSyntax(n)){
        // The syntactic owner may later fail complete modeled LIRA-222
        // admission. Never leave a new conditional island under that owner.
        const hasNew=v=>v&&typeof v==="object"&&(strictReturnedConditionals.has(v)||Object.values(v).some(hasNew));
        if(hasNew(value))throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict returned-arrow conditional grouping requires the complete modeled bare arrow owner");
      }
      return result;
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
          if (d.type) value.type = type(typeContext, d.type);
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
        if (d && ts.isObjectBindingPattern(d.name)) {
          // A finite ordinary function owner with a genuinely resolved
          // thrown formal and a single, lexically owned shorthand binding.
          const block=n.parent,fn=block?.parent,p=fn?.parameters?.[0],pat=d.name,e=pat.elements[0];
          const thrown=n.tryBlock.statements[0],returned=c.block.statements[0];
          const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
          const owned=(id,decl)=>{const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.valueDeclaration===decl&&s.declarations[0]===decl;};
          const same=(id,binder)=>plain(id)&&checker.getSymbolAtLocation(id)===checker.getSymbolAtLocation(binder);
          actualExpressionComments??=compilerComments(file);
          if(!nativeCatchPatternMode||!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!plain(fn.name)||!owned(fn.name,fn)||
             fn.body!==block||block.statements.length!==1||block.statements[0]!==n||fn.asteriskToken||fn.typeParameters||fn.type||
             fn.modifiers?.some(t=>t.kind!==K.ExportKeyword)||fn.parameters.length!==1||fn.parameters.hasTrailingComma||
             !p||!plain(p.name)||p.name.text==="this"||p.name.text===fn.name.text||!owned(p.name,p)||p.type?.kind!==K.AnyKeyword||p.type.getText(file)!=="any"||
             p.initializer||p.questionToken||p.dotDotDotToken||p.modifiers?.length||n.finallyBlock||
             d.parent!==c||d.initializer||d.type?.kind!==K.AnyKeyword||d.type.getText(file)!=="any"||pat.parent!==d||
             pat.elements.length!==1||pat.elements.hasTrailingComma||!e||!ts.isBindingElement(e)||e.parent!==pat||
             e.propertyName||e.initializer||e.dotDotDotToken||!plain(e.name)||e.name.text===p.name.text||e.name.text===fn.name.text||!owned(e.name,e)||
             checker.getSymbolsInScope(n.tryBlock,ts.SymbolFlags.Value).some(s=>s.name===e.name.text)||
             n.tryBlock.statements.length!==1||!thrown||!ts.isThrowStatement(thrown)||!same(thrown.expression,p.name)||
             c.block.statements.length!==1||!returned||!ts.isReturnStatement(returned)||!same(returned.expression,e.name)||
             diagnostics.some(x=>x.start<fn.end&&fn.getStart(file)<x.end)||
             actualExpressionComments.some(x=>x.pos<fn.end&&fn.getStart(file)<x.end))reject(d,"Unsupported catch binding pattern");
          node.catch=mark(d,{pattern:bindingPattern(pat),type:type(typeContext,d.type,true),body:branch(c.block)});
          return mark(n,node);
        }
        if (d && (!ts.isIdentifier(d.name) || d.initializer)) reject(d, "A catch binding needs a plain name");
        if(d?.type){
          const K=ts.SyntaxKind,symbol=checker.getSymbolAtLocation(d.name);
          const parts=d.getChildren(file),header=c.getChildren(file);
          actualExpressionComments??=compilerComments(file);
          // Keep the earlier opaque treatment except the actual plain owned
          // exact UnknownKeyword or AnyKeyword in its independent read lane;
          // do not infer from a type alias.
          const admittedType=(nativeUnknownCatchMode&&d.type.kind===K.UnknownKeyword&&d.type.getText(file)==="unknown")||
            (nativeAnyCatchMode&&d.type.kind===K.AnyKeyword&&d.type.getText(file)==="any");
          if(!admittedType||d.parent!==c||d.type.parent!==d||
            !/^[A-Za-z_$][\w$]*$/.test(d.name.text)||d.name.getText(file)!==d.name.text||
            parts.length!==3||parts[0]!==d.name||parts[1].kind!==K.ColonToken||parts[1].getText(file)!==":"||parts[2]!==d.type||
            header.length!==5||header[0].kind!==K.CatchKeyword||header[1].kind!==K.OpenParenToken||header[2]!==d||header[3].kind!==K.CloseParenToken||header[4]!==c.block||
            symbol?.declarations?.length!==1||symbol.declarations[0]!==d||symbol.valueDeclaration!==d||
            diagnostics.some(x=>x.start<c.block.getStart(file)&&c.getStart(file)<x.end)||
            actualExpressionComments.some(x=>x.pos<c.block.getStart(file)&&c.getStart(file)<x.end))reject(d,"Unsupported typed catch binding");
          node.catch=declare(d,{name:identifier(d.name),type:type(typeContext,d.type,true),body:branch(c.block)});
        }else node.catch = d ? declare(d, { name: identifier(d.name), body: branch(c.block) }) : { name: null, body: branch(c.block) };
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
      const value=mark(n, { op: "if", condition: expr(n.expression), then: branch(n.thenStatement),
        else: n.elseStatement ? branch(n.elseStatement) : null });
      const directElseIf=strictDirectElseIfConditions.get(value.else?.[0]?.condition);
      if(directElseIf?.outer===n){value.directElseIf=true;const flags=directElseIfArmFlags(directElseIf);directElseIf.armFlags=flags;Object.assign(value,flags);}
      const site=strictUnbracedThenSite(n,value);if(site){value.unbracedThen=true;strictUnbracedThens.set(value,site);}
      else{const overload=strictOverloadReturnSite(n,value);if(overload){value.unbracedThen=true;strictOverloadReturns.set(value,overload);}}
      const assignment=strictOverloadAssignmentSite(n,value);if(assignment){assignment.set.value.bareAssignmentRhs=true;strictOverloadAssignments.set(assignment.set.value,assignment);}
      const arrowArgument=strictOverloadArrowArgumentSite(n,value);if(arrowArgument){arrowArgument.lambda.bareArrowArgument=true;arrowArgument.lambda.text=arrowArgument.arrow.getText(file);if(arrowArgument.bare)value.unbracedThen=true;strictOverloadArrowArguments.set(arrowArgument.lambda,arrowArgument);}
      const guard=strictOverloadGuardSite(n,value);if(guard){if(!guard.grouped){Object.assign(value.condition,{bareOverloadGuardCondition:true,operator:"!",text:guard.root.getText(file)});expressionSyntaxLeaves.set(value.condition,{operator:guard.operator});}if(guard.bare)value.bareOverloadGuardThen=true;strictOverloadGuards.set(value,guard);}
      return value;
    }
    if (ts.isExpressionStatement(n)) {
      if(nativeDestructuringAssignMode){const assignment=nativeDestructuringAssign(n);if(assignment)return assignment;}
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
        if (ts.isPropertyAccessExpression(e.left) || ts.isElementAccessExpression(e.left)) {
          const target = expr(e.left), right = expr(e.right);
          // LIRA-198: an opaque lvalue would be parenthesized by the shared
          // set writer and reimport as a different statement. Keep the actual
          // native operator spelling and already modeled children instead.
          if (target.kind === "opaque") {
            const text = e.getText();
            return mark(n, {op:"ts.operator_statement", value:mark(e, {kind:"ts.assignment_expression", operator:"=", target, right, text}), text});
          }
          return mark(n, { op: "set", target, value: right });
        }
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
  // The one exception is a signed literal in exactly the writer's own grouping:
  // default native output spells it (-2) in every position, so a loop that
  // starts at -2 must read back from that spelling (GitHub #112). Strict source
  // trivia prints it bare, and there an authored group still keeps the text.
  const writtenSignedLiteral = e => signedMode && signedClauseMode && ts.isPrefixUnaryExpression(e.expression) &&
    e.expression.operator === K.MinusToken && (ts.isNumericLiteral(e.expression.operand) || ts.isBigIntLiteral(e.expression.operand)) &&
    e.getText(file) === `(${e.expression.getText(file)})`;
  function clauseValue(e) {
    if (ts.isParenthesizedExpression(e) && !writtenSignedLiteral(e)) reject(e, "A parenthesized for clause keeps its text");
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
    const value=declare(n,{op:"ts.nested_function",name:identifier(n.name),params:n.parameters.map(inputParameter),returns:returnType(typeContext, n,n.type,true),body:n.body.statements.map(statement),text:n.getText()});
    nestedNativeNodes.add(n);
    return value;
  }
  function callable(n, kind, allowed, readParameter = parameter, constGeneric=false) {
    const modifiers = flags(n, allowed);
    const signature = ts.isMethodSignature(n) || (modifiers.abstract && !n.body);
    // D091: plain type parameters of functions.
    // LIRA-108 (D106): methods too (TypeScript only), with or without a body.
    // LIRA-109 (D107): constraints and defaults are kept as typeBounds.
    const generic = n.typeParameters && (kind === "function" || kind === "method") && (constGeneric||simpleTypeParameters(n));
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
      value.returns = result === n.type && (kind === "function" || kind === "method") ? returnType(typeContext, n, result) : type(typeContext, result);
    }
    if (generic) typeParameters(n, value);
    if ((overloadConditionMode||directElseIfMode||predicateInstanceofMode||overloadGuardMode)&&kind==="function"&&n.parent===file)overloadHeaderModels.set(n,value);
    value.body = signature ? null : n.body.statements.map(statement);
    // LIRA-296: admission also requires the entire surviving owner model.
    // Once all siblings are known, withdraw only these newly modeled
    // assignments if any owner part stayed opaque. They introduced no
    // declarations; remove their own recorded references and restore the
    // existing opaque statement exactly, without remodeling siblings.
    if(kind==="function"&&n.parent===file&&value.body?.some(s=>s.op==="ts.destructuring_assign")&&containsOpaque(value)){
      const discarded=new Set();
      function collect(x){
        if(!x||typeof x!=="object")return;
        discarded.add(x);Object.values(x).forEach(collect);
      }
      value.body=value.body.map(s=>{
        if(s.op!=="ts.destructuring_assign")return s;
        const st=origins.get(s);collect(s);opaqueNodes.add(st);opaqueOrder.push(st);
        return mark(st,opaque(st,"op"));
      });
      for(let i=references.length-1;i>=0;i--)if(discarded.has(references[i].value))references.splice(i,1);
    }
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
  // LIRA-314: admit only a complete return site after both declarations
  // have survived modeling. Keep the existing opaque boundary otherwise.
  function ordinaryNumericFunctions(body) {
    const ordinary = new Map();
    for (const model of body) {
      if (model.op !== "define" || model.kind !== "function" || model.params?.length !== 1) continue;
      const fn = origins.get(model);
      if (!fn || !ts.isFunctionDeclaration(fn) || fn.parent !== file || !fn.body ||
          !fn.name || !strictIdentifier(fn.name) || fn.typeParameters || fn.asteriskToken ||
          fn.modifiers?.some(m => m.kind !== K.ExportKeyword) ||
          diagnostics.some(d => d.start < fn.end && d.end >= fn.getStart(file))) continue;
      const p = fn.parameters[0];
      if (!p || p.type?.kind !== K.NumberKeyword || !strictIdentifier(p.name) || p.name.text === "this" ||
          p.modifiers || p.questionToken || p.dotDotDotToken || p.initializer ||
          scopeNames.get(p) !== model.params[0] || scopeNames.get(fn) !== model) continue;
      const symbol = checker.getSymbolAtLocation(fn.name), formal = checker.getSymbolAtLocation(p.name);
      if (symbol?.declarations?.length !== 1 || symbol.valueDeclaration !== fn ||
          formal?.declarations?.length !== 1 || formal.valueDeclaration !== p) continue;
      ordinary.set(symbol, { fn, model, formal, clean: !containsOpaque(model) });
    }
    return ordinary;
  }
  function projectVoidReturns(body) {
    if (!body.some(m => m.kind === "function" && m.body?.[0]?.value?.syntax === "VoidExpression")) return;
    const ordinary = ordinaryNumericFunctions(body);
    for (const { fn, model, formal } of ordinary.values()) {
      if (model.body.length !== 1 || model.body[0].op !== "return") continue;
      const ret = model.body[0], n = origins.get(ret.value);
      if (!n || !ts.isVoidExpression(n) || ret.value.kind !== "opaque" ||
          origins.get(ret) !== fn.body.statements[0] || skipParens(fn.body.statements[0].expression) !== n ||
          containsOpaque({ ...model, body: [] })) continue;
      const operand = n.expression;
      let arg = operand;
      if (ts.isCallExpression(operand)) {
        if (!strictIdentifier(operand.expression) || operand.typeArguments || operand.questionDotToken ||
            operand.arguments.length !== 1 || operand.arguments.hasTrailingComma) continue;
        const helper = ordinary.get(checker.getSymbolAtLocation(operand.expression));
        if (!helper || helper.fn === fn || !helper.clean ||
            checker.getResolvedSignature(operand)?.declaration !== helper.fn) continue;
        arg = operand.arguments[0];
      }
      if (!strictIdentifier(arg) || checker.getSymbolAtLocation(arg) !== formal) continue;
      const text = n.getText(file);
      if (text !== "void " + (arg === operand ? arg.text : operand.expression.text + "(" + arg.text + ")")) continue;

      // Use the ordinary expression recorder for real child spans and links.
      const prior = checkpoint(), child = expr(operand);
      if (origins.get(child) !== operand || containsOpaque(child) ||
          (arg === operand ? child.kind !== "ref" :
            child.kind !== "call" || origins.get(child.callee) !== operand.expression || origins.get(child.args[0]) !== arg)) {
        rollback(prior);
        continue;
      }
      opaqueNodes.delete(n);
      ret.value = mark(n, { kind: "ts.void", expr: child, text });
    }
  }

  // Exact native literal token in a surviving ordinary
  // function. Separate literal modes share only the actual owner proof.
  function projectLiteralReturns(body, select, shape) {
    for (const model of body) {
      if(model.op!=="define"||model.kind!=="function"||model.params?.length!==0||model.body?.length!==1||model.body[0].op!=="return"||model.returns!==null)continue;
      const fn=origins.get(model),ret=model.body[0],n=origins.get(ret.value);
      if(!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!fn.name||!strictIdentifier(fn.name)||fn.type||fn.typeParameters||fn.asteriskToken||
        fn.modifiers?.some(t=>t.kind!==K.ExportKeyword)||fn.parameters.length!==0||fn.body?.statements.length!==1||
        containsOpaque({...model,body:[]})||!n||!select(n)||ret.value.kind!=="opaque"||
        diagnostics.some(d=>d.start<fn.end&&d.end>=fn.getStart(file))||file.parseDiagnostics?.length)continue;
      const symbol=checker.getSymbolAtLocation(fn.name),st=fn.body.statements[0],outer=st.expression;
      if(symbol?.declarations?.length!==1||symbol.valueDeclaration!==fn||scopeNames.get(fn)!==model||!ts.isReturnStatement(st)||origins.get(ret)!==st)continue;
      const grouped=outer!==n;
      const text=n.getText(file);
      const value=shape(text);
      if(!value||(!grouped&&n.parent!==st))continue;
      if(grouped&&(!ts.isParenthesizedExpression(outer)||outer.expression!==n||n.parent!==outer||outer.parent!==st||
        outer.getText(file)!=="("+text+")"))continue;
      actualExpressionComments??=compilerComments(file);
      if(actualExpressionComments.some(c=>c.pos<fn.end&&fn.getStart(file)<c.end))continue;
      opaqueNodes.delete(n);
      ret.value=mark(n,{...value,text,...(grouped?{grouped:true}:{})});
    }
  }
  function regexShape(text) {
    const parts=regexToken(text);
    return parts?{kind:"ts.regex_literal",...parts}:null;
  }
  // Existing #117: only one exported unannotated top-level const, with
  // a direct compiler regexp token (or one exact authored group).
  function projectRegexInitializers(body) {
    for(const m of body){
      if(m.op!=="define"||m.kind!=="constant"||m.type!==undefined||m.modifiers?.export!==true||m.init?.kind!=="opaque"||containsOpaque({...m,init:null}))continue;
      const st=origins.get(m),n=origins.get(m.init);
      if(!st||!ts.isVariableStatement(st)||st.parent!==file||st.modifiers?.length!==1||st.modifiers[0].kind!==K.ExportKeyword||
        !(st.declarationList.flags&ts.NodeFlags.Const)||st.declarationList.declarations.length!==1||!n||!ts.isRegularExpressionLiteral(n)||
        diagnostics.some(d=>d.start<st.end&&d.end>=st.getStart(file))||file.parseDiagnostics?.length)continue;
      const d=st.declarationList.declarations[0],outer=d.initializer;
      if(d.type||d.exclamationToken||!strictIdentifier(d.name)||scopeNames.get(d)!==m||!outer||outer.parent!==d)continue;
      const symbol=checker.getSymbolAtLocation(d.name);
      if(symbol?.declarations?.length!==1||symbol.valueDeclaration!==d)continue;
      const text=n.getText(file),value=regexShape(text),grouped=outer!==n;
      if(!value||(!grouped&&n.parent!==d))continue;
      if(grouped&&(!ts.isParenthesizedExpression(outer)||outer.expression!==n||n.parent!==outer||outer.getText(file)!=="("+text+")"))continue;
      actualExpressionComments??=compilerComments(file);
      if(actualExpressionComments.some(c=>c.pos<st.end&&st.getStart(file)<c.end))continue;
      opaqueNodes.delete(n);
      m.init=mark(n,{...value,text,...(grouped?{grouped:true}:{})});
    }
  }
  // LIRA-316: exactly one explicitly grouped binary comma in a complete
  // ordinary return. The left call executes even though its result is discarded.
  function projectCommaReturns(body) {
    if (!body.some(m => m.kind === "function" && m.body?.[0]?.value?.syntax === "BinaryExpression.CommaToken")) return;
    const ordinary = ordinaryNumericFunctions(body);
    for (const { fn, model, formal } of ordinary.values()) {
      if (model.body.length !== 1 || model.body[0].op !== "return") continue;
      const ret = model.body[0], n = origins.get(ret.value), statement=fn.body.statements[0], grouped=statement?.expression;
      if (!n || !ts.isBinaryExpression(n) || n.operatorToken.kind !== K.CommaToken || ret.value.kind !== "opaque" ||
          origins.get(ret) !== statement || !grouped || !ts.isParenthesizedExpression(grouped) || grouped.expression !== n ||
          containsOpaque({ ...model, body: [] })) continue;
      const {left,right,operatorToken}=n;
      if (!ts.isCallExpression(left) || !strictIdentifier(left.expression) || left.typeArguments || left.questionDotToken ||
          left.arguments.length !== 1 || left.arguments.hasTrailingComma || !strictIdentifier(right) || checker.getSymbolAtLocation(right) !== formal) continue;
      const helper=ordinary.get(checker.getSymbolAtLocation(left.expression)),arg=left.arguments[0];
      if (!helper || helper.fn === fn || helper.fn.end > fn.getStart(file) || !helper.clean ||
          checker.getResolvedSignature(left)?.declaration !== helper.fn || !strictIdentifier(arg) || checker.getSymbolAtLocation(arg) !== formal) continue;
      if (left.getText(file) !== left.expression.text + "(" + arg.text + ")" || operatorToken.getText(file) !== "," ||
          !/^[ \t]*$/.test(source.slice(left.end,operatorToken.getStart(file))) ||
          !/^[ \t]*$/.test(source.slice(operatorToken.end,right.getStart(file))) ||
          !/^[ \t]*$/.test(source.slice(grouped.getStart(file)+1,n.getStart(file))) ||
          !/^[ \t]*$/.test(source.slice(n.end,grouped.end-1))) continue;
      const prior=checkpoint(),l=expr(left),r=expr(right);
      if (origins.get(l)!==left || origins.get(r)!==right || containsOpaque(l) || containsOpaque(r) ||
          l.kind!=="call" || origins.get(l.callee)!==left.expression || origins.get(l.args[0])!==arg || r.kind!=="ref") {
        rollback(prior);continue;
      }
      opaqueNodes.delete(n);
      ret.value=mark(n,{kind:"ts.comma",left:l,right:r,operator:",",text:n.getText(file)});
      expressionSyntaxLeaves.set(ret.value,{operator:operatorToken});
    }
  }

  // LIRA-312: upgrade just the surviving opaque slot. Do not declare a
  // parameter or rebuild links: the receiver is owned by the function.
  function typedReceiverSlot(owner) {
    if (owner.op !== "define" || owner.kind !== "function" || owner.params?.[0]?.kind !== "opaque") return;
    const fn = origins.get(owner);
    if (!fn || !ts.isFunctionDeclaration(fn) || fn.parent !== file || !fn.name || !fn.body ||
        fn.typeParameters || fn.asteriskToken || fn.modifiers?.some(m => m.kind !== K.ExportKeyword) ||
        fn.parameters.length !== 2 || fn.parameters.hasTrailingComma ||
        diagnostics.some(d => d.start < fn.end && d.end >= fn.getStart(file))) return;
    const [p, arg] = fn.parameters;
    const ref = p.type;
    if (!strictIdentifier(p.name) || ts.identifierToKeywordKind(p.name) !== K.ThisKeyword ||
        !ref || !ts.isTypeReferenceNode(ref) || !strictIdentifier(ref.typeName) || ref.typeArguments ||
        !strictIdentifier(arg.name) || arg.type?.kind !== K.NumberKeyword ||
        fn.parameters.some(x => x.modifiers || x.questionToken || x.dotDotDotToken || x.initializer) ||
        origins.get(owner.params[0]) !== p || origins.get(owner.params[1]) !== arg ||
        containsOpaque({ ...owner, params: owner.params.slice(1) })) return;
    const text = p.getText(file);
    if (text !== "this:" + ref.typeName.text && text !== "this: " + ref.typeName.text) return;
    if (source.slice(p.pos, p.getStart(file)).trim() || source.slice(p.end, arg.getStart(file)).trim() !== ",") return;

    const unique = node => {
      const symbol = checker.getSymbolAtLocation(node.name);
      return symbol?.declarations?.length === 1 && symbol.declarations[0] === node ? symbol : undefined;
    };
    const receiver = checker.getSymbolAtLocation(ref.typeName);
    const decl = receiver?.declarations?.[0];
    if (!decl || !ts.isInterfaceDeclaration(decl) || decl.parent !== file || unique(decl) !== receiver ||
        decl.typeParameters || decl.heritageClauses || decl.modifiers?.some(m => m.kind !== K.ExportKeyword) ||
        decl.members.length !== 1 || !ts.isPropertySignature(decl.members[0]) ||
        !strictIdentifier(decl.members[0].name) || decl.members[0].questionToken || decl.members[0].modifiers ||
        decl.members[0].type?.kind !== K.NumberKeyword || checker.getTypeAtLocation(ref).symbol !== receiver) return;
    const signature = checker.getSignatureFromDeclaration(fn);
    if (!unique(fn) || signature?.declaration !== fn || !signature.thisParameter ||
        signature.thisParameter !== unique(p) || signature.parameters.length !== 1 ||
        signature.parameters[0] !== unique(arg)) return;
    return { kind: "ts.this_parameter", type: ref.typeName.text, text };
  }

  // LIRA-255: work only on the already-surviving ordinary owner and
  // formerly shared recursive annotation. No runtime declarations or
  // references are added for the purely type-level formal syntax.
  function strictNestedCallbackBinderSites(ir){
    if(!nestedCallbackBinderMode)return false;
    const dx=n=>diagnostics.some(d=>d.start<n.end&&n.getStart(file)<d.end);
    const unique=(id,n)=>!!id&&strictIdentifier(id)&&!diagnosedName(id)&&checker.getSymbolAtLocation(id)?.declarations?.length===1&&checker.getSymbolAtLocation(id).declarations[0]===n;
    const visible=(id,n,flags)=>checker.resolveName(id.text,n,flags,false)===checker.getSymbolAtLocation(id);
    const real=(n,k,spell)=>n?.kind===k&&n.getText(file)===spell;
    function site(p,v,owner,cls){
      if(v?.type?.kind!=="function"||!p.type||p.type.parent!==p||p.parent!==owner||!unique(p.name,p)||p.name.text==="this"||p.modifiers?.length||p.initializer||p.questionToken||p.dotDotDotToken||origins.get(v)!==p||v.name!==p.name.text||dx(p))return false;
      const root=p.type;
      if(typeContext.hasInternalTypeTrivia(root)||typeContext.hasStructuralDiagnostic(root)||typeContext.hasExternalTypeUse(root)||typeContext.inExternalTypeApplication(root))return false;
      let nested=false;
      function leaf(n,seen=new Set()){
        if(!n||dx(n))return false;
        if(primitive.has(n.kind))return true;
        if(ts.isParenthesizedTypeNode(n))return leaf(n.type,seen);
        if(!ts.isTypeReferenceNode(n)||n.typeArguments||!strictIdentifier(n.typeName))return false;
        const symbol=checker.getSymbolAtLocation(n.typeName),b=symbol?.declarations?.[0];
        if(!b||b.getSourceFile()!==file||!unique(n.typeName,b)||!unique(b.name,b)||!visible(n.typeName,n,ts.SymbolFlags.Type)||dx(b)||seen.has(b)||symbol.flags&ts.SymbolFlags.Alias)return false;
        const next=new Set([...seen,b]);
        if(ts.isTypeParameterDeclaration(b))return !!cls&&b.parent===cls&&cls.typeParameters?.includes(b)&&!b.modifiers?.length&&(!b.constraint||leaf(b.constraint,next))&&(!b.default||leaf(b.default,next));
        if(!ts.isTypeAliasDeclaration(b)||b.parent!==file||b.typeParameters)return false;
        const prior=ir.body.find(x=>origins.get(x)===b);
        return prior?.op==="ts.type_alias"&&prior.name===b.name.text&&!containsOpaque(prior)&&leaf(b.type,next);
      }
      function prove(n,depth){
        if(!n)return false;
        if(ts.isParenthesizedTypeNode(n)){
          const c=n.getChildren(file);return c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===n.type&&n.type.parent===n&&real(c[2],K.CloseParenToken,")")&&c[2].end===n.end&&prove(n.type,depth);
        }
        if(!ts.isFunctionTypeNode(n))return depth>0&&leaf(n);
        if(n.typeParameters||!n.type||n.type.parent!==n||n.parameters.hasTrailingComma||typeContext.hasFunctionFormDiagnostic(n)||dx(n))return false;
        const c=n.getChildren(file),parts=c[1]?.getChildren(file);
        if(c.length!==5||!real(c[0],K.OpenParenToken,"(")||c[0].end!==n.parameters.pos||c[1].kind!==K.SyntaxList||c[1].pos!==n.parameters.pos||c[1].end!==n.parameters.end||parts.length!==Math.max(0,n.parameters.length*2-1)||!parts.every((x,i)=>i%2?real(x,K.CommaToken,","):x===n.parameters[i/2]&&x.parent===n)||!real(c[2],K.CloseParenToken,")")||!real(c[3],K.EqualsGreaterThanToken,"=>")||c[4]!==n.type)return false;
        if(depth>0)nested=true;
        return prove(n.type,depth+1)&&n.parameters.every(a=>{
          if(a.parent!==n||!unique(a.name,a)||a.name.text==="this"||a.modifiers?.length||a.dotDotDotToken||a.questionToken||a.initializer||!a.type||a.type.parent!==a)return false;
          const c=a.getChildren(file);return c.length===3&&c[0]===a.name&&real(c[1],K.ColonToken,":")&&c[2]===a.type&&prove(a.type,depth+1);
        });
      }
      if(!prove(root,0)||!nested)return false;
      const value=type(typeContext,root,true);
      if(containsOpaque(value)||!typeContext.sameTypeSyntax(root,emitTsType(value)))return false;
      const leaves=[];
      function pair(n,m){
        if(ts.isParenthesizedTypeNode(n)){
          if(m?.kind!=="ts.paren"||origins.get(m)!==n||!pair(n.type,m.type))return false;
          leaves.push([m,{type:n.type}]);return true;
        }
        if(!ts.isFunctionTypeNode(n))return typeof m==="string";
        if(m?.kind!=="ts.function"||origins.get(m)!==n||m.params.length!==n.parameters.length||!pair(n.type,m.returns))return false;
        leaves.push([m,{returns:n.type}]);
        return n.parameters.every((a,i)=>{const formal=m.params[i];if(origins.get(formal)!==a||formal.name!==a.name.text||!pair(a.type,formal.type))return false;leaves.push([formal,{name:a.name,type:a.type}]);return true;});
      }
      if(!pair(root,value))return false;
      for(const [m,spans] of leaves)typeSyntaxLeaves.set(m,spans);
      typeSyntaxLeaves.set(v,{name:p.name,type:p.type});
      v.type=value;strictNestedCallbackBinders.set(value,{p,owner,cls});return true;
    }
    function owner(model,n,cls){
      const fn=!cls;
      if(model?.op!=="define"||model.kind!==(fn?"function":"method")||origins.get(model)!==n||!n.name||!unique(n.name,n)||!n.body||n.body.parent!==n||n.asteriskToken||n.questionToken||n.typeParameters||n.modifiers?.some(t=>t.kind===K.AsyncKeyword||t.kind===K.Decorator)||structurallyDiagnosedHeader(n)||duplicateDiagnostics.some(d=>inDeclarationHeader(d,n))||containsOpaque(model)||n.parameters.length!==model.params?.length||!n.parameters.every((p,i)=>origins.get(model.params[i])===p)||n.body.statements.length!==model.body?.length||!model.body.every((v,i)=>origins.get(v)===n.body.statements[i]))return;
      if(fn&&(n.parent!==file||!visible(n.name,n,ts.SymbolFlags.Value)||file.statements.some(x=>x!==n&&ts.isFunctionDeclaration(x)&&x.name?.text===n.name.text)))return;
      if(!fn&&(n.parent!==cls||!cls.members.includes(n)||cls.members.some(x=>x!==n&&ts.isMethodDeclaration(x)&&x.name?.getText(file)===n.name.getText(file))))return;
      for(const [i,p] of n.parameters.entries())site(p,model.params[i],n,cls);
    }
    function classHeader(n){
      // A recovered mixed-export class/interface can expose a singleton
      // value symbol even though the actual class type declaration is not
      // unique. Prove both visible namespaces and the actual header only.
      const open=n.getChildren(file).find(t=>t.kind===K.OpenBraceToken);
      return !!open&&real(open,K.OpenBraceToken,"{")&&unique(n.name,n)&&visible(n.name,n,ts.SymbolFlags.Value)&&visible(n.name,n,ts.SymbolFlags.Type)&&
        !file.statements.some(x=>x!==n&&(ts.isClassDeclaration(x)||ts.isInterfaceDeclaration(x)||ts.isTypeAliasDeclaration(x)||ts.isModuleDeclaration(x))&&x.name&&ts.isIdentifier(x.name)&&x.name.text===n.name.text)&&
        !diagnostics.some(d=>d.start<open.end&&n.getStart(file)<d.end);
    }
    for(const model of ir.body){
      const n=origins.get(model);if(!n)continue;
      if(ts.isFunctionDeclaration(n))owner(model,n,null);
      else if(ts.isClassDeclaration(n)&&model?.op==="define"&&model.kind==="class"&&model.nativeComputedText===undefined&&n.parent===file&&classHeader(n)&&!n.members.some(m=>m.name&&ts.isComputedPropertyName(m.name))){
        for(const member of model.members??[]){const node=origins.get(member);if(node&&ts.isMethodDeclaration(node))owner(member,node,n);}
      }
    }
  }

  // LIRA-224: only the formerly shared nested callable type on an actual
  // parameter property of a unique top-level constructor implementation.
  // The independent checked mode does not extend LIRA-192 ordinary binders.
  function strictConstructorBinderType(p,legacy) {
    if(!constructorBinderMode||legacy?.kind!=="function"||!p.type||p.type.parent!==p||p.initializer||p.questionToken||p.dotDotDotToken||!strictIdentifier(p.name)||p.name.text==="this")return null;
    const ctor=p.parent,cls=ctor.parent,unique=(n,decl)=>{const s=checker.getSymbolAtLocation(n);return s?.declarations?.length===1&&s.declarations[0]===decl;};
    if(!ts.isConstructorDeclaration(ctor)||!ctor.body||ctor.body.parent!==ctor||!ctor.parameters.includes(p)||!ts.isClassDeclaration(cls)||cls.parent!==file||!cls.name||!strictIdentifier(cls.name)||!unique(cls.name,cls)||!unique(p.name,p)||cls.modifiers?.some(t=>t.kind!==K.ExportKeyword)||cls.members.some(m=>m.name&&ts.isComputedPropertyName(m.name))||cls.members.filter(ts.isConstructorDeclaration).length!==1||!cls.members.includes(ctor)||duplicateDiagnostics.some(d=>d.start<cls.end&&cls.getStart(file)<d.end))return null;
    const root=p.type;
    if(typeContext.hasInternalTypeTrivia(root)||typeContext.hasStructuralDiagnostic(root)||typeContext.hasExternalTypeUse(root)||typeContext.inExternalTypeApplication(root))return null;
    function simple(n){
      if(primitive.has(n.kind))return true;
      if(!ts.isTypeReferenceNode(n)||n.typeArguments||!strictIdentifier(n.typeName))return false;
      const s=checker.getSymbolAtLocation(n.typeName),ds=s?.declarations??[];
      // Compiler recovery can expose a single declaration even for a
      // duplicate type name. Check this actual declaration, not spelling
      // elsewhere: a genuinely unique class-local T may shadow that name.
      return ds.length===1&&ds[0].getSourceFile()===file&&!(s.flags&ts.SymbolFlags.Alias)&&!duplicateDiagnostics.some(d=>d.start<ds[0].end&&ds[0].getStart(file)<d.end)&&(ts.isTypeParameterDeclaration(ds[0])||ts.isTypeAliasDeclaration(ds[0])||ts.isInterfaceDeclaration(ds[0])||ts.isClassDeclaration(ds[0]));
    }
    function peel(n){while(ts.isParenthesizedTypeNode(n)){if(n.type.parent!==n)return null;n=n.type;}return n;}
    let nested=false;
    function prove(n,depth,allowFunction){
      const leaf=peel(n);if(!leaf)return false;
      if(!ts.isFunctionTypeNode(leaf))return simple(leaf);
      if(!allowFunction||depth>2||leaf.typeParameters||!leaf.type||leaf.type.parent!==leaf||typeContext.hasFunctionFormDiagnostic(leaf))return false;
      if(depth===2)nested=true;
      return prove(leaf.type,depth,false)&&leaf.parameters.every(a=>a.parent===leaf&&strictIdentifier(a.name)&&a.name.text!=="this"&&unique(a.name,a)&&!a.dotDotDotToken&&!a.questionToken&&!a.initializer&&!a.modifiers?.length&&a.type&&a.type.parent===a&&prove(a.type,depth+1,depth===1));
    }
    const outer=peel(root);if(!outer||!ts.isFunctionTypeNode(outer)||!prove(root,1,true)||!nested)return null;
    const value=type(typeContext,root,true);
    if(containsOpaque(value)||!typeContext.sameTypeSyntax(root,emitTsType(value)))return null;
    // Pair each native object/formal with its real compiler origin. Primitive
    // leaves and names get exact path spans without adding runtime binders.
    function pair(n,v){
      if(ts.isParenthesizedTypeNode(n)){
        if(v?.kind!=="ts.paren"||origins.get(v)!==n||!pair(n.type,v.type))return false;
        typeSyntaxLeaves.set(v,{type:n.type});return true;
      }
      if(!ts.isFunctionTypeNode(n))return typeof v==="string";
      if(v?.kind!=="ts.function"||origins.get(v)!==n||v.params.length!==n.parameters.length||!pair(n.type,v.returns))return false;
      typeSyntaxLeaves.set(v,{returns:n.type});
      return n.parameters.every((a,i)=>{const m=v.params[i];if(origins.get(m)!==a||m.name!==a.name.text||!pair(a.type,m.type))return false;typeSyntaxLeaves.set(m,{name:a.name,type:a.type});return true;});
    }
    if(!pair(root,value))return null;
    strictConstructorBinders.set(value,{p,ctor,cls});return value;
  }
  function modelParameterProperty(n) {
    if (n.modifiers.some(m => m.kind === K.Decorator)) reject(n, "A decorated parameter keeps its constructor's text");
    const modifiers = n.modifiers.map(m => m.getText());
    if (!PROPERTY_ORDERS.has(modifiers.join(" "))) reject(n, "Unsupported parameter-property modifiers");
    if (!ts.isIdentifier(n.name) || n.name.getText() === "this" || n.dotDotDotToken || (n.questionToken && n.initializer))
      reject(n, "Expected a plain parameter property");
    const legacy=type(typeContext,n.type),exact=strictConstructorBinderType(n,legacy);
    const value = declare(n, { kind: "ts.parameter_property", name: identifier(n.name), type: exact??legacy, modifiers });
    if(exact)typeSyntaxLeaves.set(value,{name:n.name,type:n.type});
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
    if(hasNativeConstructorProjection(value))reject(n,"A parameter-property constructor with grouped or nested declarations keeps its exact text");
    // LIRA-132 does not widen the independently reviewed constructor-default
    // boundary. Native operators are useful structured expressions elsewhere,
    // but no constructor initialization/diagnostic evidence was added here.
    if (value.params.some(p => hasNativeConstructorOperatorDefault(p.default))) reject(n, "A parameter-property constructor with a new native operator default keeps its exact text");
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
      if(n.type)result.type=type(typeContext, n.type,true);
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
    if(!setter)result.returns=type(typeContext, n.type,true);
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
      return declare(n, { op: "define", kind: "property", name: identifier(n.name), modifiers: flags(n, []), type: type(typeContext, n.type) });
    }
    if (ts.isPropertyDeclaration(n) && !n.questionToken && !n.exclamationToken) {
      // Lira declares an untyped field without a value as `name: unknown` (D042).
      // An implicit-any field keeps an explicit null annotation, like parameters (D039).
      const untyped = n.type?.kind === K.UnknownKeyword;
      if (untyped && n.initializer) reject(n.type, "unknown has no Lira type. Give the property a type.");
      const value = declare(n, { op: "define", kind: "property", name: identifier(n.name),
        modifiers: flags(n, [...visibility, "static", "readonly"]) });
      if (n.type && !untyped) value.type = type(typeContext, n.type);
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
    const value = { op: "ts.signature", name: identifier(n.name), modifiers, params: n.parameters.map(exactParameter), returns: returnType(typeContext, n, n.type, true) };
    if (n.typeParameters) typeParameters(n, value);
    signatureNodes.add(n);
    const result=mark(n,value);if(overloadConditionMode||overloadGuardMode)overloadHeaderModels.set(n,result);return result;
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
  // LIRA-279: prove only an ordinary earlier, same-file generic class and
  // the child's own simple type parameter. No project or public member link.
  const priorClassRoots=new Map(),priorInterfaceRoots=new Map();
  const heritagePlain=id=>!!id&&strictIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text);
  const heritageOwned=(id,owner,flags)=>{const symbol=checker.getSymbolAtLocation(id);return !!(symbol?.flags&flags)&&symbol.declarations?.length===1&&symbol.declarations[0]===owner;};
  const ordinaryGenericDeclaration=(c,flags)=>c.parent===file&&heritagePlain(c.name)&&
    !(c.modifiers??[]).some(m=>m.kind!==K.ExportKeyword)&&c.typeParameters?.length===1&&
    !c.typeParameters.hasTrailingComma&&heritagePlain(c.typeParameters[0].name)&&
    !c.typeParameters[0].constraint&&!c.typeParameters[0].default&&!c.typeParameters[0].modifiers?.length&&
    heritageOwned(c.name,c,flags)&&heritageOwned(c.typeParameters[0].name,c.typeParameters[0],ts.SymbolFlags.TypeParameter);
  const ordinaryGenericClass=c=>ts.isClassDeclaration(c)&&ordinaryGenericDeclaration(c,ts.SymbolFlags.Class)&&
    c.members.every(m=>ts.isMethodDeclaration(m)&&heritagePlain(m.name)&&!!m.body);
  function nativeGenericClassExtends(n,h){
    if(!nativeClassExtendsMode||diagnostics.length||n.heritageClauses?.length!==1||
       n.heritageClauses[0].token!==K.ExtendsKeyword||n.heritageClauses[0].types.length!==1||
       !h.typeArguments||h.typeArguments.length!==1||h.typeArguments.hasTrailingComma)return null;
    const plain=heritagePlain,owned=heritageOwned,ordinary=ordinaryGenericClass;
    if(!ordinary(n)||!plain(h.expression))return null;
    const base=checker.getSymbolAtLocation(h.expression)?.valueDeclaration,arg=h.typeArguments[0],tp=n.typeParameters[0];
    if(!base||!ordinary(base)||base.end>n.getStart(file)||base.heritageClauses?.length||
       !owned(h.expression,base,ts.SymbolFlags.Class)||!ts.isTypeReferenceNode(arg)||arg.typeArguments||!plain(arg.typeName)||
       arg.typeName.text!==tp.name.text||!owned(arg.typeName,tp,ts.SymbolFlags.TypeParameter)||
       new Set([n.name.text,base.name.text,tp.name.text]).size!==3||base.typeParameters[0].name.text===base.name.text||
       base.typeParameters[0].name.text===n.name.text)return null;
    const previous=priorClassRoots.get(base);
    if(previous?.op!=="define"||previous.kind!=="class"||containsOpaque(previous))return null;
    // The old whole derived declaration retained its comments verbatim.
    // Keep interior comments opaque in this first profile, using compiler
    // comment ranges (not a substring search that mistakes string contents).
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end))return null;
    return mark(h,{kind:"ts.generic",name:base.name.text,args:[tp.name.text]});
  }
  // LIRA-280: independently prove only the earlier ordinary type-only
  // interface and the class's own simple argument. An interface is not a
  // runtime declaration and this metadata records no member/symbol link.
  function nativeGenericClassImplements(n,h){
    if(!nativeClassImplementsMode||diagnostics.length||n.heritageClauses?.length!==1||
       n.heritageClauses[0].token!==K.ImplementsKeyword||n.heritageClauses[0].types.length!==1||
       !h.typeArguments||h.typeArguments.length!==1||h.typeArguments.hasTrailingComma||
       !ordinaryGenericClass(n)||!heritagePlain(h.expression))return null;
    const symbol=checker.getSymbolAtLocation(h.expression),target=symbol?.declarations?.[0],arg=h.typeArguments[0],tp=n.typeParameters[0];
    if(!target||!ts.isInterfaceDeclaration(target)||!heritageOwned(h.expression,target,ts.SymbolFlags.Interface)||
       !ordinaryGenericDeclaration(target,ts.SymbolFlags.Interface)||target.end>n.getStart(file)||target.heritageClauses?.length||
       !target.members.every(m=>ts.isMethodSignature(m)&&heritagePlain(m.name))||
       !ts.isTypeReferenceNode(arg)||arg.typeArguments||!heritagePlain(arg.typeName)||arg.typeName.text!==tp.name.text||
       !heritageOwned(arg.typeName,tp,ts.SymbolFlags.TypeParameter)||
       new Set([n.name.text,target.name.text,tp.name.text]).size!==3||target.typeParameters[0].name.text===target.name.text||
       target.typeParameters[0].name.text===n.name.text)return null;
    const previous=priorInterfaceRoots.get(target);
    if(previous?.op!=="ts.interface"||containsOpaque(previous))return null;
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end))return null;
    return mark(h,{kind:"ts.generic",name:target.name.text,args:[tp.name.text]});
  }
  // LIRA-289: a named default function is a real local callable, but not
  // a named export. Prove the actual module symbol and finite return shape.
  function nativeDefaultFunction(n){
    const token=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=id=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&
        checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===symbol?decl:undefined;
    };
    const numberType=checker.getNumberType(),numberKeyword=t=>token(t,K.NumberKeyword,"number");
    const [param]=n.parameters,stmt=n.body?.statements[0],value=stmt&&ts.isReturnStatement(stmt)?stmt.expression:undefined;
    const modifiers=n.modifiers,head=n.getChildren(file);
    actualExpressionComments??=compilerComments(file);
    if(n.parent!==file||!plain(n.name)||n.asteriskToken||n.typeParameters?.length||!n.body||
      modifiers?.length!==2||!token(modifiers[0],K.ExportKeyword,"export")||!token(modifiers[1],K.DefaultKeyword,"default")||
      head[0]?.kind!==K.SyntaxList||head[0].getChildren(file).length!==2||!token(head[1],K.FunctionKeyword,"function")||
      head[2]!==n.name||!token(head[3],K.OpenParenToken,"(")||head[4]?.kind!==K.SyntaxList||!token(head[5],K.CloseParenToken,")")||
      (n.type?head.length!==9||!token(head[6],K.ColonToken,":")||head[7]!==n.type||!numberKeyword(n.type)||head[8]!==n.body:
        head.length!==7||head[6]!==n.body)||
      n.parameters.length!==1||n.parameters.hasTrailingComma||!param||param.parent!==n||!plain(param.name)||
      param.modifiers?.length||param.dotDotDotToken||param.initializer||param.questionToken||!numberKeyword(param.type)||
      selected(param.name)!==param||checker.getTypeAtLocation(param)!==numberType||
      n.body.statements.length!==1||!value||value.parent!==stmt||
      actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end)||
      diagnostics.some(d=>d.start<n.end&&n.getStart(file)<d.end))reject(n);
    const module=checker.getSymbolAtLocation(file),symbol=checker.getSymbolAtLocation(n.name);
    const defaults=module&&checker.getExportsOfModule(module).filter(s=>s.name==="default");
    if(defaults?.length!==1||defaults[0]!==symbol||symbol.flags!==ts.SymbolFlags.Function||selected(n.name)!==n||
       checker.resolveName(n.name.text,n.body,ts.SymbolFlags.Value,false)!==symbol)reject(n);
    const signature=checker.getSignatureFromDeclaration(n);
    if(!signature||checker.getReturnTypeOfSignature(signature)!==numberType)reject(n);
    const own=id=>selected(id)===param&&checker.getTypeAtLocation(id)===numberType;
    const literal=e=>ts.isNumericLiteral(e)&&e.getText(file)===e.text&&Number.isFinite(Number(e.text));
    if(ts.isCallExpression(value)){
      const helper=selected(value.expression),prior=helper&&scopeNames.get(helper),sig=checker.getResolvedSignature(value);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||helper.asteriskToken||
        helper.typeParameters?.length||helper.modifiers?.some(t=>t.kind!==K.ExportKeyword)||
        prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||!prior.body||
        value.questionDotToken||ts.isOptionalChain(value)||value.typeArguments||value.arguments.hasTrailingComma||
        value.arguments.length!==1||!own(value.arguments[0])||!sig||sig.declaration!==helper||sig.parameters.length!==1||
        !helper.parameters[0]?.type||checker.getTypeAtLocation(helper.parameters[0])!==numberType||
        checker.getReturnTypeOfSignature(sig)!==numberType||checker.getTypeAtLocation(value)!==numberType||
        diagnostics.some(d=>d.start<helper.end&&helper.getStart(file)<d.end))reject(n);
    }else if(ts.isBinaryExpression(value)){
      if(!token(value.operatorToken,K.PlusToken,"+")||!own(value.left)||!literal(value.right)||
        checker.getTypeAtLocation(value)!==numberType)reject(n);
    }else if(!own(value)&&!literal(value))reject(n);
    const before=checkpoint();
    try{
      const model=callable(n,"function",["export","default"]);
      if(containsOpaque(model))reject(n);
      delete model.modifiers.default;
      model.nativeDefaultFunctionText=n.getText(file);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-290: admit only compiler-proved default class ownership and the finite ordinary member model.
  function nativeDefaultClass(n){
    const token=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const numberType=checker.getNumberType(),numberKeyword=t=>token(t,K.NumberKeyword,"number");
    const selected=id=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===symbol?decl:undefined;
    };
    actualExpressionComments??=compilerComments(file);
    const modifiers=n.modifiers,head=n.getChildren(file),[f,c,m]=n.members;
    if(n.parent!==file||!plain(n.name)||n.typeParameters?.length||n.heritageClauses?.length||modifiers?.length!==2||
      !token(modifiers[0],K.ExportKeyword,"export")||!token(modifiers[1],K.DefaultKeyword,"default")||
      head.length!==6||head[0]?.kind!==K.SyntaxList||head[0].getChildren(file).length!==2||!token(head[1],K.ClassKeyword,"class")||
      head[2]!==n.name||!token(head[3],K.OpenBraceToken,"{")||head[4]?.kind!==K.SyntaxList||!token(head[5],K.CloseBraceToken,"}")||
      n.members.length!==3||!ts.isPropertyDeclaration(f)||!ts.isConstructorDeclaration(c)||!ts.isMethodDeclaration(m)||
      f.modifiers?.length||!plain(f.name)||!numberKeyword(f.type)||f.initializer||f.questionToken||f.exclamationToken||
      c.modifiers?.length||c.parameters.length!==1||c.parameters.hasTrailingComma||!c.body||c.body.statements.length!==1||
      m.modifiers?.length||!plain(m.name)||m.name.text===f.name.text||m.asteriskToken||m.questionToken||m.typeParameters?.length||
      m.parameters.length||!numberKeyword(m.type)||!m.body||m.body.statements.length!==1||
      actualExpressionComments.some(x=>x.pos<n.end&&n.getStart(file)<x.end)||diagnostics.some(d=>d.start<n.end&&n.getStart(file)<d.end))reject(n);
    const module=checker.getSymbolAtLocation(file),symbol=checker.getSymbolAtLocation(n.name),defaults=module&&checker.getExportsOfModule(module).filter(s=>s.name==="default");
    if(defaults?.length!==1||defaults[0]!==symbol||symbol.flags!==ts.SymbolFlags.Class||selected(n.name)!==n||
      checker.resolveName(n.name.text,n,ts.SymbolFlags.Value,false)!==symbol)reject(n);
    const p=c.parameters[0],st=c.body.statements[0],w=ts.isExpressionStatement(st)?st.expression:undefined,r=m.body.statements[0];
    if(!plain(p.name)||p.modifiers?.length||p.dotDotDotToken||p.initializer||p.questionToken||!numberKeyword(p.type)||selected(p.name)!==p||
      checker.getTypeAtLocation(p)!==numberType||!w||!ts.isBinaryExpression(w)||!token(w.operatorToken,K.EqualsToken,"=")||
      !ts.isReturnStatement(r)||!r.expression)reject(n);
    const field=checker.getSymbolAtLocation(f.name);
    if(!field||field.valueDeclaration!==f||field.declarations?.length!==1||field.declarations[0]!==f||checker.getTypeAtLocation(f)!==numberType)reject(n);
    const member=e=>ts.isPropertyAccessExpression(e)&&!e.questionDotToken&&!ts.isOptionalChain(e)&&token(e.expression,K.ThisKeyword,"this")&&plain(e.name)&&
      e.name.text===f.name.text&&checker.getSymbolAtLocation(e.name)===field&&checker.getTypeAtLocation(e)===numberType;
    if(!member(w.left)||!member(r.expression))reject(n);
    const method=checker.getSymbolAtLocation(m.name),sig=checker.getSignatureFromDeclaration(m);
    if(!method||method.valueDeclaration!==m||method.declarations?.length!==1||method.declarations[0]!==m||!sig||checker.getReturnTypeOfSignature(sig)!==numberType)reject(n);
    const own=id=>selected(id)===p&&checker.getTypeAtLocation(id)===numberType,v=w.right;
    if(ts.isCallExpression(v)){
      const helper=selected(v.expression),prior=helper&&scopeNames.get(helper),sig=checker.getResolvedSignature(v);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||helper.asteriskToken||
        helper.typeParameters?.length||helper.modifiers?.some(t=>t.kind!==K.ExportKeyword)||prior?.op!=="define"||prior.kind!=="function"||
        containsOpaque(prior)||!prior.body||v.questionDotToken||ts.isOptionalChain(v)||v.typeArguments||v.arguments.hasTrailingComma||
        v.arguments.length!==1||!own(v.arguments[0])||!sig||sig.declaration!==helper||sig.parameters.length!==1||
        !helper.parameters[0]?.type||checker.getTypeAtLocation(helper.parameters[0])!==numberType||
        checker.getReturnTypeOfSignature(sig)!==numberType||checker.getTypeAtLocation(v)!==numberType||
        diagnostics.some(d=>d.start<helper.end&&helper.getStart(file)<d.end))reject(n);
    }else if(!own(v))reject(n);
    const before=checkpoint();
    try{
      const model=modelDeclaration(n,true);
      if(containsOpaque(model))reject(n);
      delete model.modifiers.default;
      model.nativeDefaultClassText=n.getText(file);
      if(!isNativeDefaultClassShape(model))reject(n);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-291: only an actual compiler-owned const generic and the finite ordinary callable model.
  function nativeConstGeneric(n){
    const token=(t,k,text)=>t?.kind===k&&t.getText(file)===text;
    const plain=id=>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=(id,lane)=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.declarations?.[0];
      return decl&&symbol.declarations.length===1&&checker.resolveName(id.text,id,lane,false)===symbol?decl:undefined;
    };
    actualExpressionComments??=compilerComments(file);
    const [t]=n.typeParameters??[],[p]=n.parameters,st=n.body?.statements[0],v=st&&ts.isReturnStatement(st)?st.expression:undefined;
    if(n.parent!==file||!plain(n.name)||n.asteriskToken||!n.body||n.modifiers?.length!==1||!token(n.modifiers[0],K.ExportKeyword,"export")||
      n.typeParameters?.length!==1||n.typeParameters.hasTrailingComma||!t||!plain(t.name)||t.modifiers?.length!==1||!token(t.modifiers[0],K.ConstKeyword,"const")||t.default||
      n.parameters.length!==1||n.parameters.hasTrailingComma||!p||!plain(p.name)||p.name.text===n.name.text||t.name.text===n.name.text||t.name.text===p.name.text||p.modifiers?.length||p.dotDotDotToken||p.questionToken||p.initializer||
      n.body.statements.length!==1||!v||diagnostics.length||file.parseDiagnostics?.length||
      actualExpressionComments.some(c=>c.pos<n.end&&n.getStart(file)<c.end))reject(n);
    const typeParam=checker.getSymbolAtLocation(t.name),owner=checker.getSymbolAtLocation(n.name),formal=checker.getSymbolAtLocation(p.name);
    if(typeParam?.flags!==ts.SymbolFlags.TypeParameter||selected(t.name,ts.SymbolFlags.Type)!==t||
      owner?.flags!==ts.SymbolFlags.Function||selected(n.name,ts.SymbolFlags.Value)!==n||owner.valueDeclaration!==n||
      selected(p.name,ts.SymbolFlags.Value)!==p||formal.valueDeclaration!==p)reject(n);
    const typ=checker.getTypeAtLocation(t),ownType=x=>!!x&&ts.isTypeReferenceNode(x)&&!x.typeArguments&&plain(x.typeName)&&checker.getSymbolAtLocation(x.typeName)===typeParam&&checker.getTypeAtLocation(x)===typ;
    const sig=checker.getSignatureFromDeclaration(n);
    if(!ownType(p.type)||!ownType(n.type)||!sig||sig.typeParameters?.length!==1||sig.typeParameters[0]!==typ||
      checker.getTypeAtLocation(p)!==typ||checker.getReturnTypeOfSignature(sig)!==typ)reject(n);
    if(t.constraint){
      const c=t.constraint;
      if(!ts.isTypeOperatorNode(c)||c.operator!==K.ReadonlyKeyword||!ts.isArrayTypeNode(c.type)||!token(c.type.elementType,K.StringKeyword,"string")||
        !c.getChildren(file).some(x=>token(x,K.ReadonlyKeyword,"readonly")))reject(n);
    }
    const own=x=>selected(x,ts.SymbolFlags.Value)===p&&checker.getTypeAtLocation(x)===typ;
    if(ts.isCallExpression(v)){
      const helper=selected(v.expression,ts.SymbolFlags.Value),prior=helper&&scopeNames.get(helper),sig=checker.getResolvedSignature(v);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||helper.asteriskToken||
        helper.typeParameters?.length!==1||!simpleTypeParameters(helper)||helper.modifiers?.some(t=>t.kind!==K.ExportKeyword)||
        prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||!prior.body||
        v.questionDotToken||ts.isOptionalChain(v)||v.typeArguments||v.arguments.hasTrailingComma||v.arguments.length!==1||!own(v.arguments[0])||
        !sig||sig.declaration!==helper||sig.parameters.length!==1||checker.getReturnTypeOfSignature(sig)!==typ||checker.getTypeAtLocation(v)!==typ)reject(n);
    }else if(!own(v))reject(n);
    const before=checkpoint();
    try{
      const model=callable(n,"function",["export"],parameter,true);
      if(containsOpaque(model))reject(n);
      model.nativeConstGenericText=n.getText(file);
      if(!isNativeConstGenericShape(model))reject(n);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  function modelDeclaration(n,defaultClass=false) {
    if(nativeConstGenericMode&&ts.isFunctionDeclaration(n)&&n.typeParameters?.some(t=>t.modifiers?.some(m=>m.kind===K.ConstKeyword)))return nativeConstGeneric(n);
    if(!defaultClass&&nativeDefaultClassMode&&ts.isClassDeclaration(n)&&n.modifiers?.some(t=>t.kind===K.DefaultKeyword))return nativeDefaultClass(n);
    if(ts.isModuleDeclaration(n))return nativeNamespace(n);
    if(ts.isExpressionStatement(n)&&ts.isCallExpression(n.expression)) {
      const immediate=nativeIife(n.expression);
      if(immediate)return mark(n,{op:"ts.native_expression_statement",value:immediate,text:n.getText()});
    }
    if(nativeDefaultFunctionMode&&ts.isFunctionDeclaration(n)&&n.modifiers?.some(t=>t.kind===K.DefaultKeyword))return nativeDefaultFunction(n);
    if (ts.isFunctionDeclaration(n) && !n.body) return signature(n);
    if (ts.isFunctionDeclaration(n)&&n.asteriskToken) {
      if(nativeAsyncGeneratorMode&&n.modifiers?.some(t=>t.kind===K.AsyncKeyword))return nativeAsyncGenerator(n);
      return nativeGenerator(n);
    }
    if (ts.isFunctionDeclaration(n)) return callable(n, "function", ["export", "async"]);
    if (ts.isVariableStatement(n)) return variable(n);
    // LIRA-84: type User = { ... } names a record type.
    if (ts.isTypeAliasDeclaration(n)) {
      // Preserve the established portable record aliases. Other structural
      // member forms use a native alias, with explicit opaque children.
      if (!n.typeParameters && ts.isTypeLiteralNode(n.type) && plainRecord(n.type) && !directRecursiveAlias(n)) {
        try {
          const value=declare(n,{op:"define",kind:"type",name:identifier(n.name),modifiers:flags(n,["export"]),type:modeledType(typeContext, n.type)});
          return mark(n,value);
        } catch(error) { if(!(error instanceof Unsupported)) throw error; }
      }
      if (typeContext.hasGenericFormDiagnostic(n)) reject(n,"Invalid generic alias type stays exact text");
      const modifiers=flags(n,["export","declare"]);
      const order=(n.modifiers??[]).map(t=>t.getText());
      if (order.includes("declare") && order.indexOf("declare") < order.indexOf("export")) reject(n,"Unsupported type alias modifier order");
      const value={op:"ts.type_alias",name:identifier(n.name),modifiers,...nativeTypeParameters(typeContext, n),type:type(typeContext, n.type,true)};
      // A type alias is not a runtime declaration. Project type-only exports
      // have a separate declaration lane; value reads must not bind here.
      nativeTypeDeclarationNodes.add(n);
      return mark(n,value);
    }
    if (ts.isInterfaceDeclaration(n) && needsNativeInterface(n)) {
      if (typeContext.hasStructuralDiagnostic(n)) reject(n,"Compiler-diagnosed interface stays exact text");
      const modifiers=flags(n,["export","declare"]);
      const order=(n.modifiers??[]).map(t=>t.getText());
      if(order.includes("declare") && order.indexOf("declare")<order.indexOf("export")) reject(n,"Unsupported interface modifier order");
      const heritage=nativeInterfaceHeritage(typeContext, n);
      const value={op:"ts.interface",name:identifier(n.name),modifiers,...nativeTypeParameters(typeContext, n,true),...(heritage.length?{heritage}:{}),members:n.members.map(n=>nativeTypeMember(typeContext,n))};
      nativeTypeDeclarationNodes.add(n);
      return mark(n,value);
    }
    if (ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n)) {
      const isClass = ts.isClassDeclaration(n);
      // LIRA-115 (D113): a class may declare plain, constrained and defaulted
      // type parameters (TypeScript only); modifiers (in, out, const) and
      // class heritage with type arguments stays opaque outside the checked
      // local generic-extends/implements pilots. Native interfaces
      // were handled above; the legacy portable interface subset is retained.
      if (!n.name || (n.typeParameters && (!isClass || !simpleTypeParameters(n)))) reject(n);
      let base = null, nativeExtends, nativeImplements;
      const implemented = [];
      for (const clause of n.heritageClauses ?? []) {
        for (const h of clause.types) {
          if (h.typeArguments) {
            if(isClass&&clause.token===K.ImplementsKeyword){
              const native=nativeGenericClassImplements(n,h);
              if(!native)reject(h,"Expected a named base type");
              nativeImplements=[native];
            }else{
              nativeExtends=isClass&&nativeGenericClassExtends(n,h);
              if(!nativeExtends)reject(h,"Expected a named base type");
            }
          }
          if (!ts.isIdentifier(h.expression)) reject(h, "Expected a named base type");
          const name = identifier(h.expression);
          if (clause.token === K.ExtendsKeyword && isClass && clause.types.length === 1) base = name;
          else if (clause.token === K.ImplementsKeyword && isClass) implemented.push(name);
          else reject(h, "Interfaces cannot extend in Lira yet");
        }
      }
      // Members are read first, as before, so declarations keep their order.
      const members = n.members.map(member);
      if((nativeExtends||nativeImplements)&&members.some(m=>m.op!=="define"||m.kind!=="method"||containsOpaque(m)))reject(n,"Unmodeled generic derived member");
      const value = declare(n, { op: "define", kind: isClass ? "class" : "interface",
        name: identifier(n.name), modifiers: flags(n, isClass ? (defaultClass?["export","default"]:["export", "abstract"]) : ["export"]),
        extends: base, implements: implemented, members });
      if (n.typeParameters) typeParameters(n, value);
      if(nativeExtends)value.nativeExtends=nativeExtends;
      if(nativeImplements)value.nativeImplements=nativeImplements;
      if (isClass && members.some(m=>m.op==="ts.computed_member")) value.nativeComputedText=n.getText();
      return value;
    }
    if (ts.isImportDeclaration(n)) {
      const clause = n.importClause;
      // LIRA-315: syntax only. The supplied project, never this isolated
      // reader, determines whether the sibling module actually exists.
      if (sideEffectImports && !clause && !n.attributes && !n.assertClause &&
          n.parent === file && !n.jsDoc?.length && ts.isStringLiteral(n.moduleSpecifier) &&
          /^import[ \t]+(["'])\.\/[A-Za-z0-9_-]+\.mjs\1;?$/.test(n.getText(file))) {
        return mark(n, { op: "ts.side_effect_import", source: n.moduleSpecifier.text, text: n.getText(file) });
      }
      // `import defer` changes when the module loads; a plain import would
      // make it eager (LIRA-58). LIRA-102: `import type` (whole clause,
      // erased with the module load) and `type` on single items (the module
      // still loads) keep their exact form as typeOnly flags.
      if (!clause || (clause.phaseModifier && clause.phaseModifier !== K.TypeKeyword) || n.attributes || !ts.isStringLiteral(n.moduleSpecifier))
        reject(n, "Only named or namespace imports are supported");
      const source = n.moduleSpecifier.text;
      const bindings = clause.namedBindings;
      const whole = clause.isTypeOnly ? { typeOnly: true } : {};
      // LIRA-106 / LIRA-274: a default binding has one item named
      // "default"; its local identifier owns the original span. Only a
      // canonical ordinary runtime clause joins the prior type-only form.
      // The isolated checker proves the local alias, not a module target.
      if (clause.name) {
        if (bindings) {
          if (!mixedRuntimeDefaultImportMode||!provedMixedRuntimeDefaultImport(ts,n,checker,diagnostics))
            reject(n, "Default imports with other bindings are unsupported");
        } else if (!clause.isTypeOnly) {
          if (!runtimeDefaultImportMode||!provedRuntimeDefaultImport(ts,n,checker,diagnostics))
            reject(n,"Only canonical ordinary runtime default imports are supported");
        }
        const item = { name: "default", alias: identifier(clause.name) };
        scopeNames.set(clause, item);
        declaredNodes.push(clause);
        mark(clause.name, item);
        const items=[item];
        if(bindings){
          const e=bindings.elements[0];
          items.push(declare(e,{name:identifier(e.name),alias:null,typeOnly:true}));
        }
        return mark(n, { op: "import", source, ...moduleSpelling(n.moduleSpecifier), style: "default", ...whole, items });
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
    let value;
    if (!directives.keep.has(n)) value=declaration(n);
    else {opaqueNodes.add(n);value=mark(n, opaque(n, "op"));}
    if(nativeClassExtendsMode&&ts.isClassDeclaration(n))priorClassRoots.set(n,value);
    if(nativeClassImplementsMode&&ts.isInterfaceDeclaration(n))priorInterfaceRoots.set(n,value);
    if(directElseIfMode)directElseIfPriorRoots.set(n,value);
    if(predicateInstanceofMode)predicatePriorRoots.set(n,value);
    if(overloadGuardMode)guardPriorRoots.set(n,value);
    return value;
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
    if (typedReceivers) {
      // A discarded comment in a sibling can otherwise turn a historically
      // opaque parameter into an eligible one on reprint. Upgrade atomically.
      const owners = ir.body.filter(o => o.kind === "function" &&
        origins.get(o)?.parameters?.[0]?.name?.text === "this");
      const slots = owners.map(typedReceiverSlot);
      if (slots.every(Boolean)) owners.forEach((owner, i) => {
        const p = origins.get(owner.params[0]);
        owner.params[0] = mark(p, slots[i]);
        opaqueNodes.delete(p);
      });
    }
    if (nativeVoid) projectVoidReturns(ir.body);
    if (nativeComma) projectCommaReturns(ir.body);
    if (nativeBigint) projectLiteralReturns(ir.body,ts.isBigIntLiteral,text=>bigintToken(text)?{kind:"ts.bigint_literal"}:null);
    if (nativeRegex) {projectLiteralReturns(ir.body,ts.isRegularExpressionLiteral,regexShape);projectRegexInitializers(ir.body);}
    strictNestedCallbackBinderSites(ir);
    const primitiveBinarySites=strictPrimitiveExpressionSites(ir);
    let usedStrictBooleanGuards=false;
    if(booleanGuardMode)for(const model of ir.body)for(const site of strictBooleanGuardSites(model)){
      if(site.bare)site.value.bareBooleanGuardThen=true;
      if(site.compound){
        site.value.condition.bareBooleanGuardCondition=true;site.value.condition.text=site.root.getText(file);
        for(const [m,token,spelling]of site.leaves){m.operator=spelling;expressionSyntaxLeaves.set(m,{operator:token});}
      }
      usedStrictBooleanGuards=true;
    }
    let usedStrictCompoundBooleanReturns=false;
    if(compoundBooleanReturnMode)for(const model of ir.body){
      const site=strictCompoundBooleanReturnSite(ir,model);
      if(!site)continue;
      const {value,group,open,close,leaves}=site;
      Object.assign(value,{compoundBooleanReturn:true,text:group.getText(file),groupOpen:"(",groupClose:")"});
      expressionSyntaxLeaves.set(value,{groupOpen:open,groupClose:close});
      for(const [m,token,spelling]of leaves){m.operator=spelling;expressionSyntaxLeaves.set(m,{operator:token});}
      usedStrictCompoundBooleanReturns=true;
    }
    let usedStrictReturnedListGroups=false;
    if(returnedListGroupingMode)for(const model of ir.body){const sites=returnedListGroupingSite(model);if(!sites)continue;
      for(const site of sites)for(const {node,value,leaves} of site.staged){mark(node,value);expressionSyntaxLeaves.set(value,leaves);}
      for(const site of sites)site.container[site.key]=site.value;
      usedStrictReturnedListGroups=true;
    }
    let usedStrictBareBitwiseSelfAssignments=false;
    if(bareBitwiseSelfAssignmentMode)for(const model of ir.body){const site=strictBareBitwiseSelfAssignmentSite(model);if(site){site.value.bareBitwiseSelfAssignmentRhs=true;expressionSyntaxLeaves.set(site.value,{operator:site.node.operatorToken});usedStrictBareBitwiseSelfAssignments=true;}}
    let usedStrictWhileConditions=false,usedStrictInclusiveWhiles=false,usedStrictBareBitwiseInitializers=false;
    if(whileConditionMode||inclusiveWhileMode)for(const model of ir.body)for(const {condition,root,inclusive,midpoint}of strictWhileConditionSites(model)){
      // Preserve object identity, origins and both existing lexical ref
      // children. Only an independently proved bare compiler root changes.
      delete condition.op;
      Object.assign(condition,{kind:"ts.grouped_binary",operator:inclusive?"<=":"<",text:root.getText(file),bareWhileCondition:true});
      expressionSyntaxLeaves.set(condition,{operator:root.operatorToken});
      if(inclusive)usedStrictInclusiveWhiles=true;else usedStrictWhileConditions=true;
      if(midpoint){midpoint.value.bareBitwiseInitializer=true;expressionSyntaxLeaves.set(midpoint.value,{operator:midpoint.node.operatorToken});usedStrictBareBitwiseInitializers=true;}
    }
    let usedStrictDirectElseChildren=false,usedStrictDirectElseChains=false,usedStrictDirectElseComparators=false,usedStrictGenericForOfComparators=false,usedStrictArrayLengthElses=false,usedStrictCleanComparatorChains=false;
    const directElseChildAt=(n,w)=>{
      if(directElseChildMode&&directElseChildStructure(n,w)){w.directElseChild=true;usedStrictDirectElseChildren=true;}
    };
    let usedStrictGenericRestBlockArrows=false,usedStrictGenericRestBlockUnaryOperands=false,usedStrictGenericRestBlockCompoundConditions=false;
    if(genericRestBlockArrowMode)for(const model of ir.body){
      const site=strictGenericRestBlockArrowSite(ir,model);
      if(!site)continue;
      site.lambda.bareGenericRestBlockArrowInitializer=true;usedStrictGenericRestBlockArrows=true;
      if(site.bareUnary){site.bareUnary.bareGenericRestBlockUnaryOperand=true;usedStrictGenericRestBlockUnaryOperands=true;}
      if(site.bareAnd){site.bareAnd.bareGenericRestBlockAndCondition=true;usedStrictGenericRestBlockCompoundConditions=true;}
      if(site.bareIn){site.bareIn.bareGenericRestBlockInOperand=true;usedStrictGenericRestBlockCompoundConditions=true;}
      directElseChildAt(site.outer,site.om);
    }
    if(directElseChildMode)for(const model of ir.body)for(const {n,w,chain,comparator,cleanComparatorChain} of ordinaryDirectElseChildren(model,ir.body)){
      if(cleanComparatorChain){
        for(const site of cleanComparatorChain.stages)for(const {node,value,leaves} of site.staged){mark(node,value);strictExpressions.add(value);expressionSyntaxLeaves.set(value,leaves);}
        for(const site of cleanComparatorChain.stages)site.container.condition=site.value;
        for(const edge of cleanComparatorChain.edges)edge.w.directElseChild=true;
        usedStrictDirectElseChildren=usedStrictDirectElseChains=usedStrictCleanComparatorChains=true;
      }else if(chain){
        for(const edge of chain)edge.w.directElseChild=true;
        usedStrictDirectElseChildren=usedStrictDirectElseChains=true;
      }else if(comparator){
        // All actual compiler/owner/ref and existing writer checks survived.
        // Preserve the model object and children/origins; commit the two
        // related projections together, never a partial new mode.
        const {inner,node}=comparator;
        delete inner.op;Object.assign(inner,{kind:"ts.grouped_binary",operator:comparator.arrayLength?"<":">",text:node.getText(file)});
        if(comparator.arrayLength){const {plus,plusNode}=comparator;delete plus.op;Object.assign(plus,{kind:"ts.grouped_binary",operator:"+",text:plusNode.getText(file)});strictExpressions.add(plus);expressionSyntaxLeaves.set(plus,{operator:plusNode.operatorToken});}
        strictExpressions.add(inner);expressionSyntaxLeaves.set(inner,{operator:node.operatorToken});
        w.directElseChild=true;usedStrictDirectElseChildren=true;if(comparator.arrayLength)usedStrictArrayLengthElses=true;else if(comparator.generic)usedStrictGenericForOfComparators=true;else usedStrictDirectElseComparators=true;
      }else directElseChildAt(n,w);
    }
    let usedStrictTypedDefaultBlockArrows=false,usedStrictConstructorAssertionArguments=false,usedStrictBlockInstanceofInitializers=false,usedStrictBlockCompoundConditions=false;
    if(typedDefaultBlockArrowMode)for(const model of ir.body){
      const site=strictTypedDefaultBlockArrowSite(ir,model);if(!site)continue;
      const {lambda,bareArgs,bareInstanceof,bareConditionNodes}=site;
      lambda.bareTypedDefaultBlockArrowInitializer=true;
      for(const arg of bareArgs){arg.bareConstructorAssertionArgument=true;usedStrictConstructorAssertionArguments=true;}
      if(bareInstanceof){bareInstanceof.bareTypedDefaultBlockInstanceofInitializer=true;usedStrictBlockInstanceofInitializers=true;}
      for(const node of bareConditionNodes){node.bareTypedDefaultBlockConditionGroup=true;usedStrictBlockCompoundConditions=true;}
      usedStrictTypedDefaultBlockArrows=true;
    }
    let usedStrictRestValidatorArrows=false;
    if(restValidatorArrowMode)for(const model of ir.body){
      const site=strictRestValidatorArrowSite(ir,model);if(!site)continue;
      const {lambda,arrow,flags,leaves}=site;
      for(const [i,k]of ["bareRestValidatorInitializer","bareRestValidatorCondition","bareRestValidatorUnaryOperand","bareRestValidatorComparison"].entries())if(flags[i])lambda[k]=true;
      lambda.text=arrow.getText(file);lambda.arrowToken="=>";expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
      for(const [w,t,spell]of leaves){w.operator=spell;expressionSyntaxLeaves.set(w,{operator:t});}
      usedStrictRestValidatorArrows=true;
    }
    let usedStrictGenericConditionalReturns=false;
    if(genericConditionalReturnMode)for(const model of ir.body){
      const site=strictGenericConditionalReturnSite(ir,model);if(!site)continue;
      const {v,root,n,flags,leaves}=site;
      for(const [i,k]of ["bareGenericConditionalReturn","bareGenericConditionalComparison","bareGenericConditionalFirstNullish","bareGenericConditionalSecondNullish"].entries())if(flags[i])v[k]=true;
      v.text=root.getText(file);v.value.questionToken="?";v.value.colonToken=":";expressionSyntaxLeaves.set(v.value,{questionToken:n.questionToken,colonToken:n.colonToken});
      for(const [w,t,spell]of leaves){w.operator=spell;expressionSyntaxLeaves.set(w,{operator:t});}
      usedStrictGenericConditionalReturns=true;
    }
    let usedStrictOrdinaryExpressionArrows=primitiveBinarySites.bareArrows;
    if(ordinaryExpressionArrowMode)for(const model of ir.body){
      const lambda=strictOrdinaryExpressionArrowSite(ir,model);
      if(lambda){lambda.bareOrdinaryExpressionArrowInitializer=true;usedStrictOrdinaryExpressionArrows=true;}
    }
    let usedStrictObjectRecordArrows=false;
    if(objectRecordArrowMode)for(const model of ir.body){
      const site=strictObjectRecordArrowSite(ir,model);if(!site)continue;
      const {lambda,arrow,fields,params,ret}=site;
      lambda.bareObjectRecordArrowInitializer=true;lambda.text=arrow.getText(file);lambda.arrowToken="=>";
      expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
      for(const [i,p]of params.entries())expressionSyntaxLeaves.set(lambda.params[i],{name:p.name,type:p.type});
      expressionSyntaxLeaves.set(lambda.returns,{name:ret.typeName,"args/0":ret.typeArguments[0]});
      for(const [m,f]of fields){origins.set(m,f);expressionSyntaxLeaves.set(m,{name:f.name});}
      usedStrictObjectRecordArrows=true;
    }
    let usedStrictObjectPredicateArrows=false;
    if(objectPredicateArrowMode)for(const model of ir.body){
      const site=strictObjectPredicateArrowSite(model);if(!site)continue;
      const {lambda,arrow,facets,leaves}=site;
      for(const [i,key] of ["bareObjectPredicateArrowInitializer","bareObjectPredicateArrowBody","bareObjectPredicateArrowLeft","bareObjectPredicateArrowRight"].entries())if(facets[i])lambda[key]=true;
      lambda.text=arrow.getText(file);lambda.arrowToken="=>";
      expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
      for(const [m,token,spelling]of leaves){m.operator=spelling;expressionSyntaxLeaves.set(m,{operator:token});}
      usedStrictObjectPredicateArrows=true;
    }
    let usedStrictComparatorArrows=false;
    if(comparatorArrowMode)for(const model of ir.body){
      const site=strictComparatorArrowSite(ir,model);
      if(!site)continue;
      const {lambda,arrow,unary,operator,bareArgument,bareOperand}=site;
      if(bareArgument)lambda.bareComparatorArrowArgument=true;
      if(bareOperand){lambda.bareComparatorUnaryOperand=true;unary.operator="-";expressionSyntaxLeaves.set(unary,{operator});}
      lambda.text=arrow.getText(file);lambda.arrowToken="=>";
      expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
      usedStrictComparatorArrows=true;
    }
    let usedStrictEachArrows=false;
    // The complete actual owner and its forward helper already survive in
    // ir.body. No tentative admission can mutate earlier lexical recovery.
    if(eachArrowMode)for(const model of ir.body){
      const sites=strictEachArrowSite(ir,model);
      if(!sites)continue;
      for(const {lambda,arrow,bareArgument,bareFormal}of sites){
        if(!bareArgument&&!bareFormal)continue;
        if(bareArgument)lambda.bareEachArrowArgument=true;
        if(bareFormal)lambda.bareEachArrowParameter=true;
        lambda.text=arrow.getText(file);lambda.arrowToken="=>";
        expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
        usedStrictEachArrows=true;
      }
    }
    if (externals) {
      const names = externalNames(file, diagnostics);
      if (names.length) ir.module.externals = names;
    }
    const paths = new WeakMap();
    const spans = {};
    let usedStrictBinders=false,usedStrictConstructorBinders=false,usedStrictNestedCallbackBinders=false,usedStrictExpressions=false,usedStrictDefaults=false,usedStrictBareReturns=false,usedStrictReturnedConditionals=false,usedStrictUnbracedThens=false,usedStrictOverloadConditions=false,usedStrictOverloadReturns=false,usedStrictOverloadAssignments=false,usedStrictOverloadArrowArguments=false,usedStrictOverloadBareCalls=false,usedStrictDirectElseIf=false,usedStrictDirectElseIfArms=false,usedStrictPredicateInstanceof=false,usedStrictOverloadGuard=false;
    function index(value, path) {
      if (!value || typeof value !== "object") return;
      paths.set(value, path);
      if (origins.has(value)) spans[path] = range(origins.get(value));
      if(strictBinders.has(value))usedStrictBinders=true;
      if(strictNestedCallbackBinders.has(value)){
        const {p,owner,cls}=strictNestedCallbackBinders.get(value),site=/^\/body\/(\d+)(?:\/members\/(\d+))?\/params\/(\d+)\/type$/u.exec(path);
        const root=site&&ir.body[Number(site[1])],member=cls?root?.members?.[Number(site?.[2])]:root,param=member?.params?.[Number(site?.[3])];
        if(!site||!!site[2]!==!!cls||root?.op!=="define"||cls&&(root.kind!=="class"||origins.get(root)!==cls)||member?.op!=="define"||member.kind!==(cls?"method":"function")||origins.get(member)!==owner||origins.get(param)!==p||param.type!==value)throw new TriviaRefusal({pos:p.getStart(file),end:p.end},"Strict nested callback binder requires its complete modeled ordinary parameter owner");
        usedStrictNestedCallbackBinders=true;
      }
      if(strictConstructorBinders.has(value)){
        // Only a surviving exact modeled constructor parameter can advertise
        // the new mode, never a speculative type under a different owner.
        const {p,ctor,cls}=strictConstructorBinders.get(value),site=/^\/body\/(\d+)\/members\/(\d+)\/params\/(\d+)\/type$/u.exec(path),model=site&&ir.body[Number(site[1])],member=model?.members?.[Number(site?.[2])],param=member?.params?.[Number(site?.[3])];
        if(!site||model?.op!=="define"||model.kind!=="class"||model.nativeComputedText!==undefined||origins.get(model)!==cls||member?.op!=="define"||member.kind!=="constructor"||origins.get(member)!==ctor||param?.kind!=="ts.parameter_property"||origins.get(param)!==p||param.type!==value)throw new TriviaRefusal({pos:p.getStart(file),end:p.end},"Strict nested constructor binder requires its complete modeled parameter-property owner");
        usedStrictConstructorBinders=true;
      }
      if(strictOverloadConditions.has(value)){
        const site=strictOverloadConditions.get(value),{root,statement,owner,declarations}=site,found=/^\/body\/(\d+)\/body\/(\d+)\/condition(?:\/|$)/u.exec(path);
        const i=found&&Number(found[1]),j=found&&Number(found[2]),model=found&&ir.body[i],ifModel=model?.body?.[j],expected=found&&"/body/"+i+"/body/"+j+"/condition",first=i-declarations.length+1;
        const fail=()=>{throw new TriviaRefusal({pos:root.getStart(file),end:root.end},"Strict overload condition requires its complete modeled signature group and actual direct if owner");};
        if(!found||first<0||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||!Array.isArray(model.body)||model.body.length!==owner.body.statements.length||!model.body.every((child,k)=>origins.get(child)===owner.body.statements[k])||ifModel?.op!=="if"||origins.get(ifModel)!==statement||origins.get(ifModel.condition)!==root||strictOverloadConditions.get(ifModel.condition)!==site||!(path===expected||path.startsWith(expected+"/")))fail();
        for(const [k,d]of declarations.entries()){
          const item=ir.body[first+k],implementation=d===owner;
          if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(implementation?"define":"ts.signature")||implementation&&item!==model||!Array.isArray(item.params)||item.params.length!==d.parameters.length||!item.params.every((param,l)=>origins.get(param)===d.parameters[l]&&param.name===d.parameters[l].name.text)||containsOpaque({params:item.params,returns:item.returns,typeBounds:item.typeBounds}))fail();
        }
        usedStrictOverloadConditions=true;
      }
      if(strictDirectElseIfConditions.has(value)){
        const site=strictDirectElseIfConditions.get(value),{root,inner,outer,owner,block,j,declaration,init,formals,receiver,helper,a,b,c}=site;
        const found=/^\/body\/(\d+)\/body\/(\d+)\/else\/0\/condition$/u.exec(path),model=found&&ir.body[Number(found[1])],om=model?.body?.[j],im=om?.else?.[0],local=model?.body?.[j-1];
        const fail=()=>{throw new TriviaRefusal({pos:root.getStart(file),end:root.end},"Strict direct else-if requires its exact surviving modeled owner and operands");};
        function ref(n,v){return v?.kind==="ref"&&v.name===n.text&&origins.get(v)===n;}
        function member(n,v){return v?.kind==="member"&&v.parts?.length===2&&v.parts[0]===n.expression.text&&v.parts[1]===n.name.text&&origins.get(v)===n;}
        function cond(n,v){return v?.kind==="ts.grouped_binary"&&v.operator==="==="&&v.text===n.getText(file)&&origins.get(v)===n&&ref(n.left,v.left)&&member(n.right,v.right);}
        function call(n,v){return v?.op==="call"&&origins.get(v)===n&&member(n.expression.expression,v.callee)&&v.args?.length===n.expression.arguments.length&&v.args.every((a,k)=>ref(n.expression.arguments[k],a));}
        function binder(d){return ir.body.some(m=>origins.get(m)===d&&(ts.isEnumDeclaration(d)?m.op==="opaque"&&m.syntax==="EnumDeclaration"&&m.text===d.getText(file):m.op==="define"&&m.kind==="function")||m.op==="import"&&m.items?.some(x=>origins.get(x)===d));}
        const set=im?.else?.[0],e=c.expression;
        if(!found||Number(found[2])!==j||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||model.body.length!==block.statements.length||!model.body.every((child,k)=>origins.get(child)===block.statements[k])||model.params?.length!==formals.length||!model.params.every((p,k)=>origins.get(p)===formals[k]&&p.name===formals[k].name.text)||containsOpaque({params:model.params,returns:model.returns})||local?.kind!=="constant"||origins.get(local)!==declaration||local.init?.kind!=="call"||origins.get(local.init)!==init||!ref(init.expression,local.init.callee)||local.init.args?.length!==1||!ref(init.arguments[0],local.init.args[0])||!binder(receiver)||!binder(helper)||om?.op!=="if"||origins.get(om)!==outer||om.directElseIf!==true||om.unbracedThen!==undefined||!cond(outer.expression,om.condition)||om.then?.length!==1||!call(a,om.then[0])||om.else?.length!==1||im?.op!=="if"||origins.get(im)!==inner||im.condition!==value||!cond(root,value)||im.then?.length!==1||!call(b,im.then[0])||im.else?.length!==1||set?.op!=="set"||origins.get(set)!==c||set.target?.kind!=="index"||origins.get(set.target)!==e.left||!ref(e.left.expression,set.target.target)||!ref(e.left.argumentExpression,set.target.index)||!ref(e.right,set.value))fail();
        // The existing owner/operands proof above is mandatory before
        // either independent bare-arm flag may survive or declare its mode.
        const flags=directElseIfArmFlags(site),prior=site.armFlags??{};
        for(const k of ["bareElseIfThen","bareElseIfFinalElse"]){
          if(prior[k]!==flags[k]||om[k]!==flags[k]||Object.hasOwn(om,k)!==Object.hasOwn(flags,k))fail();
        }
        if(flags.bareElseIfThen||flags.bareElseIfFinalElse)usedStrictDirectElseIfArms=true;
        usedStrictDirectElseIf=true;
      }
      if(strictOverloadGuards.has(value)){
        const g=strictOverloadGuards.get(value),found=/^\/body\/(\d+)\/body\/0$/u.exec(path),model=found&&ir.body[Number(found[1])],first=found&&Number(found[1])-1;
        if(!found||first<0||model!==g.header||origins.get(model)!==g.owner||model.body.length!==2||!model.body.every((m,i)=>origins.get(m)===g.owner.body.statements[i])||model.body[0]!==value||origins.get(value)!==g.n||model.params.length!==1||origins.get(model.params[0])!==g.formal||origins.get(ir.body[first])!==g.declarations[0]||ir.body[first]?.op!=="ts.signature"||!ir.body.includes(g.helperModel)||origins.get(g.helperModel)!==g.helper||!ir.body.includes(g.prior)||origins.get(g.prior)!==g.im||!g.prior.items.some(x=>origins.get(x)===g.binding)||origins.get(value.condition)!==g.root||origins.get(value.condition.expr)!==g.operand||value.condition.bareOverloadGuardCondition!==(g.grouped?undefined:true)||value.bareOverloadGuardThen!==(g.bare?true:undefined)||origins.get(value.then[0])!==g.statement)throw new TriviaRefusal({pos:g.n.getStart(file),end:g.n.end},"Strict overload guard requires its complete modeled owner and actual bindings");
        usedStrictOverloadGuard=true;
      }
      if(predicateInstanceofSites.has(value)){
        const {n,ret,block,owner,p,pred,header,binding,prior,importRoot}=predicateInstanceofSites.get(value),found=/^\/body\/(\d+)\/body\/0\/value$/u.exec(path),model=found&&ir.body[Number(found[1])],statement=model?.body?.[0];
        const fail=()=>{throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict predicate instanceof requires its exact surviving modeled return and binder");};
        if(!found||model!==header||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||model.params?.length!==1||origins.get(model.params[0])!==p||model.params[0].name!==p.name.text||model.returns?.kind!=="ts.predicate"||origins.get(model.returns)!==pred||model.returns.parameter!==p.name.text||model.returns.type!==pred.type.typeName.text||model.body?.length!==1||statement?.op!=="return"||origins.get(statement)!==ret||statement.value!==value||origins.get(value)!==n||value.kind!=="ts.instanceof"||value.operator!=="instanceof"||value.text!==n.getText(file)||value.barePredicateInstanceof!==true||value.left.kind!=="ref"||origins.get(value.left)!==n.left||value.left.name!==p.name.text||value.right.kind!=="ref"||origins.get(value.right)!==n.right||value.right.name!==n.right.text||!ir.body.includes(prior)||origins.get(prior)!==(importRoot??binding)||importRoot&&!prior.items?.some(x=>origins.get(x)===binding))fail();
        usedStrictPredicateInstanceof=true;
      }
      if(strictExpressions.has(value))usedStrictExpressions=true;
      if(strictDefaults.has(value))usedStrictDefaults=true;
      if(strictBareReturns.has(value))usedStrictBareReturns=true;
      if(strictReturnedConditionals.has(value))usedStrictReturnedConditionals=true;
      if(strictOverloadArrowArguments.has(value)){
        const site=strictOverloadArrowArguments.get(value),{n,owner,declarations,earlier,guard,formal,bare,block,next,statement,stmt,root,invoke,receiver,receiverModel,arrow,lambda,param,pat,mp,body,bodyModel}=site,found=/^\/body\/(\d+)\/body\/(\d+)\/then\/0\/value\/args\/0$/u.exec(path);
        const i=found&&Number(found[1]),j=found&&Number(found[2]),model=found&&ir.body[i],ifModel=model?.body?.[j],first=i-declarations.length+1;
        const fail=()=>{throw new TriviaRefusal({pos:arrow.getStart(file),end:arrow.end},"Strict bare arrow argument requires its complete modeled overload group, direct library invoke, contextual arrow and actual bindings");};
        if(!found||first<0||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||model.body.length!==owner.body.statements.length||!model.body.every((child,k)=>origins.get(child)===owner.body.statements[k])||!earlier.some(d=>{const c=model.body[owner.body.statements.indexOf(d)]?.condition;return strictOverloadConditions.get(c)?.statement===d;})||ifModel!==site.value||origins.get(ifModel)!==n||ifModel.else!==null||origins.get(ifModel.condition)!==n.expression||origins.get(model.params[owner.parameters.indexOf(guard)])!==guard||origins.get(model.params[owner.parameters.indexOf(formal)])!==formal||(bare?(n.thenStatement!==statement||statement.parent!==n||ifModel.unbracedThen!==true||next&&origins.get(model.body[j+1])!==next):(n.thenStatement!==block||block.statements.length!==1||ifModel.unbracedThen!==undefined))||ifModel.then.length!==1||ifModel.then[0]!==stmt||origins.get(stmt)!==statement||stmt.value!==invoke||origins.get(invoke)!==root||invoke.receiver!==receiverModel||origins.get(receiverModel)!==receiver||origins.get(receiverModel.args[0])!==receiver.arguments[0]||invoke.args.length!==1||invoke.args[0]!==lambda||value!==lambda||origins.get(value)!==arrow||value.bareArrowArgument!==true||value.text!==arrow.getText(file)||value.params[0]!==mp||origins.get(mp)!==param||origins.get(mp.pattern)!==pat||!mp.pattern.elements.every((e,k)=>origins.get(e)===pat.elements[k]&&origins.get(e.target)===pat.elements[k].name)||value.expression!==bodyModel||origins.get(bodyModel)!==body||origins.get(bodyModel.callee)!==body.expression||!bodyModel.args.every((a,k)=>origins.get(a)===body.arguments[k]))fail();
        for(const [k,d]of declarations.entries()){
          const item=ir.body[first+k];if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(d===owner?"define":"ts.signature")||d===owner&&item!==model)fail();
        }
        usedStrictOverloadArrowArguments=true;if(bare){usedStrictOverloadBareCalls=true;usedStrictUnbracedThens=true;}
      }
      if(strictOverloadAssignments.has(value)){
        const {n,condition,owner,declarations,block,statement,set,root,chain,terminal,terminalModel,formal,paramIndex,binding,leafParam}=strictOverloadAssignments.get(value),found=/^\/body\/(\d+)\/body\/(\d+)\/then\/0\/value$/u.exec(path);
        const i=found&&Number(found[1]),j=found&&Number(found[2]),model=found&&ir.body[i],ifModel=model?.body?.[j],first=i-declarations.length+1,param=model?.params?.[paramIndex];
        const fail=()=>{throw new TriviaRefusal({pos:root.getStart(file),end:root.end},"Strict bare assignment RHS requires its complete modeled overload condition, sole member-set chain and actual binder");};
        if(!found||first<0||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||!Array.isArray(model.body)||model.body.length!==owner.body.statements.length||!model.body.every((child,k)=>origins.get(child)===owner.body.statements[k])||ifModel?.op!=="if"||origins.get(ifModel)!==n||ifModel.else!==null||strictOverloadConditions.get(ifModel.condition)!==condition||origins.get(ifModel.condition)!==condition.root||n.thenStatement!==block||block.statements.length!==1||ifModel.then.length!==1||ifModel.then[0]!==set||origins.get(set)!==statement||set.op!=="set"||set.value!==value||value.bareAssignmentRhs!==true||origins.get(set.target)!==root.left||origins.get(param)!==formal||param.name!==formal.name.text)fail();
        for(const [k,d]of declarations.entries()){
          const item=ir.body[first+k];if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(d===owner?"define":"ts.signature")||d===owner&&item!==model)fail();
        }
        let cursor=value;
        for(const entry of chain){
          if(cursor!==entry.model||origins.get(cursor)!==entry.node||cursor.operator!=="="||cursor.text!==entry.node.getText(file)||cursor.target!==entry.target||origins.get(cursor.target)!==entry.node.left)fail();
          cursor=cursor.right;
        }
        const leaf=leafParam>=0?model.params[leafParam]:ir.body.find(item=>origins.get(item)===binding);
        if(cursor!==terminalModel||origins.get(cursor)!==terminal||origins.get(cursor.expr)!==terminal.expression||origins.get(cursor.annotation)!==terminal.type||origins.get(cursor.annotation.type)!==terminal.type||origins.get(leaf)!==binding||leaf.name!==cursor.expr.name||leafParam<0&&(leaf.op!=="define"||leaf.kind!=="function"))fail();
        usedStrictOverloadAssignments=true;
      }
      if(strictOverloadReturns.has(value)){
        const {n,then,operand,formal,paramIndex,condition,owner,declarations,i}=strictOverloadReturns.get(value),found=/^\/body\/(\d+)\/body\/(\d+)$/u.exec(path);
        const root=found&&Number(found[1]),j=found&&Number(found[2]),model=found&&ir.body[root],first=root-declarations.length+1,param=model?.params?.[paramIndex];
        const fail=()=>{throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict overload bare formal return requires its complete modeled signature group, condition and implementation formal");};
        if(!found||first<0||j!==i||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||!Array.isArray(model.body)||model.body.length!==owner.body.statements.length||!model.body.every((child,k)=>origins.get(child)===owner.body.statements[k])||model.body[j]!==value||origins.get(value)!==n||value.op!=="if"||value.unbracedThen!==true||value.else!==null||strictOverloadConditions.get(value.condition)!==condition||origins.get(value.condition)!==condition.root||value.then.length!==1||value.then[0].op!=="return"||origins.get(value.then[0])!==then||value.then[0].value?.kind!=="ref"||origins.get(value.then[0].value)!==operand||origins.get(param)!==formal||param.name!==operand.text||value.then[0].value.name!==param.name)fail();
        for(const [k,d]of declarations.entries()){
          const item=ir.body[first+k];if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(d===owner?"define":"ts.signature")||d===owner&&item!==model)fail();
        }
        usedStrictUnbracedThens=true;usedStrictOverloadReturns=true;
      }
      if(strictUnbracedThens.has(value)){
        const {n,fn,trail}=strictUnbracedThens.get(value),root=/^\/body\/(\d+)(?:\/|$)/u.exec(path);let model=root&&ir.body[Number(root[1])],expected=root&&"/body/"+root[1];
        if(model?.op!=="define"||model.kind!=="function"||origins.get(model)!==fn)throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict unbraced then requires its complete modeled function owner");
        for(const {owner,field,list,i}of trail){
          const items=model?.[field];
          if(origins.get(model)!==owner||!Array.isArray(items)||items.length!==list.statements.length||!items.every((child,j)=>origins.get(child)===list.statements[j])||!(ts.isFunctionDeclaration(owner)&&model.op==="define"&&model.kind==="function"||ts.isIfStatement(owner)&&model.op==="if"||ts.isForStatement(owner)&&model.op==="ts.for"))throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict unbraced then requires its complete modeled Block ancestry");
          model=items[i];expected+="/"+field+"/"+i;
        }
        if(model!==value||expected!==path||origins.get(value)!==n||value.op!=="if"||value.unbracedThen!==true||value.else!==null)throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict unbraced then requires its exact surviving modeled branch");
        usedStrictUnbracedThens=true;
      }
      if(expressionSyntaxLeaves.has(value))for(const [k,n] of Object.entries(expressionSyntaxLeaves.get(value)))spans[path+"/"+k]=range(n);
      if(typeSyntaxLeaves.has(value))for(const [k,n] of Object.entries(typeSyntaxLeaves.get(value)))spans[path+"/"+k]=range(n);
      for (const [k, child] of Object.entries(value)) index(child, path + "/" + k);
    }
    index(ir, "");
    if(sourceTrivia==="preserve"){
      const trivia=collectSourceTrivia(file,ir,spans,usedStrictBareReturns?strictBareReturnedArrowProfile:undefined,usedStrictReturnedConditionals?strictReturnedArrowConditionalProfile:undefined,usedStrictUnbracedThens?strictUnbracedThenProfile:undefined,usedStrictOverloadAssignments?strictOverloadAssignmentProfile:undefined,usedStrictOverloadArrowArguments?strictOverloadArrowArgumentProfile:undefined,overloadConditionSuffixMode,usedStrictOverloadBareCalls?strictOverloadBareCallProfile:undefined,overloadBareCallHeadMode,usedStrictDirectElseIf?strictDirectElseIfProfile:undefined,usedStrictDirectElseIfArms?strictDirectElseIfArmsProfile:undefined,usedStrictPredicateInstanceof?strictPredicateInstanceofProfile:undefined,usedStrictOverloadGuard?strictOverloadGuardProfile:undefined,usedStrictEachArrows?strictEachArrowProfile:undefined,usedStrictBooleanGuards?strictBooleanGuardProfile:undefined,usedStrictCompoundBooleanReturns?strictCompoundBooleanReturnProfile:undefined,usedStrictWhileConditions?strictWhileConditionProfile:undefined,usedStrictComparatorArrows?strictComparatorArrowProfile:undefined,usedStrictObjectPredicateArrows?strictObjectPredicateArrowProfile:undefined,usedStrictObjectRecordArrows?strictObjectRecordArrowProfile:undefined,usedStrictGenericConditionalReturns?strictGenericConditionalReturnProfile:undefined,usedStrictRestValidatorArrows?strictRestValidatorArrowProfile:undefined,usedStrictTypedDefaultBlockArrows?strictTypedDefaultBlockArrowProfile:undefined,usedStrictConstructorAssertionArguments?strictConstructorAssertionArgumentProfile:undefined,usedStrictBlockInstanceofInitializers?strictBlockInstanceofInitializerProfile:undefined,usedStrictBlockCompoundConditions?strictBlockCompoundConditionProfile:undefined,usedStrictGenericRestBlockArrows?strictGenericRestBlockArrowProfile:undefined,usedStrictGenericRestBlockUnaryOperands?strictGenericRestBlockUnaryOperandProfile:undefined,usedStrictGenericRestBlockCompoundConditions?strictGenericRestBlockCompoundConditionProfile:undefined,usedStrictDirectElseChildren?strictDirectElseChildProfile:undefined,usedStrictDirectElseChains?strictDirectElseChainProfile:undefined,usedStrictOrdinaryExpressionArrows?strictOrdinaryExpressionArrowProfile:undefined,primitiveBinarySites.rawTemplates?strictRawTemplateProfile:undefined,primitiveBinarySites.blockArrows?strictOrdinaryBlockArrowProfile:undefined,usedStrictInclusiveWhiles?strictInclusiveWhileProfile:undefined,usedStrictBareBitwiseInitializers?strictBareBitwiseInitializerProfile:undefined,usedStrictBareBitwiseSelfAssignments?strictBareBitwiseSelfAssignmentProfile:undefined);ir.module.tsTrivia=trivia.table;
      if(usedStrictBinders)ir.module.tsTrivia.typeSyntax=strictBinderProfile;
      if(usedStrictConstructorBinders)ir.module.tsTrivia.constructorBinderSyntax=strictConstructorBinderProfile;
      if(usedStrictNestedCallbackBinders)ir.module.tsTrivia.nestedCallbackBinderSyntax=strictNestedCallbackBinderProfile;
      if(usedStrictCleanComparatorChains)ir.module.tsTrivia.cleanComparatorChainSyntax=strictCleanComparatorChainProfile;
      if(usedStrictReturnedListGroups)ir.module.tsTrivia.returnedListGroupingSyntax=strictReturnedListGroupingProfile;
      if(usedStrictArrayLengthElses)ir.module.tsTrivia.arrayLengthElseSyntax=strictArrayLengthElseProfile;
      if(usedStrictGenericForOfComparators)ir.module.tsTrivia.genericForOfComparatorSyntax=strictGenericForOfComparatorProfile;
      if(usedStrictDirectElseComparators)ir.module.tsTrivia.elseComparatorSyntax=strictDirectElseComparatorProfile;
      if(usedStrictExpressions)ir.module.tsTrivia.exprSyntax=usedStrictDefaults?strictDefaultExpressionProfile:strictExpressionProfile;
      if(primitiveBinarySites.initializers)ir.module.tsTrivia.topLevelBinaryInitializerSyntax=strictTopLevelBinaryInitializerProfile;
      if(primitiveBinarySites.conditionalInitializers)ir.module.tsTrivia.topLevelConditionalInitializerSyntax=strictTopLevelConditionalInitializerProfile;
      if(primitiveBinarySites.unaryInitializers)ir.module.tsTrivia.topLevelUnaryInitializerSyntax=strictTopLevelUnaryInitializerProfile;
      if(primitiveBinarySites.arrowBodies)ir.module.tsTrivia.ordinaryExpressionArrowBodySyntax=strictOrdinaryExpressionArrowBodyProfile;
      if(usedStrictOverloadConditions)ir.module.tsTrivia.overloadConditionSyntax=strictOverloadConditionProfile;
      if(usedStrictOverloadReturns)ir.module.tsTrivia.overloadReturnSyntax=strictOverloadReturnProfile;
      Object.assign(spans,trivia.ranges);
    }
    const links = finalizeLexicalLinks({
      references, paths, scopeNames, opaqueNodes, signatureNodes,
      nativeTypeDeclarationNodes, ambiguousNativeSymbols, nestedNativeNodes,
      computedNativeNodes, nativeCallableNodes,
    });
    return { ...base, ir, spans, links, errors: [] };
  } catch (error) {
    if (!(error instanceof Unsupported) && !(error instanceof TriviaRefusal)) throw error;
    return { ...base, ir: null, errors: [error.diagnostic] };
  }
}
