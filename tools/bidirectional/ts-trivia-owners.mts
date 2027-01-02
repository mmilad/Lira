// Exact native source trivia: top-level and compiler-owned nested statement
// gaps, bounded leading class-member docs and direct ordinary method-body
// gaps, or exact-source text are proven.
// This leaf never imports the importer or either writer.
import { ts } from './platform.mjs';
import { compilerComments, compilerDocAttachments, moduleMarker, sourceDirectives } from './ts-source-trivia.mjs';
import { strictCleanComparatorChainProfile, strictReturnedListGroupingProfile, strictBareBitwiseSelfAssignmentProfile, hasBareBitwiseSelfAssignmentRhsMetadata, strictArrayLengthElseProfile, strictGenericForOfComparatorProfile, strictBareBitwiseInitializerProfile, hasBareBitwiseInitializerMetadata, strictInclusiveWhileProfile, strictDirectElseComparatorProfile, strictLexicalBlockProfile, hasLexicalBlockMetadata, retainedNativeText, strictBinderProfile, strictConstructorBinderProfile, strictNestedCallbackBinderProfile, strictExpressionProfile, strictTopLevelBinaryInitializerProfile, strictTopLevelConditionalInitializerProfile, strictTopLevelUnaryInitializerProfile, strictRawTemplateProfile, hasRawTemplateMetadata, strictDefaultExpressionProfile, strictBareReturnedArrowProfile, strictReturnedArrowConditionalProfile, strictUnbracedThenProfile, strictOverloadConditionProfile, strictOverloadReturnProfile, strictOverloadAssignmentProfile, strictOverloadArrowArgumentProfile, strictOverloadConditionSuffixProfile, strictOverloadBareCallProfile, strictOverloadBareCallHeadProfile, hasBareOverloadCallMetadata, hasBareArrowArgumentMetadata, hasBareAssignmentRhsMetadata, hasUnbracedThenMetadata, hasBareReturnedArrowMetadata, strictDirectElseIfProfile, hasDirectElseIfMetadata, strictDirectElseIfArmsProfile, hasDirectElseIfArmsMetadata, strictPredicateInstanceofProfile, hasBarePredicateInstanceofMetadata, strictOverloadGuardProfile, hasOverloadGuardMetadata, strictEachArrowProfile, hasEachArrowMetadata, strictBooleanGuardProfile, hasBooleanGuardMetadata, strictCompoundBooleanReturnProfile, hasCompoundBooleanReturnMetadata, strictWhileConditionProfile, hasWhileConditionMetadata, strictComparatorArrowProfile, hasComparatorArrowMetadata, strictObjectPredicateArrowProfile, hasObjectPredicateArrowMetadata, strictObjectRecordArrowProfile, hasObjectRecordArrowMetadata, strictGenericConditionalReturnProfile, hasGenericConditionalReturnMetadata, strictRestValidatorArrowProfile, hasRestValidatorArrowMetadata, strictTypedDefaultBlockArrowProfile, hasTypedDefaultBlockArrowMetadata, strictConstructorAssertionArgumentProfile, hasConstructorAssertionArgumentMetadata, strictBlockInstanceofInitializerProfile, hasBlockInstanceofInitializerMetadata, strictBlockCompoundConditionProfile, hasBlockCompoundConditionMetadata, strictGenericRestBlockArrowProfile, hasGenericRestBlockArrowMetadata, strictGenericRestBlockUnaryOperandProfile, hasGenericRestBlockUnaryOperandMetadata, strictGenericRestBlockCompoundConditionProfile, hasGenericRestBlockCompoundConditionMetadata, strictDirectElseChildProfile, strictDirectElseChainProfile, strictOrdinaryExpressionArrowProfile, strictOrdinaryBlockArrowProfile, hasOrdinaryBlockArrowMetadata, strictOrdinaryExpressionArrowBodyProfile, hasOrdinaryExpressionArrowMetadata, hasDirectElseChainMetadata, hasDirectElseChildMetadata } from './native-projections.mts';

