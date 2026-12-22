// LIRA-28: imports between the files of an explicit file map.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolveProject } from "@mmilad/lira";
import { resolveProject as resolveTs } from "@mmilad/lira/typescript";

const app = name => {
  const dir = new URL(`../lira_scripts/shared/${name}/`, import.meta.url);
  return Object.fromEntries(readdirSync(dir).filter(f => f.endsWith(".lira")).sort()
    .map(f => [`${name}/${f}`, readFileSync(new URL(f, dir), "utf8")]));
};
const codes = p => p.issues.map(i => `${i.file} ${i.code}`);

for (const name of ["notes_app", "api_service"]) {
  test(`trusted app ${name} resolves every import from its entry`, () => {
    const files = app(name);
    const p = resolveProject({ files, entry: `${name}/main.lira` });
    assert.deepEqual(p.issues, []);
    assert.equal(p.ok, true);
    assert.deepEqual(p.reachable, Object.keys(files).sort());
    assert.ok(p.edges.length > 0 && p.edges.every(e => e.status === "resolved"));
    for (const link of p.links) {
      const target = p.modules.find(m => m.file === link.to);
      const node = link.declaration.split("/").slice(1).reduce((v, k) => v[k], target.ir);
      assert.equal(node.name, link.imported);
    }
  });
}

test("missing files, leaving the map, unexported names and a missing entry are located errors", () => {
  const p = resolveProject({ entry: "main.lira", files: {
    "src/a.lira": 'module a\nimport Gone from "./gone"\nimport Up from "../../up"\nimport Hidden from "./b"\n',
    "src/b.lira": "module b\ndefine function Hidden() -> number\n  return 1\n",
  } });
  assert.equal(p.ok, false);
  assert.deepEqual(codes(p), ["main.lira missing-entry", "src/a.lira import-missing", "src/a.lira import-outside-project", "src/a.lira import-not-exported"]);
  assert.equal(p.issues.find(i => i.code === "import-not-exported").path, "/body/2/items/0");
  assert.deepEqual(p.edges.map(e => e.status), ["missing", "outside", "resolved"]);
});

test("duplicate exports and cycles are reported; packages stay external", () => {
  const p = resolveTs({ files: {
    "a.ts": 'import { b } from "./b"\nimport ts from "typescript"\nexport function a(): number { return 1 }\nexport { a as b }\nexport { a as b }\n',
    "b.ts": 'import { a } from "./a"\nexport function b(): number { return 2 }\n',
  } });
  assert.deepEqual(codes(p), ["a.ts import-cycle", "a.ts unsupported-import", "a.ts duplicate-export"]);
  assert.equal(p.issues.find(i => i.code === "import-cycle").blocking, false);
  assert.deepEqual(p.issues.find(i => i.code === "import-cycle").cycle, ["a.ts", "b.ts"]);
  assert.deepEqual(p.edges.map(e => [e.from, e.status]), [["a.ts", "resolved"], ["a.ts", "opaque"], ["b.ts", "resolved"]]);
});

test("project paths must stay inside the map and nothing is read from disk", () => {
  const p = resolveProject({ files: { "../x.lira": "module x\n", "/abs.lira": "module y\n", "ok.lira": 'module ok\nimport X from "./package.json"\n' } });
  assert.deepEqual(codes(p), ["../x.lira invalid-project-path", "/abs.lira invalid-project-path", "ok.lira import-missing"]);
  assert.throws(() => resolveProject({ files: [] }), TypeError);
  assert.deepEqual(codes(resolveProject({ files: { "a.ts": "export const a = 1\n" } })), ["a.ts unsupported-project-file"]);
});

