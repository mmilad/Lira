import type { StatementWalkerContext, Modeled } from "./reader-statements.mts";
import { ts } from "./platform.mjs";
import { identifier, reject } from "./reader-helpers.mts";
import { compilerComments } from "./ts-source-trivia.mjs";

// Native for-in, do-while, for-await and destructuring assignment. modelStatement is supplied by the statement walker.
export function bindNativeStatementLoops(ctx: StatementWalkerContext, modelStatement: (n: any) => Modeled) {
  const {
    K, file, checker, diagnostics, mark, declare, ref, checkpoint, rollback, expr, call,
    scopeNames, origins, strictIdentifier, structurallyDiagnosedHeader, containsOpaque,
  } = ctx;
  const { nativeMemberSwitchMode, nativeStringSwitchMode, nativeSwitchMode } = ctx.profile;

  function nativeForIn(n: any): Modeled{
    const block=n.parent,owner=block?.parent,list=n.initializer,d=ts.isVariableDeclarationList(list)?list.declarations[0]:undefined;
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=(id: any) =>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl?decl:undefined;
    };
    const own=(id: any) =>{
      const decl=selected(id);
      return decl&&ts.isParameter(decl)&&decl.parent===owner&&owner.parameters.includes(decl)&&plain(decl.name)&&
        !decl.dotDotDotToken&&!decl.initializer&&!decl.questionToken&&scopeNames.has(decl)?decl:undefined;
    };
    const head=n.getChildren(file),rhs=n.expression,receiver=own(rhs),body=n.statement;
    ctx.actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||
      head.length!==7||!token(head[0],K.ForKeyword,"for")||!token(head[1],K.OpenParenToken,"(")||
      head[2]!==list||!token(head[3],K.InKeyword,"in")||head[4]!==rhs||!token(head[5],K.CloseParenToken,")")||head[6]!==body||
      !ts.isVariableDeclarationList(list)||list.parent!==n||list.declarations.length!==1||list.declarations.hasTrailingComma||
      !d||d.parent!==list||d.type||d.initializer||d.exclamationToken||!plain(d.name)||selected(d.name)!==d||
      !token(list.getFirstToken(file),K.ConstKeyword,"const")||d.getChildren(file).length!==1||
      !(checker.getTypeAtLocation(d.name).flags&ts.TypeFlags.String)||
      !receiver?.type||!ts.isBlock(body)||body.parent!==n||body.statements.length!==1||
      owner.parameters.some((p: any) =>ts.isIdentifier(p.name)&&(p.name as any).text===(d.name as any).text)||
      checker.getSymbolsInScope(block,ts.SymbolFlags.Value).some((s: any) =>s.name===(d.name as any).text)||
      diagnostics.some((x: any) =>x.start<owner.end&&owner.getStart(file)<x.end)||
      ctx.actualExpressionComments.some((x: any) =>x.pos<n.end&&n.getStart(file)<x.end))reject(n);
    const types=[checker.getTypeAtLocation(receiver),checker.getTypeAtLocation(rhs)];
    if(types.some((t: any) =>!(t.flags&(ts.TypeFlags.Object|ts.TypeFlags.NonPrimitive))))reject(n);
    const stmt=body.statements[0],call=ts.isExpressionStatement(stmt)?stmt.expression:undefined;
    if(!call||!ts.isCallExpression(call)||call.parent!==stmt||call.questionDotToken||ts.isOptionalChain(call)||
      call.typeArguments||call.arguments.hasTrailingComma||![1,2].includes(call.arguments.length)||
      !own(call.expression)||selected(call.expression)===receiver||selected(call.arguments[0])!==d)reject(n);
    if(call.arguments.length===2){
      const idx=call.arguments[1];
      if(!ts.isElementAccessExpression(idx)||idx.questionDotToken||ts.isOptionalChain(idx)||
        selected(idx.expression)!==receiver||selected(idx.argumentExpression)!==d||
        types.some((t: any) =>{const ix=checker.getIndexTypeOfType(t,ts.IndexKind.String);return !ix||!!(ix.flags&(ts.TypeFlags.Any|ts.TypeFlags.Unknown|ts.TypeFlags.Instantiable|ts.TypeFlags.UnionOrIntersection));}))reject(n);
    }
    const before=checkpoint();
    try{
      const object=expr(rhs),binding=declare(d,{name:identifier(d.name)}),mode="const",statements=[modelStatement(stmt)];
      if(statements[0].op!=="call"||containsOpaque(statements[0]))reject(n);
      return mark(n,{op:"ts.for_in",mode,binding,object,body:statements,text:n.getText(file)});
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-287: two finite native body-first loop profiles. Actual
  // formal ownership and declared/flow types precede retained projection.
  function nativeDoWhile(n: any){
    const block=n.parent,owner=block?.parent,body=n.statement,condition=n.expression;
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const own=(id: any) =>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&ts.isParameter(decl)&&
        decl.parent===owner&&owner.parameters.includes(decl)&&plain(decl.name)&&decl.type&&
        !decl.dotDotDotToken&&!decl.initializer&&!decl.questionToken&&scopeNames.has(decl)?decl:undefined;
    };
    const matches=(t: any,flags: any) =>{const types=t.isUnion()?t.types:[t];return types.length>0&&types.every((t: any) =>!!(t.flags&flags));};
    const boolean=(t: any) =>matches(t,ts.TypeFlags.Boolean|ts.TypeFlags.BooleanLiteral);
    const number=(t: any) =>matches(t,ts.TypeFlags.Number|ts.TypeFlags.NumberLiteral);
    const typed=(id: any,pred: any) =>{const d=own(id);return !!d&&pred(checker.getTypeAtLocation(d))&&pred(checker.getTypeAtLocation(id));};
    const call=(e: any,count: any,predicate=false) =>{
      if(!e||!ts.isCallExpression(e)||e.questionDotToken||ts.isOptionalChain(e)||e.typeArguments||e.arguments.hasTrailingComma||e.arguments.length!==count)return false;
      const d=own(e.expression);if(!d)return false;
      const signatures=[checker.getTypeAtLocation(d),checker.getTypeAtLocation(e.expression)].map((t: any) =>checker.getSignaturesOfType(t,ts.SignatureKind.Call));
      if(signatures.some((ss: any) =>ss.length!==1||ss[0].parameters.length!==count||ss[0].typeParameters?.length))return false;
      const resolved=checker.getResolvedSignature(e);
      if(!resolved||resolved.parameters.length!==count||resolved.typeParameters?.length)return false;
      return !predicate||signatures.every((ss: any) =>boolean(checker.getReturnTypeOfSignature(ss[0])))&&boolean(checker.getReturnTypeOfSignature(resolved))&&boolean(checker.getTypeAtLocation(e));
    };
    const literal=(e: any,v: any) =>ts.isNumericLiteral(e)&&e.getText(file)===String(v);
    const head=n.getChildren(file),braces=body.getChildren(file);
    ctx.actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||
      !ts.isBlock(body)||body.parent!==n||condition.parent!==n||
      ![6,7].includes(head.length)||!token(head[0],K.DoKeyword,"do")||head[1]!==body||!token(head[2],K.WhileKeyword,"while")||
      !token(head[3],K.OpenParenToken,"(")||head[4]!==condition||!token(head[5],K.CloseParenToken,")")||
      head.length===7&&!token(head[6],K.SemicolonToken,";")||
      braces.length!==3||!token(braces[0],K.OpenBraceToken,"{")||braces[1].kind!==K.SyntaxList||!token(braces[2],K.CloseBraceToken,"}")||
      ![1,2].includes(body.statements.length)||diagnostics.some((x: any) =>x.start<owner.end&&owner.getStart(file)<x.end)||
      ctx.actualExpressionComments.some((x: any) =>x.pos<n.end&&n.getStart(file)<x.end))reject(n);
    const first=body.statements[0],work=ts.isExpressionStatement(first)?first.expression:undefined;
    if(body.statements.length===1){
      if(!call(work!,0)||work!.parent!==first||
        (!(typed(condition,boolean)&&own(condition)!==own((work as any).expression))&&
          !(call(condition,0,true)&&own(condition.expression)!==own((work as any).expression))))reject(n);
    }else{
      const second=body.statements[1],update=ts.isExpressionStatement(second)?second.expression:undefined;
      if(!call(work!,1)||work!.parent!==first||!update||!ts.isBinaryExpression(update)||update.parent!==second||
        !token(update.operatorToken,K.MinusEqualsToken,"-=")||!literal(update.right,1)||
        !ts.isBinaryExpression(condition)||!token(condition.operatorToken,K.GreaterThanToken,">")||!literal(condition.right,0)||
        !typed((work as any).arguments[0],number)||!typed(update.left,number)||!typed(condition.left,number)||
        own((work as any).arguments[0])!==own(update.left)||own(update.left)!==own(condition.left)||own((work as any).expression)===own(update.left))reject(n);
    }
    const before=checkpoint();
    try{
      const statements=body.statements.map(modelStatement),test=expr(condition);
      const result=mark(n,{op:"ts.do_while",body:statements,condition:test,text:n.getText(file)});
      if(containsOpaque(result))reject(n);
      return result;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-288: finite native async iteration, not sync-for-of lowering.
  function nativeForAwait(n: any){
    const block=n.parent,owner=block?.parent,list=n.initializer,d=ts.isVariableDeclarationList(list)?list.declarations[0]:undefined;
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=(id: any) =>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl?decl:undefined;
    };
    const own=(id: any) =>{
      const decl=selected(id);
      return decl&&ts.isParameter(decl)&&decl.parent===owner&&owner.parameters.includes(decl)&&plain(decl.name)&&decl.type&&
        !decl.dotDotDotToken&&!decl.initializer&&!decl.questionToken&&scopeNames.has(decl)?decl:undefined;
    };
    const head=n.getChildren(file),rhs=n.expression,receiver=own(rhs),body=n.statement;
    ctx.actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.typeParameters?.length||!owner.modifiers?.some((t: any) =>t.kind===K.AsyncKeyword)||
      owner.modifiers.some((t: any) =>t.kind!==K.ExportKeyword&&t.kind!==K.AsyncKeyword)||
      head.length!==8||!token(head[0],K.ForKeyword,"for")||head[1]!==n.awaitModifier||!token(head[1],K.AwaitKeyword,"await")||
      !token(head[2],K.OpenParenToken,"(")||head[3]!==list||!token(head[4],K.OfKeyword,"of")||head[5]!==rhs||!token(head[6],K.CloseParenToken,")")||head[7]!==body||
      !ts.isVariableDeclarationList(list)||list.parent!==n||list.declarations.length!==1||list.declarations.hasTrailingComma||
      !d||d.parent!==list||d.type||d.initializer||d.exclamationToken||!plain(d.name)||selected(d.name)!==d||
      !token(list.getFirstToken(file),K.ConstKeyword,"const")||d.getChildren(file).length!==1||
      !receiver||!ts.isBlock(body)||body.parent!==n||body.statements.length!==1||
      owner.parameters.some((p: any) =>ts.isIdentifier(p.name)&&(p.name as any).text===(d.name as any).text)||
      checker.getSymbolsInScope(block,ts.SymbolFlags.Value).some((s: any) =>s.name===(d.name as any).text)||
      diagnostics.some((x: any) =>x.start<owner.end&&owner.getStart(file)<x.end)||
      ctx.actualExpressionComments.some((x: any) =>x.pos<n.end&&n.getStart(file)<x.end))reject(n);
    const payload=checker.getTypeAtLocation(d.name);
    if(![checker.getNumberType(),checker.getStringType(),checker.getBooleanType()].includes(payload))reject(n);
    const library=(sym: any,name: any,expected: any) =>sym?.name===name&&sym.declarations?.length===expected.length&&
      expected.every(([f,start,end]: any) =>sym.declarations.filter((x: any) =>x.getSourceFile()!==file&&x.getSourceFile().fileName===f&&
        (f==="lib.es2015.promise.d.ts"?ts.isVariableDeclaration(x):ts.isInterfaceDeclaration(x))&&x.getStart()===start&&x.end===end).length===1);
    const iterable=checker.resolveName("AsyncIterable",n,ts.SymbolFlags.Type,false);
    if(!library(iterable!,"AsyncIterable",[["lib.es2018.asynciterable.d.ts",1551,1673]]))reject(n);
    const target=checker.getDeclaredTypeOfSymbol(iterable!);
    if([checker.getTypeAtLocation(receiver),checker.getTypeAtLocation(rhs)].some((t: any) =>{
      if(t.target!==target||t.target.symbol!==iterable)return true;
      const args=checker.getTypeArguments(t);
      return args.length!==3||args[0]!==payload||args[1].flags!==ts.TypeFlags.Any||args[2].flags!==ts.TypeFlags.Any;
    }))reject(n);
    const stmt=body.statements[0],e=ts.isExpressionStatement(stmt)?stmt.expression:undefined;
    const awaited=!!e&&ts.isAwaitExpression(e),call=awaited?e.expression:e;
    if(!call||!ts.isCallExpression(call)||call.parent!==(awaited?e:stmt)||call.questionDotToken||ts.isOptionalChain(call)||
      call.typeArguments||call.arguments.hasTrailingComma||call.arguments.length!==1||
      !own(call.expression)||selected(call.expression)===receiver||selected(call.arguments[0])!==d)reject(n);
    const callback=own(call.expression);
    const signatures=[checker.getTypeAtLocation(callback as any),checker.getTypeAtLocation(call.expression)].map((t: any) =>checker.getSignaturesOfType(t,ts.SignatureKind.Call));
    const actual=checker.getResolvedSignature(call);
    const promise=awaited?checker.resolveName("Promise",n,ts.SymbolFlags.Type,false):undefined;
    const promised=awaited&&library(promise,"Promise",[["lib.es5.d.ts",71921,72876],["lib.es2015.iterable.d.ts",6841,6864],
      ["lib.es2015.promise.d.ts",3171,3198],["lib.es2015.symbol.wellknown.d.ts",5282,5349],["lib.es2018.promise.d.ts",919,1352]])?
      checker.getDeclaredTypeOfSymbol(promise!):undefined;
    const returns=(t: any) =>awaited?!!promised&&t.target===promised&&t.target.symbol===promise&&
      checker.getTypeArguments(t).length===1&&checker.getTypeArguments(t)[0].flags===ts.TypeFlags.Void&&
      checker.getAwaitedType(t)?.flags===ts.TypeFlags.Void:t.flags===ts.TypeFlags.Void;
    const sig=(s: any) =>!!s&&s.parameters.length===1&&!s.typeParameters?.length&&
      !!s.parameters[0].valueDeclaration&&ts.isParameter(s.parameters[0].valueDeclaration)&&
      !s.parameters[0].valueDeclaration.dotDotDotToken&&!s.parameters[0].valueDeclaration.questionToken&&!s.parameters[0].valueDeclaration.initializer&&
      checker.getTypeOfSymbolAtLocation(s.parameters[0],call)===payload&&returns(checker.getReturnTypeOfSignature(s));
    if(signatures.some((ss: any) =>ss.length!==1||!sig(ss[0]))||!sig(actual)||!returns(checker.getTypeAtLocation(call)))reject(n);
    const before=checkpoint();
    try{
      const iterable=expr(rhs),binding=declare(d,{name:identifier(d.name)}),statements=[modelStatement(stmt)];
      if(statements[0].op!==(awaited?"await":"call")||containsOpaque(statements[0]))reject(n);
      return mark(n,{op:"ts.for_await_of",mode:"const",binding,iterable,body:statements,text:n.getText(file)});
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-296: direct native assignment, not a binding declaration or
  // a sequence of writes. Prove targets and reads in the actual owner.
  function nativeDestructuringAssign(n: any){
    const block=n.parent,owner=block?.parent,root=n.expression;
    const paren=ts.isParenthesizedExpression(root),e=paren?root.expression:root;
    if(!ts.isBinaryExpression(e)||e.operatorToken.kind!==K.EqualsToken||
       !(ts.isArrayLiteralExpression(e.left)||ts.isObjectLiteralExpression(e.left)))return undefined;
    const array=ts.isArrayLiteralExpression(e.left),left=e.left as any,rhs=e.right;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const unique=(s: any) =>s?.valueDeclaration&&s.declarations?.length===1&&s.declarations[0]===s.valueDeclaration?s.valueDeclaration:undefined;
    const number=(x: any) =>checker.getTypeAtLocation(x).flags===ts.TypeFlags.Number;
    const selected=(id: any) =>plain(id)?checker.getSymbolAtLocation(id):undefined;
    const local=(id: any,s: any=selected(id))=>{
      const d=unique(s),list=d?.parent,st=list?.parent,m=scopeNames.get(d);
      return plain(id)&&s?.flags===ts.SymbolFlags.BlockScopedVariable&&d&&ts.isVariableDeclaration(d)&&
        plain(d.name)&&(d.name as any).text===id.text&&ts.isVariableDeclarationList(list)&&(list.flags&ts.NodeFlags.Let)&&
        list.declarations.length===1&&ts.isVariableStatement(st)&&st.parent===block&&st.end<=n.getStart(file)&&
        m?.op==="define"&&m.kind==="variable"&&m.name===id.text&&!containsOpaque(m)&&
        checker.getSymbolAtLocation(d.name)===s&&number(d.name)&&number(id)?d:undefined;
    };
    ctx.actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||
      paren===array||e.operatorToken.getText(file)!=="="||
      diagnostics.some((x: any) =>x.start<owner.end&&owner.getStart(file)<x.end)||
      ctx.actualExpressionComments.some((x: any) =>x.pos<n.end&&n.getStart(file)<x.end))reject(n);
    const makeRef=(id: any,s: any) =>ref(id,{kind:"ref",name:id.text},s);
    if(array){
      if(left.elements.length!==2||left.elements.hasTrailingComma||!ts.isArrayLiteralExpression(rhs)||
        rhs.elements.length!==2||rhs.elements.hasTrailingComma)reject(n);
      const ids=[...left.elements],reads=[...rhs.elements],ds=ids.map((id: any) =>local(id)),rs=reads.map((id: any) =>local(id));
      if(ds.some((d: any) =>!d)||ds[0]===ds[1]||rs.some((d: any) =>!d||!ds.includes(d))||rs[0]===rs[1])reject(n);
      return mark(n,{op:"ts.destructuring_assign",pattern:mark(left,{kind:"array",targets:ids.map((id: any) =>makeRef(id,selected(id)))}),
        value:mark(rhs,{kind:"list",elements:reads.map((id: any) =>makeRef(id,selected(id)))}),text:n.getText(file)});
    }
    const source=unique(selected(rhs)),t=source?.type;
    if(!source||!ts.isParameter(source)||source.parent!==owner||!owner.parameters.includes(source)||!scopeNames.has(source)||
      !plain(source.name)||source.dotDotDotToken||source.initializer||source.questionToken||!t||!ts.isTypeLiteralNode(t)||
      t.members.length!==2||left.properties.length!==2||left.properties.hasTrailingComma||
      !t.members.every((p: any) =>ts.isPropertySignature(p)&&plain(p.name)&&!p.questionToken&&!p.modifiers?.length&&p.type?.kind===K.NumberKeyword))reject(n);
    const type=checker.getTypeAtLocation(source),flow=checker.getTypeAtLocation(rhs);
    if(type!==flow||!(type.flags&ts.TypeFlags.Object)||checker.getPropertiesOfType(type).length!==2)reject(n);
    const fields=[];
    for(const p of left.properties){
      const shorthand=ts.isShorthandPropertyAssignment(p);
      if(!plain(p.name)||!(shorthand&&!p.objectAssignmentInitializer||ts.isPropertyAssignment(p)))reject(n);
      const id=shorthand?p.name:p.initializer,s=shorthand?checker.getShorthandAssignmentValueSymbol(p):selected(id);
      // The shorthand token's ordinary symbol is a property symbol, not the
      // mutable local. Its assignment value symbol is the binding authority.
      const d=local(id,s),prop=checker.getPropertyOfType(type,(p.name as any).text),pd=prop?.declarations?.[0];
      if(!d||!pd||prop.declarations!.length!==1||!(t.members as any).includes(pd)||(pd as any).name.text!==(p.name as any).text||
        checker.getTypeOfSymbolAtLocation(prop,rhs).flags!==ts.TypeFlags.Number)reject(n);
      fields.push({p,id,s,d,shorthand});
    }
    if(fields[0].d===fields[1].d||(fields[0].p.name as any).text===(fields[1].p.name as any).text||
      fields[0].shorthand!==fields[1].shorthand)reject(n);
    return mark(n,{op:"ts.destructuring_assign",pattern:mark(left,{kind:"object",fields:fields.map(({p,id,s,shorthand}: any) =>
      mark(p,{key:(p.name as any).text,target:makeRef(id,s),shorthand}))}),value:makeRef(rhs,selected(rhs)),text:n.getText(file)});
  }
  return { nativeForIn, nativeDoWhile, nativeForAwait, nativeDestructuringAssign };
}
