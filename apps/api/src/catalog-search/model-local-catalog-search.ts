import {
  Category,
  Format,
  Locale,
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

/** Describes the local search in the form that clients read for providers. */
export const LOCAL_CATALOG_CAPABILITY: CatalogProviderCapability = {
  provider: LOCAL_CATALOG_PROVIDER,
  categories: Object.values(Category),
  operations: ['search'],
  browse: true,
  filters: Object.keys(LOCAL_FILTER_CHECKS),
  ordering: [],
  referenceSources: [],
  languages: Object.values(Locale),
};
