// LIRA-178/179: explicit trusted module writers. No private compiler import,
// runtime discovery, implicit I/O, generated execution or isolation claim.
import * as rootAPI from "./index.mjs";
import { contracts, admit, admitTypeScript } from "./plugin-contract.mjs";
import { builtinLanguage } from "./builtin-adapter.mjs";
import { createDispatcher } from "./conversion.mjs";
import { liraLanguage, typescriptLanguage, pythonLanguage, profileOf } from "./languages.mjs";
import { record, dense, jsonData, freeze, position, text, pathKey, atPath } from "./plugin-data.mjs";
import { equalData } from "../tools/bidirectional/equal.mjs";
import { issue } from "../tools/bidirectional/issues.mjs";

export const PLUGIN_API_VERSION = 1;
// Every scope has the built-in writers. Readers without their optional parser
// stay registered as unavailable and refuse with the entry to import.
const builtins = [liraLanguage, typescriptLanguage(), pythonLanguage()];
const reserved = new Set([...createDispatcher(builtins).targets, "typescript", "python", "constructor", "prototype"]);
const writerFields = ["id", "accepts", "supports", "emit", "check", "apiVersion", "version", "role"];
const validId = id => text(id) && id.length <= 48 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id);
const validVersion = v => text(v) && v.length <= 128 && /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(v);
const syncHook = value => typeof value === "function" && [Function.prototype].includes(Object.getPrototypeOf(value));
function definition(input, allowRole) {
  let d;
  try { d = record(input, allowRole ? writerFields : writerFields.filter(k => k !== "role"), ["id", "accepts", "supports", "emit"]); }
  catch { throw TypeError("Invalid writer definition"); }
  if (!validId(d.id) || reserved.has(d.id)) throw TypeError("Invalid or reserved plugin ID");
  if (Object.hasOwn(d, "role") && d.role !== "writer") throw TypeError("Invalid plugin role");
  if (Object.hasOwn(d, "apiVersion") && d.apiVersion !== PLUGIN_API_VERSION) throw TypeError("Incompatible plugin API version");
  const version = Object.hasOwn(d, "version") ? d.version : "0.0.0";
  if (!validVersion(version)) throw TypeError("Invalid plugin version");
  let supports, accepts;
  try {
    const claimed = jsonData(d.accepts);
    accepts = contracts.find(contract => equalData(claimed, contract));
    if (!accepts) throw TypeError();
    supports = dense(d.supports);
    if (new Set(supports).size !== supports.length || supports.some(k => !accepts.features.includes(k))) throw TypeError();
  } catch { throw TypeError("Incompatible plugin contract or feature catalog"); }
  if (!syncHook(d.emit) || Object.hasOwn(d, "check") && !syncHook(d.check)) throw TypeError("Expected synchronous writer hooks");
  return Object.freeze({ role: "writer", id: d.id, apiVersion: PLUGIN_API_VERSION, version, accepts,
    supports: Object.freeze(supports), emit: d.emit, ...(d.check ? { check: d.check } : {}) });
}

/** Explicit local writer definition, using conservative module-only defaults. */
export function defineWriter(input) { return definition(input, false); }

const problem = (target, code, message, details = {}) => issue("emitter", code, message, { target, ...details });
const invalidRequest = () => ({ ok: false, ir: null, files: [], links: [], spans: {}, issues: [issue("api", "invalid-request", "Invalid scoped converter input or options.")] });

function irIssue(target, code, message, snapshot, path, details = {}) {
  const found = path !== undefined && atPath(snapshot.document.ir, path) !== undefined;
  const span = found && snapshot.provenance.input === "source" && snapshot.provenance.spans[path];
  return problem(target, code, message, { plugin: target, ...(found ? {path} : {}),
    ...(span ? position(snapshot.provenance.text,span) : {}), ...details });
}
// Do not await hooks. The intrinsic Promise method checks the actual
// internal slot, including ordinary promises from another realm, without
// calling an arbitrary thenable's `then` getter. Also inspect data-only
// nested properties so malformed result fields containing a rejected
// ordinary promise do not become an unhandled rejection. A malicious
// Promise species, Proxy, or ambient async work is outside this trusted
// in-process protocol, not a sandbox.
function rejectPromise(value) {
  const pending = [value], seen = new Set();
  let asynchronous = false;
  while (pending.length) {
    const next = pending.pop();
    if (!next || !["object","function"].includes(typeof next) || seen.has(next)) continue;
    seen.add(next);
    let promise = false;
    try { Promise.prototype.then.call(next,()=>{},()=>{}); promise = true; }
    catch { /* not an ordinary promise */ }
    if (promise) { asynchronous = true; continue; }
    for (const key of Reflect.ownKeys(next)) {
      const d = Object.getOwnPropertyDescriptor(next,key);
      if (d && Object.hasOwn(d,"value")) pending.push(d.value);
    }
  }
  if (asynchronous) throw TypeError("Asynchronous hook result");
  return value;
}
function pluginIssues(raw, target, snapshot) {
  const out = [];
  for (const i of dense(rejectPromise(raw))) {
    const d = record(i, ["code", "message", "blocking", "path"], ["code", "message"]);
    if (!text(d.code) || !/^[a-z][a-z0-9-]{0,63}$/.test(d.code) || !text(d.message) || !d.message.length ||
      Object.hasOwn(d, "blocking") && typeof d.blocking !== "boolean" ||
      Object.hasOwn(d, "path") && atPath(snapshot.document.ir, d.path) === undefined) throw TypeError("Invalid plugin issue");
    out.push(irIssue(target, d.code, d.message, snapshot, d.path, {blocking:d.blocking !== false}));
  }
  return out;
}

