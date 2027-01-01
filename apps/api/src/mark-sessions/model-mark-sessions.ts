import type { Category, MarkPeriod, MarkSubjectKind, ReleaseState } from '@filecab/contracts';

/** A session request asks for the next items at most this many times the session size. */
export const MARK_SESSION_POOL_FACTOR = 2;

/** A base rank above all ranks of a queue: the largest PostgreSQL integer. */
export const MARK_SESSION_MAX_RANK = 2_147_483_647;

/** A session request starts its transaction at most this many times after write conflicts. */
export const MARK_SESSION_ATTEMPTS = 5;

/** The longest wait for and run of one session transaction, in milliseconds. */
export const MARK_SESSION_TRANSACTION_MS = 10_000;

/** The session preparation reads the queue in pages of this size. */
export const MARK_SESSION_PAGE_SIZE = 200;

/** The filters of one session request. */
export interface MarkSessionFilter {
  category: Category;
  period: MarkPeriod;
  genre: string | null;
  country: string | null;
}

/** The release years of a period, both included. Null is an open end. */
export interface MarkPeriodYears {
  from: number | null;
  to: number | null;
}

/** One row of the current base queue that passed the filters and the exclusions in SQL. */
export interface SessionQueueRow {
  rank: number;
  subjectKind: MarkSubjectKind;
  subjectId: string;
  catalogId: string;
  memberIds: string[];
  year: number | null;
  releaseState: ReleaseState | null;
  predecessorIds: string[];
}

/** One catalog item of a franchise member, with the database release check. */
export interface SessionMemberRow {
  id: string;
  year: number | null;
  releaseState: ReleaseState | null;
  genreKeys: string[];
  released: boolean;
}
