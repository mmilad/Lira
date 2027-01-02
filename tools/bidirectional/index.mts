// @ts-nocheck
import { bigintToken, regexToken } from "./native-projections.mts";
import { issue, jsonIssue, outputIssue } from "./issues.mts";
import { equalData } from "./equal.mts";
import { emitTypeScript, hasNativeDeclarationProjection } from "../emitters.mts";
import { isBareBitwiseSelfAssignmentRhsMetadata, isBareBitwiseInitializerMetadata, hasLexicalBlockMetadata, nativeCandidateDescriptor, isRawTemplateMetadata, hasRawTemplateMetadata, isStrictGroupedExpression, isNativeSignedLiteral, hasNativeSignedLiteral, lowerNativeSignedNumbers, strictExpressionCandidate, isBareReturnedArrowMetadata, hasBareReturnedArrowMetadata, strictBareReturnedArrowCandidate, isUnbracedThenMetadata, hasUnbracedThenMetadata, strictUnbracedThenCandidate, isBareAssignmentRhsMetadata, hasBareAssignmentRhsMetadata, strictBareAssignmentRhsCandidate, isBareArrowArgumentMetadata, hasBareArrowArgumentMetadata, strictBareArrowArgumentCandidate, isDirectElseChildMetadata, hasDirectElseChildMetadata, strictDirectElseChildCandidate, isDirectElseIfMetadata, hasDirectElseIfMetadata, hasDirectElseIfArmsMetadata, strictDirectElseIfCandidate, isBarePredicateInstanceofMetadata, hasBarePredicateInstanceofMetadata, strictPredicateInstanceofCandidate, isBareOverloadGuardConditionMetadata, isBareOverloadGuardThenMetadata, hasOverloadGuardMetadata, strictOverloadGuardConditionCandidate, strictOverloadGuardThenCandidate, isEachArrowMetadata, hasEachArrowMetadata, strictEachArrowCandidate, isBareBooleanGuardConditionMetadata, isBareBooleanGuardThenMetadata, hasBooleanGuardMetadata, strictBooleanGuardConditionCandidate, strictBooleanGuardThenCandidate, isCompoundBooleanReturnMetadata, hasCompoundBooleanReturnMetadata, strictCompoundBooleanReturnCandidate, isComparatorArrowMetadata, hasComparatorArrowMetadata, strictComparatorArrowCandidate, isObjectPredicateArrowMetadata, hasObjectPredicateArrowMetadata, strictObjectPredicateArrowCandidate, isOrdinaryExpressionArrowMetadata, hasOrdinaryExpressionArrowMetadata, strictOrdinaryExpressionArrowCandidate, isOrdinaryBlockArrowMetadata, hasOrdinaryBlockArrowMetadata, strictOrdinaryBlockArrowCandidate, isObjectRecordArrowMetadata, hasObjectRecordArrowMetadata, strictObjectRecordArrowCandidate, isGenericConditionalReturnMetadata, hasGenericConditionalReturnMetadata, strictGenericConditionalReturnCandidate, isRestValidatorArrowMetadata, hasRestValidatorArrowMetadata, strictRestValidatorArrowCandidate, isTypedDefaultBlockArrowMetadata, hasTypedDefaultBlockArrowMetadata, hasConstructorAssertionArgumentMetadata, hasBlockInstanceofInitializerMetadata, hasBlockCompoundConditionMetadata, strictTypedDefaultBlockArrowCandidate, isGenericRestBlockArrowMetadata, hasGenericRestBlockArrowMetadata, hasGenericRestBlockUnaryOperandMetadata, hasGenericRestBlockCompoundConditionMetadata, strictGenericRestBlockArrowCandidate, checkedTypeScriptReaderOptions as readerOptions } from "./native-projections.mts";
import { hasTypedReceiver, hasNativeVoid, hasSideEffectImport, hasNativeComma, hasNativeCatchPattern } from "./native-projections.mts";
import { importTypeScript } from "./import.mts";
import { canonicalFingerprint, fingerprint, compileUnit, equivalentRoundTripDiagnosticLayout } from "./compiler.mjs";
import { validateSourceTrivia, insertSourceTrivia, triviaAstShape, triviaAstWithoutInsertedDocs } from "./ts-trivia-preserve.mts";
import { blockerIssues } from "../keywords.mts";

