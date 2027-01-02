import { ts } from "./platform.mjs";
import { identifier, reject } from "./reader-helpers.mts";
import { flags, simpleTypeParameters } from "./reader-types.mts";
import { isNativeConstGenericShape, isNativeDefaultClassShape } from "./native-projections.mts";
import { compilerComments } from "./ts-source-trivia.mjs";

// Native declaration projections. Ordinary walkers are supplied by bindDeclarationWalkers.
export function bindNativeDeclarationProjections(ctx: any, walk: any) {
  const {
    K, file, checker, diagnostics, mark, declare, checkpoint, rollback,
    statement, uniqueBinding, strictIdentifier, containsOpaque,
    recoveredAmbiguousReference, duplicateDiagnostics, nativeCallableNodes,
    priorClassRoots, priorInterfaceRoots, scopeNames,
  } = ctx;
  const { nativeClassExtendsMode, nativeClassImplementsMode } = ctx.profile;
  const { declaration, callable, parameter, modelDeclaration } = walk;

  function nativeNamespace(n: any) {
    if(!ts.isIdentifier(n.name)||!n.body||!ts.isModuleBlock(n.body)||n.flags&ts.NodeFlags.GlobalAugmentation)reject(n);
    const modifiers=flags(n,["export"]);
    const symbol=checker.getSymbolAtLocation(n.name);
    const declarations=symbol?.declarations??[];
    if(symbol?.valueDeclaration!==n||declarations.filter((d: any) =>d===n).length!==1||
       declarations.length>2||declarations.some((d: any) =>d!==n&&(!ts.isTypeAliasDeclaration(d)||d.parent!==n.parent||
         !!d.modifiers?.some((m: any) =>m.kind===K.ExportKeyword)!==!!modifiers.export)))reject(n,"Unproven namespace merge stays opaque");
    if(duplicateDiagnostics.some((d: any) =>d.start>=n.getStart()&&d.end<=n.end)||recoveredAmbiguousReference(n))reject(n,"Ambiguous namespace binder");
    const value=declare(n,{op:"ts.namespace",name:identifier(n.name),modifiers,text:n.getText(),body:[]});
    for(const child of n.body.statements){
      let member;
      if(ts.isFunctionDeclaration(child)&&child.body&&!child.asteriskToken&&child.name&&uniqueBinding(child)) {
        // Namespace functions own the ordinary receiver and arguments
        // even when a nested shared arrow refers to them. Mark before
        // descending so shorthand reads are resolved as lexical values.
        nativeCallableNodes.add(child);
        member=declaration(child);
      } else if(ts.isVariableStatement(child)&&child.declarationList.declarations.length===1&&uniqueBinding(child.declarationList.declarations[0])) {
        member=declaration(child);
      } else if(ts.isExpressionStatement(child)) member=statement(child);
      else reject(n,"Unsupported namespace member declaration");
      if(member.op==="opaque")reject(n,"Unmodeled namespace member root");
      value.body.push(member);
    }
    if(!value.body.some((m: any) =>m.op==="define"&&m.modifiers.export))reject(n,"No modeled exported runtime member");
    return value;
  }
  // LIRA-279: prove only an ordinary earlier, same-file generic class and
  // the child's own simple type parameter. No project or public member link.
  const heritagePlain=(id: any) =>!!id&&strictIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text);
  const heritageOwned=(id: any,owner: any,flags: any) =>{const symbol=checker.getSymbolAtLocation(id);return !!(symbol?.flags!&flags)&&symbol!.declarations?.length===1&&symbol!.declarations[0]===owner;};
  const ordinaryGenericDeclaration=(c: any,flags: any) =>c.parent===file&&heritagePlain(c.name)&&
    !(c.modifiers??[]).some((m: any) =>m.kind!==K.ExportKeyword)&&c.typeParameters?.length===1&&
    !c.typeParameters.hasTrailingComma&&heritagePlain(c.typeParameters[0].name)&&
    !c.typeParameters[0].constraint&&!c.typeParameters[0].default&&!c.typeParameters[0].modifiers?.length&&
    heritageOwned(c.name,c,flags)&&heritageOwned(c.typeParameters[0].name,c.typeParameters[0],ts.SymbolFlags.TypeParameter);
  const ordinaryGenericClass=(c: any) =>ts.isClassDeclaration(c)&&ordinaryGenericDeclaration(c,ts.SymbolFlags.Class)&&
    c.members.every((m: any) =>ts.isMethodDeclaration(m)&&heritagePlain(m.name)&&!!m.body);
  function nativeGenericClassExtends(n: any,h: any){
    if(!nativeClassExtendsMode||diagnostics.length||n.heritageClauses?.length!==1||
       n.heritageClauses[0].token!==K.ExtendsKeyword||n.heritageClauses[0].types.length!==1||
       !h.typeArguments||h.typeArguments.length!==1||h.typeArguments.hasTrailingComma)return null;
    const plain=heritagePlain,owned=heritageOwned,ordinary=ordinaryGenericClass;
    if(!ordinary(n)||!plain(h.expression))return null;
    const base=checker.getSymbolAtLocation(h.expression)?.valueDeclaration,arg=h.typeArguments[0],tp=n.typeParameters[0];
    if(!base||!ordinary(base)||base.end>n.getStart(file)||(base as any).heritageClauses?.length||
       !owned(h.expression,base,ts.SymbolFlags.Class)||!ts.isTypeReferenceNode(arg)||arg.typeArguments||!plain(arg.typeName)||
       (arg.typeName as any).text!==tp.name.text||!owned(arg.typeName,tp,ts.SymbolFlags.TypeParameter)||
       new Set([n.name.text,(base as any).name.text,tp.name.text]).size!==3||(base as any).typeParameters[0].name.text===(base as any).name.text||
       (base as any).typeParameters[0].name.text===n.name.text)return null;
    const previous=priorClassRoots.get(base);
    if(previous?.op!=="define"||previous.kind!=="class"||containsOpaque(previous))return null;
    // The old whole derived declaration retained its comments verbatim.
    // Keep interior comments opaque in this first profile, using compiler
    // comment ranges (not a substring search that mistakes string contents).
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end))return null;
    return mark(h,{kind:"ts.generic",name:(base as any).name.text,args:[tp.name.text]});
  }
  // LIRA-280: independently prove only the earlier ordinary type-only
  // interface and the class's own simple argument. An interface is not a
  // runtime declaration and this metadata records no member/symbol link.
  function nativeGenericClassImplements(n: any,h: any){
    if(!nativeClassImplementsMode||diagnostics.length||n.heritageClauses?.length!==1||
       n.heritageClauses[0].token!==K.ImplementsKeyword||n.heritageClauses[0].types.length!==1||
       !h.typeArguments||h.typeArguments.length!==1||h.typeArguments.hasTrailingComma||
       !ordinaryGenericClass(n)||!heritagePlain(h.expression))return null;
    const symbol=checker.getSymbolAtLocation(h.expression),target=symbol?.declarations?.[0],arg=h.typeArguments[0],tp=n.typeParameters[0];
    if(!target||!ts.isInterfaceDeclaration(target)||!heritageOwned(h.expression,target,ts.SymbolFlags.Interface)||
       !ordinaryGenericDeclaration(target,ts.SymbolFlags.Interface)||target.end>n.getStart(file)||target.heritageClauses?.length||
       !target.members.every((m: any) =>ts.isMethodSignature(m)&&heritagePlain(m.name))||
       !ts.isTypeReferenceNode(arg)||arg.typeArguments||!heritagePlain(arg.typeName)||(arg.typeName as any).text!==tp.name.text||
       !heritageOwned(arg.typeName,tp,ts.SymbolFlags.TypeParameter)||
       new Set([n.name.text,target.name.text,tp.name.text]).size!==3||(target as any).typeParameters[0].name.text===target.name.text||
       (target as any).typeParameters[0].name.text===n.name.text)return null;
    const previous=priorInterfaceRoots.get(target);
    if(previous?.op!=="ts.interface"||containsOpaque(previous))return null;
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end))return null;
    return mark(h,{kind:"ts.generic",name:target.name.text,args:[tp.name.text]});
  }
  // LIRA-289: a named default function is a real local callable, but not
  // a named export. Prove the actual module symbol and finite return shape.
  function nativeDefaultFunction(n: any){
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=(id: any) =>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&
        checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===symbol?decl:undefined;
    };
    const numberType=checker.getNumberType(),numberKeyword=(t: any) =>token(t,K.NumberKeyword,"number");
    const [param]=n.parameters,stmt=n.body?.statements[0],value=stmt&&ts.isReturnStatement(stmt)?stmt.expression:undefined;
    const modifiers=n.modifiers,head=n.getChildren(file);
    ctx.actualExpressionComments??=compilerComments(file);
    if(n.parent!==file||!plain(n.name)||n.asteriskToken||n.typeParameters?.length||!n.body||
      modifiers?.length!==2||!token(modifiers[0],K.ExportKeyword,"export")||!token(modifiers[1],K.DefaultKeyword,"default")||
      head[0]?.kind!==K.SyntaxList||head[0].getChildren(file).length!==2||!token(head[1],K.FunctionKeyword,"function")||
      head[2]!==n.name||!token(head[3],K.OpenParenToken,"(")||head[4]?.kind!==K.SyntaxList||!token(head[5],K.CloseParenToken,")")||
      (n.type?head.length!==9||!token(head[6],K.ColonToken,":")||head[7]!==n.type||!numberKeyword(n.type)||head[8]!==n.body:
        head.length!==7||head[6]!==n.body)||
      n.parameters.length!==1||n.parameters.hasTrailingComma||!param||param.parent!==n||!plain(param.name)||
      param.modifiers?.length||param.dotDotDotToken||param.initializer||param.questionToken||!numberKeyword(param.type)||
      selected(param.name)!==param||checker.getTypeAtLocation(param)!==numberType||
      n.body.statements.length!==1||!value||value.parent!==stmt||
      ctx.actualExpressionComments.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end)||
      diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end))reject(n);
    const module=checker.getSymbolAtLocation(file),symbol=checker.getSymbolAtLocation(n.name);
    const defaults=module&&checker.getExportsOfModule(module).filter((s: any) =>s.name==="default");
    if(defaults?.length!==1||defaults[0]!==symbol||symbol.flags!==ts.SymbolFlags.Function||selected(n.name)!==n||
       checker.resolveName(n.name.text,n.body,ts.SymbolFlags.Value,false)!==symbol)reject(n);
    const signature=checker.getSignatureFromDeclaration(n);
    if(!signature||checker.getReturnTypeOfSignature(signature)!==numberType)reject(n);
    const own=(id: any) =>selected(id)===param&&checker.getTypeAtLocation(id)===numberType;
    const literal=(e: any) =>ts.isNumericLiteral(e)&&e.getText(file)===e.text&&Number.isFinite(Number(e.text));
    if(ts.isCallExpression(value)){
      const helper=selected(value.expression),prior=helper&&scopeNames.get(helper),sig=checker.getResolvedSignature(value);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||helper.asteriskToken||
        helper.typeParameters?.length||helper.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||
        prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||!prior.body||
        value.questionDotToken||ts.isOptionalChain(value)||value.typeArguments||value.arguments.hasTrailingComma||
        value.arguments.length!==1||!own(value.arguments[0])||!sig||sig.declaration!==helper||sig.parameters.length!==1||
        !helper.parameters[0]?.type||checker.getTypeAtLocation(helper.parameters[0])!==numberType||
        checker.getReturnTypeOfSignature(sig)!==numberType||checker.getTypeAtLocation(value)!==numberType||
        diagnostics.some((d: any) =>d.start<helper.end&&helper.getStart(file)<d.end))reject(n);
    }else if(ts.isBinaryExpression(value)){
      if(!token(value.operatorToken,K.PlusToken,"+")||!own(value.left)||!literal(value.right)||
        checker.getTypeAtLocation(value)!==numberType)reject(n);
    }else if(!own(value)&&!literal(value))reject(n);
    const before=checkpoint();
    try{
      const model=callable(n,"function",["export","default"]);
      if(containsOpaque(model))reject(n);
      delete model.modifiers.default;
      model.nativeDefaultFunctionText=n.getText(file);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-290: admit only compiler-proved default class ownership and the finite ordinary member model.
  function nativeDefaultClass(n: any){
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const numberType=checker.getNumberType(),numberKeyword=(t: any) =>token(t,K.NumberKeyword,"number");
    const selected=(id: any) =>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===symbol?decl:undefined;
    };
    ctx.actualExpressionComments??=compilerComments(file);
    const modifiers=n.modifiers,head=n.getChildren(file),[f,c,m]=n.members;
    if(n.parent!==file||!plain(n.name)||n.typeParameters?.length||n.heritageClauses?.length||modifiers?.length!==2||
      !token(modifiers[0],K.ExportKeyword,"export")||!token(modifiers[1],K.DefaultKeyword,"default")||
      head.length!==6||head[0]?.kind!==K.SyntaxList||head[0].getChildren(file).length!==2||!token(head[1],K.ClassKeyword,"class")||
      head[2]!==n.name||!token(head[3],K.OpenBraceToken,"{")||head[4]?.kind!==K.SyntaxList||!token(head[5],K.CloseBraceToken,"}")||
      n.members.length!==3||!ts.isPropertyDeclaration(f)||!ts.isConstructorDeclaration(c)||!ts.isMethodDeclaration(m)||
      f.modifiers?.length||!plain(f.name)||!numberKeyword(f.type)||f.initializer||f.questionToken||f.exclamationToken||
      c.modifiers?.length||c.parameters.length!==1||c.parameters.hasTrailingComma||!c.body||c.body.statements.length!==1||
      m.modifiers?.length||!plain(m.name)||(m.name as any).text===(f.name as any).text||m.asteriskToken||m.questionToken||m.typeParameters?.length||
      m.parameters.length||!numberKeyword(m.type)||!m.body||m.body.statements.length!==1||
      ctx.actualExpressionComments.some((x: any) =>x.pos<n.end&&n.getStart(file)<x.end)||diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end))reject(n);
    const module=checker.getSymbolAtLocation(file),symbol=checker.getSymbolAtLocation(n.name),defaults=module&&checker.getExportsOfModule(module).filter((s: any) =>s.name==="default");
    if(defaults?.length!==1||defaults[0]!==symbol||symbol.flags!==ts.SymbolFlags.Class||selected(n.name)!==n||
      checker.resolveName(n.name.text,n,ts.SymbolFlags.Value,false)!==symbol)reject(n);
    const p=c.parameters[0],st=c.body.statements[0],w=ts.isExpressionStatement(st)?st.expression:undefined,r=m.body.statements[0];
    if(!plain(p.name)||p.modifiers?.length||p.dotDotDotToken||p.initializer||p.questionToken||!numberKeyword(p.type)||selected(p.name)!==p||
      checker.getTypeAtLocation(p)!==numberType||!w||!ts.isBinaryExpression(w)||!token(w.operatorToken,K.EqualsToken,"=")||
      !ts.isReturnStatement(r)||!r.expression)reject(n);
    const field=checker.getSymbolAtLocation(f.name);
    if(!field||field.valueDeclaration!==f||field.declarations?.length!==1||field.declarations[0]!==f||checker.getTypeAtLocation(f)!==numberType)reject(n);
    const member=(e: any) =>ts.isPropertyAccessExpression(e)&&!e.questionDotToken&&!ts.isOptionalChain(e)&&token(e.expression,K.ThisKeyword,"this")&&plain(e.name)&&
      (e.name as any).text===(f.name as any).text&&checker.getSymbolAtLocation(e.name)===field&&checker.getTypeAtLocation(e)===numberType;
    if(!member(w.left)||!member(r.expression))reject(n);
    const method=checker.getSymbolAtLocation(m.name),sig=checker.getSignatureFromDeclaration(m);
    if(!method||method.valueDeclaration!==m||method.declarations?.length!==1||method.declarations[0]!==m||!sig||checker.getReturnTypeOfSignature(sig)!==numberType)reject(n);
    const own=(id: any) =>selected(id)===p&&checker.getTypeAtLocation(id)===numberType,v=w.right;
    if(ts.isCallExpression(v)){
      const helper=selected(v.expression),prior=helper&&scopeNames.get(helper),sig=checker.getResolvedSignature(v);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||helper.asteriskToken||
        helper.typeParameters?.length||helper.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||prior?.op!=="define"||prior.kind!=="function"||
        containsOpaque(prior)||!prior.body||v.questionDotToken||ts.isOptionalChain(v)||v.typeArguments||v.arguments.hasTrailingComma||
        v.arguments.length!==1||!own(v.arguments[0])||!sig||sig.declaration!==helper||sig.parameters.length!==1||
        !helper.parameters[0]?.type||checker.getTypeAtLocation(helper.parameters[0])!==numberType||
        checker.getReturnTypeOfSignature(sig)!==numberType||checker.getTypeAtLocation(v)!==numberType||
        diagnostics.some((d: any) =>d.start<helper.end&&helper.getStart(file)<d.end))reject(n);
    }else if(!own(v))reject(n);
    const before=checkpoint();
    try{
      const model=modelDeclaration(n,true);
      if(containsOpaque(model))reject(n);
      delete model.modifiers.default;
      model.nativeDefaultClassText=n.getText(file);
      if(!isNativeDefaultClassShape(model))reject(n);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-291: only an actual compiler-owned const generic and the finite ordinary callable model.
  function nativeConstGeneric(n: any){
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=(id: any,lane: any) =>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.declarations?.[0];
      return decl&&symbol!.declarations!.length===1&&checker.resolveName(id.text,id,lane,false)===symbol?decl:undefined;
    };
    ctx.actualExpressionComments??=compilerComments(file);
    const [t]=n.typeParameters??[],[p]=n.parameters,st=n.body?.statements[0],v=st&&ts.isReturnStatement(st)?st.expression:undefined;
    if(n.parent!==file||!plain(n.name)||n.asteriskToken||!n.body||n.modifiers?.length!==1||!token(n.modifiers[0],K.ExportKeyword,"export")||
      n.typeParameters?.length!==1||n.typeParameters.hasTrailingComma||!t||!plain(t.name)||t.modifiers?.length!==1||!token(t.modifiers[0],K.ConstKeyword,"const")||t.default||
      n.parameters.length!==1||n.parameters.hasTrailingComma||!p||!plain(p.name)||p.name.text===n.name.text||t.name.text===n.name.text||t.name.text===p.name.text||p.modifiers?.length||p.dotDotDotToken||p.questionToken||p.initializer||
      n.body.statements.length!==1||!v||diagnostics.length||(file as any).parseDiagnostics?.length||
      ctx.actualExpressionComments.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end))reject(n);
    const typeParam=checker.getSymbolAtLocation(t.name),owner=checker.getSymbolAtLocation(n.name),formal=checker.getSymbolAtLocation(p.name);
    if(typeParam?.flags!==ts.SymbolFlags.TypeParameter||selected(t.name,ts.SymbolFlags.Type)!==t||
      owner?.flags!==ts.SymbolFlags.Function||selected(n.name,ts.SymbolFlags.Value)!==n||owner.valueDeclaration!==n||
      selected(p.name,ts.SymbolFlags.Value)!==p||formal!.valueDeclaration!==p)reject(n);
    const typ=checker.getTypeAtLocation(t),ownType=(x: any) =>!!x&&ts.isTypeReferenceNode(x)&&!x.typeArguments&&plain(x.typeName)&&checker.getSymbolAtLocation(x.typeName)===typeParam&&checker.getTypeAtLocation(x)===typ;
    const sig=checker.getSignatureFromDeclaration(n);
    if(!ownType(p.type)||!ownType(n.type)||!sig||sig.typeParameters?.length!==1||sig.typeParameters[0]!==typ||
      checker.getTypeAtLocation(p)!==typ||checker.getReturnTypeOfSignature(sig)!==typ)reject(n);
    if(t.constraint){
      const c=t.constraint;
      if(!ts.isTypeOperatorNode(c)||c.operator!==K.ReadonlyKeyword||!ts.isArrayTypeNode(c.type)||!token(c.type.elementType,K.StringKeyword,"string")||
        !c.getChildren(file).some((x: any) =>token(x,K.ReadonlyKeyword,"readonly")))reject(n);
    }
    const own=(x: any) =>selected(x,ts.SymbolFlags.Value)===p&&checker.getTypeAtLocation(x)===typ;
    if(ts.isCallExpression(v)){
      const helper=selected(v.expression,ts.SymbolFlags.Value),prior=helper&&scopeNames.get(helper),sig=checker.getResolvedSignature(v);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||helper.asteriskToken||
        helper.typeParameters?.length!==1||!simpleTypeParameters(helper as any)||helper.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||
        prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||!prior.body||
        v.questionDotToken||ts.isOptionalChain(v)||v.typeArguments||v.arguments.hasTrailingComma||v.arguments.length!==1||!own(v.arguments[0])||
        !sig||sig.declaration!==helper||sig.parameters.length!==1||checker.getReturnTypeOfSignature(sig)!==typ||checker.getTypeAtLocation(v)!==typ)reject(n);
    }else if(!own(v))reject(n);
    const before=checkpoint();
    try{
      const model=callable(n,"function",["export"],parameter,true);
      if(containsOpaque(model))reject(n);
      model.nativeConstGenericText=n.getText(file);
      if(!isNativeConstGenericShape(model))reject(n);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  return { nativeNamespace, nativeGenericClassExtends, nativeGenericClassImplements, nativeDefaultFunction, nativeDefaultClass, nativeConstGeneric };
}
