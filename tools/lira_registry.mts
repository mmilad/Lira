// Public registry entry. Vocabulary data and modifier tables live beside this file.
export { TARGET_SUPPORT, VOCABULARY } from "./lira_registry_vocabulary.mts";
export type { VocabularyEntry } from "./lira_registry_vocabulary.mts";
export { MODIFIER_COMPATIBILITY } from "./lira_registry_modifiers.mts";
import { TARGET_SUPPORT, VOCABULARY } from "./lira_registry_vocabulary.mts";

export function entriesByRole(role: string) {
  return VOCABULARY.filter((entry) => entry.role === role);
}

export function resolveVocabularyWord(word: string) {
  return (
    VOCABULARY.find(
      (entry) => entry.preferred === word || entry.aliases?.includes(word),
    ) || null
  );
}

export function preferredVocabulary({ target = null, role = null, scope = null }: { target?: string | null, role?: string | null, scope?: string | null } = {}) {
  return VOCABULARY.filter((entry) => {
    if (role && entry.role !== role) return false;
    if (scope && entry.scopes && !entry.scopes.includes(scope)) return false;
    if (target && entry.targets?.[target] === TARGET_SUPPORT.UNSUPPORTED) return false;
    if (target && entry.targets && !(target in entry.targets)) return false;
    return true;
  }).map((entry) => entry.preferred);
}

export function validateRegistry() {
  const errors: string[] = [];
  const ids = new Set<string>();
  const spellings = new Map<string, string>();
  const validSupport = new Set<string>(Object.values(TARGET_SUPPORT));

  for (const entry of VOCABULARY) {
    if (!entry.id || !entry.semantic || !entry.role || !entry.preferred) {
      errors.push(`registry entry missing required fields: ${JSON.stringify(entry)}`);
      continue;
    }
    if (ids.has(entry.id)) errors.push(`duplicate registry id: ${entry.id}`);
    ids.add(entry.id);

    for (const spelling of [entry.preferred, ...(entry.aliases || [])]) {
      const previous = spellings.get(spelling);
      if (previous && previous !== entry.id) {
        errors.push(`spelling ${JSON.stringify(spelling)} belongs to both ${previous} and ${entry.id}`);
      } else {
        spellings.set(spelling, entry.id);
      }
    }

    for (const [target, support] of Object.entries(entry.targets || {})) {
      if (!validSupport.has(support)) {
        errors.push(`${entry.id}: invalid target support ${target}=${JSON.stringify(support)}`);
      }
    }
  }

  return errors;
}
