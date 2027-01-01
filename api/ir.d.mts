/** Structural types for portable, TypeScript and Python units. Use validate for runtime checks. */
/**
 * D059: a construct a language reader recognizes but cannot model with a
 * keyword. It keeps the source language, the reader's syntax kind and the
 * exact source text. Only a writer for the same language can print it; every
 * other target is refused with the keyword `<language>.syntax.<syntax>`.
 * Opaque nodes occur only in imported units and need exchange version 2.
 */
export interface Opaque { language: "ts" | "py"; syntax: string; text: string }
export type OpaqueType = Opaque & { kind: "opaque" };
export type OpaqueExpression = Opaque & { kind: "opaque" };
export type OpaqueStatement = Opaque & { id?: string; op: "opaque" };
export type TypeRef = string | { kind: "list"; element: TypeRef }
  | { kind: "map"; key: TypeRef; value: TypeRef } | { kind: "nullable"; inner: TypeRef }
  | { kind: "function"; params: TypeRef[]; returns: TypeRef }
  | { kind: "record"; fields: { name: string; type: TypeRef }[] }
  // LIRA-107 (TypeScript only, with source spans): explicit any and unknown,
  // Name<A, B> (Record<K, V> stays a map), unions other than T | null with
  // their members in source order, and readonly T[]. Below these kinds,
  // parentheses are explicit ts.paren groups and every part reprints as written.
  | { kind: "ts.any" } | { kind: "ts.unknown" }
  // LIRA-108: explicit undefined, distinct from "null", "void" and an omitted type (null).
  | { kind: "ts.undefined" }
  // LIRA-126: native atoms/compositions; literal spelling and tuple element
  // order/modifiers are retained, labels are not runtime declarations.
  | { kind: "ts.object" | "ts.never" | "ts.symbol" | "ts.bigint" }
  | { kind: "ts.literal"; form: "string" | "number" | "boolean" | "bigint" | "template"; text: string }
  | { kind: "ts.intersection"; types: TypeRef[] }
  | { kind: "ts.tuple"; elements: NativeTupleElement[] }
  | { kind: "ts.readonly_tuple"; type: { kind: "ts.tuple"; elements: NativeTupleElement[] } }
  | NativeFunctionType
  | NativeTypeLiteral
  | { kind: "ts.conditional"; check: TypeRef; extends: TypeRef; whenTrue: TypeRef; whenFalse: TypeRef }
  | { kind: "ts.mapped"; binder: { name: string; constraint: TypeRef }; readonly?: "plain"|"add"|"remove"; optional?: "plain"|"add"|"remove"; nameType?: TypeRef; value: TypeRef }
  | { kind: "ts.infer"; binder: { name: string; constraint?: TypeRef } }
  | { kind: "ts.generic"; name: string; args: TypeRef[] }
  | { kind: "ts.union"; types: TypeRef[] }
  | { kind: "ts.readonly"; element: TypeRef }
  | { kind: "ts.paren"; type: TypeRef }
  // LIRA-112 (D110): keyof T and T[K], operands as written (exact parts).
  | { kind: "ts.keyof"; type: TypeRef }
  | { kind: "ts.indexed"; object: TypeRef; index: TypeRef }
  // LIRA-114 (D112): only as the `returns` of a function, method, lambda or
  // ts.signature: `x is T` (parameter), `this is T` (receiver), `asserts x`
  // and `asserts x is T`. The subject is a parameter of that same callable.
  | ({ kind: "ts.predicate" } & PredicateSubject & PredicateClaim) | OpaqueType;
/** Type-only binders have source spans, but no runtime symbol or fact. */
export interface NativeTypeParameter { name: string; constraint?: TypeRef; default?: TypeRef }
export interface NativeFunctionParameter { name: string; type: TypeRef; optional?: true; rest?: true }
export interface NativeFunctionType { kind:"ts.function"; typeParameters?: NativeTypeParameter[]; params: NativeFunctionParameter[]; returns: TypeRef }
export type NativeTypeMember = OpaqueType
  | { kind: "ts.property_signature"; name: string; type: TypeRef; readonly?: true; optional?: true }
  /** Exact native spelling; identifier is type syntax, not a runtime binding or static property identity. */
  | { kind: "ts.computed_property_signature"; key: { kind: "ts.computed_type_key"; identifier: { name: string } }; type: TypeRef; readonly?: true; optional?: true; text: string }
  | { kind: "ts.index_signature"; parameter: NativeFunctionParameter; type: TypeRef; readonly?: true }
  | ({ kind: "ts.method_signature"; name: string; optional?: true } & NativeCallableSignature)
  | ({ kind: "ts.call_signature" | "ts.construct_signature" } & NativeCallableSignature);
