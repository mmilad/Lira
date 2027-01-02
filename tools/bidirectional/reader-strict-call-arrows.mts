import { ts } from "./platform.mts";
import { compilerComments } from "./ts-source-trivia.mts";
import { emitTsType } from "./ts-type-spelling.mts";

// Call-site ordinary, object-record, and object-predicate arrow proofs.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictCallArrowContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  source: string;
  typeContext: any;
  origins: WeakMap<object, any>;
  diagnosedName(id: NodeLike): boolean;
  containsOpaque(value: unknown): boolean;
  strictIdentifier(n: NodeLike): boolean;
  structurallyDiagnosedHeader(d: NodeLike): boolean;
  ordinaryExpressionArrowMode: boolean;
  objectRecordArrowMode: boolean;
  objectPredicateArrowMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictCallArrows(ctx: StrictCallArrowContext) {
  const {
    K, file, checker, diagnostics, source, typeContext, origins, diagnosedName, containsOpaque,
    strictIdentifier, structurallyDiagnosedHeader,
    ordinaryExpressionArrowMode, objectRecordArrowMode, objectPredicateArrowMode,
  } = ctx;
  function strictOrdinaryExpressionArrowSite(ir: any, model: any): any{
    if(!ordinaryExpressionArrowMode||model?.op!=="define"||model.kind!=="constant"||model.type!==undefined)return null;
    const st=origins.get(model),list=st?.declarationList,d=list?.declarations?.[0],arrow=d?.initializer,lambda=model.init;
    const real=(n: any, k: any, spell: any) =>n?.kind===k&&n.getText(file)===spell;
    const selected=(n: any, b: any) =>!!n&&!!b&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===b;
    const dx=(n: any) =>diagnostics.some((x: any) =>x.start<n.end&&n.getStart(file)<x.end);
    const visible=(id: any, owner: any) =>checker.resolveName(id.text,owner,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(id);
    // A type spelling alone is not binding proof. A recovered duplicate
    // alias or unresolved dependency can still be selected by the checker
    // without a diagnostic at the arrow. Keep this lane conservative:
    // intrinsic types and simple structural combinations of those types,
    // or a unique genuinely modeled same-source alias with the same proof.
    function provenType(n: any, seen: any = new Set()): any{
      if(!n||dx(n))return false;
      if([K.NumberKeyword,K.StringKeyword,K.BooleanKeyword,K.BigIntKeyword,K.SymbolKeyword,K.UnknownKeyword,K.AnyKeyword,K.NeverKeyword,K.VoidKeyword,K.ObjectKeyword,K.UndefinedKeyword].includes(n.kind))return true;
      if(nodeIs("isLiteralTypeNode", n))return [K.StringLiteral,K.NumericLiteral,K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.literal.kind);
      if(nodeIs("isParenthesizedTypeNode", n))return provenType(n.type,seen);
      if(nodeIs("isArrayTypeNode", n))return provenType(n.elementType,seen);
      if(nodeIs("isUnionTypeNode", n)||nodeIs("isIntersectionTypeNode", n))return n.types.every((t: any) =>provenType(t,seen));
      if(!nodeIs("isTypeReferenceNode", n)||n.typeArguments||!strictIdentifier(n.typeName))return false;
      const symbol=checker.getSymbolAtLocation(n.typeName),b=symbol?.declarations?.[0],prior=ir.body.find((x: any) =>origins.get(x)===b);
      if(!b||!nodeIs("isTypeAliasDeclaration", b)||b.parent!==file||b.typeParameters||!selected(n.typeName,b)||!selected(b.name,b)||checker.resolveName((n.typeName).text,n,ts.SymbolFlags.Type,false)!==symbol||dx(b)||seen.has(b)||prior?.op!=="ts.type_alias"||prior.name!==(b.name).text||containsOpaque(prior))return false;
      return provenType(b.type,new Set([...seen,b]));
    }
    function plain(p: any, m: any, owner: any): any{
      if(!p||p.parent!==owner||!selected(p.name,p)||(p.name).text==="this"||!p.type||p.modifiers?.length||p.questionToken||p.dotDotDotToken||p.initializer||m?.name!==(p.name).text||origins.get(m)!==p||m.type==null||containsOpaque(m)||!provenType(p.type))return false;
      const c=p.getChildren(file);return c.length===3&&c[0]===p.name&&real(c[1],K.ColonToken,":")&&c[2]===p.type&&typeContext.sameTypeSyntax(p.type,emitTsType(m.type));
    }
    function args(c: any, items: any): any{
      const parts=c?.getChildren(file);return c?.kind===K.SyntaxList&&c.pos===items.pos&&c.end===items.end&&!items.hasTrailingComma&&parts.length===Math.max(0,items.length*2-1)&&parts.every((x: any, i: any) =>i%2?real(x,K.CommaToken,","):x===items[i/2]);
    }
    if(!st||!nodeIs("isVariableStatement", st)||st.parent!==file||st.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||!visible(d.name,d)||model.name!==(d.name).text||d.type||d.exclamationToken||!arrow||!nodeIs("isArrowFunction", arrow)||arrow.parent!==d||arrow.modifiers?.length||arrow.typeParameters||arrow.type||nodeIs("isBlock", arrow.body)||arrow.body.parent!==arrow||file.parseDiagnostics?.length||dx(st)||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||origins.get(lambda)!==arrow||lambda.params?.length!==arrow.parameters.length||!lambda.expression||containsOpaque(lambda)||!arrow.parameters.every((p: any, i: any) =>plain(p,lambda.params[i],arrow))||new Set(arrow.parameters.map((p: any) =>(p.name).text)).size!==arrow.parameters.length)return null;
    const lc=list.getChildren(file),dc=d.getChildren(file),ac=arrow.getChildren(file),sc=st.getChildren(file),off=st.modifiers?.length?1:0;
    if(sc.length!==off+2||sc[off]!==list||!real(sc[off+1],K.SemicolonToken,";")||sc[off+1].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==arrow||ac.length!==5||!real(ac[0],K.OpenParenToken,"(")||ac[0].end!==arrow.parameters.pos||!args(ac[1],arrow.parameters)||!real(ac[2],K.CloseParenToken,")")||ac[3]!==arrow.equalsGreaterThanToken||!real(ac[3],K.EqualsGreaterThanToken,"=>")||ac[4]!==arrow.body)return null;
    const sig=checker.getSignatureFromDeclaration(arrow);
    if(sig?.declaration!==arrow||sig.parameters.length!==arrow.parameters.length||sig.parameters.some((x: any, i: any) =>x.valueDeclaration!==arrow.parameters[i])||checker.getContextualType(arrow)!==undefined)return null;
    ctx.actualExpressionComments ??=compilerComments(file);if(ctx.actualExpressionComments!.some((c: any) =>c.pos<st.end&&st.getStart(file)<c.end))return null;
    function literal(n: any, m: any): any{
      return origins.get(m)===n&&m?.kind==="literal"&&(
        n.kind===K.NumericLiteral&&m.type==="number"&&String(m.value)===n.getText(file)||
        n.kind===K.StringLiteral&&m.type==="string"&&m.value===n.text||
        n.kind===K.TrueKeyword&&m.type==="boolean"&&m.value===true||
        n.kind===K.FalseKeyword&&m.type==="boolean"&&m.value===false||
        n.kind===K.NullKeyword&&m.type==="null"&&m.value===null);
    }
    function modelAt(value: any, node: any): any{
      if(!value||typeof value!=="object")return undefined;
      if(origins.get(value)===node&&value.op==="define")return value;
      for(const v of Object.values(value)){const found=modelAt(v,node);if(found)return found;}
    }
    function enclosing(n: any, owner: any): any{for(let p=n;p;p=p.parent)if(p===owner)return true;return false;}
    // An inferred selected declaration can itself depend on an erroneous
    // type or assertion without a use-site diagnostic. Follow only the
    // actual simple immutable initializer graph; never infer arbitrary calls
    // or assertion-bearing values. The finite path set prevents cycles.
    function provenConst(b: any, seen: any = new Set(), helper: any = null): any{
      if(!b||!nodeIs("isVariableDeclaration", b)||!b.initializer||!selected(b.name,b)||!nodeIs("isVariableDeclarationList", b.parent)||!(b.parent.flags&ts.NodeFlags.Const)||b.parent.declarations.length!==1||!nodeIs("isVariableStatement", b.parent.parent)||seen.has(b))return false;
      const st=b.parent.parent,global=st.parent===file,prior=global?ir.body.find((x: any) =>origins.get(x)===st):helper&&enclosing(st,helper.body)?modelAt(ir,st):undefined;
      if(global&&(b.end>arrow.getStart(file)||!visible(b.name,b))||!prior||prior.op!=="define"||prior.kind!=="constant"||prior.name!==(b.name).text||!prior.init||containsOpaque(prior)||dx(st)||b.type&&(prior.type===undefined||!provenType(b.type)||!typeContext.sameTypeSyntax(b.type,emitTsType(prior.type))))return false;
      function init(n: any): any{
        if(!n)return false;
        if([K.NumericLiteral,K.StringLiteral,K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.kind))return true;
        if(nodeIs("isIdentifier", n)){
          const decl=checker.getSymbolAtLocation(n)?.valueDeclaration;
          return selected(n,decl)&&((helper?.parameters.includes(decl))||decl?.end<n.getStart(file)&&provenConst(decl,new Set([...seen,b]),helper));
        }
        if(nodeIs("isArrayLiteralExpression", n))return n.elements.every(init);
        if(nodeIs("isObjectLiteralExpression", n))return n.properties.every((p: any) =>nodeIs("isPropertyAssignment", p)&&(strictIdentifier(p.name)||nodeIs("isStringLiteral", p.name)||nodeIs("isNumericLiteral", p.name))&&init(p.initializer));
        return false;
      }
      return init(b.initializer);
    }
    function provenHelperBody(fn: any): any{
      let valid=true;
      function visit(n: any): any{
        if(!valid)return;
        // These are outside this particular inferred-return proof, even
        // when they have an independent existing IR representation.
        if(nodeIs("isAsExpression", n)||nodeIs("isTypeAssertionExpression", n)||nodeIs("isSatisfiesExpression", n)||nodeIs("isNonNullExpression", n)||nodeIs("isFunctionLike", n)||nodeIs("isClassLike", n)){valid=false;return;}
        if(nodeIs("isReturnStatement", n)&&n.expression&&!nodeIs("isIdentifier", n.expression)&&![K.NumericLiteral,K.StringLiteral,K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.expression.kind)){valid=false;return;}
        if(nodeIs("isTypeNode", n)){if(!provenType(n))valid=false;return;}
        if(nodeIs("isVariableDeclaration", n)&&!provenConst(n,new Set(),fn)){valid=false;return;}
        if(nodeIs("isIdentifier", n)){
          const parent=n.parent;
          if(!(nodeIs("isVariableDeclaration", parent)&&parent.name===n)&&!(nodeIs("isPropertyAccessExpression", parent)&&parent.name===n)&&!(nodeIs("isPropertyAssignment", parent)&&parent.name===n)){
            const d=checker.getSymbolAtLocation(n)?.valueDeclaration;
            if(!selected(n,d)||!fn.parameters.includes(d)&&!provenConst(d,new Set(),fn)){valid=false;return;}
          }
        }
        ts.forEachChild(n,visit);
      }
      visit(fn.body);return valid;
    }
    function ref(n: any, m: any, ownOnly: any =false): any{
      if(!n||!strictIdentifier(n)||m?.kind!=="ref"||origins.get(m)!==n||m.name!==n.text)return false;
      const b=checker.getSymbolAtLocation(n)?.valueDeclaration;
      if(!selected(n,b))return false;
      if(arrow.parameters.includes(b))return true;
      return !ownOnly&&nodeIs("isVariableDeclaration", b)&&!!b.parent?.parent&&b.parent.parent.parent===file&&b.end<st.getStart(file)&&provenConst(b);
    }
    function call(n: any, m: any): any{
      if(!nodeIs("isCallExpression", n)||n.questionDotToken||nodeIs("isOptionalChain", n)||n.typeArguments||!strictIdentifier(n.expression)||m?.kind!=="call"||origins.get(m)!==n||m.callee?.kind!=="ref"||m.callee.name!==n.expression.text||["print","append"].includes(m.callee.name)||origins.get(m.callee)!==n.expression||m.args?.length!==n.arguments.length||!n.arguments.every((a: any, i: any) =>ref(a,m.args[i],true)||literal(a,m.args[i])))return false;
      const b=checker.getSymbolAtLocation(n.expression)?.valueDeclaration,prior=ir.body.find((x: any) =>origins.get(x)===b),cs=checker.getResolvedSignature(n);
      if(!b||!nodeIs("isFunctionDeclaration", b)||b.parent!==file||b.end>st.getStart(file)||!b.body||!b.name||!selected(n.expression,b)||!selected(b.name,b)||!visible(b.name,b)||file.statements.some((x: any) =>x!==b&&nodeIs("isFunctionDeclaration", x)&&x.name?.text===(b.name).text)||b.asteriskToken||b.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||b.typeParameters||b.type&&!provenType(b.type)||structurallyDiagnosedHeader(b)||dx(b)||prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||!b.parameters.every((p: any, i: any) =>plain(p,prior.params[i],b))||prior.params?.length!==b.parameters.length||cs?.declaration!==b||cs.parameters.length!==b.parameters.length||cs.parameters.some((x: any, i: any) =>x.valueDeclaration!==b.parameters[i])||checker.getSignatureFromDeclaration(b)?.declaration!==b||!provenHelperBody(b))return false;
      const c=n.getChildren(file);return c.length===4&&c[0]===n.expression&&real(c[1],K.OpenParenToken,"(")&&c[1].end===n.arguments.pos&&args(c[2],n.arguments)&&real(c[3],K.CloseParenToken,")");
    }
    const body=arrow.body,m=lambda.expression;
    let valid=literal(body,m)||ref(body,m)||call(body,m);
    // The existing writer already produces one group for a shared binary.
    // Admit only an actual authored single group around the exact stable
    // arithmetic proof; never repair a bare body or add a new group facet.
    if(!valid&&nodeIs("isParenthesizedExpression", body)){
      const n=body.expression,c=body.getChildren(file);
      valid=c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===n&&n.parent===body&&real(c[2],K.CloseParenToken,")")&&nodeIs("isBinaryExpression", n)&&n.operatorToken.kind===K.PlusToken&&m.kind==="binary"&&m.op==="+"&&origins.get(m)===n&&(ref(n.left,m.left)||literal(n.left,m.left))&&(ref(n.right,m.right)||literal(n.right,m.right));
    }
    return valid?lambda:null;
  }

  function strictObjectRecordArrowSite(ir: any, model: any): any{
    if(!objectRecordArrowMode||model?.op!=="define"||model.kind!=="constant"||model.modifiers?.export!==true||model.type!==undefined)return null;
    const st=origins.get(model),list=st?.declarationList,d=list?.declarations?.[0],arrow=d?.initializer,lambda=model.init;
    const real=(n: any, k: any, spell: any) =>n?.kind===k&&n.getText(file)===spell;
    const selected=(id: any, decl: any) =>!!id&&strictIdentifier(id)&&!diagnosedName(id)&&checker.getSymbolAtLocation(id)?.declarations?.length===1&&checker.getSymbolAtLocation(id).declarations[0]===decl;
    const dx=(n: any, end: any = n.end) =>diagnostics.filter((x: any) =>x.start<end&&n.getStart(file)<x.end);
    function tokenList(n: any, items: any, leading: any, trailing: any, allowTrailing: any =false): any{
      const c=n.getChildren(file),sl=c[1],children=sl?.getChildren(file);
      if(c.length!==3||!real(c[0],leading[0],leading[1])||c[0].end!==items.pos||sl?.kind!==K.SyntaxList||sl.pos!==items.pos||sl.end!==items.end||!real(c[2],trailing[0],trailing[1])||c[2].end!==n.end||(!allowTrailing&&items.hasTrailingComma))return false;
      return children?.length===items.length*2-1+(items.hasTrailingComma?1:0)&&children.every((x: any, i: any) =>i%2?real(x,K.CommaToken,","):x===items[i/2]&&x.parent===n);
    }
    function typeBinding(n: any): any{return n&&nodeIs("isTypeReferenceNode", n)&&!n.typeArguments&&strictIdentifier(n.typeName)?checker.getSymbolAtLocation(n.typeName):undefined;}
    function plain(p: any, owner: any): any{return !!p&&p.parent===owner&&selected(p.name,p)&&(p.name).text!=="this"&&!!p.type&&!p.modifiers?.length&&!p.questionToken&&!p.dotDotDotToken;}
    if(!st||!nodeIs("isVariableStatement", st)||st.parent!==file||st.modifiers?.length!==1||!real(st.modifiers[0],K.ExportKeyword,"export")||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||model.name!==(d.name).text||d.type||d.exclamationToken||!arrow||!nodeIs("isArrowFunction", arrow)||arrow.parent!==d||arrow.modifiers?.length||arrow.typeParameters||arrow.parameters.length!==2||arrow.parameters.hasTrailingComma||!arrow.type||!nodeIs("isTypeReferenceNode", arrow.type)||!nodeIs("isParenthesizedExpression", arrow.body)||arrow.body.parent!==arrow||!nodeIs("isObjectLiteralExpression", arrow.body.expression)||arrow.body.expression.parent!==arrow.body||dx(st).length||file.parseDiagnostics?.length||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||origins.get(lambda)!==arrow||lambda.params?.length!==2||lambda.body||lambda.typeParams||lambda.typeBounds||containsOpaque(lambda))return null;
    const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file),ac=arrow.getChildren(file),pl=ac[1]?.getChildren(file),group=arrow.body,obj=group.expression,gc=group.getChildren(file),m=lambda.expression;
    if(sc.length!==3||sc[0].kind!==K.SyntaxList||sc[0].getChildren(file).length!==1||sc[0].getChildren(file)[0]!==st.modifiers[0]||sc[1]!==list||!real(sc[2],K.SemicolonToken,";")||sc[2].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==arrow||ac.length!==7||!real(ac[0],K.OpenParenToken,"(")||ac[0].end!==arrow.parameters.pos||ac[1].kind!==K.SyntaxList||ac[1].pos!==arrow.parameters.pos||ac[1].end!==arrow.parameters.end||pl.length!==3||pl[0]!==arrow.parameters[0]||!real(pl[1],K.CommaToken,",")||pl[2]!==arrow.parameters[1]||!real(ac[2],K.CloseParenToken,")")||!real(ac[3],K.ColonToken,":")||ac[4]!==arrow.type||ac[5]!==arrow.equalsGreaterThanToken||!real(ac[5],K.EqualsGreaterThanToken,"=>")||ac[6]!==group||gc.length!==3||!real(gc[0],K.OpenParenToken,"(")||gc[1]!==obj||!real(gc[2],K.CloseParenToken,")")||gc[2].end!==group.end||obj.properties.length!==4||!tokenList(obj,obj.properties,[K.OpenBraceToken,"{"],[K.CloseBraceToken,"}"],true)||m?.kind!=="record"||origins.get(m)!==obj||m.fields?.length!==4)return null;
    ctx.actualExpressionComments ??=compilerComments(file);if(ctx.actualExpressionComments!.some((c: any) =>c.pos<st.end&&st.getStart(file)<c.end))return null;
    const [p0,p1]=arrow.parameters,hookSymbol=typeBinding(p0.type),hookDecl=hookSymbol?.declarations?.[0],typeName=p0.type?.typeName?.text,ret=arrow.type,required=checker.getSymbolAtLocation(ret.typeName);
    if(!hookDecl||hookSymbol.declarations.length!==1||!selected(p0.type.typeName,hookDecl)||!selected(p1.type?.typeName,hookDecl)||!typeName||(p0.name).text===(p1.name).text||!required||required.declarations?.length!==1||required.declarations[0].getSourceFile().fileName!=="lib.es5.d.ts"||!nodeIs("isTypeAliasDeclaration", required.declarations[0])||required.declarations[0].getText()!=="type Required<T> = {\n    [P in keyof T]-?: T[P];\n};")return null;
    // A diagnosed source type declaration in the global lexical scope can
    // recover to the library alias despite TS2300. Reject that actual type
    // binder (including a global enum, TS2567), not an unrelated value
    // name or nested/use-site diagnostic. The library type alias cannot
    // merge with a source global type declaration.
    function recoveredRequiredBinder(statements: any, global: any =false): any{
      const bad=(id: any) =>!!id&&strictIdentifier(id)&&id.text==="Required"&&(global||diagnosedName(id)||diagnostics.some((d: any) =>d.code===2567&&d.start===id.getStart(file)&&d.end===id.end));
      return statements.some((s: any) =>{
        if(nodeIs("isModuleDeclaration", s)&&(s.flags&ts.NodeFlags.GlobalAugmentation)&&s.body&&nodeIs("isModuleBlock", s.body))return recoveredRequiredBinder(s.body.statements,true);
        if(nodeIs("isInterfaceDeclaration", s)||nodeIs("isTypeAliasDeclaration", s)||nodeIs("isClassDeclaration", s)||nodeIs("isEnumDeclaration", s))return bad(s.name);
        if(nodeIs("isImportDeclaration", s)){const cl=s.importClause,b=cl?.namedBindings;return !!cl&&((global||cl.isTypeOnly)&&(bad(cl.name)||!!b&&nodeIs("isNamespaceImport", b)&&bad(b.name))||!!b&&nodeIs("isNamedImports", b)&&b.elements.some((e: any) =>(global||cl.isTypeOnly||e.isTypeOnly)&&bad(e.name)));}
        if(nodeIs("isImportEqualsDeclaration", s))return (global||s.isTypeOnly)&&bad(s.name);
        return false;
      });
    }
    if(recoveredRequiredBinder(file.statements))return null;
    function hook(n: any): any{return typeBinding(n)===hookSymbol&&selected(n.typeName,hookDecl);}
    function req(n: any, v: any): any{
      if(!n||!nodeIs("isTypeReferenceNode", n)||!strictIdentifier(n.typeName)||(n.typeName).text!=="Required"||checker.getSymbolAtLocation(n.typeName)!==required||n.typeArguments?.length!==1||n.typeArguments.hasTrailingComma||!hook(n.typeArguments[0])||v?.kind!=="ts.generic"||v.name!=="Required"||v.args?.length!==1||v.args[0]!==typeName||origins.get(v)!==n)return false;
      const c=n.getChildren(file),a=c[2]?.getChildren(file);return c.length===4&&c[0]===n.typeName&&real(c[1],K.LessThanToken,"<")&&c[2].kind===K.SyntaxList&&a.length===1&&a[0]===n.typeArguments[0]&&real(c[3],K.GreaterThanToken,">");
    }
    function emptyFormal(p: any, v: any): any{if(!plain(p,arrow)||!hook(p.type)||!p.initializer||!nodeIs("isObjectLiteralExpression", p.initializer)||p.initializer.parent!==p||p.initializer.properties.length||v?.name!==(p.name).text||v.type!==typeName||origins.get(v)!==p||v.default?.kind!=="map"||v.default.entries?.length!==0||origins.get(v.default)!==p.initializer)return false;const c=p.getChildren(file),z=p.initializer.getChildren(file);return c.length===5&&c[0]===p.name&&real(c[1],K.ColonToken,":")&&c[2]===p.type&&real(c[3],K.EqualsToken,"=")&&c[4]===p.initializer&&z.length===3&&real(z[0],K.OpenBraceToken,"{")&&z[1].kind===K.SyntaxList&&!z[1].getChildren(file).length&&real(z[2],K.CloseBraceToken,"}");}
    if(!emptyFormal(p0,lambda.params[0])||!emptyFormal(p1,lambda.params[1])||!req(ret,lambda.returns))return null;
    const sig=checker.getSignatureFromDeclaration(arrow),rt=sig&&checker.getReturnTypeOfSignature(sig);
    if(sig?.declaration!==arrow||sig.parameters.length!==2||sig.parameters.some((x: any, i: any) =>x.valueDeclaration!==arrow.parameters[i])||checker.getContextualType(arrow)!==undefined)return null;
    const first=obj.properties[0],firstCall=first&&nodeIs("isPropertyAssignment", first)?first.initializer:null;
    if(!firstCall||!nodeIs("isCallExpression", firstCall)||!strictIdentifier(firstCall.expression))return null;
    const helper=checker.getSymbolAtLocation(firstCall.expression)?.valueDeclaration,hm=ir.body.find((x: any) =>origins.get(x)===helper);
    if(!helper||!nodeIs("isFunctionDeclaration", helper)||helper.parent!==file||helper.end>st.getStart(file)||!helper.name||!selected(helper.name,helper)||helper.modifiers?.length||helper.asteriskToken||!helper.body||helper.typeParameters?.length!==1||helper.typeParameters.hasTrailingComma||helper.parameters.length!==3||helper.parameters.hasTrailingComma||dx(helper,helper.body.getStart(file)).length||structurallyDiagnosedHeader(helper)||hm?.op!=="define"||hm.kind!=="function"||hm.name!==(helper.name).text||hm.params?.length!==3||hm.typeParams?.length!==1||containsOpaque({params:hm.params,returns:hm.returns,typeBounds:hm.typeBounds})||helper.body.statements.length!==hm.body?.length||!hm.body.every((x: any, i: any) =>origins.get(x)===helper.body.statements[i]))return null;
    const [tp]=helper.typeParameters,hp=helper.parameters,hr=helper.type,k=(tp.name).text;
    function ownK(n: any): any{return typeBinding(n)===checker.getSymbolAtLocation(tp.name)&&selected(n.typeName,tp)&&checker.getTypeAtLocation(n)===checker.getTypeAtLocation(tp.name);}
    if(tp.parent!==helper||!selected(tp.name,tp)||tp.modifiers?.length||tp.default||!tp.constraint||!nodeIs("isTypeOperatorNode", tp.constraint)||tp.constraint.operator!==K.KeyOfKeyword||!hook(tp.constraint.type)||hm.typeParams[0]!==k||hm.typeBounds?.length!==1||hm.typeBounds[0].constraint?.kind!=="ts.keyof"||hm.typeBounds[0].constraint.type!==typeName||hm.typeBounds[0].default!==undefined||!hp.every((p: any, i: any) =>plain(p,helper)&&!p.initializer&&(i===2?ownK(p.type):hook(p.type))&&origins.get(hm.params[i])===p&&hm.params[i].name===(p.name).text&&hm.params[i].type===(i===2?k:typeName))||new Set(hp.map((p: any) =>(p.name).text)).size!==3||!hr||!nodeIs("isIndexedAccessTypeNode", hr)||!req(hr.objectType,hm.returns?.object)||!ownK(hr.indexType)||hm.returns?.kind!=="ts.indexed"||hm.returns.index!==k||origins.get(hm.returns)!==hr||checker.getSignatureFromDeclaration(helper)?.declaration!==helper)return null;
    const names=new Set(),calls=[],fields=[];
    function ref(n: any, v: any, binder: any): any{return !!n&&selected(n,binder)&&v?.kind==="ref"&&v.name===(binder.name).text&&origins.get(v)===n;}
    for(const [i,f] of obj.properties.entries()){
      const fld=m.fields[i],c=f.initializer,fc=f.getChildren(file),key=f.name?.text;
      if(!nodeIs("isPropertyAssignment", f)||f.parent!==obj||!f.name||!strictIdentifier(f.name)||!key||key==="__proto__"||names.has(key)||fld?.name!==key||Object.hasOwn(fld,"shorthand")||fc.length!==3||fc[0]!==f.name||!real(fc[1],K.ColonToken,":")||fc[2]!==c||!c||!nodeIs("isCallExpression", c)||c.parent!==f||c.questionDotToken||nodeIs("isOptionalChain", c)||c.typeArguments||c.arguments.length!==3||c.arguments.hasTrailingComma||!ref(c.expression,fld.value?.callee,helper)||fld.value?.kind!=="call"||origins.get(fld.value)!==c||fld.value.args?.length!==3||!ref(c.arguments[0],fld.value.args[0],p0)||!ref(c.arguments[1],fld.value.args[1],p1)||!nodeIs("isStringLiteral", c.arguments[2])||c.arguments[2].text!==key||!["'"+key+"'",'"'+key+'"'].includes(c.arguments[2].getText(file))||fld.value.args[2]?.kind!=="literal"||fld.value.args[2].type!=="string"||fld.value.args[2].value!==key||origins.get(fld.value.args[2])!==c.arguments[2])return null;
      const cc=c.getChildren(file),al=cc[2]?.getChildren(file),cs=checker.getResolvedSignature(c);
      if(cc.length!==4||cc[0]!==c.expression||!real(cc[1],K.OpenParenToken,"(")||cc[1].end!==c.arguments.pos||cc[2].kind!==K.SyntaxList||cc[2].pos!==c.arguments.pos||cc[2].end!==c.arguments.end||al.length!==5||!al.every((x: any, j: any) =>j%2?real(x,K.CommaToken,","):x===c.arguments[j/2]&&x.parent===c)||!real(cc[3],K.CloseParenToken,")")||cc[3].end!==c.end||cs?.declaration!==helper||cs.parameters.length!==3||cs.parameters.some((x: any, j: any) =>x.valueDeclaration!==hp[j])||checker.getTypeOfSymbolAtLocation(cs.parameters[2],c).flags!==ts.TypeFlags.StringLiteral||checker.getTypeOfSymbolAtLocation(cs.parameters[2],c).value!==key)return null;
      names.add(key);fields.push([fld,f]);calls.push({c,cs});
    }
    const prior=ir.body.find((x: any) =>origins.get(x)===hookDecl);
    const typeOf=(n: any) =>checker.getTypeAtLocation(n),error=(t: any) =>t?.flags===ts.TypeFlags.Any&&t.intrinsicName==="error";
    if(nodeIs("isImportSpecifier", hookDecl)){
      const cl=hookDecl.parent?.parent,decl=cl?.parent,from=decl?.moduleSpecifier,im=ir.body.find((x: any) =>origins.get(x)===decl);
      if(hookDecl.propertyName||!cl||!nodeIs("isImportClause", cl)||!cl.isTypeOnly||cl.name||!nodeIs("isNamedImports", cl.namedBindings)||cl.namedBindings.elements.length!==1||cl.namedBindings.elements[0]!==hookDecl||!decl||!nodeIs("isImportDeclaration", decl)||decl.parent!==file||decl.end>helper.getStart(file)||decl.attributes||decl.assertClause||!from||!nodeIs("isStringLiteral", from)||im?.op!=="import"||im.style!=="named"||im.typeOnly!==true||im.items?.length!==1||origins.get(im.items[0])!==hookDecl||im.items[0].name!==typeName||im.items[0].alias!==null)return null;
      const ds=dx(decl);if(ds.length!==1||ds[0].code!==2792||ds[0].start!==from.getStart(file)||ds[0].end!==from.end||![p0,p1,p0.type,p1.type,ret,hp[0].type,hp[1].type,hr,tp.constraint.type].every((n: any) =>error(typeOf(n)))||!error(rt)||!calls.every(({c,cs}: any) =>[0,1].every((j: any) =>error(checker.getTypeOfSymbolAtLocation(cs.parameters[j],c)))&&error(checker.getReturnTypeOfSignature(cs))))return null;
    }else if(nodeIs("isTypeAliasDeclaration", hookDecl)){
      const ht=hookDecl.type,mt=prior?.type;
      if(hookDecl.parent!==file||hookDecl.end>helper.getStart(file)||hookDecl.modifiers?.length||hookDecl.typeParameters||!nodeIs("isTypeLiteralNode", ht)||ht.members.length!==4||!prior||prior.op!=="ts.type_alias"||prior.name!==typeName||mt?.kind!=="ts.type_literal"||origins.get(mt)!==ht||mt.members?.length!==4||dx(hookDecl).length)return null;
      if(!ht.members.every((n: any, i: any) =>nodeIs("isPropertySignature", n)&&!!n.name&&strictIdentifier(n.name)&&(n.name).text===obj.properties[i].name.text&&n.questionToken&&!n.modifiers?.length&&n.type&&nodeIs("isArrayTypeNode", n.type)&&real(n.type.elementType,K.NumberKeyword,"number")&&mt.members[i]?.kind==="ts.property_signature"&&mt.members[i].name===(n.name).text&&mt.members[i].optional===true&&mt.members[i].type?.kind==="list"&&mt.members[i].type.element==="number"&&origins.get(mt.members[i])===n))return null;
      const resolved=typeOf(hookDecl.name);if(![p0,p1,p0.type,p1.type,hp[0].type,hp[1].type,tp.constraint.type].every((n: any) =>typeOf(n)===resolved)||rt?.aliasSymbol!==required||!calls.every(({c,cs}: any) =>[0,1].every((j: any) =>checker.getTypeOfSymbolAtLocation(cs.parameters[j],c)===resolved)&&(() =>{const t=checker.getReturnTypeOfSignature(cs);return checker.isArrayType(t)&&checker.getTypeArguments(t).length===1&&checker.getTypeArguments(t)[0]===checker.getNumberType();})()))return null;
    }else return null;
    return {lambda,arrow,fields,params:[p0,p1],ret};
  }
  function strictObjectPredicateArrowSite(model: any): any{
    if(!objectPredicateArrowMode||model?.op!=="define"||model.kind!=="constant"||model.modifiers?.export!==true||model.type!==undefined)return null;
    const st=origins.get(model),list=st?.declarationList,d=list?.declarations?.[0],root=d?.initializer,lambda=model.init;
    const real=(n: any, k: any, spelling: any) =>n?.kind===k&&n.getText(file)===spelling;
    const selected=(id: any, decl: any) =>!!id&&strictIdentifier(id)&&!diagnosedName(id)&&checker.getSymbolAtLocation(id)?.declarations?.length===1&&checker.getSymbolAtLocation(id).declarations[0]===decl;
    function one(n: any): any{
      if(!n)return null;
      if(!nodeIs("isParenthesizedExpression", n))return {node:n,grouped:false};
      const c=n.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==n.expression||n.expression.parent!==n||!real(c[2],K.CloseParenToken,")")||c[2].end!==n.end||nodeIs("isParenthesizedExpression", n.expression))return null;
      return {node:n.expression,grouped:true};
    }
    if(!st||!nodeIs("isVariableStatement", st)||st.parent!==file||st.modifiers?.length!==1||!real(st.modifiers[0],K.ExportKeyword,"export")||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||model.name!==(d.name).text||d.type||d.exclamationToken||!root||root.parent!==d||diagnostics.some((x: any) =>x.start<st.end&&st.getStart(file)<x.end)||file.parseDiagnostics?.length)return null;
    const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file);
    if(sc.length!==3||sc[0].kind!==K.SyntaxList||sc[0].getChildren(file).length!==1||sc[0].getChildren(file)[0]!==st.modifiers[0]||sc[1]!==list||!real(sc[2],K.SemicolonToken,";")||sc[2].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==root)return null;
    ctx.actualExpressionComments ??=compilerComments(file);
    if(ctx.actualExpressionComments!.some((c: any) =>c.pos<st.end&&st.getStart(file)<c.end))return null;
    const ag=one(root),arrow=ag?.node;
    if(!arrow||!nodeIs("isArrowFunction", arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.parameters.length!==1||arrow.parameters.hasTrailingComma||arrow.body.parent!==arrow||nodeIs("isBlock", arrow.body)||!arrow.type||!nodeIs("isTypePredicateNode", arrow.type)||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||origins.get(lambda)!==arrow||lambda.params?.length!==1||lambda.body||lambda.typeParams||lambda.typeBounds||containsOpaque(lambda))return null;
    const [param]=arrow.parameters,pred=arrow.type,mp=lambda.params[0],mr=lambda.returns,ac=arrow.getChildren(file),pc=param.getChildren(file),tc=pred.getChildren(file);
    if(param.parent!==arrow||!selected(param.name,param)||(param.name).text==="this"||param.modifiers?.length||param.questionToken||param.dotDotDotToken||param.initializer||!real(param.type,K.UnknownKeyword,"unknown")||pred.parent!==arrow||pred.assertsModifier||!selected(pred.parameterName,param)||!real(pred.type,K.ObjectKeyword,"object")||origins.get(mp)!==param||mp.name!==(param.name).text||mp.type?.kind!=="ts.unknown"||origins.get(mp.type)!==param.type||mr?.kind!=="ts.predicate"||mr.parameter!==(param.name).text||mr.asserts||mr.receiver||mr.type?.kind!=="ts.object"||origins.get(mr)!==pred||origins.get(mr.type)!==pred.type||ac.length!==7||!real(ac[0],K.OpenParenToken,"(")||ac[1].kind!==K.SyntaxList||ac[1].getChildren(file).length!==1||ac[1].getChildren(file)[0]!==param||!real(ac[2],K.CloseParenToken,")")||!real(ac[3],K.ColonToken,":")||ac[4]!==pred||ac[5]!==arrow.equalsGreaterThanToken||!real(ac[5],K.EqualsGreaterThanToken,"=>")||ac[6]!==arrow.body||pc.length!==3||pc[0]!==param.name||!real(pc[1],K.ColonToken,":")||pc[2]!==param.type||tc.length!==3||tc[0]!==pred.parameterName||!real(tc[1],K.IsKeyword,"is")||tc[2]!==pred.type)return null;
    const signature=checker.getSignatureFromDeclaration(arrow),predicate=signature&&checker.getTypePredicateOfSignature(signature);
    if(signature?.declaration!==arrow||signature.parameters.length!==1||signature.parameters[0].valueDeclaration!==param||checker.getContextualType(arrow)!==undefined||predicate?.kind!==ts.TypePredicateKind.Identifier||predicate.parameterIndex!==0||predicate.parameterName!==(param.name).text||predicate.type?.intrinsicName!=="object"||checker.getTypeAtLocation(param).intrinsicName!=="unknown"||checker.getReturnTypeOfSignature(signature)!==checker.getBooleanType())return null;
    const bg=one(arrow.body),b=bg?.node,lg=b&&nodeIs("isBinaryExpression", b)?one(b.left):null,rg=b&&nodeIs("isBinaryExpression", b)?one(b.right):null,l=lg?.node,r=rg?.node,m=lambda.expression;
    function binary(n: any, v: any, k: any, spell: any, op: any): any{if(!n||!nodeIs("isBinaryExpression", n)||!real(n.operatorToken,k,spell)||n.left.parent!==n||n.right.parent!==n||v?.kind!=="binary"||v.op!==op||origins.get(v)!==n)return false;const c=n.getChildren(file);return c.length===3&&c[0]===n.left&&c[1]===n.operatorToken&&c[2]===n.right&&checker.getTypeAtLocation(n)===checker.getBooleanType();}
    function ref(n: any, v: any): any{return !!n&&selected(n,param)&&v?.kind==="ref"&&v.name===(param.name).text&&origins.get(v)===n;}
    if(!binary(b,m,K.AmpersandAmpersandToken,"&&","and")||!binary(l,m.left,K.ExclamationEqualsEqualsToken,"!==","!=")||!binary(r,m.right,K.EqualsEqualsEqualsToken,"===","==")||!ref(l.left,m.left.left)||!real(l.right,K.NullKeyword,"null")||m.left.right?.kind!=="literal"||m.left.right.type!=="null"||m.left.right.value!==null||origins.get(m.left.right)!==l.right||!nodeIs("isTypeOfExpression", r.left)||r.left.expression.parent!==r.left||m.right.left?.kind!=="ts.typeof"||origins.get(m.right.left)!==r.left||!ref(r.left.expression,m.right.left.expr)||!nodeIs("isStringLiteral", r.right)||r.right.text!=="object"||!['"object"',"'object'"].includes(r.right.getText(file))||m.right.right?.kind!=="literal"||m.right.right.type!=="string"||m.right.right.value!=="object"||origins.get(m.right.right)!==r.right)return null;
    const t=r.left.getChildren(file);if(t.length!==2||!real(t[0],K.TypeOfKeyword,"typeof")||t[1]!==r.left.expression)return null;
    const facets=[!ag.grouped,!bg.grouped,!lg.grouped,!rg.grouped];if(!facets.some(Boolean))return null;
    return {lambda,arrow,facets,leaves:[[m,b.operatorToken,"&&"],[m.left,l.operatorToken,"!=="],[m.right,r.operatorToken,"==="],[m.right.left,t[0],"typeof"]]};
  }
  return {
    strictOrdinaryExpressionArrowSite, strictObjectRecordArrowSite, strictObjectPredicateArrowSite,
  };
}
