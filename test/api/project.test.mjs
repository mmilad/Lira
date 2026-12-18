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

test("an import through an opaque re-export is unverified, not missing", () => {
  const p = resolveTs({ entry: "c.ts", files: {
    "a.ts": "export function f(): number { return 1 }\n",
    "b.ts": 'export { f } from "./a"\n',
    "c.ts": 'import { f } from "./b"\n',
  } });
  assert.equal(p.ok, true);
  assert.deepEqual(codes(p), ["b.ts unsupported-import", "c.ts import-unverified"]);
  const unverified = p.issues.find(i => i.code === "import-unverified");
  assert.deepEqual([unverified.blocking, unverified.path, unverified.to, unverified.opaque], [false, "/body/0/items/0", "b.ts", ["/body/0"]]);
  assert.ok(!p.issues.some(i => i.code === "import-not-exported"));
  assert.deepEqual(p.links, []);
  assert.deepEqual(p.edges.map(e => [e.from, e.status]), [["b.ts", "opaque"], ["c.ts", "resolved"]]);
});

test("export * and exported declarations kept as opaque text also leave imports unverified", () => {
  const p = resolveTs({ files: {
    "a.ts": "export function f(): number { return 1 }\n",
    "star.ts": 'export * from "./a"\n',
    "decl.ts": "export async function g(): Note { return null }\n",
    "use.ts": 'import { f } from "./star"\nimport { g } from "./decl"\n',
  } });
  assert.equal(p.ok, true);
  assert.deepEqual(p.issues.filter(i => i.file === "use.ts").map(i => [i.code, i.path, i.blocking]),
    [["import-unverified", "/body/0/items/0", false], ["import-unverified", "/body/1/items/0", false]]);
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

test("a module can re-export a name it imported", () => {
  const p = resolveTs({ files: {
    "index.ts": 'import { twice } from "./math"\nexport { twice }\n',
    "math.ts": "export function twice(x: number): number { return x * 2 }\n",
  } });
  assert.deepEqual(p.issues, []);
  assert.deepEqual(p.modules.find(m => m.file === "index.ts").exports, [{ name: "twice", path: "/body/0/items/0" }]);
  assert.deepEqual(p.links, [{ from: "index.ts", at: "/body/0/items/0", name: "twice", to: "math.ts", binding: "export", imported: "twice", declaration: "/body/0" }]);
});
