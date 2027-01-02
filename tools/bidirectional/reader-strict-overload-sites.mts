import { ts } from "./platform.mts";
import { simpleTypeParameters } from "./reader-types.mts";
import { compilerComments } from "./ts-source-trivia.mts";
import { overloadConditionSuffixGap, overloadBareCallHeadGap } from "./ts-trivia-preserve.mts";

// Overload guard, return, assignment, and arrow-argument proofs.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictOverloadSiteContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  source: string;
  origins: WeakMap<object, any>;
  diagnosedName(id: NodeLike): boolean;
  duplicateDiagnostics: readonly any[];
  containsOpaque(value: unknown): boolean;
  recoveredAmbiguousReference(n: NodeLike): boolean;
  strictIdentifier(n: NodeLike): boolean;
  inDeclarationHeader(d: any, owner: NodeLike): boolean;
  structurallyDiagnosedHeader(d: NodeLike): boolean;
  overloadGroup(owner: NodeLike): any;
  overloadConditionSite(root: NodeLike, p: NodeLike): any;
  overloadHeaderModels: WeakMap<object, any>;
  guardPriorRoots: WeakMap<object, any>;
  strictOverloadConditions: WeakMap<object, any>;
  overloadGuardMode: boolean;
  overloadReturnMode: boolean;
  overloadAssignmentMode: boolean;
  overloadArrowArgumentMode: boolean;
  overloadConditionMode: boolean;
  overloadConditionSuffixMode: boolean;
  overloadBareCallMode: boolean;
  overloadBareCallHeadMode: boolean;
  unbracedThenMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictOverloadSites(ctx: StrictOverloadSiteContext) {
  const {
    K, file, checker, diagnostics, source, origins, diagnosedName, duplicateDiagnostics, containsOpaque,
    recoveredAmbiguousReference, strictIdentifier, inDeclarationHeader, structurallyDiagnosedHeader,
    overloadGroup, overloadConditionSite, overloadHeaderModels, guardPriorRoots, strictOverloadConditions,
    overloadGuardMode, overloadReturnMode, overloadAssignmentMode, overloadArrowArgumentMode,
    overloadConditionMode, overloadConditionSuffixMode, overloadBareCallMode, overloadBareCallHeadMode, unbracedThenMode,
  } = ctx;
  function strictOverloadGuardSite(n: any, value: any): any{
    if(!overloadGuardMode||n.elseStatement||value.else!==null||value.then.length!==1||containsOpaque(value))return null;
    const block=n.parent,owner=block?.parent,root=n.expression;
    if(!nodeIs("isBlock", block)||!nodeIs("isFunctionDeclaration", owner)||owner.body!==block||block.statements.length!==2||block.statements[0]!==n||!nodeIs("isReturnStatement", block.statements[1])||!nodeIs("isPrefixUnaryExpression", root)||root.operator!==K.ExclamationToken||root.parent!==n)return null;
    const declarations=overloadGroup(owner),header=overloadHeaderModels.get(owner);
    const plainFormal=(d: any) =>d.parameters.length===1&&!d.parameters.hasTrailingComma&&d.parameters.every((p: any) =>strictIdentifier(p.name)&&(p.name).text!=="this"&&p.type&&!p.initializer&&!p.questionToken&&!p.dotDotDotToken&&!p.modifiers?.length);
    if(declarations?.length!==2||!declarations.every(plainFormal))return null;
    const formal=owner.parameters[0];
    function selected(id: any, d: any): any{const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    const real=(t: any, k: any, text: any) =>t?.kind===k&&t.getText(file)===text;
    const grouped=nodeIs("isParenthesizedExpression", root.operand),operand=grouped?root.operand.expression:root.operand;
    if(grouped){const g=root.operand.getChildren(file);if(g.length!==3||!real(g[0],K.OpenParenToken,"(")||g[1]!==operand||!real(g[2],K.CloseParenToken,")")||operand.parent!==root.operand)return null;}
    const rt=root.getChildren(file),it=n.getChildren(file),bt=block.getChildren(file);
    if(rt.length!==2||!real(rt[0],K.ExclamationToken,"!")||rt[1]!==root.operand||root.operand.parent!==root||it.length!==5||!real(it[0],K.IfKeyword,"if")||!real(it[1],K.OpenParenToken,"(")||it[2]!==root||!real(it[3],K.CloseParenToken,")")||it[4]!==n.thenStatement||bt.length!==3||!real(bt[0],K.OpenBraceToken,"{")||bt[1].kind!==K.SyntaxList||bt[1].getChildren(file).length!==2||!bt[1].getChildren(file).every((x: any, i: any) =>x===block.statements[i])||!real(bt[2],K.CloseBraceToken,"}"))return null;
    function exactCall(e: any, argc: any): any{
      if(!nodeIs("isCallExpression", e)||e.questionDotToken||e.typeArguments||!strictIdentifier(e.expression)||e.arguments.length!==argc||e.arguments.hasTrailingComma||e.expression.parent!==e||!e.arguments.every((a: any) =>a.parent===e))return false;
      const t=e.getChildren(file),l=t[2]?.getChildren(file);
      return t.length===4&&t[0]===e.expression&&real(t[1],K.OpenParenToken,"(")&&t[2].kind===K.SyntaxList&&l.length===argc*2-1&&l.every((x: any, i: any) =>i%2?real(x,K.CommaToken,","):x===e.arguments[i/2])&&real(t[3],K.CloseParenToken,")");
    }
    const bare=!nodeIs("isBlock", n.thenStatement),statement=bare?n.thenStatement:n.thenStatement.statements[0];
    if(!statement||!nodeIs("isExpressionStatement", statement)||bare&&statement.parent!==n||!bare&&(n.thenStatement.statements.length!==1||statement.parent!==n.thenStatement)||!exactCall(operand,1)||!exactCall(statement.expression,2)||statement.expression.parent!==statement||!strictIdentifier(operand.arguments[0])||!selected(operand.arguments[0],formal))return null;
    const call=statement.expression,number=call.arguments[0],arg=call.arguments[1],next=block.statements[1];
    if(!nodeIs("isNumericLiteral", number)||!/^(?:0|[1-9][0-9]*)$/u.test(number.getText(file))||!Number.isSafeInteger(Number(number.getText(file)))||!strictIdentifier(arg)||!selected(arg,formal))return null;
    const st=statement.getChildren(file);
    if(st[0]!==call||st.length!==1&&st.length!==2)return null;
    if(st.length===2){if(!real(st[1],K.SemicolonToken,";")||st[1].end!==statement.end)return null;}
    else if(bare){const gap=source.slice(statement.end,next.getStart(file));if(call.end!==statement.end||!real(call.getLastToken(file),K.CloseParenToken,")")||!real(next.getFirstToken(file),K.ReturnKeyword,"return")||!/^\s*$/u.test(gap)||!/[\r\n\u2028\u2029]/u.test(gap))return null;}
    ctx.actualExpressionComments ??=compilerComments(file);
    if(ctx.actualExpressionComments!.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end||bare&&c.pos<next.getStart(file)&&statement.end<=c.pos)||diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end))return null;
    const hs=checker.getSymbolAtLocation(operand.expression),helper=hs?.valueDeclaration,helperModel=helper&&guardPriorRoots.get(helper),sig=checker.getResolvedSignature(operand);
    if(!helper||!nodeIs("isFunctionDeclaration", helper)||helper.parent!==file||!helper.body||helper.asteriskToken||helper.typeParameters||helper.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||!plainFormal(helper)||!selected(helper.parameters[0].name,helper.parameters[0])||!helper.type||helper.type.kind!==K.BooleanKeyword||!selected(operand.expression,helper)||structurallyDiagnosedHeader(helper)||duplicateDiagnostics.some((d: any) =>inDeclarationHeader(d,helper))||sig?.declaration!==helper||!(checker.getReturnTypeOfSignature(sig).flags&ts.TypeFlags.Boolean)||helperModel?.op!=="define"||helperModel.kind!=="function"||origins.get(helperModel)!==helper||containsOpaque({params:helperModel.params,returns:helperModel.returns}))return null;
    const cs=checker.getSymbolAtLocation(call.expression),binding=cs?.declarations?.[0],clause=binding?.parent?.parent,im=clause?.parent,prior=im&&guardPriorRoots.get(im),from=im?.moduleSpecifier;
    if(!binding||!nodeIs("isImportSpecifier", binding)||!selected(call.expression,binding)||binding.isTypeOnly||!nodeIs("isImportClause", clause)||clause.isTypeOnly||!nodeIs("isImportDeclaration", im)||im.parent!==file||!from||!nodeIs("isStringLiteral", from)||prior?.op!=="import"||prior.style!=="named"||origins.get(prior)!==im||!prior.items?.some((x: any) =>origins.get(x)===binding&&x.name===(binding.propertyName??binding.name).text&&x.alias===(binding.propertyName?(binding.name).text:null))||diagnostics.some((d: any) =>d.start<im.end&&im.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===from.getStart(file)&&d.end===from.end)))return null;
    function ref(m: any, a: any): any{return m?.kind==="ref"&&m.name===a.text&&origins.get(m)===a;}
    const condition=value.condition,cm=condition?.expr,child=value.then[0];
    if(condition?.kind!=="unary"||condition.op!=="not"||origins.get(condition)!==root||cm?.kind!=="call"||origins.get(cm)!==operand||!ref(cm.callee,operand.expression)||cm.args?.length!==1||!ref(cm.args[0],operand.arguments[0])||child?.op!=="call"||origins.get(child)!==statement||!ref(child.callee,call.expression)||child.args?.length!==2||child.args[0]?.kind!=="literal"||child.args[0].type!=="number"||child.args[0].value!==Number(number.getText(file))||origins.get(child.args[0])!==number||!ref(child.args[1],arg))return null;
    if(grouped&&!bare)return null;
    return {n,value,owner,header,declarations,formal,root,operand,statement,helper,helperModel,binding,prior,im,grouped,bare,operator:rt[0]};
  }
  function strictOverloadReturnSite(n: any, value: any): any{
    if(!overloadReturnMode||!overloadConditionMode||!unbracedThenMode||n.elseStatement||value.else!==null||value.then.length!==1||containsOpaque(value))return null;
    const condition=strictOverloadConditions.get(value.condition),then=n.thenStatement,child=value.then[0],operand=then.expression;
    if(!condition||condition.root!==n.expression||condition.statement!==n||origins.get(value.condition)!==n.expression||value.condition.text!==n.expression.getText(file)||!nodeIs("isReturnStatement", then)||then.parent!==n||then.end!==n.end||child.op!=="return"||origins.get(child)!==then||!operand||operand.parent!==then||!strictIdentifier(operand)||child.value?.kind!=="ref"||child.value.name!==operand.text||origins.get(child.value)!==operand)return null;
    const {owner,declarations}=condition,block=n.parent;
    if(!nodeIs("isBlock", block)||block!==owner.body||block.parent!==owner)return null;
    const i=block.statements.indexOf(n);if(i<0)return null;
    const symbol=checker.getSymbolAtLocation(operand),formal=symbol?.declarations?.[0],paramIndex=owner.parameters.indexOf(formal);
    if(symbol?.declarations?.length!==1||paramIndex<0||formal.parent!==owner||!strictIdentifier(formal.name)||(formal.name).text!==operand.text||checker.getSymbolAtLocation(formal.name)!==symbol||recoveredAmbiguousReference(operand))return null;
    const tokens=n.getChildren(file),keyword=then.getFirstToken(file),last=then.getLastToken(file);
    if(tokens.length!==5||tokens[0].kind!==K.IfKeyword||tokens[0].getText(file)!=="if"||tokens[1].kind!==K.OpenParenToken||tokens[1].getText(file)!=="("||tokens[2]!==n.expression||tokens[3].kind!==K.CloseParenToken||tokens[3].getText(file)!==")"||tokens[4]!==then||!/^\s*$/u.test(source.slice(tokens[1].end,n.expression.getStart(file)))||!/^\s*$/u.test(source.slice(n.expression.end,tokens[3].getStart(file)))||!/^\s*$/u.test(source.slice(tokens[3].end,then.getStart(file)))||keyword?.kind!==K.ReturnKeyword||keyword.getText(file)!=="return"||!/^[ \t]*$/u.test(source.slice(keyword.end,operand.getStart(file))))return null;
    ctx.actualExpressionComments ??=compilerComments(file);
    if(ctx.actualExpressionComments!.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end))return null;
    if(last?.kind!==K.SemicolonToken||last.getText(file)!==";"||last.end!==then.end){
      const next=block.statements[i+1],nextKeyword=next?.getFirstToken(file);
      if(last?.kind!==K.Identifier||last.getText(file)!==operand.text||last.end!==operand.end||operand.end!==then.end||!next||!nodeIs("isIfStatement", next)||next.parent!==block||nextKeyword?.kind!==K.IfKeyword||nextKeyword.getText(file)!=="if"||nextKeyword.getStart(file)!==next.getStart(file))return null;
      const gap=source.slice(n.end,nextKeyword.getStart(file));
      if(!/^\s*$/u.test(gap)||!/[\r\n\u2028\u2029]/u.test(gap))return null;
    }
    return {n,then,operand,formal,paramIndex,condition,owner,declarations,i};
  }