export interface NativeCallableSignature { typeParameters?: NativeTypeParameter[]; params: NativeFunctionParameter[]; returns: TypeRef }
export interface NativeTypeLiteral { kind: "ts.type_literal"; members: NativeTypeMember[] }
export type NativeInterfaceHeritage = { name: string; args?: TypeRef[] } | OpaqueType;
export interface NativeInterface { id?: string; op: "ts.interface"; name: string; modifiers: {export?:true;declare?:true}; typeParameters?: NativeTypeParameter[]; heritage?: NativeInterfaceHeritage[]; members: NativeTypeMember[] }
export interface NativeTypeAlias { id?:string; op:"ts.type_alias"; name:string; modifiers:{export?:true;declare?:true}; typeParameters?:NativeTypeParameter[]; type:TypeRef }
export interface NativeTupleElement { type: TypeRef; label?: string; optional?: true; rest?: true }
/** LIRA-114 (D112): a predicate names exactly one subject: a parameter or the receiver. */
export type PredicateSubject = { parameter: string; receiver?: never } | { receiver: true; parameter?: never };
/** LIRA-114 (D112): `x is T` needs its type; an assertion may omit it (`asserts x`). */
export type PredicateClaim = { asserts?: never; type: TypeRef } | { asserts: true; type?: TypeRef };
/** LIRA-120. Identifier leaves alone own compiler declarations. */
export interface BindingName { kind: "ts.binding_name"; name: string }
export interface BindingElement {
  kind: "ts.binding_element";
  key?: string;
  computed?: Expression;
  target: BindingName | BindingPattern;
  default?: Expression;
  rest?: true;
}
export type BindingPattern =
  | { kind: "ts.array_pattern"; elements: (BindingElement | { kind: "ts.hole" })[] }
  | { kind: "ts.object_pattern"; elements: BindingElement[] };
export interface BindingParameter {
  kind: "ts.binding_parameter";
  pattern: BindingPattern;
  type: TypeRef | null;
  default?: Expression;
}

/**
 * LIRA-108 (D106): TypeScript-only parameter forms of an identifier
 * parameter: `...name` (rest), `name?` (optional) and `name = value`
 * (default, read after the parameter name; never evaluated by facts).
 */
export type Parameter = { kind?: never; name: string; type: TypeRef | null; rest?: true; optional?: true; default?: Expression }
  | BindingParameter | ParameterProperty
  // Erased native receiver annotation. Occupies a source slot, not a binding.
  | { kind: "ts.this_parameter"; type: string; text: string }
  | (Opaque & { kind: "opaque" });
/**
 * D115 (TypeScript only): a constructor parameter property as written,
 * `private readonly x?: T` or `public x: T = value`, with its modifiers in
 * source order (one of public, protected, private, then readonly). Only in
 * the params of a class constructor implementation; it declares the real
 * parameter and nothing else in the IR (no field, write or fact). Lira and
 * Python refuse it (`ts.param.property`); it needs exchange version 2.
 */
export type ParameterProperty = {
  kind: "ts.parameter_property"; name: string; type: TypeRef | null;
  modifiers: ["public" | "protected" | "private"] | ["readonly"] | ["public" | "protected" | "private", "readonly"];
  optional?: true; default?: Expression;
} & ({ optional?: never } | { default?: never });
/**
 * LIRA-109 (D107): `T extends constraint = default`, aligned with typeParams.
 * A plain type parameter in the same list has an empty bound. TypeScript only.
 */
export type TypeBound = { constraint?: TypeRef; default?: TypeRef };
export type Reference = { kind: "ref"; name: string; ordinary?: true } | { kind: "member"; parts: string[] };
export type Index = { kind: "index"; target: Expression; index: Expression };
export type Operator = "+" | "-" | "*" | "/" | "==" | "!=" | "<" | ">" | "<=" | ">=" | "and" | "or";
export interface Call { callee: Reference; args: Argument[] }
/** LIRA-29: a method called on a computed receiver (a call result or a parenthesized value). */
export interface Invoke { kind: "invoke"; receiver: Expression; name: string; args: Argument[] }
/**
 * LIRA-118 (D117, TypeScript only): one segment of a native access chain, in
 * source and evaluation order. `optional` is true for `?.` (`a?.b`,
 * `a?.[i]`, `f?.()`) and false otherwise; it is always present.
 */
export type ChainSegment =
  | { segment: "property"; name: string; optional: boolean }
  | { segment: "element"; index: Expression; optional: boolean }
  | { segment: "call"; args: Argument[]; optional: boolean; typeArgs?: NativeTypeUse[] }
  | { segment: "non-null"; optional: false };
/**
 * LIRA-118 (D117, TypeScript only): a property access, element access or
 * call the ordinary forms cannot express, and every optional chain, as
 * written. `base` is the name or `this` the chain starts at, or a nested
 * chain, which is always the parenthesized group `( ... )` that ends that
 * chain's short-circuit: `a?.b.c` is one chain, `(a?.b).c` a chain on a
 * group. Only the base name and names inside indices and arguments are
 * linked; no member or call target is resolved. Lira and Python refuse it
 * (`ts.chain`); it needs exchange version 2.
 */
