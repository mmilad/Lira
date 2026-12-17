import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { emitPython, emitTypeScript } from "../../tools/emitters.mjs";
import { compileUnit } from "../../tools/bidirectional/compiler.mjs";

// Only execute the fixed, reviewed Account fixture.
test("uninitialized fields are declarations, not class-body reads or invented defaults", () => {
  const account = JSON.parse(readFileSync(new URL("../lira_dsl/features/f5_members/mixed.json", import.meta.url)));
  const py = emitPython(account);
  const run = spawnSync("python3", ["-I", "-B", "-c", py + `
assert 'secret' in Account.__annotations__
assert not hasattr(Account, 'secret')
a = Account()
assert not hasattr(a, 'secret')
a.secret = 'mine'
assert a.secret == 'mine' and not hasattr(Account(), 'secret')
assert a.ping() == 'ok' and a.name == 'anon' and Account.version == 1
`], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const ts = emitTypeScript(account);
  assert.match(ts, /private secret: unknown;/);
  assert.deepEqual(compileUnit(ts).diagnostics, []);
});

test("TS source omission retains its implicit-any diagnostic", async () => {
  const { roundTrip } = await import("../../tools/bidirectional/index.mjs");
  const result = roundTrip("class Account { private secret; }");
  assert.ok(result.ok);
  assert.match(result.code, /private secret;/);
  assert.deepEqual(result.after.diagnostics.map(d => d.code), [7008]);
});
