import type { Node, SourceFile, TypeChecker } from "typescript";
import type { TypeReadContext } from "./reader-types.mts";
import { ts } from "./platform.mjs";
import { identifier, reject, Unsupported } from "./reader-helpers.mts";
import { flags, returnType, type } from "./reader-types.mts";
import { compilerComments } from "./ts-source-trivia.mjs";
import { TriviaRefusal } from "./ts-trivia-preserve.mjs";

// Statement and control-flow walkers. Shared conversion state arrives on ctx.
type Modeled = any;
export interface StatementWalkerContext {
  K: typeof ts.SyntaxKind;
  file: SourceFile;
  checker: TypeChecker;
  diagnostics: readonly { code: number; start: number; end: number; text?: string }[];
  typeContext: TypeReadContext;
  origins: WeakMap<object, Node>;
  scopeNames: Map<Node, Modeled>;
  mark(n: Node, value: Modeled): Modeled;
  declare(n: Node, value: Modeled): Modeled;
  ref(n: Node, value: Modeled, symbol?: unknown): Modeled;
  checkpoint(): { refs: number; decls: number; kept: number };
  rollback(state: { refs: number; decls: number; kept: number }): void;
  guard(model: (n: Node) => Modeled, key: "op"): (n: Node) => Modeled;
  expr(n: Node): Modeled;
  call(n: Node, standalone?: boolean): Modeled;
  argument(n: Node): Modeled;
  access(n: Node): Modeled;
  skipParens(n: Node): Node;
  nativeOperator(n: Node): Modeled | null;
  nativeYield(n: Node): Modeled;
  nativeIife(n: Node): Modeled | null;
  nativeAwait(n: Node): Modeled;
  modelExpr(n: Node): Modeled;
  bindingPattern(n: Node): Modeled;
  variableGroup(n: Node): Modeled;
  nativeInstantiation(n: Node, d: Node, stmt: Node): Modeled | null | undefined;
  inputParameter(n: Node): Modeled;
  uniqueBinding(n: Node): boolean;
  strictIdentifier(n: Node): boolean;
  structurallyDiagnosedHeader(n: Node): boolean;
  isGlobal(n: Node, name: string): boolean;
  bareReturnedArrow(n: Node, value: Modeled): boolean;
  bareReturnedArrowSyntax(n: Node): boolean;
  strictReturnedConditionals: WeakSet<object>;
  strictBareReturns: WeakSet<object>;
  strictDirectElseIfConditions: WeakMap<object, any>;
  directElseIfArmFlags(site: unknown): Record<string, unknown>;
  strictUnbracedThenSite(n: Node, value: Modeled): unknown;
  strictUnbracedThens: WeakMap<object, unknown>;
  strictOverloadReturnSite(n: Node, value: Modeled): unknown;
  strictOverloadReturns: WeakMap<object, unknown>;
  strictOverloadAssignmentSite(n: Node, value: Modeled): any;
  strictOverloadAssignments: WeakMap<object, unknown>;
  strictOverloadArrowArgumentSite(n: Node, value: Modeled): any;
  strictOverloadArrowArguments: WeakMap<object, unknown>;
  strictOverloadGuardSite(n: Node, value: Modeled): any;
  strictOverloadGuards: WeakMap<object, unknown>;
  expressionSyntaxLeaves: WeakMap<object, unknown>;
  containsOpaque(value: unknown): boolean;
  nestedNativeNodes: Set<Node>;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
  forClauseDepth: number;
  lexicalBlockMode: boolean;
  nativeAnyCatchMode: boolean;
  nativeCatchPatternMode: boolean;
  nativeDestructuringAssignMode: boolean;
  nativeDoWhileMode: boolean;
  nativeForAwaitMode: boolean;
  nativeForInMode: boolean;
  nativeMemberSwitchMode: boolean;
  nativeStringSwitchMode: boolean;
  nativeSwitchMode: boolean;
  nativeUnknownCatchMode: boolean;
  signedClauseMode: boolean;
  signedMode: boolean;
}

