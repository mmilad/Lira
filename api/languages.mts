// The built-in languages. Writers need no optional parser and are always
// registered. A reader needs its parser, which only the optional entries load
// and pass in, so this module has no import edge to a compiler or parser.
import { defineLanguage } from "./language-registry.mts";
import { emitDSL, importDSL, printDSL, exchangeVersion } from "../tools/bidirectional/dsl.mts";
import { equalData } from "../tools/bidirectional/equal.mjs";
import { strictExpressionCandidate, hasNativeRegex, hasNativeBigint, hasNativeCatchPattern, checkedTypeScriptReaderOptions, hasNativeAsyncGenerator, hasNativeDestructuringAssign, hasNativeInstantiation, hasNativeConstGeneric, hasNativeDefaultClass, hasNativeDefaultFunction, hasNativeForAwait, hasNativeDoWhile, hasNativeForIn, hasNativeSwitch, hasNativeAnyCatch, hasNativeUnknownCatch, hasNativeClassExtends, hasNativeClassImplements, hasNativeSignedLiteral, lowerNativeSignedNumbers } from "../tools/bidirectional/native-projections.mjs";
import { describe, operations, expressionTypes } from "../tools/bidirectional/inspect.mjs";
import { issue, outputIssue } from "../tools/bidirectional/issues.mjs";
import { keywordReport } from "../tools/keywords.mjs";
import { emitTypeScript, traceEmission, hasNativeDeclarationProjection } from "../tools/emitters.mts";
import { checkBindings } from "../tools/lira_semantics.mjs";

const json = (value: unknown) => JSON.stringify(value, null, 2);

type IRLike = { module: { name?: string; sourceKind?: string; externals?: unknown; tsTrivia?: Record<string, unknown> }; body: any[] };

/** The source profile of validated IR. */
export const profileOf = (ir: IRLike) => ir.module.sourceKind === undefined ? "portable" :
  ir.module.sourceKind === "python" ? "python" : "typescript";

// LIRA-79: Python orders strings by code point, TypeScript and Lira by UTF-16
// code unit. Python ordering is portable only between two known numbers.
function pythonOrderIssues(portable: IRLike, target: string) {
  const orderTypes = new WeakMap();
  checkBindings(portable.body, () => {}, { orderTypes, externals: portable.module?.externals });
  const found = [];
  (function walk(node: any, path: string) {
    if (!node || typeof node !== "object") return;
    if (node.kind === "binary" && ["<", ">", "<=", ">="].includes(node.op) && orderTypes.get(node) !== "number") {
      found.push(outputIssue(target, Object.assign(Error(
        `${target} cannot express py.str.order. Python orders strings by code point, ${target === "ts" ? "TypeScript" : "Lira"} by UTF-16 code unit.`),
        { path }), { keyword: "py.str.order" }));
    }
    for (const [key, value] of Object.entries(node)) walk(value, path + "/" + key);
  })(portable.body, "/body");
  return found;
}
const withoutPythonProfile = (ir: IRLike) => ({ module: { op: "module", name: ir.module.name }, body: ir.body });
function portableFromPython({ ir, locate }: { ir: IRLike; locate: (problem: unknown) => unknown }, target: string) {
  const portable = withoutPythonProfile(ir);
  const order = pythonOrderIssues(portable, target).map(problem => locate(problem) as { message: string });
  if (order.length) throw Object.assign(Error(order[0].message), { issues: order });
  return portable;
}

// LIRA-36: map each output range to the IR node that produced it and, where
// the input recorded one, the source range of that node or its nearest
// ancestor. The traced text must equal the returned code exactly.
function tracedMap(context: { ir: IRLike; spans: Record<string, { start: number; end: number }> }, code: string, print: () => string) {
  const { ir } = context, spans = signedFromJSON(context) ? {} : context.spans;
  const traced = traceEmission(ir, print);
  if (!traced || traced.code !== code) return null;
  return traced.map.map(({ start, end, path }: any) => {
    let owner = path;
    while (owner && !spans[owner]) owner = owner.slice(0, owner.lastIndexOf("/"));
    return owner ? { start, end, path, source: { ...spans[owner], path: owner } } : { start, end, path };
  });
}
// LIRA-197: JSON with signed literals has reconstructed spans, never original ones.
const signedFromJSON = ({ ir, unit }: any) => unit.jsonSource !== undefined && hasNativeSignedLiteral(ir);
// Exact spans of the generated code, joined with recorded source spans.
const generatedMap = (generated: any, spans: any) => Object.entries(generated).map(([path, range]: any) =>
  ({ path, ...range, ...(spans[path] ? { source: { path, ...spans[path] } } : {}) }))
  .sort((a, b) => a.start - b.start || b.end - a.end);

