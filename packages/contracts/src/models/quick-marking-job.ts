import type { Category } from './category';

/** The feature name of the quick marking admin routes: `catalog/admin/quick-marking`. */
export const QUICK_MARKING_ADMIN_FEATURE = 'quick-marking';

/** Names a quick marking job, the `job` value of its admin routes. */
export enum QuickMarkingJobKind {
  /** The weekly Shikimori job. */
  Shikimori = 'shikimori',
  /** The daily build of the base queues. */
  QueueBuild = 'queue-build',
  /** The one-time TMDB vote pass. */
  TmdbVotes = 'tmdb-votes',
  /** The one-time TMDB detail pass of the queue titles. */
  TmdbDetails = 'tmdb-details',
  /** The one-time import of TMDB titles before 1980. */
  TmdbBefore1980 = 'tmdb-before-1980',
  /** The Kinopoisk vote pass. */
  KinopoiskVotes = 'kinopoisk-votes',
}

/** Tells the state of a quick marking job. A waiting job is `queued` with a resume time. */
export enum QuickMarkingJobState {
  Queued = 'queued',
  Running = 'running',
  Succeeded = 'succeeded',
  Failed = 'failed',
  /** An operator stopped the job. */
  Cancelled = 'cancelled',
}

/** Tells what a quick marking job did with one record or request. */
export enum QuickMarkingOutcome {
  /** A stored catalog item got new values. */
  Updated = 'updated',
  /** A new catalog item, for example a title before 1980. */
  Created = 'created',
  /** The provider returned no value. The stored value stays. */
  Missing = 'missing',
  /** The job left the record out, for example an anime title of the TMDB import. */
  Skipped = 'skipped',
  Failed = 'failed',
  /** Provider requests of the job. */
  Requests = 'requests',
}

/** Describes a quick marking job. A queue build counts its tiles by category. */
export interface QuickMarkingJob {
  jobId: string;
  job: QuickMarkingJobKind;
  state: QuickMarkingJobState;
  counts: Partial<Record<QuickMarkingOutcome | Category, number>>;
  /** Library entries that received a new snapshot. */
  entries: number;
  /** Waits for a provider limit or outage. */
  pauses: number;
  /** When a waiting job continues. */
  resumeAt: string | null;
  /** Safe reason of a failed or stopped job, or null. */
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

/** Returns the latest job of one `job` value. `GET catalog/admin/quick-marking?job=`. */
export interface QuickMarkingJobStatus {
  schemaVersion: 1;
  job: QuickMarkingJob | null;
  /** The next scheduled start of a scheduled job, or null. */
  nextRunAt: string | null;
  /** Kinopoisk requests of the vote pass in the current Kinopoisk day, or null for other jobs. */
  requestsToday: number | null;
}

/** Starts or stops a quick marking job. `POST catalog/admin/quick-marking` and `…/stop`. */
export interface QuickMarkingJobRequest {
  job: QuickMarkingJobKind;
}
