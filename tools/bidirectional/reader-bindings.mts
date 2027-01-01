import { ts } from "./platform.mjs";
import { identifier, reject } from "./reader-helpers.mts";
import { flags, primitive, type } from "./reader-types.mts";
import { emitTsType } from "./ts-type-spelling.mjs";

// Parameter, binding-pattern, and duplicate-symbol helpers. Shared conversion state arrives on ctx.
export function bindReaderBindings(ctx: any) {
  const {
    K, file, checker, profile, typeContext, mark, declare, guard,
    typeSyntaxLeaves, strictBinders, ambiguousNativeSymbols, duplicateDiagnostics, diagnosedName,
  } = ctx;
  const expr = (n: any) => ctx.expr(n);

// LIRA-109 (D107): type parameter names in declaration order (typeParams,
// as before) and, when any has a constraint or a default, one bound per
// type parameter (typeBounds). A bound spans its whole declaration; its
// types are read exactly, so grouping reprints as written. Bounds are
// annotations only: they add no reads, links or instantiations.
function typeParameters(n: any, value: any) {
  value.typeParams = n.typeParameters.map((t: any) => identifier(t.name));
  if (!n.typeParameters.some((t: any) => t.constraint || t.default)) return;
  value.typeBounds = n.typeParameters.map((t: any) => {
    const bound: any = {};
    if (t.constraint) bound.constraint = type(typeContext, t.constraint, true);
    if (t.default) bound.default = type(typeContext, t.default, true);
    return mark(t, bound);
  });
}

const parameter = guard((n: any) => modelParameter(n), "kind");
// LIRA-113 (D111): a signature's parameters have exactly read types.
const exactParameter = guard((n: any) => modelParameter(n, true), "kind");
// BindingElement owns the symbol, but only its identifier spells the local.
function bindingPattern(n: any) {
  const array = ts.isArrayBindingPattern(n);
  const elements = n.elements.map((e: any, i: number) => {
    if (ts.isOmittedExpression(e)) return mark(e, { kind: "ts.hole" });
    const element: any = { kind: "ts.binding_element" };
    if (e.dotDotDotToken) {
      if (e.propertyName || e.initializer || i !== n.elements.length - 1 ||
          n.elements.hasTrailingComma || (!array && !ts.isIdentifier(e.name))) reject(e);
      element.rest = true;
    }
    const key = e.propertyName;
    if (key) {
      if (ts.isComputedPropertyName(key)) element.computed = bindingExpression(key.expression);
      else if (ts.isIdentifier(key) || ts.isStringLiteral(key) || ts.isNumericLiteral(key)) element.key = key.getText();
      else reject(key);
    }
    element.target = ts.isIdentifier(e.name)
      ? mark(e.name, declare(e, { kind: "ts.binding_name", name: identifier(e.name) }))
      : bindingPattern(e.name);
    if (e.initializer) element.default = bindingExpression(e.initializer);
    return mark(e, element);
  });
  return mark(n, { kind: array ? "ts.array_pattern" : "ts.object_pattern", elements });
}

function bindingExpression(n: any) {
  const result = expr(n);
  if (containsOpaque(result)) reject(n);
  return result;
}

function inputParameter(n: any) {
  if (ts.isIdentifier(n.name)) return parameter(n);
  if (n.modifiers || n.dotDotDotToken || n.questionToken) reject(n);
  const value: any = { kind: "ts.binding_parameter", pattern: bindingPattern(n.name), type: type(typeContext, n.type) };
  if (n.initializer) value.default = bindingExpression(n.initializer);
  return mark(n, value);
}

// LIRA-192: strict-only direct ordinary callable parameter annotation.
// Read only the bounded formerly shared D071 shape, using the existing
// exact native function/paren forms. Never declare its binders as runtime
// symbols. The marker is determined only from surviving modeled IR.
function strictCallbackType(p: any) {
  if(!profile.binderMode||!p.type||p.modifiers?.length||p.initializer||p.questionToken||p.dotDotDotToken||!ts.isIdentifier(p.name)||p.name.getText()!==p.name.text)return null;
  const owner=p.parent,method=ts.isMethodDeclaration(owner),fn=ts.isFunctionDeclaration(owner);
  if(!method&&!fn||!owner.name||!ts.isIdentifier(owner.name)||owner.name.getText()!==owner.name.text||!owner.body||owner.asteriskToken||owner.questionToken||owner.modifiers?.some((m: any)=>m.kind===K.Decorator||m.kind===K.AsyncKeyword))return null;
  if(fn&&owner.parent!==file||method&&(!ts.isClassDeclaration(owner.parent)||owner.parent.parent!==file||owner.parent.members.some((m: any)=>m.name&&ts.isComputedPropertyName(m.name))))return null;
  const symbol=checker.getSymbolAtLocation(owner.name);
  if(symbol?.declarations?.length!==1||symbol.declarations[0]!==owner)return null;
  const root=p.type;let inner=root;
  while(ts.isParenthesizedTypeNode(inner))inner=inner.type;
  if(!ts.isFunctionTypeNode(inner)||inner.typeParameters||!inner.type||typeContext.hasInternalTypeTrivia(root)||typeContext.hasFunctionFormDiagnostic(inner)||typeContext.hasStructuralDiagnostic(root)||typeContext.hasExternalTypeUse(root)||typeContext.inExternalTypeApplication(root))return null;
  function simpleType(n: any){
    if(primitive.has(n.kind))return true;
    if(!ts.isTypeReferenceNode(n)||n.typeArguments||!ts.isIdentifier(n.typeName)||n.typeName.getText()!==n.typeName.text)return false;
    const s=checker.getSymbolAtLocation(n.typeName),ds=s?.declarations??[];
    return ds.length===1&&ds[0].getSourceFile()===file&&!(s.flags&ts.SymbolFlags.Alias)&&(ts.isTypeParameterDeclaration(ds[0])||ts.isTypeAliasDeclaration(ds[0])||ts.isInterfaceDeclaration(ds[0])||ts.isClassDeclaration(ds[0]));
  }
  if(!simpleType(inner.type)||inner.parameters.some((a: any)=>{
    if(a.parent!==inner||!ts.isIdentifier(a.name)||a.name.getText()!==a.name.text||a.name.text==="this"||a.dotDotDotToken||a.questionToken||a.initializer||a.modifiers?.length||!a.type||!simpleType(a.type))return true;
    const s=checker.getSymbolAtLocation(a.name);return s?.declarations?.length!==1||s.declarations[0]!==a;
  }))return null;
  const value=type(typeContext,root,true);let leaf: any=value;
  while(leaf?.kind==="ts.paren")leaf=leaf.type;
  if(leaf?.kind!=="ts.function"||containsOpaque(value)||!typeContext.sameTypeSyntax(root,emitTsType(value)))return null;
  // Native type objects already own their exact ranges. Record primitive
  // name/type leaves only for this lane, without changing old type spans.
  leaf.params.forEach((v: any,i: number)=>typeSyntaxLeaves.set(v,{name:inner.parameters[i].name,type:inner.parameters[i].type}));
  typeSyntaxLeaves.set(leaf,{returns:inner.type});
  strictBinders.add(value);return value;
}
// LIRA-108: ordinary identifier parameters may be optional, defaulted or rest.
function modelParameter(n: any, exact = false) {
  if (n.modifiers || !ts.isIdentifier(n.name) || n.name.getText() === "this" ||
      (n.questionToken && n.initializer) || (n.dotDotDotToken && (n.questionToken || n.initializer)))
    reject(n, "Expected a plain parameter");
  const value: any = declare(n, { name: identifier(n.name), type: (!exact&&strictCallbackType(n))||type(typeContext, n.type, exact) });
  if (n.dotDotDotToken) value.rest = true;
  if (n.questionToken) value.optional = true;
  if (n.initializer) {
    value.default = expr(n.initializer);
    // Opaque text starts inside parentheses; printing it bare can turn a
    // comma expression into two parameters. Keep the whole parameter in
    // that case; structured defaults may receive safe printer grouping.
    if (ts.isParenthesizedExpression(n.initializer) && value.default.kind === "opaque")
      reject(n, "A parenthesized opaque default keeps its text");
  }
  return value;
}

function markDuplicateSymbols(id: any) {
  const matching=duplicateDiagnostics.filter((d: any)=>d.text===id.getText());
  const walk=(n: any)=>{
    if(ts.isIdentifier(n)&&matching.some((d: any)=>d.start===n.getStart()&&d.end===n.end)) {
      const symbol=checker.getSymbolAtLocation(n);if(symbol)ambiguousNativeSymbols.add(symbol);
    }
    ts.forEachChild(n,walk);
  };
  walk(file);
}
function bindingNames(name: any): any[] {
  if(ts.isIdentifier(name))return [name];
  if((ts as any).isBindingPattern(name))return name.elements.flatMap((e: any)=>ts.isBindingElement(e)?bindingNames(e.name):[]);
  return [];
}
function recoveredAmbiguousReference(n: any) {
  let found=false;
  function inspectReference(t: any) {
    if(ts.isIdentifier(t)) {
      const sym=ts.isShorthandPropertyAssignment(t.parent)&&t.parent.name===t?checker.getShorthandAssignmentValueSymbol(t.parent):checker.getSymbolAtLocation(t);
      for(const d of sym?.declarations??[])for(const id of d.name?bindingNames(d.name):[]) {
        if(diagnosedName(id)) {markDuplicateSymbols(id);found=true;}
      }
    }
    ts.forEachChild(t,inspectReference);
  }
  inspectReference(n);return found;
}
function uniqueBinding(n: any) {
  if(!n.name)return false;
  const ids=bindingNames(n.name);
  // Visit every name before rejecting any unsupported pattern or duplicate.
  const valid=ids.map((id: any)=>{
    const symbol=checker.getSymbolAtLocation(id), diagnosed=diagnosedName(id);
    if(diagnosed)markDuplicateSymbols(id);
    if(!symbol||symbol.declarations?.length!==1||diagnosed) {
      if(symbol)ambiguousNativeSymbols.add(symbol);
      return false;
    }
    return symbol.declarations[0]===n;
  });
  return ids.length===1&&valid.every(Boolean);
}
function variableGroup(n: any) {
  const list=n.declarationList, mode=list.getFirstToken().getText();
  // Validate all symbols before recording any reads or rejecting modifiers,
  // including ambiguities in otherwise unsupported grouped syntax.
  const unique=list.declarations.map(uniqueBinding).every(Boolean);
  if(!unique)reject(n,"Ambiguous declaration keeps authentic source");
  if(!["let","const","var"].includes(mode)||list.declarations.length<2) reject(n);
  const modifiers=flags(n,["export"]);
  if(modifiers.export && !ts.isSourceFile(n.parent)) reject(n);
  for(const d of list.declarations as any[]) {
    if(!ts.isIdentifier(d.name)||d.exclamationToken||(mode==="const"&&!d.initializer)) reject(d);
  }
  const declarations=list.declarations.map((d: any)=>{
    const value: any=declare(d,{op:"define",kind:mode==="const"?"constant":"variable",name:identifier(d.name),modifiers:{}});
    if(d.type) value.type=type(typeContext, d.type,true);
    if(d.initializer) value.init=expr(d.initializer);
    return value;
  });
  return mark(n,{op:"ts.variable_group",mode,modifiers,declarations,text:n.getText()});
}

const containsOpaque = (value: any): boolean => !!value && typeof value === "object" &&
  (value.kind === "opaque" || value.op === "opaque" || Object.values(value).some(containsOpaque));

  return {
    typeParameters, parameter, exactParameter, bindingPattern, bindingExpression, inputParameter,
    strictCallbackType, modelParameter, markDuplicateSymbols, bindingNames, recoveredAmbiguousReference,
    uniqueBinding, variableGroup, containsOpaque,
  };
}
