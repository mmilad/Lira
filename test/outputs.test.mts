import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ts from "typescript";

const root = fileURLToPath(new URL("./lira_output/", import.meta.url));
function outputs(language: string): string[] {
  const dir = path.join(root, language);
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(f => f.endsWith("." + language) && path.basename(f) !== "__init__.py")
    .map(f => f.replaceAll("\\", "/")).sort();
}

// These examples intentionally omit their context. Compare the entire multiset,
// so a new error in an incomplete module or a vanished expectation also fails.
const incomplete: [string, number, string][] = [
  ["features/f4_call_construct/calls.ts", 2307, '"./user"'],
  ["imports/mixed_alias.ts", 2307, '"pkg"'],
  ["user_service.ts", 2307, '"./models"'],
];

test("all generated TS modules type-check except the three documented missing modules", () => {
  const dir = path.join(root, "ts");
  const files = outputs("ts");
  assert.ok(files.length >= 28);
  const program = ts.createProgram(files.map(file => path.join(dir, file)), {
    strict: true, noEmit: true, skipLibCheck: true, types: [],
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  });
  const errors = ts.getPreEmitDiagnostics(program).map(d => [
    d.file ? path.relative(dir, d.file.fileName).replaceAll("\\", "/") : "<compiler>",
    d.code, d.file && d.start !== undefined && d.length !== undefined ? d.file.text.slice(d.start, d.start + d.length) : d.messageText,
  ]);
  assert.deepEqual(errors.sort(), incomplete);
});

function python(script: string, args: string[] = []): void {
  const run = spawnSync("python3", ["-I", "-B", "-c", script, ...args], {
    cwd: path.join(root, "py"), encoding: "utf8", timeout: 10000,
  });
  if (run.error) throw run.error;
  assert.equal(run.status, 0, run.stderr);
}

test("all generated Python files compile without executing or resolving imports", () => {
  const files = outputs("py");
  assert.ok(files.length >= 28);
  python(`
from pathlib import Path
import sys
for name in sys.argv[1:]:
    compile(Path(name).read_bytes(), name, "exec", dont_inherit=True)
`, files);
});

test("load only reviewed Python modules and exercise class definitions and collection writes", () => {
  python(`
from runpy import run_path
account = run_path("features/f5_members/mixed.py")["Account"]
assert "secret" in account.__annotations__ and not hasattr(account(), "secret")
user = run_path("features/f6_constructor/user.py")["User"]
assert user("Ada").greet() == "Ada"
person = run_path("features/f7_interface/greeter.py")["Person"]
assert person("Ada").greet("Lin") == "Ada"
assert run_path("features/f12_collections/lists.py")["demo"]() == "x"
`);
});

test("generated memory stores do not leak records between instances", () => {
  python(`
import sys
sys.path.insert(0, ".")
from notes_app.memory_store import MemoryNoteStore
from api_service.memory_store import InMemoryUserStore
for Store in (MemoryNoteStore, InMemoryUserStore):
    first, second = Store(), Store()
    item = object()
    first.save(item)
    assert first.list() == [item] and second.list() == []
`);
});
