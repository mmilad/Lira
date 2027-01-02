// Strict candidate admission, first profile group.
import { objectNode, contains, hasNativeSignedLiteral, signedLiteralReadMode, runtimeDefaultImportReadMode, hasRuntimeDefaultImport, mixedRuntimeDefaultImportReadMode, nativeDefaultFunctionReadMode, hasNativeDefaultFunction, nativeDefaultClassReadMode, hasNativeDefaultClass, nativeConstGenericReadMode, hasNativeConstGeneric, nativeInstantiationReadMode, hasNativeInstantiation, nativeClassExtendsReadMode, hasNativeClassExtends, nativeClassImplementsReadMode, hasNativeClassImplements, nativeUnknownCatchReadMode, hasNativeUnknownCatch, nativeAnyCatchReadMode, hasNativeAnyCatch, nativeCatchPatternReadMode, hasNativeCatchPattern, nativeSwitchReadMode, nativeStringSwitchReadMode, nativeMemberSwitchReadMode, hasNativeNumericSwitch, hasNativeStringSwitch, hasNativeMemberSwitch, nativeForInReadMode, hasNativeForIn, nativeForAwaitReadMode, hasNativeForAwait, nativeDoWhileReadMode, hasNativeDoWhile, nativeAsyncGeneratorReadMode, hasNativeAsyncGenerator, nativeDestructuringAssignReadMode, hasNativeDestructuringAssign, isMixedRuntimeDefaultImportShape, signedClauseReadMode, signedForClause, exactFields } from "./native-projection-shapes.mts";
import { hasTypedReceiver, hasSideEffectImport, sideEffectImportReadMode, strictBinderProfile, strictBinderReadMode, strictConstructorBinderProfile, strictConstructorBinderReadMode, strictNestedCallbackBinderProfile, strictNestedCallbackBinderReadMode, typedReceiverReadMode, nativeBigintReadMode, hasNativeBigint, nativeRegexReadMode, hasNativeRegex, nativeCommaReadMode, hasNativeComma, nativeVoidReadMode, hasNativeVoid } from "./native-projection-metadata.mts";

// The checked writer may emit these exact expressions without adding its
// usual opaque-expression parentheses. Only the private in-process candidate
// is branded; JSON shape and caller-provided syntax strings cannot opt in.
const strictExpressionCandidates=new WeakSet();
export function strictExpressionCandidate(text: any) {
  if(typeof text!=="string"||!text.trim())throw Error("Missing native grouped expression spelling");
  const candidate={kind:"opaque",language:"ts",syntax:"StrictGroupedExpression",text};
  strictExpressionCandidates.add(candidate);return candidate;
}
export const isStrictExpressionCandidate=(n: any) =>objectNode(n)&&strictExpressionCandidates.has(n);
export const strictExpressionProfile="authored-groups-v1";
export const strictExpressionReadMode=Symbol("checked native expression grouping reader");
export const strictTopLevelBinaryInitializerProfile="direct-top-level-binary-initializer-v1";
export const strictTopLevelBinaryInitializerReadMode=Symbol("checked top-level binary initializer grouping reader");
export const strictTopLevelConditionalInitializerProfile="direct-top-level-conditional-initializer-v1";
export const strictTopLevelConditionalInitializerReadMode=Symbol("checked top-level conditional initializer grouping reader");
export const strictTopLevelUnaryInitializerProfile="direct-top-level-unary-initializer-v1";
export const strictTopLevelUnaryInitializerReadMode=Symbol("checked top-level unary initializer grouping reader");
export const strictRawTemplateProfile="direct-top-level-raw-template-v1";
export const strictRawTemplateReadMode=Symbol("checked native raw template token reader");

// LIRA-194: prior v1 expression documents must not newly admit defaults.
export const strictDefaultExpressionProfile="authored-groups-defaults-v2";
export const strictDefaultExpressionReadMode=Symbol("checked native parameter default grouping reader");


