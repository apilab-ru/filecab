import {
  Category,
  Format,
  Locale,
  SORT_DIRECTIONS,
  SortDirection,
  type CatalogProviderCapability,
  type LocalCatalogSearchFilters,
} from '@filecab/contracts';

/**
 * The provider name of the local catalog in the capabilities and in a search request. A request
 * without a provider uses it.
 */
export const LOCAL_CATALOG_PROVIDER = 'local';

/** The capabilities report this search for each category without an explicit provider. */
export const LOCAL_CATALOG_DEFAULTS: Record<Category, string> = {
  [Category.Anime]: LOCAL_CATALOG_PROVIDER,
  [Category.Films]: LOCAL_CATALOG_PROVIDER,
  [Category.Tv]: LOCAL_CATALOG_PROVIDER,
};

/**
 * The available filters. `genres` is not in the list until the genre mappings are verified, see
 * specs/catalog-spec.md#local-search.
 */
type LocalFilter = Exclude<keyof LocalCatalogSearchFilters, 'genres'>;

/** Checks an integer year bound. */
function isYear(value: unknown): boolean {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 9999;
}

/** Checks the value of each available filter. */
export const LOCAL_FILTER_CHECKS: Record<LocalFilter, (value: unknown) => boolean> = {
  yearFrom: isYear,
  yearTo: isYear,
  format: (value) => Object.values<unknown>(Format).includes(value),
};

/** Names the sort fields of the local search, in the order that the sort control lists them. */
export enum LocalCatalogSortField {
  Year = 'year',
  Title = 'title',
  Rating = 'rating',
}

/** One selected order of the local search. Without it, the search uses the match rank order. */
export interface LocalCatalogOrder {
  field: LocalCatalogSortField;
  direction: SortDirection;
}

/** The orders of the local search, for example `year-desc`, with their field and direction. */
export const LOCAL_ORDERS: ReadonlyMap<string, LocalCatalogOrder> = new Map(
  Object.values(LocalCatalogSortField).flatMap((field) =>
    SORT_DIRECTIONS.map((direction) => [`${field}-${direction}`, { field, direction }] as const),
  ),
);

/** Describes the local search in the form that clients read for providers. */
export const LOCAL_CATALOG_CAPABILITY: CatalogProviderCapability = {
  provider: LOCAL_CATALOG_PROVIDER,
  categories: Object.values(Category),
  operations: ['search'],
  browse: true,
  filters: Object.keys(LOCAL_FILTER_CHECKS),
  ordering: [...LOCAL_ORDERS.keys()],
  referenceSources: [],
  languages: Object.values(Locale),
};
