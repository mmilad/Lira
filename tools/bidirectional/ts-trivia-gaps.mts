// Nested trivia lists and documentation gap owners.
import { ts } from "./platform.mjs";
import { moduleMarker } from "./ts-source-trivia.mjs";
import { retainedNativeText } from "./native-projections.mts";
import { own, whitespace, span, pathIndex, pathNode, listFields, arrowField, memberDocKinds, docMemberModel, classMemberOwner, methodBodyOwner, propertyDocModel, signatureDocModel, propertyMemberOwner, parameterDocModel, functionTypeParamOwner, returnedArrowBodyOwner, constructorParamModel, constructorParamOwner, recordFieldOwner, ownerList } from "./ts-trivia-owners.mts";



export function nestedLists(file?: any,ir?: any,spans?: any,top?: any) {
  const out: any[]=[];
  const match=(n?: any,path?: any)=>{const r=spans[path];return !!r&&r.start===n.getStart(file)&&r.end===n.end;};
  function visit(n?: any,path?: any){
    const model=pathNode(ir,path),fields=listFields(model);
    if(!match(n,path))return;
    if(ts.isClassDeclaration(n)&&classMemberOwner(ir,path+'/members')){classMembers(n,path+'/members');return;}
    // No descent into arbitrary type children; only an actual top-level root.
    if(n.parent===file&&ts.isInterfaceDeclaration(n)&&propertyMemberOwner(ir,path+'/members')){propertyMembers(n,n,path+'/members');return;}
    if(n.parent===file&&ts.isTypeAliasDeclaration(n)&&ts.isFunctionTypeNode(n.type)&&n.type.parent===n&&match(n.type,path+'/type')&&functionTypeParamOwner(ir,path+'/type/params')){functionTypeParams(n,n.type,path+'/type/params');return;}
    if(n.parent===file&&ts.isTypeAliasDeclaration(n)&&ts.isTypeLiteralNode(n.type)&&n.type.parent===n&&match(n.type,path+'/type')&&propertyMemberOwner(ir,path+'/type/members')){propertyMembers(n,n.type,path+'/type/members');return;}
    const field=arrowField(model);
    if(field){
      let a;
      if(field==='init'&&ts.isVariableStatement(n)&&n.declarationList.declarations.length===1){
        const d=n.declarationList.declarations[0];
        if(ts.isIdentifier(d.name)&&d.name.getText(file)===model.name)a=d.initializer;
      }else if(field==='value'&&ts.isExpressionStatement(n)&&ts.isBinaryExpression(n.expression)&&n.expression.operatorToken.kind===ts.SyntaxKind.EqualsToken&&ts.isIdentifier(n.expression.left)&&n.expression.left.getText(file)===model.name)a=n.expression.right;
      // The writer uses one explicit parenthesis. The exact arrow span must
      // still match; raw-AST checks separately refuse any changed grouping.
      if(a&&ts.isParenthesizedExpression(a))a=a.expression;
      if(a&&ts.isArrowFunction(a)&&ts.isBlock(a.body)&&match(a,path+'/'+field))branch(a.body,path+'/'+field+'/body');
      return;
    }
    if(!fields.length)return;
    if(ts.isFunctionDeclaration(n)&&model.op==='define'&&model.kind==='function'&&n.body){
      // Do not widen arrowField or descend into a returned expression. Only
      // the actual immediate marked return of this exact top-level owner.
      const p=path+'/body/0',q=p+'/value',ret: any=n.body.statements[0],a=ret?.expression;
      if(returnedArrowBodyOwner(ir,q+'/body')&&n.parent===file&&n.name&&ts.isIdentifier(n.name)&&n.name.text===model.name&&n.name.getText(file)===model.name&&n.body.parent===n&&n.body.statements.length===1&&ret.parent===n.body&&ts.isReturnStatement(ret)&&match(ret,p)&&a&&ts.isArrowFunction(a)&&a.parent===ret&&match(a,q)&&ts.isBlock(a.body)&&a.body.parent===a)branch(a.body,q+'/body');
      branch(n.body,path+'/body');
    }
    else if(ts.isIfStatement(n)&&model.op==='if'){
      if(recordFieldOwner(ir,path+'/then/0/value/fields'))recordFields(n,path);
      branch(n.thenStatement,path+'/then');
      if(n.elseStatement)branch(n.elseStatement,path+'/else');
    }else if(ts.isWhileStatement(n)&&model.op==='while'||ts.isForStatement(n)&&model.op==='ts.for'||ts.isForOfStatement(n)&&['for','ts.for_of'].includes(model.op))branch(n.statement,path+'/body');
  }
  function recordFields(owner?: any,ifPath?: any){
    const base=ifPath+'/then/0',valuePath=base+'/value',path=valuePath+'/fields',owned=recordFieldOwner(ir,path);
    const then=owner.thenStatement,e=then?.expression,n=e?.right;
    // The marker is independently proved by the strict importer. Recheck
    // this exact direct compiler site, not a nearest descendant object.
    if(!owned||owner.elseStatement||!ts.isBlock(owner.parent)||!owner.parent.statements.includes(owner)||!match(owner.expression,ifPath+'/condition')||!ts.isExpressionStatement(then)||then.parent!==owner||!match(then,base)||!e||!ts.isBinaryExpression(e)||e.parent!==then||e.operatorToken.kind!==ts.SyntaxKind.EqualsToken||e.operatorToken.getText(file)!=='='||!ts.isElementAccessExpression(e.left)||e.left.parent!==e||!match(e.left,base+'/target')||!n||!ts.isObjectLiteralExpression(n)||n.parent!==e||!match(n,valuePath)||n.properties.length!==owned.items.length)return;
    const tokens=n.getChildren(file),opens=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.OpenBraceToken),closes=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.CloseBraceToken),lists=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.SyntaxList&&t.pos===n.properties.pos&&t.end===n.properties.end);
    if(opens.length!==1||closes.length!==1||lists.length!==1)return;
    const [open]=opens,[close]=closes,[list]=lists,end=close.getStart(file);
    if(open.getText(file)!=='{'||close.getText(file)!=='}'||open.end!==n.properties.pos||n.properties.end>end||close.end!==n.end||open.end>end)return;
    const children=list.getChildren(file),trailing=!!n.properties.hasTrailingComma;
    if(children.length!==2*n.properties.length-1+(trailing?1:0))return;
    const anchors=[];
    for(const [i,p]of n.properties.entries()){
      const model=owned.items[i],fieldPath=path+'/'+i,separator=i?children[2*i-1]:null,start=p.getStart(file);
      if(children[2*i]!==p||!ts.isPropertyAssignment(p)||p.parent!==n||(p as any).jsDoc?.length||!ts.isIdentifier(p.name)||p.name.parent!==p||p.name.text!==model.name||p.name.getText(file)!==model.name||p.name.getStart(file)!==start||!p.initializer||p.initializer.parent!==p||!match(p.initializer,fieldPath+'/value')||p.initializer.end!==p.end)return;
      const parts=p.getChildren(file),colon=parts[1];
      if(parts.length!==3||parts[0]!==p.name||parts[2]!==p.initializer||colon?.kind!==ts.SyntaxKind.ColonToken||colon.getText(file)!==':'||p.name.end>colon.getStart(file)||colon.end>p.initializer.getStart(file))return;
      if(separator&&(separator.kind!==ts.SyntaxKind.CommaToken||separator.getText(file)!==','||separator.getStart(file)<n.properties[i-1].end||separator.end>start))return;
      if(start<open.end||start>=p.end||p.end>end)return;
      anchors.push({...span(p),node:p,path:fieldPath,model,...(separator?{gapStart:separator.end}:{})});
    }
    const last: any=n.properties.at(-1),tail: any=children.at(-1);
    if(trailing?(tail.kind!==ts.SyntaxKind.CommaToken||tail.getText(file)!==','||tail.getStart(file)<last.end||tail.end!==n.properties.end):last.end!==n.properties.end)return;
    out.push({owner:path,anchors,start:open.end,end,recordFields:true});
  }
  function exactSignatureType(type?: any,model?: any,path?: any){
    return !!type&&model!==undefined&&model!==null&&model?.kind!=='opaque'&&(typeof model==='string'?type.getText(file)===model:match(type,path));
  }
  function signatureMatches(node?: any,model?: any,path?: any){
    if(!signatureDocModel(model)||!(ts.isCallSignatureDeclaration(node)&&model.kind==='ts.call_signature'||ts.isConstructSignatureDeclaration(node)&&model.kind==='ts.construct_signature')||node.typeParameters||(node as any).modifiers?.length||!node.type||node.type.parent!==node||!exactSignatureType(node.type,model.returns,path+'/returns')||node.parameters.length!==model.params.length)return false;
    return node.parameters.every((p?: any, i?: any) =>{
      const m=model.params[i],paramPath=path+'/params/'+i;
      return m&&p.parent===node&&match(p,paramPath)&&ts.isIdentifier(p.name)&&p.name.getText(file)===m.name&&p.name.text===m.name&&!p.initializer&&!p.modifiers?.length&&p.type?.parent===p&&!!p.questionToken===!!m.optional&&!!p.dotDotDotToken===!!m.rest&&exactSignatureType(p.type,m.type,paramPath+'/type');
    });
  }
  function functionTypeParams(root?: any,n?: any,path?: any){
    const owned=functionTypeParamOwner(ir,path),alias=pathNode(ir,path.replace(/\/type\/params$/u,''));
    if(!owned||!root.name||!ts.isIdentifier(root.name)||root.name.getText(file)!==alias?.name||n.typeParameters||!n.type||n.type.parent!==n||!exactSignatureType(n.type,alias.type.returns,path.replace(/\/params$/u,'/returns'))||n.parameters.length!==owned.items.length)return;
    const tokens=n.getChildren(file),opens=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.OpenParenToken),closes=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.CloseParenToken),arrows=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.EqualsGreaterThanToken),lists=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.SyntaxList&&t.pos===n.parameters.pos&&t.end===n.parameters.end);
    if(opens.length!==1||closes.length!==1||arrows.length!==1||lists.length!==1)return;
    const [open]=opens,[close]=closes,[arrow]=arrows,[list]=lists,end=close.getStart(file);
    if(open.getText(file)!=='('||close.getText(file)!==')'||arrow.getText(file)!=='=>'||open.end!==n.parameters.pos||n.parameters.end>end||close.end>arrow.getStart(file)||arrow.end>n.type.getStart(file))return;
    const children=list.getChildren(file),trailing=!!n.parameters.hasTrailingComma;
    if(children.length!==2*n.parameters.length-1+(trailing?1:0))return;
    const anchors=[];
    for(const [i,p]of n.parameters.entries()){
      const model=owned.items[i],paramPath=path+'/'+i,separator=i?children[2*i-1]:open,start=p.getStart(file);
      if(children[2*i]!==p||p.parent!==n||!match(p,paramPath)||!ts.isIdentifier(p.name)||p.name.text!==model.name||p.name.getText(file)!==model.name||p.initializer||p.modifiers?.length||p.dotDotDotToken||p.type?.parent!==p||!!p.questionToken!==!!model.optional||!exactSignatureType(p.type,model.type,paramPath+'/type'))return;
      if(i&&(separator.kind!==ts.SyntaxKind.CommaToken||separator.getText(file)!==','||separator.getStart(file)<n.parameters[i-1].end))return;
      if(separator.end>start||start>=p.end||p.end>end)return;
      anchors.push({...span(p),node:p,path:paramPath,model,gapStart:separator.end});
    }
    const last: any=n.parameters.at(-1),tail: any=children.at(-1);
    if(trailing?(tail.kind!==ts.SyntaxKind.CommaToken||tail.getText(file)!==','||tail.getStart(file)<last.end||tail.end!==n.parameters.end):last.end!==n.parameters.end)return;
    out.push({owner:path,anchors,start:open.end,end,functionTypeParams:true});
  }
  function constructorParams(root?: any,n?: any,path?: any){
    const owned=constructorParamOwner(ir,path),model=pathNode(ir,path.replace(/\/params$/u,''));
    if(!owned||!ts.isConstructorDeclaration(n)||n.parent!==root||!n.body||!ts.isBlock(n.body)||n.body.parent!==n||n.parameters.length!==owned.items.length||n.modifiers?.some((t?: any) =>![ts.SyntaxKind.PublicKeyword,ts.SyntaxKind.ProtectedKeyword,ts.SyntaxKind.PrivateKeyword].includes(t.kind))||Object.keys(model.modifiers??{}).some((k?: any) =>!n.modifiers?.some((t?: any) =>t.getText(file)===k))||n.modifiers?.some((t?: any) =>!model.modifiers?.[t.getText(file)]))return;
    const tokens=n.getChildren(file),keywords=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.ConstructorKeyword),opens=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.OpenParenToken),closes=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.CloseParenToken),lists=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.SyntaxList&&t.pos===n.parameters.pos&&t.end===n.parameters.end);
    if(keywords.length!==1||opens.length!==1||closes.length!==1||lists.length!==1)return;
    const [keyword]=keywords,[open]=opens,[close]=closes,[list]=lists,end=close.getStart(file);
    if(keyword.getText(file)!=='constructor'||open.getText(file)!=='('||close.getText(file)!==')'||keyword.end>open.getStart(file)||open.end!==n.parameters.pos||n.parameters.end>end||close.end>n.body.getStart(file))return;
    const children=list.getChildren(file),trailing=!!n.parameters.hasTrailingComma;
    if(children.length!==2*n.parameters.length-1+(trailing?1:0))return;
    const anchors=[];
    for(const [i,p]of n.parameters.entries()){
      const model=owned.items[i],paramPath=path+'/'+i,separator=i?children[2*i-1]:open,start=p.getStart(file),mods=p.modifiers??[];
      if(children[2*i]!==p||p.parent!==n||!match(p,paramPath)||!ts.isIdentifier(p.name)||p.name.text!==model.name||p.name.getText(file)!==model.name||p.initializer||p.questionToken||p.dotDotDotToken||p.type?.parent!==p||!exactSignatureType(p.type,model.type,paramPath+'/type'))return;
      if(model.kind==='ts.parameter_property'?(mods.length!==model.modifiers.length||mods.some((t?: any, k?: any) =>t.parent!==p||![ts.SyntaxKind.PublicKeyword,ts.SyntaxKind.ProtectedKeyword,ts.SyntaxKind.PrivateKeyword,ts.SyntaxKind.ReadonlyKeyword].includes(t.kind)||t.getText(file)!==model.modifiers[k])):mods.length)return;
      if(i&&(separator.kind!==ts.SyntaxKind.CommaToken||separator.getText(file)!==','||separator.getStart(file)<n.parameters[i-1].end))return;
      if(separator.end>start||start>=p.end||p.end>end)return;
      anchors.push({...span(p),node:p,path:paramPath,model,gapStart:separator.end});
    }
    const last: any=n.parameters.at(-1),tail: any=children.at(-1);
    if(trailing?(tail.kind!==ts.SyntaxKind.CommaToken||tail.getText(file)!==','||tail.getStart(file)<last.end||tail.end!==n.parameters.end):last.end!==n.parameters.end)return;
    out.push({owner:path,anchors,start:open.end,end,constructorParams:true});
  }
  function propertyMembers(root?: any,n?: any,path?: any){
    const owned=propertyMemberOwner(ir,path),model=pathNode(ir,path.replace(/(?:\/type)?\/members$/u,''));
    if(!owned||!root.name||!ts.isIdentifier(root.name)||root.name.text!==model?.name)return;
    const tokens=n.getChildren(file),opens=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.OpenBraceToken),closes=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.CloseBraceToken);
    if(opens.length!==1||closes.length!==1)return;
    const [open]=opens,[close]=closes,end=close.getStart(file);
    if(open.getText(file)!=='{'||close.getText(file)!=='}'||open.end!==n.members.pos||n.members.end!==(n.members.at(-1)?.end??open.end)||n.members.end>end||close.end!==n.end||open.end>end)return;
    if(n.members.length!==owned.items.length||!n.members.every((child?: any, i?: any) =>child.parent===n&&match(child,path+'/'+i)&&child.getLastToken(file)?.kind===ts.SyntaxKind.SemicolonToken&&child.getLastToken(file).getText(file)===';'))return;
    const anchors=n.members.map((node?: any, i?: any) =>{
      const model=owned.items[i],memberPath=path+'/'+i;
      // Primitive/shared named types are strings with exact compiler text;
      // structured types require their actual mapped compiler type span.
      const typeMatches=ts.isPropertySignature(node)&&node.type&&(typeof model?.type==='string'?node.type.getText(file)===model.type:match(node.type,memberPath+'/type'));
      return {...span(node),node,path:memberPath,model,typeMatches,signatureMatches:owned.signatureMembers&&signatureMatches(node,model,memberPath)};
    });
    if(anchors.some((a?: any, i?: any) =>a.start<open.end||a.start>=a.end||a.end>end||i&&anchors[i-1].end>a.start))return;
    out.push({owner:path,anchors,start:open.end,end,propertyMembers:true,signatureMembers:owned.signatureMembers});
  }
  function classMembers(n?: any,path?: any){
    const owned=classMemberOwner(ir,path);if(!owned||!n.name||!ts.isIdentifier(n.name))return;
    // Only the direct ClassDeclaration braces around this actual members
    // NodeArray are eligible, never braces in a type or method descendant.
    const tokens=n.getChildren(file),opens=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.OpenBraceToken),closes=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.CloseBraceToken);
    if(opens.length!==1||closes.length!==1)return;
    const [open]=opens,[close]=closes,end=close.getStart(file);
    if(open.getText(file)!=='{'||close.getText(file)!=='}'||open.end!==n.members.pos||n.members.end!==(n.members.at(-1)?.end??open.end)||n.members.end>end||close.end!==n.end||open.end>end)return;
    if(n.members.length!==owned.items.length||!n.members.every((child?: any, i?: any) =>child.parent===n&&match(child,path+'/'+i)))return;
    const anchors=n.members.map((node?: any, i?: any) =>({...span(node),node,path:path+'/'+i,model:owned.items[i]}));
    if(anchors.some((a?: any, i?: any) =>a.start<open.end||a.start>=a.end||a.end>end||i&&anchors[i-1].end>a.start))return;
    out.push({owner:path,anchors,start:open.end,end,classMembers:true});
    // Do not call visit() recursively on class members. Only the exact
    // immediate modeled named method and its direct Block are eligible.
    for(const a of anchors){
      const q=a.node,m=a.model,bodyPath=a.path+'/body',paramPath=a.path+'/params';
      if(constructorParamOwner(ir,paramPath)&&n.parent===file&&n.name.getText(file)===pathNode(ir,path.replace(/\/members$/u,'')).name&&file.statements.filter((s?: any) =>ts.isClassDeclaration(s)&&s.name?.text===n.name.text).length===1&&n.members.filter(ts.isConstructorDeclaration).length===1)constructorParams(n,q,paramPath);
      if(!methodBodyOwner(ir,bodyPath)||!ts.isMethodDeclaration(q)||!q.name||!ts.isIdentifier(q.name)||q.name.text!==m.name||q.asteriskToken||q.modifiers?.some((t?: any) =>t.kind===ts.SyntaxKind.Decorator)||!q.body||!ts.isBlock(q.body)||q.body.parent!==q)continue;
      branch(q.body,bodyPath);
    }
  }
  function branch(n?: any,path?: any){
    const owned=ownerList(ir,path);if(!owned)return;
    const nodes=ts.isBlock(n)?n.statements:[n];
    if(nodes.length!==owned.items.length||!nodes.every((child?: any, i?: any) =>match(child,path+'/'+i)))return;
    if(ts.isBlock(n)){
      const open=n.getFirstToken(file),close=n.getLastToken(file);
      if(owned.methodBody||owned.returnedArrowBody){
        // Unlike a guessed descendant block, verify actual direct braces
        // and the compiler statement NodeArray of the method body exactly.
        const tokens=n.getChildren(file),opens=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.OpenBraceToken),closes=tokens.filter((t?: any) =>t.kind===ts.SyntaxKind.CloseBraceToken);
        if(opens.length!==1||closes.length!==1||open!==opens[0]||close!==closes[0]||open.getText(file)!=='{'||close.getText(file)!=='}'||open.end!==n.statements.pos||n.statements.end!==(nodes.at(-1)?.end??open.end)||n.statements.end>close.getStart(file)||close.end!==n.end||nodes.some((c?: any) =>c.parent!==n||c.getStart(file)>=c.end))return;
      }
      if(open?.kind!==ts.SyntaxKind.OpenBraceToken||close?.kind!==ts.SyntaxKind.CloseBraceToken||open.end>close.getStart(file))return;
      const anchors=nodes.map((node?: any, i?: any) =>({...span(node),node,path:path+'/'+i}));
      if(anchors.some((a?: any, i?: any) =>a.start<open.end||a.end>close.getStart(file)||i&&anchors[i-1].end>a.start))return;
      out.push({owner:path,anchors,start:open.end,end:close.getStart(file),...(owned.methodBody?{methodBody:true}:{}),...(owned.returnedArrowBody?{returnedArrowBody:true}:{})});
    }
    if(!owned.methodBody&&!owned.returnedArrowBody)nodes.forEach((child?: any, i?: any) =>visit(child,path+'/'+i));
  }
  for(const a of top)if(a.path)visit(a.node,a.path);
  return out;
}
export function nestedPair(lists?: any,c?: any) {
  const matches=[];
  for(const list of lists)if(list.start<=c.pos&&c.end<=list.end){
    const pair=neighbors(list.anchors,c);if(pair)matches.push({...pair,list});
  }
  return matches.length===1?matches[0]:null;
}
// A bare return/break/continue immediately preceding a gap may depend on
// ASI or an intervening line break. This first profile deliberately refuses
// that boundary rather than relying on a generated semicolon to prove it.
export function unsafeNestedASI(pair?: any,file?: any){
  const n=pair.left?.node;
  if(pair.list?.returnedArrowBody){
    const last=n?.getLastToken(file);
    // Both anchors are required, and the original left statement must have
    // its actual explicit semicolon. Never let the writer repair an ASI gap.
    return !n||!pair.right||last?.kind!==ts.SyntaxKind.SemicolonToken||last.getText(file)!==';'||last.end!==n.end;
  }
  if(pair.list?.classMembers&&n){
    // A previous member whose body ends in a real brace, or whose explicit
    // semicolon ends the member, is proven. Field ASI and other uncertain
    // preceding member boundaries are not normalised by adding punctuation.
    const last=n.getLastToken(file)?.kind;
    return last!==ts.SyntaxKind.SemicolonToken&&!(memberDocKinds.has(n.kind)&&n.body&&last===ts.SyntaxKind.CloseBraceToken);
  }
  if(pair.list?.methodBody&&n){
    // This first method lane is conservative: a left statement must end in
    // an explicit semicolon or a proven final explicit statement Block.
    if(n.getLastToken(file)?.kind===ts.SyntaxKind.SemicolonToken)return false;
    const block=ts.isBlock(n)?n:ts.isIfStatement(n)?n.elseStatement??n.thenStatement:ts.isWhileStatement(n)||ts.isForStatement(n)||ts.isForOfStatement(n)||ts.isForInStatement(n)?n.statement:ts.isFunctionDeclaration(n)?n.body:null;
    return !block||!ts.isBlock(block)||block.end!==n.end||block.getLastToken(file)?.kind!==ts.SyntaxKind.CloseBraceToken||block.getLastToken(file)?.getText(file)!=='}';
  }
  return !!n&&(ts.isReturnStatement(n)&&!n.expression||ts.isBreakStatement(n)||ts.isContinueStatement(n))&&n.getLastToken(file)?.kind!==ts.SyntaxKind.SemicolonToken;
}
export function gapAnchorIndex(path?: any,owner?: any){
  if(owner===undefined)return pathIndex(path);
  if(typeof path!=='string'||!path.startsWith(owner+'/'))return -2;
  const tail=path.slice(owner.length+1);return /^(0|[1-9]\d*)$/.test(tail)?Number(tail):-2;
}
export function compareOrder(a?: any,b?: any){for(let i=0;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])return a[i]-b[i];return a.length-b.length;}
// Native declaration statements only. Nested documentation is admitted only
// inside an already-proven compiler statement list, never an arbitrary node.
const docRootKinds=new Set([ts.SyntaxKind.FunctionDeclaration,ts.SyntaxKind.ClassDeclaration,ts.SyntaxKind.VariableStatement,ts.SyntaxKind.TypeAliasDeclaration,ts.SyntaxKind.InterfaceDeclaration,ts.SyntaxKind.EnumDeclaration,ts.SyntaxKind.ModuleDeclaration]);
const nestedDocKinds=new Set([ts.SyntaxKind.FunctionDeclaration,ts.SyntaxKind.VariableStatement]);
export function docAttachment(docs?: any,c?: any){return docs.find((d?: any) =>d.start===c.pos&&d.end===c.end);}
// LIRA-201: only actual compiler-attached documentation on the first
// complete named import or named external re-export. This is not a new
// declaration kind for arbitrary top/nested gaps.
export function firstNamedModuleRoot(neighbor?: any,file?: any){
  const a=neighbor.right,n=a?.node,m=a?.model;
  if(neighbor.list||neighbor.left||a?.path!=='/body/0'||n!==file.statements[0]||n.parent!==file||!m||retainedNativeText(m)!==undefined||n.attributes||n.assertClause||!n.moduleSpecifier||!ts.isStringLiteral(n.moduleSpecifier)||m.source!==n.moduleSpecifier.text)return null;
  let elements,whole;
  if(ts.isImportDeclaration(n)&&m.op==='import'&&m.style==='named'){
    const c=n.importClause;
    if(!c||c.name||c.phaseModifier&&c.phaseModifier!==ts.SyntaxKind.TypeKeyword||!c.namedBindings||!ts.isNamedImports(c.namedBindings))return null;
    elements=c.namedBindings.elements;whole=c.isTypeOnly;
  }else if(ts.isExportDeclaration(n)&&m.op==='export'&&!own(m,'style')&&n.exportClause&&ts.isNamedExports(n.exportClause)){
    elements=n.exportClause.elements;whole=n.isTypeOnly;
  }else return null;
  if(!!m.typeOnly!==!!whole||!Array.isArray(m.items)||!elements.length||m.items.length!==elements.length)return null;
  if(!elements.every((e?: any, i?: any) =>{
    const item=m.items[i],name=e.propertyName??e.name;
    return item&&ts.isIdentifier(name)&&ts.isIdentifier(e.name)&&item.name===name.text&&item.alias===(e.propertyName?e.name.text:null)&&!!item.typeOnly===!!e.isTypeOnly;
  }))return null;
  return n;
}
export const specialModuleHeaderComment=(text?: any) =>/[@#](?:__PURE__|__NO_SIDE_EFFECTS__|ts-(?:check|nocheck|ignore|expect-error))\b/iu.test(text);
export function firstNamedModuleDoc(d?: any,neighbor?: any,file?: any){
  const n: any=firstNamedModuleRoot(neighbor,file);
  if(!n||!d||d.node!==n)return null;
  const doc=(n as any).jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text)return null;
  // Compiler pragmas are checked separately; do not extend this lane to
  // annotation/directive spellings treated specially by other tooling.
  if(specialModuleHeaderComment(text))return null;
  return {owner:neighbor.right.path,ordinal:d.ordinal};
}
function directSignatureDoc(d?: any,neighbor?: any,file?: any){
  const a=neighbor.right,n=a?.node;
  if(!neighbor.list?.signatureMembers||!a?.path||!a.signatureMatches||!d||d.node!==n)return null;
  const doc=(n as any).jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text||specialModuleHeaderComment(text))return null;
  return {owner:a.path,ordinal:d.ordinal};
}
function directPropertyDoc(d?: any,neighbor?: any,file?: any){
  const a=neighbor.right,n=a?.node,m=a?.model;
  if(!neighbor.list?.propertyMembers||!a?.path||!a.typeMatches||!d||d.node!==n||!propertyDocModel(m)||!ts.isPropertySignature(n)||!ts.isIdentifier(n.name)||n.name.text!==m.name||n.name.getText(file)!==m.name||!n.type||n.type.parent!==n||(n as any).initializer)return null;
  const modifiers=n.modifiers??[],readonly=modifiers.some((t?: any) =>t.kind===ts.SyntaxKind.ReadonlyKeyword);
  if(modifiers.some((t?: any) =>t.kind!==ts.SyntaxKind.ReadonlyKeyword)||modifiers.length>1||readonly!==!!(m.kind==='ts.property_signature'?m.readonly:m.modifiers?.readonly)||!!n.questionToken!==!!m.optional)return null;
  const doc=(n as any).jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text||specialModuleHeaderComment(text))return null;
  return {owner:a.path,ordinal:d.ordinal};
}
function directFunctionTypeParamDoc(d?: any,neighbor?: any,file?: any){
  const a=neighbor.right,n=a?.node;
  if(!neighbor.list?.functionTypeParams||!a?.path||!d||d.node!==n||!ts.isParameter(n)||!parameterDocModel(a.model)||d.start<a.gapStart||d.end>a.start)return null;
  const doc=(n as any).jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text||specialModuleHeaderComment(text))return null;
  return {owner:a.path,ordinal:d.ordinal};
}
function directConstructorParamDoc(d?: any,neighbor?: any,file?: any){
  const a=neighbor.right,n=a?.node;
  if(!neighbor.list?.constructorParams||!a?.path||!d||d.node!==n||!ts.isParameter(n)||a.model?.kind!=='ts.parameter_property'||!constructorParamModel(a.model)||d.start<a.gapStart||d.end>a.start)return null;
  // Deliberately only documentation on its own line after the actual
  // separator and before the actual parameter; inline docs stay deferred.
  const start=file.getLineAndCharacterOfPosition(d.start),end=file.getLineAndCharacterOfPosition(d.end);
  if(start.line<=file.getLineAndCharacterOfPosition(a.gapStart).line||end.line>=file.getLineAndCharacterOfPosition(a.start).line||!whitespace(file.text.slice(file.getLineStarts()[start.line],d.start)))return null;
  const doc=(n as any).jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text||specialModuleHeaderComment(text))return null;
  return {owner:a.path,ordinal:d.ordinal};
}
export function gapDocOwner(d?: any,neighbor?: any,file?: any){
  if(neighbor.list?.constructorParams)return directConstructorParamDoc(d,neighbor,file);
  if(neighbor.list?.functionTypeParams)return directFunctionTypeParamDoc(d,neighbor,file);
  if(neighbor.list?.methodBody||neighbor.list?.returnedArrowBody)return null;
  if(neighbor.list?.propertyMembers)return directPropertyDoc(d,neighbor,file)??directSignatureDoc(d,neighbor,file);
  if(neighbor.list?.classMembers){
    const a=neighbor.right,n=a?.node,m=a?.model;
    if(!d||!a?.path||d.node!==n||!docMemberModel(m)||memberDocKinds.get(n.kind)!==m.kind||n.modifiers?.some((t?: any) =>t.kind===ts.SyntaxKind.Decorator)||m.kind!=='constructor'&&(!n.name||!ts.isIdentifier(n.name)||n.name.text!==m.name))return null;
    return {owner:a.path,ordinal:d.ordinal};
  }
  const moduleDoc=firstNamedModuleDoc(d,neighbor,file);if(moduleDoc)return moduleDoc;
  const kinds=neighbor.list?nestedDocKinds:docRootKinds;
  return d&&neighbor.right?.path&&d.node===neighbor.right.node&&kinds.has(d.node.kind)?{owner:neighbor.right.path,ordinal:d.ordinal}:null;
}