// LIRA-103: static named re-exports are modeled (they were opaque before);
// export * is modeled since LIRA-104 and export * as ns since LIRA-105.
test("an import through a named re-export links the re-export and its origin", () => {
  const p = resolveTs({ entry: "c.ts", files: {
    "a.ts": "export function f(): number { return 1 }\n",
    "b.ts": 'export { f } from "./a"\n',
    "c.ts": 'import { f } from "./b"\n',
  } });
  assert.equal(p.ok, true);
  assert.deepEqual(p.issues, []);
  assert.deepEqual(p.links, [
    { from: "b.ts", at: "/body/0/items/0", name: "f", to: "a.ts", binding: "reexport", imported: "f", declaration: "/body/0" },
    { from: "c.ts", at: "/body/0/items/0", name: "f", to: "b.ts", binding: "export", imported: "f", declaration: "/body/0/items/0",
      origin: { file: "a.ts", declaration: "/body/0", name: "f" }, via: [{ file: "b.ts", path: "/body/0/items/0" }] },
  ]);
  assert.deepEqual(p.edges.map(e => [e.from, e.status, e.to]), [["b.ts", "resolved", "a.ts"], ["c.ts", "resolved", "b.ts"]]);
  assert.deepEqual(p.reachable, ["a.ts", "b.ts", "c.ts"]);
});

// LIRA-104: export * is modeled (it was opaque before); its import links the origin.
test("export * links its origin; exported declarations kept as opaque text leave imports unverified", () => {
  const p = resolveTs({ files: {
    "a.ts": "export function f(): number { return 1 }\n",
    "star.ts": 'export * from "./a"\n',
    "decl.ts": "export async function g(): Note { return null }\n",
    "use.ts": 'import { f } from "./star"\nimport { g } from "./decl"\n',
  } });
  assert.equal(p.ok, true);
  assert.deepEqual(p.issues.filter(i => i.file === "use.ts").map(i => [i.code, i.path, i.blocking]),
    [["import-unverified", "/body/1/items/0", false]]);
  assert.deepEqual(p.links.find(l => l.from === "use.ts" && l.name === "f"), { from: "use.ts", at: "/body/0/items/0", name: "f", to: "star.ts",
    binding: "export", imported: "f", declaration: "/body/0", origin: { file: "a.ts", declaration: "/body/0", name: "f" }, via: [{ file: "star.ts", path: "/body/0" }] });
});

test("a genuinely missing export stays blocking next to unrelated opaque code", () => {
  const p = resolveTs({ files: {
    "b.ts": 'import d from "x"\nexport default 1\nasync function h(): Note { return null }\nexport function k(): number { return 1 }\n',
    "c.ts": 'import { f } from "./b"\n',
  } });
  assert.equal(p.ok, false);
  // Opaque imports and non-exported declarations add no names; export default adds only `default`.
  assert.deepEqual(p.issues.filter(i => i.file === "c.ts").map(i => [i.code, i.path, i.blocking]),
    [["import-not-exported", "/body/0/items/0", true]]);
});

const fileIssues = (p, file) => p.issues.filter(i => i.file === file).map(i => [i.code, i.path, i.blocking]);

test("an aliased re-export provides only its exported name", () => {
  const p = resolveTs({ entry: "c.ts", files: {
    "a.ts": "export function f(): number { return 1 }\n",
    "b.ts": 'export { f as g } from "./a"\n',
    "c.ts": 'import { g, f, missing } from "./b"\n',
  } });
  assert.equal(p.ok, false);
  assert.deepEqual(fileIssues(p, "c.ts"), [
    ["import-not-exported", "/body/0/items/1", true],
    ["import-not-exported", "/body/0/items/2", true],
  ]);
  assert.deepEqual(fileIssues(p, "b.ts"), []);
  assert.deepEqual(p.edges.map(e => [e.from, e.status]), [["b.ts", "resolved"], ["c.ts", "resolved"]]);
  assert.deepEqual(p.links.map(l => [l.from, l.name, l.imported, l.binding, l.declaration, l.origin ?? null]), [
    ["b.ts", "g", "f", "reexport", "/body/0", null],
    ["c.ts", "g", "g", "export", "/body/0/items/0", { file: "a.ts", declaration: "/body/0", name: "f" }],
  ]);
});

