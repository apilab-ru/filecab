import type { CatalogRecord } from '@filecab/contracts';

/**
 * Returns a record for an API response, without the other names that only the server uses.
 * See specs/catalog-spec.md#other-names.
 */
export function publicRecord(record: CatalogRecord): CatalogRecord {
  const result = { ...record };
  delete result.alternativeTitles;

  return result;
}