// Preserve the earlier ordinary trace for unrelated declarations. A newly
// retained async-generator root needs compiler child spans, not a global map
// upgrade for every sibling. Existing checked-projection/trivia documents
// already used generated compiler spans and retain that behavior.
const checkedMapProfile = (ir: any) => hasNativeDeclarationProjection(ir)||hasNativeClassExtends(ir)||hasNativeClassImplements(ir)||hasNativeUnknownCatch(ir)||hasNativeAnyCatch(ir)||hasNativeCatchPattern(ir);
function scopedNativeMap(context: any, code: any, generated: any, reconstructed: any) {
  const {ir,spans}=context;
  if(Object.hasOwn(ir.module,"tsTrivia")||(!hasNativeAsyncGenerator(ir)&&!hasNativeCatchPattern(ir)&&!hasNativeBigint(ir)&&!hasNativeRegex(ir)))return undefined;
  const roots=new Set(),prior={...ir,body:ir.body.map((n: any,i: any)=>{
    const root="/body/"+i;
    if(Object.hasOwn(n,"nativeAsyncGeneratorText")){
      roots.add(root);
      return {op:"opaque",language:"ts",syntax:"FunctionDeclaration",text:n.nativeAsyncGeneratorText};
    }
    const t=n.body?.[0];
    // Use the already compiler-checked spelling for the trace without
    // turning the entire ordinary function into an opaque root (which
    // would change the emitter's inter-declaration spacing).
    if(t?.value?.kind==="ts.bigint_literal"||t?.value?.kind==="ts.regex_literal"){
      roots.add(root);
      return {...n,body:[{...t,value:strictExpressionCandidate(t.value.grouped?"("+t.value.text+")":t.value.text)}]};
    }
    if(n.init?.kind==="ts.regex_literal"){
      roots.add(root);
      return {...n,init:strictExpressionCandidate(n.init.grouped?"("+n.init.text+")":n.init.text)};
    }
    if(!hasNativeCatchPattern(t))return n;
    const span=generated.spans[root+"/body/0"];
    if(!span)return n;
    roots.add(root);
    return {...n,body:[{op:"opaque",language:"ts",syntax:"TryStatement",text:code.slice(span.start,span.end)}]};
  })};
  if(checkedMapProfile(prior)||!roots.size)return undefined;
  const priorMap=tracedMap({...context,ir:prior,spans:reconstructed?{}:spans},code,()=>emitTypeScript(prior));
  if(!priorMap)return null;
  const own=(path: any)=>[...roots].some(root=>path===root||path.startsWith(root+"/"));
  const retained=generatedMap(generated.spans,reconstructed?{}:spans).filter(m=>own(m.path));
  return [...priorMap.filter(m=>!own(m.path)),...retained].sort((a,b)=>a.start-b.start||b.end-a.end);
}

const typescriptWriter = { target: "ts", extension: "ts", code: true,
  write(context: any) {
    const { ir, entry, profile, native } = context;
    if (profile === "typescript") return native.emit(context, "ts");
    if (profile === "python") return emitDSL(portableFromPython(context, "ts"), "ts");
    return emitDSL(ir, "ts", { entry });
  },
  map(context: any, code: string) {
    const { ir, unit, spans, entry, profile, native } = context;
    // A native declaration projection was already checked in write(). Its
    // exact generated compiler spans are available from the unmarked output,
    // including individual declarators and nested children. Never feed trace
    // marker characters into the TypeScript compiler or invent child offsets.
    if (checkedMapProfile(ir)) {
      const generated = native?.reimport(ir, code);
      if (!generated || !equalData(ir, generated.ir)) return null;
      const reconstructed = (Object.hasOwn(ir.module, "tsTrivia")||hasNativeClassExtends(ir)||hasNativeClassImplements(ir)||hasNativeUnknownCatch(ir)||hasNativeAnyCatch(ir)||hasNativeCatchPattern(ir)||hasNativeBigint(ir)||hasNativeRegex(ir)||hasNativeSwitch(ir)||hasNativeForIn(ir)||hasNativeDoWhile(ir)||hasNativeForAwait(ir)||hasNativeDefaultFunction(ir)||hasNativeDefaultClass(ir)||hasNativeConstGeneric(ir)||hasNativeInstantiation(ir)||hasNativeDestructuringAssign(ir)||hasNativeAsyncGenerator(ir)) && unit.jsonSource !== undefined || signedFromJSON(context);
      const scoped=scopedNativeMap(context,code,generated,reconstructed);
      return scoped===undefined?generatedMap(generated.spans, reconstructed ? {} : spans):scoped;
    }
    return tracedMap(context, code, () => profile === "typescript" ? emitTypeScript(ir)
      : emitDSL(profile === "python" ? withoutPythonProfile(ir) : ir, "ts", { entry }));
  } };

