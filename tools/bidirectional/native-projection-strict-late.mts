// Strict candidate admission, later profile group.
import { hasNativeAnyCatch, hasNativeAsyncGenerator, hasNativeCatchPattern, hasNativeClassExtends, hasNativeClassImplements, hasNativeConstGeneric, hasNativeDefaultClass, hasNativeDefaultFunction, hasNativeDestructuringAssign, hasNativeDoWhile, hasNativeForAwait, hasNativeForIn, hasNativeInstantiation, hasNativeMemberSwitch, hasNativeNumericSwitch, hasNativeSignedLiteral, hasNativeStringSwitch, hasNativeUnknownCatch, hasRuntimeDefaultImport, isMixedRuntimeDefaultImportShape, mixedRuntimeDefaultImportReadMode, nativeAnyCatchReadMode, nativeAsyncGeneratorReadMode, nativeCatchPatternReadMode, nativeClassExtendsReadMode, nativeClassImplementsReadMode, nativeConstGenericReadMode, nativeDefaultClassReadMode, nativeDefaultFunctionReadMode, nativeDestructuringAssignReadMode, nativeDoWhileReadMode, nativeForAwaitReadMode, nativeForInReadMode, nativeInstantiationReadMode, nativeMemberSwitchReadMode, nativeStringSwitchReadMode, nativeSwitchReadMode, nativeUnknownCatchReadMode, runtimeDefaultImportReadMode, signedClauseReadMode, signedForClause, signedLiteralReadMode } from "./native-projection-shapes.mts";
import { hasNativeBigint, hasNativeComma, hasNativeRegex, hasNativeVoid, hasSideEffectImport, hasTypedReceiver, nativeBigintReadMode, nativeCommaReadMode, nativeRegexReadMode, nativeVoidReadMode, sideEffectImportReadMode, strictBinderProfile, strictBinderReadMode, strictConstructorBinderProfile, strictConstructorBinderReadMode, strictNestedCallbackBinderProfile, strictNestedCallbackBinderReadMode, typedReceiverReadMode } from "./native-projection-metadata.mts";
import { strictArrayLengthElseProfile, strictArrayLengthElseReadMode, strictBareReturnedArrowProfile, strictBareReturnedArrowReadMode, strictCleanComparatorChainProfile, strictCleanComparatorChainReadMode, strictDefaultExpressionProfile, strictDefaultExpressionReadMode, strictDirectElseChainProfile, strictDirectElseChainReadMode, strictDirectElseChildProfile, strictDirectElseChildReadMode, strictDirectElseComparatorProfile, strictDirectElseComparatorReadMode, strictDirectElseIfArmsProfile, strictDirectElseIfArmsReadMode, strictDirectElseIfProfile, strictDirectElseIfReadMode, strictExpressionProfile, strictExpressionReadMode, strictGenericForOfComparatorProfile, strictGenericForOfComparatorReadMode, strictOverloadArrowArgumentProfile, strictOverloadArrowArgumentReadMode, strictOverloadAssignmentProfile, strictOverloadAssignmentReadMode, strictOverloadBareCallHeadProfile, strictOverloadBareCallHeadReadMode, strictOverloadBareCallProfile, strictOverloadBareCallReadMode, strictOverloadConditionProfile, strictOverloadConditionReadMode, strictOverloadConditionSuffixProfile, strictOverloadConditionSuffixReadMode, strictOverloadReturnProfile, strictOverloadReturnReadMode, strictPredicateInstanceofProfile, strictPredicateInstanceofReadMode, strictRawTemplateProfile, strictRawTemplateReadMode, strictReturnedArrowConditionalProfile, strictReturnedArrowConditionalReadMode, strictReturnedListGroupingProfile, strictReturnedListGroupingReadMode, strictTopLevelBinaryInitializerProfile, strictTopLevelBinaryInitializerReadMode, strictTopLevelConditionalInitializerProfile, strictTopLevelConditionalInitializerReadMode, strictTopLevelUnaryInitializerProfile, strictTopLevelUnaryInitializerReadMode, strictUnbracedThenProfile, strictUnbracedThenReadMode } from "./native-projection-strict-early.mts";
import { objectNode, contains, exactFields } from "./native-projection-shapes.mts";
import { objectPredicateArrowFlags, genericConditionalReturnFlags, restValidatorArrowFlags, isConstructorAssertionArgumentMetadata, hasConstructorAssertionArgumentMetadata, isBlockInstanceofInitializerMetadata, hasBlockInstanceofInitializerMetadata, isBlockCompoundConditionMetadata, hasBlockCompoundConditionMetadata, isGenericRestBlockUnaryOperandMetadata, hasGenericRestBlockUnaryOperandMetadata, isGenericRestBlockAndConditionMetadata, isGenericRestBlockInOperandMetadata, hasGenericRestBlockCompoundConditionMetadata } from "./native-projection-metadata.mts";
import { strictExpressionCandidate, isStrictExpressionCandidate, unbracedThenCandidates } from "./native-projection-strict-early.mts";

