import { Status } from '@filecab/contracts';
import { EMPTY_LIBRARY_FILTERS, type LibraryFilters } from '../models/library-filters';
import { LibraryMode } from '../models/library-mode';
import { LibrarySort } from '../models/library-sort';
import { SortDirection } from '../models/sort-direction';
import { readPageSize } from './page-size';

/** The library search, filters, sort, page and page size that the URL holds. See LIB-06. */
export interface LibraryRoute {
  query: string;
  filters: LibraryFilters;
  sort: LibrarySort;
  order: SortDirection;
  page: number;
  /** The selected page size, or null for the default. The screen checks it against its options. */
  size: number | null;
}

/** The URL parameter of each library filter list. A list repeats its parameter. */
const LIST_PARAMETERS = {
  includedStatuses: 'status',
  excludedStatuses: 'excludeStatus',
  includedGenres: 'genre',
  excludedGenres: 'excludeGenre',
} as const;

/** The URL parameter of each library filter bound. */
const BOUND_PARAMETERS = {
  ratingFrom: 'ratingFrom',
  ratingTo: 'ratingTo',
  yearFrom: 'yearFrom',
  yearTo: 'yearTo',
} as const;

/** The highest valid value of each filter bound. */
const BOUND_LIMITS: Record<keyof typeof BOUND_PARAMETERS, number> = {
  ratingFrom: 10,
  ratingTo: 10,
  yearFrom: 9999,
  yearTo: 9999,
};

/** The library parameters that are not filters. They never move to another screen. */
const LIBRARY_STATE_PARAMETERS = ['q', 'sort', 'order', 'page', 'size'];

const LIBRARY_FILTER_PARAMETERS = [
  ...Object.values(LIST_PARAMETERS),
  ...Object.values(BOUND_PARAMETERS),
];

/** The catalog filter parameters, as `useCatalogRoute` reads them. */
const CATALOG_FILTER_PARAMETERS = ['year', 'format', 'type'];

/** The parameters that a change from one mode to the next mode keeps, before the layout. */
const KEPT_PARAMETERS: Record<string, readonly string[]> = {
  [`${LibraryMode.Library}>${LibraryMode.Library}`]: ['q', ...LIBRARY_FILTER_PARAMETERS],
  [`${LibraryMode.Library}>${LibraryMode.Catalog}`]: ['q'],
  [`${LibraryMode.Catalog}>${LibraryMode.Library}`]: ['q'],
  [`${LibraryMode.Catalog}>${LibraryMode.Catalog}`]: ['q', ...CATALOG_FILTER_PARAMETERS],
};

const STATUSES = new Set<string>(Object.values(Status));

const SORTS = new Set<string>(Object.values(LibrarySort));

/** Reads a whole number in the range from 1 to the limit, or null. */
function readBound(value: string | null, limit: number): number | null {
  if (!value || !/^\d+$/.test(value)) return null;

  const number = Number(value);

  return number >= 1 && number <= limit ? number : null;
}

/** Reads the distinct nonblank values of a repeated parameter. */
function readList(parameters: URLSearchParams, key: string): string[] {
  return [...new Set(parameters.getAll(key).filter(Boolean))];
}

/** Reads the library search, filters, sort and page from the URL. Values that are not valid are ignored. */
export function readLibraryRoute(parameters: URLSearchParams): LibraryRoute {
  const filters: LibraryFilters = {
    ...EMPTY_LIBRARY_FILTERS,
    includedStatuses: readList(parameters, LIST_PARAMETERS.includedStatuses).filter((value) =>
      STATUSES.has(value),
    ) as Status[],
    excludedStatuses: readList(parameters, LIST_PARAMETERS.excludedStatuses).filter((value) =>
      STATUSES.has(value),
    ) as Status[],
    includedGenres: readList(parameters, LIST_PARAMETERS.includedGenres),
    excludedGenres: readList(parameters, LIST_PARAMETERS.excludedGenres),
  };

  for (const [field, key] of Object.entries(BOUND_PARAMETERS) as [
    keyof typeof BOUND_PARAMETERS,
    string,
  ][])
    filters[field] = readBound(parameters.get(key), BOUND_LIMITS[field]);

  const sort = parameters.get('sort') ?? '';
  const order = parameters.get('order');

  return {
    query: parameters.get('q') ?? '',
    filters,
    sort: SORTS.has(sort) ? (sort as LibrarySort) : LibrarySort.Added,
    order: order === SortDirection.Asc ? SortDirection.Asc : SortDirection.Desc,
    page: readBound(parameters.get('page'), Number.MAX_SAFE_INTEGER) ?? 1,
    size: readPageSize(parameters),
  };
}

/**
 * Writes the library search, filters, sort and page to a copy of the URL parameters. Default
 * values are omitted. Other parameters, such as the layout, stay.
 */
export function writeLibraryRoute(parameters: URLSearchParams, route: LibraryRoute) {
  const next = new URLSearchParams(parameters);

  for (const key of [...LIBRARY_STATE_PARAMETERS, ...LIBRARY_FILTER_PARAMETERS]) next.delete(key);

  if (route.query) next.set('q', route.query);

  for (const [field, key] of Object.entries(LIST_PARAMETERS) as [
    keyof typeof LIST_PARAMETERS,
    string,
  ][])
    for (const value of route.filters[field]) next.append(key, value);

  for (const [field, key] of Object.entries(BOUND_PARAMETERS) as [
    keyof typeof BOUND_PARAMETERS,
    string,
  ][]) {
    const value = route.filters[field];

    if (value !== null) next.set(key, String(value));
  }

  if (route.sort !== LibrarySort.Added) next.set('sort', route.sort);

  if (route.order !== SortDirection.Desc) next.set('order', route.order);

  if (route.page > 1) next.set('page', String(route.page));

  if (route.size !== null) next.set('size', String(route.size));

  return next;
}

/**
 * Builds the URL parameters of the next screen after a change of mode or category. It keeps the
 * list layout, the page size and the filters that the next mode supports, never the sort, the
 * order or the page.
 */
export function carriedParameters(
  parameters: URLSearchParams,
  from: LibraryMode,
  to: LibraryMode,
): URLSearchParams {
  const next = new URLSearchParams();

  for (const key of KEPT_PARAMETERS[`${from}>${to}`] ?? [])
    for (const value of parameters.getAll(key)) if (value) next.append(key, value);

  if (parameters.get('view') === 'list') next.set('view', 'list');

  const size = readPageSize(parameters);

  if (size !== null) next.set('size', String(size));

  return next;
}
