// LIRA-155: exact native source trivia. Only real top-level token-free gaps
// and comments already inside a verified exact-source projection are proven.
// This leaf never imports the importer or either writer.
import { ts } from './platform.mjs';
import { compilerComments, compilerDocAttachments, moduleMarker, sourceDirectives } from './ts-source-trivia.mjs';

const own=(o,k)=>!!o&&Object.hasOwn(o,k);
const whitespace=text=>typeof text==='string'&&/^\s*$/u.test(text);
const span=n=>({start:n.getStart(),end:n.end});
const contains=(r,c)=>r.start<=c.pos&&c.end<=r.end;
const rootPath=i=>'/body/'+i;
const pathIndex=p=>typeof p==='string'&&/^\/body\/(0|[1-9]\d*)$/.test(p)?Number(p.slice(6)):-2;
const coverKind=c=>c.kind===ts.SyntaxKind.SingleLineCommentTrivia?'line':'block';
const exactExpressionKinds=new Set(['ts.template','ts.unary_plus','ts.native_callable','ts.generator_expression','ts.iife','ts.iife_chain','ts.await','ts.yield']);
const exactStatementOps=new Set(['ts.namespace','ts.variable_group','ts.nested_function','ts.native_expression_statement']);
// Only text paths guaranteed to be copied by the native candidate writer.
// Never infer exact preservation merely from an arbitrary .text property.
function retainedText(n){
  if(!n||typeof n!=='object')return undefined;
  if((n.op==='opaque'||n.kind==='opaque')&&n.language==='ts')return n.text;
  if(n.op==='define'&&n.kind==='class')return n.nativeComputedText;
  if(n.op==='define'&&n.kind==='function')return n.nativeGeneratorText;
  if(exactStatementOps.has(n.op)||exactExpressionKinds.has(n.kind)||
    n.kind==='ts.binary_operator'&&['%','**'].includes(n.operator))return n.text;
  return undefined;
}
function pathNode(ir,path){
  if(typeof path!=='string'||!/^\/body\/(?:0|[1-9]\d*)(?:\/(?:[A-Za-z_]\w*|0|[1-9]\d*))*$/.test(path))return undefined;
  let n=ir; for(const key of path.slice(1).split('/')){if(!own(n,key))return undefined;n=n[key];}return n;
}
function exactOwners(ir,spans,text){
  const out=[];
  function walk(n,path){
    if(!n||typeof n!=='object')return;
    const r=spans[path],kept=retainedText(n);
    if(r&&typeof kept==='string'&&text.slice(r.start,r.end)===kept){out.push({path,...r});return;}
    for(const [k,v] of Object.entries(n))walk(v,path+'/'+k);
  }
  walk(ir.body,'/body');return out;
}
function roots(file,ir,spans){
  const byRange=new Map();
  for(let i=0;i<ir.body.length;i++){const r=spans[rootPath(i)];if(!r)continue;const key=r.start+":"+r.end;byRange.set(key,byRange.has(key)?undefined:rootPath(i));}
  return file.statements.map(n=>{const r=span(n);return {...r,node:n,path:byRange.get(r.start+":"+r.end)};});
}
// Safe native declaration roots only. A matching IR span alone cannot prove
// that an arbitrary executable statement, EOF or nested node owns documentation.
const docRootKinds=new Set([ts.SyntaxKind.FunctionDeclaration,ts.SyntaxKind.ClassDeclaration,ts.SyntaxKind.VariableStatement,ts.SyntaxKind.TypeAliasDeclaration,ts.SyntaxKind.InterfaceDeclaration,ts.SyntaxKind.EnumDeclaration,ts.SyntaxKind.ModuleDeclaration]);
function docAttachment(docs,c){return docs.find(d=>d.start===c.pos&&d.end===c.end);}
function gapDocOwner(d,neighbor){return d&&neighbor.right?.path&&d.node===neighbor.right.node&&docRootKinds.has(d.node.kind)?{owner:neighbor.right.path,ordinal:d.ordinal}:null;}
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
function gapRange(text,neighbor){return {start:neighbor.left?.end??firstBoundary(text),end:neighbor.right?.start??text.length};}
function consecutive(left,right,count){
  const a=left===null?-1:pathIndex(left),b=right===null?count:pathIndex(right);
  return Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=-1&&a<count&&b>=0&&b<=count&&b===a+1;
}
// Analyze original or checked generated source using the same actual compiler
// comment ranges. No source reconstruction and no nearest-ancestor guesses.
export function collectSourceTrivia(file,ir,spans){
  const text=file.text,comments=compilerComments(file),directives=sourceDirectives(file),docs=compilerDocAttachments(file),anchors=roots(file,ir,spans),owners=exactOwners(ir,spans,text);
  verifyTokenCoverage(file,comments);
  const table={kind:'ts.trivia',gaps:[],covered:[]},ranges={},seen=new Set();
  const protectedComment=c=>directives.some(d=>d.start<c.end&&c.pos<d.end);
  const marker=c=>c.pos===0&&firstBoundary(text)>0&&c.end<=firstBoundary(text);
  for(const c of comments){
    if(protectedComment(c)||marker(c))continue;
    const owner=owners.find(r=>contains(r,c));
    const attached=docAttachment(docs,c);
    if(owner){const i=table.covered.length;table.covered.push({owner:owner.path,offset:c.pos-owner.start,length:c.end-c.pos,form:attached?'doc':coverKind(c)});ranges['/module/tsTrivia/covered/'+i]={start:c.pos,end:c.end};continue;}
    const pair=neighbors(anchors,c);
    if(attached||text.slice(c.pos,c.end).startsWith('/**')){if(!pair||!gapDocOwner(attached,pair))refuse(c,'Strict TypeScript trivia cannot yet prove documentation attachment');}
    if(!pair)refuse(c,'Strict TypeScript trivia cannot yet attach an internal comment outside exact retained text');
    if(pair.left&&!pair.left.path||pair.right&&!pair.right.path)refuse(c,'Strict TypeScript trivia cannot anchor a gap beside an unrepresented statement');
    const left=pair.left?.path??null,right=pair.right?.path??null;
    if(!consecutive(left,right,ir.body.length))refuse(c,'Strict TypeScript trivia requires adjacent real top-level IR roots');
    const key=left+'|'+right;if(seen.has(key))continue;seen.add(key);
    const r=gapRange(text,pair),group=comments.filter(x=>contains(r,x)&&!marker(x));
    if(!group.length||group.some(protectedComment))refuse(c,'Strict TypeScript trivia cannot move protected comments');
    const i=table.gaps.length,parts=[],p='/module/tsTrivia/gaps/'+i;
    let at=r.start;
    function add(kind,start,end,form,attachment){if(start===end)return;const value=text.slice(start,end);if(kind==='ts.whitespace'&&!whitespace(value))refuse(c,'Strict TypeScript trivia gap contains nontrivia bytes');const k=parts.length;parts.push({kind,...(form?{form}:{}),text:value,...(attachment??{})});ranges[p+'/parts/'+k]={start,end};}
    for(const x of group){if(x.pos<at)refuse(x,'Overlapping compiler trivia ranges');add('ts.whitespace',at,x.pos);const d=docAttachment(docs,x),attachment=gapDocOwner(d,pair);if((d||text.slice(x.pos,x.end).startsWith('/**'))&&!attachment)refuse(x,'Strict TypeScript trivia cannot yet prove documentation attachment');add('ts.comment',x.pos,x.end,attachment?'doc':coverKind(x),attachment);at=x.end;}
    add('ts.whitespace',at,r.end);table.gaps.push({left,right,parts});ranges[p]=r;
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
  if(!['script','module'].includes(ir?.module?.sourceKind)||!Array.isArray(ir?.body)||!exactKeys(t,['kind','gaps','covered'])||t.kind!=='ts.trivia'||!Array.isArray(t.gaps)||!Array.isArray(t.covered))throw Error('Invalid strict TypeScript trivia profile');
  let last=-2;
  for(const g of t.gaps){
    if(!exactKeys(g,['left','right','parts'])||!consecutive(g.left,g.right,ir.body.length)||!Array.isArray(g.parts)||!g.parts.length)throw Error('Invalid native trivia gap anchors');
    const order=g.left===null?-1:pathIndex(g.left);if(order<=last)throw Error('Native trivia gaps must be unique and ordered');last=order;
    let comment=false,docOrdinal=0;
    for(const [i,p]of g.parts.entries()){
      if(exactKeys(p,['kind','text'])&&p.kind==='ts.whitespace'&&p.text&&whitespace(p.text)){if(g.parts[i-1]?.kind==='ts.whitespace')throw Error('Adjacent whitespace pieces are noncanonical');continue;}
      if(!validComment(p))throw Error('Invalid native trivia token');comment=true;
      if(p.form==='doc'&&(g.right===null||p.owner!==g.right||p.ordinal!==docOrdinal++))throw Error('Invalid native documentation owner or ordinal');
      if(p.form==='line'&&(g.right!==null||i+1<g.parts.length)&&!(g.parts[i+1]?.kind==='ts.whitespace'&&/[\r\n\u2028\u2029]/.test(g.parts[i+1].text)))throw Error('Native line comment requires its terminating line break');
    }
    if(!comment)throw Error('Only comment-bearing native trivia gaps are represented');
  }
  const ends=new Map();
  for(const c of t.covered){
    if(!exactKeys(c,['owner','offset','length','form'])||!['line','block','doc'].includes(c.form)||!Number.isSafeInteger(c.offset)||c.offset<0||!Number.isSafeInteger(c.length)||c.length<2)throw Error('Invalid covered native trivia');
    const text=retainedText(pathNode(ir,c.owner));if(typeof text!=='string'||c.offset+c.length>text.length||c.offset<(ends.get(c.owner)??0))throw Error('Covered trivia must reference exact retained text without overlap');
    const part=text.slice(c.offset,c.offset+c.length);
    if(c.form==='doc'?!(part.startsWith('/**')&&part.indexOf('*/',2)===part.length-2):!(c.form==='block'&&part.startsWith('/**')?part.indexOf('*/',2)===part.length-2:validComment({kind:'ts.comment',form:c.form,text:part})))throw Error('Covered trivia must name a real comment delimiter');
    ends.set(c.owner,c.offset+c.length);
  }
  return t;
}
// The candidate is the fixed compiler's unmarked, checked structural output.
// Replace only whitespace gaps between its actual consecutive statement roots.
export function insertSourceTrivia(file,baseIR,spans,table){
  const text=file.text,anchors=roots(file,baseIR,spans),replacements=[];
  for(const g of table.gaps){
    const l=g.left===null?null:anchors.find(a=>a.path===g.left),r=g.right===null?null:anchors.find(a=>a.path===g.right);
    if((g.left!==null&&!l)||(g.right!==null&&!r)||(r?anchors.indexOf(r):anchors.length)!==(l?anchors.indexOf(l)+1:0))throw Error('Native trivia anchors are not adjacent in generated compiler statements');
    const range=gapRange(text,{left:l,right:r});if(!whitespace(text.slice(range.start,range.end)))throw Error('Native trivia insertion gap is not empty compiler whitespace');
    let value=g.parts.map(p=>p.text).join('');
    // The existing empty-module writer omits a final newline after the marker.
    if(g.left===null&&g.right===null&&moduleMarker(text)&&!/[\r\n]$/.test(text))value='\n'+value;
    replacements.push({...range,value});
  }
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
  const anchors=roots(file,ir,spans),omit=new Map();
  for(const g of table.gaps)for(const p of g.parts)if(p.form==='doc'){
    const n=anchors.find(a=>a.path===p.owner)?.node,d=n?.jsDoc?.[p.ordinal];
    if(!d||d.getText(file)!==p.text)throw Error('Native documentation attachment was not reproduced');
    if(!omit.has(n))omit.set(n,new Set());omit.get(n).add(p.ordinal);
  }
  return triviaAstShape(file,omit);
}
