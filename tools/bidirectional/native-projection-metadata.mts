// Metadata predicates for native projections.
import { objectNode, callableExpressions, groupedDeclarations, exactStatements, inferenceStatements, constructorStatements, nativeOperatorDefaults, contains, isNativeExpressionProjection, computedProjection, computedTypeProjection, asyncGeneratorProjection, generatorProjection, isNativeSignedLiteral, hasNativeSignedLiteral, defaultFunctionProjection, defaultClassProjection, constGenericProjection, hasNativeCatchPattern } from "./native-projection-shapes.mts";

export const isStrictGroupedExpression = (n: any) => objectNode(n) && ["ts.grouped_binary","ts.grouped_unary","ts.grouped_conditional","ts.expression_group"].includes(n.kind);
export const isRawTemplateMetadata=(n: any) =>objectNode(n)&&n.kind==="ts.template"&&Object.hasOwn(n,"rawTokens");
export const hasRawTemplateMetadata=(n: any) =>contains(n,isRawTemplateMetadata);
export const isBareReturnedArrowMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareReturnedArrow");
export const hasBareReturnedArrowMetadata=(n: any) =>contains(n,isBareReturnedArrowMetadata);
export const isUnbracedThenMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"unbracedThen");
export const hasUnbracedThenMetadata=(n: any) =>contains(n,isUnbracedThenMetadata);
export const isBareAssignmentRhsMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareAssignmentRhs");
export const hasBareAssignmentRhsMetadata=(n: any) =>contains(n,isBareAssignmentRhsMetadata);
export const isBareArrowArgumentMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareArrowArgument");
export const hasBareArrowArgumentMetadata=(n: any) =>contains(n,isBareArrowArgumentMetadata);
export const hasBareOverloadCallMetadata=(n: any) =>contains(n,(v: any) =>isUnbracedThenMetadata(v)&&v.then?.[0]?.op==="ts.expression"&&isBareArrowArgumentMetadata(v.then[0].value?.args?.[0]));
export const isDirectElseChildMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"directElseChild");
export const hasDirectElseChildMetadata=(n: any) =>contains(n,isDirectElseChildMetadata);
export const isDirectElseIfMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"directElseIf");
export const hasDirectElseIfMetadata=(n: any) =>contains(n,isDirectElseIfMetadata);
export const isDirectElseIfArmsMetadata=(n: any) =>objectNode(n)&&(Object.hasOwn(n,"bareElseIfThen")||Object.hasOwn(n,"bareElseIfFinalElse"));
export const hasDirectElseIfArmsMetadata=(n: any) =>contains(n,isDirectElseIfArmsMetadata);
// Old unmarked native instanceof values may have extraneous text/operator
// fields in the literal capability vocabulary. They retain the prior lane;
// only a new own marker requests new checked data validation, and only its
// actual true native shape classifies the private writer capability.
export const isBarePredicateInstanceofMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"barePredicateInstanceof");
export const hasBarePredicateInstanceofMetadata=(n: any) =>contains(n,isBarePredicateInstanceofMetadata);
const isBarePredicateInstanceofProjection=(n: any) =>isBarePredicateInstanceofMetadata(n)&&n.kind==="ts.instanceof"&&n.barePredicateInstanceof===true;
export const isBareOverloadGuardConditionMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareOverloadGuardCondition");
export const isBareOverloadGuardThenMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareOverloadGuardThen");
export const hasOverloadGuardMetadata=(n: any) =>contains(n,(v: any) =>isBareOverloadGuardThenMetadata(v)||isBareOverloadGuardConditionMetadata(v));
const isOverloadGuardProjection=(n: any) =>isBareOverloadGuardConditionMetadata(n)&&n.kind==="unary"&&n.bareOverloadGuardCondition===true||isBareOverloadGuardThenMetadata(n)&&n.op==="if"&&n.bareOverloadGuardThen===true;
export const isEachArrowMetadata=(n: any) =>objectNode(n)&&(Object.hasOwn(n,"bareEachArrowArgument")||Object.hasOwn(n,"bareEachArrowParameter"));
export const hasEachArrowMetadata=(n: any) =>contains(n,isEachArrowMetadata);
const isEachArrowProjection=(n: any) =>isEachArrowMetadata(n)&&n.kind==="lambda"&&(n.bareEachArrowArgument===true||n.bareEachArrowParameter===true);
export const isBareBooleanGuardConditionMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareBooleanGuardCondition");
export const isBareBooleanGuardThenMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareBooleanGuardThen");
export const hasBooleanGuardMetadata=(n: any) =>contains(n,(v: any) =>isBareBooleanGuardConditionMetadata(v)||isBareBooleanGuardThenMetadata(v));
const isBooleanGuardProjection=(n: any) =>isBareBooleanGuardConditionMetadata(n)&&n.kind==="binary"&&n.bareBooleanGuardCondition===true||isBareBooleanGuardThenMetadata(n)&&n.op==="if"&&n.bareBooleanGuardThen===true;
export const isCompoundBooleanReturnMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"compoundBooleanReturn");
export const hasCompoundBooleanReturnMetadata=(n: any) =>contains(n,isCompoundBooleanReturnMetadata);
const isCompoundBooleanReturnProjection=(n: any) =>isCompoundBooleanReturnMetadata(n)&&n.op==="return"&&n.compoundBooleanReturn===true;
export const isComparatorArrowMetadata=(n: any) =>objectNode(n)&&(Object.hasOwn(n,"bareComparatorArrowArgument")||Object.hasOwn(n,"bareComparatorUnaryOperand"));
export const hasComparatorArrowMetadata=(n: any) =>contains(n,isComparatorArrowMetadata);
const isComparatorArrowProjection=(n: any) =>isComparatorArrowMetadata(n)&&n.kind==="lambda"&&(n.bareComparatorArrowArgument===true||n.bareComparatorUnaryOperand===true);
export const objectPredicateArrowFlags=["bareObjectPredicateArrowInitializer","bareObjectPredicateArrowBody","bareObjectPredicateArrowLeft","bareObjectPredicateArrowRight"];
export const isObjectPredicateArrowMetadata=(n: any) =>objectNode(n)&&objectPredicateArrowFlags.some((k: any) =>Object.hasOwn(n,k));
export const hasObjectPredicateArrowMetadata=(n: any) =>contains(n,isObjectPredicateArrowMetadata);
const isObjectPredicateArrowProjection=(n: any) =>isObjectPredicateArrowMetadata(n)&&n.kind==="lambda"&&objectPredicateArrowFlags.some((k: any) =>n[k]===true);
export const isOrdinaryExpressionArrowMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareOrdinaryExpressionArrowInitializer");
export const hasOrdinaryExpressionArrowMetadata=(n: any) =>contains(n,isOrdinaryExpressionArrowMetadata);
const isOrdinaryExpressionArrowProjection=(n: any) =>isOrdinaryExpressionArrowMetadata(n)&&n.kind==="lambda"&&n.bareOrdinaryExpressionArrowInitializer===true;
export const isOrdinaryBlockArrowMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareOrdinaryBlockArrowInitializer");
export const hasOrdinaryBlockArrowMetadata=(n: any) =>contains(n,isOrdinaryBlockArrowMetadata);
const isOrdinaryBlockArrowProjection=(n: any) =>isOrdinaryBlockArrowMetadata(n)&&n.kind==="lambda"&&n.bareOrdinaryBlockArrowInitializer===true;
export const isObjectRecordArrowMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareObjectRecordArrowInitializer");
export const hasObjectRecordArrowMetadata=(n: any) =>contains(n,isObjectRecordArrowMetadata);
const isObjectRecordArrowProjection=(n: any) =>isObjectRecordArrowMetadata(n)&&n.kind==="lambda"&&n.bareObjectRecordArrowInitializer===true;
export const genericConditionalReturnFlags=["bareGenericConditionalReturn","bareGenericConditionalComparison","bareGenericConditionalFirstNullish","bareGenericConditionalSecondNullish"];
export const isGenericConditionalReturnMetadata=(n: any) =>objectNode(n)&&genericConditionalReturnFlags.some((k: any) =>Object.hasOwn(n,k));
export const hasGenericConditionalReturnMetadata=(n: any) =>contains(n,isGenericConditionalReturnMetadata);
const isGenericConditionalReturnProjection=(n: any) =>isGenericConditionalReturnMetadata(n)&&n.op==="return"&&genericConditionalReturnFlags.some((k: any) =>n[k]===true);
export const restValidatorArrowFlags=["bareRestValidatorInitializer","bareRestValidatorCondition","bareRestValidatorUnaryOperand","bareRestValidatorComparison"];
export const isRestValidatorArrowMetadata=(n: any) =>objectNode(n)&&restValidatorArrowFlags.some((k: any) =>Object.hasOwn(n,k));
export const hasRestValidatorArrowMetadata=(n: any) =>contains(n,isRestValidatorArrowMetadata);
const isRestValidatorArrowProjection=(n: any) =>isRestValidatorArrowMetadata(n)&&n.kind==="lambda"&&restValidatorArrowFlags.some((k: any) =>n[k]===true);
export const isTypedDefaultBlockArrowMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareTypedDefaultBlockArrowInitializer");
export const hasTypedDefaultBlockArrowMetadata=(n: any) =>contains(n,isTypedDefaultBlockArrowMetadata);
const isTypedDefaultBlockArrowProjection=(n: any) =>isTypedDefaultBlockArrowMetadata(n)&&n.kind==="lambda"&&n.bareTypedDefaultBlockArrowInitializer===true;
export const isConstructorAssertionArgumentMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareConstructorAssertionArgument");
export const hasConstructorAssertionArgumentMetadata=(n: any) =>contains(n,isConstructorAssertionArgumentMetadata);
const isConstructorAssertionArgumentProjection=(n: any) =>isConstructorAssertionArgumentMetadata(n)&&n.kind==="ts.as"&&n.bareConstructorAssertionArgument===true;
export const isBlockInstanceofInitializerMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareTypedDefaultBlockInstanceofInitializer");
export const hasBlockInstanceofInitializerMetadata=(n: any) =>contains(n,isBlockInstanceofInitializerMetadata);
const isBlockInstanceofInitializerProjection=(n: any) =>isBlockInstanceofInitializerMetadata(n)&&n.kind==="ts.instanceof"&&n.bareTypedDefaultBlockInstanceofInitializer===true;
export const isBlockCompoundConditionMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareTypedDefaultBlockConditionGroup");
export const hasBlockCompoundConditionMetadata=(n: any) =>contains(n,isBlockCompoundConditionMetadata);
const isBlockCompoundConditionProjection=(n: any) =>isBlockCompoundConditionMetadata(n)&&n.kind==="binary"&&n.bareTypedDefaultBlockConditionGroup===true;
export const isGenericRestBlockArrowMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareGenericRestBlockArrowInitializer");
export const hasGenericRestBlockArrowMetadata=(n: any) =>contains(n,isGenericRestBlockArrowMetadata);
const isGenericRestBlockArrowProjection=(n: any) =>isGenericRestBlockArrowMetadata(n)&&n.kind==="lambda"&&n.bareGenericRestBlockArrowInitializer===true;
export const isGenericRestBlockUnaryOperandMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareGenericRestBlockUnaryOperand");
export const hasGenericRestBlockUnaryOperandMetadata=(n: any) =>contains(n,isGenericRestBlockUnaryOperandMetadata);
const isGenericRestBlockUnaryOperandProjection=(n: any) =>isGenericRestBlockUnaryOperandMetadata(n)&&n.kind==="unary"&&n.bareGenericRestBlockUnaryOperand===true;
export const isGenericRestBlockAndConditionMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareGenericRestBlockAndCondition");
export const isGenericRestBlockInOperandMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareGenericRestBlockInOperand");
export const hasGenericRestBlockCompoundConditionMetadata=(n: any) =>contains(n,(x: any) =>isGenericRestBlockAndConditionMetadata(x)||isGenericRestBlockInOperandMetadata(x));
const isGenericRestBlockCompoundConditionProjection=(n: any) =>isGenericRestBlockAndConditionMetadata(n)&&n.kind==="binary"&&n.bareGenericRestBlockAndCondition===true||isGenericRestBlockInOperandMetadata(n)&&n.kind==="ts.in"&&n.bareGenericRestBlockInOperand===true;
export const isBareBitwiseSelfAssignmentRhsMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareBitwiseSelfAssignmentRhs");
export const hasBareBitwiseSelfAssignmentRhsMetadata=(n: any) =>contains(n,isBareBitwiseSelfAssignmentRhsMetadata);
export const isBareBitwiseInitializerMetadata=(n: any) =>objectNode(n)&&Object.hasOwn(n,"bareBitwiseInitializer");
export const hasBareBitwiseInitializerMetadata=(n: any) =>contains(n,isBareBitwiseInitializerMetadata);
const typedReceiver = (n: any) => n.kind === "ts.this_parameter";
export const hasTypedReceiver = (ir: any) => contains(ir, typedReceiver);
const sideEffectImport = (n: any) => n.op === "ts.side_effect_import";
export const hasSideEffectImport = (ir: any) => contains(ir, sideEffectImport);
export const sideEffectImportReadMode = Symbol("checked side-effect import reader");
const checkedProjection = (n: any) => sideEffectImport(n) || typedReceiver(n) || isBareBitwiseSelfAssignmentRhsMetadata(n) || isBareBitwiseInitializerMetadata(n) || isOrdinaryBlockArrowProjection(n) || isOrdinaryExpressionArrowProjection(n) || isDirectElseChildMetadata(n) || isGenericRestBlockCompoundConditionProjection(n) || isGenericRestBlockUnaryOperandProjection(n) || isGenericRestBlockArrowProjection(n) || isBlockCompoundConditionProjection(n) || isBlockInstanceofInitializerProjection(n) || isConstructorAssertionArgumentProjection(n) || isTypedDefaultBlockArrowProjection(n) || isRestValidatorArrowProjection(n) || isGenericConditionalReturnProjection(n) || isObjectRecordArrowProjection(n) || isObjectPredicateArrowProjection(n) || isComparatorArrowProjection(n) || isCompoundBooleanReturnProjection(n) || isBooleanGuardProjection(n) || isEachArrowProjection(n) || isOverloadGuardProjection(n) || isBarePredicateInstanceofProjection(n) || isDirectElseIfArmsMetadata(n) || isDirectElseIfMetadata(n) || isBareArrowArgumentMetadata(n) || isBareReturnedArrowMetadata(n) || isUnbracedThenMetadata(n) || isBareAssignmentRhsMetadata(n) || exactStatements.includes(n.op) || generatorProjection(n) || defaultFunctionProjection(n) || defaultClassProjection(n) || constGenericProjection(n) || Object.hasOwn(n, "tsTrivia") || computedProjection(n) || computedTypeProjection(n) || isNativeExpressionProjection(n) || isStrictGroupedExpression(n) || isNativeSignedLiteral(n);
export const hasNativeDeclarationProjection = (n: any) => contains(n, checkedProjection);

