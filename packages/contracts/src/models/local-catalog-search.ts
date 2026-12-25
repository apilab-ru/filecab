import type { CatalogSearchResponse } from './index';
import type { Format } from './format';

/**
 * Filters of a local search, sent in `CatalogSearchRequest.filters`. The category is a request
 * field.
 */
export type LocalCatalogSearchFilters = {
  yearFrom?: number;
  yearTo?: number;
  format?: Format;
  /** Genre keys separated by commas. A result has each of them. */
  genres?: string;
};

/** Returns one page of a local search. The total is always exact. */
export interface LocalCatalogSearchResponse extends CatalogSearchResponse {
  total: number;
}
