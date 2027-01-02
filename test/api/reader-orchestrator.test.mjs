// LIRA-347 phase B: analyze() orchestrates a resolved profile and per-call state.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { importTypeScript } from "../../tools/bidirectional/import.mts";
import { resolveReaderProfile } from "../../tools/bidirectional/reader-profile.mts";
import { strictExpressionReadMode } from "../../tools/bidirectional/native-projections.mjs";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../../tools/bidirectional");
const readerFiles = readdirSync(dir).filter(name => /^reader-.*\.(mjs|mts)$/.test(name) || name === "import.mts");

function specifiers(file) {
  const text = readFileSync(join(dir, file), "utf8");
  return [...text.matchAll(/from ["'](\.\/[^"']+)["']/g)].map(match => match[1].replace(/^\.\//, "").replace(/\.mts$/, ".mjs"));
}

test("import.mts does not import native-projections or enumerate read-mode flags", () => {
  const source = readFileSync(join(dir, "import.mts"), "utf8");
  assert.doesNotMatch(source, /native-projections/);
  assert.doesNotMatch(source, /ReadMode/);
  assert.match(source, /function analyze\(source: string, moduleName: string \| undefined, profile: any\)/);
  assert.match(source, /resolveReaderProfile\(options\)/);
  assert.doesNotMatch(source, /booleanGuardMode|strictBinderReadMode|nativeVoidReadMode/);
  assert.equal(readFileSync(join(dir, "reader-bindings.mts"), "utf8").includes("export function bindReaderBindings"), true);
});

test("reader modules have no circular runtime imports", () => {
  const graph = new Map(readerFiles.map(file => [file, specifiers(file).filter(spec => readerFiles.includes(spec) || readerFiles.includes(spec.replace(/\.mjs$/, ".mts")))]));
  const visiting = new Set();
  const seen = new Set();
  const walk = (file, stack) => {
    if (visiting.has(file)) assert.fail("circular import: " + [...stack, file].join(" -> "));
    if (seen.has(file)) return;
    visiting.add(file);
    for (const next of graph.get(file) ?? []) {
      const resolved = readerFiles.includes(next) ? next : next.replace(/\.mjs$/, ".mts");
      if (graph.has(resolved)) walk(resolved, [...stack, file]);
    }
    visiting.delete(file);
    seen.add(file);
  };
  for (const file of readerFiles) walk(file, []);
});

test("default preserve and an explicit false read-mode stay distinct, and conversion state does not leak", () => {
  const source = "export function id(x: number): number { return x; }\n";
  const preserved = importTypeScript(source, "input", { sourceTrivia: "preserve" });
  const plain = importTypeScript(source, "input");
  const disabled = importTypeScript(source, "input", { sourceTrivia: "preserve", [strictExpressionReadMode]: false });
  assert.equal(preserved.errors.length, 0, JSON.stringify(preserved.errors));
  assert.equal(plain.errors.length, 0, JSON.stringify(plain.errors));
  assert.equal(disabled.errors.length, 0, JSON.stringify(disabled.errors));
  assert.equal(preserved.ir.module.tsTrivia?.kind, "ts.trivia");
  assert.equal(plain.ir.module.tsTrivia, undefined);
  assert.equal(resolveReaderProfile({ sourceTrivia: "preserve" }).expressionMode, true);
  assert.equal(resolveReaderProfile({ sourceTrivia: "preserve", [strictExpressionReadMode]: false }).expressionMode, false);
  assert.equal(resolveReaderProfile({}).expressionMode, false);

  const other = importTypeScript("export const n = 1;\n", "other");
  const again = importTypeScript(source, "input", { sourceTrivia: "preserve" });
  assert.deepEqual(again.ir, preserved.ir);
  assert.deepEqual(again.links, preserved.links);
  assert.notEqual(other.ir.module.name, preserved.ir.module.name);
  assert.equal(other.ir.body[0].name, "n");
});
