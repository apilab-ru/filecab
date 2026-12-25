import { russianPosterUrl } from '@filecab/contracts';

/** Tells whether a value is a stored snapshot without the Russia poster link. */
function isEarlierSnapshot(value: unknown): value is { posterUrl: string | null } {
  return (
    typeof value === 'object' && value !== null && 'posterUrl' in value && !('posterUrlRu' in value)
  );
}

/**
 * Returns a copy of a stored document in which each snapshot has `posterUrlRu` and
 * `descriptionSources`, as the API migration `catalog_import` does on the server. The Russia
 * link copies `posterUrl`, unless it is a TMDB link.
 */
export function migratePosterLinks<T>(document: T): T {
  if (Array.isArray(document)) return document.map((item) => migratePosterLinks(item)) as T;

  if (typeof document !== 'object' || document === null) return document;

  const result = Object.fromEntries(
    Object.entries(document).map(([key, item]) => [key, migratePosterLinks(item)]),
  );

  if (isEarlierSnapshot(document))
    return {
      descriptionSources: null,
      ...result,
      posterUrlRu: russianPosterUrl(document.posterUrl),
    } as T;

  return result as T;
}
