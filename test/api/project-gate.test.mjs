// LIRA-100: frozen TypeScript project gate. Offline: the loader is mocked,
// nothing is fetched and no fixture source is executed. Real slices are
// measured by `node tools/ts_project_gate.mjs` after a pinned fetch.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { baselineSummary, checkManifest, compileProject, fetchSlice, gitBlobSha, loadSlice, measureProject, measureSlice, nativeEvidenceSummary, rawUrl }
  from "../../tools/ts_project_gate.mjs";

const MANIFEST = JSON.parse(readFileSync(new URL("../frozen/typescript-slices.json", import.meta.url), "utf8"));
const MAIN = "import { id } from './is.js'\nimport type { Options } from './types.js'\nimport { gone } from './gone.js'\n" +
  "export function run(x: number): number {\n  return id(x)\n}\n";
const FILES = {
  "lib/is.ts": "export function id(x: number): number {\n  return x\n}\n",
  "lib/main.ts": MAIN,
  "lib/types.ts": "export interface Options {\n  a: number\n}\n",
};
const OMITTED = [
  { from: "lib/main.ts", specifier: "./gone.js", reason: "fixture: intentionally not supplied" },
  { from: "lib/is.ts", specifier: "./never.js", reason: "fixture: stale entry" },
];
const bytesOf = files => Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v, "utf8")]));
const fixtureSlice = (pins = {}) => ({
  id: "fixture", repository: "example/fixture", commit: "0".repeat(40),
  license: { spdx: "MIT", path: "LICENSE", gitBlob: null }, compiler: { packageType: "module", lib: ["lib.es2022.d.ts"] },
  files: Object.keys(FILES).map(p => ({ path: p, gitBlob: pins[p] ?? null, bytes: null, sha256: null })), omitted: OMITTED,
});

test("the frozen manifest pins three MIT slices by exact commit, blob, size and SHA-256", () => {
  checkManifest(MANIFEST);
  for (const f of MANIFEST.slices.flatMap(s => s.files)) {
    assert.match(f.gitBlob, /^[0-9a-f]{40}$/, f.path);
    assert.match(f.sha256, /^[0-9a-f]{64}$/, f.path);
    assert.ok(Number.isInteger(f.bytes) && f.bytes > 0, f.path);
  }
  for (const s of MANIFEST.slices) assert.match(s.license.gitBlob, /^[0-9a-f]{40}$/, s.id);
  assert.deepEqual(MANIFEST.slices.map(s => [s.id, s.repository, s.commit, s.license.spdx]), [
    ["ky-merge", "sindresorhus/ky", "3ba40cc6333cf1847c02c51744e22ab7c04407f5", "MIT"],
    ["immer-common", "immerjs/immer", "e2d222bd4fb26abded04075c936290715e9ee335", "MIT"],
    ["vscode-arrays", "microsoft/vscode", "912bb683695358a54ae0c670461738984cbb5b95", "MIT"],
  ]);
  assert.deepEqual(MANIFEST.slices.flatMap(s => s.files.map(f => f.path)), [
    "source/utils/merge.ts", "source/utils/is.ts", "src/utils/common.ts", "src/internal.ts",
    "src/vs/base/common/arrays.ts", "src/vs/base/common/arraysFind.ts",
  ]);
  assert.equal(rawUrl(MANIFEST.slices[0], "source/utils/is.ts"),
    "https://raw.githubusercontent.com/sindresorhus/ky/3ba40cc6333cf1847c02c51744e22ab7c04407f5/source/utils/is.ts");
  for (const bad of [{ ...MANIFEST.slices[0], commit: "main" }, { ...MANIFEST.slices[0], files: [{ path: "../x.ts", gitBlob: null }] }]) {
    assert.throws(() => checkManifest({ version: 1, slices: [bad] }), /Invalid manifest/);
  }
});

