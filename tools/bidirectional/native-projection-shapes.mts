// LIRA-159: mechanical ownership of native projection classifications.
// These are independent capabilities, not a general "native" flag. In
// particular a raw-writer guard is not a checked candidate, text coverage,
// portable keyword decision, inferred fact, or constructor-safety proof.
// Keep this module dependency-free; consumers own their validation and errors.
export const objectNode = (n: any) => !!n && typeof n === "object";
export const callableExpressions = ["ts.native_callable", "ts.generator_expression", "ts.yield", "ts.iife", "ts.iife_chain", "ts.await"];
export const groupedDeclarations = ["ts.variable_group", "ts.nested_function"];
export const exactStatements = [...groupedDeclarations, "ts.native_expression_statement", "ts.namespace", "ts.lexical_block", "ts.switch", "ts.for_in", "ts.do_while", "ts.for_await_of", "ts.destructuring_assign"];
const exactExpressions = ["ts.regex_literal", "ts.bigint_literal", "ts.instantiation", "ts.template", "ts.unary_plus", "ts.void", "ts.comma", ...callableExpressions];
export const inferenceStatements = [...exactStatements, "ts.computed_member"];
export const constructorStatements = [...groupedDeclarations, "ts.native_expression_statement"];
export const nativeOperatorDefaults = ["ts.binary_operator", "ts.bitwise_not", "ts.unary_plus", "ts.template", "ts.assignment_expression", "ts.update_expression", "ts.delete"];

// Preserve recursive Object.values traversal and local short-circuiting.
// These are internal predicates over the existing JSON-shaped IR.
export function contains(n: any, predicate: any): any {
  return objectNode(n) && (predicate(n) || Object.values(n).some((v: any) => contains(v, predicate)));
}

// T: special raw TypeScript guard and checked generated-source-map route.
export const isNativeExpressionProjection = (n: any) => objectNode(n) &&
  (exactExpressions.includes(n.kind) || (n.kind === "ts.binary_operator" && ["%", "**"].includes(n.operator)));
export const computedProjection = (n: any) => n.op === "ts.computed_member" || Object.hasOwn(n, "nativeComputedText");
export const computedTypeProjection = (n: any) => n.kind === "ts.computed_property_signature";
export const asyncGeneratorProjection = (n: any) => Object.hasOwn(n, "nativeAsyncGeneratorText");
export const generatorProjection = (n: any) => Object.hasOwn(n, "nativeGeneratorText") || asyncGeneratorProjection(n);
// A direct compiler minus applied to a numeric token differs from the
// shared unary operation on a parenthesized operand. Keep the token spelling
// as data; do not encode a negative JS number (negative zero is not JSON).
export const isNativeSignedLiteral=(n: any) =>objectNode(n)&&["ts.signed_number_literal","ts.signed_bigint_literal"].includes(n.kind);
export const hasNativeSignedLiteral=(n: any) =>contains(n,isNativeSignedLiteral);
export const signedLiteralReadMode=Symbol("checked native signed literal reader");
// LIRA-274: a canonical ordinary default clause uses the existing native IR
// shape without typeOnly. Old checked documents retain their opaque imports.
export const runtimeDefaultImportReadMode=Symbol("checked native runtime default import reader");
const runtimeDefaultShape=(v: any) =>v.op==="import"&&v.style==="default"&&!Object.hasOwn(v,"typeOnly");
export const hasRuntimeDefaultImport=(n: any) =>contains(n,(v: any) =>runtimeDefaultShape(v)&&v.items?.length===1);
// LIRA-276: a separate read lane prevents old opaque mixed clauses from
// changing merely because their saved document already holds a plain default.
export const mixedRuntimeDefaultImportReadMode=Symbol("checked native mixed runtime default import reader");
const identifierToken=(name: any) =>typeof name==="string"&&/^[A-Za-z_$][\w$]*$/.test(name);
// LIRA-289: native default identity remains separate from the local name.
export const nativeDefaultFunctionReadMode=Symbol("checked native default function reader");
export const defaultFunctionProjection=(n: any) =>Object.hasOwn(n,"nativeDefaultFunctionText");
export function isNativeDefaultFunctionShape(n: any){
  const ref=(x: any) =>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const number=(x: any) =>objectNode(x)&&Object.keys(x).length===3&&x.kind==="literal"&&x.type==="number"&&typeof x.value==="number"&&Number.isFinite(x.value);
  const p=n.params?.[0],r=n.body?.[0],v=r?.value;
  if(n.op!=="define"||n.kind!=="function"||Object.keys(n).length!==8||!identifierToken(n.name)||
    !objectNode(n.modifiers)||Object.keys(n.modifiers).length!==1||n.modifiers.export!==true||
    typeof n.nativeDefaultFunctionText!=="string"||!n.nativeDefaultFunctionText.trim()||!Array.isArray(n.params)||n.params.length!==1||
    !objectNode(p)||Object.keys(p).length!==2||!identifierToken(p.name)||p.type!=="number"||
    !["number",null].includes(n.returns)||!Array.isArray(n.body)||n.body.length!==1||!objectNode(r)||Object.keys(r).length!==2||r.op!=="return")return false;
  const own=(x: any) =>ref(x)&&x.name===p.name;
  return own(v)||number(v)||objectNode(v)&&(
    v.kind==="binary"&&Object.keys(v).length===4&&v.op==="+"&&own(v.left)&&number(v.right)||
    v.kind==="ts.grouped_binary"&&Object.keys(v).length===5&&v.operator==="+"&&own(v.left)&&number(v.right)&&typeof v.text==="string"||
    v.kind==="call"&&Object.keys(v).length===3&&ref(v.callee)&&v.callee.name!==p.name&&v.callee.name!==n.name&&
    Array.isArray(v.args)&&v.args.length===1&&own(v.args[0]));
}
export const hasNativeDefaultFunction=(n: any) =>contains(n,isNativeDefaultFunctionShape);

