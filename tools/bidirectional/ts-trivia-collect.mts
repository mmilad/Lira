// Source trivia collection and refusal.
import { ts } from "./platform.mts";
import { compilerComments, compilerDocAttachments, moduleMarker, sourceDirectives } from "./ts-source-trivia.mts";
import { strictLexicalBlockProfile, hasLexicalBlockMetadata, strictOverloadConditionProfile, strictOverloadConditionSuffixProfile, strictOverloadBareCallHeadProfile } from "./native-projections.mts";
import { whitespace, span, contains, coverKind, exactOwners, roots, conditionSuffixOwners, bareCallHeadOwners } from "./ts-trivia-owners.mts";
import { nestedLists, nestedPair, unsafeNestedASI, gapAnchorIndex, docAttachment, firstNamedModuleRoot, specialModuleHeaderComment, firstNamedModuleDoc, gapDocOwner, neighbors, gapRange, functionTypeParamGap, recordFieldGap, consecutive, firstBoundary } from "./ts-trivia-gaps.mts";
import { validateSourceTrivia } from "./ts-trivia-validate.mts";



export class TriviaRefusal extends Error {
  diagnostic: any;
  constructor(comment?: any,message?: any){super(message);this.diagnostic={code:'unsupported',kind:comment.kind===ts.SyntaxKind.SingleLineCommentTrivia?'SingleLineCommentTrivia':comment.kind===ts.SyntaxKind.MultiLineCommentTrivia?'MultiLineCommentTrivia':'SourceTrivia',message,start:comment.pos,end:comment.end};}
}
const refuse=(c?: any,message?: any)=>{throw new TriviaRefusal(c,message);};
// Verify the compiler's contextual token tree accounts for every non-whitespace
// byte. Unlike an independent raw scanner this cannot confuse regex/template
// content for comments. If the compiler ranges do not prove full coverage,
// strict mode refuses the actual unclassified interval instead of dropping it.
function verifyTokenCoverage(file?: any,comments?: any){
  const K=ts.SyntaxKind,tokens: any[]=[];
  function walk(n?: any){if(n.kind>=K.FirstJSDocNode&&n.kind<=K.LastJSDocNode)return;if(n.kind<=K.LastToken){const r=span(n);if(r.end>r.start)tokens.push({pos:r.start,end:r.end});return;}for(const c of n.getChildren(file))walk(c);}
  walk(file);
  const ranges=[...tokens,...comments].sort((a?: any, b?: any) =>a.pos-b.pos||a.end-b.end);let at=0;
  for(const r of ranges){if(r.pos<at)refuse(r,"Overlapping compiler token or trivia ranges in strict profile");if(!whitespace(file.text.slice(at,r.pos)))refuse({pos:at,end:r.pos},"Unclassified source trivia bytes in strict profile");at=r.end;}
  if(!whitespace(file.text.slice(at)))refuse({pos:at,end:file.text.length},"Unclassified source trivia bytes in strict profile");
}
// Analyze original or checked generated source using the same actual compiler
// comment ranges. No source reconstruction and no nearest-ancestor guesses.
export function collectSourceTrivia(file?: any,ir?: any,spans?: any,returnArrowSyntax?: any,returnedArrowConditionalSyntax?: any,ifBodySyntax?: any,overloadAssignmentSyntax?: any,overloadArrowArgumentSyntax?: any,overloadConditionSuffixMode?: any,overloadBareCallSyntax?: any,overloadBareCallHeadMode?: any,elseIfSyntax?: any,directElseIfArmsSyntax?: any,predicateInstanceofSyntax?: any,overloadGuardSyntax?: any,eachArrowSyntax?: any,booleanGuardSyntax?: any,compoundBooleanReturnSyntax?: any,whileConditionSyntax?: any,comparatorArrowSyntax?: any,objectPredicateArrowSyntax?: any,objectRecordArrowSyntax?: any,genericConditionalReturnSyntax?: any,restValidatorArrowSyntax?: any,typedDefaultBlockArrowSyntax?: any,constructorAssertionArgumentSyntax?: any,blockInstanceofInitializerSyntax?: any,blockCompoundConditionSyntax?: any,genericRestBlockArrowSyntax?: any,genericRestBlockUnaryOperandSyntax?: any,genericRestBlockCompoundConditionSyntax?: any,elseChildSyntax?: any,elseChainSyntax?: any,ordinaryExpressionArrowSyntax?: any,rawTemplateSyntax?: any,ordinaryBlockArrowSyntax?: any,inclusiveWhileSyntax?: any,bareBitwiseInitializerSyntax?: any,bareBitwiseSelfAssignmentSyntax?: any){
  const text=file.text,comments=compilerComments(file),directives=sourceDirectives(file),docs=compilerDocAttachments(file),anchors=roots(file,ir,spans),owners=exactOwners(ir,spans,text);
  verifyTokenCoverage(file,comments);
  const table: any={kind:'ts.trivia',gaps:[],covered:[],...(returnArrowSyntax?{returnArrowSyntax}:{}),...(returnedArrowConditionalSyntax?{returnedArrowConditionalSyntax}:{}),...(ifBodySyntax?{ifBodySyntax}:{}),...(overloadAssignmentSyntax?{overloadConditionSyntax:strictOverloadConditionProfile,overloadAssignmentSyntax}:{}),...(overloadArrowArgumentSyntax?{overloadConditionSyntax:strictOverloadConditionProfile,overloadArrowArgumentSyntax}:{}),...(overloadBareCallSyntax?{overloadBareCallSyntax}:{}),...(elseIfSyntax?{elseIfSyntax}:{}),...(directElseIfArmsSyntax?{directElseIfArmsSyntax}:{}),...(predicateInstanceofSyntax?{predicateInstanceofSyntax}:{}),...(overloadGuardSyntax?{overloadGuardSyntax}:{}),...(eachArrowSyntax?{overloadConditionSyntax:strictOverloadConditionProfile,eachArrowSyntax}:{}),...(booleanGuardSyntax?{booleanGuardSyntax}:{}),...(compoundBooleanReturnSyntax?{compoundBooleanReturnSyntax}:{}),...(whileConditionSyntax?{whileConditionSyntax}:{}),...(comparatorArrowSyntax?{comparatorArrowSyntax}:{}),...(objectPredicateArrowSyntax?{objectPredicateArrowSyntax}:{}),...(objectRecordArrowSyntax?{objectRecordArrowSyntax}:{}),...(genericConditionalReturnSyntax?{genericConditionalReturnSyntax}:{}),...(restValidatorArrowSyntax?{restValidatorArrowSyntax}:{}),...(typedDefaultBlockArrowSyntax?{typedDefaultBlockArrowSyntax}:{}),...(constructorAssertionArgumentSyntax?{constructorAssertionArgumentSyntax}:{}),...(blockInstanceofInitializerSyntax?{blockInstanceofInitializerSyntax}:{}),...(blockCompoundConditionSyntax?{blockCompoundConditionSyntax}:{}),...(genericRestBlockArrowSyntax?{genericRestBlockArrowSyntax}:{}),...(genericRestBlockUnaryOperandSyntax?{genericRestBlockUnaryOperandSyntax}:{}),...(genericRestBlockCompoundConditionSyntax?{genericRestBlockCompoundConditionSyntax}:{}),...(elseChildSyntax?{elseChildSyntax}:{}),...(elseChainSyntax?{elseChainSyntax}:{}),...(ordinaryExpressionArrowSyntax?{ordinaryExpressionArrowSyntax}:{}),...(rawTemplateSyntax?{rawTemplateSyntax}:{}),...(ordinaryBlockArrowSyntax?{ordinaryBlockArrowSyntax}:{}),...(inclusiveWhileSyntax?{inclusiveWhileSyntax}:{}),...(bareBitwiseInitializerSyntax?{bareBitwiseInitializerSyntax}:{}),...(bareBitwiseSelfAssignmentSyntax?{bareBitwiseSelfAssignmentSyntax}:{})},ranges: any={},seen=new Set();
  if(hasLexicalBlockMetadata(ir.body))table.lexicalBlockSyntax=strictLexicalBlockProfile;
  let nested;
  const suffixes=overloadConditionSuffixMode&&overloadAssignmentSyntax?conditionSuffixOwners(file,ir,spans,anchors,comments):[];
  const heads=overloadBareCallHeadMode&&overloadBareCallSyntax?bareCallHeadOwners(file,ir,spans,anchors,comments):[],headSeen=new Set();
  const protectedComment=(c?: any) =>directives.some((d?: any) =>d.start<c.end&&c.pos<d.end);
  const marker=(c?: any) =>c.pos===0&&firstBoundary(text)>0&&c.end<=firstBoundary(text);
  for(const c of comments){
    if(protectedComment(c)||marker(c))continue;
    const head=heads.find((x?: any) =>x.comments.includes(c));
    if(head){
      if(headSeen.has(head.owner))continue;headSeen.add(head.owner);
      if(!table.bareCallHeads){table.overloadBareCallHeadSyntax=strictOverloadBareCallHeadProfile;table.bareCallHeads=[];}
      const parts: any[]=[],p='/module/tsTrivia/bareCallHeads/'+table.bareCallHeads.length;
      const add=(start?: any,end?: any,form?: any)=>{const k=parts.length;parts.push({kind:form?'ts.comment':'ts.whitespace',...(form?{form}:{}),text:text.slice(start,end)});ranges[p+'/parts/'+k]={start,end};};
      let at=head.start;
      for(const comment of head.comments){add(at,comment.pos);add(comment.pos,comment.end,'line');at=comment.end;}
      add(at,head.end);
      table.bareCallHeads.push({owner:head.owner,statement:head.statement,parts});ranges[p]={start:head.start,end:head.end};continue;
    }
    const suffix=suffixes.find((x?: any) =>x.comment===c);
    if(suffix){
      if(!table.conditionSuffixes){table.overloadConditionSuffixSyntax=strictOverloadConditionSuffixProfile;table.conditionSuffixes=[];}
      const parts: any[]=[],p='/module/tsTrivia/conditionSuffixes/'+table.conditionSuffixes.length;
      const add=(start?: any,end?: any,form?: any)=>{if(start===end)return;const k=parts.length;parts.push({kind:form?'ts.comment':'ts.whitespace',...(form?{form}:{}),text:text.slice(start,end)});ranges[p+'/parts/'+k]={start,end};};
      add(suffix.start,c.pos);add(c.pos,c.end,'block');add(c.end,suffix.end);
      table.conditionSuffixes.push({owner:suffix.owner,condition:suffix.condition,parts});ranges[p]={start:suffix.start,end:suffix.end};continue;
    }
    const owner=owners.find((r?: any) =>contains(r,c));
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
    const r=recordRange??paramRange??gapRange(text,pair),group=comments.filter((x?: any) =>contains(r,x)&&!marker(x));
    if(!group.length||group.some(protectedComment))refuse(c,'Strict TypeScript trivia cannot move protected comments');
    if(pair.list?.recordFields){
      const special=group.find((x?: any) =>specialModuleHeaderComment(text.slice(x.pos,x.end))||docAttachment(docs,x)||text.slice(x.pos,x.end).startsWith('/**'));
      if(special)refuse(special,'Strict record field trivia cannot yet prove documentation or special annotations');
    }
    if(pair.list?.returnedArrowBody){
      const special=group.find((x?: any) =>specialModuleHeaderComment(text.slice(x.pos,x.end)));
      if(special)refuse(special,'Strict returned-arrow trivia cannot yet prove a special annotation');
    }
    const moduleRoot: any=firstNamedModuleRoot(pair,file);
    if(moduleRoot&&moduleRoot.jsDoc?.length){
      // Do not admit ordinary bundler/directive comments alongside the new
      // documentation lane. Ordinary-only gaps keep their prior behavior.
      const special=group.find((x?: any) =>specialModuleHeaderComment(text.slice(x.pos,x.end)));
      if(special)refuse(special,'Strict TypeScript trivia cannot yet prove documentation attachment with a special annotation');
      const actual=group.map((x?: any) =>docAttachment(docs,x)).filter((d?: any) =>d?.node===moduleRoot);
      if(actual.length!==moduleRoot.jsDoc.length||!actual.every((d?: any, i?: any) =>d.ordinal===i&&firstNamedModuleDoc(d,pair,file)))refuse(c,'Strict TypeScript trivia cannot yet prove documentation attachment');
    }
    if(pair.list?.propertyMembers||pair.list?.functionTypeParams||pair.list?.constructorParams){
      const right=pair.right?.node,actual=group.map((x?: any) =>docAttachment(docs,x)).filter((d?: any) =>d?.node===right);
      const special=group.find((x?: any) =>specialModuleHeaderComment(text.slice(x.pos,x.end)));
      if(special)refuse(special,'Strict TypeScript trivia cannot yet prove documentation attachment with a special annotation');
      if(!right?.jsDoc?.length||actual.length!==right.jsDoc.length||!actual.every((d?: any, i?: any) =>d.ordinal===i&&gapDocOwner(d,pair,file)))refuse(c,pair.list.functionTypeParams||pair.list.constructorParams?'Strict TypeScript trivia cannot yet prove parameter documentation attachment':'Strict TypeScript trivia cannot yet prove property documentation attachment');
    }
    if(pair.list?.classMembers&&!group.some((x?: any) =>gapDocOwner(docAttachment(docs,x),pair,file)))refuse(c,'Strict TypeScript trivia cannot attach an ordinary-only class member comment');
    const i=table.gaps.length,parts: any[]=[],p='/module/tsTrivia/gaps/'+i;
    let at=r.start;
    function add(kind?: any,start?: any,end?: any,form?: any,attachment?: any){if(start===end)return;const value=text.slice(start,end);if(kind==='ts.whitespace'&&!whitespace(value))refuse(c,'Strict TypeScript trivia gap contains nontrivia bytes');const k=parts.length;parts.push({kind,...(form?{form}:{}),text:value,...(attachment??{})});ranges[p+'/parts/'+k]={start,end};}
    for(const x of group){if(x.pos<at)refuse(x,'Overlapping compiler trivia ranges');add('ts.whitespace',at,x.pos);const d=docAttachment(docs,x),attachment=gapDocOwner(d,pair,file);if((d||text.slice(x.pos,x.end).startsWith('/**'))&&!attachment)refuse(x,'Strict TypeScript trivia cannot yet prove documentation attachment');add('ts.comment',x.pos,x.end,attachment?'doc':coverKind(x),attachment);at=x.end;}
    add('ts.whitespace',at,r.end);table.gaps.push({...(listOwner?{owner:listOwner}:{}),left,right,parts});ranges[p]=r;
  }
  validateSourceTrivia({...ir,module:{...ir.module,tsTrivia:table}});
  return {table,ranges};
}
