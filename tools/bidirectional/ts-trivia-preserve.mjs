// Exact native source trivia: top-level and compiler-owned nested statement
// gaps, bounded leading class-member docs and direct ordinary method-body
// gaps, or exact-source text are proven.
// This leaf never imports the importer or either writer.
import { ts } from './platform.mjs';
import { compilerComments, compilerDocAttachments, moduleMarker, sourceDirectives } from './ts-source-trivia.mjs';
import { strictCleanComparatorChainProfile, strictReturnedListGroupingProfile, strictBareBitwiseSelfAssignmentProfile, hasBareBitwiseSelfAssignmentRhsMetadata, strictArrayLengthElseProfile, strictGenericForOfComparatorProfile, strictBareBitwiseInitializerProfile, hasBareBitwiseInitializerMetadata, strictInclusiveWhileProfile, strictDirectElseComparatorProfile, strictLexicalBlockProfile, hasLexicalBlockMetadata, retainedNativeText, strictBinderProfile, strictConstructorBinderProfile, strictNestedCallbackBinderProfile, strictExpressionProfile, strictTopLevelBinaryInitializerProfile, strictTopLevelConditionalInitializerProfile, strictTopLevelUnaryInitializerProfile, strictRawTemplateProfile, hasRawTemplateMetadata, strictDefaultExpressionProfile, strictBareReturnedArrowProfile, strictReturnedArrowConditionalProfile, strictUnbracedThenProfile, strictOverloadConditionProfile, strictOverloadReturnProfile, strictOverloadAssignmentProfile, strictOverloadArrowArgumentProfile, strictOverloadConditionSuffixProfile, strictOverloadBareCallProfile, strictOverloadBareCallHeadProfile, hasBareOverloadCallMetadata, hasBareArrowArgumentMetadata, hasBareAssignmentRhsMetadata, hasUnbracedThenMetadata, hasBareReturnedArrowMetadata, strictDirectElseIfProfile, hasDirectElseIfMetadata, strictDirectElseIfArmsProfile, hasDirectElseIfArmsMetadata, strictPredicateInstanceofProfile, hasBarePredicateInstanceofMetadata, strictOverloadGuardProfile, hasOverloadGuardMetadata, strictEachArrowProfile, hasEachArrowMetadata, strictBooleanGuardProfile, hasBooleanGuardMetadata, strictCompoundBooleanReturnProfile, hasCompoundBooleanReturnMetadata, strictWhileConditionProfile, hasWhileConditionMetadata, strictComparatorArrowProfile, hasComparatorArrowMetadata, strictObjectPredicateArrowProfile, hasObjectPredicateArrowMetadata, strictObjectRecordArrowProfile, hasObjectRecordArrowMetadata, strictGenericConditionalReturnProfile, hasGenericConditionalReturnMetadata, strictRestValidatorArrowProfile, hasRestValidatorArrowMetadata, strictTypedDefaultBlockArrowProfile, hasTypedDefaultBlockArrowMetadata, strictConstructorAssertionArgumentProfile, hasConstructorAssertionArgumentMetadata, strictBlockInstanceofInitializerProfile, hasBlockInstanceofInitializerMetadata, strictBlockCompoundConditionProfile, hasBlockCompoundConditionMetadata, strictGenericRestBlockArrowProfile, hasGenericRestBlockArrowMetadata, strictGenericRestBlockUnaryOperandProfile, hasGenericRestBlockUnaryOperandMetadata, strictGenericRestBlockCompoundConditionProfile, hasGenericRestBlockCompoundConditionMetadata, strictDirectElseChildProfile, strictDirectElseChainProfile, strictOrdinaryExpressionArrowProfile, strictOrdinaryBlockArrowProfile, hasOrdinaryBlockArrowMetadata, strictOrdinaryExpressionArrowBodyProfile, hasOrdinaryExpressionArrowMetadata, hasDirectElseChainMetadata, hasDirectElseChildMetadata } from './native-projections.mjs';

