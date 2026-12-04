import { Status, type Entry } from '@filecab/contracts';
import { ChipFilterState, type LibraryFilters } from '../models/library-filters';

/** A tap on a status or genre chip moves to the next state: include, then exclude, then clear. */
const NEXT_CHIP_STATE = {
  [ChipFilterState.None]: ChipFilterState.Included,
  [ChipFilterState.Included]: ChipFilterState.Excluded,
  [ChipFilterState.Excluded]: ChipFilterState.None,
};

/** Returns true when a value is inside the inclusive bounds. A bound excludes a missing value. */
function inRange(value: number | null, from: number | null, to: number | null): boolean {
  if (from === null && to === null) return true;

  if (value === null) return false;

  return (from === null || value >= from) && (to === null || value <= to);
}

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

/** Applies the status, rating, year and genre filters of LIB-03 and LIB-04 to an entry. */
export function matchesLibraryFilters(entry: Entry, filters: LibraryFilters): boolean {
  const genres = new Set(entry.snapshot.genres.map((genre) => genre.genreId));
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
export function genreFilterState(filters: LibraryFilters, genreId: string): ChipFilterState {
  return chipState(filters.includedGenres, filters.excludedGenres, genreId);
}

/** Moves a genre to its next chip state: included, then excluded, then not used. */
export function cycleGenre(filters: LibraryFilters, genreId: string): LibraryFilters {
  const [includedGenres, excludedGenres] = cycleChip(
    filters.includedGenres,
    filters.excludedGenres,
    genreId,
  );

  return { ...filters, includedGenres, excludedGenres };
}
