#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { parseArgs } from "node:util";
import { convert } from "@mmilad/lira";

const usage = [
  "lira convert <file|-> [--from lira|json|ts|py] --target ts|py|lira|json|ir|description|facts|keywords",
  "lira compile <file|-> --target ts|py",
  "lira <ts|py|dsl|json|ir|describe|facts|check> <file|-> [moduleName]",
  "Use --from for stdin, --module for TypeScript or Python input and --entry for an authored application.",
].join("\n");
const json = value => JSON.stringify(value, null, 2);
function failure(message, code = "invalid-request", status = 2) {
  console.error(json([{ origin: "api", severity: "error", blocking: true, code, message }]));
  return status;
}

async function sourceAPI() {
  try {
    return await import("@mmilad/lira/typescript");
  } catch (error) {
    throw Error("Source analysis requires TypeScript 5.9.3. " + error.message);
  }
}

async function main() {
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: {
      target: { type: "string" }, from: { type: "string" }, module: { type: "string" },
      entry: { type: "boolean" }, help: { type: "boolean", short: "h" },
    } });
  } catch (error) { return failure(error.message); }
  const { values, positionals: [command, file, name, extra] } = args;
  if (values.help) {
    console.log(usage);
    return 0;
  }
  const generic = command === "convert" || command === "compile";
  const target = generic ? values.target : command === "dsl" ? "lira" : command === "describe" ? "description" : command;
  if (!file || extra !== undefined || (name !== undefined && values.module !== undefined) ||
      (!generic && values.target !== undefined) || !target ||
      (command === "compile" && !["ts", "py"].includes(target)) ||
      (values.entry && !["ts", "py"].includes(target))) return failure(usage);

  const from = values.from ?? extname(file).slice(1);
  const moduleName = values.module ?? name;
  if (!["ts", "py", "json", "lira"].includes(from) || (command === "check" && from !== "ts") ||
      (moduleName !== undefined && (!["ts", "py"].includes(from) || !/^[A-Za-z_]\w*$/.test(moduleName)))) return failure(usage);
  let source;
  try { source = readFileSync(file === "-" ? 0 : file, "utf8"); }
  catch (error) { return failure(error.message, "read-failed", 1); }
  if (command === "check") {
    const result = (await sourceAPI()).roundTrip(source, moduleName);
    console.log(json({ ok: result.ok, issues: result.issues, errors: result.errors, diagnostics: result.before.diagnostics }));
    return result.ok ? 0 : 1;
  }
  const input = { from, source, moduleName };
  const options = { target, entry: values.entry };
  let result = convert(input, options);
  if (from === "py" || result.issues.some(d => d.code === "requires-python")) {
    result = (await import("@mmilad/lira/python")).convert(input, options);
  }
  if (result.issues.some(d => d.code === "requires-typescript")) {
    result = (await sourceAPI()).convert(input, options);
  }
  if (result.issues.length) console.error(json(result.issues));
  if (!result.ok) return result.issues.some(d => d.code === "invalid-request") ? 2 : 1;
  const code = result.files[0].code;
  if (["ir", "describe", "facts"].includes(command)) console.log(code);
  else process.stdout.write(code);
  return 0;
}

try { process.exitCode = await main(); }
catch (error) { process.exitCode = failure(error.message, "analysis-failed", 1); }
