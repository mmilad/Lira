// Reports how many Recognizer catalog snippets convert from TypeScript to
// portable Lira without blocking issues. Reads only; never runs the snippets.
// Usage: node test/consumers/recognizer-coverage.mts [--cases]
import { readFileSync } from "node:fs";
import { convert } from "../../api/typescript.mts";
import { isRecord, parseJson } from "../helpers/test-types.mts";

interface CatalogCase { id: string; source: string }
const catalog = parseJson(readFileSync(new URL("./recognizer-catalog.json", import.meta.url), "utf8"));
if (!isRecord(catalog) || !Array.isArray(catalog.cases)) throw Error("Recognizer catalog is missing cases");
const cases = catalog.cases.map((entry): CatalogCase => {
  if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.source !== "string") throw Error("Recognizer catalog case is incomplete");
  return { id: entry.id, source: entry.source };
});
const blockers = (source: string, externals = false) => {
  const { issues } = convert({ from: "ts", source, externals }, { target: ["lira"] });
  return [...new Set(issues.filter((i) => i.blocking).map((i) => i.keyword ?? `${i.code}: ${i.message}`))];
};
const rows = cases.map((c) => ({ id: c.id, keys: blockers(c.source) }));
const clean = rows.filter((r) => r.keys.length === 0);
const any = new Map<string, number>(), only = new Map<string, number>();
for (const r of rows) {
  for (const k of r.keys) any.set(k, (any.get(k) ?? 0) + 1);
  if (r.keys.length === 1) only.set(r.keys[0], (only.get(r.keys[0]) ?? 0) + 1);
}
console.log(`Recognizer catalog: ${clean.length}/${rows.length} snippets convert to portable Lira`);
// LIRA-85: snippets are fragments, so also count them with names defined elsewhere assumed external.
const assumed = cases.filter((c) => blockers(c.source, true).length === 0).length;
console.log(`With externals assumed (externals: true): ${assumed}/${rows.length}`);
// LIRA-76: opaque share, the IR nodes kept as unmodeled source text.
let withOpaque = 0, opaque = 0, nodes = 0;
for (const c of cases) {
  const { ir } = convert({ from: "ts", source: c.source }, { target: ["ir"] });
  let mine = 0;
  (function walk(v: unknown) {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(walk);
    if (!isRecord(v)) return;
    if (v.op || v.kind) { nodes++; if (v.op === "opaque" || v.kind === "opaque") { mine++; return; } }
    Object.values(v).forEach(walk);
  })(ir?.body);
  opaque += mine;
  if (mine) withOpaque++;
}
console.log(`Opaque: ${opaque} of ${nodes} IR nodes (${(100 * opaque / nodes).toFixed(1)}%) in ${withOpaque} snippets`);
console.log("\n| Blocking keyword or issue | Cases | Only blocker |\n|---|---|---|");
for (const [k, n] of [...any].sort((a, b) => b[1] - a[1])) console.log(`| ${k.replace(/\|/g, "\\|").slice(0, 90)} | ${n} | ${only.get(k) ?? 0} |`);
if (process.argv.includes("--cases")) for (const r of rows) console.log(r.id, r.keys.join(" ; ") || "clean");
