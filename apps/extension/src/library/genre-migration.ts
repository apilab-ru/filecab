/** Tells whether a value is a stored genre object of an earlier version, `{ genreId, key, labels }`. */
function isGenreObject(value: unknown): value is { key: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'genreId' in value &&
    'key' in value &&
    typeof value.key === 'string'
  );
}

/**
 * Returns a copy of a stored document in which each genre list has only genre keys. Entries,
 * synchronization issues, merge journals and backups of earlier versions keep genre objects.
 * The order stays and a repeated key is removed.
 */
export function migrateGenreKeys<T>(document: T): T {
  if (Array.isArray(document)) {
    if (document.some(isGenreObject))
      return [...new Set(document.map((genre) => (isGenreObject(genre) ? genre.key : genre)))] as T;

    return document.map((item) => migrateGenreKeys(item)) as T;
  }

  if (typeof document !== 'object' || document === null) return document;

  return Object.fromEntries(
    Object.entries(document).map(([key, item]) => [key, migrateGenreKeys(item)]),
  ) as T;
}
