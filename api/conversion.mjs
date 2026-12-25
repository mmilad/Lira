import { registerLifecycle } from "./builtin-adapter.mjs";
import { emitDSL, importDSL, printDSL, readJSON, exchangeVersion } from "../tools/bidirectional/dsl.mjs";
import { equalData } from "../tools/bidirectional/equal.mjs";
import { checkedTypeScriptReaderOptions, hasNativeSignedLiteral, lowerNativeSignedNumbers } from "../tools/bidirectional/native-projections.mjs";
import { describe, operations, expressionTypes } from "../tools/bidirectional/inspect.mjs";
import { issue, jsonIssue, outputIssue } from "../tools/bidirectional/issues.mjs";
import { blockerIssues, keywordReport } from "../tools/keywords.mjs";
import { emitTypeScript, traceEmission, hasNativeDeclarationProjection } from "../tools/emitters.mjs";
import { checkBindings } from "../tools/lira_semantics.mjs";

const extensions = {
  ts: "ts", py: "py", lira: "lira", ir: "ir.json", json: "json", description: "txt", facts: "facts.json",
  keywords: "keywords.json",
};
const json = value => JSON.stringify(value, null, 2);
const invalid = message => issue("api", "invalid-request", message);
const needsPython = () => issue("api", "requires-python", "Use @mmilad/lira/python for Python input or its JSON.");
const needsCompiler = () => issue("api", "requires-typescript", "Use @mmilad/lira/typescript for TypeScript source or its JSON.");
const failed = (problem, context = {}) => ({ ...context, ok: false, ir: null, issues: [problem], links: [], spans: {} });

function parsed(unit) {
  const { ir, issues, links = [], spans = {}, source, jsonSource } = unit;
  return { ok: ir !== null, ir, issues, links, spans, source, jsonSource };
}

