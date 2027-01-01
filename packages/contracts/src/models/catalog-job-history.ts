import type { Category } from './category';
import type { CatalogEnrichmentJob } from './catalog-enrichment';
import type { CatalogImportJob, CatalogImportJobState } from './catalog-import';
import type { CatalogRefreshJob } from './catalog-refresh';
import type { QuickMarkingJob } from './quick-marking-job';

/** Names a type of catalog job that has a history. */
export enum CatalogJobType {
  Import = 'import',
  Refresh = 'refresh',
  Enrichment = 'enrichment',
  /** The quick marking feature jobs. Their `job` value takes the place of the provider. */
  QuickMarking = 'quick-marking',
}

/** Adds the run time of a finished job to a job card. */
export interface CatalogJobDuration {
  /** `finishedAt - createdAt`, or null for an unfinished job. */
  durationSeconds: number | null;
}

/** One job of the history. All items of a page have the requested type. */
export type CatalogJobHistoryItem = (
  CatalogImportJob | CatalogRefreshJob | CatalogEnrichmentJob | QuickMarkingJob
) &
  CatalogJobDuration;

/** Returns one page of the job history, newest first. */
export interface CatalogJobHistory {
  schemaVersion: 1;
  items: CatalogJobHistoryItem[];
  /** Null on the last page. */
  nextCursor: string | null;
}

/** Sums the jobs of one type that started on one UTC day. */
export interface CatalogJobDay {
  /** `YYYY-MM-DD`, UTC. */
  date: string;
  runs: number;
  /** All job types have the states of the import job. */
  states: Record<CatalogImportJobState, number>;
  /** Sum of each outcome count. An outcome without jobs is absent. */
  counts: Record<string, number>;
  entries: number;
  pauses: number;
  /** Sum of the durations of finished jobs. */
  durationSeconds: number;
}

/** Returns one row for each UTC day of a period, the oldest first. The last day is today. */
export interface CatalogJobDaily {
  schemaVersion: 1;
  days: CatalogJobDay[];
}

/** Counts the import queue titles of one category. */
export interface CatalogImportQueueCategory {
  category: Category;
  pending: number;
  imported: number;
  skipped: number;
  missing: number;
  /** Pending titles that the daily new-titles phase added. */
  newReleasePending: number;
}

/** Returns the counts of the import queue of a provider. */
export interface CatalogImportQueue {
  schemaVersion: 1;
  provider: string;
  categories: CatalogImportQueueCategory[];
}
