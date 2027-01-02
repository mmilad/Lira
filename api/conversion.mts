import { registerLifecycle } from "./builtin-adapter.mts";
import { createRegistry } from "./language-registry.mts";
import { liraLanguage, typescriptLanguage, pythonLanguage, profileOf } from "./languages.mts";
import { readJSON, exchangeVersion } from "../tools/bidirectional/dsl.mts";
import { equalData } from "../tools/bidirectional/equal.mts";
import { issue, jsonIssue, outputIssue } from "../tools/bidirectional/issues.mts";
import { blockerIssues } from "../tools/keywords.mts";

const invalid = (message: string) => issue("api", "invalid-request", message);
const failed = (problem: unknown, context: Record<string, unknown> = {}) => ({ ...context, ok: false, ir: null, issues: [problem], links: [], spans: {} });
const readerOf: Record<string, string> = { typescript: "ts", python: "py", portable: "lira" };

function parsed(unit: { ir: unknown; issues?: unknown; links?: unknown; spans?: unknown; source?: unknown; jsonSource?: unknown }) {
  const { ir, issues, links = [], spans = {}, source, jsonSource } = unit;
  return { ok: ir !== null, ir, issues, links, spans, source, jsonSource };
}

function locate(problem: { path?: string }, { source, spans = {} }: { source?: unknown; spans?: Record<string, { start: number; end: number }> }) {
  const span = problem.path ? spans[problem.path] : undefined;
  if (!span || typeof source !== "string") return problem;
  const prefix = source.slice(0, span.start).split(/\r\n|[\n\r\u2028\u2029]/);
  return { ...problem, start: span.start, end: span.end, line: prefix.length, column: (prefix.at(-1) ?? "").length + 1 };
}

// Which reader owns a JSON document, judged by its source profile alone.
// Malformed documents have no owner; the exchange reader diagnoses them.
function documentReader(source: string) {
  try {
    const raw = JSON.parse(source), ir = raw && Object.hasOwn(raw, "version") ? raw.ir : raw;
    if (ir?.module?.sourceKind === "python") return "py";
    if (ir && Object.hasOwn(ir.module ?? {}, "sourceKind")) return "ts";
  } catch { /* diagnosed by the exchange reader */ }
}

/**
 * One dispatcher over a language registry: the reader is chosen by input, the
 * writer by target. No import edge leads to a compiler or a Node builtin.
 * `jsonReader` names one reader for every JSON document, as the TypeScript
 * entry has always done; otherwise a document goes to its profile's reader.
 */