// LIRA-290: a separate default class lane retains the real native declaration.
export const nativeDefaultClassReadMode=Symbol("checked native default class reader");
export const defaultClassProjection=(n: any) =>Object.hasOwn(n,"nativeDefaultClassText");
export function isNativeDefaultClassShape(n: any){
  const exact=(v: any,k: any)=>objectNode(v)&&Object.keys(v).length===k;
  const empty=(v: any) =>exact(v,0);
  const own=(v: any,name: any)=>exact(v,2)&&v.kind==="ref"&&v.name===name;
  if(!exact(n,8)||n.op!=="define"||n.kind!=="class"||!identifierToken(n.name)||
    !exact(n.modifiers,1)||n.modifiers.export!==true||n.extends!==null||!Array.isArray(n.implements)||n.implements.length||
    typeof n.nativeDefaultClassText!=="string"||!n.nativeDefaultClassText.trim()||!Array.isArray(n.members)||n.members.length!==3)return false;
  const [f,c,m]=n.members,p=c?.params?.[0],w=c?.body?.[0],r=m?.body?.[0];
  const member=(v: any) =>exact(v,2)&&v.kind==="member"&&Array.isArray(v.parts)&&v.parts.length===2&&v.parts[0]==="this"&&v.parts[1]===f.name;
  if(!exact(f,5)||f.op!=="define"||f.kind!=="property"||!identifierToken(f.name)||!empty(f.modifiers)||f.type!=="number"||
    !exact(c,6)||c.op!=="define"||c.kind!=="constructor"||c.name!=="constructor"||!empty(c.modifiers)||!Array.isArray(c.params)||c.params.length!==1||
    !exact(p,2)||!identifierToken(p.name)||p.type!=="number"||!Array.isArray(c.body)||c.body.length!==1||!exact(w,3)||w.op!=="set"||!member(w.target)||
    !exact(m,7)||m.op!=="define"||m.kind!=="method"||!identifierToken(m.name)||m.name===f.name||!empty(m.modifiers)||!Array.isArray(m.params)||m.params.length||
    m.returns!=="number"||!Array.isArray(m.body)||m.body.length!==1||!exact(r,2)||r.op!=="return"||!member(r.value))return false;
  const v=w.value;
  return own(v,p.name)||exact(v,3)&&v.kind==="call"&&exact(v.callee,2)&&v.callee.kind==="ref"&&identifierToken(v.callee.name)&&
    v.callee.name!==p.name&&v.callee.name!==n.name&&Array.isArray(v.args)&&v.args.length===1&&own(v.args[0],p.name);
}
export const hasNativeDefaultClass=(n: any) =>contains(n,isNativeDefaultClassShape);

