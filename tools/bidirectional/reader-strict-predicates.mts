import { ts } from "./platform.mts";
import { compilerComments } from "./ts-source-trivia.mts";

// Predicate instanceof proofs. Shared conversion state arrives on ctx.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictPredicateContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  source: string;
  origins: WeakMap<object, any>;
  bindingNames(name: any): any[];
  diagnosedName(id: NodeLike): boolean;
  containsOpaque(value: unknown): boolean;
  recoveredAmbiguousReference(n: NodeLike): boolean;
  strictIdentifier(n: NodeLike): boolean;
  overloadHeaderModels: WeakMap<object, any>;
  predicatePriorRoots: WeakMap<object, any>;
  predicateInstanceofMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictPredicates(ctx: StrictPredicateContext) {
  const {
    K, file, checker, diagnostics, source, origins, bindingNames, diagnosedName, containsOpaque,
    recoveredAmbiguousReference, strictIdentifier, overloadHeaderModels, predicatePriorRoots, predicateInstanceofMode,
  } = ctx;
  function predicateInstanceofSite(n: any, value: any): any{
    if(!predicateInstanceofMode||!nodeIs("isBinaryExpression", n)||n.operatorToken.kind!==K.InstanceOfKeyword||n.operatorToken.getText(file)!=="instanceof"||!strictIdentifier(n.left)||!strictIdentifier(n.right)||!["Map","Set"].includes(n.right.text)||n.left.parent!==n||n.right.parent!==n)return null;
    const ret=n.parent,block=ret?.parent,owner=block?.parent;
    if(!nodeIs("isReturnStatement", ret)||ret.expression!==n||!nodeIs("isBlock", block)||block.statements.length!==1||block.statements[0]!==ret||!nodeIs("isFunctionDeclaration", owner)||owner.body!==block||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||owner.typeParameters||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||owner.parameters.length!==1||owner.parameters.hasTrailingComma)return null;
    const p=owner.parameters[0],pred=owner.type;
    if(!strictIdentifier(p.name)||(p.name).text==="this"||!p.type||p.modifiers||p.questionToken||p.dotDotDotToken||p.initializer||!pred||!nodeIs("isTypePredicateNode", pred)||pred.parent!==owner||pred.assertsModifier||!strictIdentifier(pred.parameterName)||!pred.type||!nodeIs("isTypeReferenceNode", pred.type)||!strictIdentifier(pred.type.typeName)||pred.type.typeArguments)return null;
    function selected(id: any, d: any): any{const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    if(!selected(owner.name,owner)||!selected(p.name,p)||!selected(pred.parameterName,p)||!selected(n.left,p))return null;
    const header=overloadHeaderModels.get(owner);
    if(header?.op!=="define"||header.kind!=="function"||origins.get(header)!==owner||header.params?.length!==1||origins.get(header.params[0])!==p||header.params[0].name!==(p.name).text||containsOpaque(header.params)||header.returns?.kind!=="ts.predicate"||header.returns.parameter!==(p.name).text||header.returns.asserts||header.returns.receiver||header.returns.type!==pred.type.typeName.text||origins.get(header.returns)!==pred)return null;
    const signature=checker.getSignatureFromDeclaration(owner),predicate=signature&&checker.getTypePredicateOfSignature(signature);
    if(signature?.declaration!==owner||predicate?.kind!==ts.TypePredicateKind.Identifier||predicate.parameterIndex!==0||predicate.parameterName!==(p.name).text)return null;
    const rt=ret.getChildren(file),bt=block.getChildren(file),pt=pred.getChildren(file),et=n.getChildren(file),last=ret.getLastToken(file);
    const real=(t: any, k: any, text: any) =>t?.kind===k&&t.getText(file)===text;
    if(rt.length!==2&&rt.length!==3||!real(rt[0],K.ReturnKeyword,"return")||rt[1]!==n||!/^[ \t]*$/u.test(source.slice(rt[0].end,n.getStart(file)))||bt.length!==3||!real(bt[0],K.OpenBraceToken,"{")||bt[1].kind!==K.SyntaxList||bt[1].getChildren(file).length!==1||bt[1].getChildren(file)[0]!==ret||!real(bt[2],K.CloseBraceToken,"}")||bt[2].end!==block.end||!/^\s*$/u.test(source.slice(bt[0].end,ret.getStart(file)))||!/^\s*$/u.test(source.slice(ret.end,bt[2].getStart(file)))||pt.length!==3||pt[0]!==pred.parameterName||!real(pt[1],K.IsKeyword,"is")||pt[2]!==pred.type||et.length!==3||et[0]!==n.left||et[1]!==n.operatorToken||et[2]!==n.right)return null;
    if(rt.length===3){if(!real(rt[2],K.SemicolonToken,";")||rt[2]!==last||last.end!==ret.end)return null;}
    else if(last!==n.right||n.end!==ret.end||!/[\r\n\u2028\u2029]/u.test(source.slice(ret.end,bt[2].getStart(file))))return null;
    ctx.actualExpressionComments ??=compilerComments(file);
    if(ctx.actualExpressionComments!.some((c: any) =>c.pos<owner.end&&owner.getStart(file)<c.end)||diagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end)||recoveredAmbiguousReference(n))return null;
    // The pinned compiler contributes exactly one value declaration and the
    // standard merged interfaces. A source/global augmentation is not that
    // closed library binder, even when it produces no diagnostic.
    const rhs=checker.getSymbolAtLocation(n.right),name=n.right.text,decl=rhs?.valueDeclaration,lib="lib.es2015.collection.d.ts",iter="lib.es2015.iterable.d.ts",well="lib.es2015.symbol.wellknown.d.ts",ds=rhs?.declarations;
    if(!rhs||!(rhs.flags&ts.SymbolFlags.Value)||!decl||!nodeIs("isVariableDeclaration", decl)||decl.getSourceFile().fileName!==lib||!nodeIs("isIdentifier", decl.name)||(decl.name).text!==name||!decl.type||!nodeIs("isTypeReferenceNode", decl.type)||!nodeIs("isIdentifier", decl.type.typeName)||decl.type.typeName.text!==name+"Constructor"||ds?.length!==4||!ds.includes(decl))return null;
    const interfaces=ds.filter((d: any) =>d!==decl);
    if(![lib,iter,well].every((f: any) =>interfaces.filter((d: any) =>d.getSourceFile().fileName===f&&nodeIs("isInterfaceDeclaration", d)&&nodeIs("isIdentifier", d.name)&&(d.name).text===name).length===1))return null;
    const ctorSymbol=checker.getSymbolAtLocation(decl.type.typeName),ctorDeclarations=ctorSymbol?.declarations;
    if(ctorDeclarations?.length!==3||![lib,iter,well].every((f: any) =>ctorDeclarations.filter((d: any) =>d.getSourceFile().fileName===f&&nodeIs("isInterfaceDeclaration", d)&&nodeIs("isIdentifier", d.name)&&(d.name).text===name+"Constructor").length===1))return null;
    const ctors=checker.getSignaturesOfType(checker.getTypeAtLocation(n.right),ts.SignatureKind.Construct);
    if(ctors.length!==(name==="Map"?4:2)||!ctors.every((s: any) =>{const d=s.declaration;return d&&nodeIs("isConstructSignatureDeclaration", d)&&ctorDeclarations.includes(d.parent)&&[lib,iter].includes(d.getSourceFile().fileName);}))return null;
    // The checker may recover the library symbol despite a duplicated
    // top-level source binder of the same name. Only actual diagnosed
    // declaration names in the global lexical scope invalidate it; do not
    // reject unrelated diagnostics in a separate function/block.
    function recoveredLibraryBinder(statements: any): any{
      function bad(id: any): any{return id&&strictIdentifier(id)&&[name,name+"Constructor"].includes(id.text)&&diagnosedName(id);}
      return statements.some((s: any) =>{
        if(nodeIs("isVariableStatement", s))return s.declarationList.declarations.some((d: any) =>bindingNames(d.name).some(bad));
        if(nodeIs("isImportDeclaration", s)){const c=s.importClause,b=c?.namedBindings;return bad(c?.name)||!!b&&(nodeIs("isNamespaceImport", b)?bad(b.name):b.elements.some((e: any) =>bad(e.name)));}
        if(nodeIs("isModuleDeclaration", s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&nodeIs("isModuleBlock", s.body))return recoveredLibraryBinder(s.body.statements);
        return bad(s.name);
      });
    }
    if(recoveredLibraryBinder(file.statements))return null;
    const typeSymbol=checker.getSymbolAtLocation(pred.type.typeName),binding=typeSymbol?.declarations?.[0];
    if(!binding||binding.getSourceFile()!==file||!selected(pred.type.typeName,binding))return null;
    let prior,importRoot;
    if(nodeIs("isImportSpecifier", binding)){
      const clause=binding.parent?.parent,im=clause?.parent,from=im?.moduleSpecifier;prior=im&&predicatePriorRoots.get(im);importRoot=im;
      // Exact already-modeled import, including all sibling specifiers;
      // unresolved module diagnostics stay explicit, no export identity.
      if(!nodeIs("isImportClause", clause)||!nodeIs("isImportDeclaration", im)||im.parent!==file||!from||!nodeIs("isStringLiteral", from)||im.attributes||im.assertClause||prior?.op!=="import"||prior.style!=="named"||origins.get(prior)!==im||!prior.items?.some((x: any) =>origins.get(x)===binding&&x.name===(binding.propertyName??binding.name).text&&x.alias===(binding.propertyName?(binding.name).text:null))||diagnostics.some((d: any) =>d.start<im.end&&im.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===from.getStart(file)&&d.end===from.end)))return null;
    }else if(nodeIs("isTypeAliasDeclaration", binding)){
      prior=predicatePriorRoots.get(binding);const t=binding.type;
      const primitives=new Set([K.AnyKeyword,K.UnknownKeyword,K.StringKeyword,K.NumberKeyword,K.BooleanKeyword,K.BigIntKeyword,K.SymbolKeyword,K.NeverKeyword,K.UndefinedKeyword]);
      if(binding.parent!==file||binding.typeParameters||prior?.op!=="ts.type_alias"||origins.get(prior)!==binding||prior.name!==(binding.name).text||prior.type?.kind!=="ts.generic"||prior.type.name!==name||containsOpaque(prior.type)||!nodeIs("isTypeReferenceNode", t)||!strictIdentifier(t.typeName)||checker.getSymbolAtLocation(t.typeName)!==rhs||t.typeArguments?.length!==(name==="Map"?2:1)||!t.typeArguments.every((a: any) =>primitives.has(a.kind))||prior.type.args?.length!==t.typeArguments.length||diagnostics.some((d: any) =>d.start<binding.end&&binding.getStart(file)<d.end))return null;
    }else return null;
    if(value.kind!=="ts.instanceof"||value.left?.kind!=="ref"||value.left.name!==(p.name).text||origins.get(value.left)!==n.left||value.right?.kind!=="ref"||value.right.name!==name||origins.get(value.right)!==n.right)return null;
    return {n,ret,block,owner,p,pred,header,binding,prior,importRoot};
  }
  return { predicateInstanceofSite };
}
