import type { ReaderProfile } from "./reader-profile.mts";
import { ts } from "./platform.mjs";
import { bigintToken, regexToken, isNativeInstantiationShape } from "./native-projections.mjs";
import { compilerComments } from "./ts-source-trivia.mjs";

// Native post-model projections and the bounded const instantiation site.
// Shared conversion state arrives on ctx. Read-mode flags stay on ctx.profile.
type Modeled = any;
const K = ts.SyntaxKind;
// Keep compiler guards from narrowing the loosely typed AST that arrived from the JavaScript reader.
const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface NativeProjectionContext {
  file: any;
  checker: any;
  diagnostics: readonly any[];
  source: string;
  origins: WeakMap<object, any>;
  scopeNames: Map<any, Modeled>;
  opaqueNodes: Set<any>;
  mark(n: any, value: Modeled): Modeled;
  ref(n: any, value: Modeled, symbol?: unknown): Modeled;
  checkpoint(): { refs: number; decls: number; kept: number };
  rollback(state: { refs: number; decls: number; kept: number }): void;
  expr(n: any): Modeled;
  skipParens(n: any): any;
  containsOpaque(value: unknown): boolean;
  strictIdentifier(n: any): boolean;
  expressionSyntaxLeaves: WeakMap<object, any>;
  profile: ReaderProfile;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindNativeProjections(ctx: NativeProjectionContext) {
  const {
    file, checker, diagnostics, source, origins, scopeNames, opaqueNodes,
    mark, ref, checkpoint, rollback, containsOpaque, strictIdentifier,
    expressionSyntaxLeaves, profile,
  } = ctx;
  const expr = (n: any) => ctx.expr(n);
  const skipParens = (n: any) => ctx.skipParens(n);

// LIRA-295: a value specialization never executes its target. Admit only
// this actual direct declaration site and an already-modeled earlier owner.
function nativeInstantiation(n: any, d: any, stmt: any){
  const plain=(x: any)=>!!x&&strictIdentifier(x)&&/^[A-Za-z_$][\w$]*$/.test(x.text);
  const token=(x: any, k: any, t: any)=>x?.kind===k&&x.getText(file)===t;
  if(!profile.nativeInstantiationMode||stmt.parent!==file||!nodeIs("isExpressionWithTypeArguments", n)||n.parent!==d||
    d.initializer!==n||d.type||!plain(d.name)||stmt.declarationList.declarations.length!==1||
    !token(stmt.declarationList.getFirstToken(file),K.ConstKeyword,"const")||
    stmt.modifiers?.some((t: any)=>t.kind!==K.ExportKeyword)||diagnostics.length||file.parseDiagnostics?.length||
    !plain(n.expression)||n.typeArguments?.length!==1||n.typeArguments.hasTrailingComma)return null;
  const a=n.typeArguments[0],arg=token(a,K.NumberKeyword,"number")?"number":token(a,K.StringKeyword,"string")?"string":null;
  const parts=n.getChildren(file);
  if(!arg||parts.length!==4||parts[0]!==n.expression||!token(parts[1],K.LessThanToken,"<")||
    parts[2].kind!==K.SyntaxList||parts[2].getChildren(file).length!==1||parts[2].getChildren(file)[0]!==a||
    !token(parts[3],K.GreaterThanToken,">"))return null;
  const selected=(id: any, lane: any)=>{
    if(!plain(id))return undefined;
    const symbol=checker.getSymbolAtLocation(id),decl=symbol?.declarations?.[0];
    return decl&&symbol.declarations.length===1&&checker.resolveName(id.text,id,lane,false)===symbol?decl:undefined;
  };
  const owner=selected(n.expression,ts.SymbolFlags.Value),sym=checker.getSymbolAtLocation(n.expression),
    alias=checker.getSymbolAtLocation(d.name);
  if(!owner||!nodeIs("isFunctionDeclaration", owner)||owner.parent!==file||owner.end>stmt.getStart(file)||
    sym.flags!==ts.SymbolFlags.Function||sym.valueDeclaration!==owner||selected(owner.name,ts.SymbolFlags.Value)!==owner||
    !owner.body||owner.asteriskToken||owner.modifiers?.some((t: any)=>t.kind!==K.ExportKeyword)||
    owner.typeParameters?.length!==1||owner.typeParameters.hasTrailingComma||
    owner.parameters.length!==1||owner.parameters.hasTrailingComma||
    selected(d.name,ts.SymbolFlags.Value)!==d||alias?.valueDeclaration!==d)return null;
  const t=owner.typeParameters[0],p=owner.parameters[0],ret=owner.body.statements[0],v=ret&&nodeIs("isReturnStatement", ret)?ret.expression:undefined;
  if(!plain(t.name)||t.modifiers?.length||t.constraint||t.default||!plain(p.name)||p.modifiers?.length||
    p.dotDotDotToken||p.questionToken||p.initializer||owner.body.statements.length!==1||
    !plain(v)||selected(p.name,ts.SymbolFlags.Value)!==p||selected(v,ts.SymbolFlags.Value)!==p||
    selected(t.name,ts.SymbolFlags.Type)!==t)return null;
  const typ=checker.getTypeAtLocation(t),typeSym=checker.getSymbolAtLocation(t.name),
    ownType=(x: any)=>!!x&&nodeIs("isTypeReferenceNode", x)&&!x.typeArguments&&plain(x.typeName)&&
      checker.getSymbolAtLocation(x.typeName)===typeSym&&checker.getTypeAtLocation(x)===typ;
  if(typeSym?.flags!==ts.SymbolFlags.TypeParameter||!ownType(p.type)||!ownType(owner.type)||
    checker.getTypeAtLocation(p)!==typ||checker.getTypeAtLocation(v)!==typ)return null;
  const original=checker.getSignaturesOfType(checker.getTypeAtLocation(n.expression),ts.SignatureKind.Call),
    specialized=checker.getSignaturesOfType(checker.getTypeAtLocation(n),ts.SignatureKind.Call),
    primitive=checker.getTypeAtLocation(a);
  if(original.length!==1||specialized.length!==1||original[0].declaration!==owner||
    specialized[0].declaration!==owner||original[0].typeParameters?.length!==1||original[0].typeParameters[0]!==typ||
    specialized[0].typeParameters?.length||original[0].parameters.length!==1||specialized[0].parameters.length!==1||
    checker.getReturnTypeOfSignature(original[0])!==typ||checker.getReturnTypeOfSignature(specialized[0])!==primitive||
    primitive.flags!==(arg==="number"?ts.TypeFlags.Number:ts.TypeFlags.String)||
    checker.getTypeOfSymbolAtLocation(specialized[0].parameters[0],n)!==primitive)return null;
  const prior=scopeNames.get(owner);
  if(prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||origins.get(prior)!==owner||
    prior.typeParams?.length!==1||prior.typeParams[0]!==t.name.text||prior.params?.length!==1||
    prior.params[0].name!==p.name.text||prior.params[0].type!==t.name.text||prior.returns!==t.name.text||
    prior.body?.length!==1||prior.body[0].op!=="return"||prior.body[0].value?.kind!=="ref"||
    prior.body[0].value.name!==p.name.text)return null;
  ctx.actualExpressionComments??=compilerComments(file);
  if(ctx.actualExpressionComments.some((c: any)=>c.pos<stmt.end&&stmt.getStart(file)<c.end||
    c.pos<owner.end&&owner.getStart(file)<c.end))return null;
  const model={kind:"ts.instantiation",target:{kind:"ref",name:n.expression.text},typeArg:arg,text:n.getText(file)};
  if(!isNativeInstantiationShape(model))return null;
  ref(n.expression,model.target,sym);return mark(n,model);
}

// have survived modeling. Keep the existing opaque boundary otherwise.
function ordinaryNumericFunctions(body: any) {
  const ordinary = new Map();
  for (const model of body) {
    if (model.op !== "define" || model.kind !== "function" || model.params?.length !== 1) continue;
    const fn = origins.get(model);
    if (!fn || !nodeIs("isFunctionDeclaration", fn) || fn.parent !== file || !fn.body ||
        !fn.name || !strictIdentifier(fn.name) || fn.typeParameters || fn.asteriskToken ||
        fn.modifiers?.some((m: any) => m.kind !== K.ExportKeyword) ||
        diagnostics.some((d: any) => d.start < fn.end && d.end >= fn.getStart(file))) continue;
    const p = fn.parameters[0];
    if (!p || p.type?.kind !== K.NumberKeyword || !strictIdentifier(p.name) || p.name.text === "this" ||
        p.modifiers || p.questionToken || p.dotDotDotToken || p.initializer ||
        scopeNames.get(p) !== model.params[0] || scopeNames.get(fn) !== model) continue;
    const symbol = checker.getSymbolAtLocation(fn.name), formal = checker.getSymbolAtLocation(p.name);
    if (symbol?.declarations?.length !== 1 || symbol.valueDeclaration !== fn ||
        formal?.declarations?.length !== 1 || formal.valueDeclaration !== p) continue;
    ordinary.set(symbol, { fn, model, formal, clean: !containsOpaque(model) });
  }
  return ordinary;
}
function projectVoidReturns(body: any) {
  if (!body.some((m: any) => m.kind === "function" && m.body?.[0]?.value?.syntax === "VoidExpression")) return;
  const ordinary = ordinaryNumericFunctions(body);
  for (const { fn, model, formal } of ordinary.values()) {
    if (model.body.length !== 1 || model.body[0].op !== "return") continue;
    const ret = model.body[0], n = origins.get(ret.value);
    if (!n || !nodeIs("isVoidExpression", n) || ret.value.kind !== "opaque" ||
        origins.get(ret) !== fn.body.statements[0] || skipParens(fn.body.statements[0].expression) !== n ||
        containsOpaque({ ...model, body: [] })) continue;
    const operand = n.expression;
    let arg = operand;
    if (nodeIs("isCallExpression", operand)) {
      if (!strictIdentifier(operand.expression) || operand.typeArguments || operand.questionDotToken ||
          operand.arguments.length !== 1 || operand.arguments.hasTrailingComma) continue;
      const helper = ordinary.get(checker.getSymbolAtLocation(operand.expression));
      if (!helper || helper.fn === fn || !helper.clean ||
          checker.getResolvedSignature(operand)?.declaration !== helper.fn) continue;
      arg = operand.arguments[0];
    }
    if (!strictIdentifier(arg) || checker.getSymbolAtLocation(arg) !== formal) continue;
    const text = n.getText(file);
    if (text !== "void " + (arg === operand ? arg.text : operand.expression.text + "(" + arg.text + ")")) continue;

    // Use the ordinary expression recorder for real child spans and links.
    const prior = checkpoint(), child = expr(operand);
    if (origins.get(child) !== operand || containsOpaque(child) ||
        (arg === operand ? child.kind !== "ref" :
          child.kind !== "call" || origins.get(child.callee) !== operand.expression || origins.get(child.args[0]) !== arg)) {
      rollback(prior);
      continue;
    }
    opaqueNodes.delete(n);
    ret.value = mark(n, { kind: "ts.void", expr: child, text });
  }
}

// Exact native literal token in a surviving ordinary
// function. Separate literal modes share only the actual owner proof.
function projectLiteralReturns(body: any, select: any, shape: any) {
  for (const model of body) {
    if(model.op!=="define"||model.kind!=="function"||model.params?.length!==0||model.body?.length!==1||model.body[0].op!=="return"||model.returns!==null)continue;
    const fn=origins.get(model),ret=model.body[0],n=origins.get(ret.value);
    if(!fn||!nodeIs("isFunctionDeclaration", fn)||fn.parent!==file||!fn.name||!strictIdentifier(fn.name)||fn.type||fn.typeParameters||fn.asteriskToken||
      fn.modifiers?.some((t: any)=>t.kind!==K.ExportKeyword)||fn.parameters.length!==0||fn.body?.statements.length!==1||
      containsOpaque({...model,body:[]})||!n||!select(n)||ret.value.kind!=="opaque"||
      diagnostics.some((d: any)=>d.start<fn.end&&d.end>=fn.getStart(file))||file.parseDiagnostics?.length)continue;
    const symbol=checker.getSymbolAtLocation(fn.name),st=fn.body.statements[0],outer=st.expression;
    if(symbol?.declarations?.length!==1||symbol.valueDeclaration!==fn||scopeNames.get(fn)!==model||!nodeIs("isReturnStatement", st)||origins.get(ret)!==st)continue;
    const grouped=outer!==n;
    const text=n.getText(file);
    const value=shape(text);
    if(!value||(!grouped&&n.parent!==st))continue;
    if(grouped&&(!nodeIs("isParenthesizedExpression", outer)||outer.expression!==n||n.parent!==outer||outer.parent!==st||
      outer.getText(file)!=="("+text+")"))continue;
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c: any)=>c.pos<fn.end&&fn.getStart(file)<c.end))continue;
    opaqueNodes.delete(n);
    ret.value=mark(n,{...value,text,...(grouped?{grouped:true}:{})});
  }
}
function regexShape(text: any) {
  const parts=regexToken(text);
  return parts?{kind:"ts.regex_literal",...parts}:null;
}
// Existing #117: only one exported unannotated top-level const, with
// a direct compiler regexp token (or one exact authored group).
function projectRegexInitializers(body: any) {
  for(const m of body){
    if(m.op!=="define"||m.kind!=="constant"||m.type!==undefined||m.modifiers?.export!==true||m.init?.kind!=="opaque"||containsOpaque({...m,init:null}))continue;
    const st=origins.get(m),n=origins.get(m.init);
    if(!st||!nodeIs("isVariableStatement", st)||st.parent!==file||st.modifiers?.length!==1||st.modifiers[0].kind!==K.ExportKeyword||
      !(st.declarationList.flags&ts.NodeFlags.Const)||st.declarationList.declarations.length!==1||!n||!nodeIs("isRegularExpressionLiteral", n)||
      diagnostics.some((d: any)=>d.start<st.end&&d.end>=st.getStart(file))||file.parseDiagnostics?.length)continue;
    const d=st.declarationList.declarations[0],outer=d.initializer;
    if(d.type||d.exclamationToken||!strictIdentifier(d.name)||scopeNames.get(d)!==m||!outer||outer.parent!==d)continue;
    const symbol=checker.getSymbolAtLocation(d.name);
    if(symbol?.declarations?.length!==1||symbol.valueDeclaration!==d)continue;
    const text=n.getText(file),value=regexShape(text),grouped=outer!==n;
    if(!value||(!grouped&&n.parent!==d))continue;
    if(grouped&&(!nodeIs("isParenthesizedExpression", outer)||outer.expression!==n||n.parent!==outer||outer.getText(file)!=="("+text+")"))continue;
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c: any)=>c.pos<st.end&&st.getStart(file)<c.end))continue;
    opaqueNodes.delete(n);
    m.init=mark(n,{...value,text,...(grouped?{grouped:true}:{})});
  }
}
// LIRA-316: exactly one explicitly grouped binary comma in a complete
// ordinary return. The left call executes even though its result is discarded.
function projectCommaReturns(body: any) {
  if (!body.some((m: any) => m.kind === "function" && m.body?.[0]?.value?.syntax === "BinaryExpression.CommaToken")) return;
  const ordinary = ordinaryNumericFunctions(body);
  for (const { fn, model, formal } of ordinary.values()) {
    if (model.body.length !== 1 || model.body[0].op !== "return") continue;
    const ret = model.body[0], n = origins.get(ret.value), statement=fn.body.statements[0], grouped=statement?.expression;
    if (!n || !nodeIs("isBinaryExpression", n) || n.operatorToken.kind !== K.CommaToken || ret.value.kind !== "opaque" ||
        origins.get(ret) !== statement || !grouped || !nodeIs("isParenthesizedExpression", grouped) || grouped.expression !== n ||
        containsOpaque({ ...model, body: [] })) continue;
    const {left,right,operatorToken}=n;
    if (!nodeIs("isCallExpression", left) || !strictIdentifier(left.expression) || left.typeArguments || left.questionDotToken ||
        left.arguments.length !== 1 || left.arguments.hasTrailingComma || !strictIdentifier(right) || checker.getSymbolAtLocation(right) !== formal) continue;
    const helper=ordinary.get(checker.getSymbolAtLocation(left.expression)),arg=left.arguments[0];
    if (!helper || helper.fn === fn || helper.fn.end > fn.getStart(file) || !helper.clean ||
        checker.getResolvedSignature(left)?.declaration !== helper.fn || !strictIdentifier(arg) || checker.getSymbolAtLocation(arg) !== formal) continue;
    if (left.getText(file) !== left.expression.text + "(" + arg.text + ")" || operatorToken.getText(file) !== "," ||
        !/^[ \t]*$/.test(source.slice(left.end,operatorToken.getStart(file))) ||
        !/^[ \t]*$/.test(source.slice(operatorToken.end,right.getStart(file))) ||
        !/^[ \t]*$/.test(source.slice(grouped.getStart(file)+1,n.getStart(file))) ||
        !/^[ \t]*$/.test(source.slice(n.end,grouped.end-1))) continue;
    const prior=checkpoint(),l=expr(left),r=expr(right);
    if (origins.get(l)!==left || origins.get(r)!==right || containsOpaque(l) || containsOpaque(r) ||
        l.kind!=="call" || origins.get(l.callee)!==left.expression || origins.get(l.args[0])!==arg || r.kind!=="ref") {
      rollback(prior);continue;
    }
    opaqueNodes.delete(n);
    ret.value=mark(n,{kind:"ts.comma",left:l,right:r,operator:",",text:n.getText(file)});
    expressionSyntaxLeaves.set(ret.value,{operator:operatorToken});
  }
}

