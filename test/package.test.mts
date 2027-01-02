import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, delimiter } from "node:path";
import { fileURLToPath } from "node:url";

import { parseJson } from "./helpers/test-types.mts";

const root = fileURLToPath(new URL("../", import.meta.url));
const npm = process.env.npm_execpath;
const env = { ...process.env, NODE_PATH: "", npm_config_offline: "true",
  PATH: dirname(process.execPath) + delimiter + process.env.PATH };
const run = (cwd: string, command: string, args: string[], input?: string) => execFileSync(command, args,
  { cwd, env, encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"], timeout: 60000 });
const node = (cwd: string, ...args: string[]) => run(cwd, process.execPath, args);
const install = (cwd: string, tarball: string, ...flags: string[]) => {
  assert.ok(npm, "Use npm run test:package");
  return node(cwd, npm, "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", ...flags, tarball);
};
interface PackFile { path: string }
interface PackResult { filename: string; files: PackFile[]; entryCount: number; integrity: string }

test("offline package contents, portable JS, installed CLI and strict TS consumer", t => {
  assert.ok(npm, "Use npm run test:package");
  const npmCli = npm;
  const temp = () => {
    const dir = mkdtempSync(join(tmpdir(), "lira-external-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(join(dir, "package.json"), '{"private":true,"type":"module"}');
    return dir;
  };
  const out = temp();
  node(root, "tools/emit-package.mts");
  const pack = (...args: string[]) => (parseJson(node(join(root, ".pack"), npmCli, "pack", "--json", "--ignore-scripts",
    "--pack-destination", out, ...args)) as PackResult[])[0];
  const dry = pack("--dry-run");
  const actual = pack();
  const tarball = join(out, actual.filename);
  assert.deepEqual(actual.files, dry.files);
  for (const { path } of actual.files) {
    assert.match(path, /^(LICENSE|README\.md|package\.json|api\/[\w-]+\.(mjs|d\.mts)|tools\/(bidirectional\/[\w-]+|semantics\/[\w-]+|emitters|emitter-[\w-]+|keywords|keywords-[\w-]+|lira|lira_parser|parser-[\w-]+|lira_semantics|semantics-[\w-]+|project|project-[\w-]+|symbols)\.mjs|docs\/(ir-contract|conversion-api)\.md)$/);
  }
  t.diagnostic([process.version, actual.filename, actual.entryCount, actual.integrity].join(" "));
  assert.ok(actual.files.some(file => file.path === "api/plugin.mjs"));
  assert.ok(actual.files.some(file => file.path === "api/plugin.d.mts"));
  const checkout = (parseJson(node(root, npmCli, "pack", "--json", "--ignore-scripts", "--dry-run", "--pack-destination", out)) as PackResult[])[0];
  assert.equal(checkout.files.some(file => file.path === "PACK.md"), true);
  // npm pack always includes the declared bin. Other tools/*.mjs must stay out.
  assert.deepEqual(checkout.files.map(file => file.path).filter(path => path.startsWith("tools/") && path.endsWith(".mjs")), ["tools/lira.mjs"]);
  assert.equal(checkout.files.some(file => file.path.startsWith("api/") || file.path.endsWith(".mts")), false);

  const portable = temp();
  install(portable, tarball, "--omit=optional");
  assert.equal(existsSync(join(portable, "node_modules/typescript")), false);
  assert.equal(existsSync(join(portable, "node_modules/@lezer/python")), false);
  const source = "module math\ndefine export function twice(x: number) -> number\n  return x * 2";
  const bad = "module math\ndefine function f() -> number\n  return missing";
  // Separate public writer module, with no private imports and no optional compiler.
  const writerClient = [
    'import { defineWriter, portableV1 } from "@mmilad/lira/plugin";',
    'export const writer = defineWriter({ id:"mock-text", accepts:portableV1, supports:portableV1.features,',
    '  emit({ir}) { return {files:[{name:ir.module.name+".txt", code:ir.body.map(fn=>fn.name).join(",")}]} } });',
  ].join("\n");
  writeFileSync(join(portable, "writer.mjs"), writerClient);
  const client = [
    'import { convert } from "@mmilad/lira";',
    'import { portableV1, preparePortableV1, createLira } from "@mmilad/lira/plugin";',
    'import { writer } from "./writer.mjs";',
    'const input = {from:"lira", source:' + JSON.stringify(source) + '} as const;',
    'const contract = preparePortableV1(input, {documentVersion:1, contractRevision:portableV1.revision});',
    'if (!contract.ok || contract.snapshot.document.version !== 1 || !contract.snapshot.features.length || !Object.isFrozen(contract.snapshot.document.ir)) throw Error("Contract admission failed");',
    'const external = createLira({plugins:[writer]}).convert(input,{target:["mock-text","json"]});',
    'if (!external.ok || external.files[0]?.code !== "twice" || external.files[0]?.name !== "math.txt") throw Error("Scoped writer failed");',
    'const result = convert(input, {target:["ts","py"]});',
    'if (!result.ok) throw Error(JSON.stringify(result.issues));',
    'const invalid = convert({ from:"lira",source:' + JSON.stringify(bad) + ' }, {target:"py"});',
    'if (invalid.ok || invalid.files.length) throw Error("Unexpected output");',
    'console.log(JSON.stringify({files:result.files, issues:invalid.issues}));',
  ].join("\n");
  writeFileSync(join(portable, "example.mjs"), client.replace(" as const", ""));
  const expected = parseJson(node(portable, "example.mjs")) as { files: { target: string; code: string; name: string }[]; issues: { code: string }[] };
  assert.equal(expected.issues[0].code, "unresolved-name");

  const full = temp();
  install(full, tarball);
  const compiler = join(full, "node_modules/typescript/bin/tsc");
  assert.ok(existsSync(compiler), "Prime the npm cache with npm cache add typescript@5.9.3");
  const tsc = (...files: string[]) => node(full, compiler, "--strict", "--module", "NodeNext", "--target", "ES2022", ...files);
  assert.match(node(full, compiler, "--version"), /5\.9\.3/);
  writeFileSync(join(full, "writer.mts"), writerClient);
  writeFileSync(join(full, "writer.mjs"), writerClient);
  writeFileSync(join(full, "example.mts"), client + '\n' + [
    'import { parse, roundTrip, typescript } from "@mmilad/lira/typescript";',
    'import { convert as python } from "@mmilad/lira/python";',
    'if (!python({from:"py", source:"def ident(x: float) -> float: return x"}, {target:"ts"}).ok) throw Error("Python input failed");',
    'const ts = result.files[0].code;',
    'const checked = parse({from:"ts", source:ts});',
    'const scoped = createLira({plugins:[typescript,writer]}).convert({from:"ts",source:ts},{target:["mock-text","ts"]});',
    'if (scoped.ok || scoped.files.length !== 1 || scoped.files[0]?.target !== "ts") throw Error("Native profile was not refused only for external writer");',
    'if (!checked.ok || !checked.links.length || !roundTrip(ts).ok) throw Error("TS analysis failed");',
  ].join("\n"));
  tsc("example.mts");
  assert.deepEqual(parseJson(node(full, "example.mjs")), expected);

  // LIRA-71: a strict, read-only consumer (such as Pointer or Recognizer) of
  // the public TS and Python ESM entries. It only reads results; nothing it
  // converts is executed. The astral character before each opaque region
  // makes UTF-16 offsets differ from code points and UTF-8 bytes.
  const astral = "\u{1F600}";
  const tsSource = `function label(): string { return "${astral}" }\n` +
    "function remainder(x: number): number { return x % 2 }\n" +
    "function twice(x: number): number { return x * 2 }\n";
  const tsOpaqueSource = `function label(): string { return "${astral}" }\nfunction loop() { do {} while (false); }`;
  const pySource = `def label() -> str:\n    return "${astral}"\n\n` +
    "def clean(x: str) -> str:\n    tag = x.strip()\n    return tag\n";
  writeFileSync(join(full, "consumer.mts"), [
    'import { convert as fromTs, type Issue, type Opaque, type NativeOperator, type Result } from "@mmilad/lira/typescript";',
    'import { convert as fromPy } from "@mmilad/lira/python";',
    'const keyword = (i: Issue): string | undefined => i.keyword;',
    "const at = (value: unknown, path: string) => path.split(\"/\").slice(1)",
    "  .reduce((v: unknown, k) => (v as Record<string, unknown>)[k], value);",
    "function read(r: Result, refused: \"ts\" | \"py\") {",
    '  const issue = r.issues.find(i => i.target === refused && i.code === "unsupported-output");',
    '  if (!issue?.path || !r.ir) throw Error("Expected a located refusal");',
    "  const node = at(r.ir, issue.path) as Opaque | NativeOperator;",
    "  return { ok: r.ok, source: r.source, targets: r.files.map(f => f.target), code: r.files[0]?.code,",
    "    refusal: { code: issue.code, target: issue.target, blocking: issue.blocking, keyword: keyword(issue),",
    "      path: issue.path, start: issue.start, end: issue.end, line: issue.line },",
    '    opaque: "language" in node ? { language: node.language, syntax: node.syntax, text: node.text } : null,',
    '    native: "kind" in node && node.kind === "ts.binary_operator" ? node : null,',
    "    span: r.spans[issue.path], links: r.links };",
    "}",
    "console.log(JSON.stringify({",
    "  ts: read(fromTs({ from: \"ts\", source: " + JSON.stringify(tsSource) + " }, { target: [\"ts\", \"py\"] }), \"py\"),",
    "  tsOpaque: read(fromTs({ from: \"ts\", source: " + JSON.stringify(tsOpaqueSource) + " }, { target: [\"ts\", \"py\"] }), \"py\"),",
    "  py: read(fromPy({ from: \"py\", source: " + JSON.stringify(pySource) + " }, { target: [\"py\", \"ts\"] }), \"ts\"),",
    "}));",
  ].join("\n"));
  tsc("consumer.mts");
  const consumer = parseJson(node(full, "consumer.mjs")) as Record<string, {
    ok: boolean; source: string; targets: string[]; code: string; opaque: unknown; native: unknown;
    refusal: unknown; span: { start: number; end: number }; links: { at: string; binding?: string }[];
  }>;
  const contract = {
    ts: { source: tsSource, path: "/body/1/body/0/value", line: 2, text: "x % 2",
      native: true, refused: "py" },
    tsOpaque: { language: "ts", source: tsOpaqueSource, path: "/body/1/body/0", line: 2, text: "do {} while (false);", syntax: "DoStatement", refused: "py" },
    py: { source: pySource, path: "/body/1/body/0", line: 5, text: "tag = x.strip()",
      syntax: "AssignStatement", refused: "ts" },
  };
  for (const [key, c] of Object.entries(contract) as [string, { source: string; path: string; line: number; text: string; refused: string; native?: boolean; language?: string; syntax?: string }][]) {
    const language=c.language??key, r = consumer[key];
    // Same-language output is still returned; the other target is refused.
    assert.equal(r.ok, false, language);
    assert.equal(r.source, c.source, language);
    assert.deepEqual(r.targets, [language], language);
    assert.ok(r.code.includes(c.text), language);
    if(c.native){assert.equal(r.opaque,null);assert.deepEqual(r.native,{kind:"ts.binary_operator",operator:"%",left:{kind:"ref",name:"x"},right:{kind:"literal",type:"number",value:2},text:c.text});}
    else{assert.equal(r.native,null);assert.deepEqual(r.opaque, { language, syntax: c.syntax, text: c.text });}
    assert.deepEqual(r.refusal, { code: "unsupported-output", target: c.refused, blocking: true,
      keyword: c.native ? "ts.binary_operator" : `${language}.syntax.${c.syntax}`, path: c.path, start: r.span.start, end: r.span.end, line: c.line });
    // Revision-local UTF-16 range into the original source.
    assert.equal(c.source.slice(r.span.start, r.span.end), c.text, language);
    assert.notEqual(r.span.start, [...c.source.slice(0, r.span.start)].length, language);
    // Conservative: no name link points into opaque text.
    if(c.native)assert.ok(r.links.some(l=>l.at===c.path+"/left"&&l.binding==="/body/1/params/0"),language);
    else assert.ok(!r.links.some(l => l.at.startsWith(c.path)), language);
  }
  // LIRA-117: a strict consumer of the opt-in native import evidence. It
  // only reads results; the virtual map below is compiled, never executed.
  writeFileSync(join(full, "native.mts"), [
    'import { compareNativeImports, resolveProject, type NativeImports, type NativeBinding, type TypeScriptProjectInput, type DeclarationResolution, type ProjectEdge, type ProjectLink, type ProjectAmbientModule, type ProjectAmbientMember } from "@mmilad/lira/typescript";',
    "const files = {",
    '  "app.mts": "import { id } from \\"./dep.js\\"\\nimport { id as other } from \\"./dep\\"\\n",',
    '  "dep.ts": "export function id(x: number): number {\\n  return x\\n}\\n",',
    "};",
    'const r: NativeImports = compareNativeImports({ files, compiler: { module: "NodeNext", moduleResolution: "NodeNext" } });',
    'if (r.status !== "measured") throw Error(JSON.stringify(r.issues));',
    "const row = (b: NativeBinding) => [b.name, b.status, b.reason, b.relation ?? null, b.native.state, b.virtual.state];",
    'const refused = compareNativeImports({ files: { "./x.ts": "" }, compiler: { module: "NodeNext", moduleResolution: "NodeNext", target: "ES2022" } });',
    'const resolution: DeclarationResolution = "NodeNext-declarations";',
    'const declarationInput: TypeScriptProjectInput={files:{"app.cts":' + JSON.stringify('import type {Shape} from "./contract.cjs";') + ',"contract.d.cts":"export interface Shape { size: number; }"}, entry:"app.cts", resolution};',
    'const p=resolveProject(declarationInput), edge:ProjectEdge=p.edges[0], link:ProjectLink=p.links[0]; if (!p.ok || !edge.declarationOnly || edge.resolutionMode!=="cjs" || !link.declarationOnly || p.reachable?.includes("contract.d.cts")) throw Error("Missing declaration-only provenance");',
    'const d:NativeImports=compareNativeImports({...declarationInput, compiler:{module:"NodeNext",moduleResolution:"NodeNext"}}); if (d.status!=="measured" || d.edges[0].status!=="verified" || !d.bindings[0].virtual.declarationOnly) throw Error("Native declaration evidence missing");',
    'const ambient=compareNativeImports({files:{"app.mts":' + JSON.stringify('import {id} from "pkg";') + ',"ambient.d.ts":' + JSON.stringify('declare module "pkg" { export function id(n:number):number; }') + '},entry:"app.mts",resolution,compiler:{module:"NodeNext",moduleResolution:"NodeNext"}}); if(ambient.status!=="measured"||ambient.bindings[0].status!=="verified")throw Error("Missing ambient binding");',
    'const am:ProjectAmbientModule|undefined=ambient.edges[0].virtual.ambientModule, member:ProjectAmbientMember|undefined=ambient.bindings[0].virtual.ambientMember; if(!am?.opaque||am.path!=="/body/0"||member?.start!==23||member.end!==59||ambient.bindings[0].virtual.declaration!==undefined)throw Error("Ambient compiler provenance missing");',
    'const supplied=resolveProject({files:{"app.mts":' + JSON.stringify('import {id} from "pkg/sub";') + ',"node_modules/pkg/package.json":' + JSON.stringify('{"exports":{"./sub":"./sub.d.mts"}}') + ',"node_modules/pkg/sub.d.mts":"export function id(n:number):number;"},entry:"app.mts",resolution}); if(supplied.edges[0].packageRoot!=="node_modules/pkg"||!supplied.links[0].declarationOnly||supplied.reachable?.length!==1)throw Error("Package declaration provenance missing");',
    "console.log(JSON.stringify({ edges: r.edges.map(e => [e.specifier, e.status, e.native.status, e.native.diagnostics]),",
    "  bindings: r.bindings.map(row), counts: r.counts.edges, virtual: r.virtual.links.length, refused: refused.status }));",
  ].join("\n"));
  tsc("native.mts");
  assert.deepEqual(parseJson(node(full, "native.mjs")), {
    edges: [["./dep.js", "verified", "resolved", []], ["./dep", "mismatch", "missing", [2835]]],
    bindings: [["id", "verified", null, "exact", "resolved", "linked"], ["other", "mismatch", "native-module-missing", null, "module-missing", "linked"]],
    counts: { verified: 1, mismatch: 1, missing: 0, unverified: 0 }, virtual: 2, refused: "refused",
  });
  // LIRA-118/119: a strict consumer of the TypeScript-only expression kinds.
  // It walks the published types with exhaustive switches and only reads
  // results; the converted source is never executed.
  const nativeSource = "export function f(o: { a: number[] } | null, v: unknown): boolean {\n" +
    "  return o?.a[0] === 1 && typeof v === \"string\" && !(v instanceof Map)\n}\n";
  writeFileSync(join(full, "expressions.mts"), [
    'import { convert, type Expression, type NativeChain, type ChainSegment, type NativeTypeOf, type NativeInstanceOf, type NativeAssertion, type NativeNonNull, type NativeNew, type NativeIn, type NativeNullish, type NativeObject, type NativeObjectProperty, type NativeSpread, type NativeOperator, type NativeArrayHole, type Argument, type ArrayElement, type TypeRef, type NativeTupleElement, type NativeTypeAlias, type NativeFunctionType, type NativeTypeParameter, type NativeFunctionParameter, type NativeInterface, type NativeInterfaceHeritage, type NativeTypeLiteral, type NativeTypeMember, type NativeVariableGroup, type NativeNestedFunction, type NativeLexicalBlock, type NativeComputedMember, type NativeCallable, type NativeIife, type NativeIifeChain, type NativeAwait, type NativeExpressionStatement, type NativeGeneratorExpression, type NativeYield, type NativeNamespace, type NativeSourceTrivia } from "@mmilad/lira/typescript";',
    "const segment = (s: ChainSegment): string => {",
    "  switch (s.segment) {",
    '    case "property": return (s.optional ? "?." : ".") + s.name;',
    '    case "element": return (s.optional ? "?." : "") + "[" + s.index.kind + "]";',
    '    case "call": return (s.optional ? "?." : "") + "(" + s.args.length + ")";',
    '    case "non-null": return "!";',
    "    default: { const never: never = s; return never; }",
    "  }",
    "};",
    'const chain = (c: NativeChain): string => (c.base.kind === "ref" ? c.base.name : c.base.kind === "ts.chain" ? "(" + chain(c.base) + ")" : c.base.kind) + c.segments.map(segment).join("");',
    "const found: string[] = [];",
    "function walk(e: Expression): void {",
    "  switch (e.kind) {",
    '    case "ts.chain": found.push(chain(e)); e.segments.forEach(s => s.segment === "element" ? walk(s.index) : s.segment === "call" ? s.args.forEach(a => walk(a.kind === "ts.spread" ? a.expr : a)) : undefined); break;',
    '    case "ts.typeof": { const t: NativeTypeOf = e; found.push("typeof " + t.expr.kind); walk(t.expr); break; }',
    '    case "ts.instanceof": { const i: NativeInstanceOf = e; found.push(i.left.kind + " instanceof " + i.right.kind); break; }',
    '    case "binary": walk(e.left); walk(e.right); break;',
    '    case "unary": walk(e.expr); break;',
    "    default: break;",
    "  }",
    "}",
    "const r = convert({ from: \"ts\", source: " + JSON.stringify(nativeSource) + " }, { target: [\"json\", \"py\"] });",
    'const fn = r.ir?.body[0];',
    'if (!fn || !("body" in fn) || !fn.body) throw Error("Expected a function");',
    'const ret = fn.body[0];',
    'if (!ret || ret.op !== "return" || !ret.value) throw Error("Expected a return");',
    "walk(ret.value);",
    'const unit = convert({ from: "ts", source: "function run(xs: any) { for (let [a] of xs) { Object.entries(a).forEach(([k]) => run(k)); } }" }, { target: "ts" });',
    'const root = unit.ir?.body[0];',
    'const loop = root && "body" in root && root.body?.[0];',
    'if (!loop || loop.op !== "ts.for_of") throw Error("Missing pattern loop");',
    'const item = loop.pattern.elements[0], stmt = loop.body[0];',
    'if (item?.kind !== "ts.binding_element" || item.target.kind !== "ts.binding_name" || item.target.name !== "a") throw Error("Missing leaf");',
    'if (stmt?.op !== "ts.expression" || stmt.value.kind !== "invoke") throw Error("Missing receiver");',
    'const cb = stmt.value.args[0];',
    'if (cb?.kind !== "lambda" || cb.params[0]?.kind !== "ts.binding_parameter") throw Error("Missing callback pattern");',
    "console.log(JSON.stringify({ found, version: JSON.parse(r.files[0]?.code ?? \"{}\").version, targets: r.files.map(f => f.target),",
    "  refused: r.issues.filter(i => i.target === \"py\" && i.blocking).map(i => i.keyword).filter(k => k?.startsWith(\"ts.chain\") || k === \"ts.typeof\" || k === \"ts.instanceof\") }));",
    'const native = convert({ from: "ts", source: "const a = 1 as const; const b = a!; const c = new Set<number>(); const d = c.has<number>(1);" }, { target: "json" });',
    'const first = native.ir?.body[0], second = native.ir?.body[1], third = native.ir?.body[2];',
    'if (!first || !("init" in first) || first.init?.kind !== "ts.as") throw Error("Missing assertion");',
    'const assertion: NativeAssertion = first.init; if (assertion.annotation.type !== "const") throw Error("Expected const assertion");',
    'if (!second || !("init" in second) || second.init?.kind !== "ts.non_null") throw Error("Missing non-null");',
    'const nn: NativeNonNull = second.init; if (nn.expr.kind !== "ref") throw Error("Expected operand");',
    'if (!third || !("init" in third) || third.init?.kind !== "ts.new") throw Error("Missing native new");',
    'const construct: NativeNew = third.init; if (construct.typeArgs?.[0]?.type !== "number") throw Error("Expected generic construct");',
    'const values = convert({from:"ts",source:"const a = k in o; const b = x ?? y; const c = {...o,[k]:v}"},{target:"json"});',
    'const a=values.ir?.body[0], b=values.ir?.body[1], c=values.ir?.body[2];',
    'if (!a || !("init" in a) || a.init?.kind !== "ts.in" || !b || !("init" in b) || b.init?.kind !== "ts.nullish" || !c || !("init" in c) || c.init?.kind !== "ts.object") throw Error("Native object expressions missing");',
    'const tin:NativeIn=a.init, tn:NativeNullish=b.init, obj:NativeObject=c.init;',
    'const prop:NativeObjectProperty=obj.properties[1]; if (tin.left.kind!=="ref" || tn.right.kind!=="ref" || prop.property!=="computed" || prop.key.kind!=="ref") throw Error("Native expression shape");',
    'const spreadUnit=convert({from:"ts",source:"const xs=[1]; const ys=[...xs,,];"},{target:"json"});',
    'const spreadDecl=spreadUnit.ir?.body[1]; if (!spreadDecl || !("init" in spreadDecl) || spreadDecl.init?.kind!=="list") throw Error("Missing spread array");',
    'const slot:ArrayElement=spreadDecl.init.elements[0], hole:NativeArrayHole|undefined=spreadDecl.init.elements[1]?.kind==="ts.array_hole" ? spreadDecl.init.elements[1] : undefined; if (slot.kind!=="ts.spread" || !hole) throw Error("Missing native spread/hole");',
    'const argument:Argument=slot, spread:NativeSpread=argument; if (spread.expr.kind!=="ref") throw Error("Missing structured spread operand");',
    'const namedExport=convert({from:"ts",source:"export type {T} from \'./dep\';"},{target:"json"}).ir?.body[0]; if(!namedExport||namedExport.op!=="export"||namedExport.style!==undefined||namedExport.sourceSpelling?.kind!=="ts.module_spelling") throw Error("Named native re-export spelling missing"); const spelled:string=namedExport.sourceSpelling.text; if(!spelled)throw Error("Empty spelling");',
    'const nativeOp:NativeOperator={kind:"ts.binary_operator",operator:"==",left:{kind:"literal",type:"number",value:1},right:{kind:"literal",type:"string",value:"1"},text:"1==\'1\'"}; if(nativeOp.operator!=="==") throw Error("Native operator type missing");',
    'const projected=convert({from:"ts",source:"export function f(){let a=1,b=a+1;function h(){return b}return h();}"},{target:"ts",sourceMap:true});',
    'const parent=projected.ir?.body[0]; if(!parent||!("body" in parent)||!parent.body) throw Error("Missing projected body"); const g=parent.body[0],h=parent.body[1]; if(g.op!=="ts.variable_group"||h.op!=="ts.nested_function")throw Error("Missing new native projections");',
    'const group:NativeVariableGroup=g, helper:NativeNestedFunction=h; if(group.declarations[1].name!=="b"||helper.name!=="h"||!projected.ok) throw Error("Native projection mismatch"); const map=projected.files[0].map?.find(m=>m.path==="/body/0/body/0/declarations/1"); if(!map||projected.files[0].code.slice(map.start,map.end)!=="b=a+1")throw Error("Missing native child map");',
    'const computed=convert({from:"ts",source:"const key=123; class C{[key](){return this;}}"},{target:"ts",sourceMap:true});',
    'const cls=computed.ir?.body[1]; if(!cls||cls.op!=="define"||cls.kind!=="class"||!cls.nativeComputedText)throw Error("Missing projected class"); const member=cls.members[0]; if(member.op!=="ts.computed_member")throw Error("Missing computed member"); const nativeMember:NativeComputedMember=member; if(nativeMember.memberKind!=="method"||nativeMember.key.kind!=="ref"||"name" in nativeMember)throw Error("Invented computed name"); const cm=computed.files[0].map?.find(m=>m.path==="/body/1/members/0/key"); if(!cm||computed.files[0].code.slice(cm.start,cm.end)!=="key")throw Error("Missing computed key map");',
    'const nativeAsync=convert({from:"ts",source:"const f=async (n:number)=>await n; function g(){(async()=>await 1)().then(f);}"},{target:"ts",sourceMap:true});',
    'const asyncFn=nativeAsync.ir?.body[0],gfn=nativeAsync.ir?.body[1];if(!asyncFn||asyncFn.op!=="define"||asyncFn.kind!=="constant"||asyncFn.init?.kind!=="ts.native_callable"||!gfn||gfn.op!=="define"||gfn.kind!=="function"||!gfn.body)throw Error("Missing native async structures");const nc:NativeCallable=asyncFn.init,st=gfn.body[0];if(nc.form!=="arrow"||nc.expression?.kind!=="ts.await"||st.op!=="ts.native_expression_statement"||st.value.kind!=="ts.iife_chain")throw Error("Native async mismatch");const aws:NativeAwait=nc.expression,ns:NativeExpressionStatement=st,chain2:NativeIifeChain=st.value,iife:NativeIife=chain2.base;if(aws.expr.kind!=="ref"||!iife.callee.async||ns.text.length===0)throw Error("Native async children missing");const am=nativeAsync.files[0].map?.find(m=>m.path==="/body/0/init/expression/expr");if(!am||nativeAsync.files[0].code.slice(am.start,am.end)!=="n")throw Error("Missing await child map");',
    'const gen=convert({from:"ts",source:"export function* f(n:number){yield n;}const h=function*(){yield* [1];};"},{target:"ts",sourceMap:true});',
    'const gn=gen.ir?.body[0],ge=gen.ir?.body[1];if(!gn||gn.op!=="define"||gn.kind!=="function"||!gn.nativeGeneratorText||!gn.body||!ge||ge.op!=="define"||ge.kind!=="constant"||ge.init?.kind!=="ts.generator_expression")throw Error("Missing native generator structures");const gx:NativeGeneratorExpression=ge.init,gs=gn.body[0];if(gs.op!=="ts.native_expression_statement"||gs.value.kind!=="ts.yield")throw Error("Missing yield");const gy:NativeYield=gs.value;if(gy.delegate||gy.expr?.kind!=="ref"||gx.receiver!=="dynamic")throw Error("Generator IR mismatch");const gm=gen.files[0].map?.find(m=>m.path==="/body/0/body/0/value/expr");if(!gm||gen.files[0].code.slice(gm.start,gm.end)!=="n")throw Error("Missing yield map");',
    'const nm=convert({from:"ts",source:"export namespace N{export const x=1;export function f(){return x;}}"},{target:"ts",sourceMap:true});',
    'const nd=nm.ir?.body[0];if(!nd||nd.op!=="ts.namespace")throw Error("Missing namespace projection");const nativeNs:NativeNamespace=nd,nb=nativeNs.body[0];if(!nativeNs.modifiers.export||nb.op!=="define"||nb.kind!=="constant"||nb.name!=="x")throw Error("Missing namespace child");const nsm=nm.files[0].map?.find(m=>m.path==="/body/0/body/1/body/0/value");if(!nsm||nm.files[0].code.slice(nsm.start,nsm.end)!=="x")throw Error("Missing namespace child map");',
    'const strictSource="// head\\nexport const x=1; // tail";',
    'const strictTrivia=convert({from:"ts",source:strictSource,sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const trivia:NativeSourceTrivia|undefined=strictTrivia.ir?.module.tsTrivia;if(!trivia||trivia.kind!=="ts.trivia"||trivia.gaps.length!==2)throw Error("Missing strict source trivia");const tf=strictTrivia.files.find(f=>f.target==="ts"),tj=strictTrivia.files.find(f=>f.target==="json"),tm=tf?.map?.find(m=>m.path==="/module/tsTrivia/gaps/0/parts/0");if(!tf||!tj||JSON.parse(tj.code).version!==3||!tm||tf.code.slice(tm.start,tm.end)!=="// head"||!tm.source||strictSource.slice(tm.source.start,tm.source.end)!=="// head")throw Error("Strict trivia exchange/map mismatch");',
    'const strictDoc=convert({from:"ts",source:"/** @deprecated old */\\nexport const x=1;",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const docTrivia:NativeSourceTrivia|undefined=strictDoc.ir?.module.tsTrivia;const docPart=docTrivia?.gaps[0].parts[0];if(!strictDoc.ok||docPart?.kind!=="ts.comment"||docPart.form!=="doc"||docPart.owner!=="/body/0"||docPart.ordinal!==0)throw Error("Missing typed strict doc ownership");',
    'const bareArrow=convert({from:"ts",source:"export function maker(x:number){return (y:number)=>{ return x; };}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const bareTrivia:NativeSourceTrivia|undefined=bareArrow.ir?.module.tsTrivia;const bareFn=bareArrow.ir?.body[0];if(!bareArrow.ok||bareTrivia?.returnArrowSyntax!=="bare-returned-block-arrow-v1"||!bareFn||!("body" in bareFn)||!Array.isArray(bareFn.body))throw Error("Missing typed strict returned arrow profile");const bareReturn=bareFn.body[0];if(bareReturn?.op!=="return"||bareReturn.bareReturnedArrow!==true||bareReturn.value?.kind!=="lambda")throw Error("Missing typed return arrow marker");',
    'const returnedConditional=convert({from:"ts",source:"export function maker(x:number){return (b:boolean)=>{const a=b?x:0; return a===0?0:a;};}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const rcTrivia:NativeSourceTrivia|undefined=returnedConditional.ir?.module.tsTrivia;if(!returnedConditional.ok||rcTrivia?.returnedArrowConditionalSyntax!=="direct-conditional-sites-v1"||rcTrivia.exprSyntax!==undefined||rcTrivia.returnArrowSyntax!=="bare-returned-block-arrow-v1")throw Error("Missing independent typed returned-arrow conditional profile");',
    'const chainRhs=convert({from:"ts",source:"function token(){return 1;}export function use(x:any):any;export function use(x:any){if(x.a===0){x.a=x.b=token as any;}return x;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const chainTrivia:NativeSourceTrivia|undefined=chainRhs.ir?.module.tsTrivia;if(!chainRhs.ok||chainTrivia?.overloadAssignmentSyntax!=="direct-overload-member-chain-v1"||chainTrivia.overloadConditionSyntax!=="direct-overload-if-conditions-v1")throw Error("Missing independent typed bare assignment RHS profile");',
    'const predInstance=convert({from:"ts",source:"type A=Map<unknown,unknown>;function test(x:any):x is A{return x instanceof Map;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const piTrivia:NativeSourceTrivia|undefined=predInstance.ir?.module.tsTrivia;const piFn=predInstance.ir?.body[1];if(!predInstance.ok||piTrivia?.predicateInstanceofSyntax!=="direct-predicate-instanceof-v1"||!piFn||piFn.op!=="define"||piFn.kind!=="function"||!piFn.body)throw Error("Missing typed predicate instanceof profile");const piRet=piFn.body[0];if(piRet.op!=="return"||piRet.value?.kind!=="ts.instanceof"||piRet.value.barePredicateInstanceof!==true||piRet.value.operator!=="instanceof"||piRet.value.text!=="x instanceof Map")throw Error("Missing typed predicate instanceof marker");',
    'const og=convert({from:"ts",source:"import {fail} from \\"./absent\\";function check(value:any):boolean{return value.ok;}export function original<T>(value:T):T|undefined;export function original(value:any){if(!check(value))fail(15,value);return value;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const ogTrivia:NativeSourceTrivia|undefined=og.ir?.module.tsTrivia;const ogFn=og.ir?.body[3];if(!og.ok||ogTrivia?.overloadGuardSyntax!=="direct-overload-guard-v1"||!ogFn||ogFn.op!=="define"||ogFn.kind!=="function"||!ogFn.body)throw Error("Missing typed overload guard profile");const ogIf=ogFn.body[0];if(ogIf.op!=="if"||ogIf.bareOverloadGuardThen!==true||ogIf.condition.kind!=="unary"||ogIf.condition.bareOverloadGuardCondition!==true||ogIf.condition.operator!=="!"||ogIf.condition.text!=="!check(value)")throw Error("Missing typed overload guard facets");',
    'const ea=convert({from:"ts",source:"import {ArchType} from \\"./absent\\";export function each<T>(obj:T,iter:(key:string|number,value:any,source:T)=>void):void;export function each(obj:any,iter:any){if(getArchtype(obj)===ArchType.Object){Reflect.ownKeys(obj).forEach(key=>{iter(key,obj[key],obj);});}else{obj.forEach((entry:any,index:any)=>iter(index,entry,obj));}}function getArchtype(thing:any):ArchType{return thing.kind;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const eaTrivia:NativeSourceTrivia|undefined=ea.ir?.module.tsTrivia;const eaFn=ea.ir?.body[2];if(!ea.ok||eaTrivia?.eachArrowSyntax!=="direct-each-arrow-v1"||!eaFn||eaFn.op!=="define"||eaFn.kind!=="function"||!eaFn.body)throw Error("Missing typed each arrow profile");const eaIf=eaFn.body[0];if(eaIf.op!=="if"||eaIf.then[0].op!=="ts.expression"||eaIf.then[0].value.kind!=="invoke"||eaIf.else?.[0].op!=="call")throw Error("Missing typed each callback owner");const eaA=eaIf.then[0].value.args[0],eaB=eaIf.else[0].args[0];if(eaA.kind!=="lambda"||eaA.bareEachArrowArgument!==true||eaA.bareEachArrowParameter!==true||eaA.arrowToken!=="=>"||eaB.kind!=="lambda"||eaB.bareEachArrowArgument!==true||eaB.arrowToken!=="=>")throw Error("Missing typed each callback facets");',
    'const bg=convert({from:"ts",source:"function f(x:any):boolean{if(!x||typeof x!==\\"object\\")return false\\nconst v=x;return true;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const bgTrivia:NativeSourceTrivia|undefined=bg.ir?.module.tsTrivia;const bgFn=bg.ir?.body[0];if(!bg.ok||bgTrivia?.booleanGuardSyntax!=="direct-boolean-guard-v1"||!bgFn||bgFn.op!=="define"||bgFn.kind!=="function"||!bgFn.body)throw Error("Missing typed boolean guard profile");const bgIf=bgFn.body[0];if(bgIf.op!=="if"||bgIf.bareBooleanGuardThen!==true||bgIf.condition.kind!=="binary"||bgIf.condition.bareBooleanGuardCondition!==true||bgIf.condition.operator!=="||"||bgIf.condition.left.kind!=="unary"||bgIf.condition.left.operator!=="!"||bgIf.condition.right.kind!=="binary"||bgIf.condition.right.operator!=="!=="||bgIf.condition.right.left.kind!=="ts.typeof"||bgIf.condition.right.left.operator!=="typeof")throw Error("Missing typed boolean guard facets");',
    "const ca=convert({from:\"ts\",source:\"type Comparator<T>=(a:T,b:T)=>number;function use<T>(xs:readonly T[],cmp:Comparator<T>):T|undefined{return xs[0];}function flip<T>(xs:readonly T[],cmp:Comparator<T>):T|undefined{return use(xs,(a,b)=>-cmp(a,b));}\",sourceTrivia:\"preserve\"},{target:[\"ts\",\"json\"],sourceMap:true});const caTrivia:NativeSourceTrivia|undefined=ca.ir?.module.tsTrivia;const caFn=ca.ir?.body[2];if(!ca.ok||caTrivia?.comparatorArrowSyntax!==\"direct-comparator-arrow-v1\"||!caFn||caFn.op!==\"define\"||caFn.kind!==\"function\"||!caFn.body)throw Error(\"Missing typed comparator callback profile\");const caRet=caFn.body[0];if(caRet.op!==\"return\"||caRet.value?.kind!==\"call\")throw Error(\"Missing typed comparator call\");const caArg=caRet.value.args[1];if(caArg.kind!==\"lambda\"||caArg.expression===undefined||caArg.bareComparatorArrowArgument!==true||caArg.bareComparatorUnaryOperand!==true||caArg.arrowToken!==\"=>\"||caArg.expression.kind!==\"unary\"||caArg.expression.operator!==\"-\")throw Error(\"Missing typed comparator callback facets\");",
    'const typedDefaultBlockResult=convert({from:"ts",source:"import type {H} from \\"./absent\\";export const combine=(first:H={},second:H={})=>{const out=new globalThis.Headers(first as RequestInit[\\"headers\\"]);const instance=second instanceof globalThis.Headers;const next=new globalThis.Headers(second as RequestInit[\\"headers\\"]);for(const [k,v] of next.entries()){if((instance&&v===\\"undefined\\")||v===undefined){out.delete(k);}else{out.set(k,v);}}return out;};",sourceTrivia:"preserve"},{target:"json",sourceMap:true});const typedDefaultBlockTrivia:NativeSourceTrivia|undefined=typedDefaultBlockResult.ir?.module.tsTrivia;const typedDefaultBlockConst=typedDefaultBlockResult.ir?.body[1];if(!typedDefaultBlockResult.ok||typedDefaultBlockTrivia?.typedDefaultBlockArrowSyntax!=="direct-typed-default-block-arrow-v1"||!typedDefaultBlockConst||typedDefaultBlockConst.op!=="define"||typedDefaultBlockConst.kind!=="constant"||typedDefaultBlockConst.init?.kind!=="lambda"||typedDefaultBlockConst.init.bareTypedDefaultBlockArrowInitializer!==true)throw Error("Missing typed default block arrow profile");if(typedDefaultBlockTrivia.constructorAssertionArgumentSyntax!=="direct-constructor-assertion-argument-v1"||!typedDefaultBlockConst.init.body||typedDefaultBlockConst.init.body[0].op!=="define"||typedDefaultBlockConst.init.body[0].init?.kind!=="ts.new"||typedDefaultBlockConst.init.body[0].init.args[0].kind!=="ts.as"||typedDefaultBlockConst.init.body[0].init.args[0].bareConstructorAssertionArgument!==true)throw Error("Missing direct constructor assertion argument profile");if(typedDefaultBlockTrivia.blockInstanceofInitializerSyntax!=="direct-block-instanceof-initializer-v1"||typedDefaultBlockConst.init.body[1].op!=="define"||typedDefaultBlockConst.init.body[1].init?.kind!=="ts.instanceof"||typedDefaultBlockConst.init.body[1].init.bareTypedDefaultBlockInstanceofInitializer!==true)throw Error("Missing direct block instanceof initializer profile");const blockCompoundLoop=typedDefaultBlockConst.init.body[3];if(typedDefaultBlockTrivia.blockCompoundConditionSyntax!=="direct-block-compound-condition-v1"||blockCompoundLoop.op!=="ts.for_of"||blockCompoundLoop.body[0].op!=="if"||blockCompoundLoop.body[0].condition.kind!=="binary"||blockCompoundLoop.body[0].condition.bareTypedDefaultBlockConditionGroup!==true)throw Error("Missing direct block compound condition profile");',
    'const genericRestTriviaProfile:NativeSourceTrivia["genericRestBlockArrowSyntax"]="direct-generic-rest-block-arrow-v1";if(genericRestTriviaProfile!=="direct-generic-rest-block-arrow-v1")throw Error("Missing generic rest block arrow profile type");const genericRestMarked=typedDefaultBlockConst.init.bareGenericRestBlockArrowInitializer;if(genericRestMarked!==undefined&&genericRestMarked!==true)throw Error("Invalid generic rest block arrow marker type");',
    "const resetUnaryResult=convert({from:\"ts\",source:\"export function isRecord(x:unknown):x is Record<string,any>{return typeof x===\\\"object\\\"&&x!==null;} export function joinHooks(a:any,b:any):any{return {...a,...b};} export function joinHeaders(a:any,b:any):any{return {...a,...b};} export const combine = <Q>(...items: Array<Partial<Q> | undefined>): Q => {  let acc:any={};  let heads={};  let events={};  for(const item of items){   if(Array.isArray(item)){    if(!Array.isArray(acc)){acc=[];}    acc=[...acc,...item];   } else if(isRecord(item)){    for(let [name,entry] of Object.entries(item)){     if(isRecord(entry)&&name in acc){entry=combine(acc[name],entry);}     acc={...acc,[name]:entry};    }    if(isRecord((item as any).hooks)){events=joinHooks(events,(item as any).hooks);acc.hooks=events;}    if(isRecord((item as any).headers)){heads=joinHeaders(heads,(item as any).headers);acc.headers=heads;}   }  }  return acc; };\",sourceTrivia:\"preserve\"},{target:\"json\",sourceMap:true});const resetUnaryTrivia:NativeSourceTrivia|undefined=resetUnaryResult.ir?.module.tsTrivia;const resetUnaryRoot=resetUnaryResult.ir?.body[3];if(!resetUnaryResult.ok||resetUnaryTrivia?.genericRestBlockUnaryOperandSyntax!==\"direct-generic-rest-block-unary-operand-v1\"||resetUnaryRoot?.op!==\"define\"||resetUnaryRoot.kind!==\"constant\"||resetUnaryRoot.init?.kind!==\"lambda\"||!resetUnaryRoot.init.body||resetUnaryRoot.init.bareGenericRestBlockArrowInitializer!==true)throw Error(\"Missing typed generic rest unary owner\");const resetUnaryLoop=resetUnaryRoot.init.body[3];if(resetUnaryLoop.op!==\"for\"||resetUnaryLoop.body[0].op!==\"if\"||resetUnaryLoop.body[0].then[0].op!==\"if\"||resetUnaryLoop.body[0].then[0].condition.kind!==\"unary\"||resetUnaryLoop.body[0].then[0].condition.bareGenericRestBlockUnaryOperand!==true)throw Error(\"Missing typed generic rest unary operand\");",
    "const restCompoundTrivia:NativeSourceTrivia|undefined=resetUnaryResult.ir?.module.tsTrivia;const restCompoundOuter=resetUnaryLoop.body[0];if(restCompoundTrivia?.genericRestBlockCompoundConditionSyntax!==\"direct-generic-rest-block-compound-condition-v1\"||restCompoundOuter.op!==\"if\"||!restCompoundOuter.else||restCompoundOuter.else[0].op!==\"if\"||restCompoundOuter.else[0].then[0].op!==\"ts.for_of\"||restCompoundOuter.else[0].then[0].body[0].op!==\"if\")throw Error(\"Missing typed generic rest compound owner\");if(restCompoundTrivia.elseChildSyntax!==\"direct-else-child-v1\"||restCompoundOuter.directElseChild!==true)throw Error(\"Missing typed direct else child owner\");const restCompound=restCompoundOuter.else[0].then[0].body[0].condition;if(restCompound.kind!==\"binary\"||restCompound.bareGenericRestBlockAndCondition!==true||restCompound.right.kind!==\"ts.in\"||restCompound.right.bareGenericRestBlockInOperand!==true)throw Error(\"Missing typed generic rest compound AND / IN markers\");",
    "const chainResult=convert({from:\"ts\",source:\"export function choose(a:boolean,b:boolean,c:boolean){if(a){return 1;}else if(b){return 2;}else if(c){return 3;}}\",sourceTrivia:\"preserve\"},{target:\"json\"});const directElseChainTrivia:NativeSourceTrivia|undefined=chainResult.ir?.module.tsTrivia;const chainOwner=chainResult.ir?.body[0];if(directElseChainTrivia?.elseChainSyntax!==\"direct-else-chain-v1\"||directElseChainTrivia.elseChildSyntax!==\"direct-else-child-v1\"||chainOwner?.op!==\"define\"||chainOwner.kind!==\"function\"||!chainOwner.body||chainOwner.body[0].op!==\"if\"||chainOwner.body[0].directElseChild!==true||chainOwner.body[0].else?.[0].op!==\"if\"||chainOwner.body[0].else[0].directElseChild!==true)throw Error(\"Missing typed consecutive direct else children\");",
    "const ordinaryBinaryArrowResult=convert({from:\"ts\",source:\"export const f=(x:number)=>x+1;\",sourceTrivia:\"preserve\"},{target:\"json\"});const ordinaryBinaryArrowTrivia:NativeSourceTrivia|undefined=ordinaryBinaryArrowResult.ir?.module.tsTrivia;const ordinaryBinaryArrowOwner=ordinaryBinaryArrowResult.ir?.body[0];if(ordinaryBinaryArrowTrivia?.ordinaryExpressionArrowBodySyntax!==\"ordinary-expression-arrow-binary-body-v1\"||ordinaryBinaryArrowOwner?.op!==\"define\"||ordinaryBinaryArrowOwner.kind!==\"constant\"||ordinaryBinaryArrowOwner.init?.kind!==\"lambda\"||ordinaryBinaryArrowOwner.init.bareOrdinaryExpressionArrowInitializer!==true||ordinaryBinaryArrowOwner.init.expression?.kind!==\"ts.grouped_binary\")throw Error(\"Missing typed ordinary expression arrow binary body\");",
    "const ordinaryExpressionInitializerResult=convert({from:\"ts\",source:\"export const id=(x:number)=>x;\",sourceTrivia:\"preserve\"},{target:\"json\"});const ordinaryExpressionInitializerTrivia:NativeSourceTrivia|undefined=ordinaryExpressionInitializerResult.ir?.module.tsTrivia;const ordinaryExpressionInitializerOwner=ordinaryExpressionInitializerResult.ir?.body[0];if(ordinaryExpressionInitializerTrivia?.ordinaryExpressionArrowSyntax!==\"direct-ordinary-expression-arrow-v1\"||ordinaryExpressionInitializerOwner?.op!==\"define\"||ordinaryExpressionInitializerOwner.kind!==\"constant\"||ordinaryExpressionInitializerOwner.init?.kind!==\"lambda\"||ordinaryExpressionInitializerOwner.init.bareOrdinaryExpressionArrowInitializer!==true||ordinaryExpressionInitializerOwner.init.expression?.kind!==\"ref\")throw Error(\"Missing typed ordinary expression initializer metadata\");",
    "const topLevelConditionalResult=convert({from:\"ts\",source:\"export const x=true?1:2;\",sourceTrivia:\"preserve\"},{target:\"json\"});const topLevelConditionalTrivia:NativeSourceTrivia|undefined=topLevelConditionalResult.ir?.module.tsTrivia;const topLevelConditionalOwner=topLevelConditionalResult.ir?.body[0];if(topLevelConditionalTrivia?.topLevelConditionalInitializerSyntax!==\"direct-top-level-conditional-initializer-v1\"||topLevelConditionalOwner?.op!==\"define\"||topLevelConditionalOwner.kind!==\"constant\"||topLevelConditionalOwner.init?.kind!==\"ts.grouped_conditional\"||topLevelConditionalOwner.init.question!==\"?\"||topLevelConditionalOwner.init.colon!==\":\")throw Error(\"Missing typed top-level conditional initializer profile\");",
    "const topLevelUnaryResult=convert({from:\"ts\",source:\"export const x=!true;\",sourceTrivia:\"preserve\"},{target:\"json\"});const topLevelUnaryTrivia:NativeSourceTrivia|undefined=topLevelUnaryResult.ir?.module.tsTrivia;const topLevelUnaryOwner=topLevelUnaryResult.ir?.body[0];if(topLevelUnaryTrivia?.topLevelUnaryInitializerSyntax!==\"direct-top-level-unary-initializer-v1\"||topLevelUnaryOwner?.op!==\"define\"||topLevelUnaryOwner.kind!==\"constant\"||topLevelUnaryOwner.init?.kind!==\"ts.grouped_unary\"||topLevelUnaryOwner.init.operator!==\"!\")throw Error(\"Missing typed top-level unary initializer profile\");",
    'const nativeBlockResult=convert({from:"ts",source:"export function f(){let x=1;{x=2;}return x;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const blockTrivia:NativeSourceTrivia|undefined=nativeBlockResult.ir?.module.tsTrivia;const blockOwner=nativeBlockResult.ir?.body[0];if(!nativeBlockResult.ok||blockTrivia?.lexicalBlockSyntax!=="ordinary-standalone-lexical-block-v1"||blockOwner?.op!=="define"||blockOwner.kind!=="function"||!blockOwner.body||blockOwner.body[1]?.op!=="ts.lexical_block")throw Error("Missing typed lexical block");const nativeBlock:NativeLexicalBlock=blockOwner.body[1];if(nativeBlock.text!=="{x=2;}"||nativeBlock.body[0]?.op!=="assign"||nativeBlock.body[0].name!=="x"||nativeBlockResult.links.find(l=>l.at==="/body/0/body/1/body/0")?.binding!=="/body/0/body/0")throw Error("Missing typed native block write");',
    "const ordinaryBlockArrowResult=convert({from:\"ts\",source:\"export const f=(x:number)=>{return x;};\",sourceTrivia:\"preserve\"},{target:\"json\"});const ordinaryBlockArrowTrivia:NativeSourceTrivia|undefined=ordinaryBlockArrowResult.ir?.module.tsTrivia;const ordinaryBlockArrowOwner=ordinaryBlockArrowResult.ir?.body[0];if(ordinaryBlockArrowTrivia?.ordinaryBlockArrowSyntax!==\"direct-ordinary-block-arrow-v1\"||ordinaryBlockArrowOwner?.op!==\"define\"||ordinaryBlockArrowOwner.kind!==\"constant\"||ordinaryBlockArrowOwner.init?.kind!==\"lambda\"||ordinaryBlockArrowOwner.init.bareOrdinaryBlockArrowInitializer!==true||ordinaryBlockArrowOwner.init.receiver!==\"lexical\"||!ordinaryBlockArrowOwner.init.body)throw Error(\"Missing typed ordinary block arrow profile\");",
    "const rawTemplateResult=convert({from:\"ts\",source:\"export const t=`x\\\\ny`;\",sourceTrivia:\"preserve\"},{target:\"json\"});const rawTemplateTrivia:NativeSourceTrivia|undefined=rawTemplateResult.ir?.module.tsTrivia;const rawTemplateOwner=rawTemplateResult.ir?.body[0];if(rawTemplateTrivia?.rawTemplateSyntax!==\"direct-top-level-raw-template-v1\"||rawTemplateOwner?.op!==\"define\"||rawTemplateOwner.kind!==\"constant\"||rawTemplateOwner.init?.kind!==\"ts.template\"||rawTemplateOwner.init.rawTokens?.length!==1||rawTemplateOwner.init.chunks[0]!==\"x\\ny\")throw Error(\"Missing typed raw template profile\");",
    "const topLevelBinaryResult=convert({from:\"ts\",source:\"export const x=(1+2)*3;\",sourceTrivia:\"preserve\"},{target:\"json\"});const topLevelBinaryTrivia:NativeSourceTrivia|undefined=topLevelBinaryResult.ir?.module.tsTrivia;const topLevelBinaryOwner=topLevelBinaryResult.ir?.body[0];if(topLevelBinaryTrivia?.topLevelBinaryInitializerSyntax!==\"direct-top-level-binary-initializer-v1\"||topLevelBinaryOwner?.op!==\"define\"||topLevelBinaryOwner.kind!==\"constant\"||topLevelBinaryOwner.init?.kind!==\"ts.grouped_binary\"||topLevelBinaryOwner.init.left.kind!==\"ts.expression_group\")throw Error(\"Missing typed top-level binary initializer profile\");",
    "const nestedCallbackBinderResult=convert({from:\"ts\",source:\"export function f(save:(f:(n:number)=>number)=>void):void{}\",sourceTrivia:\"preserve\"},{target:\"json\"});const nestedCallbackBinderTrivia:NativeSourceTrivia|undefined=nestedCallbackBinderResult.ir?.module.tsTrivia;const nestedCallbackBinderOwner=nestedCallbackBinderResult.ir?.body[0];if(nestedCallbackBinderTrivia?.nestedCallbackBinderSyntax!==\"nested-ordinary-callback-binders-v1\"||nestedCallbackBinderOwner?.op!==\"define\"||nestedCallbackBinderOwner.kind!==\"function\")throw Error(\"Missing typed nested callback profile\");const nestedCallbackBinderFormal=nestedCallbackBinderOwner.params[0];if(!(\"type\" in nestedCallbackBinderFormal))throw Error(\"Missing typed ordinary callback formal\");const nestedCallbackBinderOuter=nestedCallbackBinderFormal.type;if(!nestedCallbackBinderOuter||typeof nestedCallbackBinderOuter===\"string\"||nestedCallbackBinderOuter.kind!==\"ts.function\"||nestedCallbackBinderOuter.params[0].name!==\"f\")throw Error(\"Missing typed outer callback binder\");const nestedCallbackBinderInner=nestedCallbackBinderOuter.params[0].type;if(typeof nestedCallbackBinderInner===\"string\"||nestedCallbackBinderInner.kind!==\"ts.function\"||nestedCallbackBinderInner.params[0].name!==\"n\"||nestedCallbackBinderInner.returns!==\"number\")throw Error(\"Missing typed nested callback binder\");",
    'const restValidatorResult=convert({from:"ts",source:"type O={a?:number};export const check=(v:unknown):v is object=>v!==null&&typeof v===\\"object\\";export const validate=(...xs:Array<Partial<O>|undefined>):Partial<O>=>{for(const x of xs){if((!check(x)||Array.isArray(x))&&x!==undefined){throw new TypeError(\\"bad\\");}}return merge({},...xs);};export const merge=<T>(...xs:Array<Partial<T>|undefined>):T=>{return xs[0] as T;};",sourceTrivia:"preserve"},{target:"json",sourceMap:true});const restValidatorTrivia:NativeSourceTrivia|undefined=restValidatorResult.ir?.module.tsTrivia;const restValidatorConst=restValidatorResult.ir?.body[2];if(!restValidatorResult.ok||restValidatorTrivia?.restValidatorArrowSyntax!=="direct-rest-validator-arrow-v1"||!restValidatorConst||restValidatorConst.op!=="define"||restValidatorConst.kind!=="constant"||restValidatorConst.init?.kind!=="lambda")throw Error("Missing typed rest-validator profile");const restValidatorLambda=restValidatorConst.init;if(restValidatorLambda.bareRestValidatorInitializer!==true||restValidatorLambda.bareRestValidatorCondition!==true||restValidatorLambda.bareRestValidatorUnaryOperand!==true||restValidatorLambda.bareRestValidatorComparison!==true||restValidatorLambda.arrowToken!=="=>")throw Error("Missing typed rest validator facets");',
    'const genCondResult=convert({from:"ts",source:"type H={a?:number[];b?:number[]};function pick<K extends keyof H>(x:H,y:H,k:K):Required<H>[K]{return (Object.hasOwn(y,k)&&y[k]===undefined)?[]:merge<Required<H>[K]>(x[k]??[],y[k]??[]);}export const merge=<T>(...xs:Array<Partial<T>|undefined>):T=>{return xs[0] as T;};",sourceTrivia:"preserve"},{target:"json",sourceMap:true});const genCondTrivia:NativeSourceTrivia|undefined=genCondResult.ir?.module.tsTrivia;const genCondFn=genCondResult.ir?.body[1];if(!genCondResult.ok||genCondTrivia?.genericConditionalReturnSyntax!=="direct-generic-conditional-return-v1"||!genCondFn||genCondFn.op!=="define"||genCondFn.kind!=="function"||!genCondFn.body)throw Error("Missing typed generic conditional return profile");const genRet=genCondFn.body[0];if(genRet.op!=="return"||genRet.bareGenericConditionalReturn!==true||genRet.bareGenericConditionalComparison!==true||genRet.bareGenericConditionalFirstNullish!==true||genRet.bareGenericConditionalSecondNullish!==true||genRet.value?.kind!=="conditional"||genRet.value.questionToken!=="?"||genRet.value.colonToken!==":")throw Error("Missing typed generic conditional facets");',
    'const recordArrowResult=convert({from:"ts",source:"type H={a?:number[];b?:number[];c?:number[];d?:number[]};function pick<K extends keyof H>(x:H,y:H,k:K):Required<H>[K]{return (y[k]??x[k]??[]) as Required<H>[K];}export const choose=(x:H={},y:H={}):Required<H>=>({a:pick(x,y,\\"a\\"),b:pick(x,y,\\"b\\"),c:pick(x,y,\\"c\\"),d:pick(x,y,\\"d\\")});",sourceTrivia:"preserve"},{target:"json",sourceMap:true});const recordArrowTrivia:NativeSourceTrivia|undefined=recordArrowResult.ir?.module.tsTrivia;const recordArrowConst=recordArrowResult.ir?.body[2];if(!recordArrowResult.ok||recordArrowTrivia?.objectRecordArrowSyntax!=="direct-object-record-arrow-v1"||!recordArrowConst||recordArrowConst.op!=="define"||recordArrowConst.kind!=="constant"||recordArrowConst.init?.kind!=="lambda"||recordArrowConst.init.bareObjectRecordArrowInitializer!==true||recordArrowConst.init.arrowToken!=="=>"||recordArrowConst.init.expression?.kind!=="record")throw Error("Missing typed object-record arrow facet");',
    'const oa=convert({from:"ts",source:"export const check=(v:unknown):v is object=>v!==null&&typeof v===\\"object\\";",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const oaTrivia:NativeSourceTrivia|undefined=oa.ir?.module.tsTrivia;const oaConst=oa.ir?.body[0];if(!oa.ok||oaTrivia?.objectPredicateArrowSyntax!=="direct-object-predicate-arrow-v1"||!oaConst||oaConst.op!=="define"||oaConst.kind!=="constant"||oaConst.init?.kind!=="lambda")throw Error("Missing typed object predicate arrow profile");const oaArg=oaConst.init;if(oaArg.bareObjectPredicateArrowInitializer!==true||oaArg.bareObjectPredicateArrowBody!==true||oaArg.bareObjectPredicateArrowLeft!==true||oaArg.bareObjectPredicateArrowRight!==true||oaArg.arrowToken!=="=>"||oaArg.expression?.kind!=="binary"||oaArg.expression.operator!=="&&")throw Error("Missing typed object predicate facets");',
    "const wc=convert({from:\"ts\",source:\"function count(n:number){let i=0;let j=n;while(i<j){break;}return i;}\",sourceTrivia:\"preserve\"},{target:[\"ts\",\"json\"],sourceMap:true});const wcTrivia:NativeSourceTrivia|undefined=wc.ir?.module.tsTrivia;const wcFn=wc.ir?.body[0];if(!wc.ok||wcTrivia?.whileConditionSyntax!==\"direct-while-condition-v1\"||wcTrivia.exprSyntax!==undefined||!wcFn||wcFn.op!==\"define\"||wcFn.kind!==\"function\"||!wcFn.body)throw Error(\"Missing typed while profile\");const wcLoop=wcFn.body[2];if(wcLoop.op!==\"while\"||wcLoop.condition.kind!==\"ts.grouped_binary\"||wcLoop.condition.bareWhileCondition!==true||wcLoop.condition.operator!==\"<\"||wcLoop.condition.text!==\"i<j\")throw Error(\"Missing typed while condition facets\");",
    "const crSourcePr=convert({from:\"ts\",source:\"const objectCtorString=Object.prototype.constructor.toString();function isPlainObject(x:any):boolean{if(!x||typeof x!==\\\"object\\\")return false\\nconst proto=x;if(proto===null){return true;}const Ctor=proto.constructor;if(Ctor===Object)return true\\nreturn (typeof Ctor == \\\"function\\\" && Function.toString.call(Ctor) === objectCtorString);}\",sourceTrivia:\"preserve\"},{target:[\"ts\",\"json\"],sourceMap:true});const crTrivia:NativeSourceTrivia|undefined=crSourcePr.ir?.module.tsTrivia;const crFn=crSourcePr.ir?.body[1];if(!crSourcePr.ok||crTrivia?.compoundBooleanReturnSyntax!==\"direct-compound-boolean-return-v1\"||!crFn||crFn.op!==\"define\"||crFn.kind!==\"function\"||!crFn.body)throw Error(\"Missing typed compound boolean return profile\");const crRet=crFn.body[5];if(crRet.op!==\"return\"||crRet.compoundBooleanReturn!==true||crRet.groupOpen!==\"(\"||crRet.groupClose!==\")\"||typeof crRet.text!==\"string\"||crRet.value?.kind!==\"binary\"||crRet.value.operator!==\"&&\")throw Error(\"Missing typed compound return facets\");",
    'const bareElse=convert({from:"ts",source:"enum A{Map,Set}function kind(x:any):A{return x;}function f(x:any,k:PropertyKey,v:any){const t=kind(x);if(t===A.Map)x.set(k,v);else if(t===A.Set){x.add(v);}else x[k]=v;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const beTrivia:NativeSourceTrivia|undefined=bareElse.ir?.module.tsTrivia;const beFn=bareElse.ir?.body[2];if(!bareElse.ok||beTrivia?.elseIfSyntax!=="direct-else-if-v1"||beTrivia.directElseIfArmsSyntax!=="direct-else-if-bare-arms-v1"||!beFn||beFn.op!=="define"||beFn.kind!=="function"||!beFn.body)throw Error("Missing typed direct else-if bare arm profile");const beIf=beFn.body[1];if(beIf.op!=="if"||beIf.directElseIf!==true||beIf.bareElseIfThen!==true||beIf.bareElseIfFinalElse!==true||beIf.unbracedThen!==undefined)throw Error("Missing typed bare arm flags");',
    'const directElse=convert({from:"ts",source:"enum A{Map,Set}function kind(x:any):A{return x;}function f(x:any,k:PropertyKey,v:any){const t=kind(x);if(t===A.Map){x.set(k,v);}else if(t===A.Set){x.add(v);}else{x[k]=v;}}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const deTrivia:NativeSourceTrivia|undefined=directElse.ir?.module.tsTrivia;const deFn=directElse.ir?.body[2];if(!directElse.ok||deTrivia?.elseIfSyntax!=="direct-else-if-v1"||!deFn||deFn.op!=="define"||deFn.kind!=="function"||!deFn.body)throw Error("Missing typed direct else-if profile");const deIf=deFn.body[1];if(deIf.op!=="if"||deIf.directElseIf!==true||deIf.unbracedThen!==undefined||deIf.else?.[0]?.op!=="if"||deIf.else[0].condition.kind!=="ts.grouped_binary")throw Error("Missing typed direct else-if marker");',
    'const callHead=convert({from:"ts",source:"function f<T>(obj:T,deep?:boolean):T;function f<T>(obj:any,deep:boolean=false):T {if(obj===0||obj===1)return obj; if(deep)\\n  // See #1\\n  Object.entries(obj).forEach(([key,value])=>f(value,true));return obj;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const chTrivia:NativeSourceTrivia|undefined=callHead.ir?.module.tsTrivia;const ch=chTrivia?.bareCallHeads?.[0];if(!callHead.ok||chTrivia?.overloadBareCallHeadSyntax!=="direct-overload-bare-call-head-v1"||chTrivia.overloadBareCallSyntax!=="direct-overload-unbraced-arrow-call-v1"||ch?.owner!=="/body/1/body/1"||ch.statement!=="/body/1/body/1/then/0"||!ch.parts.some(p=>p.kind==="ts.comment"&&p.form==="line"&&p.text==="// See #1"))throw Error("Missing typed bare callback head");',
    'const bareCall=convert({from:"ts",source:"function f<T>(obj:T,deep?:boolean):T;function f<T>(obj:any,deep:boolean=false):T {if(obj===0||obj===1)return obj; if(deep)Object.entries(obj).forEach(([key,value])=>f(value,true));return obj;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const bcTrivia:NativeSourceTrivia|undefined=bareCall.ir?.module.tsTrivia;const bcFn=bareCall.ir?.body[1];if(!bareCall.ok||bcTrivia?.overloadBareCallSyntax!=="direct-overload-unbraced-arrow-call-v1"||bcTrivia.overloadArrowArgumentSyntax!=="direct-overload-array-arrow-argument-v1"||bcTrivia.ifBodySyntax!=="unbraced-then-v1"||!bcFn||bcFn.op!=="define"||bcFn.kind!=="function"||!bcFn.body)throw Error("Missing typed bare callback profile");const bcIf=bcFn.body[1];if(bcIf.op!=="if"||bcIf.unbracedThen!==true||bcIf.then[0].op!=="ts.expression"||bcIf.then[0].value.kind!=="invoke")throw Error("Missing typed bare callback invoke");const bcArg=bcIf.then[0].value.args[0];if(bcArg.kind!=="lambda"||bcArg.expression===undefined||bcArg.bareArrowArgument!==true||typeof bcArg.text!=="string")throw Error("Missing typed bare callback argument");',
    'const condSuffix=convert({from:"ts",source:"function token(){return 1;}function f(x:any):any;function f(x:any){if(x.a===0 /* ordinary */){x.a=x.b=token as any;}return x;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const csTrivia:NativeSourceTrivia|undefined=condSuffix.ir?.module.tsTrivia;const cs=csTrivia?.conditionSuffixes?.[0];if(!condSuffix.ok||csTrivia?.overloadConditionSuffixSyntax!=="direct-overload-condition-suffix-v1"||csTrivia.overloadAssignmentSyntax!=="direct-overload-member-chain-v1"||cs?.owner!=="/body/2/body/0"||cs.condition!=="/body/2/body/0/condition"||!cs.parts.some(p=>p.kind==="ts.comment"&&p.form==="block"&&p.text==="/* ordinary */"))throw Error("Missing typed condition suffix");',
    'const argArrow=convert({from:"ts",source:"function f<T>(obj:T,deep?:boolean):T;function f<T>(obj:any,deep:boolean=false):T {if(obj===0||obj===1)return obj; if(deep){Object.entries(obj).forEach(([key,value])=>f(value,true));}return obj;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const aaTrivia:NativeSourceTrivia|undefined=argArrow.ir?.module.tsTrivia;const aaFn=argArrow.ir?.body[1];if(!argArrow.ok||aaTrivia?.overloadArrowArgumentSyntax!=="direct-overload-array-arrow-argument-v1"||aaTrivia.overloadConditionSyntax!=="direct-overload-if-conditions-v1"||!aaFn||aaFn.op!=="define"||aaFn.kind!=="function"||!aaFn.body)throw Error("Missing typed bare arrow argument profile");const aaIf=aaFn.body[1];if(aaIf.op!=="if"||aaIf.then[0].op!=="ts.expression"||aaIf.then[0].value.kind!=="invoke")throw Error("Missing typed invoke");const aa=aaIf.then[0].value.args[0];if(aa.kind!=="lambda"||aa.expression===undefined||aa.bareArrowArgument!==true||typeof aa.text!=="string")throw Error("Missing typed bare arrow argument");',
    'const overloadRet=convert({from:"ts",source:"export function use(x:number):number;export function use(x:number){if(x>1)return x;return 0;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const orTrivia:NativeSourceTrivia|undefined=overloadRet.ir?.module.tsTrivia;if(!overloadRet.ok||orTrivia?.overloadReturnSyntax!=="direct-overload-unbraced-return-v1"||orTrivia.overloadConditionSyntax!=="direct-overload-if-conditions-v1"||orTrivia.ifBodySyntax!=="unbraced-then-v1")throw Error("Missing independent typed overload formal return profile");',
    'const overloadCond=convert({from:"ts",source:"export function use(x:number):number;export function use(x:number){if(x>1){return x;}return 0;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const ocTrivia:NativeSourceTrivia|undefined=overloadCond.ir?.module.tsTrivia;if(!overloadCond.ok||ocTrivia?.overloadConditionSyntax!=="direct-overload-if-conditions-v1"||ocTrivia.exprSyntax!==undefined)throw Error("Missing independent typed overload condition profile");',
    'const ctorBinder=convert({from:"ts",source:"export class A<T>{constructor(public readonly iterate:(callback:(item:T)=>boolean)=>void){}}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const ctorTrivia:NativeSourceTrivia|undefined=ctorBinder.ir?.module.tsTrivia;if(!ctorBinder.ok||ctorTrivia?.constructorBinderSyntax!=="parameter-property-nested-binders-v1"||ctorTrivia.typeSyntax!==undefined)throw Error("Missing independent typed constructor binder profile");',
    'const bareIf=convert({from:"ts",source:"export function f(a:boolean){if(a)return 1;return 0;}",sourceTrivia:"preserve"},{target:["ts","json"],sourceMap:true});const ifTrivia:NativeSourceTrivia|undefined=bareIf.ir?.module.tsTrivia;const ifFn=bareIf.ir?.body[0];if(!bareIf.ok||ifTrivia?.ifBodySyntax!=="unbraced-then-v1"||!ifFn||!("body" in ifFn)||!Array.isArray(ifFn.body))throw Error("Missing typed unbraced then profile");const ifStmt=ifFn.body[0];if(ifStmt?.op!=="if"||ifStmt.unbracedThen!==true)throw Error("Missing typed unbraced then marker");',
    'const types=convert({from:"ts",source:"function f(a:object,b:never,c:symbol,d:bigint,e:readonly [value: 1, ...rest: string[]]) : void {}"},{target:"json"});',
    'const f=types.ir?.body[0]; if (!f || !("params" in f)) throw Error("Native type function missing");',
    'const p=f.params[4]; if (!p || !("type" in p)) throw Error("Native type parameter missing"); const t:TypeRef|null=p.type; if (!t || typeof t!=="object" || t.kind!=="ts.readonly_tuple") throw Error("Readonly tuple missing");',
    'const el:NativeTupleElement=t.type.elements[0]; if (el.label!=="value" || typeof el.type!=="object" || el.type.kind!=="ts.literal" || el.type.text!=="1") throw Error("Native literal type missing");',
    'const types2=convert({from:"ts",source:"export type F<T> = <U extends T>(this: T, value?: U, ...rest: U[]) => T;"},{target:"json"});',
    'const alias=types2.ir?.body[0]; if (!alias || alias.op!=="ts.type_alias") throw Error("Native alias missing");',
    'const nativeAlias:NativeTypeAlias=alias; if (typeof nativeAlias.type!=="object" || nativeAlias.type.kind!=="ts.function") throw Error("Native callback missing");',
    'const nativeCallback:NativeFunctionType=nativeAlias.type, binder:NativeTypeParameter=nativeCallback.typeParameters![0], operand:NativeFunctionParameter=nativeCallback.params[1]; if (binder.name!=="U" || operand.name!=="value" || !operand.optional) throw Error("Native binders missing");',
    'const types3=convert({from:"ts",source:"interface Base<T> {} export interface M<T> extends Base<T> {readonly x?: T; (v:T):T; } type Table = { [key:string]: number; };"},{target:"json"});',
    'const rawInterface=types3.ir?.body[1], rawTable=types3.ir?.body[2]; if (!rawInterface || rawInterface.op!=="ts.interface" || !rawTable || rawTable.op!=="ts.type_alias" || typeof rawTable.type!=="object" || rawTable.type.kind!=="ts.type_literal") throw Error("Missing native interface or literal");',
    'const face:NativeInterface=rawInterface, baseType:NativeInterfaceHeritage=face.heritage![0], table:NativeTypeLiteral=rawTable.type, signature:NativeTypeMember=table.members[0];',
    'if (!("name" in baseType) || baseType.name!=="Base" || signature.kind!=="ts.index_signature" || signature.parameter.name!=="key" || face.members[1].kind!=="ts.call_signature" || face.members[1].params[0].name!=="v") throw Error("Native structural member binder missing");',
  ].join("\n"));
  tsc("expressions.mts");
  assert.deepEqual(parseJson(node(full, "expressions.mjs")), {
    found: ["o?.a[literal]", "typeof ref", "ref instanceof ref"], version: 2, targets: ["json"],
    refused: ["ts.chain", "ts.typeof", "ts.instanceof"],
  });
  assert.equal(consumer.py.code, pySource);
  // TS names are resolved; Python input currently reports no links at all.
  assert.deepEqual(consumer.ts.links.filter(l => l.at.startsWith("/body/2/")),
    [{ at: "/body/2/body/0/value/left", name: "x", binding: "/body/2/params/0", capture: false }]);
  assert.deepEqual(consumer.py.links, []);

  for (const cwd of [portable, full]) {
    const bin = join(cwd, "node_modules/.bin/lira");
    const windows = process.platform === "win32";
    assert.ok(existsSync(bin + (windows ? ".cmd" : "")));
    const binary = windows ? process.execPath : bin;
    const prefix = windows ? [join(cwd, "node_modules/@mmilad/lira/tools/lira.mjs")] : [];
    const args = (target: string) => [...prefix, "convert", "-", "--from", "lira", "--target", target];
    for (const { target, code, name } of expected.files) {
      assert.equal(run(cwd, binary, args(target), source), code);
      writeFileSync(join(full, name), code);
    }
    const error = spawnSync(binary, args("py"), { cwd, env, input: bad, encoding: "utf8" });
    assert.equal(error.status, 1);
    assert.equal(error.stdout, "");
    assert.deepEqual(parseJson(error.stderr ?? ""), expected.issues);
  }
  // LIRA-208: the later writer contracts, strictly typed from the installed package.
  const consumers = ["branch-consumer.mts", "locals-consumer.mts", "calls-consumer.mts"];
  for (const name of consumers) writeFileSync(join(full, name), readFileSync(new URL("./sdk-conformance/" + name, import.meta.url)));
  tsc("--noEmit", ...consumers);
  assert.equal((parseJson(node(full, "locals-consumer.mts")) as { contract: string }).contract, "lira.portable.v1.r3");
  assert.equal((parseJson(node(full, "calls-consumer.mts")) as { contract: string }).contract, "lira.portable.v1.r4");
  assert.deepEqual((parseJson(node(full, "branch-consumer.mts")) as { contracts: string[] }).contracts, ["lira.portable.v1.r1", "lira.portable.v1.r2"]);
  // Execute only the fixed, trusted function above.
  tsc("math.ts");
  assert.equal(node(full, "--input-type=module", "-e", 'import {twice} from "./math.js"; console.log(twice(21))').trim(), "42");
  assert.equal(run(full, "python3", ["-I", "-B", "-c",
    'exec(open("math.py", encoding="utf-8").read()); print(twice(21))']).trim(), "42.0"); // D066: floats
});
