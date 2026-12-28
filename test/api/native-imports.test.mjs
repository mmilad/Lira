// LIRA-117 (D116): opt-in compiler evidence for project imports. The
// TypeScript 5.9.3 checker compiles an explicit map with a virtual-only host;
// its actual targets and declaration spans are compared with resolveProject,
// which stays unchanged. Nothing here executes a fixture.
import test from "node:test";
import assert from "node:assert/strict";
import fs, { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compareNativeImports, resolveProject } from "@mmilad/lira/typescript";
import { nativeDiagnostic } from "../../tools/bidirectional/native-project.mjs";
import { ts } from "../../tools/bidirectional/platform.mjs";

const NODENEXT = { module: "NodeNext", moduleResolution: "NodeNext" };
const DEP = "export function id(x: number): number {\n  return x\n}\n";
const DEP_LIRA = "module dep\ndefine export function id(x: number) -> number\n  return x\n";
const ID = { file: "dep.ts", start: 0, end: DEP.indexOf("}") + 1 };
const app = source => `import { id } from "${source}"\nexport const run = (x: number): number => id(x)\n`;
const run = (files, compiler = NODENEXT) => compareNativeImports({ files, compiler });
const only = list => { assert.equal(list.length, 1, JSON.stringify(list)); return list[0]; };
const at = (text, part) => ({ start: text.indexOf(part), end: text.indexOf(part) + part.length });

test("explicit ./dep.js: the checker's target and exact declaration span verify the virtual link", () => {
  const files = { "app.mts": app("./dep.js"), "dep.ts": DEP };
  const r = run(files);
  assert.equal(r.status, "measured");
  assert.deepEqual(r.issues, []);
  // The virtual part is exactly the default resolver result.
  assert.deepEqual(r.virtual, resolveProject({ files }));
  assert.deepEqual(r.compiler, { typescript: "5.9.3", module: "NodeNext", moduleResolution: "NodeNext", target: "ES2022", strict: true,
    lib: ["lib.es2022.d.ts"], verbatimModuleSyntax: false, allowImportingTsExtensions: false,
    fixed: { noEmit: true, skipLibCheck: true, types: [], allowJs: false } });
  // Without package.json a .ts file is CommonJS under NodeNext; .mts is always ESM.
  assert.deepEqual(r.files, [{ file: "app.mts", kind: "ts", format: "esm" }, { file: "dep.ts", kind: "ts", format: "cjs" }]);
  assert.deepEqual(r.diagnostics, []);
  const text = files["app.mts"];
  assert.deepEqual(r.edges, [{ from: "app.mts", start: 0, end: text.indexOf("\n"), specifier: "./dep.js", kind: "ImportDeclaration", typeOnly: false,
    native: { status: "resolved", file: "dep.ts", format: "cjs", mode: "esm", diagnostics: [] },
    virtual: { status: "resolved", to: "dep.ts", path: "/body/0" }, status: "verified", reason: null }]);
  assert.deepEqual(r.bindings, [{ from: "app.mts", name: "id", imported: "id", binding: "import", typeOnly: false, at: at(text, "id"),
    native: { state: "resolved", declarations: [ID], diagnostics: [] },
    virtual: { state: "linked", to: "dep.ts", declaration: { ...ID, path: "/body/0" } },
    status: "verified", reason: null, relation: "exact", matched: ID }]);
  assert.deepEqual([r.nativeOnly, r.virtualOnly, r.omissions], [[], [], []]);
  assert.deepEqual(r.counts, { edges: { verified: 1, mismatch: 0, missing: 0, unverified: 0 },
    bindings: { verified: 1, mismatch: 0, missing: 0, unverified: 0 }, nativeOnly: 0, virtualOnly: 0, omissions: 0, diagnostics: 0 });
});

