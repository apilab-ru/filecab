import { Category } from '../models/category';
import type { Entry } from '../models/index';
import {
  EMPTY_LIBRARY_FILTERS,
  LibrarySort,
  SortDirection,
  type LibraryQuery,
} from '../models/library-query';
import { Locale } from '../models/locale';
import { Status } from '../models/status';
import { emptySnapshot } from '../domain/rules';

/** One shared library query case. The expected entries are user titles in result order. */
export interface LibraryQueryCase {
  name: string;
  query: Partial<LibraryQuery>;
  expected: string[];
  /** The expected total, page and pages, when the case checks pagination. */
  page?: { total: number; page: number; pages: number };
}

/** Builds a manual entry without a catalog link, so that its displayed title is its user title. */
function entry(
  id: number,
  userTitle: string,
  fields: Pick<Entry, 'status' | 'rating' | 'createdAt' | 'updatedAt'>,
  snapshot: {
    year: number | null;
    genres: string[];
    episodeCount: number | null;
    titles?: Record<string, string>;
  },
): Entry {
  return {
    schemaVersion: 1,
    entryId: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
    catalogId: null,
    category: Category.Anime,
    userTitle,
    progress: 0,
    comment: '',
    sources: [],
    snapshot: { ...emptySnapshot(), titles: {}, ...snapshot },
    serverVersion: null,
    deleted: false,
    ...fields,
  };
}

/**
 * Shared library entries of one category, without hidden entries and comments, so that the local
 * library and the public API give the same results. The entry IDs are in ascending order.
 */
export const LIBRARY_QUERY_ENTRIES: readonly Entry[] = [
  entry(
    1,
    'Alpha 2',
    {
      status: Status.Planned,
      rating: 8,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-03-01T00:00:00.000Z',
    },
    { year: 2001, genres: ['action'], episodeCount: 12 },
  ),
  entry(
    2,
    'alpha 10',
    {
      status: Status.Process,
      rating: 0,
      createdAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    },
    { year: null, genres: ['action', 'drama'], episodeCount: null },
  ),
  entry(
    3,
    'Бета',
    {
      status: null,
      rating: 5,
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: '2026-01-15T00:00:00.000Z',
    },
    { year: 1999, genres: [], episodeCount: 24 },
  ),
  entry(
    4,
    'Gamma 100%',
    {
      status: Status.Complete,
      rating: 8,
      createdAt: '2026-01-04T00:00:00.000Z',
      updatedAt: '2026-04-01T00:00:00.000Z',
    },
    { year: 2010, genres: ['drama'], episodeCount: 1, titles: { ja: 'ガンマ' } },
  ),
  entry(
    5,
    'delta_x',
    {
      status: Status.Drop,
      rating: 3,
      createdAt: '2026-01-05T00:00:00.000Z',
      updatedAt: '2026-01-10T00:00:00.000Z',
    },
    { year: 2001, genres: ['comedy'], episodeCount: 12 },
  ),
];

/** The query of a case without its changes: added date, descending, English, ten on a page. */
export const LIBRARY_QUERY_DEFAULTS: LibraryQuery = {
  query: '',
  filters: EMPTY_LIBRARY_FILTERS,
  sort: LibrarySort.Added,
  order: SortDirection.Desc,
  page: 1,
  size: 10,
  locale: Locale.En,
};

const { Asc, Desc } = SortDirection;