test("git blob SHA-1 matches git's object hash", () => {
  assert.equal(gitBlobSha(Buffer.alloc(0)), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
  assert.equal(gitBlobSha(Buffer.from("hello\n")), "ce013625030ba8dba906f756967f9e9ca394464a");
});

test("fetch uses only exact-commit URLs through the injected loader and reports blob hashes", async () => {
  const bytes = { ...bytesOf(FILES), LICENSE: Buffer.from("MIT\n") };
  const urls = [];
  const fetched = await fetchSlice(fixtureSlice(), { fetchBytes: async url => { urls.push(url); return bytes[url.split("/").slice(6).join("/")]; } });
  assert.deepEqual(urls, ["LICENSE", ...Object.keys(FILES)].map(p => `https://raw.githubusercontent.com/example/fixture/${"0".repeat(40)}/${p}`));
  assert.deepEqual(fetched.map(f => [f.path, f.status, f.gitBlob]), ["LICENSE", ...Object.keys(FILES)].map(p => [p, "unpinned", gitBlobSha(bytes[p])]));
});

test("unpinned, missing and mismatched sources are refused", () => {
  const bytes = bytesOf(FILES), read = p => bytes[p];
  assert.equal(loadSlice(fixtureSlice(), read).files, null);
  assert.equal(loadSlice(fixtureSlice(), read).files, null);
  const pins = Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, gitBlobSha(v)]));
  const ok = loadSlice(fixtureSlice(pins), read);
  assert.deepEqual(ok.verification.map(v => v.status), ["verified", "verified", "verified"]);
  assert.deepEqual(ok.files, FILES);
  const wrong = loadSlice(fixtureSlice({ ...pins, "lib/is.ts": "f".repeat(40) }), read);
  assert.equal(wrong.files, null);
  assert.deepEqual(wrong.refused.map(v => [v.path, v.status]), [["lib/is.ts", "mismatch"]]);
  assert.equal(measureSlice(fixtureSlice(), read).status, "unverified");
  // A recorded byte count or SHA-256 must match as well.
  for (const extra of [{ bytes: 1 }, { sha256: "0".repeat(64) }]) {
    const slice = fixtureSlice(pins);
    Object.assign(slice.files[0], extra);
    assert.deepEqual(loadSlice(slice, read).refused.map(v => v.status), ["mismatch"], JSON.stringify(extra));
  }
});

test("the read-only compiler sees only the file map and reports exact project diagnostics", () => {
  const { diagnostics } = compileProject(FILES);
  const start = MAIN.indexOf("'./gone.js'");
  assert.deepEqual(diagnostics.map(({ raw, canonical, ...d }) => d), [{ file: "lib/main.ts", code: 2307,
    message: "Cannot find module './gone.js' or its corresponding type declarations.", text: "'./gone.js'",
    start, end: start + 11, line: 3, column: 22 }]);
  // No implicit lookup: a package and a file outside the map stay unresolved.
  const outside = compileProject({ "a.ts": "import { x } from 'typescript'\nimport { y } from '../outside.js'\nexport const z: number = 1\n" });
  assert.deepEqual(outside.diagnostics.map(d => [d.code, d.text]), [[2307, "'typescript'"], [2307, "'../outside.js'"]]);
});

