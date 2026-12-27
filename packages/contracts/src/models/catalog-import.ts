/** Tells what a catalog import job does. */
export enum CatalogImportJobKind {
  /** An operator import: the TMDB first scan or a full Smotret import. */
  Full = 'full',
  /** The scheduled import of new Smotret series. */
  NewSeries = 'new-series',
  /** The scheduled TMDB daily update. */
  DailyUpdate = 'daily-update',
}

/** Tells the state of a catalog import job. A waiting job is `queued` with a resume time. */
export enum CatalogImportJobState {
  Queued = 'queued',
  Running = 'running',
  Succeeded = 'succeeded',
  Failed = 'failed',
  /** An operator stopped the job. */
  Cancelled = 'cancelled',
}

/** Names the phases of catalog import jobs. */
export enum CatalogImportPhase {
  /** TMDB: discover pages fill the queue. */
  Discover = 'discover',
  /** Smotret: the series list. */
  List = 'list',
  /** TMDB: details of queued titles. Smotret: details of series. */
  Detail = 'detail',
  /** TMDB daily update: the changes routes. */
  Changes = 'changes',
  /** TMDB daily update: discover of the current and the previous year. */
  NewTitles = 'new-titles',
  /** TMDB daily update: records older than 150 days. */
  Age = 'age',
  /** TMDB daily update: the next titles of the queue. */
  Growth = 'growth',
}

/** Tells what a catalog import job did with one title. */
export enum CatalogImportOutcome {
  MatchedKinopoisk = 'matchedKinopoisk',
  Created = 'created',
  SkippedAnime = 'skippedAnime',
  Conflicts = 'conflicts',
  Failed = 'failed',
  /** An existing record was read again. */
  Refreshed = 'refreshed',
  /** The provider no longer returns the record. The item stays. */
  UpstreamMissing = 'upstreamMissing',
}

/** Starts a catalog import job of one provider: `tmdb` or `smotret`. */
export interface CatalogImportStart {
  provider: string;
}

/** Describes a catalog import job. */
export interface CatalogImportJob {
  jobId: string;
  provider: string;
  kind: CatalogImportJobKind;
  state: CatalogImportJobState;
  phase: CatalogImportPhase | null;
  counts: Partial<Record<CatalogImportOutcome, number>>;
  /** Library entries that received a new snapshot. */
  entries: number;
  /** Waits for a provider limit or outage. */
  pauses: number;
  /** When a waiting job continues. */
  resumeAt: string | null;
  /** Safe reason of a failed job, or null. */
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

/** Counts the stored records that the provider no longer returns. */
export interface CatalogUpstreamMissing {
  count: number;
  /** The last successful read of the oldest one, or null when unknown. */
  oldestFetchedAt: string | null;
}

/** Returns the latest import job of a provider with its next scheduled start. */
export interface CatalogImportStatus {
  schemaVersion: 1;
  job: CatalogImportJob | null;
  nextRunAt: string | null;
  upstreamMissing: CatalogUpstreamMissing;
}
