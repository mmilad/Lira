# LIRA-10 conversion baseline

This is a historical snapshot of the code at e0f3854, before fixes. Run `npm run compare:paths` at the commit introducing this report to reproduce it, or on main to compare current behavior. No entry calls are requested. “Same” means equal text after trimming trailing whitespace. The last three inputs are controls outside the 28 fixtures.

All 28 scripts passed input validation. The playground matched direct emission on both targets. The API accepted 9 TS and 0 Python outputs. The first divergences explain the gap.

- Both API targets required TS re-import. Eleven scripts stopped at imports. Seven more stopped at a map type, for-of, two nullable unions, throw, implements or abstract (reported as FirstContextualKeyword).
- One re-import changed the callee from the portable print builtin to console.log. Requiring structural identity with generated TS is inappropriate for this DSL mapping.
- Of the remaining nine, Python rejected two with TS diagnostics (missing Note and implicit any on secret). Seven fell outside its narrow typed arithmetic profile. Addition is a positive control.
- Output presence does not establish validity. Loading the trusted Account fixture raised NameError on the bare secret expression. A Lira number function returning "hello" also passed validation and produced TS2322 in generated TS. These are separate defects from target refusals. See the [original strict compiler audit](lira-001.md).

Keep imported TS checked against its own source profile. Validate authored Lira against its own grammar and mapping rules and check each target independently.

| Input | Direct TS | UI TS | API TS | Direct Python | UI Python | API Python |
|---|---|---|---|---|---|---|
| api_service/main | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| api_service/memory_store | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| api_service/models | emitted | same | same | emitted | same | Python import support requires a typed numeric function |
| api_service/service | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| api_service/store | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| features/f10_if/branch | emitted | same | same | emitted | same | Python import support requires a typed numeric function |
| features/f12_collections/lists | emitted | same | TS import rejects TypeReference | emitted | same | TS import rejects TypeReference |
| features/f13_for/walk | emitted | same | TS import rejects ForOfStatement | emitted | same | TS import rejects ForOfStatement |
| features/f14_nullable/lookup | emitted | same | TS import rejects UnionType | emitted | same | TS import rejects UnionType |
| features/f14_nullable/lookup2 | emitted | same | TS import rejects UnionType | emitted | same | TS import rejects UnionType |
| features/f15_throw/fail | emitted | same | TS import rejects ThrowStatement | emitted | same | TS import rejects ThrowStatement |
| features/f16_print/hello | emitted | same | IR mismatch at /body/0/body/0/callee/kind | emitted | same | IR mismatch at /body/0/body/0/callee/kind |
| features/f1_return/greet | emitted | same | same | emitted | same | Python import support requires a typed numeric function |
| features/f2_bindings/vars | emitted | same | same | emitted | same | Python import support requires a typed numeric function |
| features/f3_expressions/members | emitted | same | same | emitted | same | Python requires a complete typed unit |
| features/f4_call_construct/calls | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| features/f5_members/mixed | emitted | same | same | emitted | same | Python requires a complete typed unit |
| features/f6_constructor/user | emitted | same | same | emitted | same | Python import support requires a typed numeric function |
| features/f7_interface/greeter | emitted | same | TS import rejects ClassDeclaration | emitted | same | TS import rejects ClassDeclaration |
| features/f9_operators/math | emitted | same | same | emitted | same | Python import support requires a typed numeric function |
| imports/mixed_alias | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| notes_app/main | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| notes_app/memory_store | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| notes_app/models | emitted | same | same | emitted | same | Python import support requires a typed numeric function |
| notes_app/service | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| notes_app/store | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| repository | emitted | same | TS import rejects FirstContextualKeyword | emitted | same | TS import rejects FirstContextualKeyword |
| user_service | emitted | same | TS import rejects ImportDeclaration | emitted | same | TS import rejects ImportDeclaration |
| Shipping rates | emitted | same | same | emitted | same | Python import support requires a typed numeric function |
| List total | emitted | same | TS import rejects ForOfStatement | emitted | same | TS import rejects ForOfStatement |
| Addition | emitted | same | same | emitted | same | same |