/** Shared search, filter, sort and pagination cases of LIB-02 to LIB-05. */
export const LIBRARY_QUERY_CASES: readonly LibraryQueryCase[] = [
  {
    name: 'added, descending by default',
    query: {},
    expected: ['delta_x', 'Gamma 100%', 'Бета', 'alpha 10', 'Alpha 2'],
  },
  {
    name: 'added, ascending',
    query: { order: Asc },
    expected: ['Alpha 2', 'alpha 10', 'Бета', 'Gamma 100%', 'delta_x'],
  },
  {
    name: 'updated, descending',
    query: { sort: LibrarySort.Updated },
    expected: ['Gamma 100%', 'Alpha 2', 'alpha 10', 'Бета', 'delta_x'],
  },
  {
    name: 'numeric English title order',
    query: { sort: LibrarySort.Title, order: Asc },
    expected: ['Alpha 2', 'alpha 10', 'delta_x', 'Gamma 100%', 'Бета'],
  },
  {
    name: 'English title order, descending',
    query: { sort: LibrarySort.Title, order: Desc },
    expected: ['Бета', 'Gamma 100%', 'delta_x', 'alpha 10', 'Alpha 2'],
  },
  {
    name: 'Russian title order puts Cyrillic first',
    query: { sort: LibrarySort.Title, order: Asc, locale: Locale.Ru },
    expected: ['Бета', 'Alpha 2', 'alpha 10', 'delta_x', 'Gamma 100%'],
  },
  {
    name: 'rating, descending, ties by ID, missing last',
    query: { sort: LibrarySort.Rating },
    expected: ['Alpha 2', 'Gamma 100%', 'Бета', 'delta_x', 'alpha 10'],
  },
  {
    name: 'rating, ascending, missing last',
    query: { sort: LibrarySort.Rating, order: Asc },
    expected: ['delta_x', 'Бета', 'Alpha 2', 'Gamma 100%', 'alpha 10'],
  },
  {
    name: 'year, ascending, missing last',
    query: { sort: LibrarySort.Year, order: Asc },
    expected: ['Бета', 'Alpha 2', 'delta_x', 'Gamma 100%', 'alpha 10'],
  },
  {
    name: 'year, descending, ties by ID',
    query: { sort: LibrarySort.Year },
    expected: ['Gamma 100%', 'Alpha 2', 'delta_x', 'Бета', 'alpha 10'],
  },
  {
    name: 'fixed status order, ascending',
    query: { sort: LibrarySort.Status, order: Asc },
    expected: ['Alpha 2', 'alpha 10', 'Gamma 100%', 'delta_x', 'Бета'],
  },
  {
    name: 'fixed status order, descending, no status last',
    query: { sort: LibrarySort.Status, locale: Locale.Ru },
    expected: ['delta_x', 'Gamma 100%', 'alpha 10', 'Alpha 2', 'Бета'],
  },
  {
    name: 'episodes, descending',
    query: { sort: LibrarySort.Episodes },
    expected: ['Бета', 'Alpha 2', 'delta_x', 'Gamma 100%', 'alpha 10'],
  },
  {
    name: 'search without regard to case',
    query: { query: 'ALPHA' },
    expected: ['alpha 10', 'Alpha 2'],
  },
  { name: 'search treats % as text', query: { query: '%' }, expected: ['Gamma 100%'] },
  { name: 'search treats _ as text', query: { query: '_' }, expected: ['delta_x'] },
  { name: 'search covers catalog titles', query: { query: 'ガンマ' }, expected: ['Gamma 100%'] },
  {
    name: 'included statuses use OR',
    query: {
      filters: { ...EMPTY_LIBRARY_FILTERS, includedStatuses: [Status.Planned, Status.Process] },
    },
    expected: ['alpha 10', 'Alpha 2'],
  },
  {
    name: 'an excluded status keeps entries without a status',
    query: { filters: { ...EMPTY_LIBRARY_FILTERS, excludedStatuses: [Status.Drop] } },
    expected: ['Gamma 100%', 'Бета', 'alpha 10', 'Alpha 2'],
  },
  {
    name: 'inclusive rating range',
    query: { filters: { ...EMPTY_LIBRARY_FILTERS, ratingFrom: 5, ratingTo: 8 } },
    expected: ['Gamma 100%', 'Бета', 'Alpha 2'],
  },
  {
    name: 'a rating bound excludes a missing rating',
    query: { filters: { ...EMPTY_LIBRARY_FILTERS, ratingFrom: 1 } },
    expected: ['delta_x', 'Gamma 100%', 'Бета', 'Alpha 2'],
  },
  {
    name: 'inclusive year range excludes a missing year',
    query: { filters: { ...EMPTY_LIBRARY_FILTERS, yearFrom: 2000, yearTo: 2005 } },
    expected: ['delta_x', 'Alpha 2'],
  },
  {
    name: 'included genres use AND',
    query: { filters: { ...EMPTY_LIBRARY_FILTERS, includedGenres: ['action', 'drama'] } },
    expected: ['alpha 10'],
  },
  {
    name: 'excluded genres',
    query: { filters: { ...EMPTY_LIBRARY_FILTERS, excludedGenres: ['drama'] } },
    expected: ['delta_x', 'Бета', 'Alpha 2'],
  },
  {
    name: 'second page',
    query: { size: 2, page: 2 },
    expected: ['Бета', 'alpha 10'],
    page: { total: 5, page: 2, pages: 3 },
  },
  {
    name: 'a large page number gives the last page',
    query: { size: 2, page: 9 },
    expected: ['Alpha 2'],
    page: { total: 5, page: 3, pages: 3 },
  },
  {
    name: 'no matches give one empty page',
    query: { query: 'missing' },
    expected: [],
    page: { total: 0, page: 1, pages: 1 },
  },
];