// LIRA-291: a separate checked const generic reader preserves inference and old opaque documents.
export const nativeConstGenericReadMode=Symbol("checked native const generic reader");
export const constGenericProjection=(n: any) =>Object.hasOwn(n,"nativeConstGenericText");
export function isNativeConstGenericShape(n: any){
  const exact=(v: any,k: any)=>objectNode(v)&&Object.keys(v).length===k;
  const t=n.typeParams?.[0],p=n.params?.[0],r=n.body?.[0],v=r?.value,b=n.typeBounds?.[0];
  const bounded=Object.hasOwn(n,"typeBounds");
  if(!exact(n,bounded?10:9)||n.op!=="define"||n.kind!=="function"||!identifierToken(n.name)||
    !exact(n.modifiers,1)||n.modifiers.export!==true||typeof n.nativeConstGenericText!=="string"||!n.nativeConstGenericText.trim()||
    !Array.isArray(n.typeParams)||n.typeParams.length!==1||!identifierToken(t)||
    !Array.isArray(n.params)||n.params.length!==1||!exact(p,2)||!identifierToken(p.name)||p.name===n.name||t===n.name||t===p.name||p.type!==t||n.returns!==t||
    !Array.isArray(n.body)||n.body.length!==1||!exact(r,2)||r.op!=="return")return false;
  if(bounded&&(!Array.isArray(n.typeBounds)||n.typeBounds.length!==1||!exact(b,1)||!exact(b.constraint,2)||b.constraint.kind!=="ts.readonly"||b.constraint.element!=="string"))return false;
  const own=(x: any) =>exact(x,2)&&x.kind==="ref"&&x.name===p.name;
  return own(v)||exact(v,3)&&v.kind==="call"&&exact(v.callee,2)&&v.callee.kind==="ref"&&identifierToken(v.callee.name)&&
    v.callee.name!==p.name&&v.callee.name!==n.name&&Array.isArray(v.args)&&v.args.length===1&&own(v.args[0]);
}
export const hasNativeConstGeneric=(n: any) =>contains(n,isNativeConstGenericShape);

// LIRA-295: bare generic value specialization is distinct from a generic call
// and from historical opaque, parenthesized checked documents.
export const nativeInstantiationReadMode=Symbol("checked native instantiation reader");
export function isNativeInstantiationShape(n: any){
  return objectNode(n)&&Object.keys(n).length===4&&n.kind==="ts.instantiation"&&
    objectNode(n.target)&&Object.keys(n.target).length===2&&n.target.kind==="ref"&&identifierToken(n.target.name)&&
    ["number","string"].includes(n.typeArg)&&typeof n.text==="string"&&n.text.trim().length>0;
}
export const hasNativeInstantiation=(n: any) =>contains(n,isNativeInstantiationShape);

// The class retains its runtime base name; only this exact native type argument
// shape enables the independent checked reader lane. Old opaque classes stay opaque.
export const nativeClassExtendsReadMode=Symbol("checked native generic class extends reader");
export function isNativeClassExtendsShape(v: any){
  const h=v.nativeExtends;
  return v.op==="define"&&v.kind==="class"&&identifierToken(v.name)&&identifierToken(v.extends)&&
    v.name!==v.extends&&Array.isArray(v.typeParams)&&v.typeParams.length===1&&identifierToken(v.typeParams[0])&&
    ![v.name,v.extends].includes(v.typeParams[0])&&!Object.hasOwn(v,"typeBounds")&&
    Array.isArray(v.implements)&&v.implements.length===0&&objectNode(h)&&Object.keys(h).length===3&&
    h.kind==="ts.generic"&&h.name===v.extends&&Array.isArray(h.args)&&h.args.length===1&&h.args[0]===v.typeParams[0];
}
export const hasNativeClassExtends=(n: any) =>contains(n,isNativeClassExtendsShape);
// The independent implements mode never follows the extends mode: older
// checked documents may already have nativeExtends plus an opaque class.
export const nativeClassImplementsReadMode=Symbol("checked native generic class implements reader");
export function isNativeClassImplementsShape(v: any){
  const h=Array.isArray(v.nativeImplements)&&v.nativeImplements.length===1?v.nativeImplements[0]:null;
  return v.op==="define"&&v.kind==="class"&&v.extends===null&&!Object.hasOwn(v,"nativeExtends")&&
    identifierToken(v.name)&&Array.isArray(v.implements)&&v.implements.length===1&&identifierToken(v.implements[0])&&
    v.name!==v.implements[0]&&Array.isArray(v.typeParams)&&v.typeParams.length===1&&identifierToken(v.typeParams[0])&&
    ![v.name,v.implements[0]].includes(v.typeParams[0])&&!Object.hasOwn(v,"typeBounds")&&
    objectNode(h)&&Object.keys(h).length===3&&h.kind==="ts.generic"&&h.name===v.implements[0]&&
    Array.isArray(h.args)&&h.args.length===1&&h.args[0]===v.typeParams[0];
}
export const hasNativeClassImplements=(n: any) =>contains(n,isNativeClassImplementsShape);

