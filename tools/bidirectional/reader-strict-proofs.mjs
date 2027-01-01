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
  // LIRA-215: direct If condition in one actual contiguous, coherent
  // overload declaration group. A function symbol's valueDeclaration may
  // be its first signature; the sole compiler body proves implementation.
  const overloadGroups=new WeakMap();

  function overloadGroup(owner){
    if(overloadGroups.has(owner))return overloadGroups.get(owner);
    const check=() =>{
      if(!owner.name||!strictIdentifier(owner.name)||owner.parent!==file||!owner.body||!ts.isBlock(owner.body)||owner.body.parent!==owner)return null;
      const symbol=checker.getSymbolAtLocation(owner.name),decls=symbol?.declarations;
      if(!symbol||!(symbol.flags&ts.SymbolFlags.Function)||!decls||decls.length<2||decls.at(-1)!==owner)return null;
      const index=file.statements.indexOf(owner),first=index-decls.length+1,mods=owner.modifiers??[];
      if(first<0||mods.some((m) =>m.kind!==K.ExportKeyword)||mods.length>1)return null;
      for(const [i,d]of decls.entries()){
        const implementation=d===owner,dm=d.modifiers??[];
        if(d!==file.statements[first+i]||!ts.isFunctionDeclaration(d)||d.parent!==file||d.getSourceFile()!==file||!d.name||!strictIdentifier(d.name)||(d.name).text!==(owner.name).text||checker.getSymbolAtLocation(d.name)!==symbol||!!d.body!==implementation||d.asteriskToken||dm.length!==mods.length||dm.some((m) =>m.kind!==K.ExportKeyword)||d.typeParameters&&!simpleTypeParameters(d))return null;
        if(!d.parameters.every((p) =>{
          if(p.parent!==d||!strictIdentifier(p.name)||(p.name).text==="this"||p.modifiers?.length||!implementation&&p.initializer)return false;
          const binder=checker.getSymbolAtLocation(p.name);return binder?.declarations?.length===1&&binder.declarations[0]===p;
        })||!checker.getSignatureFromDeclaration(d))return null;
      }
      // The earlier signatures and the implementation header have already
      // been modeled before the implementation body is read. Unsupported
      // header types/parameters remain in their exact prior reader lane.
      if(!decls.every((d) =>{
        const item=overloadHeaderModels.get(d);
        return item?.op===(d===owner?"define":"ts.signature")&&origins.get(item)===d&&item.name===(owner.name).text&&Array.isArray(item.params)&&item.params.length===d.parameters.length&&item.params.every((param,i) =>origins.get(param)===d.parameters[i]&&param.name===d.parameters[i].name.text)&&!containsOpaque({params:item.params,returns:item.returns,typeBounds:item.typeBounds});
      }))return null;
      const signatures=checker.getSignaturesOfType(checker.getTypeOfSymbolAtLocation(symbol,owner.name),ts.SignatureKind.Call);
      if(signatures.length!==decls.length-1||!signatures.every((s,i) =>s.declaration===decls[i]))return null;
      const badGroup=new Set([2300,2383,2384,2385,2386,2387,2388,2389,2390,2391,2392,2393,2394,2395,2403,2434,2440,2451]);
      if(diagnostics.some((d) =>badGroup.has(d.code)&&d.start<owner.end&&decls[0].getStart(file)<d.end))return null;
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
    ctx.actualExpressionComments??=compilerComments(file);
    if(conditional||ctx.actualExpressionComments.some((c) =>c.pos<root.end&&root.getStart(file)<c.end))return null;
    return {root,statement:p,owner,declarations};
  }
  // LIRA-232: one actual direct else-if at a proven top-level plain
  // function. Do not relax the ordinary Block-only grouped-expression site.
  function directElseIfSite(root,inner){
    if(!directElseIfMode||!expressionMode||!ts.isIfStatement(inner)||inner.expression!==root)return null;
    const outer=inner.parent,block=outer?.parent,owner=block?.parent;
    if(!ts.isIfStatement(outer)||outer.elseStatement!==inner||!ts.isBlock(block)||!ts.isFunctionDeclaration(owner)||owner.body!==block||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||owner.asteriskToken||owner.typeParameters||owner.modifiers?.some((t) =>t.kind!==K.ExportKeyword)||owner.parameters.length!==3||owner.parameters.hasTrailingComma||!owner.parameters.every((p) =>strictIdentifier(p.name)&&p.type&&!p.modifiers&&!p.questionToken&&!p.dotDotDotToken&&!p.initializer)||!unique(owner.name,owner)||owner.parameters.some((p) =>!unique(p.name,p))||structurallyDiagnosedHeader(owner)||duplicateDiagnostics.some((d) =>d.start<owner.end&&owner.getStart(file)<d.end))return null;
    // The owner header has already been modeled, even during private
    // re-import with the unrelated overload-condition mode disabled.
    const modeledHeader=overloadHeaderModels.get(owner);
    if(modeledHeader?.op!=="define"||modeledHeader.kind!=="function"||origins.get(modeledHeader)!==owner||modeledHeader.params.length!==owner.parameters.length||!modeledHeader.params.every((p,k) =>origins.get(p)===owner.parameters[k]&&p.name===owner.parameters[k].name.text)||containsOpaque({params:modeledHeader.params,returns:modeledHeader.returns}))return null;
    function unique(id,d){const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function clean(a,b){return /^\s*$/u.test(source.slice(a,b));}
    function real(t,k,text){return t?.kind===k&&t.getText(file)===text;}
    function exactCall(n){
      if(!ts.isCallExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||n.typeArguments||n.arguments.hasTrailingComma)return false;
      const c=n.getChildren(file),list=c[2],parts=list?.getChildren(file);
      return c.length===4&&c[0]===n.expression&&real(c[1],K.OpenParenToken,"(")&&list.kind===K.SyntaxList&&real(c[3],K.CloseParenToken,")")&&list.pos===n.arguments.pos&&list.end===n.arguments.end&&parts.length===Math.max(0,2*n.arguments.length-1)&&parts.every((x,k) =>k%2?real(x,K.CommaToken,","):x===n.arguments[k/2]);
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
    if(!receiver||!helper||!unique(left.expression,receiver)||!unique(right.expression,receiver)||!unique(init.expression,helper)||(left.name).text===(right.name).text||receiver.getSourceFile()!==file||helper.getSourceFile()!==file)return null;
    function importBinding(d){
      if(!ts.isImportSpecifier(d)||d.isTypeOnly||d.propertyName||!strictIdentifier(d.name))return false;
      const clause=d.parent?.parent,im=clause?.parent,prior=im&&directElseIfPriorRoots.get(im);
      // A genuine selected compiler specifier is insufficient when another
      // sibling makes the whole import opaque. Use the actual earlier
      // modeled root and item, never a speculative second import traversal.
      return ts.isImportClause(clause)&&!clause.name&&!clause.isTypeOnly&&ts.isImportDeclaration(im)&&im.parent===file&&ts.isStringLiteral(im.moduleSpecifier)&&!im.attributes&&!im.assertClause&&prior?.op==="import"&&prior.style==="named"&&origins.get(prior)===im&&prior.items?.some((x) =>origins.get(x)===d&&x.name===(d.name).text&&x.alias===null&&!x.typeOnly)&&!diagnostics.some((x) =>x.start<im.end&&im.getStart(file)<x.end&&!( [2307,2792].includes(x.code)&&x.start===im.moduleSpecifier.getStart(file)&&x.end===im.moduleSpecifier.end));
    }
    if(ts.isEnumDeclaration(receiver)){
      if(receiver.parent!==file||directElseIfPriorRoots.get(receiver)?.op!=="opaque"||directElseIfPriorRoots.get(receiver)?.syntax!=="EnumDeclaration"||!unique(receiver.name,receiver)||diagnostics.some((d) =>d.start<receiver.end&&receiver.getStart(file)<d.end)||![left,right].every((m) =>{const members=receiver.members.filter((e) =>strictIdentifier(e.name)&&(e.name).text===(m.name).text);return members.length===1&&unique(m.name,members[0]);}))return null;
    }else if(!importBinding(receiver))return null;
    if(ts.isFunctionDeclaration(helper)){
      if(helper.parent!==file||!helper.body||directElseIfPriorRoots.get(helper)!==overloadHeaderModels.get(helper)||!Array.isArray(overloadHeaderModels.get(helper)?.body)||origins.get(overloadHeaderModels.get(helper))!==helper||helper.asteriskToken||helper.modifiers?.some((t) =>t.kind!==K.ExportKeyword)||!unique(helper.name,helper)||structurallyDiagnosedHeader(helper)||duplicateDiagnostics.some((d) =>inDeclarationHeader(d,helper))||checker.getResolvedSignature(init)?.declaration!==helper)return null;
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
    function call(e,params){return exactCall(e)&&member(e.expression)&&unique(e.expression.expression,formals[0])&&e.arguments.length===params.length&&e.arguments.every((x,k) =>strictIdentifier(x)&&unique(x,formals[params[k]]));}
    const e=c.expression;
    if(!call(a.expression,[1,2])||!call(b.expression,[2])||b.expression.expression.name.text==="push"&&checker.isArrayType(checker.getTypeAtLocation(b.expression.expression.expression))||!ts.isBinaryExpression(e)||!real(e.operatorToken,K.EqualsToken,"=")||!ts.isElementAccessExpression(e.left)||e.left.questionDotToken||ts.isOptionalChain(e.left)||!strictIdentifier(e.left.expression)||!strictIdentifier(e.left.argumentExpression)||!strictIdentifier(e.right)||!unique(e.left.expression,formals[0])||!unique(e.left.argumentExpression,formals[1])||!unique(e.right,formals[2]))return null;
    // Reject actual diagnostics within the proved declaration and site, not
    // unrelated body/use-site diagnostics or genuine unresolved import dx.
    if(diagnostics.some((d) =>d.start<outer.end&&declaration.getStart(file)<d.end)||recoveredAmbiguousReference(outer)||recoveredAmbiguousReference(init))return null;
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c) =>c.pos<outer.end&&declaration.getStart(file)<c.end))return null;
    return {directElseIf:true,root,inner,outer,owner,block,j,declaration,local,init,formals,receiver,helper,a,b,c};
  }
  // LIRA-233: independently prove the exact two bare arms only under
  // the existing actual direct else-if site. No change to its ordinary
  // braced alternatives or to the earlier generic unbraced-then lane.
  function directElseIfArmFlags(site){
    if(!directElseIfArmsMode||!directElseIfMode)return {};
    const {outer,inner,block,a,c}=site,flags={};
    const real=(n,k,text) =>n?.kind===k&&n.getText(file)===text;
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
  function predicateInstanceofSite(n,value){
    if(!predicateInstanceofMode||!ts.isBinaryExpression(n)||n.operatorToken.kind!==K.InstanceOfKeyword||n.operatorToken.getText(file)!=="instanceof"||!strictIdentifier(n.left)||!strictIdentifier(n.right)||!["Map","Set"].includes(n.right.text)||n.left.parent!==n||n.right.parent!==n)return null;
    const ret=n.parent,block=ret?.parent,owner=block?.parent;
    if(!ts.isReturnStatement(ret)||ret.expression!==n||!ts.isBlock(block)||block.statements.length!==1||block.statements[0]!==ret||!ts.isFunctionDeclaration(owner)||owner.body!==block||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||owner.typeParameters||owner.asteriskToken||owner.modifiers?.some((t) =>t.kind!==K.ExportKeyword)||owner.parameters.length!==1||owner.parameters.hasTrailingComma)return null;
    const p=owner.parameters[0],pred=owner.type;
    if(!strictIdentifier(p.name)||(p.name).text==="this"||!p.type||p.modifiers||p.questionToken||p.dotDotDotToken||p.initializer||!pred||!ts.isTypePredicateNode(pred)||pred.parent!==owner||pred.assertsModifier||!strictIdentifier(pred.parameterName)||!pred.type||!ts.isTypeReferenceNode(pred.type)||!strictIdentifier(pred.type.typeName)||pred.type.typeArguments)return null;
    function selected(id,d){const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    if(!selected(owner.name,owner)||!selected(p.name,p)||!selected(pred.parameterName,p)||!selected(n.left,p))return null;
    const header=overloadHeaderModels.get(owner);
    if(header?.op!=="define"||header.kind!=="function"||origins.get(header)!==owner||header.params?.length!==1||origins.get(header.params[0])!==p||header.params[0].name!==(p.name).text||containsOpaque(header.params)||header.returns?.kind!=="ts.predicate"||header.returns.parameter!==(p.name).text||header.returns.asserts||header.returns.receiver||header.returns.type!==pred.type.typeName.text||origins.get(header.returns)!==pred)return null;
    const signature=checker.getSignatureFromDeclaration(owner),predicate=signature&&checker.getTypePredicateOfSignature(signature);
    if(signature?.declaration!==owner||predicate?.kind!==ts.TypePredicateKind.Identifier||predicate.parameterIndex!==0||predicate.parameterName!==(p.name).text)return null;
    const rt=ret.getChildren(file),bt=block.getChildren(file),pt=pred.getChildren(file),et=n.getChildren(file),last=ret.getLastToken(file);
    const real=(t,k,text) =>t?.kind===k&&t.getText(file)===text;
    if(rt.length!==2&&rt.length!==3||!real(rt[0],K.ReturnKeyword,"return")||rt[1]!==n||!/^[ \t]*$/u.test(source.slice(rt[0].end,n.getStart(file)))||bt.length!==3||!real(bt[0],K.OpenBraceToken,"{")||bt[1].kind!==K.SyntaxList||bt[1].getChildren(file).length!==1||bt[1].getChildren(file)[0]!==ret||!real(bt[2],K.CloseBraceToken,"}")||bt[2].end!==block.end||!/^\s*$/u.test(source.slice(bt[0].end,ret.getStart(file)))||!/^\s*$/u.test(source.slice(ret.end,bt[2].getStart(file)))||pt.length!==3||pt[0]!==pred.parameterName||!real(pt[1],K.IsKeyword,"is")||pt[2]!==pred.type||et.length!==3||et[0]!==n.left||et[1]!==n.operatorToken||et[2]!==n.right)return null;
    if(rt.length===3){if(!real(rt[2],K.SemicolonToken,";")||rt[2]!==last||last.end!==ret.end)return null;}
    else if(last!==n.right||n.end!==ret.end||!/[\r\n\u2028\u2029]/u.test(source.slice(ret.end,bt[2].getStart(file))))return null;
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c) =>c.pos<owner.end&&owner.getStart(file)<c.end)||diagnostics.some((d) =>d.start<owner.end&&owner.getStart(file)<d.end)||recoveredAmbiguousReference(n))return null;
    // The pinned compiler contributes exactly one value declaration and the
    // standard merged interfaces. A source/global augmentation is not that
    // closed library binder, even when it produces no diagnostic.
    const rhs=checker.getSymbolAtLocation(n.right),name=n.right.text,decl=rhs?.valueDeclaration,lib="lib.es2015.collection.d.ts",iter="lib.es2015.iterable.d.ts",well="lib.es2015.symbol.wellknown.d.ts",ds=rhs?.declarations;
    if(!rhs||!(rhs.flags&ts.SymbolFlags.Value)||!decl||!ts.isVariableDeclaration(decl)||decl.getSourceFile().fileName!==lib||!ts.isIdentifier(decl.name)||(decl.name).text!==name||!decl.type||!ts.isTypeReferenceNode(decl.type)||!ts.isIdentifier(decl.type.typeName)||decl.type.typeName.text!==name+"Constructor"||ds?.length!==4||!ds.includes(decl))return null;
    const interfaces=ds.filter((d) =>d!==decl);
    if(![lib,iter,well].every((f) =>interfaces.filter((d) =>d.getSourceFile().fileName===f&&ts.isInterfaceDeclaration(d)&&ts.isIdentifier(d.name)&&(d.name).text===name).length===1))return null;
    const ctorSymbol=checker.getSymbolAtLocation(decl.type.typeName),ctorDeclarations=ctorSymbol?.declarations;
    if(ctorDeclarations?.length!==3||![lib,iter,well].every((f) =>ctorDeclarations.filter((d) =>d.getSourceFile().fileName===f&&ts.isInterfaceDeclaration(d)&&ts.isIdentifier(d.name)&&(d.name).text===name+"Constructor").length===1))return null;
    const ctors=checker.getSignaturesOfType(checker.getTypeAtLocation(n.right),ts.SignatureKind.Construct);
    if(ctors.length!==(name==="Map"?4:2)||!ctors.every((s) =>{const d=s.declaration;return d&&ts.isConstructSignatureDeclaration(d)&&ctorDeclarations.includes(d.parent)&&[lib,iter].includes(d.getSourceFile().fileName);}))return null;
    // The checker may recover the library symbol despite a duplicated
    // top-level source binder of the same name. Only actual diagnosed
    // declaration names in the global lexical scope invalidate it; do not
    // reject unrelated diagnostics in a separate function/block.
    function recoveredLibraryBinder(statements){
      function bad(id){return id&&strictIdentifier(id)&&[name,name+"Constructor"].includes(id.text)&&diagnosedName(id);}
      return statements.some((s) =>{
        if(ts.isVariableStatement(s))return s.declarationList.declarations.some((d) =>bindingNames(d.name).some(bad));
        if(ts.isImportDeclaration(s)){const c=s.importClause,b=c?.namedBindings;return bad(c?.name)||!!b&&(ts.isNamespaceImport(b)?bad(b.name):b.elements.some((e) =>bad(e.name)));}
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
      if(!ts.isImportClause(clause)||!ts.isImportDeclaration(im)||im.parent!==file||!from||!ts.isStringLiteral(from)||im.attributes||im.assertClause||prior?.op!=="import"||prior.style!=="named"||origins.get(prior)!==im||!prior.items?.some((x) =>origins.get(x)===binding&&x.name===(binding.propertyName??binding.name).text&&x.alias===(binding.propertyName?(binding.name).text:null))||diagnostics.some((d) =>d.start<im.end&&im.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===from.getStart(file)&&d.end===from.end)))return null;
    }else if(ts.isTypeAliasDeclaration(binding)){
      prior=predicatePriorRoots.get(binding);const t=binding.type;
      const primitives=new Set([K.AnyKeyword,K.UnknownKeyword,K.StringKeyword,K.NumberKeyword,K.BooleanKeyword,K.BigIntKeyword,K.SymbolKeyword,K.NeverKeyword,K.UndefinedKeyword]);
      if(binding.parent!==file||binding.typeParameters||prior?.op!=="ts.type_alias"||origins.get(prior)!==binding||prior.name!==(binding.name).text||prior.type?.kind!=="ts.generic"||prior.type.name!==name||containsOpaque(prior.type)||!ts.isTypeReferenceNode(t)||!strictIdentifier(t.typeName)||checker.getSymbolAtLocation(t.typeName)!==rhs||t.typeArguments?.length!==(name==="Map"?2:1)||!t.typeArguments.every((a) =>primitives.has(a.kind))||prior.type.args?.length!==t.typeArguments.length||diagnostics.some((d) =>d.start<binding.end&&binding.getStart(file)<d.end))return null;
    }else return null;
    if(value.kind!=="ts.instanceof"||value.left?.kind!=="ref"||value.left.name!==(p.name).text||origins.get(value.left)!==n.left||value.right?.kind!=="ref"||value.right.name!==name||origins.get(value.right)!==n.right)return null;
    return {n,ret,block,owner,p,pred,header,binding,prior,importRoot};
  }

  // Native group is an exact-source projection. Each plain declarator owns its
  // compiler binding and span; the list is not split into separate statements.
  // In particular `var`, TDZ and same-list references remain native semantics.
  // The compiler can recover duplicate lexical binders as separate symbols,
  // each with one declaration. Its duplicate-name diagnostics are authoritative

  const { strictUnbracedThenSite, strictBooleanGuardSites, strictCompoundBooleanReturnSite } = bindStrictGuards({
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, duplicateDiagnostics,
    containsOpaque, strictIdentifier, strictSimpleReceiver, structurallyDiagnosedHeader, strictExpressions,
    unbracedThenMode, booleanGuardMode, compoundBooleanReturnMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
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
    const plainFormal=(d) =>d.parameters.length===1&&!d.parameters.hasTrailingComma&&d.parameters.every((p) =>strictIdentifier(p.name)&&(p.name).text!=="this"&&p.type&&!p.initializer&&!p.questionToken&&!p.dotDotDotToken&&!p.modifiers?.length);
    if(declarations?.length!==2||!declarations.every(plainFormal))return null;
    const formal=owner.parameters[0];
    function selected(id,d){const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    const real=(t,k,text) =>t?.kind===k&&t.getText(file)===text;
    const grouped=ts.isParenthesizedExpression(root.operand),operand=grouped?root.operand.expression:root.operand;
    if(grouped){const g=root.operand.getChildren(file);if(g.length!==3||!real(g[0],K.OpenParenToken,"(")||g[1]!==operand||!real(g[2],K.CloseParenToken,")")||operand.parent!==root.operand)return null;}
    const rt=root.getChildren(file),it=n.getChildren(file),bt=block.getChildren(file);
    if(rt.length!==2||!real(rt[0],K.ExclamationToken,"!")||rt[1]!==root.operand||root.operand.parent!==root||it.length!==5||!real(it[0],K.IfKeyword,"if")||!real(it[1],K.OpenParenToken,"(")||it[2]!==root||!real(it[3],K.CloseParenToken,")")||it[4]!==n.thenStatement||bt.length!==3||!real(bt[0],K.OpenBraceToken,"{")||bt[1].kind!==K.SyntaxList||bt[1].getChildren(file).length!==2||!bt[1].getChildren(file).every((x,i) =>x===block.statements[i])||!real(bt[2],K.CloseBraceToken,"}"))return null;
    function exactCall(e,argc){
      if(!ts.isCallExpression(e)||e.questionDotToken||e.typeArguments||!strictIdentifier(e.expression)||e.arguments.length!==argc||e.arguments.hasTrailingComma||e.expression.parent!==e||!e.arguments.every((a) =>a.parent===e))return false;
      const t=e.getChildren(file),l=t[2]?.getChildren(file);
      return t.length===4&&t[0]===e.expression&&real(t[1],K.OpenParenToken,"(")&&t[2].kind===K.SyntaxList&&l.length===argc*2-1&&l.every((x,i) =>i%2?real(x,K.CommaToken,","):x===e.arguments[i/2])&&real(t[3],K.CloseParenToken,")");
    }
    const bare=!ts.isBlock(n.thenStatement),statement=bare?n.thenStatement:n.thenStatement.statements[0];
    if(!statement||!ts.isExpressionStatement(statement)||bare&&statement.parent!==n||!bare&&(n.thenStatement.statements.length!==1||statement.parent!==n.thenStatement)||!exactCall(operand,1)||!exactCall(statement.expression,2)||statement.expression.parent!==statement||!strictIdentifier(operand.arguments[0])||!selected(operand.arguments[0],formal))return null;
    const call=statement.expression,number=call.arguments[0],arg=call.arguments[1],next=block.statements[1];
    if(!ts.isNumericLiteral(number)||!/^(?:0|[1-9][0-9]*)$/u.test(number.getText(file))||!Number.isSafeInteger(Number(number.getText(file)))||!strictIdentifier(arg)||!selected(arg,formal))return null;
    const st=statement.getChildren(file);
    if(st[0]!==call||st.length!==1&&st.length!==2)return null;
    if(st.length===2){if(!real(st[1],K.SemicolonToken,";")||st[1].end!==statement.end)return null;}
    else if(bare){const gap=source.slice(statement.end,next.getStart(file));if(call.end!==statement.end||!real(call.getLastToken(file),K.CloseParenToken,")")||!real(next.getFirstToken(file),K.ReturnKeyword,"return")||!/^\s*$/u.test(gap)||!/[\r\n\u2028\u2029]/u.test(gap))return null;}
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c) =>c.pos<n.end&&n.getStart(file)<c.end||bare&&c.pos<next.getStart(file)&&statement.end<=c.pos)||diagnostics.some((d) =>d.start<n.end&&n.getStart(file)<d.end))return null;
    const hs=checker.getSymbolAtLocation(operand.expression),helper=hs?.valueDeclaration,helperModel=helper&&guardPriorRoots.get(helper),sig=checker.getResolvedSignature(operand);
    if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||!helper.body||helper.asteriskToken||helper.typeParameters||helper.modifiers?.some((t) =>t.kind!==K.ExportKeyword)||!plainFormal(helper)||!selected(helper.parameters[0].name,helper.parameters[0])||!helper.type||helper.type.kind!==K.BooleanKeyword||!selected(operand.expression,helper)||structurallyDiagnosedHeader(helper)||duplicateDiagnostics.some((d) =>inDeclarationHeader(d,helper))||sig?.declaration!==helper||!(checker.getReturnTypeOfSignature(sig).flags&ts.TypeFlags.Boolean)||helperModel?.op!=="define"||helperModel.kind!=="function"||origins.get(helperModel)!==helper||containsOpaque({params:helperModel.params,returns:helperModel.returns}))return null;
    const cs=checker.getSymbolAtLocation(call.expression),binding=cs?.declarations?.[0],clause=binding?.parent?.parent,im=clause?.parent,prior=im&&guardPriorRoots.get(im),from=im?.moduleSpecifier;
    if(!binding||!ts.isImportSpecifier(binding)||!selected(call.expression,binding)||binding.isTypeOnly||!ts.isImportClause(clause)||clause.isTypeOnly||!ts.isImportDeclaration(im)||im.parent!==file||!from||!ts.isStringLiteral(from)||prior?.op!=="import"||prior.style!=="named"||origins.get(prior)!==im||!prior.items?.some((x) =>origins.get(x)===binding&&x.name===(binding.propertyName??binding.name).text&&x.alias===(binding.propertyName?(binding.name).text:null))||diagnostics.some((d) =>d.start<im.end&&im.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===from.getStart(file)&&d.end===from.end)))return null;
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
    if(symbol?.declarations?.length!==1||paramIndex<0||formal.parent!==owner||!strictIdentifier(formal.name)||(formal.name).text!==operand.text||checker.getSymbolAtLocation(formal.name)!==symbol||recoveredAmbiguousReference(operand))return null;
    const tokens=n.getChildren(file),keyword=then.getFirstToken(file),last=then.getLastToken(file);
    if(tokens.length!==5||tokens[0].kind!==K.IfKeyword||tokens[0].getText(file)!=="if"||tokens[1].kind!==K.OpenParenToken||tokens[1].getText(file)!=="("||tokens[2]!==n.expression||tokens[3].kind!==K.CloseParenToken||tokens[3].getText(file)!==")"||tokens[4]!==then||!/^\s*$/u.test(source.slice(tokens[1].end,n.expression.getStart(file)))||!/^\s*$/u.test(source.slice(n.expression.end,tokens[3].getStart(file)))||!/^\s*$/u.test(source.slice(tokens[3].end,then.getStart(file)))||keyword?.kind!==K.ReturnKeyword||keyword.getText(file)!=="return"||!/^[ \t]*$/u.test(source.slice(keyword.end,operand.getStart(file))))return null;
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c) =>c.pos<n.end&&n.getStart(file)<c.end))return null;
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
    ctx.actualExpressionComments??=compilerComments(file);
    const inside=ctx.actualExpressionComments.filter((c) =>c.pos<n.end&&n.getStart(file)<c.end);
    if(inside.length){
      const suffix=overloadConditionSuffixMode&&overloadConditionSuffixGap(file,n,ctx.actualExpressionComments);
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
      if(binder?.declarations?.length!==1||!owner.parameters.includes(d)||d.parent!==owner||!strictIdentifier(d.name)||checker.getSymbolAtLocation(d.name)!==binder||(d.name).text!==model.parts[0]||symbol&&symbol!==binder)return false;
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
    if(!bindingSymbol||!(bindingSymbol.flags&ts.SymbolFlags.Value)||bindingSymbol.declarations?.length!==1||!binding||binding.getSourceFile()!==file||!binding.name||!strictIdentifier(binding.name)||(binding.name).text!==e.expression.text||checker.getSymbolAtLocation(binding.name)!==bindingSymbol||paramIndex<0||recoveredAmbiguousReference(root))return null;
    if(leafParam<0&&(!ts.isFunctionDeclaration(binding)||binding.parent!==file||!binding.body||!ts.isBlock(binding.body)||binding.body.parent!==binding||binding.asteriskToken||binding.modifiers?.some((t) =>t.kind!==K.ExportKeyword)||bindingSymbol.valueDeclaration!==binding||!checker.getSignatureFromDeclaration(binding)||binding.typeParameters&&!simpleTypeParameters(binding)||structurallyDiagnosedHeader(binding)||duplicateDiagnostics.some((d) =>inDeclarationHeader(d,binding))))return null;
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
    const earlier=ownerBlock.statements.slice(0,ownerBlock.statements.indexOf(n)).filter((x) =>ts.isIfStatement(x)&&overloadConditionSite(x.expression,x));
    if(!earlier.length)return null;
    const formalOf=(id) =>{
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
        ctx.actualExpressionComments??=compilerComments(file);
        provedHead=overloadBareCallHeadMode&&overloadBareCallHeadGap(file,n,ctx.actualExpressionComments);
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
    const directCall=(call,count) =>{
      if(!ts.isCallExpression(call)||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==count||call.arguments.hasTrailingComma||call.arguments.some((a) =>a.parent!==call))return false;
      const t=call.getChildren(file),args=t[2]?.getChildren(file);
      return t.length===4&&t[0]===call.expression&&t[1].kind===K.OpenParenToken&&t[2].kind===K.SyntaxList&&t[3].kind===K.CloseParenToken&&t[1].end===call.arguments.pos&&t[2].pos===call.arguments.pos&&t[2].end===call.arguments.end&&args.length===2*count-1&&args.every((a,i) =>i%2?a.kind===K.CommaToken:a===call.arguments[i/2]);
    };
    const member=(node,name) =>{
      if(!ts.isPropertyAccessExpression(node)||node.questionDotToken||ts.isOptionalChain(node)||!strictIdentifier(node.name)||(node.name).text!==name||node.expression.parent!==node||node.name.parent!==node)return false;
      const t=node.getChildren(file);return t.length===3&&t[0]===node.expression&&t[1].kind===K.DotToken&&t[2]===node.name;
    };
    const library=(node,name,files) =>{
      const symbol=checker.getSymbolAtLocation(node),ds=symbol?.declarations;
      return !!ds?.length&&symbol.name===name&&ds.every((d) =>d.getSourceFile()!==file&&d.getSourceFile().isDeclarationFile&&files.includes(d.getSourceFile().fileName)&&d.name?.text===name);
    };
    const selected=(call,name,fileName) =>{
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
      if(!ts.isBindingElement(e)||e.parent!==pat||e.propertyName||e.dotDotDotToken||e.initializer||!strictIdentifier(e.name)||names.has((e.name).text)||m.kind!=="ts.binding_element"||m.target?.kind!=="ts.binding_name"||m.target.name!==(e.name).text||origins.get(m)!==e||origins.get(m.target)!==e.name)return null;
      const sym=checker.getSymbolAtLocation(e.name);
      if(sym?.declarations?.length!==1||sym.declarations[0]!==e||recoveredAmbiguousReference(e.name))return null;
      names.add((e.name).text);symbols.push(sym);
    }
    const contextual=checker.getContextualType(arrow),signatures=contextual&&checker.getSignaturesOfType(contextual,ts.SignatureKind.Call);
    if(signatures?.length!==1||checker.typeToString(contextual)!=="(value: [string, unknown], index: number, array: [string, unknown][]) => void"||checker.typeToString(checker.getTypeAtLocation(param))!=="[string, unknown]")return null;
    const body=arrow.body,bodyModel=lambda.expression,ownerSymbol=checker.getSymbolAtLocation(owner.name);
    if(!directCall(body,2)||!strictIdentifier(body.expression)||checker.getSymbolAtLocation(body.expression)!==ownerSymbol||!declarations.slice(0,-1).includes(checker.getResolvedSignature(body)?.declaration)||bodyModel?.kind!=="call"||origins.get(bodyModel)!==body||bodyModel.callee?.kind!=="ref"||bodyModel.callee.name!==(owner.name).text||origins.get(bodyModel.callee)!==body.expression||bodyModel.args.length!==2||!strictIdentifier(body.arguments[0])||checker.getSymbolAtLocation(body.arguments[0])!==symbols[1]||bodyModel.args[0]?.kind!=="ref"||bodyModel.args[0].name!==pat.elements[1].name.text||origins.get(bodyModel.args[0])!==body.arguments[0]||![K.TrueKeyword,K.FalseKeyword].includes(body.arguments[1].kind)||bodyModel.args[1]?.kind!=="literal"||bodyModel.args[1].type!=="boolean"||bodyModel.args[1].value!==(body.arguments[1].kind===K.TrueKeyword)||origins.get(bodyModel.args[1])!==body.arguments[1])return null;
    // A selected overload can be a compiler recovery signature even when
    // declaration identity is exact. Reject actual call-resolution
    // diagnostics in this call tree only, not unrelated source/body errors.
    const callRecovery=new Set([2345,2349,2554,2555,2556,2575,2635,2684,2769]);
    if(diagnostics.some((d) =>callRecovery.has(d.code)&&d.start<root.end&&root.getStart(file)<d.end))return null;
    ctx.actualExpressionComments??=compilerComments(file);
    const inside=ctx.actualExpressionComments.filter((c) =>c.pos<n.end&&n.getStart(file)<c.end);
    if(inside.length){
      const headGap=bare&&provedHead;
      if(!headGap?.comments?.length||inside.length!==headGap.comments.length||!inside.every((c,i) =>c===headGap.comments[i]))return null;
    }
    if(recoveredAmbiguousReference(n))return null;
    return {n,value,owner,declarations,earlier,guard,formal,bare,block,next,statement,stmt,root,invoke,receiver,receiverModel,arrow,lambda,param,pat,mp,body,bodyModel};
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
  const L="lib.es5.d.ts",I=K.InterfaceDeclaration,V=K.VariableDeclaration,arrayDs=[[L,I,57628,70549],[L,V,70873,70896],["lib.es2015.core.d.ts",I,853,3518],["lib.es2015.iterable.d.ts",I,2710,3130],["lib.es2015.symbol.wellknown.d.ts",I,3117,3361],["lib.es2016.array.include.d.ts",I,853,1208],["lib.es2019.array.d.ts",I,2152,3162],["lib.es2022.array.d.ts",I,853,1105]];
  // STMT-02 packet 1: preserve a direct compiler Else→If, not an
  // authored Block containing an If. Work only on surviving modeled lists.
  function exactElseChildBlock(n,w){
    if(!n||!ts.isBlock(n)||!Array.isArray(w)||n.statements.length!==w.length)return false;
    const c=n.getChildren(file),parts=c[1]?.getChildren(file);
    return c.length===3&&c[0].kind===K.OpenBraceToken&&c[0].getText(file)==="{"&&c[1].kind===K.SyntaxList&&parts.length===w.length&&c[2].kind===K.CloseBraceToken&&c[2].getText(file)==="}"&&c[2].end===n.end&&w.every((m,i) =>origins.get(m)===n.statements[i]&&parts[i]===n.statements[i]&&n.statements[i].parent===n);
  }
  const { strictBareBitwiseSelfAssignmentSite, strictWhileConditionSites } = bindStrictLoops({
    K, file, checker, diagnostics, origins, bindingNames, diagnosedName, duplicateDiagnostics,
    containsOpaque, strictIdentifier, structurallyDiagnosedHeader, strictExpressions, exactElseChildBlock,
    bareBitwiseSelfAssignmentMode, bareBitwiseInitializerMode, whileConditionMode, inclusiveWhileMode, expressionMode,
    get actualExpressionComments() { return ctx.actualExpressionComments; },
    set actualExpressionComments(value) { ctx.actualExpressionComments = value; },
  });
  function exactElseChildSite(a,m){
      if(m?.op!=="if"||origins.get(m)!==a||origins.get(m.condition)!==a.expression||a.expression.parent!==a||a.thenStatement.parent!==a||!exactElseChildBlock(a.thenStatement,m.then)||!!a.elseStatement!==(m.else!==null))return false;
      const c=a.getChildren(file),real=(t,k,x) =>t?.kind===k&&t.getText(file)===x,blank=(x,y) =>x.end<=y.getStart(file)&&/^\s*$/u.test(source.slice(x.end,y.getStart(file)));
      return c.length===(a.elseStatement?7:5)&&real(c[0],K.IfKeyword,"if")&&real(c[1],K.OpenParenToken,"(")&&c[2]===a.expression&&real(c[3],K.CloseParenToken,")")&&c[4]===a.thenStatement&&blank(c[3],c[4])&&(!a.elseStatement||real(c[5],K.ElseKeyword,"else")&&c[6]===a.elseStatement&&c[6].parent===a&&blank(c[4],c[5])&&blank(c[5],c[6]));
  }
  function directElseChildStructure(n,w){
    if(!n||!ts.isIfStatement(n)||!n.elseStatement||!ts.isIfStatement(n.elseStatement)||w?.op!=="if"||w.directElseIf||w.unbracedThen||w.else?.length!==1||containsOpaque(w))return false;
    const inner=n.elseStatement,im=w.else[0];
    if(inner.elseStatement&&!ts.isBlock(inner.elseStatement))return false;
    ctx.actualExpressionComments??=compilerComments(file);
    return exactElseChildSite(n,w)&&exactElseChildSite(inner,im)&&n.end===inner.end&&(!inner.elseStatement?im.else===null:exactElseChildBlock(inner.elseStatement,im.else))&&!ctx.actualExpressionComments.some((c) =>c.pos<n.end&&n.getStart(file)<c.end);
  }
  // LIRA-267: common pure projection for a caller-proved binary shape,
  // optionally enclosed by exactly one real authored group. No owner
  // admission or mutation is performed here. Both roots must stage before
  // any origin, leaf or surviving model is replaced.
  function stageNativeBinaryGroup(root,model,binary,operator){
    const real=(n,k,x) =>n?.kind===k&&n.getText(file)===x;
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
    const real=(n,k,x) =>n?.kind===k&&n.getText(file)===x,mapped=(n,x) =>!!n&&!!x&&origins.get(x)===n;
    const selected=(n,d,flags) =>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(n)&&checker.resolveName(n.text,n,flags,false)===checker.getSymbolAtLocation(n);
    const typeOf=(n) =>checker.getTypeAtLocation(n),number=(n) =>!!n&&typeOf(n).flags===ts.TypeFlags.Number;
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||!owner.name||owner.name.parent!==owner||!selected(owner.name,owner,ts.SymbolFlags.Value)||owner.asteriskToken||owner.modifiers?.some((t) =>t.kind!==K.ExportKeyword)||!owner.getChildren(file).some((t) =>real(t,K.FunctionKeyword,"function"))||!body||body.parent!==owner||!exactElseChildBlock(body,model.body)||body.statements.length<1||body.statements.length>2||containsOpaque(model)||structurallyDiagnosedHeader(owner)||file.parseDiagnostics?.length||diagnostics.some((d) =>d.start<owner.end&&owner.getStart(file)<d.end)||file.statements.some((x) =>x!==owner&&ts.isFunctionDeclaration(x)&&x.name?.text===(owner.name).text)||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!selected(tp.name,tp,ts.SymbolFlags.Type)||!formal||owner.parameters.length!==1||owner.parameters.hasTrailingComma||formal.parent!==owner||!selected(formal.name,formal,ts.SymbolFlags.Value)||checker.getSymbolAtLocation(formal.name).valueDeclaration!==formal||formal.dotDotDotToken||formal.questionToken||formal.initializer||formal.modifiers?.length||!mapped(formal,fm)||competingGlobal(file.statements,"Array",!ts.isExternalModule(file)))return null;
    const ownerT=typeOf(tp.name),arr=typeOf(formal.name),ft=formal.type;
    const ownT=(n) =>!!n&&ts.isTypeReferenceNode(n)&&!n.typeArguments&&selected(n.typeName,tp,ts.SymbolFlags.Type)&&typeOf(n)===ownerT;
    function ownArray(n){if(!n||!ts.isArrayTypeNode(n)||!ownT(n.elementType)||n.elementType.parent!==n)return false;const a=n.getChildren(file);return a.length===3&&a[0]===n.elementType&&real(a[1],K.OpenBracketToken,"[")&&real(a[2],K.CloseBracketToken,"]")&&typeOf(n)===arr;}
    if(ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==(tp.name).text||model.typeBounds||!ownArray(ft)||ft.parent!==formal||!checker.isArrayType(arr)||!exactLibrarySymbol(arr.target?.symbol,"Array",arrayDs)||checker.getTypeArguments(arr).length!==1||checker.getTypeArguments(arr)[0]!==ownerT||fm.name!==(formal.name).text||fm.type?.kind!=="list"||fm.type.element!==(tp.name).text||!rt||!ts.isTupleTypeNode(rt)||rt.parent!==owner||rt.elements.length!==2||rt.elements.hasTrailingComma||!ownArray(rt.elements[0])||!ownT(rt.elements[1])||!checker.isTupleType(typeOf(rt))||checker.getTypeArguments(typeOf(rt))[0]!==arr||checker.getTypeArguments(typeOf(rt))[1]!==ownerT||!mapped(rt,model.returns)||model.returns.kind!=="ts.tuple"||model.returns.elements?.length!==2||model.returns.elements[0].type?.kind!=="list"||model.returns.elements[0].type.element!==(tp.name).text||model.returns.elements[1].type!==(tp.name).text)return null;
    const pc=formal.getChildren(file),tc=rt.getChildren(file),tl=tc[1]?.getChildren(file);if(pc.length!==3||pc[0]!==formal.name||!real(pc[1],K.ColonToken,":")||pc[2]!==ft||tc.length!==3||!real(tc[0],K.OpenBracketToken,"[")||tc[1].kind!==K.SyntaxList||tl.length!==3||tl[0]!==rt.elements[0]||!real(tl[1],K.CommaToken,",")||tl[2]!==rt.elements[1]||!real(tc[2],K.CloseBracketToken,"]"))return null;
    const refId=(n) =>selected(n,formal,ts.SymbolFlags.Value)&&checker.getSymbolAtLocation(n).valueDeclaration===formal&&typeOf(n)===arr;
    function member(n,m,name,start,end,kind){if(!n||!ts.isPropertyAccessExpression(n)||n.questionDotToken||ts.isOptionalChain(n)||!refId(n.expression)||!real(n.name,K.Identifier,name)||n.expression.parent!==n||n.name.parent!==n||!mapped(n,m)||m.kind!=="member"||m.parts?.length!==2||m.parts[0]!==(formal.name).text||m.parts[1]!==name)return false;const c=n.getChildren(file),ds=checker.getSymbolAtLocation(n.name)?.declarations;return c.length===3&&c[0]===n.expression&&real(c[1],K.DotToken,".")&&c[2]===n.name&&ds?.length===1&&ds[0].kind===kind&&ds[0].getSourceFile().fileName===L&&ds[0].getStart()===start&&ds[0].end===end;}
    const length=(n,m) =>member(n,m,"length",57779,57794,K.PropertySignature)&&number(n);
    const lit=(n,m,spell,val) =>real(n,K.NumericLiteral,spell)&&mapped(n,m)&&m.kind==="literal"&&m.type==="number"&&m.value===val&&typeOf(n).flags===ts.TypeFlags.NumberLiteral;
    ctx.actualExpressionComments??=compilerComments(file);if(ctx.actualExpressionComments.some((c) =>c.pos<owner.end&&owner.getStart(file)<c.end))return null;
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
    if(sc.length!==3||!real(sc[0],K.ReturnKeyword,"return")||sc[1]!==list||!real(sc[2],K.SemicolonToken,";")||lc.length!==3||!real(lc[0],K.OpenBracketToken,"[")||lc[1].kind!==K.SyntaxList||ll.length!==3||ll[0]!==call||!real(ll[1],K.CommaToken,",")||ll[2]!==ix||!real(lc[2],K.CloseBracketToken,"]")||!ts.isCallExpression(call)||call.parent!==list||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==2||call.arguments.hasTrailingComma||!mapped(call,cm)||cm.kind!=="call"||cm.args?.length!==2||!member(call.expression,cm.callee,"slice",60242,60283,K.MethodSignature)||call.expression.parent!==call||!lit(call.arguments[0],cm.args[0],"0",0)||!ts.isElementAccessExpression(ix)||ix.parent!==list||ix.questionDotToken||ts.isOptionalChain(ix)||!refId(ix.expression)||!mapped(ix,im)||im.kind!=="index"||!mapped(ix.expression,im.target)||im.target.kind!=="ref"||im.target.name!==(formal.name).text||typeOf(ix)!==ownerT)return null;
    const cc=call.getChildren(file),cl=cc[2]?.getChildren(file),ic=ix.getChildren(file),sig=checker.getResolvedSignature(call),slice=checker.getSymbolAtLocation(call.expression.name);
    if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cl.length!==3||cl[0]!==call.arguments[0]||!real(cl[1],K.CommaToken,",")||cl[2]!==call.arguments[1]||!real(cc[3],K.CloseParenToken,")")||call.arguments.some((n) =>n.parent!==call)||ic.length!==4||ic[0]!==ix.expression||!real(ic[1],K.OpenBracketToken,"[")||ic[2]!==ix.argumentExpression||!real(ic[3],K.CloseBracketToken,"]")||ix.expression.parent!==ix||ix.argumentExpression.parent!==ix||sig?.declaration!==slice.declarations[0]||sig.parameters.length!==2||checker.getReturnTypeOfSignature(sig)!==arr||typeOf(call)!==arr)return null;
    function stage(root,m){const binary=ts.isParenthesizedExpression(root)?root.expression:root;if(!ts.isBinaryExpression(binary)||!real(binary.operatorToken,K.MinusToken,"-")||!number(binary)||m.kind!=="binary"||m.op!=="-"||!length(binary.left,m.left)||!lit(binary.right,m.right,"1",1))return null;return stageNativeBinaryGroup(root,m,binary,"-");}
    const a=stage(call.arguments[1],cm.args[1]),b=stage(ix.argumentExpression,im.index);if(!a||!b)return null;
    return [{container:cm.args,key:1,...a},{container:im,key:"index",...b}];
  }
  function ordinaryDirectElseChildren(model,roots){
    const owner=origins.get(model),accepted=[];
    const selected=(n,d) =>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d;
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||!owner.name||!selected(owner.name,owner)||owner.asteriskToken||owner.modifiers?.some((t) =>t.kind!==K.ExportKeyword)||!owner.body||model?.op!=="define"||model.kind!=="function"||!exactElseChildBlock(owner.body,model.body)||containsOpaque(model)||owner.parameters.length!==model.params?.length||!owner.parameters.every((p,i) =>p.name&&selected(p.name,p)&&p.type&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&origins.get(model.params[i])===p)||structurallyDiagnosedHeader(owner)||file.parseDiagnostics?.length||diagnostics.some((d) =>d.start<owner.end&&owner.getStart(file)<d.end))return accepted;
    // TS recovery may split an inconsistent exported overload group into
    // declaration-local symbols. The read-site symbol alone is insufficient.
    // Require one genuine ordinary top-level name and its actual visible value.
    if(checker.resolveName((owner.name).text,owner,ts.SymbolFlags.Value,false)!==checker.getSymbolAtLocation(owner.name)||file.statements.some((x) =>x!==owner&&ts.isFunctionDeclaration(x)&&x.name?.text===(owner.name).text))return accepted;
    // A structural marker must not silently activate new binary/grouping
    // projections. Only existing stable condition roots, with actual value
    // identity, qualify. Unproved conditions remain on their prior route.
    function stable(n,m){
      if(!n||!m||origins.get(m)!==n)return false;
      if(strictExpressions.has(m))return m.text===n.getText(file);
      if(m.kind==="literal")return [K.TrueKeyword,K.FalseKeyword,K.NullKeyword,K.StringLiteral,K.NumericLiteral].includes(n.kind);
      if(m.kind==="ref")return selected(n,checker.getSymbolAtLocation(n)?.declarations?.[0])&&m.name===n.text;
      if(m.kind==="call")return ts.isCallExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&!n.typeArguments&&!n.arguments.hasTrailingComma&&m.callee?.kind==="ref"&&stable(n.expression,m.callee)&&n.arguments.length===m.args?.length&&n.arguments.every((a,i) =>stable(a,m.args[i]))&&!!checker.getResolvedSignature(n)?.declaration;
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
      if(!directElseComparatorMode||!expressionMode||owner.typeParameters?.length||!owner.name||owner.name.parent!==owner||!owner.getChildren(file).some((t) =>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||block!==owner.body&&(!ts.isWhileStatement(block.parent)||block.parent.statement!==block||block.parent.parent!==owner.body)||!directElseChildStructure(n,w)||!n.elseStatement.elseStatement||!cleanReferences(n))return null;
      const a=n.expression,b=n.elseStatement.expression,am=w.condition,bm=w.else[0].condition;
      const real=(t,k,x) =>t?.kind===k&&t.getText(file)===x;
      const mapped=(t,m) =>!!t&&!!m&&origins.get(m)===t;
      const unique=(t,d) =>selected(t,d)&&checker.getSymbolAtLocation(t).valueDeclaration===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const number=(t) =>checker.getTypeAtLocation(t)?.flags===ts.TypeFlags.Number;
      const ref=(t,m,d) =>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const exactBinary=(t,m,k,spell) =>{
        if(!ts.isBinaryExpression(t)||!mapped(t,m)||!real(t.operatorToken,k,spell)||!strictIdentifier(t.left)||!real(t.right,K.NumericLiteral,"0")||!mapped(t.right,m.right)||m.right.kind!=="literal"||m.right.type!=="number"||m.right.value!==0||t.left.parent!==t||t.right.parent!==t)return false;
        const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;
      };
      if(!exactBinary(a,am,K.LessThanToken,"<")||!exactBinary(b,bm,K.GreaterThanToken,">")||am.kind!=="ts.grouped_binary"||am.operator!=="<"||!stable(a,am)||bm.kind!=="binary"||bm.op!==">"||!number(a.left)||!number(b.left))return null;
      const d=checker.getSymbolAtLocation(a.left)?.valueDeclaration,list=d?.parent,st=list?.parent,at=block.statements.indexOf(st),dm=models[at],call=d?.initializer,cm=dm?.init;
      if(!d||!ts.isVariableDeclaration(d)||!list||!ts.isVariableDeclarationList(list)||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!st||!ts.isVariableStatement(st)||st.parent!==block||at<0||at>=i||d.end>=n.getStart(file)||d.exclamationToken||!strictIdentifier(d.name)||!number(d.name)||dm?.op!=="define"||dm.kind!=="constant"||dm.name!==(d.name).text||!mapped(st,dm)||!ref(a.left,am.left,d)||!ref(b.left,bm.left,d)||!call||!ts.isCallExpression(call)||call.parent!==d||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==1||call.arguments.hasTrailingComma||!strictIdentifier(call.expression)||!strictIdentifier(call.arguments[0])||cm?.kind!=="call"||cm.args?.length!==1||!mapped(call,cm)||!real(st.getLastToken(file),K.SemicolonToken,";"))return null;
      const cc=call.getChildren(file),lc=list.getChildren(file);
      if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cc[2].getChildren(file).length!==1||cc[2].getChildren(file)[0]!==call.arguments[0]||!real(cc[3],K.CloseParenToken,")")||call.expression.parent!==call||call.arguments[0].parent!==call||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d)return null;
      const formal=checker.getSymbolAtLocation(call.expression)?.valueDeclaration,fi=owner.parameters.indexOf(formal),ft=formal?.type,fp=ft?.parameters?.[0],sig=checker.getResolvedSignature(call);
      if(fi<0||!ref(call.expression,cm.callee,formal)||!ft||!ts.isFunctionTypeNode(ft)||ft.parent!==formal||ft.typeParameters?.length||ft.parameters.length!==1||ft.parameters.hasTrailingComma||!fp||!strictIdentifier(fp.name)||(fp.name).text==="this"||fp.questionToken||fp.dotDotDotToken||fp.initializer||fp.modifiers?.length||!real(fp.type,K.NumberKeyword,"number")||!real(ft.type,K.NumberKeyword,"number")||sig?.declaration!==ft||sig.parameters.length!==1||sig.parameters[0].valueDeclaration!==fp||checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number||checker.getTypeAtLocation(call).flags!==ts.TypeFlags.Number||origins.get(model.params[fi])!==formal)return null;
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
      const names=new Set([(d.name).text,(formal.name).text,(argd.name).text]);let shadow=false;
      function visit(t){if(ts.isVariableDeclaration(t)||ts.isParameter(t)||ts.isFunctionDeclaration(t)||ts.isClassDeclaration(t))if(t.name&&bindingNames(t.name).some((id) =>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      return {inner:bm,node:b};
    }
    // LIRA-263: independent proof of a same-source instantiated two-argument
    // generic comparator in a real own for-of loop. The prior numeric
    // one-argument proof and the general strict expression site are unchanged.
    function genericComparatorAt(n,w,block,models,i){
      const loop=block.parent,li=owner.body.statements.indexOf(loop),lm=model.body[li],tp=owner.typeParameters?.[0];
      if(!genericForOfComparatorMode||!expressionMode||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!owner.name||owner.name.parent!==owner||!owner.getChildren(file).some((t) =>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||li<0||!ts.isForOfStatement(loop)||loop.parent!==owner.body||loop.statement!==block||loop.awaitModifier||lm?.op!=="for"||lm.body!==models||origins.get(lm)!==loop||!directElseChildStructure(n,w)||!n.elseStatement.elseStatement||!cleanReferences(n))return null;
      const a=n.expression,b=n.elseStatement.expression,am=w.condition,bm=w.else[0].condition;
      const real=(t,k,x) =>t?.kind===k&&t.getText(file)===x,mapped=(t,m) =>!!t&&!!m&&origins.get(m)===t;
      const unique=(t,d) =>selected(t,d)&&checker.getSymbolAtLocation(t).valueDeclaration===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const typeSelected=(t,d) =>selected(t,d)&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(d.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Type,false)===checker.getSymbolAtLocation(t);
      const typeRef=(t,d) =>!!t&&ts.isTypeReferenceNode(t)&&!t.typeArguments&&typeSelected(t.typeName,d);
      const ownerT=checker.getTypeAtLocation(tp.name),sameT=(t) =>!!t&&checker.getTypeAtLocation(t)===ownerT,number=(t) =>!!t&&checker.getTypeAtLocation(t).flags===ts.TypeFlags.Number;
      const ref=(t,m,d) =>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const diagnosed=(t) =>diagnostics.some((d) =>d.start<t.end&&t.getStart(file)<d.end),commented=(t) =>ctx.actualExpressionComments.some((c) =>c.pos<t.end&&t.getStart(file)<c.end);
      if(!typeSelected(tp.name,tp)||ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==(tp.name).text||model.typeBounds)return null;
      function binary(t,m,k,spell){
        if(!ts.isBinaryExpression(t)||!mapped(t,m)||!real(t.operatorToken,k,spell)||!strictIdentifier(t.left)||!real(t.right,K.NumericLiteral,"0")||!mapped(t.right,m.right)||m.right.kind!=="literal"||m.right.type!=="number"||m.right.value!==0||t.left.parent!==t||t.right.parent!==t||!number(t.left))return false;
        const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;
      }
      if(!binary(a,am,K.LessThanToken,"<")||!binary(b,bm,K.GreaterThanToken,">")||am.kind!=="ts.grouped_binary"||am.operator!=="<"||!stable(a,am)||bm.kind!=="binary"||bm.op!==">")return null;
      function singleConst(st,sm,parent){const l=st?.declarationList,d=l?.declarations?.[0];if(!st||!ts.isVariableStatement(st)||st.parent!==parent||st.modifiers?.length||!l||l.parent!==st||!(l.flags&ts.NodeFlags.Const)||l.declarations.length!==1||l.declarations.hasTrailingComma||!d||d.parent!==l||d.type||d.exclamationToken||!strictIdentifier(d.name)||!unique(d.name,d)||!d.initializer||d.initializer.parent!==d||!mapped(st,sm)||sm.op!=="define"||sm.kind!=="constant"||sm.name!==(d.name).text||sm.type!==undefined||!mapped(d.initializer,sm.init)||containsOpaque(sm)||diagnosed(st)||commented(st))return null;const sc=st.getChildren(file),lc=l.getChildren(file),dc=d.getChildren(file);return sc.length===2&&sc[0]===l&&real(sc[1],K.SemicolonToken,";")&&lc.length===2&&real(lc[0],K.ConstKeyword,"const")&&lc[1].kind===K.SyntaxList&&lc[1].getChildren(file).length===1&&lc[1].getChildren(file)[0]===d&&dc.length===3&&dc[0]===d.name&&real(dc[1],K.EqualsToken,"=")&&dc[2]===d.initializer?d:null;}
      const val=singleConst(block.statements[i-1],models[i-1],block),cm=models[i-1]?.init,call=val?.initializer;
      if(!val||!number(val.name)||!ref(a.left,am.left,val)||!ref(b.left,bm.left,val)||!call||!ts.isCallExpression(call)||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==2||call.arguments.hasTrailingComma||!strictIdentifier(call.expression)||!call.arguments.every(strictIdentifier)||cm.kind!=="call"||cm.args?.length!==2||!number(call))return null;
      const cc=call.getChildren(file),cl=cc[2]?.getChildren(file);
      if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cl.length!==3||cl[0]!==call.arguments[0]||!real(cl[1],K.CommaToken,",")||cl[2]!==call.arguments[1]||!real(cc[3],K.CloseParenToken,")")||call.expression.parent!==call||call.arguments.some((t) =>t.parent!==call))return null;
      const formal=checker.getSymbolAtLocation(call.expression)?.valueDeclaration,fi=owner.parameters.indexOf(formal),ft=formal?.type,fm=model.params[fi];
      if(fi<0||!ref(call.expression,cm.callee,formal)||!ft||!ts.isTypeReferenceNode(ft)||ft.parent!==formal||!strictIdentifier(ft.typeName)||ft.typeArguments?.length!==1||ft.typeArguments.hasTrailingComma||!typeRef(ft.typeArguments[0],tp)||!sameT(ft.typeArguments[0])||!mapped(formal,fm)||!mapped(ft,fm.type)||fm.type.kind!=="ts.generic"||fm.type.name!==(ft.typeName).text||fm.type.args?.length!==1||fm.type.args[0]!==(tp.name).text)return null;
      const alias=checker.getSymbolAtLocation(ft.typeName)?.declarations?.[0],ap=alias?.typeParameters?.[0],af=alias?.type,aliasModel=roots.find((x) =>origins.get(x)===alias);
      if(!alias||!ts.isTypeAliasDeclaration(alias)||alias.parent!==file||alias.end>owner.getStart(file)||alias.modifiers?.some((t) =>t.kind!==K.ExportKeyword)||!typeSelected(ft.typeName,alias)||!ap||alias.typeParameters.length!==1||alias.typeParameters.hasTrailingComma||ap.constraint||ap.default||ap.modifiers?.length||!typeSelected(ap.name,ap)||checker.getSymbolAtLocation(ap.name)===checker.getSymbolAtLocation(tp.name)||!af||!ts.isFunctionTypeNode(af)||af.parent!==alias||af.typeParameters?.length||af.parameters.length!==2||af.parameters.hasTrailingComma||!real(af.type,K.NumberKeyword,"number")||!real(alias.getLastToken(file),K.SemicolonToken,";")||diagnosed(alias)||commented(alias)||aliasModel?.op!=="ts.type_alias"||aliasModel.name!==(alias.name).text||aliasModel.typeParameters?.length!==1||!mapped(ap,aliasModel.typeParameters[0])||aliasModel.typeParameters[0].name!==(ap.name).text||!mapped(af,aliasModel.type)||aliasModel.type.kind!=="ts.function"||aliasModel.type.params?.length!==2||aliasModel.type.returns!=="number")return null;
      if(af.parameters[0].name.text===af.parameters[1].name.text||!af.parameters.every((p,j) =>strictIdentifier(p.name)&&(p.name).text!=="this"&&selected(p.name,p)&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&!p.modifiers?.length&&typeRef(p.type,ap)&&mapped(p,aliasModel.type.params[j])&&aliasModel.type.params[j].name===(p.name).text&&aliasModel.type.params[j].type===(ap.name).text))return null;
      const sig=checker.getResolvedSignature(call),ftype=checker.getTypeAtLocation(ft);
      if(ftype.aliasSymbol!==checker.getSymbolAtLocation(alias.name)||ftype.aliasTypeArguments?.length!==1||ftype.aliasTypeArguments[0]!==ownerT||sig?.declaration!==af||sig.parameters.length!==2||sig.typeParameters?.length||!sig.parameters.every((s,j) =>s.valueDeclaration===af.parameters[j]&&checker.getTypeOfSymbolAtLocation(s,call)===ownerT)||checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number)return null;
      const list=loop.initializer,ld=list?.declarations?.[0],lc=loop.getChildren(file),ll=list?.getChildren(file),data=checker.getSymbolAtLocation(loop.expression)?.valueDeclaration,di=owner.parameters.indexOf(data),dt=data?.type,dm=model.params[di];
      if(di<0||di===fi||!strictIdentifier(loop.expression)||!ref(loop.expression,lm.iterable,data)||!dt||!ts.isArrayTypeNode(dt)||!typeRef(dt.elementType,tp)||!sameT(dt.elementType)||!checker.isArrayType(checker.getTypeAtLocation(data.name))||checker.getTypeArguments(checker.getTypeAtLocation(data.name))[0]!==ownerT||!mapped(data,dm)||dm.type?.kind!=="list"||dm.type.element!==(tp.name).text||!list||!ts.isVariableDeclarationList(list)||list.parent!==loop||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!ld||ld.parent!==list||!strictIdentifier(ld.name)||ld.type||ld.initializer||ld.exclamationToken||lm.name!==(ld.name).text||!sameT(ld.name)||!ref(call.arguments[0],cm.args[0],ld)||lc.length!==7||!real(lc[0],K.ForKeyword,"for")||!real(lc[1],K.OpenParenToken,"(")||lc[2]!==list||!real(lc[3],K.OfKeyword,"of")||lc[4]!==loop.expression||!real(lc[5],K.CloseParenToken,")")||lc[6]!==block||ll.length!==2||!real(ll[0],K.ConstKeyword,"const")||ll[1].getChildren(file).length!==1||ll[1].getChildren(file)[0]!==ld)return null;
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
        const sigAt=(t,k,start,end) =>{const s=checker.getResolvedSignature(t),d=s?.declaration;return !!d&&d.getSourceFile().fileName==="lib.es5.d.ts"&&d.kind===k&&d.getStart()===start&&d.end===end&&checker.getReturnTypeOfSignature(s).flags===ts.TypeFlags.Number;};
        const libMember=(t,start,end) =>{const ds=checker.getSymbolAtLocation(t)?.declarations;return ds?.length===1&&ds[0].getSourceFile().fileName==="lib.es5.d.ts"&&ds[0].getStart()===start&&ds[0].end===end;};
        function mathCall(t,m,name,count,start,end){
          if(!t||!ts.isCallExpression(t)||t.questionDotToken||ts.isOptionalChain(t)||t.typeArguments||t.arguments.length!==count||t.arguments.hasTrailingComma||!mapped(t,m)||m.kind!=="call"||m.args?.length!==count||!ts.isPropertyAccessExpression(t.expression)||t.expression.questionDotToken||!real(t.expression.expression,K.Identifier,"Math")||!real(t.expression.name,K.Identifier,name)||!mapped(t.expression,m.callee)||m.callee.kind!=="member"||m.callee.parts?.length!==2||m.callee.parts[0]!=="Math"||m.callee.parts[1]!==name||!libMember(t.expression.name,start,end)||!sigAt(t,K.MethodSignature,start,end))return false;
          const sym=checker.getSymbolAtLocation(t.expression.expression),decl=sym?.valueDeclaration;return exactLibrarySymbol(sym,"Math",mathDs)&&!!decl&&decl.getSourceFile().fileName==="lib.es5.d.ts"&&decl.getStart()===29644&&decl.end===29654&&checker.resolveName("Math",t,ts.SymbolFlags.Value,false)===sym;
        }
        if(!mathCall(arg,im,"floor",1,28060,28085))return null;
        const product=arg.arguments[0],pm=im.args[0],left=product?.left,right=product?.right;
        if(!product||!ts.isBinaryExpression(product)||!mapped(product,pm)||pm.kind!=="ts.grouped_binary"||pm.operator!=="*"||!real(product.operatorToken,K.AsteriskToken,"*")||left.parent!==product||right.parent!==product||!left||!ts.isPropertyAccessExpression(left)||left.questionDotToken||!strictIdentifier(left.expression)||!unique(left.expression,data)||!real(left.name,K.Identifier,"length")||!libMember(left.name,57779,57794)||!mapped(left,pm.left)||pm.left.kind!=="member"||pm.left.parts?.length!==2||pm.left.parts[0]!==(data.name).text||pm.left.parts[1]!=="length"||!mathCall(right,pm.right,"random",0,28883,28900))return null;
      }
      const names=new Set([(val.name).text,(formal.name).text,(data.name).text,(ld.name).text,(pivot.name).text,(tp.name).text,(alias.name).text]);let shadow=false;
      function visit(t){if(ts.isVariableDeclaration(t)||ts.isParameter(t)||ts.isFunctionDeclaration(t)||ts.isClassDeclaration(t)||ts.isTypeAliasDeclaration(t)||ts.isTypeParameterDeclaration(t))if(t.name&&bindingNames(t.name).some((id) =>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      return {inner:bm,node:b,generic:true};
    }
    // LIRA-264: only the direct ordinary final array-rank edge. The two
    // existing shared binaries are promoted only after the entire site proves.
    function arrayLengthElseAt(n,w,block,models,i){
      const tp=owner.typeParameters?.[0];
      if(!arrayLengthElseMode||!expressionMode||block!==owner.body||i!==models.length-1||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!owner.name||owner.name.parent!==owner||!owner.getChildren(file).some((t) =>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||!directElseChildStructure(n,w)||!n.elseStatement.elseStatement||!cleanReferences(n))return null;
      const real=(t,k,x) =>t?.kind===k&&t.getText(file)===x,mapped=(t,m) =>!!t&&!!m&&origins.get(m)===t;
      const unique=(t,d) =>selected(t,d)&&checker.getSymbolAtLocation(t).valueDeclaration===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const typeSelected=(t) =>selected(t,tp)&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(tp.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Type,false)===checker.getSymbolAtLocation(t);
      const typeOf=(t) =>checker.getTypeAtLocation(t),ownerT=typeOf(tp.name),number=(t) =>!!t&&typeOf(t).flags===ts.TypeFlags.Number;
      const ref=(t,m,d) =>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const diagnosed=(t) =>diagnostics.some((d) =>d.start<t.end&&t.getStart(file)<d.end),commented=(t) =>ctx.actualExpressionComments.some((c) =>c.pos<t.end&&t.getStart(file)<c.end);
      if(!typeSelected(tp.name)||ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==(tp.name).text||model.typeBounds||competingGlobal(file.statements,"Array",!ts.isExternalModule(file)))return null;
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
        if(j<0||j>=i||!unique(t.expression,d)||!ts.isVariableStatement(st)||st.parent!==block||st.modifiers?.length||!ts.isVariableDeclarationList(list)||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations[0]!==d||list.declarations.hasTrailingComma||d.parent!==list||!strictIdentifier(d.name)||d.exclamationToken||!dt||!ts.isArrayTypeNode(dt)||dt.parent!==d||!ts.isTypeReferenceNode(dt.elementType)||dt.elementType.typeArguments||!typeSelected(dt.elementType.typeName)||typeOf(dt.elementType)!==ownerT||!init||!ts.isArrayLiteralExpression(init)||init.parent!==d||init.elements.length||!mapped(st,dm)||dm.op!=="define"||dm.kind!=="constant"||dm.name!==(d.name).text||dm.type?.kind!=="list"||dm.type.element!==(tp.name).text||!mapped(init,dm.init)||dm.init.kind!=="list"||dm.init.elements?.length!==0||diagnosed(st)||commented(st))return null;
        const arr=typeOf(d.name),ctx=checker.getContextualType(init),literal=typeOf(init);
        if(!checker.isArrayType(arr)||typeOf(t.expression)!==arr||!exactLibrarySymbol(arr.target?.symbol,"Array",arrayDs)||checker.getTypeArguments(arr).length!==1||checker.getTypeArguments(arr)[0]!==ownerT||ctx!==arr||!checker.isArrayType(literal)||literal.target?.symbol!==arr.target.symbol||checker.getTypeArguments(literal)[0]?.flags!==ts.TypeFlags.Never)return null;
        const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file),tc=dt.getChildren(file),ic=init.getChildren(file);
        if(sc.length!==2||sc[0]!==list||!real(sc[1],K.SemicolonToken,";")||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==5||dc[0]!==d.name||!real(dc[1],K.ColonToken,":")||dc[2]!==dt||!real(dc[3],K.EqualsToken,"=")||dc[4]!==init||tc.length!==3||tc[0]!==dt.elementType||!real(tc[1],K.OpenBracketToken,"[")||!real(tc[2],K.CloseBracketToken,"]")||ic.length!==3||!real(ic[0],K.OpenBracketToken,"[")||ic[1].getChildren(file).length!==0||!real(ic[2],K.CloseBracketToken,"]"))return null;
        return d;
      }
      const lower=arrayDecl(a.right,am.right),again=arrayDecl(plus.left,pm.left),pivots=arrayDecl(plus.right,pm.right);
      if(!lower||again!==lower||!pivots||pivots===lower)return null;
      const names=new Set([(formal.name).text,(lower.name).text,(pivots.name).text,(tp.name).text]);let shadow=false;
      function visit(t){if(ts.isVariableDeclaration(t)||ts.isParameter(t)||ts.isFunctionDeclaration(t)||ts.isClassDeclaration(t)||ts.isTypeAliasDeclaration(t)||ts.isTypeParameterDeclaration(t))if(t.name&&bindingNames(t.name).some((id) =>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      return {inner:bm,node:b,plus:pm,plusNode:plus,arrayLength:true};
    }
    // LIRA-268: a finite maximal three-arm owner and dependency proof. The
    // earlier shared stage helper handles both bare binary roots; neither
    // condition nor direct edge is committed until the whole site survives.
    function cleanComparatorChainAt(n,w,block,models,i){
      const tp=owner.typeParameters?.[0],loop=block.parent,li=owner.body.statements.indexOf(loop),lm=model.body[li];
      if(!cleanComparatorChainMode||!expressionMode||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||owner.name.parent!==owner||!owner.getChildren(file).some((t) =>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||owner.parameters.length!==3||owner.parameters.hasTrailingComma||li<0||!ts.isWhileStatement(loop)||loop.parent!==owner.body||loop.statement!==block||lm?.op!=="while"||lm.body!==models||origins.get(lm)!==loop||loop.expression.kind!==K.TrueKeyword||lm.condition?.kind!=="literal"||lm.condition.value!==true||i<3||competingGlobal(file.statements,"ReadonlyArray",!ts.isExternalModule(file),true))return null;
      const real=(t,k,x) =>t?.kind===k&&t.getText(file)===x,mapped=(t,m) =>!!t&&!!m&&origins.get(m)===t;
      const unique=(t,d,flags=ts.SymbolFlags.Value) =>selected(t,d)&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,flags,false)===checker.getSymbolAtLocation(t)&&(flags!==ts.SymbolFlags.Value||checker.getSymbolAtLocation(t).valueDeclaration===d);
      const typeOf=(t) =>checker.getTypeAtLocation(t),ownerT=typeOf(tp.name),sameT=(t) =>!!t&&typeOf(t)===ownerT,number=(t) =>!!t&&typeOf(t).flags===ts.TypeFlags.Number;
      const ref=(t,m,d) =>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const ownT=(t) =>!!t&&ts.isTypeReferenceNode(t)&&!t.typeArguments&&unique(t.typeName,tp,ts.SymbolFlags.Type)&&sameT(t);
      const lit=(t,m,spell,val) =>real(t,K.NumericLiteral,spell)&&mapped(t,m)&&m.kind==="literal"&&m.type==="number"&&m.value===val;
      if(!unique(tp.name,tp,ts.SymbolFlags.Type)||ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==(tp.name).text||model.typeBounds||!real(owner.type,K.NumberKeyword,"number")||model.returns!=="number")return null;
      const arms=[n,n.elseStatement,n.elseStatement?.elseStatement],wm=[w,w.else?.[0],w.else?.[0]?.else?.[0]];
      if(arms.some((a) =>!a||!ts.isIfStatement(a))||arms[2].elseStatement||wm.some((m) =>!m||m.directElseIf||m.unbracedThen)||!arms.every((a,j) =>exactElseChildSite(a,wm[j]))||wm[0].else?.length!==1||wm[1].else?.length!==1||wm[2].else!==null||arms[0].end!==arms[1].end||arms[1].end!==arms[2].end||!cleanReferences(n,new Set(arms)))return null;
      // Only a single standalone line comment at each actual arm's first
      // leading gap can coexist with this proof. No bridge or interior
      // comments and no directive semantics are admitted. The existing
      // trivia collector owns and maps these real Block gaps after marking.
      ctx.actualExpressionComments??=compilerComments(file);
      const comments=ctx.actualExpressionComments.filter((c) =>c.pos<owner.end&&owner.getStart(file)<c.end);
      if(comments.length){
        if(comments.length!==3)return null;
        for(const [j,a] of arms.entries()){
          const b=a.thenStatement,first=b.statements[0],opening=b.getChildren(file)[0];if(!first)return null;
          const rs=(ts.getLeadingCommentRanges(source,opening.end)??[]).filter((c) =>c.pos>=opening.end&&c.end<=first.getStart(file));
          const c=rs[0],text=c&&source.slice(c.pos,c.end);
          if(rs.length!==1||c.kind!==K.SingleLineCommentTrivia||!c.hasTrailingNewLine||!/^\/\/(?!\s*(?:[@#]|\/))[^\r\n]*$/u.test(text)||!/^\s*$/u.test(source.slice(opening.end,c.pos))||!/[\r\n]/u.test(source.slice(opening.end,c.pos))||!/^\s*$/u.test(source.slice(c.end,first.getStart(file)))||!/[\r\n]/u.test(source.slice(c.end,first.getStart(file)))||comments[j].pos!==c.pos||comments[j].end!==c.end)return null;
        }
      }
      const readonlyDs=[[L,I,47983,57454],["lib.es2015.core.d.ts",I,13066,14683],["lib.es2015.iterable.d.ts",I,3730,4182],["lib.es2015.symbol.wellknown.d.ts",I,3363,3624],["lib.es2016.array.include.d.ts",I,1210,1573],["lib.es2019.array.d.ts",I,1132,2150],["lib.es2022.array.d.ts",I,1107,1367]];
      function ordinaryDecl(st,m,container,kind){
        const list=st?.declarationList,d=list?.declarations?.[0],keyword=kind==="const"?K.ConstKeyword:K.LetKeyword;
        if(!st||!ts.isVariableStatement(st)||st.parent!==container||st.modifiers?.length||!list||list.parent!==st||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!unique(d.name,d)||d.type||d.exclamationToken||!d.initializer||d.initializer.parent!==d||!mapped(st,m)||m?.op!=="define"||m.kind!==(kind==="const"?"constant":"variable")||m.name!==(d.name).text||!mapped(d.initializer,m.init)||!real(st.getLastToken(file),K.SemicolonToken,";"))return null;
        const lc=list.getChildren(file),dc=d.getChildren(file);return lc.length===2&&real(lc[0],keyword,kind)&&lc[1].getChildren(file).length===1&&lc[1].getChildren(file)[0]===d&&dc.length===3&&dc[0]===d.name&&real(dc[1],K.EqualsToken,"=")&&dc[2]===d.initializer?d:null;
      }
      const val=ordinaryDecl(block.statements[i-1],models[i-1],block,"const"),call=val?.initializer,cm=models[i-1]?.init;
      const operands=[ordinaryDecl(block.statements[i-3],models[i-3],block,"const"),ordinaryDecl(block.statements[i-2],models[i-2],block,"const")];
      if(!val||!number(val.name)||operands.some((d) =>!d||!sameT(d.name))||!call||!ts.isCallExpression(call)||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||call.arguments.length!==2||call.arguments.hasTrailingComma||cm.kind!=="call"||cm.args?.length!==2||!number(call)||!operands.every((d,j) =>ref(call.arguments[j],cm.args[j],d)&&sameT(call.arguments[j])))return null;
      const cc=call.getChildren(file),cl=cc[2]?.getChildren(file);
      if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cl.length!==3||cl[0]!==call.arguments[0]||!real(cl[1],K.CommaToken,",")||cl[2]!==call.arguments[1]||!real(cc[3],K.CloseParenToken,")")||call.expression.parent!==call||call.arguments.some((t) =>t.parent!==call))return null;
      const cf=owner.parameters[2],ct=cf.type,cfm=model.params[2],sig=checker.getResolvedSignature(call);
      if(!ref(call.expression,cm.callee,cf)||!ts.isFunctionTypeNode(ct)||ct.parent!==cf||ct.typeParameters?.length||ct.parameters.length!==2||ct.parameters.hasTrailingComma||!real(ct.type,K.NumberKeyword,"number")||!mapped(ct,cfm.type)||cfm.type?.kind!=="ts.function"||cfm.type.params?.length!==2||cfm.type.returns!=="number"||ct.parameters[0].name.text===ct.parameters[1].name.text||!ct.parameters.every((p,j) =>strictIdentifier(p.name)&&(p.name).text!=="this"&&selected(p.name,p)&&p.parent===ct&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&!p.modifiers?.length&&ownT(p.type)&&mapped(p,cfm.type.params[j])&&cfm.type.params[j].name===(p.name).text&&cfm.type.params[j].type===(tp.name).text)||sig?.declaration!==ct||sig.parameters.length!==2||sig.typeParameters?.length||!sig.parameters.every((s,j) =>s.valueDeclaration===ct.parameters[j]&&checker.getTypeOfSymbolAtLocation(s,call)===ownerT)||checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number)return null;
      const indices=[];
      for(const [j,d]of operands.entries()){
        const formal=owner.parameters[j],fm=model.params[j],ft=formal.type,arr=typeOf(formal.name),ix=d.initializer,im=models[i-3+j].init;
        if(!ft||!ts.isTypeReferenceNode(ft)||ft.parent!==formal||!real(ft.typeName,K.Identifier,"ReadonlyArray")||ft.typeArguments?.length!==1||ft.typeArguments.hasTrailingComma||!ownT(ft.typeArguments[0])||!mapped(ft,fm.type)||fm.type?.kind!=="ts.generic"||fm.type.name!=="ReadonlyArray"||fm.type.args?.length!==1||fm.type.args[0]!==(tp.name).text||typeOf(ft)!==arr||!exactLibrarySymbol(arr.target?.symbol,"ReadonlyArray",readonlyDs)||checker.getSymbolAtLocation(ft.typeName)!==arr.target.symbol||checker.getTypeArguments(arr).length!==1||checker.getTypeArguments(arr)[0]!==ownerT||!ts.isElementAccessExpression(ix)||ix.questionDotToken||ts.isOptionalChain(ix)||im.kind!=="index"||!ref(ix.expression,im.target,formal)||!sameT(ix)||!number(ix.argumentExpression))return null;
        const ic=ix.getChildren(file);if(ic.length!==4||ic[0]!==ix.expression||!real(ic[1],K.OpenBracketToken,"[")||ic[2]!==ix.argumentExpression||!real(ic[3],K.CloseBracketToken,"]")||ix.expression.parent!==ix||ix.argumentExpression.parent!==ix)return null;
        const idx=checker.getSymbolAtLocation(ix.argumentExpression)?.valueDeclaration,at=owner.body.statements.indexOf(idx?.parent?.parent),idm=model.body[at];
        if(at<0||at>=li||idx!==ordinaryDecl(owner.body.statements[at],idm,owner.body,"let")||!ref(ix.argumentExpression,im.index,idx)||!number(idx.name)||!lit(idx.initializer,idm.init,"0",0))return null;
        indices.push(idx);
      }
      if(indices[0]===indices[1]||indices[0].getStart(file)>=indices[1].getStart(file))return null;
      const names=new Set([(tp.name).text,...owner.parameters.map((p) =>(p.name).text),...indices.map((d) =>(d.name).text),...operands.map((d) =>(d.name).text),(val.name).text]);let shadow=false;
      function visit(t){if(ts.isVariableDeclaration(t)||ts.isParameter(t)||ts.isFunctionDeclaration(t)||ts.isClassDeclaration(t)||ts.isTypeAliasDeclaration(t)||ts.isTypeParameterDeclaration(t))if(t.name&&bindingNames(t.name).some((id) =>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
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
      ctx.actualExpressionComments??=compilerComments(file);
      if(edges.length<2||ctx.actualExpressionComments.some((c) =>c.pos<n.end&&n.getStart(file)<c.end)||!cleanReferences(n,participants))return null;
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
