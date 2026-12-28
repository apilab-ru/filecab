import type { CatalogRecord } from './index';

/** One batch request reads at most 50 catalog items. */
export const CATALOG_ITEMS_BATCH_MAX = 50;

/** Reads the snapshots of catalog items. `POST /api/v1/catalog/items/batch`. */
export interface CatalogItemsBatchRequest {
  catalogIds: string[];
}

/**
 * Returns the catalog items in the request order. An unknown ID gives no result. No private data
 * and no vote or viewer counts.
 */
export interface CatalogItemsBatch {
  schemaVersion: 1;
  items: CatalogRecord[];
}
