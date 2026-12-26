import { convert as builtin } from "@mmilad/lira";
import { defineWriter, createLira, portableV1R2, portableV1R3, preparePortableV1,
  type PortableExpressionV1, type PortablePrimitiveV1, type PortableStatementV1 } from "@mmilad/lira/plugin";

// Third contract revision (LIRA-208): locals and assignment. This writer needs
// a type for every declaration, so it derives omitted ones from the program.
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
type Statement = PortableStatementV1<"lira.portable.v1.r3">;
type Scope = Map<string, PortablePrimitiveV1>;
const expression = (e: PortableExpressionV1): string =>
  e.kind === "literal" ? JSON.stringify(e.value) : e.kind === "ref" ? e.name
    : `(${e.op} ${expression(e.left)} ${expression(e.right)})`;
function typeOf(e: PortableExpressionV1, scope: Scope): PortablePrimitiveV1 {
  if (e.kind === "literal") return e.type;
  if (e.kind === "ref") {
    const type = scope.get(e.name);
    assert(type, "Checked name");
    return type;
  }
  if (["<", ">", "<=", ">="].includes(e.op)) return "boolean";
  const left = typeOf(e.left, scope), right = typeOf(e.right, scope);
  if (e.op === "+" && (left === "string" || right === "string")) return "string";
  return left;
}
function block(body: readonly Statement[], outer: Scope): string {
  const scope: Scope = new Map(outer);
  return `(do ${body.map(s => statement(s, scope)).join(" ")})`;
}
function statement(s: Statement, scope: Scope): string {
  switch (s.op) {
    case "return": return `(return ${expression(s.value)})`;
    case "assign": return `(set ${s.name} ${expression(s.value)})`;
    case "if": return `(if ${expression(s.condition)} ${block(s.then, scope)}${s.else ? " " + block(s.else, scope) : ""})`;
    case "define": {
      // The contract guarantees a type or an initial value.
      const type = s.type !== undefined ? s.type : typeOf(s.init, scope);
      scope.set(s.name, type);
      return `(${s.kind === "constant" ? "const" : "var"} ${s.name}:${type}${s.init ? " " + expression(s.init) : ""})`;
    }
  }
}
const locals = defineWriter({
  id: "locals-tree", accepts: portableV1R3, supports: portableV1R3.features,
  emit: ({ ir }) => ({ files: [{ name: ir.module.name + ".tree", code: ir.body.map(f =>
    `(function ${f.name} ${block(f.body, new Map(f.params.map(p => [p.name, p.type])))})`).join("\n") }] }),
});
const second = defineWriter({
  id: "second-tree", accepts: portableV1R2, supports: portableV1R2.features,
  emit({ ir }) {
    // @ts-expect-error Second revision statements have no assignment.
    const assigned = ir.body.some(f => f.body.some(s => s.op === "assign"));
    return { files: [{ name: "second.txt", code: String(assigned) }] };
  },
});
const claims = () => {
  // @ts-expect-error A second revision writer cannot claim assignment.
  defineWriter({ id: "claim", accepts: portableV1R2, supports: ["stmt.assign"], emit: () => ({}) });
};
let refusedClaim = false;
try { claims(); } catch { refusedClaim = true; }
assert(refusedClaim, "Second revision writer claimed assignment");

const source = { from: "lira", source: [
  "module shop", "define export function price(amount: number, member: boolean) -> number",
  "  define constant base = amount * 5", "  define variable total: number", "  if (member)",
  "    define constant cheap = base < 50", "    assign total = base", "  else", "    assign total = base + 3", "  return total",
].join("\n") } as const;
const result = createLira({ plugins: [locals, second] }).convert(source, { target: ["locals-tree", "second-tree", "json"] });
assert(!result.ok && result.files.length === 2, "Only the second revision writer refuses locals");
assert(result.files[0].code === "(function price (do (const base:number (* amount 5)) (var total:number) " +
  "(if member (do (const cheap:boolean (< base 50)) (set total base)) (do (set total (+ base 3)))) (return total)))", "Locals output: " + result.files[0].code);
assert(JSON.stringify(result.files[1]) === JSON.stringify(builtin(source, { target: "json" }).files[0]), "Builtin JSON parity");
assert(result.issues.map(i => `${i.keyword}:${i.line}`).join() === "decl.constant:3,decl.variable:4,decl.constant:6,stmt.assign:7,stmt.assign:9", "Refusals name locals and their lines");
const admitted = preparePortableV1(source, { contractRevision: portableV1R3.revision });
assert(admitted.ok && admitted.snapshot.contract === portableV1R3, "Explicit revision admission");
const strings = { from: "lira", source: [
  "module strings", "define function f(a:number,b:boolean) -> string",
  '  define constant left = a + "x"', '  define constant right = "y" + b', '  define constant fallback = "" or right',
  "  return left + fallback",
].join("\n") } as const;
const stringResult = createLira({ plugins: [locals] }).convert(strings, { target: "locals-tree" });
assert(stringResult.ok, "Mixed primitive concatenation is admitted");
assert(stringResult.files[0].code === '(function f (do (const left:string (+ a "x")) (const right:string (+ "y" b)) (const fallback:string (or "" right)) (return (+ left fallback))))', "Infer strings in both orientations and string or: " + stringResult.files[0].code);
console.log(JSON.stringify({ contract: portableV1R3.revision, files: result.files, issues: result.issues, strings: stringResult.files }));