// A reserved emitted module marker consumes its first line only. Subsequent
// identical ordinary comments are not metadata. Its synthetic separator is
// deliberately outside the exact user trivia table.
export const firstBoundary=(text?: any) =>moduleMarker(text)?.[0].length??0;
export function neighbors(anchors?: any,c?: any): any {
  let left=null,right=null;
  for(const a of anchors){if(a.end<=c.pos)left=a;else if(c.end<=a.start){right=a;break;}else return null;}
  return {left,right};
}
export function gapRange(text?: any,neighbor?: any){return {start:neighbor.left?.end??neighbor.list?.start??firstBoundary(text),end:neighbor.right?.start??neighbor.list?.end??text.length};}
// The new terminal parameter lane alone excludes the actual separating
// comma from the trivia interval. Ordinary statement/member gaps are unchanged.
export function functionTypeParamGap(neighbor?: any){
  const a=neighbor.right;
  return a&&Number.isSafeInteger(a.gapStart)&&a.gapStart<=a.start?{start:a.gapStart,end:a.start}:null;
}
// A property lane requires both actual neighboring fields. No leading,
// pre-comma or trailing trivia, and no global punctuation normalization.
export function recordFieldGap(neighbor?: any){
  const a=neighbor.right;
  return neighbor.left&&a&&Number.isSafeInteger(a.gapStart)&&neighbor.left.end<=a.gapStart&&a.gapStart<=a.start?{start:a.gapStart,end:a.start}:null;
}
export function consecutive(left?: any,right?: any,count?: any,owner?: any){
  const a=left===null?-1:gapAnchorIndex(left,owner),b=right===null?count:gapAnchorIndex(right,owner);
  return Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=-1&&a<count&&b>=0&&b<=count&&b===a+1;
}