export function createDispatcher(languages: readonly import("./language-registry.mts").LanguageDefinition[], { jsonReader }: { jsonReader?: string } = {}) {
  const registry = createRegistry(languages);

  function readDocument(source: string) {
    const owner = registry.reader(jsonReader ?? documentReader(source) ?? "");
    if (owner?.readJSON) return parsed(owner.readJSON(source) as { ir: unknown });
    const refuse = (from: string) => failed(registry.reader(from)?.unavailable?.(), { jsonSource: source });
    return readJSON(source,
      (ir: unknown) => parsed({ ir, issues: [], jsonSource: source }),
      () => refuse("ts"),
      (ir: unknown) => {
        const reader = registry.reader("py");
        if (!reader?.checkIR) return refuse("py");
        reader.checkIR(ir);
        return parsed({ ir, issues: [], jsonSource: source });
      });
  }

  function parse(input: { source?: unknown; from?: string; moduleName?: unknown; externals?: unknown; sourceTrivia?: unknown }) {
    if (typeof input?.source !== "string") return failed(invalid("Expected a text source."));
    const { from, source, moduleName, externals, sourceTrivia } = input;
    const reader = registry.reader(from ?? "");
    const takes = (option: string) => !!reader?.options?.includes(option);
    if (sourceTrivia !== undefined && (!takes("sourceTrivia") || sourceTrivia !== "preserve")) {
      return failed(invalid("sourceTrivia must be preserve on TypeScript input."), { source });
    }
    if (externals !== undefined && (!takes("externals") || typeof externals !== "boolean")) {
      return failed(invalid("externals is a boolean option of TypeScript input."), { source });
    }
    if (moduleName !== undefined && (!takes("moduleName") || typeof moduleName !== "string" || !/^[A-Za-z_]\w*$/.test(moduleName))) {
      return failed(invalid("Expected a moduleName identifier for a supported source language."), { source });
    }
    try {
      if (from === "json") return readDocument(source);
      if (!reader) return failed(invalid("Expected lira, json or ts input."), { source });
      return reader?.read ? parsed(reader.read({ source, moduleName, externals, sourceTrivia }) as { ir: unknown }) : failed(reader?.unavailable?.(), { source });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return from === "json" ? failed(jsonIssue(error), { jsonSource: source })
        : failed(issue("api", "analysis-failed", message), { source });
    }
  }

  function validate(ir: { module?: unknown } | null | undefined) {
    try {
      if (!ir?.module) throw Error("Expected an unwrapped IR module.");
      const source = JSON.stringify(ir);
      if (!equalData(ir, JSON.parse(source))) throw Error("IR contains non-JSON data");
      return parse({ from: "json", source });
    } catch (error) {
      return failed(jsonIssue(error));
    }
  }

  // What a writer sees: the validated unit, and the checked services of the
  // language it came from. Never the original request or another reader.
  function contextOf(unit: { ir: { module?: { sourceKind?: string } }; links: unknown; spans: unknown }, entry: unknown, documentVersion: unknown) {
    const profile = profileOf(unit.ir as never);
    return { unit, ir: unit.ir, links: unit.links, spans: unit.spans, profile, entry, documentVersion,
      native: registry.reader(readerOf[profile] ?? "")?.native as { emit?: Function; reimport?: Function; generatedSpans?: Function } | undefined,
      locate: (problem: { path?: string }) => locate(problem, unit as { source?: unknown; spans?: Record<string, { start: number; end: number }> }),
      decode: (source: string) => parse({ from: "json", source }) };
  }

  function render(writer: { code?: boolean; target: string; write: (context: unknown) => unknown }, context: { ir: unknown; entry: unknown; profile: string; locate: (problem: unknown) => unknown }) {
    const { ir, entry, profile } = context;
    if (entry && !writer.code) throw Error("Entry calls require a code target");
    const blockedError = (blocked: unknown[]) => blocked[0] as { message: string };
    // D056: a target is disabled when it cannot write a keyword the program uses.
    // A refusal whose node came from source text also carries its range.
    const blocked = blockerIssues(ir, writer.target, outputIssue).map((problem: unknown) => context.locate(problem));
    if (blocked.length) throw Object.assign(Error((blocked[0] as { message: string }).message), { issues: blocked });
    if (entry && profile === "python") throw Error("Python source cannot add an entry call");
    return writer.write(context);
  }

  function generate(unit: { ok: boolean; ir: { module: { name: string; sourceKind?: string } } | null; issues: { blocking?: boolean }[]; links: unknown; spans: unknown }, options: { target?: unknown; entry?: unknown; sourceMap?: unknown; documentVersion?: unknown } | undefined) {
    const files: { name: string; target: unknown; code: unknown; map?: unknown }[] = [];
    if (!unit.ok) return { ...unit, files };
    const issues = [...unit.issues];
    const target = options?.target;
    const targets = Array.isArray(target) ? Array.from(target) : [target];
    const entry = options?.entry === undefined ? false : options.entry;
    const mapped = options?.sourceMap === undefined ? false : options.sourceMap;
    const documentVersion = options?.documentVersion;
    if (!targets.length || new Set(targets).size !== targets.length || typeof entry !== "boolean" || typeof mapped !== "boolean" ||
        targets.some(t => !registry.writer(String(t))) || documentVersion !== undefined && !targets.includes("json")) {
      issues.push(invalid("Specify distinct supported targets and boolean entry and sourceMap options."));
    } else {
      const context = contextOf(unit as never, entry, documentVersion);
      for (const t of targets) {
        const writer = registry.writer(String(t));
        try {
          if (t === "json" && documentVersion !== undefined && ![1,2,3].includes(documentVersion as number)) {
            issues.push(issue("emitter", "unsupported-ir-version", "Expected exact document version 1, 2 or 3.", { target: t })); continue;
          }
          const code = render(writer!, context as never);
          const file: { name: string; target: unknown; code: unknown; map?: unknown } = { name: unit.ir!.module.name + "." + writer!.extension, target: t, code };
          if (mapped && writer!.map) {
            const map = writer!.map(context, code);
            if (map) file.map = map;
            else issues.push(issue("api", "source-map-unavailable", `No source map for ${t}: the input contains reserved marker characters.`, { blocking: false, target: t }));
          }
          files.push(file);
        } catch (error) {
          const issuesFromError = error && typeof error === "object" && "issues" in error ? (error as { issues: unknown[] }).issues : [outputIssue(t, error)];
          issues.push(...issuesFromError as { blocking?: boolean }[]);
        }
      }
    }
    return { ...unit, ok: !issues.some(d => d.blocking), files, issues };
  }

  // Checked-unit lifecycle shared by the scoped host and built-in writers. A
  // token can only originate in this dispatcher's own readers; another
  // dispatcher (or data resembling a token) cannot substitute a unit.
  const admissions = new WeakMap();
  function read(input: Parameters<typeof parse>[0]) {
    const unit = parse(input);
    const profile = unit.ir ? profileOf(unit.ir as never) : "refused";
    const documentVersion = unit.ir ? exchangeVersion(unit.ir) : null;
    const token = Object.freeze({ profile, documentVersion, revision: `internal.${profile}.v${documentVersion}.r1` });
    admissions.set(token, unit);
    return token;
  }
  function admittedUnit(token: object) {
    const unit = admissions.get(token);
    if (!unit) throw TypeError("Invalid built-in admission");
    return unit;
  }
  return Object.freeze({ parse, validate, generate, targets: registry.targets, read, unit: admittedUnit,
    write: (token: object, options: Parameters<typeof generate>[1]) => generate(admittedUnit(token) as never, options) });
}

/** The unscoped API of one package entry, with the parsers that entry loads. */
export function createAPI(analysis?: unknown, python?: unknown) {
  const typescript = typescriptLanguage(analysis), py = pythonLanguage(python);
  const dispatcher = createDispatcher([liraLanguage, typescript, py] as never, analysis ? { jsonReader: "ts" } : {});
  const { parse, validate, generate, read, unit, write } = dispatcher;
  registerLifecycle(parse, { languages: { typescript, python: py }, read, unit, write });
  return {
    parse, validate,
    convert: (input: Parameters<typeof parse>[0], options: Parameters<typeof generate>[1]) => generate(parse(input) as never, options),
    compile: (ir: { module?: unknown }, options: Parameters<typeof generate>[1]) => generate(validate(ir) as never, options),
  };
}
