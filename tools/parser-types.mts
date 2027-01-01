// Type expressions: inferred results, parseType and trailing annotations.
import { topLevelIndex } from "./parser-helpers.mts";

function splitTopLevel(text: any, sep: any) {
  const parts: any[] = [];
  let depthParen = 0;
  let depthBracket = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "(") depthParen += 1;
    else if (ch === ")") depthParen -= 1;
    else if (ch === "[") depthBracket += 1;
    else if (ch === "]") depthBracket -= 1;
    else if (ch === sep && depthParen === 0 && depthBracket === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter((p) => p.length);
}

// D060: `-> inferred` asks the checker to infer the result type from the
// return statements, like an omitted TypeScript annotation. IR: returns null.
const INFERRED = Symbol("inferred");
function parseReturnType(text: any) {
  return text.trim() === "inferred" ? INFERRED : parseType(text);
}

function parseType(text: any): any {
  const s = text.trim();
  if (!s) throw new Error("empty type");
  // D071: function(number, string) -> boolean. A trailing ? belongs to the result.
  if (s.startsWith("function(")) {
    const close = topLevelIndex(s, ")", 9);
    const rest = close === -1 ? "" : s.slice(close + 1).trim();
    if (!rest.startsWith("->")) throw new Error(`function type needs -> result: ${JSON.stringify(s)}`);
    return { kind: "function", params: splitTopLevel(s.slice(9, close), ",").map(parseType), returns: parseType(rest.slice(2)) };
  }
  if (s.endsWith("?") && s.length > 1) {
    return { kind: "nullable", inner: parseType(s.slice(0, -1).trim()) };
  }
  // LIRA-84: record[name: type, ...]
  if (s.startsWith("record[") && s.endsWith("]")) {
    const fields: any = splitTopLevel(s.slice(7, -1), ",").map((part: any): any => {
      const colon = topLevelIndex(part, ":");
      if (colon === -1 || !/^[A-Za-z_]\w*$/.test(part.slice(0, colon).trim())) throw new Error(`record type fields are name: type: ${JSON.stringify(s)}`);
      return { name: part.slice(0, colon).trim(), type: parseType(part.slice(colon + 1)) };
    });
    return { kind: "record", fields };
  }
  if (s.startsWith("list[") && s.endsWith("]")) {
    return { kind: "list", element: parseType(s.slice(5, -1)) };
  }
  if (s.startsWith("map[") && s.endsWith("]")) {
    const inner = s.slice(4, -1);
    const parts = splitTopLevel(inner, ",");
    if (parts.length !== 2) {
      throw new Error(`map type requires key and value: ${JSON.stringify(s)}`);
    }
    return { kind: "map", key: parseType(parts[0]), value: parseType(parts[1]) };
  }
  if (/^[A-Za-z_][\w]*$/.test(s)) return s;
  throw new Error(`invalid type: ${JSON.stringify(s)}`);
}

function splitTrailingType(header: any) {
  let depthParen = 0;
  let depthBracket = 0;
  let colon = -1;
  for (let i = 0; i < header.length; i += 1) {
    const ch = header[i];
    if (ch === "(") depthParen += 1;
    else if (ch === ")") depthParen -= 1;
    else if (ch === "[") depthBracket += 1;
    else if (ch === "]") depthBracket -= 1;
    else if (ch === ":" && depthParen === 0 && depthBracket === 0) {
      colon = i;
      break;
    }
  }
  if (colon === -1) return { header, valueType: null };
  const left = header.slice(0, colon).trim();
  const right = header.slice(colon + 1).trim();
  if (!/(?:^|\s)[A-Za-z_][\w]*$/.test(left)) return { header, valueType: null };
  return { header: left, valueType: parseType(right) };
}

export { splitTopLevel, INFERRED, parseReturnType, parseType, splitTrailingType };
