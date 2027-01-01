#!/usr/bin/env node
// Explicit staging emit for pack. No prepack hook. Generated JS is not committed.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

if (ts.version !== "5.9.3") throw Error("Lira pack emit requires TypeScript 5.9.3");

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const STAGE = join(ROOT, ".pack");

function copyFile(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to);
}

function transpileMts(from, to) {
  const source = readFileSync(from, "utf8");
  const out = ts.transpileModule(source, {
    fileName: from,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      rewriteRelativeImportExtensions: true,
      verbatimModuleSyntax: true,
    },
  }).outputText;
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, out);
}

function stageApi() {
  const api = join(ROOT, "api");
  for (const name of readdirSync(api)) {
    const from = join(api, name);
    if (name.endsWith(".mts") && !name.endsWith(".d.mts")) {
      transpileMts(from, join(STAGE, "api", name.replace(/\.mts$/, ".mjs")));
    } else if (name.endsWith(".mjs") && !existsSync(join(api, name.replace(/\.mjs$/, ".mts")))) {
      copyFile(from, join(STAGE, "api", name));
    } else if (name.endsWith(".d.mts")) {
      copyFile(from, join(STAGE, "api", name));
    }
  }
}

function stageListed(pattern) {
  if (pattern.endsWith("/*.mjs")) {
    const dir = pattern.slice(0, -6);
    for (const name of readdirSync(join(ROOT, dir))) {
      if (!name.endsWith(".mjs") && !name.endsWith(".mts")) continue;
      const stem = name.replace(/\.m[jt]s$/, "");
      const mts = join(ROOT, dir, stem + ".mts");
      const mjs = join(ROOT, dir, stem + ".mjs");
      if (existsSync(mts)) transpileMts(mts, join(STAGE, dir, stem + ".mjs"));
      else if (existsSync(mjs)) copyFile(mjs, join(STAGE, dir, stem + ".mjs"));
    }
    return;
  }
  copyFile(join(ROOT, pattern), join(STAGE, pattern));
}

export function emitPackage(stage = STAGE) {
  if (stage !== STAGE) throw Error("emitPackage writes only the gitignored .pack tree");
  rmSync(STAGE, { recursive: true, force: true });
  mkdirSync(STAGE, { recursive: true });
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  stageApi();
  for (const pattern of pkg.files) {
    if (pattern.startsWith("api/")) continue;
    stageListed(pattern);
  }
  copyFile(join(ROOT, "package.json"), join(STAGE, "package.json"));
  copyFile(join(ROOT, "LICENSE"), join(STAGE, "LICENSE"));
  if (existsSync(join(ROOT, "README.md"))) copyFile(join(ROOT, "README.md"), join(STAGE, "README.md"));
  return STAGE;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(emitPackage());
}
