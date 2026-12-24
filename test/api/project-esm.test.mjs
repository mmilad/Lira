// LIRA-96: TypeScript ESM imports name the emitted file (`./is.js`) of an
// explicit `.ts` source. resolveProject maps such a specifier to exactly that
// source of the file map, never to a file with an appended extension, and
// reads nothing outside the map.
import test from "node:test";
import assert from "node:assert/strict";
import { resolveProject as resolveLira } from "@mmilad/lira";
import { resolveProject } from "@mmilad/lira/typescript";

const MAIN = "import { id } from './is.js'\nexport const run = (x: number) => id(x)\n";
const REAL = "export function id(x: number): number { return x }\n";
// A decoy that also exports id, so a false link would be visible.
const DECOY = "export function id(x: number): number { return -x }\n";
const LINK = { from: "lib/main.ts", at: "/body/0/items/0", name: "id", to: "lib/is.ts", binding: "export", imported: "id", declaration: "/body/0" };
const codes = p => p.issues.map(i => [i.file, i.code, i.path ?? null, i.blocking]);

function linked(files) {
  const p = resolveProject({ entry: "lib/main.ts", files });
  assert.deepEqual(p.issues, []);
  assert.equal(p.ok, true);
  assert.deepEqual(p.edges, [{ from: "lib/main.ts", path: "/body/0", source: "./is.js", status: "resolved", to: "lib/is.ts" }]);
  assert.deepEqual(p.links, [LINK]);
  assert.deepEqual(p.reachable, ["lib/is.ts", "lib/main.ts"]);
  // The declaration path is the exported function in lib/is.ts.
  const target = p.modules.find(m => m.file === "lib/is.ts").ir;
  const node = LINK.declaration.split("/").slice(1).reduce((v, k) => v[k], target);
  assert.deepEqual([node.op, node.kind, node.name, node.modifiers.export], ["define", "function", "id", true]);
  // The call id(x) in main binds to the import item that the project link resolves.
  const main = p.modules.find(m => m.file === "lib/main.ts");
  const uses = main.links.filter(l => l.name === "id");
  assert.ok(uses.length >= 1, JSON.stringify(main.links));
  assert.ok(uses.every(l => l.binding === LINK.at), JSON.stringify(uses));
  return p;
}

function unlinked(files) {
  const p = resolveProject({ entry: "lib/main.ts", files });
  assert.equal(p.ok, false);
  assert.deepEqual(codes(p), [["lib/main.ts", "import-missing", "/body/0", true]]);
  assert.equal(p.issues[0].message, "./is.js is not in the file map (tried lib/is.ts).");
  assert.deepEqual(p.edges, [{ from: "lib/main.ts", path: "/body/0", source: "./is.js", status: "missing" }]);
  assert.deepEqual(p.links, []);
  assert.deepEqual(p.reachable, ["lib/main.ts"]);
  return p;
}

test("a .js specifier links to its explicit .ts source and exported declaration", () => {
  linked({ "lib/main.ts": MAIN, "lib/is.ts": REAL });
});

test("with the real source and a decoy is.js.ts, the import links to the real source only", () => {
  const p = linked({ "lib/main.ts": MAIN, "lib/is.ts": REAL, "lib/is.js.ts": DECOY });
  assert.ok(!p.links.some(l => l.to === "lib/is.js.ts"));
  assert.ok(!p.edges.some(e => e.to === "lib/is.js.ts"));
});

test("a decoy is.js.ts alone is not the source of ./is.js", () => {
  const p = unlinked({ "lib/main.ts": MAIN, "lib/is.js.ts": DECOY });
  assert.ok(p.modules.some(m => m.file === "lib/is.js.ts"));
});

test("without any matching source the import stays missing", () => {
  unlinked({ "lib/main.ts": MAIN });
});

test("a .js file in the map is not read and is not the source of ./is.js", () => {
  const p = resolveProject({ files: { "lib/main.ts": MAIN, "lib/is.js": REAL } });
  assert.deepEqual(codes(p), [
    ["lib/is.js", "unsupported-project-file", null, false],
    ["lib/main.ts", "import-missing", "/body/0", true],
  ]);
  assert.deepEqual(p.links, []);
});

test(".mjs names the .mts source; .mjs.mts and .mjs.ts are not candidates", () => {
  const main = "import { id } from './is.mjs'\nexport const run = (x: number) => id(x)\n";
  const ok = resolveProject({ files: { "lib/main.ts": main, "lib/is.mts": REAL, "lib/is.mjs.mts": DECOY, "lib/is.ts": DECOY } });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.links, [{ ...LINK, to: "lib/is.mts" }]);
  const missing = resolveProject({ files: { "lib/main.ts": main, "lib/is.mjs.mts": DECOY, "lib/is.mjs.ts": DECOY } });
  assert.deepEqual(codes(missing), [["lib/main.ts", "import-missing", "/body/0", true]]);
  assert.match(missing.issues[0].message, /\(tried lib\/is\.mts\)\.$/);
  assert.deepEqual(missing.links, []);
});

test("explicit and extensionless relative imports resolve as before", () => {
  const use = source => `import { id } from '${source}'\nexport const run = (x: number) => id(x)\n`;
  const cases = [
    ["./is.ts", { "lib/is.ts": REAL }, "lib/is.ts"],
    ["./is.mts", { "lib/is.mts": REAL }, "lib/is.mts"],
    ["./is", { "lib/is.ts": REAL }, "lib/is.ts"],
    ["./is", { "lib/is.mts": REAL }, "lib/is.mts"],
    // A dotted name without a JavaScript extension still gets an extension appended.
    ["./is.util", { "lib/is.util.ts": REAL }, "lib/is.util.ts"],
    ["../lib/is.js", { "lib/is.ts": REAL }, "lib/is.ts"],
  ];
  for (const [source, extra, to] of cases) {
    const p = resolveProject({ files: { "lib/main.ts": use(source), ...extra } });
    assert.deepEqual(p.issues, [], source);
    assert.deepEqual(p.links, [{ ...LINK, to }], source);
  }
  const missing = resolveProject({ files: { "lib/main.ts": use("./is") } });
  assert.equal(missing.issues[0].message, "./is is not in the file map (tried lib/is.lira, lib/is.ts, lib/is.mts).");
});

test("type-only imports resolve as type edges (LIRA-102); packages and outside paths keep their diagnostics", () => {
  const p = resolveProject({ files: {
    "lib/main.ts": "import type { T } from './types.js'\nimport { x } from 'pkg/index.js'\nimport { y } from '../../up.js'\n",
    "lib/types.ts": "export interface T { x: number }\n",
  } });
  assert.deepEqual(codes(p), [
    ["lib/main.ts", "import-outside-project", "/body/2", true],
  ]);
  assert.deepEqual(p.edges.map(e => [e.source, e.status, e.lane]), [["./types.js", "resolved", "type"], ["pkg/index.js", "external", undefined], ["../../up.js", "outside", undefined]]);
  assert.deepEqual(p.links, [{ from: "lib/main.ts", at: "/body/0/items/0", name: "T", to: "lib/types.ts", binding: "export", imported: "T",
    declaration: "/body/0", lane: "type", meaning: "type" }]);
});

test("the Lira-only entry does not read TypeScript sources for a .js specifier", () => {
  const p = resolveLira({ files: { "a.lira": 'module a\nimport id from "./is.js"\n', "is.ts": REAL } });
  assert.deepEqual(codes(p), [
    ["a.lira", "import-missing", "/body/0", true],
    ["is.ts", "unsupported-project-file", null, false],
  ]);
  assert.deepEqual(p.links, []);
});
