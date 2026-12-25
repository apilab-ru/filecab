import type { Titles } from '@filecab/contracts';

/** The most other names of one provider record. */
const MAX_RECORD_NAMES = 50;

/** The most other names that a catalog item keeps. It has room for the names of two providers. */
export const MAX_ITEM_NAMES = 100;

/**
 * Returns the other names of a title: trimmed, not empty, each once and not a value of the
 * title map. See specs/catalog-spec.md#other-names.
 */
export function alternativeTitlesFrom(
  names: readonly unknown[],
  titles: Titles,
  limit = MAX_RECORD_NAMES,
): string[] {
  const known = new Set(Object.values(titles));
  const result = new Set<string>();

  for (const name of names) {
    const value = typeof name === 'string' ? name.trim() : '';

    if (value && !known.has(value)) result.add(value);
  }

  return [...result].slice(0, limit);
}
