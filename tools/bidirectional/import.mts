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
import { opaque, reject, Unsupported } from "./reader-helpers.mts";
import { bindReaderBindings } from "./reader-bindings.mts";
import { directivePlan, moduleMarker } from "./ts-source-trivia.mjs";
import { TriviaRefusal } from "./ts-trivia-preserve.mts";
import { createTypeReadContext } from "./ts-type-read-context.mjs";
import { finalizeLexicalLinks } from "./ts-lexical-evidence.mjs";
export { sourceDirectives, directivePlan } from "./ts-source-trivia.mjs";
import { TS_HELPERS } from "../emitters.mts";

const K = ts.SyntaxKind;

export function importTypeScript(source: string, moduleName?: string, options: Record<PropertyKey, unknown> = {}) {
  const unit = analyze(source, moduleName, resolveReaderProfile(options));
  return { ...unit, issues: typeScriptIssues(unit as any) };
}

// LIRA-85: names TypeScript cannot find (TS2304, TS2552) that the caller
// asked to assume external, in order of first use. A name used as a value
// anywhere is a value; otherwise it is a type.
function externalNames(file: any, diagnostics: readonly any[]) {
  const found = new Map<string, string>();
  const starts = new Set(diagnostics.filter(d => d.code === 2304 || d.code === 2552).map(d => d.start));
  (function walk(n: any) {
    if (ts.isIdentifier(n) && starts.has(n.getStart()) && n.text !== "console") {
      const kind = ts.isTypeReferenceNode(n.parent) && n.parent.typeName === n ? "type" : "value";
      if (!found.has(n.text) || kind === "value") found.set(n.text, found.get(n.text) === "value" ? "value" : kind);
    }
    ts.forEachChild(n, walk);
  })(file);
  return [...found].map(([name, kind]) => ({ kind, name }));
}

