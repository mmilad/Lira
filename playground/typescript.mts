import { typescript } from "../api/typescript.mts";
import { converter, failure, render } from "./preview.mts";

const convert = converter(typescript);

export function previewTypeScript(source: string | { from?: string; source: string; reader?: string }) {
  if (typeof source === "string" && source.length > 20000) return failure("TypeScript exceeds 20,000 characters.");
  const input = typeof source === "string" ? { from: "ts", source } : { from: source.from ?? "ts", source: source.source, ...(source.reader ? { reader: source.reader } : {}) };
  return render(convert(input));
}
