import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileUnit } from "../../tools/bidirectional/compiler.mjs";
import { resolveProject } from "../../api/index.mjs";

const FOREIGN = JSON.stringify({
  compilerOptions: {
    target: "ES5",
    lib: ["DOM", "ESNext"],
    types: ["node"],
    strict: false,
    noImplicitAny: false,
  },
}, null, 2);

test("compileUnit ignores a foreign tsconfig and on-disk decoy next to cwd", () => {
  const dir = mkdtempSync(join(tmpdir(), "lira-authoring-host-"));
  const cwd = process.cwd();
  writeFileSync(join(dir, "tsconfig.json"), FOREIGN);
  writeFileSync(join(dir, "input.ts"), "export const n: number = window.innerWidth;");
  writeFileSync(join(dir, "lib.dom.d.ts"), "declare var window: { innerWidth: number };");
  try {
    process.chdir(dir);
    const missing = compileUnit("export const n: number = window;");
    assert.equal(missing.syntax.length, 0);
    assert.ok(missing.diagnostics.some(d => d.code === 2304 && d.text === "window"),
      JSON.stringify(missing.diagnostics));
    const node = compileUnit("export const n: number = process.pid;");
    assert.ok(node.diagnostics.some(d => d.code === 2591 && d.text === "process"),
      JSON.stringify(node.diagnostics));
    const implicit = compileUnit("export function f(a) { return a; }");
    assert.ok(implicit.diagnostics.some(d => d.code === 7006 && d.text === "a"),
      JSON.stringify(implicit.diagnostics));
    const clean = compileUnit("export const n: number = 1;");
    assert.equal(clean.diagnostics.length, 0);
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("resolveProject does not walk the disk for a missing sibling module", () => {
  const dir = mkdtempSync(join(tmpdir(), "lira-authoring-map-"));
  const cwd = process.cwd();
  writeFileSync(join(dir, "secret.lira"),
    "module secret\ndefine export function leak() -> number\n  return 1\n");
  writeFileSync(join(dir, "tsconfig.json"), FOREIGN);
  try {
    process.chdir(dir);
    const result = resolveProject({
      files: {
        "app.lira": "module app\nimport leak from \"./secret.lira\"\n",
      },
    });
    assert.equal(result.modules.some(m => m.file === "secret.lira"), false);
    const missing = result.issues.filter(i => i.code === "import-missing");
    assert.ok(missing.length >= 1, JSON.stringify(result.issues));
    assert.ok(missing.every(i => /secret\.lira/.test(i.message)), JSON.stringify(missing));
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});
