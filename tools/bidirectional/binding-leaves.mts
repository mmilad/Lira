// @ts-check
/** @param {import("../../api/ir.mts").BindingPattern | import("../../api/ir.mts").BindingName} node
 * @param {string} path
 * @returns {{name: string, path: string}[]} */
export function bindingLeaves(node: any, path: string): {name: string, path: string}[] {
  if (node.kind === "ts.binding_name") return [{ name: node.name, path }];
  return node.elements.flatMap((e: any, i: number) => e.kind === "ts.hole" ? []
    : bindingLeaves(e.target, path + "/elements/" + i + "/target"));
}
