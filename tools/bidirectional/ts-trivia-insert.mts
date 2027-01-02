// Source trivia insertion and AST shape helpers.
import { ts } from "./platform.mts";
import { compilerComments, moduleMarker } from "./ts-source-trivia.mts";
import { own, whitespace, roots, suffixWhitespace, conditionSuffixOwners, bareHeadWhitespace, bareCallHeadOwners } from "./ts-trivia-owners.mts";
import { nestedLists, unsafeNestedASI } from "./ts-trivia-gaps.mts";
import { gapRange, functionTypeParamGap, recordFieldGap } from "./ts-trivia-gaps.mts";



export function insertSourceTrivia(file?: any,baseIR?: any,spans?: any,table?: any){
  const text=file.text,top=roots(file,baseIR,spans),replacements: any[]=[];let nested;
  for(const g of table.gaps){
    const list=own(g,'owner')?(nested??=nestedLists(file,baseIR,spans,top)).find((x?: any) =>x.owner===g.owner):undefined;
    if(own(g,'owner')&&!list)throw Error('Native trivia owner is not a proven generated compiler list');
    const anchors=list?.anchors??top;
    const l=g.left===null?null:anchors.find((a?: any) =>a.path===g.left),r=g.right===null?null:anchors.find((a?: any) =>a.path===g.right);
    if((g.left!==null&&!l)||(g.right!==null&&!r)||(r?anchors.indexOf(r):anchors.length)!==(l?anchors.indexOf(l)+1:0))throw Error('Native trivia anchors are not adjacent in generated compiler statements');
    const pair={left:l,right:r,list};if(list&&unsafeNestedASI(pair,file))throw Error('Unsafe generated native trivia statement gap');
    const range=list?.recordFields?recordFieldGap(pair):list?.functionTypeParams||list?.constructorParams?functionTypeParamGap(pair):gapRange(text,pair);if(!range)throw Error('Native trivia requires a proven generated post-separator parameter gap');if(!whitespace(text.slice(range.start,range.end)))throw Error('Native trivia insertion gap is not empty compiler whitespace');
    let value=g.parts.map((p?: any) =>p.text).join('');
    // The existing empty-module writer omits a final newline after the marker.
    if(!list&&g.left===null&&g.right===null&&moduleMarker(text)&&!/[\r\n]$/.test(text))value='\n'+value;
    replacements.push({...range,value});
  }
  if(table.conditionSuffixes){
    const suffixes=conditionSuffixOwners(file,baseIR,spans,top,compilerComments(file));
    for(const suffix of table.conditionSuffixes){
      const r=suffixes.find((x?: any) =>x.owner===suffix.owner&&x.condition===suffix.condition);
      if(!r||r.comment||!suffixWhitespace(text.slice(r.start,r.end)))throw Error('Native condition suffix is not a proven empty compiler delimiter gap');
      replacements.push({start:r.start,end:r.end,value:suffix.parts.map((p?: any) =>p.text).join('')});
    }
  }
  if(table.bareCallHeads){
    const heads=bareCallHeadOwners(file,baseIR,spans,top,compilerComments(file));
    for(const head of table.bareCallHeads){
      const r=heads.find((x?: any) =>x.owner===head.owner&&x.statement===head.statement);
      if(!r||r.comments.length||!bareHeadWhitespace(text.slice(r.start,r.end)))throw Error('Native bare callback head is not a proven empty compiler delimiter gap');
      replacements.push({start:r.start,end:r.end,value:head.parts.map((p?: any) =>p.text).join('')});
    }
  }
  replacements.sort((a?: any, b?: any) =>a.start-b.start||a.end-b.end);
  if(replacements.some((r?: any, i?: any) =>i&&(replacements[i-1].end>r.start||replacements[i-1].start===r.start)))throw Error('Overlapping native trivia insertion ranges');
  let code=text;
  for(const r of replacements.reverse())code=code.slice(0,r.start)+r.value+code.slice(r.end);
  return code;
}
// Same raw AST shape policy as the existing independent directive gate,
// additionally retaining attached JSDoc text at its actual compiler owner.
// Ordinary trivia and coordinates are checked separately in the strict table.
export function triviaAstShape(file?: any,omit: any=new Map()){
  function shape(n?: any){const a=[n.kind];if(typeof n.text==='string'&&!ts.isSourceFile(n))a.push(n.text);if(ts.isTemplateLiteralToken(n))a.push(n.rawText);if(ts.isVariableDeclarationList(n))a.push(n.flags&ts.NodeFlags.BlockScoped);const docs=n.jsDoc?.filter((d?: any, i?: any) =>!omit.get(n)?.has(i));if(docs?.length)a.push(['jsdoc',...docs.map((d?: any) =>d.getText(file))]);ts.forEachChild(n,(c?: any) =>{a.push(shape(c));});return a;}
  return shape(file);
}
// Compare the pre-insertion candidate against the generated AST with only the
// proven inserted docs omitted (not all docs or all parentheses globally).
// The complete original/generated AST comparison still includes every doc.
export function triviaAstWithoutInsertedDocs(file?: any,ir?: any,spans?: any,table?: any){
  const anchors=roots(file,ir,spans),omit=new Map();let nested;
  for(const g of table.gaps)for(const p of g.parts)if(p.form==='doc'){
    const list=own(g,'owner')?(nested??=nestedLists(file,ir,spans,anchors)).find((x?: any) =>x.owner===g.owner):undefined;
    if(own(g,'owner')&&!list)throw Error('Native documentation owner is not a proven generated compiler list');
    const n=(list?.anchors??anchors).find((a?: any) =>a.path===p.owner)?.node,d=n?.jsDoc?.[p.ordinal];
    if(!d||d.getText(file)!==p.text)throw Error('Native documentation attachment was not reproduced');
    if(!omit.has(n))omit.set(n,new Set());omit.get(n).add(p.ordinal);
  }
  return triviaAstShape(file,omit);
}