// LIRA-281: an explicit unknown annotation is native-only. Its read lane
// must not upgrade previously opaque catches merely because other types exist.
export const nativeUnknownCatchReadMode=Symbol("checked native unknown catch reader");
function isNativeTypedCatchShape(v: any,kind: any){
  const c=v.catch,t=c?.type;
  return v.op==="try"&&objectNode(c)&&Object.keys(c).length===3&&
    identifierToken(c.name)&&Array.isArray(c.body)&&objectNode(t)&&
    Object.keys(t).length===1&&t.kind===kind;
}
export const isNativeUnknownCatchShape=(v: any) =>isNativeTypedCatchShape(v,"ts.unknown");
export const hasNativeUnknownCatch=(n: any) =>contains(n,isNativeUnknownCatchShape);
// LIRA-282: independent any lane; historical unknown+opaque any must replay.
export const nativeAnyCatchReadMode=Symbol("checked native any catch reader");
export const isNativeAnyCatchShape=(v: any) =>isNativeTypedCatchShape(v,"ts.any");
export const hasNativeAnyCatch=(n: any) =>contains(n,isNativeAnyCatchShape);

// LIRA-318: independent native catch pattern lane. Keep historical checked
// opaque catch documents in their original mode, never synthesize a name.
export const nativeCatchPatternReadMode=Symbol("checked native catch pattern reader");
const catchPattern=(v: any) =>v.op==="try"&&objectNode(v.catch)&&Object.hasOwn(v.catch,"pattern");
export const hasNativeCatchPattern=(ir: any) =>contains(ir,catchPattern);
export function isNativeCatchPatternShape(v: any) {
  const c=v.catch,p=c?.pattern,e=p?.elements?.[0],t=e?.target,s=v.body?.[0],r=c?.body?.[0];
  const exact=(x: any,keys: any)=>objectNode(x)&&Object.keys(x).length===keys.length&&keys.every((k: any) =>Object.hasOwn(x,k));
  return catchPattern(v)&&exact(v,["op","body","catch","finally"])&&v.finally===null&&
    exact(c,["pattern","type","body"])&&exact(c.type,["kind"])&&c.type.kind==="ts.any"&&
    exact(p,["kind","elements"])&&p.kind==="ts.object_pattern"&&Array.isArray(p.elements)&&p.elements.length===1&&
    exact(e,["kind","target"])&&e.kind==="ts.binding_element"&&exact(t,["kind","name"])&&t.kind==="ts.binding_name"&&identifierToken(t.name)&&
    Array.isArray(v.body)&&v.body.length===1&&exact(s,["op","value","text"])&&s.op==="ts.throw"&&
    exact(s.value,["kind","name"])&&s.value.kind==="ref"&&identifierToken(s.value.name)&&s.text===s.value.name&&s.value.name!==t.name&&
    Array.isArray(c.body)&&c.body.length===1&&exact(r,["op","value"])&&r.op==="return"&&
    exact(r.value,["kind","name"])&&r.value.kind==="ref"&&r.value.name===t.name;
}