export const own=(o?: any,k?: any)=>!!o&&Object.hasOwn(o,k);
export const whitespace=(text?: any) =>typeof text==='string'&&/^\s*$/u.test(text);
export const span=(n?: any) =>({start:n.getStart(),end:n.end});
export const contains=(r?: any,c?: any)=>r.start<=c.pos&&c.end<=r.end;
const rootPath=(i?: any) =>'/body/'+i;
export const pathIndex=(p?: any) =>typeof p==='string'&&/^\/body\/(0|[1-9]\d*)$/.test(p)?Number(p.slice(6)):-2;
export const coverKind=(c?: any) =>c.kind===ts.SyntaxKind.SingleLineCommentTrivia?'line':'block';
export function pathNode(ir?: any,path?: any){
  if(typeof path!=='string'||!/^\/body\/(?:0|[1-9]\d*)(?:\/(?:[A-Za-z_]\w*|0|[1-9]\d*))*$/.test(path))return undefined;
  let n=ir; for(const key of path.slice(1).split('/')){if(!own(n,key))return undefined;n=n[key];}return n;
}
export function exactOwners(ir?: any,spans?: any,text?: any){
  const out: any[]=[];
  function walk(n?: any,path?: any){
    if(!n||typeof n!=='object')return;
    const r=spans[path],kept=retainedNativeText(n);
    if(r&&typeof kept==='string'&&text.slice(r.start,r.end)===kept){out.push({path,...r});return;}
    for(const [k,v] of Object.entries(n))walk(v,path+'/'+k);
  }
  walk(ir.body,'/body');return out;
}
export function roots(file?: any,ir?: any,spans?: any){
  const byRange=new Map();
  for(let i=0;i<ir.body.length;i++){const r=spans[rootPath(i)];if(!r)continue;const key=r.start+":"+r.end;byRange.set(key,byRange.has(key)?undefined:rootPath(i));}
  return file.statements.map((n?: any) =>{const r=span(n);const path=byRange.get(r.start+":"+r.end);return {...r,node:n,path,model:pathNode(ir,path)};});
}
// LIRA-171: the owner is the actual IR statement list path. Walk the two
// trees in lockstep; only explicit compiler Blocks with every immediate
// statement represented by its exact IR child/span become gap owners.
// Non-block if/loop branches can be traversed but never own a gap.
export function listFields(n?: any) {
  if(!n||retainedNativeText(n)!==undefined)return [];
  if(n.op==='define'&&n.kind==='function'||['while','for','ts.for','ts.for_of'].includes(n.op))return ['body'];
  if(n.op==='if')return ['then','else'];
  return [];
}
// LIRA-173: only directly represented block-arrow initializers and simple
// assignments. Never scan arbitrary expression children for a plausible owner.
export function arrowField(n?: any){
  if(!n||retainedNativeText(n)!==undefined)return null;
  const field=n.op==='define'&&['constant','variable'].includes(n.kind)?'init':n.op==='assign'?'value':null;
  const a=field&&own(n,field)?n[field]:null;
  return a?.kind==='lambda'&&a.receiver==='lexical'&&own(a,'body')&&Array.isArray(a.body)?field:null;
}
// LIRA-190: one terminal top-level class member-list owner; LIRA-191
// additionally admits a terminal ordinary direct named method body only.
export const memberDocKinds=new Map([[ts.SyntaxKind.Constructor,'constructor'],[ts.SyntaxKind.MethodDeclaration,'method'],[ts.SyntaxKind.GetAccessor,'getter'],[ts.SyntaxKind.SetAccessor,'setter']]);
export function docMemberModel(n?: any){return n?.op==='define'&&['constructor','method','getter','setter'].includes(n.kind)&&retainedNativeText(n)===undefined;}
export function classMemberOwner(ir?: any,path?: any){
  const match=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/members$/u.exec(path);if(!match)return null;
  const i=Number(match[1]),n=ir.body[i];
  if(!Number.isSafeInteger(i)||n?.op!=='define'||n.kind!=='class'||retainedNativeText(n)!==undefined||!own(n,'members')||!Array.isArray(n.members))return null;
  return {items:n.members,order:[2*i+1,0],classMembers:true};
}
// Only the terminal /members/j/body path of a proven top-level modeled
// class and its direct modeled named method, never arbitrary descendants.
export function methodBodyOwner(ir?: any,path?: any){
  const match=typeof path==='string'&&/^(\/body\/(?:0|[1-9]\d*)\/members)\/(0|[1-9]\d*)\/body$/u.exec(path);if(!match)return null;
  const members=classMemberOwner(ir,match[1]),j=Number(match[2]),n=members?.items[j];
  if(!members||!Number.isSafeInteger(j)||!docMemberModel(n)||n.kind!=='method'||typeof n.name!=='string'||!own(n,'body')||!Array.isArray(n.body))return null;
  return {items:n.body,order:[...members.order,2*j+1,0],methodBody:true};
}
// LIRA-202: only terminal direct interface/native alias literal member
// lists. Shared record fields lack exact compiler member spans.
export function propertyDocModel(m?: any){
  return !!m&&retainedNativeText(m)===undefined&&typeof m.name==='string'&&own(m,'type')&&m.type!==null&&m.type!==undefined&&m.type?.kind!=='opaque'&&(m.kind==='ts.property_signature'||m.op==='define'&&m.kind==='property');
}
// LIRA-217: nameless direct native interface signatures, no signature-local
// type parameters. The exact compiler parameter/return proof is below.
export function signatureDocModel(m?: any){
  return !!m&&retainedNativeText(m)===undefined&&['ts.call_signature','ts.construct_signature'].includes(m.kind)&&!own(m,'name')&&!own(m,'typeParameters')&&Array.isArray(m.params)&&own(m,'returns')&&m.returns!==null&&m.returns!==undefined&&m.returns?.kind!=='opaque';
}
export function propertyMemberOwner(ir?: any,path?: any){
  const match=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)(\/type)?\/members$/u.exec(path);if(!match)return null;
  const i=Number(match[1]),n=ir.body[i],alias=!!match[2];
  if(!Number.isSafeInteger(i)||!n||retainedNativeText(n)!==undefined)return null;
  if(alias?(n.op!=='ts.type_alias'||n.type?.kind!=='ts.type_literal'||retainedNativeText(n.type)!==undefined):!(n.op==='ts.interface'||n.op==='define'&&n.kind==='interface'))return null;
  const model=alias?n.type:n;
  if(!own(model,'members')||!Array.isArray(model.members))return null;
  return {items:model.members,order:[2*i+1,0],propertyMembers:true,signatureMembers:!alias&&n.op==='ts.interface'};
}
// LIRA-218: direct native alias FunctionType formals only. Other parameter
// lists, rest/this/local generics, and arbitrary nested types are not owners.
export function parameterDocModel(m?: any){
  return !!m&&retainedNativeText(m)===undefined&&typeof m.name==='string'&&m.name!=='this'&&!m.rest&&own(m,'type')&&m.type!==null&&m.type!==undefined&&m.type?.kind!=='opaque';
}
export function functionTypeParamOwner(ir?: any,path?: any){
  const found=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/type\/params$/u.exec(path);if(!found)return null;
  const i=Number(found[1]),alias=ir.body[i],type=alias?.type;
  if(!Number.isSafeInteger(i)||alias?.op!=='ts.type_alias'||retainedNativeText(alias)!==undefined||type?.kind!=='ts.function'||retainedNativeText(type)!==undefined||own(type,'typeParameters')||!Array.isArray(type.params)||!type.params.length||!type.params.every(parameterDocModel)||!own(type,'returns')||type.returns===null||type.returns===undefined||type.returns?.kind==='opaque')return null;
  return {items:type.params,order:[2*i+1,0],functionTypeParams:true};
}
// LIRA-220: a terminal list under the already checked LIRA-222 marker.
// The unmarked structural candidate still has the return-node metadata.
export function returnedArrowBodyOwner(ir?: any,path?: any){
  const match=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/body\/0\/value\/body$/u.exec(path);if(!match)return null;
  const i=Number(match[1]),fn=ir.body[i],ret=fn?.body?.[0],a=ret?.value;
  if(!Number.isSafeInteger(i)||fn?.op!=='define'||fn.kind!=='function'||typeof fn.name!=='string'||retainedNativeText(fn)!==undefined||!Array.isArray(fn.body)||fn.body.length!==1||ret?.op!=='return'||ret.bareReturnedArrow!==true||retainedNativeText(ret)!==undefined||a?.kind!=='lambda'||a.receiver!=='lexical'||retainedNativeText(a)!==undefined||!own(a,'body')||!Array.isArray(a.body))return null;
  return {items:a.body,order:[2*i+1,0,1,0],returnedArrowBody:true};
}
// LIRA-219: terminal direct modeled constructor parameter-property docs.
// This mirrors the existing native parameter-property modifier boundary;
// it does not change constructor interpretation or synthesize ownership.
const parameterPropertyOrders=new Set(['public','protected','private','readonly','public readonly','protected readonly','private readonly']);
export function constructorParamModel(m?: any){
  return parameterDocModel(m)&&!m.optional&&!own(m,'default')&&(typeof m.type==='string'||typeof m.type?.kind==='string'&&m.type.kind.startsWith('ts.'))&&(m.kind==='ts.parameter_property'?Array.isArray(m.modifiers)&&parameterPropertyOrders.has(m.modifiers.join(' ')):!own(m,'kind')&&!own(m,'modifiers'));
}
export function constructorParamOwner(ir?: any,path?: any){
  const match=typeof path==='string'&&/^(\/body\/(?:0|[1-9]\d*)\/members)\/(0|[1-9]\d*)\/params$/u.exec(path);if(!match)return null;
  const members=classMemberOwner(ir,match[1]),j=Number(match[2]),n=members?.items[j];
  if(!members||!Number.isSafeInteger(j)||!docMemberModel(n)||n.kind!=='constructor'||n.name!=='constructor'||!Array.isArray(n.body)||!Array.isArray(n.params)||!n.params.length||!n.params.every(constructorParamModel)||!n.params.some((m?: any) =>m.kind==='ts.parameter_property'))return null;
  return {items:n.params,order:[...members.order,2*j+1,0],constructorParams:true};
}
// LIRA-221: only the terminal field list of an already checked, marked
// unbraced then indexed record set. Fields have no public source spans;
// exact compiler property anchors are derived privately in nestedLists.
export function recordFieldOwner(ir?: any,path?: any): any {
  const found=typeof path==='string'&&/^(\/body\/(?:0|[1-9]\d*)(?:\/(?:body|then|else)\/(?:0|[1-9]\d*))+)\/then\/0\/value\/fields$/u.exec(path);
  if(!found)return null;
  const ifPath=found[1],node=pathNode(ir,ifPath),set=node?.then?.[0],record=set?.value;
  if(node?.op!=='if'||node.unbracedThen!==true||node.else!==null||!Array.isArray(node.then)||node.then.length!==1||set?.op!=='set'||set.target?.kind!=='index'||record?.kind!=='record'||!Array.isArray(record.fields)||record.fields.length<2||!record.fields.every((m?: any) =>m&&typeof m.name==='string'&&own(m,'value')&&m.value&&retainedNativeText(m.value)===undefined)||new Set(record.fields.map((m?: any) =>m.name)).size!==record.fields.length)return null;
  const parent=ownerList(ir,ifPath+'/then');
  if(!parent||parent.items!==node.then)return null;
  return {items:record.fields,order:[...parent.order,1,0],recordFields:true};
}
// LIRA-229: a scalar condition suffix, deliberately not a statement list
// and never represented by a fictitious array child or delimiter IR node.
export function conditionSuffixModel(ir?: any,path?: any){
  const found=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/body\/(0|[1-9]\d*)$/u.exec(path);
  if(!found)return null;
  const i=Number(found[1]),j=Number(found[2]),fn=ir.body[i],node=fn?.body?.[j],set=node?.then?.[0],value=set?.value;
  if(!Number.isSafeInteger(i)||!Number.isSafeInteger(j)||fn?.op!=='define'||fn.kind!=='function'||typeof fn.name!=='string'||retainedNativeText(fn)!==undefined||!Array.isArray(fn.body)||ir.body[i-1]?.op!=='ts.signature'||ir.body[i-1]?.name!==fn.name||node?.op!=='if'||node.unbracedThen||node.else!==null||!node.condition||typeof node.condition.text!=='string'||!['ts.grouped_binary','ts.expression_group'].includes(node.condition.kind)||!Array.isArray(node.then)||node.then.length!==1||set?.op!=='set'||set.target?.kind!=='member'||value?.kind!=='ts.assignment_expression'||value.operator!=='='||value.bareAssignmentRhs!==true)return null;
  return {i,j,fn,node,set,value};
}
export const suffixWhitespace=(text?: any) =>whitespace(text)&&!/[\r\n\u2028\u2029]/u.test(text);
// No documentation, protected directive, bundler/coverage/lint annotation,
// or multiline token enters this new lane. Conservatively refuse marker-like
// spellings rather than infer an ordinary comment from an unknown annotation.
export const ordinarySuffixBlock=(text?: any) =>typeof text==='string'&&text.startsWith('/*')&&!text.startsWith('/**')&&!text.startsWith('/*!')&&text.indexOf('*/',2)===text.length-2&&text.length>=4&&!/[\r\n\u2028\u2029@#]/u.test(text)&&!/(?:__PURE__|__NO_SIDE_EFFECTS__|sourceMappingURL|sourceURL|eslint|istanbul|webpack|vite-ignore|rollup|(?:c8|v8|nyc|coverage)\s+ignore|biome-ignore|prettier-ignore|deno-lint-ignore|(?:oxlint|tslint|stylelint)[-:])/iu.test(text);
// Shared compiler token proof: the importer may allow a suffix only before
// the actual closing parenthesis. The collector and generated reproof use
// exactly the same boundary. Empty whitespace is allowed for insertion only.
export function overloadConditionSuffixGap(file?: any,node?: any,comments: any=compilerComments(file)){
  if(!ts.isIfStatement(node)||node.elseStatement||!ts.isBlock(node.thenStatement)||node.expression.parent!==node||node.thenStatement.parent!==node)return null;
  const t=node.getChildren(file),close=t[3],text=file.text;
  if(t.length!==5||t[0].kind!==ts.SyntaxKind.IfKeyword||t[0].getText(file)!=='if'||t[1].kind!==ts.SyntaxKind.OpenParenToken||t[1].getText(file)!=='('||t[2]!==node.expression||close.kind!==ts.SyntaxKind.CloseParenToken||close.getText(file)!==')'||t[4]!==node.thenStatement)return null;
  const start=node.expression.end,end=close.getStart(file);
  if(start>end)return null;
  const range={start,end},group=comments.filter((c?: any) =>c.pos<end&&start<c.end);
  if(!group.length)return suffixWhitespace(text.slice(start,end))?range:null;
  if(group.length!==1)return null;
  const comment=group[0];
  if(!contains(range,comment)||comment.kind!==ts.SyntaxKind.MultiLineCommentTrivia||!ordinarySuffixBlock(text.slice(comment.pos,comment.end))||!suffixWhitespace(text.slice(start,comment.pos))||!suffixWhitespace(text.slice(comment.end,end))||compilerDocAttachments(file).some((d?: any) =>d.start===comment.pos&&d.end===comment.end)||sourceDirectives(file).some((d?: any) =>d.start<comment.end&&comment.pos<d.end))return null;
  return {...range,comment};
}
export function conditionSuffixOwners(file?: any,ir?: any,spans?: any,top?: any,comments?: any){
  const out: any[]=[],match=(n?: any, path?: any) =>!!n&&spans[path]?.start===n.getStart(file)&&spans[path]?.end===n.end;
  for(const a of top){
    const fn=a.node,model=a.model,path=a.path;
    if(!path||!model||model.op!=='define'||model.kind!=='function'||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!fn.name||!ts.isIdentifier(fn.name)||fn.name.getText(file)!==model.name||fn.name.text!==model.name||!fn.body||!ts.isBlock(fn.body)||fn.body.parent!==fn||!Array.isArray(model.body)||fn.body.statements.length!==model.body.length||!fn.body.statements.every((n?: any, i?: any) =>n.parent===fn.body&&match(n,path+'/body/'+i))||fn.parameters.length!==model.params?.length||!fn.parameters.every((p?: any, i?: any) =>p.parent===fn&&ts.isIdentifier(p.name)&&p.name.getText(file)===model.params[i].name&&match(p,path+'/params/'+i)))continue;
    const root=Number(path.slice(6)),actualIndex=file.statements.indexOf(fn);
    let count=0;
    for(let i=root-1,k=actualIndex-1;i>=0&&k>=0&&ir.body[i]?.op==='ts.signature'&&ir.body[i].name===model.name;i--,k--){
      const d=file.statements[k],p=rootPath(i),m=ir.body[i];
      if(!ts.isFunctionDeclaration(d)||d.parent!==file||d.body||!d.name||!ts.isIdentifier(d.name)||d.name.getText(file)!==model.name||!match(d,p)||d.parameters.length!==m.params?.length||!d.parameters.every((v?: any, l?: any) =>v.parent===d&&ts.isIdentifier(v.name)&&v.name.getText(file)===m.params[l].name&&match(v,p+'/params/'+l))){count=0;break;}
      count++;
    }
    if(!count)continue;
    for(const [j,node]of fn.body.statements.entries()){
      const owner=path+'/body/'+j,condition=owner+'/condition',site=conditionSuffixModel(ir,owner);
      if(!site||!ts.isIfStatement(node)||node.elseStatement||!match(node,owner)||!match(node.expression,condition)||site.node.condition.text!==node.expression.getText(file)||!ts.isBlock(node.thenStatement)||node.thenStatement.parent!==node||node.thenStatement.statements.length!==1)continue;
      const block=node.thenStatement,statement: any=block.statements[0],root=statement.expression,base=owner+'/then/0';
      if(!ts.isExpressionStatement(statement)||statement.parent!==block||!match(statement,base)||!root||root.parent!==statement)continue;
      const t=block.getChildren(file);
      if(t.length!==3||t[0].kind!==ts.SyntaxKind.OpenBraceToken||t[1].kind!==ts.SyntaxKind.SyntaxList||t[2].kind!==ts.SyntaxKind.CloseBraceToken||t[0].end!==block.statements.pos||t[1].pos!==block.statements.pos||t[1].end!==block.statements.end||t[1].getChildren(file).length!==1||t[1].getChildren(file)[0]!==statement||t[2].end!==block.end)continue;
      const names=new Set();let receiver: any;
      function target(e?: any,m?: any,p?: any){
        if(!ts.isBinaryExpression(e)||e.operatorToken.kind!==ts.SyntaxKind.EqualsToken||e.operatorToken.getText(file)!=='='||e.left.parent!==e||e.right.parent!==e||!ts.isPropertyAccessExpression(e.left)||e.left.questionDotToken||ts.isOptionalChain(e.left)||!ts.isIdentifier(e.left.expression)||!ts.isIdentifier(e.left.name)||e.left.expression.parent!==e.left||e.left.name.parent!==e.left||m?.kind!=='member'||m.parts?.length!==2||m.parts[0]!==e.left.expression.getText(file)||m.parts[1]!==e.left.name.getText(file)||!match(e.left,p)||names.has(m.parts[1])||receiver!==undefined&&receiver!==m.parts[0]||!model.params.some((x?: any) =>x.name===m.parts[0]))return false;
        receiver=m.parts[0];names.add(m.parts[1]);return true;
      }
      if(!target(root,site.set.target,base+'/target'))continue;
      let e=root.right,m=site.value,p=base+'/value',valid=true,depth=0;
      while(ts.isBinaryExpression(e)){
        if(m?.kind!=='ts.assignment_expression'||m.operator!=='='||m.text!==e.getText(file)||!match(e,p)||!target(e,m.target,p+'/target')||depth>0&&own(m,'bareAssignmentRhs')){valid=false;break;}
        depth++;e=e.right;m=m.right;p+='/right';
      }
      if(!valid||!depth||!ts.isAsExpression(e)||!ts.isIdentifier(e.expression)||e.type.kind!==ts.SyntaxKind.AnyKeyword||m?.kind!=='ts.as'||m.expr?.kind!=='ref'||m.expr.name!==e.expression.getText(file)||m.annotation?.type?.kind!=='ts.any'||!match(e,p)||!match(e.expression,p+'/expr')||!match(e.type,p+'/annotation')||!match(e.type,p+'/annotation/type'))continue;
      const range: any=overloadConditionSuffixGap(file,node,comments);
      if(range&&!comments.some((c?: any) =>c.pos<node.end&&node.getStart(file)<c.end&&c!==range.comment))out.push({owner,condition,...range});
    }
  }
  return out;
}
// LIRA-231: terminal scalar head gap of the exact independently marked
// direct unbraced callback call. The actual statement is its real right
// anchor; no delimiter is ever represented by an invented IR child.
export function bareCallHeadModel(ir?: any,path?: any){
  const found=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/body\/(0|[1-9]\d*)$/u.exec(path);
  if(!found)return null;
  const i=Number(found[1]),j=Number(found[2]),fn=ir.body[i],node=fn?.body?.[j],stmt=node?.then?.[0],call=stmt?.value,receiver=call?.receiver,lambda=call?.args?.[0],param=lambda?.params?.[0],pattern=param?.pattern,body=lambda?.expression;
  if(!Number.isSafeInteger(i)||!Number.isSafeInteger(j)||fn?.op!=='define'||fn.kind!=='function'||typeof fn.name!=='string'||retainedNativeText(fn)!==undefined||!Array.isArray(fn.body)||!Array.isArray(fn.params)||ir.body[i-1]?.op!=='ts.signature'||ir.body[i-1]?.name!==fn.name||node?.op!=='if'||node.unbracedThen!==true||node.else!==null||node.condition?.kind!=='ref'||!Array.isArray(node.then)||node.then.length!==1||stmt?.op!=='ts.expression'||call?.kind!=='invoke'||call.name!=='forEach'||receiver?.kind!=='call'||receiver.callee?.kind!=='member'||receiver.callee.parts?.length!==2||receiver.callee.parts[0]!=='Object'||receiver.callee.parts[1]!=='entries'||receiver.args?.length!==1||receiver.args[0]?.kind!=='ref'||call.args?.length!==1||lambda?.kind!=='lambda'||lambda.receiver!=='lexical'||lambda.bareArrowArgument!==true||typeof lambda.text!=='string'||lambda.returns!==null||lambda.params?.length!==1||param?.kind!=='ts.binding_parameter'||param.type!==null||pattern?.kind!=='ts.array_pattern'||pattern.elements?.length!==2||!pattern.elements.every((e?: any) =>e?.kind==='ts.binding_element'&&e.target?.kind==='ts.binding_name'&&typeof e.target.name==='string')||pattern.elements[0].target.name===pattern.elements[1].target.name||body?.kind!=='call'||body.callee?.kind!=='ref'||body.callee.name!==fn.name||body.args?.length!==2||body.args[0]?.kind!=='ref'||body.args[0].name!==pattern.elements[1].target.name||body.args[1]?.kind!=='literal'||body.args[1].type!=='boolean'||typeof body.args[1].value!=='boolean')return null;
  return {i,j,fn,node,stmt,call,receiver,lambda,param,pattern,body};
}
export const bareHeadWhitespace=(text?: any) =>typeof text==='string'&&/^[ \t]*(?:\r\n|[\r\n\u2028\u2029])[ \t]+$/u.test(text);
export function ordinaryBareHeadLine(text?: any){
  if(typeof text!=='string'||!text.startsWith('//')||/[\r\n\u2028\u2029@]/u.test(text))return false;
  const body=text.slice(2);
  if(!body.trim()||text.startsWith('///')||/^[ \t]*(?:[#!]|\/+[ \t]*<|<)/u.test(body)||/(?:__PURE__|__NO_SIDE_EFFECTS__|sourceMappingURL|sourceURL|eslint|istanbul|webpack|vite-ignore|rollup|(?:c8|v8|nyc|coverage)\s+ignore|biome-ignore|prettier-ignore|deno-lint-ignore|(?:oxlint|tslint|stylelint)[-:])/iu.test(body))return false;
  // A numeric issue reference in ordinary prose is not a directive.
  // Unknown marker-like spellings, including a leading #, remain refused.
  for(const m of body.matchAll(/#/gu))if(!/\S[ \t]+$/u.test(body.slice(0,m.index))||!/^#\d+(?=$|[ \t,.;:!?)}\]])/u.test(body.slice(m.index)))return false;
  return true;
}
export function overloadBareCallHeadGap(file?: any,node?: any,comments: any=compilerComments(file)){
  if(!ts.isIfStatement(node)||node.elseStatement||node.expression.parent!==node||!ts.isExpressionStatement(node.thenStatement)||node.thenStatement.parent!==node||node.thenStatement.end!==node.end)return null;
  const t=node.getChildren(file),close=t[3],text=file.text;
  if(t.length!==5||t[0].kind!==ts.SyntaxKind.IfKeyword||t[0].getText(file)!=='if'||t[1].kind!==ts.SyntaxKind.OpenParenToken||t[1].getText(file)!=='('||t[2]!==node.expression||close.kind!==ts.SyntaxKind.CloseParenToken||close.getText(file)!==')'||t[4]!==node.thenStatement)return null;
  const start=close.end,end=node.thenStatement.getStart(file),range={start,end};
  if(start>end)return null;
  const group=comments.filter((c?: any) =>c.pos<end&&start<c.end);
  if(!group.length)return bareHeadWhitespace(text.slice(start,end))?{...range,comments:[]}:null;
  if(group.length>2)return null;
  let at=start;
  for(const c of group){
    if(c.pos<at||!contains(range,c)||c.kind!==ts.SyntaxKind.SingleLineCommentTrivia||!ordinaryBareHeadLine(text.slice(c.pos,c.end))||!bareHeadWhitespace(text.slice(at,c.pos))||compilerDocAttachments(file).some((d?: any) =>d.start===c.pos&&d.end===c.end)||sourceDirectives(file).some((d?: any) =>d.start<c.end&&c.pos<d.end))return null;
    at=c.end;
  }
  return bareHeadWhitespace(text.slice(at,end))?{...range,comments:group}:null;
}
export function bareCallHeadOwners(file?: any,ir?: any,spans?: any,top?: any,comments?: any){
  const out: any[]=[],match=(n?: any, path?: any) =>!!n&&spans[path]?.start===n.getStart(file)&&spans[path]?.end===n.end;
  const plain=(n?: any,text?: any)=>!!n&&ts.isIdentifier(n)&&n.text===text&&n.getText(file)===text;
  const directMember=(n?: any,name?: any)=>!!n&&ts.isPropertyAccessExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&plain(n.name,name)&&n.expression.parent===n&&n.name.parent===n;
  const directCall=(n?: any,count?: any)=>!!n&&ts.isCallExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&!n.typeArguments&&n.arguments.length===count&&!n.arguments.hasTrailingComma&&n.arguments.every((a?: any) =>a.parent===n);
  for(const a of top){
    const fn=a.node,model=a.model,path=a.path;
    if(!path||!model||model.op!=='define'||model.kind!=='function'||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!plain(fn.name,model.name)||!fn.body||!ts.isBlock(fn.body)||fn.body.parent!==fn||!Array.isArray(model.body)||fn.body.statements.length!==model.body.length||!fn.body.statements.every((n?: any, i?: any) =>n.parent===fn.body&&match(n,path+'/body/'+i))||fn.parameters.length!==model.params?.length||!fn.parameters.every((p?: any, i?: any) =>p.parent===fn&&plain(p.name,model.params[i].name)&&match(p,path+'/params/'+i)))continue;
    const root=Number(path.slice(6)),actualIndex=file.statements.indexOf(fn);
    let count=0;
    for(let i=root-1,k=actualIndex-1;i>=0&&k>=0&&ir.body[i]?.op==='ts.signature'&&ir.body[i].name===model.name;i--,k--){
      const d=file.statements[k],p=rootPath(i),m=ir.body[i];
      if(!ts.isFunctionDeclaration(d)||d.parent!==file||d.body||!plain(d.name,model.name)||!match(d,p)||d.parameters.length!==m.params?.length||!d.parameters.every((v?: any, l?: any) =>v.parent===d&&plain(v.name,m.params[l].name)&&match(v,p+'/params/'+l))){count=0;break;}count++;
    }
    if(!count)continue;
    for(const [j,node]of fn.body.statements.entries()){
      const owner=path+'/body/'+j,statement=owner+'/then/0',p=statement+'/value',site=bareCallHeadModel(ir,owner);
      if(!site||!ts.isIfStatement(node)||node.elseStatement||!match(node,owner)||!plain(node.expression,site.node.condition.name)||!match(node.expression,owner+'/condition')||!model.params.some((m?: any) =>m.name===site.node.condition.name)||!ts.isExpressionStatement(node.thenStatement)||node.thenStatement.parent!==node||!match(node.thenStatement,statement))continue;
      const call: any=node.thenStatement.expression,r=call?.expression?.expression,arrow=call?.arguments?.[0],l=p+'/args/0',param=l+'/params/0',pattern=param+'/pattern',body=l+'/expression';
      if(!directCall(call,1)||call.parent!==node.thenStatement||!match(call,p)||!directMember(call.expression,'forEach')||!directCall(r,1)||!match(r,p+'/receiver')||!directMember(r.expression,'entries')||!plain(r.expression.expression,'Object')||!match(r.expression,p+'/receiver/callee')||!plain(r.arguments[0],site.receiver.args[0].name)||!match(r.arguments[0],p+'/receiver/args/0')||!model.params.some((m?: any) =>m.name===site.receiver.args[0].name)||!arrow||!ts.isArrowFunction(arrow)||arrow.parent!==call||arrow.modifiers?.length||arrow.typeParameters||arrow.type||arrow.parameters.length!==1||!match(arrow,l)||arrow.getText(file)!==site.lambda.text)continue;
      const n=arrow.parameters[0],pat=n.name;
      if(n.parent!==arrow||n.type||n.initializer||n.questionToken||n.dotDotDotToken||n.modifiers?.length||!match(n,param)||!ts.isArrayBindingPattern(pat)||pat.parent!==n||pat.elements.length!==2||!match(pat,pattern)||!pat.elements.every((e?: any, k?: any) =>ts.isBindingElement(e)&&e.parent===pat&&!e.propertyName&&!e.dotDotDotToken&&!e.initializer&&plain(e.name,site.pattern.elements[k].target.name)&&match(e,pattern+'/elements/'+k)&&match(e.name,pattern+'/elements/'+k+'/target')))continue;
      const v: any=arrow.body;
      if(!directCall(v,2)||v.parent!==arrow||!match(v,body)||!plain(v.expression,model.name)||!match(v.expression,body+'/callee')||!plain(v.arguments[0],site.body.args[0].name)||!match(v.arguments[0],body+'/args/0')||v.arguments[1].kind!==(site.body.args[1].value?ts.SyntaxKind.TrueKeyword:ts.SyntaxKind.FalseKeyword)||!match(v.arguments[1],body+'/args/1'))continue;
      const last=node.thenStatement.getLastToken(file);
      if(last?.kind!==ts.SyntaxKind.SemicolonToken||last.getText(file)!==';'||last.end!==node.end){
        const next: any=fn.body.statements[j+1],keyword=next?.getFirstToken(file),tail=next&&file.text.slice(node.end,keyword.getStart(file));
        if(last?.kind!==ts.SyntaxKind.CloseParenToken||last.getText(file)!==')'||last.end!==call.end||call.end!==node.end||!next||!ts.isReturnStatement(next)||next.parent!==fn.body||keyword?.kind!==ts.SyntaxKind.ReturnKeyword||keyword.getStart(file)!==next.getStart(file)||!whitespace(tail)||!/[\r\n\u2028\u2029]/u.test(tail))continue;
      }
      const range=overloadBareCallHeadGap(file,node,comments);
      if(range&&!comments.some((c?: any) =>c.pos<node.end&&node.getStart(file)<c.end&&!range.comments.includes(c)))out.push({owner,statement,...range});
    }
  }
  return out;
}
export function ownerList(ir?: any,path?: any) {
  const record=recordFieldOwner(ir,path);if(record)return record;
  const constructor=constructorParamOwner(ir,path);if(constructor)return constructor;
  const returned=returnedArrowBodyOwner(ir,path);if(returned)return returned;
  const params=functionTypeParamOwner(ir,path);if(params)return params;
  const properties=propertyMemberOwner(ir,path);if(properties)return properties;
  const members=classMemberOwner(ir,path);if(members)return members;
  const method=methodBodyOwner(ir,path);if(method)return method;
  if(typeof path!=='string'||!/^\/body\/(?:0|[1-9]\d*)(?:\/(?:body|then|else|init|value|0|[1-9]\d*))+$/u.test(path))return null;
  const keys=path.slice(1).split('/'),root=Number(keys[1]);let node=ir.body[root],order=[2*root+1];
  if(!Number.isSafeInteger(root)||root>=ir.body.length)return null;
  for(let i=2;i<keys.length;){
    const fields=listFields(node),field=keys[i++];let items,rank=fields.indexOf(field);
    if(rank>=0&&own(node,field)&&Array.isArray(node[field]))items=node[field];
    else if(field===arrowField(node)&&keys[i++]==='body'){
      // An arrow owner has one exclusive list in this statement. Its order
      // is the same local slot as an ordinary single statement-list owner.
      items=node[field].body;rank=0;
    }else return null;
    order.push(rank);
    if(i===keys.length)return {items,order};
    const token=keys[i++],child=Number(token);
    if(!/^(0|[1-9]\d*)$/.test(token)||!Number.isSafeInteger(child)||child>=items.length)return null;
    node=items[child];order.push(2*child+1);
  }
  return null;
}