test("extensionless ./dep: TS2835 and no native target, although the virtual map links dep.ts", () => {
  const files = { "app.mts": app("./dep"), "dep.ts": DEP };
  const r = run(files);
  const text = files["app.mts"], spec = at(text, '"./dep"');
  const d = only(r.diagnostics);
  assert.deepEqual([d.file, d.code, d.category, d.text, d.start, d.end, d.line, d.column], ["app.mts", 2835, "error", '"./dep"', spec.start, spec.end, 1, spec.start + 1]);
  assert.match(d.message, /Did you mean '\.\/dep\.js'\?/);
  const e = only(r.edges);
  assert.deepEqual(e.native, { status: "missing", mode: "esm", diagnostics: [2835] });
  assert.deepEqual(e.virtual, { status: "resolved", to: "dep.ts", path: "/body/0" });
  assert.deepEqual([e.status, e.reason], ["mismatch", "native-module-missing"]);
  const b = only(r.bindings);
  assert.deepEqual(b.native, { state: "module-missing", declarations: [], diagnostics: [] });
  assert.deepEqual(b.virtual, { state: "linked", to: "dep.ts", declaration: { ...ID, path: "/body/0" } });
  assert.deepEqual([b.status, b.reason, b.relation], ["mismatch", "native-module-missing", undefined]);
  assert.deepEqual(r.omissions, [{ from: "app.mts", specifier: "./dep", start: 0, end: text.indexOf("\n"), diagnostics: [2835] }]);
});

test("extensionless ./dep with dep.lira: the virtual map picks dep.lira, the compiler still finds nothing", () => {
  const both = run({ "app.mts": app("./dep"), "dep.ts": DEP, "dep.lira": DEP_LIRA });
  assert.deepEqual(both.files.map(f => [f.file, f.kind]), [["app.mts", "ts"], ["dep.lira", "lira"], ["dep.ts", "ts"]]);
  const e = only(both.edges);
  assert.deepEqual([e.native.status, e.native.diagnostics, e.virtual.to, e.status, e.reason], ["missing", [2835], "dep.lira", "mismatch", "native-module-missing"]);
  const b = only(both.bindings);
  assert.deepEqual([b.native.state, b.virtual.state, b.virtual.to, b.status, b.reason], ["module-missing", "linked", "dep.lira", "mismatch", "native-module-missing"]);
  // Without a TypeScript candidate the compiler has no suggestion (TS2834).
  const lira = run({ "app.mts": app("./dep"), "dep.lira": DEP_LIRA });
  const l = only(lira.edges);
  assert.deepEqual([l.native.status, l.native.diagnostics, l.virtual.to, l.status], ["missing", [2834], "dep.lira", "mismatch"]);
  // ./dep.js names dep.ts for both, even next to dep.lira (D095).
  const js = run({ "app.mts": app("./dep.js"), "dep.ts": DEP, "dep.lira": DEP_LIRA });
  assert.deepEqual([only(js.edges).status, only(js.edges).virtual.to, only(js.bindings).status, only(js.bindings).relation], ["verified", "dep.ts", "verified", "exact"]);
  // ./dep.js with only dep.lira: both sides miss it.
  const none = run({ "app.mts": app("./dep.js"), "dep.lira": DEP_LIRA });
  assert.deepEqual([only(none.edges).status, only(none.edges).native.diagnostics, only(none.edges).virtual.status], ["missing", [2307], "missing"]);
  assert.deepEqual([only(none.bindings).native.state, only(none.bindings).virtual.state, only(none.bindings).status, only(none.bindings).reason],
    ["module-missing", "edge-unresolved", "missing", "native-module-missing"]);
});

