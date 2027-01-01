// Strict-profile proofs and the post-model site application that stamps them.
// Proof bodies stay in the JavaScript module so conversion can bind them
// without retyping every site check. Application and trivia stamping live here.
import type { ReaderProfile } from "./reader-profile.mts";
import { ts } from "./platform.mjs";
import { range } from "./reader-helpers.mts";
import { collectSourceTrivia, TriviaRefusal } from "./ts-trivia-preserve.mjs";
import {
  strictCleanComparatorChainProfile, strictReturnedListGroupingProfile, strictBareBitwiseSelfAssignmentProfile, strictArrayLengthElseProfile, strictGenericForOfComparatorProfile, strictBareBitwiseInitializerProfile, strictInclusiveWhileProfile, strictDirectElseComparatorProfile, strictBinderProfile, strictConstructorBinderProfile, strictNestedCallbackBinderProfile, strictExpressionProfile, strictTopLevelBinaryInitializerProfile, strictTopLevelConditionalInitializerProfile, strictTopLevelUnaryInitializerProfile, strictRawTemplateProfile, strictDefaultExpressionProfile, strictBareReturnedArrowProfile, strictReturnedArrowConditionalProfile, strictUnbracedThenProfile, strictOverloadConditionProfile, strictOverloadReturnProfile, strictOverloadAssignmentProfile, strictOverloadArrowArgumentProfile, strictOverloadBareCallProfile, strictDirectElseIfProfile, strictDirectElseIfArmsProfile, strictPredicateInstanceofProfile, strictOverloadGuardProfile, strictEachArrowProfile, strictBooleanGuardProfile, strictCompoundBooleanReturnProfile, strictWhileConditionProfile, strictComparatorArrowProfile, strictObjectPredicateArrowProfile, strictObjectRecordArrowProfile, strictGenericConditionalReturnProfile, strictRestValidatorArrowProfile, strictTypedDefaultBlockArrowProfile, strictConstructorAssertionArgumentProfile, strictBlockInstanceofInitializerProfile, strictBlockCompoundConditionProfile, strictGenericRestBlockArrowProfile, strictGenericRestBlockUnaryOperandProfile, strictGenericRestBlockCompoundConditionProfile, strictDirectElseChildProfile, strictDirectElseChainProfile, strictOrdinaryExpressionArrowProfile, strictOrdinaryBlockArrowProfile, strictOrdinaryExpressionArrowBodyProfile
} from "./reader-profile.mts";

export { bindStrictProofs } from "./reader-strict-proofs.mjs";

type Modeled = any;

export interface StrictFinishContext {
  file: any;
  origins: WeakMap<object, any>;
  mark(n: any, value: Modeled): Modeled;
  containsOpaque(value: unknown): boolean;
  profile: ReaderProfile;
  expressionSyntaxLeaves: WeakMap<object, any>;
  typeSyntaxLeaves: WeakMap<object, any>;
  strictBinders: WeakSet<object>;
  strictConstructorBinders: WeakMap<object, any>;
  strictNestedCallbackBinders: WeakMap<object, any>;
  strictExpressions: WeakSet<object>;
  strictDefaults: WeakSet<object>;
  strictBareReturns: WeakSet<object>;
  strictReturnedConditionals: WeakSet<object>;
  strictUnbracedThens: WeakMap<object, any>;
  strictOverloadConditions: WeakMap<object, any>;
  strictOverloadReturns: WeakMap<object, any>;
  strictOverloadAssignments: WeakMap<object, any>;
  strictOverloadArrowArguments: WeakMap<object, any>;
  strictDirectElseIfConditions: WeakMap<object, any>;
  predicateInstanceofSites: WeakMap<object, any>;
  strictOverloadGuards: WeakMap<object, any>;
  directElseIfArmFlags(site: any): Record<string, unknown>;
  strictNestedCallbackBinderSites(ir: Modeled): void;
  strictPrimitiveExpressionSites(ir: Modeled): Modeled;
  strictBooleanGuardSites(model: Modeled): Modeled[];
  strictCompoundBooleanReturnSite(ir: Modeled, model: Modeled): Modeled;
  returnedListGroupingSite(model: Modeled): Modeled;
  strictBareBitwiseSelfAssignmentSite(model: Modeled): Modeled;
  strictWhileConditionSites(model: Modeled): Modeled[];
  directElseChildStructure(n: any, w: Modeled): boolean;
  strictGenericRestBlockArrowSite(ir: Modeled, model: Modeled): Modeled;
  ordinaryDirectElseChildren(model: Modeled, body: Modeled[]): Modeled[];
  strictTypedDefaultBlockArrowSite(ir: Modeled, model: Modeled): Modeled;
  strictRestValidatorArrowSite(ir: Modeled, model: Modeled): Modeled;
  strictGenericConditionalReturnSite(ir: Modeled, model: Modeled): Modeled;
  strictOrdinaryExpressionArrowSite(ir: Modeled, model: Modeled): Modeled;
  strictObjectRecordArrowSite(ir: Modeled, model: Modeled): Modeled;
  strictObjectPredicateArrowSite(model: Modeled): Modeled;
  strictComparatorArrowSite(ir: Modeled, model: Modeled): Modeled;
  strictEachArrowSite(ir: Modeled, model: Modeled): Modeled;
}

