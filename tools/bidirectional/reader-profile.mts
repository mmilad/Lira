// Resolve caller read-mode options into one typed profile for analyze().
// Defaults match the previous analyze() signature exactly.
import {
  mixedRuntimeDefaultImportReadMode, nativeAnyCatchReadMode, nativeAsyncGeneratorReadMode, nativeBigintReadMode, nativeCatchPatternReadMode, nativeClassExtendsReadMode, nativeClassImplementsReadMode, nativeCommaReadMode,
  nativeConstGenericReadMode, nativeDefaultClassReadMode, nativeDefaultFunctionReadMode, nativeDestructuringAssignReadMode, nativeDoWhileReadMode, nativeForAwaitReadMode, nativeForInReadMode, nativeInstantiationReadMode,
  nativeMemberSwitchReadMode, nativeRegexReadMode, nativeStringSwitchReadMode, nativeSwitchReadMode, nativeUnknownCatchReadMode, nativeVoidReadMode, runtimeDefaultImportReadMode, sideEffectImportReadMode,
  signedClauseReadMode, signedLiteralReadMode, strictArrayLengthElseReadMode, strictBareBitwiseInitializerReadMode, strictBareBitwiseSelfAssignmentReadMode, strictBareReturnedArrowReadMode, strictBinderReadMode, strictBlockCompoundConditionReadMode,
  strictBlockInstanceofInitializerReadMode, strictBooleanGuardReadMode, strictCleanComparatorChainReadMode, strictComparatorArrowReadMode, strictCompoundBooleanReturnReadMode, strictConstructorAssertionArgumentReadMode, strictConstructorBinderReadMode, strictDefaultExpressionReadMode,
  strictDirectElseChainReadMode, strictDirectElseChildReadMode, strictDirectElseComparatorReadMode, strictDirectElseIfArmsReadMode, strictDirectElseIfReadMode, strictEachArrowReadMode, strictExpressionReadMode, strictGenericConditionalReturnReadMode,
  strictGenericForOfComparatorReadMode, strictGenericRestBlockArrowReadMode, strictGenericRestBlockCompoundConditionReadMode, strictGenericRestBlockUnaryOperandReadMode, strictInclusiveWhileReadMode, strictLexicalBlockReadMode, strictNestedCallbackBinderReadMode, strictObjectPredicateArrowReadMode,
  strictObjectRecordArrowReadMode, strictOrdinaryBlockArrowReadMode, strictOrdinaryExpressionArrowBodyReadMode, strictOrdinaryExpressionArrowReadMode, strictOverloadArrowArgumentReadMode, strictOverloadAssignmentReadMode, strictOverloadBareCallHeadReadMode, strictOverloadBareCallReadMode,
  strictOverloadConditionReadMode, strictOverloadConditionSuffixReadMode, strictOverloadGuardReadMode, strictOverloadReturnReadMode, strictPredicateInstanceofReadMode, strictRawTemplateReadMode, strictRestValidatorArrowReadMode, strictReturnedArrowConditionalReadMode,
  strictReturnedListGroupingReadMode, strictTopLevelBinaryInitializerReadMode, strictTopLevelConditionalInitializerReadMode, strictTopLevelUnaryInitializerReadMode, strictTypedDefaultBlockArrowReadMode, strictUnbracedThenReadMode, strictWhileConditionReadMode, typedReceiverReadMode
} from "./native-projections.mjs";

