import { typescript } from "../api/typescript.mjs";
import { converter, failure, render } from "./preview.mjs";

const convert = converter(typescript);

export function previewTypeScript(source) {
  if (typeof source === "string" && source.length > 20000) return failure("TypeScript exceeds 20,000 characters.");
  const input = typeof source === "string" ? { from: "ts", source } : source;
  return render(convert(input));
}
