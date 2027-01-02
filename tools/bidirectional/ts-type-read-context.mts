// @ts-nocheck
// One isolated compiler unit owns its type origins, checker and diagnostics.
// The caller keeps the same origin map for IR path finalization.
import { ts } from "./platform.mts";
import { compilerComments } from "./ts-source-trivia.mts";

// LIRA-126: only compiler-proven tuple modifier/order errors keep their
// exact native tuple text. This preserves raw diagnostic excerpts without
// guessing whether a variadic generic rest is legal.
const TUPLE_FORM_DIAGNOSTICS = new Set([1257,1265,1266,2574,5085,5086,5087]);
// Compiler diagnostics can include the literal type syntax as their source
// excerpt. Keep affected newly modeled native forms exact, never normalize
// or suppress their diagnostic facts.
const NATIVE_GENERIC_FORM_DIAGNOSTICS = new Set([2314,2344,2707]);
const FUNCTION_TYPE_FORM_DIAGNOSTICS = new Set([1013,1014,1015,1016,1047,1048,1229,2369,2370,2371,2677,2680,2706,...NATIVE_GENERIC_FORM_DIAGNOSTICS]);
// Native structural forms preserve exact syntax when the isolated compiler
// diagnoses any part of the newly modeled form. Do not normalize excerpts.

