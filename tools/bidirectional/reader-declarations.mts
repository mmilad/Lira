import type { Node, SourceFile, TypeChecker } from "typescript";
import type { TypeReadContext } from "./reader-types.mts";
import type { ReaderProfile } from "./reader-profile.mts";
import { ts } from "./platform.mts";
import { identifier, opaque, reject, Unsupported } from "./reader-helpers.mts";
import { flags, modeledType, nativeInterfaceHeritage, nativeTypeMember, nativeTypeParameters, needsNativeInterface, plainRecord, returnType, simpleTypeParameters, type } from "./reader-types.mts";
import { hasNativeConstructorOperatorDefault, hasNativeConstructorProjection } from "./native-projections.mjs";
import { bindNativeDeclarationProjections } from "./reader-declaration-native.mts";
import { bindDeclarationModel } from "./reader-declaration-model.mts";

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
  profile: ReaderProfile;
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
    typeSyntaxLeaves, priorClassRoots, priorInterfaceRoots, profile,
  } = ctx;
  const {
    sideEffectImports, mixedRuntimeDefaultImportMode, runtimeDefaultImportMode,
    nativeAsyncGeneratorMode, nativeClassExtendsMode, nativeClassImplementsMode, nativeConstGenericMode,
    nativeDefaultClassMode, nativeDefaultFunctionMode, overloadConditionMode, directElseIfMode,
    predicateInstanceofMode, overloadGuardMode,
  } = profile;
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

  const nativeForms: any = {};
  const declaration = guard((n: any) => nativeForms.modelDeclaration(n), "op");
  Object.assign(nativeForms, bindNativeDeclarationProjections(ctx, {
    declaration,
    callable,
    parameter,
    modelDeclaration: (n: any, defaultClass: any = false) => nativeForms.modelDeclaration(n, defaultClass),
  }));
  nativeForms.modelDeclaration = bindDeclarationModel(ctx, { callable, member, signature, directRecursiveAlias, native: nativeForms });

  return { declaration, modelDeclaration: nativeForms.modelDeclaration, callable, member, modelMember };
}