// P: additional raw Python guards. The actual portable keyword policy and
// imported-source refusal are separate; not every T node needs this guard.
const asyncProjection = (n: any) => n.op === "ts.destructuring_assign" || n.op === "ts.for_await_of" || n.op === "ts.do_while" || n.op === "ts.for_in" || n.op === "ts.switch" || n.op === "ts.switch_break" || n.op === "ts.lexical_block" || n.op === "ts.native_expression_statement" || n.op === "ts.namespace" || generatorProjection(n) || defaultFunctionProjection(n) || defaultClassProjection(n) || constGenericProjection(n) || n.kind==="ts.instantiation" || callableExpressions.includes(n.kind);
export const hasNativePythonProjection = (ir: any) => hasNativeRegex(ir) || hasNativeBigint(ir) || hasNativeCatchPattern(ir) || hasSideEffectImport(ir) || hasNativeComma(ir) || hasNativeVoid(ir) || hasTypedReceiver(ir) || Object.hasOwn(ir.module ?? {}, "tsTrivia") || contains(ir, computedProjection) || contains(ir, computedTypeProjection) || contains(ir, asyncProjection) || contains(ir, isStrictGroupedExpression) || hasNativeSignedLiteral(ir) || hasBareReturnedArrowMetadata(ir) || hasUnbracedThenMetadata(ir) || hasBareAssignmentRhsMetadata(ir) || hasBareArrowArgumentMetadata(ir) || hasDirectElseChildMetadata(ir) || hasDirectElseIfMetadata(ir) || hasDirectElseIfArmsMetadata(ir) || contains(ir,isBarePredicateInstanceofProjection) || contains(ir,isOverloadGuardProjection) || contains(ir,isEachArrowProjection) || contains(ir,isBooleanGuardProjection) || contains(ir,isCompoundBooleanReturnProjection) || contains(ir,isComparatorArrowProjection) || contains(ir,isObjectPredicateArrowProjection) || contains(ir,isOrdinaryBlockArrowProjection) || contains(ir,isOrdinaryExpressionArrowProjection) || contains(ir,isObjectRecordArrowProjection) || contains(ir,isGenericConditionalReturnProjection) || contains(ir,isRestValidatorArrowProjection) || contains(ir,isTypedDefaultBlockArrowProjection) || contains(ir,isConstructorAssertionArgumentProjection) || contains(ir,isBlockInstanceofInitializerProjection) || contains(ir,isBlockCompoundConditionProjection) || contains(ir,isGenericRestBlockArrowProjection) || contains(ir,isGenericRestBlockUnaryOperandProjection) || contains(ir,isGenericRestBlockCompoundConditionProjection);