test("project measurement separates diagnostics, graph, bindings, omissions and coverage", () => {
  const m = measureProject(FILES, { omitted: OMITTED });
  // LIRA-137: the same original module token now keeps both identities.
  assert.deepEqual(m.diagnostics.substituted, []);
  assert.deepEqual([m.diagnostics.original.count, m.diagnostics.original.byCode], [1, { 2307: 1 }]);
  const original=m.diagnostics.original.diagnostics[0], generated=m.diagnostics.generated.diagnostics[0];
  assert.deepEqual([m.diagnostics.generated.count, generated.text], [1, "'./gone.js'"]);
  assert.deepEqual([original.file, original.text, original.start], ["lib/main.ts", "'./gone.js'", MAIN.indexOf("'./gone.js'")]);
  assert.deepEqual([generated.file, generated.code, generated.message, generated.text, generated.end-generated.start], [original.file, original.code, original.message, original.text, original.end-original.start]);
  assert.deepEqual(m.diagnostics.raw, { status: "equal" });
  assert.deepEqual(m.diagnostics.canonical, { status: "equal" });
  assert.deepEqual(m.graphRoundTrip, { status: "equal", comparedMapsEqual: true, substituted: [] });
  // Graph parity with the compiler's own resolution.
  assert.deepEqual(m.graph.edges.map(e => [e.from, e.specifier, e.typeOnly, e.native, e.lira.status, e.lira.to, e.parity]), [
    ["lib/main.ts", "./is.js", false, "lib/is.ts", "resolved", "lib/is.ts", "equal"],
    // LIRA-102: the whole-clause type import is modeled and resolved.
    ["lib/main.ts", "./types.js", true, "lib/types.ts", "resolved", "lib/types.ts", "equal"],
    ["lib/main.ts", "./gone.js", false, null, "missing", null, "equal-unresolved"],
  ]);
  assert.deepEqual(m.graph.edges.map(e => MAIN.slice(e.start, e.end)), MAIN.split("\n").slice(0, 3));
  // Bindings: Lira's declaration span is the compiler's declaration span,
  // in the value lane and in the type lane.
  const fnEnd = FILES["lib/is.ts"].indexOf("}") + 1, ifaceEnd = FILES["lib/types.ts"].lastIndexOf("}") + 1;
  const optionsAt = MAIN.indexOf("Options");
  assert.deepEqual(m.graph.bindings, [
    { from: "lib/main.ts", name: "id", imported: "id", at: { start: 9, end: 11 }, lira: { file: "lib/is.ts", start: 0, end: fnEnd },
      native: [{ file: "lib/is.ts", start: 0, end: fnEnd }], parity: "exact" },
    { from: "lib/main.ts", name: "Options", imported: "Options", at: { start: optionsAt, end: optionsAt + 7 },
      lira: { file: "lib/types.ts", start: 0, end: ifaceEnd }, native: [{ file: "lib/types.ts", start: 0, end: ifaceEnd }], parity: "exact",
      lane: "type", meaning: "type" },
  ]);
  assert.deepEqual(m.graph.nativeOnly.map(b => [b.name, b.typeOnly]), [["gone", false]]);
  assert.deepEqual(m.graph.lira.missing.map(i => [i.file, i.path]), [["lib/main.ts", "/body/2"]]);
  assert.deepEqual(m.graph.lira.unsupported, []);
  assert.deepEqual([m.graph.lira.unverified, m.graph.lira.notExported, m.graph.lira.ambiguous.count], [[], [], null]);
  // Omissions: listed, unlisted and stale entries are separate.
  assert.deepEqual(m.graph.omitted.supplied, Object.keys(FILES));
  assert.deepEqual(m.graph.omitted.intentional.map(o => o.specifier), ["./gone.js"]);
  assert.deepEqual(m.graph.omitted.unexpected, []);
  assert.deepEqual(m.graph.omitted.stale.map(o => o.specifier), ["./never.js"]);
  assert.deepEqual(measureProject(FILES).graph.omitted.unexpected.map(o => [o.from, o.specifier]), [["lib/main.ts", "./gone.js"]]);
  // Coverage: file status and per-category counts.
  assert.ok(m.coverage.files.modeled.includes("lib/is.ts"));
  assert.ok(m.coverage.files.modeled.includes("lib/main.ts"));
  assert.deepEqual(m.coverage.files.refused, []);
  const main = m.files.find(f => f.file === "lib/main.ts");
  assert.equal(main.roundTrip, "equal");
  assert.equal(main.categories.declaration.opaque, 0);
  assert.ok(!m.coverage.topOpaque.some(f => f.family === "declaration ts.syntax.ImportDeclaration"));
  const is = m.files.find(f => f.file === "lib/is.ts");
  assert.deepEqual([is.status, is.nativeAst, is.categories.expression.opaque, is.categories.type.opaque], ["modeled", "equal", 0, 0]);
});