// LIRA-222: a bare direct returned block arrow has no expression wrapper.
// Only the private checked statement candidate can request that spelling.
// Metadata remains on the semantic return, not on the structured lambda.
export const strictBareReturnedArrowProfile="bare-returned-block-arrow-v1";
export const strictBareReturnedArrowReadMode=Symbol("checked bare returned block arrow");
const bareReturnedArrowCandidates=new WeakSet();
export function strictBareReturnedArrowCandidate(value: any){
  if(!exactFields(value,["op","value","bareReturnedArrow"])||value.op!=="return"||value.bareReturnedArrow!==true||value.value?.kind!=="lambda"||value.value.receiver!=="lexical"||!Array.isArray(value.value.body)||Object.hasOwn(value.value,"expression")||Object.hasOwn(value.value,"typeParams"))throw Error("Invalid strict bare returned block arrow");
  const candidate={op:"return",value:value.value};
  bareReturnedArrowCandidates.add(candidate);return candidate;
}
export const isStrictBareReturnedArrowCandidate=(n: any) =>objectNode(n)&&bareReturnedArrowCandidates.has(n);


// LIRA-223: separate strict-only direct returned arrow conditional sites.
// Earlier expression and returned-arrow markers do not enable these sites.
export const strictReturnedArrowConditionalProfile="direct-conditional-sites-v1";
export const strictReturnedArrowConditionalReadMode=Symbol("checked direct returned arrow conditional sites");

// LIRA-215: overload implementation conditions are independent of old
// singleton expression profiles, including explicit grouped v3 documents.
export const strictOverloadConditionProfile="direct-overload-if-conditions-v1";
export const strictOverloadConditionReadMode=Symbol("checked direct overload implementation if conditions");

// LIRA-226: a separate formal-return branch under the independently
// checked overload condition. Older condition and then modes alone never
// request this new statement context.
export const strictOverloadReturnProfile="direct-overload-unbraced-return-v1";
export const strictOverloadReturnReadMode=Symbol("checked direct overload bare formal return");
// LIRA-227: only the marked outer RHS of a checked direct member set in
// the proven overload condition owner may bypass the ordinary wrapper.
export const strictOverloadAssignmentProfile="direct-overload-member-chain-v1";
export const strictOverloadAssignmentReadMode=Symbol("checked direct overload member-chain RHS");
export function strictBareAssignmentRhsCandidate(value: any){
  if(!exactFields(value,["kind","operator","target","right","text","bareAssignmentRhs"])||value.kind!=="ts.assignment_expression"||value.operator!=="="||value.bareAssignmentRhs!==true||value.target?.kind!=="member")throw Error("Invalid strict bare assignment RHS");
  return strictExpressionCandidate(value.text);
}


// LIRA-225: an exact no-else IfStatement with one supported direct then.
// This private brand preserves the statement shape, not arbitrary braces.
export const strictUnbracedThenProfile="unbraced-then-v1";
export const strictUnbracedThenReadMode=Symbol("checked native unbraced then statement");
export const unbracedThenCandidates=new WeakSet();
export function strictUnbracedThenCandidate(value: any){
  const child=value?.then?.[0];
  // LIRA-230: only the already privately branded arrow argument of the
  // exact library invoke may use the existing bare then writer. A generic
  // strict expression candidate or arbitrary invoke is not sufficient.
  const call=child?.value,receiver=call?.receiver,bareCall=child?.op==="ts.expression"&&exactFields(child,["op","value"])&&value.condition?.kind==="ref"&&call?.kind==="invoke"&&exactFields(call,["kind","receiver","name","args"])&&call.name==="forEach"&&call.args?.length===1&&bareArrowArgumentCandidates.has(call.args[0])&&receiver?.kind==="call"&&exactFields(receiver,["kind","callee","args"])&&receiver.callee?.kind==="member"&&receiver.callee.parts?.length===2&&receiver.callee.parts[0]==="Object"&&receiver.callee.parts[1]==="entries"&&receiver.args?.length===1&&receiver.args[0]?.kind==="ref";
  if(!exactFields(value,["op","condition","then","else","unbracedThen"])||value.op!=="if"||value.unbracedThen!==true||!value.condition||value.else!==null||!Array.isArray(value.then)||value.then.length!==1||!(child?.op==="return"&&child.value!=null||child?.op==="set"&&child.target?.kind==="index"&&child.value?.kind==="record"||bareCall))throw Error("Invalid strict unbraced then statement");
  const candidate={op:"if",condition:value.condition,then:value.then,else:null};
  unbracedThenCandidates.add(candidate);return candidate;
}
export const isStrictUnbracedThenCandidate=(n: any) =>objectNode(n)&&unbracedThenCandidates.has(n);

