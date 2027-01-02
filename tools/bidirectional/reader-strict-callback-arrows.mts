import { ts } from "./platform.mts";
import { compilerComments } from "./ts-source-trivia.mts";

// Comparator and each call-site arrow proofs. Shared conversion state arrives on ctx.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictCallbackArrowContext {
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
  structurallyDiagnosedHeader(d: NodeLike): boolean;
  inDeclarationHeader(d: any, owner: NodeLike): boolean;
  overloadGroup(owner: NodeLike): any;
  strictOverloadConditions: WeakMap<object, any>;
  comparatorArrowMode: boolean;
  eachArrowMode: boolean;
  overloadConditionMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictCallbackArrows(ctx: StrictCallbackArrowContext) {
  const {
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, duplicateDiagnostics,
    containsOpaque, strictIdentifier, structurallyDiagnosedHeader, inDeclarationHeader,
    overloadGroup, strictOverloadConditions,
    comparatorArrowMode, eachArrowMode, overloadConditionMode,
  } = ctx;
  function strictComparatorArrowSite(ir: any, ownerModel: any): any{
    if(!comparatorArrowMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||ownerModel.body?.length!==1)return null;
    const owner=origins.get(ownerModel),value=ownerModel.body[0],ret=origins.get(value),root=ret?.expression;
    const real=(n: any, k: any, spelling: any) =>n?.kind===k&&n.getText(file)===spelling;
    function selected(id: any, d: any): any{const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function ref(m: any, n: any, d: any): any{return !!n&&strictIdentifier(n)&&selected(n,d)&&m?.kind==="ref"&&m.name===n.text&&origins.get(m)===n;}
    function plainParameter(p: any, owner: any, type: any): any{return !!p&&p.parent===owner&&strictIdentifier(p.name)&&selected(p.name,p)&&(p.name).text!=="this"&&!!p.type===type&&!p.modifiers?.length&&!p.initializer&&!p.dotDotDotToken&&!p.questionToken;}
    function typeParameter(t: any, owner: any): any{return !!t&&t.parent===owner&&strictIdentifier(t.name)&&selected(t.name,t)&&!t.constraint&&!t.default&&!t.modifiers?.length;}
    function typeRef(t: any, param: any): any{return !!t&&nodeIs("isTypeReferenceNode", t)&&!t.typeArguments&&strictIdentifier(t.typeName)&&selected(t.typeName,param)&&checker.getTypeAtLocation(t)===checker.getTypeAtLocation(param.name);}
    function block(n: any, models: any): any{
      if(!n||!nodeIs("isBlock", n)||!Array.isArray(models)||n.statements.length!==models.length||!models.every((m: any, i: any) =>origins.get(m)===n.statements[i]&&n.statements[i].parent===n))return false;
      const t=n.getChildren(file),l=t[1]?.getChildren(file);return t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[0].end===n.statements.pos&&t[1].kind===K.SyntaxList&&t[1].pos===n.statements.pos&&t[1].end===n.statements.end&&l.length===models.length&&l.every((x: any, i: any) =>x===n.statements[i])&&real(t[2],K.CloseBraceToken,"}")&&t[2].end===n.end;
    }
    function header(fn: any, m: any): any{
      if(!fn||!nodeIs("isFunctionDeclaration", fn)||fn.parent!==file||!fn.name||!strictIdentifier(fn.name)||!selected(fn.name,fn)||fn.asteriskToken||fn.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||fn.typeParameters?.length!==1||fn.typeParameters.hasTrailingComma||fn.parameters.length!==2||fn.parameters.hasTrailingComma||!fn.body||fn.body.parent!==fn||m?.op!=="define"||m.kind!=="function"||origins.get(m)!==fn||!block(fn.body,m.body)||containsOpaque(m)||structurallyDiagnosedHeader(fn)||duplicateDiagnostics.some((d: any) =>d.start<fn.end&&fn.getStart(file)<d.end)||file.parseDiagnostics?.some((d: any) =>d.start<fn.end&&fn.getStart(file)<d.start+d.length))return null;
      const [tp]=fn.typeParameters,[a,p]=fn.parameters,at=a.type,pt=p.type,rt=fn.type,am=m.params?.[0],pm=m.params?.[1],t=(tp.name).text;
      if(!typeParameter(tp,fn)||!plainParameter(a,fn,true)||!plainParameter(p,fn,true)||(a.name).text===(p.name).text||!at||!nodeIs("isTypeOperatorNode", at)||at.operator!==K.ReadonlyKeyword||!nodeIs("isArrayTypeNode", at.type)||!typeRef(at.type.elementType,tp)||!pt||!nodeIs("isTypeReferenceNode", pt)||!strictIdentifier(pt.typeName)||pt.typeArguments?.length!==1||pt.typeArguments.hasTrailingComma||!typeRef(pt.typeArguments[0],tp)||!rt||!nodeIs("isUnionTypeNode", rt)||rt.types.length!==2||!typeRef(rt.types[0],tp)||rt.types[1].kind!==K.UndefinedKeyword||m.typeParams?.length!==1||m.typeParams[0]!==t||m.typeBounds||m.params?.length!==2||origins.get(am)!==a||am.name!==(a.name).text||am.type?.kind!=="ts.readonly"||am.type.element!==t||origins.get(am.type)!==at||origins.get(pm)!==p||pm.name!==(p.name).text||pm.type?.kind!=="ts.generic"||pm.type.name!==(pt.typeName).text||pm.type.args?.length!==1||pm.type.args[0]!==t||origins.get(pm.type)!==pt||m.returns?.kind!=="ts.union"||m.returns.types.length!==2||m.returns.types[0]!==t||m.returns.types[1]?.kind!=="ts.undefined"||origins.get(m.returns)!==rt)return null;
      const sig=checker.getSignatureFromDeclaration(fn),type=checker.getTypeAtLocation(tp.name),as=checker.getTypeAtLocation(a.name),ps=checker.getTypeAtLocation(p.name);
      if(sig?.declaration!==fn||type.flags!==ts.TypeFlags.TypeParameter||checker.getTypeArguments(as).length!==1||checker.getTypeArguments(as)[0]!==type||ps.aliasTypeArguments?.length!==1||ps.aliasTypeArguments[0]!==type)return null;
      return {tp,a,p,pt,am,pm,type,signature:sig};
    }
    const ow=header(owner,ownerModel);
    if(!ow||!ret||!nodeIs("isReturnStatement", ret)||ret.parent!==owner.body||owner.body.statements.length!==1||value.op!=="return"||!root||root.parent!==ret)return null;
    const rt=ret.getChildren(file),bt=owner.body.getChildren(file);
    if(rt.length!==3||!real(rt[0],K.ReturnKeyword,"return")||rt[1]!==root||!real(rt[2],K.SemicolonToken,";")||rt[2].end!==ret.end||!/^[ \t]*$/u.test(source.slice(rt[0].end,root.getStart(file)))||!/^\s*$/u.test(source.slice(ret.end,bt[2].getStart(file))))return null;
    function call(n: any, m: any, count: any): any{
      if(!n||!nodeIs("isCallExpression", n)||n.questionDotToken||nodeIs("isOptionalChain", n)||n.typeArguments||n.arguments.length!==count||n.arguments.hasTrailingComma||n.arguments.some((a: any) =>a.parent!==n)||n.expression.parent!==n||m?.kind!=="call"||origins.get(m)!==n||!Array.isArray(m.args)||m.args.length!==count)return false;
      const t=n.getChildren(file),a=t[2]?.getChildren(file);return t.length===4&&t[0]===n.expression&&real(t[1],K.OpenParenToken,"(")&&t[1].end===n.arguments.pos&&t[2].kind===K.SyntaxList&&t[2].pos===n.arguments.pos&&t[2].end===n.arguments.end&&a.length===count*2-1&&a.every((x: any, i: any) =>i%2?real(x,K.CommaToken,","):x===n.arguments[i/2])&&real(t[3],K.CloseParenToken,")")&&t[3].end===n.end;
    }
    function oneGroup(n: any): any{
      if(!nodeIs("isParenthesizedExpression", n))return {node:n,grouped:false};
      const t=n.getChildren(file);if(t.length!==3||!real(t[0],K.OpenParenToken,"(")||t[1]!==n.expression||n.expression.parent!==n||!real(t[2],K.CloseParenToken,")")||t[2].end!==n.end||nodeIs("isParenthesizedExpression", n.expression))return null;
      return {node:n.expression,grouped:true};
    }
    const outer=value.value;
    if(!call(root,outer,2)||!strictIdentifier(root.expression)||!ref(outer.args[0],root.arguments[0],ow.a))return null;
    const helper=checker.getSymbolAtLocation(root.expression)?.valueDeclaration,hm=ir.body.find((x: any) =>origins.get(x)===helper),h=header(helper,hm),outerSig=checker.getResolvedSignature(root);
    if(!h||helper.end>owner.getStart(file)||helper===owner||!ref(outer.callee,root.expression,helper)||outerSig?.declaration!==helper||outerSig.parameters.length!==2||outerSig.parameters.some((p: any, i: any) =>p.valueDeclaration!==helper.parameters[i]))return null;
    const ats=checker.getTypeOfSymbolAtLocation(outerSig.parameters[0],root),ots=checker.getReturnTypeOfSignature(outerSig);
    if(checker.getTypeArguments(ats).length!==1||checker.getTypeArguments(ats)[0]!==ow.type||!(ots.flags&ts.TypeFlags.Union)||ots.types?.length!==2||!ots.types.includes(ow.type)||!ots.types.some((t: any) =>t.flags===ts.TypeFlags.Undefined))return null;
    const argument=root.arguments[1],ag=oneGroup(argument),arrow=ag?.node,lambda=outer.args[1];
    if(!arrow||!nodeIs("isArrowFunction", arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.type||arrow.parameters.length!==2||arrow.parameters.hasTrailingComma||nodeIs("isBlock", arrow.body)||arrow.body.parent!==arrow||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||lambda.typeParams||lambda.typeBounds||lambda.body||origins.get(lambda)!==arrow||lambda.params?.length!==2)return null;
    const [ap,bp]=arrow.parameters,at=arrow.getChildren(file),al=at[1]?.getChildren(file);
    if(!plainParameter(ap,arrow,false)||!plainParameter(bp,arrow,false)||(ap.name).text===(bp.name).text||!lambda.params.every((p: any, i: any) =>origins.get(p)===arrow.parameters[i]&&p.name===arrow.parameters[i].name.text&&p.type===null)||at.length!==5||!real(at[0],K.OpenParenToken,"(")||at[1].kind!==K.SyntaxList||al.length!==3||al[0]!==ap||!real(al[1],K.CommaToken,",")||al[2]!==bp||!real(at[2],K.CloseParenToken,")")||at[3]!==arrow.equalsGreaterThanToken||!real(at[3],K.EqualsGreaterThanToken,"=>")||at[4]!==arrow.body)return null;
    const minus=arrow.body,unary=lambda.expression;
    if(!nodeIs("isPrefixUnaryExpression", minus)||minus.operator!==K.MinusToken||minus.operand.parent!==minus||unary?.kind!=="unary"||unary.op!=="-"||origins.get(unary)!==minus)return null;
    const mt=minus.getChildren(file);if(mt.length!==2||!real(mt[0],K.MinusToken,"-")||mt[1]!==minus.operand)return null;
    const og=oneGroup(minus.operand),inner=og?.node,im=unary.expr;
    if(!inner||!call(inner,im,2)||!ref(im.callee,inner.expression,ow.p)||!ref(im.args[0],inner.arguments[0],ap)||!ref(im.args[1],inner.arguments[1],bp)||checker.getTypeAtLocation(minus).flags!==ts.TypeFlags.Number||ag.grouped&&og.grouped)return null;
    const typeId=ow.pt.typeName,sym=checker.getSymbolAtLocation(typeId),binding=sym?.declarations?.[0],ctx=checker.getContextualType(arrow),innerSig=checker.getResolvedSignature(inner),cmpType=checker.getTypeAtLocation(ow.p.name);
    if(!binding||!binding.name||(binding.name).text!=="Comparator"||!selected(typeId,binding)||!selected(h.pt.typeName,binding)||!ctx||ctx!==checker.getTypeOfSymbolAtLocation(outerSig.parameters[1],root)||!innerSig)return null;
    const cs=checker.getSignaturesOfType(ctx,ts.SignatureKind.Call),bs=checker.getSignaturesOfType(cmpType,ts.SignatureKind.Call);
    ctx.actualExpressionComments ??=compilerComments(file);
    if(ctx.actualExpressionComments!.some((c: any) =>c.pos<owner.body.end&&owner.body.getStart(file)<c.end))return null;
    const siteDx=diagnostics.filter((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end);
    if(nodeIs("isImportSpecifier", binding)){
      const clause=binding.parent?.parent,decl=clause?.parent,from=decl?.moduleSpecifier,prior=ir.body.find((m: any) =>origins.get(m)===decl);
      if(binding.propertyName||binding.isTypeOnly||!nodeIs("isImportClause", clause)||clause.isTypeOnly||clause.name||!nodeIs("isImportDeclaration", decl)||decl.parent!==file||decl.end>helper.getStart(file)||decl.attributes||decl.assertClause||!from||!nodeIs("isStringLiteral", from)||prior?.op!=="import"||prior.style!=="named"||!prior.items?.some((m: any) =>origins.get(m)===binding&&m.name===(binding.name).text&&m.alias===null))return null;
      const dx=diagnostics.filter((d: any) =>d.start<decl.end&&decl.getStart(file)<d.end);
      if(dx.length!==1||dx[0].code!==2792||dx[0].start!==from.getStart(file)||dx[0].end!==from.end||siteDx.length!==2||![ap,bp].every((p: any) =>siteDx.some((d: any) =>d.code===7006&&d.start===p.name.getStart(file)&&d.end===p.name.end&&d.text===(p.name).text))||ctx.flags!==ts.TypeFlags.Any||ctx.intrinsicName!=="error"||cmpType.flags!==ts.TypeFlags.Any||cmpType.intrinsicName!=="error"||cs.length||bs.length||innerSig.declaration||innerSig.parameters.length!==0||checker.getReturnTypeOfSignature(innerSig).intrinsicName!=="error"||![ap,bp].every((p: any) =>{const t=checker.getTypeAtLocation(p.name);return t.flags===ts.TypeFlags.Any&&t.intrinsicName==="any";}))return null;
      // Do not infer the callback's contextual T from an unresolved alias.
      // Its compiler evidence is the genuine implicit-any diagnostics.
    }else if(nodeIs("isTypeAliasDeclaration", binding)){
      const prior=ir.body.find((m: any) =>origins.get(m)===binding),tp=binding.typeParameters?.[0],ft=binding.type,mt=prior?.type;
      if(binding.parent!==file||binding.end>helper.getStart(file)||binding.typeParameters?.length!==1||binding.typeParameters.hasTrailingComma||!typeParameter(tp,binding)||!nodeIs("isFunctionTypeNode", ft)||ft.typeParameters||ft.parameters.length!==2||ft.parameters.hasTrailingComma||!ft.parameters.every((p: any) =>plainParameter(p,ft,true)&&typeRef(p.type,tp))||ft.parameters[0].name.text===ft.parameters[1].name.text||ft.type?.kind!==K.NumberKeyword||prior?.op!=="ts.type_alias"||prior.name!==(binding.name).text||prior.typeParameters?.length!==1||prior.typeParameters[0].name!==(tp.name).text||mt?.kind!=="ts.function"||origins.get(mt)!==ft||mt.params.length!==2||!mt.params.every((p: any, i: any) =>origins.get(p)===ft.parameters[i]&&p.name===ft.parameters[i].name.text&&p.type===(tp.name).text)||mt.returns!=="number"||containsOpaque(prior)||siteDx.length||diagnostics.some((d: any) =>d.start<binding.end&&binding.getStart(file)<d.end)||ctx!==cmpType||ctx.aliasSymbol!==sym||ctx.aliasTypeArguments?.length!==1||ctx.aliasTypeArguments[0]!==ow.type||cs.length!==1||bs.length!==1||cs[0].declaration!==ft||bs[0].declaration!==ft||innerSig.declaration!==ft||![cs[0],innerSig].every((sig: any) =>sig.parameters.length===2&&sig.parameters.every((p: any) =>checker.getTypeOfSymbolAtLocation(p,arrow)===ow.type)&&checker.getReturnTypeOfSignature(sig).flags===ts.TypeFlags.Number)||![ap,bp].every((p: any) =>checker.getTypeAtLocation(p.name)===ow.type))return null;
    }else return null;
    return {lambda,arrow,unary,operator:mt[0],bareArgument:!ag.grouped,bareOperand:!og.grouped};
  }
  function strictEachArrowSite(ir: any, ownerModel: any): any{
    if(!eachArrowMode||!overloadConditionMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||ownerModel.body?.length!==1)return null;
    const owner=origins.get(ownerModel),value=ownerModel.body[0],n=origins.get(value);
    if(!owner||!nodeIs("isFunctionDeclaration", owner)||owner.parent!==file||!n||!nodeIs("isIfStatement", n)||n.parent!==owner.body||owner.body.statements.length!==1||owner.body.statements[0]!==n||value.op!=="if"||!nodeIs("isBlock", n.thenStatement)||!n.elseStatement||!nodeIs("isBlock", n.elseStatement)||value.then?.length!==1||value.else?.length!==1||containsOpaque(value))return null;
    const site=strictOverloadConditions.get(value.condition),root=n.expression,declarations=overloadGroup(owner);
    if(!site||site.root!==root||site.statement!==n||!nodeIs("isBinaryExpression", root)||root.operatorToken.getText(file)!=="==="||value.condition.kind!=="ts.grouped_binary"||value.condition.text!==root.getText(file)||declarations?.length!==2||declarations!==site.declarations)return null;
    const required=(p: any) =>strictIdentifier(p.name)&&(p.name).text!=="this"&&p.type&&!p.modifiers?.length&&!p.questionToken&&!p.dotDotDotToken&&!p.initializer;
    if(declarations.some((d: any) =>d.parameters.length!==2||d.parameters.hasTrailingComma||!d.parameters.every(required))||owner.parameters.some((p: any) =>p.type.kind!==K.AnyKeyword))return null;
    const [obj,iter]=owner.parameters;
    function selected(id: any, d: any): any{const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function ref(m: any, a: any, d: any): any{return strictIdentifier(a)&&selected(a,d)&&m?.kind==="ref"&&m.name===a.text&&origins.get(m)===a;}
    const real=(t: any, k: any, text: any) =>t?.kind===k&&t.getText(file)===text;
    function directCall(e: any, count: any): any{
      if(!nodeIs("isCallExpression", e)||e.questionDotToken||nodeIs("isOptionalChain", e)||e.typeArguments||e.arguments.length!==count||e.arguments.hasTrailingComma||e.expression.parent!==e||!e.arguments.every((a: any) =>a.parent===e))return false;
      const t=e.getChildren(file),l=t[2]?.getChildren(file);
      return t.length===4&&t[0]===e.expression&&real(t[1],K.OpenParenToken,"(")&&t[2].kind===K.SyntaxList&&l.length===count*2-1&&l.every((x: any, i: any) =>i%2?real(x,K.CommaToken,","):x===e.arguments[i/2])&&real(t[3],K.CloseParenToken,")");
    }
    function member(e: any, name: any): any{if(!nodeIs("isPropertyAccessExpression", e)||e.questionDotToken||nodeIs("isOptionalChain", e)||e.expression.parent!==e||e.name.parent!==e||!strictIdentifier(e.name)||(e.name).text!==name)return false;const t=e.getChildren(file);return t.length===3&&t[0]===e.expression&&real(t[1],K.DotToken,".")&&t[2]===e.name;}
    function plainBlock(block: any, statement: any): any{
      const t=block.getChildren(file),l=t[1]?.getChildren(file);
      return block.statements.length===1&&block.statements[0]===statement&&statement.parent===block&&t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[1].kind===K.SyntaxList&&l.length===1&&l[0]===statement&&real(t[2],K.CloseBraceToken,"}");
    }
    const gs=root.left,gm=value.condition.left,rs=root.right,rm=value.condition.right;
    if(!directCall(gs,1)||!strictIdentifier(gs.expression)||!member(rs,"Object")||!strictIdentifier(rs.expression)||gm?.kind!=="call"||origins.get(gm)!==gs||gm.callee?.kind!=="ref"||origins.get(gm.callee)!==gs.expression||gm.args.length!==1||!ref(gm.args[0],gs.arguments[0],obj)||rm?.kind!=="member"||origins.get(rm)!==rs||rm.parts.join(".")!==rs.expression.text+".Object")return null;
    const hs=checker.getSymbolAtLocation(gs.expression),helper=hs?.valueDeclaration,hm=ir.body.find((m: any) =>origins.get(m)===helper);
    if(!helper||!nodeIs("isFunctionDeclaration", helper)||helper.parent!==file||helper.getStart(file)<owner.end||!helper.body||helper.asteriskToken||helper.typeParameters||helper.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||helper.parameters.length!==1||helper.parameters.hasTrailingComma||!helper.parameters.every(required)||!selected(helper.parameters[0].name,helper.parameters[0])||!selected(gs.expression,helper)||checker.getResolvedSignature(gs)?.declaration!==helper||structurallyDiagnosedHeader(helper)||duplicateDiagnostics.some((d: any) =>inDeclarationHeader(d,helper))||hm?.op!=="define"||hm.kind!=="function"||hm.name!==gs.expression.text||!Array.isArray(hm.body)||containsOpaque({params:hm.params,returns:hm.returns})||!hm.params.every((p: any, i: any) =>origins.get(p)===helper.parameters[i]))return null;
    const bs=checker.getSymbolAtLocation(rs.expression),binding=bs?.declarations?.[0],clause=binding?.parent?.parent,im=clause?.parent,importModel=ir.body.find((m: any) =>origins.get(m)===im),from=im?.moduleSpecifier;
    if(!binding||!nodeIs("isImportSpecifier", binding)||!selected(rs.expression,binding)||binding.isTypeOnly||!nodeIs("isImportClause", clause)||clause.isTypeOnly||!nodeIs("isImportDeclaration", im)||im.parent!==file||im.end>owner.getStart(file)||!from||!nodeIs("isStringLiteral", from)||importModel?.op!=="import"||importModel.style!=="named"||!importModel.items?.some((x: any) =>origins.get(x)===binding&&x.name===(binding.propertyName??binding.name).text&&x.alias===(binding.propertyName?(binding.name).text:null))||diagnostics.some((d: any) =>d.start<im.end&&im.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===from.getStart(file)&&d.end===from.end))||!helper.type||!nodeIs("isTypeReferenceNode", helper.type)||!strictIdentifier(helper.type.typeName)||helper.type.typeArguments||!selected(helper.type.typeName,binding)||hm.returns!==helper.type.typeName.text)return null;
    const arms=[n.thenStatement,n.elseStatement],models=[value.then[0],value.else[0]],sites=[];
    ctx.actualExpressionComments ??=compilerComments(file);
    if(ctx.actualExpressionComments!.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end)||diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end))return null;
    const library=(symbol: any, name: any, expected: any) =>{
      const ds=symbol?.declarations;
      return symbol?.name===name&&ds?.length===expected.length&&ds.every((d: any) =>d.getSourceFile().isDeclarationFile&&d.name?.text===name)&&expected.every(([f,k,start,end]: any) =>ds.some((d: any) =>d.getSourceFile().fileName===f&&d.kind===k&&d.getStart()===start&&d.end===end));
    };
    function diagnosedLibraryBinder(statements: any): any{
      function bad(id: any): any{return id&&strictIdentifier(id)&&["Reflect","Array","ArrayConstructor"].includes(id.text)&&diagnosedName(id);}
      return statements.some((s: any) =>{if(nodeIs("isVariableStatement", s))return s.declarationList.declarations.some((d: any) =>bindingNames(d.name).some(bad));if(nodeIs("isImportDeclaration", s)){const c=s.importClause,b=c?.namedBindings;return bad(c?.name)||!!b&&(nodeIs("isNamespaceImport", b)?bad(b.name):b.elements.some((e: any) =>bad(e.name)));}if(nodeIs("isModuleDeclaration", s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&nodeIs("isModuleBlock", s.body))return diagnosedLibraryBinder(s.body.statements);return bad(s.name);});
    }
    if(diagnosedLibraryBinder(file.statements))return null;
    for(const [i,arm]of arms.entries()){
      const stmt=arm.statements[0],sm=models[i],e=stmt?.expression;
      if(!stmt||!nodeIs("isExpressionStatement", stmt)||!plainBlock(arm,stmt)||!directCall(e,1)||!member(e.expression,"forEach")||origins.get(sm)!==stmt)return null;
      const st=stmt.getChildren(file);
      if(st[0]!==e||st.length!==1&&st.length!==2||st.length===2&&!real(st[1],K.SemicolonToken,";"))return null;
      const argument=e.arguments[0],outerGrouped=nodeIs("isParenthesizedExpression", argument),arrow=outerGrouped?argument.expression:argument;
      if(outerGrouped){const t=argument.getChildren(file);if(t.length!==3||!real(t[0],K.OpenParenToken,"(")||t[1]!==arrow||!real(t[2],K.CloseParenToken,")")||arrow.parent!==argument)return null;}
      if(!nodeIs("isArrowFunction", arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.type||arrow.parameters.hasTrailingComma||arrow.parameters.length!==(i?2:1)||arrow.body.parent!==arrow)return null;
      const lambda=i?sm.args?.[0]:sm.value?.args?.[0],recv=e.expression.expression;
      if(lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||lambda.typeParams||origins.get(lambda)!==arrow||lambda.params?.length!==arrow.parameters.length)return null;
      let body,bodyModel,bareFormal=false;
      if(!i){
        const rm=sm.value?.receiver;
        if(sm.op!=="ts.expression"||sm.value?.kind!=="invoke"||origins.get(sm.value)!==e||sm.value.name!=="forEach"||sm.value.args.length!==1||!directCall(recv,1)||!member(recv.expression,"ownKeys")||!strictIdentifier(recv.expression.expression)||recv.expression.expression.text!=="Reflect"||rm?.kind!=="call"||origins.get(rm)!==recv||rm.callee?.kind!=="member"||rm.callee.parts.join(".")!=="Reflect.ownKeys"||origins.get(rm.callee)!==recv.expression||rm.args.length!==1||!ref(rm.args[0],recv.arguments[0],obj))return null;
        const reflect=checker.getSymbolAtLocation(recv.expression.expression),own=checker.getSymbolAtLocation(recv.expression.name),os=checker.getResolvedSignature(recv),fe=checker.getSymbolAtLocation(e.expression.name),fs=checker.getResolvedSignature(e),at=checker.getTypeAtLocation(recv),ct=checker.getContextualType(arrow),cs=ct&&checker.getSignaturesOfType(ct,ts.SignatureKind.Call);
        if(!library(reflect,"Reflect",[["lib.es2015.reflect.d.ts",K.ModuleDeclaration,853,6492]])||reflect.valueDeclaration!==reflect.declarations[0]||!library(own,"ownKeys",[["lib.es2015.reflect.d.ts",K.FunctionDeclaration,5136,5190]])||own.valueDeclaration!==own.declarations[0]||os?.declaration!==own.declarations[0]||checker.typeToString(checker.getReturnTypeOfSignature(os))!=="(string | symbol)[]"||!library(at.symbol,"Array",[["lib.es5.d.ts",K.InterfaceDeclaration,57628,70549],["lib.es5.d.ts",K.VariableDeclaration,70873,70896],["lib.es2015.core.d.ts",K.InterfaceDeclaration,853,3518],["lib.es2015.iterable.d.ts",K.InterfaceDeclaration,2710,3130],["lib.es2015.symbol.wellknown.d.ts",K.InterfaceDeclaration,3117,3361],["lib.es2016.array.include.d.ts",K.InterfaceDeclaration,853,1208],["lib.es2019.array.d.ts",K.InterfaceDeclaration,2152,3162],["lib.es2022.array.d.ts",K.InterfaceDeclaration,853,1105]])||!library(fe,"forEach",[["lib.es5.d.ts",K.MethodSignature,65620,65708]])||fs?.declaration!==fe.declarations[0]||cs?.length!==1||cs[0].declaration?.getSourceFile().fileName!=="lib.es5.d.ts"||cs[0].declaration.getStart()!==65640||cs[0].declaration.end!==65685||checker.typeToString(ct)!=="(value: string | symbol, index: number, array: (string | symbol)[]) => void"||!nodeIs("isBlock", arrow.body)||lambda.body?.length!==1)return null;
        // The instance Array symbol also exposes its real standard value
        // and constructor-interface symbol. A merged constructor interface
        // can add nondiagnostic members without changing the array result
        // or the selected forEach signature. Prove the whole actual set.
        const av=at.symbol.valueDeclaration,ctor=av?.type&&nodeIs("isTypeReferenceNode", av.type)&&checker.getSymbolAtLocation(av.type.typeName);
        if(!av||!nodeIs("isVariableDeclaration", av)||av.getSourceFile().fileName!=="lib.es5.d.ts"||av.getStart()!==70873||av.end!==70896||!library(ctor,"ArrayConstructor",[["lib.es5.d.ts",K.InterfaceDeclaration,70551,70859],["lib.es2015.core.d.ts",K.InterfaceDeclaration,3520,4271],["lib.es2015.iterable.d.ts",K.InterfaceDeclaration,3132,3728],["lib.es2015.symbol.wellknown.d.ts",K.InterfaceDeclaration,10684,10763]])||![owner.body,helper.body].every((b: any) =>checker.resolveName("Array",b,ts.SymbolFlags.Value,false)===at.symbol&&checker.resolveName("Array",b,ts.SymbolFlags.Type,false)===at.symbol&&checker.resolveName("Reflect",b,ts.SymbolFlags.Value,false)===reflect&&checker.resolveName("ArrayConstructor",b,ts.SymbolFlags.Type,false)===ctor))return null;
        const ctors=checker.getSignaturesOfType(checker.getTypeOfSymbolAtLocation(at.symbol,owner),ts.SignatureKind.Construct);
        if(ctors.length!==3||![[70584,70618],[70623,70657],[70662,70690]].every(([start,end]: any) =>ctors.some((x: any) =>x.declaration?.getSourceFile().fileName==="lib.es5.d.ts"&&x.declaration.kind===K.ConstructSignature&&x.declaration.getStart()===start&&x.declaration.end===end)))return null;
        const p=arrow.parameters[0],mp=lambda.params[0],st=arrow.body.statements[0];
        if(!strictIdentifier(p.name)||p.type||p.modifiers?.length||p.dotDotDotToken||p.questionToken||p.initializer||!selected(p.name,p)||checker.typeToString(checker.getTypeAtLocation(p.name))!=="string | symbol"||mp.name!==(p.name).text||mp.type!==null||origins.get(mp)!==p||!st||!nodeIs("isExpressionStatement", st)||!plainBlock(arrow.body,st)||!directCall(st.expression,3))return null;
        const t=arrow.getChildren(file),list=t[t.length===3?0:1];
        bareFormal=t.length===3;
        if(!(bareFormal||t.length===5&&real(t[0],K.OpenParenToken,"(")&&real(t[2],K.CloseParenToken,")"))||list?.kind!==K.SyntaxList||list.getChildren(file).length!==1||list.getChildren(file)[0]!==p||t.at(-2)!==arrow.equalsGreaterThanToken||t.at(-1)!==arrow.body)return null;
        body=st.expression;bodyModel=lambda.body[0];
        if(bodyModel.op!=="call"||origins.get(bodyModel)!==st||!ref(bodyModel.callee,body.expression,iter)||bodyModel.args.length!==3||!ref(bodyModel.args[0],body.arguments[0],p)||!nodeIs("isElementAccessExpression", body.arguments[1])||body.arguments[1].questionDotToken||bodyModel.args[1]?.kind!=="index"||origins.get(bodyModel.args[1])!==body.arguments[1]||!ref(bodyModel.args[1].target,body.arguments[1].expression,obj)||!ref(bodyModel.args[1].index,body.arguments[1].argumentExpression,p)||!ref(bodyModel.args[2],body.arguments[2],obj))return null;
      }else{
        if(sm.op!=="call"||sm.callee?.kind!=="member"||sm.callee.parts.join(".")!==recv.getText(file)+".forEach"||origins.get(sm.callee)!==e.expression||sm.args.length!==1||!strictIdentifier(recv)||!selected(recv,obj)||checker.getTypeAtLocation(recv).flags!==ts.TypeFlags.Any||checker.getSymbolAtLocation(e.expression.name)||checker.getResolvedSignature(e)?.declaration||checker.getContextualType(arrow)?.flags!==ts.TypeFlags.Any||nodeIs("isBlock", arrow.body)||lambda.body)return null;
        const [p0,p1]=arrow.parameters,t=arrow.getChildren(file),l=t[1]?.getChildren(file);
        if(!arrow.parameters.every((p: any, k: any) =>required(p)&&p.type.kind===K.AnyKeyword&&selected(p.name,p)&&lambda.params[k].name===(p.name).text&&lambda.params[k].type?.kind==="ts.any"&&origins.get(lambda.params[k])===p)||(p0.name).text===(p1.name).text||t.length!==5||!real(t[0],K.OpenParenToken,"(")||t[1].kind!==K.SyntaxList||l.length!==3||l[0]!==p0||!real(l[1],K.CommaToken,",")||l[2]!==p1||!real(t[2],K.CloseParenToken,")")||t[3]!==arrow.equalsGreaterThanToken||t[4]!==arrow.body)return null;
        body=arrow.body;bodyModel=lambda.expression;
        if(!directCall(body,3)||bodyModel?.kind!=="call"||origins.get(bodyModel)!==body||!ref(bodyModel.callee,body.expression,iter)||bodyModel.args.length!==3||!ref(bodyModel.args[0],body.arguments[0],p1)||!ref(bodyModel.args[1],body.arguments[1],p0)||!ref(bodyModel.args[2],body.arguments[2],obj))return null;
      }
      if(!real(arrow.equalsGreaterThanToken,K.EqualsGreaterThanToken,"=>")||checker.getResolvedSignature(body)?.declaration||checker.getTypeAtLocation(body.expression).flags!==ts.TypeFlags.Any)return null;
      sites.push({lambda,arrow,bareArgument:!outerGrouped,bareFormal,i});
    }
    return sites;
  }
  return { strictComparatorArrowSite, strictEachArrowSite };
}
