#!/usr/bin/env node
// Corpus coverage report (LIRA-75). Reads TypeScript and Python files from the
// directories given on the command line, never executes them, and reports how
// much of each file Lira models and which constructs stay opaque.
// Usage: node tools/corpus_report.mts [--paths] <dir>...
// Without --paths only aggregate counts are printed, so a report about a
// private project names no files.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parse as parseTs } from "@mmilad/lira/typescript";
import { parse as parsePy } from "@mmilad/lira/python";
import { keywordsOf, blockers, isOpaqueKeyword, WRITERS } from "./keywords.mts";

const args = process.argv.slice(2);
const showPaths = args.includes("--paths");
const roots = args.filter(a => a !== "--paths");
if (!roots.length) throw Error("Usage: node tools/corpus_report.mts [--paths] <dir>...");
const skip = new Set(["node_modules", ".git", "dist", "build", "coverage", ".venv", "__pycache__"]);
const files: { root: string, full: string }[] = [];
for (const root of roots) {
  (function walk(dir) {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) { if (!skip.has(name)) walk(full); continue; }
      if (/\.(m?ts|tsx|py)$/.test(name) && !name.endsWith(".d.ts")) files.push({ root, full });
    }
  })(root);
}

const totals = { files: 0, unreadable: 0, lines: 0, nodes: 0, opaque: 0, opaqueChars: 0, chars: 0 };
const opaqueKinds = new Map<string, number>(), targetBlocks: Record<string, Map<string, number>> = Object.fromEntries(Object.keys(WRITERS).map(t => [t, new Map<string, number>()]));
const perFile: { rel: string, read: boolean, nodes?: number, opaque?: number, targets?: Record<string, boolean> }[] = [];
const add = (map: Map<string, number>, key: string, n = 1) => map.set(key, (map.get(key) ?? 0) + n);
for (const { root, full } of files) {
  const source = readFileSync(full, "utf8");
  const py = full.endsWith(".py");
  const r = py ? parsePy({ from: "py", source, moduleName: "m" }) : parseTs({ from: "ts", source });
  totals.files++; totals.lines += source.split("\n").length; totals.chars += source.length;
  const rel = path.relative(root, full);
  if (!r.ir) { totals.unreadable++; perFile.push({ rel, read: false }); continue; }
  const found = keywordsOf(r.ir);
  let opaque = 0, opaqueChars = 0;
  for (const { keyword, path: at } of found) {
    if (!isOpaqueKeyword(keyword)) continue;
    opaque++; add(opaqueKinds, keyword);
    const node = at.split("/").slice(1).reduce((v: any, k: string) => v?.[k], r.ir);
    opaqueChars += node?.text?.length ?? 0;
  }
  totals.nodes += found.length; totals.opaque += opaque; totals.opaqueChars += opaqueChars;
  const targets: Record<string, boolean> = {};
  for (const t of Object.keys(WRITERS)) {
    const b = blockers(r.ir, t);
    targets[t] = b.length === 0;
    for (const k of new Set(b.map(x => x.keyword))) add(targetBlocks[t], k);
  }
  perFile.push({ rel, read: true, nodes: found.length, opaque, targets });
}

const pct = (a: number, b: number) => b ? (100 * a / b).toFixed(1) + "%" : "—";
const top = (map: Map<string, number>, n = 15) => [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
const out = [];
out.push(`Files: ${totals.files} (${totals.lines} lines), unreadable: ${totals.unreadable}`);
out.push(`Keyword uses: ${totals.nodes}, opaque: ${totals.opaque} (${pct(totals.opaque, totals.nodes)})`);
out.push(`Source characters inside opaque nodes: ${pct(totals.opaqueChars, totals.chars)} (opaque nodes never nest)`);
for (const t of Object.keys(WRITERS)) {
  out.push(`Files convertible to ${t}: ${perFile.filter(f => f.read && f.targets?.[t]).length}/${totals.files}`);
}
out.push("", "| Opaque construct | Uses |", "|---|---|", ...top(opaqueKinds).map(([k, n]) => `| ${k} | ${n} |`));
for (const t of Object.keys(WRITERS)) {
  out.push("", `| Blocks ${t} (non-opaque keywords) | Files |`, "|---|---|",
    ...top(new Map([...(targetBlocks[t] ?? [])].filter(([k]) => !isOpaqueKeyword(k)))).map(([k, n]) => `| ${k} | ${n} |`));
}
if (showPaths) {
  out.push("", "| File | Keyword uses | Opaque | " + Object.keys(WRITERS).join(" | ") + " |", "|---|---|---|" + Object.keys(WRITERS).map(() => "---").join("|") + "|");
  for (const f of perFile) {
    out.push(f.read ? `| ${f.rel} | ${f.nodes} | ${f.opaque} | ${Object.values(f.targets ?? {}).map(ok => ok ? "yes" : "no").join(" | ")} |`
      : `| ${f.rel} | unreadable | | ${Object.keys(WRITERS).map(() => "").join(" | ")} |`);
  }
}
console.log(out.join("\n"));