export interface NativeTypeUse { type: TypeRef }
export interface NativeAssertion { kind: "ts.as" | "ts.satisfies" | "ts.angle"; expr: Expression; annotation: NativeTypeUse; bareConstructorAssertionArgument?: true }
export interface NativeInstantiation { kind: "ts.instantiation"; target: { kind:"ref"; name:string }; typeArg:"number"|"string"; text:string }
export interface NativeNonNull { kind: "ts.non_null"; expr: Expression }
/** An asserted direct target requires parens=true and no outer typeArgs. Checked native emission/reader enforce this relation. */
export interface NativeNew { kind: "ts.new"; target: Reference | (NativeAssertion & { kind: "ts.as"; expr: Reference }); typeArgs?: NativeTypeUse[]; args: Argument[]; parens: boolean }
export interface NativeChain { kind: "ts.chain"; base: { kind: "ref"; name: string } | NativeChain | NativeAssertion; segments: [ChainSegment, ...ChainSegment[]] }
/** LIRA-119 (D118, TypeScript only): `typeof expr`, kept as written (`ts.typeof`, version 2). */
export interface NativeTypeOf { kind: "ts.typeof"; expr: Expression; operator?: "typeof" }
/** LIRA-119 (D118, TypeScript only): `left instanceof right`, kept as written (`ts.instanceof`, version 2). */
export interface NativeInstanceOf { kind: "ts.instanceof"; left: Expression; right: Expression; barePredicateInstanceof?: true; bareTypedDefaultBlockInstanceofInitializer?: true; operator?: "instanceof"; text?: string }
/** LIRA-124: TypeScript-only native values. Object entries are ordered, not writes to IR members. */
export interface NativeIn { kind: "ts.in"; left: Expression; right: Expression; bareGenericRestBlockInOperand?: true }
export interface NativeNullish { kind: "ts.nullish"; left: Expression; right: Expression; operator?: "??" }
export type NativeObjectKey = { form: "name" | "string"; text: string } | { form: "number"; value: number };
export type NativeObjectProperty =
  | { property: "spread"; value: Expression }
  | { property: "shorthand"; value: {kind:"ref";name:string} }
  | { property: "computed"; key: Expression; value: Expression }
  | { property: "named"; key: NativeObjectKey; value: Expression };
export interface NativeObject { kind: "ts.object"; properties: NativeObjectProperty[] }
/** TypeScript-only contextual argument/array spread. `text`, when present, is the checked exact noncanonical spelling, not an independently editable expression. */
export interface NativeSpread { kind: "ts.spread"; expr: Expression; text?: string }
/** TypeScript-only elision in an array containing iterable spread. */
export interface NativeArrayHole { kind: "ts.array_hole" }
/** Contextual slots only: a spread cannot be a standalone Expression. */
export type Argument = Expression | NativeSpread;
export type ArrayElement = Argument | NativeArrayHole;
/** Checked exact native operator spelling plus modeled operands. */
export type NativeOperator =
  | { kind: "ts.comma"; operator: ","; left: Expression; right: Expression; text: string }
  | { kind: "ts.binary_operator"; operator: "==" | "!=" | "&" | "|" | "^" | "<<" | ">>" | ">>>" | "%" | "**"; left: Expression; right: Expression; text: string; bareBitwiseInitializer?: true; bareBitwiseSelfAssignmentRhs?: true }
  | { kind: "ts.assignment_expression"; operator: "=" | "+=" | "-=" | "*=" | "/=" | "%=" | "**=" | "&=" | "|=" | "^=" | "<<=" | ">>=" | ">>>=" | "&&=" | "||=" | "??="; target: Expression; right: Expression; text: string; bareAssignmentRhs?: true }
  | { kind: "ts.update_expression"; operator: "++" | "--"; prefix: boolean; target: Expression; text: string }
  | { kind: "ts.delete" | "ts.bitwise_not" | "ts.unary_plus" | "ts.void"; expr: Expression; text: string };
/** Exact native callable syntax; async arrows and ordinary function expressions. */
export type NativeCallable = {kind:"ts.native_callable";params:Parameter[];returns:TypeRef|null;text:string} & (
  ({form:"arrow";receiver:"lexical";async:true;name?:never} & ({body:Statement[];expression?:never}|{expression:Expression;body?:never})) |
  {form:"function";receiver:"dynamic";async:boolean;name?:string;body:Statement[];expression?:never});
