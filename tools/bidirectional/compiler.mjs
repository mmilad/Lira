import { ts, readLib } from "./platform.mjs";
import { equalData } from "./equal.mjs";

if (ts.version !== "5.9.3") throw Error("Lira source analysis requires TypeScript 5.9.3");

const options = {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  moduleDetection: ts.ModuleDetectionKind.Legacy,
  strict: true, noEmit: true, noResolve: true, skipLibCheck: true,
  types: [], lib: ["lib.es2022.d.ts"],
};
const input = "input.ts";
const libs = new Map();

// Follow only references originating in the installed standard library.
function loadLib(name) {
  if (libs.has(name)) return;
  const text = readLib(name);
  const file = ts.createSourceFile(name, text, options.target, true);
  libs.set(name, file);
  for (const ref of file.libReferenceDirectives) loadLib("lib." + ref.fileName + ".d.ts");
}
loadLib("lib.es2022.d.ts");

export function librarySources() {
  return Object.fromEntries([...libs].map(([name, file]) => [name, file.text]));
}

export function diagnostic(d) {
  const start = d.start ?? 0;
  const end = start + (d.length ?? 0);
  return {
    code: d.code, message: ts.flattenDiagnosticMessageText(d.messageText, "\n"),
    text: d.file?.text.slice(start, end) ?? "", start, end,
  };
}

export function compileUnit(source) {
  const file = ts.createSourceFile(input, source, options.target, true);
  const lookup = name => name === input ? file : libs.get(name);
  const host = {
    getSourceFile: lookup, getDefaultLibFileName: () => "lib.es2022.d.ts",
    getCurrentDirectory: () => "", getCanonicalFileName: name => name,
    useCaseSensitiveFileNames: () => true, getNewLine: () => "\n",
    fileExists: name => !!lookup(name), readFile: name => lookup(name)?.text,
    writeFile() { throw Error("Analysis cannot write files"); },
  };
  const program = ts.createProgram([input], options, host);
  const errors = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()];
  if (errors.length) throw Error(errors.map(d => diagnostic(d).message).join("\n"));
  const syntax = program.getSyntacticDiagnostics(file).map(diagnostic);
  const diagnostics = syntax.length ? [] : program.getSemanticDiagnostics(file).map(diagnostic);
  return { file, checker: program.getTypeChecker(), syntax, diagnostics };
}

// Raw identity: code, message and exact source excerpt, with multiplicity.
export function fingerprint(diagnostics) {
  return diagnostics.map(({ code, message, text }) => JSON.stringify([code, message, text])).sort();
}

// LIRA-98: the printer writes every module specifier with double quotes, so
// `from './is.js'` comes back as `from "./is.js"` and a module-not-found
// diagnostic on it has a different excerpt for the same module. Only for
// those diagnostic codes, and only when the diagnostic spans exactly the
// string literal that is the module specifier of an import or export
// declaration in the parsed file (with the same raw text as the excerpt),
// the excerpt is replaced by the specifier's value and the declaration's
// syntax shape (kinds, names, literal values, type-only and phase flags; no
// quote style, positions or trivia). Every other diagnostic keeps its raw
// identity. Code, message and multiplicity always count.
const MODULE_NOT_FOUND = new Set([2307, 2792]);
function syntaxShape(n) {
  const shape = [n.kind];
  if (typeof n.text === "string") shape.push(n.text);
  if (n.isTypeOnly) shape.push("type-only");
  if (n.phaseModifier) shape.push(n.phaseModifier);
  ts.forEachChild(n, child => { shape.push(syntaxShape(child)); });
  return shape;
}
function specifierDeclaration(file, start, end) {
  let found = null;
  (function visit(n) {
    if (found || n.end < start || n.pos > end) return;
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) &&
        n.moduleSpecifier.getStart(file) === start && n.moduleSpecifier.end === end) { found = n; return; }
    ts.forEachChild(n, visit);
  })(file);
  return found;
}
export function diagnosticIdentity(d, file) {
  const declaration = MODULE_NOT_FOUND.has(d.code) ? specifierDeclaration(file, d.start, d.end) : null;
  if (declaration && declaration.moduleSpecifier.getText(file) === d.text) {
    return JSON.stringify([d.code, d.message, { moduleSpecifier: declaration.moduleSpecifier.text, declaration: syntaxShape(declaration) }]);
  }
  return JSON.stringify([d.code, d.message, d.text]);
}
// Canonical identity of the diagnostics of one source text, with multiplicity.
export function canonicalFingerprint(diagnostics, source) {
  const file = ts.createSourceFile(input, source, options.target, true);
  return diagnostics.map(d => diagnosticIdentity(d, file)).sort();
}

