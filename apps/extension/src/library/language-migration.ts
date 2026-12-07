import { descriptionsFrom, titlesFrom } from '@filecab/contracts';

/** A title or description of an earlier version, `{ text, language, provenance }`. */
interface StoredText {
  text: string;
  language?: string;
}

/** Tells whether a value is a list of stored texts of an earlier version. */
function isTextList(value: unknown): value is StoredText[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        'text' in item &&
        typeof item.text === 'string',
    )
  );
}

/**
 * Returns a copy of a stored document in which each title and description list is a language
 * map, as the API migration `language_maps` does on the server. Entries, synchronization issues
 * and merge journals of earlier versions keep the lists. The original title joins the titles
 * after the other titles and is removed.
 */
export function migrateLanguageMaps<T>(document: T): T {
  if (Array.isArray(document)) return document.map((item) => migrateLanguageMaps(item)) as T;

  if (typeof document !== 'object' || document === null) return document;

  const result: Record<string, unknown> = Object.fromEntries(
    Object.entries(document).map(([key, item]) => [key, migrateLanguageMaps(item)]),
  );

  if (isTextList(result.titles)) {
    const original = result.originalTitle;
    result.titles = titlesFrom([
      ...result.titles,
      ...(isTextList([original]) ? [original as StoredText] : []),
    ]);
    delete result.originalTitle;
  }

  if (isTextList(result.descriptions)) result.descriptions = descriptionsFrom(result.descriptions);

  return result as T;
}