export function createTypeReadContext({file, checker, diagnostics}, origins: any): any {
  const tupleDiagnostics = diagnostics.filter((d: any) =>TUPLE_FORM_DIAGNOSTICS.has(d.code));
  const functionTypeDiagnostics = diagnostics.filter((d: any) =>FUNCTION_TYPE_FORM_DIAGNOSTICS.has(d.code));
  // The single-unit compiler deliberately does not resolve other files. A
  // checker alias to an external module can hide a constraint error (TS2344)
  // or a structural incompatibility from this pass. Keep the newly modeled
  // native syntax exact at the smallest uncertain boundary when its writer
  // would respell any token/trivia that a project diagnostic might quote.
  function inferredClassShape(d: any): any {
    return d.members.some((m: any) =>{
      if(ts.isPropertyDeclaration(m)) return !m.type;
      if(ts.isMethodDeclaration(m)||ts.isGetAccessorDeclaration(m)) return !m.type || m.parameters.some((p: any) =>!p.type);
      if(ts.isConstructorDeclaration(m)||ts.isSetAccessorDeclaration(m)) return m.parameters.some((p: any) =>!p.type);
      return false;
    });
  }
  function externalTypeReference(n: any,seen: any=new Set()) {
    if(n.getSourceFile()!==file || !checker) return false;
    if(ts.isImportTypeNode(n)) return true;
    let name=ts.isTypeReferenceNode(n)?n.typeName:ts.isExpressionWithTypeArguments(n)?n.expression:ts.isTypeQueryNode(n)?n.exprName:ts.isComputedPropertyName(n)?n.expression:null;
    if(!name) return false;
    while(ts.isQualifiedName(name)||ts.isPropertyAccessExpression(name)) name=ts.isQualifiedName(name)?name.left:name.expression;
    if(!ts.isIdentifier(name)) return true;
    const symbol=checker.getSymbolAtLocation(name);
    if(!symbol || (symbol.flags&ts.SymbolFlags.Alias)) return true;
    const local=(symbol.declarations??[]).filter((d: any) =>d.getSourceFile()===n.getSourceFile());
    // Check query-dependent uncertainty before the visited-type guard: a
    // prior ordinary type reference to a class is not proof of its value type.
    if(local.length&&(ts.isTypeQueryNode(n)||ts.isComputedPropertyName(n))) return true;
    if(seen.has(symbol)) return false;
    seen.add(symbol);
    // Local value types can be inferred through arbitrarily many initializer,
    // factory and function-body references. The isolated checker cannot prove
    // their project-dependent types. A local typeof/computed-key symbol or a
    // class with inferred member types is uncertain, not a guessed constraint.
    // The caller still keeps valid original spellings structured when exact.
    // Local named type declarations can also transitively carry a constraint;
    // follow same-file type syntax only, with a visited set for recursion.
    return local.some((d: any) =>{
      if(ts.isModuleDeclaration(d)) return true;
      if(ts.isClassDeclaration(d)&&inferredClassShape(d)) return true;
      return (ts.isTypeAliasDeclaration(d)||ts.isTypeParameterDeclaration(d)||ts.isInterfaceDeclaration(d)||ts.isClassDeclaration(d)) && searchExternalTypeUse(d,seen);
    });
  }
  function searchExternalTypeUse(n: any,seen: any): any { return externalTypeReference(n,seen) || !!ts.forEachChild(n,(c: any) =>searchExternalTypeUse(c,seen)); }
  function hasExternalTypeUse(n: any): any { return searchExternalTypeUse(n,new Set()); }
  function inExternalTypeApplication(n: any): any {
    for(let parent=n.parent;parent;parent=parent.parent) {
      if((ts.isTypeReferenceNode(parent)||ts.isExpressionWithTypeArguments(parent)) && parent.typeArguments?.some((a: any) =>a.pos<=n.pos&&a.end>=n.end) && externalTypeReference(parent)) return true;
      if(ts.isStatement(parent)) break;
    }
    return false;
  }
  const hasStructuralDiagnostic = (n: any) => (n.getSourceFile()===file ? diagnostics : undefined)?.some((d: any) => d.start < n.end && d.end > n.getStart());
  const hasFunctionFormDiagnostic = (n: any) => (n.getSourceFile()===file ? functionTypeDiagnostics : undefined)?.some((d: any) =>d.start>=n.getStart() && d.end<=n.end);
  const hasGenericFormDiagnostic = (n: any) => (n.getSourceFile()===file ? functionTypeDiagnostics : undefined)?.some((d: any) =>NATIVE_GENERIC_FORM_DIAGNOSTICS.has(d.code) && d.start>=n.getStart() && d.end<=n.end);
  function tupleHasFormDiagnostic(n: any): any {
    return (n.getSourceFile()===file ? tupleDiagnostics : undefined)?.some((d: any) =>d.start>=n.getStart() && d.end<=n.end);
  }
  // New computation forms must not lose trivia formerly owned by opaque text.
  let comments;
  const hasInternalTypeTrivia = (n: any) => n.getSourceFile()===file && (comments??=compilerComments(file)).some((c: any) =>c.pos>=n.getStart(file)&&c.end<=n.end);
  const ownsTypeBinder = (p: any) => {
    if(p.getSourceFile()!==file || !checker || !ts.isIdentifier(p.name)) return false;
    const symbol=checker.getSymbolAtLocation(p.name);
    return !!symbol && !!(symbol.flags&ts.SymbolFlags.TypeParameter) && symbol.declarations?.includes(p)===true;
  };
  // LIRA-187: only a real named import alias or a local checker-confirmed
  // literal/unique-symbol identifier is admitted as exact computed type
  // syntax. The isolated alias may be unresolved across files; this is not
  // evidence of its value type or actual target identity.
  const ownsComputedTypeKey = (n: any) => {
    if(n.getSourceFile()!==file || !checker || !ts.isIdentifier(n) || n.getText()!==n.text) return false;
    const symbol=checker.getSymbolAtLocation(n);
    if(!symbol) return false;
    const local=(symbol.declarations??[]).filter((d: any) =>d.getSourceFile()===file);
    if(symbol.flags&ts.SymbolFlags.Alias) return local.some(ts.isImportSpecifier);
    if(!local.length) return false;
    const flags=checker.getTypeAtLocation(n).flags;
    return !!(flags&(ts.TypeFlags.UniqueESSymbol|ts.TypeFlags.StringLiteral|ts.TypeFlags.NumberLiteral));
  };
  // Compare actual raw compiler AST, not normalized parentheses or inferred types.
  function sameTypeSyntax(n: any, spelling: any): any {
    const candidate=ts.createSourceFile("type.ts","type __Lira = "+spelling+";",ts.ScriptTarget.ES2022,true);
    if(candidate.parseDiagnostics.length || candidate.statements.length!==1 || !ts.isTypeAliasDeclaration(candidate.statements[0])) return false;
    function shape(node: any): any{const a=[node.kind];if(typeof node.text==="string")a.push(node.text);if(ts.isTemplateLiteralToken(node))a.push(node.rawText);ts.forEachChild(node,(c: any) =>{a.push(shape(c));});return a;}
    return JSON.stringify(shape(n))===JSON.stringify(shape(candidate.statements[0].type));
  }
  return { origins, hasInternalTypeTrivia, ownsTypeBinder, ownsComputedTypeKey, sameTypeSyntax, hasExternalTypeUse, inExternalTypeApplication, hasStructuralDiagnostic, hasFunctionFormDiagnostic, hasGenericFormDiagnostic, tupleHasFormDiagnostic };
}