// LIRA-227: the already modeled native assignment chain is not a
// general expression island. Prove only the exact bare right operand
// of the sole direct member set in this marked overload If's real Block.
  function strictOverloadAssignmentSite(n: any, value: any): any{
    if(!overloadAssignmentMode||!overloadConditionMode||n.elseStatement||value.else!==null||value.then.length!==1||containsOpaque(value))return null;
    const condition=strictOverloadConditions.get(value.condition),block=n.thenStatement,set=value.then[0];
    if(!condition||condition.root!==n.expression||condition.statement!==n||origins.get(value.condition)!==n.expression||!nodeIs("isBlock", block)||block.parent!==n||block.statements.length!==1||set.op!=="set")return null;
    const {owner,declarations}=condition,statement=block.statements[0],root=statement.expression;
    const tokens=block.getChildren(file),open=tokens[0],list=tokens[1],close=tokens[2];
    if(tokens.length!==3||open.kind!==K.OpenBraceToken||open.getText(file)!=="{"||close.kind!==K.CloseBraceToken||close.getText(file)!=="}"||open.end!==block.statements.pos||block.statements.end!==statement.end||close.end!==block.end||list.kind!==K.SyntaxList||list.pos!==block.statements.pos||list.end!==block.statements.end||list.getChildren(file).length!==1||list.getChildren(file)[0]!==statement||statement.parent!==block||!nodeIs("isExpressionStatement", statement)||origins.get(set)!==statement||!root||root.parent!==statement||!nodeIs("isBinaryExpression", root)||!/^\s*$/u.test(source.slice(open.end,statement.getStart(file)))||!/^\s*$/u.test(source.slice(statement.end,close.getStart(file))))return null;
    const last=statement.getLastToken(file);
    if(last?.kind!==K.SemicolonToken||last.getText(file)!==";"||last.end!==statement.end){
      if(root.end!==statement.end||!/[\r\n\u2028\u2029]/u.test(source.slice(statement.end,close.getStart(file))))return null;
    }
    ctx.actualExpressionComments ??=compilerComments(file);
    const inside=ctx.actualExpressionComments.filter((c: any) =>c.pos<n.end&&n.getStart(file)<c.end);
    if(inside.length){
      const suffix: any = overloadConditionSuffixMode&&overloadConditionSuffixGap(file,n,ctx.actualExpressionComments as any);
      if(!suffix?.comment||inside.length!==1||inside[0]!==suffix.comment)return null;
    }
    const names=new Set();let formal: any, symbol: any;
    function targetProof(e: any, model: any): any{
      if(!nodeIs("isBinaryExpression", e)||e.operatorToken.kind!==K.EqualsToken||e.operatorToken.getText(file)!=="="||e.left.parent!==e||e.right.parent!==e)return false;
      const children=e.getChildren(file);
      if(children.length!==3||children[0]!==e.left||children[1]!==e.operatorToken||children[2]!==e.right||!nodeIs("isPropertyAccessExpression", e.left)||e.left.questionDotToken||nodeIs("isOptionalChain", e.left)||!strictIdentifier(e.left.expression)||!strictIdentifier(e.left.name)||e.left.expression.parent!==e.left||e.left.name.parent!==e.left||model?.kind!=="member"||model.parts.length!==2||model.parts[0]!==e.left.expression.text||model.parts[1]!==e.left.name.text||origins.get(model)!==e.left||names.has(e.left.name.text))return false;
      const parts=e.left.getChildren(file);
      if(parts.length!==3||parts[0]!==e.left.expression||parts[1].kind!==K.DotToken||parts[1].getText(file)!=="."||parts[2]!==e.left.name)return false;
      const binder=checker.getSymbolAtLocation(e.left.expression),d=binder?.declarations?.[0];
      if(binder?.declarations?.length!==1||!owner.parameters.includes(d)||d.parent!==owner||!strictIdentifier(d.name)||checker.getSymbolAtLocation(d.name)!==binder||(d.name).text!==model.parts[0]||symbol&&symbol!==binder)return false;
      symbol=binder;formal=d;names.add(e.left.name.text);return true;
    }
    if(!targetProof(root,set.target))return null;
    const chain=[];let e=root.right,model=set.value;
    while(nodeIs("isBinaryExpression", e)){
      if(model?.kind!=="ts.assignment_expression"||model.operator!=="="||origins.get(model)!==e||model.text!==e.getText(file)||!targetProof(e,model.target))return null;
      chain.push({node:e,model,target:model.target});e=e.right;model=model.right;
    }
    if(!chain.length||!nodeIs("isAsExpression", e)||!strictIdentifier(e.expression)||e.expression.parent!==e||e.type.parent!==e||e.type.kind!==K.AnyKeyword||model?.kind!=="ts.as"||model.expr?.kind!=="ref"||model.expr.name!==e.expression.text||model.annotation?.type?.kind!=="ts.any"||origins.get(model)!==e||origins.get(model.expr)!==e.expression||origins.get(model.annotation)!==e.type||origins.get(model.annotation.type)!==e.type)return null;
    const leaf=e.getChildren(file);
    if(leaf.length!==3||leaf[0]!==e.expression||leaf[1].kind!==K.AsKeyword||leaf[1].getText(file)!=="as"||leaf[2]!==e.type)return null;
    const bindingSymbol=checker.getSymbolAtLocation(e.expression),binding=bindingSymbol?.declarations?.[0],paramIndex=owner.parameters.indexOf(formal),leafParam=owner.parameters.indexOf(binding);
    if(!bindingSymbol||!(bindingSymbol.flags&ts.SymbolFlags.Value)||bindingSymbol.declarations?.length!==1||!binding||binding.getSourceFile()!==file||!binding.name||!strictIdentifier(binding.name)||(binding.name).text!==e.expression.text||checker.getSymbolAtLocation(binding.name)!==bindingSymbol||paramIndex<0||recoveredAmbiguousReference(root))return null;
    if(leafParam<0&&(!nodeIs("isFunctionDeclaration", binding)||binding.parent!==file||!binding.body||!nodeIs("isBlock", binding.body)||binding.body.parent!==binding||binding.asteriskToken||binding.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||bindingSymbol.valueDeclaration!==binding||!checker.getSignatureFromDeclaration(binding)||binding.typeParameters&&!simpleTypeParameters(binding)||structurallyDiagnosedHeader(binding)||duplicateDiagnostics.some((d: any) =>inDeclarationHeader(d,binding))))return null;
    return {n,condition,owner,declarations,block,statement,set,root,chain,terminal:e,terminalModel:model,formal,paramIndex,binding,leafParam};
  }