// LIRA-228: a proved direct bare lexical array-binding callback argument.
// Only checked reimport may request this narrowly branded arrow spelling.
export const strictOverloadArrowArgumentProfile="direct-overload-array-arrow-argument-v1";
export const strictOverloadArrowArgumentReadMode=Symbol("checked direct overload array arrow argument");
const bareArrowArgumentCandidates=new WeakSet();
export function strictBareArrowArgumentCandidate(value: any){
  if(!exactFields(value,["kind","receiver","params","returns","expression","bareArrowArgument","text"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareArrowArgument!==true||value.returns!==null||value.params?.length!==1||value.params[0]?.kind!=="ts.binding_parameter"||value.expression?.kind!=="call")throw Error("Invalid strict bare arrow argument");
  const candidate=strictExpressionCandidate(value.text);bareArrowArgumentCandidates.add(candidate);return candidate;
}

// LIRA-229: independent checked ordinary scalar condition suffix trivia.
// Earlier overload condition/assignment documents do not activate it.
export const strictOverloadConditionSuffixProfile="direct-overload-condition-suffix-v1";
export const strictOverloadConditionSuffixReadMode=Symbol("checked direct overload condition suffix trivia");

// LIRA-230: independent mode for the exact direct bare callback call then.
// Previous braced argument and unbraced return/set modes cannot admit it.
export const strictOverloadBareCallProfile="direct-overload-unbraced-arrow-call-v1";
export const strictOverloadBareCallReadMode=Symbol("checked direct overload bare callback call");

// LIRA-231: independent checked standalone ordinary line-comment head gap
// of the exact LIRA-230 bare callback call.
export const strictOverloadBareCallHeadProfile="direct-overload-bare-call-head-v1";
export const strictOverloadBareCallHeadReadMode=Symbol("checked direct overload bare call head trivia");

// STMT-02 packet 1: a distinct structure-only candidate. The existing
// specialized directElseIf lane and all ordinary else Blocks remain untouched.
export const strictDirectElseChildProfile="direct-else-child-v1";
export const strictDirectElseChildReadMode=Symbol("checked direct else child ownership");
// Consecutive direct edges are a separate profile, not an extension of the
// historical single-edge reader. Candidates still use the same private brand.
export const strictCleanComparatorChainProfile="clean-comparator-chain-v1";
export const strictCleanComparatorChainReadMode=Symbol("checked clean comparator chain reader");
export const strictReturnedListGroupingProfile="returned-list-slice-index-groups-v1";
export const strictReturnedListGroupingReadMode=Symbol("checked returned list grouping family");
export const strictArrayLengthElseProfile="direct-else-generic-array-length-v1";
export const strictArrayLengthElseReadMode=Symbol("checked direct generic array length else");
export const strictGenericForOfComparatorProfile="direct-else-generic-for-of-comparator-v1";
export const strictGenericForOfComparatorReadMode=Symbol("checked direct generic for-of comparator");
export const strictDirectElseComparatorProfile="direct-else-own-numeric-comparator-v1";
export const strictDirectElseComparatorReadMode=Symbol("checked direct else own numeric comparator");
export const strictDirectElseChainProfile="direct-else-chain-v1";
export const strictDirectElseChainReadMode=Symbol("checked consecutive direct else children");
export const hasDirectElseChainMetadata=(n: any) =>contains(n,(v: any) =>v?.op==="if"&&v.directElseChild===true&&v.else?.length===1&&v.else[0]?.directElseChild===true);
export function strictDirectElseChildCandidate(value: any){
  const inner=value?.else?.[0];
  if(!exactFields(value,["op","condition","then","else","directElseChild"])||value.op!=="if"||value.directElseChild!==true||!value.condition||!Array.isArray(value.then)||value.else?.length!==1||!exactFields(inner,["op","condition","then","else"])||inner.op!=="if"||!inner.condition||!Array.isArray(inner.then)||inner.else!==null&&!Array.isArray(inner.else))throw Error("Invalid strict direct else child");
  const candidate={op:"if",condition:value.condition,then:value.then,else:value.else};
  directElseIfCandidates.add(candidate);return candidate;
}

// LIRA-232: checked exact direct else-if ownership, not a generic brace unwrap.
export const strictDirectElseIfProfile="direct-else-if-v1";
export const strictDirectElseIfReadMode=Symbol("checked direct else-if ownership");
const directElseIfCandidates=new WeakSet();
// LIRA-233: flags on the checked outer only. The inner final-else brand
// is created from that private outer candidate, never from public metadata.
export const strictDirectElseIfArmsProfile="direct-else-if-bare-arms-v1";
export const strictDirectElseIfArmsReadMode=Symbol("checked direct else-if bare arms");
const bareElseIfThenCandidates=new WeakSet(),bareElseIfFinalElseCandidates=new WeakSet();
export const isStrictBareElseIfThenCandidate=(n: any) =>objectNode(n)&&bareElseIfThenCandidates.has(n);
export const isStrictBareElseIfFinalElseCandidate=(n: any) =>objectNode(n)&&bareElseIfFinalElseCandidates.has(n);
export function strictDirectElseIfCandidate(value: any){
  const inner=value?.else?.[0];
  const bareThen=Object.hasOwn(value??{},"bareElseIfThen"),bareFinal=Object.hasOwn(value??{},"bareElseIfFinalElse");
  if(bareThen&&value.bareElseIfThen!==true||bareFinal&&value.bareElseIfFinalElse!==true||!exactFields(value,["op","condition","then","else","directElseIf",...(bareThen?["bareElseIfThen"]:[]),...(bareFinal?["bareElseIfFinalElse"]:[])])||value.op!=="if"||value.directElseIf!==true||!value.condition||value.then?.length!==1||value.then[0]?.op!=="call"||value.else?.length!==1||!exactFields(inner,["op","condition","then","else"])||inner.op!=="if"||!isStrictExpressionCandidate(inner.condition)||inner.then?.length!==1||inner.then[0]?.op!=="call"||inner.else?.length!==1||inner.else[0]?.op!=="set"||inner.else[0].target?.kind!=="index")throw Error("Invalid strict direct else-if");
  const candidate={op:"if",condition:value.condition,then:value.then,else:value.else};
  directElseIfCandidates.add(candidate);
  if(bareThen)bareElseIfThenCandidates.add(candidate);
  if(bareFinal)bareElseIfFinalElseCandidates.add(inner);
  return candidate;
}
export const isStrictDirectElseIfCandidate=(n: any) =>objectNode(n)&&directElseIfCandidates.has(n);

// LIRA-234: exact marked bare instanceof in one proved predicate return.
// The private grouped-expression projection writes its native spelling only
// after exact full-context compiler re-import, not general type-test syntax.
export const strictPredicateInstanceofProfile="direct-predicate-instanceof-v1";
export const strictPredicateInstanceofReadMode=Symbol("checked predicate return instanceof");
export function strictPredicateInstanceofCandidate(value: any){
  if(!exactFields(value,["kind","left","right","operator","text","barePredicateInstanceof"])||value.kind!=="ts.instanceof"||value.barePredicateInstanceof!==true||value.operator!=="instanceof"||typeof value.text!=="string"||!value.text.trim()||!exactFields(value.left,["kind","name"])||value.left.kind!=="ref"||typeof value.left.name!=="string"||!exactFields(value.right,["kind","name"])||value.right.kind!=="ref"||!["Map","Set"].includes(value.right.name))throw Error("Invalid strict predicate instanceof");
  return strictExpressionCandidate(value.text);
}

// LIRA-235: privately marked exact overload guard facets.