// LIRA-283: exact retained switch is independent of every older read lane.
export const nativeSwitchReadMode=Symbol("checked native retained switch reader");
export const nativeStringSwitchReadMode=Symbol("checked native retained string switch reader");
export const nativeMemberSwitchReadMode=Symbol("checked native retained member switch reader");
function isNativeSwitchShape(v: any,labelType: any,member: any=false){
  const block=v.caseBlock,selector=v.selector;
  const ref=(x: any) =>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const memberSelector=objectNode(selector)&&Object.keys(selector).length===2&&selector.kind==="member"&&Array.isArray(selector.parts)&&selector.parts.length===2&&identifierToken(selector.parts[0])&&typeof selector.parts[1]==="string"&&selector.parts[1].length>0;
  const directSelector=ref(selector)||objectNode(selector)&&Object.keys(selector).length===3&&selector.kind==="call"&&ref(selector.callee)&&Array.isArray(selector.args)&&selector.args.length===0;
  if(v.op!=="ts.switch"||Object.keys(v).length!==4||typeof v.text!=="string"||!v.text.trim()||
     !(member?memberSelector:directSelector)||
     !objectNode(block)||Object.keys(block).length!==1||!Array.isArray(block.clauses)||!block.clauses.length)return false;
  const seen=new Set();let defaultSeen=false;
  return block.clauses.every((c: any) =>{
    if(!objectNode(c)||!Array.isArray(c.body)||!c.body.every((s: any, i: any) =>objectNode(s)&&
      (s.op==="call"||s.op==="return"&&i===c.body.length-1||s.op==="ts.switch_break"&&Object.keys(s).length===1&&i===c.body.length-1)))return false;
    if(c.kind==="default"){
      if(defaultSeen||Object.keys(c).length!==2)return false;
      defaultSeen=true;return true;
    }
    const t=c.test;
    if(c.kind!=="case"||Object.keys(c).length!==3||!objectNode(t)||Object.keys(t).length!==3||
       t.kind!=="literal"||t.type!==labelType||
       (labelType==="number"?(!Number.isSafeInteger(t.value)||t.value<0):typeof t.value!=="string")||seen.has(t.value))return false;
    seen.add(t.value);return true;
  })&&(!member&&labelType==="number"||seen.size>0);
}
export const hasNativeNumericSwitch=(n: any) =>contains(n,(v: any) =>isNativeSwitchShape(v,"number"));
export const hasNativeStringSwitch=(n: any) =>contains(n,(v: any) =>isNativeSwitchShape(v,"string"));
export const hasNativeMemberSwitch=(n: any) =>contains(n,(v: any) =>isNativeSwitchShape(v,"number",true)||isNativeSwitchShape(v,"string",true));
export const hasNativeSwitch=(n: any) =>hasNativeNumericSwitch(n)||hasNativeStringSwitch(n)||hasNativeMemberSwitch(n);
// LIRA-286: native retained const for-in is independent of for-of and switches.
export const nativeForInReadMode=Symbol("checked native retained for-in reader");
function isNativeForInShape(n: any){
  const ref=(x: any) =>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const binding=n.binding,object=n.object,call=n.body?.[0];
  if(n.op!=="ts.for_in"||Object.keys(n).length!==6||n.mode!=="const"||
    !objectNode(binding)||Object.keys(binding).length!==1||!identifierToken(binding.name)||!ref(object)||
    binding.name===object.name||typeof n.text!=="string"||!n.text.trim()||!Array.isArray(n.body)||n.body.length!==1||
    !objectNode(call)||Object.keys(call).length!==3||call.op!=="call"||!ref(call.callee)||
    [binding.name,object.name].includes(call.callee.name)||!Array.isArray(call.args)||
    ![1,2].includes(call.args.length)||!ref(call.args[0])||call.args[0].name!==binding.name)return false;
  if(call.args.length===1)return true;
  const idx=call.args[1];
  return objectNode(idx)&&Object.keys(idx).length===3&&idx.kind==="index"&&ref(idx.target)&&idx.target.name===object.name&&ref(idx.index)&&idx.index.name===binding.name;
}
export const hasNativeForIn=(n: any) =>contains(n,isNativeForInShape);
// LIRA-288: independent retained async iteration read mode.
export const nativeForAwaitReadMode=Symbol("checked native retained for-await-of reader");
function isNativeForAwaitShape(n: any){
  const ref=(x: any) =>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const binding=n.binding,iterable=n.iterable,stmt=n.body?.[0];
  if(n.op!=="ts.for_await_of"||Object.keys(n).length!==6||n.mode!=="const"||
    !objectNode(binding)||Object.keys(binding).length!==1||!identifierToken(binding.name)||!ref(iterable)||
    binding.name===iterable.name||typeof n.text!=="string"||!n.text.trim()||!Array.isArray(n.body)||n.body.length!==1||!objectNode(stmt))return false;
  const awaited=stmt.op==="await",call=awaited?stmt.value:stmt;
  return (!awaited||Object.keys(stmt).length===2)&&objectNode(call)&&Object.keys(call).length===3&&
    (awaited?call.kind==="call":call.op==="call")&&ref(call.callee)&&![binding.name,iterable.name].includes(call.callee.name)&&
    Array.isArray(call.args)&&call.args.length===1&&ref(call.args[0])&&call.args[0].name===binding.name;
}
export const hasNativeForAwait=(n: any) =>contains(n,isNativeForAwaitShape);
// LIRA-287: exact body-first retained loop, independent of all older modes.
export const nativeDoWhileReadMode=Symbol("checked native retained do-while reader");
function isNativeDoWhileShape(n: any){
  const ref=(x: any) =>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const number=(x: any,v: any)=>objectNode(x)&&Object.keys(x).length===3&&x.kind==="literal"&&x.type==="number"&&x.value===v;
  const call=(x: any,args: any)=>objectNode(x)&&Object.keys(x).length===3&&x.op==="call"&&ref(x.callee)&&Array.isArray(x.args)&&x.args.length===args;
  if(n.op!=="ts.do_while"||Object.keys(n).length!==4||typeof n.text!=="string"||!n.text.trim()||!Array.isArray(n.body))return false;
  const c=n.condition,a=n.body[0],u=n.body[1];
  if(n.body.length===1)return call(a,0)&&
    (ref(c)&&c.name!==a.callee.name||objectNode(c)&&Object.keys(c).length===3&&c.kind==="call"&&ref(c.callee)&&c.callee.name!==a.callee.name&&Array.isArray(c.args)&&!c.args.length);
  return n.body.length===2&&call(a,1)&&ref(a.args[0])&&a.callee.name!==a.args[0].name&&
    objectNode(u)&&Object.keys(u).length===4&&u.op==="update"&&u.operator==="-"&&ref(u.target)&&u.target.name===a.args[0].name&&number(u.value,1)&&
    objectNode(c)&&Object.keys(c).length===4&&c.kind==="binary"&&c.op===">"&&ref(c.left)&&c.left.name===u.target.name&&number(c.right,0);
}
export const hasNativeDoWhile=(n: any) =>contains(n,isNativeDoWhileShape);
// LIRA-297: explicitly retained async generator shape; historical opaque
// generators do not acquire this reader merely because a sync one is present.
export const nativeAsyncGeneratorReadMode=Symbol("checked native retained async generator reader");
export function isNativeAsyncGeneratorShape(n: any){
  const exact=(v: any,k: any)=>objectNode(v)&&Object.keys(v).length===k;
  const ref=(x: any) =>exact(x,2)&&x.kind==="ref"&&identifierToken(x.name);
  const p=n.params?.[0],r=n.returns,stmt=n.body?.[0],y=stmt?.value,e=y?.expr;
  if(!exact(n,8)||n.op!=="define"||n.kind!=="function"||!identifierToken(n.name)||
    !exact(n.modifiers,2)||n.modifiers.export!==true||n.modifiers.async!==true||
    typeof n.nativeAsyncGeneratorText!=="string"||!n.nativeAsyncGeneratorText.trim()||
    !Array.isArray(n.params)||n.params.length!==1||!exact(p,2)||!identifierToken(p.name)||p.name===n.name||p.type!=="number"||
    !exact(r,3)||r.kind!=="ts.generic"||r.name!=="AsyncGenerator"||
    !Array.isArray(r.args)||r.args.length!==3||r.args[0]!=="number"||r.args[1]!=="void"||
    !exact(r.args[2],1)||r.args[2].kind!=="ts.unknown"||
    !Array.isArray(n.body)||n.body.length!==1||!exact(stmt,3)||stmt.op!=="ts.native_expression_statement"||
    typeof stmt.text!=="string"||!stmt.text.trim()||!exact(y,4)||y.kind!=="ts.yield"||y.delegate!==false||
    typeof y.text!=="string"||!y.text.trim())return false;
  const own=(x: any) =>ref(x)&&x.name===p.name;
  if(own(e))return true;
  const c=e?.expr;
  return exact(e,3)&&e.kind==="ts.await"&&typeof e.text==="string"&&!!e.text.trim()&&
    exact(c,3)&&c.kind==="call"&&ref(c.callee)&&![n.name,p.name].includes(c.callee.name)&&
    Array.isArray(c.args)&&c.args.length===1&&own(c.args[0]);
}
export const hasNativeAsyncGenerator=(n: any) =>contains(n,isNativeAsyncGeneratorShape);