import { emitDSL, importDSL, printDSL, readJSON, IR_VERSION, exchangeVersion } from "./dsl.mts";
export { describe, operations } from "./inspect.mts";
export { importTypeScript, IR_VERSION };
export { importDSL } from "./dsl.mts";

export function semanticView(result: any): any {
  if (!result.ir) throw new Error("Cannot compare an incomplete unit");
  return { ir: result.ir, links: result.links };
}

function blocked(target: any, reason: any): any {
  const errors = [outputIssue(target, typeof reason === "string" ? Error(reason) : reason)];
  return { code: null, errors, issues: errors };
}

// Exact native declaration projections are not editable ASTs. Their native
// spelling is the private candidate, represented to the dependency-free
// writer using its existing opaque-text path. Never expose the candidate
// until the fixed pinned compiler re-imports it in full lexical context and
// all original IR fields agree. No caller-supplied verifier or bypass.
function nativeDeclarationCandidate(value: any,strict: any=false): any {
  if(!value||typeof value!=="object")return value;
  if(isBareReturnedArrowMetadata(value)){
    if(!strict)throw Error("Bare returned arrow requires strict TypeScript trivia");
    const mapped=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)]));
    return strictBareReturnedArrowCandidate(mapped);
  }
  if(isDirectElseChildMetadata(value)){
    if(!strict)throw Error("Direct else child requires strict TypeScript trivia");
    return strictDirectElseChildCandidate(Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)])));
  }
  if(isDirectElseIfMetadata(value)){
    if(!strict)throw Error("Direct else-if requires strict TypeScript trivia");
    const mapped=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)]));
    return strictDirectElseIfCandidate(mapped);
  }
  if(isUnbracedThenMetadata(value)){
    if(!strict)throw Error("Unbraced then requires strict TypeScript trivia");
    const mapped=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)]));
    return strictUnbracedThenCandidate(mapped);
  }
  if(isBareAssignmentRhsMetadata(value)){
    if(!strict)throw Error("Bare assignment RHS requires strict TypeScript trivia");
    return strictBareAssignmentRhsCandidate(value);
  }
  if(isCompoundBooleanReturnMetadata(value)){
    if(!strict)throw Error("Compound boolean return requires strict TypeScript trivia");
    return strictCompoundBooleanReturnCandidate(value);
  }
  if(isBareBooleanGuardConditionMetadata(value)){
    if(!strict)throw Error("Boolean guard requires strict TypeScript trivia");
    return strictBooleanGuardConditionCandidate(value);
  }
  if(isBareBooleanGuardThenMetadata(value)){
    if(!strict)throw Error("Boolean guard requires strict TypeScript trivia");
    return strictBooleanGuardThenCandidate(Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)])));
  }
  if(isGenericRestBlockArrowMetadata(value)){
    if(!strict)throw Error("Generic rest block arrow requires strict TypeScript trivia");
    return strictGenericRestBlockArrowCandidate(Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)])));
  }
  if(isTypedDefaultBlockArrowMetadata(value)){
    if(!strict)throw Error("Typed-default block arrow requires strict TypeScript trivia");
    return strictTypedDefaultBlockArrowCandidate(Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)])));
  }
  if(isRestValidatorArrowMetadata(value)){
    if(!strict)throw Error("Rest validator arrow requires strict TypeScript trivia");
    return strictRestValidatorArrowCandidate(value);
  }
  if(isGenericConditionalReturnMetadata(value)){
    if(!strict)throw Error("Generic conditional return requires strict TypeScript trivia");
    return strictGenericConditionalReturnCandidate(value);
  }
  if(isOrdinaryBlockArrowMetadata(value)){
    if(!strict)throw Error("Ordinary block arrow requires strict TypeScript trivia");
    return strictOrdinaryBlockArrowCandidate(Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)])));
  }
  if(isOrdinaryExpressionArrowMetadata(value)){
    if(!strict)throw Error("Ordinary expression arrow requires strict TypeScript trivia");
    return strictOrdinaryExpressionArrowCandidate(Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)])));
  }
  if(isObjectRecordArrowMetadata(value)){
    if(!strict)throw Error("Object record arrow requires strict TypeScript trivia");
    return strictObjectRecordArrowCandidate(value);
  }
  if(isObjectPredicateArrowMetadata(value)){
    if(!strict)throw Error("Object predicate arrow requires strict TypeScript trivia");
    return strictObjectPredicateArrowCandidate(value);
  }
  if(isComparatorArrowMetadata(value)){
    if(!strict)throw Error("Comparator arrow requires strict TypeScript trivia");
    return strictComparatorArrowCandidate(value);
  }
  if(isEachArrowMetadata(value)){
    if(!strict)throw Error("Each arrow requires strict TypeScript trivia");
    return strictEachArrowCandidate(value);
  }
  if(isBareArrowArgumentMetadata(value)){
    if(!strict)throw Error("Bare arrow argument requires strict TypeScript trivia");
    return strictBareArrowArgumentCandidate(value);
  }
  if(isBareOverloadGuardConditionMetadata(value)){
    if(!strict)throw Error("Bare overload guard requires strict TypeScript trivia");
    return strictOverloadGuardConditionCandidate(value);
  }
  if(isBareOverloadGuardThenMetadata(value)){
    if(!strict)throw Error("Bare overload guard requires strict TypeScript trivia");
    return strictOverloadGuardThenCandidate(Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)])));
  }
  if(isBarePredicateInstanceofMetadata(value)){
    if(!strict)throw Error("Bare predicate instanceof requires strict TypeScript trivia");
    return strictPredicateInstanceofCandidate(value);
  }
  if(isRawTemplateMetadata(value)){
    if(!strict||!Array.isArray(value.rawTokens)||value.rawTokens.length!==value.chunks?.length||value.rawTokens.length!==value.parts?.length+1||!value.rawTokens.every((t: any) =>typeof t==="string"))throw Error("Raw template tokens require strict TypeScript trivia and exact token shape");
    // Only the private compiler-checked structural candidate may emit the
    // raw template directly. Complete reimport proves text, raw/cooked
    // tokens, substitutions and owner; ordinary native templates unchanged.
    return strictExpressionCandidate(value.text);
  }
  if(isBareBitwiseSelfAssignmentRhsMetadata(value)){
    // Only the independently compiler-proved first scalar self assignment
    // may use the private exact-expression candidate; whole owner and marker
    // are reimported before the candidate can leave this module.
    if(!strict||value.bareBitwiseSelfAssignmentRhs!==true||value.kind!=="ts.binary_operator"||value.operator!=="|"||Object.keys(value).length!==6||!Object.hasOwn(value,"left")||!Object.hasOwn(value,"right")||value.left?.kind!=="ref"||typeof value.left.name!=="string"||value.right?.kind!=="literal"||value.right.type!=="number"||value.right.value!==0)throw Error("Invalid strict bare bitwise self assignment");
    return strictExpressionCandidate(value.text);
  }
  if(isBareBitwiseInitializerMetadata(value)){
    // Only the separately proved direct inclusive while midpoint may use
    // this existing private exact-expression candidate. The fixed compiler
    // reimport still checks the entire generated owner, children and marker.
    if(!strict||value.bareBitwiseInitializer!==true||value.kind!=="ts.binary_operator"||value.operator!=="|"||Object.keys(value).length!==6||!Object.hasOwn(value,"left")||!Object.hasOwn(value,"right")||value.left?.kind!=="binary"||value.left.op!=="/"||value.left.left?.kind!=="binary"||value.left.left.op!=="+"||value.right?.kind!=="literal"||value.right.type!=="number"||value.right.value!==0)throw Error("Invalid strict bare bitwise initializer");
    return strictExpressionCandidate(value.text);
  }
  // The checked full-file reimport validates this bare candidate in its true
  // initializer context, for both ordinary and strict source modes.
  if(value.kind==="ts.bigint_literal"){
    if(!bigintToken(value.text)||Object.keys(value).length!==(value.grouped===true?3:2)||Object.hasOwn(value,"grouped")&&value.grouped!==true)throw Error("Invalid native bigint literal");
    return strictExpressionCandidate(value.grouped?"("+value.text+")":value.text);
  }
  if(value.kind==="ts.regex_literal"){
    const parts=regexToken(value.text);
    if(!parts||parts.pattern!==value.pattern||parts.flags!==value.flags||Object.keys(value).length!==(value.grouped===true?5:4)||Object.hasOwn(value,"grouped")&&value.grouped!==true)throw Error("Invalid native regex literal");
    return strictExpressionCandidate(value.grouped?"("+value.text+")":value.text);
  }
  if(value.kind==="ts.instantiation")return strictExpressionCandidate(value.text);
  if(isStrictGroupedExpression(value))return strictExpressionCandidate(value.text);
  if(isNativeSignedLiteral(value)){
    if(typeof value.text!=="string"||!value.text.trim())throw Error("Missing native signed literal spelling");
    // Whole-group parentheses preserve literal type; parentheses around the
    // operand do not. In strict mode only the exact written syntax is allowed.
    return strict?strictExpressionCandidate(value.text):{kind:"opaque",language:"ts",syntax:"PrefixUnaryExpression",text:value.text};
  }
  const candidate=nativeCandidateDescriptor(value);
  if(candidate){
    const text=value[candidate.field];
    if(typeof text!=="string"||!text.trim())throw Error(candidate.error);
    return {[candidate.form]:"opaque",language:"ts",syntax:candidate.syntax,text};
  }
  if(Array.isArray(value))return value.map((v: any) =>nativeDeclarationCandidate(v,strict));
  return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v,strict)]));
}
// Source trivia uses a private, unmarked structural candidate and a fixed
// compiler reimport. A source conversion also checks the actual original raw
// AST/diagnostic identity; JSON has no original source provenance to claim.
const strictTrivia = (ir: any) => Object.hasOwn(ir.module??{},"tsTrivia");
function strictTriviaOutput(ir: any,source: any): any {
  const table=validateSourceTrivia(ir),base={...ir,module:{...ir.module}};delete base.module.tsTrivia;
  const normalized=emitTypeScript(hasNativeDeclarationProjection(base)?nativeDeclarationCandidate(base,true):base);
  const baseline=importTypeScript(normalized,ir.module.name,readerOptions(ir,true));
  if(!equalData(base,baseline.ir))throw Error("Native trivia structural candidate would change the IR");
  const file=compileUnit(normalized).file,code=insertSourceTrivia(file,base,baseline.spans,table);
  const check=importTypeScript(code,ir.module.name,readerOptions(ir));
  const generatedFile=compileUnit(code).file,ast=triviaAstShape(generatedFile);
  if(!equalData(ir,check.ir)||!equalData(baseline.links,check.links)||!equalData(fingerprint(baseline.diagnostics),fingerprint(check.diagnostics))||!equalData(triviaAstShape(file),triviaAstWithoutInsertedDocs(generatedFile,check.ir,check.spans,table)))throw Error("Strict TypeScript trivia insertion would change native structure, diagnostics, links or attachment");
  if(typeof source==="string") {
    const original=importTypeScript(source,ir.module.name,readerOptions(ir));
    if(!equalData(ir,original.ir)||!equalData(original.links,check.links)||!equalData(fingerprint(original.diagnostics),fingerprint(check.diagnostics))||!equalData(triviaAstShape(compileUnit(source).file),ast))throw Error("Strict TypeScript trivia output would change original native AST, diagnostics or links");
  }
  return {code,errors:[],diagnostics:check.diagnostics,issues:check.issues};
}

