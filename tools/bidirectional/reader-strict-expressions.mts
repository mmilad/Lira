import { ts } from "./platform.mjs";
import { reject, Unsupported } from "./reader-helpers.mts";
import { compilerComments } from "./ts-source-trivia.mjs";

// Strict expression and default-site proofs. Shared conversion state arrives on ctx.
type NodeLike = any;

// Keep compiler guards from narrowing the loosely typed AST that arrived from the JavaScript reader.
const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictExpressionContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  duplicateDiagnostics: readonly any[];
  mark(n: NodeLike, value: any): any;
  checkpoint(): { refs: number; decls: number; kept: number };
  rollback(state: { refs: number; decls: number; kept: number }): void;
  containsOpaque(value: unknown): boolean;
  strictIdentifier(n: NodeLike): boolean;
  strictOperator(n: NodeLike): boolean;
  strictPrefix(n: NodeLike): boolean;
  strictRootKind(n: NodeLike): boolean;
  strictSimpleReceiver(n: NodeLike): boolean;
  strictSyntax(n: NodeLike): boolean;
  strictDefaultReferences(root: NodeLike, owner: NodeLike): boolean;
  returnedArrowConditionalSite(root: NodeLike, p: NodeLike): boolean;
  overloadConditionSite(root: NodeLike, p: NodeLike): any;
  directElseIfSite(root: NodeLike, p: NodeLike): any;
  expressionMode: boolean;
  returnedConditionalMode: boolean;
  overloadConditionMode: boolean;
  defaultMode: boolean;
  strictExpressions: WeakSet<object>;
  strictDefaults: WeakSet<object>;
  strictReturnedConditionals: WeakSet<object>;
  strictOverloadConditions: WeakMap<object, any>;
  strictDirectElseIfConditions: WeakMap<object, any>;
  expressionSyntaxLeaves: WeakMap<object, any>;
  expr(n: NodeLike): any;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictExpressions(ctx: StrictExpressionContext) {
  const {
    K, file, checker, duplicateDiagnostics, mark, checkpoint, rollback, containsOpaque,
    strictIdentifier, strictOperator, strictPrefix, strictRootKind, strictSimpleReceiver, strictSyntax,
    strictDefaultReferences, returnedArrowConditionalSite, overloadConditionSite, directElseIfSite,
    expressionMode, returnedConditionalMode, overloadConditionMode, defaultMode,
    strictExpressions, strictDefaults, strictReturnedConditionals, strictOverloadConditions,
    strictDirectElseIfConditions, expressionSyntaxLeaves,
  } = ctx;
  const expr = (n: NodeLike) => ctx.expr(n);
  const strictExpressionSites = new WeakMap();
function strictExpressionSite(n: any): any {
  let root=n,p=n.parent;
  for(;p;root=p,p=p.parent){
    if(strictOperator(p)&&(root===p.left||root===p.right)||strictPrefix(p)&&root===p.operand||nodeIs("isConditionalExpression", p)&&[p.condition,p.whenTrue,p.whenFalse].includes(root)||nodeIs("isParenthesizedExpression", p)&&root===p.expression)continue;
    if(nodeIs("isCallExpression", p)&&p.arguments.includes(root)&&strictSimpleReceiver(p.expression)&&!p.typeArguments&&!nodeIs("isOptionalChain", p)||nodeIs("isElementAccessExpression", p)&&root===p.argumentExpression&&strictSimpleReceiver(p.expression)&&!nodeIs("isOptionalChain", p))continue;
    break;
  }
  if(!p)return false;
  if(strictExpressionSites.has(root))return strictExpressionSites.get(root);
  const safe=() =>{
    if(returnedArrowConditionalSite(root,p))return "returned-conditional";
    const overload=overloadConditionSite(root,p);if(overload)return overload;
    const directElseIf=directElseIfSite(root,p);if(directElseIf)return directElseIf;
    if(!expressionMode)return false;
    const parameterDefault=nodeIs("isParameter", p)&&p.initializer===root;
    if(parameterDefault){
      if(!defaultMode||!strictRootKind(root)||p.modifiers||p.questionToken||p.dotDotDotToken||!strictIdentifier(p.name)||(p.name).text==="this")return false;
      if(!nodeIs("isFunctionDeclaration", p.parent)||p.parent.parent!==file||!p.parent.parameters.includes(p))return false;
      const binder=checker.getSymbolAtLocation(p.name);
      if(!binder||binder.declarations?.length!==1||binder.declarations[0]!==p)return false;
    }else{
      if(!(nodeIs("isReturnStatement", p)&&p.expression===root||nodeIs("isIfStatement", p)&&p.expression===root||nodeIs("isVariableDeclaration", p)&&p.initializer===root&&nodeIs("isVariableDeclarationList", p.parent)&&nodeIs("isVariableStatement", p.parent.parent)||nodeIs("isBinaryExpression", p)&&p.operatorToken.kind===K.EqualsToken&&root===p.right&&nodeIs("isExpressionStatement", p.parent)&&strictSimpleReceiver(p.left)))return false;
      const statement=nodeIs("isVariableDeclaration", p)?p.parent.parent:nodeIs("isBinaryExpression", p)?p.parent:p;
      if(!nodeIs("isBlock", statement.parent))return false;
    }
    let owner=p;
    while(owner&&!nodeIs("isFunctionLike", owner))owner=owner.parent;
    if(!owner||!owner.body||!nodeIs("isBlock", owner.body)||!owner.name||!strictIdentifier(owner.name)||owner.asteriskToken||owner.modifiers?.some((m: any) =>[K.AsyncKeyword,K.Decorator].includes(m.kind)))return false;
    if(!(nodeIs("isFunctionDeclaration", owner)&&owner.parent===file||nodeIs("isMethodDeclaration", owner)&&nodeIs("isClassDeclaration", owner.parent)&&owner.parent.parent===file))return false;
    const symbol=checker.getSymbolAtLocation(owner.name);
    if(!symbol||symbol.declarations?.length!==1||symbol.declarations[0]!==owner)return false;
    if(duplicateDiagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end))return false;
    ctx.actualExpressionComments ??=compilerComments(file);
    if(ctx.actualExpressionComments!.some((c: any) =>c.pos<root.end&&root.getStart(file)<c.end))return false;
    if(!strictSyntax(root)||parameterDefault&&!strictDefaultReferences(root,owner))return false;
    return parameterDefault?"default":"body";
  };
  const accepted=safe();strictExpressionSites.set(root,accepted);return accepted;
}
const strictExpressionKinds=new Set(["ts.grouped_binary","ts.grouped_unary","ts.grouped_conditional","ts.expression_group","ref","member","literal","call","index"]);
function strictExpression(n: any): any {
  if(!expressionMode&&!returnedConditionalMode&&!overloadConditionMode||!strictRootKind(n))return null;
  const site=strictExpressionSite(n);if(!site)return null;
  const before=checkpoint();
  const child=(node: any) =>{
    const v=expr(node);
    if(!strictExpressionKinds.has(v.kind)||containsOpaque(v))reject(node,"Unproved native grouped operand");
    return v;
  };
  try{
    let v, leaves;
    if(strictOperator(n)){
      v={kind:"ts.grouped_binary",operator:n.operatorToken.getText(file),left:child(n.left),right:child(n.right),text:n.getText(file)};
      leaves={operator:n.operatorToken};
    }else if(strictPrefix(n)){
      const token=n.getFirstToken(file);
      v={kind:"ts.grouped_unary",operator:token.getText(file),expr:child(n.operand),text:n.getText(file)};
      leaves={operator:token};
    }else if(nodeIs("isConditionalExpression", n)){
      v={kind:"ts.grouped_conditional",condition:child(n.condition),question:"?",then:child(n.whenTrue),colon:":",else:child(n.whenFalse),text:n.getText(file)};
      leaves={question:n.questionToken,colon:n.colonToken};
    }else{
      v={kind:"ts.expression_group",open:"(",expr:child(n.expression),close:")",text:n.getText(file)};
      leaves={open:n.getFirstToken(file),close:n.getLastToken(file)};
    }
    if(site?.directElseIf)strictDirectElseIfConditions.set(v,site);else if(typeof site==="object")strictOverloadConditions.set(v,site);else if(site==="returned-conditional")strictReturnedConditionals.add(v);else strictExpressions.add(v);if(site==="default")strictDefaults.add(v);expressionSyntaxLeaves.set(v,leaves);return mark(n,v);
  }catch(error){if(!(error instanceof Unsupported))throw error;rollback(before);return null;}
}
  return { strictExpression };
}