test("absent, decoy and declaration-only targets are reported as the compiler resolves them", () => {
  const absent = run({ "app.mts": app("./dep.js") });
  assert.deepEqual([only(absent.edges).status, only(absent.edges).native.diagnostics, only(absent.bindings).status], ["missing", [2307], "missing"]);
  // An ESM importer never appends an extension: dep.js.ts is no candidate.
  const decoy = { "dep.js.ts": DEP };
  const esm = run({ "app.mts": app("./dep.js"), ...decoy });
  assert.deepEqual([only(esm.edges).native.status, only(esm.edges).virtual.status, only(esm.edges).status], ["missing", "missing", "missing"]);
  // A CommonJS importer (app.ts without package.json) does append it, so the
  // compiler binds the decoy while the virtual map does not: a mismatch, not a link.
  const cjs = run({ "app.ts": app("./dep.js"), ...decoy });
  const c = only(cjs.edges);
  assert.deepEqual([c.native.status, c.native.file, c.native.mode, c.virtual.status, c.status, c.reason],
    ["resolved", "dep.js.ts", "cjs", "missing", "mismatch", "virtual-edge-unresolved"]);
  assert.deepEqual([only(cjs.bindings).native.declarations, only(cjs.bindings).status], [[{ ...ID, file: "dep.js.ts" }], "mismatch"]);
  // package.json makes app.ts ESM, and the decoy is no candidate again.
  const module = run({ "app.ts": app("./dep.js"), ...decoy, "package.json": '{"type":"module"}' });
  assert.deepEqual([only(module.edges).native.status, only(module.edges).native.mode, only(module.edges).status], ["missing", "esm", "missing"]);
  // .d.ts: the compiler binds the declaration; the virtual map only tries dep.ts.
  const DTS = "export declare function id(x: number): number;\n";
  const dts = run({ "app.mts": app("./dep.js"), "dep.d.ts": DTS });
  assert.deepEqual([only(dts.edges).native.file, only(dts.edges).virtual.status, only(dts.edges).status, only(dts.edges).reason],
    ["dep.d.ts", "missing", "mismatch", "virtual-edge-unresolved"]);
  assert.deepEqual(only(dts.bindings).native.declarations, [{ file: "dep.d.ts", start: 0, end: DTS.indexOf(";") + 1 }]);
  assert.deepEqual([only(dts.bindings).virtual.state, only(dts.bindings).status], ["edge-unresolved", "mismatch"]);
});

test("explicit ./dep.ts resolves for both; TS5097 depends on the explicit allowImportingTsExtensions option", () => {
  const files = { "app.mts": app("./dep.ts"), "dep.ts": DEP };
  const plain = run(files);
  assert.deepEqual([only(plain.edges).native.file, only(plain.edges).native.diagnostics, only(plain.edges).status], ["dep.ts", [5097], "verified"]);
  const allowed = run(files, { ...NODENEXT, allowImportingTsExtensions: true });
  assert.equal(allowed.compiler.allowImportingTsExtensions, true);
  assert.deepEqual([only(allowed.edges).native.diagnostics, only(allowed.edges).status, only(allowed.bindings).relation], [[], "verified", "exact"]);
  assert.deepEqual(allowed.diagnostics, []);
});

test("package.json is served to the compiler only, and only from the map", () => {
  const files = { "app.mts": app("./dep.js"), "dep.ts": DEP, "package.json": '{"type":"module"}' };
  const r = run(files);
  assert.deepEqual(r.files, [{ file: "app.mts", kind: "ts", format: "esm" }, { file: "dep.ts", kind: "ts", format: "esm" }, { file: "package.json", kind: "package" }]);
  assert.equal(only(r.edges).native.format, "esm");
  const { "package.json": _, ...sources } = files;
  assert.deepEqual(r.virtual, resolveProject({ files: sources }));
  // The default resolver is unchanged: it still reports package.json as an unsupported file.
  assert.deepEqual(resolveProject({ files }).issues.map(i => [i.file, i.code]), [["package.json", "unsupported-project-file"]]);
  // A nested package.json scopes its own directory.
  const nested = run({ "app.mts": 'import { id } from "./lib/dep.js"\n', "lib/dep.ts": DEP, "lib/package.json": '{"type":"module"}' });
  assert.deepEqual(nested.files.map(f => [f.file, f.format ?? null]), [["app.mts", "esm"], ["lib/dep.ts", "esm"], ["lib/package.json", null]]);
  assert.equal(only(nested.edges).status, "verified");
});

