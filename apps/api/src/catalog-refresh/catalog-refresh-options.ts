/**
 * Configures the catalog detail refresh job. Null disables polling and the interval start.
 * `pace` waits after provider requests.
 */
export interface CatalogRefreshOptions {
  pollMs: number | null;
  pace?: (provider: string) => number;
}

/** Injects the catalog detail refresh options. */
export const CATALOG_REFRESH_OPTIONS = Symbol('CATALOG_REFRESH_OPTIONS');

/** Checks for due and ready detail refresh jobs every minute by default. */
export const DEFAULT_CATALOG_REFRESH_OPTIONS: CatalogRefreshOptions = { pollMs: 60_000 };