export type NativeIife = {kind:"ts.iife";callee:NativeCallable;args:Argument[];text:string};
export type NativeIifeSegment = {segment:"property";name:string;optional:false}|{segment:"element";index:Expression;optional:false}|{segment:"call";args:Argument[];optional:false;typeArgs?:never};
export type NativeIifeChain = {kind:"ts.iife_chain";base:NativeIife;segments:NativeIifeSegment[];text:string};
export type NativeGeneratorExpression = {kind:"ts.generator_expression";receiver:"dynamic";name?:string;params:Parameter[];returns:TypeRef|null;typeParams?:string[];typeBounds?:TypeBound[];body:Statement[];text:string};
export type NativeYield = {kind:"ts.yield";delegate:boolean;expr:Expression|null;text:string};
export type NativeAwait = {kind:"ts.await";expr:Expression;text:string};
/** Checked native expression spelling, explicit grouping and structured operands. */
export type NativeGroupedExpression =
  | {kind:"ts.grouped_binary";operator:"+"|"-"|"*"|"/"|"<"|">"|"<="|">="|"==="|"!=="|"&&"|"||";left:Expression;right:Expression;text:string;bareWhileCondition?:true}
  | {kind:"ts.grouped_unary";operator:"!"|"-";expr:Expression;text:string}
  | {kind:"ts.grouped_conditional";condition:Expression;question:"?";then:Expression;colon:":";else:Expression;text:string}
  | {kind:"ts.expression_group";open:"(";expr:Expression;close:")";text:string};
/** Direct compiler minus with its original numeric/bigint operand token.
 * The text is checked against the structured spelling, never a JS number. */
export type NativeSignedLiteral =
  | {kind:"ts.signed_number_literal";operator:"-";operand:{text:string};text:string}
  | {kind:"ts.signed_bigint_literal";operator:"-";operand:{text:string};text:string};
export type Expression =
  | { kind: "literal"; type: "string"; value: string }
  | { kind: "literal"; type: "number"; value: number }
  | { kind: "literal"; type: "boolean"; value: boolean }
  | { kind: "literal"; type: "null"; value: null }
  | Reference | Index | OpaqueExpression
  | ({ kind: "call" } & Call)
  | { kind: "construct"; type: string; args: Argument[] }
  | { kind: "unary"; op: "-" | "not"; expr: Expression; bareOverloadGuardCondition?: true; bareGenericRestBlockUnaryOperand?: true; operator?: "!" | "-"; text?: string }
  | { kind: "binary"; op: Operator; left: Expression; right: Expression; bareBooleanGuardCondition?: true; bareTypedDefaultBlockConditionGroup?: true; bareGenericRestBlockAndCondition?: true; operator?: "||" | "!==" | "&&" | "==="; text?: string }
  | { kind: "conditional"; condition: Expression; then: Expression; else: Expression; questionToken?: "?"; colonToken?: ":" }
  /** LIRA-31: suspends on one direct call inside an async callable. */
  | { kind: "await"; expr: ({ kind: "call" } & Call) | Invoke }
  | Invoke
  | { kind: "ts.template"; chunks: string[]; parts: Expression[]; text: string; rawTokens?: string[] }
  | NativeCallable | NativeIife | NativeIifeChain | NativeAwait | NativeGeneratorExpression | NativeYield
  | { kind: "ts.regex_literal"; text: string; pattern: string; flags: string; grouped?: true }
  | { kind: "ts.bigint_literal"; text: string; grouped?: true } | NativeInstantiation | NativeSignedLiteral | NativeGroupedExpression | NativeOperator | NativeChain | NativeTypeOf | NativeInstanceOf | NativeAssertion | NativeNonNull | NativeNew | NativeIn | NativeNullish | NativeObject
  | { kind: "template"; parts: Expression[] }
  | { kind: "record"; fields: { name: string; value: Expression; shorthand?: true }[] }
  | { kind: "list"; elements: ArrayElement[] }
  | { kind: "map"; entries: [] }
  // LIRA-108: typeParams are plain TypeScript-only type parameters (<T>(x: T) => x).
  | ({ kind: "lambda"; receiver: "lexical"; params: Parameter[]; returns: TypeRef | null; typeParams?: string[]; typeBounds?: TypeBound[]; bareEachArrowArgument?: true; bareComparatorArrowArgument?: true; bareComparatorUnaryOperand?: true; bareOrdinaryExpressionArrowInitializer?: true; bareOrdinaryBlockArrowInitializer?: true; bareObjectRecordArrowInitializer?: true; bareRestValidatorInitializer?: true; bareTypedDefaultBlockArrowInitializer?: true; bareGenericRestBlockArrowInitializer?: true; bareRestValidatorCondition?: true; bareRestValidatorUnaryOperand?: true; bareRestValidatorComparison?: true; bareObjectPredicateArrowInitializer?: true; bareObjectPredicateArrowBody?: true; bareObjectPredicateArrowLeft?: true; bareObjectPredicateArrowRight?: true; bareEachArrowParameter?: true; arrowToken?: "=>"; text?: string }
      & ({ body: Statement[]; expression?: never } | { expression: Expression; body?: never; bareArrowArgument?: true }));

