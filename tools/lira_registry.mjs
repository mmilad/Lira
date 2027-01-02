// Compatibility re-export. playground/editor.mjs still imports this path,
// and the playground test loads that editor under Node. Authored source is
// split across tools/lira_registry.mts and its vocabulary and modifier modules.
export { TARGET_SUPPORT, VOCABULARY, MODIFIER_COMPATIBILITY, entriesByRole, resolveVocabularyWord, preferredVocabulary, validateRegistry } from "./lira_registry.mts";
