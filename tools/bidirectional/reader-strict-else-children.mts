import { ts } from "./platform.mts";
import { compilerComments } from "./ts-source-trivia.mts";

// Direct else-child, else-chain, and else-comparator proofs.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictElseChildContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  source: string;
  origins: WeakMap<object, any>;
  bindingNames(name: any): any[];
  diagnosedName(id: NodeLike): boolean;
  containsOpaque(value: unknown): boolean;
  strictIdentifier(n: NodeLike): boolean;
  structurallyDiagnosedHeader(d: NodeLike): boolean;
  competingGlobal(statements: any, name: string, script: boolean, typeOnly?: boolean): boolean;
  exactLibrarySymbol(sym: any, name: string, expected: any): boolean;
  strictExpressions: WeakSet<object>;
  arrayLengthElseMode: boolean;
  cleanComparatorChainMode: boolean;
  directElseChainMode: boolean;
  directElseComparatorMode: boolean;
  expressionMode: boolean;
  genericForOfComparatorMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictElseChildren(ctx: StrictElseChildContext) {
  const {
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, containsOpaque,
    strictIdentifier, structurallyDiagnosedHeader, competingGlobal, exactLibrarySymbol, strictExpressions,
    arrayLengthElseMode, cleanComparatorChainMode, directElseChainMode, directElseComparatorMode,
    expressionMode, genericForOfComparatorMode,
  } = ctx;
  const L="lib.es5.d.ts",I=K.InterfaceDeclaration,V=K.VariableDeclaration,arrayDs=[[L,I,57628,70549],[L,V,70873,70896],["lib.es2015.core.d.ts",I,853,3518],["lib.es2015.iterable.d.ts",I,2710,3130],["lib.es2015.symbol.wellknown.d.ts",I,3117,3361],["lib.es2016.array.include.d.ts",I,853,1208],["lib.es2019.array.d.ts",I,2152,3162],["lib.es2022.array.d.ts",I,853,1105]];
  function exactElseChildBlock(n: any, w: any): any{
    if(!n||!nodeIs("isBlock", n)||!Array.isArray(w)||n.statements.length!==w.length)return false;
    const c=n.getChildren(file),parts=c[1]?.getChildren(file);
    return c.length===3&&c[0].kind===K.OpenBraceToken&&c[0].getText(file)==="{"&&c[1].kind===K.SyntaxList&&parts.length===w.length&&c[2].kind===K.CloseBraceToken&&c[2].getText(file)==="}"&&c[2].end===n.end&&w.every((m: any, i: any) =>origins.get(m)===n.statements[i]&&parts[i]===n.statements[i]&&n.statements[i].parent===n);
  }
  function exactElseChildSite(a: any, m: any): any{
      if(m?.op!=="if"||origins.get(m)!==a||origins.get(m.condition)!==a.expression||a.expression.parent!==a||a.thenStatement.parent!==a||!exactElseChildBlock(a.thenStatement,m.then)||!!a.elseStatement!==(m.else!==null))return false;
      const c=a.getChildren(file),real=(t: any, k: any, x: any) =>t?.kind===k&&t.getText(file)===x,blank=(x: any, y: any) =>x.end<=y.getStart(file)&&/^\s*$/u.test(source.slice(x.end,y.getStart(file)));
      return c.length===(a.elseStatement?7:5)&&real(c[0],K.IfKeyword,"if")&&real(c[1],K.OpenParenToken,"(")&&c[2]===a.expression&&real(c[3],K.CloseParenToken,")")&&c[4]===a.thenStatement&&blank(c[3],c[4])&&(!a.elseStatement||real(c[5],K.ElseKeyword,"else")&&c[6]===a.elseStatement&&c[6].parent===a&&blank(c[4],c[5])&&blank(c[5],c[6]));
  }
  function directElseChildStructure(n: any, w: any): any{
    if(!n||!nodeIs("isIfStatement", n)||!n.elseStatement||!nodeIs("isIfStatement", n.elseStatement)||w?.op!=="if"||w.directElseIf||w.unbracedThen||w.else?.length!==1||containsOpaque(w))return false;
    const inner=n.elseStatement,im=w.else[0];
    if(inner.elseStatement&&!nodeIs("isBlock", inner.elseStatement))return false;
    ctx.actualExpressionComments ??=compilerComments(file);
    return exactElseChildSite(n,w)&&exactElseChildSite(inner,im)&&n.end===inner.end&&(!inner.elseStatement?im.else===null:exactElseChildBlock(inner.elseStatement,im.else))&&!ctx.actualExpressionComments!.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end);
  }
// LIRA-267: common pure projection for a caller-proved binary shape,
// optionally enclosed by exactly one real authored group. No owner
// admission or mutation is performed here. Both roots must stage before
// any origin, leaf or surviving model is replaced.
  function stageNativeBinaryGroup(root: any, model: any, binary: any, operator: any): any{
    const real=(n: any, k: any, x: any) =>n?.kind===k&&n.getText(file)===x;
    if(!binary||!nodeIs("isBinaryExpression", binary)||origins.get(model)!==binary||binary.left.parent!==binary||binary.right.parent!==binary||model?.kind!=="binary"||!model.left||!model.right||origins.get(model.left)!==binary.left||origins.get(model.right)!==binary.right||binary.operatorToken.getText(file)!==operator)return null;
    const c=binary.getChildren(file);if(c.length!==3||c[0]!==binary.left||c[1]!==binary.operatorToken||c[2]!==binary.right)return null;
    const value={kind:"ts.grouped_binary",operator,left:model.left,right:model.right,text:binary.getText(file)},staged=[{node:binary,value,leaves:{operator:binary.operatorToken}}];
    if(root===binary)return {value,staged};
    if(!nodeIs("isParenthesizedExpression", root)||root.expression!==binary||binary.parent!==root)return null;
    const g=root.getChildren(file);if(g.length!==3||!real(g[0],K.OpenParenToken,"(")||g[1]!==binary||!real(g[2],K.CloseParenToken,")")||g[2].end!==root.end)return null;
    const group={kind:"ts.expression_group",open:"(",expr:value,close:")",text:root.getText(file)};
    return {value:group,staged:[...staged,{node:root,value:group,leaves:{open:g[0],close:g[2]}}]};
  }
