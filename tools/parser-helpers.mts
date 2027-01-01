// Shared parser helpers: diagnostics, indent, IDs and top-level scans.

function issue(message: any, rules: any = [], line: any = null, details: any = {}) {
  const out = { legal: false, error: message, rules, ...details };
  if (line != null) out.line = line;
  return { message, rules, line, ...details, toDict: () => out };
}

function indentWidth(line: any) {
  return line.length - line.replace(/^ */, "").length;
}

function makeId(prefix: any, name: any) {
  return `${prefix}_${String(name).replace(/[^\w]/g, "_")}`;
}

// Index of the first `ch` outside parentheses, brackets and strings, or -1.
function topLevelIndex(text: any, ch: any, from: any = 0) {
  let depth = 0, inString = false;
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (inString) { if (c === "\\") i += 1; else if (c === '"') inString = false; continue; }
    if (c === ch && depth === 0) return i;
    if (c === '"') inString = true;
    else if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
  }
  return -1;
}

export { issue, indentWidth, makeId, topLevelIndex };
