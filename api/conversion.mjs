import { emitDSL, importDSL, printDSL, readJSON, exchangeVersion } from "../tools/bidirectional/dsl.mjs";
import { equalData } from "../tools/bidirectional/equal.mjs";
import { describe, operations } from "../tools/bidirectional/inspect.mjs";
import { issue, jsonIssue, outputIssue } from "../tools/bidirectional/issues.mjs";
import { blockerIssues, keywordReport } from "../tools/keywords.mjs";
import { emitTypeScript, traceEmission } from "../tools/emitters.mjs";

const extensions = {
  ts: "ts", py: "py", lira: "lira", ir: "ir.json", json: "json", description: "txt", facts: "facts.json",
  keywords: "keywords.json",
};
const json = value => JSON.stringify(value, null, 2);
const invalid = message => issue("api", "invalid-request", message);
const needsCompiler = () => issue("api", "requires-typescript", "Use @mmilad/lira/typescript for TypeScript source or its JSON.");
const failed = (problem, context = {}) => ({ ...context, ok: false, ir: null, issues: [problem], links: [], spans: {} });

function parsed(unit) {
  const { ir, issues, links = [], spans = {}, source, jsonSource } = unit;
  return { ok: ir !== null, ir, issues, links, spans, source, jsonSource };
}

// The portable entry has no import edge to the compiler or to Node builtins.
export function createAPI(analysis) {
  function parse(input) {
    if (typeof input?.source !== "string") return failed(invalid("Expected a text source."));
    const { from, source, moduleName } = input;
    if (moduleName !== undefined && (from !== "ts" || typeof moduleName !== "string" || !/^[A-Za-z_]\w*$/.test(moduleName))) {
      return failed(invalid("Only TypeScript input accepts a moduleName identifier."), { source });
    }
    try {
      switch (from) {
        case "lira": return parsed(importDSL(source));
        case "ts": return analysis ? parsed(analysis.importTypeScript(source, moduleName)) : failed(needsCompiler(), { source });
        case "json":
          if (analysis) return parsed(analysis.importJSON(source));
          return readJSON(source,
            ir => parsed({ ir, issues: [], jsonSource: source }),
            () => failed(needsCompiler(), { jsonSource: source }));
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

  function render(unit, target, entry) {
    const { ir, spans, links } = unit;
    if (entry && target !== "ts" && target !== "py") throw Error("Entry calls require a code target");
    // D056: a target is disabled when it cannot write a keyword the program uses.
    // A refusal whose node came from source text also carries its range.
    const blocked = blockerIssues(ir, target, outputIssue).map(i => locate(i, unit));
    if (blocked.length) throw Object.assign(Error(blocked[0].message), { issues: blocked });
    switch (target) {
      case "keywords": return json(keywordReport(ir));
      case "ir": return json(ir);
      case "json": return json({ version: exchangeVersion(ir), ir });
      case "description": return describe(ir, links);
      case "facts": return json({ operations: operations(ir), links, spans });
      case "lira": return printDSL(ir);
      case "ts": case "py": {
        if (!ir.module.sourceKind) return emitDSL(ir, target, { entry });
        const output = analysis.emit(ir, target, { entry });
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
    const traced = !ir.module.sourceKind ? traceEmission(ir, () => emitDSL(ir, target, { entry }))
      : target === "ts" ? traceEmission(ir, () => emitTypeScript(ir))
      : traceEmission(ir, () => emitDSL(importDSL(printDSL(ir)).ir, "py"));
    if (!traced || traced.code !== code) return null;
    return traced.map.map(({ start, end, path }) => {
      let owner = path;
      while (owner && !spans[owner]) owner = owner.slice(0, owner.lastIndexOf("/"));
      return owner ? { start, end, path, source: { ...spans[owner], path: owner } } : { start, end, path };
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
    if (!targets.length || new Set(targets).size !== targets.length || typeof entry !== "boolean" || typeof mapped !== "boolean" ||
        targets.some(t => typeof t !== "string" || !Object.hasOwn(extensions, t))) {
      issues.push(invalid("Specify distinct supported targets and boolean entry and sourceMap options."));
    } else {
      for (const t of targets) {
        try {
          const code = render(unit, t, entry);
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

  return {
    parse, validate,
    convert: (input, options) => generate(parse(input), options),
    compile: (ir, options) => generate(validate(ir), options),
  };
}