// The portable entry has no import edge to the compiler or to Node builtins.
// LIRA-79: Python orders strings by code point, TypeScript and Lira by UTF-16
// code unit. Python ordering is portable only between two known numbers.
function pythonOrderIssues(portable, target) {
  const orderTypes = new WeakMap();
  checkBindings(portable.body, () => {}, { orderTypes, externals: portable.module?.externals });
  const found = [];
  (function walk(node, path) {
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

export function createAPI(analysis, python) {
  function parse(input) {
    if (typeof input?.source !== "string") return failed(invalid("Expected a text source."));
    const { from, source, moduleName, externals, sourceTrivia } = input;
    if(sourceTrivia!==undefined&&(from!=="ts"||sourceTrivia!=="preserve"))return failed(invalid("sourceTrivia must be preserve on TypeScript input."), {source});
    if (externals !== undefined && (from !== "ts" || typeof externals !== "boolean")) {
      return failed(invalid("externals is a boolean option of TypeScript input."), { source });
    }
    if (moduleName !== undefined && ((from !== "ts" && !(python && from === "py")) || typeof moduleName !== "string" || !/^[A-Za-z_]\w*$/.test(moduleName))) {
      return failed(invalid("Expected a moduleName identifier for a supported source language."), { source });
    }
    try {
      switch (from) {
        case "lira": return parsed(importDSL(source));
        case "py": return python ? parsed(python.importPython(source, moduleName))
          : failed(needsPython(), { source });
        case "ts": return analysis ? parsed(analysis.importTypeScript(source, moduleName, { externals, sourceTrivia })) : failed(needsCompiler(), { source });
        case "json":
          if (analysis) return parsed(analysis.importJSON(source));
          return readJSON(source,
            ir => parsed({ ir, issues: [], jsonSource: source }),
            () => failed(needsCompiler(), { jsonSource: source }),
            ir => {
              if (!python) return failed(needsPython(), { jsonSource: source });
              python.emitPython(ir);
              return parsed({ ir, issues: [], jsonSource: source });
            });
        default: return failed(invalid("Expected lira, json or ts input."), { source });
      }
    } catch (error) {
      return from === "json" ? failed(jsonIssue(error), { jsonSource: source })
        : failed(issue("api", "analysis-failed", error.message), { source });
    }
  }

  function validate(ir) {
    try {
      if (!ir?.module) throw Error("Expected an unwrapped IR module.");
      const source = JSON.stringify(ir);
      if (!equalData(ir, JSON.parse(source))) throw Error("IR contains non-JSON data");
      return parse({ from: "json", source });
    } catch (error) {
      return failed(jsonIssue(error));
    }
  }

  function locate(problem, { source, spans = {} }) {
    const span = spans[problem.path];
    if (!span || typeof source !== "string") return problem;
    const prefix = source.slice(0, span.start).split(/\r\n|[\n\r\u2028\u2029]/);
    return { ...problem, start: span.start, end: span.end, line: prefix.length, column: prefix.at(-1).length + 1 };
  }

  function render(unit, target, entry, documentVersion) {
    const { ir, spans, links } = unit;
    if (entry && target !== "ts" && target !== "py") throw Error("Entry calls require a code target");
    // D056: a target is disabled when it cannot write a keyword the program uses.
    // A refusal whose node came from source text also carries its range.
    const blocked = blockerIssues(ir, target, outputIssue).map(i => locate(i, unit));
    if (blocked.length) throw Object.assign(Error(blocked[0].message), { issues: blocked });
    if (ir.module.sourceKind === "python") {
      if (entry) throw Error("Python source cannot add an entry call");
      if (target === "py") return python.emitPython(ir).code;
      if (target === "ts" || target === "lira") {
        const portable = { module: { op: "module", name: ir.module.name }, body: ir.body };
        const order = pythonOrderIssues(portable, target).map(i => locate(i, unit));
        if (order.length) throw Object.assign(Error(order[0].message), { issues: order });
        return target === "lira" ? printDSL(portable) : emitDSL(portable, "ts");
      }
    }
    switch (target) {
      case "keywords": return json(keywordReport(ir));
      case "ir": return json(ir);
      case "json": {
        const version = exchangeVersion(ir);
        if (documentVersion === undefined) return json({ version, ir });
        // Only a v1 payload may be explicitly represented in v2. Never lower
        // representation or synthesize the strict native trivia of v3.
        if (documentVersion !== version && !(version === 1 && documentVersion === 2)) {
          throw Object.assign(Error("Requested IR document version cannot represent the validated IR."), { issues: [issue("emitter", "ir-version-not-representable", "Requested IR document version cannot represent the validated IR.", { target })] });
        }
        const code = json({ version: documentVersion, ir });
        const decoded = parse({ from: "json", source: code });
        if (!decoded.ok || decoded.issues.some(i => i.blocking) || !equalData(decoded.ir, ir)) {
          throw Object.assign(Error("Requested IR document version did not roundtrip exactly."), { issues: [issue("emitter", "ir-version-not-representable", "Requested IR document version did not roundtrip exactly.", { target })] });
        }
        return code;
      }
      case "description": return describe(ir, links);
      // LIRA-87: facts version 2 adds expression types and forward events.
      case "facts": return json({ version: 2, operations: operations(ir), types: expressionTypes(ir), links, spans });
      case "lira": {
        if(!hasNativeSignedLiteral(ir))return printDSL(ir);
        const output=analysis.emit(ir,"dsl",{entry});
        if(output.errors.length)throw Object.assign(Error(output.errors[0].message),{path:output.errors[0].path});
        return output.code;
      }
      case "ts": case "py": {
        if (!ir.module.sourceKind) return emitDSL(ir, target, { entry });
        const output = analysis.emit(ir, target, { entry, ...(Object.hasOwn(ir.module,"tsTrivia")&&unit.jsonSource===undefined&&typeof unit.source==="string"?{source:unit.source}:{}) });
        if (output.errors.length) throw Object.assign(Error(output.errors[0].message), { path: output.errors[0].path });
        return output.code;
      }
    }
  }

  // LIRA-36: map each output range to the IR node that produced it and, where
  // the input recorded one, the source range of that node or its nearest
  // ancestor. The traced text must equal the returned code exactly.
  function sourceMap(unit, target, entry, code) {
    const { ir, spans = {} } = unit;
    const signed=hasNativeSignedLiteral(ir);
    if (ir.module.sourceKind === "python" && target === "py") {
      return Object.entries(python.emitPython(ir).spans).map(([path, range]) =>
        ({ path, ...range, ...(spans[path] ? { source: { path, ...spans[path] } } : {}) }))
        .sort((a, b) => a.start - b.start || b.end - a.end);
    }
    // A native declaration projection was already checked in render(). Its
    // exact generated compiler spans are available from the unmarked output,
    // including individual declarators and nested children. Never feed trace
    // marker characters into the TypeScript compiler or invent child offsets.
    if(target==="ts"&&hasNativeDeclarationProjection(ir)) {
      if(!analysis)return null;
      const generated=analysis.importTypeScript(code,ir.module.name,checkedTypeScriptReaderOptions(ir));
      if(!equalData(ir,generated.ir))return null;
      return Object.entries(generated.spans).map(([path,range])=>({path,...range,...(spans[path]&&(!(Object.hasOwn(ir.module,"tsTrivia")||signed)||unit.jsonSource===undefined)?{source:{path,...spans[path]}}:{})}))
        .sort((a,b)=>a.start-b.start||b.end-a.end);
    }
    const portable = ir.module.sourceKind === "python"
      ? { module: { op: "module", name: ir.module.name }, body: ir.body } : ir;
    const traced = !portable.module.sourceKind ? traceEmission(ir, () => emitDSL(portable, target, { entry }))
      : target === "ts" ? traceEmission(ir, () => emitTypeScript(ir))
      : traceEmission(ir, () => emitDSL(importDSL(printDSL(signed?lowerNativeSignedNumbers(ir):ir)).ir, "py"));
    if (!traced || traced.code !== code) return null;
    return traced.map.map(({ start, end, path }) => {
      let owner = path;
      while (owner && !spans[owner]) owner = owner.slice(0, owner.lastIndexOf("/"));
      return owner && !(signed&&unit.jsonSource!==undefined) ? { start, end, path, source: { ...spans[owner], path: owner } } : { start, end, path };
    });
  }

  function generate(unit, options) {
    const files = [];
    if (!unit.ok) return { ...unit, files };
    const issues = [...unit.issues];
    const target = options?.target;
    const targets = Array.isArray(target) ? Array.from(target) : [target];
    const entry = options?.entry === undefined ? false : options.entry;
    const mapped = options?.sourceMap === undefined ? false : options.sourceMap;
    const documentVersion = options?.documentVersion;
    if (!targets.length || new Set(targets).size !== targets.length || typeof entry !== "boolean" || typeof mapped !== "boolean" ||
        targets.some(t => typeof t !== "string" || !Object.hasOwn(extensions, t)) || documentVersion !== undefined && !targets.includes("json")) {
      issues.push(invalid("Specify distinct supported targets and boolean entry and sourceMap options."));
    } else {
      for (const t of targets) {
        try {
          if (t === "json" && documentVersion !== undefined && ![1,2,3].includes(documentVersion)) {
            issues.push(issue("emitter", "unsupported-ir-version", "Expected exact document version 1, 2 or 3.", { target: t })); continue;
          }
          const code = render(unit, t, entry, documentVersion);
          const file = { name: unit.ir.module.name + "." + extensions[t], target: t, code };
          if (mapped && (t === "ts" || t === "py")) {
            const map = sourceMap(unit, t, entry, code);
            if (map) file.map = map;
            else issues.push(issue("api", "source-map-unavailable", `No source map for ${t}: the input contains reserved marker characters.`, { blocking: false, target: t }));
          }
          files.push(file);
        } catch (error) {
          issues.push(...(error.issues ?? [outputIssue(t, error)]));
        }
      }
    }
    return { ...unit, ok: !issues.some(d => d.blocking), files, issues };
  }

  // Private checked-unit lifecycle shared by scoped built-in reader/writer
  // dispatch. A token can only originate in this API's own reader; another
  // adapter (or data resembling a token) cannot substitute a unit.
  const language = analysis ? "ts" : python ? "py" : "lira";
  const admissions = new WeakMap();
  const targets = Object.freeze(Object.keys(extensions));
  function read(input) {
    const unit = parse(input);
    const kind = unit.ir?.module.sourceKind;
    const profile = !unit.ir ? "refused" : kind === undefined ? "portable" :
      kind === "python" ? "python" : "typescript";
    const documentVersion = unit.ir ? exchangeVersion(unit.ir) : null;
    const token = Object.freeze({ profile, documentVersion,
      revision: `internal.${language}.${profile}.v${documentVersion}.r1` });
    admissions.set(token, unit);
    return token;
  }
  function admittedUnit(token) {
    const unit = admissions.get(token);
    if (!unit) throw TypeError("Invalid built-in admission");
    return unit;
  }
  registerLifecycle(parse, { language, targets, read, unit: admittedUnit,
    write: (token, options) => generate(admittedUnit(token), options) });

  return {
    parse, validate,
    convert: (input, options) => generate(parse(input), options),
    compile: (ir, options) => generate(validate(ir), options),
  };
}
