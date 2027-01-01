import type { Node, SourceFile, TypeChecker } from "typescript";
import type { TypeReadContext } from "./reader-types.mts";
import { ts } from "./platform.mjs";
import { identifier, opaque, reject, Unsupported } from "./reader-helpers.mts";
import { flags, modeledType, nativeInterfaceHeritage, nativeTypeMember, nativeTypeParameters, needsNativeInterface, plainRecord, returnType, simpleTypeParameters, type } from "./reader-types.mts";
import { hasNativeConstructorOperatorDefault, hasNativeConstructorProjection, isNativeConstGenericShape, isNativeDefaultClassShape, provedMixedRuntimeDefaultImport, provedRuntimeDefaultImport } from "./native-projections.mjs";
import { compilerComments } from "./ts-source-trivia.mjs";

// Declaration, import and export walkers. Shared conversion state arrives on ctx.
type Modeled = any;
export interface DeclarationWalkerContext {
  K: typeof ts.SyntaxKind;
  file: SourceFile;
  checker: TypeChecker;
  diagnostics: readonly { code: number; start: number; end: number; text?: string }[];
  typeContext: TypeReadContext;
  origins: WeakMap<object, Node>;
  scopeNames: Map<Node, Modeled>;
  declaredNodes: Node[];
  references: { value: Modeled; token: Node; symbol: unknown }[];
  opaqueNodes: Set<Node>;
  opaqueOrder: Node[];
  mark(n: Node, value: Modeled): Modeled;
  declare(n: Node, value: Modeled): Modeled;
  ref(n: Node, value: Modeled, symbol?: unknown): Modeled;
  checkpoint(): { refs: number; decls: number; kept: number };
  rollback(state: { refs: number; decls: number; kept: number }): void;
  guard(model: (n: Node) => Modeled, key: "op" | "kind"): (n: Node) => Modeled;
  parameter(n: Node): Modeled;
  modelParameter(n: Node, exact?: boolean): Modeled;
  inputParameter(n: Node): Modeled;
  statement(n: Node): Modeled;
  variable(n: Node): Modeled;
  expr(n: Node): Modeled;
  nativeIife(n: Node): Modeled | null;
  nativeAsyncGenerator(n: Node): Modeled;
  nativeGenerator(n: Node): Modeled;
  moduleSpelling(n: Node): Modeled;
  typeParameters(n: Node, value: Modeled): void;
  uniqueBinding(n: Node): boolean;
  strictIdentifier(n: Node): boolean;
  containsOpaque(value: unknown): boolean;
  strictConstructorBinderType(p: Node, legacy: unknown): unknown;
  recoveredAmbiguousReference(n: Node): boolean;
  duplicateDiagnostics: readonly { start: number; end: number }[];
  exactParameter(n: Node): Modeled;
  signatureNodes: Set<Node>;
  overloadHeaderModels: WeakMap<object, Modeled>;
  nativeCallableNodes: Set<Node>;
  nativeTypeDeclarationNodes: Set<Node>;
  computedNativeNodes: Set<Node>;
  typeSyntaxLeaves: WeakMap<object, unknown>;
  priorClassRoots: Map<Node, Modeled>;
  priorInterfaceRoots: Map<Node, Modeled>;
  sideEffectImports: boolean;
  mixedRuntimeDefaultImportMode: boolean;
  runtimeDefaultImportMode: boolean;
  nativeAsyncGeneratorMode: boolean;
  nativeClassExtendsMode: boolean;
  nativeClassImplementsMode: boolean;
  nativeConstGenericMode: boolean;
  nativeDefaultClassMode: boolean;
  nativeDefaultFunctionMode: boolean;
  overloadConditionMode: boolean;
  directElseIfMode: boolean;
  predicateInstanceofMode: boolean;
  overloadGuardMode: boolean;
  actualExpressionComments: readonly { pos: number; end: number }[] | undefined;
}