function analyze(source: string, moduleName: string | undefined, profile: any) {
  let expr: any, call: any, argument: any, access: any, chain: any, skipParens: any, nativeOperator: any, nativeAsyncGenerator: any, nativeGenerator: any, nativeYield: any, nativeIife: any, nativeAwait: any, modelExpr: any;
  let statement: any, variable: any, branch: any, nestedFunction: any, modelStatement: any;
  let declaration: any, modelDeclaration: any, callable: any, member: any, modelMember: any;
  let strictIdentifier: any, structurallyDiagnosedHeader: any, directElseIfArmFlags: any, strictExpression: any, predicateInstanceofSite: any;
  let bareReturnedArrowSyntax: any, bareReturnedArrow: any, strictUnbracedThenSite: any, strictOverloadGuardSite: any, strictOverloadReturnSite: any;
  let strictOverloadAssignmentSite: any, strictOverloadArrowArgumentSite: any, strictBooleanGuardSites: any, strictCompoundBooleanReturnSite: any;
  let strictBareBitwiseSelfAssignmentSite: any, strictWhileConditionSites: any, directElseChildStructure: any, returnedListGroupingSite: any;
  let ordinaryDirectElseChildren: any, strictGenericRestBlockArrowSite: any, strictTypedDefaultBlockArrowSite: any, strictRestValidatorArrowSite: any;
  let strictGenericConditionalReturnSite: any, strictPrimitiveExpressionSites: any, strictOrdinaryExpressionArrowSite: any;
  let strictObjectRecordArrowSite: any, strictObjectPredicateArrowSite: any, strictComparatorArrowSite: any, strictEachArrowSite: any;
  let strictNestedCallbackBinderSites: any, strictConstructorBinderType: any;
  const priorClassRoots=new Map<any, any>(),priorInterfaceRoots=new Map<any, any>();
  if(profile.sourceTrivia!==undefined&&profile.sourceTrivia!=="preserve")throw new TypeError("sourceTrivia must be preserve");
  // Honor the exact first-line marker written by the TS backend. An explicit
  // caller-provided name always wins.
  moduleName ??= moduleMarker(source)?.[1] ?? "input";
  if (!/^[A-Za-z_]\w*$/.test(moduleName)) throw new TypeError("Invalid module name");
  const { file, checker, syntax, diagnostics } = compileUnit(source);
  const base = { source, fileName: file.fileName, diagnostics };
  // True when an identifier resolves to the standard library, not to user code.
  const isGlobal = (n: any, name: string) => {
    if (!ts.isIdentifier(n) || n.text !== name) return false;
    const symbol = checker.getSymbolAtLocation(n);
    // An unresolved name is also accepted: the isolated environment has no DOM
    // or Node typings, so console is undeclared unless the file declares it.
    return (!symbol || symbol.declarations?.every(d => d.getSourceFile() !== file)) as boolean;
  };
  if (syntax.length) return { ...base, ir: null, errors: syntax.map(d => ({ ...d, kind: "syntax" })) };

  // Build plain data first, then assign addresses once the full tree exists.
  const origins = new WeakMap<object, any>();
  const typeContext = createTypeReadContext({file, checker, diagnostics}, origins);
  const strictBinders=new WeakSet(),strictConstructorBinders=new WeakMap(),strictNestedCallbackBinders=new WeakMap(),strictExpressions=new WeakSet(),strictDefaults=new WeakSet(),strictBareReturns=new WeakSet(),strictReturnedConditionals=new WeakSet(),strictUnbracedThens=new WeakMap(),strictOverloadConditions=new WeakMap(),strictOverloadReturns=new WeakMap(),strictOverloadAssignments=new WeakMap(),strictOverloadArrowArguments=new WeakMap(),strictDirectElseIfConditions=new WeakMap(),directElseIfPriorRoots=new WeakMap(),predicateInstanceofSites=new WeakMap(),predicatePriorRoots=new WeakMap(),guardPriorRoots=new WeakMap(),strictOverloadGuards=new WeakMap(),typeSyntaxLeaves=new WeakMap(),expressionSyntaxLeaves=new WeakMap();
  const scopeNames = new Map<any, any>();
  const references: any[] = [];
  const ambiguousNativeSymbols = new Set<any>();
  const nestedNativeNodes = new Set<any>();
  const computedNativeNodes = new Set<any>();
  const nativeCallableNodes = new Set<any>();
  function moduleSpelling(n: any) {
    if (!n || !needsModuleSpelling(n.text, n.getText())) return {};
    try { if(moduleTokenValue(n.getText())!==n.text) reject(n,"Unsupported module string token"); } catch(error) { reject(n,"Unsupported module string token"); }
    return {sourceSpelling:mark(n,{kind:"ts.module_spelling",text:n.getText()})};
  }
  function mark(n: any, value: any) {
    origins.set(value, n);
    return value;
  }
  function declare(n: any, value: any) {
    scopeNames.set(n, value);
    declaredNodes.push(n);
    return mark(n, value);
  }
  function ref(n: any, value: any, symbol: any = checker.getSymbolAtLocation(n)) {
    references.push({ value, token: n, symbol });
    return mark(n, value);
  }
  // D059: a construct the reader cannot model becomes an opaque node that
  // keeps its syntax kind and exact text. Facts recorded while trying to
  // model it are rolled back, so links never point into a discarded tree.
  const declaredNodes: any[] = [];
  const opaqueNodes = new Set<any>();
  // LIRA-118: opaque nodes in the order they were added, so a discarded
  // modeling attempt can remove the ones it added (see ordinaryOrChain).
  const opaqueOrder: any[] = [];
  const signatureNodes = new Set<any>();
  const nativeTypeDeclarationNodes = new Set<any>();
  const checkpoint = () => ({ refs: references.length, decls: declaredNodes.length, kept: opaqueOrder.length });
  function rollback({ refs, decls, kept }: { refs: number; decls: number; kept: number }) {
    references.length = refs;
    for (const d of declaredNodes.splice(decls)) scopeNames.delete(d);
    for (const o of opaqueOrder.splice(kept)) opaqueNodes.delete(o);
  }
  function guard(model: (n: any) => any, key: "op" | "kind") {
    return (n: any) => {
      const refs = references.length, decls = declaredNodes.length;
      try {
        return model(n);
      } catch (error) {
        if (!(error instanceof Unsupported)) throw error;
        references.length = refs;
        for (const d of declaredNodes.splice(decls)) scopeNames.delete(d);
        opaqueNodes.add(n);
        opaqueOrder.push(n);
        return mark(n, opaque(n, key as "kind"));
      }
    };
  }

  // evidence that selecting either recovered symbol is not a unique binding.
  let actualExpressionComments: any;
  let forClauseDepth = 0;
  const overloadHeaderModels=new WeakMap();
  const duplicateCodes=new Set([2300,2393,2403,2440,2451]);
  const duplicateDiagnostics=diagnostics.filter(d=>duplicateCodes.has(d.code));
  const diagnosedName=(id: any)=>duplicateDiagnostics.some(d=>d.start===id.getStart()&&d.end===id.end);
  const {
    typeParameters, parameter, exactParameter, bindingPattern, inputParameter,
    modelParameter, bindingNames, recoveredAmbiguousReference, uniqueBinding, variableGroup, containsOpaque,
  } = bindReaderBindings({
    K, file, checker, profile, typeContext, mark, declare, guard,
    typeSyntaxLeaves, strictBinders, ambiguousNativeSymbols, duplicateDiagnostics, diagnosedName,
    get expr() { return expr; },
  });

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
    .filter((n: any) => ts.isFunctionDeclaration(n) && n.name && Object.hasOwn(TS_HELPERS, n.name.text) && n.getText() === (TS_HELPERS as any)[n.name.text])
    .map((n: any) => [n.name.text, n]));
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
  const topLevel = (n: any) => {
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
    const ir: any = {
      module: { op: "module", name: moduleName, sourceKind: ts.isExternalModule(file) ? "module" : "script" },
      body: file.statements.filter((n: any) => !liraHelpers.has(n.name?.text) || n !== liraHelpers.get(n.name.text)).map(topLevel),
    };
    // If a newly rejected ambiguous group collided with an earlier top-level
    // declaration, that earlier declaration must not advertise a recovered
    // singleton as an exact module export. Keep the actual declaration text.
    ir.body=ir.body.map((value: any)=>{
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
    return { ...base, ir: null, errors: [(error as Unsupported | TriviaRefusal).diagnostic] };
  }
}