export type Modifier = "public" | "protected" | "private" | "abstract" | "async" | "export" | "readonly" | "static";
interface Declaration {
  id?: string;
  op: "define";
  name: string;
  modifiers: Partial<Record<Modifier, true>>;
}
export type Binding = Declaration & { kind: "variable" | "constant"; type?: TypeRef; init?: Expression };
export type Callable = Declaration & {
  kind: "function" | "method" | "constructor" | "getter" | "setter";
  params: Parameter[];
  returns?: TypeRef | null;
  body: Statement[] | null;
  /** Exact native spelling of a generator declaration, checked before emission. */
  nativeGeneratorText?: string;
  /** Exact native spelling of a finite async generator declaration, checked before emission. */
  nativeAsyncGeneratorText?: string;
  /** Exact retained spelling of a finite named native default function. */
  nativeDefaultFunctionText?: string;
  /** Exact retained spelling of a finite native const generic function. */
  nativeConstGenericText?: string;
  /**
   * D091: type parameters of a generic function, inferred at each call.
   * LIRA-108: also plain type parameters of a TypeScript method (TypeScript only).
   */
  typeParams?: string[];
  /** LIRA-109 (D107): one bound per type parameter when any has a constraint or default (TypeScript only). */
  typeBounds?: TypeBound[];
};
/** Anonymous native class member; no resolved static member name is claimed. */
export type NativeComputedMember = {op:"ts.computed_member"; key:Expression; modifiers:Declaration["modifiers"]} & (
  {memberKind:"property"; type?:TypeRef|null; init?:Expression} |
  {memberKind:"method"|"getter"; params:Parameter[]; returns:TypeRef|null; body:Statement[]} |
  {memberKind:"setter";params:Parameter[];body:Statement[]});
export type Member = NativeComputedMember | (Callable & { kind: Exclude<Callable["kind"], "function"> })
  | (Declaration & { kind: "property"; type?: TypeRef | null; init?: Expression }) | OpaqueStatement;
/** LIRA-111 (D108): one step of a C-style for clause. */
export type ForStep = { op: "assign"; name: string; value: Expression }
  | { op: "set"; target: Reference; value: Expression }
  | { op: "call"; callee: Reference; args: Argument[] }
  | { op: "update"; target: Reference; operator: "+" | "-" | "*" | "/"; value: Expression; form?: "prefix" | "postfix" };
/** Native exact-source projections; inconsistent spelling and children refuse on checked JSON read. */
export type NativeNamespace = {op:"ts.namespace";name:string;modifiers:{export?:true};text:string;body:(ModuleItem|Statement)[]};
export type NativeVariableGroup = { id?: string; op: "ts.variable_group"; mode: "let"|"const"|"var"; modifiers: {export?:true}; declarations: Binding[]; text: string };
export type NativeNestedFunction = { id?: string; op: "ts.nested_function"; name: string; params: Parameter[]; returns: TypeRef|null; body: Statement[]; text: string };
/** LIRA-257: strict-only exact standalone lexical block, with checked ordered children. */
export type NativeLexicalBlock = {op:"ts.lexical_block";body:Statement[];text:string};
/** LIRA-283: checked retained native switch; not a child-only editable writer. */
export type NativeSwitchBreak = {op:"ts.switch_break"};
type NativeSwitchRef = {kind:"ref";name:string};
type NativeSwitchLeaf = NativeSwitchRef | Extract<Expression,{kind:"literal"}>;
type NativeSwitchCall = {callee:NativeSwitchRef;args:NativeSwitchLeaf[]};
type NativeSwitchValue = NativeSwitchLeaf | ({kind:"call"} & NativeSwitchCall);
export type NativeSwitchClause = ({kind:"case";test:({kind:"literal";type:"number";value:number}|{kind:"literal";type:"string";value:string})}|{kind:"default"}) &
  {body:(({op:"call"} & NativeSwitchCall)|{op:"return";value:NativeSwitchValue|null}|NativeSwitchBreak)[]};
