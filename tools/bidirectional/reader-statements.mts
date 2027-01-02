import type { Node, SourceFile, TypeChecker } from "typescript";
import type { TypeReadContext } from "./reader-types.mts";
import type { ReaderProfile } from "./reader-profile.mts";
import { ts } from "./platform.mts";
import { identifier, reject, Unsupported } from "./reader-helpers.mts";
import { flags, returnType, type } from "./reader-types.mts";
import { compilerComments } from "./ts-source-trivia.mts";
import { TriviaRefusal } from "./ts-trivia-preserve.mts";
import { bindNativeStatementBlocks } from "./reader-statement-native-blocks.mts";
import { bindNativeStatementLoops } from "./reader-statement-native-loops.mts";

// Statement and control-flow walkers. Shared conversion state arrives on ctx.
export type Modeled = any;
export interface StatementWalkerContext {
  K: typeof ts.SyntaxKind;
  file: SourceFile;
  checker: TypeChecker;
  diagnostics: readonly { code: number; start: number; end: number; text?: string }[];
  typeContext: TypeReadContext;
  origins: WeakMap<object, Node>;
  scopeNames: Map<Node, Modeled>;
  mark(n: Node, value: Modeled): Modeled;
  declare(n: Node, value: Modeled): Modeled;
  ref(n: Node, value: Modeled, symbol?: unknown): Modeled;
  checkpoint(): { refs: number; decls: number; kept: number };
  rollback(state: { refs: number; decls: number; kept: number }): void;
  guard(model: (n: Node) => Modeled, key: "op"): (n: Node) => Modeled;
  expr(n: Node): Modeled;
  call(n: Node, standalone?: boolean): Modeled;
  argument(n: Node): Modeled;
  access(n: Node): Modeled;
  skipParens(n: Node): Node;
  nativeOperator(n: Node): Modeled | null;
  nativeYield(n: Node): Modeled;
  nativeIife(n: Node): Modeled | null;
  nativeAwait(n: Node): Modeled;
  modelExpr(n: Node): Modeled;
  bindingPattern(n: Node): Modeled;
  variableGroup(n: Node): Modeled;
  nativeInstantiation(n: Node, d: Node, stmt: Node): Modeled | null | undefined;
  inputParameter(n: Node): Modeled;
  uniqueBinding(n: Node): boolean;
  strictIdentifier(n: Node): boolean;
  structurallyDiagnosedHeader(n: Node): boolean;
  isGlobal(n: Node, name: string): boolean;
  bareReturnedArrow(n: Node, value: Modeled): boolean;
  bareReturnedArrowSyntax(n: Node): boolean;
  strictReturnedConditionals: WeakSet<object>;
  strictBareReturns: WeakSet<object>;
  strictDirectElseIfConditions: WeakMap<object, any>;
  directElseIfArmFlags(site: unknown): Record<string, unknown>;
  strictUnbracedThenSite(n: Node, value: Modeled): unknown;
  strictUnbracedThens: WeakMap<object, unknown>;
  strictOverloadReturnSite(n: Node, value: Modeled): unknown;
  strictOverloadReturns: WeakMap<object, unknown>;
  strictOverloadAssignmentSite(n: Node, value: Modeled): any;
  strictOverloadAssignments: WeakMap<object, unknown>;
  strictOverloadArrowArgumentSite(n: Node, value: Modeled): any;
  strictOverloadArrowArguments: WeakMap<object, unknown>;
  strictOverloadGuardSite(n: Node, value: Modeled): any;
  strictOverloadGuards: WeakMap<object, unknown>;
  expressionSyntaxLeaves: WeakMap<object, unknown>;
  containsOpaque(value: unknown): boolean;
  nestedNativeNodes: Set<Node>;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
  forClauseDepth: number;
  profile: ReaderProfile;
}