// LIRA-296: exact checked assignment-pattern lane, never a declaration.
export const nativeDestructuringAssignReadMode=Symbol("checked native retained destructuring assignment reader");
function isNativeDestructuringAssignShape(n: any){
  const ref=(x: any) =>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const two=(x: any) =>Array.isArray(x)&&x.length===2;
  const p=n.pattern,v=n.value;
  if(n.op!=="ts.destructuring_assign"||Object.keys(n).length!==4||typeof n.text!=="string"||!n.text.trim()||
    !objectNode(p)||Object.keys(p).length!==2)return false;
  if(p.kind==="array"){
    const t=p.targets;
    return two(t)&&t.every(ref)&&t[0].name!==t[1].name&&objectNode(v)&&Object.keys(v).length===2&&v.kind==="list"&&
      two(v.elements)&&v.elements.every(ref)&&v.elements[0].name!==v.elements[1].name&&
      v.elements.every((e: any) =>t.some((x: any) =>x.name===e.name));
  }
  const f=p.fields;
  return p.kind==="object"&&two(f)&&f.every((x: any) =>objectNode(x)&&Object.keys(x).length===3&&
    identifierToken(x.key)&&ref(x.target)&&typeof x.shorthand==="boolean"&&(!x.shorthand||x.key===x.target.name))&&
    f[0].key!==f[1].key&&f[0].target.name!==f[1].target.name&&f[0].shorthand===f[1].shorthand&&
    ref(v)&&f.every((x: any) =>x.target.name!==v.name);
}
export const hasNativeDestructuringAssign=(n: any) =>contains(n,isNativeDestructuringAssignShape);