export type NativeSwitch = {op:"ts.switch";selector:NativeSwitchRef|{kind:"call";callee:NativeSwitchRef;args:[]}|{kind:"member";parts:[string,string]};caseBlock:{clauses:NativeSwitchClause[]};text:string};
/** LIRA-286: checked retained finite native const for-in; not a child-only writer. */
export type NativeForIn = {op:"ts.for_in";mode:"const";binding:{name:string};object:NativeSwitchRef;body:[{op:"call";callee:NativeSwitchRef;args:[NativeSwitchRef]|[NativeSwitchRef,{kind:"index";target:NativeSwitchRef;index:NativeSwitchRef}]}];text:string};
/** LIRA-288: checked retained finite native for-await-of, not a child-only writer. */
export type NativeForAwait = {op:"ts.for_await_of";mode:"const";binding:{name:string};iterable:NativeSwitchRef;body:[{op:"call";callee:NativeSwitchRef;args:[NativeSwitchRef]}|{op:"await";value:{kind:"call";callee:NativeSwitchRef;args:[NativeSwitchRef]}}];text:string};
/** LIRA-287: checked retained finite native do-while, not a child-only writer. */
export type NativeDoWhile = {op:"ts.do_while";text:string}&({body:[{op:"call";callee:NativeSwitchRef;args:[]}];condition:NativeSwitchRef|{kind:"call";callee:NativeSwitchRef;args:[]}}|{body:[{op:"call";callee:NativeSwitchRef;args:[NativeSwitchRef]},{op:"update";target:NativeSwitchRef;operator:"-";value:{kind:"literal";type:"number";value:1}}];condition:{kind:"binary";op:">";left:NativeSwitchRef;right:{kind:"literal";type:"number";value:0}}});
/** LIRA-296: checked retained own-local assignment, not a binding declaration or child-only writer. */
export type NativeDestructuringAssign = {op:"ts.destructuring_assign";text:string}&(
  {pattern:{kind:"array";targets:[NativeSwitchRef,NativeSwitchRef]};value:{kind:"list";elements:[NativeSwitchRef,NativeSwitchRef]}}|
  {pattern:{kind:"object";fields:[{key:string;target:NativeSwitchRef;shorthand:boolean},{key:string;target:NativeSwitchRef;shorthand:boolean}]};value:NativeSwitchRef});
