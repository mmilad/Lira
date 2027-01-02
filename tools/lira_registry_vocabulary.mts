// Declarative vocabulary/semantic registry for Lira.
//
// Design goals:
// - one registry entry per Lira concept, not per target language
// - preferred spelling is what guided producers/LLMs should receive
// - aliases are tolerated vocabulary, not separate semantics
// - target metadata only describes support; emitters own code generation
// - no executable per-keyword handlers

export const TARGET_SUPPORT = Object.freeze({
  NATIVE: "native",
  MAPPED: "mapped",
  UNSUPPORTED: "unsupported",
  DEFERRED: "deferred",
});

const bothNative = Object.freeze({ ts: "native", py: "native" });
const bothMapped = Object.freeze({ ts: "mapped", py: "mapped" });

export type VocabularyEntry = {
  id: string;
  semantic: string;
  role: string;
  preferred: string;
  aliases?: string[];
  scopes?: string[];
  capabilities?: string[];
  targets?: Record<string, string>;
  requiresCapability?: string;
  group?: string;
};

export const VOCABULARY: readonly VocabularyEntry[] = Object.freeze([
  // Declaration kinds
  {
    id: "kind.class",
    semantic: "class",
    role: "kind",
    preferred: "class",
    aliases: [],
    scopes: ["module"],
    capabilities: ["exportable", "abstractable", "member_container", "extendable"],
    targets: bothNative,
  },
  {
    id: "kind.interface",
    semantic: "interface",
    role: "kind",
    preferred: "interface",
    aliases: [],
    scopes: ["module"],
    capabilities: ["exportable", "member_container", "extendable"],
    targets: { ts: "native", py: "mapped" },
  },
  {
    id: "kind.function",
    semantic: "function",
    role: "kind",
    preferred: "function",
    aliases: [],
    scopes: ["module"],
    capabilities: ["exportable", "asyncable", "callable", "body_owner"],
    targets: bothNative,
  },
  {
    id: "kind.method",
    semantic: "method",
    role: "kind",
    preferred: "method",
    aliases: [],
    scopes: ["class", "interface"],
    capabilities: ["visible", "abstractable", "staticable", "asyncable", "callable", "body_owner"],
    targets: bothNative,
  },
  {
    id: "kind.getter",
    semantic: "getter",
    role: "kind",
    preferred: "getter",
    aliases: [],
    scopes: ["class"],
    capabilities: ["visible", "callable", "body_owner"],
    targets: { ts: "native", py: "mapped" },
  },
  {
    id: "kind.setter",
    semantic: "setter",
    role: "kind",
    preferred: "setter",
    aliases: [],
    scopes: ["class"],
    capabilities: ["visible", "callable", "body_owner"],
    targets: { ts: "native", py: "mapped" },
  },
  {
    id: "kind.constructor",
    semantic: "constructor",
    role: "kind",
    preferred: "constructor",
    aliases: [],
    scopes: ["class"],
    capabilities: ["visible", "callable", "body_owner"],
    targets: bothNative,
  },
  {
    id: "kind.property",
    semantic: "property",
    role: "kind",
    preferred: "property",
    aliases: [],
    scopes: ["class", "interface"],
    capabilities: ["visible", "readonlyable", "staticable"],
    targets: bothNative,
  },
  {
    id: "kind.variable",
    semantic: "variable",
    role: "kind",
    preferred: "variable",
    aliases: [],
    scopes: ["module", "function", "method", "getter", "setter", "constructor", "if_then", "if_else", "for_body", "while_body", "try_body", "catch_body", "finally_body"],
    capabilities: ["exportable", "readonlyable"],
    targets: bothNative,
  },
  {
    id: "kind.constant",
    semantic: "constant",
    role: "kind",
    preferred: "constant",
    aliases: ["const"],
    scopes: ["module", "function", "method", "getter", "setter", "constructor", "if_then", "if_else", "for_body", "while_body", "try_body", "catch_body", "finally_body"],
    capabilities: ["exportable"],
    targets: bothNative,
  },

  // Modifiers
  {
    id: "modifier.export",
    semantic: "export",
    role: "modifier",
    preferred: "export",
    aliases: ["exported"],
    requiresCapability: "exportable",
    scopes: ["module"],
    targets: { ts: "native", py: "mapped" },
  },
  {
    id: "modifier.abstract",
    semantic: "abstract",
    role: "modifier",
    preferred: "abstract",
    aliases: [],
    requiresCapability: "abstractable",
    targets: bothNative,
  },
  {
    id: "modifier.static",
    semantic: "static",
    role: "modifier",
    preferred: "static",
    aliases: [],
    requiresCapability: "staticable",
    targets: bothNative,
  },
  {
    id: "modifier.async",
    semantic: "async",
    role: "modifier",
    preferred: "async",
    aliases: [],
    requiresCapability: "asyncable",
    targets: bothNative,
  },
  {
    id: "modifier.public",
    semantic: "visibility.public",
    role: "modifier",
    preferred: "public",
    aliases: [],
    group: "visibility",
    requiresCapability: "visible",
    targets: { ts: "native", py: "mapped" },
  },
  {
    id: "modifier.protected",
    semantic: "visibility.protected",
    role: "modifier",
    preferred: "protected",
    aliases: [],
    group: "visibility",
    requiresCapability: "visible",
    targets: { ts: "native", py: "mapped" },
  },
  {
    id: "modifier.private",
    semantic: "visibility.private",
    role: "modifier",
    preferred: "private",
    aliases: [],
    group: "visibility",
    requiresCapability: "visible",
    targets: { ts: "native", py: "mapped" },
  },
  {
    id: "modifier.readonly",
    semantic: "readonly",
    role: "modifier",
    preferred: "readonly",
    aliases: [],
    requiresCapability: "readonlyable",
    targets: { ts: "native", py: "mapped" },
  },

  // Relations / structural words
  {
    id: "relation.extends",
    semantic: "extends",
    role: "relation",
    preferred: "extends",
    aliases: [],
    targets: bothNative,
  },
  {
    id: "relation.implements",
    semantic: "implements",
    role: "relation",
    preferred: "implements",
    aliases: [],
    targets: { ts: "native", py: "mapped" },
  },
  {
    id: "relation.from",
    semantic: "from",
    role: "relation",
    preferred: "from",
    aliases: [],
    targets: bothMapped,
  },
  {
    id: "relation.as",
    semantic: "alias",
    role: "relation",
    preferred: "as",
    aliases: [],
    targets: bothMapped,
  },

  // Statement / expression operations currently implemented by v0/v1.
  ...[
    "define",
    "import",
    "return",
    "throw",
    "assign",
    "set",
    "call",
    "construct",
    "if",
    "else",
    "for",
    "while",
    "break",
    "continue",
  ].map((word) => ({
    id: `operation.${word}`,
    semantic: word,
    role: "operation",
    preferred: word,
    aliases: [],
    targets: bothMapped,
  })),
]);
