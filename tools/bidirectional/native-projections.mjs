// LIRA-159: mechanical ownership of native projection classifications.
// These are independent capabilities, not a general "native" flag. In
// particular a raw-writer guard is not a checked candidate, text coverage,
// portable keyword decision, inferred fact, or constructor-safety proof.
// Keep this module dependency-free; consumers own their validation and errors.
const objectNode = n => !!n && typeof n === "object";
const callableExpressions = ["ts.native_callable", "ts.generator_expression", "ts.yield", "ts.iife", "ts.iife_chain", "ts.await"];
const groupedDeclarations = ["ts.variable_group", "ts.nested_function"];
const exactStatements = [...groupedDeclarations, "ts.native_expression_statement", "ts.namespace", "ts.lexical_block", "ts.switch", "ts.for_in", "ts.do_while", "ts.for_await_of", "ts.destructuring_assign"];
const exactExpressions = ["ts.regex_literal", "ts.bigint_literal", "ts.instantiation", "ts.template", "ts.unary_plus", "ts.void", "ts.comma", ...callableExpressions];
const inferenceStatements = [...exactStatements, "ts.computed_member"];
const constructorStatements = [...groupedDeclarations, "ts.native_expression_statement"];
const nativeOperatorDefaults = ["ts.binary_operator", "ts.bitwise_not", "ts.unary_plus", "ts.template", "ts.assignment_expression", "ts.update_expression", "ts.delete"];

// Preserve recursive Object.values traversal and local short-circuiting.
// These are internal predicates over the existing JSON-shaped IR.
function contains(n, predicate) {
  return objectNode(n) && (predicate(n) || Object.values(n).some(v => contains(v, predicate)));
}

// T: special raw TypeScript guard and checked generated-source-map route.
export const isNativeExpressionProjection = n => objectNode(n) &&
  (exactExpressions.includes(n.kind) || (n.kind === "ts.binary_operator" && ["%", "**"].includes(n.operator)));
const computedProjection = n => n.op === "ts.computed_member" || Object.hasOwn(n, "nativeComputedText");
const computedTypeProjection = n => n.kind === "ts.computed_property_signature";
const asyncGeneratorProjection = n => Object.hasOwn(n, "nativeAsyncGeneratorText");
const generatorProjection = n => Object.hasOwn(n, "nativeGeneratorText") || asyncGeneratorProjection(n);
// A direct compiler minus applied to a numeric token differs from the
// shared unary operation on a parenthesized operand. Keep the token spelling
// as data; do not encode a negative JS number (negative zero is not JSON).
export const isNativeSignedLiteral=n=>objectNode(n)&&["ts.signed_number_literal","ts.signed_bigint_literal"].includes(n.kind);
export const hasNativeSignedLiteral=n=>contains(n,isNativeSignedLiteral);
export const signedLiteralReadMode=Symbol("checked native signed literal reader");
// LIRA-274: a canonical ordinary default clause uses the existing native IR
// shape without typeOnly. Old checked documents retain their opaque imports.
export const runtimeDefaultImportReadMode=Symbol("checked native runtime default import reader");
const runtimeDefaultShape=v=>v.op==="import"&&v.style==="default"&&!Object.hasOwn(v,"typeOnly");
const hasRuntimeDefaultImport=n=>contains(n,v=>runtimeDefaultShape(v)&&v.items?.length===1);
// LIRA-276: a separate read lane prevents old opaque mixed clauses from
// changing merely because their saved document already holds a plain default.
export const mixedRuntimeDefaultImportReadMode=Symbol("checked native mixed runtime default import reader");
const identifierToken=name=>typeof name==="string"&&/^[A-Za-z_$][\w$]*$/.test(name);
// LIRA-289: native default identity remains separate from the local name.
export const nativeDefaultFunctionReadMode=Symbol("checked native default function reader");
const defaultFunctionProjection=n=>Object.hasOwn(n,"nativeDefaultFunctionText");
export function isNativeDefaultFunctionShape(n){
  const ref=x=>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const number=x=>objectNode(x)&&Object.keys(x).length===3&&x.kind==="literal"&&x.type==="number"&&typeof x.value==="number"&&Number.isFinite(x.value);
  const p=n.params?.[0],r=n.body?.[0],v=r?.value;
  if(n.op!=="define"||n.kind!=="function"||Object.keys(n).length!==8||!identifierToken(n.name)||
    !objectNode(n.modifiers)||Object.keys(n.modifiers).length!==1||n.modifiers.export!==true||
    typeof n.nativeDefaultFunctionText!=="string"||!n.nativeDefaultFunctionText.trim()||!Array.isArray(n.params)||n.params.length!==1||
    !objectNode(p)||Object.keys(p).length!==2||!identifierToken(p.name)||p.type!=="number"||
    !["number",null].includes(n.returns)||!Array.isArray(n.body)||n.body.length!==1||!objectNode(r)||Object.keys(r).length!==2||r.op!=="return")return false;
  const own=x=>ref(x)&&x.name===p.name;
  return own(v)||number(v)||objectNode(v)&&(
    v.kind==="binary"&&Object.keys(v).length===4&&v.op==="+"&&own(v.left)&&number(v.right)||
    v.kind==="ts.grouped_binary"&&Object.keys(v).length===5&&v.operator==="+"&&own(v.left)&&number(v.right)&&typeof v.text==="string"||
    v.kind==="call"&&Object.keys(v).length===3&&ref(v.callee)&&v.callee.name!==p.name&&v.callee.name!==n.name&&
    Array.isArray(v.args)&&v.args.length===1&&own(v.args[0]));
}
export const hasNativeDefaultFunction=n=>contains(n,isNativeDefaultFunctionShape);

// LIRA-290: a separate default class lane retains the real native declaration.
export const nativeDefaultClassReadMode=Symbol("checked native default class reader");
const defaultClassProjection=n=>Object.hasOwn(n,"nativeDefaultClassText");
export function isNativeDefaultClassShape(n){
  const exact=(v,k)=>objectNode(v)&&Object.keys(v).length===k;
  const empty=v=>exact(v,0);
  const own=(v,name)=>exact(v,2)&&v.kind==="ref"&&v.name===name;
  if(!exact(n,8)||n.op!=="define"||n.kind!=="class"||!identifierToken(n.name)||
    !exact(n.modifiers,1)||n.modifiers.export!==true||n.extends!==null||!Array.isArray(n.implements)||n.implements.length||
    typeof n.nativeDefaultClassText!=="string"||!n.nativeDefaultClassText.trim()||!Array.isArray(n.members)||n.members.length!==3)return false;
  const [f,c,m]=n.members,p=c?.params?.[0],w=c?.body?.[0],r=m?.body?.[0];
  const member=v=>exact(v,2)&&v.kind==="member"&&Array.isArray(v.parts)&&v.parts.length===2&&v.parts[0]==="this"&&v.parts[1]===f.name;
  if(!exact(f,5)||f.op!=="define"||f.kind!=="property"||!identifierToken(f.name)||!empty(f.modifiers)||f.type!=="number"||
    !exact(c,6)||c.op!=="define"||c.kind!=="constructor"||c.name!=="constructor"||!empty(c.modifiers)||!Array.isArray(c.params)||c.params.length!==1||
    !exact(p,2)||!identifierToken(p.name)||p.type!=="number"||!Array.isArray(c.body)||c.body.length!==1||!exact(w,3)||w.op!=="set"||!member(w.target)||
    !exact(m,7)||m.op!=="define"||m.kind!=="method"||!identifierToken(m.name)||m.name===f.name||!empty(m.modifiers)||!Array.isArray(m.params)||m.params.length||
    m.returns!=="number"||!Array.isArray(m.body)||m.body.length!==1||!exact(r,2)||r.op!=="return"||!member(r.value))return false;
  const v=w.value;
  return own(v,p.name)||exact(v,3)&&v.kind==="call"&&exact(v.callee,2)&&v.callee.kind==="ref"&&identifierToken(v.callee.name)&&
    v.callee.name!==p.name&&v.callee.name!==n.name&&Array.isArray(v.args)&&v.args.length===1&&own(v.args[0],p.name);
}
export const hasNativeDefaultClass=n=>contains(n,isNativeDefaultClassShape);

// LIRA-291: a separate checked const generic reader preserves inference and old opaque documents.
export const nativeConstGenericReadMode=Symbol("checked native const generic reader");
const constGenericProjection=n=>Object.hasOwn(n,"nativeConstGenericText");
export function isNativeConstGenericShape(n){
  const exact=(v,k)=>objectNode(v)&&Object.keys(v).length===k;
  const t=n.typeParams?.[0],p=n.params?.[0],r=n.body?.[0],v=r?.value,b=n.typeBounds?.[0];
  const bounded=Object.hasOwn(n,"typeBounds");
  if(!exact(n,bounded?10:9)||n.op!=="define"||n.kind!=="function"||!identifierToken(n.name)||
    !exact(n.modifiers,1)||n.modifiers.export!==true||typeof n.nativeConstGenericText!=="string"||!n.nativeConstGenericText.trim()||
    !Array.isArray(n.typeParams)||n.typeParams.length!==1||!identifierToken(t)||
    !Array.isArray(n.params)||n.params.length!==1||!exact(p,2)||!identifierToken(p.name)||p.name===n.name||t===n.name||t===p.name||p.type!==t||n.returns!==t||
    !Array.isArray(n.body)||n.body.length!==1||!exact(r,2)||r.op!=="return")return false;
  if(bounded&&(!Array.isArray(n.typeBounds)||n.typeBounds.length!==1||!exact(b,1)||!exact(b.constraint,2)||b.constraint.kind!=="ts.readonly"||b.constraint.element!=="string"))return false;
  const own=x=>exact(x,2)&&x.kind==="ref"&&x.name===p.name;
  return own(v)||exact(v,3)&&v.kind==="call"&&exact(v.callee,2)&&v.callee.kind==="ref"&&identifierToken(v.callee.name)&&
    v.callee.name!==p.name&&v.callee.name!==n.name&&Array.isArray(v.args)&&v.args.length===1&&own(v.args[0]);
}
export const hasNativeConstGeneric=n=>contains(n,isNativeConstGenericShape);

// LIRA-295: bare generic value specialization is distinct from a generic call
// and from historical opaque, parenthesized checked documents.
export const nativeInstantiationReadMode=Symbol("checked native instantiation reader");
export function isNativeInstantiationShape(n){
  return objectNode(n)&&Object.keys(n).length===4&&n.kind==="ts.instantiation"&&
    objectNode(n.target)&&Object.keys(n.target).length===2&&n.target.kind==="ref"&&identifierToken(n.target.name)&&
    ["number","string"].includes(n.typeArg)&&typeof n.text==="string"&&n.text.trim().length>0;
}
export const hasNativeInstantiation=n=>contains(n,isNativeInstantiationShape);

// The class retains its runtime base name; only this exact native type argument
// shape enables the independent checked reader lane. Old opaque classes stay opaque.
export const nativeClassExtendsReadMode=Symbol("checked native generic class extends reader");
export function isNativeClassExtendsShape(v){
  const h=v.nativeExtends;
  return v.op==="define"&&v.kind==="class"&&identifierToken(v.name)&&identifierToken(v.extends)&&
    v.name!==v.extends&&Array.isArray(v.typeParams)&&v.typeParams.length===1&&identifierToken(v.typeParams[0])&&
    ![v.name,v.extends].includes(v.typeParams[0])&&!Object.hasOwn(v,"typeBounds")&&
    Array.isArray(v.implements)&&v.implements.length===0&&objectNode(h)&&Object.keys(h).length===3&&
    h.kind==="ts.generic"&&h.name===v.extends&&Array.isArray(h.args)&&h.args.length===1&&h.args[0]===v.typeParams[0];
}
export const hasNativeClassExtends=n=>contains(n,isNativeClassExtendsShape);
// The independent implements mode never follows the extends mode: older
// checked documents may already have nativeExtends plus an opaque class.
export const nativeClassImplementsReadMode=Symbol("checked native generic class implements reader");
export function isNativeClassImplementsShape(v){
  const h=Array.isArray(v.nativeImplements)&&v.nativeImplements.length===1?v.nativeImplements[0]:null;
  return v.op==="define"&&v.kind==="class"&&v.extends===null&&!Object.hasOwn(v,"nativeExtends")&&
    identifierToken(v.name)&&Array.isArray(v.implements)&&v.implements.length===1&&identifierToken(v.implements[0])&&
    v.name!==v.implements[0]&&Array.isArray(v.typeParams)&&v.typeParams.length===1&&identifierToken(v.typeParams[0])&&
    ![v.name,v.implements[0]].includes(v.typeParams[0])&&!Object.hasOwn(v,"typeBounds")&&
    objectNode(h)&&Object.keys(h).length===3&&h.kind==="ts.generic"&&h.name===v.implements[0]&&
    Array.isArray(h.args)&&h.args.length===1&&h.args[0]===v.typeParams[0];
}
export const hasNativeClassImplements=n=>contains(n,isNativeClassImplementsShape);

