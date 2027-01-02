import { ts } from "./platform.mjs";
import { compilerComments, moduleMarker } from "./ts-source-trivia.mjs";
import { TriviaRefusal } from "./ts-trivia-preserve.mts";

// Strict primitive expression-site proofs. Shared conversion state arrives on ctx.
type NodeLike = any;

// Keep compiler guards from narrowing the loosely typed AST that arrived from the JavaScript reader.
const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictPrimitiveSiteContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  source: string;
  origins: WeakMap<object, any>;
  scopeNames: Map<any, any>;
  mark(n: NodeLike, value: any): any;
  containsOpaque(value: unknown): boolean;
  diagnosedName(id: NodeLike): boolean;
  strictIdentifier(n: NodeLike): boolean;
  strictOperator(n: NodeLike): boolean;
  strictPrefix(n: NodeLike): boolean;
  expressionSyntaxLeaves: WeakMap<object, any>;
  topLevelBinaryInitializerMode: boolean;
  topLevelConditionalInitializerMode: boolean;
  topLevelUnaryInitializerMode: boolean;
  rawTemplateMode: boolean;
  ordinaryBlockArrowMode: boolean;
  ordinaryExpressionArrowBodyMode: boolean;
  ordinaryExpressionArrowMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictPrimitiveSites(ctx: StrictPrimitiveSiteContext) {
  const {
    K, file, checker, diagnostics, source, origins, scopeNames, mark, containsOpaque, diagnosedName,
    strictIdentifier, strictOperator, strictPrefix, expressionSyntaxLeaves,
    topLevelBinaryInitializerMode, topLevelConditionalInitializerMode, topLevelUnaryInitializerMode,
    rawTemplateMode, ordinaryBlockArrowMode, ordinaryExpressionArrowBodyMode, ordinaryExpressionArrowMode,
  } = ctx;
function strictPrimitiveExpressionSites(ir: any): any{
  if(!topLevelBinaryInitializerMode&&!topLevelConditionalInitializerMode&&!topLevelUnaryInitializerMode&&!rawTemplateMode&&!ordinaryBlockArrowMode&&!ordinaryExpressionArrowBodyMode)return {initializers:false,conditionalInitializers:false,unaryInitializers:false,rawTemplates:false,blockArrows:false,arrowBodies:false,bareArrows:false};
  ctx.actualExpressionComments ??=compilerComments(file);
  const dx=(n: any) =>diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end);
  // Existing native trivia gates own leading and same-line trailing
  // comments. This packet is deliberately comment-free at the declaration,
  // including the historical raw-AST refusal with an actual file head.
  const reserved=moduleMarker(source)?.[0].length??0;
  const commented=(n: any) =>ctx.actualExpressionComments!.some((c: any) =>!(c.pos===0&&c.end<=reserved)&&(c.pos<n.end&&n.getFullStart()<c.end||c.pos>=n.end&&file.getLineAndCharacterOfPosition(c.pos).line===file.getLineAndCharacterOfPosition(n.end).line&&/^[^\S\r\n\u2028\u2029]*$/u.test(source.slice(n.end,c.pos))));
  const real=(n: any, k: any, spell: any) =>n?.kind===k&&n.getText(file)===spell;
  function selected(id: any, d: any): any{
    if(!id||!d||!strictIdentifier(id)||diagnosedName(id))return false;
    const sym=checker.getSymbolAtLocation(id);
    return sym?.valueDeclaration===d&&sym.declarations?.length===1&&sym.declarations[0]===d&&checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===sym;
  }
  function primitive(n: any): any{
    const f=checker.getTypeAtLocation(n).flags;
    if(f&ts.TypeFlags.NumberLike)return "number";
    if(f&ts.TypeFlags.StringLike)return "string";
    if(f&ts.TypeFlags.BooleanLike)return "boolean";
    if(f&ts.TypeFlags.Null)return "null";
    return null;
  }
  function declaration(st: any, m: any, allowAnnotation: any, arrowOwner: any =false, conditionalOwner: any =false): any{
    const list=st?.declarationList,d=list?.declarations?.[0];
    if(!st||!nodeIs("isVariableStatement", st)||st.parent!==file||st.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||d.exclamationToken||!d.initializer||d.initializer.parent!==d||m?.op!=="define"||m.kind!=="constant"||m.name!==(d.name).text||origins.get(m)!==st||scopeNames.get(d)!==m||!m.init||containsOpaque(m)||dx(st)||commented(st)||!arrowOwner&&!conditionalOwner&&(!primitive(d.name)||!primitive(d.initializer)))return null;
    const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file),off=st.modifiers?.length?1:0;
    if(sc.length!==off+2||sc[off]!==list||!real(sc[off+1],K.SemicolonToken,";")||sc[off+1].end!==st.end||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc[0]!==d.name)return null;
    if(d.type){
      const kinds: any={number:K.NumberKeyword,string:K.StringKeyword,boolean:K.BooleanKeyword};
      if(!allowAnnotation||!real(d.type,kinds[primitive(d.name)],primitive(d.name))||m.type!==primitive(d.name)||primitive(d.name)!==primitive(d.initializer)||dc.length!==5||!real(dc[1],K.ColonToken,":")||dc[2]!==d.type||!real(dc[3],K.EqualsToken,"=")||dc[4]!==d.initializer)return null;
    }else if(m.type!==undefined||dc.length!==3||!real(dc[1],K.EqualsToken,"=")||dc[2]!==d.initializer)return null;
    return d;
  }
  const proven=new WeakMap();
  function dependency(id: any, seen: any): any{
    const d=checker.getSymbolAtLocation(id)?.valueDeclaration;
    if(!d||!nodeIs("isVariableDeclaration", d)||!selected(id,d)||!selected(d.name,d)||d.end>=id.getStart(file)||seen.has(d))return false;
    if(proven.has(d))return proven.get(d);
    const st=d.parent?.parent,m=scopeNames.get(d);
    if(!ir.body.includes(m)||declaration(st,m,true)!==d)return false;
    const verified=!!proof(d.initializer,m.init,new Set([...seen,d]));
    proven.set(d,verified);return verified;
  }
  const sharedOp=(op: any) =>(({"&&":"and","||":"or","===":"==","!==":"!="}) as any)[op]??op;
  function proof(n: any, m: any, seen: any, formals: any =null): any{
    if(!n||!m||dx(n)||!primitive(n))return null;
    if(nodeIs("isParenthesizedExpression", n)){
      const c=n.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==n.expression||n.expression.parent!==n||!real(c[2],K.CloseParenToken,")"))return null;
      const inner=proof(n.expression,m,seen,formals);if(!inner)return null;
      // Every shared binary prints exactly one group. An actual single
      // group around every binary and none around leaves is the old shape.
      return {n,m,inner,hasBinary:inner.hasBinary,oldExact:!!inner.left&&inner.left.oldExact&&inner.right.oldExact};
    }
    if(origins.get(m)!==n)return null;
    if(strictOperator(n)){
      const op=n.operatorToken.getText(file),c=n.getChildren(file);
      if(formals&&["===","!=="].includes(op)||m.kind!=="binary"||m.op!==sharedOp(op)||c.length!==3||c[0]!==n.left||c[1]!==n.operatorToken||c[2]!==n.right||n.left.parent!==n||n.right.parent!==n||n.operatorToken.parent!==n)return null;
      const left=proof(n.left,m.left,seen,formals),right=proof(n.right,m.right,seen,formals);
      if(!left||!right)return null;
      // Conservative pure primitive operations, not a new coercion lane.
      const lt=primitive(n.left),rt=primitive(n.right);
      if(["-","*","/"].includes(op)&&(lt!=="number"||rt!=="number")||op==="+"&&(lt!==rt||!["number","string"].includes(lt))||["<",">","<=",">="].includes(op)&&(lt!==rt||!["number","string"].includes(lt))||["&&","||"].includes(op)&&(lt!=="boolean"||rt!=="boolean"))return null;
      return {n,m,left,right,hasBinary:true,oldExact:false};
    }
    if(nodeIs("isIdentifier", n)){
      const actual=checker.getSymbolAtLocation(n)?.valueDeclaration;
      if(m.kind!=="ref"||m.name!==n.text||!(formals?.has(actual)?selected(n,actual):dependency(n,seen)))return null;
    }else if(nodeIs("isNumericLiteral", n)){
      if(m.kind!=="literal"||m.type!=="number"||!Number.isFinite(m.value)||m.value!==Number(n.text)||String(m.value)!==n.getText(file))return null;
    }else if(nodeIs("isStringLiteral", n)){
      if(m.kind!=="literal"||m.type!=="string"||m.value!==n.text||JSON.stringify(m.value)!==n.getText(file))return null;
    }else if([K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.kind)){
      const v=n.kind===K.NullKeyword?null:n.kind===K.TrueKeyword;
      if(m.kind!=="literal"||m.type!==(v===null?"null":"boolean")||m.value!==v||n.getText(file)!==String(v))return null;
    }else return null;
    return {n,m,oldExact:true,hasBinary:false};
  }
  // LIRA-196 packet2: the ordinary arrow owner is separate, but the
  // exact recursive primitive binary proof above is shared. Inferred type
  // predicates and the earlier fully legacy-exact bodies are not this lane.
  function arrowSite(m: any): any{
    const st=origins.get(m),d=declaration(st,m,false,true),root=d?.initializer,lambda=m.init;
    if(!root||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||lambda.returns!==null||!lambda.expression||containsOpaque(lambda))return null;
    const bare=nodeIs("isArrowFunction", root),arrow=bare?root:nodeIs("isParenthesizedExpression", root)?root.expression:null;
    if(!arrow||!nodeIs("isArrowFunction", arrow)||bare&&!ordinaryExpressionArrowMode||arrow.modifiers?.length||arrow.typeParameters||arrow.type||nodeIs("isBlock", arrow.body)||arrow.body.parent!==arrow||origins.get(lambda)!==arrow||lambda.params?.length!==arrow.parameters.length||arrow.parameters.hasTrailingComma||checker.getContextualType(arrow)!==undefined)return null;
    if(!bare){const c=root.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==arrow||arrow.parent!==root||!real(c[2],K.CloseParenToken,")"))return null;}
    const ac=arrow.getChildren(file),params=arrow.parameters,parts=ac[1]?.getChildren(file);
    if(ac.length!==5||!real(ac[0],K.OpenParenToken,"(")||ac[0].end!==params.pos||ac[1].kind!==K.SyntaxList||ac[1].pos!==params.pos||ac[1].end!==params.end||parts.length!==Math.max(0,params.length*2-1)||!parts.every((x: any, i: any) =>i%2?real(x,K.CommaToken,","):x===params[i/2])||!real(ac[2],K.CloseParenToken,")")||ac[3]!==arrow.equalsGreaterThanToken||!real(ac[3],K.EqualsGreaterThanToken,"=>")||ac[4]!==arrow.body)return null;
    const kinds: any={number:K.NumberKeyword,string:K.StringKeyword,boolean:K.BooleanKeyword};
    for(const [i,p]of params.entries()){
      const mp=lambda.params[i],c=p.getChildren(file),type=primitive(p.name);
      if(p.parent!==arrow||!selected(p.name,p)||(p.name).text==="this"||p.modifiers?.length||p.questionToken||p.dotDotDotToken||p.initializer||!p.type||!type||!real(p.type,kinds[type],type)||mp?.name!==(p.name).text||mp.type!==type||origins.get(mp)!==p||c.length!==3||c[0]!==p.name||!real(c[1],K.ColonToken,":")||c[2]!==p.type)return null;
    }
    if(new Set(params.map((p: any) =>(p.name).text)).size!==params.length)return null;
    const sig=checker.getSignatureFromDeclaration(arrow);
    if(sig?.declaration!==arrow||sig.parameters.length!==params.length||sig.parameters.some((p: any, i: any) =>p.valueDeclaration!==params[i])||checker.getTypePredicateOfSignature(sig)!==undefined)return null;
    const tree=proof(arrow.body,lambda.expression,new Set([d]),new Set(params));
    return tree?.hasBinary&&!tree.oldExact?{m,d,tree,lambda,arrow,bare}:null;
  }
  // LIRA-211 packet2: a conditional result may be a genuine homogeneous
  // compiler literal union. This separate domain proof never broadens the
  // existing binary/arrow primitive classifier or dependency grammar.
  function homogeneous(n: any): any{
    const type=checker.getTypeAtLocation(n);
    function domain(t: any): any{
      if(t.isUnion()){
        const parts=t.types.map(domain),first=parts[0];
        return first&&parts.every((x: any) =>x===first)?first:null;
      }
      if(t.flags&(ts.TypeFlags.Number|ts.TypeFlags.NumberLiteral))return "number";
      if(t.flags&(ts.TypeFlags.String|ts.TypeFlags.StringLiteral))return "string";
      if(t.flags&(ts.TypeFlags.Boolean|ts.TypeFlags.BooleanLiteral))return "boolean";
      return null;
    }
    return domain(type);
  }
  function conditionalProof(n: any, m: any, seen: any): any{
    if(!n||!m||dx(n))return null;
    const result=homogeneous(n);if(!result)return null;
    if(nodeIs("isParenthesizedExpression", n)){
      const c=n.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==n.expression||n.expression.parent!==n||!real(c[2],K.CloseParenToken,")"))return null;
      const inner=conditionalProof(n.expression,m,seen);if(!inner||homogeneous(n.expression)!==result)return null;
      // The shared writer synthesizes exactly one outer group for every
      // binary or conditional. Do not mark the fully authored old shape.
      const oldExact=inner.condition?inner.condition.oldExact&&inner.yes.oldExact&&inner.no.oldExact:!!inner.left&&inner.left.oldExact&&inner.right.oldExact;
      return {n,m,inner,oldExact};
    }
    if(nodeIs("isConditionalExpression", n)){
      const c=n.getChildren(file);
      if(origins.get(m)!==n||m.kind!=="conditional"||c.length!==5||c[0]!==n.condition||c[1]!==n.questionToken||!real(c[1],K.QuestionToken,"?")||c[2]!==n.whenTrue||c[3]!==n.colonToken||!real(c[3],K.ColonToken,":")||c[4]!==n.whenFalse||[n.condition,n.questionToken,n.whenTrue,n.colonToken,n.whenFalse].some((x) =>x.parent!==n)||homogeneous(n.condition)!=="boolean"||homogeneous(n.whenTrue)!==result||homogeneous(n.whenFalse)!==result)return null;
      const condition=conditionalProof(n.condition,m.condition,seen),yes=conditionalProof(n.whenTrue,m.then,seen),no=conditionalProof(n.whenFalse,m.else,seen);
      return condition&&yes&&no?{n,m,condition,yes,no,oldExact:false}:null;
    }
    // Condition/branch binary islands must pass the unchanged finite
    // primitive proof (including its original dependency and operator
    // checks), never a conditional-as-binary operand or a null operand.
    const tree=proof(n,m,seen);
    const nonNull=(t: any): any =>!!t&&!!homogeneous(t.n)&&(!t.inner||nonNull(t.inner))&&(!t.left||nonNull(t.left)&&nonNull(t.right));
    return nonNull(tree)?tree:null;
  }
  function conditionalSite(m: any): any{
    const d=declaration(origins.get(m),m,false,false,true);if(!d)return null;
    let root=d.initializer;while(nodeIs("isParenthesizedExpression", root))root=root.expression;
    if(!nodeIs("isConditionalExpression", root)||!homogeneous(d.name)||homogeneous(d.name)!==homogeneous(d.initializer))return null;
    const tree=conditionalProof(d.initializer,m.init,new Set([d]));
    return tree&&!tree.oldExact?{m,d,tree}:null;
  }
  // LIRA-211 packet3: a shared unary writer wraps its operand, not
  // the entire expression. Keep exact authored legacy operand groups
  // unmarked, and prove only this ordinary root family before projection.
  function unaryProof(n: any, m: any, seen: any): any{
    if(!n||!m||dx(n)||!homogeneous(n))return null;
    if(nodeIs("isParenthesizedExpression", n)){
      const c=n.getChildren(file);if(c.length!==3||!real(c[0],K.OpenParenToken,"(")||c[1]!==n.expression||n.expression.parent!==n||!real(c[2],K.CloseParenToken,")"))return null;
      const inner=unaryProof(n.expression,m,seen);if(!inner||homogeneous(n.expression)!==homogeneous(n))return null;
      return {n,m,inner,oldExact:!!inner.left&&inner.left.oldExact&&inner.right.oldExact};
    }
    if(strictPrefix(n)){
      const c=n.getChildren(file),token=n.getFirstToken(file),minus=n.operator===K.MinusToken,domain=minus?"number":"boolean";
      if(minus&&(nodeIs("isNumericLiteral", n.operand)||nodeIs("isBigIntLiteral", n.operand))||origins.get(m)!==n||m.kind!=="unary"||m.op!==(minus?"-":"not")||c.length!==2||c[0]!==token||!real(token,n.operator,minus?"-":"!")||c[1]!==n.operand||n.operand.parent!==n||homogeneous(n.operand)!==domain||homogeneous(n)!==domain)return null;
      const operand=unaryProof(n.operand,m.expr,seen);
      if(!operand)return null;
      // The extra operand group is legacy-exact only when its child
      // itself has exactly the old emitted form (including inner groups).
      return {n,m,operand,oldExact:!!operand.inner&&operand.inner.oldExact};
    }
    const tree=proof(n,m,seen);
    const nonNull=(t: any): any =>!!t&&!!homogeneous(t.n)&&(!t.inner||nonNull(t.inner))&&(!t.left||nonNull(t.left)&&nonNull(t.right));
    return nonNull(tree)?tree:null;
  }
  function unarySite(m: any): any{
    const d=declaration(origins.get(m),m,false);if(!d)return null;
    let root=d.initializer;while(nodeIs("isParenthesizedExpression", root))root=root.expression;
    if(!strictPrefix(root)||!homogeneous(d.name)||homogeneous(d.name)!==homogeneous(d.initializer))return null;
    const tree=unaryProof(d.initializer,m.init,new Set([d]));
    return tree&&!tree.oldExact?{m,d,tree}:null;
  }
  // LIRA-212: only the old shared template's raw lexical token mismatch.
  // No new template/dependency grammar or arbitrary native text lane.
  function templateSite(m: any): any{
    const d=declaration(origins.get(m),m,false),n=d?.initializer,v=m.init;
    if(!n||v?.kind!=="template"||origins.get(v)!==n||!Array.isArray(v.parts)||primitive(d.name)!=="string"||primitive(n)!=="string")return null;
    const noSub=nodeIs("isNoSubstitutionTemplateLiteral", n);
    if(!noSub&&!nodeIs("isTemplateExpression", n))return null;
    const spansList=noSub?[]:n.templateSpans,tokens=noSub?[n]:[n.head,...spansList.map((s: any) =>s.literal)],chunks=[],rawTokens=[],parts=[],leaves: any={};
    if(!noSub&&(!spansList.length||n.head.parent!==n||n.getChildren(file).length!==2||n.getChildren(file)[0]!==n.head||n.getChildren(file)[1].kind!==K.SyntaxList||!n.getChildren(file)[1].getChildren(file).every((s: any, i: any) =>s===spansList[i])||n.getChildren(file)[1].getChildren(file).length!==spansList.length))return null;
    const tick=String.fromCharCode(96),interpolation="$"+"{";
    let mismatch=false,at=0;
    for(const [i,t]of tokens.entries()){
      const first=i===0,last=i===tokens.length-1,open=first?tick:"}",close=last?tick:interpolation,kind=noSub?K.NoSubstitutionTemplateLiteral:first?K.TemplateHead:last?K.TemplateTail:K.TemplateMiddle;
      if(t.kind!==kind||typeof t.rawText!=="string"||typeof t.text!=="string"||t.getText(file)!==open+t.rawText+close||t.templateFlags&(ts as any).TokenFlags.ContainsInvalidEscape||dx(t))return null;
      if(i>0){
        const s=spansList[i-1],e=s.expression,c=s.getChildren(file),part=v.parts[at++];
        if(s.parent!==n||t.parent!==s||e.parent!==s||c.length!==2||c[0]!==e||c[1]!==t||!(nodeIs("isIdentifier", e)||nodeIs("isNumericLiteral", e)||[K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(e.kind))||!proof(e,part,new Set([d])))return null;
        parts.push(part);
      }
      if(t.text){
        const chunk=v.parts[at++];if(chunk?.kind!=="literal"||chunk.type!=="string"||chunk.value!==t.text)return null;
      }
      chunks.push(t.text);rawTokens.push(t.getText(file));leaves["rawTokens/"+i]=t;
      // Exact unchanged old shared template escaping, only compare actual
      // raw chunk spelling (substitution leaves are canonical by proof).
      const legacy=t.text.replace(/[\\`]|\$\{|\r/g,(m: any) =>m==="\r"?"\\r":"\\"+m);
      mismatch||=legacy!==t.rawText;
    }
    if(at!==v.parts.length||!mismatch)return null;
    return {m,d,n,v,chunks,parts,rawTokens,leaves};
  }
  // LIRA-256: prove an ordinary direct lexical block arrow only when
  // all existing statement and expression spellings already survive.
  // The independently branded writer removes only the outer wrapper.
  function blockArrowSite(m: any): any{
    const d=declaration(origins.get(m),m,false,true),arrow=d?.initializer,lambda=m.init;
    if(!arrow||!nodeIs("isArrowFunction", arrow)||arrow.modifiers?.length||arrow.typeParameters||arrow.parameters.hasTrailingComma||!nodeIs("isBlock", arrow.body)||arrow.body.parent!==arrow||file.parseDiagnostics?.length||lambda?.kind!=="lambda"||lambda.receiver!=="lexical"||origins.get(lambda)!==arrow||lambda.expression||!Array.isArray(lambda.body)||lambda.body.length!==arrow.body.statements.length||lambda.params?.length!==arrow.parameters.length||checker.getContextualType(arrow)!==undefined||containsOpaque(lambda))return null;
    const c=arrow.getChildren(file),params=arrow.parameters,parts=c[1]?.getChildren(file),off=arrow.type?2:0,kinds: any={number:K.NumberKeyword,string:K.StringKeyword,boolean:K.BooleanKeyword,void:K.VoidKeyword};
    if(c.length!==5+off||!real(c[0],K.OpenParenToken,"(")||c[0].end!==params.pos||c[1].kind!==K.SyntaxList||c[1].pos!==params.pos||c[1].end!==params.end||parts.length!==Math.max(0,params.length*2-1)||!parts.every((x: any, i: any) =>i%2?real(x,K.CommaToken,","):x===params[i/2])||!real(c[2],K.CloseParenToken,")")||c[3+off]!==arrow.equalsGreaterThanToken||!real(c[3+off],K.EqualsGreaterThanToken,"=>")||c[4+off]!==arrow.body)return null;
    const own=new Set();
    for(const [i,p]of params.entries()){
      const mp=lambda.params[i],pc=p.getChildren(file),type=primitive(p.name);
      if(p.parent!==arrow||!selected(p.name,p)||(p.name).text==="this"||p.modifiers?.length||p.questionToken||p.dotDotDotToken||p.initializer||!p.type||!["number","string","boolean"].includes(type)||!real(p.type,kinds[type],type)||mp?.name!==(p.name).text||mp.type!==type||origins.get(mp)!==p||pc.length!==3||pc[0]!==p.name||!real(pc[1],K.ColonToken,":")||pc[2]!==p.type)return null;
      own.add(p);
    }
    if(new Set(params.map((p: any) =>(p.name).text)).size!==params.length)return null;
    if(arrow.type){const type=lambda.returns;if(!Object.hasOwn(kinds,type)||!real(c[3],K.ColonToken,":")||c[4]!==arrow.type||!real(arrow.type,kinds[type],type))return null;}
    else if(lambda.returns!==null)return null;
    const sig=checker.getSignatureFromDeclaration(arrow);
    if(sig?.declaration!==arrow||sig.parameters.length!==params.length||sig.parameters.some((p: any, i: any) =>p.valueDeclaration!==params[i])||checker.getTypePredicateOfSignature(sig)!==undefined)return null;
    const retType=checker.getReturnTypeOfSignature(sig);
    if(!(retType.flags&(ts.TypeFlags.NumberLike|ts.TypeFlags.StringLike|ts.TypeFlags.BooleanLike|ts.TypeFlags.Null|ts.TypeFlags.Void)))return null;
    const body=arrow.body,bc=body.getChildren(file),items=body.statements;
    if(bc.length!==3||!real(bc[0],K.OpenBraceToken,"{")||bc[1].kind!==K.SyntaxList||bc[1].getChildren(file).length!==items.length||!bc[1].getChildren(file).every((x: any, i: any) =>x===items[i])||!real(bc[2],K.CloseBraceToken,"}")||bc[2].end!==body.end)return null;
    const seen=new Set([d]);
    function simple(n: any, v: any): any{return !!n&&(strictIdentifier(n)||nodeIs("isNumericLiteral", n)||nodeIs("isStringLiteral", n)||[K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(n.kind))&&!!proof(n,v,seen,own);}
    for(const [i,st]of items.entries()){
      const v=lambda.body[i],sc=st.getChildren(file),last=st.getLastToken(file);
      if(st.parent!==body||origins.get(v)!==st||!real(last,K.SemicolonToken,";")||last.end!==st.end)return null;
      if(nodeIs("isVariableStatement", st)){
        const list=st.declarationList,local=list.declarations[0],lc=list.getChildren(file),dc=local?.getChildren(file);
        if(st.modifiers?.length||sc.length!==2||sc[0]!==list||sc[1]!==last||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||list.declarations.length!==1||list.declarations.hasTrailingComma||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==local||!local||local.parent!==list||!selected(local.name,local)||local.exclamationToken||!local.initializer||local.initializer.parent!==local||v.op!=="define"||v.kind!=="constant"||v.name!==(local.name).text||scopeNames.get(local)!==v||!simple(local.initializer,v.init)||dc[0]!==local.name)return null;
        if(local.type){
          const type=primitive(local.name);if(!["number","string","boolean"].includes(type)||!real(local.type,kinds[type],type)||v.type!==type||primitive(local.initializer)!==type||dc.length!==5||!real(dc[1],K.ColonToken,":")||dc[2]!==local.type||!real(dc[3],K.EqualsToken,"=")||dc[4]!==local.initializer)return null;
        }else if(v.type!==undefined||dc.length!==3||!real(dc[1],K.EqualsToken,"=")||dc[2]!==local.initializer)return null;
        own.add(local);
      }else if(nodeIs("isReturnStatement", st)){
        if(i!==items.length-1||v.op!=="return"||!real(sc[0],K.ReturnKeyword,"return")||sc.at(-1)!==last)return null;
        if(st.expression){
          const e=st.expression;
          if(sc.length!==3||sc[1]!==e||e.parent!==st)return null;
          if(!simple(e,v.value)){
            const tree=proof(e,v.value,seen,own);
            if(!nodeIs("isParenthesizedExpression", e)||!tree?.hasBinary||!tree.oldExact)return null;
          }
        }else if(sc.length!==2||v.value!==null)return null;
      }else return null;
    }
    return {m,d,arrow,lambda};
  }
  const sites=[],conditionals=[],unaries=[],templates=[],blockArrows=[],arrows=[];
  // All proofs finish before any original body/dependency is changed.
  for(const m of ir.body){
    if(topLevelBinaryInitializerMode){
      const d=declaration(origins.get(m),m,false);
      if(d){const tree=proof(d.initializer,m.init,new Set([d]));if(tree?.hasBinary&&!tree.oldExact)sites.push({m,d,tree});}
    }
    if(topLevelConditionalInitializerMode){const site=conditionalSite(m);if(site)conditionals.push(site);}
    if(topLevelUnaryInitializerMode){const site=unarySite(m);if(site)unaries.push(site);}
    if(rawTemplateMode){const site=templateSite(m);if(site)templates.push(site);}
    if(ordinaryBlockArrowMode){const site=blockArrowSite(m);if(site)blockArrows.push(site);}
    if(ordinaryExpressionArrowBodyMode){const site=arrowSite(m);if(site)arrows.push(site);}
  }
  function project(t: any): any{
    const {n,m}=t;
    if(t.inner){const value=mark(n,{kind:"ts.expression_group",open:"(",expr:project(t.inner),close:")",text:n.getText(file)});expressionSyntaxLeaves.set(value,{open:n.getFirstToken(file),close:n.getLastToken(file)});return value;}
    if(t.left){const value=mark(n,{kind:"ts.grouped_binary",operator:n.operatorToken.getText(file),left:project(t.left),right:project(t.right),text:n.getText(file)});expressionSyntaxLeaves.set(value,{operator:n.operatorToken});return value;}
    if(t.operand){const token=n.getFirstToken(file),value=mark(n,{kind:"ts.grouped_unary",operator:token.getText(file),expr:project(t.operand),text:n.getText(file)});expressionSyntaxLeaves.set(value,{operator:token});return value;}
    if(t.condition){const value=mark(n,{kind:"ts.grouped_conditional",condition:project(t.condition),question:"?",then:project(t.yes),colon:":",else:project(t.no),text:n.getText(file)});expressionSyntaxLeaves.set(value,{question:n.questionToken,colon:n.colonToken});return value;}
    return m;
  }
  for(const {m,d,tree}of sites){
    if(m.init!==tree.m||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict top-level binary initializer requires its exact surviving declaration");
    m.init=project(tree);
  }
  for(const {m,d,tree}of conditionals){
    if(m.init!==tree.m||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict top-level conditional initializer requires its exact surviving declaration");
    m.init=project(tree);
  }
  for(const {m,d,tree}of unaries){
    if(m.init!==tree.m||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict top-level unary initializer requires its exact surviving declaration");
    m.init=project(tree);
  }
  for(const {m,d,n,v,chunks,parts,rawTokens,leaves}of templates){
    if(m.init!==v||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m||origins.get(v)!==n)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict raw template requires its exact surviving declaration");
    const value=mark(n,{kind:"ts.template",chunks,parts,text:n.getText(file),rawTokens});expressionSyntaxLeaves.set(value,leaves);m.init=value;
  }
  for(const {m,d,arrow,lambda}of blockArrows){
    if(m.init!==lambda||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m||origins.get(lambda)!==arrow)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict ordinary block arrow requires its exact surviving declaration");
    lambda.bareOrdinaryBlockArrowInitializer=true;
  }
  let bareArrows=false;
  for(const {m,d,tree,lambda,arrow,bare}of arrows){
    if(m.init!==lambda||lambda.expression!==tree.m||origins.get(m)!==d.parent.parent||scopeNames.get(d)!==m||origins.get(lambda)!==arrow)throw new TriviaRefusal({pos:d.getStart(file),end:d.end},"Strict ordinary binary arrow body requires its exact surviving declaration");
    lambda.expression=project(tree);
    if(bare){lambda.bareOrdinaryExpressionArrowInitializer=true;bareArrows=true;}
  }
  return {initializers:sites.length>0,conditionalInitializers:conditionals.length>0,unaryInitializers:unaries.length>0,rawTemplates:templates.length>0,blockArrows:blockArrows.length>0,arrowBodies:arrows.length>0,bareArrows};
}
  return { strictPrimitiveExpressionSites };
}