test("LIRA-117: native evidence is measured separately from graph stability under the same caps", () => {
  const m = measureProject(FILES, { omitted: OMITTED });
  const n = m.nativeEvidence;
  assert.equal(n.status, "measured");
  // graphRoundTrip says only that the virtual graph survives regeneration.
  assert.deepEqual(m.graphRoundTrip, { status: "equal", comparedMapsEqual: true, substituted: [] });
  // The same compiler caps give the same native diagnostics as the gate's own project compile.
  assert.deepEqual(n.diagnostics.map(d => [d.file, d.code, d.start, d.end]), m.diagnostics.original.diagnostics.map(d => [d.file, d.code, d.start, d.end]));
  assert.deepEqual(n.edges.map(e => [e.specifier, e.native.status, e.native.file ?? null, e.native.format ?? null, e.virtual.to, e.status, e.reason]), [
    ["./is.js", "resolved", "lib/is.ts", "esm", "lib/is.ts", "verified", null],
    ["./types.js", "resolved", "lib/types.ts", "esm", "lib/types.ts", "verified", null],
    ["./gone.js", "missing", null, null, null, "missing", "native-module-missing"],
  ]);
  const fnEnd = FILES["lib/is.ts"].indexOf("}") + 1, ifaceEnd = FILES["lib/types.ts"].lastIndexOf("}") + 1;
  assert.deepEqual(n.bindings.map(b => [b.name, b.native.declarations, b.virtual.state, b.status, b.reason, b.relation ?? null]), [
    ["id", [{ file: "lib/is.ts", start: 0, end: fnEnd }], "linked", "verified", null, "exact"],
    ["Options", [{ file: "lib/types.ts", start: 0, end: ifaceEnd }], "linked", "verified", null, "exact"],
    ["gone", [], "edge-unresolved", "missing", "native-module-missing", null],
  ]);
  assert.deepEqual(n.omissions.map(o => [o.from, o.specifier, o.diagnostics]), [["lib/main.ts", "./gone.js", [2307]]]);
  assert.equal(n.virtual, undefined, "the report does not repeat the virtual project");
  // The recordable summary is separate from the frozen baseline summary, which is unchanged.
  const summary = nativeEvidenceSummary(m);
  assert.deepEqual(summary.counts.edges, { verified: 2, mismatch: 0, missing: 1, unverified: 0 });
  assert.deepEqual(summary.edges[2], ["lib/main.ts", "./gone.js", "missing", null, "missing", null, "missing", "native-module-missing"]);
  const report = { commit: "0".repeat(40), ...m };
  assert.deepEqual(Object.keys(baselineSummary(report)), ["commit", "fileStatus", "categories", "topOpaque", "diagnosticParity", "graphParity", "bindings", "unresolved"]);
  // A CommonJS package type changes the native format, not the virtual map.
  const cjs = measureProject(FILES, { compiler: { packageType: "commonjs" } }).nativeEvidence;
  assert.deepEqual(cjs.edges.map(e => [e.native.format ?? null, e.native.mode, e.status]), [["cjs", "cjs", "verified"], ["cjs", "cjs", "verified"], [null, "cjs", "missing"]]);
});

test("a refused file is reported and its original text stands in for it in the generated project", () => {
  const files = { "a.ts": "// @ts-nocheck\nexport function f(): number {\n  return 1\n}\n" };
  const m = measureProject(files);
  assert.deepEqual(m.coverage.files.refused, ["a.ts"]);
  assert.deepEqual(m.diagnostics.substituted, ["a.ts"]);
  assert.equal(m.files[0].errors[0].kind, "SingleLineCommentTrivia");
});