export type NativeExpressionStatement = {op:"ts.native_expression_statement";value:NativeIife|NativeIifeChain|NativeAwait|NativeYield;text:string};
export type Statement = { id?: string } & (
  | NativeVariableGroup | NativeNestedFunction | NativeLexicalBlock | NativeSwitch | NativeForIn | NativeDoWhile | NativeForAwait | NativeDestructuringAssign
  | Binding | ({ op: "call" } & Call)
  /** Strict-only bare directly returned block arrow, checked compiler context. */
  | { op: "return"; value: Expression | null; bareReturnedArrow?: true; compoundBooleanReturn?: true; bareGenericConditionalReturn?: true; bareGenericConditionalComparison?: true; bareGenericConditionalFirstNullish?: true; bareGenericConditionalSecondNullish?: true; text?: string; groupOpen?: "("; groupClose?: ")" }
  | { op: "throw"; value: Expression }
  | { op: "super"; args: Argument[] }
  | { op: "await"; value: ({ kind: "call" } & Call) | Invoke }
  | { op: "assign"; name: string; value: Expression }
  /** LIRA-118: a TypeScript target such as `f().x` or `a[i].b` is a NativeChain (optional segments only in invalid code, TS2779). */
  | { op: "set"; target: Reference | Index | NativeChain; value: Expression }
  | { op: "update"; target: Reference; operator: "+" | "-" | "*" | "/"; value: Expression }
  | { op: "if"; condition: Expression; then: Statement[]; else: Statement[] | null; unbracedThen?: true; directElseIf?: true; directElseChild?: true; bareElseIfThen?: true; bareElseIfFinalElse?: true; bareOverloadGuardThen?: true; bareBooleanGuardThen?: true }
  | { op: "ts.for_of"; mode: "const" | "let"; pattern: BindingPattern; iterable: Expression; body: Statement[] }
  | { op: "ts.expression"; value: Invoke | NativeChain }
  | NativeExpressionStatement
  | { op: "ts.operator_statement"; value: NativeOperator; text: string }
  | { op: "ts.throw"; value: Expression; text: string }
  | { op: "for"; name: string; iterable: Expression; body: Statement[] }
  | { op: "while"; condition: Expression; body: Statement[] }
  /**
   * LIRA-111 (D108): for (init; condition; update) body, TypeScript only.
   * init is [] (missing), let/const declarators (define nodes of kind
   * variable or constant, all of one kind) or steps; update is [] or steps.
   * A step is an assign, set, call or update; an update spelled ++ or -- has
   * form "prefix" or "postfix" there.
   */
  | { op: "ts.for"; init: Binding[] | ForStep[];
      condition: Expression | null; update: ForStep[]; body: Statement[] }
  // D090: try with a catch (optional plain binding that cannot be read yet) and/or finally.
  | { op: "try"; body: Statement[]; catch: { name: string | null; body: Statement[]; type?: never } | { name: string; type: { kind: "ts.unknown" } | { kind: "ts.any" }; body: Statement[] } | { pattern: BindingPattern; type: { kind: "ts.any" }; body: Statement[]; name?: never } | null; finally: Statement[] | null }
  | { op: "break" } | { op: "continue" }
) | OpaqueStatement;
/** LIRA-102: typeOnly marks `type` on one imported name (TypeScript only). */
export interface NamedItem { name: string; alias: string | null }
export interface NamedImportItem extends NamedItem { typeOnly?: true }
export type ModuleItem = NativeNamespace | NativeVariableGroup | NativeExpressionStatement | Binding | (Callable & { kind: "function" })
  | (Declaration & { kind: "class"; extends: string | null; implements: string[]; members: Member[];
      /** Exact checked native source when computed members are present. */
      nativeComputedText?:string;
      /** Exact retained spelling of a finite named native default class. */
      nativeDefaultClassText?:string;
      /** Checked same-file generic class base; extends retains the runtime name. */
      nativeExtends?: {kind:"ts.generic"; name:string; args:[string]};
      /** Checked same-file generic interface; no runtime base is introduced. */
      nativeImplements?: [{kind:"ts.generic"; name:string; args:[string]}];
      /** LIRA-115 (D113): type parameters of a TypeScript class, with their bounds (TypeScript only). */
      typeParams?: string[]; typeBounds?: TypeBound[] })
  | (Declaration & { kind: "interface"; extends: string | null; implements: string[]; members: Member[] })
  | (Declaration & { kind: "type"; type: { kind: "record"; fields: { name: string; type: TypeRef }[] } })
  | { id?: string; op: "ts.side_effect_import"; source: string; text: string }
  // LIRA-102: typeOnly marks a whole-clause `import type` (TypeScript only).
  | { id?: string; op: "import"; source: string; sourceSpelling?: {kind:"ts.module_spelling";text:string}; style: "namespace"; typeOnly?: true; alias: string }
  | { id?: string; op: "import"; source: string; sourceSpelling?: {kind:"ts.module_spelling";text:string}; style: "named"; typeOnly?: true; items: NamedImportItem[] }
  // LIRA-106 / LIRA-274 (TypeScript only): default export bound as D,
  // whole-clause typeOnly if present. The item's span is the local name.
  | { id?: string; op: "import"; source: string; sourceSpelling?: {kind:"ts.module_spelling";text:string}; style: "default"; typeOnly?: true; items: [{ name: "default"; alias: string }] }
  // LIRA-276: one runtime default plus one unaliased type-only named item.
  | { id?: string; op: "import"; source: string; sourceSpelling?: {kind:"ts.module_spelling";text:string}; style: "default"; typeOnly?: never; items: [{ name: "default"; alias: string }, { name: string; alias: null; typeOnly: true }] }
  // LIRA-103 (TypeScript only): source makes a static named re-export
  // (`export { a as b } from "./m.js"`); typeOnly is `export type { }`, and
  // typeOnly on an item is `export { type A }`.
  | { id?: string; op: "export"; source?: string; sourceSpelling?: {kind:"ts.module_spelling";text:string}; style?: never; typeOnly?: true; items: NamedImportItem[] }
  // LIRA-104 (TypeScript only): `export * from` or, with typeOnly, `export type * from`.
  | { id?: string; op: "export"; source: string; sourceSpelling?: {kind:"ts.module_spelling";text:string}; style: "star"; typeOnly?: true; items: [] }
  // LIRA-105 (TypeScript only): `export * as ns from` or, with typeOnly,
  // `export type * as ns from`. `namespace` is the `* as ns` clause; ns
  // names the other module's namespace object and binds nothing locally.
  | { id?: string; op: "export"; source: string; sourceSpelling?: {kind:"ts.module_spelling";text:string}; style: "namespace"; typeOnly?: true; namespace: { name: string }; items: [] }
  // LIRA-113 (D111, TypeScript only): a top-level function signature without
  // a body (an overload or a `declare function`). It is not executable: it
  // declares no binding and is never merged with an implementation.
  | { id?: string; op: "ts.signature"; name: string; modifiers: { export?: true; declare?: true };
      params: Parameter[]; returns: TypeRef | null; typeParams?: string[]; typeBounds?: TypeBound[] } | NativeTypeAlias | NativeInterface | OpaqueStatement;
/** Native strict source trivia (exchange v3). Paths are actual adjacent roots, proven explicit statement Block children, or a separately checked scalar owner.
 * Absolute UTF-16 ranges live in the parsed unit's spans, not serialized IR. */