const SHAPES = {
  "package.json": '{"type":"module"}',
  "dep.ts": DEP + "export interface Shape {\n  size: number\n}\nexport const answer = 42\nexport default function main(): number {\n  return 1\n}\n",
  "barrel.ts": 'export { id as renamed } from "./dep.js"\nexport * from "./dep.js"\nexport { gone } from "./gone.js"\n',
  "a.ts": "export const x = 1\n",
  "b.ts": "export const x = 2\n",
  "both.ts": 'export * from "./a.js"\nexport * from "./b.js"\n',
  "hidden.ts": "export enum Mode {\n  A,\n}\nexport const other = 1\n",
  "app.mts": [
    'import { id as ident, missing } from "./dep.js"',
    'import type { Shape } from "./dep.js"',
    'import * as ns from "./dep.js"',
    'import main from "./dep.js"',
    'import { renamed, answer, gone } from "./barrel.js"',
    'import { x } from "./both.js"',
    'import { id } from "./hidden.js"',
    "export const run = (s: Shape): number => ident(s.size) + renamed(answer) + ns.id(main())",
    "",
  ].join("\n"),
};

test("aliases, re-exports, stars, namespaces and omissions keep native and virtual evidence apart", () => {
  const r = run(SHAPES);
  assert.equal(r.status, "measured");
  const dep = SHAPES["dep.ts"], text = SHAPES["app.mts"];
  const decl = part => ({ file: "dep.ts", start: dep.indexOf(part), end: dep.indexOf(part) + part.length });
  const shape = decl("export interface Shape {\n  size: number\n}");
  const of = name => r.bindings.find(b => b.from === "app.mts" && b.name === name);
  // Alias: the local name differs, the declaration is exact.
  assert.deepEqual([of("ident").imported, of("ident").at, of("ident").status, of("ident").relation, of("ident").native.declarations],
    ["id", at(text, "id as ident"), "verified", "exact", [ID]]);
  // A name neither side finds: missing named export, not a missing module
  // (TS2614, because dep.ts has a default export; hidden.ts below has none: TS2305).
  assert.deepEqual([of("missing").native.state, of("missing").native.diagnostics, of("missing").virtual.state, of("missing").status, of("missing").reason],
    ["export-missing", [2614], "not-exported", "missing", "native-export-missing"]);
  assert.deepEqual([of("Shape").typeOnly, of("Shape").native.declarations, of("Shape").virtual.declaration, of("Shape").status, of("Shape").relation],
    [true, [shape], { ...shape, path: "/body/1" }, "verified", "exact"]);
  // A namespace import is compared by the module it names.
  assert.deepEqual([of("ns").binding, of("ns").native.module, of("ns").virtual.module, of("ns").status, of("ns").relation],
    ["namespace", "dep.ts", "dep.ts", "verified", "module"]);
  // Named re-export: the virtual origin and the checker's alias target agree exactly.
  assert.deepEqual([of("renamed").virtual.to, of("renamed").virtual.origin, of("renamed").status, of("renamed").relation],
    ["barrel.ts", { file: "dep.ts", declaration: "/body/0", name: "id" }, "verified", "exact"]);
  // Through the star: the virtual declaration is the whole const statement,
  // which contains the compiler's variable declaration.
  const answer = of("answer");
  assert.deepEqual([answer.status, answer.relation, answer.native.declarations, answer.virtual.declaration],
    ["verified", "contains", [decl("answer = 42")], { ...decl("export const answer = 42"), path: "/body/2" }]);
  // Omission behind a re-export: the module is there, the alias reaches nothing.
  assert.deepEqual([of("gone").native.state, of("gone").native.declarations, of("gone").virtual.state, of("gone").status, of("gone").reason],
    ["alias-unresolved", [], "unresolved", "unverified", "virtual-unresolved-hop"]);
  // Ambiguous stars and opaque exports are never guessed.
  assert.deepEqual([of("x").virtual.state, of("x").status, of("x").reason], ["ambiguous", "unverified", "virtual-ambiguous"]);
  assert.deepEqual([of("id").native.state, of("id").native.diagnostics, of("id").virtual.state, of("id").status, of("id").reason],
    ["export-missing", [2305], "opaque", "unverified", "virtual-opaque"]);
  assert.ok(!r.bindings.some(b => b.virtual.state !== "linked" && b.virtual.declaration), "no declaration without a virtual link");
  // LIRA-274: the ordinary clause is modeled but the opaque default
  // declaration still cannot prove a runtime target. No link is guessed.
  assert.deepEqual(r.nativeOnly, []);
  const main = of("main");
  assert.deepEqual([main.from, main.name, main.binding, main.at, main.native.state, main.native.declarations, main.virtual.state, main.status, main.reason],
    ["app.mts", "main", "default", at(text, "main"), "resolved", [decl("export default function main(): number {\n  return 1\n}")], "opaque", "unverified", "virtual-opaque"]);
  assert.ok(!main.virtual.declaration && !r.virtual.links.some(l=>l.from==="app.mts"&&l.name==="main"));
  const defaultEdge = r.edges.find(e => e.from === "app.mts" && e.start === text.indexOf("import main"));
  assert.deepEqual([defaultEdge.virtual.status, defaultEdge.native.status, defaultEdge.status, defaultEdge.reason], ["resolved", "resolved", "verified", null]);
  // Re-export items in the barrel are bindings too.
  const barrel = r.bindings.filter(b => b.from === "barrel.ts").map(b => [b.name, b.binding, b.native.state, b.virtual.state, b.status, b.reason]);
  assert.deepEqual(barrel, [["renamed", "reexport", "resolved", "linked", "verified", null], ["gone", "reexport", "module-missing", "edge-unresolved", "missing", "native-module-missing"]]);
  // The omitted module is reported once, at its specifier; no link is invented for it.
  assert.deepEqual(r.omissions.map(o => [o.from, o.specifier, o.diagnostics]), [["barrel.ts", "./gone.js", [2307]]]);
  assert.ok(!r.virtual.links.some(l => l.name === "gone" || l.name === "x" || (l.from === "app.mts" && l.name === "id")));
  assert.deepEqual(r.virtualOnly, []);
  // Every edge of the barrel and the app has a native answer.
  assert.deepEqual(r.edges.filter(e => e.from === "app.mts").map(e => [e.specifier, e.status]), [
    ["./dep.js", "verified"], ["./dep.js", "verified"], ["./dep.js", "verified"], ["./dep.js", "verified"],
    ["./barrel.js", "verified"], ["./both.js", "verified"], ["./hidden.js", "verified"]]);
  assert.deepEqual(r.virtual, resolveProject({ files: Object.fromEntries(Object.entries(SHAPES).filter(([k]) => k !== "package.json")) }));
});

