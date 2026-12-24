import { issue, jsonIssue, outputIssue } from "./issues.mjs";
import { equalData } from "./equal.mjs";
import { emitTypeScript, hasNativeDeclarationProjection, isNativeExpressionProjection } from "../emitters.mjs";
import { importTypeScript } from "./import.mjs";
import { canonicalFingerprint, fingerprint, compileUnit } from "./compiler.mjs";
import { validateSourceTrivia, insertSourceTrivia, triviaAstShape, triviaAstWithoutInsertedDocs } from "./ts-trivia-preserve.mjs";
import { blockerIssues } from "../keywords.mjs";

import { emitDSL, importDSL, printDSL, readJSON, IR_VERSION, exchangeVersion } from "./dsl.mjs";
export { describe, operations } from "./inspect.mjs";
export { importTypeScript, IR_VERSION };
export { importDSL } from "./dsl.mjs";

export function semanticView(result) {
  if (!result.ir) throw new Error("Cannot compare an incomplete unit");
  return { ir: result.ir, links: result.links };
}

function blocked(target, reason) {
  const errors = [outputIssue(target, typeof reason === "string" ? Error(reason) : reason)];
  return { code: null, errors, issues: errors };
}

// Exact native declaration projections are not editable ASTs. Their native
// spelling is the private candidate, represented to the dependency-free
// writer using its existing opaque-text path. Never expose the candidate
// until the fixed pinned compiler re-imports it in full lexical context and
// all original IR fields agree. No caller-supplied verifier or bypass.
function nativeDeclarationCandidate(value) {
  if(!value||typeof value!=="object")return value;
  if(value.op==="define"&&value.kind==="class"&&Object.hasOwn(value,"nativeComputedText")) {
    if(typeof value.nativeComputedText!=="string"||!value.nativeComputedText.trim())throw Error("Missing native class spelling");
    return {op:"opaque",language:"ts",syntax:"ClassDeclaration",text:value.nativeComputedText};
  }
  if(value.op==="define"&&value.kind==="function"&&Object.hasOwn(value,"nativeGeneratorText")) {
    if(typeof value.nativeGeneratorText!=="string"||!value.nativeGeneratorText.trim())throw Error("Missing native generator spelling");
    return {op:"opaque",language:"ts",syntax:"FunctionDeclaration",text:value.nativeGeneratorText};
  }
  if(value.op==="ts.namespace") {
    if(typeof value.text!=="string"||!value.text.trim())throw Error("Missing native namespace spelling");
    return {op:"opaque",language:"ts",syntax:"ModuleDeclaration",text:value.text};
  }
  if(value.op==="ts.native_expression_statement") {
    if(typeof value.text!=="string"||!value.text.trim())throw Error("Missing native statement spelling");
    return {op:"opaque",language:"ts",syntax:"ExpressionStatement",text:value.text};
  }
  if(value.op==="ts.variable_group"||value.op==="ts.nested_function") {
    if(typeof value.text!=="string"||!value.text.trim())throw Error("Missing native declaration spelling");
    return {op:"opaque",language:"ts",syntax:value.op==="ts.variable_group"?"VariableStatement":"FunctionDeclaration",text:value.text};
  }
  if(isNativeExpressionProjection(value)){
    if(typeof value.text!=="string"||!value.text.trim())throw Error("Missing native expression spelling");
    return {kind:"opaque",language:"ts",syntax:value.kind==="ts.template"?"TemplateExpression":value.kind==="ts.unary_plus"?"PrefixUnaryExpression":value.kind==="ts.native_callable"?(value.form==="arrow"?"ArrowFunction":"FunctionExpression"):value.kind==="ts.await"?"AwaitExpression":value.kind==="ts.yield"?"YieldExpression":value.kind==="ts.generator_expression"?"FunctionExpression":["ts.iife","ts.iife_chain"].includes(value.kind)?"CallExpression":"BinaryExpression",text:value.text};
  }
  if(Array.isArray(value))return value.map(nativeDeclarationCandidate);
  return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nativeDeclarationCandidate(v)]));
}
// Source trivia uses a private, unmarked structural candidate and a fixed
// compiler reimport. A source conversion also checks the actual original raw
// AST/diagnostic identity; JSON has no original source provenance to claim.
const strictTrivia = ir => Object.hasOwn(ir.module??{},"tsTrivia");
const readerOptions = ir => ({externals:!!ir.module.externals,...(strictTrivia(ir)?{sourceTrivia:"preserve"}:{})});
function strictTriviaOutput(ir,source) {
  const table=validateSourceTrivia(ir),base={...ir,module:{...ir.module}};delete base.module.tsTrivia;
  const normalized=emitTypeScript(hasNativeDeclarationProjection(base)?nativeDeclarationCandidate(base):base);
  const baseline=importTypeScript(normalized,ir.module.name,readerOptions(base));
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
export function emit(ir, target = "ts", { entry = false, source } = {}) {
  if (!ir?.module || !Array.isArray(ir.body)) return blocked(target, "Expected a complete IR unit");
  try {
    const imported = "sourceKind" in ir.module;
    if(strictTrivia(ir))validateSourceTrivia(ir);
    if (entry && (imported || target === "dsl")) return blocked(target, "Entry calls require Lira input and a code target");
    const keywordIssues = blockerIssues(ir, target === "dsl" ? "lira" : target, outputIssue, target);
    if (keywordIssues.length) return { code: null, errors: keywordIssues, issues: keywordIssues };
    if (target === "dsl") return { code: printDSL(ir), errors: [], issues: [] };
    if (target !== "ts" && target !== "py") return blocked(target, "Unsupported output");
    if (!imported) {
      const code = emitDSL(ir, target, { entry });
      return { code, errors: [], issues: [], strength: "compatible" };
    }
    if(strictTrivia(ir)) {
      if(target!=="ts")return blocked(target,"Strict TypeScript trivia cannot be dropped for portable output");
      return strictTriviaOutput(ir,source);
    }
    const code = emitTypeScript(hasNativeDeclarationProjection(ir)?nativeDeclarationCandidate(ir):ir);
    const check = importTypeScript(code, ir.module.name, { externals: !!ir.module.externals });
    if (!equalData(ir, check.ir)) return blocked(target, "Output would change the IR");
    if (target === "py") {
      // LIRA-51: a TS unit reaches Python only through the authored-Lira
      // checks. Only diagnostics about unavailable modules or the console
      // global may remain, because those are outside a single isolated file.
      const blocking = check.diagnostics.find(d => !([2307, 2792].includes(d.code) || ([2304, 2584].includes(d.code) && d.text === "console")));
      if (blocking) return blocked(target, `Python requires a type-correct unit. TS${blocking.code}: ${blocking.message}`);
      const portable = importDSL(printDSL(ir)); // throws with the offending IR path
      if (!portable.ir) return blocked(target, portable.errors[0].error);
      return { code: emitDSL(portable.ir, "py"), errors: [], issues: [], strength: "compatible" };
    }
    return { code, errors: [], diagnostics: check.diagnostics, issues: check.issues };
  } catch (error) {
    return blocked(target, error);
  }
}

export function importJSON(source) {
  try {
    const unit = readJSON(source, ir => ({ ir, errors: [], issues: [] }), ir => {
      const result = emit(ir, "ts");
      if (result.errors.length) throw Error(result.errors[0].message);
      return importTypeScript(result.code, ir.module.name, readerOptions(ir));
    });
    return { ...unit, jsonSource: source };
  } catch (error) {
    const errors = [jsonIssue(error)];
    return { ir: null, jsonSource: source, errors, issues: errors };
  }
}

// Save semantic data only. Rebuild derived IDs and recheck source units
// before writing. Do not silently drop undefined properties or numeric signs.
export function serializeIR(ir) {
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

export function roundTrip(source, moduleName, options = {}) {
  const before = importTypeScript(source, moduleName, options);
  if (!before.ir) return { ok: false, before, code: null, errors: before.errors, issues: before.issues };
  const output = emit(JSON.parse(JSON.stringify(before.ir)), "ts", strictTrivia(before.ir)?{source}:{});
  if (!output.code) return { ok: false, before, ...output };
  const after = importTypeScript(output.code, moduleName, readerOptions(before.ir));
  const same = equalData(semanticView(before), semanticView(after));
  // LIRA-98 canonical identity remains for independent differently quoted
  // sources. LIRA-137 native emission retains modeled module token spelling.
  const stable = equalData(canonicalFingerprint(before.diagnostics, before.source), canonicalFingerprint(after.diagnostics, output.code));
  if (!same || !stable) {
    const errors = [issue("emitter", same ? "diagnostics-changed" : "structure-changed",
      "TypeScript round trip changed " + (same ? "diagnostics" : "structure"), { target: "ts" })];
    return { ok: false, before, after, code: null, errors, issues: [...errors, ...before.issues] };
  }
  return { ok: true, before, after, code: output.code, errors: [], issues: before.issues };
}
