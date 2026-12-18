import type { LibraryFilters, Status } from '@filecab/contracts';
import { ChipFilterState } from '../models/library-filters';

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
export function activeFilterGroups(filters: LibraryFilters): number {
  return [
    filters.includedStatuses.length + filters.excludedStatuses.length > 0,
    filters.ratingFrom !== null || filters.ratingTo !== null,
    filters.yearFrom !== null || filters.yearTo !== null,
    filters.includedGenres.length + filters.excludedGenres.length > 0,
  ].filter(Boolean).length;
}

/** Returns the state of a status chip. */
export function statusFilterState(filters: LibraryFilters, status: Status): ChipFilterState {
  return chipState(filters.includedStatuses, filters.excludedStatuses, status);
}

/** Moves a status to its next chip state: included, then excluded, then not used. */
export function cycleStatus(filters: LibraryFilters, status: Status): LibraryFilters {
  const [includedStatuses, excludedStatuses] = cycleChip(
    filters.includedStatuses,
    filters.excludedStatuses,
    status,
  );

  return { ...filters, includedStatuses, excludedStatuses };
}

/** Returns the state of a genre chip. */
export function genreFilterState(filters: LibraryFilters, genre: string): ChipFilterState {
  return chipState(filters.includedGenres, filters.excludedGenres, genre);
}

/** Moves a genre to its next chip state: included, then excluded, then not used. */
export function cycleGenre(filters: LibraryFilters, genre: string): LibraryFilters {
  const [includedGenres, excludedGenres] = cycleChip(
    filters.includedGenres,
    filters.excludedGenres,
    genre,
  );

  return { ...filters, includedGenres, excludedGenres };
}
