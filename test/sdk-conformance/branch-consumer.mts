import { convert as builtin } from "@mmilad/lira";
import { defineWriter, createLira, portableV1, portableV1R2, preparePortableV1,
  type PortableExpressionV1, type PortableStatementV1, type PortableAdmissionV1, type PortableRevisionV1 } from "@mmilad/lira/plugin";

// Second contract revision (LIRA-208): an independent writer for if/else next
// to an unchanged writer for the first revision, in one scope.
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
const expression = (e: PortableExpressionV1): string =>
  e.kind === "literal" ? JSON.stringify(e.value) : e.kind === "ref" ? e.name
    : `(${e.op} ${expression(e.left)} ${expression(e.right)})`;
const block = (body: readonly PortableStatementV1<"lira.portable.v1.r2">[]): string => `(do ${body.map(statement).join(" ")})`;
function statement(s: PortableStatementV1<"lira.portable.v1.r2">): string {
  switch (s.op) {
    case "return": return `(return ${expression(s.value)})`;
    case "if": return `(if ${expression(s.condition)} ${block(s.then)}${s.else ? " " + block(s.else) : ""})`;
  }
}
const branches = defineWriter({
  id: "branch-tree", accepts: portableV1R2, supports: portableV1R2.features,
  emit: ({ ir }) => ({ files: [{ name: ir.module.name + ".tree", code: ir.body.map(f => `(function ${f.name} ${block(f.body)})`).join("\n") }] }),
});
let firstCalls = 0;
const first = defineWriter({
  id: "first-tree", accepts: portableV1, supports: portableV1.features,
  emit({ ir }) {
    firstCalls++;
    // First revision bodies hold returns only, so no narrowing is needed.
    return { files: [{ name: ir.module.name + ".first", code: ir.body.flatMap(f => f.body.map(s => expression(s.value))).join("\n") }] };
  },
});
// @ts-expect-error A first revision writer cannot claim if.
const claim = () => defineWriter({ id: "claim", accepts: portableV1, supports: ["stmt.if"], emit: () => ({}) });
let refusedClaim = false;
try { claim(); } catch { refusedClaim = true; }
assert(refusedClaim, "First revision writer claimed if");

const lira = createLira({ plugins: [branches, first] });
const plain = { from: "lira", source: "module plain\ndefine function twice(x: number) -> number\n  return x * 2" } as const;
const branched = { from: "lira", source: [
  "module grade", "define export function grade(points: number) -> string",
  "  if (points >= 90)", '    return "A"', "  else", "    if (points >= 50)", '      return "B"', '  return "C"',
].join("\n") } as const;

const both = lira.convert(plain, { target: ["branch-tree", "first-tree"] });
assert(both.ok && both.files.length === 2, "Both revisions read a plain program");
assert(both.files[0].contractRevision === "lira.portable.v1.r2" && both.files[1]?.contractRevision === "lira.portable.v1.r1", "Contract identity per writer");
const mixed = lira.convert(branched, { target: ["branch-tree", "first-tree", "json"] });
assert(!mixed.ok && mixed.files.length === 2 && firstCalls === 1, "Only the first revision writer refuses if");
assert(mixed.files[0].code === '(function grade (do (if (>= points 90) (do (return "A")) (do (if (>= points 50) (do (return "B"))))) (return "C")))', "Branch output");
assert(JSON.stringify(mixed.files[1]) === JSON.stringify(builtin(branched, { target: "json" }).files[0]), "Builtin JSON parity");
assert(mixed.issues.length === 2 && mixed.issues.every(i => i.target === "first-tree" && i.keyword === "stmt.if" && i.path && i.line), "Refusal names if and its place");
// Type arguments cannot select a runtime revision without its value.
const invalidAdmissionCalls = () => {
  // @ts-expect-error r2 requires an explicit runtime revision.
  preparePortableV1<"lira.portable.v1.r2">(plain);
  // @ts-expect-error Empty options do not select r2.
  preparePortableV1<"lira.portable.v1.r2">(plain, {});
  // @ts-expect-error An r1 value cannot select r2 either.
  preparePortableV1<"lira.portable.v1.r2">(plain, { contractRevision: portableV1.revision });
};
type Exact<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type AssertExact<T extends true> = T;
const defaultAdmission = preparePortableV1(plain);
const emptyAdmission = preparePortableV1(plain, {});
const versionAdmission = preparePortableV1(plain, { documentVersion: 1 });
const firstAdmission = preparePortableV1(plain, { contractRevision: portableV1.revision });
const admitted = preparePortableV1(branched, { contractRevision: "lira.portable.v1.r2" });
const explicitAdmission = preparePortableV1<"lira.portable.v1.r2">(branched, { contractRevision: portableV1R2.revision });
function admitSelected(revision: PortableRevisionV1) {
  return preparePortableV1(plain, { contractRevision: revision });
}
type DefaultType = AssertExact<Exact<typeof defaultAdmission, PortableAdmissionV1>>;
type EmptyType = AssertExact<Exact<typeof emptyAdmission, PortableAdmissionV1>>;
type VersionType = AssertExact<Exact<typeof versionAdmission, PortableAdmissionV1>>;
type FirstType = AssertExact<Exact<typeof firstAdmission, PortableAdmissionV1>>;
type SecondType = AssertExact<Exact<typeof admitted, PortableAdmissionV1<"lira.portable.v1.r2">>>;
type ExplicitType = AssertExact<Exact<typeof explicitAdmission, PortableAdmissionV1<"lira.portable.v1.r2">>>;
type SelectedType = AssertExact<Exact<ReturnType<typeof admitSelected>, PortableAdmissionV1<PortableRevisionV1>>>;
for (const result of [defaultAdmission, emptyAdmission, versionAdmission, firstAdmission]) {
  assert(result.ok && result.snapshot.contract === portableV1, "Default/explicit r1 admission");
}
assert(admitted.ok && admitted.snapshot.contract === portableV1R2 && admitted.snapshot.document.ir.body[0].body[0].op === "if", "Explicit revision admission");
assert(explicitAdmission.ok && explicitAdmission.snapshot.contract === portableV1R2, "Explicit generic r2 admission");
for (const descriptor of [portableV1, portableV1R2]) {
  const selected = admitSelected(descriptor.revision);
  assert(selected.ok && selected.snapshot.contract === descriptor, "Widened revision admission");
}
console.log(JSON.stringify({ contracts: [portableV1.revision, portableV1R2.revision], plain: both.files, branched: mixed.files, issues: mixed.issues }));