const pythonWriter = { target: "py", extension: "py", code: true,
  write(context: any) {
    const { ir, entry, profile, native } = context;
    // TypeScript input reaches Python only through its compiler checks (LIRA-51).
    if (profile !== "portable") return native.emit(context, "py");
    return emitDSL(ir, "py", { entry });
  },
  map(context: any, code: string) {
    const { ir, spans, entry, profile, native } = context;
    if (profile === "python") return generatedMap(native.generatedSpans(ir), spans);
    return tracedMap(context, code, () => profile === "typescript"
      ? emitDSL(importDSL(printDSL(lowerNativeSignedNumbers(ir))).ir, "py") : emitDSL(ir, "py", { entry }));
  } };

const liraWriter = { target: "lira", extension: "lira",
  write(context: any) {
    const { ir, profile, native } = context;
    if (profile === "python") return printDSL(portableFromPython(context, "lira"));
    // Signed literals become portable numbers only after the compiler checks (LIRA-197).
    return hasNativeSignedLiteral(ir) ? native.emit(context, "dsl") : printDSL(ir);
  } };

function writeDocument({ ir, documentVersion, decode }: { ir: IRLike; documentVersion?: number; decode: (source: string) => any }) {
  const version = exchangeVersion(ir);
  const refuse = (message: string) => { throw Object.assign(Error(message), { issues: [issue("emitter", "ir-version-not-representable", message, { target: "json" })] }); };
  if (documentVersion === undefined) {
    const code = json({ version, ir });
    // The new overload condition profile must never introduce a successful
    // JSON result that cannot replay. All marker-absent bytes and explicit
    // document-version handling retain their previous path.
    if (ir.module.tsTrivia?.elseChildSyntax === "direct-else-child-v1" || ir.module.tsTrivia?.overloadConditionSyntax === "direct-overload-if-conditions-v1" || ir.module.tsTrivia?.elseIfSyntax === "direct-else-if-v1" || ir.module.tsTrivia?.predicateInstanceofSyntax === "direct-predicate-instanceof-v1" || ir.module.tsTrivia?.overloadGuardSyntax === "direct-overload-guard-v1" || ir.module.tsTrivia?.eachArrowSyntax === "direct-each-arrow-v1" || ir.module.tsTrivia?.booleanGuardSyntax === "direct-boolean-guard-v1" || ir.module.tsTrivia?.compoundBooleanReturnSyntax === "direct-compound-boolean-return-v1" || ir.module.tsTrivia?.whileConditionSyntax === "direct-while-condition-v1" || ir.module.tsTrivia?.comparatorArrowSyntax === "direct-comparator-arrow-v1" || ir.module.tsTrivia?.objectPredicateArrowSyntax === "direct-object-predicate-arrow-v1" || ir.module.tsTrivia?.objectRecordArrowSyntax === "direct-object-record-arrow-v1" || ir.module.tsTrivia?.genericConditionalReturnSyntax === "direct-generic-conditional-return-v1" || ir.module.tsTrivia?.restValidatorArrowSyntax === "direct-rest-validator-arrow-v1" || ir.module.tsTrivia?.typedDefaultBlockArrowSyntax === "direct-typed-default-block-arrow-v1" || ir.module.tsTrivia?.genericRestBlockArrowSyntax === "direct-generic-rest-block-arrow-v1") {
      const decoded = decode(code);
      if (!decoded.ir || !equalData(decoded.ir, ir)) refuse(ir.module.tsTrivia?.elseChildSyntax === "direct-else-child-v1" ? "Checked direct else child IR did not roundtrip exactly." : ir.module.tsTrivia?.overloadConditionSyntax === "direct-overload-if-conditions-v1" ? "Checked overload condition IR did not roundtrip exactly." : ir.module.tsTrivia?.elseIfSyntax === "direct-else-if-v1" ? "Checked direct else-if IR did not roundtrip exactly." : ir.module.tsTrivia?.predicateInstanceofSyntax === "direct-predicate-instanceof-v1" ? "Checked predicate instanceof IR did not roundtrip exactly." : ir.module.tsTrivia?.overloadGuardSyntax === "direct-overload-guard-v1" ? "Checked overload guard IR did not roundtrip exactly." : ir.module.tsTrivia?.eachArrowSyntax === "direct-each-arrow-v1" ? "Checked each arrow IR did not roundtrip exactly." : ir.module.tsTrivia?.whileConditionSyntax === "direct-while-condition-v1" ? "Checked while condition IR did not roundtrip exactly." : ir.module.tsTrivia?.comparatorArrowSyntax === "direct-comparator-arrow-v1" ? "Checked comparator arrow IR did not roundtrip exactly." : ir.module.tsTrivia?.objectPredicateArrowSyntax === "direct-object-predicate-arrow-v1" ? "Checked object predicate arrow IR did not roundtrip exactly." : ir.module.tsTrivia?.objectRecordArrowSyntax === "direct-object-record-arrow-v1" ? "Checked object record arrow IR did not roundtrip exactly." : ir.module.tsTrivia?.genericConditionalReturnSyntax === "direct-generic-conditional-return-v1" ? "Checked generic conditional return IR did not roundtrip exactly." : ir.module.tsTrivia?.restValidatorArrowSyntax === "direct-rest-validator-arrow-v1" ? "Checked rest validator arrow IR did not roundtrip exactly." : ir.module.tsTrivia?.typedDefaultBlockArrowSyntax === "direct-typed-default-block-arrow-v1" ? "Checked typed-default block arrow IR did not roundtrip exactly." : ir.module.tsTrivia?.genericRestBlockArrowSyntax === "direct-generic-rest-block-arrow-v1" ? "Checked generic rest block arrow IR did not roundtrip exactly." : "Checked boolean guard IR did not roundtrip exactly.");
    }
    return code;
  }
  // Only a v1 payload may be explicitly represented in v2. Never lower
  // representation or synthesize the strict native trivia of v3.
  if (documentVersion !== version && !(version === 1 && documentVersion === 2)) refuse("Requested IR document version cannot represent the validated IR.");
  const code = json({ version: documentVersion, ir });
  const decoded = decode(code);
  if (!decoded.ok || decoded.issues.some((i: any) => i.blocking) || !equalData(decoded.ir, ir)) refuse("Requested IR document version did not roundtrip exactly.");
  return code;
}