export function bindStrictFinish(ctx: StrictFinishContext) {
  const {
    file, origins, mark, containsOpaque, profile,
    expressionSyntaxLeaves, typeSyntaxLeaves,
    strictBinders, strictConstructorBinders, strictNestedCallbackBinders, strictExpressions, strictDefaults,
    strictBareReturns, strictReturnedConditionals, strictUnbracedThens, strictOverloadConditions,
    strictOverloadReturns, strictOverloadAssignments, strictOverloadArrowArguments, strictDirectElseIfConditions,
    predicateInstanceofSites, strictOverloadGuards, directElseIfArmFlags,
    strictNestedCallbackBinderSites, strictPrimitiveExpressionSites, strictBooleanGuardSites,
    strictCompoundBooleanReturnSite, returnedListGroupingSite, strictBareBitwiseSelfAssignmentSite,
    strictWhileConditionSites, directElseChildStructure, strictGenericRestBlockArrowSite,
    ordinaryDirectElseChildren, strictTypedDefaultBlockArrowSite, strictRestValidatorArrowSite,
    strictGenericConditionalReturnSite, strictOrdinaryExpressionArrowSite, strictObjectRecordArrowSite,
    strictObjectPredicateArrowSite, strictComparatorArrowSite, strictEachArrowSite,
  } = ctx;
  const {
    booleanGuardMode, compoundBooleanReturnMode, returnedListGroupingMode, bareBitwiseSelfAssignmentMode, whileConditionMode, inclusiveWhileMode, directElseChildMode, genericRestBlockArrowMode, typedDefaultBlockArrowMode, restValidatorArrowMode, genericConditionalReturnMode, ordinaryExpressionArrowMode, objectRecordArrowMode, objectPredicateArrowMode, comparatorArrowMode, eachArrowMode, sourceTrivia, overloadConditionSuffixMode, overloadBareCallHeadMode
  } = profile;

  function applyStrictSites(ir: Modeled) {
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
  const directElseChildAt=(n: any, w: any)=>{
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
    return {
      primitiveBinarySites, usedStrictBooleanGuards, usedStrictCompoundBooleanReturns, usedStrictReturnedListGroups,
      usedStrictBareBitwiseSelfAssignments, usedStrictWhileConditions, usedStrictInclusiveWhiles,
      usedStrictBareBitwiseInitializers, usedStrictDirectElseChildren, usedStrictDirectElseChains,
      usedStrictDirectElseComparators, usedStrictGenericForOfComparators, usedStrictArrayLengthElses,
      usedStrictCleanComparatorChains, usedStrictGenericRestBlockArrows, usedStrictGenericRestBlockUnaryOperands,
      usedStrictGenericRestBlockCompoundConditions, usedStrictTypedDefaultBlockArrows,
      usedStrictConstructorAssertionArguments, usedStrictBlockInstanceofInitializers, usedStrictBlockCompoundConditions,
      usedStrictRestValidatorArrows, usedStrictGenericConditionalReturns, usedStrictOrdinaryExpressionArrows,
      usedStrictObjectRecordArrows, usedStrictObjectPredicateArrows, usedStrictComparatorArrows, usedStrictEachArrows,
    };
  }

  function indexReader(ir: Modeled, applied: ReturnType<typeof applyStrictSites>) {
    const {
      primitiveBinarySites, usedStrictBooleanGuards, usedStrictCompoundBooleanReturns, usedStrictReturnedListGroups,
      usedStrictBareBitwiseSelfAssignments, usedStrictWhileConditions, usedStrictInclusiveWhiles,
      usedStrictBareBitwiseInitializers, usedStrictDirectElseChildren, usedStrictDirectElseChains,
      usedStrictDirectElseComparators, usedStrictGenericForOfComparators, usedStrictArrayLengthElses,
      usedStrictCleanComparatorChains, usedStrictGenericRestBlockArrows, usedStrictGenericRestBlockUnaryOperands,
      usedStrictGenericRestBlockCompoundConditions, usedStrictTypedDefaultBlockArrows,
      usedStrictConstructorAssertionArguments, usedStrictBlockInstanceofInitializers, usedStrictBlockCompoundConditions,
      usedStrictRestValidatorArrows, usedStrictGenericConditionalReturns, usedStrictOrdinaryExpressionArrows,
      usedStrictObjectRecordArrows, usedStrictObjectPredicateArrows, usedStrictComparatorArrows, usedStrictEachArrows,
    } = applied;
  const paths = new WeakMap();
  const spans: Record<string, any> = {};
  let usedStrictBinders=false,usedStrictConstructorBinders=false,usedStrictNestedCallbackBinders=false,usedStrictExpressions=false,usedStrictDefaults=false,usedStrictBareReturns=false,usedStrictReturnedConditionals=false,usedStrictUnbracedThens=false,usedStrictOverloadConditions=false,usedStrictOverloadReturns=false,usedStrictOverloadAssignments=false,usedStrictOverloadArrowArguments=false,usedStrictOverloadBareCalls=false,usedStrictDirectElseIf=false,usedStrictDirectElseIfArms=false,usedStrictPredicateInstanceof=false,usedStrictOverloadGuard=false;
  function index(value: any, path: any) {
    if (!value || typeof value !== "object") return;
    paths.set(value, path);
    if (origins.has(value)) spans[path] = range(origins.get(value) as any);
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
      const i: any=found&&Number(found[1]),j: any=found&&Number(found[2]),model=found&&ir.body[i],ifModel=model?.body?.[j],expected=found&&"/body/"+i+"/body/"+j+"/condition",first=i-declarations.length+1;
      const fail=()=>{throw new TriviaRefusal({pos:root.getStart(file),end:root.end},"Strict overload condition requires its complete modeled signature group and actual direct if owner");};
      if(!found||first<0||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||!Array.isArray(model.body)||model.body.length!==owner.body.statements.length||!model.body.every((child: any, k: any)=>origins.get(child)===owner.body.statements[k])||ifModel?.op!=="if"||origins.get(ifModel)!==statement||origins.get(ifModel.condition)!==root||strictOverloadConditions.get(ifModel.condition)!==site||!(path===expected||path.startsWith(expected+"/")))fail();
      for(const [k,d]of declarations.entries()){
        const item=ir.body[first+k],implementation=d===owner;
        if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(implementation?"define":"ts.signature")||implementation&&item!==model||!Array.isArray(item.params)||item.params.length!==d.parameters.length||!item.params.every((param: any, l: any)=>origins.get(param)===d.parameters[l]&&param.name===d.parameters[l].name.text)||containsOpaque({params:item.params,returns:item.returns,typeBounds:item.typeBounds}))fail();
      }
      usedStrictOverloadConditions=true;
    }
    if(strictDirectElseIfConditions.has(value)){
      const site=strictDirectElseIfConditions.get(value),{root,inner,outer,owner,block,j,declaration,init,formals,receiver,helper,a,b,c}=site;
      const found=/^\/body\/(\d+)\/body\/(\d+)\/else\/0\/condition$/u.exec(path),model=found&&ir.body[Number(found[1])],om=model?.body?.[j],im=om?.else?.[0],local=model?.body?.[j-1];
      const fail=()=>{throw new TriviaRefusal({pos:root.getStart(file),end:root.end},"Strict direct else-if requires its exact surviving modeled owner and operands");};
      function ref(n: any, v: any){return v?.kind==="ref"&&v.name===n.text&&origins.get(v)===n;}
      function member(n: any, v: any){return v?.kind==="member"&&v.parts?.length===2&&v.parts[0]===n.expression.text&&v.parts[1]===n.name.text&&origins.get(v)===n;}
      function cond(n: any, v: any){return v?.kind==="ts.grouped_binary"&&v.operator==="==="&&v.text===n.getText(file)&&origins.get(v)===n&&ref(n.left,v.left)&&member(n.right,v.right);}
      function call(n: any, v: any){return v?.op==="call"&&origins.get(v)===n&&member(n.expression.expression,v.callee)&&v.args?.length===n.expression.arguments.length&&v.args.every((a: any, k: any)=>ref(n.expression.arguments[k],a));}
      function binder(d: any){return ir.body.some((m: any)=>origins.get(m)===d&&(ts.isEnumDeclaration(d)?m.op==="opaque"&&m.syntax==="EnumDeclaration"&&m.text===d.getText(file):m.op==="define"&&m.kind==="function")||m.op==="import"&&m.items?.some((x: any)=>origins.get(x)===d));}
      const set=im?.else?.[0],e=c.expression;
      if(!found||Number(found[2])!==j||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||model.body.length!==block.statements.length||!model.body.every((child: any, k: any)=>origins.get(child)===block.statements[k])||model.params?.length!==formals.length||!model.params.every((p: any, k: any)=>origins.get(p)===formals[k]&&p.name===formals[k].name.text)||containsOpaque({params:model.params,returns:model.returns})||local?.kind!=="constant"||origins.get(local)!==declaration||local.init?.kind!=="call"||origins.get(local.init)!==init||!ref(init.expression,local.init.callee)||local.init.args?.length!==1||!ref(init.arguments[0],local.init.args[0])||!binder(receiver)||!binder(helper)||om?.op!=="if"||origins.get(om)!==outer||om.directElseIf!==true||om.unbracedThen!==undefined||!cond(outer.expression,om.condition)||om.then?.length!==1||!call(a,om.then[0])||om.else?.length!==1||im?.op!=="if"||origins.get(im)!==inner||im.condition!==value||!cond(root,value)||im.then?.length!==1||!call(b,im.then[0])||im.else?.length!==1||set?.op!=="set"||origins.get(set)!==c||set.target?.kind!=="index"||origins.get(set.target)!==e.left||!ref(e.left.expression,set.target.target)||!ref(e.left.argumentExpression,set.target.index)||!ref(e.right,set.value))fail();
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
      const g=strictOverloadGuards.get(value),found=/^\/body\/(\d+)\/body\/0$/u.exec(path),model=found&&ir.body[Number(found[1])],first: any=found&&Number(found[1])-1;
      if(!found||first<0||model!==g.header||origins.get(model)!==g.owner||model.body.length!==2||!model.body.every((m: any, i: any)=>origins.get(m)===g.owner.body.statements[i])||model.body[0]!==value||origins.get(value)!==g.n||model.params.length!==1||origins.get(model.params[0])!==g.formal||origins.get(ir.body[first])!==g.declarations[0]||ir.body[first]?.op!=="ts.signature"||!ir.body.includes(g.helperModel)||origins.get(g.helperModel)!==g.helper||!ir.body.includes(g.prior)||origins.get(g.prior)!==g.im||!g.prior.items.some((x: any)=>origins.get(x)===g.binding)||origins.get(value.condition)!==g.root||origins.get(value.condition.expr)!==g.operand||value.condition.bareOverloadGuardCondition!==(g.grouped?undefined:true)||value.bareOverloadGuardThen!==(g.bare?true:undefined)||origins.get(value.then[0])!==g.statement)throw new TriviaRefusal({pos:g.n.getStart(file),end:g.n.end},"Strict overload guard requires its complete modeled owner and actual bindings");
      usedStrictOverloadGuard=true;
    }
    if(predicateInstanceofSites.has(value)){
      const {n,ret,block,owner,p,pred,header,binding,prior,importRoot}=predicateInstanceofSites.get(value),found=/^\/body\/(\d+)\/body\/0\/value$/u.exec(path),model=found&&ir.body[Number(found[1])],statement=model?.body?.[0];
      const fail=()=>{throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict predicate instanceof requires its exact surviving modeled return and binder");};
      if(!found||model!==header||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||model.params?.length!==1||origins.get(model.params[0])!==p||model.params[0].name!==p.name.text||model.returns?.kind!=="ts.predicate"||origins.get(model.returns)!==pred||model.returns.parameter!==p.name.text||model.returns.type!==pred.type.typeName.text||model.body?.length!==1||statement?.op!=="return"||origins.get(statement)!==ret||statement.value!==value||origins.get(value)!==n||value.kind!=="ts.instanceof"||value.operator!=="instanceof"||value.text!==n.getText(file)||value.barePredicateInstanceof!==true||value.left.kind!=="ref"||origins.get(value.left)!==n.left||value.left.name!==p.name.text||value.right.kind!=="ref"||origins.get(value.right)!==n.right||value.right.name!==n.right.text||!ir.body.includes(prior)||origins.get(prior)!==(importRoot??binding)||importRoot&&!prior.items?.some((x: any)=>origins.get(x)===binding))fail();
      usedStrictPredicateInstanceof=true;
    }
    if(strictExpressions.has(value))usedStrictExpressions=true;
    if(strictDefaults.has(value))usedStrictDefaults=true;
    if(strictBareReturns.has(value))usedStrictBareReturns=true;
    if(strictReturnedConditionals.has(value))usedStrictReturnedConditionals=true;
    if(strictOverloadArrowArguments.has(value)){
      const site=strictOverloadArrowArguments.get(value),{n,owner,declarations,earlier,guard,formal,bare,block,next,statement,stmt,root,invoke,receiver,receiverModel,arrow,lambda,param,pat,mp,body,bodyModel}=site,found=/^\/body\/(\d+)\/body\/(\d+)\/then\/0\/value\/args\/0$/u.exec(path);
      const i: any=found&&Number(found[1]),j: any=found&&Number(found[2]),model=found&&ir.body[i],ifModel=model?.body?.[j],first=i-declarations.length+1;
      const fail=()=>{throw new TriviaRefusal({pos:arrow.getStart(file),end:arrow.end},"Strict bare arrow argument requires its complete modeled overload group, direct library invoke, contextual arrow and actual bindings");};
      if(!found||first<0||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||model.body.length!==owner.body.statements.length||!model.body.every((child: any, k: any)=>origins.get(child)===owner.body.statements[k])||!earlier.some((d: any)=>{const c=model.body[owner.body.statements.indexOf(d)]?.condition;return strictOverloadConditions.get(c)?.statement===d;})||ifModel!==site.value||origins.get(ifModel)!==n||ifModel.else!==null||origins.get(ifModel.condition)!==n.expression||origins.get(model.params[owner.parameters.indexOf(guard)])!==guard||origins.get(model.params[owner.parameters.indexOf(formal)])!==formal||(bare?(n.thenStatement!==statement||statement.parent!==n||ifModel.unbracedThen!==true||next&&origins.get(model.body[j+1])!==next):(n.thenStatement!==block||block.statements.length!==1||ifModel.unbracedThen!==undefined))||ifModel.then.length!==1||ifModel.then[0]!==stmt||origins.get(stmt)!==statement||stmt.value!==invoke||origins.get(invoke)!==root||invoke.receiver!==receiverModel||origins.get(receiverModel)!==receiver||origins.get(receiverModel.args[0])!==receiver.arguments[0]||invoke.args.length!==1||invoke.args[0]!==lambda||value!==lambda||origins.get(value)!==arrow||value.bareArrowArgument!==true||value.text!==arrow.getText(file)||value.params[0]!==mp||origins.get(mp)!==param||origins.get(mp.pattern)!==pat||!mp.pattern.elements.every((e: any, k: any)=>origins.get(e)===pat.elements[k]&&origins.get(e.target)===pat.elements[k].name)||value.expression!==bodyModel||origins.get(bodyModel)!==body||origins.get(bodyModel.callee)!==body.expression||!bodyModel.args.every((a: any, k: any)=>origins.get(a)===body.arguments[k]))fail();
      for(const [k,d]of declarations.entries()){
        const item=ir.body[first+k];if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(d===owner?"define":"ts.signature")||d===owner&&item!==model)fail();
      }
      usedStrictOverloadArrowArguments=true;if(bare){usedStrictOverloadBareCalls=true;usedStrictUnbracedThens=true;}
    }
    if(strictOverloadAssignments.has(value)){
      const {n,condition,owner,declarations,block,statement,set,root,chain,terminal,terminalModel,formal,paramIndex,binding,leafParam}=strictOverloadAssignments.get(value),found=/^\/body\/(\d+)\/body\/(\d+)\/then\/0\/value$/u.exec(path);
      const i: any=found&&Number(found[1]),j: any=found&&Number(found[2]),model=found&&ir.body[i],ifModel=model?.body?.[j],first=i-declarations.length+1,param=model?.params?.[paramIndex];
      const fail=()=>{throw new TriviaRefusal({pos:root.getStart(file),end:root.end},"Strict bare assignment RHS requires its complete modeled overload condition, sole member-set chain and actual binder");};
      if(!found||first<0||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||!Array.isArray(model.body)||model.body.length!==owner.body.statements.length||!model.body.every((child: any, k: any)=>origins.get(child)===owner.body.statements[k])||ifModel?.op!=="if"||origins.get(ifModel)!==n||ifModel.else!==null||strictOverloadConditions.get(ifModel.condition)!==condition||origins.get(ifModel.condition)!==condition.root||n.thenStatement!==block||block.statements.length!==1||ifModel.then.length!==1||ifModel.then[0]!==set||origins.get(set)!==statement||set.op!=="set"||set.value!==value||value.bareAssignmentRhs!==true||origins.get(set.target)!==root.left||origins.get(param)!==formal||param.name!==formal.name.text)fail();
      for(const [k,d]of declarations.entries()){
        const item=ir.body[first+k];if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(d===owner?"define":"ts.signature")||d===owner&&item!==model)fail();
      }
      let cursor=value;
      for(const entry of chain){
        if(cursor!==entry.model||origins.get(cursor)!==entry.node||cursor.operator!=="="||cursor.text!==entry.node.getText(file)||cursor.target!==entry.target||origins.get(cursor.target)!==entry.node.left)fail();
        cursor=cursor.right;
      }
      const leaf=leafParam>=0?model.params[leafParam]:ir.body.find((item: any)=>origins.get(item)===binding);
      if(cursor!==terminalModel||origins.get(cursor)!==terminal||origins.get(cursor.expr)!==terminal.expression||origins.get(cursor.annotation)!==terminal.type||origins.get(cursor.annotation.type)!==terminal.type||origins.get(leaf)!==binding||leaf.name!==cursor.expr.name||leafParam<0&&(leaf.op!=="define"||leaf.kind!=="function"))fail();
      usedStrictOverloadAssignments=true;
    }
    if(strictOverloadReturns.has(value)){
      const {n,then,operand,formal,paramIndex,condition,owner,declarations,i}=strictOverloadReturns.get(value),found=/^\/body\/(\d+)\/body\/(\d+)$/u.exec(path);
      const root: any=found&&Number(found[1]),j: any=found&&Number(found[2]),model=found&&ir.body[root],first=root-declarations.length+1,param=model?.params?.[paramIndex];
      const fail=()=>{throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict overload bare formal return requires its complete modeled signature group, condition and implementation formal");};
      if(!found||first<0||j!==i||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||!Array.isArray(model.body)||model.body.length!==owner.body.statements.length||!model.body.every((child: any, k: any)=>origins.get(child)===owner.body.statements[k])||model.body[j]!==value||origins.get(value)!==n||value.op!=="if"||value.unbracedThen!==true||value.else!==null||strictOverloadConditions.get(value.condition)!==condition||origins.get(value.condition)!==condition.root||value.then.length!==1||value.then[0].op!=="return"||origins.get(value.then[0])!==then||value.then[0].value?.kind!=="ref"||origins.get(value.then[0].value)!==operand||origins.get(param)!==formal||param.name!==operand.text||value.then[0].value.name!==param.name)fail();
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
        if(origins.get(model)!==owner||!Array.isArray(items)||items.length!==list.statements.length||!items.every((child: any, j: any)=>origins.get(child)===list.statements[j])||!(ts.isFunctionDeclaration(owner)&&model.op==="define"&&model.kind==="function"||ts.isIfStatement(owner)&&model.op==="if"||ts.isForStatement(owner)&&model.op==="ts.for"))throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict unbraced then requires its complete modeled Block ancestry");
        model=items[i];expected+="/"+field+"/"+i;
      }
      if(model!==value||expected!==path||origins.get(value)!==n||value.op!=="if"||value.unbracedThen!==true||value.else!==null)throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict unbraced then requires its exact surviving modeled branch");
      usedStrictUnbracedThens=true;
    }
    if(expressionSyntaxLeaves.has(value))for(const [k,n] of Object.entries(expressionSyntaxLeaves.get(value) as any))spans[path+"/"+k]=range(n as any);
    if(typeSyntaxLeaves.has(value))for(const [k,n] of Object.entries(typeSyntaxLeaves.get(value) as any))spans[path+"/"+k]=range(n as any);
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
    return { paths, spans };
  }

  return { applyStrictSites, indexReader };
}