test("finite re-export lists, type specifiers and namespace re-exports name exactly what they export", () => {
  const p = resolveTs({ files: {
    "a.ts": "export function f(): number { return 1 }\nexport interface T { x: number }\n",
    "b.ts": 'export { f, /* note */ f as h, // why\n  type T as U, } from "./a"\nexport * as ns from "./a"\nexport {} from "./a"\n',
    "c.ts": 'import { f, h, U, ns, T, g } from "./b"\n',
  } });
  assert.equal(p.ok, false);
  // f and h are linked through b; U is a type-only re-export (no value
  // binding); LIRA-105: ns is the namespace of a.ts, defined by b's
  // export * as ns (it does not flatten T into b).
  assert.deepEqual(fileIssues(p, "c.ts"), [
    ["import-type-as-value", "/body/0/items/2", false],
    ["import-not-exported", "/body/0/items/4", true],
    ["import-not-exported", "/body/0/items/5", true],
  ]);
  assert.deepEqual(p.issues.filter(i => i.code === "import-unverified"), []);
  // The empty export {} from stays opaque.
  assert.deepEqual(fileIssues(p, "b.ts"), [["unsupported-import", "/body/2", false]]);
  assert.deepEqual(p.links.map(l => [l.from, l.name, l.lane ?? "value", l.origin?.declaration ?? l.declaration, l.namespaceModule ?? null]), [
    ["b.ts", "f", "value", "/body/0", null], ["b.ts", "h", "value", "/body/0", null], ["b.ts", "U", "type", "/body/1", null],
    ["c.ts", "f", "value", "/body/0", null], ["c.ts", "h", "value", "/body/0", null], ["c.ts", "ns", "value", "/body/1", "a.ts"],
  ]);
});

test("export * of a known module provides exactly its names but default", () => {
  const p = resolveTs({ files: {
    "a.ts": "export function f(): number { return 1 }\nexport default 1\n",
    "star.ts": 'export * from "./a"\n',
    "use.ts": 'import { anything, default as d, f } from "./star"\n',
  } });
  assert.equal(p.ok, false);
  assert.deepEqual(fileIssues(p, "use.ts"), [
    ["import-not-exported", "/body/0/items/0", true],
    ["import-not-exported", "/body/0/items/1", true],
  ]);
  assert.deepEqual(p.links.map(l => [l.from, l.name, l.origin?.declaration]), [["use.ts", "f", "/body/0"]]);
});

test("export default separated by comments still provides only default", () => {
  const p = resolveTs({ files: {
    "block.ts": "export /* the value */ default 1\nexport function k(): number { return 1 }\n",
    "line.ts": "export // the value\n  default 2\n",
    "use.ts": 'import { f, default as d } from "./block"\nimport { g, default as e } from "./line"\n',
  } });
  assert.equal(p.ok, false);
  assert.deepEqual(fileIssues(p, "use.ts"), [
    ["import-not-exported", "/body/0/items/0", true],
    ["import-unverified", "/body/0/items/1", false],
    ["import-not-exported", "/body/1/items/0", true],
    ["import-unverified", "/body/1/items/1", false],
  ]);
});

test("a module can re-export a name it imported", () => {
  const p = resolveTs({ files: {
    "index.ts": 'import { twice } from "./math"\nexport { twice }\n',
    "math.ts": "export function twice(x: number): number { return x * 2 }\n",
  } });
  assert.deepEqual(p.issues, []);
  assert.deepEqual(p.modules.find(m => m.file === "index.ts").exports, [{ name: "twice", path: "/body/0/items/0" }]);
  assert.deepEqual(p.links, [{ from: "index.ts", at: "/body/0/items/0", name: "twice", to: "math.ts", binding: "export", imported: "twice", declaration: "/body/0" }]);
});
