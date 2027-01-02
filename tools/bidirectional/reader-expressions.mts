import type { Node, CallExpression, Expression, SourceFile, TypeChecker, Diagnostic, TypeNode, Identifier, PropertyAssignment, ShorthandPropertyAssignment, ObjectLiteralElementLike, ArrayLiteralExpression, FunctionDeclaration, FunctionExpression, ArrowFunction, YieldExpression, AwaitExpression, PrefixUnaryExpression, PostfixUnaryExpression, BinaryExpression, ParameterDeclaration, TypeReferenceNode, Symbol as TsSymbol, Type } from "typescript";
import type { TypeReadContext } from "./reader-types.mts";
import type { ReaderProfile } from "./reader-profile.mts";
import { ts } from "./platform.mts";
import { identifier, reject, Unsupported } from "./reader-helpers.mts";
import { returnType, simpleTypeParameters, type, flags } from "./reader-types.mts";
import { nativeSpreadSpelling } from "../emitters.mts";
import { compilerComments } from "./ts-source-trivia.mts";
import { isNativeAsyncGeneratorShape } from "./native-projections.mjs";

// Expression and call walkers. Shared conversion state arrives on ctx.
type Modeled = any;
export interface ExpressionWalkerContext {
  K: typeof ts.SyntaxKind;
  file: SourceFile;
  checker: TypeChecker;
  diagnostics: readonly { code: number; start: number; end: number; text?: string }[];
  typeContext: TypeReadContext;
  profile: ReaderProfile;
  mark(n: Node, value: Modeled): Modeled;
  declare(n: Node, value: Modeled): Modeled;
  ref(n: Node, value: Modeled, symbol?: TsSymbol | null): Modeled;
  checkpoint(): { refs: number; decls: number; kept: number };
  rollback(state: { refs: number; decls: number; kept: number }): void;
  guard(model: (n: Node) => Modeled, key: "kind"): (n: Node) => Modeled;
  isGlobal(n: Node, name: string): boolean;
  liraHelpers: Map<string, FunctionDeclaration>;
  inputParameter(n: ParameterDeclaration): Modeled;
  typeParameters(n: Node, value: Modeled): void;
  statement(n: Node): Modeled;
  strictExpression(n: Node): Modeled | null;
  predicateInstanceofSite(n: Node, value: Modeled): unknown;
  expressionSyntaxLeaves: WeakMap<object, unknown>;
  predicateInstanceofSites: WeakMap<object, unknown>;
  nativeCallableNodes: Set<Node>;
  scopeNames: Map<Node, Modeled>;
  uniqueBinding(n: Node): boolean;
  recoveredAmbiguousReference(n: Node): boolean;
  duplicateDiagnostics: readonly { code: number; start: number; end: number; text?: string }[];
  containsOpaque(value: unknown): boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
  forClauseDepth: number;
}