export function isMixedRuntimeDefaultImportShape(v: any){
  if(!runtimeDefaultShape(v)||!Array.isArray(v.items)||v.items.length!==2)return false;
  const [a,b]=v.items;
  return !!a&&!!b&&a.name==="default"&&identifierToken(a.alias)&&!Object.hasOwn(a,"typeOnly")&&
    identifierToken(b.name)&&b.name!==a.alias&&b.alias===null&&b.typeOnly===true;
}
// Shared syntactic profile for the reader and the legacy compiler measurement.
// This neither resolves the module nor proves its default export.
function canonicalRuntimeDefaultClause(ts: any,n: any){
  const c=n.importClause,m=n.moduleSpecifier;
  if(!c||!c.name||c.isTypeOnly||c.phaseModifier||n.attributes||n.assertClause||!ts.isStringLiteral(m)||!ts.isIdentifier(c.name))return false;
  const token=m.getText(),name=c.name.getText();
  if(!(name===c.name.text&&/^[A-Za-z_$][\w$]*$/.test(name)&&/^\.\.?\/[^\\\r\n]+\.m?js$/.test(m.text)&&
    (token==='"'+m.text+'"'||token==="'"+m.text+"'")))return false;
  // The ordinary emitter owns no interior trivia slots in an import. Keep
  // those clauses opaque rather than dropping a comment or refusing a prior
  // strict roundTrip. Scan only the actual declaration; trailing comments
  // are outside its span, and comment-looking string contents are tokens.
  const scanner=ts.createScanner(ts.ScriptTarget.Latest,false,ts.LanguageVariant.Standard,n.getText());
  for(let k=scanner.scan();k!==ts.SyntaxKind.EndOfFileToken;k=scanner.scan())
    if(k===ts.SyntaxKind.SingleLineCommentTrivia||k===ts.SyntaxKind.MultiLineCommentTrivia)return false;
  return true;
}
export function ordinaryRuntimeDefaultImport(ts: any,n: any){
  return !n.importClause?.namedBindings&&canonicalRuntimeDefaultClause(ts,n);
}
export function mixedRuntimeDefaultImport(ts: any,n: any){
  if(!canonicalRuntimeDefaultClause(ts,n))return false;
  const c=n.importClause,b=c.namedBindings;
  if(!b||!ts.isNamedImports(b)||b.elements.length!==1||b.elements.hasTrailingComma)return false;
  const e=b.elements[0],name=e.name;
  return e.isTypeOnly===true&&!e.propertyName&&ts.isIdentifier(name)&&
    name.getText()===name.text&&identifierToken(name.text)&&name.text!==c.name.text;
}
function hasUnexpectedImportDiagnostics(n: any,diagnostics: any){
  const m=n.moduleSpecifier,file=n.getSourceFile();
  return diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===m.getStart(file)&&d.end===m.end));
}
export function provedMixedRuntimeDefaultImport(ts: any,n: any,checker: any,diagnostics: any){
  if(!mixedRuntimeDefaultImport(ts,n))return false;
  const c=n.importClause,e=c.namedBindings.elements[0];
  const owns=(name: any,owner: any)=>{
    const local=checker.getSymbolAtLocation(name);
    return !!(local?.flags&ts.SymbolFlags.Alias)&&local.declarations?.length===1&&local.declarations[0]===owner;
  };
  return owns(c.name,c)&&owns(e.name,e)&&!hasUnexpectedImportDiagnostics(n,diagnostics);
}
export function provedRuntimeDefaultImport(ts: any,n: any,checker: any,diagnostics: any){
  if(!ordinaryRuntimeDefaultImport(ts,n))return false;
  const c=n.importClause,local=checker.getSymbolAtLocation(c.name);
  return local?.declarations?.length===1&&local.declarations[0]===c&&!hasUnexpectedImportDiagnostics(n,diagnostics);
}

