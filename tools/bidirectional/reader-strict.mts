import { bindStrictHelpers } from "./reader-strict-helpers.mts";
import { bindStrictExpressions } from "./reader-strict-expressions.mts";
import { bindStrictPrimitiveSites } from "./reader-strict-primitive-sites.mts";
import { bindStrictReturnedArrows } from "./reader-strict-returned-arrows.mts";
import { bindStrictBlockArrows } from "./reader-strict-block-arrows.mts";
import { bindStrictCallArrows } from "./reader-strict-call-arrows.mts";
import { bindStrictCallbackArrows } from "./reader-strict-callback-arrows.mts";
import { bindStrictGuards } from "./reader-strict-guards.mts";
import { bindStrictLoops } from "./reader-strict-loops.mts";
import { bindStrictElseChildren } from "./reader-strict-else-children.mts";
import { bindStrictListGrouping } from "./reader-strict-list-grouping.mts";
import { bindStrictOverloads } from "./reader-strict-overloads.mts";
import { bindStrictPredicates } from "./reader-strict-predicates.mts";
import { bindStrictOverloadSites } from "./reader-strict-overload-sites.mts";
import { bindStrictNestedBinders } from "./reader-strict-nested-binders.mts";
import { bindStrictFinish } from "./reader-strict-finish.mts";

export { bindStrictFinish };

