/** Configures the quick marking Shikimori job. Null turns off the weekly schedule. `CATALOG_SCHEDULE_ENABLED` false turns it off too. */
export interface CatalogShikimoriOptions {
  pollMs: number | null;
}

/** Any value other than null turns on the weekly schedule. MarkQueueModule runs the jobs. */
export const DEFAULT_CATALOG_SHIKIMORI_OPTIONS: CatalogShikimoriOptions = { pollMs: 5000 };

/** Injection token of the Shikimori job options. */
export const CATALOG_SHIKIMORI_OPTIONS = Symbol('CATALOG_SHIKIMORI_OPTIONS');