/** Lira text, exchange documents and reports. No optional parts. */
export const liraLanguage = defineLanguage({ id: "lira",
  reader: { from: "lira", read: ({ source }: { source: string }) => importDSL(source) },
  writers: [
    liraWriter,
    { target: "ir", extension: "ir.json", write: ({ ir }: any) => json(ir) },
    { target: "json", extension: "json", write: writeDocument },
    { target: "description", extension: "txt", write: ({ ir, links }: any) => describe(ir, links) },
    // LIRA-87: facts version 2 adds expression types and forward events.
    { target: "facts", extension: "facts.json", write: ({ ir, links, spans }: any) =>
      json({ version: 2, operations: operations(ir), types: expressionTypes(ir), links, spans }) },
    { target: "keywords", extension: "keywords.json", write: ({ ir }: any) => json(keywordReport(ir)) },
  ] });

/** TypeScript writer, plus the reader when the compiler-backed analysis is given. */
export function typescriptLanguage(analysis?: any) {
  const reader = { from: "ts", options: ["moduleName", "externals", "sourceTrivia"] };
  return defineLanguage({ id: "typescript", writers: [typescriptWriter], reader: !analysis
    ? { ...reader, unavailable: () => issue("api", "requires-typescript", "Use @mmilad/lira/typescript for TypeScript source or its JSON.") }
    : { ...reader,
      read: ({ source, moduleName, externals, sourceTrivia }: any) => analysis.importTypeScript(source, moduleName, { externals, sourceTrivia }),
      readJSON: (source: string) => analysis.importJSON(source),
      native: Object.freeze({
        emit({ ir, unit, entry }: any, target: string) {
          const original = Object.hasOwn(ir.module, "tsTrivia") && unit.jsonSource === undefined && typeof unit.source === "string";
          const output = analysis.emit(ir, target, { entry, ...(original ? { source: unit.source } : {}) });
          if (output.errors.length) throw Object.assign(Error(output.errors[0].message), { path: output.errors[0].path });
          return output.code;
        },
        reimport: (ir: IRLike, code: string) => analysis.importTypeScript(code, ir.module.name, checkedTypeScriptReaderOptions(ir)),
      }) } });
}

/** Python writer, plus the reader when the Lezer-backed parser is given. */
export function pythonLanguage(python?: any) {
  return defineLanguage({ id: "python", writers: [pythonWriter], reader: !python
    ? { from: "py", unavailable: () => issue("api", "requires-python", "Use @mmilad/lira/python for Python input or its JSON.") }
    : { from: "py", options: ["moduleName"],
      read: ({ source, moduleName }: any) => python.importPython(source, moduleName),
      checkIR: (ir: unknown) => { python.emitPython(ir); },
      native: Object.freeze({
        emit: ({ ir }: any) => python.emitPython(ir).code,
        generatedSpans: (ir: unknown) => python.emitPython(ir).spans,
      }) } });
}