// One finite native family: an owned returned list of exactly the two
// intrinsic array slice/index expressions. The actual AST parent edges,
// compiler-selected dependencies and existing model must all survive.
  function ordinaryDirectElseChildren(model: any, roots: any): any{
    const owner=origins.get(model),accepted: any[] = [];
    const selected=(n: any, d: any) =>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d;
    if(!owner||!nodeIs("isFunctionDeclaration", owner)||owner.parent!==file||!owner.name||!selected(owner.name,owner)||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||!owner.body||model?.op!=="define"||model.kind!=="function"||!exactElseChildBlock(owner.body,model.body)||containsOpaque(model)||owner.parameters.length!==model.params?.length||!owner.parameters.every((p: any, i: any) =>p.name&&selected(p.name,p)&&p.type&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&origins.get(model.params[i])===p)||structurallyDiagnosedHeader(owner)||file.parseDiagnostics?.length||diagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end))return accepted;
    // TS recovery may split an inconsistent exported overload group into
    // declaration-local symbols. The read-site symbol alone is insufficient.
    // Require one genuine ordinary top-level name and its actual visible value.
    if(checker.resolveName((owner.name).text,owner,ts.SymbolFlags.Value,false)!==checker.getSymbolAtLocation(owner.name)||file.statements.some((x: any) =>x!==owner&&nodeIs("isFunctionDeclaration", x)&&x.name?.text===(owner.name).text))return accepted;
    // A structural marker must not silently activate new binary/grouping
    // projections. Only existing stable condition roots, with actual value
    // identity, qualify. Unproved conditions remain on their prior route.
    function stable(n: any, m: any): any{
      if(!n||!m||origins.get(m)!==n)return false;
      if(strictExpressions.has(m))return m.text===n.getText(file);
      if(m.kind==="literal")return [K.TrueKeyword,K.FalseKeyword,K.NullKeyword,K.StringLiteral,K.NumericLiteral].includes(n.kind);
      if(m.kind==="ref")return selected(n,checker.getSymbolAtLocation(n)?.declarations?.[0])&&m.name===n.text;
      if(m.kind==="call")return nodeIs("isCallExpression", n)&&!n.questionDotToken&&!nodeIs("isOptionalChain", n)&&!n.typeArguments&&!n.arguments.hasTrailingComma&&m.callee?.kind==="ref"&&stable(n.expression,m.callee)&&n.arguments.length===m.args?.length&&n.arguments.every((a: any, i: any) =>stable(a,m.args[i]))&&!!checker.getResolvedSignature(n)?.declaration;
      return false;
    }
    function cleanReferences(n: any, participants: any = new Set([n,n.elseStatement])): any{
      let valid=true;
      function visit(t: any): any{
        // This is a one-level structural packet, not an admission of
        // unsupported nested unbraced or chained statements in its arms.
        if(!participants.has(t)&&nodeIs("isIfStatement", t)&&(!nodeIs("isBlock", t.thenStatement)||t.elseStatement&&!nodeIs("isBlock", t.elseStatement)))valid=false;
        if((nodeIs("isForStatement", t)||nodeIs("isForOfStatement", t)||nodeIs("isForInStatement", t)||nodeIs("isWhileStatement", t)||nodeIs("isDoStatement", t))&&!nodeIs("isBlock", t.statement))valid=false;
        if(nodeIs("isIdentifier", t))for(const d of checker.getSymbolAtLocation(t)?.declarations??[])for(const id of d.name?bindingNames(d.name):[])if(diagnosedName(id))valid=false;
        if(valid)ts.forEachChild(t,visit);
      }
      visit(n);return valid;
    }
    // Maximal actual direct chain. Every edge must prove the same existing
    // stable condition and ordinary Block ownership before any marker is set.
    // LIRA-260: prove the actual earlier same-block const whose own required
    // numeric callback supplies both direct relational conditions. Never
    // classify arbitrary non-Block expressions as strict sites.
    function comparatorAt(n: any, w: any, block: any, models: any, i: any): any{
      if(!directElseComparatorMode||!expressionMode||owner.typeParameters?.length||!owner.name||owner.name.parent!==owner||!owner.getChildren(file).some((t: any) =>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||block!==owner.body&&(!nodeIs("isWhileStatement", block.parent)||block.parent.statement!==block||block.parent.parent!==owner.body)||!directElseChildStructure(n,w)||!n.elseStatement.elseStatement||!cleanReferences(n))return null;
      const a=n.expression,b=n.elseStatement.expression,am=w.condition,bm=w.else[0].condition;
      const real=(t: any, k: any, x: any) =>t?.kind===k&&t.getText(file)===x;
      const mapped=(t: any, m: any) =>!!t&&!!m&&origins.get(m)===t;
      const unique=(t: any, d: any) =>selected(t,d)&&checker.getSymbolAtLocation(t).valueDeclaration===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const number=(t: any) =>checker.getTypeAtLocation(t)?.flags===ts.TypeFlags.Number;
      const ref=(t: any, m: any, d: any) =>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const exactBinary=(t: any, m: any, k: any, spell: any) =>{
        if(!nodeIs("isBinaryExpression", t)||!mapped(t,m)||!real(t.operatorToken,k,spell)||!strictIdentifier(t.left)||!real(t.right,K.NumericLiteral,"0")||!mapped(t.right,m.right)||m.right.kind!=="literal"||m.right.type!=="number"||m.right.value!==0||t.left.parent!==t||t.right.parent!==t)return false;
        const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;
      };
      if(!exactBinary(a,am,K.LessThanToken,"<")||!exactBinary(b,bm,K.GreaterThanToken,">")||am.kind!=="ts.grouped_binary"||am.operator!=="<"||!stable(a,am)||bm.kind!=="binary"||bm.op!==">"||!number(a.left)||!number(b.left))return null;
      const d=checker.getSymbolAtLocation(a.left)?.valueDeclaration,list=d?.parent,st=list?.parent,at=block.statements.indexOf(st),dm=models[at],call=d?.initializer,cm=dm?.init;
      if(!d||!nodeIs("isVariableDeclaration", d)||!list||!nodeIs("isVariableDeclarationList", list)||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!st||!nodeIs("isVariableStatement", st)||st.parent!==block||at<0||at>=i||d.end>=n.getStart(file)||d.exclamationToken||!strictIdentifier(d.name)||!number(d.name)||dm?.op!=="define"||dm.kind!=="constant"||dm.name!==(d.name).text||!mapped(st,dm)||!ref(a.left,am.left,d)||!ref(b.left,bm.left,d)||!call||!nodeIs("isCallExpression", call)||call.parent!==d||call.questionDotToken||nodeIs("isOptionalChain", call)||call.typeArguments||call.arguments.length!==1||call.arguments.hasTrailingComma||!strictIdentifier(call.expression)||!strictIdentifier(call.arguments[0])||cm?.kind!=="call"||cm.args?.length!==1||!mapped(call,cm)||!real(st.getLastToken(file),K.SemicolonToken,";"))return null;
      const cc=call.getChildren(file),lc=list.getChildren(file);
      if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cc[2].getChildren(file).length!==1||cc[2].getChildren(file)[0]!==call.arguments[0]||!real(cc[3],K.CloseParenToken,")")||call.expression.parent!==call||call.arguments[0].parent!==call||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d)return null;
      const formal=checker.getSymbolAtLocation(call.expression)?.valueDeclaration,fi=owner.parameters.indexOf(formal),ft=formal?.type,fp=ft?.parameters?.[0],sig=checker.getResolvedSignature(call);
      if(fi<0||!ref(call.expression,cm.callee,formal)||!ft||!nodeIs("isFunctionTypeNode", ft)||ft.parent!==formal||ft.typeParameters?.length||ft.parameters.length!==1||ft.parameters.hasTrailingComma||!fp||!strictIdentifier(fp.name)||(fp.name).text==="this"||fp.questionToken||fp.dotDotDotToken||fp.initializer||fp.modifiers?.length||!real(fp.type,K.NumberKeyword,"number")||!real(ft.type,K.NumberKeyword,"number")||sig?.declaration!==ft||sig.parameters.length!==1||sig.parameters[0].valueDeclaration!==fp||checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number||checker.getTypeAtLocation(call).flags!==ts.TypeFlags.Number||origins.get(model.params[fi])!==formal)return null;
      const arg=call.arguments[0],argd=checker.getSymbolAtLocation(arg)?.valueDeclaration,api=owner.parameters.indexOf(argd);
      if(!number(arg)||!ref(arg,cm.args[0],argd))return null;
      if(api>=0){if(!real(argd.type,K.NumberKeyword,"number")||origins.get(model.params[api])!==argd)return null;}
      else{
        const al=argd?.parent,ast=al?.parent,ai=block.statements.indexOf(ast),av=models[ai];
        if(!argd||!nodeIs("isVariableDeclaration", argd)||!al||!nodeIs("isVariableDeclarationList", al)||!(al.flags&(ts.NodeFlags.Const|ts.NodeFlags.Let))||al.declarations.length!==1||!ast||!nodeIs("isVariableStatement", ast)||ast.parent!==block||ai<0||ai>=at||!argd.initializer||!number(argd.name)||!mapped(ast,av)||av.op!=="define"||!["constant","variable"].includes(av.kind)||av.name!==arg.text)return null;
        // Existing dependency modeling may discard an outer parenthesis
        // around the authentic numeric initializer in its structural writer.
        // Verify its real compiler tokens and surviving origin without
        // projecting, editing or claiming exact raw fidelity for that group.
        let init=argd.initializer;
        while(!mapped(init,av.init)&&nodeIs("isParenthesizedExpression", init)){
          const c=init.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==init.expression||init.expression.parent!==init||!real(c[2],K.CloseParenToken,")"))return null;
          init=init.expression;
        }
        if(!mapped(init,av.init))return null;
      }
      // Do not admit branch-local shadows of any of the proved identities.
      const names=new Set([(d.name).text,(formal.name).text,(argd.name).text]);let shadow=false;
      function visit(t: any): any{if(nodeIs("isVariableDeclaration", t)||nodeIs("isParameter", t)||nodeIs("isFunctionDeclaration", t)||nodeIs("isClassDeclaration", t))if(t.name&&bindingNames(t.name).some((id: any) =>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      return {inner:bm,node:b};
    }
    // LIRA-263: independent proof of a same-source instantiated two-argument
    // generic comparator in a real own for-of loop. The prior numeric
    // one-argument proof and the general strict expression site are unchanged.
    function genericComparatorAt(n: any, w: any, block: any, models: any, i: any): any{
      const loop=block.parent,li=owner.body.statements.indexOf(loop),lm=model.body[li],tp=owner.typeParameters?.[0];
      if(!genericForOfComparatorMode||!expressionMode||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!owner.name||owner.name.parent!==owner||!owner.getChildren(file).some((t: any) =>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||li<0||!nodeIs("isForOfStatement", loop)||loop.parent!==owner.body||loop.statement!==block||loop.awaitModifier||lm?.op!=="for"||lm.body!==models||origins.get(lm)!==loop||!directElseChildStructure(n,w)||!n.elseStatement.elseStatement||!cleanReferences(n))return null;
      const a=n.expression,b=n.elseStatement.expression,am=w.condition,bm=w.else[0].condition;
      const real=(t: any, k: any, x: any) =>t?.kind===k&&t.getText(file)===x,mapped=(t: any, m: any) =>!!t&&!!m&&origins.get(m)===t;
      const unique=(t: any, d: any) =>selected(t,d)&&checker.getSymbolAtLocation(t).valueDeclaration===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const typeSelected=(t: any, d: any) =>selected(t,d)&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(d.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Type,false)===checker.getSymbolAtLocation(t);
      const typeRef=(t: any, d: any) =>!!t&&nodeIs("isTypeReferenceNode", t)&&!t.typeArguments&&typeSelected(t.typeName,d);
      const ownerT=checker.getTypeAtLocation(tp.name),sameT=(t: any) =>!!t&&checker.getTypeAtLocation(t)===ownerT,number=(t: any) =>!!t&&checker.getTypeAtLocation(t).flags===ts.TypeFlags.Number;
      const ref=(t: any, m: any, d: any) =>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const diagnosed=(t: any) =>diagnostics.some((d: any) =>d.start<t.end&&t.getStart(file)<d.end),commented=(t: any) =>ctx.actualExpressionComments!.some((c: any) =>c.pos<t.end&&t.getStart(file)<c.end);
      if(!typeSelected(tp.name,tp)||ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==(tp.name).text||model.typeBounds)return null;
      function binary(t: any, m: any, k: any, spell: any): any{
        if(!nodeIs("isBinaryExpression", t)||!mapped(t,m)||!real(t.operatorToken,k,spell)||!strictIdentifier(t.left)||!real(t.right,K.NumericLiteral,"0")||!mapped(t.right,m.right)||m.right.kind!=="literal"||m.right.type!=="number"||m.right.value!==0||t.left.parent!==t||t.right.parent!==t||!number(t.left))return false;
        const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;
      }
      if(!binary(a,am,K.LessThanToken,"<")||!binary(b,bm,K.GreaterThanToken,">")||am.kind!=="ts.grouped_binary"||am.operator!=="<"||!stable(a,am)||bm.kind!=="binary"||bm.op!==">")return null;
      function singleConst(st: any, sm: any, parent: any): any{const l=st?.declarationList,d=l?.declarations?.[0];if(!st||!nodeIs("isVariableStatement", st)||st.parent!==parent||st.modifiers?.length||!l||l.parent!==st||!(l.flags&ts.NodeFlags.Const)||l.declarations.length!==1||l.declarations.hasTrailingComma||!d||d.parent!==l||d.type||d.exclamationToken||!strictIdentifier(d.name)||!unique(d.name,d)||!d.initializer||d.initializer.parent!==d||!mapped(st,sm)||sm.op!=="define"||sm.kind!=="constant"||sm.name!==(d.name).text||sm.type!==undefined||!mapped(d.initializer,sm.init)||containsOpaque(sm)||diagnosed(st)||commented(st))return null;const sc=st.getChildren(file),lc=l.getChildren(file),dc=d.getChildren(file);return sc.length===2&&sc[0]===l&&real(sc[1],K.SemicolonToken,";")&&lc.length===2&&real(lc[0],K.ConstKeyword,"const")&&lc[1].kind===K.SyntaxList&&lc[1].getChildren(file).length===1&&lc[1].getChildren(file)[0]===d&&dc.length===3&&dc[0]===d.name&&real(dc[1],K.EqualsToken,"=")&&dc[2]===d.initializer?d:null;}
      const val=singleConst(block.statements[i-1],models[i-1],block),cm=models[i-1]?.init,call=val?.initializer;
      if(!val||!number(val.name)||!ref(a.left,am.left,val)||!ref(b.left,bm.left,val)||!call||!nodeIs("isCallExpression", call)||call.questionDotToken||nodeIs("isOptionalChain", call)||call.typeArguments||call.arguments.length!==2||call.arguments.hasTrailingComma||!strictIdentifier(call.expression)||!call.arguments.every(strictIdentifier)||cm.kind!=="call"||cm.args?.length!==2||!number(call))return null;
      const cc=call.getChildren(file),cl=cc[2]?.getChildren(file);
      if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cl.length!==3||cl[0]!==call.arguments[0]||!real(cl[1],K.CommaToken,",")||cl[2]!==call.arguments[1]||!real(cc[3],K.CloseParenToken,")")||call.expression.parent!==call||call.arguments.some((t: any) =>t.parent!==call))return null;
      const formal=checker.getSymbolAtLocation(call.expression)?.valueDeclaration,fi=owner.parameters.indexOf(formal),ft=formal?.type,fm=model.params[fi];
      if(fi<0||!ref(call.expression,cm.callee,formal)||!ft||!nodeIs("isTypeReferenceNode", ft)||ft.parent!==formal||!strictIdentifier(ft.typeName)||ft.typeArguments?.length!==1||ft.typeArguments.hasTrailingComma||!typeRef(ft.typeArguments[0],tp)||!sameT(ft.typeArguments[0])||!mapped(formal,fm)||!mapped(ft,fm.type)||fm.type.kind!=="ts.generic"||fm.type.name!==(ft.typeName).text||fm.type.args?.length!==1||fm.type.args[0]!==(tp.name).text)return null;
      const alias=checker.getSymbolAtLocation(ft.typeName)?.declarations?.[0],ap=alias?.typeParameters?.[0],af=alias?.type,aliasModel=roots.find((x: any) =>origins.get(x)===alias);
      if(!alias||!nodeIs("isTypeAliasDeclaration", alias)||alias.parent!==file||alias.end>owner.getStart(file)||alias.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||!typeSelected(ft.typeName,alias)||!ap||alias.typeParameters.length!==1||alias.typeParameters.hasTrailingComma||ap.constraint||ap.default||ap.modifiers?.length||!typeSelected(ap.name,ap)||checker.getSymbolAtLocation(ap.name)===checker.getSymbolAtLocation(tp.name)||!af||!nodeIs("isFunctionTypeNode", af)||af.parent!==alias||af.typeParameters?.length||af.parameters.length!==2||af.parameters.hasTrailingComma||!real(af.type,K.NumberKeyword,"number")||!real(alias.getLastToken(file),K.SemicolonToken,";")||diagnosed(alias)||commented(alias)||aliasModel?.op!=="ts.type_alias"||aliasModel.name!==(alias.name).text||aliasModel.typeParameters?.length!==1||!mapped(ap,aliasModel.typeParameters[0])||aliasModel.typeParameters[0].name!==(ap.name).text||!mapped(af,aliasModel.type)||aliasModel.type.kind!=="ts.function"||aliasModel.type.params?.length!==2||aliasModel.type.returns!=="number")return null;
      if(af.parameters[0].name.text===af.parameters[1].name.text||!af.parameters.every((p: any, j: any) =>strictIdentifier(p.name)&&(p.name).text!=="this"&&selected(p.name,p)&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&!p.modifiers?.length&&typeRef(p.type,ap)&&mapped(p,aliasModel.type.params[j])&&aliasModel.type.params[j].name===(p.name).text&&aliasModel.type.params[j].type===(ap.name).text))return null;
      const sig=checker.getResolvedSignature(call),ftype=checker.getTypeAtLocation(ft);
      if(ftype.aliasSymbol!==checker.getSymbolAtLocation(alias.name)||ftype.aliasTypeArguments?.length!==1||ftype.aliasTypeArguments[0]!==ownerT||sig?.declaration!==af||sig.parameters.length!==2||sig.typeParameters?.length||!sig.parameters.every((s: any, j: any) =>s.valueDeclaration===af.parameters[j]&&checker.getTypeOfSymbolAtLocation(s,call)===ownerT)||checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number)return null;
      const list=loop.initializer,ld=list?.declarations?.[0],lc=loop.getChildren(file),ll=list?.getChildren(file),data=checker.getSymbolAtLocation(loop.expression)?.valueDeclaration,di=owner.parameters.indexOf(data),dt=data?.type,dm=model.params[di];
      if(di<0||di===fi||!strictIdentifier(loop.expression)||!ref(loop.expression,lm.iterable,data)||!dt||!nodeIs("isArrayTypeNode", dt)||!typeRef(dt.elementType,tp)||!sameT(dt.elementType)||!checker.isArrayType(checker.getTypeAtLocation(data.name))||checker.getTypeArguments(checker.getTypeAtLocation(data.name))[0]!==ownerT||!mapped(data,dm)||dm.type?.kind!=="list"||dm.type.element!==(tp.name).text||!list||!nodeIs("isVariableDeclarationList", list)||list.parent!==loop||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!ld||ld.parent!==list||!strictIdentifier(ld.name)||ld.type||ld.initializer||ld.exclamationToken||lm.name!==(ld.name).text||!sameT(ld.name)||!ref(call.arguments[0],cm.args[0],ld)||lc.length!==7||!real(lc[0],K.ForKeyword,"for")||!real(lc[1],K.OpenParenToken,"(")||lc[2]!==list||!real(lc[3],K.OfKeyword,"of")||lc[4]!==loop.expression||!real(lc[5],K.CloseParenToken,")")||lc[6]!==block||ll.length!==2||!real(ll[0],K.ConstKeyword,"const")||ll[1].getChildren(file).length!==1||ll[1].getChildren(file)[0]!==ld)return null;
      if(!exactLibrarySymbol(checker.getTypeAtLocation(data.name).target?.symbol,"Array",arrayDs)||competingGlobal(file.statements,"Array",!nodeIs("isExternalModule", file)))return null;
      const pivot=checker.getSymbolAtLocation(call.arguments[1])?.valueDeclaration,pi=owner.body.statements.indexOf(pivot?.parent?.parent),pv=model.body[pi],pvNode=singleConst(owner.body.statements[pi],pv,owner.body),index=pivot?.initializer,ix=pv?.init;
      if(pi<0||pi>=li||pivot!==pvNode||pivot===ld||!sameT(pivot.name)||!ref(call.arguments[1],cm.args[1],pivot)||!index||!nodeIs("isElementAccessExpression", index)||index.questionDotToken||nodeIs("isOptionalChain", index)||!strictIdentifier(index.expression)||!ref(index.expression,ix.target,data)||ix.kind!=="index"||!index.argumentExpression||!mapped(index.argumentExpression,ix.index)||!sameT(index)||checker.getBaseTypeOfLiteralType(checker.getTypeAtLocation(index.argumentExpression)).flags!==ts.TypeFlags.Number||!sameT(call.arguments[0])||!sameT(call.arguments[1]))return null;
      const ic=index.getChildren(file);if(ic.length!==4||ic[0]!==index.expression||!real(ic[1],K.OpenBracketToken,"[")||ic[2]!==index.argumentExpression||!real(ic[3],K.CloseBracketToken,"]")||index.expression.parent!==index||index.argumentExpression.parent!==index)return null;
      // Keep the numeric index dependence finite: actual literal zero, an
      // own required number formal, or the exact already-modeled intrinsic
      // Math.floor(data.length * Math.random()) of the pinned source.
      const arg=index.argumentExpression,im=ix.index;
      if(nodeIs("isNumericLiteral", arg)){if(!real(arg,K.NumericLiteral,"0")||im.kind!=="literal"||im.type!=="number"||im.value!==0)return null;}
      else if(strictIdentifier(arg)){
        const d=checker.getSymbolAtLocation(arg)?.valueDeclaration,j=owner.parameters.indexOf(d);
        if(j<0||!ref(arg,im,d)||!number(arg)||!real(d.type,K.NumberKeyword,"number")||!mapped(d,model.params[j]))return null;
      }else{
        const mathDs=[[L,I,25639,29543],[L,V,29644,29654],["lib.es2015.core.d.ts",I,4512,7966],["lib.es2015.symbol.wellknown.d.ts",I,5219,5280]];
        if(competingGlobal(file.statements,"Math",!nodeIs("isExternalModule", file)))return null;
        const sigAt=(t: any, k: any, start: any, end: any) =>{const s=checker.getResolvedSignature(t),d=s?.declaration;return !!d&&d.getSourceFile().fileName==="lib.es5.d.ts"&&d.kind===k&&d.getStart()===start&&d.end===end&&checker.getReturnTypeOfSignature(s).flags===ts.TypeFlags.Number;};
        const libMember=(t: any, start: any, end: any) =>{const ds=checker.getSymbolAtLocation(t)?.declarations;return ds?.length===1&&ds[0].getSourceFile().fileName==="lib.es5.d.ts"&&ds[0].getStart()===start&&ds[0].end===end;};
        function mathCall(t: any, m: any, name: any, count: any, start: any, end: any): any{
          if(!t||!nodeIs("isCallExpression", t)||t.questionDotToken||nodeIs("isOptionalChain", t)||t.typeArguments||t.arguments.length!==count||t.arguments.hasTrailingComma||!mapped(t,m)||m.kind!=="call"||m.args?.length!==count||!nodeIs("isPropertyAccessExpression", t.expression)||t.expression.questionDotToken||!real(t.expression.expression,K.Identifier,"Math")||!real(t.expression.name,K.Identifier,name)||!mapped(t.expression,m.callee)||m.callee.kind!=="member"||m.callee.parts?.length!==2||m.callee.parts[0]!=="Math"||m.callee.parts[1]!==name||!libMember(t.expression.name,start,end)||!sigAt(t,K.MethodSignature,start,end))return false;
          const sym=checker.getSymbolAtLocation(t.expression.expression),decl=sym?.valueDeclaration;return exactLibrarySymbol(sym,"Math",mathDs)&&!!decl&&decl.getSourceFile().fileName==="lib.es5.d.ts"&&decl.getStart()===29644&&decl.end===29654&&checker.resolveName("Math",t,ts.SymbolFlags.Value,false)===sym;
        }
        if(!mathCall(arg,im,"floor",1,28060,28085))return null;
        const product=arg.arguments[0],pm=im.args[0],left=product?.left,right=product?.right;
        if(!product||!nodeIs("isBinaryExpression", product)||!mapped(product,pm)||pm.kind!=="ts.grouped_binary"||pm.operator!=="*"||!real(product.operatorToken,K.AsteriskToken,"*")||left.parent!==product||right.parent!==product||!left||!nodeIs("isPropertyAccessExpression", left)||left.questionDotToken||!strictIdentifier(left.expression)||!unique(left.expression,data)||!real(left.name,K.Identifier,"length")||!libMember(left.name,57779,57794)||!mapped(left,pm.left)||pm.left.kind!=="member"||pm.left.parts?.length!==2||pm.left.parts[0]!==(data.name).text||pm.left.parts[1]!=="length"||!mathCall(right,pm.right,"random",0,28883,28900))return null;
      }
      const names=new Set([(val.name).text,(formal.name).text,(data.name).text,(ld.name).text,(pivot.name).text,(tp.name).text,(alias.name).text]);let shadow=false;
      function visit(t: any): any{if(nodeIs("isVariableDeclaration", t)||nodeIs("isParameter", t)||nodeIs("isFunctionDeclaration", t)||nodeIs("isClassDeclaration", t)||nodeIs("isTypeAliasDeclaration", t)||nodeIs("isTypeParameterDeclaration", t))if(t.name&&bindingNames(t.name).some((id: any) =>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      return {inner:bm,node:b,generic:true};
    }
    // LIRA-264: only the direct ordinary final array-rank edge. The two
    // existing shared binaries are promoted only after the entire site proves.
    function arrayLengthElseAt(n: any, w: any, block: any, models: any, i: any): any{
      const tp=owner.typeParameters?.[0];
      if(!arrayLengthElseMode||!expressionMode||block!==owner.body||i!==models.length-1||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!owner.name||owner.name.parent!==owner||!owner.getChildren(file).some((t: any) =>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||!directElseChildStructure(n,w)||!n.elseStatement.elseStatement||!cleanReferences(n))return null;
      const real=(t: any, k: any, x: any) =>t?.kind===k&&t.getText(file)===x,mapped=(t: any, m: any) =>!!t&&!!m&&origins.get(m)===t;
      const unique=(t: any, d: any) =>selected(t,d)&&checker.getSymbolAtLocation(t).valueDeclaration===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const typeSelected=(t: any) =>selected(t,tp)&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(tp.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Type,false)===checker.getSymbolAtLocation(t);
      const typeOf=(t: any) =>checker.getTypeAtLocation(t),ownerT=typeOf(tp.name),number=(t: any) =>!!t&&typeOf(t).flags===ts.TypeFlags.Number;
      const ref=(t: any, m: any, d: any) =>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const diagnosed=(t: any) =>diagnostics.some((d: any) =>d.start<t.end&&t.getStart(file)<d.end),commented=(t: any) =>ctx.actualExpressionComments!.some((c: any) =>c.pos<t.end&&t.getStart(file)<c.end);
      if(!typeSelected(tp.name)||ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==(tp.name).text||model.typeBounds||competingGlobal(file.statements,"Array",!nodeIs("isExternalModule", file)))return null;
      const a=n.expression,b=n.elseStatement.expression,am=w.condition,bm=w.else[0].condition;
      function binary(t: any, m: any, k: any, spell: any): any{if(!t||!nodeIs("isBinaryExpression", t)||!mapped(t,m)||!real(t.operatorToken,k,spell)||t.left.parent!==t||t.right.parent!==t)return false;const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;}
      if(!binary(a,am,K.LessThanToken,"<")||!binary(b,bm,K.LessThanToken,"<")||am.kind!=="ts.grouped_binary"||am.operator!=="<"||!stable(a,am)||bm.kind!=="binary"||bm.op!=="<"||!strictIdentifier(a.left)||!strictIdentifier(b.left)||!number(a.left)||!number(b.left))return null;
      const formal=checker.getSymbolAtLocation(a.left)?.valueDeclaration,fi=owner.parameters.indexOf(formal),fm=model.params[fi];
      if(fi<0||!ref(a.left,am.left,formal)||!ref(b.left,bm.left,formal)||!real(formal.type,K.NumberKeyword,"number")||!mapped(formal,fm)||fm.type!=="number")return null;
      const plus=b.right,pm=bm.right;
      if(!binary(plus,pm,K.PlusToken,"+")||pm.kind!=="binary"||pm.op!=="+"||!number(plus))return null;
      function arrayDecl(t: any, m: any): any{
        if(!t||!nodeIs("isPropertyAccessExpression", t)||t.questionDotToken||nodeIs("isOptionalChain", t)||!strictIdentifier(t.expression)||!real(t.name,K.Identifier,"length")||!mapped(t,m)||m.kind!=="member"||m.parts?.length!==2||m.parts[0]!==t.expression.text||m.parts[1]!=="length"||!number(t))return null;
        const c=t.getChildren(file),ds=checker.getSymbolAtLocation(t.name)?.declarations;
        if(c.length!==3||c[0]!==t.expression||!real(c[1],K.DotToken,".")||c[2]!==t.name||t.expression.parent!==t||t.name.parent!==t||ds?.length!==1||ds[0].getSourceFile().fileName!==L||ds[0].getStart()!==57779||ds[0].end!==57794||ds[0].kind!==K.PropertySignature)return null;
        const d=checker.getSymbolAtLocation(t.expression)?.valueDeclaration,list=d?.parent,st=list?.parent,j=block.statements.indexOf(st),dm=models[j],dt=d?.type,init=d?.initializer;
        if(j<0||j>=i||!unique(t.expression,d)||!nodeIs("isVariableStatement", st)||st.parent!==block||st.modifiers?.length||!nodeIs("isVariableDeclarationList", list)||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations[0]!==d||list.declarations.hasTrailingComma||d.parent!==list||!strictIdentifier(d.name)||d.exclamationToken||!dt||!nodeIs("isArrayTypeNode", dt)||dt.parent!==d||!nodeIs("isTypeReferenceNode", dt.elementType)||dt.elementType.typeArguments||!typeSelected(dt.elementType.typeName)||typeOf(dt.elementType)!==ownerT||!init||!nodeIs("isArrayLiteralExpression", init)||init.parent!==d||init.elements.length||!mapped(st,dm)||dm.op!=="define"||dm.kind!=="constant"||dm.name!==(d.name).text||dm.type?.kind!=="list"||dm.type.element!==(tp.name).text||!mapped(init,dm.init)||dm.init.kind!=="list"||dm.init.elements?.length!==0||diagnosed(st)||commented(st))return null;
        const arr=typeOf(d.name),ctx=checker.getContextualType(init),literal=typeOf(init);
        if(!checker.isArrayType(arr)||typeOf(t.expression)!==arr||!exactLibrarySymbol(arr.target?.symbol,"Array",arrayDs)||checker.getTypeArguments(arr).length!==1||checker.getTypeArguments(arr)[0]!==ownerT||ctx!==arr||!checker.isArrayType(literal)||literal.target?.symbol!==arr.target.symbol||checker.getTypeArguments(literal)[0]?.flags!==ts.TypeFlags.Never)return null;
        const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file),tc=dt.getChildren(file),ic=init.getChildren(file);
        if(sc.length!==2||sc[0]!==list||!real(sc[1],K.SemicolonToken,";")||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==5||dc[0]!==d.name||!real(dc[1],K.ColonToken,":")||dc[2]!==dt||!real(dc[3],K.EqualsToken,"=")||dc[4]!==init||tc.length!==3||tc[0]!==dt.elementType||!real(tc[1],K.OpenBracketToken,"[")||!real(tc[2],K.CloseBracketToken,"]")||ic.length!==3||!real(ic[0],K.OpenBracketToken,"[")||ic[1].getChildren(file).length!==0||!real(ic[2],K.CloseBracketToken,"]"))return null;
        return d;
      }
      const lower=arrayDecl(a.right,am.right),again=arrayDecl(plus.left,pm.left),pivots=arrayDecl(plus.right,pm.right);
      if(!lower||again!==lower||!pivots||pivots===lower)return null;
      const names=new Set([(formal.name).text,(lower.name).text,(pivots.name).text,(tp.name).text]);let shadow=false;
      function visit(t: any): any{if(nodeIs("isVariableDeclaration", t)||nodeIs("isParameter", t)||nodeIs("isFunctionDeclaration", t)||nodeIs("isClassDeclaration", t)||nodeIs("isTypeAliasDeclaration", t)||nodeIs("isTypeParameterDeclaration", t))if(t.name&&bindingNames(t.name).some((id: any) =>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      return {inner:bm,node:b,plus:pm,plusNode:plus,arrayLength:true};
    }
    // LIRA-268: a finite maximal three-arm owner and dependency proof. The
    // earlier shared stage helper handles both bare binary roots; neither
    // condition nor direct edge is committed until the whole site survives.
    function cleanComparatorChainAt(n: any, w: any, block: any, models: any, i: any): any{
      const tp=owner.typeParameters?.[0],loop=block.parent,li=owner.body.statements.indexOf(loop),lm=model.body[li];
      if(!cleanComparatorChainMode||!expressionMode||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||owner.name.parent!==owner||!owner.getChildren(file).some((t: any) =>t.kind===K.FunctionKeyword&&t.getText(file)==="function")||owner.parameters.length!==3||owner.parameters.hasTrailingComma||li<0||!nodeIs("isWhileStatement", loop)||loop.parent!==owner.body||loop.statement!==block||lm?.op!=="while"||lm.body!==models||origins.get(lm)!==loop||loop.expression.kind!==K.TrueKeyword||lm.condition?.kind!=="literal"||lm.condition.value!==true||i<3||competingGlobal(file.statements,"ReadonlyArray",!nodeIs("isExternalModule", file),true))return null;
      const real=(t: any, k: any, x: any) =>t?.kind===k&&t.getText(file)===x,mapped=(t: any, m: any) =>!!t&&!!m&&origins.get(m)===t;
      const unique=(t: any, d: any, flags: any = ts.SymbolFlags.Value) =>selected(t,d)&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(t)&&checker.resolveName(t.text,t,flags,false)===checker.getSymbolAtLocation(t)&&(flags!==ts.SymbolFlags.Value||checker.getSymbolAtLocation(t).valueDeclaration===d);
      const typeOf=(t: any) =>checker.getTypeAtLocation(t),ownerT=typeOf(tp.name),sameT=(t: any) =>!!t&&typeOf(t)===ownerT,number=(t: any) =>!!t&&typeOf(t).flags===ts.TypeFlags.Number;
      const ref=(t: any, m: any, d: any) =>unique(t,d)&&mapped(t,m)&&m.kind==="ref"&&m.name===t.text;
      const ownT=(t: any) =>!!t&&nodeIs("isTypeReferenceNode", t)&&!t.typeArguments&&unique(t.typeName,tp,ts.SymbolFlags.Type)&&sameT(t);
      const lit=(t: any, m: any, spell: any, val: any) =>real(t,K.NumericLiteral,spell)&&mapped(t,m)&&m.kind==="literal"&&m.type==="number"&&m.value===val;
      if(!unique(tp.name,tp,ts.SymbolFlags.Type)||ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==(tp.name).text||model.typeBounds||!real(owner.type,K.NumberKeyword,"number")||model.returns!=="number")return null;
      const arms=[n,n.elseStatement,n.elseStatement?.elseStatement],wm=[w,w.else?.[0],w.else?.[0]?.else?.[0]];
      if(arms.some((a: any) =>!a||!nodeIs("isIfStatement", a))||arms[2].elseStatement||wm.some((m: any) =>!m||m.directElseIf||m.unbracedThen)||!arms.every((a: any, j: any) =>exactElseChildSite(a,wm[j]))||wm[0].else?.length!==1||wm[1].else?.length!==1||wm[2].else!==null||arms[0].end!==arms[1].end||arms[1].end!==arms[2].end||!cleanReferences(n,new Set(arms)))return null;
      // Only a single standalone line comment at each actual arm's first
      // leading gap can coexist with this proof. No bridge or interior
      // comments and no directive semantics are admitted. The existing
      // trivia collector owns and maps these real Block gaps after marking.
      ctx.actualExpressionComments ??=compilerComments(file);
      const comments=ctx.actualExpressionComments.filter((c: any) =>c.pos<owner.end&&owner.getStart(file)<c.end);
      if(comments.length){
        if(comments.length!==3)return null;
        for(const [j,a] of arms.entries()){
          const b=a.thenStatement,first=b.statements[0],opening=b.getChildren(file)[0];if(!first)return null;
          const rs=(ts.getLeadingCommentRanges(source,opening.end)??[]).filter((c: any) =>c.pos>=opening.end&&c.end<=first.getStart(file));
          const c=rs[0],text=c&&source.slice(c.pos,c.end);
          if(rs.length!==1||c.kind!==K.SingleLineCommentTrivia||!c.hasTrailingNewLine||!/^\/\/(?!\s*(?:[@#]|\/))[^\r\n]*$/u.test(text)||!/^\s*$/u.test(source.slice(opening.end,c.pos))||!/[\r\n]/u.test(source.slice(opening.end,c.pos))||!/^\s*$/u.test(source.slice(c.end,first.getStart(file)))||!/[\r\n]/u.test(source.slice(c.end,first.getStart(file)))||comments[j].pos!==c.pos||comments[j].end!==c.end)return null;
        }
      }
      const readonlyDs=[[L,I,47983,57454],["lib.es2015.core.d.ts",I,13066,14683],["lib.es2015.iterable.d.ts",I,3730,4182],["lib.es2015.symbol.wellknown.d.ts",I,3363,3624],["lib.es2016.array.include.d.ts",I,1210,1573],["lib.es2019.array.d.ts",I,1132,2150],["lib.es2022.array.d.ts",I,1107,1367]];
      function ordinaryDecl(st: any, m: any, container: any, kind: any): any{
        const list=st?.declarationList,d=list?.declarations?.[0],keyword=kind==="const"?K.ConstKeyword:K.LetKeyword;
        if(!st||!nodeIs("isVariableStatement", st)||st.parent!==container||st.modifiers?.length||!list||list.parent!==st||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!unique(d.name,d)||d.type||d.exclamationToken||!d.initializer||d.initializer.parent!==d||!mapped(st,m)||m?.op!=="define"||m.kind!==(kind==="const"?"constant":"variable")||m.name!==(d.name).text||!mapped(d.initializer,m.init)||!real(st.getLastToken(file),K.SemicolonToken,";"))return null;
        const lc=list.getChildren(file),dc=d.getChildren(file);return lc.length===2&&real(lc[0],keyword,kind)&&lc[1].getChildren(file).length===1&&lc[1].getChildren(file)[0]===d&&dc.length===3&&dc[0]===d.name&&real(dc[1],K.EqualsToken,"=")&&dc[2]===d.initializer?d:null;
      }
      const val=ordinaryDecl(block.statements[i-1],models[i-1],block,"const"),call=val?.initializer,cm=models[i-1]?.init;
      const operands=[ordinaryDecl(block.statements[i-3],models[i-3],block,"const"),ordinaryDecl(block.statements[i-2],models[i-2],block,"const")];
      if(!val||!number(val.name)||operands.some((d: any) =>!d||!sameT(d.name))||!call||!nodeIs("isCallExpression", call)||call.questionDotToken||nodeIs("isOptionalChain", call)||call.typeArguments||call.arguments.length!==2||call.arguments.hasTrailingComma||cm.kind!=="call"||cm.args?.length!==2||!number(call)||!operands.every((d: any, j: any) =>ref(call.arguments[j],cm.args[j],d)&&sameT(call.arguments[j])))return null;
      const cc=call.getChildren(file),cl=cc[2]?.getChildren(file);
      if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cl.length!==3||cl[0]!==call.arguments[0]||!real(cl[1],K.CommaToken,",")||cl[2]!==call.arguments[1]||!real(cc[3],K.CloseParenToken,")")||call.expression.parent!==call||call.arguments.some((t: any) =>t.parent!==call))return null;
      const cf=owner.parameters[2],ct=cf.type,cfm=model.params[2],sig=checker.getResolvedSignature(call);
      if(!ref(call.expression,cm.callee,cf)||!nodeIs("isFunctionTypeNode", ct)||ct.parent!==cf||ct.typeParameters?.length||ct.parameters.length!==2||ct.parameters.hasTrailingComma||!real(ct.type,K.NumberKeyword,"number")||!mapped(ct,cfm.type)||cfm.type?.kind!=="ts.function"||cfm.type.params?.length!==2||cfm.type.returns!=="number"||ct.parameters[0].name.text===ct.parameters[1].name.text||!ct.parameters.every((p: any, j: any) =>strictIdentifier(p.name)&&(p.name).text!=="this"&&selected(p.name,p)&&p.parent===ct&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&!p.modifiers?.length&&ownT(p.type)&&mapped(p,cfm.type.params[j])&&cfm.type.params[j].name===(p.name).text&&cfm.type.params[j].type===(tp.name).text)||sig?.declaration!==ct||sig.parameters.length!==2||sig.typeParameters?.length||!sig.parameters.every((s: any, j: any) =>s.valueDeclaration===ct.parameters[j]&&checker.getTypeOfSymbolAtLocation(s,call)===ownerT)||checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number)return null;
      const indices=[];
      for(const [j,d]of operands.entries()){
        const formal=owner.parameters[j],fm=model.params[j],ft=formal.type,arr=typeOf(formal.name),ix=d.initializer,im=models[i-3+j].init;
        if(!ft||!nodeIs("isTypeReferenceNode", ft)||ft.parent!==formal||!real(ft.typeName,K.Identifier,"ReadonlyArray")||ft.typeArguments?.length!==1||ft.typeArguments.hasTrailingComma||!ownT(ft.typeArguments[0])||!mapped(ft,fm.type)||fm.type?.kind!=="ts.generic"||fm.type.name!=="ReadonlyArray"||fm.type.args?.length!==1||fm.type.args[0]!==(tp.name).text||typeOf(ft)!==arr||!exactLibrarySymbol(arr.target?.symbol,"ReadonlyArray",readonlyDs)||checker.getSymbolAtLocation(ft.typeName)!==arr.target.symbol||checker.getTypeArguments(arr).length!==1||checker.getTypeArguments(arr)[0]!==ownerT||!nodeIs("isElementAccessExpression", ix)||ix.questionDotToken||nodeIs("isOptionalChain", ix)||im.kind!=="index"||!ref(ix.expression,im.target,formal)||!sameT(ix)||!number(ix.argumentExpression))return null;
        const ic=ix.getChildren(file);if(ic.length!==4||ic[0]!==ix.expression||!real(ic[1],K.OpenBracketToken,"[")||ic[2]!==ix.argumentExpression||!real(ic[3],K.CloseBracketToken,"]")||ix.expression.parent!==ix||ix.argumentExpression.parent!==ix)return null;
        const idx=checker.getSymbolAtLocation(ix.argumentExpression)?.valueDeclaration,at=owner.body.statements.indexOf(idx?.parent?.parent),idm=model.body[at];
        if(at<0||at>=li||idx!==ordinaryDecl(owner.body.statements[at],idm,owner.body,"let")||!ref(ix.argumentExpression,im.index,idx)||!number(idx.name)||!lit(idx.initializer,idm.init,"0",0))return null;
        indices.push(idx);
      }
      if(indices[0]===indices[1]||indices[0].getStart(file)>=indices[1].getStart(file))return null;
      const names=new Set([(tp.name).text,...owner.parameters.map((p: any) =>(p.name).text),...indices.map((d: any) =>(d.name).text),...operands.map((d: any) =>(d.name).text),(val.name).text]);let shadow=false;
      function visit(t: any): any{if(nodeIs("isVariableDeclaration", t)||nodeIs("isParameter", t)||nodeIs("isFunctionDeclaration", t)||nodeIs("isClassDeclaration", t)||nodeIs("isTypeAliasDeclaration", t)||nodeIs("isTypeParameterDeclaration", t))if(t.name&&bindingNames(t.name).some((id: any) =>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n);if(shadow)return null;
      const stages=[];
      for(const [j,a]of arms.entries()){
        const t=a.expression,m=wm[j].condition,spell=["===","<",">"][j],kind=[K.EqualsEqualsEqualsToken,K.LessThanToken,K.GreaterThanToken][j];
        if(!nodeIs("isBinaryExpression", t)||!mapped(t,m)||!real(t.operatorToken,kind,spell)||!ref(t.left,m.left,val)||!number(t.left)||!lit(t.right,m.right,"0",0)||t.left.parent!==t||t.right.parent!==t)return null;
        if(j===0){if(m.kind!=="ts.grouped_binary"||m.operator!==spell||!stable(t,m))return null;}
        else {if(m.kind!=="binary"||m.op!==spell)return null;const stage=stageNativeBinaryGroup(t,m,t,spell);if(!stage)return null;stages.push({...stage,container:wm[j]});}
      }
      return {edges:[{n:arms[0],w:wm[0]},{n:arms[1],w:wm[1]}],stages};
    }
    function chainAt(n: any, w: any): any{
      if(!directElseChainMode||containsOpaque(w))return null;
      const participants=new Set(),edges=[];
      let a=n,m=w;
      for(;;){
        if(!a||!m||m.directElseIf||m.unbracedThen||!exactElseChildSite(a,m)||!stable(a.expression,m.condition))return null;
        participants.add(a);
        const child=a.elseStatement;
        if(!child||nodeIs("isBlock", child)){
          if(child&&!exactElseChildBlock(child,m.else)||!child&&m.else!==null)return null;
          break;
        }
        if(!nodeIs("isIfStatement", child)||m.else?.length!==1||a.end!==child.end)return null;
        edges.push({n:a,w:m});
        a=child;m=m.else[0];
      }
      ctx.actualExpressionComments ??=compilerComments(file);
      if(edges.length<2||ctx.actualExpressionComments!.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end)||!cleanReferences(n,participants))return null;
      return edges;
    }
    function walk(block: any, models: any): any{
      if(!exactElseChildBlock(block,models))return;
      for(const [i,n] of block.statements.entries()){
        const w=models[i];
        if(nodeIs("isIfStatement", n)&&w.op==="if"){
          if(directElseChildStructure(n,w)&&stable(n.expression,w.condition)&&stable(n.elseStatement.expression,w.else[0].condition)&&cleanReferences(n))accepted.push({n,w});
          else {
            const comparator=comparatorAt(n,w,block,models,i)??genericComparatorAt(n,w,block,models,i)??arrayLengthElseAt(n,w,block,models,i);
            if(comparator)accepted.push({n,w,comparator});
            else {const cleanComparatorChain=cleanComparatorChainAt(n,w,block,models,i);if(cleanComparatorChain)accepted.push({cleanComparatorChain});else {const chain=chainAt(n,w);if(chain)accepted.push({chain});}}
          }
          // Do not descend into direct chains or unbraced arms.
          if(nodeIs("isBlock", n.thenStatement)&&(!n.elseStatement||nodeIs("isBlock", n.elseStatement))){
            walk(n.thenStatement,w.then);
            if(n.elseStatement)walk(n.elseStatement,w.else);
          }
        }else if(nodeIs("isForStatement", n)&&w.op==="ts.for"||nodeIs("isForOfStatement", n)&&["for","ts.for_of"].includes(w.op)||nodeIs("isWhileStatement", n)&&w.op==="while"){
          if(nodeIs("isBlock", n.statement))walk(n.statement,w.body);
        }
      }
    }
    walk(owner.body,model.body);return accepted;
  }
  return {
    exactElseChildBlock, exactElseChildSite, directElseChildStructure, stageNativeBinaryGroup, ordinaryDirectElseChildren,
  };
}