// Strict-profile proofs. Shared conversion state arrives on ctx.
export function bindStrictProofs(ctx: any) {
  const {
    K, file, checker, diagnostics, source, typeContext, origins, scopeNames, references,
    mark, declare, ref, checkpoint, rollback, guard,
    containsOpaque, recoveredAmbiguousReference, duplicateDiagnostics, diagnosedName, bindingNames,
    strictBinders, strictConstructorBinders, strictNestedCallbackBinders, strictExpressions, strictDefaults,
    strictBareReturns, strictReturnedConditionals, strictUnbracedThens, strictOverloadConditions,
    strictOverloadReturns, strictOverloadAssignments, strictOverloadArrowArguments, strictDirectElseIfConditions,
    directElseIfPriorRoots, predicateInstanceofSites, predicatePriorRoots, guardPriorRoots, strictOverloadGuards,
    typeSyntaxLeaves, expressionSyntaxLeaves, overloadHeaderModels, profile,
  } = ctx;
  const {
    expressionMode, returnedConditionalMode, overloadConditionMode, defaultMode, bareReturnMode,
    unbracedThenMode, overloadReturnMode, overloadAssignmentMode, overloadArrowArgumentMode,
    overloadConditionSuffixMode, overloadBareCallMode, overloadBareCallHeadMode, directElseIfMode,
    directElseIfArmsMode, predicateInstanceofMode, overloadGuardMode, eachArrowMode, booleanGuardMode,
    compoundBooleanReturnMode, bareBitwiseSelfAssignmentMode, bareBitwiseInitializerMode, inclusiveWhileMode,
    whileConditionMode, comparatorArrowMode, objectPredicateArrowMode, objectRecordArrowMode,
    genericConditionalReturnMode, restValidatorArrowMode, typedDefaultBlockArrowMode,
    constructorAssertionArgumentMode, blockInstanceofInitializerMode, blockCompoundConditionMode,
    genericRestBlockArrowMode, genericRestBlockUnaryOperandMode, genericRestBlockCompoundConditionMode,
    directElseChildMode, cleanComparatorChainMode, returnedListGroupingMode, arrayLengthElseMode,
    genericForOfComparatorMode, directElseComparatorMode, directElseChainMode, ordinaryExpressionArrowMode,
    ordinaryBlockArrowMode, ordinaryExpressionArrowBodyMode, topLevelBinaryInitializerMode,
    topLevelConditionalInitializerMode, topLevelUnaryInitializerMode, rawTemplateMode,
    constructorBinderMode, nestedCallbackBinderMode,
  } = profile;
  const expr = (n: any) => ctx.expr(n);
  const {
    strictIdentifier, strictOperator, strictPrefix, strictRootKind, strictSimpleReceiver, strictSyntax,
    strictDefaultReferences, inDeclarationHeader, structurallyDiagnosedHeader, exactLibrarySymbol, competingGlobal,
  } = bindStrictHelpers({ K, file, checker, diagnostics, bindingNames });
  // Strict native expression islands: only the regular operands of proven
  // ordinary expression sites participate. A receiver, assignment target,
  // default parameter, unsupported operator or nested callable is not a site.
  const { overloadGroup, overloadConditionSite, directElseIfSite, directElseIfArmFlags } = bindStrictOverloads({
    K, file, checker, diagnostics, source, origins, diagnosedName, duplicateDiagnostics, containsOpaque,
    recoveredAmbiguousReference, strictIdentifier, strictOperator, strictSyntax, inDeclarationHeader,
    structurallyDiagnosedHeader, overloadHeaderModels, directElseIfPriorRoots,
    overloadConditionMode, directElseIfMode, directElseIfArmsMode, expressionMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  // LIRA-234: actual bare Map/Set type test returned by its own named
  // type-predicate formal, no arbitrary type test or grouping normalization.
  const { returnedArrowConditionalSite, bareReturnedArrowSyntax, bareReturnedArrow } = bindStrictReturnedArrows({
    K, file, checker, source, typeContext, origins, duplicateDiagnostics, containsOpaque,
    strictIdentifier, strictSyntax, bareReturnMode, returnedConditionalMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const { strictExpression } = bindStrictExpressions({
    K, file, checker, duplicateDiagnostics, mark, checkpoint, rollback, containsOpaque,
    strictIdentifier, strictOperator, strictPrefix, strictRootKind, strictSimpleReceiver, strictSyntax,
    strictDefaultReferences, returnedArrowConditionalSite, overloadConditionSite, directElseIfSite,
    expressionMode, returnedConditionalMode, overloadConditionMode, defaultMode,
    strictExpressions, strictDefaults, strictReturnedConditionals, strictOverloadConditions,
    strictDirectElseIfConditions, expressionSyntaxLeaves,
    get expr() { return expr; },
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const { predicateInstanceofSite } = bindStrictPredicates({
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, containsOpaque,
    recoveredAmbiguousReference, strictIdentifier, overloadHeaderModels, predicatePriorRoots, predicateInstanceofMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const { strictUnbracedThenSite, strictBooleanGuardSites, strictCompoundBooleanReturnSite } = bindStrictGuards({
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, duplicateDiagnostics,
    containsOpaque, strictIdentifier, strictSimpleReceiver, structurallyDiagnosedHeader, strictExpressions,
    unbracedThenMode, booleanGuardMode, compoundBooleanReturnMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const {
    strictOverloadGuardSite, strictOverloadReturnSite, strictOverloadAssignmentSite, strictOverloadArrowArgumentSite,
  } = bindStrictOverloadSites({
    K, file, checker, diagnostics, source, origins, diagnosedName, duplicateDiagnostics, containsOpaque,
    recoveredAmbiguousReference, strictIdentifier, inDeclarationHeader, structurallyDiagnosedHeader,
    overloadGroup, overloadConditionSite, overloadHeaderModels, guardPriorRoots, strictOverloadConditions,
    overloadGuardMode, overloadReturnMode, overloadAssignmentMode, overloadArrowArgumentMode,
    overloadConditionMode, overloadConditionSuffixMode, overloadBareCallMode, overloadBareCallHeadMode, unbracedThenMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const {
    exactElseChildBlock, exactElseChildSite, directElseChildStructure, stageNativeBinaryGroup, ordinaryDirectElseChildren,
  } = bindStrictElseChildren({
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, containsOpaque,
    strictIdentifier, structurallyDiagnosedHeader, competingGlobal, exactLibrarySymbol, strictExpressions,
    arrayLengthElseMode, cleanComparatorChainMode, directElseChainMode, directElseComparatorMode,
    expressionMode, genericForOfComparatorMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const { strictBareBitwiseSelfAssignmentSite, strictWhileConditionSites } = bindStrictLoops({
    K, file, checker, diagnostics, origins, bindingNames, diagnosedName, duplicateDiagnostics,
    containsOpaque, strictIdentifier, structurallyDiagnosedHeader, strictExpressions, exactElseChildBlock,
    bareBitwiseSelfAssignmentMode, bareBitwiseInitializerMode, whileConditionMode, inclusiveWhileMode, expressionMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const { returnedListGroupingSite } = bindStrictListGrouping({
    K, file, checker, diagnostics, origins, diagnosedName, containsOpaque, strictIdentifier,
    structurallyDiagnosedHeader, competingGlobal, exactLibrarySymbol,
    exactElseChildBlock, exactElseChildSite, stageNativeBinaryGroup, returnedListGroupingMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const {
    strictGenericRestBlockArrowSite, strictTypedDefaultBlockArrowSite,
    strictRestValidatorArrowSite, strictGenericConditionalReturnSite,
  } = bindStrictBlockArrows({
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, containsOpaque,
    strictIdentifier, structurallyDiagnosedHeader,
    genericRestBlockArrowMode, genericRestBlockUnaryOperandMode, genericRestBlockCompoundConditionMode,
    typedDefaultBlockArrowMode, constructorAssertionArgumentMode, blockInstanceofInitializerMode,
    blockCompoundConditionMode, restValidatorArrowMode, genericConditionalReturnMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  // LIRA-196: prove the actual ordinary direct const initializer. A
  // private candidate removes its outer wrapper only; the ordinary body
  // emitter and all existing specialized arrow lanes are unchanged.
  // LIRA-211: prove the existing shared expression and all earlier immutable
  // primitive dependencies before constructing the same native grouped nodes
  // as LIRA-193. Never perturb lexical records during tentative proof.
  const { strictPrimitiveExpressionSites } = bindStrictPrimitiveSites({
    K, file, checker, diagnostics, source, origins, scopeNames, mark, containsOpaque, diagnosedName,
    strictIdentifier, strictOperator, strictPrefix, expressionSyntaxLeaves,
    topLevelBinaryInitializerMode, topLevelConditionalInitializerMode, topLevelUnaryInitializerMode,
    rawTemplateMode, ordinaryBlockArrowMode, ordinaryExpressionArrowBodyMode, ordinaryExpressionArrowMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const {
    strictOrdinaryExpressionArrowSite, strictObjectRecordArrowSite, strictObjectPredicateArrowSite,
  } = bindStrictCallArrows({
    K, file, checker, diagnostics, source, typeContext, origins, diagnosedName, containsOpaque,
    strictIdentifier, structurallyDiagnosedHeader,
    ordinaryExpressionArrowMode, objectRecordArrowMode, objectPredicateArrowMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const { strictComparatorArrowSite, strictEachArrowSite } = bindStrictCallbackArrows({
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, duplicateDiagnostics,
    containsOpaque, strictIdentifier, structurallyDiagnosedHeader, inDeclarationHeader,
    overloadGroup, strictOverloadConditions,
    comparatorArrowMode, eachArrowMode, overloadConditionMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  const { strictNestedCallbackBinderSites, strictConstructorBinderType } = bindStrictNestedBinders({
    K, file, checker, diagnostics, typeContext, origins, diagnosedName, duplicateDiagnostics, containsOpaque,
    strictIdentifier, inDeclarationHeader, structurallyDiagnosedHeader, typeSyntaxLeaves,
    strictNestedCallbackBinders, strictConstructorBinders, nestedCallbackBinderMode, constructorBinderMode,
  });
  return {
    strictIdentifier, structurallyDiagnosedHeader, directElseIfArmFlags, strictExpression, predicateInstanceofSite,
    bareReturnedArrowSyntax, bareReturnedArrow, strictUnbracedThenSite, strictOverloadGuardSite, strictOverloadReturnSite,
    strictOverloadAssignmentSite, strictOverloadArrowArgumentSite, strictBooleanGuardSites, strictCompoundBooleanReturnSite,
    strictBareBitwiseSelfAssignmentSite, strictWhileConditionSites, directElseChildStructure, returnedListGroupingSite,
    ordinaryDirectElseChildren, strictGenericRestBlockArrowSite, strictTypedDefaultBlockArrowSite, strictRestValidatorArrowSite,
    strictGenericConditionalReturnSite, strictPrimitiveExpressionSites, strictOrdinaryExpressionArrowSite,
    strictObjectRecordArrowSite, strictObjectPredicateArrowSite, strictComparatorArrowSite, strictEachArrowSite,
    strictNestedCallbackBinderSites, strictConstructorBinderType,
  };
}