export const strictOverloadGuardProfile="direct-overload-guard-v1";
export const strictOverloadGuardReadMode=Symbol("checked direct overload guard");
const bareOverloadGuardConditions=new WeakSet();
export function strictOverloadGuardConditionCandidate(value: any){
  const c=value?.expr;
  if(!exactFields(value,["kind","op","expr","bareOverloadGuardCondition","operator","text"])||value.kind!=="unary"||value.op!=="not"||value.bareOverloadGuardCondition!==true||value.operator!=="!"||typeof value.text!=="string"||!value.text.trim()||!exactFields(c,["kind","callee","args"])||c.kind!=="call"||c.callee?.kind!=="ref"||c.args?.length!==1||c.args[0]?.kind!=="ref")throw Error("Invalid strict overload guard condition");
  const candidate=strictExpressionCandidate(value.text);bareOverloadGuardConditions.add(candidate);return candidate;
}
export function strictOverloadGuardThenCandidate(value: any){
  const c=value?.condition,child=value?.then?.[0];
  if(!exactFields(value,["op","condition","then","else","bareOverloadGuardThen"])||value.op!=="if"||value.bareOverloadGuardThen!==true||value.else!==null||value.then?.length!==1||!(bareOverloadGuardConditions.has(c)||c?.kind==="unary"&&c.op==="not"&&c.expr?.kind==="call")||!exactFields(child,["op","callee","args"])||child.op!=="call"||child.callee?.kind!=="ref"||child.args?.length!==2||child.args[0]?.kind!=="literal"||child.args[0].type!=="number"||child.args[1]?.kind!=="ref")throw Error("Invalid strict overload guard then");
  const candidate={op:"if",condition:c,then:value.then,else:null};unbracedThenCandidates.add(candidate);return candidate;
}

