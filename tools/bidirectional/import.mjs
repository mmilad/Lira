import {needsModuleSpelling,moduleTokenValue} from "./module-spelling.mjs";
import { typeScriptIssues } from "./issues.mjs";
import { ts } from "./platform.mjs";
import { resolveReaderProfile } from "./reader-profile.mts";
import { bindExpressionWalkers } from "./reader-expressions.mts";
import { bindStatementWalkers } from "./reader-statements.mts";
import { bindDeclarationWalkers } from "./reader-declarations.mts";
import { bindStrictProofs, bindStrictFinish } from "./reader-strict.mts";
import { bindNativeProjections } from "./reader-projections.mts";
import { compileUnit } from "./compiler.mjs";
import { identifier, opaque, reject, Unsupported } from "./reader-helpers.mts";
import { flags, primitive, type } from "./reader-types.mts";
import { directivePlan, moduleMarker } from "./ts-source-trivia.mjs";
import { TriviaRefusal } from "./ts-trivia-preserve.mjs";
import { createTypeReadContext } from "./ts-type-read-context.mjs";
import { finalizeLexicalLinks } from "./ts-lexical-evidence.mjs";
export { sourceDirectives, directivePlan } from "./ts-source-trivia.mjs";
import { TS_HELPERS } from "../emitters.mjs";
import { emitTsType } from "./ts-type-spelling.mjs";

const K = ts.SyntaxKind;


export function importTypeScript(source, moduleName, options = {}) {
  const unit = analyze(source, moduleName, resolveReaderProfile(options));
  return { ...unit, issues: typeScriptIssues(unit) };
}

// LIRA-85: names TypeScript cannot find (TS2304, TS2552) that the caller
// asked to assume external, in order of first use. A name used as a value
// anywhere is a value; otherwise it is a type.
function externalNames(file, diagnostics) {
  const found = new Map();
  const starts = new Set(diagnostics.filter(d => d.code === 2304 || d.code === 2552).map(d => d.start));
  (function walk(n) {
    if (ts.isIdentifier(n) && starts.has(n.getStart()) && n.text !== "console") {
      const kind = ts.isTypeReferenceNode(n.parent) && n.parent.typeName === n ? "type" : "value";
      if (!found.has(n.text) || kind === "value") found.set(n.text, found.get(n.text) === "value" ? "value" : kind);
    }
    ts.forEachChild(n, walk);
  })(file);
  return [...found].map(([name, kind]) => ({ kind, name }));
}

