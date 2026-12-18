import type { Entry } from '../models/index';
import type { Locale } from '../models/locale';
import {
  SortDirection,
  LibrarySort,
  STATUS_ORDER,
  type LibraryFilters,
  type LibraryQuery,
  type LibraryQueryPage,
} from '../models/library-query';
import { Status } from '../models/status';
import { entryTitleFor, snapshotTitles } from './rules';

/** The entry fields that the library query reads. */
export type LibraryQueryEntry = Pick<
  Entry,
  | 'entryId'
  | 'catalogId'
  | 'userTitle'
  | 'comment'
  | 'status'
  | 'rating'
  | 'snapshot'
  | 'createdAt'
  | 'updatedAt'
>;

/** A sort value. Null is a missing value, which sorts last in both directions. */
type SortValue = string | number | null;

/** Reads the sort value of an entry. */
type SortKey = (entry: LibraryQueryEntry, locale: Locale) => SortValue;

/** The sort value of each sort key. See LIB-05. */
const SORT_KEYS: Readonly<Record<LibrarySort, SortKey>> = {
  [LibrarySort.Added]: (entry) => entry.createdAt,
  [LibrarySort.Updated]: (entry) => entry.updatedAt,
  [LibrarySort.Title]: (entry, locale) => entryTitleFor(entry, locale, '').text || null,
  [LibrarySort.Rating]: (entry) => (entry.rating > 0 ? entry.rating : null),
  [LibrarySort.Year]: (entry) => entry.snapshot.year,
  [LibrarySort.Status]: (entry) => (entry.status ? STATUS_ORDER.indexOf(entry.status) : null),
  [LibrarySort.Episodes]: (entry) => entry.snapshot.episodeCount,
};

/** Compares two texts in code unit order, the same on every platform. */
function compareText(a: string, b: string): number {
  if (a === b) return 0;

  return a < b ? -1 : 1;
}

/** Returns true when a value is inside the inclusive bounds. A bound excludes a missing value. */
function inRange(value: number | null, from: number | null, to: number | null): boolean {
  if (from === null && to === null) return true;

  if (value === null) return false;

  return (from === null || value >= from) && (to === null || value <= to);
}

/** Applies the status, rating, year and genre filters of LIB-03 and LIB-04 to an entry. */
export function matchesLibraryFilters(
  entry: Pick<LibraryQueryEntry, 'status' | 'rating' | 'snapshot'>,
  filters: LibraryFilters,
): boolean {
  const genres = new Set(entry.snapshot.genres);
  const { includedStatuses, excludedStatuses } = filters;

  if (entry.status && excludedStatuses.includes(entry.status)) return false;

  // Without included statuses, hidden entries stay out.
  if (includedStatuses.length) {
    if (!entry.status || !includedStatuses.includes(entry.status)) return false;
  } else if (entry.status === Status.Hide) {
    return false;
  }

  return (
    inRange(entry.rating > 0 ? entry.rating : null, filters.ratingFrom, filters.ratingTo) &&
    inRange(entry.snapshot.year, filters.yearFrom, filters.yearTo) &&
    filters.includedGenres.every((genre) => genres.has(genre)) &&
    !filters.excludedGenres.some((genre) => genres.has(genre))
  );
}

/**
 * Returns true when the user title, a catalog title or the comment contains the search text,
 * without regard to case. See LIB-02.
 */
export function matchesLibrarySearch(
  entry: Pick<LibraryQueryEntry, 'userTitle' | 'comment' | 'snapshot'>,
  query: string,
  locale: Locale,
): boolean {
  if (!query) return true;

  const search = query.toLocaleLowerCase(locale);

  return [entry.userTitle, entry.comment, ...snapshotTitles(entry.snapshot)].some((text) =>
    text.toLocaleLowerCase(locale).includes(search),
  );
}

/** Returns the entries that match the search text and the filters, in their original order. */
export function filterLibraryEntries<T extends LibraryQueryEntry>(
  entries: readonly T[],
  query: string,
  filters: LibraryFilters,
  locale: Locale,
): T[] {
  return entries.filter(
    (entry) => matchesLibraryFilters(entry, filters) && matchesLibrarySearch(entry, query, locale),
  );
}

/**
 * Sorts a copy of the entries stably. Missing values are last in both directions. Equal values use
 * the entry ID in ascending order. See LIB-05.
 */
export function sortLibraryEntries<T extends LibraryQueryEntry>(
  entries: readonly T[],
  sort: LibrarySort,
  order: SortDirection,
  locale: Locale,
): T[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const direction = order === SortDirection.Asc ? 1 : -1;
  const key = SORT_KEYS[sort];
  const values = new Map(entries.map((entry) => [entry, key(entry, locale)]));

  return [...entries].sort((a, b) => {
    const first = values.get(a) ?? null;
    const second = values.get(b) ?? null;
    let result = 0;

    if (first === null || second === null)
      result = Number(first === null) - Number(second === null);
    else if (typeof first === 'number' && typeof second === 'number')
      result = (first - second) * direction;
    else if (sort === LibrarySort.Title)
      result = collator.compare(String(first), String(second)) * direction;
    else result = compareText(String(first), String(second)) * direction;

    return result || compareText(a.entryId, b.entryId);
  });
}

/** Clamps a requested page to the pages of a result. There is always at least one page. */
export function libraryPageBounds(
  total: number,
  page: number,
  size: number,
): { page: number; pages: number; start: number } {
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pages);

  return { page: current, pages, start: (current - 1) * size };
}

/** Lists the distinct genre keys of the entries in their first order. */
export function libraryGenres(entries: readonly Pick<LibraryQueryEntry, 'snapshot'>[]): string[] {
  return [...new Set(entries.flatMap((entry) => entry.snapshot.genres))];
}

/** Searches, filters, sorts and paginates library entries. See specs/functionality.md#6. */
export function queryLibrary<T extends LibraryQueryEntry>(
  entries: readonly T[],
  { query, filters, sort, order, page, size, locale }: LibraryQuery,
): LibraryQueryPage<T> {
  const matches = sortLibraryEntries(
    filterLibraryEntries(entries, query, filters, locale),
    sort,
    order,
    locale,
  );
  const bounds = libraryPageBounds(matches.length, page, size);

  return {
    entries: matches.slice(bounds.start, bounds.start + size),
    page: bounds.page,
    pages: bounds.pages,
    total: matches.length,
  };
}