// LIRA-312: upgrade just the surviving opaque slot. Do not declare a
// parameter or rebuild links: the receiver is owned by the function.
function typedReceiverSlot(owner: any) {
  if (owner.op !== "define" || owner.kind !== "function" || owner.params?.[0]?.kind !== "opaque") return;
  const fn = origins.get(owner);
  if (!fn || !nodeIs("isFunctionDeclaration", fn) || fn.parent !== file || !fn.name || !fn.body ||
      fn.typeParameters || fn.asteriskToken || fn.modifiers?.some((m: any) => m.kind !== K.ExportKeyword) ||
      fn.parameters.length !== 2 || fn.parameters.hasTrailingComma ||
      diagnostics.some((d: any) => d.start < fn.end && d.end >= fn.getStart(file))) return;
  const [p, arg] = fn.parameters;
  const ref = p.type;
  if (!strictIdentifier(p.name) || ts.identifierToKeywordKind(p.name) !== K.ThisKeyword ||
      !ref || !nodeIs("isTypeReferenceNode", ref) || !strictIdentifier(ref.typeName) || ref.typeArguments ||
      !strictIdentifier(arg.name) || arg.type?.kind !== K.NumberKeyword ||
      fn.parameters.some((x: any) => x.modifiers || x.questionToken || x.dotDotDotToken || x.initializer) ||
      origins.get(owner.params[0]) !== p || origins.get(owner.params[1]) !== arg ||
      containsOpaque({ ...owner, params: owner.params.slice(1) })) return;
  const text = p.getText(file);
  if (text !== "this:" + ref.typeName.text && text !== "this: " + ref.typeName.text) return;
  if (source.slice(p.pos, p.getStart(file)).trim() || source.slice(p.end, arg.getStart(file)).trim() !== ",") return;

  const unique = (node: any) => {
    const symbol = checker.getSymbolAtLocation(node.name);
    return symbol?.declarations?.length === 1 && symbol.declarations[0] === node ? symbol : undefined;
  };
  const receiver = checker.getSymbolAtLocation(ref.typeName);
  const decl = receiver?.declarations?.[0];
  if (!decl || !nodeIs("isInterfaceDeclaration", decl) || decl.parent !== file || unique(decl) !== receiver ||
      decl.typeParameters || decl.heritageClauses || decl.modifiers?.some((m: any) => m.kind !== K.ExportKeyword) ||
      decl.members.length !== 1 || !nodeIs("isPropertySignature", decl.members[0]) ||
      !strictIdentifier(decl.members[0].name) || decl.members[0].questionToken || decl.members[0].modifiers ||
      decl.members[0].type?.kind !== K.NumberKeyword || checker.getTypeAtLocation(ref).symbol !== receiver) return;
  const signature = checker.getSignatureFromDeclaration(fn);
  if (!unique(fn) || signature?.declaration !== fn || !signature.thisParameter ||
      signature.thisParameter !== unique(p) || signature.parameters.length !== 1 ||
      signature.parameters[0] !== unique(arg)) return;
  return { kind: "ts.this_parameter", type: ref.typeName.text, text };
}

  function apply(ir: Modeled) {
  if (profile.typedReceivers) {
    // A discarded comment in a sibling can otherwise turn a historically
    // opaque parameter into an eligible one on reprint. Upgrade atomically.
    const owners = ir.body.filter((o: any) => o.kind === "function" &&
      origins.get(o)?.parameters?.[0]?.name?.text === "this");
    const slots = owners.map(typedReceiverSlot);
    if (slots.every(Boolean)) owners.forEach((owner: any, i: any) => {
      const p = origins.get(owner.params[0]);
      owner.params[0] = mark(p, slots[i]);
      opaqueNodes.delete(p);
    });
  }
  if (profile.nativeVoid) projectVoidReturns(ir.body);
  if (profile.nativeComma) projectCommaReturns(ir.body);
  if (profile.nativeBigint) projectLiteralReturns(ir.body,(n: any)=>nodeIs("isBigIntLiteral", n),(text: any)=>bigintToken(text)?{kind:"ts.bigint_literal"}:null);
  if (profile.nativeRegex) {projectLiteralReturns(ir.body,(n: any)=>nodeIs("isRegularExpressionLiteral", n),regexShape);projectRegexInitializers(ir.body);}
  }
  return { nativeInstantiation, applyNativeProjections: apply };
}
