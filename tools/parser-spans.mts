// Source spans and IR normalization after a successful review.

// LIRA-36: the source range of each declaration and statement, keyed by IR
// path: its line without indentation and trailing spaces, in UTF-16 offsets.
function lineSpans(text: any, body: any, locations: any) {
  const starts = [0];
  for (const match of text.matchAll(/\r?\n/g)) starts.push(match.index + match[0].length);
  const spans: any = {};
  (function walk(value: any, path: any) {
    if (!value || typeof value !== "object") return;
    const line = locations.get(value);
    if (line) {
      const start = starts[line - 1];
      const raw = text.slice(start, starts[line] ?? text.length).replace(/\r?\n$/, "");
      const indent = raw.length - raw.trimStart().length;
      spans[path] = { start: start + indent, end: start + raw.trimEnd().length };
    }
    for (const [k, child] of Object.entries(value)) walk(child, path + "/" + k);
  })(body, "/body");
  return spans;
}

function normalizeIr(node: any): any {
  if (Array.isArray(node)) return node.map(normalizeIr);
  if (node && typeof node === "object") {
    const out: any = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === "modifiers" && v && typeof v === "object") {
        out[k] = Object.fromEntries(
          Object.entries(v)
            .filter(([, mv]) => mv)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([mk]) => [mk, true]),
        );
      } else {
        out[k] = normalizeIr(v);
      }
    }
    return out;
  }
  return node;
}

export { lineSpans, normalizeIr };
