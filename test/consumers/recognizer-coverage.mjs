// Reports how many Recognizer catalog snippets convert from TypeScript to
// portable Lira without blocking issues. Reads only; never runs the snippets.
// Usage: node test/consumers/recognizer-coverage.mjs [--cases]
import { readFileSync } from "node:fs";
import { convert } from "../../api/typescript.mjs";

const { cases } = JSON.parse(readFileSync(new URL("./recognizer-catalog.json", import.meta.url), "utf8"));
const blockers = (source) => {
  const { issues } = convert({ from: "ts", source }, { target: ["lira"] });
  return [...new Set(issues.filter((i) => i.blocking).map((i) => i.keyword ?? `${i.code}: ${i.message}`))];
};
const rows = cases.map((c) => ({ id: c.id, keys: blockers(c.source) }));
const clean = rows.filter((r) => r.keys.length === 0);
const any = new Map(), only = new Map();
for (const r of rows) {
  for (const k of r.keys) any.set(k, (any.get(k) ?? 0) + 1);
  if (r.keys.length === 1) only.set(r.keys[0], (only.get(r.keys[0]) ?? 0) + 1);
}
console.log(`Recognizer catalog: ${clean.length}/${rows.length} snippets convert to portable Lira`);
console.log("\n| Blocking keyword or issue | Cases | Only blocker |\n|---|---|---|");
for (const [k, n] of [...any].sort((a, b) => b[1] - a[1])) console.log(`| ${k.replace(/\|/g, "\\|").slice(0, 90)} | ${n} | ${only.get(k) ?? 0} |`);
if (process.argv.includes("--cases")) for (const r of rows) console.log(r.id, r.keys.join(" ; ") || "clean");
