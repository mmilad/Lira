// @ts-nocheck
// Lexical subset of TS literal type spellings. Keep raw tokens, not rounded
// JS numbers or cooked strings. This helper has no TypeScript dependency.
const digits = "[0-9](?:_?[0-9])*";
const radix = "(?:0[xX][0-9a-fA-F](?:_?[0-9a-fA-F])*|0[bB][01](?:_?[01])*|0[oO][0-7](?:_?[0-7])*)";
const decimal = `(?:${digits}(?:\\.(?:${digits})?)?|\\.${digits})(?:[eE][+-]?${digits})?`;
const numeric = new RegExp(`^(?:-\\s*)?(?:${radix}|${decimal})$`);
const bigint = new RegExp(`^(?:-\\s*)?(?:${radix}|${digits})n$`);
const single = /^'(?:[^'\\\r\n]|\\(?:\r\n|[\s\S]))*'$/u;
const double = /^"(?:[^"\\\r\n]|\\(?:\r\n|[\s\S]))*"$/u;
const template = /^`(?:[^`\\$]|\$(?!\{)|\\[\s\S])*`$/u;
export function validNativeTypeLiteral(form: any, text: any): any {
  if (typeof text !== "string") return false;
  if (form === "string") return single.test(text) || double.test(text);
  if (form === "number") return numeric.test(text);
  if (form === "bigint") return bigint.test(text);
  if (form === "boolean") return text === "true" || text === "false";
  if (form === "template") return template.test(text);
  return false;
}
