import { KIND_WORDS, MODIFIER_WORDS } from "../tools/lira_registry_runtime.mts";
import { entriesByRole } from "../tools/lira_registry.mts";

// During typing, allow the word under the caret to be a prefix. A complete
// document must still pass the real DSL parser before it can be previewed.
export const starts = ["module", "export", ...entriesByRole("operation")
  .map(e => e.preferred).filter(word => word !== "construct")];
const descriptors = [...MODIFIER_WORDS, ...KIND_WORDS];
const values = ["this", "true", "false", "null", "and", "or", "not",
  "list", "map", "call", "construct", "print", "append"];
const types = ["string", "number", "boolean", "null", "list", "map"];
export const keywords = new Set([...starts, ...descriptors, ...values, ...types,
  "as", "from", "all", "extends", "implements", "in", "inferred"]);

function tokens(line: string): [string, number][] {
  if (line.trimStart().startsWith("#")) return [];
  return [...line.matchAll(/"(?:[^"\\]|\\.)*"?|[A-Za-z_]\w*|\d+(?:\.\d+)?|->|!=|==|>=|<=|\S/g)].map(match => [match[0], match.index ?? 0]);
}

function collectNames(rows: [string, number][][]) {
  const names = new Set<string>();
  for (const row of rows) {
    const words = row.map(t => t[0]);
    const add = (name: string | undefined) => { if (name && /^[A-Za-z_]\w*$/.test(name)) names.add(name); };
    if (words[0] === "for") add(words[1]);
    if (words[0] === "import") {
      for (let i = 1; i < words.length; i++) {
        if (["import", ",", "as"].includes(words[i - 1])) add(words[i]);
      }
    }
    if (words[0] !== "define") continue;
    const k = words.findIndex(word => KIND_WORDS.has(word));
    if (k < 0) continue;
    if (words[k] !== "constructor") add(words[k + 1]);
    for (let i = k + 1; i < words.length && words[i] !== "="; i++) {
      if (["(", ","].includes(words[i - 1]) && words[i + 1] === ":") add(words[i]);
    }
  }
  return names;
}

function allowed(words: string[], i: number, names: Set<string>) {
  const [op] = words;
  const prev = words[i - 1];
  if (!i) return starts;
  if (op === "module") return i === 1 ? null : [];
  if (op === "else") return [];
  if (op === "import" || op === "export") {
    if ([op, ",", "as"].includes(prev)) return null;
    return ["as", "from"];
  }
  if (op === "for" && i <= 2) return i === 1 ? null : ["in"];
  if (op === "define") {
    const k = words.findIndex(word => KIND_WORDS.has(word));
    if (k < 0 || i <= k) return descriptors;
    if (i === k + 1 && words[k] !== "constructor") return null;
    if (!words.slice(0, i).includes("=")) {
      const before = words.slice(0, i);
      if (prev === "(" || (prev === "," && before.lastIndexOf("[") <= before.lastIndexOf("]"))) return null;
      if ([":", "->", "[", ","].includes(prev) && /^[A-Z]/.test(words[i])) return null;
      if (prev === "->") return [...types, "inferred", ...names]; // D060
      if ([":", "->", "[", ","].includes(prev)) return [...types, ...names];
      if (["extends", "implements"].includes(prev)) return null;
      return ["extends", "implements"];
    }
  }
  if (prev === ".") return null; // member name
  return [...values, ...names];
}

export function wordIssues(source: string, caret = -1) {
  const lines = source.split("\n");
  const rows = lines.map(tokens);
  const names = collectNames(rows);
  const issues: {line: number, start: number, word: string, message: string}[] = [];
  let offset = 0;
  for (const [index, row] of rows.entries()) {
    const words = row.map(t => t[0]);
    for (const [i, token] of row.entries()) {
      const word = token[0];
      const start = offset + token[1];
      const isWord = /^[A-Za-z_]/.test(word);
      if (isWord) {
        const choices = allowed(words, i, names);
        if (!choices || choices.includes(word)) continue;
        if (caret >= start && caret <= start + word.length &&
            choices.some(choice => choice.startsWith(word))) continue;
      } else if (i && (/^["0-9]/.test(word) ||
          /^(?:[()\[\].,:?+*/=<>-]|->|!=|==|>=|<=)$/.test(word) ||
          (word === "!" && caret === start + 1))) continue;
      issues.push({ line: index + 1, start, word, message: isWord
        ? `“${word}” is not a Lira keyword or a declared name here.`
        : `“${word}” is not valid here. Use Lira syntax.` });
    }
    offset += lines[index].length + 1;
  }
  return issues;
}

// Check new tokens only. Renaming a declaration may temporarily leave
// unresolved uses elsewhere. Keep those editable and block generation.
export function rejectedEdit(previous: string, next: string, caret: number, partial = false) {
  if (next.length > 20000) return { message: "The playground accepts up to 20,000 characters." };
  let start = 0;
  while (start < previous.length && previous[start] === next[start]) start++;
  let end = next.length;
  let oldEnd = previous.length;
  while (end > start && oldEnd > start && previous[oldEnd - 1] === next[end - 1]) {
    end--; oldEnd--;
  }
  if (end === start) return null;
  return wordIssues(next, partial ? caret : -1).find(issue =>
    issue.start < end && issue.start + issue.word.length >= start);
}

// Keep quoted text and comments out of the vocabulary strip.
export function usedKeywords(source: string) {
  const words = new Set<string>();
  for (const line of source.split("\n")) {
    for (const [word] of tokens(line)) if (keywords.has(word)) words.add(word);
  }
  return [...words];
}