// LIRA-200: a pairwise layout proof only for the default round-trip gate.
// This does not redefine either raw or canonical diagnostic identity.
function exactSpanPaths(result,d) {
  return Object.entries(result.spans??{}).filter(([,r])=>r.start===d.start&&r.end===d.end).map(([p])=>p);
}
function pathValue(ir,path) {
  let value=ir;
  for(const key of path.split('/').slice(1)) {
    if(!value||typeof value!=="object"||!Object.hasOwn(value,key))return undefined;
    value=value[key];
  }
  return value;
}
const opaqueDiagnosticPart=n=>!!n&&typeof n==="object"&&(n.kind==="opaque"||n.op==="opaque"||Object.values(n).some(opaqueDiagnosticPart));
function exactDiagnosticTokens(file,node,d) {
  let cursor=d.start,valid=true;
  function visit(n) {
    const children=n.getChildren(file);
    if(children.length)return [n.kind,children.map(visit)];
    const start=n.getStart(file),end=n.end;
    if(start===end&&n.kind===ts.SyntaxKind.SyntaxList)return [n.kind,[]];
    if(n.kind>ts.SyntaxKind.LastToken||start<cursor||end<=start||end>d.end||!/^\s*$/u.test(file.text.slice(cursor,start)))valid=false;
    cursor=end;
    return [n.kind,file.text.slice(start,end)];
  }
  const tokens=visit(node);
  return valid&&/^\s*$/u.test(file.text.slice(cursor,d.end))?tokens:null;
}
function diagnosticLayoutProof(result,file,d) {
  if(![2554,2352].includes(d.code)||!Number.isSafeInteger(d.start)||!Number.isSafeInteger(d.end)||d.start<0||d.end<=d.start||d.end>file.text.length||file.text.slice(d.start,d.end)!==d.text)return null;
  const nodes=[];
  (function walk(n) {
    if(n.getStart(file)>d.start||n.end<d.end)return;
    if(n.getStart(file)===d.start&&n.end===d.end)nodes.push(n);
    ts.forEachChild(n,walk);
  })(file);
  // More than one eligible covering node is ambiguous; other kinds (e.g.
  // source file or declaration list) can share the same end but not this role.
  const candidates=nodes.filter(n=>d.code===2554?ts.isObjectLiteralExpression(n):ts.isAsExpression(n));
  const paths=exactSpanPaths(result,d);
  if(candidates.length!==1||paths.length!==1)return null;
  const node=candidates[0],path=paths[0],model=pathValue(result.ir,path);
  if(!model||opaqueDiagnosticPart(model))return null;
  if(d.code===2554){
    const parent=node.parent,m=/^(.*)\/args\/(0|[1-9]\d*)$/.exec(path);
    if(!m||!ts.isCallExpression(parent)||ts.isOptionalChain(parent)||parent.arguments.some(ts.isSpreadElement)||parent.arguments.indexOf(node)!==Number(m[2]))return null;
    const caller=pathValue(result.ir,m[1]);
    if(!(caller?.op==="call"||caller?.kind==="call")||!['record','map'].includes(model.kind))return null;
  }else if(model.kind!=="ts.as"||!ts.isObjectLiteralExpression(node.expression))return null;
  const tokens=exactDiagnosticTokens(file,node,d);
  return tokens?{path,tokens}:null;
}
export function equivalentRoundTripDiagnosticLayout(before,after) {
  if(!before?.ir||!after?.ir||Object.hasOwn(before.ir.module??{},'tsTrivia')||Object.hasOwn(after.ir.module??{},'tsTrivia')||!equalData(before.ir,after.ir)||!equalData(before.links,after.links)||typeof before.source!=="string"||typeof after.source!=="string"||!Array.isArray(before.diagnostics)||!Array.isArray(after.diagnostics)||before.diagnostics.length!==after.diagnostics.length)return false;
  // Obtain the actual semantic diagnostic lists in order from the pinned
  // compiler. Never treat fabricated/partial ranges or syntax errors as proof.
  const a=compileUnit(before.source),b=compileUnit(after.source);
  if(a.syntax.length||b.syntax.length||!equalData(a.diagnostics,before.diagnostics)||!equalData(b.diagnostics,after.diagnostics))return false;
  const used=new Set();let changed=false;
  for(const [i,d]of a.diagnostics.entries()){
    const e=b.diagnostics[i];
    if(d.code!==e.code||d.message!==e.message)return false;
    if(d.text===e.text){
      const p=exactSpanPaths(before,d),q=exactSpanPaths(after,e);
      if((p.length===1||q.length===1)&&!equalData(p,q))return false;
      continue;
    }
    const p=diagnosticLayoutProof(before,a.file,d),q=diagnosticLayoutProof(after,b.file,e);
    if(!p||!q||!equalData(p,q)||used.has(p.path))return false;
    used.add(p.path);changed=true;
  }
  return changed;
}
