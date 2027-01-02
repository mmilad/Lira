// @ts-nocheck
// Finalize surviving compiler-recorded references after the importer assigns
// IR paths. Tokens and symbols were selected by that unit's own checker,
// including the value symbol of a shorthand; never resolve by spelling here.
// The caller owns recorder checkpoints, IR addresses, and trivia sequencing.
import { ts } from "./platform.mts";
const K = ts.SyntaxKind;

export function finalizeLexicalLinks({
  references, paths, scopeNames, opaqueNodes, signatureNodes,
  nativeTypeDeclarationNodes, ambiguousNativeSymbols, nestedNativeNodes,
  computedNativeNodes, nativeCallableNodes,
}): any {
  const insideOpaque = (n: any) => !!n && !!ts.findAncestor(n, (a: any) => opaqueNodes.has(a));
  return references.filter(({value})=>paths.has(value)).map(({ value, token, symbol }) => {
    const receiver = token.kind === K.ThisKeyword;
    const owner = ts.findAncestor(token, (n: any) => ts.isFunctionLike(n) || ts.isClassLike(n));
    const argumentsName=token.getText()==="arguments";
    const argumentsOwner=argumentsName?ts.findAncestor(token,(n: any) =>ts.isFunctionLike(n)&&!ts.isArrowFunction(n)):undefined;
    // A shared arrow nested under a native callable can still reference the
    // actual outer ordinary arguments pseudo-symbol. It has no declaration
    // span; consult every callable ancestor up to the ordinary owner, not
    // merely the nearest (possibly shared) arrow.
    let nativeArgumentsContext=false;
    if(argumentsName)for(let p=token.parent;p;p=p.parent){
      if(nativeCallableNodes.has(p)){nativeArgumentsContext=true;break;}
      if(p===argumentsOwner)break;
    }
    // The pinned compiler creates an implicit arguments pseudo-symbol for
    // ordinary functions/methods, also reached through lexical arrows.
    // A modeled shadow has a genuine declaration; never invent an owner
    // binding or classify the declaration-free pseudo-symbol as external.
    const implicitArguments=!!(argumentsOwner?.body&&symbol?.name==="arguments"&&
      symbol.flags===(ts.SymbolFlags.Property|ts.SymbolFlags.Transient)&&
      !symbol.valueDeclaration&&!symbol.declarations?.length);
    let origin = receiver
      ? ts.findAncestor(token, (n: any) => (ts.isFunctionLike(n) && !ts.isArrowFunction(n)) || ts.isClassLike(n))
      : symbol?.valueDeclaration ?? symbol?.declarations?.[0];
    // LIRA-113 (D111): a function with overloads binds to its one
    // implementation (the compiler symbol's only declaration with a body),
    // never to a signature. With none (declare function, TS2389, TS2391)
    // or several (TS2393) the binding is "signature": nothing is guessed.
    // This holds whenever the symbol has a modeled signature, whichever
    // declaration comes first (a body before its signatures included).
    let unresolvedOverload = false;
    if (!receiver && symbol?.declarations?.some((d: any) => signatureNodes.has(d))) {
      const bodies = symbol.declarations.filter((d: any) => ts.isFunctionDeclaration(d) && d.body);
      if (bodies.length === 1) origin = bodies[0];
      else unresolvedOverload = true;
    }
    const ambiguous = ambiguousNativeSymbols.has(symbol);
    const target = unresolvedOverload || ambiguous || (!receiver && computedNativeNodes.has(origin)) ? undefined : scopeNames.get(origin);
    // A name declared inside opaque text is "opaque", never "external".
    const binding = ambiguous ? "opaque" : !receiver && computedNativeNodes.has(origin) ? "unresolved" : nativeTypeDeclarationNodes.has(origin) && !symbol?.valueDeclaration ? "unresolved" : unresolvedOverload ? "signature"
      : target ? paths.get(target) ?? "opaque"
      : signatureNodes.has(origin) ? "signature"
      : insideOpaque(origin) ? "opaque" : (implicitArguments||nestedNativeNodes.has(argumentsOwner)||computedNativeNodes.has(argumentsOwner)||nativeArgumentsContext) && !origin ? "unresolved" : symbol ? "external" : "unresolved";
    const localOwner = origin && (receiver ? origin : ts.findAncestor(origin.parent, ts.isFunctionLike));
    const capture = !!(target && owner && (ts.isArrowFunction(owner)||((nestedNativeNodes.has(owner)||nativeCallableNodes.has(owner))&&owner!==origin)) && localOwner && owner !== localOwner);
    return { at: paths.get(value), name: token.getText(), binding, capture };
  });
}
