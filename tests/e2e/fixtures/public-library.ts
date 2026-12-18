import {
  Category,
  EMPTY_LIBRARY_FILTERS,
  LibrarySort,
  Locale,
  SortDirection,
  Status,
  filterLibraryEntries,
  libraryGenres,
  queryLibrary,
  type LibraryFilters,
  type PublicEntry,
} from '../../../packages/contracts/src/index';

/** Reads the filters of a public library API request. */
function filtersOf(parameters: URLSearchParams): LibraryFilters {
  const bound = (key: string) => (parameters.has(key) ? Number(parameters.get(key)) : null);

  return {
    ...EMPTY_LIBRARY_FILTERS,
    includedStatuses: parameters.getAll('status') as Status[],
    excludedStatuses: parameters.getAll('excludeStatus') as Status[],
    includedGenres: parameters.getAll('genre'),
    excludedGenres: parameters.getAll('excludeGenre'),
    ratingFrom: bound('ratingFrom'),
    ratingTo: bound('ratingTo'),
    yearFrom: bound('yearFrom'),
    yearTo: bound('yearTo'),
  };
}

/**
 * Answers a public library page or count request like the API, with the shared library query.
 * Returns null for other paths.
 */
export function publicLibraryResponse(url: URL, username: string, shared: PublicEntry[]) {
  const base = `/api/v1/public/libraries/${username}/entries`;

  if (url.pathname !== base && url.pathname !== `${base}/count`) return null;

  const parameters = url.searchParams;
  const category = parameters.get('category') as Category;
  const entries = shared
    .filter((entry) => entry.status !== Status.Hide)
    .map((entry, index) => ({
      ...entry,
      entryId: String(index).padStart(8, '0'),
      catalogId: null,
      comment: '',
    }));
  const inCategory = entries.filter((entry) => entry.category === category);
  const query = parameters.get('q') ?? '';
  const filters = filtersOf(parameters);

  if (url.pathname.endsWith('/count'))
    return {
      schemaVersion: 1,
      total: filterLibraryEntries(inCategory, query, filters, Locale.En).length,
    };

  const size = Number(parameters.get('size') ?? 20);
  const result = queryLibrary(inCategory, {
    query,
    filters,
    sort: (parameters.get('sort') as LibrarySort | null) ?? LibrarySort.Added,
    order: (parameters.get('order') as SortDirection | null) ?? SortDirection.Desc,
    page: Number(parameters.get('page') ?? 1),
    size,
    locale: (parameters.get('locale') as Locale | null) ?? Locale.En,
  });
  const count = (value: Category) => entries.filter((entry) => entry.category === value).length;

  return {
    schemaVersion: 1,
    username,
    entries: result.entries.map(
      ({ entryId: _entryId, catalogId: _catalogId, comment: _comment, ...entry }) => entry,
    ),
    page: result.page,
    size,
    total: result.total,
    pages: result.pages,
    counts: {
      [Category.Anime]: count(Category.Anime),
      [Category.Films]: count(Category.Films),
      [Category.Tv]: count(Category.Tv),
    },
    genres: libraryGenres(inCategory),
  };
}
