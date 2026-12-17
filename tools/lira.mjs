#!/usr/bin/env node
import fs from "node:fs";
import { describe, emit, importDSL, importJSON, importTypeScript, operations, roundTrip, serializeIR } from "./bidirectional/index.mjs";

const [command, file, ...args] = process.argv.slice(2);
const entry = args.includes("--entry");
const [moduleName] = args.filter(arg => arg !== "--entry");
const json = value => JSON.stringify(value, null, 2);

function main() {
  if (!file || !["ir", "json", "ts", "py", "dsl", "describe", "facts", "check"].includes(command)) {
    console.error("Usage: node tools/lira.mjs <ir|json|ts|py|dsl|describe|facts|check> file.ts|file.lira|file.json [moduleName] [--entry]");
    return 2;
  }
  if (entry && !["ts", "py"].includes(command)) throw Error("--entry requires a code target");
  const source = fs.readFileSync(file, "utf8");
  if (command === "check") {
    if (!file.endsWith(".ts")) throw Error("check expects a .ts source file");
    const result = roundTrip(source, moduleName);
    console.log(json({ ok: result.ok, issues: result.issues, errors: result.errors, diagnostics: result.before.diagnostics }));
    return result.ok ? 0 : 1;
  }
  if (!/\.(lira|ts|json)$/.test(file)) throw Error("Expected .ts, .lira or .json");
  const unit = file.endsWith(".lira") ? importDSL(source)
    : file.endsWith(".json") ? importJSON(source) : importTypeScript(source, moduleName);
  const issues = [...unit.issues];
  if (unit.errors.length) {
    console.error(json(issues));
    return 1;
  }
  if (command === "ir") console.log(json(unit.ir));
  else if (command === "describe") console.log(describe(unit.ir, unit.links));
  else if (command === "facts") console.log(json({
    operations: operations(unit.ir), links: unit.links, spans: unit.spans,
  }));
  else {
    const result = command === "json" ? serializeIR(unit.ir) : emit(unit.ir, command, { entry });
    if (result.errors.length) {
      console.error(json([...issues, ...result.issues]));
      return 1;
    }
    if (!unit.diagnostics) issues.push(...result.issues);
    process.stdout.write(result.code);
  }
  if (issues.length) console.error(json(issues));
  return 0;
}

try { process.exitCode = main(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
