// Compatibility re-export. playground/editor.mjs still imports this path,
// and the playground test loads that editor under Node. Authored source is
// tools/lira_registry_runtime.mts.
export { KIND_WORDS, MODIFIER_WORDS, VISIBILITY_WORDS, MEMBER_KINDS, MODULE_ONLY_KINDS, CALLABLE_KINDS, BODY_OWNER_SCOPES, MODIFIER_MATRIX, modifierStatus } from "./lira_registry_runtime.mts";
