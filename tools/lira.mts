#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { parseArgs } from "node:util";
import { createLira } from "@mmilad/lira/plugin";

const targets = ["ts", "py", "lira", "json", "ir", "description", "facts", "keywords"];
const usage = [
  "lira convert <file|-> [--from lira|json|ts|py] --target " + targets.join("|"),
  "lira compile <file|-> --target ts|py",
  "lira <ts|py|dsl|json|ir|describe|facts|check> <file|-> [moduleName]",
  "Use --from for stdin, --module for TypeScript or Python input and --entry for an authored application.",
].join("\n");
const json = (value: unknown) => JSON.stringify(value, null, 2);
function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
function failure(message: string, code = "invalid-request", status = 2) {
  console.error(json([{ origin: "api", severity: "error", blocking: true, code, message }]));
  return status;
}

async function sourceAPI() {
  try {
    return await import("@mmilad/lira/typescript");
  } catch (error) {
    throw Error("Source analysis requires TypeScript 5.9.3. " + errorMessage(error));
  }
}

const pythonAPI = () => import("@mmilad/lira/python");

// Parsers load only for input that needs them. JSON names its reader by refusing.
async function convert(input: any, options: any) {
  const scoped = (...plugins: any[]) => createLira({ plugins }).convert(input, options);
  if (input.from === "ts") return scoped((await sourceAPI()).typescript);
  if (input.from === "py") return scoped((await pythonAPI()).python);
  const result = scoped();
  const requires = (code: string) => result.issues.some((d: { code: string }) => d.code === code);
  if (requires("requires-python")) return scoped((await pythonAPI()).python);
  if (requires("requires-typescript")) return scoped((await sourceAPI()).typescript);
  return result;
}

async function main() {
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: {
      target: { type: "string" }, from: { type: "string" }, module: { type: "string" },
      entry: { type: "boolean" }, help: { type: "boolean", short: "h" },
    } });
  } catch (error) { return failure(errorMessage(error)); }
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
  catch (error) { return failure(errorMessage(error), "read-failed", 1); }
  if (command === "check") {
    const result = (await sourceAPI()).roundTrip(source, moduleName);
    console.log(json({ ok: result.ok, issues: result.issues, errors: result.errors, diagnostics: result.before.diagnostics }));
    return result.ok ? 0 : 1;
  }
  // A scoped host takes an unknown target for a missing plugin. The command
  // line has no plugins, so it still reads the input and reports a bad request.
  const known = targets.includes(target);
  const result = await convert({ from, source, ...(moduleName === undefined ? {} : { moduleName }) },
    { target: known ? target : "ir", ...(values.entry ? { entry: true } : {}) });
  if (!known && result.ir) {
    result.ok = false;
    result.issues.push({ origin: "api", code: "invalid-request", severity: "error", blocking: true,
      message: "Specify distinct supported targets and boolean entry and sourceMap options." });
  }
  if (result.issues.length) console.error(json(result.issues));
  if (!result.ok) return result.issues.some(d => d.code === "invalid-request") ? 2 : 1;
  const code = result.files[0].code;
  if (["ir", "describe", "facts"].includes(command)) console.log(code);
  else process.stdout.write(code);
  return 0;
}

try { process.exitCode = await main(); }
catch (error) { process.exitCode = failure(errorMessage(error), "analysis-failed", 1); }
