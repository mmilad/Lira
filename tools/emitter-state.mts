// Shared emitter state: modifier lookup and the active TS/Python/trace contexts.
export function mod(node: any, name: any) {
  return Boolean(node.modifiers && node.modifiers[name]);
}

export let tsContext: any = null;
export let pyContext: any = null;
export let trace: any = null;
export function setTsContext(value: any) { tsContext = value; }
export function setPyContext(value: any) { pyContext = value; }
export function setTrace(value: any) { trace = value; }
