// LIRA-52 / issue 106: internal registry of source readers and target writers.
// Nothing here is a public extension point. External writers go through
// defineWriter in plugin-host.mts; external readers stay deferred (LIRA-183).
const definitions = new WeakSet<object>();
const hook = (value: unknown) => typeof value === "function";
const name = (value: unknown) => typeof value === "string" && value.length > 0;

type Reader = {
  from: string;
  options?: string[];
  read?: (input: any) => any;
  unavailable?: () => any;
  readJSON?: (source: string) => any;
  checkIR?: (ir: any) => any;
  native?: any;
};
type Writer = {
  target: string;
  extension: string;
  code?: boolean;
  write: (context: any) => any;
  map?: (context: any, code: any) => any;
};
export type LanguageDefinition = {
  id: string;
  reader?: Reader;
  writers: readonly Writer[];
};

export function defineLanguage({ id, reader, writers = [] }: { id: string; reader?: Reader; writers?: Writer[] }) {
  if (!name(id)) throw TypeError("Invalid language definition");
  if (reader && (!name(reader.from) || hook(reader.read) === hook(reader.unavailable))) throw TypeError("Invalid language reader");
  for (const w of writers) {
    if (!name(w.target) || !name(w.extension) || !hook(w.write) || w.map !== undefined && !hook(w.map)) throw TypeError("Invalid language writer");
  }
  const language = Object.freeze({ id,
    reader: reader && Object.freeze({ ...reader, options: Object.freeze([...(reader.options ?? [])]) }),
    writers: Object.freeze(writers.map(w => Object.freeze({ ...w }))) });
  definitions.add(language);
  return language;
}

/** Immutable lookup over distinct definitions. Duplicate IDs, inputs and targets refuse. */
export function createRegistry(languages: readonly LanguageDefinition[]) {
  const ids = new Set<string>(), readers = new Map<string, Reader>(), writers = new Map<string, Writer>();
  for (const language of languages) {
    if (!definitions.has(language)) throw TypeError("Unregistered language definition");
    if (ids.has(language.id)) throw TypeError("Duplicate language");
    ids.add(language.id);
    if (language.reader) {
      if (readers.has(language.reader.from)) throw TypeError("Duplicate source reader");
      readers.set(language.reader.from, language.reader);
    }
    for (const writer of language.writers) {
      if (writers.has(writer.target)) throw TypeError("Duplicate target writer");
      writers.set(writer.target, writer);
    }
  }
  return Object.freeze({
    reader: (from: string) => readers.get(from),
    writer: (target: string) => writers.get(target),
    targets: Object.freeze([...writers.keys()]),
  });
}
