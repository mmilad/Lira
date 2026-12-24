// @ts-check
/** @param {import("../../api/ir.mjs").BindingPattern | import("../../api/ir.mjs").BindingName} node
 * @param {string} path
 * @returns {{name: string, path: string}[]} */
export function bindingLeaves(node, path) {
  if (node.kind === "ts.binding_name") return [{ name: node.name, path }];
  return node.elements.flatMap((e, i) => e.kind === "ts.hole" ? []
    : bindingLeaves(e.target, path + "/elements/" + i + "/target"));
}
