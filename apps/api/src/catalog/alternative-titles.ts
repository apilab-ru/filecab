import type { Titles } from '@filecab/contracts';

/** The most other names that a catalog item keeps. */
export const MAX_ALTERNATIVE_TITLES = 50;

/**
 * Returns the other names of a title: trimmed, not empty, each once and not a value of the
 * title map. See specs/catalog-spec.md#other-names.
 */
export function alternativeTitlesFrom(names: readonly unknown[], titles: Titles): string[] {
  const known = new Set(Object.values(titles));
  const result = new Set<string>();

  for (const name of names) {
    const value = typeof name === 'string' ? name.trim() : '';

    if (value && !known.has(value)) result.add(value);
  }

  return [...result].slice(0, MAX_ALTERNATIVE_TITLES);
}
