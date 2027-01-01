import { ts } from "./platform.mjs";
import { compilerComments } from "./ts-source-trivia.mjs";

// Unbraced-then, boolean-guard, and compound boolean-return proofs.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictGuardContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  source: string;
  origins: WeakMap<object, any>;
  bindingNames(name: any): any[];
  diagnosedName(id: NodeLike): boolean;
  duplicateDiagnostics: readonly any[];
  containsOpaque(value: unknown): boolean;
  strictIdentifier(n: NodeLike): boolean;
  strictSimpleReceiver(n: NodeLike): boolean;
  structurallyDiagnosedHeader(d: NodeLike): boolean;
  strictExpressions: WeakSet<object>;
  unbracedThenMode: boolean;
  booleanGuardMode: boolean;
  compoundBooleanReturnMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictGuards(ctx: StrictGuardContext) {
  const {
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, duplicateDiagnostics,
    containsOpaque, strictIdentifier, strictSimpleReceiver, structurallyDiagnosedHeader, strictExpressions,
    unbracedThenMode, booleanGuardMode, compoundBooleanReturnMode,
  } = ctx;
  function strictUnbracedThenSite(n: any, value: any): any{
    if(!unbracedThenMode||n.elseStatement||nodeIs("isBlock", n.thenStatement)||n.thenStatement.parent!==n||n.expression.parent!==n||value.then.length!==1||origins.get(value.condition)!==n.expression||origins.get(value.then[0])!==n.thenStatement||containsOpaque(value))return null;
    const then=n.thenStatement,child=value.then[0],block=n.parent;
    if(!nodeIs("isBlock", block)||!block.statements.includes(n)||then.end!==n.end)return null;
    // The ordinary printer adds groups around shared binary/conditional and
    // several other expressions. If that changed the direct compiler root,
    // checked reimport would lose this marker. Admit only stable direct
    // expression forms, or the pre-existing independently checked exact
    // grouped condition. Never widen expression grouping in this lane.
    function stableDirect(node: any, model: any, grouped: any =false): any{
      if(!node||!model||origins.get(model)!==node)return false;
      if(grouped&&strictExpressions.has(model))return model.text===node.getText(file);
      if(model.kind==="literal")return nodeIs("isStringLiteral", node)||nodeIs("isNumericLiteral", node)&&Number.isFinite(Number(node.text))||[K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(node.kind);
      if(model.kind==="ref")return (strictIdentifier(node)||node.kind===K.ThisKeyword)&&model.name===node.getText(file);
      if(model.kind==="member")return nodeIs("isPropertyAccessExpression", node)&&strictSimpleReceiver(node)&&model.parts.join(".")===node.getText(file);
      if(model.kind==="call")return nodeIs("isCallExpression", node)&&!node.questionDotToken&&!nodeIs("isOptionalChain", node)&&!node.typeArguments&&["ref","member"].includes(model.callee?.kind)&&stableDirect(node.expression,model.callee)&&node.arguments.length===model.args.length&&node.arguments.every((arg: any, i: any) =>stableDirect(arg,model.args[i]));
      if(model.kind==="index")return nodeIs("isElementAccessExpression", node)&&!node.questionDotToken&&!nodeIs("isOptionalChain", node)&&stableDirect(node.expression,model.target)&&stableDirect(node.argumentExpression,model.index);
      return false;
    }
    if(!stableDirect(n.expression,value.condition,true))return null;
    const blank=(text: any) =>/^\s*$/u.test(text),lineBreak=(text: any) =>/[\r\n\u2028\u2029]/u.test(text);
    // The existing compiler tree, not a guessed semicolon, proves this
    // original branch boundary. For ASI admit only an actual next variable
    // statement or the enclosing Block's actual close brace.
    const last=then.getLastToken(file);
    if(last?.kind!==K.SemicolonToken||last.getText(file)!==";"||last.end!==then.end){
      const next=block.statements[block.statements.indexOf(n)+1],close=block.getLastToken(file);
      if(next?(!nodeIs("isVariableStatement", next)||next.parent!==block):(!close||close.kind!==K.CloseBraceToken||close.getText(file)!=="}"||close.end!==block.end))return null;
      const gap=source.slice(n.end,(next??close).getStart(file));if(!blank(gap)||!lineBreak(gap))return null;
    }
  const head=source.slice(n.expression.end,then.getStart(file));
  if(!/^\s*\)\s*$/u.test(head))return null;
  ctx.actualExpressionComments ??=compilerComments(file);
  if(ctx.actualExpressionComments!.some((c: any) =>c.pos<then.getStart(file)&&n.getStart(file)<c.end))return null;
  if(nodeIs("isReturnStatement", then)){
    const keyword=then.getFirstToken(file);
    if(child.op!=="return"||!then.expression||then.expression.parent!==then||!stableDirect(then.expression,child.value)||keyword?.kind!==K.ReturnKeyword||!/^[ \t]*$/u.test(source.slice(keyword.end,then.expression.getStart(file)))||ctx.actualExpressionComments!.some((c: any) =>c.pos<then.end&&then.getStart(file)<c.end))return null;
  }else if(nodeIs("isExpressionStatement", then)){
    const e=then.expression;
    if(child.op!=="set"||child.target?.kind!=="index"||child.value?.kind!=="record"||!nodeIs("isBinaryExpression", e)||e.parent!==then||e.operatorToken.kind!==K.EqualsToken||!nodeIs("isElementAccessExpression", e.left)||!nodeIs("isObjectLiteralExpression", e.right)||e.left.parent!==e||e.right.parent!==e||!stableDirect(e.left,child.target)||origins.get(child.value)!==e.right||!e.right.properties.length||e.right.properties.length!==child.value.fields.length||!e.right.properties.every((p: any, i: any) =>nodeIs("isPropertyAssignment", p)&&strictIdentifier(p.name)&&child.value.fields[i].name===(p.name).text&&stableDirect(p.initializer,child.value.fields[i].value))||ctx.actualExpressionComments!.some((c: any) =>c.pos<e.right.getStart(file)&&then.getStart(file)<c.end))return null;
  }else return null;
  // Build the exact real Block ancestry now; verify that its corresponding
  // modeled child lists still survive in lockstep after root modeling.
  const trail=[];let current=n,list=block,fn;
  for(;;){
    if(!nodeIs("isBlock", list)||current.parent!==list)return null;
    const i=list.statements.indexOf(current),owner=list.parent;if(i<0||!owner)return null;
    let field;
    if(nodeIs("isFunctionDeclaration", owner)&&owner.body===list&&owner.parent===file){
      const symbol=owner.name&&checker.getSymbolAtLocation(owner.name);
      if(!owner.name||!strictIdentifier(owner.name)||symbol?.declarations?.length!==1||symbol.declarations[0]!==owner||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||duplicateDiagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end))return null;
      field="body";fn=owner;
    }else if(nodeIs("isIfStatement", owner)&&nodeIs("isBlock", owner.thenStatement)&&(!owner.elseStatement||nodeIs("isBlock", owner.elseStatement))){
      field=owner.thenStatement===list?"then":owner.elseStatement===list?"else":null;
    }else if(nodeIs("isForStatement", owner)&&owner.statement===list)field="body";
    if(!field)return null;
    trail.unshift({owner,field,list,i});if(fn)break;
    current=owner;list=owner.parent;
  }
  // Compiler recovery can expose a single declaration for a duplicate
  // referenced name. Do not select either recovered declaration here.
  let ambiguous=false;
  function inspect(t: any): any{if(nodeIs("isIdentifier", t)){const sym=checker.getSymbolAtLocation(t);for(const d of sym?.declarations??[])for(const id of d.name?bindingNames(d.name):[])if(diagnosedName(id))ambiguous=true;}if(!ambiguous)ts.forEachChild(t,inspect);}
  inspect(n);if(ambiguous)return null;
  return {n,fn,trail};
}
  function strictBooleanGuardSites(ownerModel: any): any{
    if(!booleanGuardMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||ownerModel.returns!=="boolean"||!Array.isArray(ownerModel.body))return [];
    const owner=origins.get(ownerModel),out: any[] = [];
    if(!owner||!nodeIs("isFunctionDeclaration", owner)||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||owner.asteriskToken||owner.typeParameters||owner.type?.kind!==K.BooleanKeyword||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||owner.parameters.length!==1||owner.parameters.hasTrailingComma||!owner.body||owner.body.parent!==owner||ownerModel.body.length!==owner.body.statements.length||!ownerModel.body.every((m: any, i: any) =>origins.get(m)===owner.body.statements[i])||file.parseDiagnostics?.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.start+d.length)||structurallyDiagnosedHeader(owner)||duplicateDiagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end))return out;
    function selected(id: any, d: any): any{const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    const formal=owner.parameters[0];
    if(!selected(owner.name,owner)||!strictIdentifier(formal.name)||!selected(formal.name,formal)||(formal.name).text==="this"||formal.type?.kind!==K.AnyKeyword||formal.modifiers?.length||formal.initializer||formal.questionToken||formal.dotDotDotToken||ownerModel.params?.length!==1||origins.get(ownerModel.params[0])!==formal||ownerModel.params[0].name!==(formal.name).text)return out;
    const real=(t: any, k: any, text: any) =>t?.kind===k&&t.getText(file)===text;
    function ref(m: any, a: any, d: any): any{return strictIdentifier(a)&&selected(a,d)&&m?.kind==="ref"&&m.name===a.text&&origins.get(m)===a;}
    function unary(node: any, model: any): any{
      if(!nodeIs("isPrefixUnaryExpression", node)||node.operator!==K.ExclamationToken||node.operand.parent!==node||!ref(model?.expr,node.operand,formal)||origins.get(model)!==node)return null;
      const t=node.getChildren(file);return t.length===2&&real(t[0],K.ExclamationToken,"!")&&t[1]===node.operand?t[0]:null;
    }
    function library(symbol: any, name: any, expected: any): any{
      const ds=symbol?.declarations;return symbol?.name===name&&ds?.length===expected.length&&ds.every((d: any) =>d.getSourceFile().isDeclarationFile&&d.name?.text===name)&&expected.every(([f,k,start,end]: any) =>ds.some((d: any) =>d.getSourceFile().fileName===f&&d.kind===k&&d.getStart()===start&&d.end===end));
    }
    function diagnosedLibraryBinder(statements: any): any{
      function bad(id: any): any{return id&&strictIdentifier(id)&&["Object","ObjectConstructor"].includes(id.text)&&diagnosedName(id);}
      return statements.some((s: any) =>{if(nodeIs("isVariableStatement", s))return s.declarationList.declarations.some((d: any) =>bindingNames(d.name).some(bad));if(nodeIs("isImportDeclaration", s)){const c=s.importClause,b=c?.namedBindings;return bad(c?.name)||!!b&&(nodeIs("isNamespaceImport", b)?bad(b.name):b.elements.some((e: any) =>bad(e.name)));}if(nodeIs("isModuleDeclaration", s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&nodeIs("isModuleBlock", s.body))return diagnosedLibraryBinder(s.body.statements);return bad(s.name);});
    }
    for(const [i,n]of owner.body.statements.entries()){
      const value=ownerModel.body[i],root=n.expression;
      if(!nodeIs("isIfStatement", n)||n.elseStatement||n.parent!==owner.body||value.op!=="if"||value.else!==null||value.then?.length!==1||containsOpaque(value)||value.unbracedThen||origins.get(value.condition)!==root||root.parent!==n)continue;
      const bare=!nodeIs("isBlock", n.thenStatement),statement=bare?n.thenStatement:n.thenStatement.statements[0],child=value.then[0],tokens=n.getChildren(file),ct=statement?.getChildren(file);
      if(!statement||!nodeIs("isReturnStatement", statement)||!statement.expression||statement.expression.parent!==statement||origins.get(child)!==statement||child.op!=="return"||child.value?.kind!=="literal"||child.value.type!=="boolean"||origins.get(child.value)!==statement.expression||!real(statement.expression,child.value.value?K.TrueKeyword:K.FalseKeyword,child.value.value?"true":"false")||tokens.length!==5||!real(tokens[0],K.IfKeyword,"if")||!real(tokens[1],K.OpenParenToken,"(")||tokens[2]!==root||!real(tokens[3],K.CloseParenToken,")")||tokens[4]!==n.thenStatement||!real(ct[0],K.ReturnKeyword,"return")||ct[1]!==statement.expression||!/^[ \t]*$/u.test(source.slice(ct[0].end,statement.expression.getStart(file))))continue;
      if(bare){
        const next=owner.body.statements[i+1],keyword=next?.getFirstToken(file),gap=next&&source.slice(statement.end,next.getStart(file));
        if(statement.parent!==n||ct.length!==2||statement.end!==statement.expression.end||statement.end!==n.end||!next||next.parent!==owner.body||!(nodeIs("isReturnStatement", next)&&real(keyword,K.ReturnKeyword,"return")||nodeIs("isVariableStatement", next)&&real(keyword,K.ConstKeyword,"const")&&next.declarationList.declarations.length===1&&ownerModel.body[i+1]?.op==="define"&&ownerModel.body[i+1].kind==="constant"&&strictIdentifier(next.declarationList.declarations[0].name)&&ownerModel.body[i+1].name===next.declarationList.declarations[0].name.text)||!/^\s*$/u.test(gap)||!/[\r\n\u2028\u2029]/u.test(gap))continue;
      }else{
        const b=n.thenStatement,t=b.getChildren(file),l=t[1]?.getChildren(file);
        if(b.parent!==n||statement.parent!==b||b.statements.length!==1||t.length!==3||!real(t[0],K.OpenBraceToken,"{")||t[1].kind!==K.SyntaxList||l.length!==1||l[0]!==statement||!real(t[2],K.CloseBraceToken,"}")||ct.length!==2&&ct.length!==3||ct.length===3&&!real(ct[2],K.SemicolonToken,";"))continue;
      }
      ctx.actualExpressionComments ??=compilerComments(file);
      if(ctx.actualExpressionComments!.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end||bare&&c.pos<owner.body.statements[i+1].getStart(file)&&statement.end<=c.pos)||diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end))continue;
      const model=value.condition;
      if(bare&&model.kind==="ts.grouped_unary"&&model.operator==="!"&&strictExpressions.has(model)&&unary(root,model)){
        out.push({value,bare,compound:false});continue;
      }
      if(nodeIs("isBinaryExpression", root)&&root.operatorToken.getText(file)==="||"&&model.kind==="binary"&&model.op==="or"&&root.left.parent===root&&root.right.parent===root&&model.left?.kind==="unary"&&model.left.op==="not"&&unary(root.left,model.left)&&nodeIs("isBinaryExpression", root.right)&&root.right.operatorToken.getText(file)==="!=="&&model.right?.kind==="binary"&&model.right.op==="!="&&origins.get(model.right)===root.right&&nodeIs("isTypeOfExpression", root.right.left)&&model.right.left?.kind==="ts.typeof"&&origins.get(model.right.left)===root.right.left&&ref(model.right.left.expr,root.right.left.expression,formal)&&nodeIs("isStringLiteral", root.right.right)&&root.right.right.text==="object"&&model.right.right?.kind==="literal"&&model.right.right.type==="string"&&model.right.right.value==="object"&&origins.get(model.right.right)===root.right.right){
        const t=root.getChildren(file),rt=root.right.getChildren(file),tt=root.right.left.getChildren(file);
        if(t.length!==3||t[0]!==root.left||t[1]!==root.operatorToken||t[2]!==root.right||rt.length!==3||rt[0]!==root.right.left||rt[1]!==root.right.operatorToken||rt[2]!==root.right.right||tt.length!==2||!real(tt[0],K.TypeOfKeyword,"typeof")||tt[1]!==root.right.left.expression)continue;
        out.push({value,bare,compound:true,root,leaves:[[model,root.operatorToken,"||"],[model.left,unary(root.left,model.left),"!"],[model.right,root.right.operatorToken,"!=="],[model.right.left,tt[0],"typeof"]]});continue;
      }
      if(!bare||!nodeIs("isBinaryExpression", root)||root.operatorToken.getText(file)!=="==="||model.kind!=="ts.grouped_binary"||model.operator!=="==="||!strictExpressions.has(model)||!strictIdentifier(root.left)||!strictIdentifier(root.right)||root.right.text!=="Object")continue;
      const ls=checker.getSymbolAtLocation(root.left),local=ls?.valueDeclaration,list=local?.parent,decl=list?.parent,localIndex=owner.body.statements.indexOf(decl),lm=ownerModel.body[localIndex];
      if(!local||!nodeIs("isVariableDeclaration", local)||!selected(root.left,local)||!local.initializer||!nodeIs("isVariableDeclarationList", list)||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||!nodeIs("isVariableStatement", decl)||decl.parent!==owner.body||localIndex<0||localIndex>=i||lm?.op!=="define"||lm.kind!=="constant"||lm.name!==(local.name).text||origins.get(lm)!==decl||!lm.init||origins.get(lm.init)!==local.initializer||containsOpaque(lm)||!ref(model.left,root.left,local))continue;
      const obj=checker.getSymbolAtLocation(root.right),vd=obj?.valueDeclaration,ctor=vd?.type&&nodeIs("isTypeReferenceNode", vd.type)&&checker.getSymbolAtLocation(vd.type.typeName);
      if(!library(obj,"Object",[["lib.es5.d.ts",K.InterfaceDeclaration,4043,5012],["lib.es5.d.ts",K.VariableDeclaration,9862,9887]])||!vd||!nodeIs("isVariableDeclaration", vd)||vd.getStart()!==9862||vd.end!==9887||!library(ctor,"ObjectConstructor",[["lib.es5.d.ts",K.InterfaceDeclaration,5014,9780],["lib.es2015.core.d.ts",K.InterfaceDeclaration,10378,13064],["lib.es2017.object.d.ts",K.InterfaceDeclaration,853,2472],["lib.es2019.object.d.ts",K.InterfaceDeclaration,894,1472],["lib.es2022.object.d.ts",K.InterfaceDeclaration,853,1084]])||checker.resolveName("Object",owner.body,ts.SymbolFlags.Value,false)!==obj||checker.resolveName("Object",owner.body,ts.SymbolFlags.Type,false)!==obj||checker.resolveName("ObjectConstructor",owner.body,ts.SymbolFlags.Type,false)!==ctor||diagnosedLibraryBinder(file.statements)||model.right?.kind!=="ref"||model.right.name!=="Object"||origins.get(model.right)!==root.right)continue;
      const ctors=checker.getSignaturesOfType(checker.getTypeAtLocation(root.right),ts.SignatureKind.Construct);
      if(ctors.length!==1||ctors[0].declaration?.getSourceFile().fileName!=="lib.es5.d.ts"||ctors[0].declaration.kind!==K.ConstructSignature||ctors[0].declaration.getStart()!==5048||ctors[0].declaration.end!==5074)continue;
      out.push({value,bare,compound:false});
    }
    return out;
  }