// LIRA-281: an explicit unknown annotation is native-only. Its read lane
// must not upgrade previously opaque catches merely because other types exist.
export const nativeUnknownCatchReadMode=Symbol("checked native unknown catch reader");
function isNativeTypedCatchShape(v,kind){
  const c=v.catch,t=c?.type;
  return v.op==="try"&&objectNode(c)&&Object.keys(c).length===3&&
    identifierToken(c.name)&&Array.isArray(c.body)&&objectNode(t)&&
    Object.keys(t).length===1&&t.kind===kind;
}
export const isNativeUnknownCatchShape=v=>isNativeTypedCatchShape(v,"ts.unknown");
export const hasNativeUnknownCatch=n=>contains(n,isNativeUnknownCatchShape);
// LIRA-282: independent any lane; historical unknown+opaque any must replay.
export const nativeAnyCatchReadMode=Symbol("checked native any catch reader");
export const isNativeAnyCatchShape=v=>isNativeTypedCatchShape(v,"ts.any");
export const hasNativeAnyCatch=n=>contains(n,isNativeAnyCatchShape);

// LIRA-318: independent native catch pattern lane. Keep historical checked
// opaque catch documents in their original mode, never synthesize a name.
export const nativeCatchPatternReadMode=Symbol("checked native catch pattern reader");
const catchPattern=v=>v.op==="try"&&objectNode(v.catch)&&Object.hasOwn(v.catch,"pattern");
export const hasNativeCatchPattern=ir=>contains(ir,catchPattern);
export function isNativeCatchPatternShape(v) {
  const c=v.catch,p=c?.pattern,e=p?.elements?.[0],t=e?.target,s=v.body?.[0],r=c?.body?.[0];
  const exact=(x,keys)=>objectNode(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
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
function isNativeSwitchShape(v,labelType,member=false){
  const block=v.caseBlock,selector=v.selector;
  const ref=x=>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const memberSelector=objectNode(selector)&&Object.keys(selector).length===2&&selector.kind==="member"&&Array.isArray(selector.parts)&&selector.parts.length===2&&identifierToken(selector.parts[0])&&typeof selector.parts[1]==="string"&&selector.parts[1].length>0;
  const directSelector=ref(selector)||objectNode(selector)&&Object.keys(selector).length===3&&selector.kind==="call"&&ref(selector.callee)&&Array.isArray(selector.args)&&selector.args.length===0;
  if(v.op!=="ts.switch"||Object.keys(v).length!==4||typeof v.text!=="string"||!v.text.trim()||
     !(member?memberSelector:directSelector)||
     !objectNode(block)||Object.keys(block).length!==1||!Array.isArray(block.clauses)||!block.clauses.length)return false;
  const seen=new Set();let defaultSeen=false;
  return block.clauses.every(c=>{
    if(!objectNode(c)||!Array.isArray(c.body)||!c.body.every((s,i)=>objectNode(s)&&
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
export const hasNativeNumericSwitch=n=>contains(n,v=>isNativeSwitchShape(v,"number"));
export const hasNativeStringSwitch=n=>contains(n,v=>isNativeSwitchShape(v,"string"));
export const hasNativeMemberSwitch=n=>contains(n,v=>isNativeSwitchShape(v,"number",true)||isNativeSwitchShape(v,"string",true));
export const hasNativeSwitch=n=>hasNativeNumericSwitch(n)||hasNativeStringSwitch(n)||hasNativeMemberSwitch(n);
// LIRA-286: native retained const for-in is independent of for-of and switches.
export const nativeForInReadMode=Symbol("checked native retained for-in reader");
function isNativeForInShape(n){
  const ref=x=>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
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
export const hasNativeForIn=n=>contains(n,isNativeForInShape);
// LIRA-288: independent retained async iteration read mode.
export const nativeForAwaitReadMode=Symbol("checked native retained for-await-of reader");
function isNativeForAwaitShape(n){
  const ref=x=>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const binding=n.binding,iterable=n.iterable,stmt=n.body?.[0];
  if(n.op!=="ts.for_await_of"||Object.keys(n).length!==6||n.mode!=="const"||
    !objectNode(binding)||Object.keys(binding).length!==1||!identifierToken(binding.name)||!ref(iterable)||
    binding.name===iterable.name||typeof n.text!=="string"||!n.text.trim()||!Array.isArray(n.body)||n.body.length!==1||!objectNode(stmt))return false;
  const awaited=stmt.op==="await",call=awaited?stmt.value:stmt;
  return (!awaited||Object.keys(stmt).length===2)&&objectNode(call)&&Object.keys(call).length===3&&
    (awaited?call.kind==="call":call.op==="call")&&ref(call.callee)&&![binding.name,iterable.name].includes(call.callee.name)&&
    Array.isArray(call.args)&&call.args.length===1&&ref(call.args[0])&&call.args[0].name===binding.name;
}
export const hasNativeForAwait=n=>contains(n,isNativeForAwaitShape);
// LIRA-287: exact body-first retained loop, independent of all older modes.
export const nativeDoWhileReadMode=Symbol("checked native retained do-while reader");
function isNativeDoWhileShape(n){
  const ref=x=>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const number=(x,v)=>objectNode(x)&&Object.keys(x).length===3&&x.kind==="literal"&&x.type==="number"&&x.value===v;
  const call=(x,args)=>objectNode(x)&&Object.keys(x).length===3&&x.op==="call"&&ref(x.callee)&&Array.isArray(x.args)&&x.args.length===args;
  if(n.op!=="ts.do_while"||Object.keys(n).length!==4||typeof n.text!=="string"||!n.text.trim()||!Array.isArray(n.body))return false;
  const c=n.condition,a=n.body[0],u=n.body[1];
  if(n.body.length===1)return call(a,0)&&
    (ref(c)&&c.name!==a.callee.name||objectNode(c)&&Object.keys(c).length===3&&c.kind==="call"&&ref(c.callee)&&c.callee.name!==a.callee.name&&Array.isArray(c.args)&&!c.args.length);
  return n.body.length===2&&call(a,1)&&ref(a.args[0])&&a.callee.name!==a.args[0].name&&
    objectNode(u)&&Object.keys(u).length===4&&u.op==="update"&&u.operator==="-"&&ref(u.target)&&u.target.name===a.args[0].name&&number(u.value,1)&&
    objectNode(c)&&Object.keys(c).length===4&&c.kind==="binary"&&c.op===">"&&ref(c.left)&&c.left.name===u.target.name&&number(c.right,0);
}
export const hasNativeDoWhile=n=>contains(n,isNativeDoWhileShape);
// LIRA-297: explicitly retained async generator shape; historical opaque
// generators do not acquire this reader merely because a sync one is present.
export const nativeAsyncGeneratorReadMode=Symbol("checked native retained async generator reader");
export function isNativeAsyncGeneratorShape(n){
  const exact=(v,k)=>objectNode(v)&&Object.keys(v).length===k;
  const ref=x=>exact(x,2)&&x.kind==="ref"&&identifierToken(x.name);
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
  const own=x=>ref(x)&&x.name===p.name;
  if(own(e))return true;
  const c=e?.expr;
  return exact(e,3)&&e.kind==="ts.await"&&typeof e.text==="string"&&!!e.text.trim()&&
    exact(c,3)&&c.kind==="call"&&ref(c.callee)&&![n.name,p.name].includes(c.callee.name)&&
    Array.isArray(c.args)&&c.args.length===1&&own(c.args[0]);
}
export const hasNativeAsyncGenerator=n=>contains(n,isNativeAsyncGeneratorShape);

// LIRA-296: exact checked assignment-pattern lane, never a declaration.
export const nativeDestructuringAssignReadMode=Symbol("checked native retained destructuring assignment reader");
function isNativeDestructuringAssignShape(n){
  const ref=x=>objectNode(x)&&Object.keys(x).length===2&&x.kind==="ref"&&identifierToken(x.name);
  const two=x=>Array.isArray(x)&&x.length===2;
  const p=n.pattern,v=n.value;
  if(n.op!=="ts.destructuring_assign"||Object.keys(n).length!==4||typeof n.text!=="string"||!n.text.trim()||
    !objectNode(p)||Object.keys(p).length!==2)return false;
  if(p.kind==="array"){
    const t=p.targets;
    return two(t)&&t.every(ref)&&t[0].name!==t[1].name&&objectNode(v)&&Object.keys(v).length===2&&v.kind==="list"&&
      two(v.elements)&&v.elements.every(ref)&&v.elements[0].name!==v.elements[1].name&&
      v.elements.every(e=>t.some(x=>x.name===e.name));
  }
  const f=p.fields;
  return p.kind==="object"&&two(f)&&f.every(x=>objectNode(x)&&Object.keys(x).length===3&&
    identifierToken(x.key)&&ref(x.target)&&typeof x.shorthand==="boolean"&&(!x.shorthand||x.key===x.target.name))&&
    f[0].key!==f[1].key&&f[0].target.name!==f[1].target.name&&f[0].shorthand===f[1].shorthand&&
    ref(v)&&f.every(x=>x.target.name!==v.name);
}
export const hasNativeDestructuringAssign=n=>contains(n,isNativeDestructuringAssignShape);





export function isMixedRuntimeDefaultImportShape(v){
  if(!runtimeDefaultShape(v)||!Array.isArray(v.items)||v.items.length!==2)return false;
  const [a,b]=v.items;
  return !!a&&!!b&&a.name==="default"&&identifierToken(a.alias)&&!Object.hasOwn(a,"typeOnly")&&
    identifierToken(b.name)&&b.name!==a.alias&&b.alias===null&&b.typeOnly===true;
}
// Shared syntactic profile for the reader and the legacy compiler measurement.
// This neither resolves the module nor proves its default export.
function canonicalRuntimeDefaultClause(ts,n){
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
export function ordinaryRuntimeDefaultImport(ts,n){
  return !n.importClause?.namedBindings&&canonicalRuntimeDefaultClause(ts,n);
}
export function mixedRuntimeDefaultImport(ts,n){
  if(!canonicalRuntimeDefaultClause(ts,n))return false;
  const c=n.importClause,b=c.namedBindings;
  if(!b||!ts.isNamedImports(b)||b.elements.length!==1||b.elements.hasTrailingComma)return false;
  const e=b.elements[0],name=e.name;
  return e.isTypeOnly===true&&!e.propertyName&&ts.isIdentifier(name)&&
    name.getText()===name.text&&identifierToken(name.text)&&name.text!==c.name.text;
}
function hasUnexpectedImportDiagnostics(n,diagnostics){
  const m=n.moduleSpecifier,file=n.getSourceFile();
  return diagnostics.some(d=>d.start<n.end&&n.getStart(file)<d.end&&!([2307,2792].includes(d.code)&&d.start===m.getStart(file)&&d.end===m.end));
}
export function provedMixedRuntimeDefaultImport(ts,n,checker,diagnostics){
  if(!mixedRuntimeDefaultImport(ts,n))return false;
  const c=n.importClause,e=c.namedBindings.elements[0];
  const owns=(name,owner)=>{
    const local=checker.getSymbolAtLocation(name);
    return !!(local?.flags&ts.SymbolFlags.Alias)&&local.declarations?.length===1&&local.declarations[0]===owner;
  };
  return owns(c.name,c)&&owns(e.name,e)&&!hasUnexpectedImportDiagnostics(n,diagnostics);
}
export function provedRuntimeDefaultImport(ts,n,checker,diagnostics){
  if(!ordinaryRuntimeDefaultImport(ts,n))return false;
  const c=n.importClause,local=checker.getSymbolAtLocation(c.name);
  return local?.declarations?.length===1&&local.declarations[0]===c&&!hasUnexpectedImportDiagnostics(n,diagnostics);
}

// A default native reprint writes a signed literal as (-2) in every position.
// Reading that group back at the root of a for clause is enabled for new
// source and for documents that hold such a clause. Earlier documents keep an
// authored grouped clause as opaque loop text (GitHub #112).
export const signedClauseReadMode=Symbol("checked native signed for clause reader");
const signedForClause=n=>n.op==="ts.for"&&[n.condition,...[n.init,n.update].flatMap(c=>Array.isArray(c)?c.flatMap(x=>[x?.init,x?.value]):[])].some(isNativeSignedLiteral);
// Only existing portable negative number literals with a finite, nonzero
// binary64 value and a proved simple numeric token can cross this bridge.
// No source evaluation, negative-zero normalization, legacy-octal guessing
// or bigint conversion. The full native checked reimport precedes lowering.
const signedDigits="[0-9](?:_?[0-9])*";
const signedDecimal=new RegExp("^(?:(?:0|[1-9](?:_?[0-9])*)(?:\\.(?:"+signedDigits+")?)?|\\."+signedDigits+")(?:[eE][+-]?"+signedDigits+")?$");
const signedRadix=/^(?:0[xX][0-9a-fA-F](?:_?[0-9a-fA-F])*|0[bB][01](?:_?[01])*|0[oO][0-7](?:_?[0-7])*)$/;
const exactFields=(n,fields)=>objectNode(n)&&!Array.isArray(n)&&Object.keys(n).length===fields.length&&fields.every(k=>Object.hasOwn(n,k));
export function portableSignedNumber(n){
  if(n?.kind!=="ts.signed_number_literal"||!exactFields(n,["kind","operator","operand","text"])||n.operator!=="-"||!exactFields(n.operand,["text"]))return undefined;
  const token=n.operand.text;
  if(typeof token!=="string"||(!signedDecimal.test(token)&&!signedRadix.test(token))||typeof n.text!=="string"||!n.text.startsWith("-")||n.text.slice(1).trimStart()!==token)return undefined;
  const positive=Number(token.replaceAll("_",""));
  if(!Number.isFinite(positive)||positive<=0||Number.isInteger(positive)&&!Number.isSafeInteger(positive))return undefined;
  return -positive;
}
export function lowerNativeSignedNumbers(ir){
  if(!["script","module"].includes(ir?.module?.sourceKind)||Object.hasOwn(ir.module,"tsTrivia"))return ir;
  function lower(n){
    if(!objectNode(n))return n;
    const value=portableSignedNumber(n);
    if(value!==undefined)return {kind:"literal",type:"number",value};
    if(Array.isArray(n))return n.map(lower);
    return Object.fromEntries(Object.entries(n).map(([k,v])=>[k,lower(v)]));
  }
  return lower(ir);
}

export const isStrictGroupedExpression = n => objectNode(n) && ["ts.grouped_binary","ts.grouped_unary","ts.grouped_conditional","ts.expression_group"].includes(n.kind);
export const isRawTemplateMetadata=n=>objectNode(n)&&n.kind==="ts.template"&&Object.hasOwn(n,"rawTokens");
export const hasRawTemplateMetadata=n=>contains(n,isRawTemplateMetadata);
export const isBareReturnedArrowMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareReturnedArrow");
export const hasBareReturnedArrowMetadata=n=>contains(n,isBareReturnedArrowMetadata);
export const isUnbracedThenMetadata=n=>objectNode(n)&&Object.hasOwn(n,"unbracedThen");
export const hasUnbracedThenMetadata=n=>contains(n,isUnbracedThenMetadata);
export const isBareAssignmentRhsMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareAssignmentRhs");
export const hasBareAssignmentRhsMetadata=n=>contains(n,isBareAssignmentRhsMetadata);
export const isBareArrowArgumentMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareArrowArgument");
export const hasBareArrowArgumentMetadata=n=>contains(n,isBareArrowArgumentMetadata);
export const hasBareOverloadCallMetadata=n=>contains(n,v=>isUnbracedThenMetadata(v)&&v.then?.[0]?.op==="ts.expression"&&isBareArrowArgumentMetadata(v.then[0].value?.args?.[0]));
export const isDirectElseChildMetadata=n=>objectNode(n)&&Object.hasOwn(n,"directElseChild");
export const hasDirectElseChildMetadata=n=>contains(n,isDirectElseChildMetadata);
export const isDirectElseIfMetadata=n=>objectNode(n)&&Object.hasOwn(n,"directElseIf");
export const hasDirectElseIfMetadata=n=>contains(n,isDirectElseIfMetadata);
export const isDirectElseIfArmsMetadata=n=>objectNode(n)&&(Object.hasOwn(n,"bareElseIfThen")||Object.hasOwn(n,"bareElseIfFinalElse"));
export const hasDirectElseIfArmsMetadata=n=>contains(n,isDirectElseIfArmsMetadata);
// Old unmarked native instanceof values may have extraneous text/operator
// fields in the literal capability vocabulary. They retain the prior lane;
// only a new own marker requests new checked data validation, and only its
// actual true native shape classifies the private writer capability.
export const isBarePredicateInstanceofMetadata=n=>objectNode(n)&&Object.hasOwn(n,"barePredicateInstanceof");
export const hasBarePredicateInstanceofMetadata=n=>contains(n,isBarePredicateInstanceofMetadata);
const isBarePredicateInstanceofProjection=n=>isBarePredicateInstanceofMetadata(n)&&n.kind==="ts.instanceof"&&n.barePredicateInstanceof===true;
export const isBareOverloadGuardConditionMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareOverloadGuardCondition");
export const isBareOverloadGuardThenMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareOverloadGuardThen");
export const hasOverloadGuardMetadata=n=>contains(n,v=>isBareOverloadGuardThenMetadata(v)||isBareOverloadGuardConditionMetadata(v));
const isOverloadGuardProjection=n=>isBareOverloadGuardConditionMetadata(n)&&n.kind==="unary"&&n.bareOverloadGuardCondition===true||isBareOverloadGuardThenMetadata(n)&&n.op==="if"&&n.bareOverloadGuardThen===true;
export const isEachArrowMetadata=n=>objectNode(n)&&(Object.hasOwn(n,"bareEachArrowArgument")||Object.hasOwn(n,"bareEachArrowParameter"));
export const hasEachArrowMetadata=n=>contains(n,isEachArrowMetadata);
const isEachArrowProjection=n=>isEachArrowMetadata(n)&&n.kind==="lambda"&&(n.bareEachArrowArgument===true||n.bareEachArrowParameter===true);
export const isBareBooleanGuardConditionMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareBooleanGuardCondition");
export const isBareBooleanGuardThenMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareBooleanGuardThen");
export const hasBooleanGuardMetadata=n=>contains(n,v=>isBareBooleanGuardConditionMetadata(v)||isBareBooleanGuardThenMetadata(v));
const isBooleanGuardProjection=n=>isBareBooleanGuardConditionMetadata(n)&&n.kind==="binary"&&n.bareBooleanGuardCondition===true||isBareBooleanGuardThenMetadata(n)&&n.op==="if"&&n.bareBooleanGuardThen===true;
export const isCompoundBooleanReturnMetadata=n=>objectNode(n)&&Object.hasOwn(n,"compoundBooleanReturn");
export const hasCompoundBooleanReturnMetadata=n=>contains(n,isCompoundBooleanReturnMetadata);
const isCompoundBooleanReturnProjection=n=>isCompoundBooleanReturnMetadata(n)&&n.op==="return"&&n.compoundBooleanReturn===true;
export const isComparatorArrowMetadata=n=>objectNode(n)&&(Object.hasOwn(n,"bareComparatorArrowArgument")||Object.hasOwn(n,"bareComparatorUnaryOperand"));
export const hasComparatorArrowMetadata=n=>contains(n,isComparatorArrowMetadata);
const isComparatorArrowProjection=n=>isComparatorArrowMetadata(n)&&n.kind==="lambda"&&(n.bareComparatorArrowArgument===true||n.bareComparatorUnaryOperand===true);
const objectPredicateArrowFlags=["bareObjectPredicateArrowInitializer","bareObjectPredicateArrowBody","bareObjectPredicateArrowLeft","bareObjectPredicateArrowRight"];
export const isObjectPredicateArrowMetadata=n=>objectNode(n)&&objectPredicateArrowFlags.some(k=>Object.hasOwn(n,k));
export const hasObjectPredicateArrowMetadata=n=>contains(n,isObjectPredicateArrowMetadata);
const isObjectPredicateArrowProjection=n=>isObjectPredicateArrowMetadata(n)&&n.kind==="lambda"&&objectPredicateArrowFlags.some(k=>n[k]===true);
export const isOrdinaryExpressionArrowMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareOrdinaryExpressionArrowInitializer");
export const hasOrdinaryExpressionArrowMetadata=n=>contains(n,isOrdinaryExpressionArrowMetadata);
const isOrdinaryExpressionArrowProjection=n=>isOrdinaryExpressionArrowMetadata(n)&&n.kind==="lambda"&&n.bareOrdinaryExpressionArrowInitializer===true;
export const isOrdinaryBlockArrowMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareOrdinaryBlockArrowInitializer");
export const hasOrdinaryBlockArrowMetadata=n=>contains(n,isOrdinaryBlockArrowMetadata);
const isOrdinaryBlockArrowProjection=n=>isOrdinaryBlockArrowMetadata(n)&&n.kind==="lambda"&&n.bareOrdinaryBlockArrowInitializer===true;
export const isObjectRecordArrowMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareObjectRecordArrowInitializer");
export const hasObjectRecordArrowMetadata=n=>contains(n,isObjectRecordArrowMetadata);
const isObjectRecordArrowProjection=n=>isObjectRecordArrowMetadata(n)&&n.kind==="lambda"&&n.bareObjectRecordArrowInitializer===true;
const genericConditionalReturnFlags=["bareGenericConditionalReturn","bareGenericConditionalComparison","bareGenericConditionalFirstNullish","bareGenericConditionalSecondNullish"];
export const isGenericConditionalReturnMetadata=n=>objectNode(n)&&genericConditionalReturnFlags.some(k=>Object.hasOwn(n,k));
export const hasGenericConditionalReturnMetadata=n=>contains(n,isGenericConditionalReturnMetadata);
const isGenericConditionalReturnProjection=n=>isGenericConditionalReturnMetadata(n)&&n.op==="return"&&genericConditionalReturnFlags.some(k=>n[k]===true);
const restValidatorArrowFlags=["bareRestValidatorInitializer","bareRestValidatorCondition","bareRestValidatorUnaryOperand","bareRestValidatorComparison"];
export const isRestValidatorArrowMetadata=n=>objectNode(n)&&restValidatorArrowFlags.some(k=>Object.hasOwn(n,k));
export const hasRestValidatorArrowMetadata=n=>contains(n,isRestValidatorArrowMetadata);
const isRestValidatorArrowProjection=n=>isRestValidatorArrowMetadata(n)&&n.kind==="lambda"&&restValidatorArrowFlags.some(k=>n[k]===true);
export const isTypedDefaultBlockArrowMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareTypedDefaultBlockArrowInitializer");
export const hasTypedDefaultBlockArrowMetadata=n=>contains(n,isTypedDefaultBlockArrowMetadata);
const isTypedDefaultBlockArrowProjection=n=>isTypedDefaultBlockArrowMetadata(n)&&n.kind==="lambda"&&n.bareTypedDefaultBlockArrowInitializer===true;
export const isConstructorAssertionArgumentMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareConstructorAssertionArgument");
export const hasConstructorAssertionArgumentMetadata=n=>contains(n,isConstructorAssertionArgumentMetadata);
const isConstructorAssertionArgumentProjection=n=>isConstructorAssertionArgumentMetadata(n)&&n.kind==="ts.as"&&n.bareConstructorAssertionArgument===true;
export const isBlockInstanceofInitializerMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareTypedDefaultBlockInstanceofInitializer");
export const hasBlockInstanceofInitializerMetadata=n=>contains(n,isBlockInstanceofInitializerMetadata);
const isBlockInstanceofInitializerProjection=n=>isBlockInstanceofInitializerMetadata(n)&&n.kind==="ts.instanceof"&&n.bareTypedDefaultBlockInstanceofInitializer===true;
export const isBlockCompoundConditionMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareTypedDefaultBlockConditionGroup");
export const hasBlockCompoundConditionMetadata=n=>contains(n,isBlockCompoundConditionMetadata);
const isBlockCompoundConditionProjection=n=>isBlockCompoundConditionMetadata(n)&&n.kind==="binary"&&n.bareTypedDefaultBlockConditionGroup===true;
export const isGenericRestBlockArrowMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareGenericRestBlockArrowInitializer");
export const hasGenericRestBlockArrowMetadata=n=>contains(n,isGenericRestBlockArrowMetadata);
const isGenericRestBlockArrowProjection=n=>isGenericRestBlockArrowMetadata(n)&&n.kind==="lambda"&&n.bareGenericRestBlockArrowInitializer===true;
export const isGenericRestBlockUnaryOperandMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareGenericRestBlockUnaryOperand");
export const hasGenericRestBlockUnaryOperandMetadata=n=>contains(n,isGenericRestBlockUnaryOperandMetadata);
const isGenericRestBlockUnaryOperandProjection=n=>isGenericRestBlockUnaryOperandMetadata(n)&&n.kind==="unary"&&n.bareGenericRestBlockUnaryOperand===true;
export const isGenericRestBlockAndConditionMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareGenericRestBlockAndCondition");
export const isGenericRestBlockInOperandMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareGenericRestBlockInOperand");
export const hasGenericRestBlockCompoundConditionMetadata=n=>contains(n,x=>isGenericRestBlockAndConditionMetadata(x)||isGenericRestBlockInOperandMetadata(x));
const isGenericRestBlockCompoundConditionProjection=n=>isGenericRestBlockAndConditionMetadata(n)&&n.kind==="binary"&&n.bareGenericRestBlockAndCondition===true||isGenericRestBlockInOperandMetadata(n)&&n.kind==="ts.in"&&n.bareGenericRestBlockInOperand===true;
export const isBareBitwiseSelfAssignmentRhsMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareBitwiseSelfAssignmentRhs");
export const hasBareBitwiseSelfAssignmentRhsMetadata=n=>contains(n,isBareBitwiseSelfAssignmentRhsMetadata);
export const isBareBitwiseInitializerMetadata=n=>objectNode(n)&&Object.hasOwn(n,"bareBitwiseInitializer");
export const hasBareBitwiseInitializerMetadata=n=>contains(n,isBareBitwiseInitializerMetadata);
const typedReceiver = n => n.kind === "ts.this_parameter";
export const hasTypedReceiver = ir => contains(ir, typedReceiver);
const sideEffectImport = n => n.op === "ts.side_effect_import";
export const hasSideEffectImport = ir => contains(ir, sideEffectImport);
export const sideEffectImportReadMode = Symbol("checked side-effect import reader");
const checkedProjection = n => sideEffectImport(n) || typedReceiver(n) || isBareBitwiseSelfAssignmentRhsMetadata(n) || isBareBitwiseInitializerMetadata(n) || isOrdinaryBlockArrowProjection(n) || isOrdinaryExpressionArrowProjection(n) || isDirectElseChildMetadata(n) || isGenericRestBlockCompoundConditionProjection(n) || isGenericRestBlockUnaryOperandProjection(n) || isGenericRestBlockArrowProjection(n) || isBlockCompoundConditionProjection(n) || isBlockInstanceofInitializerProjection(n) || isConstructorAssertionArgumentProjection(n) || isTypedDefaultBlockArrowProjection(n) || isRestValidatorArrowProjection(n) || isGenericConditionalReturnProjection(n) || isObjectRecordArrowProjection(n) || isObjectPredicateArrowProjection(n) || isComparatorArrowProjection(n) || isCompoundBooleanReturnProjection(n) || isBooleanGuardProjection(n) || isEachArrowProjection(n) || isOverloadGuardProjection(n) || isBarePredicateInstanceofProjection(n) || isDirectElseIfArmsMetadata(n) || isDirectElseIfMetadata(n) || isBareArrowArgumentMetadata(n) || isBareReturnedArrowMetadata(n) || isUnbracedThenMetadata(n) || isBareAssignmentRhsMetadata(n) || exactStatements.includes(n.op) || generatorProjection(n) || defaultFunctionProjection(n) || defaultClassProjection(n) || constGenericProjection(n) || Object.hasOwn(n, "tsTrivia") || computedProjection(n) || computedTypeProjection(n) || isNativeExpressionProjection(n) || isStrictGroupedExpression(n) || isNativeSignedLiteral(n);
export const hasNativeDeclarationProjection = n => contains(n, checkedProjection);

// P: additional raw Python guards. The actual portable keyword policy and
// imported-source refusal are separate; not every T node needs this guard.
const asyncProjection = n => n.op === "ts.destructuring_assign" || n.op === "ts.for_await_of" || n.op === "ts.do_while" || n.op === "ts.for_in" || n.op === "ts.switch" || n.op === "ts.switch_break" || n.op === "ts.lexical_block" || n.op === "ts.native_expression_statement" || n.op === "ts.namespace" || generatorProjection(n) || defaultFunctionProjection(n) || defaultClassProjection(n) || constGenericProjection(n) || n.kind==="ts.instantiation" || callableExpressions.includes(n.kind);
export const hasNativePythonProjection = ir => hasNativeRegex(ir) || hasNativeBigint(ir) || hasNativeCatchPattern(ir) || hasSideEffectImport(ir) || hasNativeComma(ir) || hasNativeVoid(ir) || hasTypedReceiver(ir) || Object.hasOwn(ir.module ?? {}, "tsTrivia") || contains(ir, computedProjection) || contains(ir, computedTypeProjection) || contains(ir, asyncProjection) || contains(ir, isStrictGroupedExpression) || hasNativeSignedLiteral(ir) || hasBareReturnedArrowMetadata(ir) || hasUnbracedThenMetadata(ir) || hasBareAssignmentRhsMetadata(ir) || hasBareArrowArgumentMetadata(ir) || hasDirectElseChildMetadata(ir) || hasDirectElseIfMetadata(ir) || hasDirectElseIfArmsMetadata(ir) || contains(ir,isBarePredicateInstanceofProjection) || contains(ir,isOverloadGuardProjection) || contains(ir,isEachArrowProjection) || contains(ir,isBooleanGuardProjection) || contains(ir,isCompoundBooleanReturnProjection) || contains(ir,isComparatorArrowProjection) || contains(ir,isObjectPredicateArrowProjection) || contains(ir,isOrdinaryBlockArrowProjection) || contains(ir,isOrdinaryExpressionArrowProjection) || contains(ir,isObjectRecordArrowProjection) || contains(ir,isGenericConditionalReturnProjection) || contains(ir,isRestValidatorArrowProjection) || contains(ir,isTypedDefaultBlockArrowProjection) || contains(ir,isConstructorAssertionArgumentProjection) || contains(ir,isBlockInstanceofInitializerProjection) || contains(ir,isBlockCompoundConditionProjection) || contains(ir,isGenericRestBlockArrowProjection) || contains(ir,isGenericRestBlockUnaryOperandProjection) || contains(ir,isGenericRestBlockCompoundConditionProjection);

// A checked candidate is narrower than the broad malformed-field guards.
// The checked index alone validates the text and reparses the entire result.
// A computed member has no independent candidate: its containing class does.
export function nativeCandidateDescriptor(n) {
  if (objectNode(n) && sideEffectImport(n))
    return { form: "op", field: "text", syntax: "ImportDeclaration", error: "Missing side-effect import spelling" };
  if (objectNode(n) && typedReceiver(n))
    return { form: "kind", field: "text", syntax: "Parameter", error: "Missing typed receiver spelling" };
  if (!objectNode(n)) return undefined;
  if (n.op === "define" && n.kind === "class" && defaultClassProjection(n))
    return { form: "op", field: "nativeDefaultClassText", syntax: "ClassDeclaration", error: "Missing native default class spelling" };
  if (n.op === "define" && n.kind === "class" && Object.hasOwn(n, "nativeComputedText"))
    return { form: "op", field: "nativeComputedText", syntax: "ClassDeclaration", error: "Missing native class spelling" };
  if (n.op === "define" && n.kind === "function" && constGenericProjection(n))
    return { form: "op", field: "nativeConstGenericText", syntax: "FunctionDeclaration", error: "Missing native const generic spelling" };
  if (n.op === "define" && n.kind === "function" && defaultFunctionProjection(n))
    return { form: "op", field: "nativeDefaultFunctionText", syntax: "FunctionDeclaration", error: "Missing native default function spelling" };
  if (n.op === "define" && n.kind === "function" && asyncGeneratorProjection(n))
    return { form: "op", field: "nativeAsyncGeneratorText", syntax: "FunctionDeclaration", error: "Missing native async generator spelling" };
  if (n.op === "define" && n.kind === "function" && generatorProjection(n))
    return { form: "op", field: "nativeGeneratorText", syntax: "FunctionDeclaration", error: "Missing native generator spelling" };
  if (n.op === "ts.lexical_block") return { form: "op", field: "text", syntax: "Block", error: "Missing native lexical block spelling" };
  if (n.op === "ts.switch") return { form: "op", field: "text", syntax: "SwitchStatement", error: "Missing native switch spelling" };
  if (n.op === "ts.for_await_of") return { form: "op", field: "text", syntax: "ForOfStatement", error: "Missing native for-await-of spelling" };
  if (n.op === "ts.destructuring_assign") return { form: "op", field: "text", syntax: "ExpressionStatement", error: "Missing native destructuring assignment spelling" };
  if (n.op === "ts.for_in") return { form: "op", field: "text", syntax: "ForInStatement", error: "Missing native for-in spelling" };
  if (n.op === "ts.do_while") return { form: "op", field: "text", syntax: "DoStatement", error: "Missing native do-while spelling" };
  if (n.op === "ts.namespace") return { form: "op", field: "text", syntax: "ModuleDeclaration", error: "Missing native namespace spelling" };
  if (n.op === "ts.native_expression_statement") return { form: "op", field: "text", syntax: "ExpressionStatement", error: "Missing native statement spelling" };
  if (groupedDeclarations.includes(n.op))
    return { form: "op", field: "text", syntax: n.op === "ts.variable_group" ? "VariableStatement" : "FunctionDeclaration", error: "Missing native declaration spelling" };
  if (computedTypeProjection(n)) return {form:"kind",field:"text",syntax:"PropertySignature",error:"Missing native computed type member spelling"};
  if (isNativeExpressionProjection(n)) {
    const syntax = n.kind === "ts.comma" ? "BinaryExpression.CommaToken" : n.kind === "ts.void" ? "VoidExpression" : n.kind === "ts.instantiation" ? "ExpressionWithTypeArguments" : n.kind === "ts.template" ? "TemplateExpression" : n.kind === "ts.unary_plus" ? "PrefixUnaryExpression"
      : n.kind === "ts.native_callable" ? (n.form === "arrow" ? "ArrowFunction" : "FunctionExpression")
      : n.kind === "ts.await" ? "AwaitExpression" : n.kind === "ts.yield" ? "YieldExpression"
      : n.kind === "ts.generator_expression" ? "FunctionExpression" : ["ts.iife", "ts.iife_chain"].includes(n.kind) ? "CallExpression" : "BinaryExpression";
    return { form: "kind", field: "text", syntax, error: "Missing native expression spelling" };
  }
  return undefined;
}

// C: existing exact-cover text eligibility only. The strict trivia collector
// still proves actual source span equality, real token identity and coverage.
// Older operators/spread spellings intentionally do not gain coverage here.
export function retainedNativeText(n) {
  if (!objectNode(n)) return undefined;
  if ((n.op === "opaque" || n.kind === "opaque") && n.language === "ts") return n.text;
  if (n.op === "define" && n.kind === "class") return defaultClassProjection(n)?n.nativeDefaultClassText:n.nativeComputedText;
  if (n.op === "define" && n.kind === "function") return constGenericProjection(n)?n.nativeConstGenericText:defaultFunctionProjection(n)?n.nativeDefaultFunctionText:asyncGeneratorProjection(n)?n.nativeAsyncGeneratorText:n.nativeGeneratorText;
  if (exactStatements.includes(n.op) || computedTypeProjection(n) || isNativeExpressionProjection(n)) return n.text;
  return undefined;
}

// I: whole-unit shared expression-type inference suppression, not syntactic
// operations/lexical fact ownership. A real computed class has a member child.
export const hasNativeInferenceProjection = n => contains(n, v =>
  inferenceStatements.includes(v.op) || v.kind==="ts.instantiation" || callableExpressions.includes(v.kind) || generatorProjection(v));

// D/V: reviewed parameter-property constructor boundaries, independent of
// each other and of T, P, C and I. The V predicate is applied to defaults only.
export const hasNativeConstructorProjection = n => contains(n, v =>
  constructorStatements.includes(v.op) || callableExpressions.includes(v.kind) || generatorProjection(v));
export const hasNativeConstructorOperatorDefault = n => contains(n, v =>
  nativeOperatorDefaults.includes(v.kind) || v.op === "ts.operator_statement");

// LIRA-192: internal, compiler-free profile selection for strict checked
// reimports. The public source input still has only sourceTrivia: preserve.
// A v3 document without this marker must continue to use its original reader.
export const strictBinderProfile = "function-binders-v1";
export const strictBinderReadMode = Symbol("checked native function binder reader");
export const strictConstructorBinderProfile = "parameter-property-nested-binders-v1";
export const strictConstructorBinderReadMode = Symbol("checked native constructor parameter-property binder reader");
export const strictNestedCallbackBinderProfile = "nested-ordinary-callback-binders-v1";
export const strictNestedCallbackBinderReadMode = Symbol("checked native nested ordinary callback binder reader");
// Historical v2/v3 units kept the receiver opaque. Select one mode for
// the whole document so a partially upgraded eligible unit fails equality.
export const typedReceiverReadMode = Symbol("checked typed receiver reader");
// Old v2/v3 positive bigint literal returns stayed opaque. Select the
// exact checked mode independently, never from an individual edited child.
export const nativeBigintReadMode = Symbol("checked native positive bigint reader");
export const hasNativeBigint = ir => contains(ir, n => n.kind === "ts.bigint_literal");
export const bigintToken = text => typeof text === "string" && text.trim() === text && /^(?:0|[1-9](?:_?[0-9])*|0[xX][0-9a-fA-F](?:_?[0-9a-fA-F])*|0[bB][01](?:_?[01])*|0[oO][0-7](?:_?[0-7])*)n$/.test(text);
// The regex lane is independently selected for checked historical replay.
// This dependency-free guard only frames the token; the actual TypeScript
// compiler validates the regex grammar and flag semantics on full reimport.
export const nativeRegexReadMode = Symbol("checked native regex literal reader");
export const hasNativeRegex = ir => contains(ir, n => n.kind === "ts.regex_literal");
export function regexToken(text) {
  if(typeof text!=="string"||text[0]!=="/"||/[\r\n\u2028\u2029]/.test(text))return null;
  let inClass=false;
  for(let i=1;i<text.length;i++){
    const c=text[i];
    if(c==="\\"){if(++i===text.length)return null;continue;}
    if(c==="["&&!inClass){inClass=true;continue;}
    if(c==="]"&&inClass){inClass=false;continue;}
    if(c==="/"&&!inClass){
      const pattern=text.slice(1,i),flags=text.slice(i+1);
      if(!pattern||pattern[0]==="*"||!/^[dgimsuy]*$/.test(flags)||new Set(flags).size!==flags.length)return null;
      return {pattern,flags};
    }
  }
  return null;
}
// Old v2/v3 units kept void opaque, even at otherwise eligible sites.
// Replay one projection mode for the entire unit, never per edited child.
export const nativeCommaReadMode = Symbol("checked native comma reader");
export const hasNativeComma = ir => contains(ir, n => n.kind === "ts.comma");
export const nativeVoidReadMode = Symbol("checked native void reader");
export const hasNativeVoid = ir => contains(ir, n => n.kind === "ts.void");
export function checkedTypeScriptReaderOptions(ir,base=false) {
  const options={externals:!!ir.module.externals,[runtimeDefaultImportReadMode]:hasRuntimeDefaultImport(ir),[mixedRuntimeDefaultImportReadMode]:contains(ir,isMixedRuntimeDefaultImportShape),[nativeClassExtendsReadMode]:hasNativeClassExtends(ir),[nativeClassImplementsReadMode]:hasNativeClassImplements(ir),[nativeUnknownCatchReadMode]:hasNativeUnknownCatch(ir),[nativeAnyCatchReadMode]:hasNativeAnyCatch(ir),[nativeSwitchReadMode]:hasNativeNumericSwitch(ir),[nativeStringSwitchReadMode]:hasNativeStringSwitch(ir),[nativeMemberSwitchReadMode]:hasNativeMemberSwitch(ir),[nativeForInReadMode]:hasNativeForIn(ir),[nativeDoWhileReadMode]:hasNativeDoWhile(ir),[nativeForAwaitReadMode]:hasNativeForAwait(ir),[nativeDefaultFunctionReadMode]:hasNativeDefaultFunction(ir),[nativeDefaultClassReadMode]:hasNativeDefaultClass(ir),[nativeConstGenericReadMode]:hasNativeConstGeneric(ir),[nativeInstantiationReadMode]:hasNativeInstantiation(ir),[nativeDestructuringAssignReadMode]:hasNativeDestructuringAssign(ir),[nativeAsyncGeneratorReadMode]:hasNativeAsyncGenerator(ir),[signedLiteralReadMode]:hasNativeSignedLiteral(ir),[signedClauseReadMode]:!Object.hasOwn(ir.module,"tsTrivia")&&contains(ir,signedForClause)};
  options[typedReceiverReadMode] = hasTypedReceiver(ir);
  options[nativeVoidReadMode] = hasNativeVoid(ir);
  options[nativeCommaReadMode] = hasNativeComma(ir);
  options[nativeBigintReadMode] = hasNativeBigint(ir);
  options[nativeRegexReadMode] = hasNativeRegex(ir);
  options[nativeCatchPatternReadMode] = hasNativeCatchPattern(ir);
  // Earlier checked documents retained bare imports as opaque statements.
  options[sideEffectImportReadMode] = hasSideEffectImport(ir);
  if(Object.hasOwn(ir.module,"tsTrivia")){
    options[strictBinderReadMode]=ir.module.tsTrivia?.typeSyntax===strictBinderProfile;
    options[strictConstructorBinderReadMode]=ir.module.tsTrivia?.constructorBinderSyntax===strictConstructorBinderProfile;
    options[strictNestedCallbackBinderReadMode]=ir.module.tsTrivia?.nestedCallbackBinderSyntax===strictNestedCallbackBinderProfile;
    options[strictExpressionReadMode]=[strictExpressionProfile,strictDefaultExpressionProfile].includes(ir.module.tsTrivia?.exprSyntax);
    options[strictTopLevelBinaryInitializerReadMode]=ir.module.tsTrivia?.topLevelBinaryInitializerSyntax===strictTopLevelBinaryInitializerProfile;
    options[strictTopLevelConditionalInitializerReadMode]=ir.module.tsTrivia?.topLevelConditionalInitializerSyntax===strictTopLevelConditionalInitializerProfile;
    options[strictTopLevelUnaryInitializerReadMode]=ir.module.tsTrivia?.topLevelUnaryInitializerSyntax===strictTopLevelUnaryInitializerProfile;
    options[strictRawTemplateReadMode]=ir.module.tsTrivia?.rawTemplateSyntax===strictRawTemplateProfile;
    options[strictDefaultExpressionReadMode]=ir.module.tsTrivia?.exprSyntax===strictDefaultExpressionProfile;
    options[strictBareReturnedArrowReadMode]=ir.module.tsTrivia?.returnArrowSyntax===strictBareReturnedArrowProfile;
    options[strictReturnedArrowConditionalReadMode]=ir.module.tsTrivia?.returnedArrowConditionalSyntax===strictReturnedArrowConditionalProfile;
    options[strictUnbracedThenReadMode]=ir.module.tsTrivia?.ifBodySyntax===strictUnbracedThenProfile;
    options[strictOverloadConditionReadMode]=ir.module.tsTrivia?.overloadConditionSyntax===strictOverloadConditionProfile;
    options[strictOverloadReturnReadMode]=ir.module.tsTrivia?.overloadReturnSyntax===strictOverloadReturnProfile;
    options[strictOverloadAssignmentReadMode]=ir.module.tsTrivia?.overloadAssignmentSyntax===strictOverloadAssignmentProfile;
    options[strictOverloadArrowArgumentReadMode]=ir.module.tsTrivia?.overloadArrowArgumentSyntax===strictOverloadArrowArgumentProfile;
    options[strictOverloadConditionSuffixReadMode]=ir.module.tsTrivia?.overloadConditionSuffixSyntax===strictOverloadConditionSuffixProfile;
    options[strictOverloadBareCallReadMode]=ir.module.tsTrivia?.overloadBareCallSyntax===strictOverloadBareCallProfile;
    options[strictOverloadBareCallHeadReadMode]=ir.module.tsTrivia?.overloadBareCallHeadSyntax===strictOverloadBareCallHeadProfile;
    options[strictDirectElseChildReadMode]=ir.module.tsTrivia?.elseChildSyntax===strictDirectElseChildProfile;
    options[strictCleanComparatorChainReadMode]=ir.module.tsTrivia?.cleanComparatorChainSyntax===strictCleanComparatorChainProfile;
    options[strictReturnedListGroupingReadMode]=ir.module.tsTrivia?.returnedListGroupingSyntax===strictReturnedListGroupingProfile;
    options[strictArrayLengthElseReadMode]=ir.module.tsTrivia?.arrayLengthElseSyntax===strictArrayLengthElseProfile;
    options[strictGenericForOfComparatorReadMode]=ir.module.tsTrivia?.genericForOfComparatorSyntax===strictGenericForOfComparatorProfile;
    options[strictDirectElseComparatorReadMode]=ir.module.tsTrivia?.elseComparatorSyntax===strictDirectElseComparatorProfile;
    options[strictDirectElseChainReadMode]=ir.module.tsTrivia?.elseChainSyntax===strictDirectElseChainProfile;
    options[strictDirectElseIfReadMode]=ir.module.tsTrivia?.elseIfSyntax===strictDirectElseIfProfile;
    options[strictDirectElseIfArmsReadMode]=ir.module.tsTrivia?.directElseIfArmsSyntax===strictDirectElseIfArmsProfile;
    options[strictPredicateInstanceofReadMode]=ir.module.tsTrivia?.predicateInstanceofSyntax===strictPredicateInstanceofProfile;
    options[strictOverloadGuardReadMode]=ir.module.tsTrivia?.overloadGuardSyntax===strictOverloadGuardProfile;
    options[strictEachArrowReadMode]=ir.module.tsTrivia?.eachArrowSyntax===strictEachArrowProfile;
    options[strictBooleanGuardReadMode]=ir.module.tsTrivia?.booleanGuardSyntax===strictBooleanGuardProfile;
    options[strictCompoundBooleanReturnReadMode]=ir.module.tsTrivia?.compoundBooleanReturnSyntax===strictCompoundBooleanReturnProfile;
    options[strictBareBitwiseSelfAssignmentReadMode]=ir.module.tsTrivia?.bareBitwiseSelfAssignmentSyntax===strictBareBitwiseSelfAssignmentProfile;
    options[strictBareBitwiseInitializerReadMode]=ir.module.tsTrivia?.bareBitwiseInitializerSyntax===strictBareBitwiseInitializerProfile;
    options[strictInclusiveWhileReadMode]=ir.module.tsTrivia?.inclusiveWhileSyntax===strictInclusiveWhileProfile;
    options[strictWhileConditionReadMode]=ir.module.tsTrivia?.whileConditionSyntax===strictWhileConditionProfile;
    options[strictComparatorArrowReadMode]=ir.module.tsTrivia?.comparatorArrowSyntax===strictComparatorArrowProfile;
    options[strictObjectPredicateArrowReadMode]=ir.module.tsTrivia?.objectPredicateArrowSyntax===strictObjectPredicateArrowProfile;
    options[strictOrdinaryExpressionArrowReadMode]=ir.module.tsTrivia?.ordinaryExpressionArrowSyntax===strictOrdinaryExpressionArrowProfile;
    options[strictLexicalBlockReadMode]=ir.module.tsTrivia?.lexicalBlockSyntax===strictLexicalBlockProfile;
    options[strictOrdinaryBlockArrowReadMode]=ir.module.tsTrivia?.ordinaryBlockArrowSyntax===strictOrdinaryBlockArrowProfile;
    options[strictOrdinaryExpressionArrowBodyReadMode]=ir.module.tsTrivia?.ordinaryExpressionArrowBodySyntax===strictOrdinaryExpressionArrowBodyProfile;
    options[strictObjectRecordArrowReadMode]=ir.module.tsTrivia?.objectRecordArrowSyntax===strictObjectRecordArrowProfile;
    options[strictGenericRestBlockCompoundConditionReadMode]=ir.module.tsTrivia?.genericRestBlockCompoundConditionSyntax===strictGenericRestBlockCompoundConditionProfile;
    options[strictGenericRestBlockUnaryOperandReadMode]=ir.module.tsTrivia?.genericRestBlockUnaryOperandSyntax===strictGenericRestBlockUnaryOperandProfile;
    options[strictGenericRestBlockArrowReadMode]=ir.module.tsTrivia?.genericRestBlockArrowSyntax===strictGenericRestBlockArrowProfile;
    options[strictBlockCompoundConditionReadMode]=ir.module.tsTrivia?.blockCompoundConditionSyntax===strictBlockCompoundConditionProfile;
    options[strictBlockInstanceofInitializerReadMode]=ir.module.tsTrivia?.blockInstanceofInitializerSyntax===strictBlockInstanceofInitializerProfile;
    options[strictConstructorAssertionArgumentReadMode]=ir.module.tsTrivia?.constructorAssertionArgumentSyntax===strictConstructorAssertionArgumentProfile;
    options[strictTypedDefaultBlockArrowReadMode]=ir.module.tsTrivia?.typedDefaultBlockArrowSyntax===strictTypedDefaultBlockArrowProfile;
    options[strictRestValidatorArrowReadMode]=ir.module.tsTrivia?.restValidatorArrowSyntax===strictRestValidatorArrowProfile;
    options[strictGenericConditionalReturnReadMode]=ir.module.tsTrivia?.genericConditionalReturnSyntax===strictGenericConditionalReturnProfile;
    if(!base)options.sourceTrivia="preserve";
  }
  return options;
}

// The checked writer may emit these exact expressions without adding its
// usual opaque-expression parentheses. Only the private in-process candidate
// is branded; JSON shape and caller-provided syntax strings cannot opt in.
const strictExpressionCandidates=new WeakSet();
export function strictExpressionCandidate(text) {
  if(typeof text!=="string"||!text.trim())throw Error("Missing native grouped expression spelling");
  const candidate={kind:"opaque",language:"ts",syntax:"StrictGroupedExpression",text};
  strictExpressionCandidates.add(candidate);return candidate;
}
export const isStrictExpressionCandidate=n=>objectNode(n)&&strictExpressionCandidates.has(n);
export const strictExpressionProfile="authored-groups-v1";
export const strictExpressionReadMode=Symbol("checked native expression grouping reader");
export const strictTopLevelBinaryInitializerProfile="direct-top-level-binary-initializer-v1";
export const strictTopLevelBinaryInitializerReadMode=Symbol("checked top-level binary initializer grouping reader");
export const strictTopLevelConditionalInitializerProfile="direct-top-level-conditional-initializer-v1";
export const strictTopLevelConditionalInitializerReadMode=Symbol("checked top-level conditional initializer grouping reader");
export const strictTopLevelUnaryInitializerProfile="direct-top-level-unary-initializer-v1";
export const strictTopLevelUnaryInitializerReadMode=Symbol("checked top-level unary initializer grouping reader");
export const strictRawTemplateProfile="direct-top-level-raw-template-v1";
export const strictRawTemplateReadMode=Symbol("checked native raw template token reader");

// LIRA-194: prior v1 expression documents must not newly admit defaults.
export const strictDefaultExpressionProfile="authored-groups-defaults-v2";
export const strictDefaultExpressionReadMode=Symbol("checked native parameter default grouping reader");


// LIRA-222: a bare direct returned block arrow has no expression wrapper.
// Only the private checked statement candidate can request that spelling.
// Metadata remains on the semantic return, not on the structured lambda.
export const strictBareReturnedArrowProfile="bare-returned-block-arrow-v1";
export const strictBareReturnedArrowReadMode=Symbol("checked bare returned block arrow");
const bareReturnedArrowCandidates=new WeakSet();
export function strictBareReturnedArrowCandidate(value){
  if(!exactFields(value,["op","value","bareReturnedArrow"])||value.op!=="return"||value.bareReturnedArrow!==true||value.value?.kind!=="lambda"||value.value.receiver!=="lexical"||!Array.isArray(value.value.body)||Object.hasOwn(value.value,"expression")||Object.hasOwn(value.value,"typeParams"))throw Error("Invalid strict bare returned block arrow");
  const candidate={op:"return",value:value.value};
  bareReturnedArrowCandidates.add(candidate);return candidate;
}
export const isStrictBareReturnedArrowCandidate=n=>objectNode(n)&&bareReturnedArrowCandidates.has(n);


// LIRA-223: separate strict-only direct returned arrow conditional sites.
// Earlier expression and returned-arrow markers do not enable these sites.
export const strictReturnedArrowConditionalProfile="direct-conditional-sites-v1";
export const strictReturnedArrowConditionalReadMode=Symbol("checked direct returned arrow conditional sites");

// LIRA-215: overload implementation conditions are independent of old
// singleton expression profiles, including explicit grouped v3 documents.
export const strictOverloadConditionProfile="direct-overload-if-conditions-v1";
export const strictOverloadConditionReadMode=Symbol("checked direct overload implementation if conditions");

// LIRA-226: a separate formal-return branch under the independently
// checked overload condition. Older condition and then modes alone never
// request this new statement context.
export const strictOverloadReturnProfile="direct-overload-unbraced-return-v1";
export const strictOverloadReturnReadMode=Symbol("checked direct overload bare formal return");
// LIRA-227: only the marked outer RHS of a checked direct member set in
// the proven overload condition owner may bypass the ordinary wrapper.
export const strictOverloadAssignmentProfile="direct-overload-member-chain-v1";
export const strictOverloadAssignmentReadMode=Symbol("checked direct overload member-chain RHS");
export function strictBareAssignmentRhsCandidate(value){
  if(!exactFields(value,["kind","operator","target","right","text","bareAssignmentRhs"])||value.kind!=="ts.assignment_expression"||value.operator!=="="||value.bareAssignmentRhs!==true||value.target?.kind!=="member")throw Error("Invalid strict bare assignment RHS");
  return strictExpressionCandidate(value.text);
}


// LIRA-225: an exact no-else IfStatement with one supported direct then.
// This private brand preserves the statement shape, not arbitrary braces.
export const strictUnbracedThenProfile="unbraced-then-v1";
export const strictUnbracedThenReadMode=Symbol("checked native unbraced then statement");
const unbracedThenCandidates=new WeakSet();
export function strictUnbracedThenCandidate(value){
  const child=value?.then?.[0];
  // LIRA-230: only the already privately branded arrow argument of the
  // exact library invoke may use the existing bare then writer. A generic
  // strict expression candidate or arbitrary invoke is not sufficient.
  const call=child?.value,receiver=call?.receiver,bareCall=child?.op==="ts.expression"&&exactFields(child,["op","value"])&&value.condition?.kind==="ref"&&call?.kind==="invoke"&&exactFields(call,["kind","receiver","name","args"])&&call.name==="forEach"&&call.args?.length===1&&bareArrowArgumentCandidates.has(call.args[0])&&receiver?.kind==="call"&&exactFields(receiver,["kind","callee","args"])&&receiver.callee?.kind==="member"&&receiver.callee.parts?.length===2&&receiver.callee.parts[0]==="Object"&&receiver.callee.parts[1]==="entries"&&receiver.args?.length===1&&receiver.args[0]?.kind==="ref";
  if(!exactFields(value,["op","condition","then","else","unbracedThen"])||value.op!=="if"||value.unbracedThen!==true||!value.condition||value.else!==null||!Array.isArray(value.then)||value.then.length!==1||!(child?.op==="return"&&child.value!=null||child?.op==="set"&&child.target?.kind==="index"&&child.value?.kind==="record"||bareCall))throw Error("Invalid strict unbraced then statement");
  const candidate={op:"if",condition:value.condition,then:value.then,else:null};
  unbracedThenCandidates.add(candidate);return candidate;
}
export const isStrictUnbracedThenCandidate=n=>objectNode(n)&&unbracedThenCandidates.has(n);

// LIRA-228: a proved direct bare lexical array-binding callback argument.
// Only checked reimport may request this narrowly branded arrow spelling.
export const strictOverloadArrowArgumentProfile="direct-overload-array-arrow-argument-v1";
export const strictOverloadArrowArgumentReadMode=Symbol("checked direct overload array arrow argument");
const bareArrowArgumentCandidates=new WeakSet();
export function strictBareArrowArgumentCandidate(value){
  if(!exactFields(value,["kind","receiver","params","returns","expression","bareArrowArgument","text"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareArrowArgument!==true||value.returns!==null||value.params?.length!==1||value.params[0]?.kind!=="ts.binding_parameter"||value.expression?.kind!=="call")throw Error("Invalid strict bare arrow argument");
  const candidate=strictExpressionCandidate(value.text);bareArrowArgumentCandidates.add(candidate);return candidate;
}

// LIRA-229: independent checked ordinary scalar condition suffix trivia.
// Earlier overload condition/assignment documents do not activate it.
export const strictOverloadConditionSuffixProfile="direct-overload-condition-suffix-v1";
export const strictOverloadConditionSuffixReadMode=Symbol("checked direct overload condition suffix trivia");

// LIRA-230: independent mode for the exact direct bare callback call then.
// Previous braced argument and unbraced return/set modes cannot admit it.
export const strictOverloadBareCallProfile="direct-overload-unbraced-arrow-call-v1";
export const strictOverloadBareCallReadMode=Symbol("checked direct overload bare callback call");

// LIRA-231: independent checked standalone ordinary line-comment head gap
// of the exact LIRA-230 bare callback call.
export const strictOverloadBareCallHeadProfile="direct-overload-bare-call-head-v1";
export const strictOverloadBareCallHeadReadMode=Symbol("checked direct overload bare call head trivia");

// STMT-02 packet 1: a distinct structure-only candidate. The existing
// specialized directElseIf lane and all ordinary else Blocks remain untouched.
export const strictDirectElseChildProfile="direct-else-child-v1";
export const strictDirectElseChildReadMode=Symbol("checked direct else child ownership");
// Consecutive direct edges are a separate profile, not an extension of the
// historical single-edge reader. Candidates still use the same private brand.
export const strictCleanComparatorChainProfile="clean-comparator-chain-v1";
export const strictCleanComparatorChainReadMode=Symbol("checked clean comparator chain reader");
export const strictReturnedListGroupingProfile="returned-list-slice-index-groups-v1";
export const strictReturnedListGroupingReadMode=Symbol("checked returned list grouping family");
export const strictArrayLengthElseProfile="direct-else-generic-array-length-v1";
export const strictArrayLengthElseReadMode=Symbol("checked direct generic array length else");
export const strictGenericForOfComparatorProfile="direct-else-generic-for-of-comparator-v1";
export const strictGenericForOfComparatorReadMode=Symbol("checked direct generic for-of comparator");
export const strictDirectElseComparatorProfile="direct-else-own-numeric-comparator-v1";
export const strictDirectElseComparatorReadMode=Symbol("checked direct else own numeric comparator");
export const strictDirectElseChainProfile="direct-else-chain-v1";
export const strictDirectElseChainReadMode=Symbol("checked consecutive direct else children");
export const hasDirectElseChainMetadata=n=>contains(n,v=>v?.op==="if"&&v.directElseChild===true&&v.else?.length===1&&v.else[0]?.directElseChild===true);
export function strictDirectElseChildCandidate(value){
  const inner=value?.else?.[0];
  if(!exactFields(value,["op","condition","then","else","directElseChild"])||value.op!=="if"||value.directElseChild!==true||!value.condition||!Array.isArray(value.then)||value.else?.length!==1||!exactFields(inner,["op","condition","then","else"])||inner.op!=="if"||!inner.condition||!Array.isArray(inner.then)||inner.else!==null&&!Array.isArray(inner.else))throw Error("Invalid strict direct else child");
  const candidate={op:"if",condition:value.condition,then:value.then,else:value.else};
  directElseIfCandidates.add(candidate);return candidate;
}

// LIRA-232: checked exact direct else-if ownership, not a generic brace unwrap.
export const strictDirectElseIfProfile="direct-else-if-v1";
export const strictDirectElseIfReadMode=Symbol("checked direct else-if ownership");
const directElseIfCandidates=new WeakSet();
// LIRA-233: flags on the checked outer only. The inner final-else brand
// is created from that private outer candidate, never from public metadata.
export const strictDirectElseIfArmsProfile="direct-else-if-bare-arms-v1";
export const strictDirectElseIfArmsReadMode=Symbol("checked direct else-if bare arms");
const bareElseIfThenCandidates=new WeakSet(),bareElseIfFinalElseCandidates=new WeakSet();
export const isStrictBareElseIfThenCandidate=n=>objectNode(n)&&bareElseIfThenCandidates.has(n);
export const isStrictBareElseIfFinalElseCandidate=n=>objectNode(n)&&bareElseIfFinalElseCandidates.has(n);
export function strictDirectElseIfCandidate(value){
  const inner=value?.else?.[0];
  const bareThen=Object.hasOwn(value??{},"bareElseIfThen"),bareFinal=Object.hasOwn(value??{},"bareElseIfFinalElse");
  if(bareThen&&value.bareElseIfThen!==true||bareFinal&&value.bareElseIfFinalElse!==true||!exactFields(value,["op","condition","then","else","directElseIf",...(bareThen?["bareElseIfThen"]:[]),...(bareFinal?["bareElseIfFinalElse"]:[])])||value.op!=="if"||value.directElseIf!==true||!value.condition||value.then?.length!==1||value.then[0]?.op!=="call"||value.else?.length!==1||!exactFields(inner,["op","condition","then","else"])||inner.op!=="if"||!isStrictExpressionCandidate(inner.condition)||inner.then?.length!==1||inner.then[0]?.op!=="call"||inner.else?.length!==1||inner.else[0]?.op!=="set"||inner.else[0].target?.kind!=="index")throw Error("Invalid strict direct else-if");
  const candidate={op:"if",condition:value.condition,then:value.then,else:value.else};
  directElseIfCandidates.add(candidate);
  if(bareThen)bareElseIfThenCandidates.add(candidate);
  if(bareFinal)bareElseIfFinalElseCandidates.add(inner);
  return candidate;
}
export const isStrictDirectElseIfCandidate=n=>objectNode(n)&&directElseIfCandidates.has(n);

// LIRA-234: exact marked bare instanceof in one proved predicate return.
// The private grouped-expression projection writes its native spelling only
// after exact full-context compiler re-import, not general type-test syntax.
export const strictPredicateInstanceofProfile="direct-predicate-instanceof-v1";
export const strictPredicateInstanceofReadMode=Symbol("checked predicate return instanceof");
export function strictPredicateInstanceofCandidate(value){
  if(!exactFields(value,["kind","left","right","operator","text","barePredicateInstanceof"])||value.kind!=="ts.instanceof"||value.barePredicateInstanceof!==true||value.operator!=="instanceof"||typeof value.text!=="string"||!value.text.trim()||!exactFields(value.left,["kind","name"])||value.left.kind!=="ref"||typeof value.left.name!=="string"||!exactFields(value.right,["kind","name"])||value.right.kind!=="ref"||!["Map","Set"].includes(value.right.name))throw Error("Invalid strict predicate instanceof");
  return strictExpressionCandidate(value.text);
}

// LIRA-235: privately marked exact overload guard facets.
export const strictOverloadGuardProfile="direct-overload-guard-v1";
export const strictOverloadGuardReadMode=Symbol("checked direct overload guard");
const bareOverloadGuardConditions=new WeakSet();
export function strictOverloadGuardConditionCandidate(value){
  const c=value?.expr;
  if(!exactFields(value,["kind","op","expr","bareOverloadGuardCondition","operator","text"])||value.kind!=="unary"||value.op!=="not"||value.bareOverloadGuardCondition!==true||value.operator!=="!"||typeof value.text!=="string"||!value.text.trim()||!exactFields(c,["kind","callee","args"])||c.kind!=="call"||c.callee?.kind!=="ref"||c.args?.length!==1||c.args[0]?.kind!=="ref")throw Error("Invalid strict overload guard condition");
  const candidate=strictExpressionCandidate(value.text);bareOverloadGuardConditions.add(candidate);return candidate;
}
export function strictOverloadGuardThenCandidate(value){
  const c=value?.condition,child=value?.then?.[0];
  if(!exactFields(value,["op","condition","then","else","bareOverloadGuardThen"])||value.op!=="if"||value.bareOverloadGuardThen!==true||value.else!==null||value.then?.length!==1||!(bareOverloadGuardConditions.has(c)||c?.kind==="unary"&&c.op==="not"&&c.expr?.kind==="call")||!exactFields(child,["op","callee","args"])||child.op!=="call"||child.callee?.kind!=="ref"||child.args?.length!==2||child.args[0]?.kind!=="literal"||child.args[0].type!=="number"||child.args[1]?.kind!=="ref")throw Error("Invalid strict overload guard then");
  const candidate={op:"if",condition:c,then:value.then,else:null};unbracedThenCandidates.add(candidate);return candidate;
}

// LIRA-236: separate checked projection of direct each callback facets.
// The exact native arrow spelling is confined to its already modeled lambda.
export const strictEachArrowProfile="direct-each-arrow-v1";
export const strictEachArrowReadMode=Symbol("checked direct each arrow");
export function strictEachArrowCandidate(value){
  const block=Object.hasOwn(value,"body"),arg=Object.hasOwn(value,"bareEachArrowArgument"),param=Object.hasOwn(value,"bareEachArrowParameter");
  if(!exactFields(value,["kind","receiver","params","returns",block?"body":"expression","text","arrowToken",...(arg?["bareEachArrowArgument"]:[]),...(param?["bareEachArrowParameter"]:[])])||value.kind!=="lambda"||value.receiver!=="lexical"||value.returns!==null||(!arg&&!param)||arg&&value.bareEachArrowArgument!==true||param&&value.bareEachArrowParameter!==true||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>"||block&&value.params?.length!==1||!block&&(param||value.params?.length!==2))throw Error("Invalid strict each arrow");
  return strictExpressionCandidate(arg?value.text:"("+value.text+")");
}

// LIRA-237: exact direct ordinary boolean guard projections; no generic
// ASI or grouping rule. In particular do not insert a semicolon into the
// new bare-return lane, as that can activate an older strict reader.
export const strictBooleanGuardProfile="direct-boolean-guard-v1";
export const strictBooleanGuardReadMode=Symbol("checked direct ordinary boolean guard");
export function strictBooleanGuardConditionCandidate(value){
  const l=value?.left,r=value?.right;
  if(!exactFields(value,["kind","op","left","right","bareBooleanGuardCondition","operator","text"])||value.kind!=="binary"||value.op!=="or"||value.bareBooleanGuardCondition!==true||value.operator!=="||"||typeof value.text!=="string"||!value.text.trim()||!exactFields(l,["kind","op","expr","operator"])||l.kind!=="unary"||l.op!=="not"||l.operator!=="!"||l.expr?.kind!=="ref"||!exactFields(r,["kind","op","left","right","operator"])||r.kind!=="binary"||r.op!=="!="||r.operator!=="!=="||!exactFields(r.left,["kind","expr","operator"])||r.left.kind!=="ts.typeof"||r.left.operator!=="typeof"||r.left.expr?.kind!=="ref"||r.right?.kind!=="literal"||r.right.type!=="string"||r.right.value!=="object")throw Error("Invalid strict boolean guard condition");
  return strictExpressionCandidate(value.text);
}
export function strictBooleanGuardThenCandidate(value){
  const child=value?.then?.[0];
  if(!exactFields(value,["op","condition","then","else","bareBooleanGuardThen"])||value.op!=="if"||value.bareBooleanGuardThen!==true||value.else!==null||value.then?.length!==1||!isStrictExpressionCandidate(value.condition)||!exactFields(child,["op","value"])||child.op!=="return"||!exactFields(child.value,["kind","type","value"])||child.value.kind!=="literal"||child.value.type!=="boolean"||typeof child.value.value!=="boolean")throw Error("Invalid strict boolean guard then");
  const candidate={op:"if",condition:value.condition,then:[{op:"opaque",language:"ts",syntax:"ReturnStatement",text:"return "+String(child.value.value)}],else:null};
  unbracedThenCandidates.add(candidate);return candidate;
}

// LIRA-238: projection confined to exact checked final compound return.
export const strictCompoundBooleanReturnProfile="direct-compound-boolean-return-v1";
export const strictCompoundBooleanReturnReadMode=Symbol("checked direct compound boolean return");
export function strictCompoundBooleanReturnCandidate(value){
  if(!exactFields(value,["op","value","compoundBooleanReturn","text","groupOpen","groupClose"])||value.op!=="return"||value.compoundBooleanReturn!==true||value.value?.kind!=="binary"||!["and","or"].includes(value.value.op)||typeof value.text!=="string"||!value.text.startsWith("(")||!value.text.endsWith(")")||value.groupOpen!=="("||value.groupClose!==")")throw Error("Invalid strict compound boolean return");
  return {op:"return",value:strictExpressionCandidate(value.text)};
}

// LIRA-195: the existing checked grouped binary projection, used only
// by the independent, compiler-proved direct while condition profile.
export const strictWhileConditionProfile="direct-while-condition-v1";
export const strictWhileConditionReadMode=Symbol("checked direct while condition");
export const strictBareBitwiseSelfAssignmentProfile="direct-scalar-bitwise-self-assignment-v1";
export const strictBareBitwiseSelfAssignmentReadMode=Symbol("checked direct scalar bitwise self assignment");
export const strictBareBitwiseInitializerProfile="direct-inclusive-while-midpoint-v1";
export const strictBareBitwiseInitializerReadMode=Symbol("checked direct inclusive while midpoint initializer");
export const strictInclusiveWhileProfile="direct-inclusive-grouped-let-while-v1";
export const strictInclusiveWhileReadMode=Symbol("checked direct inclusive grouped-let while condition");
export const hasWhileConditionMetadata=(n,inclusive=false)=>contains(n,v=>objectNode(v)&&Object.hasOwn(v,"bareWhileCondition")&&(v.operator==="<=")===inclusive);

// LIRA-239: independent direct argument and unary operand facets, only
// the checked comparator callback site may use this spelling projection.
export const strictComparatorArrowProfile="direct-comparator-arrow-v1";
export const strictComparatorArrowReadMode=Symbol("checked direct comparator arrow");
export function strictComparatorArrowCandidate(value){
  const arg=Object.hasOwn(value,"bareComparatorArrowArgument"),operand=Object.hasOwn(value,"bareComparatorUnaryOperand"),body=value.expression;
  if(!exactFields(value,["kind","receiver","params","returns","expression","text","arrowToken",...(arg?["bareComparatorArrowArgument"]:[]),...(operand?["bareComparatorUnaryOperand"]:[])])||value.kind!=="lambda"||value.receiver!=="lexical"||value.returns!==null||value.params?.length!==2||(!arg&&!operand)||arg&&value.bareComparatorArrowArgument!==true||operand&&value.bareComparatorUnaryOperand!==true||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>"||!exactFields(body,["kind","op","expr",...(operand?["operator"]:[])])||body.kind!=="unary"||body.op!=="-"||operand&&body.operator!=="-"||body.expr?.kind!=="call"||body.expr.args?.length!==2)throw Error("Invalid strict comparator arrow");
  return strictExpressionCandidate(arg?value.text:"("+value.text+")");
}

// LIRA-240: preserve only the independently proved intrinsic predicate groups.
export const strictObjectPredicateArrowProfile="direct-object-predicate-arrow-v1";
export const strictObjectPredicateArrowReadMode=Symbol("checked direct object predicate arrow");
export function strictObjectPredicateArrowCandidate(value){
  const flags=objectPredicateArrowFlags.filter(k=>Object.hasOwn(value,k)),m=value.expression;
  if(!exactFields(value,["kind","receiver","params","returns","expression","text","arrowToken",...flags])||value.kind!=="lambda"||value.receiver!=="lexical"||value.params?.length!==1||value.params[0]?.type?.kind!=="ts.unknown"||value.returns?.kind!=="ts.predicate"||value.returns.parameter!==value.params[0].name||value.returns.type?.kind!=="ts.object"||!flags.length||flags.some(k=>value[k]!==true)||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>"||m?.kind!=="binary"||m.op!=="and"||m.operator!=="&&"||m.left?.kind!=="binary"||m.left.op!=="!="||m.left.operator!=="!=="||m.right?.kind!=="binary"||m.right.op!=="=="||m.right.operator!=="==="||m.right.left?.kind!=="ts.typeof"||m.right.left.operator!=="typeof")throw Error("Invalid strict object predicate arrow");
  return strictExpressionCandidate(value.bareObjectPredicateArrowInitializer?value.text:"("+value.text+")");
}

// LIRA-196: direct ordinary expression initializer, independently checked.
export const strictOrdinaryExpressionArrowProfile="direct-ordinary-expression-arrow-v1";
export const strictOrdinaryExpressionArrowReadMode=Symbol("checked direct ordinary expression arrow");
export const strictOrdinaryExpressionArrowBodyProfile="ordinary-expression-arrow-binary-body-v1";
export const strictOrdinaryExpressionArrowBodyReadMode=Symbol("checked ordinary expression arrow binary body");
const ordinaryExpressionArrowCandidates=new WeakSet();
export const isStrictOrdinaryExpressionArrowCandidate=n=>objectNode(n)&&ordinaryExpressionArrowCandidates.has(n);
export function strictOrdinaryExpressionArrowCandidate(value){
  if(!exactFields(value,["kind","receiver","params","returns","expression","bareOrdinaryExpressionArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.returns!==null||value.bareOrdinaryExpressionArrowInitializer!==true||!Array.isArray(value.params)||!value.params.every(p=>exactFields(p,["name","type"])&&typeof p.name==="string"&&p.type!=null)||(!["literal","ref","call","binary"].includes(value.expression?.kind)&&!isStrictExpressionCandidate(value.expression)))throw Error("Invalid strict ordinary expression arrow");
  const {bareOrdinaryExpressionArrowInitializer,...candidate}=value;
  ordinaryExpressionArrowCandidates.add(candidate);return candidate;
}

// LIRA-256: independently checked ordinary direct lexical block initializer.
export const strictLexicalBlockProfile="ordinary-standalone-lexical-block-v1";
export const strictLexicalBlockReadMode=Symbol("checked ordinary standalone lexical block");
export const hasLexicalBlockMetadata=n=>contains(n,v=>v.op==="ts.lexical_block");
export const strictOrdinaryBlockArrowProfile="direct-ordinary-block-arrow-v1";
export const strictOrdinaryBlockArrowReadMode=Symbol("checked direct ordinary block arrow");
const ordinaryBlockArrowCandidates=new WeakSet();
export const isStrictOrdinaryBlockArrowCandidate=n=>objectNode(n)&&ordinaryBlockArrowCandidates.has(n);
export function strictOrdinaryBlockArrowCandidate(value){
  if(!exactFields(value,["kind","receiver","params","returns","body","bareOrdinaryBlockArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareOrdinaryBlockArrowInitializer!==true||![null,"number","string","boolean","void"].includes(value.returns)||!Array.isArray(value.params)||!value.params.every(p=>exactFields(p,["name","type"])&&typeof p.name==="string"&&["number","string","boolean"].includes(p.type))||!Array.isArray(value.body)||!value.body.every(s=>s?.op==="return"||s?.op==="define"&&s.kind==="constant"))throw Error("Invalid strict ordinary block arrow");
  const {bareOrdinaryBlockArrowInitializer,...candidate}=value;
  ordinaryBlockArrowCandidates.add(candidate);return candidate;
}

// LIRA-241: only the checked exact direct grouped-object-body initializer.
export const strictObjectRecordArrowProfile="direct-object-record-arrow-v1";
export const strictObjectRecordArrowReadMode=Symbol("checked direct object record arrow");
export function strictObjectRecordArrowCandidate(value){
  if(!exactFields(value,["kind","receiver","params","returns","expression","text","arrowToken","bareObjectRecordArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareObjectRecordArrowInitializer!==true||value.params?.length!==2||!value.params.every(p=>p.default?.kind==="map"&&p.default.entries?.length===0)||value.returns?.kind!=="ts.generic"||value.returns.name!=="Required"||value.expression?.kind!=="record"||value.expression.fields?.length!==4||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>")throw Error("Invalid strict object record arrow");
  return strictExpressionCandidate(value.text);
}

// LIRA-242: private candidate for one exact checked conditional return.
export const strictGenericConditionalReturnProfile="direct-generic-conditional-return-v1";
export const strictGenericConditionalReturnReadMode=Symbol("checked direct generic conditional return");
export function strictGenericConditionalReturnCandidate(value){
  const flags=genericConditionalReturnFlags.filter(k=>Object.hasOwn(value,k)),m=value.value;
  if(!exactFields(value,["op","value","text",...flags])||value.op!=="return"||!flags.length||flags.some(k=>value[k]!==true)||typeof value.text!=="string"||!value.text.trim()||m?.kind!=="conditional"||m.questionToken!=="?"||m.colonToken!==":"||m.condition?.kind!=="binary"||m.condition.op!=="and"||m.condition.operator!=="&&"||m.condition.right?.operator!=="==="||m.else?.kind!=="ts.chain"||m.else.segments?.length!==1||m.else.segments[0].args?.length!==2||!m.else.segments[0].args.every(x=>x.kind==="ts.nullish"&&x.operator==="??"))throw Error("Invalid strict generic conditional return");
  return {op:"return",value:strictExpressionCandidate(value.text)};
}

// LIRA-243: exact private projection for a surviving checked lexical rest-arrow.
export const strictRestValidatorArrowProfile="direct-rest-validator-arrow-v1";
export const strictRestValidatorArrowReadMode=Symbol("checked direct rest validator arrow");
export function strictRestValidatorArrowCandidate(value){
  const flags=restValidatorArrowFlags.filter(k=>Object.hasOwn(value,k)),f=value.body?.[0],c=f?.body?.[0]?.condition;
  if(!exactFields(value,["kind","receiver","params","returns","body","text","arrowToken",...flags])||value.kind!=="lambda"||value.receiver!=="lexical"||value.params?.length!==1||value.params[0].rest!==true||value.returns?.kind!=="ts.generic"||value.returns.name!=="Partial"||value.body?.length!==2||f.op!=="for"||f.body?.length!==1||f.body[0].op!=="if"||f.body[0].else!==null||f.body[0].then?.length!==1||f.body[0].then[0].op!=="ts.throw"||value.body[1].op!=="return"||c?.kind!=="binary"||c.op!=="and"||c.operator!=="&&"||c.left?.op!=="or"||c.left.operator!=="||"||c.left.left?.op!=="not"||c.left.left.operator!=="!"||c.right?.op!=="!="||c.right.operator!=="!=="||!flags.length||flags.some(k=>value[k]!==true)||typeof value.text!=="string"||!value.text.trim()||value.arrowToken!=="=>")throw Error("Invalid strict rest validator arrow");
  return strictExpressionCandidate(value.bareRestValidatorInitializer?value.text:"("+value.text+")");
}

// LIRA-246: only the private checked structured candidate requests an
// outer bare arrow; the existing lambda body emitter is otherwise unchanged.
export const strictTypedDefaultBlockArrowProfile="direct-typed-default-block-arrow-v1";
export const strictTypedDefaultBlockArrowReadMode=Symbol("checked direct typed-default block arrow");
export const strictConstructorAssertionArgumentProfile="direct-constructor-assertion-argument-v1";
export const strictConstructorAssertionArgumentReadMode=Symbol("checked direct constructor assertion argument");
const constructorAssertionArgumentCandidates=new WeakSet();
export const isStrictConstructorAssertionArgumentCandidate=n=>objectNode(n)&&constructorAssertionArgumentCandidates.has(n);
export const strictBlockInstanceofInitializerProfile="direct-block-instanceof-initializer-v1";
export const strictBlockInstanceofInitializerReadMode=Symbol("checked direct block instanceof initializer");
const blockInstanceofInitializerCandidates=new WeakSet();
export const isStrictBlockInstanceofInitializerCandidate=n=>objectNode(n)&&blockInstanceofInitializerCandidates.has(n);
export const strictBlockCompoundConditionProfile="direct-block-compound-condition-v1";
export const strictBlockCompoundConditionReadMode=Symbol("checked direct block compound condition");
const blockCompoundConditionCandidates=new WeakSet();
export const isStrictBlockCompoundConditionCandidate=n=>objectNode(n)&&blockCompoundConditionCandidates.has(n);
const typedDefaultBlockArrowCandidates=new WeakSet();
export function strictTypedDefaultBlockArrowCandidate(value){
  if(!exactFields(value,["kind","receiver","params","returns","body","bareTypedDefaultBlockArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareTypedDefaultBlockArrowInitializer!==true||value.params?.length!==2||!value.params.every(p=>p.default?.kind==="map"&&p.default.entries?.length===0&&typeof p.type==="string")||value.returns!==null||value.body?.length!==5||!value.body.slice(0,3).every(x=>x.op==="define"&&x.kind==="constant")||value.body[3]?.op!=="ts.for_of"||value.body[4]?.op!=="return")throw Error("Invalid strict typed-default block arrow");
  const {bareTypedDefaultBlockArrowInitializer,...candidate}=value;
  // Only the two exact argument slots of this already checked outer
  // candidate can brand the assertion. Full checked reimport proves owner,
  // formal, signature and tokens again; raw metadata never brands a node.
  for(const [i,p]of [[0,0],[2,1]]){
    const ctor=candidate.body[i].init,arg=ctor?.args?.[0];
    if(!isConstructorAssertionArgumentMetadata(arg))continue;
    if(ctor.kind!=="ts.new"||ctor.parens!==true||ctor.typeArgs!==undefined||ctor.args.length!==1||ctor.target?.kind!=="member"||ctor.target.parts?.length!==2||ctor.target.parts[0]!=="globalThis"||ctor.target.parts[1]!=="Headers"||!exactFields(arg,["kind","expr","annotation","bareConstructorAssertionArgument"])||arg.kind!=="ts.as"||arg.bareConstructorAssertionArgument!==true||arg.expr?.kind!=="ref"||arg.expr.name!==candidate.params[p].name||arg.annotation?.type?.kind!=="ts.indexed"||arg.annotation.type.object!=="RequestInit"||arg.annotation.type.index?.kind!=="ts.literal"||arg.annotation.type.index.form!=="string"||!["'headers'",'"headers"'].includes(arg.annotation.type.index.text))throw Error("Invalid strict constructor assertion argument");
    const {bareConstructorAssertionArgument,...bare}=arg;constructorAssertionArgumentCandidates.add(bare);ctor.args[0]=bare;
  }
  if(hasConstructorAssertionArgumentMetadata(candidate))throw Error("Invalid strict constructor assertion argument owner");
  const decl=candidate.body[1],init=decl.init;
  if(isBlockInstanceofInitializerMetadata(init)){
    if(!exactFields(init,["kind","left","right","bareTypedDefaultBlockInstanceofInitializer"])||init.kind!=="ts.instanceof"||init.bareTypedDefaultBlockInstanceofInitializer!==true||init.left?.kind!=="ref"||init.left.name!==candidate.params[1].name||init.right?.kind!=="member"||init.right.parts?.length!==2||init.right.parts[0]!=="globalThis"||init.right.parts[1]!=="Headers")throw Error("Invalid strict block instanceof initializer");
    const {bareTypedDefaultBlockInstanceofInitializer,...bare}=init;blockInstanceofInitializerCandidates.add(bare);decl.init=bare;
  }
  if(hasBlockInstanceofInitializerMetadata(candidate))throw Error("Invalid strict block instanceof initializer owner");
  const loop=candidate.body[3],iff=loop.body?.[0],condition=iff?.condition,and=condition?.left;
  if(hasBlockCompoundConditionMetadata(candidate)){
    const parts=loop.pattern?.elements,valueName=parts?.[1]?.target?.name;
    const bin=(x,op)=>x?.kind==="binary"&&x.op===op;
    const ref=(x,name)=>typeof name==="string"&&x?.kind==="ref"&&x.name===name;
    if(loop.body?.length!==1||iff?.op!=="if"||loop.pattern?.kind!=="ts.array_pattern"||parts?.length!==2||parts[1]?.target?.kind!=="ts.binding_name"||!bin(condition,"or")||!bin(and,"and")||!ref(and.left,decl.name)||!bin(and.right,"==")||!bin(condition.right,"==")||!ref(and.right.left,valueName)||!ref(condition.right.left,valueName)||and.right.right?.kind!=="literal"||and.right.right.type!=="string"||and.right.right.value!=="undefined"||!ref(condition.right.right,"undefined"))throw Error("Invalid strict block compound condition owner");
    // Process nested exact sites first. The AND stays on the ordinary
    // writer route even when both comparisons and the outer OR are bare.
    for(const [owner,key]of [[and,"right"],[condition,"right"],[iff,"condition"]]){
      const x=owner[key];if(!isBlockCompoundConditionMetadata(x))continue;
      if(!exactFields(x,["kind","op","left","right","bareTypedDefaultBlockConditionGroup"])||x.bareTypedDefaultBlockConditionGroup!==true)throw Error("Invalid strict block compound condition facet");
      const {bareTypedDefaultBlockConditionGroup,...bare}=x;blockCompoundConditionCandidates.add(bare);owner[key]=bare;
    }
  }
  if(hasBlockCompoundConditionMetadata(candidate))throw Error("Invalid strict block compound condition site");
  typedDefaultBlockArrowCandidates.add(candidate);return candidate;
}
export const isStrictTypedDefaultBlockArrowCandidate=n=>objectNode(n)&&typedDefaultBlockArrowCandidates.has(n);

// Independent exact outer initializer candidate. Reimport of the full unit
// must establish the finite compiler/lexical owner again.
export const strictGenericRestBlockArrowProfile="direct-generic-rest-block-arrow-v1";
export const strictGenericRestBlockArrowReadMode=Symbol("checked direct generic rest block arrow");
export const strictGenericRestBlockUnaryOperandProfile="direct-generic-rest-block-unary-operand-v1";
export const strictGenericRestBlockUnaryOperandReadMode=Symbol("checked direct generic rest block unary operand");
const genericRestBlockUnaryOperandCandidates=new WeakSet();
export const isStrictGenericRestBlockUnaryOperandCandidate=n=>objectNode(n)&&genericRestBlockUnaryOperandCandidates.has(n);
export const strictGenericRestBlockCompoundConditionProfile="direct-generic-rest-block-compound-condition-v1";
export const strictGenericRestBlockCompoundConditionReadMode=Symbol("checked direct generic rest block compound condition");
const genericRestBlockAndCandidates=new WeakSet(),genericRestBlockInCandidates=new WeakSet();
export const isStrictGenericRestBlockAndConditionCandidate=n=>objectNode(n)&&genericRestBlockAndCandidates.has(n);
export const isStrictGenericRestBlockInOperandCandidate=n=>objectNode(n)&&genericRestBlockInCandidates.has(n);
const genericRestBlockArrowCandidates=new WeakSet();
export const isStrictGenericRestBlockArrowCandidate=n=>objectNode(n)&&genericRestBlockArrowCandidates.has(n);
export function strictGenericRestBlockArrowCandidate(value){
  if(!exactFields(value,["kind","receiver","params","returns","typeParams","body","bareGenericRestBlockArrowInitializer"])||value.kind!=="lambda"||value.receiver!=="lexical"||value.bareGenericRestBlockArrowInitializer!==true||value.params?.length!==1||value.params[0].rest!==true||value.typeParams?.length!==1||value.returns!==value.typeParams[0]||value.body?.length!==5||!value.body.slice(0,3).every(x=>x.op==="define"&&x.kind==="variable")||value.body[3]?.op!=="for"||value.body[4]?.op!=="return")throw Error("Invalid strict generic rest block arrow");
  const {bareGenericRestBlockArrowInitializer,...candidate}=value;
  // Only the precise reset site under this checked owner can brand a
  // unary. Every field and compiler owner is verified again on reimport.
  const loop=candidate.body[3],outer=loop.body?.[0],reset=outer?.then?.[0],u=reset?.condition;
  if(isGenericRestBlockUnaryOperandMetadata(u)){
    const c=u.expr,acc=candidate.body[0].name;
    if(loop.body?.length!==1||outer?.op!=="if"||outer.then?.length!==2||reset?.op!=="if"||reset.else!==null||reset.then?.length!==1||!exactFields(u,["kind","op","expr","bareGenericRestBlockUnaryOperand"])||u.kind!=="unary"||u.op!=="not"||u.bareGenericRestBlockUnaryOperand!==true||!exactFields(c,["kind","callee","args"])||c.kind!=="call"||!exactFields(c.callee,["kind","parts"])||c.callee.kind!=="member"||c.callee.parts?.length!==2||c.callee.parts[0]!=="Array"||c.callee.parts[1]!=="isArray"||typeof acc!=="string"||c.args?.length!==1||!exactFields(c.args[0],["kind","name"])||c.args[0].kind!=="ref"||c.args[0].name!==acc)throw Error("Invalid strict generic rest block unary operand");
    const {bareGenericRestBlockUnaryOperand,...bare}=u;genericRestBlockUnaryOperandCandidates.add(bare);reset.condition=bare;
  }
  if(hasGenericRestBlockUnaryOperandMetadata(candidate))throw Error("Invalid strict generic rest block unary operand site");
  if(hasGenericRestBlockCompoundConditionMetadata(candidate)){
    const inner=outer?.else?.[0],pair=inner?.then?.[0],recursive=pair?.body?.[0],and=recursive?.condition,inc=and?.right,pat=pair?.pattern,parts=pat?.elements,k=parts?.[0]?.target?.name,v=parts?.[1]?.target?.name,acc=candidate.body[0].name,pred=inner?.condition?.callee?.name;
    const ref=(x,name)=>typeof name==="string"&&exactFields(x,["kind","name"])&&x.kind==="ref"&&x.name===name;
    if(loop.body?.length!==1||outer?.op!=="if"||outer.else?.length!==1||inner?.op!=="if"||inner.then?.length!==3||pair?.op!=="ts.for_of"||pair.mode!=="let"||pair.body?.length!==2||pat?.kind!=="ts.array_pattern"||parts?.length!==2||!parts.every(x=>x.kind==="ts.binding_element"&&x.target?.kind==="ts.binding_name")||recursive?.op!=="if"||recursive.else!==null||recursive.then?.length!==1||and?.kind!=="binary"||and.op!=="and"||and.left?.kind!=="call"||!ref(and.left.callee,pred)||and.left.args?.length!==1||!ref(and.left.args[0],v)||inc?.kind!=="ts.in"||!ref(inc.left,k)||!ref(inc.right,acc))throw Error("Invalid strict generic rest block compound condition owner");
    if(isGenericRestBlockInOperandMetadata(inc)){
      if(!exactFields(inc,["kind","left","right","bareGenericRestBlockInOperand"])||inc.bareGenericRestBlockInOperand!==true)throw Error("Invalid strict generic rest block in operand");
      const {bareGenericRestBlockInOperand,...bare}=inc;genericRestBlockInCandidates.add(bare);and.right=bare;
    }
    if(isGenericRestBlockAndConditionMetadata(and)){
      if(!exactFields(and,["kind","op","left","right","bareGenericRestBlockAndCondition"])||and.bareGenericRestBlockAndCondition!==true)throw Error("Invalid strict generic rest block AND condition");
      const {bareGenericRestBlockAndCondition,...bare}=and;genericRestBlockAndCandidates.add(bare);recursive.condition=bare;
    }
  }
  if(hasGenericRestBlockCompoundConditionMetadata(candidate))throw Error("Invalid strict generic rest block compound condition site");
  genericRestBlockArrowCandidates.add(candidate);return candidate;
}