test("the host never reads outside the map: an authored file on disk is not found or touched", t => {
  const dir = mkdtempSync(join(tmpdir(), "lira-native-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "outside.ts"), DEP);
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  const abs = dir.replaceAll("\\", "/");
  const files = { "app.mts": `import { id } from "${abs}/outside.js"\nimport { id as up } from "../outside.js"\nimport { x } from "pkg"\n` };
  const libDir = dirname(fileURLToPath(import.meta.resolve("typescript"))).replaceAll("\\", "/");
  const names = ["readFileSync", "existsSync", "statSync", "lstatSync", "readdirSync", "realpathSync", "openSync", "accessSync"];
  const saved = names.map(n => [n, fs[n]]);
  const touched = [];
  for (const [n, f] of saved) fs[n] = function (p, ...rest) { touched.push(String(p).replaceAll("\\", "/")); return f.call(this, p, ...rest); };
  let r;
  try { r = run(files); } finally { for (const [n, f] of saved) fs[n] = f; }
  assert.ok(!touched.some(p => p.startsWith(abs)), JSON.stringify(touched));
  assert.ok(touched.every(p => p.startsWith(libDir)), JSON.stringify(touched));
  assert.deepEqual(r.edges.map(e => [e.specifier.replace(abs, "<dir>"), e.native.status, e.virtual.status, e.status]), [
    ["<dir>/outside.js", "missing", "external", "missing"],
    ["../outside.js", "missing", "outside", "missing"],
    ["pkg", "missing", "external", "missing"],
  ]);
  assert.deepEqual(r.edges.map(e => e.native.diagnostics), [[2307], [2307], [2307]]);
  assert.deepEqual(r.bindings.map(b => [b.name, b.native.state, b.virtual.state, b.status]), [
    ["id", "module-missing", "edge-external", "missing"], ["up", "module-missing", "edge-unresolved", "missing"], ["x", "module-missing", "edge-external", "missing"]]);
});

test("a package resolves only from the supplied map", () => {
  const files = { "app.mts": 'import { id } from "pkg"\n', "node_modules/pkg/package.json": '{"name":"pkg","type":"module","types":"./index.d.ts"}',
    "node_modules/pkg/index.d.ts": "export declare function id(x: number): number;\n" };
  const r = run(files);
  const e = only(r.edges);
  // The compiler finds the supplied package; the virtual map never resolves packages.
  assert.deepEqual([e.native.status, e.native.file, e.virtual.status, e.status, e.reason], ["resolved", "node_modules/pkg/index.d.ts", "external", "unverified", "virtual-external"]);
  assert.deepEqual([only(r.bindings).native.state, only(r.bindings).status, only(r.bindings).reason], ["resolved", "unverified", "virtual-external"]);
});

test("malformed paths, collisions, sources and options are refused before anything is compiled", () => {
  const refused = (input, expected) => {
    const r = compareNativeImports(input);
    assert.equal(r.status, "refused", JSON.stringify(input));
    assert.deepEqual(r.issues.map(i => [i.code, i.file ?? i.option ?? null]), expected, JSON.stringify(input));
    assert.ok(r.issues.every(i => i.blocking && i.origin === "api" && i.severity === "error"));
    assert.deepEqual([r.virtual, r.compiler, r.edges, r.counts], [null, null, [], null]);
  };
  const ok = { "app.mts": app("./dep.js"), "dep.ts": DEP };
  for (const bad of ["./a.ts", "/a.ts", "a//b.ts", "a/../b.ts", "a\\b.ts", "C:/a.ts", "src./a.ts", "a.ts "])
    refused({ files: { ...ok, [bad]: DEP }, compiler: NODENEXT }, [["invalid-native-path", bad]]);
  refused({ files: { ...ok, "cafe\u0301.ts": DEP }, compiler: NODENEXT }, [["path-not-canonical", "cafe\u0301.ts"]]);
  refused({ files: { ...ok, "Dep.ts": DEP }, compiler: NODENEXT }, [["path-collision", "Dep.ts"], ["path-collision", "dep.ts"]]);
  refused({ files: { ...ok, "dep.ts/x.ts": DEP }, compiler: NODENEXT }, [["path-collision", "dep.ts/x.ts"]]);
  // Directory prefixes that differ only by case collide as well, at any depth.
  refused({ files: { "A/x.ts": "export const x=1", "a/y.ts": "export const y=2" }, compiler: NODENEXT },
    [["path-collision", "A/x.ts"], ["path-collision", "a/y.ts"]]);
  refused({ files: { "src/Lib/x.ts": "export const x=1", "src/lib/y.ts": "export const y=2", "src/z.ts": "export const z=3" }, compiler: NODENEXT },
    [["path-collision", "src/Lib/x.ts"], ["path-collision", "src/lib/y.ts"]]);
  // One spelling used by several files is no collision.
  assert.equal(run({ "A/x.ts": "export const x=1", "A/y.ts": "export const y=2" }).status, "measured");
  for (const bad of ["a.js", "a.tsx", "a.cts", "a.d.cts", "a.json"])
    refused({ files: { ...ok, [bad]: "" }, compiler: NODENEXT }, [["unsupported-native-file", bad]]);
  refused({ files: { ...ok, "a.ts": 1 }, compiler: NODENEXT }, [["invalid-native-source", "a.ts"]]);
  refused({ files: { ...ok, "package.json": "[]" }, compiler: NODENEXT }, [["invalid-package-json", "package.json"]]);
  refused({ files: { ...ok, "package.json": "{" }, compiler: NODENEXT }, [["invalid-package-json", "package.json"]]);
  refused({ files: [], compiler: NODENEXT }, [["invalid-native-input", null]]);
  refused({ files: ok }, [["invalid-compiler-options", "compiler"]]);
  refused({ files: ok, compiler: {} }, [["missing-compiler-option", "module"], ["missing-compiler-option", "moduleResolution"]]);
  refused({ files: ok, compiler: { module: "NodeNext" } }, [["missing-compiler-option", "moduleResolution"]]);
  for (const system of [{ module: "ESNext", moduleResolution: "Bundler" }, { module: "NodeNext", moduleResolution: "Node16" },
    { module: "nodenext", moduleResolution: "nodenext" }, { module: "Deno", moduleResolution: "Deno" }])
    refused({ files: ok, compiler: system }, [["unsupported-module-system", "module"]]);
  for (const [extra, option] of [[{ paths: {} }, "paths"], [{ baseUrl: "." }, "baseUrl"], [{ types: ["node"] }, "types"], [{ noEmit: false }, "noEmit"],
    [{ target: "ES5" }, "target"], [{ strict: "yes" }, "strict"], [{ lib: ["lib.dom.d.ts"] }, "lib"], [{ lib: [] }, "lib"],
    [{ lib: ["lib.es2022.d.ts", "lib.es2022.d.ts"] }, "lib"]])
    refused({ files: ok, compiler: { ...NODENEXT, ...extra } }, [["unsupported-compiler-option", option]]);
  refused({ files: ok, compiler: NODENEXT, root: "/" }, [["unsupported-native-input", "root"]]);
  refused({ files: ok, compiler: NODENEXT, entry: 1 }, [["invalid-native-input", "entry"]]);
  assert.throws(() => compareNativeImports(null), TypeError);
});

test("export * as ns is a measured namespace binding with its exact `* as ns` range", () => {
  const X = "export const x = 1\n";
  const text = 'export * as ns from "./dep.js";\n';
  const r = run({ "app.mts": text, "dep.ts": X });
  const e = only(r.edges);
  assert.deepEqual([e.kind, e.native.file, e.virtual.status, e.status], ["ExportDeclaration", "dep.ts", "resolved", "verified"]);
  assert.deepEqual(only(r.bindings), { from: "app.mts", name: "ns", imported: null, binding: "namespace-reexport", typeOnly: false, at: at(text, "* as ns"),
    native: { state: "resolved", declarations: [], module: "dep.ts", diagnostics: [] },
    virtual: { state: "namespace-export", module: "dep.ts" }, status: "verified", reason: null, relation: "module" });
  assert.deepEqual([r.nativeOnly, r.virtualOnly], [[], []]);
  // export type * as ns is the same binding in the type lane.
  const typed = only(run({ "app.mts": 'export type * as ns from "./dep.js";\n', "dep.ts": X }).bindings);
  assert.deepEqual([typed.typeOnly, typed.virtual.state, typed.status, typed.relation], [true, "namespace-export", "verified", "module"]);
  // An omitted target: neither side has a module, and no module is claimed.
  const gone = only(run({ "app.mts": 'export * as ns from "./gone.js";\n' }).bindings);
  assert.deepEqual([gone.native.state, gone.virtual, gone.status, gone.reason], ["module-missing", { state: "edge-unresolved" }, "missing", "native-module-missing"]);
  // A string name stays opaque for the virtual map (D103): native only, with its range and reason.
  const quoted = 'export * as "n s" from "./dep.js";\n';
  const opaque = run({ "app.mts": quoted, "dep.ts": X });
  assert.deepEqual(opaque.bindings, []);
  const n = only(opaque.nativeOnly);
  assert.deepEqual([n.name, n.binding, n.at, n.virtual.state, n.status, n.reason], ["n s", "namespace-reexport", at(quoted, '* as "n s"'), "unsupported", "unverified", "virtual-unsupported"]);
});

test("an overloaded function verifies against its implementation only; every native declaration stays listed", () => {
  const sig1 = "export function f(x: number): number", sig2 = "export function f(x: string): string";
  const impl = "export function f(x: number | string): number | string {\n  return x\n}";
  const dep = `${sig1}\n${sig2}\n${impl}\n`;
  const r = run({ "app.mts": 'import { f } from "./dep.js"\n', "dep.ts": dep });
  const b = only(r.bindings);
  const span = part => ({ file: "dep.ts", start: dep.indexOf(part), end: dep.indexOf(part) + part.length });
  // The compiler's symbol has three declarations, in source order.
  assert.deepEqual(b.native.declarations, [span(sig1), span(sig2), span(impl)]);
  // The virtual link is the implementation (D111); exactly that one is matched.
  assert.deepEqual(b.virtual.declaration, { ...span(impl), path: "/body/2" });
  assert.deepEqual([b.status, b.relation, b.matched], ["verified", "exact", span(impl)]);
  assert.ok(b.native.declarations.some(d => d.start !== b.matched.start), "the signatures are listed, not claimed equal");
});

test("a native diagnostic with a file but no start keeps its file and gets no invented position", () => {
  const sf = ts.createSourceFile("/project/a.ts", "export const a = 1\n", ts.ScriptTarget.ES2022, true);
  const base = { code: 9999, category: ts.DiagnosticCategory.Error, messageText: "synthetic", length: undefined };
  assert.deepEqual(nativeDiagnostic({ ...base, file: sf, start: undefined }), { file: "a.ts", code: 9999, category: "error", message: "synthetic" });
  assert.deepEqual(nativeDiagnostic({ ...base, file: undefined, start: undefined }), { file: null, code: 9999, category: "error", message: "synthetic" });
  assert.deepEqual(nativeDiagnostic({ ...base, file: sf, start: 7, length: 5 }),
    { file: "a.ts", code: 9999, category: "error", message: "synthetic", text: "const", start: 7, end: 12, line: 1, column: 8 });
});

test("entry and constrained options pass through without changing the virtual result", () => {
  const files = { "app.mts": app("./dep.js"), "dep.ts": DEP };
  const r = compareNativeImports({ files, entry: "app.mts", compiler: { ...NODENEXT, strict: false, verbatimModuleSyntax: true, target: "ES2022", lib: ["lib.es2022.d.ts"] } });
  assert.deepEqual(r.virtual, resolveProject({ files, entry: "app.mts" }));
  assert.deepEqual(r.virtual.reachable, ["app.mts", "dep.ts"]);
  assert.deepEqual([r.compiler.strict, r.compiler.verbatimModuleSyntax], [false, true]);
  // verbatimModuleSyntax: ESM syntax in a CommonJS-format file is a native
  // diagnostic of dep.ts; it is reported, and the graph evidence stays separate.
  assert.ok(r.diagnostics.some(d => d.file === "dep.ts"), JSON.stringify(r.diagnostics));
  assert.deepEqual([only(r.edges).status, only(r.bindings).status], ["verified", "verified"]);
});
