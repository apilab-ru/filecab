import { describe, expect, it } from 'vitest';
import { Category, Status, emptySnapshot, type Entry } from '@filecab/contracts';
import { EMPTY_LIBRARY_FILTERS, ChipFilterState } from '../models/library-filters';
import {
  activeFilterGroups,
  cycleGenre,
  cycleStatus,
  genreFilterState,
  matchesLibraryFilters,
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
      genres: genres.map((genreId) => ({ genreId, key: genreId, labels: [] })),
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
});