const own=(o,k)=>!!o&&Object.hasOwn(o,k);
const whitespace=text=>typeof text==='string'&&/^\s*$/u.test(text);
const span=n=>({start:n.getStart(),end:n.end});
const contains=(r,c)=>r.start<=c.pos&&c.end<=r.end;
const rootPath=i=>'/body/'+i;
const pathIndex=p=>typeof p==='string'&&/^\/body\/(0|[1-9]\d*)$/.test(p)?Number(p.slice(6)):-2;
const coverKind=c=>c.kind===ts.SyntaxKind.SingleLineCommentTrivia?'line':'block';
function pathNode(ir,path){
  if(typeof path!=='string'||!/^\/body\/(?:0|[1-9]\d*)(?:\/(?:[A-Za-z_]\w*|0|[1-9]\d*))*$/.test(path))return undefined;
  let n=ir; for(const key of path.slice(1).split('/')){if(!own(n,key))return undefined;n=n[key];}return n;
}
function exactOwners(ir,spans,text){
  const out=[];
  function walk(n,path){
    if(!n||typeof n!=='object')return;
    const r=spans[path],kept=retainedNativeText(n);
    if(r&&typeof kept==='string'&&text.slice(r.start,r.end)===kept){out.push({path,...r});return;}
    for(const [k,v] of Object.entries(n))walk(v,path+'/'+k);
  }
  walk(ir.body,'/body');return out;
}
function roots(file,ir,spans){
  const byRange=new Map();
  for(let i=0;i<ir.body.length;i++){const r=spans[rootPath(i)];if(!r)continue;const key=r.start+":"+r.end;byRange.set(key,byRange.has(key)?undefined:rootPath(i));}
  return file.statements.map(n=>{const r=span(n);const path=byRange.get(r.start+":"+r.end);return {...r,node:n,path,model:pathNode(ir,path)};});
}
// LIRA-171: the owner is the actual IR statement list path. Walk the two
// trees in lockstep; only explicit compiler Blocks with every immediate
// statement represented by its exact IR child/span become gap owners.
// Non-block if/loop branches can be traversed but never own a gap.
function listFields(n) {
  if(!n||retainedNativeText(n)!==undefined)return [];
  if(n.op==='define'&&n.kind==='function'||['while','for','ts.for','ts.for_of'].includes(n.op))return ['body'];
  if(n.op==='if')return ['then','else'];
  return [];
}
// LIRA-173: only directly represented block-arrow initializers and simple
// assignments. Never scan arbitrary expression children for a plausible owner.
function arrowField(n){
  if(!n||retainedNativeText(n)!==undefined)return null;
  const field=n.op==='define'&&['constant','variable'].includes(n.kind)?'init':n.op==='assign'?'value':null;
  const a=field&&own(n,field)?n[field]:null;
  return a?.kind==='lambda'&&a.receiver==='lexical'&&own(a,'body')&&Array.isArray(a.body)?field:null;
}
// LIRA-190: one terminal top-level class member-list owner; LIRA-191
// additionally admits a terminal ordinary direct named method body only.
const memberDocKinds=new Map([[ts.SyntaxKind.Constructor,'constructor'],[ts.SyntaxKind.MethodDeclaration,'method'],[ts.SyntaxKind.GetAccessor,'getter'],[ts.SyntaxKind.SetAccessor,'setter']]);
function docMemberModel(n){return n?.op==='define'&&['constructor','method','getter','setter'].includes(n.kind)&&retainedNativeText(n)===undefined;}
function classMemberOwner(ir,path){
  const match=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/members$/u.exec(path);if(!match)return null;
  const i=Number(match[1]),n=ir.body[i];
  if(!Number.isSafeInteger(i)||n?.op!=='define'||n.kind!=='class'||retainedNativeText(n)!==undefined||!own(n,'members')||!Array.isArray(n.members))return null;
  return {items:n.members,order:[2*i+1,0],classMembers:true};
}
// Only the terminal /members/j/body path of a proven top-level modeled
// class and its direct modeled named method, never arbitrary descendants.
function methodBodyOwner(ir,path){
  const match=typeof path==='string'&&/^(\/body\/(?:0|[1-9]\d*)\/members)\/(0|[1-9]\d*)\/body$/u.exec(path);if(!match)return null;
  const members=classMemberOwner(ir,match[1]),j=Number(match[2]),n=members?.items[j];
  if(!members||!Number.isSafeInteger(j)||!docMemberModel(n)||n.kind!=='method'||typeof n.name!=='string'||!own(n,'body')||!Array.isArray(n.body))return null;
  return {items:n.body,order:[...members.order,2*j+1,0],methodBody:true};
}
// LIRA-202: only terminal direct interface/native alias literal member
// lists. Shared record fields lack exact compiler member spans.
function propertyDocModel(m){
  return !!m&&retainedNativeText(m)===undefined&&typeof m.name==='string'&&own(m,'type')&&m.type!==null&&m.type!==undefined&&m.type?.kind!=='opaque'&&(m.kind==='ts.property_signature'||m.op==='define'&&m.kind==='property');
}
// LIRA-217: nameless direct native interface signatures, no signature-local
// type parameters. The exact compiler parameter/return proof is below.
function signatureDocModel(m){
  return !!m&&retainedNativeText(m)===undefined&&['ts.call_signature','ts.construct_signature'].includes(m.kind)&&!own(m,'name')&&!own(m,'typeParameters')&&Array.isArray(m.params)&&own(m,'returns')&&m.returns!==null&&m.returns!==undefined&&m.returns?.kind!=='opaque';
}
function propertyMemberOwner(ir,path){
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
function parameterDocModel(m){
  return !!m&&retainedNativeText(m)===undefined&&typeof m.name==='string'&&m.name!=='this'&&!m.rest&&own(m,'type')&&m.type!==null&&m.type!==undefined&&m.type?.kind!=='opaque';
}
function functionTypeParamOwner(ir,path){
  const found=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/type\/params$/u.exec(path);if(!found)return null;
  const i=Number(found[1]),alias=ir.body[i],type=alias?.type;
  if(!Number.isSafeInteger(i)||alias?.op!=='ts.type_alias'||retainedNativeText(alias)!==undefined||type?.kind!=='ts.function'||retainedNativeText(type)!==undefined||own(type,'typeParameters')||!Array.isArray(type.params)||!type.params.length||!type.params.every(parameterDocModel)||!own(type,'returns')||type.returns===null||type.returns===undefined||type.returns?.kind==='opaque')return null;
  return {items:type.params,order:[2*i+1,0],functionTypeParams:true};
}
// LIRA-220: a terminal list under the already checked LIRA-222 marker.
// The unmarked structural candidate still has the return-node metadata.
function returnedArrowBodyOwner(ir,path){
  const match=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/body\/0\/value\/body$/u.exec(path);if(!match)return null;
  const i=Number(match[1]),fn=ir.body[i],ret=fn?.body?.[0],a=ret?.value;
  if(!Number.isSafeInteger(i)||fn?.op!=='define'||fn.kind!=='function'||typeof fn.name!=='string'||retainedNativeText(fn)!==undefined||!Array.isArray(fn.body)||fn.body.length!==1||ret?.op!=='return'||ret.bareReturnedArrow!==true||retainedNativeText(ret)!==undefined||a?.kind!=='lambda'||a.receiver!=='lexical'||retainedNativeText(a)!==undefined||!own(a,'body')||!Array.isArray(a.body))return null;
  return {items:a.body,order:[2*i+1,0,1,0],returnedArrowBody:true};
}
// LIRA-219: terminal direct modeled constructor parameter-property docs.
// This mirrors the existing native parameter-property modifier boundary;
// it does not change constructor interpretation or synthesize ownership.
const parameterPropertyOrders=new Set(['public','protected','private','readonly','public readonly','protected readonly','private readonly']);
function constructorParamModel(m){
  return parameterDocModel(m)&&!m.optional&&!own(m,'default')&&(typeof m.type==='string'||typeof m.type?.kind==='string'&&m.type.kind.startsWith('ts.'))&&(m.kind==='ts.parameter_property'?Array.isArray(m.modifiers)&&parameterPropertyOrders.has(m.modifiers.join(' ')):!own(m,'kind')&&!own(m,'modifiers'));
}
function constructorParamOwner(ir,path){
  const match=typeof path==='string'&&/^(\/body\/(?:0|[1-9]\d*)\/members)\/(0|[1-9]\d*)\/params$/u.exec(path);if(!match)return null;
  const members=classMemberOwner(ir,match[1]),j=Number(match[2]),n=members?.items[j];
  if(!members||!Number.isSafeInteger(j)||!docMemberModel(n)||n.kind!=='constructor'||n.name!=='constructor'||!Array.isArray(n.body)||!Array.isArray(n.params)||!n.params.length||!n.params.every(constructorParamModel)||!n.params.some(m=>m.kind==='ts.parameter_property'))return null;
  return {items:n.params,order:[...members.order,2*j+1,0],constructorParams:true};
}
// LIRA-221: only the terminal field list of an already checked, marked
// unbraced then indexed record set. Fields have no public source spans;
// exact compiler property anchors are derived privately in nestedLists.
function recordFieldOwner(ir,path){
  const found=typeof path==='string'&&/^(\/body\/(?:0|[1-9]\d*)(?:\/(?:body|then|else)\/(?:0|[1-9]\d*))+)\/then\/0\/value\/fields$/u.exec(path);
  if(!found)return null;
  const ifPath=found[1],node=pathNode(ir,ifPath),set=node?.then?.[0],record=set?.value;
  if(node?.op!=='if'||node.unbracedThen!==true||node.else!==null||!Array.isArray(node.then)||node.then.length!==1||set?.op!=='set'||set.target?.kind!=='index'||record?.kind!=='record'||!Array.isArray(record.fields)||record.fields.length<2||!record.fields.every(m=>m&&typeof m.name==='string'&&own(m,'value')&&m.value&&retainedNativeText(m.value)===undefined)||new Set(record.fields.map(m=>m.name)).size!==record.fields.length)return null;
  const parent=ownerList(ir,ifPath+'/then');
  if(!parent||parent.items!==node.then)return null;
  return {items:record.fields,order:[...parent.order,1,0],recordFields:true};
}
// LIRA-229: a scalar condition suffix, deliberately not a statement list
// and never represented by a fictitious array child or delimiter IR node.
function conditionSuffixModel(ir,path){
  const found=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/body\/(0|[1-9]\d*)$/u.exec(path);
  if(!found)return null;
  const i=Number(found[1]),j=Number(found[2]),fn=ir.body[i],node=fn?.body?.[j],set=node?.then?.[0],value=set?.value;
  if(!Number.isSafeInteger(i)||!Number.isSafeInteger(j)||fn?.op!=='define'||fn.kind!=='function'||typeof fn.name!=='string'||retainedNativeText(fn)!==undefined||!Array.isArray(fn.body)||ir.body[i-1]?.op!=='ts.signature'||ir.body[i-1]?.name!==fn.name||node?.op!=='if'||node.unbracedThen||node.else!==null||!node.condition||typeof node.condition.text!=='string'||!['ts.grouped_binary','ts.expression_group'].includes(node.condition.kind)||!Array.isArray(node.then)||node.then.length!==1||set?.op!=='set'||set.target?.kind!=='member'||value?.kind!=='ts.assignment_expression'||value.operator!=='='||value.bareAssignmentRhs!==true)return null;
  return {i,j,fn,node,set,value};
}
const suffixWhitespace=text=>whitespace(text)&&!/[\r\n\u2028\u2029]/u.test(text);
// No documentation, protected directive, bundler/coverage/lint annotation,
// or multiline token enters this new lane. Conservatively refuse marker-like
// spellings rather than infer an ordinary comment from an unknown annotation.
const ordinarySuffixBlock=text=>typeof text==='string'&&text.startsWith('/*')&&!text.startsWith('/**')&&!text.startsWith('/*!')&&text.indexOf('*/',2)===text.length-2&&text.length>=4&&!/[\r\n\u2028\u2029@#]/u.test(text)&&!/(?:__PURE__|__NO_SIDE_EFFECTS__|sourceMappingURL|sourceURL|eslint|istanbul|webpack|vite-ignore|rollup|(?:c8|v8|nyc|coverage)\s+ignore|biome-ignore|prettier-ignore|deno-lint-ignore|(?:oxlint|tslint|stylelint)[-:])/iu.test(text);
// Shared compiler token proof: the importer may allow a suffix only before
// the actual closing parenthesis. The collector and generated reproof use
// exactly the same boundary. Empty whitespace is allowed for insertion only.
export function overloadConditionSuffixGap(file,node,comments=compilerComments(file)){
  if(!ts.isIfStatement(node)||node.elseStatement||!ts.isBlock(node.thenStatement)||node.expression.parent!==node||node.thenStatement.parent!==node)return null;
  const t=node.getChildren(file),close=t[3],text=file.text;
  if(t.length!==5||t[0].kind!==ts.SyntaxKind.IfKeyword||t[0].getText(file)!=='if'||t[1].kind!==ts.SyntaxKind.OpenParenToken||t[1].getText(file)!=='('||t[2]!==node.expression||close.kind!==ts.SyntaxKind.CloseParenToken||close.getText(file)!==')'||t[4]!==node.thenStatement)return null;
  const start=node.expression.end,end=close.getStart(file);
  if(start>end)return null;
  const range={start,end},group=comments.filter(c=>c.pos<end&&start<c.end);
  if(!group.length)return suffixWhitespace(text.slice(start,end))?range:null;
  if(group.length!==1)return null;
  const comment=group[0];
  if(!contains(range,comment)||comment.kind!==ts.SyntaxKind.MultiLineCommentTrivia||!ordinarySuffixBlock(text.slice(comment.pos,comment.end))||!suffixWhitespace(text.slice(start,comment.pos))||!suffixWhitespace(text.slice(comment.end,end))||compilerDocAttachments(file).some(d=>d.start===comment.pos&&d.end===comment.end)||sourceDirectives(file).some(d=>d.start<comment.end&&comment.pos<d.end))return null;
  return {...range,comment};
}
function conditionSuffixOwners(file,ir,spans,top,comments){
  const out=[],match=(n,path)=>!!n&&spans[path]?.start===n.getStart(file)&&spans[path]?.end===n.end;
  for(const a of top){
    const fn=a.node,model=a.model,path=a.path;
    if(!path||!model||model.op!=='define'||model.kind!=='function'||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!fn.name||!ts.isIdentifier(fn.name)||fn.name.getText(file)!==model.name||fn.name.text!==model.name||!fn.body||!ts.isBlock(fn.body)||fn.body.parent!==fn||!Array.isArray(model.body)||fn.body.statements.length!==model.body.length||!fn.body.statements.every((n,i)=>n.parent===fn.body&&match(n,path+'/body/'+i))||fn.parameters.length!==model.params?.length||!fn.parameters.every((p,i)=>p.parent===fn&&ts.isIdentifier(p.name)&&p.name.getText(file)===model.params[i].name&&match(p,path+'/params/'+i)))continue;
    const root=Number(path.slice(6)),actualIndex=file.statements.indexOf(fn);
    let count=0;
    for(let i=root-1,k=actualIndex-1;i>=0&&k>=0&&ir.body[i]?.op==='ts.signature'&&ir.body[i].name===model.name;i--,k--){
      const d=file.statements[k],p=rootPath(i),m=ir.body[i];
      if(!ts.isFunctionDeclaration(d)||d.parent!==file||d.body||!d.name||!ts.isIdentifier(d.name)||d.name.getText(file)!==model.name||!match(d,p)||d.parameters.length!==m.params?.length||!d.parameters.every((v,l)=>v.parent===d&&ts.isIdentifier(v.name)&&v.name.getText(file)===m.params[l].name&&match(v,p+'/params/'+l))){count=0;break;}
      count++;
    }
    if(!count)continue;
    for(const [j,node]of fn.body.statements.entries()){
      const owner=path+'/body/'+j,condition=owner+'/condition',site=conditionSuffixModel(ir,owner);
      if(!site||!ts.isIfStatement(node)||node.elseStatement||!match(node,owner)||!match(node.expression,condition)||site.node.condition.text!==node.expression.getText(file)||!ts.isBlock(node.thenStatement)||node.thenStatement.parent!==node||node.thenStatement.statements.length!==1)continue;
      const block=node.thenStatement,statement=block.statements[0],root=statement.expression,base=owner+'/then/0';
      if(!ts.isExpressionStatement(statement)||statement.parent!==block||!match(statement,base)||!root||root.parent!==statement)continue;
      const t=block.getChildren(file);
      if(t.length!==3||t[0].kind!==ts.SyntaxKind.OpenBraceToken||t[1].kind!==ts.SyntaxKind.SyntaxList||t[2].kind!==ts.SyntaxKind.CloseBraceToken||t[0].end!==block.statements.pos||t[1].pos!==block.statements.pos||t[1].end!==block.statements.end||t[1].getChildren(file).length!==1||t[1].getChildren(file)[0]!==statement||t[2].end!==block.end)continue;
      const names=new Set();let receiver;
      function target(e,m,p){
        if(!ts.isBinaryExpression(e)||e.operatorToken.kind!==ts.SyntaxKind.EqualsToken||e.operatorToken.getText(file)!=='='||e.left.parent!==e||e.right.parent!==e||!ts.isPropertyAccessExpression(e.left)||e.left.questionDotToken||ts.isOptionalChain(e.left)||!ts.isIdentifier(e.left.expression)||!ts.isIdentifier(e.left.name)||e.left.expression.parent!==e.left||e.left.name.parent!==e.left||m?.kind!=='member'||m.parts?.length!==2||m.parts[0]!==e.left.expression.getText(file)||m.parts[1]!==e.left.name.getText(file)||!match(e.left,p)||names.has(m.parts[1])||receiver!==undefined&&receiver!==m.parts[0]||!model.params.some(x=>x.name===m.parts[0]))return false;
        receiver=m.parts[0];names.add(m.parts[1]);return true;
      }
      if(!target(root,site.set.target,base+'/target'))continue;
      let e=root.right,m=site.value,p=base+'/value',valid=true,depth=0;
      while(ts.isBinaryExpression(e)){
        if(m?.kind!=='ts.assignment_expression'||m.operator!=='='||m.text!==e.getText(file)||!match(e,p)||!target(e,m.target,p+'/target')||depth>0&&own(m,'bareAssignmentRhs')){valid=false;break;}
        depth++;e=e.right;m=m.right;p+='/right';
      }
      if(!valid||!depth||!ts.isAsExpression(e)||!ts.isIdentifier(e.expression)||e.type.kind!==ts.SyntaxKind.AnyKeyword||m?.kind!=='ts.as'||m.expr?.kind!=='ref'||m.expr.name!==e.expression.getText(file)||m.annotation?.type?.kind!=='ts.any'||!match(e,p)||!match(e.expression,p+'/expr')||!match(e.type,p+'/annotation')||!match(e.type,p+'/annotation/type'))continue;
      const range=overloadConditionSuffixGap(file,node,comments);
      if(range&&!comments.some(c=>c.pos<node.end&&node.getStart(file)<c.end&&c!==range.comment))out.push({owner,condition,...range});
    }
  }
  return out;
}
// LIRA-231: terminal scalar head gap of the exact independently marked
// direct unbraced callback call. The actual statement is its real right
// anchor; no delimiter is ever represented by an invented IR child.
function bareCallHeadModel(ir,path){
  const found=typeof path==='string'&&/^\/body\/(0|[1-9]\d*)\/body\/(0|[1-9]\d*)$/u.exec(path);
  if(!found)return null;
  const i=Number(found[1]),j=Number(found[2]),fn=ir.body[i],node=fn?.body?.[j],stmt=node?.then?.[0],call=stmt?.value,receiver=call?.receiver,lambda=call?.args?.[0],param=lambda?.params?.[0],pattern=param?.pattern,body=lambda?.expression;
  if(!Number.isSafeInteger(i)||!Number.isSafeInteger(j)||fn?.op!=='define'||fn.kind!=='function'||typeof fn.name!=='string'||retainedNativeText(fn)!==undefined||!Array.isArray(fn.body)||!Array.isArray(fn.params)||ir.body[i-1]?.op!=='ts.signature'||ir.body[i-1]?.name!==fn.name||node?.op!=='if'||node.unbracedThen!==true||node.else!==null||node.condition?.kind!=='ref'||!Array.isArray(node.then)||node.then.length!==1||stmt?.op!=='ts.expression'||call?.kind!=='invoke'||call.name!=='forEach'||receiver?.kind!=='call'||receiver.callee?.kind!=='member'||receiver.callee.parts?.length!==2||receiver.callee.parts[0]!=='Object'||receiver.callee.parts[1]!=='entries'||receiver.args?.length!==1||receiver.args[0]?.kind!=='ref'||call.args?.length!==1||lambda?.kind!=='lambda'||lambda.receiver!=='lexical'||lambda.bareArrowArgument!==true||typeof lambda.text!=='string'||lambda.returns!==null||lambda.params?.length!==1||param?.kind!=='ts.binding_parameter'||param.type!==null||pattern?.kind!=='ts.array_pattern'||pattern.elements?.length!==2||!pattern.elements.every(e=>e?.kind==='ts.binding_element'&&e.target?.kind==='ts.binding_name'&&typeof e.target.name==='string')||pattern.elements[0].target.name===pattern.elements[1].target.name||body?.kind!=='call'||body.callee?.kind!=='ref'||body.callee.name!==fn.name||body.args?.length!==2||body.args[0]?.kind!=='ref'||body.args[0].name!==pattern.elements[1].target.name||body.args[1]?.kind!=='literal'||body.args[1].type!=='boolean'||typeof body.args[1].value!=='boolean')return null;
  return {i,j,fn,node,stmt,call,receiver,lambda,param,pattern,body};
}
const bareHeadWhitespace=text=>typeof text==='string'&&/^[ \t]*(?:\r\n|[\r\n\u2028\u2029])[ \t]+$/u.test(text);
function ordinaryBareHeadLine(text){
  if(typeof text!=='string'||!text.startsWith('//')||/[\r\n\u2028\u2029@]/u.test(text))return false;
  const body=text.slice(2);
  if(!body.trim()||text.startsWith('///')||/^[ \t]*(?:[#!]|\/+[ \t]*<|<)/u.test(body)||/(?:__PURE__|__NO_SIDE_EFFECTS__|sourceMappingURL|sourceURL|eslint|istanbul|webpack|vite-ignore|rollup|(?:c8|v8|nyc|coverage)\s+ignore|biome-ignore|prettier-ignore|deno-lint-ignore|(?:oxlint|tslint|stylelint)[-:])/iu.test(body))return false;
  // A numeric issue reference in ordinary prose is not a directive.
  // Unknown marker-like spellings, including a leading #, remain refused.
  for(const m of body.matchAll(/#/gu))if(!/\S[ \t]+$/u.test(body.slice(0,m.index))||!/^#\d+(?=$|[ \t,.;:!?)}\]])/u.test(body.slice(m.index)))return false;
  return true;
}
export function overloadBareCallHeadGap(file,node,comments=compilerComments(file)){
  if(!ts.isIfStatement(node)||node.elseStatement||node.expression.parent!==node||!ts.isExpressionStatement(node.thenStatement)||node.thenStatement.parent!==node||node.thenStatement.end!==node.end)return null;
  const t=node.getChildren(file),close=t[3],text=file.text;
  if(t.length!==5||t[0].kind!==ts.SyntaxKind.IfKeyword||t[0].getText(file)!=='if'||t[1].kind!==ts.SyntaxKind.OpenParenToken||t[1].getText(file)!=='('||t[2]!==node.expression||close.kind!==ts.SyntaxKind.CloseParenToken||close.getText(file)!==')'||t[4]!==node.thenStatement)return null;
  const start=close.end,end=node.thenStatement.getStart(file),range={start,end};
  if(start>end)return null;
  const group=comments.filter(c=>c.pos<end&&start<c.end);
  if(!group.length)return bareHeadWhitespace(text.slice(start,end))?{...range,comments:[]}:null;
  if(group.length>2)return null;
  let at=start;
  for(const c of group){
    if(c.pos<at||!contains(range,c)||c.kind!==ts.SyntaxKind.SingleLineCommentTrivia||!ordinaryBareHeadLine(text.slice(c.pos,c.end))||!bareHeadWhitespace(text.slice(at,c.pos))||compilerDocAttachments(file).some(d=>d.start===c.pos&&d.end===c.end)||sourceDirectives(file).some(d=>d.start<c.end&&c.pos<d.end))return null;
    at=c.end;
  }
  return bareHeadWhitespace(text.slice(at,end))?{...range,comments:group}:null;
}
function bareCallHeadOwners(file,ir,spans,top,comments){
  const out=[],match=(n,path)=>!!n&&spans[path]?.start===n.getStart(file)&&spans[path]?.end===n.end;
  const plain=(n,text)=>!!n&&ts.isIdentifier(n)&&n.text===text&&n.getText(file)===text;
  const directMember=(n,name)=>!!n&&ts.isPropertyAccessExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&plain(n.name,name)&&n.expression.parent===n&&n.name.parent===n;
  const directCall=(n,count)=>!!n&&ts.isCallExpression(n)&&!n.questionDotToken&&!ts.isOptionalChain(n)&&!n.typeArguments&&n.arguments.length===count&&!n.arguments.hasTrailingComma&&n.arguments.every(a=>a.parent===n);
  for(const a of top){
    const fn=a.node,model=a.model,path=a.path;
    if(!path||!model||model.op!=='define'||model.kind!=='function'||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!plain(fn.name,model.name)||!fn.body||!ts.isBlock(fn.body)||fn.body.parent!==fn||!Array.isArray(model.body)||fn.body.statements.length!==model.body.length||!fn.body.statements.every((n,i)=>n.parent===fn.body&&match(n,path+'/body/'+i))||fn.parameters.length!==model.params?.length||!fn.parameters.every((p,i)=>p.parent===fn&&plain(p.name,model.params[i].name)&&match(p,path+'/params/'+i)))continue;
    const root=Number(path.slice(6)),actualIndex=file.statements.indexOf(fn);
    let count=0;
    for(let i=root-1,k=actualIndex-1;i>=0&&k>=0&&ir.body[i]?.op==='ts.signature'&&ir.body[i].name===model.name;i--,k--){
      const d=file.statements[k],p=rootPath(i),m=ir.body[i];
      if(!ts.isFunctionDeclaration(d)||d.parent!==file||d.body||!plain(d.name,model.name)||!match(d,p)||d.parameters.length!==m.params?.length||!d.parameters.every((v,l)=>v.parent===d&&plain(v.name,m.params[l].name)&&match(v,p+'/params/'+l))){count=0;break;}count++;
    }
    if(!count)continue;
    for(const [j,node]of fn.body.statements.entries()){
      const owner=path+'/body/'+j,statement=owner+'/then/0',p=statement+'/value',site=bareCallHeadModel(ir,owner);
      if(!site||!ts.isIfStatement(node)||node.elseStatement||!match(node,owner)||!plain(node.expression,site.node.condition.name)||!match(node.expression,owner+'/condition')||!model.params.some(m=>m.name===site.node.condition.name)||!ts.isExpressionStatement(node.thenStatement)||node.thenStatement.parent!==node||!match(node.thenStatement,statement))continue;
      const call=node.thenStatement.expression,r=call?.expression?.expression,arrow=call?.arguments?.[0],l=p+'/args/0',param=l+'/params/0',pattern=param+'/pattern',body=l+'/expression';
      if(!directCall(call,1)||call.parent!==node.thenStatement||!match(call,p)||!directMember(call.expression,'forEach')||!directCall(r,1)||!match(r,p+'/receiver')||!directMember(r.expression,'entries')||!plain(r.expression.expression,'Object')||!match(r.expression,p+'/receiver/callee')||!plain(r.arguments[0],site.receiver.args[0].name)||!match(r.arguments[0],p+'/receiver/args/0')||!model.params.some(m=>m.name===site.receiver.args[0].name)||!arrow||!ts.isArrowFunction(arrow)||arrow.parent!==call||arrow.modifiers?.length||arrow.typeParameters||arrow.type||arrow.parameters.length!==1||!match(arrow,l)||arrow.getText(file)!==site.lambda.text)continue;
      const n=arrow.parameters[0],pat=n.name;
      if(n.parent!==arrow||n.type||n.initializer||n.questionToken||n.dotDotDotToken||n.modifiers?.length||!match(n,param)||!ts.isArrayBindingPattern(pat)||pat.parent!==n||pat.elements.length!==2||!match(pat,pattern)||!pat.elements.every((e,k)=>ts.isBindingElement(e)&&e.parent===pat&&!e.propertyName&&!e.dotDotDotToken&&!e.initializer&&plain(e.name,site.pattern.elements[k].target.name)&&match(e,pattern+'/elements/'+k)&&match(e.name,pattern+'/elements/'+k+'/target')))continue;
      const v=arrow.body;
      if(!directCall(v,2)||v.parent!==arrow||!match(v,body)||!plain(v.expression,model.name)||!match(v.expression,body+'/callee')||!plain(v.arguments[0],site.body.args[0].name)||!match(v.arguments[0],body+'/args/0')||v.arguments[1].kind!==(site.body.args[1].value?ts.SyntaxKind.TrueKeyword:ts.SyntaxKind.FalseKeyword)||!match(v.arguments[1],body+'/args/1'))continue;
      const last=node.thenStatement.getLastToken(file);
      if(last?.kind!==ts.SyntaxKind.SemicolonToken||last.getText(file)!==';'||last.end!==node.end){
        const next=fn.body.statements[j+1],keyword=next?.getFirstToken(file),tail=next&&file.text.slice(node.end,keyword.getStart(file));
        if(last?.kind!==ts.SyntaxKind.CloseParenToken||last.getText(file)!==')'||last.end!==call.end||call.end!==node.end||!next||!ts.isReturnStatement(next)||next.parent!==fn.body||keyword?.kind!==ts.SyntaxKind.ReturnKeyword||keyword.getStart(file)!==next.getStart(file)||!whitespace(tail)||!/[\r\n\u2028\u2029]/u.test(tail))continue;
      }
      const range=overloadBareCallHeadGap(file,node,comments);
      if(range&&!comments.some(c=>c.pos<node.end&&node.getStart(file)<c.end&&!range.comments.includes(c)))out.push({owner,statement,...range});
    }
  }
  return out;
}
function ownerList(ir,path) {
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
function nestedLists(file,ir,spans,top) {
  const out=[];
  const match=(n,path)=>{const r=spans[path];return !!r&&r.start===n.getStart(file)&&r.end===n.end;};
  function visit(n,path){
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
      const p=path+'/body/0',q=p+'/value',ret=n.body.statements[0],a=ret?.expression;
      if(returnedArrowBodyOwner(ir,q+'/body')&&n.parent===file&&n.name&&ts.isIdentifier(n.name)&&n.name.text===model.name&&n.name.getText(file)===model.name&&n.body.parent===n&&n.body.statements.length===1&&ret.parent===n.body&&ts.isReturnStatement(ret)&&match(ret,p)&&a&&ts.isArrowFunction(a)&&a.parent===ret&&match(a,q)&&ts.isBlock(a.body)&&a.body.parent===a)branch(a.body,q+'/body');
      branch(n.body,path+'/body');
    }
    else if(ts.isIfStatement(n)&&model.op==='if'){
      if(recordFieldOwner(ir,path+'/then/0/value/fields'))recordFields(n,path);
      branch(n.thenStatement,path+'/then');
      if(n.elseStatement)branch(n.elseStatement,path+'/else');
    }else if(ts.isWhileStatement(n)&&model.op==='while'||ts.isForStatement(n)&&model.op==='ts.for'||ts.isForOfStatement(n)&&['for','ts.for_of'].includes(model.op))branch(n.statement,path+'/body');
  }
  function recordFields(owner,ifPath){
    const base=ifPath+'/then/0',valuePath=base+'/value',path=valuePath+'/fields',owned=recordFieldOwner(ir,path);
    const then=owner.thenStatement,e=then?.expression,n=e?.right;
    // The marker is independently proved by the strict importer. Recheck
    // this exact direct compiler site, not a nearest descendant object.
    if(!owned||owner.elseStatement||!ts.isBlock(owner.parent)||!owner.parent.statements.includes(owner)||!match(owner.expression,ifPath+'/condition')||!ts.isExpressionStatement(then)||then.parent!==owner||!match(then,base)||!e||!ts.isBinaryExpression(e)||e.parent!==then||e.operatorToken.kind!==ts.SyntaxKind.EqualsToken||e.operatorToken.getText(file)!=='='||!ts.isElementAccessExpression(e.left)||e.left.parent!==e||!match(e.left,base+'/target')||!n||!ts.isObjectLiteralExpression(n)||n.parent!==e||!match(n,valuePath)||n.properties.length!==owned.items.length)return;
    const tokens=n.getChildren(file),opens=tokens.filter(t=>t.kind===ts.SyntaxKind.OpenBraceToken),closes=tokens.filter(t=>t.kind===ts.SyntaxKind.CloseBraceToken),lists=tokens.filter(t=>t.kind===ts.SyntaxKind.SyntaxList&&t.pos===n.properties.pos&&t.end===n.properties.end);
    if(opens.length!==1||closes.length!==1||lists.length!==1)return;
    const [open]=opens,[close]=closes,[list]=lists,end=close.getStart(file);
    if(open.getText(file)!=='{'||close.getText(file)!=='}'||open.end!==n.properties.pos||n.properties.end>end||close.end!==n.end||open.end>end)return;
    const children=list.getChildren(file),trailing=!!n.properties.hasTrailingComma;
    if(children.length!==2*n.properties.length-1+(trailing?1:0))return;
    const anchors=[];
    for(const [i,p]of n.properties.entries()){
      const model=owned.items[i],fieldPath=path+'/'+i,separator=i?children[2*i-1]:null,start=p.getStart(file);
      if(children[2*i]!==p||!ts.isPropertyAssignment(p)||p.parent!==n||p.jsDoc?.length||!ts.isIdentifier(p.name)||p.name.parent!==p||p.name.text!==model.name||p.name.getText(file)!==model.name||p.name.getStart(file)!==start||!p.initializer||p.initializer.parent!==p||!match(p.initializer,fieldPath+'/value')||p.initializer.end!==p.end)return;
      const parts=p.getChildren(file),colon=parts[1];
      if(parts.length!==3||parts[0]!==p.name||parts[2]!==p.initializer||colon?.kind!==ts.SyntaxKind.ColonToken||colon.getText(file)!==':'||p.name.end>colon.getStart(file)||colon.end>p.initializer.getStart(file))return;
      if(separator&&(separator.kind!==ts.SyntaxKind.CommaToken||separator.getText(file)!==','||separator.getStart(file)<n.properties[i-1].end||separator.end>start))return;
      if(start<open.end||start>=p.end||p.end>end)return;
      anchors.push({...span(p),node:p,path:fieldPath,model,...(separator?{gapStart:separator.end}:{})});
    }
    const last=n.properties.at(-1),tail=children.at(-1);
    if(trailing?(tail.kind!==ts.SyntaxKind.CommaToken||tail.getText(file)!==','||tail.getStart(file)<last.end||tail.end!==n.properties.end):last.end!==n.properties.end)return;
    out.push({owner:path,anchors,start:open.end,end,recordFields:true});
  }
  function exactSignatureType(type,model,path){
    return !!type&&model!==undefined&&model!==null&&model?.kind!=='opaque'&&(typeof model==='string'?type.getText(file)===model:match(type,path));
  }
  function signatureMatches(node,model,path){
    if(!signatureDocModel(model)||!(ts.isCallSignatureDeclaration(node)&&model.kind==='ts.call_signature'||ts.isConstructSignatureDeclaration(node)&&model.kind==='ts.construct_signature')||node.typeParameters||node.modifiers?.length||!node.type||node.type.parent!==node||!exactSignatureType(node.type,model.returns,path+'/returns')||node.parameters.length!==model.params.length)return false;
    return node.parameters.every((p,i)=>{
      const m=model.params[i],paramPath=path+'/params/'+i;
      return m&&p.parent===node&&match(p,paramPath)&&ts.isIdentifier(p.name)&&p.name.getText(file)===m.name&&p.name.text===m.name&&!p.initializer&&!p.modifiers?.length&&p.type?.parent===p&&!!p.questionToken===!!m.optional&&!!p.dotDotDotToken===!!m.rest&&exactSignatureType(p.type,m.type,paramPath+'/type');
    });
  }
  function functionTypeParams(root,n,path){
    const owned=functionTypeParamOwner(ir,path),alias=pathNode(ir,path.replace(/\/type\/params$/u,''));
    if(!owned||!root.name||!ts.isIdentifier(root.name)||root.name.getText(file)!==alias?.name||n.typeParameters||!n.type||n.type.parent!==n||!exactSignatureType(n.type,alias.type.returns,path.replace(/\/params$/u,'/returns'))||n.parameters.length!==owned.items.length)return;
    const tokens=n.getChildren(file),opens=tokens.filter(t=>t.kind===ts.SyntaxKind.OpenParenToken),closes=tokens.filter(t=>t.kind===ts.SyntaxKind.CloseParenToken),arrows=tokens.filter(t=>t.kind===ts.SyntaxKind.EqualsGreaterThanToken),lists=tokens.filter(t=>t.kind===ts.SyntaxKind.SyntaxList&&t.pos===n.parameters.pos&&t.end===n.parameters.end);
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
    const last=n.parameters.at(-1),tail=children.at(-1);
    if(trailing?(tail.kind!==ts.SyntaxKind.CommaToken||tail.getText(file)!==','||tail.getStart(file)<last.end||tail.end!==n.parameters.end):last.end!==n.parameters.end)return;
    out.push({owner:path,anchors,start:open.end,end,functionTypeParams:true});
  }
  function constructorParams(root,n,path){
    const owned=constructorParamOwner(ir,path),model=pathNode(ir,path.replace(/\/params$/u,''));
    if(!owned||!ts.isConstructorDeclaration(n)||n.parent!==root||!n.body||!ts.isBlock(n.body)||n.body.parent!==n||n.parameters.length!==owned.items.length||n.modifiers?.some(t=>![ts.SyntaxKind.PublicKeyword,ts.SyntaxKind.ProtectedKeyword,ts.SyntaxKind.PrivateKeyword].includes(t.kind))||Object.keys(model.modifiers??{}).some(k=>!n.modifiers?.some(t=>t.getText(file)===k))||n.modifiers?.some(t=>!model.modifiers?.[t.getText(file)]))return;
    const tokens=n.getChildren(file),keywords=tokens.filter(t=>t.kind===ts.SyntaxKind.ConstructorKeyword),opens=tokens.filter(t=>t.kind===ts.SyntaxKind.OpenParenToken),closes=tokens.filter(t=>t.kind===ts.SyntaxKind.CloseParenToken),lists=tokens.filter(t=>t.kind===ts.SyntaxKind.SyntaxList&&t.pos===n.parameters.pos&&t.end===n.parameters.end);
    if(keywords.length!==1||opens.length!==1||closes.length!==1||lists.length!==1)return;
    const [keyword]=keywords,[open]=opens,[close]=closes,[list]=lists,end=close.getStart(file);
    if(keyword.getText(file)!=='constructor'||open.getText(file)!=='('||close.getText(file)!==')'||keyword.end>open.getStart(file)||open.end!==n.parameters.pos||n.parameters.end>end||close.end>n.body.getStart(file))return;
    const children=list.getChildren(file),trailing=!!n.parameters.hasTrailingComma;
    if(children.length!==2*n.parameters.length-1+(trailing?1:0))return;
    const anchors=[];
    for(const [i,p]of n.parameters.entries()){
      const model=owned.items[i],paramPath=path+'/'+i,separator=i?children[2*i-1]:open,start=p.getStart(file),mods=p.modifiers??[];
      if(children[2*i]!==p||p.parent!==n||!match(p,paramPath)||!ts.isIdentifier(p.name)||p.name.text!==model.name||p.name.getText(file)!==model.name||p.initializer||p.questionToken||p.dotDotDotToken||p.type?.parent!==p||!exactSignatureType(p.type,model.type,paramPath+'/type'))return;
      if(model.kind==='ts.parameter_property'?(mods.length!==model.modifiers.length||mods.some((t,k)=>t.parent!==p||![ts.SyntaxKind.PublicKeyword,ts.SyntaxKind.ProtectedKeyword,ts.SyntaxKind.PrivateKeyword,ts.SyntaxKind.ReadonlyKeyword].includes(t.kind)||t.getText(file)!==model.modifiers[k])):mods.length)return;
      if(i&&(separator.kind!==ts.SyntaxKind.CommaToken||separator.getText(file)!==','||separator.getStart(file)<n.parameters[i-1].end))return;
      if(separator.end>start||start>=p.end||p.end>end)return;
      anchors.push({...span(p),node:p,path:paramPath,model,gapStart:separator.end});
    }
    const last=n.parameters.at(-1),tail=children.at(-1);
    if(trailing?(tail.kind!==ts.SyntaxKind.CommaToken||tail.getText(file)!==','||tail.getStart(file)<last.end||tail.end!==n.parameters.end):last.end!==n.parameters.end)return;
    out.push({owner:path,anchors,start:open.end,end,constructorParams:true});
  }
  function propertyMembers(root,n,path){
    const owned=propertyMemberOwner(ir,path),model=pathNode(ir,path.replace(/(?:\/type)?\/members$/u,''));
    if(!owned||!root.name||!ts.isIdentifier(root.name)||root.name.text!==model?.name)return;
    const tokens=n.getChildren(file),opens=tokens.filter(t=>t.kind===ts.SyntaxKind.OpenBraceToken),closes=tokens.filter(t=>t.kind===ts.SyntaxKind.CloseBraceToken);
    if(opens.length!==1||closes.length!==1)return;
    const [open]=opens,[close]=closes,end=close.getStart(file);
    if(open.getText(file)!=='{'||close.getText(file)!=='}'||open.end!==n.members.pos||n.members.end!==(n.members.at(-1)?.end??open.end)||n.members.end>end||close.end!==n.end||open.end>end)return;
    if(n.members.length!==owned.items.length||!n.members.every((child,i)=>child.parent===n&&match(child,path+'/'+i)&&child.getLastToken(file)?.kind===ts.SyntaxKind.SemicolonToken&&child.getLastToken(file).getText(file)===';'))return;
    const anchors=n.members.map((node,i)=>{
      const model=owned.items[i],memberPath=path+'/'+i;
      // Primitive/shared named types are strings with exact compiler text;
      // structured types require their actual mapped compiler type span.
      const typeMatches=ts.isPropertySignature(node)&&node.type&&(typeof model?.type==='string'?node.type.getText(file)===model.type:match(node.type,memberPath+'/type'));
      return {...span(node),node,path:memberPath,model,typeMatches,signatureMatches:owned.signatureMembers&&signatureMatches(node,model,memberPath)};
    });
    if(anchors.some((a,i)=>a.start<open.end||a.start>=a.end||a.end>end||i&&anchors[i-1].end>a.start))return;
    out.push({owner:path,anchors,start:open.end,end,propertyMembers:true,signatureMembers:owned.signatureMembers});
  }
  function classMembers(n,path){
    const owned=classMemberOwner(ir,path);if(!owned||!n.name||!ts.isIdentifier(n.name))return;
    // Only the direct ClassDeclaration braces around this actual members
    // NodeArray are eligible, never braces in a type or method descendant.
    const tokens=n.getChildren(file),opens=tokens.filter(t=>t.kind===ts.SyntaxKind.OpenBraceToken),closes=tokens.filter(t=>t.kind===ts.SyntaxKind.CloseBraceToken);
    if(opens.length!==1||closes.length!==1)return;
    const [open]=opens,[close]=closes,end=close.getStart(file);
    if(open.getText(file)!=='{'||close.getText(file)!=='}'||open.end!==n.members.pos||n.members.end!==(n.members.at(-1)?.end??open.end)||n.members.end>end||close.end!==n.end||open.end>end)return;
    if(n.members.length!==owned.items.length||!n.members.every((child,i)=>child.parent===n&&match(child,path+'/'+i)))return;
    const anchors=n.members.map((node,i)=>({...span(node),node,path:path+'/'+i,model:owned.items[i]}));
    if(anchors.some((a,i)=>a.start<open.end||a.start>=a.end||a.end>end||i&&anchors[i-1].end>a.start))return;
    out.push({owner:path,anchors,start:open.end,end,classMembers:true});
    // Do not call visit() recursively on class members. Only the exact
    // immediate modeled named method and its direct Block are eligible.
    for(const a of anchors){
      const q=a.node,m=a.model,bodyPath=a.path+'/body',paramPath=a.path+'/params';
      if(constructorParamOwner(ir,paramPath)&&n.parent===file&&n.name.getText(file)===pathNode(ir,path.replace(/\/members$/u,'')).name&&file.statements.filter(s=>ts.isClassDeclaration(s)&&s.name?.text===n.name.text).length===1&&n.members.filter(ts.isConstructorDeclaration).length===1)constructorParams(n,q,paramPath);
      if(!methodBodyOwner(ir,bodyPath)||!ts.isMethodDeclaration(q)||!q.name||!ts.isIdentifier(q.name)||q.name.text!==m.name||q.asteriskToken||q.modifiers?.some(t=>t.kind===ts.SyntaxKind.Decorator)||!q.body||!ts.isBlock(q.body)||q.body.parent!==q)continue;
      branch(q.body,bodyPath);
    }
  }
  function branch(n,path){
    const owned=ownerList(ir,path);if(!owned)return;
    const nodes=ts.isBlock(n)?n.statements:[n];
    if(nodes.length!==owned.items.length||!nodes.every((child,i)=>match(child,path+'/'+i)))return;
    if(ts.isBlock(n)){
      const open=n.getFirstToken(file),close=n.getLastToken(file);
      if(owned.methodBody||owned.returnedArrowBody){
        // Unlike a guessed descendant block, verify actual direct braces
        // and the compiler statement NodeArray of the method body exactly.
        const tokens=n.getChildren(file),opens=tokens.filter(t=>t.kind===ts.SyntaxKind.OpenBraceToken),closes=tokens.filter(t=>t.kind===ts.SyntaxKind.CloseBraceToken);
        if(opens.length!==1||closes.length!==1||open!==opens[0]||close!==closes[0]||open.getText(file)!=='{'||close.getText(file)!=='}'||open.end!==n.statements.pos||n.statements.end!==(nodes.at(-1)?.end??open.end)||n.statements.end>close.getStart(file)||close.end!==n.end||nodes.some(c=>c.parent!==n||c.getStart(file)>=c.end))return;
      }
      if(open?.kind!==ts.SyntaxKind.OpenBraceToken||close?.kind!==ts.SyntaxKind.CloseBraceToken||open.end>close.getStart(file))return;
      const anchors=nodes.map((node,i)=>({...span(node),node,path:path+'/'+i}));
      if(anchors.some((a,i)=>a.start<open.end||a.end>close.getStart(file)||i&&anchors[i-1].end>a.start))return;
      out.push({owner:path,anchors,start:open.end,end:close.getStart(file),...(owned.methodBody?{methodBody:true}:{}),...(owned.returnedArrowBody?{returnedArrowBody:true}:{})});
    }
    if(!owned.methodBody&&!owned.returnedArrowBody)nodes.forEach((child,i)=>visit(child,path+'/'+i));
  }
  for(const a of top)if(a.path)visit(a.node,a.path);
  return out;
}
function nestedPair(lists,c) {
  const matches=[];
  for(const list of lists)if(list.start<=c.pos&&c.end<=list.end){
    const pair=neighbors(list.anchors,c);if(pair)matches.push({...pair,list});
  }
  return matches.length===1?matches[0]:null;
}
// A bare return/break/continue immediately preceding a gap may depend on
// ASI or an intervening line break. This first profile deliberately refuses
// that boundary rather than relying on a generated semicolon to prove it.
function unsafeNestedASI(pair,file){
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
function gapAnchorIndex(path,owner){
  if(owner===undefined)return pathIndex(path);
  if(typeof path!=='string'||!path.startsWith(owner+'/'))return -2;
  const tail=path.slice(owner.length+1);return /^(0|[1-9]\d*)$/.test(tail)?Number(tail):-2;
}
function compareOrder(a,b){for(let i=0;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])return a[i]-b[i];return a.length-b.length;}
// Native declaration statements only. Nested documentation is admitted only
// inside an already-proven compiler statement list, never an arbitrary node.
const docRootKinds=new Set([ts.SyntaxKind.FunctionDeclaration,ts.SyntaxKind.ClassDeclaration,ts.SyntaxKind.VariableStatement,ts.SyntaxKind.TypeAliasDeclaration,ts.SyntaxKind.InterfaceDeclaration,ts.SyntaxKind.EnumDeclaration,ts.SyntaxKind.ModuleDeclaration]);
const nestedDocKinds=new Set([ts.SyntaxKind.FunctionDeclaration,ts.SyntaxKind.VariableStatement]);
function docAttachment(docs,c){return docs.find(d=>d.start===c.pos&&d.end===c.end);}
// LIRA-201: only actual compiler-attached documentation on the first
// complete named import or named external re-export. This is not a new
// declaration kind for arbitrary top/nested gaps.
function firstNamedModuleRoot(neighbor,file){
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
  if(!elements.every((e,i)=>{
    const item=m.items[i],name=e.propertyName??e.name;
    return item&&ts.isIdentifier(name)&&ts.isIdentifier(e.name)&&item.name===name.text&&item.alias===(e.propertyName?e.name.text:null)&&!!item.typeOnly===!!e.isTypeOnly;
  }))return null;
  return n;
}
const specialModuleHeaderComment=text=>/[@#](?:__PURE__|__NO_SIDE_EFFECTS__|ts-(?:check|nocheck|ignore|expect-error))\b/iu.test(text);
function firstNamedModuleDoc(d,neighbor,file){
  const n=firstNamedModuleRoot(neighbor,file);
  if(!n||!d||d.node!==n)return null;
  const doc=n.jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text)return null;
  // Compiler pragmas are checked separately; do not extend this lane to
  // annotation/directive spellings treated specially by other tooling.
  if(specialModuleHeaderComment(text))return null;
  return {owner:neighbor.right.path,ordinal:d.ordinal};
}
function directSignatureDoc(d,neighbor,file){
  const a=neighbor.right,n=a?.node;
  if(!neighbor.list?.signatureMembers||!a?.path||!a.signatureMatches||!d||d.node!==n)return null;
  const doc=n.jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text||specialModuleHeaderComment(text))return null;
  return {owner:a.path,ordinal:d.ordinal};
}
function directPropertyDoc(d,neighbor,file){
  const a=neighbor.right,n=a?.node,m=a?.model;
  if(!neighbor.list?.propertyMembers||!a?.path||!a.typeMatches||!d||d.node!==n||!propertyDocModel(m)||!ts.isPropertySignature(n)||!ts.isIdentifier(n.name)||n.name.text!==m.name||n.name.getText(file)!==m.name||!n.type||n.type.parent!==n||n.initializer)return null;
  const modifiers=n.modifiers??[],readonly=modifiers.some(t=>t.kind===ts.SyntaxKind.ReadonlyKeyword);
  if(modifiers.some(t=>t.kind!==ts.SyntaxKind.ReadonlyKeyword)||modifiers.length>1||readonly!==!!(m.kind==='ts.property_signature'?m.readonly:m.modifiers?.readonly)||!!n.questionToken!==!!m.optional)return null;
  const doc=n.jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text||specialModuleHeaderComment(text))return null;
  return {owner:a.path,ordinal:d.ordinal};
}
function directFunctionTypeParamDoc(d,neighbor,file){
  const a=neighbor.right,n=a?.node;
  if(!neighbor.list?.functionTypeParams||!a?.path||!d||d.node!==n||!ts.isParameter(n)||!parameterDocModel(a.model)||d.start<a.gapStart||d.end>a.start)return null;
  const doc=n.jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text||specialModuleHeaderComment(text))return null;
  return {owner:a.path,ordinal:d.ordinal};
}
function directConstructorParamDoc(d,neighbor,file){
  const a=neighbor.right,n=a?.node;
  if(!neighbor.list?.constructorParams||!a?.path||!d||d.node!==n||!ts.isParameter(n)||a.model?.kind!=='ts.parameter_property'||!constructorParamModel(a.model)||d.start<a.gapStart||d.end>a.start)return null;
  // Deliberately only documentation on its own line after the actual
  // separator and before the actual parameter; inline docs stay deferred.
  const start=file.getLineAndCharacterOfPosition(d.start),end=file.getLineAndCharacterOfPosition(d.end);
  if(start.line<=file.getLineAndCharacterOfPosition(a.gapStart).line||end.line>=file.getLineAndCharacterOfPosition(a.start).line||!whitespace(file.text.slice(file.getLineStarts()[start.line],d.start)))return null;
  const doc=n.jsDoc?.[d.ordinal],text=file.text.slice(d.start,d.end);
  if(!doc||doc.parent!==n||doc.getStart(file)!==d.start||doc.end!==d.end||doc.getText(file)!==text||specialModuleHeaderComment(text))return null;
  return {owner:a.path,ordinal:d.ordinal};
}
function gapDocOwner(d,neighbor,file){
  if(neighbor.list?.constructorParams)return directConstructorParamDoc(d,neighbor,file);
  if(neighbor.list?.functionTypeParams)return directFunctionTypeParamDoc(d,neighbor,file);
  if(neighbor.list?.methodBody||neighbor.list?.returnedArrowBody)return null;
  if(neighbor.list?.propertyMembers)return directPropertyDoc(d,neighbor,file)??directSignatureDoc(d,neighbor,file);
  if(neighbor.list?.classMembers){
    const a=neighbor.right,n=a?.node,m=a?.model;
    if(!d||!a?.path||d.node!==n||!docMemberModel(m)||memberDocKinds.get(n.kind)!==m.kind||n.modifiers?.some(t=>t.kind===ts.SyntaxKind.Decorator)||m.kind!=='constructor'&&(!n.name||!ts.isIdentifier(n.name)||n.name.text!==m.name))return null;
    return {owner:a.path,ordinal:d.ordinal};
  }
  const moduleDoc=firstNamedModuleDoc(d,neighbor,file);if(moduleDoc)return moduleDoc;
  const kinds=neighbor.list?nestedDocKinds:docRootKinds;
  return d&&neighbor.right?.path&&d.node===neighbor.right.node&&kinds.has(d.node.kind)?{owner:neighbor.right.path,ordinal:d.ordinal}:null;
}
export class TriviaRefusal extends Error {
  constructor(comment,message){super(message);this.diagnostic={code:'unsupported',kind:comment.kind===ts.SyntaxKind.SingleLineCommentTrivia?'SingleLineCommentTrivia':comment.kind===ts.SyntaxKind.MultiLineCommentTrivia?'MultiLineCommentTrivia':'SourceTrivia',message,start:comment.pos,end:comment.end};}
}
const refuse=(c,message)=>{throw new TriviaRefusal(c,message);};
// Verify the compiler's contextual token tree accounts for every non-whitespace
// byte. Unlike an independent raw scanner this cannot confuse regex/template
// content for comments. If the compiler ranges do not prove full coverage,
// strict mode refuses the actual unclassified interval instead of dropping it.
function verifyTokenCoverage(file,comments){
  const K=ts.SyntaxKind,tokens=[];
  function walk(n){if(n.kind>=K.FirstJSDocNode&&n.kind<=K.LastJSDocNode)return;if(n.kind<=K.LastToken){const r=span(n);if(r.end>r.start)tokens.push({pos:r.start,end:r.end});return;}for(const c of n.getChildren(file))walk(c);}
  walk(file);
  const ranges=[...tokens,...comments].sort((a,b)=>a.pos-b.pos||a.end-b.end);let at=0;
  for(const r of ranges){if(r.pos<at)refuse(r,"Overlapping compiler token or trivia ranges in strict profile");if(!whitespace(file.text.slice(at,r.pos)))refuse({pos:at,end:r.pos},"Unclassified source trivia bytes in strict profile");at=r.end;}
  if(!whitespace(file.text.slice(at)))refuse({pos:at,end:file.text.length},"Unclassified source trivia bytes in strict profile");
}
// A reserved emitted module marker consumes its first line only. Subsequent
// identical ordinary comments are not metadata. Its synthetic separator is
// deliberately outside the exact user trivia table.
const firstBoundary=text=>moduleMarker(text)?.[0].length??0;
function neighbors(anchors,c){
  let left=null,right=null;
  for(const a of anchors){if(a.end<=c.pos)left=a;else if(c.end<=a.start){right=a;break;}else return null;}
  return {left,right};
}
function gapRange(text,neighbor){return {start:neighbor.left?.end??neighbor.list?.start??firstBoundary(text),end:neighbor.right?.start??neighbor.list?.end??text.length};}
// The new terminal parameter lane alone excludes the actual separating
// comma from the trivia interval. Ordinary statement/member gaps are unchanged.
function functionTypeParamGap(neighbor){
  const a=neighbor.right;
  return a&&Number.isSafeInteger(a.gapStart)&&a.gapStart<=a.start?{start:a.gapStart,end:a.start}:null;
}
// A property lane requires both actual neighboring fields. No leading,
// pre-comma or trailing trivia, and no global punctuation normalization.
function recordFieldGap(neighbor){
  const a=neighbor.right;
  return neighbor.left&&a&&Number.isSafeInteger(a.gapStart)&&neighbor.left.end<=a.gapStart&&a.gapStart<=a.start?{start:a.gapStart,end:a.start}:null;
}
function consecutive(left,right,count,owner){
  const a=left===null?-1:gapAnchorIndex(left,owner),b=right===null?count:gapAnchorIndex(right,owner);
  return Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=-1&&a<count&&b>=0&&b<=count&&b===a+1;
}
// Analyze original or checked generated source using the same actual compiler
// comment ranges. No source reconstruction and no nearest-ancestor guesses.
export function collectSourceTrivia(file,ir,spans,returnArrowSyntax,returnedArrowConditionalSyntax,ifBodySyntax,overloadAssignmentSyntax,overloadArrowArgumentSyntax,overloadConditionSuffixMode,overloadBareCallSyntax,overloadBareCallHeadMode,elseIfSyntax,directElseIfArmsSyntax,predicateInstanceofSyntax,overloadGuardSyntax,eachArrowSyntax,booleanGuardSyntax,compoundBooleanReturnSyntax,whileConditionSyntax,comparatorArrowSyntax,objectPredicateArrowSyntax,objectRecordArrowSyntax,genericConditionalReturnSyntax,restValidatorArrowSyntax,typedDefaultBlockArrowSyntax,constructorAssertionArgumentSyntax,blockInstanceofInitializerSyntax,blockCompoundConditionSyntax,genericRestBlockArrowSyntax,genericRestBlockUnaryOperandSyntax,genericRestBlockCompoundConditionSyntax,elseChildSyntax,elseChainSyntax,ordinaryExpressionArrowSyntax,rawTemplateSyntax,ordinaryBlockArrowSyntax,inclusiveWhileSyntax,bareBitwiseInitializerSyntax,bareBitwiseSelfAssignmentSyntax){
  const text=file.text,comments=compilerComments(file),directives=sourceDirectives(file),docs=compilerDocAttachments(file),anchors=roots(file,ir,spans),owners=exactOwners(ir,spans,text);
  verifyTokenCoverage(file,comments);
  const table={kind:'ts.trivia',gaps:[],covered:[],...(returnArrowSyntax?{returnArrowSyntax}:{}),...(returnedArrowConditionalSyntax?{returnedArrowConditionalSyntax}:{}),...(ifBodySyntax?{ifBodySyntax}:{}),...(overloadAssignmentSyntax?{overloadConditionSyntax:strictOverloadConditionProfile,overloadAssignmentSyntax}:{}),...(overloadArrowArgumentSyntax?{overloadConditionSyntax:strictOverloadConditionProfile,overloadArrowArgumentSyntax}:{}),...(overloadBareCallSyntax?{overloadBareCallSyntax}:{}),...(elseIfSyntax?{elseIfSyntax}:{}),...(directElseIfArmsSyntax?{directElseIfArmsSyntax}:{}),...(predicateInstanceofSyntax?{predicateInstanceofSyntax}:{}),...(overloadGuardSyntax?{overloadGuardSyntax}:{}),...(eachArrowSyntax?{overloadConditionSyntax:strictOverloadConditionProfile,eachArrowSyntax}:{}),...(booleanGuardSyntax?{booleanGuardSyntax}:{}),...(compoundBooleanReturnSyntax?{compoundBooleanReturnSyntax}:{}),...(whileConditionSyntax?{whileConditionSyntax}:{}),...(comparatorArrowSyntax?{comparatorArrowSyntax}:{}),...(objectPredicateArrowSyntax?{objectPredicateArrowSyntax}:{}),...(objectRecordArrowSyntax?{objectRecordArrowSyntax}:{}),...(genericConditionalReturnSyntax?{genericConditionalReturnSyntax}:{}),...(restValidatorArrowSyntax?{restValidatorArrowSyntax}:{}),...(typedDefaultBlockArrowSyntax?{typedDefaultBlockArrowSyntax}:{}),...(constructorAssertionArgumentSyntax?{constructorAssertionArgumentSyntax}:{}),...(blockInstanceofInitializerSyntax?{blockInstanceofInitializerSyntax}:{}),...(blockCompoundConditionSyntax?{blockCompoundConditionSyntax}:{}),...(genericRestBlockArrowSyntax?{genericRestBlockArrowSyntax}:{}),...(genericRestBlockUnaryOperandSyntax?{genericRestBlockUnaryOperandSyntax}:{}),...(genericRestBlockCompoundConditionSyntax?{genericRestBlockCompoundConditionSyntax}:{}),...(elseChildSyntax?{elseChildSyntax}:{}),...(elseChainSyntax?{elseChainSyntax}:{}),...(ordinaryExpressionArrowSyntax?{ordinaryExpressionArrowSyntax}:{}),...(rawTemplateSyntax?{rawTemplateSyntax}:{}),...(ordinaryBlockArrowSyntax?{ordinaryBlockArrowSyntax}:{}),...(inclusiveWhileSyntax?{inclusiveWhileSyntax}:{}),...(bareBitwiseInitializerSyntax?{bareBitwiseInitializerSyntax}:{}),...(bareBitwiseSelfAssignmentSyntax?{bareBitwiseSelfAssignmentSyntax}:{})},ranges={},seen=new Set();
  if(hasLexicalBlockMetadata(ir.body))table.lexicalBlockSyntax=strictLexicalBlockProfile;
  let nested;
  const suffixes=overloadConditionSuffixMode&&overloadAssignmentSyntax?conditionSuffixOwners(file,ir,spans,anchors,comments):[];
  const heads=overloadBareCallHeadMode&&overloadBareCallSyntax?bareCallHeadOwners(file,ir,spans,anchors,comments):[],headSeen=new Set();
  const protectedComment=c=>directives.some(d=>d.start<c.end&&c.pos<d.end);
  const marker=c=>c.pos===0&&firstBoundary(text)>0&&c.end<=firstBoundary(text);
  for(const c of comments){
    if(protectedComment(c)||marker(c))continue;
    const head=heads.find(x=>x.comments.includes(c));
    if(head){
      if(headSeen.has(head.owner))continue;headSeen.add(head.owner);
      if(!table.bareCallHeads){table.overloadBareCallHeadSyntax=strictOverloadBareCallHeadProfile;table.bareCallHeads=[];}
      const parts=[],p='/module/tsTrivia/bareCallHeads/'+table.bareCallHeads.length;
      const add=(start,end,form)=>{const k=parts.length;parts.push({kind:form?'ts.comment':'ts.whitespace',...(form?{form}:{}),text:text.slice(start,end)});ranges[p+'/parts/'+k]={start,end};};
      let at=head.start;
      for(const comment of head.comments){add(at,comment.pos);add(comment.pos,comment.end,'line');at=comment.end;}
      add(at,head.end);
      table.bareCallHeads.push({owner:head.owner,statement:head.statement,parts});ranges[p]={start:head.start,end:head.end};continue;
    }
    const suffix=suffixes.find(x=>x.comment===c);
    if(suffix){
      if(!table.conditionSuffixes){table.overloadConditionSuffixSyntax=strictOverloadConditionSuffixProfile;table.conditionSuffixes=[];}
      const parts=[],p='/module/tsTrivia/conditionSuffixes/'+table.conditionSuffixes.length;
      const add=(start,end,form)=>{if(start===end)return;const k=parts.length;parts.push({kind:form?'ts.comment':'ts.whitespace',...(form?{form}:{}),text:text.slice(start,end)});ranges[p+'/parts/'+k]={start,end};};
      add(suffix.start,c.pos);add(c.pos,c.end,'block');add(c.end,suffix.end);
      table.conditionSuffixes.push({owner:suffix.owner,condition:suffix.condition,parts});ranges[p]={start:suffix.start,end:suffix.end};continue;
    }
    const owner=owners.find(r=>contains(r,c));
    const attached=docAttachment(docs,c);
    if(owner){const i=table.covered.length;table.covered.push({owner:owner.path,offset:c.pos-owner.start,length:c.end-c.pos,form:attached?'doc':coverKind(c)});ranges['/module/tsTrivia/covered/'+i]={start:c.pos,end:c.end};continue;}
    let pair=neighbors(anchors,c);
    if(!pair)pair=nestedPair(nested??=nestedLists(file,ir,spans,anchors),c);
    // A pre-comma or trailing comment can fall between parameter anchors,
    // but not inside the proven post-separator gap. Refuse BEFORE 'seen'.
    const paramList=pair?.list?.functionTypeParams||pair?.list?.constructorParams;
    const paramRange=paramList?functionTypeParamGap(pair):null;
    const recordRange=pair?.list?.recordFields?recordFieldGap(pair):null;
    if(pair?.list?.recordFields&&(!recordRange||!contains(recordRange,c)))refuse(c,'Strict TypeScript trivia cannot yet attach a comment outside a proven post-comma record field gap');
    if(paramList&&(!paramRange||!contains(paramRange,c)))refuse(c,'Strict TypeScript trivia cannot yet attach a comment outside a proven post-separator parameter gap');
    if(attached||text.slice(c.pos,c.end).startsWith('/**')){if(!pair||!gapDocOwner(attached,pair,file))refuse(c,'Strict TypeScript trivia cannot yet prove documentation attachment');}
    if(!pair||pair.list&&unsafeNestedASI(pair,file))refuse(c,'Strict TypeScript trivia cannot yet attach an internal comment outside a proven statement gap');
    if(pair.left&&!pair.left.path||pair.right&&!pair.right.path)refuse(c,'Strict TypeScript trivia cannot anchor a gap beside an unrepresented statement');
    const left=pair.left?.path??null,right=pair.right?.path??null;
    const listOwner=pair.list?.owner;
    if(!consecutive(left,right,pair.list?.anchors.length??ir.body.length,listOwner))refuse(c,'Strict TypeScript trivia requires adjacent real IR statements');
    const key=(listOwner??'')+'|'+left+'|'+right;if(seen.has(key))continue;seen.add(key);
    const r=recordRange??paramRange??gapRange(text,pair),group=comments.filter(x=>contains(r,x)&&!marker(x));
    if(!group.length||group.some(protectedComment))refuse(c,'Strict TypeScript trivia cannot move protected comments');
    if(pair.list?.recordFields){
      const special=group.find(x=>specialModuleHeaderComment(text.slice(x.pos,x.end))||docAttachment(docs,x)||text.slice(x.pos,x.end).startsWith('/**'));
      if(special)refuse(special,'Strict record field trivia cannot yet prove documentation or special annotations');
    }
    if(pair.list?.returnedArrowBody){
      const special=group.find(x=>specialModuleHeaderComment(text.slice(x.pos,x.end)));
      if(special)refuse(special,'Strict returned-arrow trivia cannot yet prove a special annotation');
    }
    const moduleRoot=firstNamedModuleRoot(pair,file);
    if(moduleRoot&&moduleRoot.jsDoc?.length){
      // Do not admit ordinary bundler/directive comments alongside the new
      // documentation lane. Ordinary-only gaps keep their prior behavior.
      const special=group.find(x=>specialModuleHeaderComment(text.slice(x.pos,x.end)));
      if(special)refuse(special,'Strict TypeScript trivia cannot yet prove documentation attachment with a special annotation');
      const actual=group.map(x=>docAttachment(docs,x)).filter(d=>d?.node===moduleRoot);
      if(actual.length!==moduleRoot.jsDoc.length||!actual.every((d,i)=>d.ordinal===i&&firstNamedModuleDoc(d,pair,file)))refuse(c,'Strict TypeScript trivia cannot yet prove documentation attachment');
    }
    if(pair.list?.propertyMembers||pair.list?.functionTypeParams||pair.list?.constructorParams){
      const right=pair.right?.node,actual=group.map(x=>docAttachment(docs,x)).filter(d=>d?.node===right);
      const special=group.find(x=>specialModuleHeaderComment(text.slice(x.pos,x.end)));
      if(special)refuse(special,'Strict TypeScript trivia cannot yet prove documentation attachment with a special annotation');
      if(!right?.jsDoc?.length||actual.length!==right.jsDoc.length||!actual.every((d,i)=>d.ordinal===i&&gapDocOwner(d,pair,file)))refuse(c,pair.list.functionTypeParams||pair.list.constructorParams?'Strict TypeScript trivia cannot yet prove parameter documentation attachment':'Strict TypeScript trivia cannot yet prove property documentation attachment');
    }
    if(pair.list?.classMembers&&!group.some(x=>gapDocOwner(docAttachment(docs,x),pair,file)))refuse(c,'Strict TypeScript trivia cannot attach an ordinary-only class member comment');
    const i=table.gaps.length,parts=[],p='/module/tsTrivia/gaps/'+i;
    let at=r.start;
    function add(kind,start,end,form,attachment){if(start===end)return;const value=text.slice(start,end);if(kind==='ts.whitespace'&&!whitespace(value))refuse(c,'Strict TypeScript trivia gap contains nontrivia bytes');const k=parts.length;parts.push({kind,...(form?{form}:{}),text:value,...(attachment??{})});ranges[p+'/parts/'+k]={start,end};}
    for(const x of group){if(x.pos<at)refuse(x,'Overlapping compiler trivia ranges');add('ts.whitespace',at,x.pos);const d=docAttachment(docs,x),attachment=gapDocOwner(d,pair,file);if((d||text.slice(x.pos,x.end).startsWith('/**'))&&!attachment)refuse(x,'Strict TypeScript trivia cannot yet prove documentation attachment');add('ts.comment',x.pos,x.end,attachment?'doc':coverKind(x),attachment);at=x.end;}
    add('ts.whitespace',at,r.end);table.gaps.push({...(listOwner?{owner:listOwner}:{}),left,right,parts});ranges[p]=r;
  }
  validateSourceTrivia({...ir,module:{...ir.module,tsTrivia:table}});
  return {table,ranges};
}
function exactKeys(v,keys){return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>own(v,k));}
function validComment(p){
  if(p?.form==='doc')return exactKeys(p,['kind','form','text','owner','ordinal'])&&p.kind==='ts.comment'&&typeof p.text==='string'&&p.text.startsWith('/**')&&p.text.indexOf('*/',2)===p.text.length-2&&p.text.length>=5&&Number.isSafeInteger(p.ordinal)&&p.ordinal>=0;
  if(!exactKeys(p,['kind','form','text'])||p.kind!=='ts.comment'||typeof p.text!=='string')return false;
  if(p.form==='line')return p.text.startsWith('//')&&!/[\r\n\u2028\u2029]/.test(p.text);
  if(p.form==='block')return p.text.startsWith('/*')&&!p.text.startsWith('/**')&&p.text.indexOf('*/',2)===p.text.length-2&&p.text.length>=4;
  return false;
}
export function validateSourceTrivia(ir){
  const t=ir?.module?.tsTrivia;
  if(own(t,'topLevelBinaryInitializerSyntax')&&t.topLevelBinaryInitializerSyntax!==strictTopLevelBinaryInitializerProfile)throw Error('Invalid strict top-level binary initializer profile');
  if(own(t,'topLevelConditionalInitializerSyntax')&&t.topLevelConditionalInitializerSyntax!==strictTopLevelConditionalInitializerProfile)throw Error('Invalid strict top-level conditional initializer profile');
  if(own(t,'topLevelUnaryInitializerSyntax')&&t.topLevelUnaryInitializerSyntax!==strictTopLevelUnaryInitializerProfile)throw Error('Invalid strict top-level unary initializer profile');
  if(own(t,'rawTemplateSyntax')&&t.rawTemplateSyntax!==strictRawTemplateProfile||hasRawTemplateMetadata(ir)!==(t.rawTemplateSyntax===strictRawTemplateProfile))throw Error('Invalid strict raw template profile');
  if(own(t,'ordinaryExpressionArrowBodySyntax')&&t.ordinaryExpressionArrowBodySyntax!==strictOrdinaryExpressionArrowBodyProfile)throw Error('Invalid strict ordinary expression arrow binary body profile');
  if(own(t,'bareBitwiseSelfAssignmentSyntax')&&t.bareBitwiseSelfAssignmentSyntax!==strictBareBitwiseSelfAssignmentProfile||hasBareBitwiseSelfAssignmentRhsMetadata(ir)!==(t.bareBitwiseSelfAssignmentSyntax===strictBareBitwiseSelfAssignmentProfile))throw Error('Invalid strict bare bitwise self assignment profile');
  if(own(t,'bareBitwiseInitializerSyntax')&&(t.bareBitwiseInitializerSyntax!==strictBareBitwiseInitializerProfile||t.inclusiveWhileSyntax!==strictInclusiveWhileProfile)||hasBareBitwiseInitializerMetadata(ir)!==(t.bareBitwiseInitializerSyntax===strictBareBitwiseInitializerProfile))throw Error('Invalid strict bare bitwise initializer profile');
  if(own(t,'inclusiveWhileSyntax')&&t.inclusiveWhileSyntax!==strictInclusiveWhileProfile||hasWhileConditionMetadata(ir,true)!==(t.inclusiveWhileSyntax===strictInclusiveWhileProfile))throw Error('Invalid strict inclusive while profile');
  if(own(t,'cleanComparatorChainSyntax')&&(t.cleanComparatorChainSyntax!==strictCleanComparatorChainProfile||t.elseChildSyntax!==strictDirectElseChildProfile||t.elseChainSyntax!==strictDirectElseChainProfile||![strictExpressionProfile,strictDefaultExpressionProfile].includes(t.exprSyntax)))throw Error('Invalid clean comparator chain profile');
  if(own(t,'returnedListGroupingSyntax')&&t.returnedListGroupingSyntax!==strictReturnedListGroupingProfile)throw Error('Invalid returned list grouping profile');
  if(own(t,'arrayLengthElseSyntax')&&(t.arrayLengthElseSyntax!==strictArrayLengthElseProfile||t.elseChildSyntax!==strictDirectElseChildProfile||![strictExpressionProfile,strictDefaultExpressionProfile].includes(t.exprSyntax)))throw Error('Invalid strict array length else profile');
  if(own(t,'genericForOfComparatorSyntax')&&(t.genericForOfComparatorSyntax!==strictGenericForOfComparatorProfile||t.elseChildSyntax!==strictDirectElseChildProfile||![strictExpressionProfile,strictDefaultExpressionProfile].includes(t.exprSyntax)))throw Error('Invalid strict generic for-of comparator profile');
  if(own(t,'elseComparatorSyntax')&&(t.elseComparatorSyntax!==strictDirectElseComparatorProfile||t.elseChildSyntax!==strictDirectElseChildProfile||![strictExpressionProfile,strictDefaultExpressionProfile].includes(t.exprSyntax)))throw Error('Invalid strict direct else comparator profile');
  if(own(t,'lexicalBlockSyntax')&&t.lexicalBlockSyntax!==strictLexicalBlockProfile||hasLexicalBlockMetadata(ir)!==(t.lexicalBlockSyntax===strictLexicalBlockProfile))throw Error('Invalid strict lexical block profile');
  if(own(t,'ordinaryBlockArrowSyntax')&&t.ordinaryBlockArrowSyntax!==strictOrdinaryBlockArrowProfile||hasOrdinaryBlockArrowMetadata(ir)!==(t.ordinaryBlockArrowSyntax===strictOrdinaryBlockArrowProfile))throw Error('Invalid strict ordinary block arrow profile');
  if(!['script','module'].includes(ir?.module?.sourceKind)||!Array.isArray(ir?.body)||!(exactKeys(t,['kind','gaps','covered',...(own(t,'typeSyntax')?['typeSyntax']:[]),...(own(t,'constructorBinderSyntax')?['constructorBinderSyntax']:[]),...(own(t,'nestedCallbackBinderSyntax')?['nestedCallbackBinderSyntax']:[]),...(own(t,'exprSyntax')?['exprSyntax']:[]),...(own(t,'topLevelBinaryInitializerSyntax')?['topLevelBinaryInitializerSyntax']:[]),...(own(t,'topLevelConditionalInitializerSyntax')?['topLevelConditionalInitializerSyntax']:[]),...(own(t,'topLevelUnaryInitializerSyntax')?['topLevelUnaryInitializerSyntax']:[]),...(own(t,'rawTemplateSyntax')?['rawTemplateSyntax']:[]),...(own(t,'returnArrowSyntax')?['returnArrowSyntax']:[]),...(own(t,'returnedArrowConditionalSyntax')?['returnedArrowConditionalSyntax']:[]),...(own(t,'ifBodySyntax')?['ifBodySyntax']:[]),...(own(t,'overloadConditionSyntax')?['overloadConditionSyntax']:[]),...(own(t,'overloadReturnSyntax')?['overloadReturnSyntax']:[]),...(own(t,'overloadAssignmentSyntax')?['overloadAssignmentSyntax']:[]),...(own(t,'overloadArrowArgumentSyntax')?['overloadArrowArgumentSyntax']:[]),...(own(t,'overloadConditionSuffixSyntax')?['overloadConditionSuffixSyntax']:[]),...(own(t,'conditionSuffixes')?['conditionSuffixes']:[]),...(own(t,'overloadBareCallSyntax')?['overloadBareCallSyntax']:[]),...(own(t,'overloadBareCallHeadSyntax')?['overloadBareCallHeadSyntax']:[]),...(own(t,'bareCallHeads')?['bareCallHeads']:[]),...(own(t,'elseIfSyntax')?['elseIfSyntax']:[]),...(own(t,'directElseIfArmsSyntax')?['directElseIfArmsSyntax']:[]),...(own(t,'predicateInstanceofSyntax')?['predicateInstanceofSyntax']:[]),...(own(t,'overloadGuardSyntax')?['overloadGuardSyntax']:[]),...(own(t,'eachArrowSyntax')?['eachArrowSyntax']:[]),...(own(t,'booleanGuardSyntax')?['booleanGuardSyntax']:[]),...(own(t,'compoundBooleanReturnSyntax')?['compoundBooleanReturnSyntax']:[]),...(own(t,'whileConditionSyntax')?['whileConditionSyntax']:[]),...(own(t,'inclusiveWhileSyntax')?['inclusiveWhileSyntax']:[]),...(own(t,'bareBitwiseInitializerSyntax')?['bareBitwiseInitializerSyntax']:[]),...(own(t,'bareBitwiseSelfAssignmentSyntax')?['bareBitwiseSelfAssignmentSyntax']:[]),...(own(t,'comparatorArrowSyntax')?['comparatorArrowSyntax']:[]),...(own(t,'objectPredicateArrowSyntax')?['objectPredicateArrowSyntax']:[]),...(own(t,'objectRecordArrowSyntax')?['objectRecordArrowSyntax']:[]),...(own(t,'genericConditionalReturnSyntax')?['genericConditionalReturnSyntax']:[]),...(own(t,'restValidatorArrowSyntax')?['restValidatorArrowSyntax']:[]),...(own(t,'typedDefaultBlockArrowSyntax')?['typedDefaultBlockArrowSyntax']:[]),...(own(t,'constructorAssertionArgumentSyntax')?['constructorAssertionArgumentSyntax']:[]),...(own(t,'blockInstanceofInitializerSyntax')?['blockInstanceofInitializerSyntax']:[]),...(own(t,'blockCompoundConditionSyntax')?['blockCompoundConditionSyntax']:[]),...(own(t,'genericRestBlockArrowSyntax')?['genericRestBlockArrowSyntax']:[]),...(own(t,'genericRestBlockUnaryOperandSyntax')?['genericRestBlockUnaryOperandSyntax']:[]),...(own(t,'genericRestBlockCompoundConditionSyntax')?['genericRestBlockCompoundConditionSyntax']:[]),...(own(t,'elseChildSyntax')?['elseChildSyntax']:[]),...(own(t,'elseChainSyntax')?['elseChainSyntax']:[]),...(own(t,'elseComparatorSyntax')?['elseComparatorSyntax']:[]),...(own(t,'genericForOfComparatorSyntax')?['genericForOfComparatorSyntax']:[]),...(own(t,'cleanComparatorChainSyntax')?['cleanComparatorChainSyntax']:[]),...(own(t,'returnedListGroupingSyntax')?['returnedListGroupingSyntax']:[]),...(own(t,'arrayLengthElseSyntax')?['arrayLengthElseSyntax']:[]),...(own(t,'ordinaryExpressionArrowSyntax')?['ordinaryExpressionArrowSyntax']:[]),...(own(t,'lexicalBlockSyntax')?['lexicalBlockSyntax']:[]),...(own(t,'ordinaryBlockArrowSyntax')?['ordinaryBlockArrowSyntax']:[]),...(own(t,'ordinaryExpressionArrowBodySyntax')?['ordinaryExpressionArrowBodySyntax']:[])])&&(!own(t,'typeSyntax')||t.typeSyntax===strictBinderProfile)&&(!own(t,'exprSyntax')||[strictExpressionProfile,strictDefaultExpressionProfile].includes(t.exprSyntax)))||own(t,'constructorBinderSyntax')&&t.constructorBinderSyntax!==strictConstructorBinderProfile||own(t,'nestedCallbackBinderSyntax')&&t.nestedCallbackBinderSyntax!==strictNestedCallbackBinderProfile||own(t,'returnArrowSyntax')&&t.returnArrowSyntax!==strictBareReturnedArrowProfile||own(t,'returnedArrowConditionalSyntax')&&(t.returnedArrowConditionalSyntax!==strictReturnedArrowConditionalProfile||t.returnArrowSyntax!==strictBareReturnedArrowProfile)||own(t,'ifBodySyntax')&&t.ifBodySyntax!==strictUnbracedThenProfile||own(t,'overloadConditionSyntax')&&t.overloadConditionSyntax!==strictOverloadConditionProfile||own(t,'overloadReturnSyntax')&&(t.overloadReturnSyntax!==strictOverloadReturnProfile||t.overloadConditionSyntax!==strictOverloadConditionProfile||t.ifBodySyntax!==strictUnbracedThenProfile)||own(t,'overloadAssignmentSyntax')&&(t.overloadAssignmentSyntax!==strictOverloadAssignmentProfile||t.overloadConditionSyntax!==strictOverloadConditionProfile)||own(t,'overloadArrowArgumentSyntax')&&(t.overloadArrowArgumentSyntax!==strictOverloadArrowArgumentProfile||t.overloadConditionSyntax!==strictOverloadConditionProfile)||own(t,'overloadBareCallSyntax')&&(t.overloadBareCallSyntax!==strictOverloadBareCallProfile||t.overloadConditionSyntax!==strictOverloadConditionProfile||t.overloadArrowArgumentSyntax!==strictOverloadArrowArgumentProfile||t.ifBodySyntax!==strictUnbracedThenProfile)||own(t,'elseIfSyntax')&&t.elseIfSyntax!==strictDirectElseIfProfile||hasDirectElseIfMetadata(ir)!==(t.elseIfSyntax===strictDirectElseIfProfile)||own(t,'directElseIfArmsSyntax')&&(t.directElseIfArmsSyntax!==strictDirectElseIfArmsProfile||t.elseIfSyntax!==strictDirectElseIfProfile)||hasDirectElseIfArmsMetadata(ir)!==(t.directElseIfArmsSyntax===strictDirectElseIfArmsProfile)||own(t,'predicateInstanceofSyntax')&&t.predicateInstanceofSyntax!==strictPredicateInstanceofProfile||own(t,'overloadGuardSyntax')&&t.overloadGuardSyntax!==strictOverloadGuardProfile||own(t,'eachArrowSyntax')&&(t.eachArrowSyntax!==strictEachArrowProfile||t.overloadConditionSyntax!==strictOverloadConditionProfile)||own(t,'booleanGuardSyntax')&&t.booleanGuardSyntax!==strictBooleanGuardProfile||own(t,'compoundBooleanReturnSyntax')&&t.compoundBooleanReturnSyntax!==strictCompoundBooleanReturnProfile||own(t,'whileConditionSyntax')&&t.whileConditionSyntax!==strictWhileConditionProfile||own(t,'comparatorArrowSyntax')&&t.comparatorArrowSyntax!==strictComparatorArrowProfile||own(t,'objectPredicateArrowSyntax')&&t.objectPredicateArrowSyntax!==strictObjectPredicateArrowProfile||own(t,'objectRecordArrowSyntax')&&t.objectRecordArrowSyntax!==strictObjectRecordArrowProfile||own(t,'genericConditionalReturnSyntax')&&t.genericConditionalReturnSyntax!==strictGenericConditionalReturnProfile||own(t,'restValidatorArrowSyntax')&&t.restValidatorArrowSyntax!==strictRestValidatorArrowProfile||own(t,'typedDefaultBlockArrowSyntax')&&t.typedDefaultBlockArrowSyntax!==strictTypedDefaultBlockArrowProfile||own(t,'constructorAssertionArgumentSyntax')&&(t.constructorAssertionArgumentSyntax!==strictConstructorAssertionArgumentProfile||t.typedDefaultBlockArrowSyntax!==strictTypedDefaultBlockArrowProfile)||own(t,'blockInstanceofInitializerSyntax')&&(t.blockInstanceofInitializerSyntax!==strictBlockInstanceofInitializerProfile||t.typedDefaultBlockArrowSyntax!==strictTypedDefaultBlockArrowProfile)||own(t,'blockCompoundConditionSyntax')&&(t.blockCompoundConditionSyntax!==strictBlockCompoundConditionProfile||t.typedDefaultBlockArrowSyntax!==strictTypedDefaultBlockArrowProfile)||own(t,'genericRestBlockArrowSyntax')&&t.genericRestBlockArrowSyntax!==strictGenericRestBlockArrowProfile||own(t,'genericRestBlockUnaryOperandSyntax')&&(t.genericRestBlockUnaryOperandSyntax!==strictGenericRestBlockUnaryOperandProfile||t.genericRestBlockArrowSyntax!==strictGenericRestBlockArrowProfile)||own(t,'elseChildSyntax')&&t.elseChildSyntax!==strictDirectElseChildProfile||hasDirectElseChildMetadata(ir)!==(t.elseChildSyntax===strictDirectElseChildProfile)||own(t,'elseChainSyntax')&&(t.elseChainSyntax!==strictDirectElseChainProfile||t.elseChildSyntax!==strictDirectElseChildProfile)||hasDirectElseChainMetadata(ir)!==(t.elseChainSyntax===strictDirectElseChainProfile)||own(t,'ordinaryExpressionArrowSyntax')&&t.ordinaryExpressionArrowSyntax!==strictOrdinaryExpressionArrowProfile||hasOrdinaryExpressionArrowMetadata(ir)!==(t.ordinaryExpressionArrowSyntax===strictOrdinaryExpressionArrowProfile)||own(t,'genericRestBlockCompoundConditionSyntax')&&(t.genericRestBlockCompoundConditionSyntax!==strictGenericRestBlockCompoundConditionProfile||t.genericRestBlockArrowSyntax!==strictGenericRestBlockArrowProfile)||hasGenericRestBlockCompoundConditionMetadata(ir)!==(t.genericRestBlockCompoundConditionSyntax===strictGenericRestBlockCompoundConditionProfile)||hasGenericRestBlockUnaryOperandMetadata(ir)!==(t.genericRestBlockUnaryOperandSyntax===strictGenericRestBlockUnaryOperandProfile)||hasGenericRestBlockArrowMetadata(ir)!==(t.genericRestBlockArrowSyntax===strictGenericRestBlockArrowProfile)||hasBlockCompoundConditionMetadata(ir)!==(t.blockCompoundConditionSyntax===strictBlockCompoundConditionProfile)||hasBlockInstanceofInitializerMetadata(ir)!==(t.blockInstanceofInitializerSyntax===strictBlockInstanceofInitializerProfile)||hasConstructorAssertionArgumentMetadata(ir)!==(t.constructorAssertionArgumentSyntax===strictConstructorAssertionArgumentProfile)||hasTypedDefaultBlockArrowMetadata(ir)!==(t.typedDefaultBlockArrowSyntax===strictTypedDefaultBlockArrowProfile)||hasRestValidatorArrowMetadata(ir)!==(t.restValidatorArrowSyntax===strictRestValidatorArrowProfile)||hasGenericConditionalReturnMetadata(ir)!==(t.genericConditionalReturnSyntax===strictGenericConditionalReturnProfile)||hasObjectRecordArrowMetadata(ir)!==(t.objectRecordArrowSyntax===strictObjectRecordArrowProfile)||hasObjectPredicateArrowMetadata(ir)!==(t.objectPredicateArrowSyntax===strictObjectPredicateArrowProfile)||hasComparatorArrowMetadata(ir)!==(t.comparatorArrowSyntax===strictComparatorArrowProfile)||hasWhileConditionMetadata(ir)!==(t.whileConditionSyntax===strictWhileConditionProfile)||hasCompoundBooleanReturnMetadata(ir)!==(t.compoundBooleanReturnSyntax===strictCompoundBooleanReturnProfile)||hasBooleanGuardMetadata(ir)!==(t.booleanGuardSyntax===strictBooleanGuardProfile)||hasEachArrowMetadata(ir)!==(t.eachArrowSyntax===strictEachArrowProfile)||hasOverloadGuardMetadata(ir)!==(t.overloadGuardSyntax===strictOverloadGuardProfile)||hasBarePredicateInstanceofMetadata(ir)!==(t.predicateInstanceofSyntax===strictPredicateInstanceofProfile)||hasBareOverloadCallMetadata(ir)!==(t.overloadBareCallSyntax===strictOverloadBareCallProfile)||hasBareArrowArgumentMetadata(ir)!==(t.overloadArrowArgumentSyntax===strictOverloadArrowArgumentProfile)||hasBareAssignmentRhsMetadata(ir)!==(t.overloadAssignmentSyntax===strictOverloadAssignmentProfile)||hasUnbracedThenMetadata(ir)!==(t.ifBodySyntax===strictUnbracedThenProfile)||hasBareReturnedArrowMetadata(ir)!==(t.returnArrowSyntax===strictBareReturnedArrowProfile)||t.kind!=='ts.trivia'||!Array.isArray(t.gaps)||!Array.isArray(t.covered))throw Error('Invalid strict TypeScript trivia profile');
  if(own(t,'overloadBareCallHeadSyntax')||own(t,'bareCallHeads')){
    if(t.overloadBareCallHeadSyntax!==strictOverloadBareCallHeadProfile||t.overloadBareCallSyntax!==strictOverloadBareCallProfile||t.overloadConditionSyntax!==strictOverloadConditionProfile||t.overloadArrowArgumentSyntax!==strictOverloadArrowArgumentProfile||t.ifBodySyntax!==strictUnbracedThenProfile||!Array.isArray(t.bareCallHeads)||!t.bareCallHeads.length)throw Error('Invalid strict bare callback head profile');
    let prior;
    for(const head of t.bareCallHeads){
      const site=bareCallHeadModel(ir,head?.owner);
      if(!site||!exactKeys(head,['owner','statement','parts'])||head.statement!==head.owner+'/then/0'||!Array.isArray(head.parts)||![3,5].includes(head.parts.length)||prior&&compareOrder([site.i,site.j],prior)<=0)throw Error('Invalid strict bare callback head owner');
      prior=[site.i,site.j];
      for(const [i,p]of head.parts.entries()){
        if(i%2){if(!validComment(p)||p.form!=='line'||!ordinaryBareHeadLine(p.text))throw Error('Invalid ordinary bare callback head line token');}
        else if(!exactKeys(p,['kind','text'])||p.kind!=='ts.whitespace'||!bareHeadWhitespace(p.text))throw Error('Bare callback head requires standalone linebreak and indentation');
      }
    }
  }
  if(own(t,'overloadConditionSuffixSyntax')||own(t,'conditionSuffixes')){
    if(t.overloadConditionSuffixSyntax!==strictOverloadConditionSuffixProfile||t.overloadConditionSyntax!==strictOverloadConditionProfile||t.overloadAssignmentSyntax!==strictOverloadAssignmentProfile||!Array.isArray(t.conditionSuffixes)||!t.conditionSuffixes.length)throw Error('Invalid strict overload condition suffix profile');
    let prior;
    for(const suffix of t.conditionSuffixes){
      const site=conditionSuffixModel(ir,suffix?.owner);
      if(!site||!exactKeys(suffix,['owner','condition','parts'])||suffix.condition!==suffix.owner+'/condition'||!Array.isArray(suffix.parts)||!suffix.parts.length||suffix.parts.length>3||prior&&compareOrder([site.i,site.j],prior)<=0)throw Error('Invalid strict overload condition suffix owner');
      prior=[site.i,site.j];let count=0;
      for(const [i,p]of suffix.parts.entries()){
        if(exactKeys(p,['kind','text'])&&p.kind==='ts.whitespace'&&p.text&&suffixWhitespace(p.text)){if(suffix.parts[i-1]?.kind==='ts.whitespace')throw Error('Adjacent suffix whitespace pieces are noncanonical');continue;}
        if(!validComment(p)||p.form!=='block'||!ordinarySuffixBlock(p.text)||++count!==1)throw Error('Invalid ordinary condition suffix token');
      }
      if(count!==1)throw Error('Condition suffix requires one ordinary block comment');
    }
  }
  let last;
  for(const g of t.gaps){
    const nested=own(g,'owner'),list=nested?ownerList(ir,g.owner):{items:ir.body,order:[]};
    if(!list||!exactKeys(g,nested?['owner','left','right','parts']:['left','right','parts'])||!consecutive(g.left,g.right,list.items.length,g.owner)||!Array.isArray(g.parts)||!g.parts.length)throw Error('Invalid native trivia gap anchors');
    const order=[...list.order,2*(g.right===null?list.items.length:gapAnchorIndex(g.right,g.owner))];if(last&&compareOrder(order,last)<=0)throw Error('Native trivia gaps must be unique and ordered');last=order;
    let comment=false,docOrdinal=0;
    for(const [i,p]of g.parts.entries()){
      if(exactKeys(p,['kind','text'])&&p.kind==='ts.whitespace'&&p.text&&whitespace(p.text)){if(g.parts[i-1]?.kind==='ts.whitespace')throw Error('Adjacent whitespace pieces are noncanonical');continue;}
      if(!validComment(p))throw Error('Invalid native trivia token');comment=true;
      if(p.form==='doc'&&(g.right===null||p.owner!==g.right||p.ordinal!==docOrdinal++))throw Error('Invalid native documentation owner or ordinal');
      if(p.form==='line'&&(nested||g.right!==null||i+1<g.parts.length)&&!(g.parts[i+1]?.kind==='ts.whitespace'&&/[\r\n\u2028\u2029]/.test(g.parts[i+1].text)))throw Error('Native line comment requires its terminating line break');
    }
    if(!comment)throw Error('Only comment-bearing native trivia gaps are represented');
    if(list.recordFields&&(docOrdinal||g.left===null||g.right===null||g.parts.some(p=>p.kind==='ts.comment'&&specialModuleHeaderComment(p.text))))throw Error('Record field trivia requires internal ordinary post-comma gaps');
    if(list.methodBody&&docOrdinal)throw Error('Method body trivia admits ordinary comments only');
    if(list.returnedArrowBody&&(docOrdinal||g.left===null||g.right===null||g.parts.some(p=>p.kind==='ts.comment'&&specialModuleHeaderComment(p.text))))throw Error('Returned-arrow body trivia requires internal ordinary statement gaps');
    if(list.constructorParams&&(!docOrdinal||g.right===null||list.items[gapAnchorIndex(g.right,g.owner)]?.kind!=='ts.parameter_property'||g.parts.some(p=>p.kind==='ts.comment'&&specialModuleHeaderComment(p.text))))throw Error('Constructor parameter trivia requires proven documentation on a supported parameter property');
    if(list.functionTypeParams&&(!docOrdinal||g.right===null||!parameterDocModel(list.items[gapAnchorIndex(g.right,g.owner)])||g.parts.some(p=>p.kind==='ts.comment'&&specialModuleHeaderComment(p.text))))throw Error('FunctionType parameter trivia requires proven documentation on a supported right parameter');
    if(list.propertyMembers&&(!docOrdinal||g.right===null||!(propertyDocModel(list.items[gapAnchorIndex(g.right,g.owner)])||list.signatureMembers&&signatureDocModel(list.items[gapAnchorIndex(g.right,g.owner)]))||g.parts.some(p=>p.kind==='ts.comment'&&specialModuleHeaderComment(p.text))))throw Error('Property member trivia requires proven documentation on a supported right property');
    if(list.classMembers&&(!docOrdinal||g.right===null||!docMemberModel(list.items[gapAnchorIndex(g.right,g.owner)])))throw Error('Class member trivia requires documentation on a supported right member');
  }
  const ends=new Map();
  for(const c of t.covered){
    if(!exactKeys(c,['owner','offset','length','form'])||!['line','block','doc'].includes(c.form)||!Number.isSafeInteger(c.offset)||c.offset<0||!Number.isSafeInteger(c.length)||c.length<2)throw Error('Invalid covered native trivia');
    const text=retainedNativeText(pathNode(ir,c.owner));if(typeof text!=='string'||c.offset+c.length>text.length||c.offset<(ends.get(c.owner)??0))throw Error('Covered trivia must reference exact retained text without overlap');
    const part=text.slice(c.offset,c.offset+c.length);
    if(c.form==='doc'?!(part.startsWith('/**')&&part.indexOf('*/',2)===part.length-2):!(c.form==='block'&&part.startsWith('/**')?part.indexOf('*/',2)===part.length-2:validComment({kind:'ts.comment',form:c.form,text:part})))throw Error('Covered trivia must name a real comment delimiter');
    ends.set(c.owner,c.offset+c.length);
  }
  return t;
}
// The candidate is the fixed compiler's unmarked, checked structural output.
// Replace only whitespace gaps between its actual consecutive statement roots.
export function insertSourceTrivia(file,baseIR,spans,table){
  const text=file.text,top=roots(file,baseIR,spans),replacements=[];let nested;
  for(const g of table.gaps){
    const list=own(g,'owner')?(nested??=nestedLists(file,baseIR,spans,top)).find(x=>x.owner===g.owner):undefined;
    if(own(g,'owner')&&!list)throw Error('Native trivia owner is not a proven generated compiler list');
    const anchors=list?.anchors??top;
    const l=g.left===null?null:anchors.find(a=>a.path===g.left),r=g.right===null?null:anchors.find(a=>a.path===g.right);
    if((g.left!==null&&!l)||(g.right!==null&&!r)||(r?anchors.indexOf(r):anchors.length)!==(l?anchors.indexOf(l)+1:0))throw Error('Native trivia anchors are not adjacent in generated compiler statements');
    const pair={left:l,right:r,list};if(list&&unsafeNestedASI(pair,file))throw Error('Unsafe generated native trivia statement gap');
    const range=list?.recordFields?recordFieldGap(pair):list?.functionTypeParams||list?.constructorParams?functionTypeParamGap(pair):gapRange(text,pair);if(!range)throw Error('Native trivia requires a proven generated post-separator parameter gap');if(!whitespace(text.slice(range.start,range.end)))throw Error('Native trivia insertion gap is not empty compiler whitespace');
    let value=g.parts.map(p=>p.text).join('');
    // The existing empty-module writer omits a final newline after the marker.
    if(!list&&g.left===null&&g.right===null&&moduleMarker(text)&&!/[\r\n]$/.test(text))value='\n'+value;
    replacements.push({...range,value});
  }
  if(table.conditionSuffixes){
    const suffixes=conditionSuffixOwners(file,baseIR,spans,top,compilerComments(file));
    for(const suffix of table.conditionSuffixes){
      const r=suffixes.find(x=>x.owner===suffix.owner&&x.condition===suffix.condition);
      if(!r||r.comment||!suffixWhitespace(text.slice(r.start,r.end)))throw Error('Native condition suffix is not a proven empty compiler delimiter gap');
      replacements.push({start:r.start,end:r.end,value:suffix.parts.map(p=>p.text).join('')});
    }
  }
  if(table.bareCallHeads){
    const heads=bareCallHeadOwners(file,baseIR,spans,top,compilerComments(file));
    for(const head of table.bareCallHeads){
      const r=heads.find(x=>x.owner===head.owner&&x.statement===head.statement);
      if(!r||r.comments.length||!bareHeadWhitespace(text.slice(r.start,r.end)))throw Error('Native bare callback head is not a proven empty compiler delimiter gap');
      replacements.push({start:r.start,end:r.end,value:head.parts.map(p=>p.text).join('')});
    }
  }
  replacements.sort((a,b)=>a.start-b.start||a.end-b.end);
  if(replacements.some((r,i)=>i&&(replacements[i-1].end>r.start||replacements[i-1].start===r.start)))throw Error('Overlapping native trivia insertion ranges');
  let code=text;
  for(const r of replacements.reverse())code=code.slice(0,r.start)+r.value+code.slice(r.end);
  return code;
}
// Same raw AST shape policy as the existing independent directive gate,
// additionally retaining attached JSDoc text at its actual compiler owner.
// Ordinary trivia and coordinates are checked separately in the strict table.
export function triviaAstShape(file,omit=new Map()){
  function shape(n){const a=[n.kind];if(typeof n.text==='string'&&!ts.isSourceFile(n))a.push(n.text);if(ts.isTemplateLiteralToken(n))a.push(n.rawText);if(ts.isVariableDeclarationList(n))a.push(n.flags&ts.NodeFlags.BlockScoped);const docs=n.jsDoc?.filter((d,i)=>!omit.get(n)?.has(i));if(docs?.length)a.push(['jsdoc',...docs.map(d=>d.getText(file))]);ts.forEachChild(n,c=>{a.push(shape(c));});return a;}
  return shape(file);
}
// Compare the pre-insertion candidate against the generated AST with only the
// proven inserted docs omitted (not all docs or all parentheses globally).
// The complete original/generated AST comparison still includes every doc.
export function triviaAstWithoutInsertedDocs(file,ir,spans,table){
  const anchors=roots(file,ir,spans),omit=new Map();let nested;
  for(const g of table.gaps)for(const p of g.parts)if(p.form==='doc'){
    const list=own(g,'owner')?(nested??=nestedLists(file,ir,spans,anchors)).find(x=>x.owner===g.owner):undefined;
    if(own(g,'owner')&&!list)throw Error('Native documentation owner is not a proven generated compiler list');
    const n=(list?.anchors??anchors).find(a=>a.path===p.owner)?.node,d=n?.jsDoc?.[p.ordinal];
    if(!d||d.getText(file)!==p.text)throw Error('Native documentation attachment was not reproduced');
    if(!omit.has(n))omit.set(n,new Set());omit.get(n).add(p.ordinal);
  }
  return triviaAstShape(file,omit);
}