// LIRA-228: exact known library call/member context, not arbitrary
// callback syntax or a change to the shared lambda emitter.
  function strictOverloadArrowArgumentSite(n: any, value: any): any{
    if(!overloadArrowArgumentMode||!overloadConditionMode||n.elseStatement||value.else!==null||value.then.length!==1||containsOpaque(value)||!strictIdentifier(n.expression))return null;
    const owner=n.parent?.parent,ownerBlock=n.parent,declarations=owner&&nodeIs("isFunctionDeclaration", owner)&&owner.body===ownerBlock&&nodeIs("isBlock", ownerBlock)&&ownerBlock.statements.includes(n)&&overloadGroup(owner);
    if(!declarations)return null;
    // The independent argument mode requires the earlier actual grouped
    // overload scope; do not manufacture its marker for a lone plain guard.
    const earlier=ownerBlock.statements.slice(0,ownerBlock.statements.indexOf(n)).filter((x: any) =>nodeIs("isIfStatement", x)&&overloadConditionSite(x.expression,x));
    if(!earlier.length)return null;
    const formalOf=(id: any) =>{
      if(!strictIdentifier(id)||recoveredAmbiguousReference(id))return null;
      const sym=checker.getSymbolAtLocation(id),d=sym?.declarations?.[0];
      return sym?.declarations?.length===1&&owner.parameters.includes(d)&&d.parent===owner&&strictIdentifier(d.name)&&checker.getSymbolAtLocation(d.name)===sym?d:null;
    };
    const guard=formalOf(n.expression);
    if(!guard||checker.typeToString(checker.getTypeAtLocation(n.expression))!=="boolean"||value.condition?.kind!=="ref"||value.condition.name!==n.expression.text||origins.get(value.condition)!==n.expression)return null;
    const then=n.thenStatement,bare=!nodeIs("isBlock", then),block=bare?null:then,stmt=value.then[0];
    if(stmt.op!=="ts.expression"||then.parent!==n||bare&&(!overloadBareCallMode||!unbracedThenMode)||!bare&&block.statements.length!==1)return null;
    const statement=bare?then:block.statements[0],root=statement.expression,invoke=stmt.value,head=n.getChildren(file);
    if(!nodeIs("isExpressionStatement", statement)||origins.get(stmt)!==statement||!root||root.parent!==statement||head.length!==5||head[0].kind!==K.IfKeyword||head[1].kind!==K.OpenParenToken||head[2]!==n.expression||head[3].kind!==K.CloseParenToken||head[4]!==then)return null;
    const last=statement.getLastToken(file);
    let next: any, provedHead: any;
    if(bare){
      // LIRA-230: actual direct no-else sole expression statement only.
      // No braced owner is synthesized; ASI requires the real next sibling
      // ReturnKeyword, not an arbitrary token or a writer-added boundary.
      if(statement.parent!==n||statement.end!==n.end||head[0].getText(file)!=="if"||head[1].getText(file)!=="("||head[3].getText(file)!==")"||!/^\s*$/u.test(source.slice(head[1].end,n.expression.getStart(file)))||!/^\s*$/u.test(source.slice(n.expression.end,head[3].getStart(file))))return null;
      if(!/^\s*$/u.test(source.slice(head[3].end,statement.getStart(file)))){
        ctx.actualExpressionComments ??=compilerComments(file);
        provedHead=overloadBareCallHeadMode&&overloadBareCallHeadGap(file,n,ctx.actualExpressionComments as any);
        if(!provedHead?.comments?.length)return null;
      }
      if(last?.kind!==K.SemicolonToken||last.getText(file)!==";"||last.end!==statement.end){
        next=ownerBlock.statements[ownerBlock.statements.indexOf(n)+1];
        const keyword=next?.getFirstToken(file);
        if(last?.kind!==K.CloseParenToken||last.getText(file)!==")"||last.end!==root.end||root.end!==statement.end||!next||!nodeIs("isReturnStatement", next)||next.parent!==ownerBlock||keyword?.kind!==K.ReturnKeyword||keyword.getText(file)!=="return"||keyword.getStart(file)!==next.getStart(file))return null;
        const gap=source.slice(n.end,keyword.getStart(file));
        if(!/^\s*$/u.test(gap)||!/[\r\n\u2028\u2029]/u.test(gap))return null;
      }
    }else{
      const b=block.getChildren(file),open=b[0],list=b[1],close=b[2];
      if(b.length!==3||open.kind!==K.OpenBraceToken||close.kind!==K.CloseBraceToken||open.end!==block.statements.pos||block.statements.end!==statement.end||close.end!==block.end||list.kind!==K.SyntaxList||list.pos!==block.statements.pos||list.end!==block.statements.end||list.getChildren(file).length!==1||list.getChildren(file)[0]!==statement||statement.parent!==block)return null;
      if(last?.kind!==K.SemicolonToken||last.end!==statement.end)if(root.end!==statement.end||!/^\s*$/u.test(source.slice(statement.end,close.getStart(file)))||!/[\r\n\u2028\u2029]/u.test(source.slice(statement.end,close.getStart(file))))return null;
    }
    const directCall=(call: any, count: any) =>{
      if(!nodeIs("isCallExpression", call)||call.questionDotToken||nodeIs("isOptionalChain", call)||call.typeArguments||call.arguments.length!==count||call.arguments.hasTrailingComma||call.arguments.some((a: any) =>a.parent!==call))return false;
      const t=call.getChildren(file),args=t[2]?.getChildren(file);
      return t.length===4&&t[0]===call.expression&&t[1].kind===K.OpenParenToken&&t[2].kind===K.SyntaxList&&t[3].kind===K.CloseParenToken&&t[1].end===call.arguments.pos&&t[2].pos===call.arguments.pos&&t[2].end===call.arguments.end&&args.length===2*count-1&&args.every((a: any, i: any) =>i%2?a.kind===K.CommaToken:a===call.arguments[i/2]);
    };
    const member=(node: any, name: any) =>{
      if(!nodeIs("isPropertyAccessExpression", node)||node.questionDotToken||nodeIs("isOptionalChain", node)||!strictIdentifier(node.name)||(node.name).text!==name||node.expression.parent!==node||node.name.parent!==node)return false;
      const t=node.getChildren(file);return t.length===3&&t[0]===node.expression&&t[1].kind===K.DotToken&&t[2]===node.name;
    };
    const library=(node: any, name: any, files: any) =>{
      const symbol=checker.getSymbolAtLocation(node),ds=symbol?.declarations;
      return !!ds?.length&&symbol.name===name&&ds.every((d: any) =>d.getSourceFile()!==file&&d.getSourceFile().isDeclarationFile&&files.includes(d.getSourceFile().fileName)&&d.name?.text===name);
    };
    const selected=(call: any, name: any, fileName: any) =>{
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
    if(!nodeIs("isArrowFunction", arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.type||arrow.parameters.length!==1||arrow.parameters.hasTrailingComma||nodeIs("isBlock", arrow.body)||arrow.body.parent!==arrow||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||origins.get(lambda)!==arrow||lambda.params.length!==1||lambda.body||lambda.typeParams)return null;
    const param=arrow.parameters[0],pat=param.name,mp=lambda.params[0],pt=arrow.getChildren(file);
    if(param.parent!==arrow||param.type||param.modifiers?.length||param.dotDotDotToken||param.questionToken||param.initializer||!nodeIs("isArrayBindingPattern", pat)||pat.parent!==param||pat.elements.length!==2||pat.elements.hasTrailingComma||mp?.kind!=="ts.binding_parameter"||mp.type!==null||origins.get(mp)!==param||mp.pattern?.kind!=="ts.array_pattern"||origins.get(mp.pattern)!==pat||mp.pattern.elements.length!==2||pt.length!==5||pt[0].kind!==K.OpenParenToken||pt[1].kind!==K.SyntaxList||pt[1].getChildren(file).length!==1||pt[1].getChildren(file)[0]!==param||pt[2].kind!==K.CloseParenToken||pt[3]!==arrow.equalsGreaterThanToken||pt[4]!==arrow.body)return null;
    const bt=pat.getChildren(file),elements=bt[1]?.getChildren(file);
    if(bt.length!==3||bt[0].kind!==K.OpenBracketToken||bt[1].kind!==K.SyntaxList||bt[2].kind!==K.CloseBracketToken||elements.length!==3||elements[0]!==pat.elements[0]||elements[1].kind!==K.CommaToken||elements[2]!==pat.elements[1])return null;
    const symbols=[],names=new Set();
    for(const [i,e]of pat.elements.entries()){
      const m=mp.pattern.elements[i];
      if(!nodeIs("isBindingElement", e)||e.parent!==pat||e.propertyName||e.dotDotDotToken||e.initializer||!strictIdentifier(e.name)||names.has((e.name).text)||m.kind!=="ts.binding_element"||m.target?.kind!=="ts.binding_name"||m.target.name!==(e.name).text||origins.get(m)!==e||origins.get(m.target)!==e.name)return null;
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
    if(diagnostics.some((d: any) =>callRecovery.has(d.code)&&d.start<root.end&&root.getStart(file)<d.end))return null;
    ctx.actualExpressionComments ??=compilerComments(file);
    const inside=ctx.actualExpressionComments.filter((c: any) =>c.pos<n.end&&n.getStart(file)<c.end);
    if(inside.length){
      const headGap=bare&&provedHead;
      if(!headGap?.comments?.length||inside.length!==headGap.comments.length||!inside.every((c: any, i: any) =>c===headGap.comments[i]))return null;
    }
    if(recoveredAmbiguousReference(n))return null;
    return {n,value,owner,declarations,earlier,guard,formal,bare,block,next,statement,stmt,root,invoke,receiver,receiverModel,arrow,lambda,param,pat,mp,body,bodyModel};
  }
  return {
    strictOverloadGuardSite, strictOverloadReturnSite, strictOverloadAssignmentSite, strictOverloadArrowArgumentSite,
  };
}
