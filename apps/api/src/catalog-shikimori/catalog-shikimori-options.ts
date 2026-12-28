/** Configures the quick marking Shikimori job. Null disables polling. */
export interface CatalogShikimoriOptions {
  pollMs: number | null;
}

/** Polls for Shikimori jobs every 5 seconds by default. */
export const DEFAULT_CATALOG_SHIKIMORI_OPTIONS: CatalogShikimoriOptions = { pollMs: 5000 };

/** Injection token of the Shikimori job options. */
export const CATALOG_SHIKIMORI_OPTIONS = Symbol('CATALOG_SHIKIMORI_OPTIONS');