// A checked candidate is narrower than the broad malformed-field guards.
// The checked index alone validates the text and reparses the entire result.
// A computed member has no independent candidate: its containing class does.
export function nativeCandidateDescriptor(n: any) {
  if (objectNode(n) && sideEffectImport(n))
    return { form: "op", field: "text", syntax: "ImportDeclaration", error: "Missing side-effect import spelling" };
  if (objectNode(n) && typedReceiver(n))
    return { form: "kind", field: "text", syntax: "Parameter", error: "Missing typed receiver spelling" };
  if (!objectNode(n)) return undefined;
  if (n.op === "define" && n.kind === "class" && defaultClassProjection(n))
    return { form: "op", field: "nativeDefaultClassText", syntax: "ClassDeclaration", error: "Missing native default class spelling" };
  if (n.op === "define" && n.kind === "class" && Object.hasOwn(n, "nativeComputedText"))
    return { form: "op", field: "nativeComputedText", syntax: "ClassDeclaration", error: "Missing native class spelling" };
  if (n.op === "define" && n.kind === "function" && constGenericProjection(n))
    return { form: "op", field: "nativeConstGenericText", syntax: "FunctionDeclaration", error: "Missing native const generic spelling" };
  if (n.op === "define" && n.kind === "function" && defaultFunctionProjection(n))
    return { form: "op", field: "nativeDefaultFunctionText", syntax: "FunctionDeclaration", error: "Missing native default function spelling" };
  if (n.op === "define" && n.kind === "function" && asyncGeneratorProjection(n))
    return { form: "op", field: "nativeAsyncGeneratorText", syntax: "FunctionDeclaration", error: "Missing native async generator spelling" };
  if (n.op === "define" && n.kind === "function" && generatorProjection(n))
    return { form: "op", field: "nativeGeneratorText", syntax: "FunctionDeclaration", error: "Missing native generator spelling" };
  if (n.op === "ts.lexical_block") return { form: "op", field: "text", syntax: "Block", error: "Missing native lexical block spelling" };
  if (n.op === "ts.switch") return { form: "op", field: "text", syntax: "SwitchStatement", error: "Missing native switch spelling" };
  if (n.op === "ts.for_await_of") return { form: "op", field: "text", syntax: "ForOfStatement", error: "Missing native for-await-of spelling" };
  if (n.op === "ts.destructuring_assign") return { form: "op", field: "text", syntax: "ExpressionStatement", error: "Missing native destructuring assignment spelling" };
  if (n.op === "ts.for_in") return { form: "op", field: "text", syntax: "ForInStatement", error: "Missing native for-in spelling" };
  if (n.op === "ts.do_while") return { form: "op", field: "text", syntax: "DoStatement", error: "Missing native do-while spelling" };
  if (n.op === "ts.namespace") return { form: "op", field: "text", syntax: "ModuleDeclaration", error: "Missing native namespace spelling" };
  if (n.op === "ts.native_expression_statement") return { form: "op", field: "text", syntax: "ExpressionStatement", error: "Missing native statement spelling" };
  if (groupedDeclarations.includes(n.op))
    return { form: "op", field: "text", syntax: n.op === "ts.variable_group" ? "VariableStatement" : "FunctionDeclaration", error: "Missing native declaration spelling" };
  if (computedTypeProjection(n)) return {form:"kind",field:"text",syntax:"PropertySignature",error:"Missing native computed type member spelling"};
  if (isNativeExpressionProjection(n)) {
    const syntax = n.kind === "ts.comma" ? "BinaryExpression.CommaToken" : n.kind === "ts.void" ? "VoidExpression" : n.kind === "ts.instantiation" ? "ExpressionWithTypeArguments" : n.kind === "ts.template" ? "TemplateExpression" : n.kind === "ts.unary_plus" ? "PrefixUnaryExpression"
      : n.kind === "ts.native_callable" ? (n.form === "arrow" ? "ArrowFunction" : "FunctionExpression")
      : n.kind === "ts.await" ? "AwaitExpression" : n.kind === "ts.yield" ? "YieldExpression"
      : n.kind === "ts.generator_expression" ? "FunctionExpression" : ["ts.iife", "ts.iife_chain"].includes(n.kind) ? "CallExpression" : "BinaryExpression";
    return { form: "kind", field: "text", syntax, error: "Missing native expression spelling" };
  }
  return undefined;
}