function outputKeys(files, occupied) {
  const keys = new Set();
  for (const file of files) {
    const key = pathKey(file.name);
    if ([...keys,...occupied].some(other => other === key || other.startsWith(key + "/") || key.startsWith(other + "/"))) throw TypeError("Output path collision");
    keys.add(key);
  }
  return keys;
}
function output(raw, target, snapshot, occupied) {
  const result = record(rejectPromise(raw), ["files", "issues"]);
  const issues = Object.hasOwn(result, "issues") ? pluginIssues(result.issues,target,snapshot) : [];
  const files = Object.hasOwn(result,"files") ? dense(result.files).map(f => {
    const d = record(f, ["name","code"], ["name","code"]);
    if (!text(d.name) || !text(d.code)) throw TypeError("Invalid file");
    return {name:d.name, code:d.code, target, plugin:target, contractRevision:snapshot.contract.revision,module:snapshot.document.ir.module.name};
  }) : [];
  // Validate all claimed files even if the writer intends to refuse. Never
  // accept a partially valid result or reserve paths for a blocked target.
  const keys = outputKeys(files,occupied);
  if (issues.some(i=>i.blocking)) return {files:[],issues,keys:new Set()};
  if (!files.length) throw TypeError("Writer returned no files");
  return {files,issues,keys};
}

function writerResult(writer, admission, options, occupied) {
  const target = writer.id;
  const failed = (code,message) => ({files:[],issues:[problem(target,code,message,{plugin:target})],keys:new Set()});
  if (!admission.ok) return {files:[],issues:admission.issues.map(i=>({...i,target,plugin:target})),keys:new Set()};
  const snapshot = admission.snapshot;
  if (options.entry === true || options.sourceMap === true)
    return failed("plugin-context-unsupported","Module writer does not support entry calls or source maps.");
  const blocked = snapshot.features.filter(f=>!writer.supports.includes(f.keyword)).map(f=>irIssue(target,"unsupported-output",
    "Writer does not support " + f.keyword + ".",snapshot,f.path,{keyword:f.keyword}));
  if (blocked.length) return {files:[],issues:blocked,keys:new Set()};
  const ir = snapshot.document.ir;
  const symbols = freeze(rootAPI.symbolsOf(ir));
  const context = freeze({ ...snapshot, ir, symbols, issues:admission.issues,
    options: options.pluginOptions && Object.hasOwn(options.pluginOptions,target) ? options.pluginOptions[target] : {},
    at: path=>atPath(ir,path), symbolAt:path=>symbols.find(s=>s.path===path) });
  const resultIssues = [];
  if (writer.check) {
    let checked;
    try { const check=writer.check; checked=check(context); }
    catch { return failed("plugin-exception","Writer check threw an exception."); }
    try { if (checked !== undefined) resultIssues.push(...pluginIssues(checked,target,snapshot)); }
    catch { return failed("plugin-invalid-result","Writer check returned invalid data."); }
    if (resultIssues.some(i=>i.blocking)) return {files:[],issues:resultIssues,keys:new Set()};
  }
  let raw;
  try { const emit=writer.emit; raw=emit(context); }
  catch { return failed("plugin-exception","Writer emit threw an exception."); }
  try {
    const result = output(raw,target,snapshot,occupied);
    return {...result,issues:[...resultIssues,...result.issues]};
  } catch {
    return failed("plugin-invalid-result","Writer returned invalid data or colliding output paths.");
  }
}

