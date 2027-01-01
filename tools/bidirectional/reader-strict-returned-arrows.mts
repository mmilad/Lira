import { ts } from "./platform.mjs";
import { compilerComments } from "./ts-source-trivia.mjs";
import { emitTsType } from "./ts-type-spelling.mjs";

// Returned block-arrow proofs. Shared conversion state arrives on ctx.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictReturnedArrowContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  source: string;
  typeContext: any;
  origins: WeakMap<object, any>;
  duplicateDiagnostics: readonly any[];
  containsOpaque(value: unknown): boolean;
  strictIdentifier(n: NodeLike): boolean;
  strictSyntax(n: NodeLike): boolean;
  bareReturnMode: boolean;
  returnedConditionalMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictReturnedArrows(ctx: StrictReturnedArrowContext) {
  const {
    K, file, checker, source, typeContext, origins, duplicateDiagnostics, containsOpaque,
    strictIdentifier, strictSyntax, bareReturnMode, returnedConditionalMode,
  } = ctx;
  function returnedArrowConditionalSite(root: any, p: any): any{
    if(!returnedConditionalMode||!bareReturnMode)return false;
    let conditional=root;while(nodeIs("isParenthesizedExpression", conditional))conditional=conditional.expression;
    if(!nodeIs("isConditionalExpression", conditional))return false;
    let statement;
    if(nodeIs("isReturnStatement", p)&&p.expression===root)statement=p;
    else if(nodeIs("isVariableDeclaration", p)&&p.initializer===root&&strictIdentifier(p.name)&&!p.exclamationToken&&nodeIs("isVariableDeclarationList", p.parent)&&p.parent.declarations.length===1&&p.parent.getFirstToken(file)?.kind===K.ConstKeyword&&nodeIs("isVariableStatement", p.parent.parent)&&!p.parent.parent.modifiers?.length){
    const sym=checker.getSymbolAtLocation(p.name);if(sym?.declarations?.length!==1||sym.declarations[0]!==p)return false;
    statement=p.parent.parent;
    }else return false;
    const block=statement.parent,arrow=block?.parent;
    if(!nodeIs("isBlock", block)||!arrow||!nodeIs("isArrowFunction", arrow)||arrow.body!==block||!block.statements.includes(statement)||statement.getLastToken(file)?.kind!==K.SemicolonToken||!nodeIs("isReturnStatement", arrow.parent)||arrow.parent.expression!==arrow||!bareReturnedArrowSyntax(arrow.parent))return false;
    // Do not admit a conditional chain or a second conditional under an
    // operand. Only the single actual root and its ordinary operands.
    let count=0;function countConditional(n: any): any{if(nodeIs("isConditionalExpression", n))count++;ts.forEachChild(n,countConditional);}countConditional(root);
    ctx.actualExpressionComments ??=compilerComments(file);
    return count===1&&strictSyntax(root)&&!ctx.actualExpressionComments!.some((c: any) =>c.pos<root.end&&root.getStart(file)<c.end);
  }
  function bareReturnedArrowSyntax(n: any): any{
    if(!bareReturnMode||!n.expression||!nodeIs("isArrowFunction", n.expression)||n.expression.parent!==n)return false;
    const arrow=n.expression,block=n.parent,owner=block?.parent;
    if(!nodeIs("isBlock", block)||!owner||!nodeIs("isFunctionDeclaration", owner)||owner.body!==block||owner.parent!==file||block.statements.length!==1||block.statements[0]!==n||!owner.name||!strictIdentifier(owner.name)||owner.type||owner.typeParameters||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword))return false;
    const symbol=checker.getSymbolAtLocation(owner.name);
    if(symbol?.declarations?.length!==1||symbol.declarations[0]!==owner||duplicateDiagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end))return false;
    const token=n.getFirstToken(file),last=n.getLastToken(file);
    if(token?.kind!==K.ReturnKeyword||last?.kind!==K.SemicolonToken||!/^[ \t]*$/u.test(source.slice(token.end,arrow.getStart(file)))||arrow.modifiers?.length||arrow.typeParameters||!nodeIs("isBlock", arrow.body)||arrow.body.parent!==arrow)return false;
    const plain=(p: any, host: any) =>p.parent===host&&strictIdentifier(p.name)&&(p.name).text!=="this"&&!p.modifiers?.length&&!p.initializer&&!p.dotDotDotToken&&!p.questionToken&&checker.getSymbolAtLocation(p.name)?.declarations?.length===1&&checker.getSymbolAtLocation(p.name).declarations[0]===p;
    if(!owner.parameters.every((p: any) =>plain(p,owner)))return false;
    return arrow.parameters.every((p: any) =>plain(p,arrow)&&!!p.type&&p.type.parent===p);
  }
  function bareReturnedArrow(n: any, value: any): any{
    if(!bareReturnedArrowSyntax(n))return false;
    const arrow=n.expression;
    if(!value||value.kind!=="lambda"||value.receiver!=="lexical"||origins.get(value)!==arrow||!Array.isArray(value.body)||value.body.length!==arrow.body.statements.length||!value.body.every((s: any, i: any) =>origins.get(s)===arrow.body.statements[i])||containsOpaque(value)||arrow.parameters.length!==value.params.length)return false;
    return arrow.parameters.every((p: any, i: any) =>{
    const m=value.params[i];
    return m.name===(p.name).text&&origins.get(m)===p&&m.type!==null&&m.type!==undefined&&typeContext.sameTypeSyntax(p.type,emitTsType(m.type));
    });
  }
  return { returnedArrowConditionalSite, bareReturnedArrowSyntax, bareReturnedArrow };
}