// A default native reprint writes a signed literal as (-2) in every position.
// Reading that group back at the root of a for clause is enabled for new
// source and for documents that hold such a clause. Earlier documents keep an
// authored grouped clause as opaque loop text (GitHub #112).
export const signedClauseReadMode=Symbol("checked native signed for clause reader");
export const signedForClause=(n: any) =>n.op==="ts.for"&&[n.condition,...[n.init,n.update].flatMap((c: any) =>Array.isArray(c)?c.flatMap((x: any) =>[x?.init,x?.value]):[])].some(isNativeSignedLiteral);
// Only existing portable negative number literals with a finite, nonzero
// binary64 value and a proved simple numeric token can cross this bridge.
// No source evaluation, negative-zero normalization, legacy-octal guessing
// or bigint conversion. The full native checked reimport precedes lowering.
const signedDigits="[0-9](?:_?[0-9])*";
const signedDecimal=new RegExp("^(?:(?:0|[1-9](?:_?[0-9])*)(?:\\.(?:"+signedDigits+")?)?|\\."+signedDigits+")(?:[eE][+-]?"+signedDigits+")?$");
const signedRadix=/^(?:0[xX][0-9a-fA-F](?:_?[0-9a-fA-F])*|0[bB][01](?:_?[01])*|0[oO][0-7](?:_?[0-7])*)$/;
export const exactFields=(n: any,fields: any)=>objectNode(n)&&!Array.isArray(n)&&Object.keys(n).length===fields.length&&fields.every((k: any) =>Object.hasOwn(n,k));
export function portableSignedNumber(n: any){
  if(n?.kind!=="ts.signed_number_literal"||!exactFields(n,["kind","operator","operand","text"])||n.operator!=="-"||!exactFields(n.operand,["text"]))return undefined;
  const token=n.operand.text;
  if(typeof token!=="string"||(!signedDecimal.test(token)&&!signedRadix.test(token))||typeof n.text!=="string"||!n.text.startsWith("-")||n.text.slice(1).trimStart()!==token)return undefined;
  const positive=Number(token.replaceAll("_",""));
  if(!Number.isFinite(positive)||positive<=0||Number.isInteger(positive)&&!Number.isSafeInteger(positive))return undefined;
  return -positive;
}
export function lowerNativeSignedNumbers(ir: any){
  if(!["script","module"].includes(ir?.module?.sourceKind)||Object.hasOwn(ir.module,"tsTrivia"))return ir;
  function lower(n: any): any {
    if(!objectNode(n))return n;
    const value=portableSignedNumber(n);
    if(value!==undefined)return {kind:"literal",type:"number",value};
    if(Array.isArray(n))return n.map(lower);
    return Object.fromEntries(Object.entries(n).map(([k,v])=>[k,lower(v)]));
  }
  return lower(ir);
}