test("frozen cache writes only verified bytes and rejects unsafe cache ids", async () => {
  const bytes = { ...bytesOf(FILES), LICENSE: Buffer.from("MIT\n") };
  const expected = Object.fromEntries(Object.entries(bytes).map(([name, data]) => [name, gitBlobSha(data)]));
  const slice = fixtureSlice({ ...expected, "lib/is.ts": "f".repeat(40) });
  slice.license.gitBlob = expected.LICENSE;
  const written = [];
  const fetched = await fetchSlice(slice, {
    fetchBytes: async url => bytes[url.split("/").slice(6).join("/")],
    write: name => written.push(name),
  });
  assert.equal(fetched.find(x => x.path === "lib/is.ts").status, "mismatch");
  assert.deepEqual(written, ["LICENSE", "lib/main.ts", "lib/types.ts"]);
  assert.throws(() => checkManifest({ version: 1, slices: [{ ...MANIFEST.slices[0], id: "../escape" }] }), /unique lowercase slugs/);
});

test("recorded real baseline retains known coverage gaps, not just passes", () => {
  const baseline = JSON.parse(readFileSync(new URL("../frozen/typescript-baseline.json", import.meta.url), "utf8"));
  assert.equal(baseline.version, 1);
  assert.deepEqual(Object.keys(baseline.slices), MANIFEST.slices.map(s => s.id));
  const files = Object.values(baseline.slices).flatMap(s => s.fileStatus);
  assert.equal(files.length, 6);
  // LIRA-104: Immer's src/internal.ts is eleven `export * from` lines, now modeled.
  // LIRA-152 recovers the last VS Code namespace. Only the directive-preserved
  // Immer common.ts remains partly opaque; keep the exact remaining file.
  assert.deepEqual(files.filter(([,status]) => status === "opaque").map(([file])=>file),["src/utils/common.ts"]);
  assert.deepEqual(baseline.slices["vscode-arrays"].fileStatus.find(([file])=>file==="src/vs/base/common/arrays.ts").slice(0,2),["src/vs/base/common/arrays.ts","modeled"]);
  assert.equal(baseline.slices["vscode-arrays"].categories.declaration.opaque,0);
  assert.deepEqual(baseline.slices["vscode-arrays"].topOpaque,[]);
  assert.deepEqual(baseline.slices["vscode-arrays"].fileStatus.find(([file])=>file==="src/vs/base/common/arraysFind.ts").slice(0,2),["src/vs/base/common/arraysFind.ts","modeled"]);
  assert.deepEqual(baseline.slices["ky-merge"].fileStatus.find(([file])=>file==="source/utils/is.ts").slice(0,2),["source/utils/is.ts","modeled"]);
  assert.deepEqual(baseline.slices["immer-common"].fileStatus.find(([file]) => file === "src/internal.ts").slice(0, 2), ["src/internal.ts", "modeled"]);
  assert.equal(files.filter(([, ,roundTrip]) => roundTrip === "equal").length, 6);
  assert.deepEqual(baseline.slices["vscode-arrays"].graphParity, {
    status: "equal", comparedMapsEqual: true, substituted: [],
  });
  // One star resolves to the supplied src/utils/common.ts; the ten omitted
  // siblings stay missing, so every import through the barrel stays
  // unverified and no binding is fabricated.
  assert.equal(baseline.slices["immer-common"].unresolved.unverified, 11);
  assert.equal(baseline.slices["immer-common"].unresolved.unsupported, 0);
  assert.equal(baseline.slices["immer-common"].unresolved.missing, 10);
  assert.equal(baseline.slices["immer-common"].unresolved.intentional, 10);
  assert.deepEqual(baseline.slices["immer-common"].bindings, []);
  assert.equal(baseline.slices["ky-merge"].unresolved.unsupported, 0);
  assert.equal(baseline.slices["ky-merge"].unresolved.missing, 2);
});