// Candidate output stays private until every field survives the target check.
export function emit(ir: any, target: any = "ts", { entry = false, source } = {}): any {
  if (!ir?.module || !Array.isArray(ir.body)) return blocked(target, "Expected a complete IR unit");
  try {
    const imported = "sourceKind" in ir.module;
    if(strictTrivia(ir))validateSourceTrivia(ir);
    else if(hasLexicalBlockMetadata(ir))return blocked(target,"Native lexical blocks require strict TypeScript trivia");
    else if(hasRawTemplateMetadata(ir))return blocked(target,"Raw template tokens require strict TypeScript trivia");
    else if(hasBareReturnedArrowMetadata(ir))return blocked(target,"Bare returned arrow requires strict TypeScript trivia");
    else if(hasCompoundBooleanReturnMetadata(ir))return blocked(target,"Compound boolean return requires strict TypeScript trivia");
    else if(hasBooleanGuardMetadata(ir))return blocked(target,"Boolean guard requires strict TypeScript trivia");
    else if(hasBlockCompoundConditionMetadata(ir))return blocked(target,"Block compound condition requires strict TypeScript trivia");
    else if(hasBlockInstanceofInitializerMetadata(ir))return blocked(target,"Block instanceof initializer requires strict TypeScript trivia");
    else if(hasConstructorAssertionArgumentMetadata(ir))return blocked(target,"Constructor assertion argument requires strict TypeScript trivia");
    else if(hasGenericRestBlockCompoundConditionMetadata(ir))return blocked(target,"Generic rest block compound condition requires strict TypeScript trivia");
    else if(hasGenericRestBlockUnaryOperandMetadata(ir))return blocked(target,"Generic rest block unary operand requires strict TypeScript trivia");
    else if(hasGenericRestBlockArrowMetadata(ir))return blocked(target,"Generic rest block arrow requires strict TypeScript trivia");
    else if(hasTypedDefaultBlockArrowMetadata(ir))return blocked(target,"Typed-default block arrow requires strict TypeScript trivia");
    else if(hasRestValidatorArrowMetadata(ir))return blocked(target,"Rest validator arrow requires strict TypeScript trivia");
    else if(hasGenericConditionalReturnMetadata(ir))return blocked(target,"Generic conditional return requires strict TypeScript trivia");
    else if(hasOrdinaryBlockArrowMetadata(ir))return blocked(target,"Ordinary block arrow requires strict TypeScript trivia");
    else if(hasOrdinaryExpressionArrowMetadata(ir))return blocked(target,"Ordinary expression arrow requires strict TypeScript trivia");
    else if(hasObjectRecordArrowMetadata(ir))return blocked(target,"Object record arrow requires strict TypeScript trivia");
    else if(hasObjectPredicateArrowMetadata(ir))return blocked(target,"Object predicate arrow requires strict TypeScript trivia");
    else if(hasComparatorArrowMetadata(ir))return blocked(target,"Comparator arrow requires strict TypeScript trivia");
    else if(hasEachArrowMetadata(ir))return blocked(target,"Each arrow requires strict TypeScript trivia");
    else if(hasOverloadGuardMetadata(ir))return blocked(target,"Bare overload guard requires strict TypeScript trivia");
    else if(hasBarePredicateInstanceofMetadata(ir))return blocked(target,"Bare predicate instanceof requires strict TypeScript trivia");
    else if(hasDirectElseChildMetadata(ir))return blocked(target,"Direct else child requires strict TypeScript trivia");
    else if(hasDirectElseIfMetadata(ir)||hasDirectElseIfArmsMetadata(ir))return blocked(target,"Direct else-if requires strict TypeScript trivia");
    else if(hasUnbracedThenMetadata(ir))return blocked(target,"Unbraced then requires strict TypeScript trivia");
    else if(hasBareAssignmentRhsMetadata(ir))return blocked(target,"Bare assignment RHS requires strict TypeScript trivia");
    else if(hasBareArrowArgumentMetadata(ir))return blocked(target,"Bare arrow argument requires strict TypeScript trivia");
    if (entry && (imported || target === "dsl")) return blocked(target, "Entry calls require Lira input and a code target");
    const keywordIssues = blockerIssues(ir, target === "dsl" ? "lira" : target, outputIssue, target);
    if (keywordIssues.length) return { code: null, errors: keywordIssues, issues: keywordIssues };
    if (target === "dsl"&&!hasNativeSignedLiteral(ir)) return { code: printDSL(ir), errors: [], issues: [] };
    if (target !== "ts" && target !== "py" && target!=="dsl") return blocked(target, "Unsupported output");
    if (!imported) {
      const code = emitDSL(ir, target, { entry });
      return { code, errors: [], issues: [], strength: "compatible" };
    }
    if(strictTrivia(ir)) {
      if(target!=="ts")return blocked(target,"Strict TypeScript trivia cannot be dropped for portable output");
      return strictTriviaOutput(ir,source);
    }
    const code = emitTypeScript(hasNativeDeclarationProjection(ir)?nativeDeclarationCandidate(ir):ir);
    const check = importTypeScript(code, ir.module.name, readerOptions(ir));
    if (!equalData(ir, check.ir)) return blocked(target, "Output would change the IR");
    if (target === "py" || target==="dsl") {
      // LIRA-51: a TS unit reaches Python only through the authored-Lira
      // checks. Only diagnostics about unavailable modules or the console
      // global may remain, because those are outside a single isolated file.
      const blocking = check.diagnostics.find((d: any) => !([2307, 2792].includes(d.code) || ([2304, 2584].includes(d.code) && d.text === "console")));
      if (blocking) return blocked(target, `${target==="py"?"Python":"Lira"} requires a type-correct unit. TS${blocking.code}: ${blocking.message}`);
      const text=printDSL(hasNativeSignedLiteral(ir)?lowerNativeSignedNumbers(ir):ir); // checked DSL reparse
      if(target==="dsl")return {code:text,errors:[],issues:[],strength:"compatible"};
      const portable = importDSL(text); // throws with the offending IR path
      if (!portable.ir) return blocked(target, portable.errors[0].error);
      return { code: emitDSL(portable.ir, "py"), errors: [], issues: [], strength: "compatible" };
    }
    return { code, errors: [], diagnostics: check.diagnostics, issues: check.issues };
  } catch (error) {
    return blocked(target, error);
  }
}

