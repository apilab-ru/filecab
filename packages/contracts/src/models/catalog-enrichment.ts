/** Tells the state of a description enrichment job. */
export enum CatalogEnrichmentJobState {
  Queued = 'queued',
  Running = 'running',
  Succeeded = 'succeeded',
  Failed = 'failed',
  /** An operator stopped the job. */
  Cancelled = 'cancelled',
}

/** Tells what a description enrichment job did with one catalog item. */
export enum CatalogEnrichmentOutcome {
  Enriched = 'enriched',
  /** No article of this series exists. */
  NotFound = 'not-found',
  Failed = 'failed',
}

/** Describes a description enrichment job. */
export interface CatalogEnrichmentJob {
  jobId: string;
  provider: string;
  state: CatalogEnrichmentJobState;
  counts: Partial<Record<CatalogEnrichmentOutcome, number>>;
  /** Library entries that received a new snapshot. */
  entries: number;
  /** Waits for a provider limit or outage. */
  pauses: number;
  /** When a waiting job continues. */
  resumeAt: string | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

/** Returns the latest description enrichment job of a provider, or null. */
export interface CatalogEnrichmentStatus {
  schemaVersion: 1;
  job: CatalogEnrichmentJob | null;
}
