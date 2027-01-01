import { ts } from "./platform.mjs";
import { identifier, opaque, range, reject, Unsupported } from "./reader-helpers.mts";
import { primitive, simpleTypeParameters, type } from "./reader-types.mts";
import { compilerComments, moduleMarker } from "./ts-source-trivia.mjs";
import { TriviaRefusal, overloadConditionSuffixGap, overloadBareCallHeadGap } from "./ts-trivia-preserve.mjs";
import { emitTsType } from "./ts-type-spelling.mjs";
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

// Strict-profile proofs. Shared conversion state arrives on ctx.
export function bindStrictProofs(ctx) {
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
  const expr = n => ctx.expr(n);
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
  function strictNestedCallbackBinderSites(ir){
    if(!nestedCallbackBinderMode)return false;
    const dx=(n) =>diagnostics.some((d) =>d.start<n.end&&n.getStart(file)<d.end);
    const unique=(id,n) =>!!id&&strictIdentifier(id)&&!diagnosedName(id)&&checker.getSymbolAtLocation(id)?.declarations?.length===1&&checker.getSymbolAtLocation(id).declarations[0]===n;
    const visible=(id,n,flags) =>checker.resolveName(id.text,n,flags,false)===checker.getSymbolAtLocation(id);
    const real=(n,k,spell) =>n?.kind===k&&n.getText(file)===spell;
    function site(p,v,owner,cls){
      if(v?.type?.kind!=="function"||!p.type||p.type.parent!==p||p.parent!==owner||!unique(p.name,p)||(p.name).text==="this"||p.modifiers?.length||p.initializer||p.questionToken||p.dotDotDotToken||origins.get(v)!==p||v.name!==(p.name).text||dx(p))return false;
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
        const prior=ir.body.find((x) =>origins.get(x)===b);
        return prior?.op==="ts.type_alias"&&prior.name===(b.name).text&&!containsOpaque(prior)&&leaf(b.type,next);
      }
      function prove(n,depth){
        if(!n)return false;
        if(ts.isParenthesizedTypeNode(n)){
          const c=n.getChildren(file);return c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===n.type&&n.type.parent===n&&real(c[2],K.CloseParenToken,")")&&c[2].end===n.end&&prove(n.type,depth);
        }
        if(!ts.isFunctionTypeNode(n))return depth>0&&leaf(n);
        if(n.typeParameters||!n.type||n.type.parent!==n||n.parameters.hasTrailingComma||typeContext.hasFunctionFormDiagnostic(n)||dx(n))return false;
        const c=n.getChildren(file),parts=c[1]?.getChildren(file);
        if(c.length!==5||!real(c[0],K.OpenParenToken,"(")||c[0].end!==n.parameters.pos||c[1].kind!==K.SyntaxList||c[1].pos!==n.parameters.pos||c[1].end!==n.parameters.end||parts.length!==Math.max(0,n.parameters.length*2-1)||!parts.every((x,i) =>i%2?real(x,K.CommaToken,","):x===n.parameters[i/2]&&x.parent===n)||!real(c[2],K.CloseParenToken,")")||!real(c[3],K.EqualsGreaterThanToken,"=>")||c[4]!==n.type)return false;
        if(depth>0)nested=true;
        return prove(n.type,depth+1)&&n.parameters.every((a) =>{
          if(a.parent!==n||!unique(a.name,a)||(a.name).text==="this"||a.modifiers?.length||a.dotDotDotToken||a.questionToken||a.initializer||!a.type||a.type.parent!==a)return false;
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
        return n.parameters.every((a,i) =>{const formal=m.params[i];if(origins.get(formal)!==a||formal.name!==(a.name).text||!pair(a.type,formal.type))return false;leaves.push([formal,{name:a.name,type:a.type}]);return true;});
      }
      if(!pair(root,value))return false;
      for(const [m,spans] of leaves)typeSyntaxLeaves.set(m,spans);
      typeSyntaxLeaves.set(v,{name:p.name,type:p.type});
      v.type=value;strictNestedCallbackBinders.set(value,{p,owner,cls});return true;
    }
    function owner(model,n,cls){
      const fn=!cls;
      if(model?.op!=="define"||model.kind!==(fn?"function":"method")||origins.get(model)!==n||!n.name||!unique(n.name,n)||!n.body||n.body.parent!==n||n.asteriskToken||n.questionToken||n.typeParameters||n.modifiers?.some((t) =>t.kind===K.AsyncKeyword||t.kind===K.Decorator)||structurallyDiagnosedHeader(n)||duplicateDiagnostics.some((d) =>inDeclarationHeader(d,n))||containsOpaque(model)||n.parameters.length!==model.params?.length||!n.parameters.every((p,i) =>origins.get(model.params[i])===p)||n.body.statements.length!==model.body?.length||!model.body.every((v,i) =>origins.get(v)===n.body.statements[i]))return;
      if(fn&&(n.parent!==file||!visible(n.name,n,ts.SymbolFlags.Value)||file.statements.some((x) =>x!==n&&ts.isFunctionDeclaration(x)&&x.name?.text===(n.name).text)))return;
      if(!fn&&(n.parent!==cls||!cls.members.includes(n)||cls.members.some((x) =>x!==n&&ts.isMethodDeclaration(x)&&x.name?.getText(file)===n.name.getText(file))))return;
      for(const [i,p] of n.parameters.entries())site(p,model.params[i],n,cls);
    }
    function classHeader(n){
      // A recovered mixed-export class/interface can expose a singleton
      // value symbol even though the actual class type declaration is not
      // unique. Prove both visible namespaces and the actual header only.
      const open=n.getChildren(file).find((t) =>t.kind===K.OpenBraceToken);
      return !!open&&real(open,K.OpenBraceToken,"{")&&unique(n.name,n)&&visible(n.name,n,ts.SymbolFlags.Value)&&visible(n.name,n,ts.SymbolFlags.Type)&&
        !file.statements.some((x) =>x!==n&&(ts.isClassDeclaration(x)||ts.isInterfaceDeclaration(x)||ts.isTypeAliasDeclaration(x)||ts.isModuleDeclaration(x))&&x.name&&ts.isIdentifier(x.name)&&(x.name).text===(n.name).text)&&
        !diagnostics.some((d) =>d.start<open.end&&n.getStart(file)<d.end);
    }
    for(const model of ir.body){
      const n=origins.get(model);if(!n)continue;
      if(ts.isFunctionDeclaration(n))owner(model,n,null);
      else if(ts.isClassDeclaration(n)&&model?.op==="define"&&model.kind==="class"&&model.nativeComputedText===undefined&&n.parent===file&&classHeader(n)&&!n.members.some((m) =>m.name&&ts.isComputedPropertyName(m.name))){
        for(const member of model.members??[]){const node=origins.get(member);if(node&&ts.isMethodDeclaration(node))owner(member,node,n);}
      }
    }
  }

  // LIRA-224: only the formerly shared nested callable type on an actual
  // parameter property of a unique top-level constructor implementation.
  // The independent checked mode does not extend LIRA-192 ordinary binders.
  function strictConstructorBinderType(p,legacy) {
    if(!constructorBinderMode||legacy?.kind!=="function"||!p.type||p.type.parent!==p||p.initializer||p.questionToken||p.dotDotDotToken||!strictIdentifier(p.name)||(p.name).text==="this")return null;
    const ctor=p.parent,cls=ctor.parent,unique=(n,decl) =>{const s=checker.getSymbolAtLocation(n);return s?.declarations?.length===1&&s.declarations[0]===decl;};
    if(!ts.isConstructorDeclaration(ctor)||!ctor.body||ctor.body.parent!==ctor||!ctor.parameters.includes(p)||!ts.isClassDeclaration(cls)||cls.parent!==file||!cls.name||!strictIdentifier(cls.name)||!unique(cls.name,cls)||!unique(p.name,p)||cls.modifiers?.some((t) =>t.kind!==K.ExportKeyword)||cls.members.some((m) =>m.name&&ts.isComputedPropertyName(m.name))||cls.members.filter(ts.isConstructorDeclaration).length!==1||!cls.members.includes(ctor)||duplicateDiagnostics.some((d) =>d.start<cls.end&&cls.getStart(file)<d.end))return null;
    const root=p.type;
    if(typeContext.hasInternalTypeTrivia(root)||typeContext.hasStructuralDiagnostic(root)||typeContext.hasExternalTypeUse(root)||typeContext.inExternalTypeApplication(root))return null;
    function simple(n){
      if(primitive.has(n.kind))return true;
      if(!ts.isTypeReferenceNode(n)||n.typeArguments||!strictIdentifier(n.typeName))return false;
      const s=checker.getSymbolAtLocation(n.typeName),ds=s?.declarations??[];
      // Compiler recovery can expose a single declaration even for a
      // duplicate type name. Check this actual declaration, not spelling
      // elsewhere: a genuinely unique class-local T may shadow that name.
      return ds.length===1&&ds[0].getSourceFile()===file&&!(s.flags&ts.SymbolFlags.Alias)&&!duplicateDiagnostics.some((d) =>d.start<ds[0].end&&ds[0].getStart(file)<d.end)&&(ts.isTypeParameterDeclaration(ds[0])||ts.isTypeAliasDeclaration(ds[0])||ts.isInterfaceDeclaration(ds[0])||ts.isClassDeclaration(ds[0]));
    }
    function peel(n){while(ts.isParenthesizedTypeNode(n)){if(n.type.parent!==n)return null;n=n.type;}return n;}
    let nested=false;
    function prove(n,depth,allowFunction){
      const leaf=peel(n);if(!leaf)return false;
      if(!ts.isFunctionTypeNode(leaf))return simple(leaf);
      if(!allowFunction||depth>2||leaf.typeParameters||!leaf.type||leaf.type.parent!==leaf||typeContext.hasFunctionFormDiagnostic(leaf))return false;
      if(depth===2)nested=true;
      return prove(leaf.type,depth,false)&&leaf.parameters.every((a) =>a.parent===leaf&&strictIdentifier(a.name)&&(a.name).text!=="this"&&unique(a.name,a)&&!a.dotDotDotToken&&!a.questionToken&&!a.initializer&&!a.modifiers?.length&&a.type&&a.type.parent===a&&prove(a.type,depth+1,depth===1));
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
      return n.parameters.every((a,i) =>{const m=v.params[i];if(origins.get(m)!==a||m.name!==(a.name).text||!pair(a.type,m.type))return false;typeSyntaxLeaves.set(m,{name:a.name,type:a.type});return true;});
    }
    if(!pair(root,value))return null;
    strictConstructorBinders.set(value,{p,ctor,cls});return value;
  }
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