export function importJSON(source: any): any {
  try {
    const unit = readJSON(source, (ir: any) => ({ ir, errors: [], issues: [] }), (ir: any) => {
      const result = emit(ir, "ts");
      if (result.errors.length) throw Error(result.errors[0].message);
      return importTypeScript(result.code, ir.module.name, readerOptions(ir));
    });
    // A checked reprint establishes links, not original source locations.
    if (hasTypedReceiver(unit.ir) || hasNativeVoid(unit.ir) || hasSideEffectImport(unit.ir) || hasNativeComma(unit.ir) || hasNativeCatchPattern(unit.ir)) return { ...unit, source: undefined, spans: {}, jsonSource: source };
    return { ...unit, jsonSource: source };
  } catch (error) {
    const errors = [jsonIssue(error)];
    return { ir: null, jsonSource: source, errors, issues: errors };
  }
}

// Save semantic data only. Rebuild derived IDs and recheck source units
// before writing. Do not silently drop undefined properties or numeric signs.
export function serializeIR(ir: any): any {
  try {
    if (!ir?.module) throw Error("Expected IR with a module");
    const text = JSON.stringify(ir);
    if (!equalData(ir, JSON.parse(text))) throw Error("IR contains non-JSON data");
    // In-memory IR has current semantics, so read it at its exchange version.
    const result = importJSON(JSON.stringify({ version: exchangeVersion(ir), ir }));
    const code = result.ir ? JSON.stringify({ version: exchangeVersion(result.ir), ir: result.ir }, null, 2) : null;
    return { code, errors: result.errors, issues: result.issues };
  } catch (error) {
    const errors = [jsonIssue(error)];
    return { code: null, errors, issues: errors };
  }
}

