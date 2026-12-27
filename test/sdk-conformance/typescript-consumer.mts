import { createLira, defineWriter, portableV1, portableV1R4 } from "@mmilad/lira/plugin";
import { typescript } from "@mmilad/lira/typescript";

// TypeScript source for external writers (LIRA-207).
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
let language = "";
const outline = defineWriter({
  id: "outline", accepts: portableV1R4, supports: portableV1R4.features,
  emit({ ir, provenance }) {
    language = provenance.language;
    const lines = ir.body.map((f, i) => {
      const { start, end } = provenance.spans[`/body/${i}`];
      return `${f.name}(${f.params.map(p => p.type).join()}) ${f.body.length} ${provenance.text.slice(start, end).length}`;
    });
    return { files: [{ name: ir.module.name + ".outline", code: lines.join("\n") }] };
  },
});
const first = defineWriter({
  id: "first", accepts: portableV1, supports: portableV1.features,
  emit: () => ({ files: [{ name: "first.txt", code: "never" }] }),
});
const source = [
  "export function clamp(n: number): number {", "  // comments stay in the original text", "  if (small(n)) { return -1; }",
  "  const twice = n * 2;", "  return twice;", "}", "function small(n: number): boolean { return n < 0; }",
].join("\n");
const host = createLira({ plugins: [typescript, outline, first] });
const result = host.convert({ from: "ts", source }, { target: ["outline", "first", "ts"] });
assert(!result.ok && result.files.map(f => f.target).join() === "outline,ts", "Only the first revision writer refuses");
assert(result.files[0].code.startsWith("clamp(number) 3 ") && result.files[0].code.endsWith("small(number) 1 52"), "Outline: " + result.files[0].code);
assert(result.issues.map(i => `${i.keyword}:${i.line}`).join() === "stmt.if:3,expr.call:3,decl.constant:4", "Refusals point at the TypeScript source");
const wrong = host.convert({ from: "ts", source: "function f(n: number): string { return n; }" }, { target: "outline" });
assert(!wrong.ok && !wrong.files.length && wrong.issues.some(i => i.target === "outline" && i.message.includes("TS2322")), "Type error refused");
console.log(JSON.stringify({ language, files: result.files, issues: result.issues, wrong: wrong.issues }));