// LIRA-238: the two actual final compound boolean returns. This is
// intentionally a finite grammar, with no generalized text projection,
// and executes only after the actual referenced top-level models survived.
  function strictCompoundBooleanReturnSite(ir: any, ownerModel: any): any{
    if(!compoundBooleanReturnMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||ownerModel.returns!=="boolean")return null;
    const owner=origins.get(ownerModel),f=owner?.body,body=ownerModel.body;
    function selected(id: any, d: any): any{const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function ordinary(fn: any, m: any, predicate: any =false): any{
      if(!fn||!nodeIs("isFunctionDeclaration", fn)||fn.parent!==file||!fn.name||!strictIdentifier(fn.name)||!selected(fn.name,fn)||fn.asteriskToken||fn.typeParameters||fn.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||fn.parameters.length!==1||fn.parameters.hasTrailingComma||!fn.body||fn.body.parent!==fn||m?.op!=="define"||m.kind!=="function"||origins.get(m)!==fn||!Array.isArray(m.body)||m.body.length!==fn.body.statements.length||!m.body.every((v: any, i: any) =>origins.get(v)===fn.body.statements[i])||containsOpaque(m)||structurallyDiagnosedHeader(fn)||duplicateDiagnostics.some((d: any) =>d.start<fn.end&&fn.getStart(file)<d.end)||file.parseDiagnostics?.some((d: any) =>d.start<fn.end&&fn.getStart(file)<d.start+d.length))return false;
      const p=fn.parameters[0];
      return strictIdentifier(p.name)&&selected(p.name,p)&&(p.name).text!=="this"&&p.type?.kind===K.AnyKeyword&&!p.modifiers?.length&&!p.initializer&&!p.questionToken&&!p.dotDotDotToken&&m.params?.length===1&&origins.get(m.params[0])===p&&m.params[0].name===(p.name).text&&m.params[0].type?.kind==="ts.any"&&(predicate?!!fn.type&&nodeIs("isTypePredicateNode", fn.type)&&m.returns?.kind==="ts.predicate":fn.type?.kind===K.BooleanKeyword&&m.returns==="boolean");
    }
    if(!ordinary(owner,ownerModel)||!["isDraftable","isPlainObject"].includes((owner.name).text))return null;
    const formal=owner.parameters[0],value=body.at(-1),ret=f.statements.at(-1),group=ret?.expression,root=group?.expression,leaves=[];
    const real=(t: any, k: any, text: any) =>t?.kind===k&&t.getText(file)===text;
    if(!ret||!nodeIs("isReturnStatement", ret)||ret.parent!==f||value.op!=="return"||!group||!nodeIs("isParenthesizedExpression", group)||group.parent!==ret||!root||root.parent!==group||!nodeIs("isBinaryExpression", root)||origins.get(value.value)!==root||value.value.kind!=="binary")return null;
    const rt=ret.getChildren(file),gt=group.getChildren(file),bt=f.getChildren(file),bl=bt[1]?.getChildren(file);
    if(rt.length!==2&&rt.length!==3||!real(rt[0],K.ReturnKeyword,"return")||rt[1]!==group||!/^[ \t]*$/u.test(source.slice(rt[0].end,group.getStart(file)))||gt.length!==3||!real(gt[0],K.OpenParenToken,"(")||gt[1]!==root||!real(gt[2],K.CloseParenToken,")")||gt[2].end!==group.end||bt.length!==3||!real(bt[0],K.OpenBraceToken,"{")||bt[1].kind!==K.SyntaxList||bl.length!==f.statements.length||!bl.every((n: any, i: any) =>n===f.statements[i])||!real(bt[2],K.CloseBraceToken,"}")||bt[2].end!==f.end||!/^\s*$/u.test(source.slice(ret.end,bt[2].getStart(file))))return null;
    if(rt.length===3?!real(rt[2],K.SemicolonToken,";")||rt[2].end!==ret.end:ret.end!==group.end||!/[\r\n\u2028\u2029]/u.test(source.slice(ret.end,bt[2].getStart(file))))return null;
    ctx.actualExpressionComments ??=compilerComments(file);
    if(ctx.actualExpressionComments!.some((c: any) =>c.pos<f.end&&f.getStart(file)<c.end)||diagnostics.some((d: any) =>d.start<ret.end&&ret.getStart(file)<d.end))return null;
    function ref(m: any, n: any, d: any): any{return strictIdentifier(n)&&selected(n,d)&&m?.kind==="ref"&&m.name===n.text&&origins.get(m)===n;}
    function direct(n: any, m: any, k: any, spelling: any, op: any): any{
      if(!nodeIs("isBinaryExpression", n)||!real(n.operatorToken,k,spelling)||n.left.parent!==n||n.right.parent!==n||origins.get(m)!==n||!(m.kind==="binary"&&m.op===op||m.kind==="ts.binary_operator"&&m.operator===spelling))return false;
      const t=n.getChildren(file);if(t.length!==3||t[0]!==n.left||t[1]!==n.operatorToken||t[2]!==n.right)return false;leaves.push([m,n.operatorToken,spelling]);return true;
    }
    function not(n: any, m: any): any{
      if(!nodeIs("isPrefixUnaryExpression", n)||n.operator!==K.ExclamationToken||n.operand.parent!==n||m?.kind!=="unary"||m.op!=="not"||origins.get(m)!==n)return false;
      const t=n.getChildren(file);if(t.length!==2||!real(t[0],K.ExclamationToken,"!")||t[1]!==n.operand)return false;leaves.push([m,t[0],"!"]);return true;
    }
    function call(n: any, m: any, count: any): any{
      if(!nodeIs("isCallExpression", n)||n.questionDotToken||nodeIs("isOptionalChain", n)||n.typeArguments||n.arguments.length!==count||n.arguments.hasTrailingComma||n.arguments.some((a: any) =>a.parent!==n)||m?.kind!=="call"||origins.get(m)!==n||m.args.length!==count)return false;
      const t=n.getChildren(file),a=t[2]?.getChildren(file);return t.length===4&&t[0]===n.expression&&real(t[1],K.OpenParenToken,"(")&&t[2].kind===K.SyntaxList&&a.length===Math.max(0,2*count-1)&&a.every((x: any, i: any) =>i%2?real(x,K.CommaToken,","):x===n.arguments[i/2])&&real(t[3],K.CloseParenToken,")");
    }
    function member(n: any, name: any): any{if(!nodeIs("isPropertyAccessExpression", n)||n.questionDotToken||nodeIs("isOptionalChain", n)||!strictIdentifier(n.name)||(n.name).text!==name||n.expression.parent!==n||n.name.parent!==n)return false;const t=n.getChildren(file);return t.length===3&&t[0]===n.expression&&real(t[1],K.DotToken,".")&&t[2]===n.name;}
    function memberPath(n: any, m: any, names: any): any{
      if(m?.kind!=="member"||m.parts.join(".")!==names.join(".")||origins.get(m)!==n)return null;
      for(let i=names.length-1;i>0;i--){if(!member(n,names[i]))return null;n=n.expression;}
      return strictIdentifier(n)&&n.text===names[0]?n:null;
    }
    const lib5="lib.es5.d.ts",core="lib.es2015.core.d.ts",iter="lib.es2015.iterable.d.ts",well="lib.es2015.symbol.wellknown.d.ts",I=K.InterfaceDeclaration,V=K.VariableDeclaration;
    function library(sym: any, name: any, expected: any): any{
      const ds=sym?.declarations;return sym?.name===name&&ds?.length===expected.length&&ds.every((d: any) =>d.getSourceFile().isDeclarationFile&&d.name?.text===name)&&expected.every(([f,k,start,end]: any) =>ds.some((d: any) =>d.getSourceFile().fileName===f&&d.kind===k&&d.getStart()===start&&d.end===end));
    }
    function libMember(n: any, name: any, start: any, end: any, kind: any =K.MethodSignature): any{return library(checker.getSymbolAtLocation(n),name,[[lib5,kind,start,end]]);}
    function chosen(n: any, start: any, end: any): any{const d=checker.getResolvedSignature(n)?.declaration;return d?.getSourceFile().fileName===lib5&&d.kind===K.MethodSignature&&d.getStart()===start&&d.end===end;}
    const libSpecs: any = {
      Array:[[[lib5,I,57628,70549],[lib5,V,70873,70896],[core,I,853,3518],[iter,I,2710,3130],[well,I,3117,3361],["lib.es2016.array.include.d.ts",I,853,1208],["lib.es2019.array.d.ts",I,2152,3162],["lib.es2022.array.d.ts",I,853,1105]],[[lib5,I,70551,70859],[core,I,3520,4271],[iter,I,3132,3728],[well,I,10684,10763]],[[70584,70618],[70623,70657],[70662,70690]],[70873,70896]],
      Object:[[[lib5,I,4043,5012],[lib5,V,9862,9887]],[[lib5,I,5014,9780],[core,I,10378,13064],["lib.es2017.object.d.ts",I,853,2472],["lib.es2019.object.d.ts",I,894,1472],["lib.es2022.object.d.ts",I,853,1084]],[[5048,5074]],[9862,9887]],
      Function:[[[lib5,I,9925,11315],[lib5,V,11580,11609],[core,I,4351,4510],[well,I,4781,5141]],[[lib5,I,11317,11566]],[[11461,11495]],[11580,11609]]
    };
    function diagnosedLibraryBinder(statements: any, name: any): any{
      function bad(id: any): any{return id&&strictIdentifier(id)&&[name,name+"Constructor"].includes(id.text)&&diagnosedName(id);}
      return statements.some((s: any) =>{if(nodeIs("isVariableStatement", s))return s.declarationList.declarations.some((d: any) =>bindingNames(d.name).some(bad));if(nodeIs("isImportDeclaration", s)){const c=s.importClause,b=c?.namedBindings;return bad(c?.name)||!!b&&(nodeIs("isNamespaceImport", b)?bad(b.name):b.elements.some((e: any) =>bad(e.name)));}if(nodeIs("isModuleDeclaration", s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&nodeIs("isModuleBlock", s.body))return diagnosedLibraryBinder(s.body.statements,name);return bad(s.name);});
    }
    function libGlobal(n: any, name: any, scope: any =f): any{
      if(!n||!strictIdentifier(n)||n.text!==name)return false;
      const [ds,cs,sigs,range]=libSpecs[name],sym=checker.getSymbolAtLocation(n),vd=sym?.valueDeclaration,ctor=vd?.type&&nodeIs("isTypeReferenceNode", vd.type)&&checker.getSymbolAtLocation(vd.type.typeName);
      if(!library(sym,name,ds)||!vd||!nodeIs("isVariableDeclaration", vd)||vd.getSourceFile().fileName!==lib5||vd.getStart()!==range[0]||vd.end!==range[1]||!library(ctor,name+"Constructor",cs)||checker.resolveName(name,scope,ts.SymbolFlags.Value,false)!==sym||checker.resolveName(name,scope,ts.SymbolFlags.Type,false)!==sym||checker.resolveName(name+"Constructor",scope,ts.SymbolFlags.Type,false)!==ctor||diagnosedLibraryBinder(file.statements,name))return false;
      const actual=checker.getSignaturesOfType(checker.getTypeAtLocation(n),ts.SignatureKind.Construct);
      return actual.length===sigs.length&&sigs.every(([start,end]: any) =>actual.some((x: any) =>x.declaration?.getSourceFile().fileName===lib5&&x.declaration.kind===K.ConstructSignature&&x.declaration.getStart()===start&&x.declaration.end===end));
    }
    function guard(i: any, truth: any, cond: any): any{
      const n=f.statements[i],m=body[i];if(!nodeIs("isIfStatement", n)||n.elseStatement||m.op!=="if"||m.else!==null||m.then.length!==1||origins.get(m.condition)!==n.expression||!cond(n.expression,m.condition))return false;
      const b=nodeIs("isBlock", n.thenStatement),r=b?n.thenStatement.statements[0]:n.thenStatement,c=m.then[0];return !!r&&nodeIs("isReturnStatement", r)&&(!b||n.thenStatement.statements.length===1)&&origins.get(c)===r&&c.op==="return"&&c.value?.kind==="literal"&&c.value.type==="boolean"&&c.value.value===truth&&origins.get(c.value)===r.expression&&real(r.expression,truth?K.TrueKeyword:K.FalseKeyword,truth?"true":"false")&&(b||m.bareBooleanGuardThen===true||m.unbracedThen===true);
    }
    function modeledConst(d: any, scope: any, idx?: any): any{
      const list=d?.parent,decl=list?.parent,m=scope===file?ir.body.find((x: any) =>origins.get(x)===decl):body[scope.statements.indexOf(decl)];
      return !!d&&nodeIs("isVariableDeclaration", d)&&strictIdentifier(d.name)&&selected(d.name,d)&&d.initializer&&nodeIs("isVariableDeclarationList", list)&&!!(list.flags&ts.NodeFlags.Const)&&list.declarations.length===1&&nodeIs("isVariableStatement", decl)&&decl.parent===scope&&m?.op==="define"&&m.kind==="constant"&&m.name===(d.name).text&&origins.get(m)===decl&&origins.get(m.init)===d.initializer&&!containsOpaque(m)&&!diagnostics.some((x: any) =>x.start<decl.end&&decl.getStart(file)<x.end)&&(idx===undefined||scope.statements.indexOf(decl)===idx)?m:null;
    }
    if((owner.name).text==="isDraftable"){
      if(body.length!==2||!guard(0,false,(n: any, m: any) =>nodeIs("isPrefixUnaryExpression", n)&&n.operator===K.ExclamationToken&&m.kind==="ts.grouped_unary"&&m.operator==="!"&&ref(m.expr,n.operand,formal)))return null;
      let n=root,m=value.value;const terms: any[] = [];
      for(let i=0;i<5;i++){if(!direct(n,m,K.BarBarToken,"||","or"))return null;terms.unshift([n.right,m.right]);n=n.left;m=m.left;}terms.unshift([n,m]);
      function helper(...args: any[]): any{
        const [n, m, name, predicate=false] = args;
        if(!call(n,m,1)||!strictIdentifier(n.expression)||n.expression.text!==name||m.callee?.kind!=="ref"||m.callee.name!==name||origins.get(m.callee)!==n.expression||!ref(m.args[0],n.arguments[0],formal))return false;
        const d=checker.getSymbolAtLocation(n.expression)?.valueDeclaration,hm=ir.body.find((x: any) =>origins.get(x)===d),sig=checker.getResolvedSignature(n);
        if(!ordinary(d,hm,predicate)||d.getStart(file)<owner.end||!selected(n.expression,d)||sig?.declaration!==d||!(checker.getReturnTypeOfSignature(sig).flags&ts.TypeFlags.Boolean))return false;
        if(!predicate)return true;
        const pd=checker.getTypePredicateOfSignature(sig),r=hm.body[0]?.value;
        return hm.body.length===1&&pd?.kind===ts.TypePredicateKind.Identifier&&pd.parameterIndex===0&&r?.barePredicateInstanceof===true&&r.right?.name===(name==="isMap"?"Map":"Set");
      }
      if(!helper(...terms[0],"isPlainObject")||!helper(...terms[4],"isMap",true)||!helper(...terms[5],"isSet",true))return null;
      const [a,am]=terms[1],ar=call(a,am,1)&&memberPath(a.expression,am.callee,["Array","isArray"]);
      if(!ar||!libGlobal(ar,"Array")||!libMember(a.expression.name,"isArray",70794,70826)||!chosen(a,70794,70826)||!ref(am.args[0],a.arguments[0],formal))return null;
      let binding: any;
      function imported(n: any, m: any): any{
        if(!strictIdentifier(n)||n.text!=="DRAFTABLE")return false;
        const d=checker.getSymbolAtLocation(n)?.declarations?.[0],clause=d?.parent?.parent,im=clause?.parent,from=im?.moduleSpecifier,prior=ir.body.find((x: any) =>origins.get(x)===im);
        if(!d||!nodeIs("isImportSpecifier", d)||d.isTypeOnly||!nodeIs("isImportClause", clause)||clause.isTypeOnly||!nodeIs("isImportDeclaration", im)||im.parent!==file||im.end>owner.getStart(file)||!from||!nodeIs("isStringLiteral", from)||im.attributes||im.assertClause||prior?.op!=="import"||prior.style!=="named"||!prior.items?.some((x: any) =>origins.get(x)===d&&x.name===(d.propertyName??d.name).text&&x.alias===(d.propertyName?(d.name).text:null))||diagnostics.some((x: any) =>x.start<im.end&&im.getStart(file)<x.end&&!([2307,2792].includes(x.code)&&x.start===from.getStart(file)&&x.end===from.end))||!ref(m,n,d)||binding&&binding!==d)return false;
        binding=d;return true;
      }
      for(const [j,[x,xm]]of terms.slice(2,4).entries()){
        if(!not(x,xm)||!not(x.operand,xm.expr))return null;
        const e=x.operand.operand,em=xm.expr.expr,t=e.getChildren(file);
        if(!nodeIs("isElementAccessExpression", e)||origins.get(em)!==e||e.argumentExpression.parent!==e||e.expression.parent!==e)return null;
        if(!j){if(nodeIs("isOptionalChain", e)||e.questionDotToken||em.kind!=="index"||t.length!==4||t[0]!==e.expression||!real(t[1],K.OpenBracketToken,"[")||t[2]!==e.argumentExpression||!real(t[3],K.CloseBracketToken,"]")||!ref(em.target,e.expression,formal)||!imported(e.argumentExpression,em.index))return null;}
        else{const [prop,index]=em.segments??[],p=e.expression;if(em.kind!=="ts.chain"||em.segments.length!==2||!real(e.questionDotToken,K.QuestionDotToken,"?.")||!member(p,"constructor")||t.length!==5||t[0]!==p||t[1]!==e.questionDotToken||!real(t[2],K.OpenBracketToken,"[")||t[3]!==e.argumentExpression||!real(t[4],K.CloseBracketToken,"]")||origins.get(prop)!==p||prop.name!=="constructor"||prop.segment!=="property"||prop.optional!==false||origins.get(index)!==e||index.segment!=="element"||index.optional!==true||checker.getSymbolAtLocation(p.name)||checker.getTypeAtLocation(p).flags!==ts.TypeFlags.Any||!ref(em.base,p.expression,formal)||!imported(e.argumentExpression,index.index))return null;}
      }
    }else{
      if(body.length!==6)return null;
      if(!guard(0,false,(n: any, m: any) =>m.bareBooleanGuardCondition===true&&nodeIs("isBinaryExpression", n)&&n.operatorToken.kind===K.BarBarToken))return null;
      const v=value.value,a=root.left,b=root.right;
      if(!direct(root,v,K.AmpersandAmpersandToken,"&&","and")||!direct(a,v.left,K.EqualsEqualsToken,"==","==")||!direct(b,v.right,K.EqualsEqualsEqualsToken,"===","==")||!nodeIs("isTypeOfExpression", a.left)||v.left.left?.kind!=="ts.typeof"||origins.get(v.left.left)!==a.left||!nodeIs("isStringLiteral", a.right)||a.right.text!=="function"||v.left.right?.kind!=="literal"||v.left.right.value!=="function"||origins.get(v.left.right)!==a.right)return null;
      const tt=a.left.getChildren(file);if(tt.length!==2||!real(tt[0],K.TypeOfKeyword,"typeof")||tt[1]!==a.left.expression)return null;leaves.push([v.left.left,tt[0],"typeof"]);
      const d=checker.getSymbolAtLocation(a.left.expression)?.valueDeclaration,cm=modeledConst(d,f,3);
      if(!cm||!ref(v.left.left.expr,a.left.expression,d)||!guard(4,true,(n: any, m: any) =>nodeIs("isBinaryExpression", n)&&n.operatorToken.kind===K.EqualsEqualsEqualsToken&&m.kind==="ts.grouped_binary"&&m.operator==="==="&&ref(m.left,n.left,d)&&m.right?.kind==="ref"&&origins.get(m.right)===n.right&&libGlobal(n.right,"Object")))return null;
      const pp=f.statements[1]?.declarationList?.declarations?.[0],pm=modeledConst(pp,f,1);
      if(!pm||!guard(2,true,(n: any, m: any) =>nodeIs("isBinaryExpression", n)&&n.operatorToken.kind===K.EqualsEqualsEqualsToken&&m.kind==="ts.grouped_binary"&&m.operator==="==="&&ref(m.left,n.left,pp)&&n.right.kind===K.NullKeyword&&m.right?.kind==="literal"&&m.right.value===null&&origins.get(m.right)===n.right))return null;
      const c=b.left,mc=v.right.left,fr=call(c,mc,1)&&memberPath(c.expression,mc.callee,["Function","toString","call"]);
      if(!fr||!libGlobal(fr,"Function")||!libMember(c.expression.expression.name,"toString",11170,11189)||!libMember(c.expression.name,"call",12985,13074)||!chosen(c,12985,13074)||!ref(mc.args[0],c.arguments[0],d))return null;
      const cd=checker.getSymbolAtLocation(b.right)?.valueDeclaration,prior=modeledConst(cd,file);
      if(!prior||cd.end>owner.getStart(file)||!ref(v.right.right,b.right,cd))return null;
      const ci=cd.initializer,mi=prior.init,obj=call(ci,mi,0)&&memberPath(ci.expression,mi.callee,["Object","prototype","constructor","toString"]);
      if(!obj||!libGlobal(obj,"Object",file)||!libMember(ci.expression.name,"toString",11170,11189)||!libMember(ci.expression.expression.name,"constructor",4172,4194,K.PropertySignature)||!libMember(ci.expression.expression.expression.name,"prototype",5180,5207,K.PropertySignature)||!chosen(ci,11170,11189))return null;
    }
    return {value,group,open:gt[0],close:gt[2],leaves};
  }
  return { strictUnbracedThenSite, strictBooleanGuardSites, strictCompoundBooleanReturnSite };
}
