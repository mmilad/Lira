import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { emitPackage } from "../../tools/emit-package.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "lira-pack-emit-"));
  mkdirSync(join(root, "api"));
  mkdirSync(join(root, "tools"));
  writeFileSync(join(root, "LICENSE"), "MIT\n");
  writeFileSync(join(root, "package.json"), JSON.stringify({
    name: "lira-pack-fixture",
    type: "module",
    files: ["api/*.mjs", "api/*.d.mts", "tools/util.mjs"],
  }));
  writeFileSync(join(root, "tools/util.mjs"), "export function id(x) { return x; }\n");
  writeFileSync(join(root, "api/dep.mts"), "export type Id = number;\nexport const n: number = 1;\n");
  writeFileSync(join(root, "api/mod.mts"), [
    'import { n, type Id } from "./dep.mts";',
    'import { id } from "../tools/util.mjs";',
    'export type { Id } from "./dep.mts";',
    "export function twice(x: Id): number { return id(x) * n; }",
    "",
  ].join("\n"));
  return root;
}

test("staged .mjs from .mts rewrites relative .mts specifiers to .mjs", t => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const stage = join(root, ".pack");
  emitPackage({ root, stage });
  const staged = readFileSync(join(stage, "api/mod.mjs"), "utf8");
  assert.match(staged, /from ["']\.\/dep\.mjs["']/);
  assert.doesNotMatch(staged, /from ["']\.\/dep\.mts["']/);
  assert.equal(existsSync(join(stage, "api/mod.mts")), false);
});

test("converted .mts packs generated .d.mts and cannot omit declarations", t => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const stage = join(root, ".pack");
  emitPackage({ root, stage });
  const dts = readFileSync(join(stage, "api/mod.d.mts"), "utf8");
  assert.match(dts, /twice/);
  assert.match(dts, /from ["']\.\/dep\.mjs["']/);
  assert.doesNotMatch(dts, /from ["']\.\/dep\.mts["']/);
  assert.equal(existsSync(join(stage, "api/dep.d.mts")), true);
});

test("broken converted .mts fails pack emit instead of staging silent declarations", t => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "api/mod.mts"), 'export const n: number = "no";\n');
  assert.throws(() => emitPackage({ root, stage: join(root, ".pack") }), /not assignable|Declaration emit failed|TS2322/);
});

test("copied .mjs that imports an .mts sibling packs only .mjs specifiers", t => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "tools/helper.mts"), "export function n(): number { return 1; }\n");
  writeFileSync(join(root, "tools/reader.mjs"), 'import { n } from "./helper.mts";\nexport const value = n();\n');
  writeFileSync(join(root, "package.json"), JSON.stringify({
    name: "lira-pack-fixture",
    type: "module",
    files: ["api/*.mjs", "api/*.d.mts", "tools/*.mjs"],
  }));
  const stage = join(root, ".pack");
  emitPackage({ root, stage });
  const reader = readFileSync(join(stage, "tools/reader.mjs"), "utf8");
  const helper = readFileSync(join(stage, "tools/helper.mjs"), "utf8");
  assert.match(reader, /from ["']\.\/helper\.mjs["']/);
  assert.doesNotMatch(reader, /from ["']\.\/helper\.mts["']/);
  assert.match(helper, /export function n\(\)/);
  assert.equal(existsSync(join(stage, "tools/helper.mts")), false);
  assert.equal(existsSync(join(stage, "tools/reader.mts")), false);
});

test("repository pack emit stages public declarations and no authored .mts", () => {
  assert.deepEqual(readdirSync(join(repo, "api")).filter(name => name.endsWith(".d.mts")), []);
  const stage = emitPackage();
  for (const name of ["index", "plugin", "python", "typescript"]) {
    assert.equal(existsSync(join(stage, "api/" + name + ".d.mts")), true, name);
    assert.equal(existsSync(join(stage, "api/" + name + ".mjs")), true, name);
  }
  const packed = readFileSync(join(stage, "api/index.mts"), "utf8");
  assert.doesNotMatch(packed, /from ["']\.\/[^"']+\.mts["']/);
  const reader = readFileSync(join(stage, "tools/bidirectional/import.mjs"), "utf8");
  assert.match(reader, /from ["']\.\/reader-helpers\.mjs["']/);
  assert.match(reader, /from ["']\.\/reader-bindings\.mjs["']/);
  assert.doesNotMatch(reader, /\.mts["']/);
  assert.equal(existsSync(join(stage, "tools/bidirectional/import.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-bindings.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-bindings.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-helpers.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-helpers.mts")), false);
  const bindings = readFileSync(join(stage, "tools/bidirectional/reader-bindings.mjs"), "utf8");
  assert.match(bindings, /from ["']\.\/reader-types\.mjs["']/);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-types.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-types.mts")), false);
  assert.match(reader, /from ["']\.\/reader-expressions\.mjs["']/);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-expressions.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-expressions.mts")), false);
  assert.match(reader, /from ["']\.\/reader-statements\.mjs["']/);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-statements.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-statements.mts")), false);
  assert.match(reader, /from ["']\.\/reader-declarations\.mjs["']/);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-declarations.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-declarations.mts")), false);
  assert.match(reader, /from ["']\.\/reader-strict\.mjs["']/);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-proofs.mjs")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-finish.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-finish.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-nested-binders.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-nested-binders.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-helpers.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-helpers.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-expressions.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-expressions.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-primitive-sites.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-primitive-sites.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-returned-arrows.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-returned-arrows.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-block-arrows.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-block-arrows.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-call-arrows.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-call-arrows.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-callback-arrows.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-callback-arrows.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-guards.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-guards.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-loops.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-loops.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-else-children.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-else-children.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-list-grouping.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-list-grouping.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-overloads.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-overloads.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-predicates.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-predicates.mts")), false);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-overload-sites.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-strict-overload-sites.mts")), false);
  assert.match(reader, /from ["']\.\/reader-projections\.mjs["']/);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-projections.mjs")), true);
  assert.equal(existsSync(join(stage, "tools/bidirectional/reader-projections.mts")), false);
  assert.equal(stage, join(repo, ".pack"));
});