export function roundTrip(source: any, moduleName: any, options: any = {}): any {
  const before = importTypeScript(source, moduleName, options);
  if (!before.ir) return { ok: false, before, code: null, errors: before.errors, issues: before.issues };
  const output = emit(JSON.parse(JSON.stringify(before.ir)), "ts", strictTrivia(before.ir)?{source}:{});
  if (!output.code) return { ok: false, before, ...output };
  const after = importTypeScript(output.code, moduleName, readerOptions(before.ir));
  const same = equalData(semanticView(before), semanticView(after));
  // LIRA-98 canonical identity remains for independent differently quoted
  // sources. LIRA-137 native emission retains modeled module token spelling.
  const stable = equalData(canonicalFingerprint(before.diagnostics, before.source), canonicalFingerprint(after.diagnostics, output.code)) ||
    (same&&!strictTrivia(before.ir)&&equivalentRoundTripDiagnosticLayout(before,after));
  if (!same || !stable) {
    const errors = [issue("emitter", same ? "diagnostics-changed" : "structure-changed",
      "TypeScript round trip changed " + (same ? "diagnostics" : "structure"), { target: "ts" })];
    return { ok: false, before, after, code: null, errors, issues: [...errors, ...before.issues] };
  }
  return { ok: true, before, after, code: output.code, errors: [], issues: before.issues };
}
