import { ts } from "./platform.mjs";
import { identifier, reject, Unsupported } from "./reader-helpers.mts";
import { flags, modeledType, nativeInterfaceHeritage, nativeTypeMember, nativeTypeParameters, needsNativeInterface, plainRecord, simpleTypeParameters, type } from "./reader-types.mts";
import { provedMixedRuntimeDefaultImport, provedRuntimeDefaultImport } from "./native-projections.mts";

// Ordinary declaration, import and export walking.
export function bindDeclarationModel(ctx: any, walk: any) {
  const {
    K, file, checker, diagnostics, typeContext, mark, declare,
    variable, nativeIife, nativeAsyncGenerator, nativeGenerator, moduleSpelling, typeParameters,
    containsOpaque, nativeTypeDeclarationNodes, scopeNames, declaredNodes,
  } = ctx;
  const { sideEffectImports, mixedRuntimeDefaultImportMode, runtimeDefaultImportMode, nativeAsyncGeneratorMode, nativeConstGenericMode, nativeDefaultClassMode, nativeDefaultFunctionMode } = ctx.profile;
  const { callable, member, signature, directRecursiveAlias, native } = walk;

  function modelDeclaration(n: any,defaultClass: any=false): any {
    if(nativeConstGenericMode&&ts.isFunctionDeclaration(n)&&n.typeParameters?.some((t: any) =>t.modifiers?.some((m: any) =>m.kind===K.ConstKeyword)))return native.nativeConstGeneric(n);
    if(!defaultClass&&nativeDefaultClassMode&&ts.isClassDeclaration(n)&&n.modifiers?.some((t: any) =>t.kind===K.DefaultKeyword))return native.nativeDefaultClass(n);
    if(ts.isModuleDeclaration(n))return native.nativeNamespace(n);
    if(ts.isExpressionStatement(n)&&ts.isCallExpression(n.expression)) {
      const immediate=nativeIife(n.expression);
      if(immediate)return mark(n,{op:"ts.native_expression_statement",value:immediate,text:n.getText()});
    }
    if(nativeDefaultFunctionMode&&ts.isFunctionDeclaration(n)&&n.modifiers?.some((t: any) =>t.kind===K.DefaultKeyword))return native.nativeDefaultFunction(n);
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
              const projected=native.nativeGenericClassImplements(n,h);
              if(!projected)reject(h,"Expected a named base type");
              nativeImplements=[projected];
            }else{
              nativeExtends=isClass&&native.nativeGenericClassExtends(n,h);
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
  return modelDeclaration;
}
