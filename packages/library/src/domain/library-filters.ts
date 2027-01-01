import {
  filterLibraryEntries,
  LibraryFranchiseFilter,
  LibraryProgressFilter,
  Status,
  type Category,
  type Entry,
  type LibraryQueryEntry,
  type Locale,
} from '@filecab/contracts';
import { ChipFilterState, type LibraryViewFilters } from '../models/library-filters';
import {
  LIBRARY_EXTRA_FILTER_CATEGORIES,
  type LibraryBrowserFeatures,
  type OfferedLibraryFilters,
} from '../models/library-browser-features';

/** A tap on a status or genre chip moves to the next state: include, then exclude, then clear. */
const NEXT_CHIP_STATE = {
  [ChipFilterState.None]: ChipFilterState.Included,
  [ChipFilterState.Included]: ChipFilterState.Excluded,
  [ChipFilterState.Excluded]: ChipFilterState.None,
};

/** Returns the state of a chip from the included and excluded values of its group. */
function chipState<T>(included: T[], excluded: T[], value: T): ChipFilterState {
  if (included.includes(value)) return ChipFilterState.Included;

  if (excluded.includes(value)) return ChipFilterState.Excluded;

  return ChipFilterState.None;
}

/** Moves a value of a chip group to its next state and returns the new included and excluded lists. */
function cycleChip<T>(included: T[], excluded: T[], value: T): [T[], T[]] {
  const next = NEXT_CHIP_STATE[chipState(included, excluded, value)];
  const nextIncluded = included.filter((item) => item !== value);
  const nextExcluded = excluded.filter((item) => item !== value);

  if (next === ChipFilterState.Included) nextIncluded.push(value);

  if (next === ChipFilterState.Excluded) nextExcluded.push(value);

  return [nextIncluded, nextExcluded];
}

/** Counts the filter groups that have an effect, for the badge of the Filters button. */
export function activeFilterGroups(filters: LibraryViewFilters): number {
  return [
    filters.includedStatuses.length + filters.excludedStatuses.length > 0,
    filters.unrated || filters.ratingFrom !== null || filters.ratingTo !== null,
    filters.yearFrom !== null || filters.yearTo !== null,
    filters.includedGenres.length + filters.excludedGenres.length > 0,
    filters.progress !== null,
    filters.franchise !== null,
  ].filter(Boolean).length;
}

/** Returns the state of a status chip. */
export function statusFilterState(filters: LibraryViewFilters, status: Status): ChipFilterState {
  return chipState(filters.includedStatuses, filters.excludedStatuses, status);
}

/** Moves a status to its next chip state: included, then excluded, then not used. */
export function cycleStatus(filters: LibraryViewFilters, status: Status): LibraryViewFilters {
  const [includedStatuses, excludedStatuses] = cycleChip(
    filters.includedStatuses,
    filters.excludedStatuses,
    status,
  );

  return { ...filters, includedStatuses, excludedStatuses };
}

/** Returns the state of a genre chip. */
export function genreFilterState(filters: LibraryViewFilters, genre: string): ChipFilterState {
  return chipState(filters.includedGenres, filters.excludedGenres, genre);
}

/** Moves a genre to its next chip state: included, then excluded, then not used. */
export function cycleGenre(filters: LibraryViewFilters, genre: string): LibraryViewFilters {
  const [includedGenres, excludedGenres] = cycleChip(
    filters.includedGenres,
    filters.excludedGenres,
    genre,
  );

  return { ...filters, includedGenres, excludedGenres };
}

/** Returns the additional filters that a browser of the category offers. */
export function offeredLibraryFilters(
  category: Category,
  features: LibraryBrowserFeatures | undefined,
  remote: boolean,
): OfferedLibraryFilters {
  const active = features && (features.remoteLibraries || !remote) ? features : undefined;

  return {
    unrated: !remote,
    progress:
      Boolean(active?.progressFilter) &&
      LIBRARY_EXTRA_FILTER_CATEGORIES.progress.includes(category),
    franchise:
      Boolean(active?.incompleteEntryIds) &&
      LIBRARY_EXTRA_FILTER_CATEGORIES.franchise.includes(category),
  };
}

/** Turns off the additional filters that the browser does not offer. */
export function applicableLibraryFilters(
  filters: LibraryViewFilters,
  offered: OfferedLibraryFilters,
): LibraryViewFilters {
  const unrated = offered.unrated ? filters.unrated : undefined;

  return {
    ...filters,
    unrated,
    ratingFrom: unrated ? null : filters.ratingFrom,
    ratingTo: unrated ? null : filters.ratingTo,
    progress: offered.progress ? filters.progress : null,
    franchise: offered.franchise ? filters.franchise : null,
  };
}

/**
 * Returns the new filters with the URL values of the additional filters that the
 * browser does not offer, so that an apply keeps them in the URL.
 */
export function keepUnofferedFilters(
  next: LibraryViewFilters,
  current: LibraryViewFilters,
  offered: OfferedLibraryFilters,
): LibraryViewFilters {
  return {
    ...next,
    unrated: offered.unrated ? next.unrated : current.unrated,
    progress: offered.progress ? next.progress : current.progress,
    franchise: offered.franchise ? next.franchise : current.franchise,
  };
}

/**
 * Applies the search, the shared filters and the additional filters to the local
 * entries. The franchise filter reads the incomplete entries as data.
 */
export function filterOwnLibraryEntries<T extends LibraryQueryEntry & Pick<Entry, 'progress'>>(
  entries: readonly T[],
  query: string,
  filters: LibraryViewFilters,
  locale: Locale,
  incompleteEntryIds: ReadonlySet<string> | null,
): T[] {
  return filterLibraryEntries(entries, query, filters, locale).filter(
    (entry) =>
      (!filters.unrated || entry.rating === 0) &&
      (filters.progress !== LibraryProgressFilter.Unknown ||
        (entry.status === Status.Process && entry.progress === null)) &&
      (filters.franchise !== LibraryFranchiseFilter.Incomplete ||
        Boolean(incompleteEntryIds?.has(entry.entryId))),
  );
}
