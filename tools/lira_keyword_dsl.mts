#!/usr/bin/env node
/**
 * Lira keyword→DSL parser / validator (Node, zero deps).
 *
 * Stages: line scan → statement parse → scope tree → matrix validate → IR
 *
 * Usage:
 *   node tools/lira_keyword_dsl.mjs review path/to/file.lira
 *   node tools/lira_keyword_dsl.mjs check [examples/v0]
 *   node tools/lira_keyword_dsl.mjs ir path/to/file.lira
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { reviewSource, normalizeIr, parseExpression } from "./lira_parser.mts";

function readCaseLegalFlag(caseMdPath: string) {
  const text = fs.readFileSync(caseMdPath, "utf8");
  const m = text.match(/\*\*legal\*\*:\s*(yes|no)/i);
  if (!m) return null;
  return m[1].toLowerCase() === "yes";
}

function iterCases(root: string) {
  const out: string[] = [];
  function walk(dir: string) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.name === "case.md") out.push(path.dirname(full));
    }
  }
  walk(root);
  return out.sort();
}

function checkCorpus(root: string) {
  const cases = iterCases(root);
  if (!cases.length) {
    console.error(`no cases found under ${root}`);
    return 1;
  }

  let failures = 0;
  for (const caseDir of cases) {
    const rel = path.relative(root, caseDir);
    const source = path.join(caseDir, "source.lira");
    const caseMd = path.join(caseDir, "case.md");
    if (!fs.existsSync(source)) {
      console.log(`FAIL ${rel}: missing source.lira`);
      failures += 1;
      continue;
    }
    const expectedLegal = readCaseLegalFlag(caseMd);
    const result = reviewSource(fs.readFileSync(source, "utf8"));

    if (expectedLegal == null) {
      console.log(`FAIL ${rel}: case.md missing legal yes/no`);
      failures += 1;
      continue;
    }
    if (expectedLegal && !result.legal) {
      console.log(`FAIL ${rel}: expected legal, got errors:`);
      for (const i of result.issues) console.log(`  - line ${i.line}: ${i.message}`);
      failures += 1;
      continue;
    }
    if (!expectedLegal && result.legal) {
      console.log(`FAIL ${rel}: expected illegal, but accepted`);
      failures += 1;
      continue;
    }

    if (expectedLegal) {
      const expectedPath = path.join(caseDir, "expected.ir.json");
      if (!fs.existsSync(expectedPath)) {
        console.log(`FAIL ${rel}: missing expected.ir.json`);
        failures += 1;
        continue;
      }
      const expectedIr = JSON.parse(fs.readFileSync(expectedPath, "utf8"));
      if (JSON.stringify(normalizeIr(result.ir)) !== JSON.stringify(normalizeIr(expectedIr))) {
        console.log(`FAIL ${rel}: IR mismatch`);
        console.log(`  got:      ${JSON.stringify(normalizeIr(result.ir))}`);
        console.log(`  expected: ${JSON.stringify(normalizeIr(expectedIr))}`);
        failures += 1;
        continue;
      }
    } else {
      const errPath = path.join(caseDir, "expected.error.json");
      if (!fs.existsSync(errPath)) {
        console.log(`FAIL ${rel}: missing expected.error.json`);
        failures += 1;
        continue;
      }
      const expectedErr = JSON.parse(fs.readFileSync(errPath, "utf8"));
      const expectedRules = new Set(expectedErr.rules || []);
      const gotRules = new Set(result.issues.flatMap((i) => i.rules));
      if (expectedRules.size && [...expectedRules].every((r) => !gotRules.has(r))) {
        console.log(`FAIL ${rel}: no overlapping rules`);
        console.log(`  got rules: ${[...gotRules].sort()}`);
        console.log(`  expected some of: ${[...expectedRules].sort()}`);
        failures += 1;
        continue;
      }
    }

    console.log(`ok   ${rel}`);
  }

  const total = cases.length;
  console.log(`\n${total - failures}/${total} passed`);
  return failures ? 1 : 0;
}

function printHelp() {
  console.log(`Lira keyword→DSL checker

Usage:
  node tools/lira_keyword_dsl.mjs review <file.lira>
  node tools/lira_keyword_dsl.mjs check [examples/v0]
  node tools/lira_keyword_dsl.mjs ir <file.lira>`);
}

export function main(argv: string[]) {
  const [command, ...rest] = argv;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const repo = path.resolve(here, "..");

  if (!command || command === "-h" || command === "--help") {
    printHelp();
    return command ? 0 : 2;
  }

  if (command === "review") {
    const file = rest[0];
    if (!file) {
      console.error("review requires a .lira path");
      return 2;
    }
    const result = reviewSource(fs.readFileSync(file, "utf8"));
    console.log(JSON.stringify(result.toDict(), null, 2));
    return result.legal ? 0 : 1;
  }

  if (command === "ir") {
    const file = rest[0];
    if (!file) {
      console.error("ir requires a .lira path");
      return 2;
    }
    const result = reviewSource(fs.readFileSync(file, "utf8"));
    if (!result.legal) {
      console.error(JSON.stringify(result.toDict(), null, 2));
      return 1;
    }
    console.log(JSON.stringify(result.ir, null, 2));
    return 0;
  }

  if (command === "check") {
    const root = path.resolve(rest[0] || path.join(repo, "examples", "v0"));
    return checkCorpus(root);
  }

  console.error(`unknown command: ${command}`);
  printHelp();
  return 2;
}

export { reviewSource, normalizeIr, parseExpression };

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  process.exitCode = main(process.argv.slice(2));
}