export function bindExpressionWalkers(ctx: ExpressionWalkerContext) {
  const {
    K, file, checker, diagnostics, typeContext, profile,
    mark, declare, ref, checkpoint, rollback, guard, isGlobal, liraHelpers,
    inputParameter, typeParameters, strictExpression, predicateInstanceofSite,
    expressionSyntaxLeaves, predicateInstanceofSites, nativeCallableNodes, scopeNames,
    uniqueBinding, recoveredAmbiguousReference, duplicateDiagnostics, containsOpaque,
  } = ctx;
  const { signedMode } = profile;
  function access(n: Node) {
    const parts = [];
    let root = n;
    while (ts.isPropertyAccessExpression(root)) {
      if (root.questionDotToken) reject(root.questionDotToken, "Optional access");
      parts.unshift(identifier(root.name));
      root = root.expression;
    }
    // D089: super.name(...) calls a base class method; the checker allows it only as a call.
    if (root.kind === K.SuperKeyword && parts.length !== 1) reject(root, "Expected a named receiver");
    if (!ts.isIdentifier(root) && root.kind !== K.ThisKeyword && root.kind !== K.SuperKeyword) reject(root, "Expected a named receiver");
    const name = root.kind === K.ThisKeyword ? "this" : root.kind === K.SuperKeyword ? "super" : identifier(root);
    const value = parts.length ? { kind: "member", parts: [name, ...parts] } : { kind: "ref", name };
    return mark(n, ref(root, value));
  }

  const skipParens = (n: Node): Node => ts.isParenthesizedExpression(n) ? skipParens(n.expression) : n;

  // LIRA-81 (D084): checked positions printed by Lira's TypeScript writer.
  // Only calls to the exact helper declarations of this file count.
  function positionCall(n: CallExpression, standalone: boolean) {
    const name = ts.isIdentifier(n.expression) ? n.expression.text : null;
    if (!name || !liraHelpers.has(name) || n.questionDotToken || n.typeArguments || n.arguments.some(ts.isSpreadElement)) return null;
    if (name === "_lira_put") {
      if (!standalone || n.arguments.length !== 3) return null;
      const [target, index, value] = n.arguments;
      return mark(n, { op: "set", target: { kind: "index", target: expr(target), index: expr(index) }, value: expr(value) });
    }
    if (standalone || n.arguments.length !== 2) return null;
    return mark(n, { kind: "index", target: expr(n.arguments[0]), index: expr(n.arguments[1]) });
  }

  // LIRA-131: a spread is a contextual argument/array element, never a
  // standalone expression. Keep exact spelling when the usual expression
  // printer would change it (including diagnostic excerpts in other files).
  function argument(n: Node) {
    if (!ts.isSpreadElement(n)) return expr(n);
    const operand = expr(n.expression);
    const text = n.getText();
    return mark(n, { kind: "ts.spread", expr: operand, ...(nativeSpreadSpelling(operand) === text ? {} : { text }) });
  }
  function arrayLiteral(n: ArrayLiteralExpression) {
    const spread = n.elements.some(ts.isSpreadElement);
    return mark(n, { kind: "list", elements: n.elements.map(e =>
      spread && ts.isOmittedExpression(e) ? mark(e, {kind:"ts.array_hole"}) : argument(e)) });
  }

  const isComputed = (n: Node) => ts.isCallExpression(n) || ts.isParenthesizedExpression(n) || ts.isElementAccessExpression(n);
  function call(n: CallExpression, standalone = false) {
    const position = positionCall(n, standalone);
    if (position) return position;
    if (n.questionDotToken || n.typeArguments) reject(n, "Optional or generic call");
    const target = n.expression;
    // console.log(x) and list.push(x) are the TS spellings of the Lira builtins.
    // Optional access (console?.log, xs?.push) is never lowered: the builtin
    // would run unconditionally and drop the short-circuit.
    const chained = ts.isOptionalChain(target);
    if (!chained && ts.isPropertyAccessExpression(target) && target.name.text === "log" &&
        isGlobal(target.expression, "console") && n.arguments.length === 1 && !n.arguments.some(ts.isSpreadElement)) {
      return mark(n, { ...(standalone ? { op: "call" } : { kind: "call" }),
        callee: { kind: "ref", name: "print" }, args: n.arguments.map(argument) });
    }
    if (!chained && standalone && ts.isPropertyAccessExpression(target) && target.name.text === "push" &&
        n.arguments.length === 1 && !n.arguments.some(ts.isSpreadElement) && checker.isArrayType(checker.getTypeAtLocation(target.expression))) {
      return mark(n, { op: "call", callee: { kind: "ref", name: "append" },
        args: [access(target.expression), expr(n.arguments[0])] });
    }
    // LIRA-29 (D087): a method on a computed receiver (a call, an index or a
    // parenthesized value) is an invoke node; a name path stays a callee.
    // LIRA-118: never inside an optional chain (`a?.[0].m()`, `a?.b().m()`):
    // an invoke would evaluate the receiver as a value and drop the
    // short-circuit, so such a call is read as one ts.chain instead.
    if (ts.isPropertyAccessExpression(target) && !chained && !target.questionDotToken && isComputed(target.expression)) {
      if (standalone) reject(n, "A chained call cannot be a statement yet");
      return mark(n, { kind: "invoke", receiver: expr(target.expression), name: identifier(target.name), args: n.arguments.map(argument) });
    }
    const callee = access(n.expression);
    if (["print", "append"].includes(callee.name)) callee.ordinary = true;
    return mark(n, {
      ...(standalone ? { op: "call" } : { kind: "call" }),
      callee, args: n.arguments.map(argument),
    });
  }

  // LIRA-118 (D117): native access chains. A property access, element
  // access or call that the ordinary forms (ref, member, call, invoke,
  // index) cannot express, and every node of an optional chain, is
  //   { kind: "ts.chain", base, segments }
  // read purely from the syntax tree. `base` is the name or `this` the chain
  // starts at, or a parenthesized optional chain: a nested ts.chain base is
  // always a group `( ... )`, the boundary where a short-circuit ends. Each
  // segment is { segment: "property", name } | { segment: "element", index }
  // | { segment: "call", args }, with `optional` true for `?.` and false
  // otherwise, in source (evaluation) order. One chain is one short-circuit
  // unit, exactly as TypeScript parses it: `a?.b.c` is one chain with an
  // optional and a plain segment, `(a?.b).c` a plain segment on a group. The
  // writer reprints the same native syntax, so the receiver of a call, the
  // single evaluation of the base, indices and arguments, and the skipped
  // rest of the chain stay TypeScript's. No member, target or call result
  // is resolved: only the base name and names inside indices and arguments
  // link. A generic call (`f<T>()`), `super`, a non-null assertion, a
  // private name, a tagged template and any other base keep their text.
  function ordinaryOrChain(n: Node, ordinary: () => Modeled) {
    if (!ts.isOptionalChain(n)) {
      const before = checkpoint();
      try {
        return ordinary();
      } catch (error) {
        if (!(error instanceof Unsupported)) throw error;
        rollback(before);
      }
    }
    return chain(n);
  }
  function typeUse(n: TypeNode) { return mark(n, { type: type(typeContext, n, true) }); }
  const assertionNode = (n: Node) => ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isTypeAssertionExpression(n);
  function chain(n: Node): Modeled {
    const steps = [];
    let node = n;
    while (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isCallExpression(node) || ts.isNonNullExpression(node)) {
      steps.unshift(node);
      node = node.expression;
    }
    if (!steps.length) reject(n, "Expected an access chain");
    let base;
    if (ts.isIdentifier(node) || node.kind === K.ThisKeyword) base = access(node);
    else if (ts.isParenthesizedExpression(node) && ts.isOptionalChain(skipParens(node))) base = chain(skipParens(node));
    else if (ts.isParenthesizedExpression(node) && assertionNode(skipParens(node))) base = expr(skipParens(node));
    else reject(node, "A chain starts at a name, this or a parenthesized optional chain");
    const segments = steps.map(step => {
      const optional = !!(step as { questionDotToken?: unknown }).questionDotToken;
      if (ts.isPropertyAccessExpression(step)) return mark(step, { segment: "property", name: identifier(step.name), optional });
      if (ts.isElementAccessExpression(step)) return mark(step, { segment: "element", index: expr(step.argumentExpression), optional });
      if (ts.isNonNullExpression(step)) return mark(step, { segment: "non-null", optional: false });
      return mark(step, { segment: "call", ...(step.typeArguments ? { typeArgs: step.typeArguments.map(typeUse) } : {}), args: step.arguments.map(argument), optional });
    });
    return mark(n, { kind: "ts.chain", base, segments });
  }

  // LIRA-124: property order is native, including prototype setters,
  // computed keys and spreads. A literal property name is not a value read.
  // A shorthand property's symbol is its property declaration, not the
  // lexical value. Use the actual checker value symbol in both object paths;
  // explicit null prevents ref() falling back on a missing value's property.
  function shorthandRef(p: ShorthandPropertyAssignment) {
    const name=identifier(p.name);
    return ref(p.name,{kind:"ref",name},checker.getShorthandAssignmentValueSymbol(p)??null);
  }
  function objectProperty(p: ObjectLiteralElementLike) {
    if (ts.isSpreadAssignment(p)) return mark(p, { property: "spread", value: expr(p.expression) });
    if (ts.isShorthandPropertyAssignment(p) && !p.objectAssignmentInitializer) {
      return mark(p, { property: "shorthand", value: shorthandRef(p) });
    }
    if (!ts.isPropertyAssignment(p)) reject(p, "Native object methods/accessors stay opaque");
    if (ts.isComputedPropertyName(p.name)) return mark(p, { property: "computed", key: expr(p.name.expression), value: expr(p.initializer) });
    let key;
    if (ts.isIdentifier(p.name)) key = { form: "name", text: identifier(p.name) };
    else if (ts.isStringLiteral(p.name)) key = { form: "string", text: p.name.text };
    else if (ts.isNumericLiteral(p.name) && Number.isFinite(Number(p.name.text))) key = { form: "number", value: Number(p.name.text) };
    else reject(p.name);
    return mark(p, { property: "named", key: mark(p.name,key), value: expr(p.initializer) });
  }
  const logical = (n: Node) => ts.isBinaryExpression(n) && [K.AmpersandAmpersandToken,K.BarBarToken].includes(n.operatorToken.kind);
  const nullish = (n: Node) => ts.isBinaryExpression(n) && n.operatorToken.kind === K.QuestionQuestionToken;
  // Native operator syntax carries its exact spelling as well as modeled
  // children. This retains grouping, token spelling and diagnostic excerpts
  // (even where imported values make isolated type checking inconclusive).
  const nativeBinary = new Set(["==", "!=", "&", "|", "^", "<<", ">>", ">>>", "%", "**"]);
  const nativeAssignment = new Set(["=", "+=", "-=", "*=", "/=", "%=", "**=", "&=", "|=", "^=", "<<=", ">>=", ">>>=", "&&=", "||=", "??="]);
  const assignable = (n: Node) => ts.isIdentifier(skipParens(n)) || ts.isPropertyAccessExpression(skipParens(n)) || ts.isElementAccessExpression(skipParens(n));
  // The checked for-header grammar remains separate: this tranche does not
  // expand its direct or nested clause-expression forms.
  function nativeOperator(n: Node) {
    if (ctx.forClauseDepth) return null;
    if (ts.isBinaryExpression(n)) {
      const operator = n.operatorToken.getText();
      if (nativeBinary.has(operator)) return mark(n, {kind:"ts.binary_operator", operator, left:expr(n.left), right:expr(n.right), text:n.getText()});
      if (nativeAssignment.has(operator) && assignable(n.left)) return mark(n, {kind:"ts.assignment_expression", operator, target:expr(n.left), right:expr(n.right), text:n.getText()});
    }
    if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && [K.PlusPlusToken,K.MinusMinusToken].includes(n.operator) && assignable(n.operand))
      return mark(n, {kind:"ts.update_expression", operator:n.operator === K.PlusPlusToken ? "++" : "--", prefix:ts.isPrefixUnaryExpression(n), target:expr(n.operand), text:n.getText()});
    if (ts.isDeleteExpression(n)) return mark(n, {kind:"ts.delete", expr:expr(n.expression), text:n.getText()});
    if (ts.isPrefixUnaryExpression(n) && n.operator === K.TildeToken) return mark(n, {kind:"ts.bitwise_not", expr:expr(n.operand), text:n.getText()});
    if (ts.isPrefixUnaryExpression(n) && n.operator === K.PlusToken) return mark(n, {kind:"ts.unary_plus", expr:expr(n.operand), text:n.getText()});
    return null;
  }
  // Native expression projections keep exact source. Ordinary expressions

  function nativeAsyncGenerator(n: FunctionDeclaration) {
    const token=(t: Node | undefined,k: number,text: string)=>t?.kind===k&&t.getText(file)===text;
    const plain=(id: Node | undefined): id is Identifier =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=(id: Node | undefined)=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&
        checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===symbol?decl:undefined;
    };
    const numberType=checker.getNumberType(),numberKeyword=(t: TypeNode | undefined)=>token(t,K.NumberKeyword,"number");
    const numericFormal=(p: ParameterDeclaration | undefined,owner: Node)=>!!p&&p.parent===owner&&plain(p.name)&&p.name.text!=="this"&&
      !p.modifiers?.length&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&numberKeyword(p.type)&&
      p.getChildren(file).length===3&&selected(p.name)===p&&checker.getTypeAtLocation(p)===numberType;
    const library=(sym: TsSymbol | undefined,name: string,expected: [string, number, number][])=>sym?.name===name&&sym.declarations?.length===expected.length&&
      expected.every(([f,start,end])=>sym.declarations!.filter(x=>x.getSourceFile()!==file&&x.getSourceFile().fileName===f&&
        (f==="lib.es2015.promise.d.ts"?ts.isVariableDeclaration(x):ts.isInterfaceDeclaration(x))&&x.getStart()===start&&x.end===end).length===1);
    const asyncLibrary: [string, number, number][]=[["lib.es2018.asyncgenerator.d.ts",899,1410]];
    const promiseLibrary: [string, number, number][]=[["lib.es5.d.ts",71921,72876],["lib.es2015.iterable.d.ts",6841,6864],
      ["lib.es2015.promise.d.ts",3171,3198],["lib.es2015.symbol.wellknown.d.ts",5282,5349],["lib.es2018.promise.d.ts",919,1352]];
    const annotation=(t: TypeNode | undefined,name: string,keywords: [number, string][],expected: [string, number, number][])=>{
      if(!t||!ts.isTypeReferenceNode(t)||!plain(t.typeName)||t.typeName.text!==name||
        t.typeArguments?.length!==keywords.length||t.typeArguments.hasTrailingComma||
        !t.typeArguments.every((a,i)=>token(a,keywords[i][0],keywords[i][1])))return undefined;
      const sym=checker.getSymbolAtLocation(t.typeName);
      if(!library(sym,name,expected)||checker.resolveName(name,t,ts.SymbolFlags.Type,false)!==sym)return undefined;
      return sym;
    };
    const matches=(t: Type | undefined,sym: TsSymbol | undefined,args: Type[])=>{
      const reference=t as Type & { target?: { symbol?: TsSymbol } };
      return !!sym&&reference?.target===checker.getDeclaredTypeOfSymbol(sym)&&reference.target?.symbol===sym&&
        checker.getTypeArguments(t as import("typescript").TypeReference).length===args.length&&checker.getTypeArguments(t as import("typescript").TypeReference).every((a,i)=>a===args[i]);
    };
    ctx.actualExpressionComments??=compilerComments(file);
    const clean=(t: Node)=>!ctx.actualExpressionComments!.some(c=>c.pos<t.end&&t.getStart(file)<c.end)&&
      !diagnostics.some(d=>d.start<t.end&&t.getStart(file)<d.end);
    const head=n.getChildren(file),mods=n.modifiers,formal=n.parameters[0],stmt=n.body?.statements[0],
      y=stmt&&ts.isExpressionStatement(stmt)?stmt.expression:undefined;
    if(n.parent!==file||!plain(n.name)||n.typeParameters||!n.body||mods?.length!==2||
      !token(mods[0],K.ExportKeyword,"export")||!token(mods[1],K.AsyncKeyword,"async")||
      head.length!==10||head[0]?.kind!==K.SyntaxList||head[0].getChildren(file).length!==2||
      !token(head[1],K.FunctionKeyword,"function")||head[2]!==n.asteriskToken||!token(head[2],K.AsteriskToken,"*")||
      head[3]!==n.name||!token(head[4],K.OpenParenToken,"(")||head[5]?.kind!==K.SyntaxList||
      !token(head[6],K.CloseParenToken,")")||!token(head[7],K.ColonToken,":")||head[8]!==n.type||head[9]!==n.body||
      n.parameters.length!==1||n.parameters.hasTrailingComma||!numericFormal(formal,n)||(formal.name as Identifier).text===n.name!.text||
      n.body.statements.length!==1||!y||!ts.isYieldExpression(y)||y.parent!==stmt||y.asteriskToken||!y.expression||
      y.getChildren(file).length!==2||!token(y.getChildren(file)[0],K.YieldKeyword,"yield")||!clean(n))reject(n);
    const sym=checker.getSymbolAtLocation(n.name!),mod=checker.getSymbolAtLocation(file);
    if(selected(n.name)!==n||sym!.flags!==ts.SymbolFlags.Function||!mod||checker.getExportsOfModule(mod).filter(s=>s.name===n.name!.text&&s===sym).length!==1||
      checker.resolveName(n.name!.text,n.body!,ts.SymbolFlags.Value,false)!==sym)reject(n);
    const generator=annotation(n.type,"AsyncGenerator",[[K.NumberKeyword,"number"],[K.VoidKeyword,"void"],[K.UnknownKeyword,"unknown"]],asyncLibrary),
      args=[numberType,checker.getVoidType(),checker.getUnknownType()],sig=checker.getSignatureFromDeclaration(n);
    if(!sig||sig.declaration!==n||!matches(checker.getTypeAtLocation(n.type),generator,args)||
      !matches(checker.getReturnTypeOfSignature(sig),generator,args)||checker.getTypeAtLocation(y)!==args[2]||
      checker.getTypeAtLocation(y.expression)!==numberType)reject(n);
    const own=(id: Node | undefined)=>selected(id)===formal&&checker.getTypeAtLocation(id!)===numberType;
    const operand=y.expression,awaited=ts.isAwaitExpression(operand);
    if(awaited){
      const c=operand.expression;
      if(!ts.isCallExpression(c)||c.parent!==operand||c.questionDotToken||ts.isOptionalChain(c)||c.typeArguments||
        c.arguments.hasTrailingComma||c.arguments.length!==1||!own(c.arguments[0])||!plain(c.expression)||
        operand.getChildren(file).length!==2||!token(operand.getChildren(file)[0],K.AwaitKeyword,"await"))reject(n);
      const helper=selected(c.expression),prior=helper&&scopeNames.get(helper),actual=checker.getResolvedSignature(c);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||
        helper.asteriskToken||helper.typeParameters||helper.modifiers?.length!==1||!token(helper.modifiers[0],K.AsyncKeyword,"async")||
        helper.parameters.length!==1||helper.parameters.hasTrailingComma||!numericFormal(helper.parameters[0],helper)||
        !helper.body||!clean(helper)||prior?.op!=="define"||prior.kind!=="function"||prior.modifiers.async!==true||
        prior.returns!=="number"||containsOpaque(prior)||!actual||actual.declaration!==helper||actual.parameters.length!==1||
        checker.getTypeOfSymbolAtLocation(actual.parameters[0],c)!==numberType)reject(n);
      const promise=annotation(helper.type,"Promise",[[K.NumberKeyword,"number"]],promiseLibrary);
      if(!matches(checker.getTypeAtLocation(helper.type!),promise,[numberType])||
        !matches(checker.getReturnTypeOfSignature(actual),promise,[numberType])||
        !matches(checker.getTypeAtLocation(c),promise,[numberType])||
        checker.getAwaitedType(checker.getTypeAtLocation(c))!==numberType)reject(n);
    }else if(!own(operand))reject(n);
    const before=checkpoint();
    try{
      const model=declare(n,{op:"define",kind:"function",modifiers:flags(n,["export","async"]),
        nativeAsyncGeneratorText:n.getText(file),name:identifier(n.name),params:[inputParameter(formal)],returns:returnType(typeContext,n,n.type,true)});
      const value=mark(y,{kind:"ts.yield",delegate:false,expr:awaited?nativeAwait(operand):expr(operand),text:y.getText(file)});
      model.body=[mark(stmt,{op:"ts.native_expression_statement",value,text:stmt.getText(file)})];
      if(containsOpaque(model)||!isNativeAsyncGeneratorShape(model))reject(n);
      nativeCallableNodes.add(n);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  function nativeGenerator(n: FunctionDeclaration | FunctionExpression) {
    if(ctx.forClauseDepth||!n.asteriskToken||!n.body||n.modifiers?.some(m=>m.kind===K.AsyncKeyword)||
       (n.typeParameters&&!simpleTypeParameters(n as Node & { typeParameters: readonly import("typescript").TypeParameterDeclaration[] })))reject(n,"Unsupported native generator");
    const expression=ts.isFunctionExpression(n),named=!!n.name;
    if(!expression&&!named)reject(n);
    if((named&&!uniqueBinding(n))||!n.parameters.filter(p=>p.name.getText()!=="this").map(uniqueBinding).every(Boolean)||
       duplicateDiagnostics.some(d=>d.start>=n.getStart()&&d.end<=n.end)||recoveredAmbiguousReference(n))reject(n,"Ambiguous generator binder");
    const modifiers=flags(n,expression?[]:["export"]);
    const value=declare(n,{...(expression?{kind:"ts.generator_expression",receiver:"dynamic",text:n.getText()}:{op:"define",kind:"function",modifiers,nativeGeneratorText:n.getText()}),
      ...(named?{name:identifier(n.name)}:{}),params:n.parameters.map(inputParameter),returns:returnType(typeContext, n,n.type,true)});
    nativeCallableNodes.add(n);
    if(n.typeParameters)typeParameters(n,value);
    value.body=n.body.statements.map(ctx.statement);
    return value;
  }
  function nativeYield(n: YieldExpression) {
    const owner=ts.findAncestor(n,ts.isFunctionLike);
    if(ctx.forClauseDepth||!owner||!("asteriskToken" in owner)||!owner.asteriskToken||!nativeCallableNodes.has(owner))reject(n,"Yield outside modeled generator");
    return mark(n,{kind:"ts.yield",delegate:!!n.asteriskToken,expr:n.expression?expr(n.expression):null,text:n.getText()});
  }
  function nativeCallable(n: FunctionExpression | ArrowFunction) {
    if(ctx.forClauseDepth||n.asteriskToken||n.typeParameters||!n.body)reject(n);
    const arrow=ts.isArrowFunction(n),modifiers=flags(n,["async"]);
    if(arrow&&!modifiers.async)reject(n);
    const named=!arrow&&!!n.name;
    const ordinaryParams=n.parameters.filter(p=>p.name.getText()!=="this");
    if((named&&!uniqueBinding(n))||!ordinaryParams.map(uniqueBinding).every(Boolean))reject(n,"Ambiguous native callable binder");
    if(duplicateDiagnostics.some(d=>d.start>=n.getStart()&&d.end<=n.end)||recoveredAmbiguousReference(n))reject(n,"Recovered ambiguous native callable stays opaque");
    const value=declare(n,{kind:"ts.native_callable",form:arrow?"arrow":"function",receiver:arrow?"lexical":"dynamic",
      async:!!modifiers.async,...(named?{name:identifier(n.name)}:{}),params:n.parameters.map(inputParameter),returns:returnType(typeContext, n,n.type,true),text:n.getText()});
    nativeCallableNodes.add(n);
    if(ts.isBlock(n.body))value.body=n.body.statements.map(ctx.statement);
    else value.expression=expr(n.body);
    return value;
  }
  // Only an immediate parenthesized callable invocation, optionally followed
  // by ordinary property/element/call segments. No inferred call or promise
  // target; the original spelling is authoritative and checked in full scope.
  function nativeIife(n: Expression) {
    if(ctx.forClauseDepth)return null;
    const steps=[];let base=n;
    while(ts.isPropertyAccessExpression(base)||ts.isElementAccessExpression(base)||ts.isCallExpression(base)){
      steps.unshift(base);base=base.expression;
    }
    if(!ts.isParenthesizedExpression(base)||!steps.length||!ts.isCallExpression(steps[0]))return null;
    const inner=skipParens(base);
    if(!ts.isFunctionExpression(inner)&&!(ts.isArrowFunction(inner)&&inner.modifiers?.some(m=>m.kind===K.AsyncKeyword)))return null;
    if(steps.some(s=>s.questionDotToken||("typeArguments" in s && s.typeArguments)))reject(n,"Unsupported IIFE chain stays opaque");
    const first=steps[0],callee=nativeCallable(inner);
    const call=mark(first,{kind:"ts.iife",callee,args:first.arguments.map(argument),text:first.getText()});
    if(steps.length===1)return call;
    const segments=steps.slice(1).map(s=>ts.isPropertyAccessExpression(s)?mark(s,{segment:"property",name:identifier(s.name),optional:false}):
      ts.isElementAccessExpression(s)?mark(s,{segment:"element",index:expr(s.argumentExpression),optional:false}):
      mark(s,{segment:"call",args:s.arguments.map(argument),optional:false}));
    return mark(n,{kind:"ts.iife_chain",base:call,segments,text:n.getText()});
  }
  function nativeAwait(n: AwaitExpression) {
    if(ctx.forClauseDepth)reject(n,"Await in unsupported loop header");
    return mark(n,{kind:"ts.await",expr:expr(n.expression),text:n.getText()});
  }

  function modelExpr(n: Node) {
    const grouped=strictExpression(n);if(grouped)return grouped;
    if(ts.isFunctionExpression(n)&&n.asteriskToken)return nativeGenerator(n);
    if(ts.isYieldExpression(n))return nativeYield(n);
    if(ts.isFunctionExpression(n)||(ts.isArrowFunction(n)&&n.modifiers?.some(m=>m.kind===K.AsyncKeyword)))return nativeCallable(n);
    if(ts.isCallExpression(n)||ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n)){
      const immediate=nativeIife(n);if(immediate)return immediate;
    }
    if (ts.isArrowFunction(n)) {
      // LIRA-108 (D106): type parameters `<T, U>(...) =>` are TypeScript only;
      // LIRA-109 (D107): with constraints and defaults too; modifiers keep the lambda opaque.
      if (n.modifiers || (n.typeParameters && !simpleTypeParameters(n as Node & { typeParameters: readonly import("typescript").TypeParameterDeclaration[] }))) reject(n, "Generic or modified lambda");
      const lambda = declare(n, {
        kind: "lambda", receiver: "lexical", params: n.parameters.map(inputParameter), returns: returnType(typeContext, n, n.type),
      });
      if (n.typeParameters) typeParameters(n, lambda);
      if (ts.isBlock(n.body)) lambda.body = n.body.statements.map(ctx.statement);
      else lambda.expression = expr(n.body);
      return lambda;
    }
    if (ts.isParenthesizedExpression(n)) return expr(n.expression);
    // LIRA-31 (D082): await suspends on one direct call; anything else stays opaque.
    if (ts.isAwaitExpression(n)) {
      const operand = skipParens(n.expression);
      if (ts.isCallExpression(operand)) {
        const before=checkpoint();try{
          const immediate=nativeIife(operand);if(immediate)return mark(n,{kind:"ts.await",expr:immediate,text:n.getText()});
          return mark(n,{kind:"await",expr:call(operand)});
        }catch(error){if(!(error instanceof Unsupported))throw error;rollback(before);}
      }
      return nativeAwait(n);
    }
    if (ts.isIdentifier(n) || n.kind === K.ThisKeyword) return access(n);
    // LIRA-118 (D117): a property access, element access or call keeps its
    // ordinary form when the reader models it as before; otherwise (and
    // always inside an optional chain) it is one native ts.chain.
    if (ts.isPropertyAccessExpression(n)) return ordinaryOrChain(n, () => access(n));
    if (ts.isCallExpression(n)) return ordinaryOrChain(n, () => call(n));
    if (ts.isElementAccessExpression(n)) {
      return ordinaryOrChain(n, () => {
        // LIRA-81: a nested position (grid[i][j]) indexes the inner result.
        const target = ts.isElementAccessExpression(n.expression) ? expr(n.expression) : access(n.expression);
        return mark(n, { kind: "index", target, index: expr(n.argumentExpression) });
      });
    }
    // LIRA-119 (D118): native type tests, kept as written. `typeof x` reads
    // its operand as an ordinary expression, so a name links to the
    // compiler's symbol (or stays unresolved); nothing is evaluated here.
    if (assertionNode(n)) return mark(n, { kind: ts.isAsExpression(n) ? "ts.as" : ts.isSatisfiesExpression(n) ? "ts.satisfies" : "ts.angle", expr: expr(n.expression), annotation: typeUse(n.type) });
    if (ts.isNonNullExpression(n)) return ts.isOptionalChain(n) ? chain(n) : mark(n, { kind: "ts.non_null", expr: expr(n.expression) });
    if (ts.isTypeOfExpression(n)) return mark(n, { kind: "ts.typeof", expr: expr(n.expression) });
    const nativeOp = nativeOperator(n);
    if (nativeOp) return nativeOp;
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind;
      // Do not repair TS5076 by inserting parentheses around an invalid mix.
      if ((nullish(n) && [n.left,n.right].some(logical)) || (logical(n) && [n.left,n.right].some(nullish))) reject(n, "Invalid unparenthesized nullish/logical mix");
      if (op === K.InKeyword && ts.isPrivateIdentifier(n.left)) reject(n, "Private-brand test remains authentic native text");
      if ([K.InstanceOfKeyword,K.InKeyword,K.QuestionQuestionToken].includes(op)){
        const value=mark(n, { kind: op === K.InstanceOfKeyword ? "ts.instanceof" : op === K.InKeyword ? "ts.in" : "ts.nullish", left: expr(n.left), right: expr(n.right) });
        if(op===K.InstanceOfKeyword){
          const site=predicateInstanceofSite(n,value);
          if(site){Object.assign(value,{operator:"instanceof",text:n.getText(file),barePredicateInstanceof:true});predicateInstanceofSites.set(value,site);expressionSyntaxLeaves.set(value,{operator:n.operatorToken});}
        }
        return value;
      }
    }
    if (ts.isNewExpression(n)) {
      // LIRA-174: a single explicit parenthesized as-assertion on a direct
      // constructor reference/member, with an explicit argument list. Do not
      // turn arbitrary parenthesized expressions into guessed constructors.
      if (ts.isParenthesizedExpression(n.expression) && ts.isAsExpression(n.expression.expression) && !n.typeArguments && n.arguments) {
        const assertion = n.expression.expression;
        let root = assertion.expression;
        while (ts.isPropertyAccessExpression(root) && !root.questionDotToken) root = root.expression;
        if (!ts.isIdentifier(root) && root.kind !== K.ThisKeyword && root.kind !== K.SuperKeyword) reject(n);
        const target = expr(assertion);
        if (target.kind !== "ts.as" || !["ref", "member"].includes(target.expr.kind) || containsOpaque(target)) reject(n);
        return mark(n, { kind: "ts.new", target, args: n.arguments.map(argument), parens: true });
      }
      if (!n.typeArguments && ts.isIdentifier(n.expression)) return mark(n, ref(n.expression, { kind: "construct", type: identifier(n.expression), args: (n.arguments ?? []).map(argument) }));
      if (!ts.isIdentifier(n.expression) && !ts.isPropertyAccessExpression(n.expression)) reject(n);
      return mark(n, { kind: "ts.new", target: access(n.expression), ...(n.typeArguments ? { typeArgs: n.typeArguments.map(typeUse) } : {}), args: (n.arguments ?? []).map(argument), parens: !!n.arguments });
    }
    if (ts.isArrayLiteralExpression(n)) return arrayLiteral(n);
    if (ts.isObjectLiteralExpression(n)) {
      if (!n.properties.length) return mark(n, { kind: "map", entries: [] });
      // Preserve the portable record path for simple fields. Proto setter,
      // spread or computed syntax requires a separate native-only object.
      if (n.properties.some(p => ts.isSpreadAssignment(p) || (ts.isPropertyAssignment(p) && (ts.isComputedPropertyName(p.name) || p.name.text === "__proto__"))))
        return mark(n, { kind: "ts.object", properties: n.properties.map(objectProperty) });
      // Other quoted keys and methods remain opaque outside this bounded form.
      const fields = n.properties.map(p => {
        if (ts.isShorthandPropertyAssignment(p) && !p.objectAssignmentInitializer) {
          const name=identifier(p.name);
          return {name,value:shorthandRef(p),shorthand:true};
        }
        if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name))
          return { name: identifier(p.name), value: expr(p.initializer) };
        reject(p, "Record fields are name: value or a shorthand name");
      });
      return mark(n, { kind: "record", fields });
    }
    if (ts.isStringLiteral(n)) return mark(n, { kind: "literal", type: "string", value: n.text });
    if (ts.isNumericLiteral(n) && Number.isFinite(Number(n.text)))
      return mark(n, { kind: "literal", type: "number", value: Number(n.text) });
    if ([K.TrueKeyword, K.FalseKeyword, K.NullKeyword].includes(n.kind)) {
      const value = n.kind === K.NullKeyword ? null : n.kind === K.TrueKeyword;
      return mark(n, { kind: "literal", type: value === null ? "null" : "boolean", value });
    }
    if(signedMode&&ts.isPrefixUnaryExpression(n)&&n.operator===K.MinusToken&&(ts.isNumericLiteral(n.operand)||ts.isBigIntLiteral(n.operand))){
      // The compiler's direct operand token is authoritative. Never fold to
      // a JSON number: -0, bigint, precision and radix/spelling are native.
      // Parenthesized operands intentionally remain the old shared unary.
      const operand=mark(n.operand,{text:n.operand.getText(file)});
      const value=mark(n,{kind:ts.isNumericLiteral(n.operand)?"ts.signed_number_literal":"ts.signed_bigint_literal",operator:"-",operand,text:n.getText(file)});
      expressionSyntaxLeaves.set(value,{operator:n.getFirstToken(file)});return value;
    }
    if (ts.isPrefixUnaryExpression(n) && [K.ExclamationToken, K.MinusToken].includes(n.operator))
      return mark(n, { kind: "unary", op: n.operator === K.MinusToken ? "-" : "not", expr: expr(n.operand) });
    // LIRA-83: untagged template literals keep their cooked text parts.
    if (ts.isNoSubstitutionTemplateLiteral(n)) {
      return mark(n, { kind: "template", parts: n.text ? [{ kind: "literal", type: "string", value: n.text }] : [] });
    }
    if (ts.isTemplateExpression(n)) {
      const text = (value: string) => value ? [{ kind: "literal", type: "string", value }] : [];
      const chunks = [n.head.text, ...n.templateSpans.map(span=>span.literal.text)];
      const substitutions = n.templateSpans.map(span=>expr(span.expression));
      const parts = [...text(chunks[0])];
      for (const [i, substitution] of substitutions.entries()) parts.push(substitution, ...text(chunks[i+1]));
      // Shared parts cannot distinguish literal substitutions from cooked
      // text, even when reprinting happens to keep the runtime value.
      // Preserve every direct string literal substitution, including groups.
      if(substitutions.some(p=>p.kind==="literal"&&p.type==="string"))
        return mark(n,{kind:"ts.template",chunks,parts:substitutions,text:n.getText()});
      return mark(n, { kind: "template", parts });
    }
    // LIRA-83: c ? a : b evaluates c, then exactly one branch, in both targets.
    if (ts.isConditionalExpression(n)) {
      return mark(n, { kind: "conditional", condition: expr(n.condition), then: expr(n.whenTrue), else: expr(n.whenFalse) });
    }
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.getText();
      if (op === "==" || op === "!=")
        reject(n.operatorToken, `Loose ${op} coerces its operands. Use ${op}= for Lira equality.`);
      if (!["+", "-", "*", "/", "<", ">", "<=", ">=", "===", "!==", "&&", "||"].includes(op))
        reject(n.operatorToken, `Unsupported binary operator ${op}`);
      const names: Record<string, string> = { "&&": "and", "||": "or", "===": "==", "!==": "!=" };
      return mark(n, {
        kind: "binary", op: names[op] ?? op,
        left: expr(n.left), right: expr(n.right),
      });
    }
    reject(n);
  }

  const expr = guard(modelExpr, "kind");

  return {
    expr, call, argument, access, chain, skipParens, nativeOperator, nativeAsyncGenerator,
    nativeGenerator, nativeYield, nativeIife, nativeAwait, modelExpr,
  };
}