export function bindDeclarationWalkers(ctx: DeclarationWalkerContext) {
  const {
    K, file, checker, diagnostics, typeContext, origins, scopeNames, declaredNodes, references,
    opaqueNodes, opaqueOrder, mark, declare, ref, checkpoint, rollback, guard,
    parameter, modelParameter, inputParameter, statement, variable, expr,
    nativeIife, nativeAsyncGenerator, nativeGenerator, moduleSpelling, typeParameters,
    uniqueBinding, strictIdentifier, containsOpaque, strictConstructorBinderType,
    recoveredAmbiguousReference, duplicateDiagnostics, exactParameter, signatureNodes,
    overloadHeaderModels, nativeCallableNodes, nativeTypeDeclarationNodes, computedNativeNodes,
    typeSyntaxLeaves, priorClassRoots, priorInterfaceRoots,
    sideEffectImports, mixedRuntimeDefaultImportMode, runtimeDefaultImportMode,
    nativeAsyncGeneratorMode, nativeClassExtendsMode, nativeClassImplementsMode, nativeConstGenericMode,
    nativeDefaultClassMode, nativeDefaultFunctionMode, overloadConditionMode, directElseIfMode,
    predicateInstanceofMode, overloadGuardMode,
  } = ctx;
  function callable(n: any, kind: any, allowed: any, readParameter: any = parameter, constGeneric: any=false) {
    const modifiers = flags(n, allowed);
    const signature = ts.isMethodSignature(n) || (modifiers.abstract && !n.body);
    // D091: plain type parameters of functions.
    // LIRA-108 (D106): methods too (TypeScript only), with or without a body.
    // LIRA-109 (D107): constraints and defaults are kept as typeBounds.
    const generic = n.typeParameters && (kind === "function" || kind === "method") && (constGeneric||simpleTypeParameters(n));
    if ((!signature && !n.body) || (n.typeParameters && !generic) || n.asteriskToken || n.questionToken) reject(n);
    if (!n.name && kind !== "constructor") reject(n, "Anonymous declaration");
    let result = n.type;
    if (modifiers.async && result) {
      // Lira async callables declare their resolved type. TS spells it Promise<T>.
      if (!ts.isTypeReferenceNode(result) || !ts.isIdentifier(result.typeName) ||
          result.typeName.text !== "Promise" || result.typeArguments?.length !== 1) {
        reject(result, "An async result must be Promise<T>");
      }
      result = result.typeArguments[0];
    }
    const value = declare(n, {
      op: "define", kind, name: kind === "constructor" ? "constructor" : identifier(n.name),
      modifiers, params: n.parameters.map(!signature && (kind === "function" || kind === "method")
        ? inputParameter : readParameter),
    });
    // LIRA-114 (D112): a function or method result may be a type predicate;
    // an accessor's or an async result's predicate stays opaque.
    if (kind !== "constructor" && kind !== "setter") {
      value.returns = result === n.type && (kind === "function" || kind === "method") ? returnType(typeContext, n, result) : type(typeContext, result);
    }
    if (generic) typeParameters(n, value);
    if ((overloadConditionMode||directElseIfMode||predicateInstanceofMode||overloadGuardMode)&&kind==="function"&&n.parent===file)overloadHeaderModels.set(n,value);
    value.body = signature ? null : n.body.statements.map(statement);
    // LIRA-296: admission also requires the entire surviving owner model.
    // Once all siblings are known, withdraw only these newly modeled
    // assignments if any owner part stayed opaque. They introduced no
    // declarations; remove their own recorded references and restore the
    // existing opaque statement exactly, without remodeling siblings.
    if(kind==="function"&&n.parent===file&&value.body?.some((s: any) =>s.op==="ts.destructuring_assign")&&containsOpaque(value)){
      const discarded=new Set();
      function collect(x: any){
        if(!x||typeof x!=="object")return;
        discarded.add(x);Object.values(x).forEach(collect);
      }
      value.body=value.body.map((s: any) =>{
        if(s.op!=="ts.destructuring_assign")return s;
        const st=origins.get(s)!;collect(s);opaqueNodes.add(st);opaqueOrder.push(st);
        return mark(st,opaque(st,"op"));
      });
      for(let i=references.length-1;i>=0;i--)if(discarded.has(references[i].value))references.splice(i,1);
    }
    return value;
  }

  const PROPERTY_ORDERS = new Set(["public", "protected", "private", "readonly",
    "public readonly", "protected readonly", "private readonly"]);
  function readsReceiver(n: any): boolean {
    if (n.kind === K.ThisKeyword || n.kind === K.SuperKeyword) return true;
    return !!ts.forEachChild(n, (c: any) => readsReceiver(c) || undefined);
  }

  function modelParameterProperty(n: any) {
    if (n.modifiers.some((m: any) => m.kind === K.Decorator)) reject(n, "A decorated parameter keeps its constructor's text");
    const modifiers = n.modifiers.map((m: any) => m.getText());
    if (!PROPERTY_ORDERS.has(modifiers.join(" "))) reject(n, "Unsupported parameter-property modifiers");
    if (!ts.isIdentifier(n.name) || n.name.getText() === "this" || n.dotDotDotToken || (n.questionToken && n.initializer))
      reject(n, "Expected a plain parameter property");
    const legacy=type(typeContext,n.type),exact=strictConstructorBinderType(n,legacy);
    const value = declare(n, { kind: "ts.parameter_property", name: identifier(n.name), type: exact??legacy, modifiers });
    if(exact)typeSyntaxLeaves.set(value,{name:n.name,type:n.type});
    if (n.questionToken) value.optional = true;
    if (n.initializer) value.default = expr(n.initializer);
    return value;
  }
  // Only plain parameters and supported parameter properties; anything else
  // makes the parameter opaque, which keeps the whole constructor as text.
  const constructorParameter = guard((n: any) => n.modifiers?.length ? modelParameterProperty(n) : modelParameter(n), "kind");
  function parameterPropertyConstructor(n: any, visibility: any) {
    if (!n.body) reject(n, "A constructor signature cannot have parameter properties");
    if (n.parameters.some((p: any) => p.initializer && readsReceiver(p.initializer)))
      reject(n, "A parameter-property constructor whose default reads this or super keeps its exact text");
    const value = callable(n, "constructor", visibility, constructorParameter);
    if (containsOpaque(value)) reject(n, "A parameter-property constructor with unmodeled parts keeps its exact text");
    // New native projections are not evidence about constructor field/default
    // initialization; preserve the previously reviewed constructor boundary.
    if(hasNativeConstructorProjection(value))reject(n,"A parameter-property constructor with grouped or nested declarations keeps its exact text");
    // LIRA-132 does not widen the independently reviewed constructor-default
    // boundary. Native operators are useful structured expressions elsewhere,
    // but no constructor initialization/diagnostic evidence was added here.
    if (value.params.some((p: any) => hasNativeConstructorOperatorDefault(p.default))) reject(n, "A parameter-property constructor with a new native operator default keeps its exact text");
    return value;
  }

  // A computed class element has an expression, not a proven static member
  // name. Keep the key's lexical expression and separately scoped body, and
  // preserve the containing class's exact spelling for checked re-emission.
  // In particular no symbol ID or member target is inferred from that key.
  function computedMember(n: any) {
    const visibility=["public","private","protected"];
    const keyNode=n.name.expression;
    // These expressions have special lexical receiver/arguments semantics in
    // a computed name (not the member body). Do not use the ordinary member
    // receiver finder for them or claim a property identity.
    const uncertainKey=(t: any): any =>readsReceiver(t)||!!ts.forEachChild(t,(c: any) =>
      (ts.isIdentifier(c)&&c.text==="arguments")||uncertainKey(c)||undefined);
    if((ts.isIdentifier(keyNode)&&keyNode.text==="arguments")||uncertainKey(keyNode))reject(n,"Computed receiver or arguments key stays opaque");
    // A reference to a compiler-recovered duplicate outer binder is not an
    // authentic unique origin, even when the checker selected one singleton.
    if(recoveredAmbiguousReference(n))reject(n,"Recovered ambiguous lexical reference stays opaque");
    const key=expr(keyNode);
    if(containsOpaque(key))reject(n,"Unsupported computed key stays opaque");
    const result: any={op:"ts.computed_member",key};
    if(ts.isPropertyDeclaration(n)) {
      if(n.questionToken||n.exclamationToken)reject(n);
      result.memberKind="property";
      result.modifiers=flags(n,[...visibility,"static","readonly"]);
      if(n.type)result.type=type(typeContext, n.type,true);
      if(!n.type&&!n.initializer)result.type=null;
      if(n.initializer)result.init=expr(n.initializer);
      return mark(n,result);
    }
    const getter=ts.isGetAccessorDeclaration(n),setter=ts.isSetAccessorDeclaration(n);
    if(!getter&&!setter&&!ts.isMethodDeclaration(n))reject(n);
    if(!n.body||n.typeParameters||n.asteriskToken||n.questionToken||
       (getter&&n.parameters.length!==0)||(setter&&(n.parameters.length!==1||n.type)))reject(n);
    // Refuse recovered duplicate local binders before modeling their body.
    if(!n.parameters.map(uniqueBinding).every(Boolean))reject(n,"Ambiguous computed callable parameter stays opaque");
    const duplicate=duplicateDiagnostics.some((d: any) =>d.start>=n.getStart()&&d.end<=n.end);
    if(duplicate)reject(n,"Compiler-diagnosed ambiguous computed member stays opaque");
    result.memberKind=getter?"getter":setter?"setter":"method";
    result.modifiers=flags(n,[...visibility,"static"]);
    result.params=n.parameters.map(inputParameter);
    if(!setter)result.returns=type(typeContext, n.type as any,true);
    result.body=n.body.statements.map(statement);
    // This is a genuine receiver scope, never a named member declaration.
    // Only the special `this` link may target this anonymous IR path.
    computedNativeNodes.add(n);
    return declare(n,result);
  }
  const member = guard(modelMember, "op");
  function modelMember(n: any) {
    const visibility = ["public", "private", "protected"];
    if (ts.isClassDeclaration(n.parent) && n.name && ts.isComputedPropertyName(n.name)) return computedMember(n);
    if (ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n)) {
      const getter = ts.isGetAccessorDeclaration(n);
      if (n.parameters.length !== (getter ? 0 : 1) || (!getter && n.type))
        reject(n, "Invalid accessor signature");
      return callable(n, getter ? "getter" : "setter", [...visibility, "static"]);
    }
    if (ts.isConstructorDeclaration(n)) {
      if (!n.parameters.some((p: any) => p.modifiers?.length)) return callable(n, "constructor", visibility);
      return parameterPropertyConstructor(n, visibility);
    }
    if (ts.isMethodSignature(n)) return callable(n, "method", []);
    if (ts.isMethodDeclaration(n)) return callable(n, "method", [...visibility, "static", "async", "abstract"]);
    if (ts.isPropertySignature(n) && !n.questionToken && n.type) {
      return declare(n, { op: "define", kind: "property", name: identifier(n.name), modifiers: flags(n, []), type: type(typeContext, n.type) });
    }
    if (ts.isPropertyDeclaration(n) && !n.questionToken && !n.exclamationToken) {
      // Lira declares an untyped field without a value as `name: unknown` (D042).
      // An implicit-any field keeps an explicit null annotation, like parameters (D039).
      const untyped = n.type?.kind === K.UnknownKeyword;
      if (untyped && n.initializer) reject(n.type, "unknown has no Lira type. Give the property a type.");
      const value = declare(n, { op: "define", kind: "property", name: identifier(n.name),
        modifiers: flags(n, [...visibility, "static", "readonly"]) });
      if (n.type && !untyped) value.type = type(typeContext, n.type);
      if (!n.type && !n.initializer) value.type = null;
      if (n.initializer) value.init = expr(n.initializer);
      return value;
    }
    reject(n);
  }

  const declaration = guard(modelDeclaration, "op");
  // LIRA-113 (D111): a top-level function signature without a body (an
  // overload or a `declare function`) is a non-executable ts.signature in
  // source order. It is never merged with its implementation and declares
  // no binding; reads of the name bind to the implementation (see links).
  // `default`, `async`, generators, parameter initializers (TS2371) and
  // type parameter modifiers keep the signature opaque.
  // Its types are read exactly, so the writer reprints them as written: a
  // function type stays text (D071 would rename its parameters, which a
  // type predicate such as `input is string` refers to). `declare export`
  // (TS1029) keeps its text, since the writer prints `export declare`.
  function signature(n: any) {
    const modifiers = flags(n, ["export", "declare"]);
    const order = (n.modifiers ?? []).map((t: any) => t.getText());
    if (!n.name || n.asteriskToken || n.parameters.some((p: any) => p.initializer) ||
        (n.typeParameters && !simpleTypeParameters(n as any)) ||
        (order.includes("declare") && order.indexOf("declare") < order.indexOf("export"))) reject(n, "Unsupported signature");
    const value = { op: "ts.signature", name: identifier(n.name), modifiers, params: n.parameters.map(exactParameter), returns: returnType(typeContext, n, n.type, true) };
    if (n.typeParameters) typeParameters(n, value);
    signatureNodes.add(n);
    const result=mark(n,value);if(overloadConditionMode||overloadGuardMode)overloadHeaderModels.set(n,result);return result;
  }
  function directRecursiveAlias(n: any) {
    const alias=checker.getSymbolAtLocation(n.name);
    if (!alias) return false;
    function self(t: any): boolean {
      if(ts.isTypeReferenceNode(t) && checker.getSymbolAtLocation(t.typeName) === alias) return true;
      return ts.forEachChild(t,self) || false;
    }
    return self(n.type);
  }
  // Native instantiated namespace, with an ordered declaration/statement body.
  // Only a unique ModuleDeclaration value binder is represented. A single
  // same-scope type alias may share the name (separate type/value lanes).
  // Reopened namespaces, value merges, augmentation and ambient modules
  // retain opaque source instead of inventing merged object/member identity.
  function nativeNamespace(n: any) {
    if(!ts.isIdentifier(n.name)||!n.body||!ts.isModuleBlock(n.body)||n.flags&ts.NodeFlags.GlobalAugmentation)reject(n);
    const modifiers=flags(n,["export"]);
    const symbol=checker.getSymbolAtLocation(n.name);
    const declarations=symbol?.declarations??[];
    if(symbol?.valueDeclaration!==n||declarations.filter((d: any) =>d===n).length!==1||
       declarations.length>2||declarations.some((d: any) =>d!==n&&(!ts.isTypeAliasDeclaration(d)||d.parent!==n.parent||
         !!d.modifiers?.some((m: any) =>m.kind===K.ExportKeyword)!==!!modifiers.export)))reject(n,"Unproven namespace merge stays opaque");
    if(duplicateDiagnostics.some((d: any) =>d.start>=n.getStart()&&d.end<=n.end)||recoveredAmbiguousReference(n))reject(n,"Ambiguous namespace binder");
    const value=declare(n,{op:"ts.namespace",name:identifier(n.name),modifiers,text:n.getText(),body:[]});
    for(const child of n.body.statements){
      let member;
      if(ts.isFunctionDeclaration(child)&&child.body&&!child.asteriskToken&&child.name&&uniqueBinding(child)) {
        // Namespace functions own the ordinary receiver and arguments
        // even when a nested shared arrow refers to them. Mark before
        // descending so shorthand reads are resolved as lexical values.
        nativeCallableNodes.add(child);
        member=declaration(child);
      } else if(ts.isVariableStatement(child)&&child.declarationList.declarations.length===1&&uniqueBinding(child.declarationList.declarations[0])) {
        member=declaration(child);
      } else if(ts.isExpressionStatement(child)) member=statement(child);
      else reject(n,"Unsupported namespace member declaration");
      if(member.op==="opaque")reject(n,"Unmodeled namespace member root");
      value.body.push(member);
    }
    if(!value.body.some((m: any) =>m.op==="define"&&m.modifiers.export))reject(n,"No modeled exported runtime member");
    return value;
  }
  // LIRA-279: prove only an ordinary earlier, same-file generic class and
  // the child's own simple type parameter. No project or public member link.
  const heritagePlain=(id: any) =>!!id&&strictIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text);
  const heritageOwned=(id: any,owner: any,flags: any) =>{const symbol=checker.getSymbolAtLocation(id);return !!(symbol?.flags!&flags)&&symbol!.declarations?.length===1&&symbol!.declarations[0]===owner;};
  const ordinaryGenericDeclaration=(c: any,flags: any) =>c.parent===file&&heritagePlain(c.name)&&
    !(c.modifiers??[]).some((m: any) =>m.kind!==K.ExportKeyword)&&c.typeParameters?.length===1&&
    !c.typeParameters.hasTrailingComma&&heritagePlain(c.typeParameters[0].name)&&
    !c.typeParameters[0].constraint&&!c.typeParameters[0].default&&!c.typeParameters[0].modifiers?.length&&
    heritageOwned(c.name,c,flags)&&heritageOwned(c.typeParameters[0].name,c.typeParameters[0],ts.SymbolFlags.TypeParameter);
  const ordinaryGenericClass=(c: any) =>ts.isClassDeclaration(c)&&ordinaryGenericDeclaration(c,ts.SymbolFlags.Class)&&
    c.members.every((m: any) =>ts.isMethodDeclaration(m)&&heritagePlain(m.name)&&!!m.body);
  function nativeGenericClassExtends(n: any,h: any){
    if(!nativeClassExtendsMode||diagnostics.length||n.heritageClauses?.length!==1||
       n.heritageClauses[0].token!==K.ExtendsKeyword||n.heritageClauses[0].types.length!==1||
       !h.typeArguments||h.typeArguments.length!==1||h.typeArguments.hasTrailingComma)return null;
    const plain=heritagePlain,owned=heritageOwned,ordinary=ordinaryGenericClass;
    if(!ordinary(n)||!plain(h.expression))return null;
    const base=checker.getSymbolAtLocation(h.expression)?.valueDeclaration,arg=h.typeArguments[0],tp=n.typeParameters[0];
    if(!base||!ordinary(base)||base.end>n.getStart(file)||(base as any).heritageClauses?.length||
       !owned(h.expression,base,ts.SymbolFlags.Class)||!ts.isTypeReferenceNode(arg)||arg.typeArguments||!plain(arg.typeName)||
       (arg.typeName as any).text!==tp.name.text||!owned(arg.typeName,tp,ts.SymbolFlags.TypeParameter)||
       new Set([n.name.text,(base as any).name.text,tp.name.text]).size!==3||(base as any).typeParameters[0].name.text===(base as any).name.text||
       (base as any).typeParameters[0].name.text===n.name.text)return null;
    const previous=priorClassRoots.get(base);
    if(previous?.op!=="define"||previous.kind!=="class"||containsOpaque(previous))return null;
    // The old whole derived declaration retained its comments verbatim.
    // Keep interior comments opaque in this first profile, using compiler
    // comment ranges (not a substring search that mistakes string contents).
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end))return null;
    return mark(h,{kind:"ts.generic",name:(base as any).name.text,args:[tp.name.text]});
  }
  // LIRA-280: independently prove only the earlier ordinary type-only
  // interface and the class's own simple argument. An interface is not a
  // runtime declaration and this metadata records no member/symbol link.
  function nativeGenericClassImplements(n: any,h: any){
    if(!nativeClassImplementsMode||diagnostics.length||n.heritageClauses?.length!==1||
       n.heritageClauses[0].token!==K.ImplementsKeyword||n.heritageClauses[0].types.length!==1||
       !h.typeArguments||h.typeArguments.length!==1||h.typeArguments.hasTrailingComma||
       !ordinaryGenericClass(n)||!heritagePlain(h.expression))return null;
    const symbol=checker.getSymbolAtLocation(h.expression),target=symbol?.declarations?.[0],arg=h.typeArguments[0],tp=n.typeParameters[0];
    if(!target||!ts.isInterfaceDeclaration(target)||!heritageOwned(h.expression,target,ts.SymbolFlags.Interface)||
       !ordinaryGenericDeclaration(target,ts.SymbolFlags.Interface)||target.end>n.getStart(file)||target.heritageClauses?.length||
       !target.members.every((m: any) =>ts.isMethodSignature(m)&&heritagePlain(m.name))||
       !ts.isTypeReferenceNode(arg)||arg.typeArguments||!heritagePlain(arg.typeName)||(arg.typeName as any).text!==tp.name.text||
       !heritageOwned(arg.typeName,tp,ts.SymbolFlags.TypeParameter)||
       new Set([n.name.text,target.name.text,tp.name.text]).size!==3||(target as any).typeParameters[0].name.text===target.name.text||
       (target as any).typeParameters[0].name.text===n.name.text)return null;
    const previous=priorInterfaceRoots.get(target);
    if(previous?.op!=="ts.interface"||containsOpaque(previous))return null;
    ctx.actualExpressionComments??=compilerComments(file);
    if(ctx.actualExpressionComments.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end))return null;
    return mark(h,{kind:"ts.generic",name:target.name.text,args:[tp.name.text]});
  }
  // LIRA-289: a named default function is a real local callable, but not
  // a named export. Prove the actual module symbol and finite return shape.
  function nativeDefaultFunction(n: any){
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=(id: any) =>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&
        checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===symbol?decl:undefined;
    };
    const numberType=checker.getNumberType(),numberKeyword=(t: any) =>token(t,K.NumberKeyword,"number");
    const [param]=n.parameters,stmt=n.body?.statements[0],value=stmt&&ts.isReturnStatement(stmt)?stmt.expression:undefined;
    const modifiers=n.modifiers,head=n.getChildren(file);
    ctx.actualExpressionComments??=compilerComments(file);
    if(n.parent!==file||!plain(n.name)||n.asteriskToken||n.typeParameters?.length||!n.body||
      modifiers?.length!==2||!token(modifiers[0],K.ExportKeyword,"export")||!token(modifiers[1],K.DefaultKeyword,"default")||
      head[0]?.kind!==K.SyntaxList||head[0].getChildren(file).length!==2||!token(head[1],K.FunctionKeyword,"function")||
      head[2]!==n.name||!token(head[3],K.OpenParenToken,"(")||head[4]?.kind!==K.SyntaxList||!token(head[5],K.CloseParenToken,")")||
      (n.type?head.length!==9||!token(head[6],K.ColonToken,":")||head[7]!==n.type||!numberKeyword(n.type)||head[8]!==n.body:
        head.length!==7||head[6]!==n.body)||
      n.parameters.length!==1||n.parameters.hasTrailingComma||!param||param.parent!==n||!plain(param.name)||
      param.modifiers?.length||param.dotDotDotToken||param.initializer||param.questionToken||!numberKeyword(param.type)||
      selected(param.name)!==param||checker.getTypeAtLocation(param)!==numberType||
      n.body.statements.length!==1||!value||value.parent!==stmt||
      ctx.actualExpressionComments.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end)||
      diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end))reject(n);
    const module=checker.getSymbolAtLocation(file),symbol=checker.getSymbolAtLocation(n.name);
    const defaults=module&&checker.getExportsOfModule(module).filter((s: any) =>s.name==="default");
    if(defaults?.length!==1||defaults[0]!==symbol||symbol.flags!==ts.SymbolFlags.Function||selected(n.name)!==n||
       checker.resolveName(n.name.text,n.body,ts.SymbolFlags.Value,false)!==symbol)reject(n);
    const signature=checker.getSignatureFromDeclaration(n);
    if(!signature||checker.getReturnTypeOfSignature(signature)!==numberType)reject(n);
    const own=(id: any) =>selected(id)===param&&checker.getTypeAtLocation(id)===numberType;
    const literal=(e: any) =>ts.isNumericLiteral(e)&&e.getText(file)===e.text&&Number.isFinite(Number(e.text));
    if(ts.isCallExpression(value)){
      const helper=selected(value.expression),prior=helper&&scopeNames.get(helper),sig=checker.getResolvedSignature(value);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||helper.asteriskToken||
        helper.typeParameters?.length||helper.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||
        prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||!prior.body||
        value.questionDotToken||ts.isOptionalChain(value)||value.typeArguments||value.arguments.hasTrailingComma||
        value.arguments.length!==1||!own(value.arguments[0])||!sig||sig.declaration!==helper||sig.parameters.length!==1||
        !helper.parameters[0]?.type||checker.getTypeAtLocation(helper.parameters[0])!==numberType||
        checker.getReturnTypeOfSignature(sig)!==numberType||checker.getTypeAtLocation(value)!==numberType||
        diagnostics.some((d: any) =>d.start<helper.end&&helper.getStart(file)<d.end))reject(n);
    }else if(ts.isBinaryExpression(value)){
      if(!token(value.operatorToken,K.PlusToken,"+")||!own(value.left)||!literal(value.right)||
        checker.getTypeAtLocation(value)!==numberType)reject(n);
    }else if(!own(value)&&!literal(value))reject(n);
    const before=checkpoint();
    try{
      const model=callable(n,"function",["export","default"]);
      if(containsOpaque(model))reject(n);
      delete model.modifiers.default;
      model.nativeDefaultFunctionText=n.getText(file);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-290: admit only compiler-proved default class ownership and the finite ordinary member model.
  function nativeDefaultClass(n: any){
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const numberType=checker.getNumberType(),numberKeyword=(t: any) =>token(t,K.NumberKeyword,"number");
    const selected=(id: any) =>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.valueDeclaration;
      return decl&&symbol.declarations?.length===1&&symbol.declarations[0]===decl&&checker.resolveName(id.text,id,ts.SymbolFlags.Value,false)===symbol?decl:undefined;
    };
    ctx.actualExpressionComments??=compilerComments(file);
    const modifiers=n.modifiers,head=n.getChildren(file),[f,c,m]=n.members;
    if(n.parent!==file||!plain(n.name)||n.typeParameters?.length||n.heritageClauses?.length||modifiers?.length!==2||
      !token(modifiers[0],K.ExportKeyword,"export")||!token(modifiers[1],K.DefaultKeyword,"default")||
      head.length!==6||head[0]?.kind!==K.SyntaxList||head[0].getChildren(file).length!==2||!token(head[1],K.ClassKeyword,"class")||
      head[2]!==n.name||!token(head[3],K.OpenBraceToken,"{")||head[4]?.kind!==K.SyntaxList||!token(head[5],K.CloseBraceToken,"}")||
      n.members.length!==3||!ts.isPropertyDeclaration(f)||!ts.isConstructorDeclaration(c)||!ts.isMethodDeclaration(m)||
      f.modifiers?.length||!plain(f.name)||!numberKeyword(f.type)||f.initializer||f.questionToken||f.exclamationToken||
      c.modifiers?.length||c.parameters.length!==1||c.parameters.hasTrailingComma||!c.body||c.body.statements.length!==1||
      m.modifiers?.length||!plain(m.name)||(m.name as any).text===(f.name as any).text||m.asteriskToken||m.questionToken||m.typeParameters?.length||
      m.parameters.length||!numberKeyword(m.type)||!m.body||m.body.statements.length!==1||
      ctx.actualExpressionComments.some((x: any) =>x.pos<n.end&&n.getStart(file)<x.end)||diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end))reject(n);
    const module=checker.getSymbolAtLocation(file),symbol=checker.getSymbolAtLocation(n.name),defaults=module&&checker.getExportsOfModule(module).filter((s: any) =>s.name==="default");
    if(defaults?.length!==1||defaults[0]!==symbol||symbol.flags!==ts.SymbolFlags.Class||selected(n.name)!==n||
      checker.resolveName(n.name.text,n,ts.SymbolFlags.Value,false)!==symbol)reject(n);
    const p=c.parameters[0],st=c.body.statements[0],w=ts.isExpressionStatement(st)?st.expression:undefined,r=m.body.statements[0];
    if(!plain(p.name)||p.modifiers?.length||p.dotDotDotToken||p.initializer||p.questionToken||!numberKeyword(p.type)||selected(p.name)!==p||
      checker.getTypeAtLocation(p)!==numberType||!w||!ts.isBinaryExpression(w)||!token(w.operatorToken,K.EqualsToken,"=")||
      !ts.isReturnStatement(r)||!r.expression)reject(n);
    const field=checker.getSymbolAtLocation(f.name);
    if(!field||field.valueDeclaration!==f||field.declarations?.length!==1||field.declarations[0]!==f||checker.getTypeAtLocation(f)!==numberType)reject(n);
    const member=(e: any) =>ts.isPropertyAccessExpression(e)&&!e.questionDotToken&&!ts.isOptionalChain(e)&&token(e.expression,K.ThisKeyword,"this")&&plain(e.name)&&
      (e.name as any).text===(f.name as any).text&&checker.getSymbolAtLocation(e.name)===field&&checker.getTypeAtLocation(e)===numberType;
    if(!member(w.left)||!member(r.expression))reject(n);
    const method=checker.getSymbolAtLocation(m.name),sig=checker.getSignatureFromDeclaration(m);
    if(!method||method.valueDeclaration!==m||method.declarations?.length!==1||method.declarations[0]!==m||!sig||checker.getReturnTypeOfSignature(sig)!==numberType)reject(n);
    const own=(id: any) =>selected(id)===p&&checker.getTypeAtLocation(id)===numberType,v=w.right;
    if(ts.isCallExpression(v)){
      const helper=selected(v.expression),prior=helper&&scopeNames.get(helper),sig=checker.getResolvedSignature(v);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||helper.asteriskToken||
        helper.typeParameters?.length||helper.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||prior?.op!=="define"||prior.kind!=="function"||
        containsOpaque(prior)||!prior.body||v.questionDotToken||ts.isOptionalChain(v)||v.typeArguments||v.arguments.hasTrailingComma||
        v.arguments.length!==1||!own(v.arguments[0])||!sig||sig.declaration!==helper||sig.parameters.length!==1||
        !helper.parameters[0]?.type||checker.getTypeAtLocation(helper.parameters[0])!==numberType||
        checker.getReturnTypeOfSignature(sig)!==numberType||checker.getTypeAtLocation(v)!==numberType||
        diagnostics.some((d: any) =>d.start<helper.end&&helper.getStart(file)<d.end))reject(n);
    }else if(!own(v))reject(n);
    const before=checkpoint();
    try{
      const model=modelDeclaration(n,true);
      if(containsOpaque(model))reject(n);
      delete model.modifiers.default;
      model.nativeDefaultClassText=n.getText(file);
      if(!isNativeDefaultClassShape(model))reject(n);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  // LIRA-291: only an actual compiler-owned const generic and the finite ordinary callable model.
  function nativeConstGeneric(n: any){
    const token=(t: any,k: any,text: any) =>t?.kind===k&&t.getText(file)===text;
    const plain=(id: any) =>!!id&&ts.isIdentifier(id)&&/^[A-Za-z_$][\w$]*$/.test(id.text)&&id.getText(file)===id.text;
    const selected=(id: any,lane: any) =>{
      if(!plain(id))return undefined;
      const symbol=checker.getSymbolAtLocation(id),decl=symbol?.declarations?.[0];
      return decl&&symbol!.declarations!.length===1&&checker.resolveName(id.text,id,lane,false)===symbol?decl:undefined;
    };
    ctx.actualExpressionComments??=compilerComments(file);
    const [t]=n.typeParameters??[],[p]=n.parameters,st=n.body?.statements[0],v=st&&ts.isReturnStatement(st)?st.expression:undefined;
    if(n.parent!==file||!plain(n.name)||n.asteriskToken||!n.body||n.modifiers?.length!==1||!token(n.modifiers[0],K.ExportKeyword,"export")||
      n.typeParameters?.length!==1||n.typeParameters.hasTrailingComma||!t||!plain(t.name)||t.modifiers?.length!==1||!token(t.modifiers[0],K.ConstKeyword,"const")||t.default||
      n.parameters.length!==1||n.parameters.hasTrailingComma||!p||!plain(p.name)||p.name.text===n.name.text||t.name.text===n.name.text||t.name.text===p.name.text||p.modifiers?.length||p.dotDotDotToken||p.questionToken||p.initializer||
      n.body.statements.length!==1||!v||diagnostics.length||(file as any).parseDiagnostics?.length||
      ctx.actualExpressionComments.some((c: any) =>c.pos<n.end&&n.getStart(file)<c.end))reject(n);
    const typeParam=checker.getSymbolAtLocation(t.name),owner=checker.getSymbolAtLocation(n.name),formal=checker.getSymbolAtLocation(p.name);
    if(typeParam?.flags!==ts.SymbolFlags.TypeParameter||selected(t.name,ts.SymbolFlags.Type)!==t||
      owner?.flags!==ts.SymbolFlags.Function||selected(n.name,ts.SymbolFlags.Value)!==n||owner.valueDeclaration!==n||
      selected(p.name,ts.SymbolFlags.Value)!==p||formal!.valueDeclaration!==p)reject(n);
    const typ=checker.getTypeAtLocation(t),ownType=(x: any) =>!!x&&ts.isTypeReferenceNode(x)&&!x.typeArguments&&plain(x.typeName)&&checker.getSymbolAtLocation(x.typeName)===typeParam&&checker.getTypeAtLocation(x)===typ;
    const sig=checker.getSignatureFromDeclaration(n);
    if(!ownType(p.type)||!ownType(n.type)||!sig||sig.typeParameters?.length!==1||sig.typeParameters[0]!==typ||
      checker.getTypeAtLocation(p)!==typ||checker.getReturnTypeOfSignature(sig)!==typ)reject(n);
    if(t.constraint){
      const c=t.constraint;
      if(!ts.isTypeOperatorNode(c)||c.operator!==K.ReadonlyKeyword||!ts.isArrayTypeNode(c.type)||!token(c.type.elementType,K.StringKeyword,"string")||
        !c.getChildren(file).some((x: any) =>token(x,K.ReadonlyKeyword,"readonly")))reject(n);
    }
    const own=(x: any) =>selected(x,ts.SymbolFlags.Value)===p&&checker.getTypeAtLocation(x)===typ;
    if(ts.isCallExpression(v)){
      const helper=selected(v.expression,ts.SymbolFlags.Value),prior=helper&&scopeNames.get(helper),sig=checker.getResolvedSignature(v);
      if(!helper||!ts.isFunctionDeclaration(helper)||helper.parent!==file||helper.end>n.getStart(file)||helper.asteriskToken||
        helper.typeParameters?.length!==1||!simpleTypeParameters(helper as any)||helper.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||
        prior?.op!=="define"||prior.kind!=="function"||containsOpaque(prior)||!prior.body||
        v.questionDotToken||ts.isOptionalChain(v)||v.typeArguments||v.arguments.hasTrailingComma||v.arguments.length!==1||!own(v.arguments[0])||
        !sig||sig.declaration!==helper||sig.parameters.length!==1||checker.getReturnTypeOfSignature(sig)!==typ||checker.getTypeAtLocation(v)!==typ)reject(n);
    }else if(!own(v))reject(n);
    const before=checkpoint();
    try{
      const model=callable(n,"function",["export"],parameter,true);
      if(containsOpaque(model))reject(n);
      model.nativeConstGenericText=n.getText(file);
      if(!isNativeConstGenericShape(model))reject(n);
      return model;
    }catch(error){rollback(before);throw error;}
  }
  function modelDeclaration(n: any,defaultClass: any=false): Modeled {
    if(nativeConstGenericMode&&ts.isFunctionDeclaration(n)&&n.typeParameters?.some((t: any) =>t.modifiers?.some((m: any) =>m.kind===K.ConstKeyword)))return nativeConstGeneric(n);
    if(!defaultClass&&nativeDefaultClassMode&&ts.isClassDeclaration(n)&&n.modifiers?.some((t: any) =>t.kind===K.DefaultKeyword))return nativeDefaultClass(n);
    if(ts.isModuleDeclaration(n))return nativeNamespace(n);
    if(ts.isExpressionStatement(n)&&ts.isCallExpression(n.expression)) {
      const immediate=nativeIife(n.expression);
      if(immediate)return mark(n,{op:"ts.native_expression_statement",value:immediate,text:n.getText()});
    }
    if(nativeDefaultFunctionMode&&ts.isFunctionDeclaration(n)&&n.modifiers?.some((t: any) =>t.kind===K.DefaultKeyword))return nativeDefaultFunction(n);
    if (ts.isFunctionDeclaration(n) && !n.body) return signature(n);
    if (ts.isFunctionDeclaration(n)&&n.asteriskToken) {
      if(nativeAsyncGeneratorMode&&n.modifiers?.some((t: any) =>t.kind===K.AsyncKeyword))return nativeAsyncGenerator(n);
      return nativeGenerator(n);
    }
    if (ts.isFunctionDeclaration(n)) return callable(n, "function", ["export", "async"]);
    if (ts.isVariableStatement(n)) return variable(n);
    // LIRA-84: type User = { ... } names a record type.
    if (ts.isTypeAliasDeclaration(n)) {
      // Preserve the established portable record aliases. Other structural
      // member forms use a native alias, with explicit opaque children.
      if (!n.typeParameters && ts.isTypeLiteralNode(n.type) && plainRecord(n.type) && !directRecursiveAlias(n)) {
        try {
          const value=declare(n,{op:"define",kind:"type",name:identifier(n.name),modifiers:flags(n,["export"]),type:modeledType(typeContext, n.type as any, false)});
          return mark(n,value);
        } catch(error) { if(!(error instanceof Unsupported)) throw error; }
      }
      if (typeContext.hasGenericFormDiagnostic(n)) reject(n,"Invalid generic alias type stays exact text");
      const modifiers=flags(n,["export","declare"]);
      const order=(n.modifiers??[]).map((t: any) =>t.getText());
      if (order.includes("declare") && order.indexOf("declare") < order.indexOf("export")) reject(n,"Unsupported type alias modifier order");
      const value={op:"ts.type_alias",name:identifier(n.name),modifiers,...nativeTypeParameters(typeContext, n),type:type(typeContext, n.type,true)};
      // A type alias is not a runtime declaration. Project type-only exports
      // have a separate declaration lane; value reads must not bind here.
      nativeTypeDeclarationNodes.add(n);
      return mark(n,value);
    }
    if (ts.isInterfaceDeclaration(n) && needsNativeInterface(n)) {
      if (typeContext.hasStructuralDiagnostic(n)) reject(n,"Compiler-diagnosed interface stays exact text");
      const modifiers=flags(n,["export","declare"]);
      const order=(n.modifiers??[]).map((t: any) =>t.getText());
      if(order.includes("declare") && order.indexOf("declare")<order.indexOf("export")) reject(n,"Unsupported interface modifier order");
      const heritage=nativeInterfaceHeritage(typeContext, n);
      const value={op:"ts.interface",name:identifier(n.name),modifiers,...nativeTypeParameters(typeContext, n,true),...(heritage.length?{heritage}:{}),members:n.members.map((n: any) =>nativeTypeMember(typeContext,n))};
      nativeTypeDeclarationNodes.add(n);
      return mark(n,value);
    }
    if (ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n)) {
      const isClass = ts.isClassDeclaration(n);
      // LIRA-115 (D113): a class may declare plain, constrained and defaulted
      // type parameters (TypeScript only); modifiers (in, out, const) and
      // class heritage with type arguments stays opaque outside the checked
      // local generic-extends/implements pilots. Native interfaces
      // were handled above; the legacy portable interface subset is retained.
      if (!n.name || (n.typeParameters && (!isClass || !simpleTypeParameters(n as any)))) reject(n);
      let base = null, nativeExtends, nativeImplements;
      const implemented = [];
      for (const clause of n.heritageClauses ?? []) {
        for (const h of clause.types) {
          if (h.typeArguments) {
            if(isClass&&clause.token===K.ImplementsKeyword){
              const native=nativeGenericClassImplements(n,h);
              if(!native)reject(h,"Expected a named base type");
              nativeImplements=[native];
            }else{
              nativeExtends=isClass&&nativeGenericClassExtends(n,h);
              if(!nativeExtends)reject(h,"Expected a named base type");
            }
          }
          if (!ts.isIdentifier(h.expression)) reject(h, "Expected a named base type");
          const name = identifier(h.expression);
          if (clause.token === K.ExtendsKeyword && isClass && clause.types.length === 1) base = name;
          else if (clause.token === K.ImplementsKeyword && isClass) implemented.push(name);
          else reject(h, "Interfaces cannot extend in Lira yet");
        }
      }
      // Members are read first, as before, so declarations keep their order.
      const members = n.members.map(member);
      if((nativeExtends||nativeImplements)&&members.some((m: any) =>m.op!=="define"||m.kind!=="method"||containsOpaque(m)))reject(n,"Unmodeled generic derived member");
      const value = declare(n, { op: "define", kind: isClass ? "class" : "interface",
        name: identifier(n.name), modifiers: flags(n, isClass ? (defaultClass?["export","default"]:["export", "abstract"]) : ["export"]),
        extends: base, implements: implemented, members });
      if (n.typeParameters) typeParameters(n, value);
      if(nativeExtends)value.nativeExtends=nativeExtends;
      if(nativeImplements)value.nativeImplements=nativeImplements;
      if (isClass && members.some((m: any) =>m.op==="ts.computed_member")) value.nativeComputedText=n.getText();
      return value;
    }
    if (ts.isImportDeclaration(n)) {
      const clause = n.importClause;
      // LIRA-315: syntax only. The supplied project, never this isolated
      // reader, determines whether the sibling module actually exists.
      if (sideEffectImports && !clause && !n.attributes && !n.assertClause &&
          n.parent === file && !(n as any).jsDoc?.length && ts.isStringLiteral(n.moduleSpecifier) &&
          /^import[ \t]+(["'])\.\/[A-Za-z0-9_-]+\.mjs\1;?$/.test(n.getText(file))) {
        return mark(n, { op: "ts.side_effect_import", source: n.moduleSpecifier.text, text: n.getText(file) });
      }
      // `import defer` changes when the module loads; a plain import would
      // make it eager (LIRA-58). LIRA-102: `import type` (whole clause,
      // erased with the module load) and `type` on single items (the module
      // still loads) keep their exact form as typeOnly flags.
      if (!clause || (clause.phaseModifier && clause.phaseModifier !== K.TypeKeyword) || n.attributes || !ts.isStringLiteral(n.moduleSpecifier))
        reject(n, "Only named or namespace imports are supported");
      const source = n.moduleSpecifier.text;
      const bindings = clause.namedBindings;
      const whole = clause.isTypeOnly ? { typeOnly: true } : {};
      // LIRA-106 / LIRA-274: a default binding has one item named
      // "default"; its local identifier owns the original span. Only a
      // canonical ordinary runtime clause joins the prior type-only form.
      // The isolated checker proves the local alias, not a module target.
      if (clause.name) {
        if (bindings) {
          if (!mixedRuntimeDefaultImportMode||!provedMixedRuntimeDefaultImport(ts,n,checker,diagnostics))
            reject(n, "Default imports with other bindings are unsupported");
        } else if (!clause.isTypeOnly) {
          if (!runtimeDefaultImportMode||!provedRuntimeDefaultImport(ts,n,checker,diagnostics))
            reject(n,"Only canonical ordinary runtime default imports are supported");
        }
        const item = { name: "default", alias: identifier(clause.name) };
        scopeNames.set(clause, item);
        declaredNodes.push(clause);
        mark(clause.name, item);
        const items=[item];
        if(bindings){
          const e=(bindings as any).elements[0];
          items.push(declare(e,{name:identifier(e.name),alias:null,typeOnly:true}));
        }
        return mark(n, { op: "import", source, ...moduleSpelling(n.moduleSpecifier), style: "default", ...whole, items });
      }
      if (ts.isNamespaceImport(bindings as any)) {
        return declare(bindings as any, { op: "import", source, ...moduleSpelling(n.moduleSpecifier), style: "namespace", ...whole, alias: identifier((bindings as any).name) });
      }
      const items = (bindings as any).elements.map((e: any) => {
        // `import type { type A }` is a TypeScript error (TS2206).
        if (e.isTypeOnly && clause.isTypeOnly) reject(e, "A type modifier inside import type is not allowed");
        const item = { name: identifier(e.propertyName ?? e.name), alias: e.propertyName ? identifier(e.name) : null,
          ...(e.isTypeOnly ? { typeOnly: true } : {}) };
        return declare(e, item);
      });
      if (!items.length) reject(n, "Empty import");
      return mark(n, { op: "import", source, ...moduleSpelling(n.moduleSpecifier), style: "named", ...whole, items });
    }
    if (ts.isExportDeclaration(n)) {
      // LIRA-103: `export type { A }` (whole list, erased) and `type` on one
      // item keep their exact form as typeOnly flags, like imports (LIRA-102).
      // A static named re-export `export { a as b } from "./m.js"` records
      // its source. An empty list, attributes and `default` re-exports stay
      // opaque.
      const from = n.moduleSpecifier;
      // LIRA-104: static `export * from "./m.js"` and whole `export type *
      // from` are star re-exports (style "star", no items).
      if (!n.exportClause && from && ts.isStringLiteral(from) && !n.attributes) {
        return mark(n, { op: "export", source: from.text, ...moduleSpelling(from), style: "star", ...(n.isTypeOnly ? { typeOnly: true } : {}), items: [] });
      }
      // LIRA-105: `export * as ns from "./m.js"` and `export type * as ns
      // from` export one name, the namespace object of m (style "namespace",
      // no items). `namespace` keeps the `* as ns` clause and its span; ns
      // binds nothing in this module. A string or escaped name, `as default`
      // and attributes stay opaque.
      if (n.exportClause && ts.isNamespaceExport(n.exportClause) && from && ts.isStringLiteral(from) && !n.attributes) {
        const name = identifier(n.exportClause.name);
        if (name === "default") reject(n, "Default re-exports are outside the subset");
        return mark(n, { op: "export", source: from.text, ...moduleSpelling(from), style: "namespace", ...(n.isTypeOnly ? { typeOnly: true } : {}),
          namespace: mark(n.exportClause, { name }), items: [] });
      }
      if (!n.exportClause || !ts.isNamedExports(n.exportClause) || n.attributes || (from && !ts.isStringLiteral(from)))
        reject(n, "Only export { name } lists are supported");
      if (from && !n.exportClause.elements.length) reject(n, "Empty re-export");
      const items = n.exportClause.elements.map((e: any) => {
        // `export type { type A }` is a TypeScript error (TS2207).
        if (e.isTypeOnly && n.isTypeOnly) reject(e, "A type modifier inside export type is not allowed");
        const item = { name: identifier(e.propertyName ?? e.name), alias: e.propertyName ? identifier(e.name) : null,
          ...(e.isTypeOnly ? { typeOnly: true } : {}) };
        if (from && (item.name === "default" || item.alias === "default")) reject(e, "Default re-exports are outside the subset");
        return mark(e, item);
      });
      return mark(n, { op: "export", ...(from ? { source: from.text, ...moduleSpelling(from) } : {}), ...(n.isTypeOnly ? { typeOnly: true } : {}), items });
    }
    reject(n);
  }

  return { declaration, modelDeclaration, callable, member, modelMember };
}
