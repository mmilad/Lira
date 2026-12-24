// LIRA-83: conditional expressions and statement updates across targets.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;

test("TypeScript ?: and explicit compound assignment reach Lira and Python and read back", () => {
  const source = [
    "class Tally { n: number = 0; up(): void { this.n += 1; this.n += 2 } down(): void { this.n -= 1 } }",
    "function label(n: number): string { return n > 1 ? \"many\" : n === 1 ? \"one\" : \"none\" }",
    "function scale(x: number): number { let y = x; y *= 3; y /= 2; y -= 1; return y }",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  const body = r.ir.body;
  assert.deepEqual(body[0].members[1].body[0], { op: "update", target: { kind: "member", parts: ["this", "n"] }, operator: "+", value: { kind: "literal", type: "number", value: 1 } });
  assert.equal(body[1].body[0].value.kind, "conditional");
  assert.match(code(r, "lira"), /set this\.n \+= 1/);
  assert.match(code(r, "lira"), /return \(if \(n > 1\) then "many" else \(if \(n == 1\) then "one" else "none"\)\)/);
  assert.match(code(r, "py"), /self\.n -= 1\.0/);
  assert.match(code(r, "py"), /y = _lira_div\(y, 2\.0\)/);
  assert.match(code(r, "py"), /\("many" if \(n > 1\.0\) else/);
  // Lira text reparses to the same IR, and the TS output re-imports to it.
  const again = fromLira({ from: "lira", source: code(r, "lira") }, { target: "ts" });
  assert.deepEqual(again.issues.filter(i => i.blocking), []);
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts") }, { target: "ir" }).ir.body, r.ir.body);
});

test("prior Tally ++/-- fixture now correctly refuses portable output", () => {
  const source = "class Tally { n: number = 0; up(): void { this.n++; this.n += 2 } down(): void { this.n-- } }";
  const r = convert({ from: "ts", source }, { target: ["ts", "py", "lira"] });
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  assert.equal(r.ir.body[0].members[1].body[0].value.operator, "++");
  assert.equal(r.ir.body[0].members[2].body[0].value.operator, "--");
  assert.match(code(r,"ts"), /this\.n\+\+/);
  assert.match(code(r,"ts"), /this\.n--/);
  for(const target of ["py","lira"]) assert.ok(r.issues.some(i=>i.target===target&&i.keyword==="ts.update_expression"&&i.blocking));
});

test("updates outside the portable form stay TypeScript-only with a reason", () => {
  for (const line of ["xs[0] += 1", "n %= 2", "n **= 2", "let m = n++", "n++", "--n"]) {
    const r = convert({ from: "ts", source: `function f(xs: number[], n: number): void { ${line} }\n` }, { target: ["ts", "lira", "py"] });
    assert.deepEqual(r.files.map(f => f.target), ["ts"], line);
    assert.ok(r.issues.some(i => i.target === "py" && i.code === "unsupported-output"), line);
  }
});

test("updates are checked like the binary operation they abbreviate", () => {
  const issues = source => fromLira({ from: "lira", source }, { target: ["ts", "py"] }).issues.filter(i => i.blocking).map(i => i.code);
  assert.ok(issues("module a\ndefine function f(n: number) -> number\n  define variable s: string = \"a\"\n  assign s *= n\n  return n\n").includes("operand-type-mismatch"));
  assert.deepEqual(issues("module a\ndefine variable count: number = 0\ndefine function bump()\n  assign count += 1\n"), ["unsupported-output"]);
  assert.deepEqual(issues("module a\ndefine function f(flag: boolean, s: string?) -> string\n  return if flag then s else \"x\"\n"), ["return-type-mismatch"]);
});

test("facts read then write an updated target and see both conditional branches", () => {
  const r = convert({ from: "ts", source: "declare function log(x: unknown): void\nclass C { n: number = 0; go(k: number): void { this.n += k; log(k > 0 ? k : 0) } }\n" }, { target: ["facts"] });
  const facts = JSON.parse(code(r, "facts"));
  const ops = facts.operations.filter(o => o.scope === "/body/1/members/1").map(o => o.action + " " + o.name);
  assert.deepEqual(ops.slice(0, 4), ["read this", "read this.n", "read k", "write this.n"]);
  assert.ok(ops.includes("read k"));
  assert.equal(facts.types["/body/1/members/1/body/1/args/0"], "number");
});
