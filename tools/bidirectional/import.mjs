import {needsModuleSpelling,moduleTokenValue} from "./module-spelling.mjs";
import { typeScriptIssues } from "./issues.mjs";
import { ts } from "./platform.mjs";
import {
  bigintToken, regexToken, isNativeInstantiationShape, isNativeConstGenericShape, isNativeDefaultClassShape,
  provedMixedRuntimeDefaultImport, provedRuntimeDefaultImport, strictCleanComparatorChainProfile, strictReturnedListGroupingProfile,
  strictBareBitwiseSelfAssignmentProfile, strictArrayLengthElseProfile, strictGenericForOfComparatorProfile,
  strictBareBitwiseInitializerProfile, strictInclusiveWhileProfile, strictDirectElseComparatorProfile, hasNativeConstructorProjection,
  hasNativeConstructorOperatorDefault, strictBinderProfile, strictConstructorBinderProfile, strictNestedCallbackBinderProfile,
  strictExpressionProfile, strictTopLevelBinaryInitializerProfile, strictTopLevelConditionalInitializerProfile,
  strictTopLevelUnaryInitializerProfile, strictRawTemplateProfile, strictDefaultExpressionProfile, strictBareReturnedArrowProfile,
  strictReturnedArrowConditionalProfile, strictUnbracedThenProfile, strictOverloadConditionProfile, strictOverloadReturnProfile,
  strictOverloadAssignmentProfile, strictOverloadArrowArgumentProfile, strictOverloadBareCallProfile, strictDirectElseIfProfile,
  strictDirectElseIfArmsProfile, strictPredicateInstanceofProfile, strictOverloadGuardProfile, strictEachArrowProfile,
  strictBooleanGuardProfile, strictCompoundBooleanReturnProfile, strictWhileConditionProfile, strictComparatorArrowProfile,
  strictObjectPredicateArrowProfile, strictObjectRecordArrowProfile, strictGenericConditionalReturnProfile, strictRestValidatorArrowProfile,
  strictTypedDefaultBlockArrowProfile, strictConstructorAssertionArgumentProfile, strictBlockInstanceofInitializerProfile,
  strictBlockCompoundConditionProfile, strictGenericRestBlockArrowProfile, strictGenericRestBlockUnaryOperandProfile,
  strictGenericRestBlockCompoundConditionProfile, strictDirectElseChildProfile, strictDirectElseChainProfile,
  strictOrdinaryExpressionArrowProfile, strictOrdinaryBlockArrowProfile, strictOrdinaryExpressionArrowBodyProfile
} from "./native-projections.mjs";
import { resolveReaderProfile } from "./reader-profile.mts";
import { bindExpressionWalkers } from "./reader-expressions.mts";
import { bindStatementWalkers } from "./reader-statements.mts";
import { bindDeclarationWalkers } from "./reader-declarations.mts";
import { bindStrictProofs } from "./reader-strict.mts";
import { compileUnit } from "./compiler.mjs";
import { identifier, opaque, range, reject, Unsupported } from "./reader-helpers.mts";
import { flags, modeledType, nativeInterfaceHeritage, nativeTypeMember, nativeTypeParameters, needsNativeInterface, plainRecord, primitive, returnType, simpleTypeParameters, type } from "./reader-types.mts";
import { directivePlan, moduleMarker, compilerComments } from "./ts-source-trivia.mjs";
import { collectSourceTrivia, TriviaRefusal, overloadConditionSuffixGap, overloadBareCallHeadGap } from "./ts-trivia-preserve.mjs";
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
  const { externals, sourceTrivia, sideEffectImports, binderMode, constructorBinderMode, nestedCallbackBinderMode, expressionMode, topLevelBinaryInitializerMode, topLevelConditionalInitializerMode, topLevelUnaryInitializerMode, rawTemplateMode, defaultMode, bareReturnMode, returnedConditionalMode, unbracedThenMode, overloadConditionMode, overloadReturnMode, overloadAssignmentMode, overloadArrowArgumentMode, overloadConditionSuffixMode, overloadBareCallMode, overloadBareCallHeadMode, directElseIfMode, directElseIfArmsMode, predicateInstanceofMode, overloadGuardMode, eachArrowMode, booleanGuardMode, compoundBooleanReturnMode, bareBitwiseSelfAssignmentMode, bareBitwiseInitializerMode, inclusiveWhileMode, whileConditionMode, comparatorArrowMode, objectPredicateArrowMode, objectRecordArrowMode, genericConditionalReturnMode, restValidatorArrowMode, typedDefaultBlockArrowMode, constructorAssertionArgumentMode, blockInstanceofInitializerMode, blockCompoundConditionMode, genericRestBlockArrowMode, genericRestBlockUnaryOperandMode, genericRestBlockCompoundConditionMode, directElseChildMode, cleanComparatorChainMode, returnedListGroupingMode, arrayLengthElseMode, genericForOfComparatorMode, directElseComparatorMode, directElseChainMode, ordinaryExpressionArrowMode, lexicalBlockMode, ordinaryBlockArrowMode, ordinaryExpressionArrowBodyMode, runtimeDefaultImportMode, mixedRuntimeDefaultImportMode, nativeClassExtendsMode, nativeClassImplementsMode, nativeUnknownCatchMode, nativeAnyCatchMode, nativeCatchPatternMode, nativeSwitchMode, nativeStringSwitchMode, nativeMemberSwitchMode, nativeForInMode, nativeDoWhileMode, nativeForAwaitMode, nativeDefaultFunctionMode, nativeDefaultClassMode, nativeConstGenericMode, nativeInstantiationMode, nativeDestructuringAssignMode, nativeAsyncGeneratorMode, signedMode, signedClauseMode, typedReceivers, nativeVoid, nativeComma, nativeBigint, nativeRegex } = profile;
  if(sourceTrivia!==undefined&&sourceTrivia!=="preserve")throw new TypeError("sourceTrivia must be preserve");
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
    if(!binderMode||!p.type||p.modifiers?.length||p.initializer||p.questionToken||p.dotDotDotToken||!ts.isIdentifier(p.name)||p.name.getText()!==p.name.text)return null;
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
  // LIRA-295: a value specialization never executes its target. Admit only
  // this actual direct declaration site and an already-modeled earlier owner.
  function nativeInstantiation(n,d,stmt){
    const plain=x=>!!x&&strictIdentifier(x)&&/^[A-Za-z_$][\w$]*$/.test(x.text);
    const token=(x,k,t)=>x?.kind===k&&x.getText(file)===t;
    if(!nativeInstantiationMode||stmt.parent!==file||!ts.isExpressionWithTypeArguments(n)||n.parent!==d||
      d.initializer!==n||d.type||!plain(d.name)||stmt.declarationList.declarations.length!==1||
      !token(stmt.declarationList.getFirstToken(file),K.ConstKeyword,"const")||
      stmt.modifiers?.some(t=>t.kind!==K.ExportKeyword)||diagnostics.length||file.parseDiagnostics?.length||
      !plain(n.expression)||n.typeArguments?.length!==1||n.typeArguments.hasTrailingComma)return null;
    const a=n.typeArguments[0],arg=token(a,K.NumberKeyword,"number")?"number":token(a,K.StringKeyword,"string")?"string":null;
    const parts=n.getChildren(file);
    if(!arg||parts.length!==4||parts[0]!==n.expression||!token(parts[1],K.LessThanToken,"<")||
      parts[2].kind!==K.SyntaxList||parts[2].getChildren(file).length!==1||parts[2].getChildren(file)[0]!==a||
      !token(parts[3],K.GreaterThanToken,">"))return null;
    const selected=(id,lane)=>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.declarations?.[0];
      return decl&&symbol.declarations.length===1&&checker.resolveName(id.text,id,lane,false)===symbol?decl:undefined;
    };
    const owner=selected(n.expression,ts.SymbolFlags.Value),sym=checker.getSymbolAtLocation(n.expression),
      alias=checker.getSymbolAtLocation(d.name);
    if(!owner||!ts.isFunctionDeclaration(owner)||owner.parent!==file||owner.end>stmt.getStart(file)||
      sym.flags!==ts.SymbolFlags.Function||sym.valueDeclaration!==owner||selected(owner.name,ts.SymbolFlags.Value)!==owner||
      !owner.body||owner.asteriskToken||owner.modifiers?.some(t=>t.kind!==K.ExportKeyword)||
      owner.typeParameters?.length!==1||owner.typeParameters.hasTrailingComma||
      owner.parameters.length!==1||owner.parameters.hasTrailingComma||
      selected(d.name,ts.SymbolFlags.Value)!==d||alias?.valueDeclaration!==d)return null;
    const t=owner.typeParameters[0],p=owner.parameters[0],ret=owner.body.statements[0],v=ret&&ts.isReturnStatement(ret)?ret.expression:undefined;
    if(!plain(t.name)||t.modifiers?.length||t.constraint||t.default||!plain(p.name)||p.modifiers?.length||
      p.dotDotDotToken||p.questionToken||p.initializer||owner.body.statements.length!==1||
      !plain(v)||selected(p.name,ts.SymbolFlags.Value)!==p||selected(v,ts.SymbolFlags.Value)!==p||
      selected(t.name,ts.SymbolFlags.Type)!==t)return null;
    const typ=checker.getTypeAtLocation(t),typeSym=checker.getSymbolAtLocation(t.name),
      ownType=x=>!!x&&ts.isTypeReferenceNode(x)&&!x.typeArguments&&plain(x.typeName)&&
        checker.getSymbolAtLocation(x.typeName)===typeSym&&checker.getTypeAtLocation(x)===typ;
    if(typeSym?.flags!==ts.SymbolFlags.TypeParameter||!ownType(p.type)||!ownType(owner.type)||
      checker.getTypeAtLocation(p)!==typ||checker.getTypeAtLocation(v)!==typ)return null;
    const original=checker.getSignaturesOfType(checker.getTypeAtLocation(n.expression),ts.SignatureKind.Call),
      specialized=checker.getSignaturesOfType(checker.getTypeAtLocation(n),ts.SignatureKind.Call),
      primitive=checker.getTypeAtLocation(a);
    if(original.length!==1||specialized.length!==1||original[0].declaration!==owner||
      specialized[0].declaration!==owner||original[0].typeParameters?.length!==1||original[0].typeParameters[0]!==typ||
      specialized[0].typeParameters?.length||original[0].parameters.length!==1||specialized[0].parameters.length!==1||
      checker.getReturnTypeOfSignature(original[0])!==typ||checker.getReturnTypeOfSignature(specialized[0])!==primitive||
      primitive.flags!==(arg==="number"?ts.TypeFlags.Number:ts.TypeFlags.String)||
      checker.getTypeOfSymbolAtLocation(specialized[0].parameters[0],n)!==primitive)return null;
    const prior=scopeNames.get(owner);
    if(prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||origins.get(prior)!==owner||
      prior.typeParams?.length!==1||prior.typeParams[0]!==t.name.text||prior.params?.length!==1||
      prior.params[0].name!==p.name.text||prior.params[0].type!==t.name.text||prior.returns!==t.name.text||
      prior.body?.length!==1||prior.body[0].op!=="return"||prior.body[0].value?.kind!=="ref"||
      prior.body[0].value.name!==p.name.text)return null;
    actualExpressionComments??=compilerComments(file);
    if(actualExpressionComments.some(c=>c.pos<stmt.end&&stmt.getStart(file)<c.end||
      c.pos<owner.end&&owner.getStart(file)<c.end))return null;
    const model={kind:"ts.instantiation",target:{kind:"ref",name:n.expression.text},typeArg:arg,text:n.getText(file)};
    if(!isNativeInstantiationShape(model))return null;
    ref(n.expression,model.target,sym);return mark(n,model);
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
  // LIRA-314: admit only a complete return site after both declarations
  // have survived modeling. Keep the existing opaque boundary otherwise.
  function ordinaryNumericFunctions(body) {
    const ordinary = new Map();
    for (const model of body) {
      if (model.op !== "define" || model.kind !== "function" || model.params?.length !== 1) continue;
      const fn = origins.get(model);
      if (!fn || !ts.isFunctionDeclaration(fn) || fn.parent !== file || !fn.body ||
          !fn.name || !strictIdentifier(fn.name) || fn.typeParameters || fn.asteriskToken ||
          fn.modifiers?.some(m => m.kind !== K.ExportKeyword) ||
          diagnostics.some(d => d.start < fn.end && d.end >= fn.getStart(file))) continue;
      const p = fn.parameters[0];
      if (!p || p.type?.kind !== K.NumberKeyword || !strictIdentifier(p.name) || p.name.text === "this" ||
          p.modifiers || p.questionToken || p.dotDotDotToken || p.initializer ||
          scopeNames.get(p) !== model.params[0] || scopeNames.get(fn) !== model) continue;
      const symbol = checker.getSymbolAtLocation(fn.name), formal = checker.getSymbolAtLocation(p.name);
      if (symbol?.declarations?.length !== 1 || symbol.valueDeclaration !== fn ||
          formal?.declarations?.length !== 1 || formal.valueDeclaration !== p) continue;
      ordinary.set(symbol, { fn, model, formal, clean: !containsOpaque(model) });
    }
    return ordinary;
  }
  function projectVoidReturns(body) {
    if (!body.some(m => m.kind === "function" && m.body?.[0]?.value?.syntax === "VoidExpression")) return;
    const ordinary = ordinaryNumericFunctions(body);
    for (const { fn, model, formal } of ordinary.values()) {
      if (model.body.length !== 1 || model.body[0].op !== "return") continue;
      const ret = model.body[0], n = origins.get(ret.value);
      if (!n || !ts.isVoidExpression(n) || ret.value.kind !== "opaque" ||
          origins.get(ret) !== fn.body.statements[0] || skipParens(fn.body.statements[0].expression) !== n ||
          containsOpaque({ ...model, body: [] })) continue;
      const operand = n.expression;
      let arg = operand;
      if (ts.isCallExpression(operand)) {
        if (!strictIdentifier(operand.expression) || operand.typeArguments || operand.questionDotToken ||
            operand.arguments.length !== 1 || operand.arguments.hasTrailingComma) continue;
        const helper = ordinary.get(checker.getSymbolAtLocation(operand.expression));
        if (!helper || helper.fn === fn || !helper.clean ||
            checker.getResolvedSignature(operand)?.declaration !== helper.fn) continue;
        arg = operand.arguments[0];
      }
      if (!strictIdentifier(arg) || checker.getSymbolAtLocation(arg) !== formal) continue;
      const text = n.getText(file);
      if (text !== "void " + (arg === operand ? arg.text : operand.expression.text + "(" + arg.text + ")")) continue;

      // Use the ordinary expression recorder for real child spans and links.
      const prior = checkpoint(), child = expr(operand);
      if (origins.get(child) !== operand || containsOpaque(child) ||
          (arg === operand ? child.kind !== "ref" :
            child.kind !== "call" || origins.get(child.callee) !== operand.expression || origins.get(child.args[0]) !== arg)) {
        rollback(prior);
        continue;
      }
      opaqueNodes.delete(n);
      ret.value = mark(n, { kind: "ts.void", expr: child, text });
    }
  }

  // Exact native literal token in a surviving ordinary
  // function. Separate literal modes share only the actual owner proof.
  function projectLiteralReturns(body, select, shape) {
    for (const model of body) {
      if(model.op!=="define"||model.kind!=="function"||model.params?.length!==0||model.body?.length!==1||model.body[0].op!=="return"||model.returns!==null)continue;
      const fn=origins.get(model),ret=model.body[0],n=origins.get(ret.value);
      if(!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!fn.name||!strictIdentifier(fn.name)||fn.type||fn.typeParameters||fn.asteriskToken||
        fn.modifiers?.some(t=>t.kind!==K.ExportKeyword)||fn.parameters.length!==0||fn.body?.statements.length!==1||
        containsOpaque({...model,body:[]})||!n||!select(n)||ret.value.kind!=="opaque"||
        diagnostics.some(d=>d.start<fn.end&&d.end>=fn.getStart(file))||file.parseDiagnostics?.length)continue;
      const symbol=checker.getSymbolAtLocation(fn.name),st=fn.body.statements[0],outer=st.expression;
      if(symbol?.declarations?.length!==1||symbol.valueDeclaration!==fn||scopeNames.get(fn)!==model||!ts.isReturnStatement(st)||origins.get(ret)!==st)continue;
      const grouped=outer!==n;
      const text=n.getText(file);
      const value=shape(text);
      if(!value||(!grouped&&n.parent!==st))continue;
      if(grouped&&(!ts.isParenthesizedExpression(outer)||outer.expression!==n||n.parent!==outer||outer.parent!==st||
        outer.getText(file)!=="("+text+")"))continue;
      actualExpressionComments??=compilerComments(file);
      if(actualExpressionComments.some(c=>c.pos<fn.end&&fn.getStart(file)<c.end))continue;
      opaqueNodes.delete(n);
      ret.value=mark(n,{...value,text,...(grouped?{grouped:true}:{})});
    }
  }
  function regexShape(text) {
    const parts=regexToken(text);
    return parts?{kind:"ts.regex_literal",...parts}:null;
  }
  // Existing #117: only one exported unannotated top-level const, with
  // a direct compiler regexp token (or one exact authored group).
  function projectRegexInitializers(body) {
    for(const m of body){
      if(m.op!=="define"||m.kind!=="constant"||m.type!==undefined||m.modifiers?.export!==true||m.init?.kind!=="opaque"||containsOpaque({...m,init:null}))continue;
      const st=origins.get(m),n=origins.get(m.init);
      if(!st||!ts.isVariableStatement(st)||st.parent!==file||st.modifiers?.length!==1||st.modifiers[0].kind!==K.ExportKeyword||
        !(st.declarationList.flags&ts.NodeFlags.Const)||st.declarationList.declarations.length!==1||!n||!ts.isRegularExpressionLiteral(n)||
        diagnostics.some(d=>d.start<st.end&&d.end>=st.getStart(file))||file.parseDiagnostics?.length)continue;
      const d=st.declarationList.declarations[0],outer=d.initializer;
      if(d.type||d.exclamationToken||!strictIdentifier(d.name)||scopeNames.get(d)!==m||!outer||outer.parent!==d)continue;
      const symbol=checker.getSymbolAtLocation(d.name);
      if(symbol?.declarations?.length!==1||symbol.valueDeclaration!==d)continue;
      const text=n.getText(file),value=regexShape(text),grouped=outer!==n;
      if(!value||(!grouped&&n.parent!==d))continue;
      if(grouped&&(!ts.isParenthesizedExpression(outer)||outer.expression!==n||n.parent!==outer||outer.getText(file)!=="("+text+")"))continue;
      actualExpressionComments??=compilerComments(file);
      if(actualExpressionComments.some(c=>c.pos<st.end&&st.getStart(file)<c.end))continue;
      opaqueNodes.delete(n);
      m.init=mark(n,{...value,text,...(grouped?{grouped:true}:{})});
    }
  }
  // LIRA-316: exactly one explicitly grouped binary comma in a complete
  // ordinary return. The left call executes even though its result is discarded.
  function projectCommaReturns(body) {
    if (!body.some(m => m.kind === "function" && m.body?.[0]?.value?.syntax === "BinaryExpression.CommaToken")) return;
    const ordinary = ordinaryNumericFunctions(body);
    for (const { fn, model, formal } of ordinary.values()) {
      if (model.body.length !== 1 || model.body[0].op !== "return") continue;
      const ret = model.body[0], n = origins.get(ret.value), statement=fn.body.statements[0], grouped=statement?.expression;
      if (!n || !ts.isBinaryExpression(n) || n.operatorToken.kind !== K.CommaToken || ret.value.kind !== "opaque" ||
          origins.get(ret) !== statement || !grouped || !ts.isParenthesizedExpression(grouped) || grouped.expression !== n ||
          containsOpaque({ ...model, body: [] })) continue;
      const {left,right,operatorToken}=n;
      if (!ts.isCallExpression(left) || !strictIdentifier(left.expression) || left.typeArguments || left.questionDotToken ||
          left.arguments.length !== 1 || left.arguments.hasTrailingComma || !strictIdentifier(right) || checker.getSymbolAtLocation(right) !== formal) continue;
      const helper=ordinary.get(checker.getSymbolAtLocation(left.expression)),arg=left.arguments[0];
      if (!helper || helper.fn === fn || helper.fn.end > fn.getStart(file) || !helper.clean ||
          checker.getResolvedSignature(left)?.declaration !== helper.fn || !strictIdentifier(arg) || checker.getSymbolAtLocation(arg) !== formal) continue;
      if (left.getText(file) !== left.expression.text + "(" + arg.text + ")" || operatorToken.getText(file) !== "," ||
          !/^[ \t]*$/.test(source.slice(left.end,operatorToken.getStart(file))) ||
          !/^[ \t]*$/.test(source.slice(operatorToken.end,right.getStart(file))) ||
          !/^[ \t]*$/.test(source.slice(grouped.getStart(file)+1,n.getStart(file))) ||
          !/^[ \t]*$/.test(source.slice(n.end,grouped.end-1))) continue;
      const prior=checkpoint(),l=expr(left),r=expr(right);
      if (origins.get(l)!==left || origins.get(r)!==right || containsOpaque(l) || containsOpaque(r) ||
          l.kind!=="call" || origins.get(l.callee)!==left.expression || origins.get(l.args[0])!==arg || r.kind!=="ref") {
        rollback(prior);continue;
      }
      opaqueNodes.delete(n);
      ret.value=mark(n,{kind:"ts.comma",left:l,right:r,operator:",",text:n.getText(file)});
      expressionSyntaxLeaves.set(ret.value,{operator:operatorToken});
    }
  }

  // LIRA-312: upgrade just the surviving opaque slot. Do not declare a
  // parameter or rebuild links: the receiver is owned by the function.
  function typedReceiverSlot(owner) {
    if (owner.op !== "define" || owner.kind !== "function" || owner.params?.[0]?.kind !== "opaque") return;
    const fn = origins.get(owner);
    if (!fn || !ts.isFunctionDeclaration(fn) || fn.parent !== file || !fn.name || !fn.body ||
        fn.typeParameters || fn.asteriskToken || fn.modifiers?.some(m => m.kind !== K.ExportKeyword) ||
        fn.parameters.length !== 2 || fn.parameters.hasTrailingComma ||
        diagnostics.some(d => d.start < fn.end && d.end >= fn.getStart(file))) return;
    const [p, arg] = fn.parameters;
    const ref = p.type;
    if (!strictIdentifier(p.name) || ts.identifierToKeywordKind(p.name) !== K.ThisKeyword ||
        !ref || !ts.isTypeReferenceNode(ref) || !strictIdentifier(ref.typeName) || ref.typeArguments ||
        !strictIdentifier(arg.name) || arg.type?.kind !== K.NumberKeyword ||
        fn.parameters.some(x => x.modifiers || x.questionToken || x.dotDotDotToken || x.initializer) ||
        origins.get(owner.params[0]) !== p || origins.get(owner.params[1]) !== arg ||
        containsOpaque({ ...owner, params: owner.params.slice(1) })) return;
    const text = p.getText(file);
    if (text !== "this:" + ref.typeName.text && text !== "this: " + ref.typeName.text) return;
    if (source.slice(p.pos, p.getStart(file)).trim() || source.slice(p.end, arg.getStart(file)).trim() !== ",") return;

    const unique = node => {
      const symbol = checker.getSymbolAtLocation(node.name);
      return symbol?.declarations?.length === 1 && symbol.declarations[0] === node ? symbol : undefined;
    };
    const receiver = checker.getSymbolAtLocation(ref.typeName);
    const decl = receiver?.declarations?.[0];
    if (!decl || !ts.isInterfaceDeclaration(decl) || decl.parent !== file || unique(decl) !== receiver ||
        decl.typeParameters || decl.heritageClauses || decl.modifiers?.some(m => m.kind !== K.ExportKeyword) ||
        decl.members.length !== 1 || !ts.isPropertySignature(decl.members[0]) ||
        !strictIdentifier(decl.members[0].name) || decl.members[0].questionToken || decl.members[0].modifiers ||
        decl.members[0].type?.kind !== K.NumberKeyword || checker.getTypeAtLocation(ref).symbol !== receiver) return;
    const signature = checker.getSignatureFromDeclaration(fn);
    if (!unique(fn) || signature?.declaration !== fn || !signature.thisParameter ||
        signature.thisParameter !== unique(p) || signature.parameters.length !== 1 ||
        signature.parameters[0] !== unique(arg)) return;
    return { kind: "ts.this_parameter", type: ref.typeName.text, text };
  }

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
    expressionMode, returnedConditionalMode, overloadConditionMode, defaultMode, bareReturnMode,
    unbracedThenMode, overloadReturnMode, overloadAssignmentMode, overloadArrowArgumentMode,
    overloadConditionSuffixMode, overloadBareCallMode, overloadBareCallHeadMode, directElseIfMode,
    directElseIfArmsMode, predicateInstanceofMode, overloadGuardMode, eachArrowMode, booleanGuardMode,
    compoundBooleanReturnMode, bareBitwiseSelfAssignmentMode, bareBitwiseInitializerMode, inclusiveWhileMode,
    whileConditionMode, comparatorArrowMode, objectPredicateArrowMode, objectRecordArrowMode,
    genericConditionalReturnMode, restValidatorArrowMode, typedDefaultBlockArrowMode,
    constructorAssertionArgumentMode, blockInstanceofInitializerMode, blockCompoundConditionMode,
    genericRestBlockArrowMode, genericRestBlockUnaryOperandMode, genericRestBlockCompoundConditionMode,
    directElseChildMode, cleanComparatorChainMode, returnedListGroupingMode, arrayLengthElseMode,
    genericForOfComparatorMode, directElseComparatorMode, directElseChainMode, ordinaryExpressionArrowMode,
    ordinaryBlockArrowMode, ordinaryExpressionArrowBodyMode, topLevelBinaryInitializerMode,
    topLevelConditionalInitializerMode, topLevelUnaryInitializerMode, rawTemplateMode,
    constructorBinderMode, nestedCallbackBinderMode,
    get expr() { return expr; },
    get actualExpressionComments() { return actualExpressionComments; },
    set actualExpressionComments(value) { actualExpressionComments = value; },
  }));
  const liraHelpers = new Map(file.statements
    .filter(n => ts.isFunctionDeclaration(n) && n.name && Object.hasOwn(TS_HELPERS, n.name.text) && n.getText() === TS_HELPERS[n.name.text])
    .map(n => [n.name.text, n]));
  const expressionCtx = {
    K, file, checker, diagnostics, typeContext, signedMode,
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
    expressionSyntaxLeaves, containsOpaque, nestedNativeNodes,
    lexicalBlockMode, nativeAnyCatchMode, nativeCatchPatternMode, nativeDestructuringAssignMode,
    nativeDoWhileMode, nativeForAwaitMode, nativeForInMode, nativeMemberSwitchMode,
    nativeStringSwitchMode, nativeSwitchMode, nativeUnknownCatchMode, signedClauseMode, signedMode,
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
    typeSyntaxLeaves, priorClassRoots, priorInterfaceRoots,
    sideEffectImports, mixedRuntimeDefaultImportMode, runtimeDefaultImportMode,
    nativeAsyncGeneratorMode, nativeClassExtendsMode, nativeClassImplementsMode, nativeConstGenericMode,
    nativeDefaultClassMode, nativeDefaultFunctionMode, overloadConditionMode, directElseIfMode,
    predicateInstanceofMode, overloadGuardMode,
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
    if(nativeClassExtendsMode&&ts.isClassDeclaration(n))priorClassRoots.set(n,value);
    if(nativeClassImplementsMode&&ts.isInterfaceDeclaration(n))priorInterfaceRoots.set(n,value);
    if(directElseIfMode)directElseIfPriorRoots.set(n,value);
    if(predicateInstanceofMode)predicatePriorRoots.set(n,value);
    if(overloadGuardMode)guardPriorRoots.set(n,value);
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
    if (typedReceivers) {
      // A discarded comment in a sibling can otherwise turn a historically
      // opaque parameter into an eligible one on reprint. Upgrade atomically.
      const owners = ir.body.filter(o => o.kind === "function" &&
        origins.get(o)?.parameters?.[0]?.name?.text === "this");
      const slots = owners.map(typedReceiverSlot);
      if (slots.every(Boolean)) owners.forEach((owner, i) => {
        const p = origins.get(owner.params[0]);
        owner.params[0] = mark(p, slots[i]);
        opaqueNodes.delete(p);
      });
    }
    if (nativeVoid) projectVoidReturns(ir.body);
    if (nativeComma) projectCommaReturns(ir.body);
    if (nativeBigint) projectLiteralReturns(ir.body,ts.isBigIntLiteral,text=>bigintToken(text)?{kind:"ts.bigint_literal"}:null);
    if (nativeRegex) {projectLiteralReturns(ir.body,ts.isRegularExpressionLiteral,regexShape);projectRegexInitializers(ir.body);}
    strictNestedCallbackBinderSites(ir);
    const primitiveBinarySites=strictPrimitiveExpressionSites(ir);
    let usedStrictBooleanGuards=false;
    if(booleanGuardMode)for(const model of ir.body)for(const site of strictBooleanGuardSites(model)){
      if(site.bare)site.value.bareBooleanGuardThen=true;
      if(site.compound){
        site.value.condition.bareBooleanGuardCondition=true;site.value.condition.text=site.root.getText(file);
        for(const [m,token,spelling]of site.leaves){m.operator=spelling;expressionSyntaxLeaves.set(m,{operator:token});}
      }
      usedStrictBooleanGuards=true;
    }
    let usedStrictCompoundBooleanReturns=false;
    if(compoundBooleanReturnMode)for(const model of ir.body){
      const site=strictCompoundBooleanReturnSite(ir,model);
      if(!site)continue;
      const {value,group,open,close,leaves}=site;
      Object.assign(value,{compoundBooleanReturn:true,text:group.getText(file),groupOpen:"(",groupClose:")"});
      expressionSyntaxLeaves.set(value,{groupOpen:open,groupClose:close});
      for(const [m,token,spelling]of leaves){m.operator=spelling;expressionSyntaxLeaves.set(m,{operator:token});}
      usedStrictCompoundBooleanReturns=true;
    }
    let usedStrictReturnedListGroups=false;
    if(returnedListGroupingMode)for(const model of ir.body){const sites=returnedListGroupingSite(model);if(!sites)continue;
      for(const site of sites)for(const {node,value,leaves} of site.staged){mark(node,value);expressionSyntaxLeaves.set(value,leaves);}
      for(const site of sites)site.container[site.key]=site.value;
      usedStrictReturnedListGroups=true;
    }
    let usedStrictBareBitwiseSelfAssignments=false;
    if(bareBitwiseSelfAssignmentMode)for(const model of ir.body){const site=strictBareBitwiseSelfAssignmentSite(model);if(site){site.value.bareBitwiseSelfAssignmentRhs=true;expressionSyntaxLeaves.set(site.value,{operator:site.node.operatorToken});usedStrictBareBitwiseSelfAssignments=true;}}
    let usedStrictWhileConditions=false,usedStrictInclusiveWhiles=false,usedStrictBareBitwiseInitializers=false;
    if(whileConditionMode||inclusiveWhileMode)for(const model of ir.body)for(const {condition,root,inclusive,midpoint}of strictWhileConditionSites(model)){
      // Preserve object identity, origins and both existing lexical ref
      // children. Only an independently proved bare compiler root changes.
      delete condition.op;
      Object.assign(condition,{kind:"ts.grouped_binary",operator:inclusive?"<=":"<",text:root.getText(file),bareWhileCondition:true});
      expressionSyntaxLeaves.set(condition,{operator:root.operatorToken});
      if(inclusive)usedStrictInclusiveWhiles=true;else usedStrictWhileConditions=true;
      if(midpoint){midpoint.value.bareBitwiseInitializer=true;expressionSyntaxLeaves.set(midpoint.value,{operator:midpoint.node.operatorToken});usedStrictBareBitwiseInitializers=true;}
    }
    let usedStrictDirectElseChildren=false,usedStrictDirectElseChains=false,usedStrictDirectElseComparators=false,usedStrictGenericForOfComparators=false,usedStrictArrayLengthElses=false,usedStrictCleanComparatorChains=false;
    const directElseChildAt=(n,w)=>{
      if(directElseChildMode&&directElseChildStructure(n,w)){w.directElseChild=true;usedStrictDirectElseChildren=true;}
    };
    let usedStrictGenericRestBlockArrows=false,usedStrictGenericRestBlockUnaryOperands=false,usedStrictGenericRestBlockCompoundConditions=false;
    if(genericRestBlockArrowMode)for(const model of ir.body){
      const site=strictGenericRestBlockArrowSite(ir,model);
      if(!site)continue;
      site.lambda.bareGenericRestBlockArrowInitializer=true;usedStrictGenericRestBlockArrows=true;
      if(site.bareUnary){site.bareUnary.bareGenericRestBlockUnaryOperand=true;usedStrictGenericRestBlockUnaryOperands=true;}
      if(site.bareAnd){site.bareAnd.bareGenericRestBlockAndCondition=true;usedStrictGenericRestBlockCompoundConditions=true;}
      if(site.bareIn){site.bareIn.bareGenericRestBlockInOperand=true;usedStrictGenericRestBlockCompoundConditions=true;}
      directElseChildAt(site.outer,site.om);
    }
    if(directElseChildMode)for(const model of ir.body)for(const {n,w,chain,comparator,cleanComparatorChain} of ordinaryDirectElseChildren(model,ir.body)){
      if(cleanComparatorChain){
        for(const site of cleanComparatorChain.stages)for(const {node,value,leaves} of site.staged){mark(node,value);strictExpressions.add(value);expressionSyntaxLeaves.set(value,leaves);}
        for(const site of cleanComparatorChain.stages)site.container.condition=site.value;
        for(const edge of cleanComparatorChain.edges)edge.w.directElseChild=true;
        usedStrictDirectElseChildren=usedStrictDirectElseChains=usedStrictCleanComparatorChains=true;
      }else if(chain){
        for(const edge of chain)edge.w.directElseChild=true;
        usedStrictDirectElseChildren=usedStrictDirectElseChains=true;
      }else if(comparator){
        // All actual compiler/owner/ref and existing writer checks survived.
        // Preserve the model object and children/origins; commit the two
        // related projections together, never a partial new mode.
        const {inner,node}=comparator;
        delete inner.op;Object.assign(inner,{kind:"ts.grouped_binary",operator:comparator.arrayLength?"<":">",text:node.getText(file)});
        if(comparator.arrayLength){const {plus,plusNode}=comparator;delete plus.op;Object.assign(plus,{kind:"ts.grouped_binary",operator:"+",text:plusNode.getText(file)});strictExpressions.add(plus);expressionSyntaxLeaves.set(plus,{operator:plusNode.operatorToken});}
        strictExpressions.add(inner);expressionSyntaxLeaves.set(inner,{operator:node.operatorToken});
        w.directElseChild=true;usedStrictDirectElseChildren=true;if(comparator.arrayLength)usedStrictArrayLengthElses=true;else if(comparator.generic)usedStrictGenericForOfComparators=true;else usedStrictDirectElseComparators=true;
      }else directElseChildAt(n,w);
    }
    let usedStrictTypedDefaultBlockArrows=false,usedStrictConstructorAssertionArguments=false,usedStrictBlockInstanceofInitializers=false,usedStrictBlockCompoundConditions=false;
    if(typedDefaultBlockArrowMode)for(const model of ir.body){
      const site=strictTypedDefaultBlockArrowSite(ir,model);if(!site)continue;
      const {lambda,bareArgs,bareInstanceof,bareConditionNodes}=site;
      lambda.bareTypedDefaultBlockArrowInitializer=true;
      for(const arg of bareArgs){arg.bareConstructorAssertionArgument=true;usedStrictConstructorAssertionArguments=true;}
      if(bareInstanceof){bareInstanceof.bareTypedDefaultBlockInstanceofInitializer=true;usedStrictBlockInstanceofInitializers=true;}
      for(const node of bareConditionNodes){node.bareTypedDefaultBlockConditionGroup=true;usedStrictBlockCompoundConditions=true;}
      usedStrictTypedDefaultBlockArrows=true;
    }
    let usedStrictRestValidatorArrows=false;
    if(restValidatorArrowMode)for(const model of ir.body){
      const site=strictRestValidatorArrowSite(ir,model);if(!site)continue;
      const {lambda,arrow,flags,leaves}=site;
      for(const [i,k]of ["bareRestValidatorInitializer","bareRestValidatorCondition","bareRestValidatorUnaryOperand","bareRestValidatorComparison"].entries())if(flags[i])lambda[k]=true;
      lambda.text=arrow.getText(file);lambda.arrowToken="=>";expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
      for(const [w,t,spell]of leaves){w.operator=spell;expressionSyntaxLeaves.set(w,{operator:t});}
      usedStrictRestValidatorArrows=true;
    }
    let usedStrictGenericConditionalReturns=false;
    if(genericConditionalReturnMode)for(const model of ir.body){
      const site=strictGenericConditionalReturnSite(ir,model);if(!site)continue;
      const {v,root,n,flags,leaves}=site;
      for(const [i,k]of ["bareGenericConditionalReturn","bareGenericConditionalComparison","bareGenericConditionalFirstNullish","bareGenericConditionalSecondNullish"].entries())if(flags[i])v[k]=true;
      v.text=root.getText(file);v.value.questionToken="?";v.value.colonToken=":";expressionSyntaxLeaves.set(v.value,{questionToken:n.questionToken,colonToken:n.colonToken});
      for(const [w,t,spell]of leaves){w.operator=spell;expressionSyntaxLeaves.set(w,{operator:t});}
      usedStrictGenericConditionalReturns=true;
    }
    let usedStrictOrdinaryExpressionArrows=primitiveBinarySites.bareArrows;
    if(ordinaryExpressionArrowMode)for(const model of ir.body){
      const lambda=strictOrdinaryExpressionArrowSite(ir,model);
      if(lambda){lambda.bareOrdinaryExpressionArrowInitializer=true;usedStrictOrdinaryExpressionArrows=true;}
    }
    let usedStrictObjectRecordArrows=false;
    if(objectRecordArrowMode)for(const model of ir.body){
      const site=strictObjectRecordArrowSite(ir,model);if(!site)continue;
      const {lambda,arrow,fields,params,ret}=site;
      lambda.bareObjectRecordArrowInitializer=true;lambda.text=arrow.getText(file);lambda.arrowToken="=>";
      expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
      for(const [i,p]of params.entries())expressionSyntaxLeaves.set(lambda.params[i],{name:p.name,type:p.type});
      expressionSyntaxLeaves.set(lambda.returns,{name:ret.typeName,"args/0":ret.typeArguments[0]});
      for(const [m,f]of fields){origins.set(m,f);expressionSyntaxLeaves.set(m,{name:f.name});}
      usedStrictObjectRecordArrows=true;
    }
    let usedStrictObjectPredicateArrows=false;
    if(objectPredicateArrowMode)for(const model of ir.body){
      const site=strictObjectPredicateArrowSite(model);if(!site)continue;
      const {lambda,arrow,facets,leaves}=site;
      for(const [i,key] of ["bareObjectPredicateArrowInitializer","bareObjectPredicateArrowBody","bareObjectPredicateArrowLeft","bareObjectPredicateArrowRight"].entries())if(facets[i])lambda[key]=true;
      lambda.text=arrow.getText(file);lambda.arrowToken="=>";
      expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
      for(const [m,token,spelling]of leaves){m.operator=spelling;expressionSyntaxLeaves.set(m,{operator:token});}
      usedStrictObjectPredicateArrows=true;
    }
    let usedStrictComparatorArrows=false;
    if(comparatorArrowMode)for(const model of ir.body){
      const site=strictComparatorArrowSite(ir,model);
      if(!site)continue;
      const {lambda,arrow,unary,operator,bareArgument,bareOperand}=site;
      if(bareArgument)lambda.bareComparatorArrowArgument=true;
      if(bareOperand){lambda.bareComparatorUnaryOperand=true;unary.operator="-";expressionSyntaxLeaves.set(unary,{operator});}
      lambda.text=arrow.getText(file);lambda.arrowToken="=>";
      expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
      usedStrictComparatorArrows=true;
    }
    let usedStrictEachArrows=false;
    // The complete actual owner and its forward helper already survive in
    // ir.body. No tentative admission can mutate earlier lexical recovery.
    if(eachArrowMode)for(const model of ir.body){
      const sites=strictEachArrowSite(ir,model);
      if(!sites)continue;
      for(const {lambda,arrow,bareArgument,bareFormal}of sites){
        if(!bareArgument&&!bareFormal)continue;
        if(bareArgument)lambda.bareEachArrowArgument=true;
        if(bareFormal)lambda.bareEachArrowParameter=true;
        lambda.text=arrow.getText(file);lambda.arrowToken="=>";
        expressionSyntaxLeaves.set(lambda,{arrowToken:arrow.equalsGreaterThanToken});
        usedStrictEachArrows=true;
      }
    }
    if (externals) {
      const names = externalNames(file, diagnostics);
      if (names.length) ir.module.externals = names;
    }
    const paths = new WeakMap();
    const spans = {};
    let usedStrictBinders=false,usedStrictConstructorBinders=false,usedStrictNestedCallbackBinders=false,usedStrictExpressions=false,usedStrictDefaults=false,usedStrictBareReturns=false,usedStrictReturnedConditionals=false,usedStrictUnbracedThens=false,usedStrictOverloadConditions=false,usedStrictOverloadReturns=false,usedStrictOverloadAssignments=false,usedStrictOverloadArrowArguments=false,usedStrictOverloadBareCalls=false,usedStrictDirectElseIf=false,usedStrictDirectElseIfArms=false,usedStrictPredicateInstanceof=false,usedStrictOverloadGuard=false;
    function index(value, path) {
      if (!value || typeof value !== "object") return;
      paths.set(value, path);
      if (origins.has(value)) spans[path] = range(origins.get(value));
      if(strictBinders.has(value))usedStrictBinders=true;
      if(strictNestedCallbackBinders.has(value)){
        const {p,owner,cls}=strictNestedCallbackBinders.get(value),site=/^\/body\/(\d+)(?:\/members\/(\d+))?\/params\/(\d+)\/type$/u.exec(path);
        const root=site&&ir.body[Number(site[1])],member=cls?root?.members?.[Number(site?.[2])]:root,param=member?.params?.[Number(site?.[3])];
        if(!site||!!site[2]!==!!cls||root?.op!=="define"||cls&&(root.kind!=="class"||origins.get(root)!==cls)||member?.op!=="define"||member.kind!==(cls?"method":"function")||origins.get(member)!==owner||origins.get(param)!==p||param.type!==value)throw new TriviaRefusal({pos:p.getStart(file),end:p.end},"Strict nested callback binder requires its complete modeled ordinary parameter owner");
        usedStrictNestedCallbackBinders=true;
      }
      if(strictConstructorBinders.has(value)){
        // Only a surviving exact modeled constructor parameter can advertise
        // the new mode, never a speculative type under a different owner.
        const {p,ctor,cls}=strictConstructorBinders.get(value),site=/^\/body\/(\d+)\/members\/(\d+)\/params\/(\d+)\/type$/u.exec(path),model=site&&ir.body[Number(site[1])],member=model?.members?.[Number(site?.[2])],param=member?.params?.[Number(site?.[3])];
        if(!site||model?.op!=="define"||model.kind!=="class"||model.nativeComputedText!==undefined||origins.get(model)!==cls||member?.op!=="define"||member.kind!=="constructor"||origins.get(member)!==ctor||param?.kind!=="ts.parameter_property"||origins.get(param)!==p||param.type!==value)throw new TriviaRefusal({pos:p.getStart(file),end:p.end},"Strict nested constructor binder requires its complete modeled parameter-property owner");
        usedStrictConstructorBinders=true;
      }
      if(strictOverloadConditions.has(value)){
        const site=strictOverloadConditions.get(value),{root,statement,owner,declarations}=site,found=/^\/body\/(\d+)\/body\/(\d+)\/condition(?:\/|$)/u.exec(path);
        const i=found&&Number(found[1]),j=found&&Number(found[2]),model=found&&ir.body[i],ifModel=model?.body?.[j],expected=found&&"/body/"+i+"/body/"+j+"/condition",first=i-declarations.length+1;
        const fail=()=>{throw new TriviaRefusal({pos:root.getStart(file),end:root.end},"Strict overload condition requires its complete modeled signature group and actual direct if owner");};
        if(!found||first<0||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||!Array.isArray(model.body)||model.body.length!==owner.body.statements.length||!model.body.every((child,k)=>origins.get(child)===owner.body.statements[k])||ifModel?.op!=="if"||origins.get(ifModel)!==statement||origins.get(ifModel.condition)!==root||strictOverloadConditions.get(ifModel.condition)!==site||!(path===expected||path.startsWith(expected+"/")))fail();
        for(const [k,d]of declarations.entries()){
          const item=ir.body[first+k],implementation=d===owner;
          if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(implementation?"define":"ts.signature")||implementation&&item!==model||!Array.isArray(item.params)||item.params.length!==d.parameters.length||!item.params.every((param,l)=>origins.get(param)===d.parameters[l]&&param.name===d.parameters[l].name.text)||containsOpaque({params:item.params,returns:item.returns,typeBounds:item.typeBounds}))fail();
        }
        usedStrictOverloadConditions=true;
      }
      if(strictDirectElseIfConditions.has(value)){
        const site=strictDirectElseIfConditions.get(value),{root,inner,outer,owner,block,j,declaration,init,formals,receiver,helper,a,b,c}=site;
        const found=/^\/body\/(\d+)\/body\/(\d+)\/else\/0\/condition$/u.exec(path),model=found&&ir.body[Number(found[1])],om=model?.body?.[j],im=om?.else?.[0],local=model?.body?.[j-1];
        const fail=()=>{throw new TriviaRefusal({pos:root.getStart(file),end:root.end},"Strict direct else-if requires its exact surviving modeled owner and operands");};
        function ref(n,v){return v?.kind==="ref"&&v.name===n.text&&origins.get(v)===n;}
        function member(n,v){return v?.kind==="member"&&v.parts?.length===2&&v.parts[0]===n.expression.text&&v.parts[1]===n.name.text&&origins.get(v)===n;}
        function cond(n,v){return v?.kind==="ts.grouped_binary"&&v.operator==="==="&&v.text===n.getText(file)&&origins.get(v)===n&&ref(n.left,v.left)&&member(n.right,v.right);}
        function call(n,v){return v?.op==="call"&&origins.get(v)===n&&member(n.expression.expression,v.callee)&&v.args?.length===n.expression.arguments.length&&v.args.every((a,k)=>ref(n.expression.arguments[k],a));}
        function binder(d){return ir.body.some(m=>origins.get(m)===d&&(ts.isEnumDeclaration(d)?m.op==="opaque"&&m.syntax==="EnumDeclaration"&&m.text===d.getText(file):m.op==="define"&&m.kind==="function")||m.op==="import"&&m.items?.some(x=>origins.get(x)===d));}
        const set=im?.else?.[0],e=c.expression;
        if(!found||Number(found[2])!==j||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||model.body.length!==block.statements.length||!model.body.every((child,k)=>origins.get(child)===block.statements[k])||model.params?.length!==formals.length||!model.params.every((p,k)=>origins.get(p)===formals[k]&&p.name===formals[k].name.text)||containsOpaque({params:model.params,returns:model.returns})||local?.kind!=="constant"||origins.get(local)!==declaration||local.init?.kind!=="call"||origins.get(local.init)!==init||!ref(init.expression,local.init.callee)||local.init.args?.length!==1||!ref(init.arguments[0],local.init.args[0])||!binder(receiver)||!binder(helper)||om?.op!=="if"||origins.get(om)!==outer||om.directElseIf!==true||om.unbracedThen!==undefined||!cond(outer.expression,om.condition)||om.then?.length!==1||!call(a,om.then[0])||om.else?.length!==1||im?.op!=="if"||origins.get(im)!==inner||im.condition!==value||!cond(root,value)||im.then?.length!==1||!call(b,im.then[0])||im.else?.length!==1||set?.op!=="set"||origins.get(set)!==c||set.target?.kind!=="index"||origins.get(set.target)!==e.left||!ref(e.left.expression,set.target.target)||!ref(e.left.argumentExpression,set.target.index)||!ref(e.right,set.value))fail();
        // The existing owner/operands proof above is mandatory before
        // either independent bare-arm flag may survive or declare its mode.
        const flags=directElseIfArmFlags(site),prior=site.armFlags??{};
        for(const k of ["bareElseIfThen","bareElseIfFinalElse"]){
          if(prior[k]!==flags[k]||om[k]!==flags[k]||Object.hasOwn(om,k)!==Object.hasOwn(flags,k))fail();
        }
        if(flags.bareElseIfThen||flags.bareElseIfFinalElse)usedStrictDirectElseIfArms=true;
        usedStrictDirectElseIf=true;
      }
      if(strictOverloadGuards.has(value)){
        const g=strictOverloadGuards.get(value),found=/^\/body\/(\d+)\/body\/0$/u.exec(path),model=found&&ir.body[Number(found[1])],first=found&&Number(found[1])-1;
        if(!found||first<0||model!==g.header||origins.get(model)!==g.owner||model.body.length!==2||!model.body.every((m,i)=>origins.get(m)===g.owner.body.statements[i])||model.body[0]!==value||origins.get(value)!==g.n||model.params.length!==1||origins.get(model.params[0])!==g.formal||origins.get(ir.body[first])!==g.declarations[0]||ir.body[first]?.op!=="ts.signature"||!ir.body.includes(g.helperModel)||origins.get(g.helperModel)!==g.helper||!ir.body.includes(g.prior)||origins.get(g.prior)!==g.im||!g.prior.items.some(x=>origins.get(x)===g.binding)||origins.get(value.condition)!==g.root||origins.get(value.condition.expr)!==g.operand||value.condition.bareOverloadGuardCondition!==(g.grouped?undefined:true)||value.bareOverloadGuardThen!==(g.bare?true:undefined)||origins.get(value.then[0])!==g.statement)throw new TriviaRefusal({pos:g.n.getStart(file),end:g.n.end},"Strict overload guard requires its complete modeled owner and actual bindings");
        usedStrictOverloadGuard=true;
      }
      if(predicateInstanceofSites.has(value)){
        const {n,ret,block,owner,p,pred,header,binding,prior,importRoot}=predicateInstanceofSites.get(value),found=/^\/body\/(\d+)\/body\/0\/value$/u.exec(path),model=found&&ir.body[Number(found[1])],statement=model?.body?.[0];
        const fail=()=>{throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict predicate instanceof requires its exact surviving modeled return and binder");};
        if(!found||model!==header||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||model.params?.length!==1||origins.get(model.params[0])!==p||model.params[0].name!==p.name.text||model.returns?.kind!=="ts.predicate"||origins.get(model.returns)!==pred||model.returns.parameter!==p.name.text||model.returns.type!==pred.type.typeName.text||model.body?.length!==1||statement?.op!=="return"||origins.get(statement)!==ret||statement.value!==value||origins.get(value)!==n||value.kind!=="ts.instanceof"||value.operator!=="instanceof"||value.text!==n.getText(file)||value.barePredicateInstanceof!==true||value.left.kind!=="ref"||origins.get(value.left)!==n.left||value.left.name!==p.name.text||value.right.kind!=="ref"||origins.get(value.right)!==n.right||value.right.name!==n.right.text||!ir.body.includes(prior)||origins.get(prior)!==(importRoot??binding)||importRoot&&!prior.items?.some(x=>origins.get(x)===binding))fail();
        usedStrictPredicateInstanceof=true;
      }
      if(strictExpressions.has(value))usedStrictExpressions=true;
      if(strictDefaults.has(value))usedStrictDefaults=true;
      if(strictBareReturns.has(value))usedStrictBareReturns=true;
      if(strictReturnedConditionals.has(value))usedStrictReturnedConditionals=true;
      if(strictOverloadArrowArguments.has(value)){
        const site=strictOverloadArrowArguments.get(value),{n,owner,declarations,earlier,guard,formal,bare,block,next,statement,stmt,root,invoke,receiver,receiverModel,arrow,lambda,param,pat,mp,body,bodyModel}=site,found=/^\/body\/(\d+)\/body\/(\d+)\/then\/0\/value\/args\/0$/u.exec(path);
        const i=found&&Number(found[1]),j=found&&Number(found[2]),model=found&&ir.body[i],ifModel=model?.body?.[j],first=i-declarations.length+1;
        const fail=()=>{throw new TriviaRefusal({pos:arrow.getStart(file),end:arrow.end},"Strict bare arrow argument requires its complete modeled overload group, direct library invoke, contextual arrow and actual bindings");};
        if(!found||first<0||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||model.body.length!==owner.body.statements.length||!model.body.every((child,k)=>origins.get(child)===owner.body.statements[k])||!earlier.some(d=>{const c=model.body[owner.body.statements.indexOf(d)]?.condition;return strictOverloadConditions.get(c)?.statement===d;})||ifModel!==site.value||origins.get(ifModel)!==n||ifModel.else!==null||origins.get(ifModel.condition)!==n.expression||origins.get(model.params[owner.parameters.indexOf(guard)])!==guard||origins.get(model.params[owner.parameters.indexOf(formal)])!==formal||(bare?(n.thenStatement!==statement||statement.parent!==n||ifModel.unbracedThen!==true||next&&origins.get(model.body[j+1])!==next):(n.thenStatement!==block||block.statements.length!==1||ifModel.unbracedThen!==undefined))||ifModel.then.length!==1||ifModel.then[0]!==stmt||origins.get(stmt)!==statement||stmt.value!==invoke||origins.get(invoke)!==root||invoke.receiver!==receiverModel||origins.get(receiverModel)!==receiver||origins.get(receiverModel.args[0])!==receiver.arguments[0]||invoke.args.length!==1||invoke.args[0]!==lambda||value!==lambda||origins.get(value)!==arrow||value.bareArrowArgument!==true||value.text!==arrow.getText(file)||value.params[0]!==mp||origins.get(mp)!==param||origins.get(mp.pattern)!==pat||!mp.pattern.elements.every((e,k)=>origins.get(e)===pat.elements[k]&&origins.get(e.target)===pat.elements[k].name)||value.expression!==bodyModel||origins.get(bodyModel)!==body||origins.get(bodyModel.callee)!==body.expression||!bodyModel.args.every((a,k)=>origins.get(a)===body.arguments[k]))fail();
        for(const [k,d]of declarations.entries()){
          const item=ir.body[first+k];if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(d===owner?"define":"ts.signature")||d===owner&&item!==model)fail();
        }
        usedStrictOverloadArrowArguments=true;if(bare){usedStrictOverloadBareCalls=true;usedStrictUnbracedThens=true;}
      }
      if(strictOverloadAssignments.has(value)){
        const {n,condition,owner,declarations,block,statement,set,root,chain,terminal,terminalModel,formal,paramIndex,binding,leafParam}=strictOverloadAssignments.get(value),found=/^\/body\/(\d+)\/body\/(\d+)\/then\/0\/value$/u.exec(path);
        const i=found&&Number(found[1]),j=found&&Number(found[2]),model=found&&ir.body[i],ifModel=model?.body?.[j],first=i-declarations.length+1,param=model?.params?.[paramIndex];
        const fail=()=>{throw new TriviaRefusal({pos:root.getStart(file),end:root.end},"Strict bare assignment RHS requires its complete modeled overload condition, sole member-set chain and actual binder");};
        if(!found||first<0||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||!Array.isArray(model.body)||model.body.length!==owner.body.statements.length||!model.body.every((child,k)=>origins.get(child)===owner.body.statements[k])||ifModel?.op!=="if"||origins.get(ifModel)!==n||ifModel.else!==null||strictOverloadConditions.get(ifModel.condition)!==condition||origins.get(ifModel.condition)!==condition.root||n.thenStatement!==block||block.statements.length!==1||ifModel.then.length!==1||ifModel.then[0]!==set||origins.get(set)!==statement||set.op!=="set"||set.value!==value||value.bareAssignmentRhs!==true||origins.get(set.target)!==root.left||origins.get(param)!==formal||param.name!==formal.name.text)fail();
        for(const [k,d]of declarations.entries()){
          const item=ir.body[first+k];if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(d===owner?"define":"ts.signature")||d===owner&&item!==model)fail();
        }
        let cursor=value;
        for(const entry of chain){
          if(cursor!==entry.model||origins.get(cursor)!==entry.node||cursor.operator!=="="||cursor.text!==entry.node.getText(file)||cursor.target!==entry.target||origins.get(cursor.target)!==entry.node.left)fail();
          cursor=cursor.right;
        }
        const leaf=leafParam>=0?model.params[leafParam]:ir.body.find(item=>origins.get(item)===binding);
        if(cursor!==terminalModel||origins.get(cursor)!==terminal||origins.get(cursor.expr)!==terminal.expression||origins.get(cursor.annotation)!==terminal.type||origins.get(cursor.annotation.type)!==terminal.type||origins.get(leaf)!==binding||leaf.name!==cursor.expr.name||leafParam<0&&(leaf.op!=="define"||leaf.kind!=="function"))fail();
        usedStrictOverloadAssignments=true;
      }
      if(strictOverloadReturns.has(value)){
        const {n,then,operand,formal,paramIndex,condition,owner,declarations,i}=strictOverloadReturns.get(value),found=/^\/body\/(\d+)\/body\/(\d+)$/u.exec(path);
        const root=found&&Number(found[1]),j=found&&Number(found[2]),model=found&&ir.body[root],first=root-declarations.length+1,param=model?.params?.[paramIndex];
        const fail=()=>{throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict overload bare formal return requires its complete modeled signature group, condition and implementation formal");};
        if(!found||first<0||j!==i||model?.op!=="define"||model.kind!=="function"||origins.get(model)!==owner||!Array.isArray(model.body)||model.body.length!==owner.body.statements.length||!model.body.every((child,k)=>origins.get(child)===owner.body.statements[k])||model.body[j]!==value||origins.get(value)!==n||value.op!=="if"||value.unbracedThen!==true||value.else!==null||strictOverloadConditions.get(value.condition)!==condition||origins.get(value.condition)!==condition.root||value.then.length!==1||value.then[0].op!=="return"||origins.get(value.then[0])!==then||value.then[0].value?.kind!=="ref"||origins.get(value.then[0].value)!==operand||origins.get(param)!==formal||param.name!==operand.text||value.then[0].value.name!==param.name)fail();
        for(const [k,d]of declarations.entries()){
          const item=ir.body[first+k];if(origins.get(item)!==d||item?.name!==owner.name.text||item.op!==(d===owner?"define":"ts.signature")||d===owner&&item!==model)fail();
        }
        usedStrictUnbracedThens=true;usedStrictOverloadReturns=true;
      }
      if(strictUnbracedThens.has(value)){
        const {n,fn,trail}=strictUnbracedThens.get(value),root=/^\/body\/(\d+)(?:\/|$)/u.exec(path);let model=root&&ir.body[Number(root[1])],expected=root&&"/body/"+root[1];
        if(model?.op!=="define"||model.kind!=="function"||origins.get(model)!==fn)throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict unbraced then requires its complete modeled function owner");
        for(const {owner,field,list,i}of trail){
          const items=model?.[field];
          if(origins.get(model)!==owner||!Array.isArray(items)||items.length!==list.statements.length||!items.every((child,j)=>origins.get(child)===list.statements[j])||!(ts.isFunctionDeclaration(owner)&&model.op==="define"&&model.kind==="function"||ts.isIfStatement(owner)&&model.op==="if"||ts.isForStatement(owner)&&model.op==="ts.for"))throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict unbraced then requires its complete modeled Block ancestry");
          model=items[i];expected+="/"+field+"/"+i;
        }
        if(model!==value||expected!==path||origins.get(value)!==n||value.op!=="if"||value.unbracedThen!==true||value.else!==null)throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict unbraced then requires its exact surviving modeled branch");
        usedStrictUnbracedThens=true;
      }
      if(expressionSyntaxLeaves.has(value))for(const [k,n] of Object.entries(expressionSyntaxLeaves.get(value)))spans[path+"/"+k]=range(n);
      if(typeSyntaxLeaves.has(value))for(const [k,n] of Object.entries(typeSyntaxLeaves.get(value)))spans[path+"/"+k]=range(n);
      for (const [k, child] of Object.entries(value)) index(child, path + "/" + k);
    }
    index(ir, "");
    if(sourceTrivia==="preserve"){
      const trivia=collectSourceTrivia(file,ir,spans,usedStrictBareReturns?strictBareReturnedArrowProfile:undefined,usedStrictReturnedConditionals?strictReturnedArrowConditionalProfile:undefined,usedStrictUnbracedThens?strictUnbracedThenProfile:undefined,usedStrictOverloadAssignments?strictOverloadAssignmentProfile:undefined,usedStrictOverloadArrowArguments?strictOverloadArrowArgumentProfile:undefined,overloadConditionSuffixMode,usedStrictOverloadBareCalls?strictOverloadBareCallProfile:undefined,overloadBareCallHeadMode,usedStrictDirectElseIf?strictDirectElseIfProfile:undefined,usedStrictDirectElseIfArms?strictDirectElseIfArmsProfile:undefined,usedStrictPredicateInstanceof?strictPredicateInstanceofProfile:undefined,usedStrictOverloadGuard?strictOverloadGuardProfile:undefined,usedStrictEachArrows?strictEachArrowProfile:undefined,usedStrictBooleanGuards?strictBooleanGuardProfile:undefined,usedStrictCompoundBooleanReturns?strictCompoundBooleanReturnProfile:undefined,usedStrictWhileConditions?strictWhileConditionProfile:undefined,usedStrictComparatorArrows?strictComparatorArrowProfile:undefined,usedStrictObjectPredicateArrows?strictObjectPredicateArrowProfile:undefined,usedStrictObjectRecordArrows?strictObjectRecordArrowProfile:undefined,usedStrictGenericConditionalReturns?strictGenericConditionalReturnProfile:undefined,usedStrictRestValidatorArrows?strictRestValidatorArrowProfile:undefined,usedStrictTypedDefaultBlockArrows?strictTypedDefaultBlockArrowProfile:undefined,usedStrictConstructorAssertionArguments?strictConstructorAssertionArgumentProfile:undefined,usedStrictBlockInstanceofInitializers?strictBlockInstanceofInitializerProfile:undefined,usedStrictBlockCompoundConditions?strictBlockCompoundConditionProfile:undefined,usedStrictGenericRestBlockArrows?strictGenericRestBlockArrowProfile:undefined,usedStrictGenericRestBlockUnaryOperands?strictGenericRestBlockUnaryOperandProfile:undefined,usedStrictGenericRestBlockCompoundConditions?strictGenericRestBlockCompoundConditionProfile:undefined,usedStrictDirectElseChildren?strictDirectElseChildProfile:undefined,usedStrictDirectElseChains?strictDirectElseChainProfile:undefined,usedStrictOrdinaryExpressionArrows?strictOrdinaryExpressionArrowProfile:undefined,primitiveBinarySites.rawTemplates?strictRawTemplateProfile:undefined,primitiveBinarySites.blockArrows?strictOrdinaryBlockArrowProfile:undefined,usedStrictInclusiveWhiles?strictInclusiveWhileProfile:undefined,usedStrictBareBitwiseInitializers?strictBareBitwiseInitializerProfile:undefined,usedStrictBareBitwiseSelfAssignments?strictBareBitwiseSelfAssignmentProfile:undefined);ir.module.tsTrivia=trivia.table;
      if(usedStrictBinders)ir.module.tsTrivia.typeSyntax=strictBinderProfile;
      if(usedStrictConstructorBinders)ir.module.tsTrivia.constructorBinderSyntax=strictConstructorBinderProfile;
      if(usedStrictNestedCallbackBinders)ir.module.tsTrivia.nestedCallbackBinderSyntax=strictNestedCallbackBinderProfile;
      if(usedStrictCleanComparatorChains)ir.module.tsTrivia.cleanComparatorChainSyntax=strictCleanComparatorChainProfile;
      if(usedStrictReturnedListGroups)ir.module.tsTrivia.returnedListGroupingSyntax=strictReturnedListGroupingProfile;
      if(usedStrictArrayLengthElses)ir.module.tsTrivia.arrayLengthElseSyntax=strictArrayLengthElseProfile;
      if(usedStrictGenericForOfComparators)ir.module.tsTrivia.genericForOfComparatorSyntax=strictGenericForOfComparatorProfile;
      if(usedStrictDirectElseComparators)ir.module.tsTrivia.elseComparatorSyntax=strictDirectElseComparatorProfile;
      if(usedStrictExpressions)ir.module.tsTrivia.exprSyntax=usedStrictDefaults?strictDefaultExpressionProfile:strictExpressionProfile;
      if(primitiveBinarySites.initializers)ir.module.tsTrivia.topLevelBinaryInitializerSyntax=strictTopLevelBinaryInitializerProfile;
      if(primitiveBinarySites.conditionalInitializers)ir.module.tsTrivia.topLevelConditionalInitializerSyntax=strictTopLevelConditionalInitializerProfile;
      if(primitiveBinarySites.unaryInitializers)ir.module.tsTrivia.topLevelUnaryInitializerSyntax=strictTopLevelUnaryInitializerProfile;
      if(primitiveBinarySites.arrowBodies)ir.module.tsTrivia.ordinaryExpressionArrowBodySyntax=strictOrdinaryExpressionArrowBodyProfile;
      if(usedStrictOverloadConditions)ir.module.tsTrivia.overloadConditionSyntax=strictOverloadConditionProfile;
      if(usedStrictOverloadReturns)ir.module.tsTrivia.overloadReturnSyntax=strictOverloadReturnProfile;
      Object.assign(spans,trivia.ranges);
    }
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
