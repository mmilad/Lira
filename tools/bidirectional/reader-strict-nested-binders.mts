import { ts } from "./platform.mts";
import { primitive, type } from "./reader-types.mts";
import { emitTsType } from "./ts-type-spelling.mts";

// Nested callback and constructor binder proofs. Shared conversion state arrives on ctx.
type NodeLike = any;

const nodeIs = (name: string, n: any) => Boolean((ts as any)[name](n));

export interface StrictNestedBinderContext {
  K: typeof ts.SyntaxKind;
  file: any;
  checker: any;
  diagnostics: readonly any[];
  typeContext: any;
  origins: WeakMap<object, any>;
  diagnosedName(id: NodeLike): boolean;
  duplicateDiagnostics: readonly any[];
  containsOpaque(value: unknown): boolean;
  strictIdentifier(n: NodeLike): boolean;
  inDeclarationHeader(d: any, owner: NodeLike): boolean;
  structurallyDiagnosedHeader(d: NodeLike): boolean;
  typeSyntaxLeaves: WeakMap<any, any>;
  strictNestedCallbackBinders: WeakMap<any, any>;
  strictConstructorBinders: WeakMap<any, any>;
  nestedCallbackBinderMode: boolean;
  constructorBinderMode: boolean;
}

export function bindStrictNestedBinders(ctx: StrictNestedBinderContext) {
  const {
    K, file, checker, diagnostics, typeContext, origins, diagnosedName, duplicateDiagnostics, containsOpaque,
    strictIdentifier, inDeclarationHeader, structurallyDiagnosedHeader, typeSyntaxLeaves,
    strictNestedCallbackBinders, strictConstructorBinders, nestedCallbackBinderMode, constructorBinderMode,
  } = ctx;
  function strictNestedCallbackBinderSites(ir: any): any{
    if(!nestedCallbackBinderMode)return false;
    const dx=(n: any) =>diagnostics.some((d: any) =>d.start<n.end&&n.getStart(file)<d.end);
    const unique=(id: any, n: any) =>!!id&&strictIdentifier(id)&&!diagnosedName(id)&&checker.getSymbolAtLocation(id)?.declarations?.length===1&&checker.getSymbolAtLocation(id).declarations[0]===n;
    const visible=(id: any, n: any, flags: any) =>checker.resolveName(id.text,n,flags,false)===checker.getSymbolAtLocation(id);
    const real=(n: any, k: any, spell: any) =>n?.kind===k&&n.getText(file)===spell;
    function site(p: any, v: any, owner: any, cls: any): any{
      if(v?.type?.kind!=="function"||!p.type||p.type.parent!==p||p.parent!==owner||!unique(p.name,p)||(p.name).text==="this"||p.modifiers?.length||p.initializer||p.questionToken||p.dotDotDotToken||origins.get(v)!==p||v.name!==(p.name).text||dx(p))return false;
      const root=p.type;
      if(typeContext.hasInternalTypeTrivia(root)||typeContext.hasStructuralDiagnostic(root)||typeContext.hasExternalTypeUse(root)||typeContext.inExternalTypeApplication(root))return false;
      let nested=false;
      function leaf(n: any, seen: any = new Set()): any{
        if(!n||dx(n))return false;
        if(primitive.has(n.kind))return true;
        if(nodeIs("isParenthesizedTypeNode", n))return leaf(n.type,seen);
        if(!nodeIs("isTypeReferenceNode", n)||n.typeArguments||!strictIdentifier(n.typeName))return false;
        const symbol=checker.getSymbolAtLocation(n.typeName),b=symbol?.declarations?.[0];
        if(!b||b.getSourceFile()!==file||!unique(n.typeName,b)||!unique(b.name,b)||!visible(n.typeName,n,ts.SymbolFlags.Type)||dx(b)||seen.has(b)||symbol.flags&ts.SymbolFlags.Alias)return false;
        const next=new Set([...seen,b]);
        if(nodeIs("isTypeParameterDeclaration", b))return !!cls&&b.parent===cls&&cls.typeParameters?.includes(b)&&!b.modifiers?.length&&(!b.constraint||leaf(b.constraint,next))&&(!b.default||leaf(b.default,next));
        if(!nodeIs("isTypeAliasDeclaration", b)||b.parent!==file||b.typeParameters)return false;
        const prior=ir.body.find((x: any) =>origins.get(x)===b);
        return prior?.op==="ts.type_alias"&&prior.name===(b.name).text&&!containsOpaque(prior)&&leaf(b.type,next);
      }
      function prove(n: any, depth: any): any{
        if(!n)return false;
        if(nodeIs("isParenthesizedTypeNode", n)){
          const c=n.getChildren(file);return c.length===3&&real(c[0],K.OpenParenToken,"(")&&c[1]===n.type&&n.type.parent===n&&real(c[2],K.CloseParenToken,")")&&c[2].end===n.end&&prove(n.type,depth);
        }
        if(!nodeIs("isFunctionTypeNode", n))return depth>0&&leaf(n);
        if(n.typeParameters||!n.type||n.type.parent!==n||n.parameters.hasTrailingComma||typeContext.hasFunctionFormDiagnostic(n)||dx(n))return false;
        const c=n.getChildren(file),parts=c[1]?.getChildren(file);
        if(c.length!==5||!real(c[0],K.OpenParenToken,"(")||c[0].end!==n.parameters.pos||c[1].kind!==K.SyntaxList||c[1].pos!==n.parameters.pos||c[1].end!==n.parameters.end||parts.length!==Math.max(0,n.parameters.length*2-1)||!parts.every((x: any, i: any) =>i%2?real(x,K.CommaToken,","):x===n.parameters[i/2]&&x.parent===n)||!real(c[2],K.CloseParenToken,")")||!real(c[3],K.EqualsGreaterThanToken,"=>")||c[4]!==n.type)return false;
        if(depth>0)nested=true;
        return prove(n.type,depth+1)&&n.parameters.every((a: any) =>{
          if(a.parent!==n||!unique(a.name,a)||(a.name).text==="this"||a.modifiers?.length||a.dotDotDotToken||a.questionToken||a.initializer||!a.type||a.type.parent!==a)return false;
          const c=a.getChildren(file);return c.length===3&&c[0]===a.name&&real(c[1],K.ColonToken,":")&&c[2]===a.type&&prove(a.type,depth+1);
        });
      }
      if(!prove(root,0)||!nested)return false;
      const value=type(typeContext,root,true);
      if(containsOpaque(value)||!typeContext.sameTypeSyntax(root,emitTsType(value)))return false;
      const leaves: any[] = [];
      function pair(n: any, m: any): any{
        if(nodeIs("isParenthesizedTypeNode", n)){
          if(m?.kind!=="ts.paren"||origins.get(m)!==n||!pair(n.type,m.type))return false;
          leaves.push([m,{type:n.type}]);return true;
        }
        if(!nodeIs("isFunctionTypeNode", n))return typeof m==="string";
        if(m?.kind!=="ts.function"||origins.get(m)!==n||m.params.length!==n.parameters.length||!pair(n.type,m.returns))return false;
        leaves.push([m,{returns:n.type}]);
        return n.parameters.every((a: any, i: any) =>{const formal=m.params[i];if(origins.get(formal)!==a||formal.name!==(a.name).text||!pair(a.type,formal.type))return false;leaves.push([formal,{name:a.name,type:a.type}]);return true;});
      }
      if(!pair(root,value))return false;
      for(const [m,spans] of leaves)typeSyntaxLeaves.set(m,spans);
      typeSyntaxLeaves.set(v,{name:p.name,type:p.type});
      v.type=value;strictNestedCallbackBinders.set(value,{p,owner,cls});return true;
    }
    function owner(model: any, n: any, cls: any): any{
      const fn=!cls;
      if(model?.op!=="define"||model.kind!==(fn?"function":"method")||origins.get(model)!==n||!n.name||!unique(n.name,n)||!n.body||n.body.parent!==n||n.asteriskToken||n.questionToken||n.typeParameters||n.modifiers?.some((t: any) =>t.kind===K.AsyncKeyword||t.kind===K.Decorator)||structurallyDiagnosedHeader(n)||duplicateDiagnostics.some((d: any) =>inDeclarationHeader(d,n))||containsOpaque(model)||n.parameters.length!==model.params?.length||!n.parameters.every((p: any, i: any) =>origins.get(model.params[i])===p)||n.body.statements.length!==model.body?.length||!model.body.every((v: any, i: any) =>origins.get(v)===n.body.statements[i]))return;
      if(fn&&(n.parent!==file||!visible(n.name,n,ts.SymbolFlags.Value)||file.statements.some((x: any) =>x!==n&&nodeIs("isFunctionDeclaration", x)&&x.name?.text===(n.name).text)))return;
      if(!fn&&(n.parent!==cls||!cls.members.includes(n)||cls.members.some((x: any) =>x!==n&&nodeIs("isMethodDeclaration", x)&&x.name?.getText(file)===n.name.getText(file))))return;
      for(const [i,p] of n.parameters.entries())site(p,model.params[i],n,cls);
    }
    function classHeader(n: any): any{
      // A recovered mixed-export class/interface can expose a singleton
      // value symbol even though the actual class type declaration is not
      // unique. Prove both visible namespaces and the actual header only.
      const open=n.getChildren(file).find((t: any) =>t.kind===K.OpenBraceToken);
      return !!open&&real(open,K.OpenBraceToken,"{")&&unique(n.name,n)&&visible(n.name,n,ts.SymbolFlags.Value)&&visible(n.name,n,ts.SymbolFlags.Type)&&
        !file.statements.some((x: any) =>x!==n&&(nodeIs("isClassDeclaration", x)||nodeIs("isInterfaceDeclaration", x)||nodeIs("isTypeAliasDeclaration", x)||nodeIs("isModuleDeclaration", x))&&x.name&&nodeIs("isIdentifier", x.name)&&(x.name).text===(n.name).text)&&
        !diagnostics.some((d: any) =>d.start<open.end&&n.getStart(file)<d.end);
    }
    for(const model of ir.body){
      const n=origins.get(model);if(!n)continue;
      if(nodeIs("isFunctionDeclaration", n))owner(model,n,null);
      else if(nodeIs("isClassDeclaration", n)&&model?.op==="define"&&model.kind==="class"&&model.nativeComputedText===undefined&&n.parent===file&&classHeader(n)&&!n.members.some((m: any) =>m.name&&nodeIs("isComputedPropertyName", m.name))){
        for(const member of model.members??[]){const node=origins.get(member);if(node&&nodeIs("isMethodDeclaration", node))owner(member,node,n);}
      }
    }
  }

  // LIRA-224: only the formerly shared nested callable type on an actual
  // parameter property of a unique top-level constructor implementation.
  // The independent checked mode does not extend LIRA-192 ordinary binders.
  function strictConstructorBinderType(p: any, legacy: any): any {
    if(!constructorBinderMode||legacy?.kind!=="function"||!p.type||p.type.parent!==p||p.initializer||p.questionToken||p.dotDotDotToken||!strictIdentifier(p.name)||(p.name).text==="this")return null;
    const ctor=p.parent,cls=ctor.parent,unique=(n: any, decl: any) =>{const s=checker.getSymbolAtLocation(n);return s?.declarations?.length===1&&s.declarations[0]===decl;};
    if(!nodeIs("isConstructorDeclaration", ctor)||!ctor.body||ctor.body.parent!==ctor||!ctor.parameters.includes(p)||!nodeIs("isClassDeclaration", cls)||cls.parent!==file||!cls.name||!strictIdentifier(cls.name)||!unique(cls.name,cls)||!unique(p.name,p)||cls.modifiers?.some((t: any) =>t.kind!==K.ExportKeyword)||cls.members.some((m: any) =>m.name&&nodeIs("isComputedPropertyName", m.name))||cls.members.filter(ts.isConstructorDeclaration).length!==1||!cls.members.includes(ctor)||duplicateDiagnostics.some((d: any) =>d.start<cls.end&&cls.getStart(file)<d.end))return null;
    const root=p.type;
    if(typeContext.hasInternalTypeTrivia(root)||typeContext.hasStructuralDiagnostic(root)||typeContext.hasExternalTypeUse(root)||typeContext.inExternalTypeApplication(root))return null;
    function simple(n: any): any{
      if(primitive.has(n.kind))return true;
      if(!nodeIs("isTypeReferenceNode", n)||n.typeArguments||!strictIdentifier(n.typeName))return false;
      const s=checker.getSymbolAtLocation(n.typeName),ds=s?.declarations??[];
      // Compiler recovery can expose a single declaration even for a
      // duplicate type name. Check this actual declaration, not spelling
      // elsewhere: a genuinely unique class-local T may shadow that name.
      return ds.length===1&&ds[0].getSourceFile()===file&&!(s.flags&ts.SymbolFlags.Alias)&&!duplicateDiagnostics.some((d: any) =>d.start<ds[0].end&&ds[0].getStart(file)<d.end)&&(nodeIs("isTypeParameterDeclaration", ds[0])||nodeIs("isTypeAliasDeclaration", ds[0])||nodeIs("isInterfaceDeclaration", ds[0])||nodeIs("isClassDeclaration", ds[0]));
    }
    function peel(n: any): any{while(nodeIs("isParenthesizedTypeNode", n)){if(n.type.parent!==n)return null;n=n.type;}return n;}
    let nested=false;
    function prove(n: any, depth: any, allowFunction: any): any{
      const leaf=peel(n);if(!leaf)return false;
      if(!nodeIs("isFunctionTypeNode", leaf))return simple(leaf);
      if(!allowFunction||depth>2||leaf.typeParameters||!leaf.type||leaf.type.parent!==leaf||typeContext.hasFunctionFormDiagnostic(leaf))return false;
      if(depth===2)nested=true;
      return prove(leaf.type,depth,false)&&leaf.parameters.every((a: any) =>a.parent===leaf&&strictIdentifier(a.name)&&(a.name).text!=="this"&&unique(a.name,a)&&!a.dotDotDotToken&&!a.questionToken&&!a.initializer&&!a.modifiers?.length&&a.type&&a.type.parent===a&&prove(a.type,depth+1,depth===1));
    }
    const outer=peel(root);if(!outer||!nodeIs("isFunctionTypeNode", outer)||!prove(root,1,true)||!nested)return null;
    const value=type(typeContext,root,true);
    if(containsOpaque(value)||!typeContext.sameTypeSyntax(root,emitTsType(value)))return null;
    // Pair each native object/formal with its real compiler origin. Primitive
    // leaves and names get exact path spans without adding runtime binders.
    function pair(n: any, v: any): any{
      if(nodeIs("isParenthesizedTypeNode", n)){
        if(v?.kind!=="ts.paren"||origins.get(v)!==n||!pair(n.type,v.type))return false;
        typeSyntaxLeaves.set(v,{type:n.type});return true;
      }
      if(!nodeIs("isFunctionTypeNode", n))return typeof v==="string";
      if(v?.kind!=="ts.function"||origins.get(v)!==n||v.params.length!==n.parameters.length||!pair(n.type,v.returns))return false;
      typeSyntaxLeaves.set(v,{returns:n.type});
      return n.parameters.every((a: any, i: any) =>{const m=v.params[i];if(origins.get(m)!==a||m.name!==(a.name).text||!pair(a.type,m.type))return false;typeSyntaxLeaves.set(m,{name:a.name,type:a.type});return true;});
    }
    if(!pair(root,value))return null;
    strictConstructorBinders.set(value,{p,ctor,cls});return value;
  }
    return { strictNestedCallbackBinderSites, strictConstructorBinderType };
  }