// LIRA-236: separate checked projection of direct each callback facets.
// The exact native arrow spelling is confined to its already modeled lambda.
export const strictEachArrowProfile="direct-each-arrow-v1";
export const strictEachArrowReadMode=Symbol("checked direct each arrow");
export function strictEachArrowCandidate(value: any){
  const block=Object.hasOwn(value,"body"),arg=Object.hasOwn(value,"bareEachArrowArgument"),param=Object.hasOwn(value,"bareEachArrowParameter");
  if(!exactFields(value,["kind","receiver","params","returns",block?"body":"expression","text","arrowToken",...(arg?["bareEachArrowArgument"]:[]),...(param?["bareEachArrowParameter"]:[])])||value.kind!=="lambda"||value.receiver!=="lexical"||value.returns!==null||(!arg&&!param)||arg&&value.bareEachArrowArgument!==true||param&&value.bareEachArrowParameter!==true||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>"||block&&value.params?.length!==1||!block&&(param||value.params?.length!==2))throw Error("Invalid strict each arrow");
  return strictExpressionCandidate(arg?value.text:"("+value.text+")");
}

// LIRA-237: exact direct ordinary boolean guard projections; no generic
// ASI or grouping rule. In particular do not insert a semicolon into the
// new bare-return lane, as that can activate an older strict reader.
export const strictBooleanGuardProfile="direct-boolean-guard-v1";
export const strictBooleanGuardReadMode=Symbol("checked direct ordinary boolean guard");
export function strictBooleanGuardConditionCandidate(value: any){
  const l=value?.left,r=value?.right;
  if(!exactFields(value,["kind","op","left","right","bareBooleanGuardCondition","operator","text"])||value.kind!=="binary"||value.op!=="or"||value.bareBooleanGuardCondition!==true||value.operator!=="||"||typeof value.text!=="string"||!value.text.trim()||!exactFields(l,["kind","op","expr","operator"])||l.kind!=="unary"||l.op!=="not"||l.operator!=="!"||l.expr?.kind!=="ref"||!exactFields(r,["kind","op","left","right","operator"])||r.kind!=="binary"||r.op!=="!="||r.operator!=="!=="||!exactFields(r.left,["kind","expr","operator"])||r.left.kind!=="ts.typeof"||r.left.operator!=="typeof"||r.left.expr?.kind!=="ref"||r.right?.kind!=="literal"||r.right.type!=="string"||r.right.value!=="object")throw Error("Invalid strict boolean guard condition");
  return strictExpressionCandidate(value.text);
}
export function strictBooleanGuardThenCandidate(value: any){
  const child=value?.then?.[0];
  if(!exactFields(value,["op","condition","then","else","bareBooleanGuardThen"])||value.op!=="if"||value.bareBooleanGuardThen!==true||value.else!==null||value.then?.length!==1||!isStrictExpressionCandidate(value.condition)||!exactFields(child,["op","value"])||child.op!=="return"||!exactFields(child.value,["kind","type","value"])||child.value.kind!=="literal"||child.value.type!=="boolean"||typeof child.value.value!=="boolean")throw Error("Invalid strict boolean guard then");
  const candidate={op:"if",condition:value.condition,then:[{op:"opaque",language:"ts",syntax:"ReturnStatement",text:"return "+String(child.value.value)}],else:null};
  unbracedThenCandidates.add(candidate);return candidate;
}

// LIRA-238: projection confined to exact checked final compound return.
export const strictCompoundBooleanReturnProfile="direct-compound-boolean-return-v1";
export const strictCompoundBooleanReturnReadMode=Symbol("checked direct compound boolean return");
export function strictCompoundBooleanReturnCandidate(value: any){
  if(!exactFields(value,["op","value","compoundBooleanReturn","text","groupOpen","groupClose"])||value.op!=="return"||value.compoundBooleanReturn!==true||value.value?.kind!=="binary"||!["and","or"].includes(value.value.op)||typeof value.text!=="string"||!value.text.startsWith("(")||!value.text.endsWith(")")||value.groupOpen!=="("||value.groupClose!==")")throw Error("Invalid strict compound boolean return");
  return {op:"return",value:strictExpressionCandidate(value.text)};
}

// LIRA-195: the existing checked grouped binary projection, used only
// by the independent, compiler-proved direct while condition profile.
export const strictWhileConditionProfile="direct-while-condition-v1";
export const strictWhileConditionReadMode=Symbol("checked direct while condition");
export const strictBareBitwiseSelfAssignmentProfile="direct-scalar-bitwise-self-assignment-v1";
export const strictBareBitwiseSelfAssignmentReadMode=Symbol("checked direct scalar bitwise self assignment");
export const strictBareBitwiseInitializerProfile="direct-inclusive-while-midpoint-v1";
export const strictBareBitwiseInitializerReadMode=Symbol("checked direct inclusive while midpoint initializer");
export const strictInclusiveWhileProfile="direct-inclusive-grouped-let-while-v1";
export const strictInclusiveWhileReadMode=Symbol("checked direct inclusive grouped-let while condition");
export const hasWhileConditionMetadata=(n: any,inclusive: any=false)=>contains(n,(v: any) =>objectNode(v)&&Object.hasOwn(v,"bareWhileCondition")&&(v.operator==="<=")===inclusive);

// LIRA-239: independent direct argument and unary operand facets, only
// the checked comparator callback site may use this spelling projection.
export const strictComparatorArrowProfile="direct-comparator-arrow-v1";
export const strictComparatorArrowReadMode=Symbol("checked direct comparator arrow");
export function strictComparatorArrowCandidate(value: any){
  const arg=Object.hasOwn(value,"bareComparatorArrowArgument"),operand=Object.hasOwn(value,"bareComparatorUnaryOperand"),body=value.expression;
  if(!exactFields(value,["kind","receiver","params","returns","expression","text","arrowToken",...(arg?["bareComparatorArrowArgument"]:[]),...(operand?["bareComparatorUnaryOperand"]:[])])||value.kind!=="lambda"||value.receiver!=="lexical"||value.returns!==null||value.params?.length!==2||(!arg&&!operand)||arg&&value.bareComparatorArrowArgument!==true||operand&&value.bareComparatorUnaryOperand!==true||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>"||!exactFields(body,["kind","op","expr",...(operand?["operator"]:[])])||body.kind!=="unary"||body.op!=="-"||operand&&body.operator!=="-"||body.expr?.kind!=="call"||body.expr.args?.length!==2)throw Error("Invalid strict comparator arrow");
  return strictExpressionCandidate(arg?value.text:"("+value.text+")");
}

// LIRA-240: preserve only the independently proved intrinsic predicate groups.
export const strictObjectPredicateArrowProfile="direct-object-predicate-arrow-v1";
export const strictObjectPredicateArrowReadMode=Symbol("checked direct object predicate arrow");
export function strictObjectPredicateArrowCandidate(value: any){
  const flags=objectPredicateArrowFlags.filter((k: any) =>Object.hasOwn(value,k)),m=value.expression;
  if(!exactFields(value,["kind","receiver","params","returns","expression","text","arrowToken",...flags])||value.kind!=="lambda"||value.receiver!=="lexical"||value.params?.length!==1||value.params[0]?.type?.kind!=="ts.unknown"||value.returns?.kind!=="ts.predicate"||value.returns.parameter!==value.params[0].name||value.returns.type?.kind!=="ts.object"||!flags.length||flags.some((k: any) =>value[k]!==true)||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>"||m?.kind!=="binary"||m.op!=="and"||m.operator!=="&&"||m.left?.kind!=="binary"||m.left.op!=="!="||m.left.operator!=="!=="||m.right?.kind!=="binary"||m.right.op!=="=="||m.right.operator!=="==="||m.right.left?.kind!=="ts.typeof"||m.right.left.operator!=="typeof")throw Error("Invalid strict object predicate arrow");
  return strictExpressionCandidate(value.bareObjectPredicateArrowInitializer?value.text:"("+value.text+")");
}

// LIRA-196: direct ordinary expression initializer, independently checked.
export const strictOrdinaryExpressionArrowProfile="direct-ordinary-expression-arrow-v1";
export const strictOrdinaryExpressionArrowReadMode=Symbol("checked direct ordinary expression arrow");
export const strictOrdinaryExpressionArrowBodyProfile="ordinary-expression-arrow-binary-body-v1";
export const strictOrdinaryExpressionArrowBodyReadMode=Symbol("checked ordinary expression arrow binary body");
const ordinaryExpressionArrowCandidates=new WeakSet();
export const isStrictOrdinaryExpressionArrowCandidate=(n: any) =>objectNode(n)&&ordinaryExpressionArrowCandidates.has(n);
export function strictOrdinaryExpressionArrowCandidate(value: any){
  if(!exactFields(value,["kind","receiver","params","returns","expression","bareOrdinaryExpressionArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.returns!==null||value.bareOrdinaryExpressionArrowInitializer!==true||!Array.isArray(value.params)||!value.params.every((p: any) =>exactFields(p,["name","type"])&&typeof p.name==="string"&&p.type!=null)||(!["literal","ref","call","binary"].includes(value.expression?.kind)&&!isStrictExpressionCandidate(value.expression)))throw Error("Invalid strict ordinary expression arrow");
  const {bareOrdinaryExpressionArrowInitializer,...candidate}=value;
  ordinaryExpressionArrowCandidates.add(candidate);return candidate;
}

// LIRA-256: independently checked ordinary direct lexical block initializer.
export const strictLexicalBlockProfile="ordinary-standalone-lexical-block-v1";
export const strictLexicalBlockReadMode=Symbol("checked ordinary standalone lexical block");
export const hasLexicalBlockMetadata=(n: any) =>contains(n,(v: any) =>v.op==="ts.lexical_block");
export const strictOrdinaryBlockArrowProfile="direct-ordinary-block-arrow-v1";
export const strictOrdinaryBlockArrowReadMode=Symbol("checked direct ordinary block arrow");
const ordinaryBlockArrowCandidates=new WeakSet();
export const isStrictOrdinaryBlockArrowCandidate=(n: any) =>objectNode(n)&&ordinaryBlockArrowCandidates.has(n);
export function strictOrdinaryBlockArrowCandidate(value: any){
  if(!exactFields(value,["kind","receiver","params","returns","body","bareOrdinaryBlockArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareOrdinaryBlockArrowInitializer!==true||![null,"number","string","boolean","void"].includes(value.returns)||!Array.isArray(value.params)||!value.params.every((p: any) =>exactFields(p,["name","type"])&&typeof p.name==="string"&&["number","string","boolean"].includes(p.type))||!Array.isArray(value.body)||!value.body.every((s: any) =>s?.op==="return"||s?.op==="define"&&s.kind==="constant"))throw Error("Invalid strict ordinary block arrow");
  const {bareOrdinaryBlockArrowInitializer,...candidate}=value;
  ordinaryBlockArrowCandidates.add(candidate);return candidate;
}

// LIRA-241: only the checked exact direct grouped-object-body initializer.
export const strictObjectRecordArrowProfile="direct-object-record-arrow-v1";
export const strictObjectRecordArrowReadMode=Symbol("checked direct object record arrow");
export function strictObjectRecordArrowCandidate(value: any){
  if(!exactFields(value,["kind","receiver","params","returns","expression","text","arrowToken","bareObjectRecordArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareObjectRecordArrowInitializer!==true||value.params?.length!==2||!value.params.every((p: any) =>p.default?.kind==="map"&&p.default.entries?.length===0)||value.returns?.kind!=="ts.generic"||value.returns.name!=="Required"||value.expression?.kind!=="record"||value.expression.fields?.length!==4||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>")throw Error("Invalid strict object record arrow");
  return strictExpressionCandidate(value.text);
}

// LIRA-242: private candidate for one exact checked conditional return.
export const strictGenericConditionalReturnProfile="direct-generic-conditional-return-v1";
export const strictGenericConditionalReturnReadMode=Symbol("checked direct generic conditional return");
export function strictGenericConditionalReturnCandidate(value: any){
  const flags=genericConditionalReturnFlags.filter((k: any) =>Object.hasOwn(value,k)),m=value.value;
  if(!exactFields(value,["op","value","text",...flags])||value.op!=="return"||!flags.length||flags.some((k: any) =>value[k]!==true)||typeof value.text!=="string"||!value.text.trim()||m?.kind!=="conditional"||m.questionToken!=="?"||m.colonToken!==":"||m.condition?.kind!=="binary"||m.condition.op!=="and"||m.condition.operator!=="&&"||m.condition.right?.operator!=="==="||m.else?.kind!=="ts.chain"||m.else.segments?.length!==1||m.else.segments[0].args?.length!==2||!m.else.segments[0].args.every((x: any) =>x.kind==="ts.nullish"&&x.operator==="??"))throw Error("Invalid strict generic conditional return");
  return {op:"return",value:strictExpressionCandidate(value.text)};
}

// LIRA-243: exact private projection for a surviving checked lexical rest-arrow.
export const strictRestValidatorArrowProfile="direct-rest-validator-arrow-v1";
export const strictRestValidatorArrowReadMode=Symbol("checked direct rest validator arrow");
export function strictRestValidatorArrowCandidate(value: any){
  const flags=restValidatorArrowFlags.filter((k: any) =>Object.hasOwn(value,k)),f=value.body?.[0],c=f?.body?.[0]?.condition;
  if(!exactFields(value,["kind","receiver","params","returns","body","text","arrowToken",...flags])||value.kind!=="lambda"||value.receiver!=="lexical"||value.params?.length!==1||value.params[0].rest!==true||value.returns?.kind!=="ts.generic"||value.returns.name!=="Partial"||value.body?.length!==2||f.op!=="for"||f.body?.length!==1||f.body[0].op!=="if"||f.body[0].else!==null||f.body[0].then?.length!==1||f.body[0].then[0].op!=="ts.throw"||value.body[1].op!=="return"||c?.kind!=="binary"||c.op!=="and"||c.operator!=="&&"||c.left?.op!=="or"||c.left.operator!=="||"||c.left.left?.op!=="not"||c.left.left.operator!=="!"||c.right?.op!=="!="||c.right.operator!=="!=="||!flags.length||flags.some((k: any) =>value[k]!==true)||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>")throw Error("Invalid strict rest validator arrow");
  return strictExpressionCandidate(value.bareRestValidatorInitializer?value.text:"("+value.text+")");
}

// LIRA-246: only the private checked structured candidate requests an
// outer bare arrow; the existing lambda body emitter is otherwise unchanged.
export const strictTypedDefaultBlockArrowProfile="direct-typed-default-block-arrow-v1";
export const strictTypedDefaultBlockArrowReadMode=Symbol("checked direct typed-default block arrow");
export const strictConstructorAssertionArgumentProfile="direct-constructor-assertion-argument-v1";
export const strictConstructorAssertionArgumentReadMode=Symbol("checked direct constructor assertion argument");
const constructorAssertionArgumentCandidates=new WeakSet();
export const isStrictConstructorAssertionArgumentCandidate=(n: any) =>objectNode(n)&&constructorAssertionArgumentCandidates.has(n);
export const strictBlockInstanceofInitializerProfile="direct-block-instanceof-initializer-v1";
export const strictBlockInstanceofInitializerReadMode=Symbol("checked direct block instanceof initializer");
const blockInstanceofInitializerCandidates=new WeakSet();
export const isStrictBlockInstanceofInitializerCandidate=(n: any) =>objectNode(n)&&blockInstanceofInitializerCandidates.has(n);
export const strictBlockCompoundConditionProfile="direct-block-compound-condition-v1";
export const strictBlockCompoundConditionReadMode=Symbol("checked direct block compound condition");
const blockCompoundConditionCandidates=new WeakSet();
export const isStrictBlockCompoundConditionCandidate=(n: any) =>objectNode(n)&&blockCompoundConditionCandidates.has(n);
const typedDefaultBlockArrowCandidates=new WeakSet();
export function strictTypedDefaultBlockArrowCandidate(value: any){
  if(!exactFields(value,["kind","receiver","params","returns","body","bareTypedDefaultBlockArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareTypedDefaultBlockArrowInitializer!==true||value.params?.length!==2||!value.params.every((p: any) =>p.default?.kind==="map"&&p.default.entries?.length===0&&typeof p.type==="string")||value.returns!==null||value.body?.length!==5||!value.body.slice(0,3).every((x: any) =>x.op==="define"&&x.kind==="constant")||value.body[3]?.op!=="ts.for_of"||value.body[4]?.op!=="return")throw Error("Invalid strict typed-default block arrow");
  const {bareTypedDefaultBlockArrowInitializer,...candidate}=value;
  // Only the two exact argument slots of this already checked outer
  // candidate can brand the assertion. Full checked reimport proves owner,
  // formal, signature and tokens again; raw metadata never brands a node.
  for(const [i,p]of [[0,0],[2,1]]){
    const ctor=candidate.body[i].init,arg=ctor?.args?.[0];
    if(!isConstructorAssertionArgumentMetadata(arg))continue;
    if(ctor.kind!=="ts.new"||ctor.parens!==true||ctor.typeArgs!==undefined||ctor.args.length!==1||ctor.target?.kind!=="member"||ctor.target.parts?.length!==2||ctor.target.parts[0]!=="globalThis"||ctor.target.parts[1]!=="Headers"||!exactFields(arg,["kind","expr","annotation","bareConstructorAssertionArgument"])||arg.kind!=="ts.as"||arg.bareConstructorAssertionArgument!==true||arg.expr?.kind!=="ref"||arg.expr.name!==candidate.params[p].name||arg.annotation?.type?.kind!=="ts.indexed"||arg.annotation.type.object!=="RequestInit"||arg.annotation.type.index?.kind!=="ts.literal"||arg.annotation.type.index.form!=="string"||!["'headers'",'"headers"'].includes(arg.annotation.type.index.text))throw Error("Invalid strict constructor assertion argument");
    const {bareConstructorAssertionArgument,...bare}=arg;constructorAssertionArgumentCandidates.add(bare);ctor.args[0]=bare;
  }
  if(hasConstructorAssertionArgumentMetadata(candidate))throw Error("Invalid strict constructor assertion argument owner");
  const decl=candidate.body[1],init=decl.init;
  if(isBlockInstanceofInitializerMetadata(init)){
    if(!exactFields(init,["kind","left","right","bareTypedDefaultBlockInstanceofInitializer"])||init.kind!=="ts.instanceof"||init.bareTypedDefaultBlockInstanceofInitializer!==true||init.left?.kind!=="ref"||init.left.name!==candidate.params[1].name||init.right?.kind!=="member"||init.right.parts?.length!==2||init.right.parts[0]!=="globalThis"||init.right.parts[1]!=="Headers")throw Error("Invalid strict block instanceof initializer");
    const {bareTypedDefaultBlockInstanceofInitializer,...bare}=init;blockInstanceofInitializerCandidates.add(bare);decl.init=bare;
  }
  if(hasBlockInstanceofInitializerMetadata(candidate))throw Error("Invalid strict block instanceof initializer owner");
  const loop=candidate.body[3],iff=loop.body?.[0],condition=iff?.condition,and=condition?.left;
  if(hasBlockCompoundConditionMetadata(candidate)){
    const parts=loop.pattern?.elements,valueName=parts?.[1]?.target?.name;
    const bin=(x: any,op: any)=>x?.kind==="binary"&&x.op===op;
    const ref=(x: any,name: any)=>typeof name==="string"&&x?.kind==="ref"&&x.name===name;
    if(loop.body?.length!==1||iff?.op!=="if"||loop.pattern?.kind!=="ts.array_pattern"||parts?.length!==2||parts[1]?.target?.kind!=="ts.binding_name"||!bin(condition,"or")||!bin(and,"and")||!ref(and.left,decl.name)||!bin(and.right,"==")||!bin(condition.right,"==")||!ref(and.right.left,valueName)||!ref(condition.right.left,valueName)||and.right.right?.kind!=="literal"||and.right.right.type!=="string"||and.right.right.value!=="undefined"||!ref(condition.right.right,"undefined"))throw Error("Invalid strict block compound condition owner");
    // Process nested exact sites first. The AND stays on the ordinary
    // writer route even when both comparisons and the outer OR are bare.
    for(const [owner,key]of [[and,"right"],[condition,"right"],[iff,"condition"]]){
      const x=owner[key];if(!isBlockCompoundConditionMetadata(x))continue;
      if(!exactFields(x,["kind","op","left","right","bareTypedDefaultBlockConditionGroup"])||x.bareTypedDefaultBlockConditionGroup!==true)throw Error("Invalid strict block compound condition facet");
      const {bareTypedDefaultBlockConditionGroup,...bare}=x;blockCompoundConditionCandidates.add(bare);owner[key]=bare;
    }
  }
  if(hasBlockCompoundConditionMetadata(candidate))throw Error("Invalid strict block compound condition site");
  typedDefaultBlockArrowCandidates.add(candidate);return candidate;
}
export const isStrictTypedDefaultBlockArrowCandidate=(n: any) =>objectNode(n)&&typedDefaultBlockArrowCandidates.has(n);

// Independent exact outer initializer candidate. Reimport of the full unit
// must establish the finite compiler/lexical owner again.
export const strictGenericRestBlockArrowProfile="direct-generic-rest-block-arrow-v1";
export const strictGenericRestBlockArrowReadMode=Symbol("checked direct generic rest block arrow");
export const strictGenericRestBlockUnaryOperandProfile="direct-generic-rest-block-unary-operand-v1";
export const strictGenericRestBlockUnaryOperandReadMode=Symbol("checked direct generic rest block unary operand");
const genericRestBlockUnaryOperandCandidates=new WeakSet();
export const isStrictGenericRestBlockUnaryOperandCandidate=(n: any) =>objectNode(n)&&genericRestBlockUnaryOperandCandidates.has(n);
export const strictGenericRestBlockCompoundConditionProfile="direct-generic-rest-block-compound-condition-v1";
export const strictGenericRestBlockCompoundConditionReadMode=Symbol("checked direct generic rest block compound condition");
const genericRestBlockAndCandidates=new WeakSet(),genericRestBlockInCandidates=new WeakSet();
export const isStrictGenericRestBlockAndConditionCandidate=(n: any) =>objectNode(n)&&genericRestBlockAndCandidates.has(n);
export const isStrictGenericRestBlockInOperandCandidate=(n: any) =>objectNode(n)&&genericRestBlockInCandidates.has(n);
const genericRestBlockArrowCandidates=new WeakSet();
export const isStrictGenericRestBlockArrowCandidate=(n: any) =>objectNode(n)&&genericRestBlockArrowCandidates.has(n);
export function strictGenericRestBlockArrowCandidate(value: any){
  if(!exactFields(value,["kind","receiver","params","returns","typeParams","body","bareGenericRestBlockArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareGenericRestBlockArrowInitializer!==true||value.params?.length!==1||value.params[0].rest!==true||value.typeParams?.length!==1||value.returns!==value.typeParams[0]||value.body?.length!==5||!value.body.slice(0,3).every((x: any) =>x.op==="define"&&x.kind==="variable")||value.body[3]?.op!=="for"||value.body[4]?.op!=="return")throw Error("Invalid strict generic rest block arrow");
  const {bareGenericRestBlockArrowInitializer,...candidate}=value;
  // Only the precise reset site under this checked owner can brand a
  // unary. Every field and compiler owner is verified again on reimport.
  const loop=candidate.body[3],outer=loop.body?.[0],reset=outer?.then?.[0],u=reset?.condition;
  if(isGenericRestBlockUnaryOperandMetadata(u)){
    const c=u.expr,acc=candidate.body[0].name;
    if(loop.body?.length!==1||outer?.op!=="if"||outer.then?.length!==2||reset?.op!=="if"||reset.else!==null||reset.then?.length!==1||!exactFields(u,["kind","op","expr","bareGenericRestBlockUnaryOperand"])||u.kind!=="unary"||u.op!=="not"||u.bareGenericRestBlockUnaryOperand!==true||!exactFields(c,["kind","callee","args"])||c.kind!=="call"||!exactFields(c.callee,["kind","parts"])||c.callee.kind!=="member"||c.callee.parts?.length!==2||c.callee.parts[0]!=="Array"||c.callee.parts[1]!=="isArray"||typeof acc!=="string"||c.args?.length!==1||!exactFields(c.args[0],["kind","name"])||c.args[0].kind!=="ref"||c.args[0].name!==acc)throw Error("Invalid strict generic rest block unary operand");
    const {bareGenericRestBlockUnaryOperand,...bare}=u;genericRestBlockUnaryOperandCandidates.add(bare);reset.condition=bare;
  }
  if(hasGenericRestBlockUnaryOperandMetadata(candidate))throw Error("Invalid strict generic rest block unary operand site");
  if(hasGenericRestBlockCompoundConditionMetadata(candidate)){
    const inner=outer?.else?.[0],pair=inner?.then?.[0],recursive=pair?.body?.[0],and=recursive?.condition,inc=and?.right,pat=pair?.pattern,parts=pat?.elements,k=parts?.[0]?.target?.name,v=parts?.[1]?.target?.name,acc=candidate.body[0].name,pred=inner?.condition?.callee?.name;
    const ref=(x: any,name: any)=>typeof name==="string"&&exactFields(x,["kind","name"])&&x.kind==="ref"&&x.name===name;
    if(loop.body?.length!==1||outer?.op!=="if"||outer.else?.length!==1||inner?.op!=="if"||inner.then?.length!==3||pair?.op!=="ts.for_of"||pair.mode!=="let"||pair.body?.length!==2||pat?.kind!=="ts.array_pattern"||parts?.length!==2||!parts.every((x: any) =>x.kind==="ts.binding_element"&&x.target?.kind==="ts.binding_name")||recursive?.op!=="if"||recursive.else!==null||recursive.then?.length!==1||and?.kind!=="binary"||and.op!=="and"||and.left?.kind!=="call"||!ref(and.left.callee,pred)||and.left.args?.length!==1||!ref(and.left.args[0],v)||inc?.kind!=="ts.in"||!ref(inc.left,k)||!ref(inc.right,acc))throw Error("Invalid strict generic rest block compound condition owner");
    if(isGenericRestBlockInOperandMetadata(inc)){
      if(!exactFields(inc,["kind","left","right","bareGenericRestBlockInOperand"])||inc.bareGenericRestBlockInOperand!==true)throw Error("Invalid strict generic rest block in operand");
      const {bareGenericRestBlockInOperand,...bare}=inc;genericRestBlockInCandidates.add(bare);and.right=bare;
    }
    if(isGenericRestBlockAndConditionMetadata(and)){
      if(!exactFields(and,["kind","op","left","right","bareGenericRestBlockAndCondition"])||and.bareGenericRestBlockAndCondition!==true)throw Error("Invalid strict generic rest block AND condition");
      const {bareGenericRestBlockAndCondition,...bare}=and;genericRestBlockAndCandidates.add(bare);recursive.condition=bare;
    }
  }
  if(hasGenericRestBlockCompoundConditionMetadata(candidate))throw Error("Invalid strict generic rest block compound condition site");
  genericRestBlockArrowCandidates.add(candidate);return candidate;
}

export function checkedTypeScriptReaderOptions(ir: any,base: any=false) {
  const options: any = {externals:!!ir.module.externals,[runtimeDefaultImportReadMode]:hasRuntimeDefaultImport(ir),[mixedRuntimeDefaultImportReadMode]:contains(ir,isMixedRuntimeDefaultImportShape),[nativeClassExtendsReadMode]:hasNativeClassExtends(ir),[nativeClassImplementsReadMode]:hasNativeClassImplements(ir),[nativeUnknownCatchReadMode]:hasNativeUnknownCatch(ir),[nativeAnyCatchReadMode]:hasNativeAnyCatch(ir),[nativeSwitchReadMode]:hasNativeNumericSwitch(ir),[nativeStringSwitchReadMode]:hasNativeStringSwitch(ir),[nativeMemberSwitchReadMode]:hasNativeMemberSwitch(ir),[nativeForInReadMode]:hasNativeForIn(ir),[nativeDoWhileReadMode]:hasNativeDoWhile(ir),[nativeForAwaitReadMode]:hasNativeForAwait(ir),[nativeDefaultFunctionReadMode]:hasNativeDefaultFunction(ir),[nativeDefaultClassReadMode]:hasNativeDefaultClass(ir),[nativeConstGenericReadMode]:hasNativeConstGeneric(ir),[nativeInstantiationReadMode]:hasNativeInstantiation(ir),[nativeDestructuringAssignReadMode]:hasNativeDestructuringAssign(ir),[nativeAsyncGeneratorReadMode]:hasNativeAsyncGenerator(ir),[signedLiteralReadMode]:hasNativeSignedLiteral(ir),[signedClauseReadMode]:!Object.hasOwn(ir.module,"tsTrivia")&&contains(ir,signedForClause)};
  options[typedReceiverReadMode] = hasTypedReceiver(ir);
  options[nativeVoidReadMode] = hasNativeVoid(ir);
  options[nativeCommaReadMode] = hasNativeComma(ir);
  options[nativeBigintReadMode] = hasNativeBigint(ir);
  options[nativeRegexReadMode] = hasNativeRegex(ir);
  options[nativeCatchPatternReadMode] = hasNativeCatchPattern(ir);
  // Earlier checked documents retained bare imports as opaque statements.
  options[sideEffectImportReadMode] = hasSideEffectImport(ir);
  if(Object.hasOwn(ir.module,"tsTrivia")){
    options[strictBinderReadMode]=ir.module.tsTrivia?.typeSyntax===strictBinderProfile;
    options[strictConstructorBinderReadMode]=ir.module.tsTrivia?.constructorBinderSyntax===strictConstructorBinderProfile;
    options[strictNestedCallbackBinderReadMode]=ir.module.tsTrivia?.nestedCallbackBinderSyntax===strictNestedCallbackBinderProfile;
    options[strictExpressionReadMode]=[strictExpressionProfile,strictDefaultExpressionProfile].includes(ir.module.tsTrivia?.exprSyntax);
    options[strictTopLevelBinaryInitializerReadMode]=ir.module.tsTrivia?.topLevelBinaryInitializerSyntax===strictTopLevelBinaryInitializerProfile;
    options[strictTopLevelConditionalInitializerReadMode]=ir.module.tsTrivia?.topLevelConditionalInitializerSyntax===strictTopLevelConditionalInitializerProfile;
    options[strictTopLevelUnaryInitializerReadMode]=ir.module.tsTrivia?.topLevelUnaryInitializerSyntax===strictTopLevelUnaryInitializerProfile;
    options[strictRawTemplateReadMode]=ir.module.tsTrivia?.rawTemplateSyntax===strictRawTemplateProfile;
    options[strictDefaultExpressionReadMode]=ir.module.tsTrivia?.exprSyntax===strictDefaultExpressionProfile;
    options[strictBareReturnedArrowReadMode]=ir.module.tsTrivia?.returnArrowSyntax===strictBareReturnedArrowProfile;
    options[strictReturnedArrowConditionalReadMode]=ir.module.tsTrivia?.returnedArrowConditionalSyntax===strictReturnedArrowConditionalProfile;
    options[strictUnbracedThenReadMode]=ir.module.tsTrivia?.ifBodySyntax===strictUnbracedThenProfile;
    options[strictOverloadConditionReadMode]=ir.module.tsTrivia?.overloadConditionSyntax===strictOverloadConditionProfile;
    options[strictOverloadReturnReadMode]=ir.module.tsTrivia?.overloadReturnSyntax===strictOverloadReturnProfile;
    options[strictOverloadAssignmentReadMode]=ir.module.tsTrivia?.overloadAssignmentSyntax===strictOverloadAssignmentProfile;
    options[strictOverloadArrowArgumentReadMode]=ir.module.tsTrivia?.overloadArrowArgumentSyntax===strictOverloadArrowArgumentProfile;
    options[strictOverloadConditionSuffixReadMode]=ir.module.tsTrivia?.overloadConditionSuffixSyntax===strictOverloadConditionSuffixProfile;
    options[strictOverloadBareCallReadMode]=ir.module.tsTrivia?.overloadBareCallSyntax===strictOverloadBareCallProfile;
    options[strictOverloadBareCallHeadReadMode]=ir.module.tsTrivia?.overloadBareCallHeadSyntax===strictOverloadBareCallHeadProfile;
    options[strictDirectElseChildReadMode]=ir.module.tsTrivia?.elseChildSyntax===strictDirectElseChildProfile;
    options[strictCleanComparatorChainReadMode]=ir.module.tsTrivia?.cleanComparatorChainSyntax===strictCleanComparatorChainProfile;
    options[strictReturnedListGroupingReadMode]=ir.module.tsTrivia?.returnedListGroupingSyntax===strictReturnedListGroupingProfile;
    options[strictArrayLengthElseReadMode]=ir.module.tsTrivia?.arrayLengthElseSyntax===strictArrayLengthElseProfile;
    options[strictGenericForOfComparatorReadMode]=ir.module.tsTrivia?.genericForOfComparatorSyntax===strictGenericForOfComparatorProfile;
    options[strictDirectElseComparatorReadMode]=ir.module.tsTrivia?.elseComparatorSyntax===strictDirectElseComparatorProfile;
    options[strictDirectElseChainReadMode]=ir.module.tsTrivia?.elseChainSyntax===strictDirectElseChainProfile;
    options[strictDirectElseIfReadMode]=ir.module.tsTrivia?.elseIfSyntax===strictDirectElseIfProfile;
    options[strictDirectElseIfArmsReadMode]=ir.module.tsTrivia?.directElseIfArmsSyntax===strictDirectElseIfArmsProfile;
    options[strictPredicateInstanceofReadMode]=ir.module.tsTrivia?.predicateInstanceofSyntax===strictPredicateInstanceofProfile;
    options[strictOverloadGuardReadMode]=ir.module.tsTrivia?.overloadGuardSyntax===strictOverloadGuardProfile;
    options[strictEachArrowReadMode]=ir.module.tsTrivia?.eachArrowSyntax===strictEachArrowProfile;
    options[strictBooleanGuardReadMode]=ir.module.tsTrivia?.booleanGuardSyntax===strictBooleanGuardProfile;
    options[strictCompoundBooleanReturnReadMode]=ir.module.tsTrivia?.compoundBooleanReturnSyntax===strictCompoundBooleanReturnProfile;
    options[strictBareBitwiseSelfAssignmentReadMode]=ir.module.tsTrivia?.bareBitwiseSelfAssignmentSyntax===strictBareBitwiseSelfAssignmentProfile;
    options[strictBareBitwiseInitializerReadMode]=ir.module.tsTrivia?.bareBitwiseInitializerSyntax===strictBareBitwiseInitializerProfile;
    options[strictInclusiveWhileReadMode]=ir.module.tsTrivia?.inclusiveWhileSyntax===strictInclusiveWhileProfile;
    options[strictWhileConditionReadMode]=ir.module.tsTrivia?.whileConditionSyntax===strictWhileConditionProfile;
    options[strictComparatorArrowReadMode]=ir.module.tsTrivia?.comparatorArrowSyntax===strictComparatorArrowProfile;
    options[strictObjectPredicateArrowReadMode]=ir.module.tsTrivia?.objectPredicateArrowSyntax===strictObjectPredicateArrowProfile;
    options[strictOrdinaryExpressionArrowReadMode]=ir.module.tsTrivia?.ordinaryExpressionArrowSyntax===strictOrdinaryExpressionArrowProfile;
    options[strictLexicalBlockReadMode]=ir.module.tsTrivia?.lexicalBlockSyntax===strictLexicalBlockProfile;
    options[strictOrdinaryBlockArrowReadMode]=ir.module.tsTrivia?.ordinaryBlockArrowSyntax===strictOrdinaryBlockArrowProfile;
    options[strictOrdinaryExpressionArrowBodyReadMode]=ir.module.tsTrivia?.ordinaryExpressionArrowBodySyntax===strictOrdinaryExpressionArrowBodyProfile;
    options[strictObjectRecordArrowReadMode]=ir.module.tsTrivia?.objectRecordArrowSyntax===strictObjectRecordArrowProfile;
    options[strictGenericRestBlockCompoundConditionReadMode]=ir.module.tsTrivia?.genericRestBlockCompoundConditionSyntax===strictGenericRestBlockCompoundConditionProfile;
    options[strictGenericRestBlockUnaryOperandReadMode]=ir.module.tsTrivia?.genericRestBlockUnaryOperandSyntax===strictGenericRestBlockUnaryOperandProfile;
    options[strictGenericRestBlockArrowReadMode]=ir.module.tsTrivia?.genericRestBlockArrowSyntax===strictGenericRestBlockArrowProfile;
    options[strictBlockCompoundConditionReadMode]=ir.module.tsTrivia?.blockCompoundConditionSyntax===strictBlockCompoundConditionProfile;
    options[strictBlockInstanceofInitializerReadMode]=ir.module.tsTrivia?.blockInstanceofInitializerSyntax===strictBlockInstanceofInitializerProfile;
    options[strictConstructorAssertionArgumentReadMode]=ir.module.tsTrivia?.constructorAssertionArgumentSyntax===strictConstructorAssertionArgumentProfile;
    options[strictTypedDefaultBlockArrowReadMode]=ir.module.tsTrivia?.typedDefaultBlockArrowSyntax===strictTypedDefaultBlockArrowProfile;
    options[strictRestValidatorArrowReadMode]=ir.module.tsTrivia?.restValidatorArrowSyntax===strictRestValidatorArrowProfile;
    options[strictGenericConditionalReturnReadMode]=ir.module.tsTrivia?.genericConditionalReturnSyntax===strictGenericConditionalReturnProfile;
    if(!base)options.sourceTrivia="preserve";
  }
  return options;
}
