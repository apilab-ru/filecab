import type { Locale } from './locale';
import { Status } from './status';

/** Names the sort keys of a library. See LIB-05. */
export enum LibrarySort {
  Added = 'added',
  Updated = 'updated',
  Title = 'title',
  Rating = 'rating',
  Year = 'year',
  Status = 'status',
}

/** Names the direction of a library or catalog ordering. */
export enum SortDirection {
  Asc = 'asc',
  Desc = 'desc',
}

export const SORT_DIRECTIONS = [SortDirection.Asc, SortDirection.Desc];

/**
 * The ascending status order of editor chips, status dropdowns and status sort. It does not depend
 * on the locale.
 */
export const STATUS_ORDER: readonly Status[] = [
  Status.Planned,
  Status.Process,
  Status.Complete,
  Status.Drop,
  Status.Hide,
];

/** The value of the progress filter of a library. */
export enum LibraryProgressFilter {
  /** Matches Watching entries that have no progress. */
  Unknown = 'unknown',
}

/** The value of the franchise filter of a library. */
export enum LibraryFranchiseFilter {
  /** Matches entries of franchises that miss a released title. */
  Incomplete = 'incomplete',
}

/** The library filters of the filter panel. A null bound or an empty list has no effect. */
export interface LibraryFilters {
  /** Matches any of these statuses. Hidden entries show only when Hidden is included. */
  includedStatuses: Status[];
  /** Matches entries that have none of these statuses. */
  excludedStatuses: Status[];
  ratingFrom: number | null;
  ratingTo: number | null;
  yearFrom: number | null;
  yearTo: number | null;
  /** Matches entries that have each of these genre keys. */
  includedGenres: string[];
  /** Matches entries that have none of these genre keys. */
  excludedGenres: string[];
  /**
   * Matches entries by their progress. Only the own local library offers it, so the shared query
   * does not apply it.
   */
  progress: LibraryProgressFilter | null;
  /**
   * Matches entries by their franchise. It needs the incomplete franchises of the owner, so the
   * shared query does not apply it.
   */
  franchise: LibraryFranchiseFilter | null;
}

export const EMPTY_LIBRARY_FILTERS: LibraryFilters = {
  includedStatuses: [],
  excludedStatuses: [],
  ratingFrom: null,
  ratingTo: null,
  yearFrom: null,
  yearTo: null,
  includedGenres: [],
  excludedGenres: [],
  progress: null,
  franchise: null,
};

/** The URL and API parameter of each library filter list. A list repeats its parameter. */
export const LIBRARY_LIST_PARAMETERS = {
  includedStatuses: 'status',
  excludedStatuses: 'excludeStatus',
  includedGenres: 'genre',
  excludedGenres: 'excludeGenre',
} as const;

/** The URL parameter of each library filter that has one value of an enum. */
export const LIBRARY_VALUE_PARAMETERS = {
  progress: 'progress',
  franchise: 'franchise',
} as const;

/** The URL and API parameter of each library filter bound. */
export const LIBRARY_BOUND_PARAMETERS = {
  ratingFrom: 'ratingFrom',
  ratingTo: 'ratingTo',
  yearFrom: 'yearFrom',
  yearTo: 'yearTo',
} as const;

/** The highest valid value of each library filter bound. The lowest value is 1. */
export const LIBRARY_BOUND_LIMITS: Readonly<Record<keyof typeof LIBRARY_BOUND_PARAMETERS, number>> =
  {
    ratingFrom: 10,
    ratingTo: 10,
    yearFrom: 9999,
    yearTo: 9999,
  };

/** Selects the search, filters, sort and page of a library query. */
export interface LibraryQuery {
  query: string;
  filters: LibraryFilters;
  sort: LibrarySort;
  order: SortDirection;
  /** The requested page, from 1. A larger page gives the last page. */
  page: number;
  size: number;
  /** Selects the displayed title, the title order and the case rules of the search. */
  locale: Locale;
}

/** One page of library query results. */
export interface LibraryQueryPage<T> {
  /** The entries of the returned page. */
  entries: T[];
  /** The returned page, from 1. */
  page: number;
  /** The number of pages, at least 1. */
  pages: number;
  /** The number of matches before pagination. */
  total: number;
}
