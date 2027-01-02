import type { StatementWalkerContext, Modeled } from "./reader-statements.mts";
import { ts } from "./platform.mjs";
import { reject } from "./reader-helpers.mts";
import { compilerComments } from "./ts-source-trivia.mjs";

// Native lexical blocks and switch forms. modelStatement is supplied by the statement walker.
export function bindNativeStatementBlocks(ctx: StatementWalkerContext, modelStatement: (n: any) => Modeled) {
  const {
    K, file, checker, diagnostics, mark, declare, checkpoint, rollback, expr, call,
    scopeNames, origins, strictIdentifier, structurallyDiagnosedHeader, containsOpaque,
  } = ctx;
  const { nativeMemberSwitchMode, nativeStringSwitchMode, nativeSwitchMode } = ctx.profile;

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
  return { standaloneLexicalBlock, nativeSwitch };
}
