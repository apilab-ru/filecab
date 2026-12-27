/** Configures the catalog data job. Null disables polling. `pace` waits after provider requests. */
export interface CatalogMatchOptions {
  pollMs: number | null;
  pace?: (provider: string) => number;
}

/** Injects the catalog data job options. */
export const CATALOG_MATCH_OPTIONS = Symbol('CATALOG_MATCH_OPTIONS');

/** Polls for catalog data jobs every 5 seconds by default. */
export const DEFAULT_CATALOG_MATCH_OPTIONS: CatalogMatchOptions = { pollMs: 5000 };
