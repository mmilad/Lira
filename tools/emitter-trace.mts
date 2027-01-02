// Source-map tracing around emitter output.
import { trace, setTrace } from "./emitter-state.mts";

const OPEN = "\uE000", MID = "\uE001", CLOSE = "\uE002";
const MARKERS = /[\uE000-\uE002]/;
function indexPaths(ir: any) {
  const paths = new WeakMap();
  (function index(value: any, path: any) {
    if (!value || typeof value !== "object") return;
    paths.set(value, path);
    for (const [k, child] of Object.entries(value)) index(child, path + "/" + k);
  })(ir, "");
  return paths;
}
const traced = (emit: any) => (node: any, ...rest: any[]) => {
  const out = emit(node, ...rest);
  const path = trace?.paths?.get(node);
  if (path === undefined) return out;
  // Keep surrounding whitespace outside the markers, so code that trims or
  // tests line ends behaves exactly as without tracing.
  const lead = /^\s*/.exec(out)![0], tail = /\s*$/.exec(out.slice(lead.length))![0];
  return lead + OPEN + path + MID + out.slice(lead.length, out.length - tail.length) + CLOSE + tail;
};

export function traceEmission(ir: any, run: any) {
  if (MARKERS.test(JSON.stringify(ir))) return null;
  setTrace({ paths: null });
  let raw;
  try { raw = run(); } finally { setTrace(null); }
  let code = "";
  const stack: any[] = [], map: any[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === OPEN) {
      const mid = raw.indexOf(MID, i);
      stack.push({ path: raw.slice(i + 1, mid), start: code.length });
      i = mid;
    } else if (ch === CLOSE) {
      const { path, start } = stack.pop();
      let a = start, b = code.length;
      while (a < b && /\s/.test(code[a])) a++;
      while (b > a && /\s/.test(code[b - 1])) b--;
      if (a < b) map.push({ start: a, end: b, path });
    } else code += ch;
  }
  map.sort((x: any, y: any) => x.start - y.start || y.end - x.end);
  return { code, map };
}

export { MARKERS, indexPaths, traced };
