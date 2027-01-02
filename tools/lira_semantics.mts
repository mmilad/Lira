// Public checker entry. Internals import the owner modules directly.
import { checkInitOrder } from "./semantics/init_order.mjs";
import { checkPass } from "./semantics-pass.mts";
import { display } from "./semantics-types.mts";

export { STD_METHODS, STD_STATICS } from "./semantics-types.mts";

export function checkBindings(body: any, report: any, options: any = {}) {
  checkInitOrder(body, report);
  const inferredCallables = body.flatMap((n: any) => [n, ...(n.members ?? [])]).filter((n: any) => n.returns === null && n.params);
  if (!inferredCallables.length) return checkPass(body, report, options, null);
  const results = new Map();
  for (let k = 0; k <= inferredCallables.length; k++) {
    const learned = results.size;
    checkPass(body, () => {}, { ...options, printTypes: null, indexTypes: null, orderTypes: null, exprTypes: null, textTypes: null, recordParts: null, listCalls: null, stdCalls: null, positions: null }, { results, final: false });
    if (results.size === learned) break;
  }
  checkPass(body, report, options, { results, final: true });
}

export function displayType(type: any) {
  return display(type);
}
