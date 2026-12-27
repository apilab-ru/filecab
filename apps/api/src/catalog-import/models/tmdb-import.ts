import { Category, type CatalogImportOutcome } from '@filecab/contracts';
import type { TmdbAdapter } from '../../catalog/tmdb.adapter';
import { TmdbKind } from '../../catalog/tmdb.models';
import type {
  ImportJobActive,
  ImportJobContext,
  ImportPosition,
  ImportStep,
} from '../model-import-source';

/** The operations of the TMDB adapter that the import jobs use. */
export type TmdbImportApi = Pick<TmdbAdapter, 'discoverPage' | 'changesPage' | 'readTitle'>;

/** The catalog category of each TMDB kind. */
export const TMDB_KIND_CATEGORIES: Readonly<Record<TmdbKind, Category>> = {
  [TmdbKind.Movie]: Category.Films,
  [TmdbKind.Tv]: Category.Tv,
};

/** The work of one TMDB job kind: the first scan or the daily update. */
export interface TmdbJobPlan {
  /** The position of a new job. */
  start(): Promise<ImportPosition>;
  /** Does one bounded part of the work. See `ImportSource.step`. */
  step(job: ImportJobContext, signal: AbortSignal, active: ImportJobActive): Promise<ImportStep>;
}

/** A title of the import queue. */
export interface TmdbQueuedTitle {
  externalId: string;
  popularity: number;
}

/** The discover position of one year, or of one month of a year with too many pages. */
export interface TmdbDiscoverStream {
  year: number;
  month?: number;
  /** The last page that was read, or 0. */
  page: number;
  /** Every title after the last read page has at most this popularity. Null: unknown. */
  popularity: number | null;
  /** All readable pages were read. */
  done: boolean;
}

/** Tells how far discover read one kind. */
export interface TmdbDiscoverReach {
  /**
   * The queue has every title with at least this popularity, of all years. Null: some year has no
   * read page, so the most popular titles are unknown.
   */
  complete: number | null;
  /** Discover has no more pages. */
  exhausted: boolean;
}

/** What reading a list of titles did. */
export interface TmdbReadSummary {
  counts: Partial<Record<CatalogImportOutcome, number>>;
  /** Library entries that received a new snapshot. */
  entries: number;
  /** Titles without a result, after an abort or a failure that is not in the title. */
  unfinished: string[];
}

/** The changes window of one daily update and the position in it. */
export interface TmdbChangesPosition {
  /** The database time of the phase start, as SQL text. It becomes the time of the last run. */
  startedAt: string;
  /** The first and the last day of the window, `YYYY-MM-DD` in UTC. */
  from: string;
  to: string;
  /** The index of the kind that the job lists now. */
  kind: number;
  /** The last page of that kind that was read, or 0. */
  page: number;
  /** The number of pages of that kind, or null before its first page. */
  totalPages: number | null;
  /** All pages are read and the changed IDs are in refresh order. */
  listed: boolean;
  /** The number of changed IDs that went into a batch. */
  offset: number;
}

/** The groups of the age rule, in the order in which the job reads them. */
export enum TmdbAgeStage {
  /** Due items that library entries link. */
  Library = 'library',
  /** Due items without a TMDB read. */
  Unread = 'unread',
  /** Due items with an old TMDB read, oldest first. */
  Old = 'old',
}

/** The last item that the age rule put into a batch. */
export interface TmdbAgePosition {
  stage: TmdbAgeStage;
  /** Catalog ID. */
  after: string;
  /** `fetchedAt` of that item as SQL text, only in the `Old` stage. */
  afterTime: string | null;
}

/** A due item of the age rule. */
export interface TmdbDueTitle {
  catalogId: string;
  externalId: string;
  fetchedAt: string | null;
}

/** The durable position of the daily update. */
export interface TmdbDailyProgress extends Record<string, unknown> {
  /** Titles that the next step reads. A step plans them first, so a restart reads the same. */
  batch?: string[];
  /** The batch has new releases, which do not count as growth. */
  releases?: boolean;
  changes?: TmdbChangesPosition;
  age?: TmdbAgePosition;
  /** Titles that the growth of this job stored. */
  added?: Partial<Record<TmdbKind, number>>;
}
