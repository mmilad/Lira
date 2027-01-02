import { ts } from "./platform.mts";
import { simpleTypeParameters } from "./reader-types.mts";
import { compilerComments } from "./ts-source-trivia.mts";

// Overload group, condition, and direct else-if proofs.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictOverloadContext {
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
  strictOperator(n: NodeLike): boolean;
  strictSyntax(n: NodeLike): boolean;
  inDeclarationHeader(d: any, owner: NodeLike): boolean;
  structurallyDiagnosedHeader(d: NodeLike): boolean;
  overloadHeaderModels: WeakMap<object, any>;
  directElseIfPriorRoots: WeakMap<object, any>;
  overloadConditionMode: boolean;
  directElseIfMode: boolean;
  directElseIfArmsMode: boolean;
  expressionMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictOverloads(ctx: StrictOverloadContext) {
  const {
    K, file, checker, diagnostics, source, origins, diagnosedName, duplicateDiagnostics, containsOpaque,
    recoveredAmbiguousReference, strictIdentifier, strictOperator, strictSyntax, inDeclarationHeader,
    structurallyDiagnosedHeader, overloadHeaderModels, directElseIfPriorRoots,
    overloadConditionMode, directElseIfMode, directElseIfArmsMode, expressionMode,
  } = ctx;
  const overloadGroups = new WeakMap();
  function overloadGroup(owner: any): any{
    if(overloadGroups.has(owner))return overloadGroups.get(owner);
    const check=() =>{
      if(!owner.name||!strictIdentifier(owner.name)||owner.parent!==file||!owner.body||!nodeIs("isBlock", owner.body)||owner.body.parent!==owner)return null;
      const symbol=checker.getSymbolAtLocation(owner.name),decls=symbol?.declarations;
      if(!symbol||!(symbol.flags&ts.SymbolFlags.Function)||!decls||decls.length<2||decls.at(-1)!==owner)return null;
      const index=file.statements.indexOf(owner),first=index-decls.length+1,mods=owner.modifiers??[];
      if(first<0||mods.some((m: any) =>m.kind!==K.ExportKeyword)||mods.length>1)return null;
      for(const [i,d]of decls.entries()){
        const implementation=d===owner,dm=d.modifiers??[];
        if(d!==file.statements[first+i]||!nodeIs("isFunctionDeclaration", d)||d.parent!==file||d.getSourceFile()!==file||!d.name||!strictIdentifier(d.name)||(d.name).text!==(owner.name).text||checker.getSymbolAtLocation(d.name)!==symbol||!!d.body!==implementation||d.asteriskToken||dm.length!==mods.length||dm.some((m: any) =>m.kind!==K.ExportKeyword)||d.typeParameters&&!simpleTypeParameters(d))return null;
        if(!d.parameters.every((p: any) =>{
          if(p.parent!==d||!strictIdentifier(p.name)||(p.name).text==="this"||p.modifiers?.length||!implementation&&p.initializer)return false;
          const binder=checker.getSymbolAtLocation(p.name);return binder?.declarations?.length===1&&binder.declarations[0]===p;
        })||!checker.getSignatureFromDeclaration(d))return null;
      }
      // The earlier signatures and the implementation header have already
      // been modeled before the implementation body is read. Unsupported
      // header types/parameters remain in their exact prior reader lane.
      if(!decls.every((d: any) =>{
        const item=overloadHeaderModels.get(d);
        return item?.op===(d===owner?"define":"ts.signature")&&origins.get(item)===d&&item.name===(owner.name).text&&Array.isArray(item.params)&&item.params.length===d.parameters.length&&item.params.every((param: any, i: any) =>origins.get(param)===d.parameters[i]&&param.name===d.parameters[i].name.text)&&!containsOpaque({params:item.params,returns:item.returns,typeBounds:item.typeBounds});
      }))return null;
      const signatures=checker.getSignaturesOfType(checker.getTypeOfSymbolAtLocation(symbol,owner.name),ts.SignatureKind.Call);
      if(signatures.length!==decls.length-1||!signatures.every((s: any, i: any) =>s.declaration===decls[i]))return null;
      const badGroup=new Set([2300,2383,2384,2385,2386,2387,2388,2389,2390,2391,2392,2393,2394,2395,2403,2434,2440,2451]);
      if(diagnostics.some((d: any) =>badGroup.has(d.code)&&d.start<owner.end&&decls[0].getStart(file)<d.end))return null;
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
  function overloadConditionSite(root: any, p: any): any{
    if(!overloadConditionMode||!nodeIs("isIfStatement", p)||p.expression!==root||root.parent!==p)return null;
    const block=p.parent,owner=block?.parent;
    if(!nodeIs("isBlock", block)||!owner||!nodeIs("isFunctionDeclaration", owner)||owner.body!==block||!block.statements.includes(p))return null;
    const declarations=overloadGroup(owner);if(!declarations)return null;
    let bare=root;while(nodeIs("isParenthesizedExpression", bare))bare=bare.expression;
    if(!strictOperator(bare)||!strictSyntax(root)||recoveredAmbiguousReference(root))return null;
    let conditional=false;function visit(n: any): any{if(nodeIs("isConditionalExpression", n))conditional=true;ts.forEachChild(n,visit);}visit(root);
    ctx.actualExpressionComments ??=compilerComments(file);
    if(conditional||ctx.actualExpressionComments!.some((c: any) =>c.pos<root.end&&root.getStart(file)<c.end))return null;
    return {root,statement:p,owner,declarations};
  }
// LIRA-232: one actual direct else-if at a proven top-level plain
// function. Do not relax the ordinary Block-only grouped-expression site.
  function directElseIfSite(root: any, inner: any): any{
    if(!directElseIfMode||!expressionMode||!nodeIs("isIfStatement", inner)||inner.expression!==root)return null;
    const outer=inner.parent,block=outer?.parent,owner=block?.parent;
    if(!nodeIs("isIfStatement", outer)||outer.elseStatement!==inner||!nodeIs("isBlock", block)||!nodeIs("isFunctionDeclaration", owner)||owner.body!==block||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||owner.asteriskToken||owner.typeParameters||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||owner.parameters.length!==3||owner.parameters.hasTrailingComma||!owner.parameters.every((p: any) =>strictIdentifier(p.name)&&p.type&&!p.modifiers&&!p.questionToken&&!p.dotDotDotToken&&!p.initializer)||!unique(owner.name,owner)||owner.parameters.some((p: any) =>!unique(p.name,p))||structurallyDiagnosedHeader(owner)||duplicateDiagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end))return null;
    // The owner header has already been modeled, even during private
    // re-import with the unrelated overload-condition mode disabled.
    const modeledHeader=overloadHeaderModels.get(owner);
    if(modeledHeader?.op!=="define"||modeledHeader.kind!=="function"||origins.get(modeledHeader)!==owner||modeledHeader.params.length!==owner.parameters.length||!modeledHeader.params.every((p: any, k: any) =>origins.get(p)===owner.parameters[k]&&p.name===owner.parameters[k].name.text)||containsOpaque({params:modeledHeader.params,returns:modeledHeader.returns}))return null;
    function unique(id: any, d: any): any{const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function clean(a: any, b: any): any{return /^\s*$/u.test(source.slice(a,b));}
    function real(t: any, k: any, text: any): any{return t?.kind===k&&t.getText(file)===text;}
    function exactCall(n: any): any{
      if(!nodeIs("isCallExpression", n)||n.questionDotToken||nodeIs("isOptionalChain", n)||n.typeArguments||n.arguments.hasTrailingComma)return false;
      const c=n.getChildren(file),list=c[2],parts=list?.getChildren(file);
      return c.length===4&&c[0]===n.expression&&real(c[1],K.OpenParenToken,"(")&&list.kind===K.SyntaxList&&real(c[3],K.CloseParenToken,")")&&list.pos===n.arguments.pos&&list.end===n.arguments.end&&parts.length===Math.max(0,2*n.arguments.length-1)&&parts.every((x: any, k: any) =>k%2?real(x,K.CommaToken,","):x===n.arguments[k/2]);
    }
    function member(n: any): any{return nodeIs("isPropertyAccessExpression", n)&&!n.questionDotToken&&!nodeIs("isOptionalChain", n)&&strictIdentifier(n.expression)&&strictIdentifier(n.name)&&n.getChildren(file).length===3&&real(n.getChildren(file)[1],K.DotToken,".");}
    function condition(n: any): any{const e=n.expression,c=n.getChildren(file);return c.length===7&&real(c[0],K.IfKeyword,"if")&&real(c[1],K.OpenParenToken,"(")&&c[2]===e&&real(c[3],K.CloseParenToken,")")&&c[4]===n.thenStatement&&real(c[5],K.ElseKeyword,"else")&&c[6]===n.elseStatement&&n.elseStatement.parent===n&&n.thenStatement.parent===n&&e.parent===n&&clean(c[3].end,c[4].getStart(file))&&clean(c[4].end,c[5].getStart(file))&&clean(c[5].end,c[6].getStart(file))&&nodeIs("isBinaryExpression", e)&&real(e.operatorToken,K.EqualsEqualsEqualsToken,"===")&&e.getChildren(file).length===3&&strictIdentifier(e.left)&&member(e.right)&&e.left.parent===e&&e.right.parent===e;}
    if(!inner.elseStatement||!condition(outer)||!condition(inner)||outer.end!==inner.end||inner.end!==inner.elseStatement.end||!nodeIs("isBlock", inner.thenStatement))return null;
    const j=block.statements.indexOf(outer),declaration=block.statements[j-1];
    if(j<1||!nodeIs("isVariableStatement", declaration)||declaration.parent!==block||declaration.modifiers||!(declaration.declarationList.flags&ts.NodeFlags.Const)||declaration.declarationList.declarations.length!==1||!clean(declaration.end,outer.getStart(file))||(!real(declaration.getLastToken(file),K.SemicolonToken,";")&&!/[\r\n\u2028\u2029]/u.test(source.slice(declaration.end,outer.getStart(file)))))return null;
    const local=declaration.declarationList.declarations[0],init=local.initializer,formals=owner.parameters;
    if(!strictIdentifier(local.name)||local.type||local.exclamationToken||!unique(local.name,local)||!init||!exactCall(init)||!strictIdentifier(init.expression)||init.arguments.length!==1||!strictIdentifier(init.arguments[0])||!unique(init.arguments[0],formals[0])||!unique(outer.expression.left,local)||!unique(root.left,local))return null;
    const left=outer.expression.right,right=root.right;
    const sameReceiver=checker.getSymbolAtLocation(left.expression),receiver=sameReceiver?.declarations?.[0],helperSymbol=checker.getSymbolAtLocation(init.expression),helper=helperSymbol?.declarations?.[0];
    if(!receiver||!helper||!unique(left.expression,receiver)||!unique(right.expression,receiver)||!unique(init.expression,helper)||(left.name).text===(right.name).text||receiver.getSourceFile()!==file||helper.getSourceFile()!==file)return null;
    function importBinding(d: any): any{
      if(!nodeIs("isImportSpecifier", d)||d.isTypeOnly||d.propertyName||!strictIdentifier(d.name))return false;
      const clause=d.parent?.parent,im=clause?.parent,prior=im&&directElseIfPriorRoots.get(im);
      // A genuine selected compiler specifier is insufficient when another
      // sibling makes the whole import opaque. Use the actual earlier
      // modeled root and item, never a speculative second import traversal.
      return nodeIs("isImportClause", clause)&&!clause.name&&!clause.isTypeOnly&&nodeIs("isImportDeclaration", im)&&im.parent===file&&nodeIs("isStringLiteral", im.moduleSpecifier)&&!im.attributes&&!im.assertClause&&prior?.op==="import"&&prior.style==="named"&&origins.get(prior)===im&&prior.items?.some((x: any) =>origins.get(x)===d&&x.name===(d.name).text&&x.alias===null&&!x.typeOnly)&&!diagnostics.some((x: any) =>x.start<im.end&&im.getStart(file)<x.end&&!( [2307,2792].includes(x.code)&&x.start===im.moduleSpecifier.getStart(file)&&x.end===im.moduleSpecifier.end));
    }
    if(nodeIs("isEnumDeclaration", receiver)){
      if(receiver.parent!==file||directElseIfPriorRoots.get(receiver)?.op!=="opaque"||directElseIfPriorRoots.get(receiver)?.syntax!=="EnumDeclaration"||!unique(receiver.name,receiver)||diagnostics.some((d: any) =>d.start<receiver.end&&receiver.getStart(file)<d.end)||![left,right].every((m: any) =>{const members=receiver.members.filter((e: any) =>strictIdentifier(e.name)&&(e.name).text===(m.name).text);return members.length===1&&unique(m.name,members[0]);}))return null;
    }else if(!importBinding(receiver))return null;
    if(nodeIs("isFunctionDeclaration", helper)){
      if(helper.parent!==file||!helper.body||directElseIfPriorRoots.get(helper)!==overloadHeaderModels.get(helper)||!Array.isArray(overloadHeaderModels.get(helper)?.body)||origins.get(overloadHeaderModels.get(helper))!==helper||helper.asteriskToken||helper.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||!unique(helper.name,helper)||structurallyDiagnosedHeader(helper)||duplicateDiagnostics.some((d: any) =>inDeclarationHeader(d,helper))||checker.getResolvedSignature(init)?.declaration!==helper)return null;
    }else if(!importBinding(helper))return null;
    // Exact bare/braced equivalents of the existing ordinary printer. Each
    // real direct statement owns a compiler-proven terminal boundary.
    function sole(branch: any, parent: any, next: any): any{
      if(branch.parent!==parent)return null;
      let statement=branch,lastBoundary=next;
      if(nodeIs("isBlock", branch)){
        const c=branch.getChildren(file);if(c.length!==3||!real(c[0],K.OpenBraceToken,"{")||c[1].kind!==K.SyntaxList||!real(c[2],K.CloseBraceToken,"}")||branch.statements.length!==1||c[1].getChildren(file)[0]!==branch.statements[0]||c[1].getChildren(file).length!==1)return null;
        statement=branch.statements[0];lastBoundary=c[2];if(statement.parent!==branch||!clean(c[0].end,statement.getStart(file)))return null;
      }
      if(!nodeIs("isExpressionStatement", statement)||statement.expression.parent!==statement||!lastBoundary||!clean(statement.end,lastBoundary.getStart(file)))return null;
      const last=statement.getLastToken(file);
      if(!real(last,K.SemicolonToken,";")||last.end!==statement.end){
        if(statement.expression.end!==statement.end||!(lastBoundary.kind===K.CloseBraceToken||/[\r\n\u2028\u2029]/u.test(source.slice(statement.end,lastBoundary.getStart(file)))))return null;
      }
      return statement;
    }
    const next=block.statements[j+1]??block.getLastToken(file);
    const a=sole(outer.thenStatement,outer,outer.getChildren(file)[5]),b=sole(inner.thenStatement,inner,inner.getChildren(file)[5]),c=sole(inner.elseStatement,inner,next);
    if(!a||!b||!c)return null;
    function call(e: any, params: any): any{return exactCall(e)&&member(e.expression)&&unique(e.expression.expression,formals[0])&&e.arguments.length===params.length&&e.arguments.every((x: any, k: any) =>strictIdentifier(x)&&unique(x,formals[params[k]]));}
    const e=c.expression;
    if(!call(a.expression,[1,2])||!call(b.expression,[2])||b.expression.expression.name.text==="push"&&checker.isArrayType(checker.getTypeAtLocation(b.expression.expression.expression))||!nodeIs("isBinaryExpression", e)||!real(e.operatorToken,K.EqualsToken,"=")||!nodeIs("isElementAccessExpression", e.left)||e.left.questionDotToken||nodeIs("isOptionalChain", e.left)||!strictIdentifier(e.left.expression)||!strictIdentifier(e.left.argumentExpression)||!strictIdentifier(e.right)||!unique(e.left.expression,formals[0])||!unique(e.left.argumentExpression,formals[1])||!unique(e.right,formals[2]))return null;
    // Reject actual diagnostics within the proved declaration and site, not
    // unrelated body/use-site diagnostics or genuine unresolved import dx.
    if(diagnostics.some((d: any) =>d.start<outer.end&&declaration.getStart(file)<d.end)||recoveredAmbiguousReference(outer)||recoveredAmbiguousReference(init))return null;
    ctx.actualExpressionComments ??=compilerComments(file);
    if(ctx.actualExpressionComments!.some((c: any) =>c.pos<outer.end&&declaration.getStart(file)<c.end))return null;
    return {directElseIf:true,root,inner,outer,owner,block,j,declaration,local,init,formals,receiver,helper,a,b,c};
  }
// LIRA-233: independently prove the exact two bare arms only under
// the existing actual direct else-if site. No change to its ordinary
// braced alternatives or to the earlier generic unbraced-then lane.
  function directElseIfArmFlags(site: any): any{
    if(!directElseIfArmsMode||!directElseIfMode)return {};
    const {outer,inner,block,a,c}=site,flags: any = {};
    const real=(n: any, k: any, text: any) =>n?.kind===k&&n.getText(file)===text;
    function boundary(stmt: any, end: any, bound: any): any{
      if(!end||!bound||end.end>stmt.end||stmt.end>bound.getStart(file))return false;
      const gap=source.slice(stmt.end,bound.getStart(file)),last=stmt.getLastToken(file);
      if(!/^\s*$/u.test(gap))return false;
      if(real(last,K.SemicolonToken,";")&&last.end===stmt.end)return true;
      return end.end===stmt.end&&last===end&&/[\r\n\u2028\u2029]/u.test(gap);
    }
    const tokens=outer.getChildren(file),call=a.expression,close=call.getLastToken(file),nextElse=tokens[5];
    if(outer.thenStatement===a&&a.parent===outer&&tokens.length===7&&tokens[4]===a&&real(nextElse,K.ElseKeyword,"else")&&tokens[6]===inner&&real(close,K.CloseParenToken,")")&&close.end===call.end&&boundary(a,close,nextElse))flags.bareElseIfThen=true;
    const innerTokens=inner.getChildren(file),set=c.expression,target=set.left,rhs=set.right,parts=target.getChildren(file),bodyTokens=block.getChildren(file),bodyClose=bodyTokens[2];
    if(inner.elseStatement===c&&c.parent===inner&&innerTokens.length===7&&real(innerTokens[5],K.ElseKeyword,"else")&&innerTokens[6]===c&&c.end===inner.end&&inner.end===outer.end&&outer.parent===block&&block.statements.at(-1)===outer&&block.statements.end===outer.end&&bodyTokens.length===3&&real(bodyTokens[0],K.OpenBraceToken,"{")&&bodyTokens[1].kind===K.SyntaxList&&bodyTokens[1].getChildren(file).at(-1)===outer&&real(bodyClose,K.CloseBraceToken,"}")&&bodyClose.end===block.end&&nodeIs("isElementAccessExpression", target)&&parts.length===4&&parts[0]===target.expression&&real(parts[1],K.OpenBracketToken,"[")&&parts[2]===target.argumentExpression&&real(parts[3],K.CloseBracketToken,"]")&&real(set.operatorToken,K.EqualsToken,"=")&&strictIdentifier(rhs)&&rhs.end===set.end&&boundary(c,rhs,bodyClose))flags.bareElseIfFinalElse=true;
    return flags;
  }
  return { overloadGroup, overloadConditionSite, directElseIfSite, directElseIfArmFlags };
}