// C: existing exact-cover text eligibility only. The strict trivia collector
// still proves actual source span equality, real token identity and coverage.
// Older operators/spread spellings intentionally do not gain coverage here.
export function retainedNativeText(n: any) {
  if (!objectNode(n)) return undefined;
  if ((n.op === "opaque" || n.kind === "opaque") && n.language === "ts") return n.text;
  if (n.op === "define" && n.kind === "class") return defaultClassProjection(n)?n.nativeDefaultClassText:n.nativeComputedText;
  if (n.op === "define" && n.kind === "function") return constGenericProjection(n)?n.nativeConstGenericText:defaultFunctionProjection(n)?n.nativeDefaultFunctionText:asyncGeneratorProjection(n)?n.nativeAsyncGeneratorText:n.nativeGeneratorText;
  if (exactStatements.includes(n.op) || computedTypeProjection(n) || isNativeExpressionProjection(n)) return n.text;
  return undefined;
}

// I: whole-unit shared expression-type inference suppression, not syntactic
// operations/lexical fact ownership. A real computed class has a member child.
export const hasNativeInferenceProjection = (n: any) => contains(n, (v: any) =>
  inferenceStatements.includes(v.op) || v.kind==="ts.instantiation" || callableExpressions.includes(v.kind) || generatorProjection(v));

