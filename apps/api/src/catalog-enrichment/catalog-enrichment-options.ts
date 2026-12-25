/** Configures the description enrichment job. Null disables polling. */
export interface CatalogEnrichmentOptions {
  pollMs: number | null;
}

/** Polls for enrichment jobs every 5 seconds by default. */
export const DEFAULT_CATALOG_ENRICHMENT_OPTIONS: CatalogEnrichmentOptions = { pollMs: 5000 };