function analyze(source, moduleName, profile) {
  let expr, call, argument, access, chain, skipParens, nativeOperator, nativeAsyncGenerator, nativeGenerator, nativeYield, nativeIife, nativeAwait, modelExpr;
  let statement, variable, branch, nestedFunction, modelStatement;
  let declaration, modelDeclaration, callable, member, modelMember;
  let strictIdentifier, structurallyDiagnosedHeader, directElseIfArmFlags, strictExpression, predicateInstanceofSite;
  let bareReturnedArrowSyntax, bareReturnedArrow, strictUnbracedThenSite, strictOverloadGuardSite, strictOverloadReturnSite;
  let strictOverloadAssignmentSite, strictOverloadArrowArgumentSite, strictBooleanGuardSites, strictCompoundBooleanReturnSite;
  let strictBareBitwiseSelfAssignmentSite, strictWhileConditionSites, directElseChildStructure, returnedListGroupingSite;
  let ordinaryDirectElseChildren, strictGenericRestBlockArrowSite, strictTypedDefaultBlockArrowSite, strictRestValidatorArrowSite;
  let strictGenericConditionalReturnSite, strictPrimitiveExpressionSites, strictOrdinaryExpressionArrowSite;
  let strictObjectRecordArrowSite, strictObjectPredicateArrowSite, strictComparatorArrowSite, strictEachArrowSite;
  let strictNestedCallbackBinderSites, strictConstructorBinderType;
  const priorClassRoots=new Map(),priorInterfaceRoots=new Map();
  if(profile.sourceTrivia!==undefined&&profile.sourceTrivia!=="preserve")throw new TypeError("sourceTrivia must be preserve");
  // Honor the exact first-line marker written by the TS backend. An explicit
  // caller-provided name always wins.
  moduleName ??= moduleMarker(source)?.[1] ?? "input";
  if (!/^[A-Za-z_]\w*$/.test(moduleName)) throw new TypeError("Invalid module name");
  const { file, checker, syntax, diagnostics } = compileUnit(source);
  const base = { source, fileName: file.fileName, diagnostics };
  // True when an identifier resolves to the standard library, not to user code.
  const isGlobal = (n, name) => {
    if (!ts.isIdentifier(n) || n.text !== name) return false;
    const symbol = checker.getSymbolAtLocation(n);
    // An unresolved name is also accepted: the isolated environment has no DOM
    // or Node typings, so console is undeclared unless the file declares it.
    return !symbol || symbol.declarations?.every(d => d.getSourceFile() !== file);
  };
  if (syntax.length) return { ...base, ir: null, errors: syntax.map(d => ({ ...d, kind: "syntax" })) };

  // Build plain data first, then assign addresses once the full tree exists.
  const origins = new WeakMap();
  const typeContext = createTypeReadContext({file, checker, diagnostics}, origins);
  const strictBinders=new WeakSet(),strictConstructorBinders=new WeakMap(),strictNestedCallbackBinders=new WeakMap(),strictExpressions=new WeakSet(),strictDefaults=new WeakSet(),strictBareReturns=new WeakSet(),strictReturnedConditionals=new WeakSet(),strictUnbracedThens=new WeakMap(),strictOverloadConditions=new WeakMap(),strictOverloadReturns=new WeakMap(),strictOverloadAssignments=new WeakMap(),strictOverloadArrowArguments=new WeakMap(),strictDirectElseIfConditions=new WeakMap(),directElseIfPriorRoots=new WeakMap(),predicateInstanceofSites=new WeakMap(),predicatePriorRoots=new WeakMap(),guardPriorRoots=new WeakMap(),strictOverloadGuards=new WeakMap(),typeSyntaxLeaves=new WeakMap(),expressionSyntaxLeaves=new WeakMap();
  const scopeNames = new Map();
  const references = [];
  const ambiguousNativeSymbols = new Set();
  const nestedNativeNodes = new Set();
  const computedNativeNodes = new Set();
  const nativeCallableNodes = new Set();
  function moduleSpelling(n) {
    if (!n || !needsModuleSpelling(n.text, n.getText())) return {};
    try { if(moduleTokenValue(n.getText())!==n.text) reject(n,"Unsupported module string token"); } catch(error) { reject(n,"Unsupported module string token"); }
    return {sourceSpelling:mark(n,{kind:"ts.module_spelling",text:n.getText()})};
  }
  function mark(n, value) {
    origins.set(value, n);
    return value;
  }
  function declare(n, value) {
    scopeNames.set(n, value);
    declaredNodes.push(n);
    return mark(n, value);
  }
  function ref(n, value, symbol = checker.getSymbolAtLocation(n)) {
    references.push({ value, token: n, symbol });
    return mark(n, value);
  }
  // D059: a construct the reader cannot model becomes an opaque node that
  // keeps its syntax kind and exact text. Facts recorded while trying to
  // model it are rolled back, so links never point into a discarded tree.
  const declaredNodes = [];
  const opaqueNodes = new Set();
  // LIRA-118: opaque nodes in the order they were added, so a discarded
  // modeling attempt can remove the ones it added (see ordinaryOrChain).
  const opaqueOrder = [];
  const signatureNodes = new Set();
  const nativeTypeDeclarationNodes = new Set();
  const checkpoint = () => ({ refs: references.length, decls: declaredNodes.length, kept: opaqueOrder.length });
  function rollback({ refs, decls, kept }) {
    references.length = refs;
    for (const d of declaredNodes.splice(decls)) scopeNames.delete(d);
    for (const o of opaqueOrder.splice(kept)) opaqueNodes.delete(o);
  }
  function guard(model, key) {
    return n => {
      const refs = references.length, decls = declaredNodes.length;
      try {
        return model(n);
      } catch (error) {
        if (!(error instanceof Unsupported)) throw error;
        references.length = refs;
        for (const d of declaredNodes.splice(decls)) scopeNames.delete(d);
        opaqueNodes.add(n);
        opaqueOrder.push(n);
        return mark(n, opaque(n, key));
      }
    };
  }

  // LIRA-109 (D107): type parameter names in declaration order (typeParams,
  // as before) and, when any has a constraint or a default, one bound per
  // type parameter (typeBounds). A bound spans its whole declaration; its
  // types are read exactly, so grouping reprints as written. Bounds are
  // annotations only: they add no reads, links or instantiations.
  function typeParameters(n, value) {
    value.typeParams = n.typeParameters.map(t => identifier(t.name));
    if (!n.typeParameters.some(t => t.constraint || t.default)) return;
    value.typeBounds = n.typeParameters.map(t => {
      const bound = {};
      if (t.constraint) bound.constraint = type(typeContext, t.constraint, true);
      if (t.default) bound.default = type(typeContext, t.default, true);
      return mark(t, bound);
    });
  }

  const parameter = guard(n => modelParameter(n), "kind");
  // LIRA-113 (D111): a signature's parameters have exactly read types.
  const exactParameter = guard(n => modelParameter(n, true), "kind");
  // BindingElement owns the symbol, but only its identifier spells the local.
  function bindingPattern(n) {
    const array = ts.isArrayBindingPattern(n);
    const elements = n.elements.map((e, i) => {
      if (ts.isOmittedExpression(e)) return mark(e, { kind: "ts.hole" });
      const element = { kind: "ts.binding_element" };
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

  function bindingExpression(n) {
    const result = expr(n);
    if (containsOpaque(result)) reject(n);
    return result;
  }

  function inputParameter(n) {
    if (ts.isIdentifier(n.name)) return parameter(n);
    if (n.modifiers || n.dotDotDotToken || n.questionToken) reject(n);
    const value = { kind: "ts.binding_parameter", pattern: bindingPattern(n.name), type: type(typeContext, n.type) };
    if (n.initializer) value.default = bindingExpression(n.initializer);
    return mark(n, value);
  }

  // LIRA-192: strict-only direct ordinary callable parameter annotation.
  // Read only the bounded formerly shared D071 shape, using the existing
  // exact native function/paren forms. Never declare its binders as runtime
  // symbols. The marker is determined only from surviving modeled IR.
  function strictCallbackType(p) {
    if(!profile.binderMode||!p.type||p.modifiers?.length||p.initializer||p.questionToken||p.dotDotDotToken||!ts.isIdentifier(p.name)||p.name.getText()!==p.name.text)return null;
    const owner=p.parent,method=ts.isMethodDeclaration(owner),fn=ts.isFunctionDeclaration(owner);
    if(!method&&!fn||!owner.name||!ts.isIdentifier(owner.name)||owner.name.getText()!==owner.name.text||!owner.body||owner.asteriskToken||owner.questionToken||owner.modifiers?.some(m=>m.kind===K.Decorator||m.kind===K.AsyncKeyword))return null;
    if(fn&&owner.parent!==file||method&&(!ts.isClassDeclaration(owner.parent)||owner.parent.parent!==file||owner.parent.members.some(m=>m.name&&ts.isComputedPropertyName(m.name))))return null;
    const symbol=checker.getSymbolAtLocation(owner.name);
    if(symbol?.declarations?.length!==1||symbol.declarations[0]!==owner)return null;
    const root=p.type;let inner=root;
    while(ts.isParenthesizedTypeNode(inner))inner=inner.type;
    if(!ts.isFunctionTypeNode(inner)||inner.typeParameters||!inner.type||typeContext.hasInternalTypeTrivia(root)||typeContext.hasFunctionFormDiagnostic(inner)||typeContext.hasStructuralDiagnostic(root)||typeContext.hasExternalTypeUse(root)||typeContext.inExternalTypeApplication(root))return null;
    function simpleType(n){
      if(primitive.has(n.kind))return true;
      if(!ts.isTypeReferenceNode(n)||n.typeArguments||!ts.isIdentifier(n.typeName)||n.typeName.getText()!==n.typeName.text)return false;
      const s=checker.getSymbolAtLocation(n.typeName),ds=s?.declarations??[];
      return ds.length===1&&ds[0].getSourceFile()===file&&!(s.flags&ts.SymbolFlags.Alias)&&(ts.isTypeParameterDeclaration(ds[0])||ts.isTypeAliasDeclaration(ds[0])||ts.isInterfaceDeclaration(ds[0])||ts.isClassDeclaration(ds[0]));
    }
    if(!simpleType(inner.type)||inner.parameters.some(a=>{
      if(a.parent!==inner||!ts.isIdentifier(a.name)||a.name.getText()!==a.name.text||a.name.text==="this"||a.dotDotDotToken||a.questionToken||a.initializer||a.modifiers?.length||!a.type||!simpleType(a.type))return true;
      const s=checker.getSymbolAtLocation(a.name);return s?.declarations?.length!==1||s.declarations[0]!==a;
    }))return null;
    const value=type(typeContext,root,true);let leaf=value;
    while(leaf?.kind==="ts.paren")leaf=leaf.type;
    if(leaf?.kind!=="ts.function"||containsOpaque(value)||!typeContext.sameTypeSyntax(root,emitTsType(value)))return null;
    // Native type objects already own their exact ranges. Record primitive
    // name/type leaves only for this lane, without changing old type spans.
    leaf.params.forEach((v,i)=>typeSyntaxLeaves.set(v,{name:inner.parameters[i].name,type:inner.parameters[i].type}));
    typeSyntaxLeaves.set(leaf,{returns:inner.type});
    strictBinders.add(value);return value;
  }
  // LIRA-108: ordinary identifier parameters may be optional, defaulted or rest.
  function modelParameter(n, exact = false) {
    if (n.modifiers || !ts.isIdentifier(n.name) || n.name.getText() === "this" ||
        (n.questionToken && n.initializer) || (n.dotDotDotToken && (n.questionToken || n.initializer)))
      reject(n, "Expected a plain parameter");
    const value = declare(n, { name: identifier(n.name), type: (!exact&&strictCallbackType(n))||type(typeContext, n.type, exact) });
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

  // evidence that selecting either recovered symbol is not a unique binding.
  let actualExpressionComments;
  let forClauseDepth = 0;
  const overloadHeaderModels=new WeakMap();
  const duplicateCodes=new Set([2300,2393,2403,2440,2451]);
  const duplicateDiagnostics=diagnostics.filter(d=>duplicateCodes.has(d.code));
  const diagnosedName=id=>duplicateDiagnostics.some(d=>d.start===id.getStart()&&d.end===id.end);
  function markDuplicateSymbols(id) {
    const matching=duplicateDiagnostics.filter(d=>d.text===id.getText());
    const walk=n=>{
      if(ts.isIdentifier(n)&&matching.some(d=>d.start===n.getStart()&&d.end===n.end)) {
        const symbol=checker.getSymbolAtLocation(n);if(symbol)ambiguousNativeSymbols.add(symbol);
      }
      ts.forEachChild(n,walk);
    };
    walk(file);
  }
  function bindingNames(name) {
    if(ts.isIdentifier(name))return [name];
    if(ts.isBindingPattern(name))return name.elements.flatMap(e=>ts.isBindingElement(e)?bindingNames(e.name):[]);
    return [];
  }
  function recoveredAmbiguousReference(n) {
    let found=false;
    function inspectReference(t) {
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
  function uniqueBinding(n) {
    if(!n.name)return false;
    const ids=bindingNames(n.name);
    // Visit every name before rejecting any unsupported pattern or duplicate.
    const valid=ids.map(id=>{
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
  function variableGroup(n) {
    const list=n.declarationList, mode=list.getFirstToken().getText();
    // Validate all symbols before recording any reads or rejecting modifiers,
    // including ambiguities in otherwise unsupported grouped syntax.
    const unique=list.declarations.map(uniqueBinding).every(Boolean);
    if(!unique)reject(n,"Ambiguous declaration keeps authentic source");
    if(!["let","const","var"].includes(mode)||list.declarations.length<2) reject(n);
    const modifiers=flags(n,["export"]);
    if(modifiers.export && !ts.isSourceFile(n.parent)) reject(n);
    for(const d of list.declarations) {
      if(!ts.isIdentifier(d.name)||d.exclamationToken||(mode==="const"&&!d.initializer)) reject(d);
    }
    const declarations=list.declarations.map(d=>{
      const value=declare(d,{op:"define",kind:mode==="const"?"constant":"variable",name:identifier(d.name),modifiers:{}});
      if(d.type) value.type=type(typeContext, d.type,true);
      if(d.initializer) value.init=expr(d.initializer);
      return value;
    });
    return mark(n,{op:"ts.variable_group",mode,modifiers,declarations,text:n.getText()});
  }
  // LIRA-222: exact immediate bare returned block arrow, only a sole direct
  // ReturnStatement in a unique ordinary inferred-return top-level function.
  // Never project an authored parenthesized arrow or recurse into new sites.
  // LIRA-257: prove the complete finite standalone block before recording
  // any child. Native exact spelling remains the checked writer candidate:
  // a projected child cannot override it and no block is flattened.

  // LIRA-116 (D114, replacing the D085 lowering): a constructor with
  // parameter properties keeps its exact text as an opaque member, in every
  // class. The explicit form (a declared field plus `this.x = x` after
  // super(...)) is not the same program: it changes own-key order and the
  // field initializers' view of the property (LIRA-115, D113), a parameter
  // default's diagnostics (LIRA-110), and, with ES2015 define semantics, the
  // definition itself (once with the value versus undefined and then a
  // write), which a replaced Object.defineProperty or a Proxy receiver from
  // any base or re-prototyped constructor observes. No static class shape
  // proves those away, so no field, write, link or fact is synthesized.
  // Lira and Python refuse the kept constructor (ts.syntax.Constructor).
  // Saved documents in the explicit form are ordinary classes and still load.
  //
  // D115: a constructor implementation whose parameter properties have a
  // supported native form is modeled as written instead. Each such parameter
  // is { kind: "ts.parameter_property", name, type, modifiers, optional?,
  // default? } with its modifiers in source order; the TypeScript writer
  // prints them back in the actual constructor signature, so the program
  // keeps TypeScript's own initialization semantics in every configuration.
  // Still nothing is synthesized: no field, no write, no write fact; a
  // `this.x` read links only its receiver, and reads of `x` link to the real
  // parameter. The whole constructor keeps its exact text (D114) when any
  // part is outside that form or not fully modeled: a decorator, a
  // destructured, rest or `this` parameter, another modifier or order
  // (`override`, `readonly public`, a repeated one), a default reading
  // `this` or `super` (LIRA-110, conservatively also inside nested
  // functions), an overload signature, or any opaque type, default or body
  // part, whose reprint could not be proven to be the same native program.
  const containsOpaque = value => !!value && typeof value === "object" &&
    (value.kind === "opaque" || value.op === "opaque" || Object.values(value).some(containsOpaque));
  // LIRA-255: work only on the already-surviving ordinary owner and
  // formerly shared recursive annotation. No runtime declarations or
  // references are added for the purely type-level formal syntax.

  // LIRA-81: helper declarations exactly as Lira prints them.
  ({
    strictIdentifier, structurallyDiagnosedHeader, directElseIfArmFlags, strictExpression, predicateInstanceofSite,
    bareReturnedArrowSyntax, bareReturnedArrow, strictUnbracedThenSite, strictOverloadGuardSite, strictOverloadReturnSite,
    strictOverloadAssignmentSite, strictOverloadArrowArgumentSite, strictBooleanGuardSites, strictCompoundBooleanReturnSite,
    strictBareBitwiseSelfAssignmentSite, strictWhileConditionSites, directElseChildStructure, returnedListGroupingSite,
    ordinaryDirectElseChildren, strictGenericRestBlockArrowSite, strictTypedDefaultBlockArrowSite, strictRestValidatorArrowSite,
    strictGenericConditionalReturnSite, strictPrimitiveExpressionSites, strictOrdinaryExpressionArrowSite,
    strictObjectRecordArrowSite, strictObjectPredicateArrowSite, strictComparatorArrowSite, strictEachArrowSite,
    strictNestedCallbackBinderSites, strictConstructorBinderType,
  } = bindStrictProofs({
    K, file, checker, diagnostics, source, typeContext, origins, scopeNames, references,
    mark, declare, ref, checkpoint, rollback, guard,
    containsOpaque, recoveredAmbiguousReference, duplicateDiagnostics, diagnosedName, bindingNames,
    strictBinders, strictConstructorBinders, strictNestedCallbackBinders, strictExpressions, strictDefaults,
    strictBareReturns, strictReturnedConditionals, strictUnbracedThens, strictOverloadConditions,
    strictOverloadReturns, strictOverloadAssignments, strictOverloadArrowArguments, strictDirectElseIfConditions,
    directElseIfPriorRoots, predicateInstanceofSites, predicatePriorRoots, guardPriorRoots, strictOverloadGuards,
    typeSyntaxLeaves, expressionSyntaxLeaves, overloadHeaderModels,
    profile,
    get expr() { return expr; },
    get actualExpressionComments() { return actualExpressionComments; },
    set actualExpressionComments(value) { actualExpressionComments = value; },
  }));
  const liraHelpers = new Map(file.statements
    .filter(n => ts.isFunctionDeclaration(n) && n.name && Object.hasOwn(TS_HELPERS, n.name.text) && n.getText() === TS_HELPERS[n.name.text])
    .map(n => [n.name.text, n]));
  const expressionCtx = {
    K, file, checker, diagnostics, typeContext, profile,
    mark, declare, ref, checkpoint, rollback, guard, isGlobal, liraHelpers,
    inputParameter, typeParameters, get statement() { return statement; }, strictExpression, predicateInstanceofSite,
    expressionSyntaxLeaves, predicateInstanceofSites, nativeCallableNodes, scopeNames,
    uniqueBinding, recoveredAmbiguousReference, duplicateDiagnostics, containsOpaque,
    get actualExpressionComments() { return actualExpressionComments; },
    set actualExpressionComments(value) { actualExpressionComments = value; },
    get forClauseDepth() { return forClauseDepth; },
    set forClauseDepth(value) { forClauseDepth = value; },
  };
  ({ expr, call, argument, access, chain, skipParens, nativeOperator, nativeAsyncGenerator, nativeGenerator, nativeYield, nativeIife, nativeAwait, modelExpr } = bindExpressionWalkers(expressionCtx));
  const nativeProjections = bindNativeProjections({
    file, checker, diagnostics, source, origins, scopeNames, opaqueNodes,
    mark, ref, checkpoint, rollback, expr, skipParens, containsOpaque, strictIdentifier,
    expressionSyntaxLeaves, profile,
    get actualExpressionComments() { return actualExpressionComments; },
    set actualExpressionComments(value) { actualExpressionComments = value; },
  });
  const { nativeInstantiation, applyNativeProjections } = nativeProjections;
  ({ statement, variable, branch, nestedFunction, modelStatement } = bindStatementWalkers({
    K, file, checker, diagnostics, typeContext, origins, scopeNames,
    mark, declare, ref, checkpoint, rollback, guard,
    expr, call, argument, access, skipParens, nativeOperator, nativeYield, nativeIife, nativeAwait, modelExpr,
    bindingPattern, variableGroup, nativeInstantiation, inputParameter, uniqueBinding,
    strictIdentifier, structurallyDiagnosedHeader, isGlobal,
    bareReturnedArrow, bareReturnedArrowSyntax, strictReturnedConditionals, strictBareReturns,
    strictDirectElseIfConditions, directElseIfArmFlags,
    strictUnbracedThenSite, strictUnbracedThens,
    strictOverloadReturnSite, strictOverloadReturns,
    strictOverloadAssignmentSite, strictOverloadAssignments,
    strictOverloadArrowArgumentSite, strictOverloadArrowArguments,
    strictOverloadGuardSite, strictOverloadGuards,
    expressionSyntaxLeaves, containsOpaque, nestedNativeNodes, profile,
    get actualExpressionComments() { return actualExpressionComments; },
    set actualExpressionComments(value) { actualExpressionComments = value; },
    get forClauseDepth() { return forClauseDepth; },
    set forClauseDepth(value) { forClauseDepth = value; },
  }));
  ({ declaration, modelDeclaration, callable, member, modelMember } = bindDeclarationWalkers({
    K, file, checker, diagnostics, typeContext, origins, scopeNames, declaredNodes, references,
    opaqueNodes, opaqueOrder, mark, declare, ref, checkpoint, rollback, guard,
    parameter, modelParameter, inputParameter, statement, variable, expr,
    nativeIife, nativeAsyncGenerator, nativeGenerator, moduleSpelling, typeParameters,
    uniqueBinding, strictIdentifier, containsOpaque, strictConstructorBinderType,
    recoveredAmbiguousReference, duplicateDiagnostics, exactParameter, signatureNodes,
    overloadHeaderModels, nativeCallableNodes, nativeTypeDeclarationNodes, computedNativeNodes,
    typeSyntaxLeaves, priorClassRoots, priorInterfaceRoots, profile,
    get actualExpressionComments() { return actualExpressionComments; },
    set actualExpressionComments(value) { actualExpressionComments = value; },
  }));
  // LIRA-97: directives come from compiler tokens; see directivePlan.
  const directives = directivePlan(file);
  if (directives.refused.length) {
    return { ...base, ir: null, errors: directives.refused.map(({ kind, message, start, end }) => ({ code: "unsupported", kind, message, start, end })) };
  }
  const topLevel = n => {
    let value;
    if (!directives.keep.has(n)) value=declaration(n);
    else {opaqueNodes.add(n);value=mark(n, opaque(n, "op"));}
    if(profile.nativeClassExtendsMode&&ts.isClassDeclaration(n))priorClassRoots.set(n,value);
    if(profile.nativeClassImplementsMode&&ts.isInterfaceDeclaration(n))priorInterfaceRoots.set(n,value);
    if(profile.directElseIfMode)directElseIfPriorRoots.set(n,value);
    if(profile.predicateInstanceofMode)predicatePriorRoots.set(n,value);
    if(profile.overloadGuardMode)guardPriorRoots.set(n,value);
    return value;
  };
  try {
    const ir = {
      module: { op: "module", name: moduleName, sourceKind: ts.isExternalModule(file) ? "module" : "script" },
      body: file.statements.filter(n => !liraHelpers.has(n.name?.text) || n !== liraHelpers.get(n.name.text)).map(topLevel),
    };
    // If a newly rejected ambiguous group collided with an earlier top-level
    // declaration, that earlier declaration must not advertise a recovered
    // singleton as an exact module export. Keep the actual declaration text.
    ir.body=ir.body.map(value=>{
      if(value.op==="opaque"||value.op==="import"||value.op==="export")return value;
      const n=origins.get(value);
      if(!n)return value;
      const names=ts.isVariableStatement(n)?n.declarationList.declarations.flatMap(d=>bindingNames(d.name)):
        n.name&&ts.isIdentifier(n.name)?[n.name]:[];
      if(!names.some(id=>ambiguousNativeSymbols.has(checker.getSymbolAtLocation(id))))return value;
      opaqueNodes.add(n);return mark(n,opaque(n,"op"));
    });
    applyNativeProjections(ir);
    const strictFinish = bindStrictFinish({
      file, origins, mark, containsOpaque, profile, expressionSyntaxLeaves, typeSyntaxLeaves,
      strictBinders, strictConstructorBinders, strictNestedCallbackBinders, strictExpressions, strictDefaults,
      strictBareReturns, strictReturnedConditionals, strictUnbracedThens, strictOverloadConditions,
      strictOverloadReturns, strictOverloadAssignments, strictOverloadArrowArguments, strictDirectElseIfConditions,
      predicateInstanceofSites, strictOverloadGuards, directElseIfArmFlags,
      strictNestedCallbackBinderSites, strictPrimitiveExpressionSites, strictBooleanGuardSites,
      strictCompoundBooleanReturnSite, returnedListGroupingSite, strictBareBitwiseSelfAssignmentSite,
      strictWhileConditionSites, directElseChildStructure, strictGenericRestBlockArrowSite,
      ordinaryDirectElseChildren, strictTypedDefaultBlockArrowSite, strictRestValidatorArrowSite,
      strictGenericConditionalReturnSite, strictOrdinaryExpressionArrowSite, strictObjectRecordArrowSite,
      strictObjectPredicateArrowSite, strictComparatorArrowSite, strictEachArrowSite,
    });
    const appliedStrict = strictFinish.applyStrictSites(ir);
    if (profile.externals) {
      const names = externalNames(file, diagnostics);
      if (names.length) ir.module.externals = names;
    }
    const { paths, spans } = strictFinish.indexReader(ir, appliedStrict);
    const links = finalizeLexicalLinks({
      references, paths, scopeNames, opaqueNodes, signatureNodes,
      nativeTypeDeclarationNodes, ambiguousNativeSymbols, nestedNativeNodes,
      computedNativeNodes, nativeCallableNodes,
    });
    return { ...base, ir, spans, links, errors: [] };
  } catch (error) {
    if (!(error instanceof Unsupported) && !(error instanceof TriviaRefusal)) throw error;
    return { ...base, ir: null, errors: [error.diagnostic] };
  }
}
