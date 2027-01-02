import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const visitor = fileURLToPath(new URL("../../tools/bidirectional/value.mts", import.meta.url));
const options = { strict: true, noEmit: true, allowJs: true, checkJs: true,
  allowImportingTsExtensions: true, module: ts.ModuleKind.NodeNext, types: [], skipLibCheck: true };
function check(mutate) {
  const host = ts.createCompilerHost(options);
  const read = host.readFile.bind(host);
  host.readFile = file => {
    const source = read(file);
    return mutate && file.endsWith("ir.mts")
      ? source.replace("type Expression =", 'type Expression = { kind: "future" }')
      : source;
  };
  return ts.getPreEmitDiagnostics(ts.createProgram([visitor], options, host));
}

test("the summary visitor handles every expression and rejects a missing variant", () => {
  assert.deepEqual(check(false).map(d => d.messageText), []);
  const missing = check(true);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].code, 2345);
  assert.match(String(missing[0].messageText), /future.*never/);
});