export interface NativeSourceTrivia {
  kind: "ts.trivia";
  /** Optional checked native syntax profiles; old v3 documents may omit them. */
  typeSyntax?: "function-binders-v1";
  constructorBinderSyntax?: "parameter-property-nested-binders-v1";
  nestedCallbackBinderSyntax?: "nested-ordinary-callback-binders-v1";
  exprSyntax?: "authored-groups-v1" | "authored-groups-defaults-v2";
  returnArrowSyntax?: "bare-returned-block-arrow-v1";
  returnedArrowConditionalSyntax?: "direct-conditional-sites-v1";
  ifBodySyntax?: "unbraced-then-v1";
  overloadConditionSyntax?: "direct-overload-if-conditions-v1";
  overloadReturnSyntax?: "direct-overload-unbraced-return-v1";
  overloadAssignmentSyntax?: "direct-overload-member-chain-v1";
  overloadArrowArgumentSyntax?: "direct-overload-array-arrow-argument-v1";
  overloadConditionSuffixSyntax?: "direct-overload-condition-suffix-v1";
  overloadBareCallSyntax?: "direct-overload-unbraced-arrow-call-v1";
  elseIfSyntax?: "direct-else-if-v1";
  directElseIfArmsSyntax?: "direct-else-if-bare-arms-v1";
  predicateInstanceofSyntax?: "direct-predicate-instanceof-v1";
  overloadGuardSyntax?: "direct-overload-guard-v1";
  eachArrowSyntax?: "direct-each-arrow-v1";
  booleanGuardSyntax?: "direct-boolean-guard-v1";
  compoundBooleanReturnSyntax?: "direct-compound-boolean-return-v1";
  whileConditionSyntax?: "direct-while-condition-v1";
  inclusiveWhileSyntax?: "direct-inclusive-grouped-let-while-v1";
  bareBitwiseSelfAssignmentSyntax?: "direct-scalar-bitwise-self-assignment-v1";
  bareBitwiseInitializerSyntax?: "direct-inclusive-while-midpoint-v1";
  comparatorArrowSyntax?: "direct-comparator-arrow-v1";
  objectPredicateArrowSyntax?: "direct-object-predicate-arrow-v1";
  ordinaryExpressionArrowSyntax?: "direct-ordinary-expression-arrow-v1";
  lexicalBlockSyntax?: "ordinary-standalone-lexical-block-v1";
  ordinaryBlockArrowSyntax?: "direct-ordinary-block-arrow-v1";
  ordinaryExpressionArrowBodySyntax?: "ordinary-expression-arrow-binary-body-v1";
  topLevelBinaryInitializerSyntax?: "direct-top-level-binary-initializer-v1";
  topLevelConditionalInitializerSyntax?: "direct-top-level-conditional-initializer-v1";
  topLevelUnaryInitializerSyntax?: "direct-top-level-unary-initializer-v1";
  rawTemplateSyntax?: "direct-top-level-raw-template-v1";
  objectRecordArrowSyntax?: "direct-object-record-arrow-v1";
  elseChildSyntax?: "direct-else-child-v1";
  elseChainSyntax?: "direct-else-chain-v1";
  elseComparatorSyntax?: "direct-else-own-numeric-comparator-v1";
  cleanComparatorChainSyntax?: "clean-comparator-chain-v1";
  returnedListGroupingSyntax?: "returned-list-slice-index-groups-v1";
  arrayLengthElseSyntax?: "direct-else-generic-array-length-v1";
  genericForOfComparatorSyntax?: "direct-else-generic-for-of-comparator-v1";
  genericRestBlockCompoundConditionSyntax?: "direct-generic-rest-block-compound-condition-v1";
  genericRestBlockUnaryOperandSyntax?: "direct-generic-rest-block-unary-operand-v1";
  genericRestBlockArrowSyntax?: "direct-generic-rest-block-arrow-v1";
  typedDefaultBlockArrowSyntax?: "direct-typed-default-block-arrow-v1";
  constructorAssertionArgumentSyntax?: "direct-constructor-assertion-argument-v1";
  blockInstanceofInitializerSyntax?: "direct-block-instanceof-initializer-v1";
  blockCompoundConditionSyntax?: "direct-block-compound-condition-v1";
  restValidatorArrowSyntax?: "direct-rest-validator-arrow-v1";
  genericConditionalReturnSyntax?: "direct-generic-conditional-return-v1";
  overloadBareCallHeadSyntax?: "direct-overload-bare-call-head-v1";
  /** Exact scalar head gap before a proven direct bare callback call. */
  bareCallHeads?: {owner:string;statement:string;parts:({kind:"ts.whitespace";text:string}|{kind:"ts.comment";form:"line";text:string})[]}[];
  /** Exact scalar suffix of a proven direct grouped overload If condition. */
  conditionSuffixes?: {owner:string;condition:string;parts:({kind:"ts.whitespace";text:string}|{kind:"ts.comment";form:"block";text:string})[]}[];
  gaps: {/** Present only for an exact nested statement-list owner. */ owner?: string; left: string|null; right: string|null; parts: ({kind:"ts.whitespace";text:string}|{kind:"ts.comment";form:"line"|"block";text:string}|{kind:"ts.comment";form:"doc";text:string;owner:string;ordinal:number})[]}[];
  /** Comments already contained in an exact emitted text owner; never emitted twice. */
  covered: {owner:string;offset:number;length:number;form:"line"|"block"|"doc"}[];
}
export interface IR {
  module: { op: "module"; id?: string; name: string; sourceKind?: "script" | "module" | "python"; gaps?: string[]; tsTrivia?: NativeSourceTrivia;
    /** LIRA-85: names the environment provides; their types and members are unknown. */
    externals?: { kind: "type" | "value"; name: string }[] };
  body: ModuleItem[];
}
