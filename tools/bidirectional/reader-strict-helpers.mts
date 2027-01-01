import { ts } from "./platform.mjs";

// Shared strict-proof helpers. Per-conversion compiler state arrives on ctx.
type NodeLike = any;

export interface StrictHelperContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  bindingNames(name: any): any[];
}

export function bindStrictHelpers(ctx: StrictHelperContext) {
  const { K, file, checker, diagnostics, bindingNames } = ctx;
  const strictBinaryTokens = new Set(["+", "-", "*", "/", "<", ">", "<=", ">=", "===", "!==", "&&", "||"]);
  const strictIdentifier = (n: NodeLike) => ts.isIdentifier(n) && n.getText(file) === n.text;
  const strictOperator = (n: NodeLike) => ts.isBinaryExpression(n) && strictBinaryTokens.has(n.operatorToken.getText(file));
  const strictPrefix = (n: NodeLike) => ts.isPrefixUnaryExpression(n) && [K.ExclamationToken, K.MinusToken].includes(n.operator);
  const strictRootKind = (n: NodeLike) => strictOperator(n) || strictPrefix(n) || ts.isConditionalExpression(n) || ts.isParenthesizedExpression(n);
  function strictSimpleReceiver(n: NodeLike): boolean {
    return strictIdentifier(n) || n.kind === K.ThisKeyword || ts.isPropertyAccessExpression(n) && !n.questionDotToken && !ts.isOptionalChain(n) && strictIdentifier(n.name) && strictSimpleReceiver(n.expression);
  }
  function strictSyntax(n: NodeLike): boolean {
    if (strictOperator(n)) return strictSyntax(n.left) && strictSyntax(n.right);
    if (strictPrefix(n)) return strictSyntax(n.operand);
    if (ts.isConditionalExpression(n)) return strictSyntax(n.condition) && strictSyntax(n.whenTrue) && strictSyntax(n.whenFalse);
    if (ts.isParenthesizedExpression(n)) return strictSyntax(n.expression);
    if (strictSimpleReceiver(n)) return true;
    if (ts.isCallExpression(n) && !n.questionDotToken && !ts.isOptionalChain(n) && !n.typeArguments && strictSimpleReceiver(n.expression)) return n.arguments.every(strictSyntax);
    if (ts.isElementAccessExpression(n) && !n.questionDotToken && !ts.isOptionalChain(n) && strictSimpleReceiver(n.expression)) return strictSyntax(n.argumentExpression);
    return ts.isStringLiteral(n) || ts.isNumericLiteral(n) && Number.isFinite(Number(n.text)) || [K.TrueKeyword, K.FalseKeyword, K.NullKeyword].includes(n.kind);
  }
  // A default parameter has its own temporal environment. Admission uses
  // the compiler's real symbol and declaration rather than name matching in
  // the function body. Later/self parameter references may be diagnosed by
  // the compiler and are kept as-is; recovered body-only locals are not.
  function strictDefaultReferences(root: NodeLike, owner: NodeLike) {
    let ok = true;
    function walk(n: NodeLike) {
      if (!ok) return;
      if (n.kind === K.ThisKeyword) { ok = false; return; }
      if (ts.isIdentifier(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) {
        if (n.text === "arguments") { ok = false; return; }
        const symbol = checker.getSymbolAtLocation(n), ds = symbol?.declarations ?? [];
        if (n.text === "undefined" && symbol?.name === "undefined" && !symbol.valueDeclaration && !ds.length) return;
        if (!symbol || !(symbol.flags & ts.SymbolFlags.Value) || ds.length !== 1 || ds[0].getSourceFile() !== file || symbol.flags & ts.SymbolFlags.Alias) { ok = false; return; }
        if (ts.findAncestor(ds[0], (x: NodeLike) => x === owner.body)) { ok = false; return; }
        if (ts.isParameter(ds[0]) && ds[0].parent !== owner) { ok = false; return; }
      }
      ts.forEachChild(n, walk);
    }
    walk(root); return ok;
  }
  // Structural header diagnostics are shared by the overload group and
  // a selected ordinary same-source function value binder. Do not treat
  // unrelated body/use-site diagnostics or missing type names as recovery.
  const strictStructuralHeaderCodes = new Set([1014, 1015, 1016, 1047, 1048, 1090, 1098, 1138, 1139, 1225, 1229, 1273, 1274, 1277, 1346, 1390, 2313, 2368, 2369, 2370, 2371, 2372, 2373, 2396, 2463, 2523, 2524, 2677, 2680, 2706, 2744]);
  const inDeclarationHeader = (diag: NodeLike, d: NodeLike) => diag.start < (d.body?.getStart(file) ?? d.end) && d.getStart(file) < diag.end;
  const structurallyDiagnosedHeader = (d: NodeLike) => diagnostics.some((diag: NodeLike) => strictStructuralHeaderCodes.has(diag.code) && inDeclarationHeader(diag, d));
  // Compiler recovery can expose the original library symbol even when a
  // source-level global declaration competes with it. Require the exact
  // intrinsic declaration set and independently exclude those binders.
  function exactLibrarySymbol(sym: NodeLike, name: string, expected: readonly (readonly [string, number, number, number])[]) {
    const ds = sym?.declarations;
    return sym?.name === name && ds?.length === expected.length && expected.every(([f, k, start, end]) => ds.filter((x: NodeLike) => x.getSourceFile().fileName === f && x.kind === k && x.getStart() === start && x.end === end).length === 1);
  }
  function competingGlobal(statements: readonly NodeLike[], name: string, global: boolean, typeOnly = false): boolean {
    const named = (id: NodeLike) => !!id && ts.isIdentifier(id) && id.text === name;
    return statements.some((st: NodeLike) => {
      if (ts.isModuleDeclaration(st) && (st.flags & ts.NodeFlags.GlobalAugmentation) && st.body && ts.isModuleBlock(st.body)) return competingGlobal(st.body.statements, name, true, typeOnly);
      if (!global) return false;
      if (ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st) || ts.isModuleDeclaration(st)) return named(st.name);
      if (!typeOnly && ts.isVariableStatement(st)) return st.declarationList.declarations.some((d: NodeLike) => bindingNames(d.name).some(named));
      if (!typeOnly && ts.isFunctionDeclaration(st)) return named(st.name);
      return false;
    });
  }
  return {
    strictIdentifier, strictOperator, strictPrefix, strictRootKind, strictSimpleReceiver, strictSyntax,
    strictDefaultReferences, inDeclarationHeader, structurallyDiagnosedHeader, exactLibrarySymbol, competingGlobal,
  };
}
