/** Configures the poster worker. Null disables polling. */
export interface CatalogPosterOptions {
  pollMs: number | null;
  /** Replaces the image requests in tests. */
  fetch?: typeof fetch;
}

/** The worker checks for its start every minute by default. */
export const DEFAULT_CATALOG_POSTER_OPTIONS: CatalogPosterOptions = { pollMs: 60_000 };
