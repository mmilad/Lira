import { ts } from "./platform.mts";
import { compilerComments } from "./ts-source-trivia.mts";

// Returned list-grouping proofs. Shared conversion state arrives on ctx.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictListGroupingContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  origins: WeakMap<object, any>;
  diagnosedName(id: NodeLike): boolean;
  containsOpaque(value: unknown): boolean;
  strictIdentifier(n: NodeLike): boolean;
  structurallyDiagnosedHeader(d: NodeLike): boolean;
  competingGlobal(statements: any, name: string, script: boolean, typeOnly?: boolean): boolean;
  exactLibrarySymbol(sym: any, name: string, expected: any): boolean;
  exactElseChildBlock(n: NodeLike, w: any): boolean;
  exactElseChildSite(a: NodeLike, m: any): boolean;
  stageNativeBinaryGroup(root: NodeLike, model: any, binary: NodeLike, operator: string): any;
  returnedListGroupingMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictListGrouping(ctx: StrictListGroupingContext) {
  const {
    K, file, checker, diagnostics, origins, diagnosedName, containsOpaque, strictIdentifier,
    structurallyDiagnosedHeader, competingGlobal, exactLibrarySymbol,
    exactElseChildBlock, exactElseChildSite, stageNativeBinaryGroup, returnedListGroupingMode,
  } = ctx;
  const L="lib.es5.d.ts",I=K.InterfaceDeclaration,V=K.VariableDeclaration,arrayDs=[[L,I,57628,70549],[L,V,70873,70896],["lib.es2015.core.d.ts",I,853,3518],["lib.es2015.iterable.d.ts",I,2710,3130],["lib.es2015.symbol.wellknown.d.ts",I,3117,3361],["lib.es2016.array.include.d.ts",I,853,1208],["lib.es2019.array.d.ts",I,2152,3162],["lib.es2022.array.d.ts",I,853,1105]];
  function returnedListGroupingSite(model: any): any{
    if(!returnedListGroupingMode||model?.op!=="define"||model.kind!=="function")return null;
    const owner=origins.get(model),body=owner?.body,tp=owner?.typeParameters?.[0],formal=owner?.parameters?.[0],fm=model.params?.[0],rt=owner?.type,ret=body?.statements?.at(-1),rm=model.body?.at(-1),list=ret?.expression,lm=rm?.value;
    const real=(n: any, k: any, x: any) =>n?.kind===k&&n.getText(file)===x,mapped=(n: any, x: any) =>!!n&&!!x&&origins.get(x)===n;
    const selected=(n: any, d: any, flags: any) =>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(n)&&checker.resolveName(n.text,n,flags,false)===checker.getSymbolAtLocation(n);
    const typeOf=(n: any) =>checker.getTypeAtLocation(n),number=(n: any) =>!!n&&typeOf(n).flags===ts.TypeFlags.Number;
    if(!owner||!nodeIs("isFunctionDeclaration", owner)||owner.parent!==file||!owner.name||owner.name.parent!==owner||!selected(owner.name,owner,ts.SymbolFlags.Value)||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||!owner.getChildren(file).some((t: any) =>real(t,K.FunctionKeyword,"function"))||!body||body.parent!==owner||!exactElseChildBlock(body,model.body)||body.statements.length<1||body.statements.length>2||containsOpaque(model)||structurallyDiagnosedHeader(owner)||file.parseDiagnostics?.length||diagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end)||file.statements.some((x: any) =>x!==owner&&nodeIs("isFunctionDeclaration", x)&&x.name?.text===(owner.name).text)||!tp||owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!selected(tp.name,tp,ts.SymbolFlags.Type)||!formal||owner.parameters.length!==1||owner.parameters.hasTrailingComma||formal.parent!==owner||!selected(formal.name,formal,ts.SymbolFlags.Value)||checker.getSymbolAtLocation(formal.name).valueDeclaration!==formal||formal.dotDotDotToken||formal.questionToken||formal.initializer||formal.modifiers?.length||!mapped(formal,fm)||competingGlobal(file.statements,"Array",!nodeIs("isExternalModule", file)))return null;
    const ownerT=typeOf(tp.name),arr=typeOf(formal.name),ft=formal.type;
    const ownT=(n: any) =>!!n&&nodeIs("isTypeReferenceNode", n)&&!n.typeArguments&&selected(n.typeName,tp,ts.SymbolFlags.Type)&&typeOf(n)===ownerT;
    function ownArray(n: any): any{if(!n||!nodeIs("isArrayTypeNode", n)||!ownT(n.elementType)||n.elementType.parent!==n)return false;const a=n.getChildren(file);return a.length===3&&a[0]===n.elementType&&real(a[1],K.OpenBracketToken,"[")&&real(a[2],K.CloseBracketToken,"]")&&typeOf(n)===arr;}
    if(ownerT.flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==(tp.name).text||model.typeBounds||!ownArray(ft)||ft.parent!==formal||!checker.isArrayType(arr)||!exactLibrarySymbol(arr.target?.symbol,"Array",arrayDs)||checker.getTypeArguments(arr).length!==1||checker.getTypeArguments(arr)[0]!==ownerT||fm.name!==(formal.name).text||fm.type?.kind!=="list"||fm.type.element!==(tp.name).text||!rt||!nodeIs("isTupleTypeNode", rt)||rt.parent!==owner||rt.elements.length!==2||rt.elements.hasTrailingComma||!ownArray(rt.elements[0])||!ownT(rt.elements[1])||!checker.isTupleType(typeOf(rt))||checker.getTypeArguments(typeOf(rt))[0]!==arr||checker.getTypeArguments(typeOf(rt))[1]!==ownerT||!mapped(rt,model.returns)||model.returns.kind!=="ts.tuple"||model.returns.elements?.length!==2||model.returns.elements[0].type?.kind!=="list"||model.returns.elements[0].type.element!==(tp.name).text||model.returns.elements[1].type!==(tp.name).text)return null;
    const pc=formal.getChildren(file),tc=rt.getChildren(file),tl=tc[1]?.getChildren(file);if(pc.length!==3||pc[0]!==formal.name||!real(pc[1],K.ColonToken,":")||pc[2]!==ft||tc.length!==3||!real(tc[0],K.OpenBracketToken,"[")||tc[1].kind!==K.SyntaxList||tl.length!==3||tl[0]!==rt.elements[0]||!real(tl[1],K.CommaToken,",")||tl[2]!==rt.elements[1]||!real(tc[2],K.CloseBracketToken,"]"))return null;
    const refId=(n: any) =>selected(n,formal,ts.SymbolFlags.Value)&&checker.getSymbolAtLocation(n).valueDeclaration===formal&&typeOf(n)===arr;
    function member(n: any, m: any, name: any, start: any, end: any, kind: any): any{if(!n||!nodeIs("isPropertyAccessExpression", n)||n.questionDotToken||nodeIs("isOptionalChain", n)||!refId(n.expression)||!real(n.name,K.Identifier,name)||n.expression.parent!==n||n.name.parent!==n||!mapped(n,m)||m.kind!=="member"||m.parts?.length!==2||m.parts[0]!==(formal.name).text||m.parts[1]!==name)return false;const c=n.getChildren(file),ds=checker.getSymbolAtLocation(n.name)?.declarations;return c.length===3&&c[0]===n.expression&&real(c[1],K.DotToken,".")&&c[2]===n.name&&ds?.length===1&&ds[0].kind===kind&&ds[0].getSourceFile().fileName===L&&ds[0].getStart()===start&&ds[0].end===end;}
    const length=(n: any, m: any) =>member(n,m,"length",57779,57794,K.PropertySignature)&&number(n);
    const lit=(n: any, m: any, spell: any, val: any) =>real(n,K.NumericLiteral,spell)&&mapped(n,m)&&m.kind==="literal"&&m.type==="number"&&m.value===val&&typeOf(n).flags===ts.TypeFlags.NumberLiteral;
    ctx.actualExpressionComments ??=compilerComments(file);if(ctx.actualExpressionComments!.some((c: any) =>c.pos<owner.end&&owner.getStart(file)<c.end))return null;
    // The optional earlier guard is only the existing exact structured empty
    // array throw shape, not an admission of new control or error grammar.
    if(body.statements.length===2){const g=body.statements[0],gm=model.body[0],e=g?.expression,cm=gm?.condition,th=g?.thenStatement?.statements?.[0],tm=gm?.then?.[0],ne=th?.expression,es=ne?.expression,vd=es&&checker.getSymbolAtLocation(es)?.valueDeclaration;
      if(!nodeIs("isIfStatement", g)||g.parent!==body||g.elseStatement||gm.op!=="if"||gm.else!==null||!exactElseChildSite(g,gm)||!e||!nodeIs("isBinaryExpression", e)||!real(e.operatorToken,K.EqualsEqualsEqualsToken,"===")||cm.kind!=="ts.grouped_binary"||cm.operator!=="==="||!length(e.left,cm.left)||!lit(e.right,cm.right,"0",0)||g.thenStatement.statements.length!==1||!th||!nodeIs("isThrowStatement", th)||!mapped(th,tm)||tm.op!=="throw"||!ne||!nodeIs("isNewExpression", ne)||!real(es,K.Identifier,"Error")||ne.typeArguments||ne.arguments?.length!==1||ne.arguments.hasTrailingComma||!nodeIs("isStringLiteral", ne.arguments[0])||!mapped(ne.arguments[0],tm.value)||tm.value.kind!=="literal"||tm.value.type!=="string"||tm.value.value!==ne.arguments[0].text||!vd||vd.getSourceFile().fileName!==L||vd.getStart()!==44357||vd.end!==44380||!exactLibrarySymbol(checker.getSymbolAtLocation(es),"Error",[[L,I,44136,44214],[L,V,44357,44380],["lib.es2022.error.d.ts",I,942,982]])||competingGlobal(file.statements,"Error",!nodeIs("isExternalModule", file)))return null;
      // An intrinsic Error value alone is not proof of the selected new
      // signature: recovery/augmentation of ErrorConstructor can alter it.
      const error=checker.getSymbolAtLocation(es),ct=vd.type,ctor=ct&&nodeIs("isTypeReferenceNode", ct)&&checker.getSymbolAtLocation(ct.typeName),sig=checker.getResolvedSignature(ne),sd=sig?.declaration,returned=sig&&checker.getReturnTypeOfSignature(sig);
      if(!exactLibrarySymbol(ctor,"ErrorConstructor",[[L,I,44216,44343],["lib.es2022.error.d.ts",I,984,1128]])||competingGlobal(file.statements,"ErrorConstructor",!nodeIs("isExternalModule", file),true)||checker.resolveName("ErrorConstructor",ct,ts.SymbolFlags.Type,false)!==ctor||checker.resolveName("Error",es,ts.SymbolFlags.Value,false)!==error||typeOf(es).symbol!==ctor||!sd||sd.kind!==K.ConstructSignature||sd.getSourceFile().fileName!=="lib.es2022.error.d.ts"||sd.getStart()!==1017||sd.end!==1071||!ctor.declarations.includes(sd.parent)||!sd.type||!nodeIs("isTypeReferenceNode", sd.type)||checker.getSymbolAtLocation(sd.type.typeName)!==error||returned?.flags!==ts.TypeFlags.Object||returned.symbol!==error||typeOf(ne)!==returned)return null;
    }
    if(!ret||!nodeIs("isReturnStatement", ret)||ret.parent!==body||!mapped(ret,rm)||rm.op!=="return"||!list||!nodeIs("isArrayLiteralExpression", list)||list.parent!==ret||list.elements.length!==2||list.elements.hasTrailingComma||!mapped(list,lm)||lm.kind!=="list"||lm.elements?.length!==2)return null;
    const [call,ix]=list.elements,[cm,im]=lm.elements,sc=ret.getChildren(file),lc=list.getChildren(file),ll=lc[1]?.getChildren(file);
    if(sc.length!==3||!real(sc[0],K.ReturnKeyword,"return")||sc[1]!==list||!real(sc[2],K.SemicolonToken,";")||lc.length!==3||!real(lc[0],K.OpenBracketToken,"[")||lc[1].kind!==K.SyntaxList||ll.length!==3||ll[0]!==call||!real(ll[1],K.CommaToken,",")||ll[2]!==ix||!real(lc[2],K.CloseBracketToken,"]")||!nodeIs("isCallExpression", call)||call.parent!==list||call.questionDotToken||nodeIs("isOptionalChain", call)||call.typeArguments||call.arguments.length!==2||call.arguments.hasTrailingComma||!mapped(call,cm)||cm.kind!=="call"||cm.args?.length!==2||!member(call.expression,cm.callee,"slice",60242,60283,K.MethodSignature)||call.expression.parent!==call||!lit(call.arguments[0],cm.args[0],"0",0)||!nodeIs("isElementAccessExpression", ix)||ix.parent!==list||ix.questionDotToken||nodeIs("isOptionalChain", ix)||!refId(ix.expression)||!mapped(ix,im)||im.kind!=="index"||!mapped(ix.expression,im.target)||im.target.kind!=="ref"||im.target.name!==(formal.name).text||typeOf(ix)!==ownerT)return null;
    const cc=call.getChildren(file),cl=cc[2]?.getChildren(file),ic=ix.getChildren(file),sig=checker.getResolvedSignature(call),slice=checker.getSymbolAtLocation(call.expression.name);
    if(cc.length!==4||cc[0]!==call.expression||!real(cc[1],K.OpenParenToken,"(")||cc[2].kind!==K.SyntaxList||cl.length!==3||cl[0]!==call.arguments[0]||!real(cl[1],K.CommaToken,",")||cl[2]!==call.arguments[1]||!real(cc[3],K.CloseParenToken,")")||call.arguments.some((n: any) =>n.parent!==call)||ic.length!==4||ic[0]!==ix.expression||!real(ic[1],K.OpenBracketToken,"[")||ic[2]!==ix.argumentExpression||!real(ic[3],K.CloseBracketToken,"]")||ix.expression.parent!==ix||ix.argumentExpression.parent!==ix||sig?.declaration!==slice.declarations[0]||sig.parameters.length!==2||checker.getReturnTypeOfSignature(sig)!==arr||typeOf(call)!==arr)return null;
    function stage(root: any, m: any): any{const binary=nodeIs("isParenthesizedExpression", root)?root.expression:root;if(!nodeIs("isBinaryExpression", binary)||!real(binary.operatorToken,K.MinusToken,"-")||!number(binary)||m.kind!=="binary"||m.op!=="-"||!length(binary.left,m.left)||!lit(binary.right,m.right,"1",1))return null;return stageNativeBinaryGroup(root,m,binary,"-");}
    const a=stage(call.arguments[1],cm.args[1]),b=stage(ix.argumentExpression,im.index);if(!a||!b)return null;
    return [{container:cm.args,key:1,...a},{container:im,key:"index",...b}];
  }
  return { returnedListGroupingSite };
}
