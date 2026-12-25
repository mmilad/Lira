import { defineWriter, portableV1, type PortableExpressionV1, type WriterIssue } from "@mmilad/lira/plugin";

// This independent fixture writes a small textual AST representation, not a
// native language or semantic-equivalence claim. The check demonstrates an
// additional bounded numeric literal domain beyond structural features.
function render(e: PortableExpressionV1): string {
  switch (e.kind) {
    case "literal": return JSON.stringify(e.value);
    case "ref": return e.name;
    case "binary": return "(" + e.op + " " + render(e.left) + " " + render(e.right) + ")";
  }
}
function checkNumber(e: PortableExpressionV1, path: string, issues: WriterIssue[]) {
  if (e.kind === "literal" && e.type === "number" && (!Number.isSafeInteger(e.value) || Math.abs(e.value) > 1024)) {
    issues.push({ code: "mock-numeric-domain", message: "Mock integer literal domain exceeded.", path });
  }
  if (e.kind === "binary") {
    checkNumber(e.left,path+"/left",issues);
    checkNumber(e.right,path+"/right",issues);
  }
}
export let checks=0, emits=0;
export const mock = defineWriter({
  id:"mock-tree",version:"0.1.0",accepts:portableV1,supports:[
    "decl.function","mod.export","type.number","stmt.return","expr.ref","expr.literal.number","expr.binary.*",
  ],
  check({ir}) {
    checks++;
    const issues: WriterIssue[]=[];
    ir.body.forEach((f,i)=>f.body.forEach((s,j)=>checkNumber(s.value,`/body/${i}/body/${j}/value`,issues)));
    return issues;
  },
  emit({ir,at,symbolAt}) {
    emits++;
    if (at("/module")!==ir.module || symbolAt("/body/0")?.name!==ir.body[0]?.name) throw Error("Unexpected host identity");
    return {files:[{name:ir.module.name+".tree",code:ir.body.map(f=>
      `(function ${f.name} (${f.params.map(p=>p.name+":"+p.type).join(" ")}) ${f.returns} ${f.body.map(s=>"(return "+render(s.value)+")").join(" ")})`
    ).join("\n")}]};
  },
});