// D/V: reviewed parameter-property constructor boundaries, independent of
// each other and of T, P, C and I. The V predicate is applied to defaults only.
export const hasNativeConstructorProjection = (n: any) => contains(n, (v: any) =>
  constructorStatements.includes(v.op) || callableExpressions.includes(v.kind) || generatorProjection(v));
export const hasNativeConstructorOperatorDefault = (n: any) => contains(n, (v: any) =>
  nativeOperatorDefaults.includes(v.kind) || v.op === "ts.operator_statement");

// LIRA-192: internal, compiler-free profile selection for strict checked
// reimports. The public source input still has only sourceTrivia: preserve.
// A v3 document without this marker must continue to use its original reader.
export const strictBinderProfile = "function-binders-v1";
export const strictBinderReadMode = Symbol("checked native function binder reader");
export const strictConstructorBinderProfile = "parameter-property-nested-binders-v1";
export const strictConstructorBinderReadMode = Symbol("checked native constructor parameter-property binder reader");
export const strictNestedCallbackBinderProfile = "nested-ordinary-callback-binders-v1";
export const strictNestedCallbackBinderReadMode = Symbol("checked native nested ordinary callback binder reader");
// Historical v2/v3 units kept the receiver opaque. Select one mode for
// the whole document so a partially upgraded eligible unit fails equality.
export const typedReceiverReadMode = Symbol("checked typed receiver reader");
// Old v2/v3 positive bigint literal returns stayed opaque. Select the
// exact checked mode independently, never from an individual edited child.
export const nativeBigintReadMode = Symbol("checked native positive bigint reader");
export const hasNativeBigint = (ir: any) => contains(ir, (n: any) => n.kind === "ts.bigint_literal");
export const bigintToken = (text: any) => typeof text === "string" && text.trim() === text && /^(?:0|[1-9](?:_?[0-9])*|0[xX][0-9a-fA-F](?:_?[0-9a-fA-F])*|0[bB][01](?:_?[01])*|0[oO][0-7](?:_?[0-7])*)n$/.test(text);
// The regex lane is independently selected for checked historical replay.
// This dependency-free guard only frames the token; the actual TypeScript
// compiler validates the regex grammar and flag semantics on full reimport.
export const nativeRegexReadMode = Symbol("checked native regex literal reader");
export const hasNativeRegex = (ir: any) => contains(ir, (n: any) => n.kind === "ts.regex_literal");
export function regexToken(text: any) {
  if(typeof text!=="string"||text[0]!=="/"||/[\r\n\u2028\u2029]/.test(text))return null;
  let inClass=false;
  for(let i=1;i<text.length;i++){
    const c=text[i];
    if(c==="\\"){if(++i===text.length)return null;continue;}
    if(c==="["&&!inClass){inClass=true;continue;}
    if(c==="]"&&inClass){inClass=false;continue;}
    if(c==="/"&&!inClass){
      const pattern=text.slice(1,i),flags=text.slice(i+1);
      if(!pattern||pattern[0]==="*"||!/^[dgimsuy]*$/.test(flags)||new Set(flags).size!==flags.length)return null;
      return {pattern,flags};
    }
  }
  return null;
}
// Old v2/v3 units kept void opaque, even at otherwise eligible sites.
// Replay one projection mode for the entire unit, never per edited child.
export const nativeCommaReadMode = Symbol("checked native comma reader");
export const hasNativeComma = (ir: any) => contains(ir, (n: any) => n.kind === "ts.comma");
export const nativeVoidReadMode = Symbol("checked native void reader");
export const hasNativeVoid = (ir: any) => contains(ir, (n: any) => n.kind === "ts.void");
