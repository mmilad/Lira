#!/usr/bin/env node
import fs from "node:fs";
import { describe, emit, importDSL, importTypeScript, operations, roundTrip } from "./bidirectional/index.mjs";

const [command, file, moduleName = "input"] = process.argv.slice(2);
const json = value => JSON.stringify(value, null, 2);

function main() {
  if (!file || !["ir", "ts", "py", "dsl", "describe", "facts", "check"].includes(command)) {
    console.error("Usage: node tools/lira.mjs <ir|ts|py|dsl|describe|facts|check> file.ts|file.lira [moduleName]");
    return 2;
  }
  const source = fs.readFileSync(file, "utf8");
  if (command === "check") {
    if (!file.endsWith(".ts")) throw Error("check expects a .ts source file");
    const result = roundTrip(source, moduleName);
    console.log(json({ ok: result.ok, errors: result.errors, diagnostics: result.before.diagnostics }));
    return result.ok ? 0 : 1;
  }
  if (!file.endsWith(".lira") && !file.endsWith(".ts")) throw Error("Expected .ts or .lira");
  const unit = file.endsWith(".lira") ? importDSL(source) : importTypeScript(source, moduleName);
  if (unit.diagnostics?.length) console.error(json(unit.diagnostics));
  if (unit.errors.length) {
    console.error(json(unit.errors));
    return 1;
  }
  if (command === "ir") console.log(json(unit.ir));
  else if (command === "describe") console.log(describe(unit.ir, unit.links));
  else if (command === "facts") console.log(json({
    operations: operations(unit.ir), links: unit.links, spans: unit.spans,
  }));
  else {
    const result = emit(unit.ir, command);
    if (result.errors.length) {
      console.error(json(result.errors));
      return 1;
    }
    if (result.diagnostics?.length && !unit.diagnostics) console.error(json(result.diagnostics));
    process.stdout.write(result.code);
  }
  return 0;
}

try { process.exitCode = main(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