export function bindStatementWalkers(ctx: StatementWalkerContext) {
  const {
    K, file, checker, diagnostics, typeContext, origins, scopeNames,
    mark, declare, ref, checkpoint, rollback, guard,
    expr, call, argument, access, skipParens, nativeOperator, nativeYield, nativeIife, nativeAwait, modelExpr,
    bindingPattern, variableGroup, nativeInstantiation, inputParameter, uniqueBinding,
    strictIdentifier, structurallyDiagnosedHeader, isGlobal,
    bareReturnedArrow, bareReturnedArrowSyntax, strictReturnedConditionals, strictBareReturns,
    strictDirectElseIfConditions, directElseIfArmFlags,
    strictUnbracedThenSite, strictUnbracedThens,
    strictOverloadReturnSite, strictOverloadReturns,
    strictOverloadAssignmentSite, strictOverloadAssignments,
    strictOverloadArrowArgumentSite, strictOverloadArrowArguments,
    strictOverloadGuardSite, strictOverloadGuards,
    expressionSyntaxLeaves, containsOpaque, nestedNativeNodes,
    lexicalBlockMode, nativeAnyCatchMode, nativeCatchPatternMode, nativeDestructuringAssignMode,
    nativeDoWhileMode, nativeForAwaitMode, nativeForInMode, nativeMemberSwitchMode,
    nativeStringSwitchMode, nativeSwitchMode, nativeUnknownCatchMode, signedClauseMode, signedMode,
  } = ctx;
  function variable(n: any) {
    const list = n.declarationList;
    const token = list.getFirstToken();
    if (list.declarations.length > 1) return variableGroup(n);
    if (list.declarations.length !== 1 || ![K.LetKeyword, K.ConstKeyword].includes(token.kind))
      reject(list, "Expected a single let or const");
    const d = list.declarations[0];
    if (d.exclamationToken || (token.kind === K.ConstKeyword && !d.initializer)) reject(d);
    const value = declare(d, {
      op: "define", kind: token.kind === K.ConstKeyword ? "constant" : "variable",
      name: identifier(d.name), modifiers: flags(n, ["export"]),
    });
    if (d.type) value.type = type(typeContext, d.type);
    if (d.initializer) value.init = nativeInstantiation(d.initializer,d,n)??expr(d.initializer);
    return mark(n, value);
  }

  function branch(n: any) {
    return ts.isBlock(n) ? n.statements.map(statement) : [statement(n)];
  }

  function standaloneLexicalBlock(root: any) {
    const real=(n: any,k: any,spell: any) =>n?.kind===k&&n.getStart(file)<n.end&&n.getText(file)===spell;
    const blockList=(n: any) =>{
      if(!n||!ts.isBlock(n))return false;
      const t=n.getChildren(file),l=t[1]?.getChildren(file);
      return t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[0].end===n.statements.pos&&t[1].kind===K.SyntaxList&&t[1].pos===n.statements.pos&&t[1].end===n.statements.end&&l.length===n.statements.length&&l.every((c: any,i: any) =>c===n.statements[i]&&c.parent===n)&&real(t[2],K.CloseBraceToken,"}")&&t[2].end===n.end;
    };
    let body=root.parent;
    if(!body||!ts.isBlock(body)||!body.statements.includes(root))reject(root);
    while(ts.isBlock(body.parent)&&body.parent.statements.includes(body))body=body.parent;
    const fn=body.parent;
    const selected=(id: any,d: any) =>!!id&&strictIdentifier(id)&&!!d&&checker.getSymbolAtLocation(id)?.valueDeclaration===d&&checker.getSymbolAtLocation(id)?.declarations?.length===1&&checker.getSymbolAtLocation(id)!.declarations![0]===d;
    const typeFlags=ts.TypeFlags;
    const primitiveType=(t: any) =>t===checker.getBooleanType()||[typeFlags.Number,typeFlags.NumberLiteral,typeFlags.String,typeFlags.StringLiteral,typeFlags.Boolean,typeFlags.BooleanLiteral].includes(t?.flags);
    const primitiveAnnotation=(n: any) =>[K.NumberKeyword,K.StringKeyword,K.BooleanKeyword].includes(n?.kind);
    if(!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||fn.body!==body||!selected(fn.name,fn)||fn.name!.parent!==fn||!fn.getChildren(file).some((t: any) =>real(t,K.FunctionKeyword,"function"))||fn.asteriskToken||fn.typeParameters||fn.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||fn.modifiers!.length>1||fn.type&&!primitiveAnnotation(fn.type)&&fn.type.kind!==K.VoidKeyword||!blockList(body)||fn.parameters.hasTrailingComma||!fn.parameters.every((p: any) =>p.parent===fn&&selected(p.name,p)&&p.name.parent===p&&(p.name as any).text!=="this"&&primitiveAnnotation(p.type)&&p.type.parent===p&&p.getChildren(file).some((t: any) =>real(t,K.ColonToken,":"))&&!p.initializer&&!p.dotDotDotToken&&!p.questionToken&&!p.modifiers?.length&&primitiveType(checker.getTypeAtLocation(p.name)))||new Set(fn.parameters.map((p: any) =>(p.name as any).text)).size!==fn.parameters.length||diagnostics.some((d: any) =>d.start<fn.end&&fn.getStart(file)<d.end)||structurallyDiagnosedHeader(fn))reject(root);
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c: any) =>c.pos<fn.end&&fn.getStart(file)<c.end))reject(root);
    const sig=checker.getSignatureFromDeclaration(fn);
    if(sig?.declaration!==fn||sig.parameters.length!==fn.parameters.length||!sig.parameters.every((p: any,i: any) =>p.valueDeclaration===fn.parameters[i]))reject(root);
    const prospective=new Set();
    const semi=(n: any) =>real(n.getLastToken(file),K.SemicolonToken,";")&&n.getLastToken(file).end===n.end;
    function inScope(d: any,use: any) {
      if(ts.isParameter(d))return d.parent===fn&&fn.parameters.includes(d)&&scopeNames.has(d);
      if(!ts.isVariableDeclaration(d)||!d.initializer||!selected(d.name,d))return false;
      const list=d.parent,st=list?.parent,owner=st?.parent;
      if(!ts.isVariableDeclarationList(list)||list.declarations.length!==1||list.declarations[0]!==d||!(list.flags&(ts.NodeFlags.Const|ts.NodeFlags.Let))||!ts.isVariableStatement(st)||st.modifiers?.length||!ts.isBlock(owner)||!owner.statements.includes(st)||st.end>use.getStart(file))return false;
      // The selected binder must be inside the actual owner chain, not a
      // sibling block or a recovered declaration in a different function.
      let found=false;for(let p=use.parent;p&&p!==fn;p=p.parent)if(p===owner){found=true;break;}
      if(!found)return false;
      if(prospective.has(d))return true;
      const m=scopeNames.get(d);
      return m?.op==="define"&&["variable","constant"].includes(m.kind)&&m.name===(d.name as any).text&&origins.get(m)===st&&origins.get(m.init)===d.initializer&&["literal","ref"].includes(m.init?.kind)&&semi(st)&&!d.exclamationToken&&(!d.type||primitiveAnnotation(d.type))&&leaf(d.initializer);
    }
    function leaf(n: any): boolean {
      if(!n||!primitiveType(checker.getTypeAtLocation(n)))return false;
      if(ts.isIdentifier(n)){
        const d=checker.getSymbolAtLocation(n)?.valueDeclaration;
        return selected(n,d)&&inScope(d,n);
      }
      return ts.isNumericLiteral(n)||ts.isStringLiteral(n)||[K.TrueKeyword,K.FalseKeyword].includes(n.kind);
    }
    function prove(n: any) {
      if(!blockList(n))return false;
      for(const st of n.statements){
        if(ts.isBlock(st)){if(!prove(st))return false;continue;}
        if(!semi(st))return false;
        if(ts.isVariableStatement(st)){
          const list=st.declarationList,d=list.declarations[0];
          if(st.modifiers?.length||list.parent!==st||list.declarations.length!==1||list.declarations.hasTrailingComma||!d||d.parent!==list||!selected(d.name,d)||d.exclamationToken||d.type&&!primitiveAnnotation(d.type)||!d.initializer||d.initializer.parent!==d||!primitiveType(checker.getTypeAtLocation(d.name))||!leaf(d.initializer)||!(real(list.getFirstToken(file),K.ConstKeyword,"const")||real(list.getFirstToken(file),K.LetKeyword,"let")))return false;
          prospective.add(d);continue;
        }
        if(ts.isReturnStatement(st)){if(!real(st.getFirstToken(file),K.ReturnKeyword,"return")||st.expression&&(st.expression.parent!==st||!leaf(st.expression)))return false;continue;}
        if(ts.isExpressionStatement(st)){
          const e=st.expression,d=e&&ts.isBinaryExpression(e)&&checker.getSymbolAtLocation(e.left)?.valueDeclaration;
          if(!e||!ts.isBinaryExpression(e)||e.parent!==st||e.left.parent!==e||e.right.parent!==e||!real(e.operatorToken,K.EqualsToken,"=")||!selected(e.left,d as any)||!ts.isVariableDeclaration(d as any)||!((d as any).parent.flags&ts.NodeFlags.Let)||!inScope(d as any,e.left)||!leaf(e.right)||!primitiveType(checker.getTypeAtLocation((d as any).name))||!checker.isTypeAssignableTo(checker.getTypeAtLocation(e.right),checker.getTypeOfSymbolAtLocation(checker.getSymbolAtLocation(e.left)!, (d as any).name)))return false;
          continue;
        }
        return false;
      }
      return true;
    }
    if(!prove(root))reject(root);
    const before=checkpoint();
    function model(n: any) {
      return mark(n,{op:"ts.lexical_block",body:n.statements.map((st: any) =>ts.isBlock(st)?model(st):modelStatement(st)),text:n.getText(file)});
    }
    try{
      const m=model(root);
      if(containsOpaque(m))reject(root);
      return m;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-283: finite ordinary switch retained as checked native text. The
  // selector lives outside the single real CaseBlock; no per-case scopes or
  // synthetic branches. Uncertain controls keep the entire switch opaque.
  function nativeSwitch(n: any){
    const block=n.parent,owner=block?.parent,cb=n.caseBlock;
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const own=(id: any) =>{
      if(!plain(id))return false;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return !!decl&&ts.isParameter(decl)&&decl.parent===owner&&owner.parameters.includes(decl)&&plain(decl.name)&&
        !decl.dotDotDotToken&&!decl.initializer&&!decl.questionToken&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&scopeNames.has(decl);
    };
    const numeric=(e: any) =>ts.isNumericLiteral(e)&&/^(?:0|[1-9][0-9]*)$/.test(e.getText(file))&&Number.isSafeInteger(Number(e.getText(file)));
    const leaf=(e: any) =>own(e)||numeric(e)||ts.isStringLiteral(e)||[K.TrueKeyword,K.FalseKeyword,K.NullKeyword].includes(e.kind);
    const directCall=(e: any) =>ts.isCallExpression(e)&&!e.questionDotToken&&!ts.isOptionalChain(e)&&!e.typeArguments&&!e.arguments.hasTrailingComma&&own(e.expression)&&e.arguments.every(leaf);
    // A selected property must belong to the actual explicitly annotated
    // own formal's finite same-file record shape. Union property symbols
    // need not have valueDeclaration; each actual declaration is proved.
    const member=(e: any) =>{
      if(!ts.isPropertyAccessExpression(e)||e.questionDotToken||ts.isOptionalChain(e)||!own(e.expression)||
        !ts.isIdentifier(e.name)||e.name.getText(file)!==e.name.text||e.expression.parent!==e||e.name.parent!==e)return false;
      const parts=e.getChildren(file);
      if(parts.length!==3||parts[0]!==e.expression||!token(parts[1],K.DotToken,".")||parts[2]!==e.name)return false;
      const param=checker.getSymbolAtLocation(e.expression)?.valueDeclaration;
      let annotation=(param as any)?.type;
      if(annotation&&ts.isTypeReferenceNode(annotation)){
        if(!ts.isIdentifier(annotation.typeName)||annotation.typeArguments)return false;
        const ds=checker.getSymbolAtLocation(annotation.typeName)?.declarations;
        if(ds?.length!==1||ds[0].parent!==file)return false;
        const d=ds[0];
        if(ts.isInterfaceDeclaration(d)&&!d.typeParameters&&!d.heritageClauses)annotation=d;
        else if(ts.isTypeAliasDeclaration(d)&&!d.typeParameters)annotation=d.type;
        else return false;
      }
      if(!annotation)return false;
      const records=ts.isUnionTypeNode(annotation)?annotation.types:[annotation];
      if(!records.length||!records.every((r: any) =>ts.isTypeLiteralNode(r)||ts.isInterfaceDeclaration(r)))return false;
      const symbol=checker.getSymbolAtLocation(e.name),ds=symbol?.declarations;
      if(!ds?.length||ds.length!==records.length||!records.every((r: any) =>ds.filter((d: any) =>d.parent===r).length===1)||
        !ds.every((d: any) =>ts.isPropertySignature(d)&&d.getSourceFile()===file&&!d.questionToken&&!!d.type))return false;
      // A genuine discriminant uses distinct primitive literal values
      // on each explicit record constituent, not an arbitrary union property.
      if(records.length>1){
        const values=ds.map((d: any) =>checker.getTypeAtLocation(d));
        if(values.some((t: any) =>!(t.flags&(ts.TypeFlags.StringLiteral|ts.TypeFlags.NumberLiteral)))||
          new Set(values.map((t: any) =>t.value)).size!==values.length)return false;
      }
      return true;
    };
    const head=n.getChildren(file),braces=cb.getChildren(file);
    ctx.actualExpressionComments??=compilerComments(file);
    if(!ts.isBlock(block)||!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.body!==block||
      !plain(owner.name)||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||
      cb.parent!==n||head.length!==5||!token(head[0],K.SwitchKeyword,"switch")||!token(head[1],K.OpenParenToken,"(")||
      head[2]!==n.expression||!token(head[3],K.CloseParenToken,")")||head[4]!==cb||
      braces.length!==3||!token(braces[0],K.OpenBraceToken,"{")||braces[1].kind!==K.SyntaxList||!token(braces[2],K.CloseBraceToken,"}")||
      !cb.clauses.length||(!own(n.expression)&&!(directCall(n.expression)&&n.expression.arguments.length===0)&&!member(n.expression))||
      diagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end)||
      ctx.actualExpressionComments.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end))reject(n);
    const seen=new Set();let defaultSeen=false,labelType;
    for(const c of cb.clauses){
      const parts=c.getChildren(file);
      if(c.parent!==cb)reject(n);
      if(ts.isCaseClause(c)){
        if(parts.length!==4||!token(parts[0],K.CaseKeyword,"case")||parts[1]!==c.expression||!token(parts[2],K.ColonToken,":")||parts[3].kind!==K.SyntaxList||
          !(numeric(c.expression)||ts.isStringLiteral(c.expression)))reject(n);
        const type=ts.isStringLiteral(c.expression)?"string":"number";
        const value=type==="string"?(c.expression as any).text:Number(c.expression.getText(file));
        if(labelType!==undefined&&labelType!==type||seen.has(value))reject(n);
        labelType=type;seen.add(value);
      }else if(ts.isDefaultClause(c)){
        if(defaultSeen||parts.length!==3||!token(parts[0],K.DefaultKeyword,"default")||!token(parts[1],K.ColonToken,":")||parts[2].kind!==K.SyntaxList)reject(n);
        defaultSeen=true;
      }else reject(n);
      for(const [i,s] of c.statements.entries()){
        if(s.parent!==c)reject(n);
        if(ts.isBreakStatement(s)){
          if(s.label||i!==c.statements.length-1||!token(s.getFirstToken(file),K.BreakKeyword,"break")||
             ts.findAncestor(s.parent,(a: any) =>ts.isSwitchStatement(a)||ts.isIterationStatement(a,false))!==n)reject(n);
        }else if(ts.isExpressionStatement(s)){
          if(!directCall(s.expression))reject(n);
        }else if(ts.isReturnStatement(s)){
          if(i!==c.statements.length-1||s.expression&&!leaf(s.expression)&&!directCall(s.expression))reject(n);
        }else reject(n);
      }
    }
    const memberSelected=ts.isPropertyAccessExpression(n.expression);
    if(memberSelected){
      if(!nativeMemberSwitchMode||!labelType)reject(n);
      const flags=labelType==="string"?ts.TypeFlags.String|ts.TypeFlags.StringLiteral:ts.TypeFlags.Number|ts.TypeFlags.NumberLiteral;
      const matches=(t: any) =>{const types=t.isUnion()?t.types:[t];return types.length>0&&types.every((t: any) =>!!(t.flags&flags));};
      // A flow guard may narrow an unknown, optional or mixed declared
      // property. This finite lane also requires every declared property
      // type itself to match, not only the type at the selector use.
      const ds=checker.getSymbolAtLocation(n.expression.name)?.declarations;
      if(!ds?.length||!matches(checker.getTypeAtLocation(n.expression))||!ds.every((d: any) =>matches(checker.getTypeAtLocation(d))))reject(n);
    }else if(labelType==="string"?!nativeStringSwitchMode:!nativeSwitchMode)reject(n);
    const before=checkpoint();
    try{
      const selector=expr(n.expression);
      const clauses=cb.clauses.map((c: any) =>{
        const body=c.statements.map((s: any) =>ts.isBreakStatement(s)?mark(s,{op:"ts.switch_break"}):modelStatement(s));
        if(body.some((s: any) =>!["call","return","ts.switch_break"].includes(s.op)))reject(n);
        return mark(c,ts.isCaseClause(c)?{kind:"case",test:expr(c.expression),body}:{kind:"default",body});
      });
      const result=mark(n,{op:"ts.switch",selector,caseBlock:mark(cb,{clauses}),text:n.getText(file)});
      if(containsOpaque(result))reject(n);
      return result;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-286: finite native enumeration, not a for-of lowering. The
  // source key declaration and references are actual compiler bindings.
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
  const statement = guard(modelStatement, "op");
  function modelStatement(n: any): Modeled {
    if((nativeSwitchMode||nativeStringSwitchMode||nativeMemberSwitchMode)&&ts.isSwitchStatement(n))return nativeSwitch(n);
    if(nativeForInMode&&ts.isForInStatement(n))return nativeForIn(n);
    if(nativeForAwaitMode&&ts.isForOfStatement(n)&&n.awaitModifier)return nativeForAwait(n);
    if(nativeDoWhileMode&&ts.isDoStatement(n))return nativeDoWhile(n);
    if(lexicalBlockMode&&ts.isBlock(n))return standaloneLexicalBlock(n);
    if(ts.isFunctionDeclaration(n)) return nestedFunction(n);
    if (ts.isReturnStatement(n)) {
      const value=n.expression?expr(n.expression):null,result=mark(n,{op:"return",value});
      if(bareReturnedArrow(n,value)){result.bareReturnedArrow=true;strictBareReturns.add(result);}
      else if(bareReturnedArrowSyntax(n)){
        // The syntactic owner may later fail complete modeled LIRA-222
        // admission. Never leave a new conditional island under that owner.
        const hasNew=(v: any) =>v&&typeof v==="object"&&(strictReturnedConditionals.has(v)||Object.values(v).some(hasNew));
        if(hasNew(value))throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict returned-arrow conditional grouping requires the complete modeled bare arrow owner");
      }
      return result;
    }
    if (ts.isVariableStatement(n)) return variable(n);
    if (ts.isForOfStatement(n) && !n.awaitModifier && ts.isVariableDeclarationList(n.initializer)) {
      const list = n.initializer;
      const d = list.declarations[0];
      if (d && !ts.isIdentifier(d.name)) {
        const mode = list.getFirstToken()!.getText();
        if (!["const", "let"].includes(mode) || list.declarations.length !== 1 || d.type || d.initializer || d.exclamationToken) reject(n);
        return mark(n, { op: "ts.for_of", mode, iterable: expr(n.expression),
          pattern: bindingPattern(d.name), body: branch(n.statement) });
      }
      if (list.getFirstToken()!.kind !== K.ConstKeyword || list.declarations.length !== 1 || d.type || d.initializer)
        reject(list, "Expected for (const name of items)");
      const loop = declare(d, { op: "for", name: identifier(d.name) });
      loop.iterable = expr(n.expression);
      loop.body = branch(n.statement);
      return mark(n, loop);
    }
    // LIRA-111 (D108): for (init; condition; update) body, TypeScript only.
    // A let or const initializer declares its names as define nodes (links
    // bind to them; TypeScript gives each iteration its own let binding).
    // Clauses are kept as written, never desugared into a while loop.
    if (ts.isForStatement(n)) {
      const loop: any = { op: "ts.for", init: [], condition: null, update: [], body: [] };
      const init = n.initializer;
      if (init && ts.isVariableDeclarationList(init)) {
        const token = init.getFirstToken();
        if (![K.LetKeyword, K.ConstKeyword].includes(token!.kind)) reject(init, "Expected let or const");
        const kind = token!.kind === K.ConstKeyword ? "constant" : "variable";
        loop.init = init.declarations.map((d: any) => {
          if (!ts.isIdentifier(d.name) || d.exclamationToken || (kind === "constant" && !d.initializer)) reject(d, "Expected a plain declarator");
          const value = declare(d, { op: "define", kind, name: identifier(d.name), modifiers: {} });
          if (d.type) value.type = type(typeContext, d.type);
          if (d.initializer) value.init = clauseValue(d.initializer);
          return value;
        });
      } else if (init) loop.init = forClause(init);
      if (n.condition) loop.condition = clauseValue(n.condition);
      if (n.incrementor) loop.update = forClause(n.incrementor);
      loop.body = branch(n.statement);
      return mark(n, loop);
    }
    if ((ts.isBreakStatement(n) || ts.isContinueStatement(n)) && !n.label) {
      return mark(n, { op: ts.isBreakStatement(n) ? "break" : "continue" });
    }
    if (ts.isWhileStatement(n)) {
      return mark(n, { op: "while", condition: expr(n.expression), body: branch(n.statement) });
    }
    // D090: try with catch and/or finally. A catch binding is a plain name.
    if (ts.isTryStatement(n)) {
      const node: any = { op: "try", body: branch(n.tryBlock), catch: null, finally: null };
      const c = n.catchClause;
      if (c) {
        const d = c.variableDeclaration;
        if (d && ts.isObjectBindingPattern(d.name)) {
          // A finite ordinary function owner with a genuinely resolved
          // thrown formal and a single, lexically owned shorthand binding.
          const block=n.parent,fn=block?.parent,p=(fn as any)?.parameters?.[0],pat=d.name,e=pat.elements[0];
          const thrown=n.tryBlock.statements[0],returned=c.block.statements[0];
          const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
          const owned=(id: any,decl: any) =>{const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.valueDeclaration===decl&&s.declarations[0]===decl;};
          const same=(id: any,binder: any) =>plain(id)&&checker.getSymbolAtLocation(id)===checker.getSymbolAtLocation(binder);
          ctx.actualExpressionComments??=compilerComments(file);
          if(!nativeCatchPatternMode||!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!plain(fn.name)||!owned(fn.name,fn)||
             fn.body!==block||(block as any).statements.length!==1||(block as any).statements[0]!==n||fn.asteriskToken||fn.typeParameters||fn.type||
             fn.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||fn.parameters.length!==1||fn.parameters.hasTrailingComma||
             !p||!plain(p.name)||(p.name as any).text==="this"||(p.name as any).text===fn.name!.text||!owned(p.name,p)||p.type?.kind!==K.AnyKeyword||p.type.getText(file)!=="any"||
             p.initializer||p.questionToken||p.dotDotDotToken||p.modifiers?.length||n.finallyBlock||
             d.parent!==c||d.initializer||d.type?.kind!==K.AnyKeyword||d.type.getText(file)!=="any"||pat.parent!==d||
             pat.elements.length!==1||pat.elements.hasTrailingComma||!e||!ts.isBindingElement(e)||e.parent!==pat||
             e.propertyName||e.initializer||e.dotDotDotToken||!plain(e.name)||(e.name as any).text===(p.name as any).text||(e.name as any).text===fn.name!.text||!owned(e.name,e)||
             checker.getSymbolsInScope(n.tryBlock,ts.SymbolFlags.Value).some((s: any) =>s.name===(e.name as any).text)||
             n.tryBlock.statements.length!==1||!thrown||!ts.isThrowStatement(thrown)||!same(thrown.expression,(p.name as any))||
             c.block.statements.length!==1||!returned||!ts.isReturnStatement(returned)||!same(returned.expression,(e.name as any))||
             diagnostics.some((x: any) =>x.start<fn.end&&fn.getStart(file)<x.end)||
             ctx.actualExpressionComments.some((x: any) =>x.pos<fn.end&&fn.getStart(file)<x.end))reject(d,"Unsupported catch binding pattern");
          node.catch=mark(d,{pattern:bindingPattern(pat),type:type(typeContext,d.type,true),body:branch(c.block)});
          return mark(n,node);
        }
        if (d && (!ts.isIdentifier(d.name) || d.initializer)) reject(d, "A catch binding needs a plain name");
        if(d?.type){
          const K=ts.SyntaxKind,symbol=checker.getSymbolAtLocation(d.name);
          const parts=d.getChildren(file),header=c.getChildren(file);
          ctx.actualExpressionComments??=compilerComments(file);
          // Keep the earlier opaque treatment except the actual plain owned
          // exact UnknownKeyword or AnyKeyword in its independent read lane;
          // do not infer from a type alias.
          const admittedType=(nativeUnknownCatchMode&&d.type.kind===K.UnknownKeyword&&d.type.getText(file)==="unknown")||
            (nativeAnyCatchMode&&d.type.kind===K.AnyKeyword&&d.type.getText(file)==="any");
          if(!admittedType||d.parent!==c||d.type.parent!==d||
            !/^[A-Za-z_$][\w$]*$/.test((d.name as any).text)||(d.name as any).getText(file)!==(d.name as any).text||
            parts.length!==3||parts[0]!==d.name||parts[1].kind!==K.ColonToken||parts[1].getText(file)!==":"||parts[2]!==d.type||
            header.length!==5||header[0].kind!==K.CatchKeyword||header[1].kind!==K.OpenParenToken||header[2]!==d||header[3].kind!==K.CloseParenToken||header[4]!==c.block||
            symbol?.declarations?.length!==1||symbol.declarations[0]!==d||symbol.valueDeclaration!==d||
            diagnostics.some((x: any) =>x.start<c.block.getStart(file)&&c.getStart(file)<x.end)||
            ctx.actualExpressionComments.some((x: any) =>x.pos<c.block.getStart(file)&&c.getStart(file)<x.end))reject(d,"Unsupported typed catch binding");
          node.catch=declare(d,{name:identifier(d.name),type:type(typeContext,d.type,true),body:branch(c.block)});
        }else node.catch = d ? declare(d, { name: identifier(d.name), body: branch(c.block) }) : { name: null, body: branch(c.block) };
      }
      if (n.finallyBlock) node.finally = branch(n.finallyBlock);
      return mark(n, node);
    }
    if (ts.isThrowStatement(n)) {
      const e = n.expression;
      // LIRA-32: Error(m) and new Error(m) build the same error. The message
      // is any expression; the checker requires a string.
      if ((ts.isNewExpression(e) || ts.isCallExpression(e)) && isGlobal(e.expression, "Error") && !e.typeArguments &&
          e.arguments?.length === 1 && !ts.isSpreadElement(e.arguments[0])) {
        return mark(n, { op: "throw", value: expr(e.arguments[0]) });
      }
      if (e) return mark(n, {op:"ts.throw", value:expr(e), text:e.getText()});
      reject(n, "Throw requires an expression");
    }
    if (ts.isIfStatement(n)) {
      const value=mark(n, { op: "if", condition: expr(n.expression), then: branch(n.thenStatement),
        else: n.elseStatement ? branch(n.elseStatement) : null });
      const directElseIf=strictDirectElseIfConditions.get(value.else?.[0]?.condition);
      if(directElseIf?.outer===n){value.directElseIf=true;const flags=directElseIfArmFlags(directElseIf);directElseIf.armFlags=flags;Object.assign(value,flags);}
      const site=strictUnbracedThenSite(n,value);if(site){value.unbracedThen=true;strictUnbracedThens.set(value,site);}
      else{const overload=strictOverloadReturnSite(n,value);if(overload){value.unbracedThen=true;strictOverloadReturns.set(value,overload);}}
      const assignment=strictOverloadAssignmentSite(n,value);if(assignment){assignment.set.value.bareAssignmentRhs=true;strictOverloadAssignments.set(assignment.set.value,assignment);}
      const arrowArgument=strictOverloadArrowArgumentSite(n,value);if(arrowArgument){arrowArgument.lambda.bareArrowArgument=true;arrowArgument.lambda.text=arrowArgument.arrow.getText(file);if(arrowArgument.bare)value.unbracedThen=true;strictOverloadArrowArguments.set(arrowArgument.lambda,arrowArgument);}
      const guard=strictOverloadGuardSite(n,value);if(guard){if(!guard.grouped){Object.assign(value.condition,{bareOverloadGuardCondition:true,operator:"!",text:guard.root.getText(file)});expressionSyntaxLeaves.set(value.condition,{operator:guard.operator});}if(guard.bare)value.bareOverloadGuardThen=true;strictOverloadGuards.set(value,guard);}
      return value;
    }
    if (ts.isExpressionStatement(n)) {
      if(nativeDestructuringAssignMode){const assignment=nativeDestructuringAssign(n);if(assignment)return assignment;}
      const e = n.expression;
      if(ts.isYieldExpression(e))return mark(n,{op:"ts.native_expression_statement",value:nativeYield(e),text:n.getText()});
      if(ts.isCallExpression(e)) {
        const immediate=nativeIife(e);
        if(immediate)return mark(n,{op:"ts.native_expression_statement",value:immediate,text:n.getText()});
      }
      if (ts.isCallExpression(e) && e.expression.kind === K.SuperKeyword && !e.typeArguments)
        return mark(n, { op: "super", args: e.arguments.map(argument) });
      if (ts.isCallExpression(e)) {
        const before = checkpoint();
        try {
          return mark(n, call(e, true));
        } catch (error) {
          if (!(error instanceof Unsupported)) throw error;
          rollback(before);
        }
        const value = modelExpr(e);
        if (value.kind !== "invoke" && value.kind !== "ts.chain") reject(n);
        // (obj).method() and (obj.field).method() lose their grouping
        // in an invoke and would reparse as ordinary name-path calls.
        if (value.kind === "invoke" && ["ref", "member", "opaque"].includes(value.receiver.kind)) reject(n);
        return mark(n, { op: "ts.expression", value });
      }
      // LIRA-31 (D082): await on one direct call, as a statement.
      if(ts.isAwaitExpression(e)) {
        if(ts.isCallExpression(skipParens(e.expression))) {
          const before=checkpoint();try{
            const immediate=nativeIife(skipParens(e.expression));
            if(immediate)return mark(n,{op:"ts.native_expression_statement",value:mark(e,{kind:"ts.await",expr:immediate,text:e.getText()}),text:n.getText()});
            return mark(n,{op:"await",value:call(skipParens(e.expression))});
          }catch(error){if(!(error instanceof Unsupported))throw error;rollback(before);}
        }
        return mark(n,{op:"ts.native_expression_statement",value:nativeAwait(e),text:n.getText()});
      }
      // LIRA-83: shared compound assignment retains its exact native operator.
      // LIRA-132: ++/-- must not lower to += 1/-= 1 (coercion and BigInt).
      const compound: Record<number, string> = { [K.PlusEqualsToken]: "+", [K.MinusEqualsToken]: "-", [K.AsteriskEqualsToken]: "*", [K.SlashEqualsToken]: "/" };
      if (ts.isBinaryExpression(e) && compound[e.operatorToken.kind] && (ts.isIdentifier(e.left) || (ts.isPropertyAccessExpression(e.left) && !e.left.questionDotToken))) {
        return mark(n, update(e.left, compound[e.operatorToken.kind], expr(e.right)));
      }
      if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.EqualsToken) {
        if (ts.isIdentifier(e.left)) return mark(n, ref(e.left,
          { op: "assign", name: identifier(e.left), value: expr(e.right) }));
        if (ts.isPropertyAccessExpression(e.left) || ts.isElementAccessExpression(e.left)) {
          const target = expr(e.left), right = expr(e.right);
          // LIRA-198: an opaque lvalue would be parenthesized by the shared
          // set writer and reimport as a different statement. Keep the actual
          // native operator spelling and already modeled children instead.
          if (target.kind === "opaque") {
            const text = e.getText();
            return mark(n, {op:"ts.operator_statement", value:mark(e, {kind:"ts.assignment_expression", operator:"=", target, right, text}), text});
          }
          return mark(n, { op: "set", target, value: right });
        }
      }
      const native = nativeOperator(skipParens(e));
      if (native) return mark(n, {op:"ts.operator_statement", value:native, text:e.getText()});
    }
    reject(n);
  }

  // LIRA-111 (D108): a for clause is a comma list of simple steps in source
  // order: ++ and -- (with their prefix or postfix form), compound and plain
  // assignment and calls. Anything else, and explicit parentheses, keep the
  // whole loop opaque.
  function forClause(e: any): any[] {
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.CommaToken) return [...forClause(e.left), ...forClause(e.right)];
    const compound: Record<number, string> = { [K.PlusEqualsToken]: "+", [K.MinusEqualsToken]: "-", [K.AsteriskEqualsToken]: "*", [K.SlashEqualsToken]: "/" };
    if ((ts.isPrefixUnaryExpression(e) || ts.isPostfixUnaryExpression(e)) && [K.PlusPlusToken, K.MinusMinusToken].includes(e.operator)) {
      const step = update(e.operand, e.operator === K.PlusPlusToken ? "+" : "-", { kind: "literal", type: "number", value: 1 });
      return [mark(e, { ...step, form: ts.isPrefixUnaryExpression(e) ? "prefix" : "postfix" })];
    }
    if (ts.isBinaryExpression(e) && compound[e.operatorToken.kind]) return [mark(e, update(e.left, compound[e.operatorToken.kind], clauseValue(e.right)))];
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.EqualsToken) {
      if (ts.isIdentifier(e.left)) return [mark(e, ref(e.left, { op: "assign", name: identifier(e.left), value: clauseValue(e.right) }))];
      if (ts.isPropertyAccessExpression(e.left) && !e.left.questionDotToken)
        return [mark(e, { op: "set", target: access(e.left), value: clauseValue(e.right) })];
    }
    if (ts.isCallExpression(e) && e.expression.kind !== K.SuperKeyword) return [mark(e, call(e, true))];
    reject(e, "Unsupported for clause");
  }
  // A clause value the writer prints bare: parentheses there would be dropped,
  // so a parenthesized value keeps the loop opaque. So does a value the reader
  // cannot model at the root of a clause (a?.[0], i in a): the writer would
  // parenthesize its text, and the reprint would read back differently. An
  // unmodeled part below a modeled value is still opaque text there.
  // The one exception is a signed literal in exactly the writer's own grouping:
  // default native output spells it (-2) in every position, so a loop that
  // starts at -2 must read back from that spelling (GitHub #112). Strict source
  // trivia prints it bare, and there an authored group still keeps the text.
  const writtenSignedLiteral = (e: any) => signedMode && signedClauseMode && ts.isPrefixUnaryExpression(e.expression) &&
    e.expression.operator === K.MinusToken && (ts.isNumericLiteral(e.expression.operand) || ts.isBigIntLiteral(e.expression.operand)) &&
    e.getText(file) === `(${e.expression.getText(file)})`;
  function clauseValue(e: any) {
    if (ts.isParenthesizedExpression(e) && !writtenSignedLiteral(e)) reject(e, "A parenthesized for clause keeps its text");
    let value;
    ctx.forClauseDepth++;
    try { value = expr(e); } finally { ctx.forClauseDepth--; }
    if (value.kind === "opaque") reject(e, "An unmodeled for clause keeps the loop's text");
    return value;
  }

  function update(target: any, operator: any, value: any) {
    if (ts.isIdentifier(target) || (ts.isPropertyAccessExpression(target) && !target.questionDotToken))
      return { op: "update", target: access(target), operator, value };
    reject(target, "Compound assignment needs a name or a property as its target");
  }

  // Only an ordinary direct function-body declaration. Block-level function
  // declarations have distinct Annex B/strict-mode rules and remain opaque.
  // The text is authoritative for native emission; projected children and
  // bindings are rechecked on JSON read, never treated as edited native code.
  function nestedFunction(n: any) {
    const unique=[n,...n.parameters].map(uniqueBinding).every(Boolean);
    if(!unique)reject(n,"Ambiguous nested declaration keeps authentic source");
    if(!n.name||!n.body||n.asteriskToken||n.typeParameters||n.modifiers?.length||
       !ts.isBlock(n.parent)||!ts.isFunctionLike(n.parent.parent)||n.parent.parent.body!==n.parent) reject(n);
    if(n.parameters.some((p: any) =>!ts.isIdentifier(p.name)||p.modifiers?.length)) reject(n);
    const value=declare(n,{op:"ts.nested_function",name:identifier(n.name),params:n.parameters.map(inputParameter),returns:returnType(typeContext, n,n.type,true),body:n.body.statements.map(statement),text:n.getText()});
    nestedNativeNodes.add(n);
    return value;
  }

  return { statement, variable, branch, nestedFunction, modelStatement };
}