export {
  strictCleanComparatorChainProfile,
  strictReturnedListGroupingProfile,
  strictBareBitwiseSelfAssignmentProfile,
  strictArrayLengthElseProfile,
  strictGenericForOfComparatorProfile,
  strictBareBitwiseInitializerProfile,
  strictInclusiveWhileProfile,
  strictDirectElseComparatorProfile,
  strictBinderProfile,
  strictConstructorBinderProfile,
  strictNestedCallbackBinderProfile,
  strictExpressionProfile,
  strictTopLevelBinaryInitializerProfile,
  strictTopLevelConditionalInitializerProfile,
  strictTopLevelUnaryInitializerProfile,
  strictRawTemplateProfile,
  strictDefaultExpressionProfile,
  strictBareReturnedArrowProfile,
  strictReturnedArrowConditionalProfile,
  strictUnbracedThenProfile,
  strictOverloadConditionProfile,
  strictOverloadReturnProfile,
  strictOverloadAssignmentProfile,
  strictOverloadArrowArgumentProfile,
  strictOverloadBareCallProfile,
  strictDirectElseIfProfile,
  strictDirectElseIfArmsProfile,
  strictPredicateInstanceofProfile,
  strictOverloadGuardProfile,
  strictEachArrowProfile,
  strictBooleanGuardProfile,
  strictCompoundBooleanReturnProfile,
  strictWhileConditionProfile,
  strictComparatorArrowProfile,
  strictObjectPredicateArrowProfile,
  strictObjectRecordArrowProfile,
  strictGenericConditionalReturnProfile,
  strictRestValidatorArrowProfile,
  strictTypedDefaultBlockArrowProfile,
  strictConstructorAssertionArgumentProfile,
  strictBlockInstanceofInitializerProfile,
  strictBlockCompoundConditionProfile,
  strictGenericRestBlockArrowProfile,
  strictGenericRestBlockUnaryOperandProfile,
  strictGenericRestBlockCompoundConditionProfile,
  strictDirectElseChildProfile,
  strictDirectElseChainProfile,
  strictOrdinaryExpressionArrowProfile,
  strictOrdinaryBlockArrowProfile,
  strictOrdinaryExpressionArrowBodyProfile
} from "./native-projections.mjs";


export interface ReaderProfile {
  externals: boolean;
  sourceTrivia: "preserve" | undefined;
  sideEffectImports: boolean;
  binderMode: boolean;
  constructorBinderMode: boolean;
  nestedCallbackBinderMode: boolean;
  expressionMode: boolean;
  topLevelBinaryInitializerMode: boolean;
  topLevelConditionalInitializerMode: boolean;
  topLevelUnaryInitializerMode: boolean;
  rawTemplateMode: boolean;
  defaultMode: boolean;
  bareReturnMode: boolean;
  returnedConditionalMode: boolean;
  unbracedThenMode: boolean;
  overloadConditionMode: boolean;
  overloadReturnMode: boolean;
  overloadAssignmentMode: boolean;
  overloadArrowArgumentMode: boolean;
  overloadConditionSuffixMode: boolean;
  overloadBareCallMode: boolean;
  overloadBareCallHeadMode: boolean;
  directElseIfMode: boolean;
  directElseIfArmsMode: boolean;
  predicateInstanceofMode: boolean;
  overloadGuardMode: boolean;
  eachArrowMode: boolean;
  booleanGuardMode: boolean;
  compoundBooleanReturnMode: boolean;
  bareBitwiseSelfAssignmentMode: boolean;
  bareBitwiseInitializerMode: boolean;
  inclusiveWhileMode: boolean;
  whileConditionMode: boolean;
  comparatorArrowMode: boolean;
  objectPredicateArrowMode: boolean;
  objectRecordArrowMode: boolean;
  genericConditionalReturnMode: boolean;
  restValidatorArrowMode: boolean;
  typedDefaultBlockArrowMode: boolean;
  constructorAssertionArgumentMode: boolean;
  blockInstanceofInitializerMode: boolean;
  blockCompoundConditionMode: boolean;
  genericRestBlockArrowMode: boolean;
  genericRestBlockUnaryOperandMode: boolean;
  genericRestBlockCompoundConditionMode: boolean;
  directElseChildMode: boolean;
  cleanComparatorChainMode: boolean;
  returnedListGroupingMode: boolean;
  arrayLengthElseMode: boolean;
  genericForOfComparatorMode: boolean;
  directElseComparatorMode: boolean;
  directElseChainMode: boolean;
  ordinaryExpressionArrowMode: boolean;
  lexicalBlockMode: boolean;
  ordinaryBlockArrowMode: boolean;
  ordinaryExpressionArrowBodyMode: boolean;
  runtimeDefaultImportMode: boolean;
  mixedRuntimeDefaultImportMode: boolean;
  nativeClassExtendsMode: boolean;
  nativeClassImplementsMode: boolean;
  nativeUnknownCatchMode: boolean;
  nativeAnyCatchMode: boolean;
  nativeCatchPatternMode: boolean;
  nativeSwitchMode: boolean;
  nativeStringSwitchMode: boolean;
  nativeMemberSwitchMode: boolean;
  nativeForInMode: boolean;
  nativeDoWhileMode: boolean;
  nativeForAwaitMode: boolean;
  nativeDefaultFunctionMode: boolean;
  nativeDefaultClassMode: boolean;
  nativeConstGenericMode: boolean;
  nativeInstantiationMode: boolean;
  nativeDestructuringAssignMode: boolean;
  nativeAsyncGeneratorMode: boolean;
  signedMode: boolean;
  signedClauseMode: boolean;
  typedReceivers: boolean;
  nativeVoid: boolean;
  nativeComma: boolean;
  nativeBigint: boolean;
  nativeRegex: boolean;
}

