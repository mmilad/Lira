import { ts } from "./platform.mjs";
import { compilerComments } from "./ts-source-trivia.mjs";

// Bare bitwise and while-condition proofs. Shared conversion state arrives on ctx.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictLoopContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  origins: WeakMap<object, any>;
  bindingNames(name: any): any[];
  diagnosedName(id: NodeLike): boolean;
  duplicateDiagnostics: readonly any[];
  containsOpaque(value: unknown): boolean;
  strictIdentifier(n: NodeLike): boolean;
  structurallyDiagnosedHeader(d: NodeLike): boolean;
  strictExpressions: WeakSet<object>;
  exactElseChildBlock(n: NodeLike, w: any): boolean;
  bareBitwiseSelfAssignmentMode: boolean;
  bareBitwiseInitializerMode: boolean;
  whileConditionMode: boolean;
  inclusiveWhileMode: boolean;
  expressionMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindStrictLoops(ctx: StrictLoopContext) {
  const {
    K, file, checker, diagnostics, origins, bindingNames, diagnosedName, duplicateDiagnostics,
    containsOpaque, strictIdentifier, structurallyDiagnosedHeader, strictExpressions, exactElseChildBlock,
    bareBitwiseSelfAssignmentMode, bareBitwiseInitializerMode, whileConditionMode, inclusiveWhileMode, expressionMode,
  } = ctx;
  // LIRA-265: first direct scalar numeric formal self-assignment only.
  // Existing assignment/value children survive; the authored bare bitwise
  // RHS gets its own private exact candidate and genuine operator origin.
  function strictBareBitwiseSelfAssignmentSite(model: any): any{
    if(!bareBitwiseSelfAssignmentMode||model?.op!=="define"||model.kind!=="function")return null;
    const owner=origins.get(model),body=owner?.body,st=body?.statements?.[0],m=model.body?.[0],assignment=st?.expression,v=m?.value,rhs=assignment?.right;
    const real=(n: any, k: any, spell: any) =>n?.kind===k&&n.getText(file)===spell,mapped=(n: any, x: any) =>!!n&&!!x&&origins.get(x)===n;
    const selected=(n: any, d: any, flags: any) =>!!n&&!!d&&strictIdentifier(n)&&!diagnosedName(n)&&checker.getSymbolAtLocation(n)?.declarations?.length===1&&checker.getSymbolAtLocation(n).declarations[0]===d&&checker.getSymbolAtLocation(d.name)===checker.getSymbolAtLocation(n)&&checker.resolveName(n.text,n,flags,false)===checker.getSymbolAtLocation(n);
    const number=(n: any) =>!!n&&checker.getTypeAtLocation(n).flags===ts.TypeFlags.Number;
    if(!owner||!nodeIs("isFunctionDeclaration", owner)||owner.parent!==file||!owner.name||owner.name.parent!==owner||!selected(owner.name,owner,ts.SymbolFlags.Value)||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||!owner.getChildren(file).some((t: any) =>real(t,K.FunctionKeyword,"function"))||!body||body.parent!==owner||!exactElseChildBlock(body,model.body)||containsOpaque(model)||structurallyDiagnosedHeader(owner)||file.parseDiagnostics?.length||diagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end)||owner.parameters.length!==model.params?.length||!owner.parameters.every((p: any, i: any) =>mapped(p,model.params[i]))||file.statements.some((x: any) =>x!==owner&&nodeIs("isFunctionDeclaration", x)&&x.name?.text===(owner.name).text))return null;
    if(owner.typeParameters?.length){const tp=owner.typeParameters[0];if(owner.typeParameters.length!==1||owner.typeParameters.hasTrailingComma||tp.constraint||tp.default||tp.modifiers?.length||!selected(tp.name,tp,ts.SymbolFlags.Type)||checker.getTypeAtLocation(tp.name).flags!==ts.TypeFlags.TypeParameter||model.typeParams?.length!==1||model.typeParams[0]!==(tp.name).text||model.typeBounds)return null;}
    else if(model.typeParams?.length||model.typeBounds)return null;
    if(!st||!nodeIs("isExpressionStatement", st)||st.parent!==body||!mapped(st,m)||m.op!=="assign"||!assignment||!nodeIs("isBinaryExpression", assignment)||assignment.parent!==st||!real(assignment.operatorToken,K.EqualsToken,"=")||!strictIdentifier(assignment.left)||assignment.left.parent!==assignment||!rhs||!nodeIs("isBinaryExpression", rhs)||rhs.parent!==assignment||!real(rhs.operatorToken,K.BarToken,"|")||!strictIdentifier(rhs.left)||rhs.left.parent!==rhs||rhs.right.parent!==rhs||!real(rhs.right,K.NumericLiteral,"0")||!number(assignment.left)||!number(rhs.left)||!number(rhs)||!number(assignment)||checker.getTypeAtLocation(rhs.right).flags!==ts.TypeFlags.NumberLiteral||m.name!==assignment.left.text||!mapped(rhs,v)||v.kind!=="ts.binary_operator"||v.operator!=="|"||v.text!==rhs.getText(file)||!mapped(rhs.left,v.left)||v.left.kind!=="ref"||v.left.name!==m.name||!mapped(rhs.right,v.right)||v.right.kind!=="literal"||v.right.type!=="number"||v.right.value!==0)return null;
    const formal=checker.getSymbolAtLocation(assignment.left)?.valueDeclaration,i=owner.parameters.indexOf(formal),fm=model.params[i];
    if(i<0||formal.parent!==owner||!selected(assignment.left,formal,ts.SymbolFlags.Value)||!selected(rhs.left,formal,ts.SymbolFlags.Value)||!selected(formal.name,formal,ts.SymbolFlags.Value)||formal.dotDotDotToken||formal.questionToken||formal.initializer||formal.modifiers?.length||!real(formal.type,K.NumberKeyword,"number")||!mapped(formal,fm)||fm.name!==m.name||fm.type!=="number")return null;
    ctx.actualExpressionComments ??=compilerComments(file);if(ctx.actualExpressionComments!.some((c: any) =>c.pos<st.end&&st.getStart(file)<c.end))return null;
    const sc=st.getChildren(file),ac=assignment.getChildren(file),rc=rhs.getChildren(file),pc=formal.getChildren(file);
    if(sc.length!==2||sc[0]!==assignment||!real(sc[1],K.SemicolonToken,";")||sc[1].end!==st.end||ac.length!==3||ac[0]!==assignment.left||ac[1]!==assignment.operatorToken||ac[2]!==rhs||rc.length!==3||rc[0]!==rhs.left||rc[1]!==rhs.operatorToken||rc[2]!==rhs.right||pc.length!==3||pc[0]!==formal.name||!real(pc[1],K.ColonToken,":")||pc[2]!==formal.type)return null;
    return {value:v,node:rhs};
  }
  // LIRA-195: prove direct ordinary while comparisons after their actual
  // owner and all sibling models survived. Never admit nested/other loop
  // contexts, nor let an earlier grouped-expression profile enable this.
  function strictWhileConditionSites(ownerModel: any): any{
    const out: any[] = [];
    if(!whileConditionMode&&!inclusiveWhileMode||ownerModel?.op!=="define"||ownerModel.kind!=="function"||!Array.isArray(ownerModel.body))return out;
    const owner=origins.get(ownerModel),body=owner?.body;
    const real=(n: any, k: any, spelling: any) =>n?.kind===k&&n.getText(file)===spelling;
    function selected(id: any, d: any): any{const sym=checker.getSymbolAtLocation(id);return sym?.declarations?.length===1&&sym.declarations[0]===d&&d?.name&&strictIdentifier(d.name)&&!diagnosedName(d.name);}
    function numeric(n: any): any{return !!n&&checker.getTypeAtLocation(n).flags===ts.TypeFlags.Number;}
    function ref(m: any, n: any, d: any): any{return !!n&&strictIdentifier(n)&&selected(n,d)&&m?.kind==="ref"&&m.name===n.text&&origins.get(m)===n;}
    function block(n: any, models: any): any{
      if(!n||!nodeIs("isBlock", n)||!Array.isArray(models)||n.statements.length!==models.length||!models.every((m: any, i: any) =>origins.get(m)===n.statements[i]&&n.statements[i].parent===n))return false;
      const t=n.getChildren(file),l=t[1]?.getChildren(file);
      return t.length===3&&real(t[0],K.OpenBraceToken,"{")&&t[0].end===n.statements.pos&&t[1].kind===K.SyntaxList&&t[1].pos===n.statements.pos&&t[1].end===n.statements.end&&l.length===models.length&&l.every((x: any, i: any) =>x===n.statements[i])&&real(t[2],K.CloseBraceToken,"}")&&t[2].end===n.end;
    }
    const diagnosed=(n: any) =>diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end);
    if(!owner||!nodeIs("isFunctionDeclaration", owner)||owner.parent!==file||!owner.name||!strictIdentifier(owner.name)||!selected(owner.name,owner)||owner.asteriskToken||owner.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||!body||body.parent!==owner||!block(body,ownerModel.body)||containsOpaque({params:ownerModel.params,returns:ownerModel.returns,typeBounds:ownerModel.typeBounds})||structurallyDiagnosedHeader(owner)||duplicateDiagnostics.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.end)||file.parseDiagnostics?.some((d: any) =>d.start<owner.end&&owner.getStart(file)<d.start+d.length)||!Array.isArray(ownerModel.params)||ownerModel.params.length!==owner.parameters.length||!ownerModel.params.every((m: any, i: any) =>origins.get(m)===owner.parameters[i]))return out;
    ctx.actualExpressionComments ??=compilerComments(file);
    const commented=(n: any) =>ctx.actualExpressionComments!.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end);
    function local(n: any, m: any, i: any): any{
      if(!n||!strictIdentifier(n)||!numeric(n))return null;
      const d=checker.getSymbolAtLocation(n)?.valueDeclaration,list=d?.parent,decl=list?.parent,j=body.statements.indexOf(decl),model=ownerModel.body[j];
      if(!d||!nodeIs("isVariableDeclaration", d)||!selected(n,d)||!ref(m,n,d)||!numeric(d.name)||!d.initializer||d.exclamationToken||d.type&&d.type.kind!==K.NumberKeyword||!nodeIs("isVariableDeclarationList", list)||!(list.flags&ts.NodeFlags.Let)||list.declarations.length!==1||!nodeIs("isVariableStatement", decl)||decl.modifiers?.length||decl.parent!==body||j<0||j>=i||model?.op!=="define"||model.kind!=="variable"||model.name!==(d.name).text||origins.get(model)!==decl||origins.get(model.init)!==d.initializer||containsOpaque(model)||diagnosed(decl)||commented(decl))return null;
      const v=d.initializer,vm=model.init;
      if(nodeIs("isNumericLiteral", v)){
        if(vm?.kind!=="literal"||vm.type!=="number"||typeof vm.value!=="number"||!Number.isFinite(vm.value))return null;
      }else{
        if(!strictIdentifier(v)||!numeric(v))return null;
        const p=checker.getSymbolAtLocation(v)?.valueDeclaration,k=owner.parameters.indexOf(p),pm=ownerModel.params[k];
        if(!p||k<0||!nodeIs("isParameter", p)||p.parent!==owner||!strictIdentifier(p.name)||(p.name).text==="this"||p.modifiers?.length||p.dotDotDotToken||p.questionToken||!numeric(p.name)||!ref(vm,v,p)||origins.get(pm)!==p||pm.name!==(p.name).text||diagnosed(p)||containsOpaque(pm))return null;
        // The modeled earlier parameter may have an exact ordinary default
        // (including the genuine array.length default), not a guessed type.
        if(p.initializer&&origins.get(pm.default)!==p.initializer)return null;
      }
      return d;
    }
    // LIRA-261: independent inclusive comparison only after one genuine
    // immediately preceding ordered mutable let group. The old separate
    // declaration proof and old < profile remain independent.
    function inclusive(n: any, e: any, c: any, i: any): any{
      if(!inclusiveWhileMode||!expressionMode||owner.typeParameters?.length||owner.name.parent!==owner||!owner.getChildren(file).some((t: any) =>real(t,K.FunctionKeyword,"function"))||diagnosed(owner)||checker.resolveName((owner.name).text,owner,ts.SymbolFlags.Value,false)!==checker.getSymbolAtLocation(owner.name)||file.statements.some((x: any) =>x!==owner&&nodeIs("isFunctionDeclaration", x)&&x.name?.text===(owner.name).text))return false;
      const st=body.statements[i-1],gm=ownerModel.body[i-1],list=st?.declarationList,ds=list?.declarations;
      if(!st||!nodeIs("isVariableStatement", st)||st.parent!==body||st.end>n.getStart(file)||st.modifiers?.length||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Let)||ds.length!==2||ds.hasTrailingComma||gm?.op!=="ts.variable_group"||gm.mode!=="let"||gm.declarations?.length!==2||gm.text!==st.getText(file)||origins.get(gm)!==st||containsOpaque(gm)||diagnosed(st)||commented(st))return false;
      const sc=st.getChildren(file),lc=list.getChildren(file),ls=lc[1]?.getChildren(file);
      if(sc.length!==2||sc[0]!==list||!real(sc[1],K.SemicolonToken,";")||lc.length!==2||!real(lc[0],K.LetKeyword,"let")||lc[1].kind!==K.SyntaxList||ls.length!==3||ls[0]!==ds[0]||!real(ls[1],K.CommaToken,",")||ls[2]!==ds[1])return false;
      const mapped=(t: any, m: any) =>!!t&&!!m&&origins.get(m)===t;
      const unique=(t: any, d: any) =>selected(t,d)&&checker.getSymbolAtLocation(t)?.valueDeclaration===d&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(d.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      const ownRef=(m: any, t: any, d: any) =>ref(m,t,d)&&unique(t,d);
      for(const [j,d] of ds.entries()){
        const dm=gm.declarations[j],dc=d.getChildren(file),operand=j?e.right:e.left,cm=j?c.right:c.left;
        if(d.parent!==list||!strictIdentifier(d.name)||d.type||d.exclamationToken||!d.initializer||!numeric(d.name)||!numeric(operand)||!ownRef(cm,operand,d)||dm?.op!=="define"||dm.kind!=="variable"||dm.name!==(d.name).text||!mapped(d,dm)||!mapped(d.initializer,dm.init)||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==d.initializer||d.initializer.parent!==d)return false;
      }
      if(ds[0]===ds[1]||checker.getSymbolAtLocation(ds[0].name)===checker.getSymbolAtLocation(ds[1].name))return false;
      const zero=ds[0].initializer,zm=gm.declarations[0].init,high=ds[1].initializer,hm=gm.declarations[1].init;
      if(!real(zero,K.NumericLiteral,"0")||zm.kind!=="literal"||zm.type!=="number"||zm.value!==0||!nodeIs("isBinaryExpression", high)||!real(high.operatorToken,K.MinusToken,"-")||!strictIdentifier(high.left)||!real(high.right,K.NumericLiteral,"1")||hm.kind!=="ts.grouped_binary"||hm.operator!=="-"||hm.text!==high.getText(file)||!strictExpressions.has(hm)||!mapped(high.right,hm.right)||hm.right.kind!=="literal"||hm.right.type!=="number"||hm.right.value!==1||high.left.parent!==high||high.right.parent!==high)return false;
      const hc=high.getChildren(file),formal=checker.getSymbolAtLocation(high.left)?.valueDeclaration,j=owner.parameters.indexOf(formal),pm=ownerModel.params[j];
      if(hc.length!==3||hc[0]!==high.left||hc[1]!==high.operatorToken||hc[2]!==high.right||j<0||!nodeIs("isParameter", formal)||formal.parent!==owner||!strictIdentifier(formal.name)||(formal.name).text==="this"||formal.modifiers?.length||formal.dotDotDotToken||formal.questionToken||formal.initializer||!real(formal.type,K.NumberKeyword,"number")||!numeric(formal.name)||!numeric(high.left)||!numeric(high)||!ownRef(hm.left,high.left,formal)||!mapped(formal,pm)||pm.name!==(formal.name).text||pm.type!=="number")return false;
      const names=new Set([ds[0].name.text,ds[1].name.text,(formal.name).text]);let shadow=false;
      function visit(t: any): any{if(nodeIs("isVariableDeclaration", t)||nodeIs("isParameter", t)||nodeIs("isFunctionDeclaration", t)||nodeIs("isClassDeclaration", t))if(t.name&&bindingNames(t.name).some((id: any) =>names.has(id.text)))shadow=true;if(!shadow)ts.forEachChild(t,visit);}
      visit(n.statement);return !shadow;
    }
    // LIRA-262: only the first direct bare midpoint const of an already
    // proved inclusive while can receive the independent checked marker.
    function midpoint(n: any, m: any, e: any): any{
      if(!bareBitwiseInitializerMode)return null;
      const st=n.statement.statements[0],sm=m.body[0],list=st?.declarationList,ds=list?.declarations,d=ds?.[0],init=d?.initializer,v=sm?.init;
      const mapped=(t: any, x: any) =>!!t&&!!x&&origins.get(x)===t;
      const unique=(t: any, b: any) =>!!t&&!!b&&strictIdentifier(t)&&selected(t,b)&&checker.getSymbolAtLocation(t)?.valueDeclaration===b&&checker.getSymbolAtLocation(t)===checker.getSymbolAtLocation(b.name)&&checker.resolveName(t.text,t,ts.SymbolFlags.Value,false)===checker.getSymbolAtLocation(t);
      if(!st||!nodeIs("isVariableStatement", st)||st.parent!==n.statement||st.modifiers?.length||!list||list.parent!==st||!(list.flags&ts.NodeFlags.Const)||ds.length!==1||ds.hasTrailingComma||!d||d.parent!==list||!strictIdentifier(d.name)||!unique(d.name,d)||d.type||d.exclamationToken||!numeric(d.name)||!init||init.parent!==d||!numeric(init)||!mapped(st,sm)||sm.op!=="define"||sm.kind!=="constant"||sm.name!==(d.name).text||sm.type!==undefined||!mapped(init,v)||v.kind!=="ts.binary_operator"||v.operator!=="|"||v.text!==init.getText(file)||containsOpaque(sm)||diagnosed(st)||commented(st))return null;
      const sc=st.getChildren(file),lc=list.getChildren(file),dc=d.getChildren(file);
      if(sc.length!==2||sc[0]!==list||!real(sc[1],K.SemicolonToken,";")||lc.length!==2||!real(lc[0],K.ConstKeyword,"const")||lc[1].kind!==K.SyntaxList||lc[1].getChildren(file).length!==1||lc[1].getChildren(file)[0]!==d||dc.length!==3||dc[0]!==d.name||!real(dc[1],K.EqualsToken,"=")||dc[2]!==init)return null;
      function binary(t: any, k: any, spell: any): any{if(!t||!nodeIs("isBinaryExpression", t)||!real(t.operatorToken,k,spell)||t.left.parent!==t||t.right.parent!==t||!numeric(t))return false;const c=t.getChildren(file);return c.length===3&&c[0]===t.left&&c[1]===t.operatorToken&&c[2]===t.right;}
      function group(t: any): any{if(!t||!nodeIs("isParenthesizedExpression", t)||!numeric(t))return null;const c=t.getChildren(file);return c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===t.expression&&t.expression.parent===t&&real(c[2],K.CloseParenToken,")")&&c[2].end===t.end?t.expression:null;}
      const literal=(t: any, x: any, text: any, value: any) =>real(t,K.NumericLiteral,text)&&mapped(t,x)&&x.kind==="literal"&&x.type==="number"&&x.value===value;
      if(!binary(init,K.BarToken,"|")||!literal(init.right,v.right,"0",0))return null;
      const div=group(init.left),dm=v.left;
      if(!binary(div,K.SlashToken,"/")||!mapped(div,dm)||dm.kind!=="binary"||dm.op!=="/"||!literal(div.right,dm.right,"2",2))return null;
      const add=group(div.left),am=dm.left;
      if(!binary(add,K.PlusToken,"+")||!mapped(add,am)||am.kind!=="binary"||am.op!=="+")return null;
      const low=checker.getSymbolAtLocation(e.left)?.valueDeclaration,high=checker.getSymbolAtLocation(e.right)?.valueDeclaration;
      if(!low||!high||low===high||!unique(add.left,low)||!numeric(add.left)||!ref(am.left,add.left,low)||!unique(add.right,high)||!numeric(add.right)||!ref(am.right,add.right,high))return null;
      return {value:v,node:init};
    }
    for(const [i,n]of body.statements.entries()){
      const m=ownerModel.body[i],e=nodeIs("isWhileStatement", n)?n.expression:null,c=m?.condition;
      if(!e||!nodeIs("isBinaryExpression", e)||e.parent!==n||e.left.parent!==e||e.right.parent!==e||m.op!=="while"||origins.get(m)!==n||c?.kind!=="binary"||origins.get(c)!==e||!n.statement||n.statement.parent!==n||!block(n.statement,m.body)||containsOpaque(m)||diagnosed(n)||commented(n))continue;
      const isLess=whileConditionMode&&real(e.operatorToken,K.LessThanToken,"<")&&c.op==="<",isInclusive=inclusiveWhileMode&&real(e.operatorToken,K.LessThanEqualsToken,"<=")&&c.op==="<=";
      if(!isLess&&!isInclusive)continue;
      const t=n.getChildren(file),b=e.getChildren(file);
      if(t.length!==5||!real(t[0],K.WhileKeyword,"while")||!real(t[1],K.OpenParenToken,"(")||t[2]!==e||!real(t[3],K.CloseParenToken,")")||t[4]!==n.statement||b.length!==3||b[0]!==e.left||b[1]!==e.operatorToken||b[2]!==e.right)continue;
      if(isInclusive){if(inclusive(n,e,c,i))out.push({condition:c,root:e,inclusive:true,midpoint:midpoint(n,m,e)});continue;}
      const a=local(e.left,c.left,i),z=local(e.right,c.right,i);
      if(!a||!z||a===z)continue;
      out.push({condition:c,root:e});
    }
    return out;
  }
  return { strictBareBitwiseSelfAssignmentSite, strictWhileConditionSites };
}
