import type { Status } from '@filecab/contracts';

/** The owner library filters of the filter panel. A null bound or an empty list has no effect. */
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
};

/** Selects whether a status or genre chip includes, excludes or does not use its value. */
export enum ChipFilterState {
  None = 'none',
  Included = 'included',
  Excluded = 'excluded',
}
