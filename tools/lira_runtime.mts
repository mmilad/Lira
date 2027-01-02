/**
 * Run emitted multi-file Lira apps and compare stdout across targets.
 */

import fs from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const OUTPUT = path.join(repo, "test", "lira_output");

/** Apps with a main.lira entry module */
export const RUNNABLE_APPS = ["notes_app", "api_service"];

function runPythonApp(appName: string) {
  const parent = path.join(OUTPUT, "py");
  const result = spawnSync("python3", ["-B", "-m", `${appName}.main`], {
    cwd: parent,
    encoding: "utf8",
    env: { ...process.env, PYTHONPATH: parent },
  });
  return {
    stdout: result.stdout || "",
    stderr: result.stderr || "",
    status: result.status,
  };
}

function runTypeScriptApp(appName: string) {
  const appDir = path.join(OUTPUT, "ts", appName);
  const main = path.join(appDir, "main.ts");
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "lira-"));
  try {
    const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
    const build = spawnSync(process.execPath, [
      tsc, "--strict", "--skipLibCheck", "--target", "es2022",
      "--module", "commonjs", "--outDir", out, main,
    ], { cwd: appDir, encoding: "utf8" });
    if (build.status !== 0) return { ...build, stderr: build.stderr || build.stdout };
    fs.writeFileSync(path.join(out, "package.json"), '{"type":"commonjs"}');
    return spawnSync(process.execPath, [path.join(out, "main.js")], {
      cwd: appDir, encoding: "utf8",
    });
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
}

function normalizeStdout(text: string) {
  return text.replace(/\r\n/g, "\n").replace(/\n+$/, "\n");
}

export function runAppParity(appName: string) {
  const py = runPythonApp(appName);
  const ts = runTypeScriptApp(appName);
  const pyOut = normalizeStdout(py.stdout);
  const tsOut = normalizeStdout(ts.stdout);
  const ok = py.status === 0 && ts.status === 0 && pyOut === tsOut;
  return { appName, ok, py, ts, pyOut, tsOut };
}

export function testRunnableApps(apps = RUNNABLE_APPS) {
  let failures = 0;
  for (const app of apps) {
    const result = runAppParity(app);
    if (!result.ok) {
      failures += 1;
      console.log(`FAIL runtime ${app}: stdout mismatch or nonzero exit`);
      if (result.py.status !== 0) {
        console.log(`  py exit ${result.py.status}: ${result.py.stderr.trim()}`);
      }
      if (result.ts.status !== 0) {
        console.log(`  ts exit ${result.ts.status}: ${result.ts.stderr.trim()}`);
      }
      if (result.py.status === 0 && result.ts.status === 0 && result.pyOut !== result.tsOut) {
        console.log("  expected matching stdout:");
        console.log(result.tsOut.split("\n").map((l: string) => `    ts: ${l}`).join("\n"));
        console.log(result.pyOut.split("\n").map((l: string) => `    py: ${l}`).join("\n"));
      }
    } else {
      console.log(`ok   runtime ${app} (${result.pyOut.split("\n").filter(Boolean).length} lines)`);
    }
  }
  return failures;
}