function request(input,options) {
  // Snapshot plain data before a writer can observe or mutate caller input.
  input = jsonData(record(input,["from","source","moduleName","externals","sourceTrivia"],["from","source"]));
  options = jsonData(record(options,["target","entry","sourceMap","documentVersion","contractRevision","pluginOptions"],["target"]));
  const targets = Array.isArray(options.target)?dense(options.target):[options.target];
  if (!text(input.source) || !["lira","json","ts","py"].includes(input.from) || !targets.length ||
      targets.some(t=>!validId(t)) || new Set(targets).size!==targets.length ||
      Object.hasOwn(options,"entry") && typeof options.entry!=="boolean" ||
      Object.hasOwn(options,"sourceMap") && typeof options.sourceMap!=="boolean") throw TypeError("Invalid request");
  if (Object.hasOwn(options,"pluginOptions")) record(options.pluginOptions,targets);
  return {input:freeze(input),options:freeze(options),targets};
}

/** Scoped registry. Only explicit built-in reader adapters and validated local
 * writer definitions are accepted. No optional parser import occurs here. */
export function createLira(config = {}) {
  const c = record(config,["plugins"]);
  const plugins = Object.hasOwn(c,"plugins") ? dense(c.plugins) : [];
  const seen = new Set(), writers = new Map(), loaded = new Map();
  for (const p of plugins) {
    const language = builtinLanguage(p);
    const plugin = language ? p : definition(p,true);
    if (seen.has(plugin.id)) throw TypeError("Duplicate plugin ID");
    seen.add(plugin.id);
    if (language) loaded.set(language.id,language);
    else writers.set(plugin.id,plugin);
  }
  const dispatcher = createDispatcher(builtins.map(language => loaded.get(language.id) ?? language));
  function convert(input,options) {
    let req;
    try { req=request(input,options); }
    catch { return invalidRequest(); }
    const { targets }=req;
    input=req.input; options=req.options;
    if (options.pluginOptions && Object.keys(options.pluginOptions).some(t=>!writers.has(t))) return invalidRequest();
    const external = targets.some(t=>!dispatcher.targets.includes(t));
    if (!external && (Object.hasOwn(options,"contractRevision") || Object.hasOwn(options,"pluginOptions"))) return invalidRequest();
    if (Object.hasOwn(options,"documentVersion") && !external && !targets.includes("json")) return invalidRequest();
    const admissionToken=dispatcher.read(input);
    // Built-in-only calls retain historical filenames and diagnostic policy.
    // The writer consumes a validated admission, not original source.
    if (!external) return dispatcher.write(admissionToken,options);
    const unit=dispatcher.unit(admissionToken);
    if (!unit.ok || unit.issues.some(i=>i.blocking)) return {...unit,ok:false,files:[]};
    const files=[], issues=[...unit.issues], occupied=new Set(), admissions=new Map();
    let portable;
    for (const target of targets) {
      if (dispatcher.targets.includes(target)) {
        const r=dispatcher.write(admissionToken,{target,
          ...(Object.hasOwn(options,"entry")?{entry:options.entry}:{}),
          ...(Object.hasOwn(options,"sourceMap")?{sourceMap:options.sourceMap}:{}),
          ...(target==="json"&&Object.hasOwn(options,"documentVersion")?{documentVersion:options.documentVersion}:{})});
        issues.push(...r.issues.slice(unit.issues.length));
        if (r.files.length) {
          try { const keys=outputKeys(r.files,occupied); files.push(...r.files); for(const key of keys)occupied.add(key); }
          catch { issues.push(problem(target,"plugin-invalid-result","Colliding or unsafe output path.")); }
        }
        continue;
      }
      const writer=writers.get(target);
      if (!writer) { issues.push(problem(target,"unsupported-output","No writer registered for target.")); continue; }
      // Each writer sees the program only through the contract it accepts.
      if (!admissions.has(writer.accepts)) {
        const requested={
          ...(Object.hasOwn(options,"documentVersion")?{documentVersion:options.documentVersion}:{}),
          ...(Object.hasOwn(options,"contractRevision")?{contractRevision:options.contractRevision}:{})};
        // LIRA-207: a TypeScript unit goes through the built-in Lira writer.
        admissions.set(writer.accepts,profileOf(unit.ir)==="typescript"
          ? admitTypeScript(unit,portable??=dispatcher.write(admissionToken,{target:"lira"}),requested,writer.accepts)
          : admit({from:input.from,source:input.source},requested,writer.accepts));
      }
      const r=writerResult(writer,admissions.get(writer.accepts),options,occupied);
      issues.push(...r.issues);files.push(...r.files);
      for(const key of r.keys)occupied.add(key);
    }
    return {...unit,ok:!issues.some(i=>i.blocking),files,issues};
  }
  return Object.freeze({convert});
}
