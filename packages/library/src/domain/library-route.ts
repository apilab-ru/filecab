import {
  EMPTY_LIBRARY_FILTERS,
  LIBRARY_BOUND_LIMITS,
  LIBRARY_BOUND_PARAMETERS,
  LIBRARY_LIST_PARAMETERS,
  LIBRARY_VALUE_PARAMETERS,
  LibraryFranchiseFilter,
  LibraryProgressFilter,
  LibrarySort,
  SortDirection,
  Status,
} from '@filecab/contracts';
import type { LibraryViewFilters } from '../models/library-filters';
import { LibraryMode } from '../models/library-mode';
import { readPageSize } from './page-size';

/** The library search, filters, sort, page and page size that the URL holds. See LIB-06. */
export interface LibraryRoute {
  query: string;
  filters: LibraryViewFilters;
  sort: LibrarySort;
  order: SortDirection;
  page: number;
  /** The selected page size, or null for the default. The screen checks it against its options. */
  size: number | null;
}

/** The library parameters that are not filters. They never move to another screen. */
const LIBRARY_STATE_PARAMETERS = ['q', 'sort', 'order', 'page', 'size'];

const UNRATED_PARAMETER = 'unrated';

const LIBRARY_FILTER_PARAMETERS = [
  ...Object.values(LIBRARY_LIST_PARAMETERS),
  ...Object.values(LIBRARY_BOUND_PARAMETERS),
  ...Object.values(LIBRARY_VALUE_PARAMETERS),
  UNRATED_PARAMETER,
];

/** The catalog filter parameters, as `useCatalogRoute` reads them. */
const CATALOG_FILTER_PARAMETERS = ['year', 'format', 'type'];

/** What a change from one mode to the next mode keeps. */
interface CarriedState {
  /** The parameters that the change keeps with all their values, before the layout. */
  parameters: readonly string[];
  /** Keeps the list layout of the `view` parameter. */
  listLayout: boolean;
}

/** The parameters that a change from one mode to the next mode keeps. Other changes keep none. */
const CARRIED_STATES: Record<string, CarriedState> = {
  [`${LibraryMode.Library}>${LibraryMode.Library}`]: {
    parameters: ['q', ...LIBRARY_FILTER_PARAMETERS],
    listLayout: true,
  },
  [`${LibraryMode.Library}>${LibraryMode.Catalog}`]: { parameters: ['q'], listLayout: true },
  [`${LibraryMode.Catalog}>${LibraryMode.Library}`]: { parameters: ['q'], listLayout: true },
  [`${LibraryMode.Catalog}>${LibraryMode.Catalog}`]: {
    parameters: ['q', ...CATALOG_FILTER_PARAMETERS],
    listLayout: true,
  },
  [`${LibraryMode.Settings}>${LibraryMode.Library}`]: { parameters: [], listLayout: true },
  [`${LibraryMode.Settings}>${LibraryMode.Catalog}`]: { parameters: [], listLayout: true },
  // The marking screen has its own views, so it keeps its `view` value and takes no layout.
  [`${LibraryMode.Mark}>${LibraryMode.Mark}`]: {
    parameters: ['period', 'genre', 'country', 'view', 'list'],
    listLayout: false,
  },
  [`${LibraryMode.Mark}>${LibraryMode.Library}`]: { parameters: [], listLayout: true },
  [`${LibraryMode.Mark}>${LibraryMode.Catalog}`]: { parameters: [], listLayout: true },
};

const PROGRESS_FILTERS = new Set<string>(Object.values(LibraryProgressFilter));

const FRANCHISE_FILTERS = new Set<string>(Object.values(LibraryFranchiseFilter));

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

/** Reads a parameter that has one of the known values, or null. */
function readValue<T extends string>(
  parameters: URLSearchParams,
  key: string,
  values: ReadonlySet<string>,
): T | null {
  const value = parameters.get(key) ?? '';

  return values.has(value) ? (value as T) : null;
}

/** Reads the library search, filters, sort and page from the URL. Values that are not valid are ignored. */
export function readLibraryRoute(parameters: URLSearchParams): LibraryRoute {
  const filters: LibraryViewFilters = {
    ...EMPTY_LIBRARY_FILTERS,
    ...(parameters.get(UNRATED_PARAMETER) === '1' && { unrated: true }),
    includedStatuses: readList(parameters, LIBRARY_LIST_PARAMETERS.includedStatuses).filter(
      (value) => STATUSES.has(value),
    ) as Status[],
    excludedStatuses: readList(parameters, LIBRARY_LIST_PARAMETERS.excludedStatuses).filter(
      (value) => STATUSES.has(value),
    ) as Status[],
    includedGenres: readList(parameters, LIBRARY_LIST_PARAMETERS.includedGenres),
    excludedGenres: readList(parameters, LIBRARY_LIST_PARAMETERS.excludedGenres),
    progress: readValue(parameters, LIBRARY_VALUE_PARAMETERS.progress, PROGRESS_FILTERS),
    franchise: readValue(parameters, LIBRARY_VALUE_PARAMETERS.franchise, FRANCHISE_FILTERS),
  };

  for (const [field, key] of Object.entries(LIBRARY_BOUND_PARAMETERS) as [
    keyof typeof LIBRARY_BOUND_PARAMETERS,
    string,
  ][])
    filters[field] = readBound(parameters.get(key), LIBRARY_BOUND_LIMITS[field]);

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

  if (route.filters.unrated) next.set(UNRATED_PARAMETER, '1');

  for (const [field, key] of Object.entries(LIBRARY_LIST_PARAMETERS) as [
    keyof typeof LIBRARY_LIST_PARAMETERS,
    string,
  ][])
    for (const value of route.filters[field]) next.append(key, value);

  for (const [field, key] of Object.entries(LIBRARY_BOUND_PARAMETERS) as [
    keyof typeof LIBRARY_BOUND_PARAMETERS,
    string,
  ][]) {
    const value = route.filters[field];

    if (value !== null) next.set(key, String(value));
  }

  for (const [field, key] of Object.entries(LIBRARY_VALUE_PARAMETERS) as [
    keyof typeof LIBRARY_VALUE_PARAMETERS,
    string,
  ][]) {
    const value = route.filters[field];

    if (value !== null) next.set(key, value);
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
  const carried = CARRIED_STATES[`${from}>${to}`];

  for (const key of carried?.parameters ?? [])
    for (const value of parameters.getAll(key)) if (value) next.append(key, value);

  if (carried?.listLayout && parameters.get('view') === 'list') next.set('view', 'list');

  const size = readPageSize(parameters);

  if (size !== null) next.set('size', String(size));

  return next;
}
