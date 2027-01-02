// Parameter lists and import/export items.
import { splitTopLevel, parseType } from "./parser-types.mts";

function parseImportItems(chunk: any) {
  const items: any[] = [];
  for (const raw of chunk.split(",")) {
    const part = raw.trim();
    if (!part) continue;
    let m = part.match(/^([A-Za-z_][\w]*)\s+as\s+([A-Za-z_][\w]*)$/);
    if (m) {
      items.push({ name: m[1], alias: m[2] });
      continue;
    }
    m = part.match(/^([A-Za-z_][\w]*)$/);
    if (m) {
      items.push({ name: m[1], alias: null });
      continue;
    }
    throw new Error(`invalid import item: ${JSON.stringify(part)}`);
  }
  return items;
}

function splitParamsAndRest(text: any) {
  // returns { beforeParams, paramsText, afterParams } if (...) present at top level
  const open = text.indexOf("(");
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") {
      depth -= 1;
      if (depth === 0) {
        return {
          before: text.slice(0, open).trim(),
          paramsText: text.slice(open + 1, i).trim(),
          after: text.slice(i + 1).trim(),
        };
      }
    }
  }
  throw new Error("unclosed parameter list");
}

function parseParams(paramsText: any, contextual: any = false) {
  if (!paramsText) return [];
  return splitTopLevel(paramsText, ",").map((part) => {
    const colon = part.indexOf(":");
    if (colon === -1 && contextual && /^[A-Za-z_]\w*$/.test(part.trim())) return { name: part.trim(), type: null };
    if (colon === -1) throw new Error(`invalid parameter: ${JSON.stringify(part)}`);
    const name = part.slice(0, colon).trim();
    const typeText = part.slice(colon + 1).trim();
    if (!/^[A-Za-z_][\w]*$/.test(name)) {
      throw new Error(`invalid parameter name: ${JSON.stringify(name)}`);
    }
    return { name, type: parseType(typeText) };
  });
}

export { parseImportItems, splitParamsAndRest, parseParams };
