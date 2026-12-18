import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, delimiter } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const npm = process.env.npm_execpath;
const env = { ...process.env, NODE_PATH: "", npm_config_offline: "true",
  PATH: dirname(process.execPath) + delimiter + process.env.PATH };
const run = (cwd, command, args, input) => execFileSync(command, args,
  { cwd, env, encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"], timeout: 60000 });
const node = (cwd, ...args) => run(cwd, process.execPath, args);
const install = (cwd, tarball, ...flags) => node(cwd, npm, "install", "--offline",
  "--ignore-scripts", "--no-audit", "--no-fund", ...flags, tarball);

test("offline package contents, portable JS, installed CLI and strict TS consumer", t => {
  assert.ok(npm, "Use npm run test:package");
  const temp = () => {
    const dir = mkdtempSync(join(tmpdir(), "lira-external-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(join(dir, "package.json"), '{"private":true,"type":"module"}');
    return dir;
  };
  const out = temp();
  const pack = (...args) => JSON.parse(node(root, npm, "pack", "--json", "--ignore-scripts",
    "--pack-destination", out, ...args))[0];
  const dry = pack("--dry-run");
  const actual = pack();
  const tarball = join(out, actual.filename);
  assert.deepEqual(actual.files, dry.files);
  for (const { path } of actual.files) {
    assert.match(path, /^(LICENSE|README\.md|package\.json|api\/[\w-]+\.(mjs|d\.mts)|tools\/(bidirectional\/[\w-]+|semantics\/[\w-]+|emitters|keywords|lira|lira_parser|lira_semantics)\.mjs|docs\/(ir-contract|conversion-api)\.md)$/);
  }
  t.diagnostic([process.version, actual.filename, actual.entryCount, actual.integrity].join(" "));

  const portable = temp();
  install(portable, tarball, "--omit=optional");
  assert.equal(existsSync(join(portable, "node_modules/typescript")), false);
  assert.equal(existsSync(join(portable, "node_modules/@lezer/python")), false);
  const source = "module math\ndefine export function twice(x: number) -> number\n  return x * 2";
  const bad = "module math\ndefine function f() -> number\n  return missing";
  const client = [
    'import { convert } from "@mmilad/lira";',
    'const input = {from:"lira", source:' + JSON.stringify(source) + '} as const;',
    'const result = convert(input, {target:["ts","py"]});',
    'if (!result.ok) throw Error(JSON.stringify(result.issues));',
    'const invalid = convert({ from:"lira",source:' + JSON.stringify(bad) + ' }, {target:"py"});',
    'if (invalid.ok || invalid.files.length) throw Error("Unexpected output");',
    'console.log(JSON.stringify({files:result.files, issues:invalid.issues}));',
  ].join("\n");
  writeFileSync(join(portable, "example.mjs"), client.replace(" as const", ""));
  const expected = JSON.parse(node(portable, "example.mjs"));
  assert.equal(expected.issues[0].code, "unresolved-name");

  const full = temp();
  install(full, tarball);
  const compiler = join(full, "node_modules/typescript/bin/tsc");
  assert.ok(existsSync(compiler), "Prime the npm cache with npm cache add typescript@5.9.3");
  const tsc = (...files) => node(full, compiler, "--strict", "--module", "NodeNext", "--target", "ES2022", ...files);
  assert.match(node(full, compiler, "--version"), /5\.9\.3/);
  writeFileSync(join(full, "example.mts"), client + '\n' + [
    'import { parse, roundTrip } from "@mmilad/lira/typescript";',
    'import { convert as python } from "@mmilad/lira/python";',
    'if (!python({from:"py", source:"def ident(x: float) -> float: return x"}, {target:"ts"}).ok) throw Error("Python input failed");',
    'const ts = result.files[0].code;',
    'const checked = parse({from:"ts", source:ts});',
    'if (!checked.ok || !checked.links.length || !roundTrip(ts).ok) throw Error("TS analysis failed");',
  ].join("\n"));
  tsc("example.mts");
  assert.deepEqual(JSON.parse(node(full, "example.mjs")), expected);

  for (const cwd of [portable, full]) {
    const bin = join(cwd, "node_modules/.bin/lira");
    const windows = process.platform === "win32";
    assert.ok(existsSync(bin + (windows ? ".cmd" : "")));
    const binary = windows ? process.execPath : bin;
    const prefix = windows ? [join(cwd, "node_modules/@mmilad/lira/tools/lira.mjs")] : [];
    const args = target => [...prefix, "convert", "-", "--from", "lira", "--target", target];
    for (const { target, code, name } of expected.files) {
      assert.equal(run(cwd, binary, args(target), source), code);
      writeFileSync(join(full, name), code);
    }
    const error = spawnSync(binary, args("py"), { cwd, env, input: bad, encoding: "utf8" });
    assert.equal(error.status, 1);
    assert.equal(error.stdout, "");
    assert.deepEqual(JSON.parse(error.stderr), expected.issues);
  }
  // Execute only the fixed, trusted function above.
  tsc("math.ts");
  assert.equal(node(full, "--input-type=module", "-e", 'import {twice} from "./math.js"; console.log(twice(21))').trim(), "42");
  assert.equal(run(full, "python3", ["-I", "-B", "-c",
    'exec(open("math.py", encoding="utf-8").read()); print(twice(21))']).trim(), "42.0"); // D066: floats
});
