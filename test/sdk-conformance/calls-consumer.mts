import { convert as builtin } from "@mmilad/lira";
import { defineWriter, createLira, portableV1, portableV1R3, portableV1R4, preparePortableV1,
  type PortableExpressionV1, type PortableStatementV1 } from "@mmilad/lira/plugin";

// Fourth contract revision (LIRA-208): calls between functions of a module.
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
type Expression = PortableExpressionV1<"lira.portable.v1.r4">;
type Statement = PortableStatementV1<"lira.portable.v1.r4">;
function expression(e: Expression): string {
  switch (e.kind) {
    case "literal": return JSON.stringify(e.value);
    case "ref": return e.name;
    case "binary": return `(${e.op} ${expression(e.left)} ${expression(e.right)})`;
    case "call": return `(${[e.callee.name, ...e.args.map(expression)].join(" ")})`;
  }
}
const block = (body: readonly Statement[]): string => `(do ${body.map(statement).join(" ")})`;
function statement(s: Statement): string {
  switch (s.op) {
    case "return": return `(return ${expression(s.value)})`;
    case "assign": return `(set ${s.name} ${expression(s.value)})`;
    case "if": return `(if ${expression(s.condition)} ${block(s.then)}${s.else ? " " + block(s.else) : ""})`;
    case "define": return `(${s.kind} ${s.name}${s.init ? " " + expression(s.init) : ""})`;
  }
}
const calls = defineWriter({
  id: "calls-tree", accepts: portableV1R4, supports: portableV1R4.features,
  emit: ({ ir }) => ({ files: [{ name: ir.module.name + ".tree", code: ir.body.map(f => `(function ${f.name} ${block(f.body)})`).join("\n") }] }),
});
const third = defineWriter({
  id: "third-tree", accepts: portableV1R3, supports: portableV1R3.features,
  emit({ ir }) {
    // @ts-expect-error Third revision expressions have no call.
    const called = ir.body.some(f => f.body.some(s => s.op === "return" && s.value.kind === "call"));
    return { files: [{ name: "third.txt", code: String(called) }] };
  },
});
const claims = () => {
  // @ts-expect-error A third revision writer cannot claim calls.
  defineWriter({ id: "claim", accepts: portableV1R3, supports: ["expr.call"], emit: () => ({}) });
};
let refusedClaim = false;
try { claims(); } catch { refusedClaim = true; }
assert(refusedClaim, "Third revision writer claimed calls");

const source = { from: "lira", source: [
  "module math", "define export function factorial(n: number) -> number", "  if (small(n))", "    return 1",
  "  define constant rest = factorial(n - 1)", "  return n * rest", "define function small(n: number) -> boolean", "  return n <= 1",
].join("\n") } as const;
const result = createLira({ plugins: [calls, third] }).convert(source, { target: ["calls-tree", "third-tree", "json"] });
assert(!result.ok && result.files.length === 2, "Only the third revision writer refuses calls");
assert(result.files[0].code === "(function factorial (do (if (small n) (do (return 1))) (constant rest (factorial (- n 1))) (return (* n rest))))\n" +
  "(function small (do (return (<= n 1))))", "Calls output: " + result.files[0].code);
assert(JSON.stringify(result.files[1]) === JSON.stringify(builtin(source, { target: "json" }).files[0]), "Builtin JSON parity");
assert(result.issues.map(i => `${i.keyword}:${i.path}`).join() === "expr.call:/body/0/body/0/condition,expr.call:/body/0/body/1/init", "Refusals name calls and their paths");
const admitted = preparePortableV1(source, { contractRevision: portableV1R4.revision });
assert(admitted.ok && admitted.snapshot.contract === portableV1R4, "Explicit revision admission");
// A function name is not a value. The first revision still admits this one.
const value = { from: "lira", source: "module m\ndefine function f(a: number) -> number\n  return f" } as const;
const refused = preparePortableV1(value, { contractRevision: portableV1R4.revision });
assert(!refused.ok && refused.issues[0]?.path === "/body/0/body/0/value" && refused.issues[0].line === 3, "Function value refused at its place");
assert(preparePortableV1(value, { contractRevision: portableV1.revision }).ok, "First revision admission unchanged");
console.log(JSON.stringify({ contract: portableV1R4.revision, files: result.files, issues: result.issues, value: refused.issues }));
