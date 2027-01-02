#!/usr/bin/env node
// Explicit staging emit for pack. No prepack hook. Generated JS is not committed.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { emitDeclarations } from "./emit-declarations.mts";
import { relativeMtsSpecifier, rewriteMtsSpecifiers, transpileMts } from "./emit-mts.mts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const STAGE = join(ROOT, ".pack");
export const PACK_FILES = [
  "api/*.mjs",
  "api/*.d.mts",
  "tools/lira.mjs",
  "tools/emitters.mjs",
  "tools/emitter-state.mjs",
  "tools/emitter-spelling.mjs",
  "tools/emitter-trace.mjs",
  "tools/emitter-ts-helpers.mjs",
  "tools/emitter-py-helpers.mjs",
  "tools/emitter-shared.mjs",
  "tools/emitter-ts-expr.mjs",
  "tools/emitter-ts-body.mjs",
  "tools/emitter-ts.mjs",
  "tools/emitter-py-expr.mjs",
  "tools/emitter-py.mjs",
  "tools/lira_parser.mjs",
  "tools/parser-helpers.mjs",
  "tools/parser-types.mjs",
  "tools/parser-params.mjs",
  "tools/parser-tokens.mjs",
  "tools/parser-expressions.mjs",
  "tools/parser-declarations.mjs",
  "tools/parser-attach.mjs",
  "tools/parser-flow-lines.mjs",
  "tools/parser-stmt-lines.mjs",
  "tools/parser-decl-lines.mjs",
  "tools/parser-spans.mjs",
  "tools/parser-review.mjs",
  "tools/lira_semantics.mjs",
  "tools/semantics-types.mjs",
  "tools/semantics-bindings.mjs",
  "tools/semantics-members.mjs",
  "tools/semantics-calls.mjs",
  "tools/semantics-expr.mjs",
  "tools/semantics-stmt.mjs",
  "tools/semantics-visit.mjs",
  "tools/semantics-pass.mjs",
  "tools/semantics/*.mjs",
  "tools/keywords.mjs",
  "tools/keywords-walk.mjs",
  "tools/keywords-policy.mjs",
  "tools/project.mjs",
  "tools/project-paths.mjs",
  "tools/project-declarations.mjs",
  "tools/project-exports.mjs",
  "tools/project-links.mjs",
  "tools/symbols.mjs",
  "tools/bidirectional/*.mjs",
  "docs/conversion-api.md",
  "docs/ir-contract.md",
];

function copyFile(from: string, to: string) {
  mkdirSync(dirname(to), { recursive: true });
  if (from.endsWith(".mjs")) {
    const text = readFileSync(from, "utf8");
    if (relativeMtsSpecifier(text)) {
      writeFileSync(to, rewriteMtsSpecifiers(text));
      return;
    }
  }
  cpSync(from, to);
}

function writeTranspiled(from: string, to: string) {
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, transpileMts(from, readFileSync(from, "utf8")));
}

function authoredMts(dir: string, name: string) {
  return name.endsWith(".mts") && !name.endsWith(".d.mts") ? join(dir, name) : null;
}

function stageApi(root: string, stage: string) {
  const api = join(root, "api");
  const converted = [];
  for (const name of readdirSync(api)) {
    const from = join(api, name);
    const mts = authoredMts(api, name);
    if (mts) {
      converted.push(mts);
      writeTranspiled(mts, join(stage, "api", name.replace(/\.mts$/, ".mjs")));
    } else if (name.endsWith(".mjs") && !existsSync(join(api, name.replace(/\.mjs$/, ".mts")))) {
      copyFile(from, join(stage, "api", name));
    } else if (name.endsWith(".d.mts") && !existsSync(join(api, name.replace(/\.d\.mts$/, ".mts")))) {
      copyFile(from, join(stage, "api", name));
    }
  }
  emitDeclarations(root, stage, converted);
  for (const from of converted) {
    const dts = join(stage, "api", from.slice(api.length + 1).replace(/\.mts$/, ".d.mts"));
    if (!existsSync(dts)) throw Error("Converted " + from + " packed without generated declarations");
  }
}

function stageListed(root: string, stage: string, pattern: string) {
  if (pattern.endsWith("/*.mjs")) {
    const dir = pattern.slice(0, -6);
    for (const name of readdirSync(join(root, dir))) {
      if (!name.endsWith(".mjs") && !name.endsWith(".mts")) continue;
      const stem = name.replace(/\.m[jt]s$/, "");
      const mts = join(root, dir, stem + ".mts");
      const mjs = join(root, dir, stem + ".mjs");
      if (existsSync(mts)) writeTranspiled(mts, join(stage, dir, stem + ".mjs"));
      else if (existsSync(mjs)) copyFile(mjs, join(stage, dir, stem + ".mjs"));
    }
    return;
  }
  if (pattern.endsWith(".mjs")) {
    const mts = join(root, pattern.replace(/\.mjs$/, ".mts"));
    if (existsSync(mts)) {
      writeTranspiled(mts, join(stage, pattern));
      return;
    }
  }
  copyFile(join(root, pattern), join(stage, pattern));
}

function assertPackedSpecifiers(stage: string) {
  const walk = (dir: string) => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, name.name);
      if (name.isDirectory()) walk(path);
      else if (/\.(mjs|d\.mts)$/.test(name.name) && relativeMtsSpecifier(readFileSync(path, "utf8"))) {
        throw Error("Packed " + path + " still imports a .mts specifier");
      }
    }
  };
  walk(stage);
}

export function emitPackage(options: { root?: string, stage?: string } = {}) {
  const root = options.root ?? ROOT;
  const stage = options.stage ?? STAGE;
  if (!options.root && stage !== STAGE) throw Error("emitPackage writes only the gitignored .pack tree");
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const packFiles = options.root ? pkg.files : PACK_FILES;
  stageApi(root, stage);
  for (const pattern of packFiles) {
    if (pattern.startsWith("api/")) continue;
    stageListed(root, stage, pattern);
  }
  const stagedPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  stagedPkg.files = packFiles;
  for (const entry of Object.values(stagedPkg.exports ?? {}) as Array<{ import?: string, types?: string } | string>) {
    if (entry && typeof entry === "object") {
      if (typeof entry.import === "string") entry.import = entry.import.replace(/\.mts$/, ".mjs");
      if (typeof entry.types === "string") entry.types = entry.types.replace(/\.mts$/, ".d.mts");
    }
  }
  writeFileSync(join(stage, "package.json"), JSON.stringify(stagedPkg, null, 2) + "\n");
  copyFile(join(root, "LICENSE"), join(stage, "LICENSE"));
  if (existsSync(join(root, "README.md"))) copyFile(join(root, "README.md"), join(stage, "README.md"));
  assertPackedSpecifiers(stage);
  return stage;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stage = emitPackage();
  if (!process.argv.includes("--pack")) {
    console.log(stage);
  } else {
    const npm = process.env.npm_execpath;
    if (!npm) throw Error("Use npm run pack:package");
    const packed = spawnSync(process.execPath, [npm, "pack", "--ignore-scripts", "--pack-destination", ROOT], {
      cwd: stage, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
    });
    if (packed.status !== 0) throw Error("npm pack of the staged tree failed");
    process.stdout.write(packed.stdout);
  }
}
