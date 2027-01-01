import { describe, expect, it } from 'vitest';
import {
  Category,
  Status,
  emptySnapshot,
  type Entry,
  EMPTY_LIBRARY_FILTERS,
  LibraryFranchiseFilter,
  LibraryProgressFilter,
  Locale,
  matchesLibraryFilters,
} from '@filecab/contracts';
import { ChipFilterState } from '../models/library-filters';
import {
  activeFilterGroups,
  applicableLibraryFilters,
  cycleGenre,
  filterOwnLibraryEntries,
  keepUnofferedFilters,
  offeredLibraryFilters,
  cycleStatus,
  genreFilterState,
  statusFilterState,
} from './library-filters';

/** Builds an entry with the given personal fields, year and genre IDs. */
function entry(fields: Partial<Entry>, year: number | null, genres: string[] = []): Entry {
  return {
    schemaVersion: 1,
    entryId: crypto.randomUUID(),
    catalogId: null,
    category: Category.Anime,
    userTitle: 'Title',
    status: null,
    rating: 0,
    progress: 0,
    comment: '',
    sources: [],
    snapshot: {
      ...emptySnapshot(),
      year,
      genres,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    serverVersion: null,
    deleted: false,
    ...fields,
  };
}

describe('library filters', () => {
  it('matches any selected status and keeps hidden entries out unless Hidden is selected', () => {
    const watching = entry({ status: Status.Process }, 2020);
    const hidden = entry({ status: Status.Hide }, 2020);
    const filters = {
      ...EMPTY_LIBRARY_FILTERS,
      includedStatuses: [Status.Process, Status.Planned],
    };

    expect(matchesLibraryFilters(watching, EMPTY_LIBRARY_FILTERS)).toBe(true);
    expect(matchesLibraryFilters(hidden, EMPTY_LIBRARY_FILTERS)).toBe(false);
    expect(matchesLibraryFilters(watching, filters)).toBe(true);
    expect(matchesLibraryFilters(entry({ status: Status.Complete }, 2020), filters)).toBe(false);
    expect(matchesLibraryFilters(hidden, { ...filters, includedStatuses: [Status.Hide] })).toBe(
      true,
    );
  });

  it('excludes statuses and still keeps hidden entries out without an included Hidden', () => {
    const filters = cycleStatus(cycleStatus(EMPTY_LIBRARY_FILTERS, Status.Drop), Status.Drop);

    expect(statusFilterState(filters, Status.Drop)).toBe(ChipFilterState.Excluded);
    expect(matchesLibraryFilters(entry({ status: Status.Drop }, 2020), filters)).toBe(false);
    expect(matchesLibraryFilters(entry({ status: Status.Process }, 2020), filters)).toBe(true);
    expect(matchesLibraryFilters(entry({ status: null }, 2020), filters)).toBe(true);
    expect(matchesLibraryFilters(entry({ status: Status.Hide }, 2020), filters)).toBe(false);
    expect(activeFilterGroups(filters)).toBe(1);
    expect(cycleStatus(filters, Status.Drop)).toEqual(EMPTY_LIBRARY_FILTERS);
  });

  it('uses inclusive rating and year ranges that exclude missing values', () => {
    const filters = { ...EMPTY_LIBRARY_FILTERS, ratingFrom: 7, ratingTo: 10, yearFrom: 2010 };

    expect(matchesLibraryFilters(entry({ rating: 7 }, 2010), filters)).toBe(true);
    expect(matchesLibraryFilters(entry({ rating: 6 }, 2020), filters)).toBe(false);
    expect(matchesLibraryFilters(entry({ rating: 0 }, 2020), filters)).toBe(false);
    expect(matchesLibraryFilters(entry({ rating: 9 }, null), filters)).toBe(false);
    expect(matchesLibraryFilters(entry({ rating: 9 }, 2009), filters)).toBe(false);
  });

  it('requires every included genre and none of the excluded genres', () => {
    const filters = {
      ...EMPTY_LIBRARY_FILTERS,
      includedGenres: ['fantasy', 'drama'],
      excludedGenres: ['horror'],
    };

    expect(matchesLibraryFilters(entry({}, 2020, ['fantasy', 'drama']), filters)).toBe(true);
    expect(matchesLibraryFilters(entry({}, 2020, ['fantasy']), filters)).toBe(false);
    expect(matchesLibraryFilters(entry({}, 2020, ['fantasy', 'drama', 'horror']), filters)).toBe(
      false,
    );
  });

  it('cycles a genre through include, exclude and clear, and counts active groups', () => {
    const included = cycleGenre(EMPTY_LIBRARY_FILTERS, 'horror');
    const excluded = cycleGenre(included, 'horror');
    const cleared = cycleGenre(excluded, 'horror');

    expect(genreFilterState(included, 'horror')).toBe(ChipFilterState.Included);
    expect(genreFilterState(excluded, 'horror')).toBe(ChipFilterState.Excluded);
    expect(cleared).toEqual(EMPTY_LIBRARY_FILTERS);
    expect(activeFilterGroups(EMPTY_LIBRARY_FILTERS)).toBe(0);
    expect(
      activeFilterGroups({
        ...excluded,
        includedStatuses: [Status.Process],
        ratingTo: 8,
        yearFrom: 2000,
      }),
    ).toBe(4);
  });

  it('matches unrated titles of any visible status and combines with status filters', () => {
    const watched = entry({ status: Status.Complete }, 2020);
    const planned = entry({ status: Status.Planned }, 2020);
    const rated = entry({ status: Status.Complete, rating: 7 }, 2020);
    const hidden = entry({ status: Status.Hide }, 2020);
    const entries = [watched, planned, rated, hidden];
    const filters = { ...EMPTY_LIBRARY_FILTERS, unrated: true as const };

    expect(activeFilterGroups(filters)).toBe(1);
    expect(filterOwnLibraryEntries(entries, '', filters, Locale.En, null)).toEqual([
      watched,
      planned,
    ]);
    expect(
      filterOwnLibraryEntries(
        entries,
        '',
        { ...filters, includedStatuses: [Status.Complete] },
        Locale.En,
        null,
      ),
    ).toEqual([watched]);
  });

  it('matches unknown progress only for Watching entries with no progress, not 0', () => {
    const unknown = entry({ status: Status.Process, progress: null }, 2020);
    const zero = entry({ status: Status.Process, progress: 0 }, 2020);
    const planned = entry({ status: Status.Planned, progress: null }, 2020);
    const filters = { ...EMPTY_LIBRARY_FILTERS, progress: LibraryProgressFilter.Unknown };

    expect(filterOwnLibraryEntries([unknown, zero, planned], '', filters, Locale.En, null)).toEqual(
      [unknown],
    );
  });

  it('matches incomplete franchises from the given entries', () => {
    const listed = entry({}, 2020);
    const other = entry({}, 2020);
    const filters = { ...EMPTY_LIBRARY_FILTERS, franchise: LibraryFranchiseFilter.Incomplete };

    expect(
      filterOwnLibraryEntries([listed, other], '', filters, Locale.En, new Set([listed.entryId])),
    ).toEqual([listed]);
  });

  it('offers each filter only in its categories, for the own library and known franchises', () => {
    const features = {
      remoteLibraries: false,
      progressFilter: true,
      incompleteEntryIds: new Set<string>(),
    };
    const both = {
      ...EMPTY_LIBRARY_FILTERS,
      progress: LibraryProgressFilter.Unknown,
      franchise: LibraryFranchiseFilter.Incomplete,
    };

    expect(offeredLibraryFilters(Category.Films, features, false)).toEqual({
      unrated: true,
      progress: false,
      franchise: true,
    });
    expect(offeredLibraryFilters(Category.Tv, features, false)).toEqual({
      unrated: true,
      progress: true,
      franchise: false,
    });
    expect(
      offeredLibraryFilters(Category.Anime, { ...features, incompleteEntryIds: null }, false),
    ).toEqual({ unrated: true, progress: true, franchise: false });
    expect(offeredLibraryFilters(Category.Anime, features, true)).toEqual({
      unrated: false,
      progress: false,
      franchise: false,
    });
    expect(offeredLibraryFilters(Category.Anime, undefined, false)).toEqual({
      unrated: true,
      progress: false,
      franchise: false,
    });
    expect(
      applicableLibraryFilters(both, { unrated: true, progress: false, franchise: true }),
    ).toEqual({
      ...both,
      progress: null,
    });
  });

  it('keeps the URL value of a filter that the browser does not offer', () => {
    const current = {
      ...EMPTY_LIBRARY_FILTERS,
      progress: LibraryProgressFilter.Unknown,
      franchise: LibraryFranchiseFilter.Incomplete,
    };
    const applied = { ...EMPTY_LIBRARY_FILTERS, ratingFrom: 7 };

    expect(
      keepUnofferedFilters(applied, current, { unrated: true, progress: false, franchise: true }),
    ).toEqual({
      ...applied,
      progress: LibraryProgressFilter.Unknown,
    });
  });
});