export function bindStatementWalkers(ctx: StatementWalkerContext) {
  const {
    K, file, checker, diagnostics, typeContext, origins, scopeNames,
    mark, declare, ref, checkpoint, rollback, guard,
    expr, call, argument, access, skipParens, nativeOperator, nativeYield, nativeIife, nativeAwait, modelExpr,
    bindingPattern, variableGroup, nativeInstantiation, inputParameter, uniqueBinding,
    strictIdentifier, structurallyDiagnosedHeader, isGlobal,
    bareReturnedArrow, bareReturnedArrowSyntax, strictReturnedConditionals, strictBareReturns,
    strictDirectElseIfConditions, directElseIfArmFlags,
    strictUnbracedThenSite, strictUnbracedThens,
    strictOverloadReturnSite, strictOverloadReturns,
    strictOverloadAssignmentSite, strictOverloadAssignments,
    strictOverloadArrowArgumentSite, strictOverloadArrowArguments,
    strictOverloadGuardSite, strictOverloadGuards,
    expressionSyntaxLeaves, containsOpaque, nestedNativeNodes, profile,
  } = ctx;
  const {
    lexicalBlockMode, nativeAnyCatchMode, nativeCatchPatternMode, nativeDestructuringAssignMode,
    nativeDoWhileMode, nativeForAwaitMode, nativeForInMode, nativeMemberSwitchMode,
    nativeStringSwitchMode, nativeSwitchMode, nativeUnknownCatchMode, signedClauseMode, signedMode,
  } = profile;
  function variable(n: any) {
    const list = n.declarationList;
    const token = list.getFirstToken();
    if (list.declarations.length > 1) return variableGroup(n);
    if (list.declarations.length !== 1 || ![K.LetKeyword, K.ConstKeyword].includes(token.kind))
      reject(list, "Expected a single let or const");
    const d = list.declarations[0];
    if (d.exclamationToken || (token.kind === K.ConstKeyword && !d.initializer)) reject(d);
    const value = declare(d, {
      op: "define", kind: token.kind === K.ConstKeyword ? "constant" : "variable",
      name: identifier(d.name), modifiers: flags(n, ["export"]),
    });
    if (d.type) value.type = type(typeContext, d.type);
    if (d.initializer) value.init = nativeInstantiation(d.initializer,d,n)??expr(d.initializer);
    return mark(n, value);
  }

  function branch(n: any) {
    return ts.isBlock(n) ? n.statements.map(statement) : [statement(n)];
  }


  const nativeForms: any = {};
  const statement = guard(modelStatement, "op");
  function modelStatement(n: any): Modeled {
    if((nativeSwitchMode||nativeStringSwitchMode||nativeMemberSwitchMode)&&ts.isSwitchStatement(n))return nativeForms.nativeSwitch(n);
    if(nativeForInMode&&ts.isForInStatement(n))return nativeForms.nativeForIn(n);
    if(nativeForAwaitMode&&ts.isForOfStatement(n)&&n.awaitModifier)return nativeForms.nativeForAwait(n);
    if(nativeDoWhileMode&&ts.isDoStatement(n))return nativeForms.nativeDoWhile(n);
    if(lexicalBlockMode&&ts.isBlock(n))return nativeForms.standaloneLexicalBlock(n);
    if(ts.isFunctionDeclaration(n)) return nestedFunction(n);
    if (ts.isReturnStatement(n)) {
      const value=n.expression?expr(n.expression):null,result=mark(n,{op:"return",value});
      if(bareReturnedArrow(n,value)){result.bareReturnedArrow=true;strictBareReturns.add(result);}
      else if(bareReturnedArrowSyntax(n)){
        // The syntactic owner may later fail complete modeled LIRA-222
        // admission. Never leave a new conditional island under that owner.
        const hasNew=(v: any) =>v&&typeof v==="object"&&(strictReturnedConditionals.has(v)||Object.values(v).some(hasNew));
        if(hasNew(value))throw new TriviaRefusal({pos:n.getStart(file),end:n.end},"Strict returned-arrow conditional grouping requires the complete modeled bare arrow owner");
      }
      return result;
    }
    if (ts.isVariableStatement(n)) return variable(n);
    if (ts.isForOfStatement(n) && !n.awaitModifier && ts.isVariableDeclarationList(n.initializer)) {
      const list = n.initializer;
      const d = list.declarations[0];
      if (d && !ts.isIdentifier(d.name)) {
        const mode = list.getFirstToken()!.getText();
        if (!["const", "let"].includes(mode) || list.declarations.length !== 1 || d.type || d.initializer || d.exclamationToken) reject(n);
        return mark(n, { op: "ts.for_of", mode, iterable: expr(n.expression),
          pattern: bindingPattern(d.name), body: branch(n.statement) });
      }
      if (list.getFirstToken()!.kind !== K.ConstKeyword || list.declarations.length !== 1 || d.type || d.initializer)
        reject(list, "Expected for (const name of items)");
      const loop = declare(d, { op: "for", name: identifier(d.name) });
      loop.iterable = expr(n.expression);
      loop.body = branch(n.statement);
      return mark(n, loop);
    }
    // LIRA-111 (D108): for (init; condition; update) body, TypeScript only.
    // A let or const initializer declares its names as define nodes (links
    // bind to them; TypeScript gives each iteration its own let binding).
    // Clauses are kept as written, never desugared into a while loop.
    if (ts.isForStatement(n)) {
      const loop: any = { op: "ts.for", init: [], condition: null, update: [], body: [] };
      const init = n.initializer;
      if (init && ts.isVariableDeclarationList(init)) {
        const token = init.getFirstToken();
        if (![K.LetKeyword, K.ConstKeyword].includes(token!.kind)) reject(init, "Expected let or const");
        const kind = token!.kind === K.ConstKeyword ? "constant" : "variable";
        loop.init = init.declarations.map((d: any) => {
          if (!ts.isIdentifier(d.name) || d.exclamationToken || (kind === "constant" && !d.initializer)) reject(d, "Expected a plain declarator");
          const value = declare(d, { op: "define", kind, name: identifier(d.name), modifiers: {} });
          if (d.type) value.type = type(typeContext, d.type);
          if (d.initializer) value.init = clauseValue(d.initializer);
          return value;
        });
      } else if (init) loop.init = forClause(init);
      if (n.condition) loop.condition = clauseValue(n.condition);
      if (n.incrementor) loop.update = forClause(n.incrementor);
      loop.body = branch(n.statement);
      return mark(n, loop);
    }
    if ((ts.isBreakStatement(n) || ts.isContinueStatement(n)) && !n.label) {
      return mark(n, { op: ts.isBreakStatement(n) ? "break" : "continue" });
    }
    if (ts.isWhileStatement(n)) {
      return mark(n, { op: "while", condition: expr(n.expression), body: branch(n.statement) });
    }
    // D090: try with catch and/or finally. A catch binding is a plain name.
    if (ts.isTryStatement(n)) {
      const node: any = { op: "try", body: branch(n.tryBlock), catch: null, finally: null };
      const c = n.catchClause;
      if (c) {
        const d = c.variableDeclaration;
        if (d && ts.isObjectBindingPattern(d.name)) {
          // A finite ordinary function owner with a genuinely resolved
          // thrown formal and a single, lexically owned shorthand binding.
          const block=n.parent,fn=block?.parent,p=(fn as any)?.parameters?.[0],pat=d.name,e=pat.elements[0];
          const thrown=n.tryBlock.statements[0],returned=c.block.statements[0];
          const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
          const owned=(id: any,decl: any) =>{const s=checker.getSymbolAtLocation(id);return s?.declarations?.length===1&&s.valueDeclaration===decl&&s.declarations[0]===decl;};
          const same=(id: any,binder: any) =>plain(id)&&checker.getSymbolAtLocation(id)===checker.getSymbolAtLocation(binder);
          ctx.actualExpressionComments??=compilerComments(file);
          if(!nativeCatchPatternMode||!fn||!ts.isFunctionDeclaration(fn)||fn.parent!==file||!plain(fn.name)||!owned(fn.name,fn)||
             fn.body!==block||(block as any).statements.length!==1||(block as any).statements[0]!==n||fn.asteriskToken||fn.typeParameters||fn.type||
             fn.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||fn.parameters.length!==1||fn.parameters.hasTrailingComma||
             !p||!plain(p.name)||(p.name as any).text==="this"||(p.name as any).text===fn.name!.text||!owned(p.name,p)||p.type?.kind!==K.AnyKeyword||p.type.getText(file)!=="any"||
             p.initializer||p.questionToken||p.dotDotDotToken||p.modifiers?.length||n.finallyBlock||
             d.parent!==c||d.initializer||d.type?.kind!==K.AnyKeyword||d.type.getText(file)!=="any"||pat.parent!==d||
             pat.elements.length!==1||pat.elements.hasTrailingComma||!e||!ts.isBindingElement(e)||e.parent!==pat||
             e.propertyName||e.initializer||e.dotDotDotToken||!plain(e.name)||(e.name as any).text===(p.name as any).text||(e.name as any).text===fn.name!.text||!owned(e.name,e)||
             checker.getSymbolsInScope(n.tryBlock,ts.SymbolFlags.Value).some((s: any) =>s.name===(e.name as any).text)||
             n.tryBlock.statements.length!==1||!thrown||!ts.isThrowStatement(thrown)||!same(thrown.expression,(p.name as any))||
             c.block.statements.length!==1||!returned||!ts.isReturnStatement(returned)||!same(returned.expression,(e.name as any))||
             diagnostics.some((x: any) =>x.start<fn.end&&fn.getStart(file)<x.end)||
             ctx.actualExpressionComments.some((x: any) =>x.pos<fn.end&&fn.getStart(file)<x.end))reject(d,"Unsupported catch binding pattern");
          node.catch=mark(d,{pattern:bindingPattern(pat),type:type(typeContext,d.type,true),body:branch(c.block)});
          return mark(n,node);
        }
        if (d && (!ts.isIdentifier(d.name) || d.initializer)) reject(d, "A catch binding needs a plain name");
        if(d?.type){
          const K=ts.SyntaxKind,symbol=checker.getSymbolAtLocation(d.name);
          const parts=d.getChildren(file),header=c.getChildren(file);
          ctx.actualExpressionComments??=compilerComments(file);
          // Keep the earlier opaque treatment except the actual plain owned
          // exact UnknownKeyword or AnyKeyword in its independent read lane;
          // do not infer from a type alias.
          const admittedType=(nativeUnknownCatchMode&&d.type.kind===K.UnknownKeyword&&d.type.getText(file)==="unknown")||
            (nativeAnyCatchMode&&d.type.kind===K.AnyKeyword&&d.type.getText(file)==="any");
          if(!admittedType||d.parent!==c||d.type.parent!==d||
            !/^[A-Za-z_$][\w$]*$/.test((d.name as any).text)||(d.name as any).getText(file)!==(d.name as any).text||
            parts.length!==3||parts[0]!==d.name||parts[1].kind!==K.ColonToken||parts[1].getText(file)!==":"||parts[2]!==d.type||
            header.length!==5||header[0].kind!==K.CatchKeyword||header[1].kind!==K.OpenParenToken||header[2]!==d||header[3].kind!==K.CloseParenToken||header[4]!==c.block||
            symbol?.declarations?.length!==1||symbol.declarations[0]!==d||symbol.valueDeclaration!==d||
            diagnostics.some((x: any) =>x.start<c.block.getStart(file)&&c.getStart(file)<x.end)||
            ctx.actualExpressionComments.some((x: any) =>x.pos<c.block.getStart(file)&&c.getStart(file)<x.end))reject(d,"Unsupported typed catch binding");
          node.catch=declare(d,{name:identifier(d.name),type:type(typeContext,d.type,true),body:branch(c.block)});
        }else node.catch = d ? declare(d, { name: identifier(d.name), body: branch(c.block) }) : { name: null, body: branch(c.block) };
      }
      if (n.finallyBlock) node.finally = branch(n.finallyBlock);
      return mark(n, node);
    }
    if (ts.isThrowStatement(n)) {
      const e = n.expression;
      // LIRA-32: Error(m) and new Error(m) build the same error. The message
      // is any expression; the checker requires a string.
      if ((ts.isNewExpression(e) || ts.isCallExpression(e)) && isGlobal(e.expression, "Error") && !e.typeArguments &&
          e.arguments?.length === 1 && !ts.isSpreadElement(e.arguments[0])) {
        return mark(n, { op: "throw", value: expr(e.arguments[0]) });
      }
      if (e) return mark(n, {op:"ts.throw", value:expr(e), text:e.getText()});
      reject(n, "Throw requires an expression");
    }
    if (ts.isIfStatement(n)) {
      const value=mark(n, { op: "if", condition: expr(n.expression), then: branch(n.thenStatement),
        else: n.elseStatement ? branch(n.elseStatement) : null });
      const directElseIf=strictDirectElseIfConditions.get(value.else?.[0]?.condition);
      if(directElseIf?.outer===n){value.directElseIf=true;const flags=directElseIfArmFlags(directElseIf);directElseIf.armFlags=flags;Object.assign(value,flags);}
      const site=strictUnbracedThenSite(n,value);if(site){value.unbracedThen=true;strictUnbracedThens.set(value,site);}
      else{const overload=strictOverloadReturnSite(n,value);if(overload){value.unbracedThen=true;strictOverloadReturns.set(value,overload);}}
      const assignment=strictOverloadAssignmentSite(n,value);if(assignment){assignment.set.value.bareAssignmentRhs=true;strictOverloadAssignments.set(assignment.set.value,assignment);}
      const arrowArgument=strictOverloadArrowArgumentSite(n,value);if(arrowArgument){arrowArgument.lambda.bareArrowArgument=true;arrowArgument.lambda.text=arrowArgument.arrow.getText(file);if(arrowArgument.bare)value.unbracedThen=true;strictOverloadArrowArguments.set(arrowArgument.lambda,arrowArgument);}
      const guard=strictOverloadGuardSite(n,value);if(guard){if(!guard.grouped){Object.assign(value.condition,{bareOverloadGuardCondition:true,operator:"!",text:guard.root.getText(file)});expressionSyntaxLeaves.set(value.condition,{operator:guard.operator});}if(guard.bare)value.bareOverloadGuardThen=true;strictOverloadGuards.set(value,guard);}
      return value;
    }
    if (ts.isExpressionStatement(n)) {
      if(nativeDestructuringAssignMode){const assignment=nativeForms.nativeDestructuringAssign(n);if(assignment)return assignment;}
      const e = n.expression;
      if(ts.isYieldExpression(e))return mark(n,{op:"ts.native_expression_statement",value:nativeYield(e),text:n.getText()});
      if(ts.isCallExpression(e)) {
        const immediate=nativeIife(e);
        if(immediate)return mark(n,{op:"ts.native_expression_statement",value:immediate,text:n.getText()});
      }
      if (ts.isCallExpression(e) && e.expression.kind === K.SuperKeyword && !e.typeArguments)
        return mark(n, { op: "super", args: e.arguments.map(argument) });
      if (ts.isCallExpression(e)) {
        const before = checkpoint();
        try {
          return mark(n, call(e, true));
        } catch (error) {
          if (!(error instanceof Unsupported)) throw error;
          rollback(before);
        }
        const value = modelExpr(e);
        if (value.kind !== "invoke" && value.kind !== "ts.chain") reject(n);
        // (obj).method() and (obj.field).method() lose their grouping
        // in an invoke and would reparse as ordinary name-path calls.
        if (value.kind === "invoke" && ["ref", "member", "opaque"].includes(value.receiver.kind)) reject(n);
        return mark(n, { op: "ts.expression", value });
      }
      // LIRA-31 (D082): await on one direct call, as a statement.
      if(ts.isAwaitExpression(e)) {
        if(ts.isCallExpression(skipParens(e.expression))) {
          const before=checkpoint();try{
            const immediate=nativeIife(skipParens(e.expression));
            if(immediate)return mark(n,{op:"ts.native_expression_statement",value:mark(e,{kind:"ts.await",expr:immediate,text:e.getText()}),text:n.getText()});
            return mark(n,{op:"await",value:call(skipParens(e.expression))});
          }catch(error){if(!(error instanceof Unsupported))throw error;rollback(before);}
        }
        return mark(n,{op:"ts.native_expression_statement",value:nativeAwait(e),text:n.getText()});
      }
      // LIRA-83: shared compound assignment retains its exact native operator.
      // LIRA-132: ++/-- must not lower to += 1/-= 1 (coercion and BigInt).
      const compound: Record<number, string> = { [K.PlusEqualsToken]: "+", [K.MinusEqualsToken]: "-", [K.AsteriskEqualsToken]: "*", [K.SlashEqualsToken]: "/" };
      if (ts.isBinaryExpression(e) && compound[e.operatorToken.kind] && (ts.isIdentifier(e.left) || (ts.isPropertyAccessExpression(e.left) && !e.left.questionDotToken))) {
        return mark(n, update(e.left, compound[e.operatorToken.kind], expr(e.right)));
      }
      if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.EqualsToken) {
        if (ts.isIdentifier(e.left)) return mark(n, ref(e.left,
          { op: "assign", name: identifier(e.left), value: expr(e.right) }));
        if (ts.isPropertyAccessExpression(e.left) || ts.isElementAccessExpression(e.left)) {
          const target = expr(e.left), right = expr(e.right);
          // LIRA-198: an opaque lvalue would be parenthesized by the shared
          // set writer and reimport as a different statement. Keep the actual
          // native operator spelling and already modeled children instead.
          if (target.kind === "opaque") {
            const text = e.getText();
            return mark(n, {op:"ts.operator_statement", value:mark(e, {kind:"ts.assignment_expression", operator:"=", target, right, text}), text});
          }
          return mark(n, { op: "set", target, value: right });
        }
      }
      const native = nativeOperator(skipParens(e));
      if (native) return mark(n, {op:"ts.operator_statement", value:native, text:e.getText()});
    }
    reject(n);
  }

  // LIRA-111 (D108): a for clause is a comma list of simple steps in source
  // order: ++ and -- (with their prefix or postfix form), compound and plain
  // assignment and calls. Anything else, and explicit parentheses, keep the
  // whole loop opaque.
  function forClause(e: any): any[] {
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.CommaToken) return [...forClause(e.left), ...forClause(e.right)];
    const compound: Record<number, string> = { [K.PlusEqualsToken]: "+", [K.MinusEqualsToken]: "-", [K.AsteriskEqualsToken]: "*", [K.SlashEqualsToken]: "/" };
    if ((ts.isPrefixUnaryExpression(e) || ts.isPostfixUnaryExpression(e)) && [K.PlusPlusToken, K.MinusMinusToken].includes(e.operator)) {
      const step = update(e.operand, e.operator === K.PlusPlusToken ? "+" : "-", { kind: "literal", type: "number", value: 1 });
      return [mark(e, { ...step, form: ts.isPrefixUnaryExpression(e) ? "prefix" : "postfix" })];
    }
    if (ts.isBinaryExpression(e) && compound[e.operatorToken.kind]) return [mark(e, update(e.left, compound[e.operatorToken.kind], clauseValue(e.right)))];
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.EqualsToken) {
      if (ts.isIdentifier(e.left)) return [mark(e, ref(e.left, { op: "assign", name: identifier(e.left), value: clauseValue(e.right) }))];
      if (ts.isPropertyAccessExpression(e.left) && !e.left.questionDotToken)
        return [mark(e, { op: "set", target: access(e.left), value: clauseValue(e.right) })];
    }
    if (ts.isCallExpression(e) && e.expression.kind !== K.SuperKeyword) return [mark(e, call(e, true))];
    reject(e, "Unsupported for clause");
  }
  // A clause value the writer prints bare: parentheses there would be dropped,
  // so a parenthesized value keeps the loop opaque. So does a value the reader
  // cannot model at the root of a clause (a?.[0], i in a): the writer would
  // parenthesize its text, and the reprint would read back differently. An
  // unmodeled part below a modeled value is still opaque text there.
  // The one exception is a signed literal in exactly the writer's own grouping:
  // default native output spells it (-2) in every position, so a loop that
  // starts at -2 must read back from that spelling (GitHub #112). Strict source
  // trivia prints it bare, and there an authored group still keeps the text.
  const writtenSignedLiteral = (e: any) => signedMode && signedClauseMode && ts.isPrefixUnaryExpression(e.expression) &&
    e.expression.operator === K.MinusToken && (ts.isNumericLiteral(e.expression.operand) || ts.isBigIntLiteral(e.expression.operand)) &&
    e.getText(file) === `(${e.expression.getText(file)})`;
  function clauseValue(e: any) {
    if (ts.isParenthesizedExpression(e) && !writtenSignedLiteral(e)) reject(e, "A parenthesized for clause keeps its text");
    let value;
    ctx.forClauseDepth++;
    try { value = expr(e); } finally { ctx.forClauseDepth--; }
    if (value.kind === "opaque") reject(e, "An unmodeled for clause keeps the loop's text");
    return value;
  }

  function update(target: any, operator: any, value: any) {
    if (ts.isIdentifier(target) || (ts.isPropertyAccessExpression(target) && !target.questionDotToken))
      return { op: "update", target: access(target), operator, value };
    reject(target, "Compound assignment needs a name or a property as its target");
  }

  // Only an ordinary direct function-body declaration. Block-level function
  // declarations have distinct Annex B/strict-mode rules and remain opaque.
  // The text is authoritative for native emission; projected children and
  // bindings are rechecked on JSON read, never treated as edited native code.
  function nestedFunction(n: any) {
    const unique=[n,...n.parameters].map(uniqueBinding).every(Boolean);
    if(!unique)reject(n,"Ambiguous nested declaration keeps authentic source");
    if(!n.name||!n.body||n.asteriskToken||n.typeParameters||n.modifiers?.length||
       !ts.isBlock(n.parent)||!ts.isFunctionLike(n.parent.parent)||n.parent.parent.body!==n.parent) reject(n);
    if(n.parameters.some((p: any) =>!ts.isIdentifier(p.name)||p.modifiers?.length)) reject(n);
    const value=declare(n,{op:"ts.nested_function",name:identifier(n.name),params:n.parameters.map(inputParameter),returns:returnType(typeContext, n,n.type,true),body:n.body.statements.map(statement),text:n.getText()});
    nestedNativeNodes.add(n);
    return value;
  }

  Object.assign(nativeForms, bindNativeStatementBlocks(ctx, modelStatement), bindNativeStatementLoops(ctx, modelStatement));
  return { statement, variable, branch, nestedFunction, modelStatement };
}
