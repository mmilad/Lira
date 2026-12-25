// LIRA-52 / issue 106: internal registry of source readers and target writers.
// Nothing here is a public extension point. External writers go through
// defineWriter in plugin-host.mjs; external readers stay deferred (LIRA-183).
const definitions = new WeakSet();
const hook = value => typeof value === "function";
const name = value => typeof value === "string" && value.length > 0;

/**
 * One trusted language definition. Both roles are optional and independent.
 *
 * reader: { from, options, read(input) } parses source text to a unit.
 *   `options` lists the extra input fields it takes. A known language whose
 *   optional parser is not loaded has `unavailable()` instead of `read`.
 *   readJSON(source) decodes exchange documents with this source profile.
 *   checkIR(ir) checks decoded IR that needs no conversion back to source.
 *   `native` holds the checked services writers need for units of this profile.
 * writers: [{ target, extension, code, write(context), map(context, code) }]
 *   are selected by target only, never by the language of the input.
 */
export function defineLanguage({ id, reader, writers = [] }) {
  if (!name(id)) throw TypeError("Invalid language definition");
  if (reader && (!name(reader.from) || hook(reader.read) === hook(reader.unavailable))) throw TypeError("Invalid language reader");
  for (const w of writers) {
    if (!name(w.target) || !name(w.extension) || !hook(w.write) || w.map !== undefined && !hook(w.map)) throw TypeError("Invalid language writer");
  }
  const language = Object.freeze({ id,
    reader: reader && Object.freeze({ ...reader, options: Object.freeze([...reader.options ?? []]) }),
    writers: Object.freeze(writers.map(w => Object.freeze({ ...w }))) });
  definitions.add(language);
  return language;
}

/** Immutable lookup over distinct definitions. Duplicate IDs, inputs and targets refuse. */
export function createRegistry(languages) {
  const ids = new Set(), readers = new Map(), writers = new Map();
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
    reader: from => readers.get(from),
    writer: target => writers.get(target),
    targets: Object.freeze([...writers.keys()]),
  });
}