export function resolveReaderProfile(options: Record<PropertyKey, unknown> = {}): ReaderProfile {
  const sourceTrivia = options.sourceTrivia as "preserve" | undefined;
  return {
    externals: (options.externals as boolean | undefined) ?? false,
    sourceTrivia,
    sideEffectImports: (options[sideEffectImportReadMode] as boolean | undefined) ?? (true),
    binderMode: (options[strictBinderReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    constructorBinderMode: (options[strictConstructorBinderReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    nestedCallbackBinderMode: (options[strictNestedCallbackBinderReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    expressionMode: (options[strictExpressionReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    topLevelBinaryInitializerMode: (options[strictTopLevelBinaryInitializerReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    topLevelConditionalInitializerMode: (options[strictTopLevelConditionalInitializerReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    topLevelUnaryInitializerMode: (options[strictTopLevelUnaryInitializerReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    rawTemplateMode: (options[strictRawTemplateReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    defaultMode: (options[strictDefaultExpressionReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    bareReturnMode: (options[strictBareReturnedArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    returnedConditionalMode: (options[strictReturnedArrowConditionalReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    unbracedThenMode: (options[strictUnbracedThenReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    overloadConditionMode: (options[strictOverloadConditionReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    overloadReturnMode: (options[strictOverloadReturnReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    overloadAssignmentMode: (options[strictOverloadAssignmentReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    overloadArrowArgumentMode: (options[strictOverloadArrowArgumentReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    overloadConditionSuffixMode: (options[strictOverloadConditionSuffixReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    overloadBareCallMode: (options[strictOverloadBareCallReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    overloadBareCallHeadMode: (options[strictOverloadBareCallHeadReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    directElseIfMode: (options[strictDirectElseIfReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    directElseIfArmsMode: (options[strictDirectElseIfArmsReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    predicateInstanceofMode: (options[strictPredicateInstanceofReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    overloadGuardMode: (options[strictOverloadGuardReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    eachArrowMode: (options[strictEachArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    booleanGuardMode: (options[strictBooleanGuardReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    compoundBooleanReturnMode: (options[strictCompoundBooleanReturnReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    bareBitwiseSelfAssignmentMode: (options[strictBareBitwiseSelfAssignmentReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    bareBitwiseInitializerMode: (options[strictBareBitwiseInitializerReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    inclusiveWhileMode: (options[strictInclusiveWhileReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    whileConditionMode: (options[strictWhileConditionReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    comparatorArrowMode: (options[strictComparatorArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    objectPredicateArrowMode: (options[strictObjectPredicateArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    objectRecordArrowMode: (options[strictObjectRecordArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    genericConditionalReturnMode: (options[strictGenericConditionalReturnReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    restValidatorArrowMode: (options[strictRestValidatorArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    typedDefaultBlockArrowMode: (options[strictTypedDefaultBlockArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    constructorAssertionArgumentMode: (options[strictConstructorAssertionArgumentReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    blockInstanceofInitializerMode: (options[strictBlockInstanceofInitializerReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    blockCompoundConditionMode: (options[strictBlockCompoundConditionReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    genericRestBlockArrowMode: (options[strictGenericRestBlockArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    genericRestBlockUnaryOperandMode: (options[strictGenericRestBlockUnaryOperandReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    genericRestBlockCompoundConditionMode: (options[strictGenericRestBlockCompoundConditionReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    directElseChildMode: (options[strictDirectElseChildReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    cleanComparatorChainMode: (options[strictCleanComparatorChainReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    returnedListGroupingMode: (options[strictReturnedListGroupingReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    arrayLengthElseMode: (options[strictArrayLengthElseReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    genericForOfComparatorMode: (options[strictGenericForOfComparatorReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    directElseComparatorMode: (options[strictDirectElseComparatorReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    directElseChainMode: (options[strictDirectElseChainReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    ordinaryExpressionArrowMode: (options[strictOrdinaryExpressionArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    lexicalBlockMode: (options[strictLexicalBlockReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    ordinaryBlockArrowMode: (options[strictOrdinaryBlockArrowReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    ordinaryExpressionArrowBodyMode: (options[strictOrdinaryExpressionArrowBodyReadMode] as boolean | undefined) ?? (sourceTrivia==="preserve"),
    runtimeDefaultImportMode: (options[runtimeDefaultImportReadMode] as boolean | undefined) ?? (true),
    mixedRuntimeDefaultImportMode: (options[mixedRuntimeDefaultImportReadMode] as boolean | undefined) ?? (true),
    nativeClassExtendsMode: (options[nativeClassExtendsReadMode] as boolean | undefined) ?? (true),
    nativeClassImplementsMode: (options[nativeClassImplementsReadMode] as boolean | undefined) ?? (true),
    nativeUnknownCatchMode: (options[nativeUnknownCatchReadMode] as boolean | undefined) ?? (true),
    nativeAnyCatchMode: (options[nativeAnyCatchReadMode] as boolean | undefined) ?? (true),
    nativeCatchPatternMode: (options[nativeCatchPatternReadMode] as boolean | undefined) ?? (true),
    nativeSwitchMode: (options[nativeSwitchReadMode] as boolean | undefined) ?? (true),
    nativeStringSwitchMode: (options[nativeStringSwitchReadMode] as boolean | undefined) ?? (true),
    nativeMemberSwitchMode: (options[nativeMemberSwitchReadMode] as boolean | undefined) ?? (true),
    nativeForInMode: (options[nativeForInReadMode] as boolean | undefined) ?? (true),
    nativeDoWhileMode: (options[nativeDoWhileReadMode] as boolean | undefined) ?? (true),
    nativeForAwaitMode: (options[nativeForAwaitReadMode] as boolean | undefined) ?? (true),
    nativeDefaultFunctionMode: (options[nativeDefaultFunctionReadMode] as boolean | undefined) ?? (true),
    nativeDefaultClassMode: (options[nativeDefaultClassReadMode] as boolean | undefined) ?? (true),
    nativeConstGenericMode: (options[nativeConstGenericReadMode] as boolean | undefined) ?? (true),
    nativeInstantiationMode: (options[nativeInstantiationReadMode] as boolean | undefined) ?? (true),
    nativeDestructuringAssignMode: (options[nativeDestructuringAssignReadMode] as boolean | undefined) ?? (true),
    nativeAsyncGeneratorMode: (options[nativeAsyncGeneratorReadMode] as boolean | undefined) ?? (true),
    signedMode: (options[signedLiteralReadMode] as boolean | undefined) ?? (true),
    signedClauseMode: (options[signedClauseReadMode] as boolean | undefined) ?? (sourceTrivia===undefined),
    typedReceivers: (options[typedReceiverReadMode] as boolean | undefined) ?? true,
    nativeVoid: (options[nativeVoidReadMode] as boolean | undefined) ?? true,
    nativeComma: (options[nativeCommaReadMode] as boolean | undefined) ?? true,
    nativeBigint: (options[nativeBigintReadMode] as boolean | undefined) ?? true,
    nativeRegex: (options[nativeRegexReadMode] as boolean | undefined) ?? true,
  };
}
