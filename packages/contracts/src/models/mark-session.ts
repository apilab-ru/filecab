import type { Category } from './category';
import type { MarkSubjectKind } from './mark-subject-kind';
import type { ReleaseState } from './release-state';

/** A quick marking session has at most 40 items. */
export const MARK_SESSION_MAX_ITEMS = 40;

/** Names the periods of quick marking that are not a decade or a year. */
export enum MarkPeriodPreset {
  /** All release years. The default. */
  All = 'all',
  /** Release years before 1970. */
  Earlier = 'earlier',
}

/**
 * Selects the release years of a quick marking session: a preset, a decade from 1970 to 2020, for
 * example `1990s`, or one year of such a decade, for example `1994`.
 */
export type MarkPeriod = MarkPeriodPreset | `${number}s` | `${number}`;

/** Starts a quick marking session. `POST /api/v1/library/mark-sessions`. */
export interface MarkSessionRequest {
  category: Category;
  period: MarkPeriod;
  /** An internal genre key, or null for all genres. */
  genre: string | null;
  /** An ISO 3166-1 code of a production country, or null. Anime has no country filter. */
  country: string | null;
}

/** One member of an anime franchise, in chronological order. */
export interface MarkSessionMember {
  catalogId: string;
  releaseState: ReleaseState | null;
  year: number | null;
  /** False for an announced work and for a member that the owner cannot mark now. */
  eligible: boolean;
}

/** One item of a session: a standalone title or an anime franchise. */
export interface MarkSessionItem {
  /** `title:<catalogId>` or `franchise:<franchise key>`. Unique in a session. */
  key: string;
  subjectKind: MarkSubjectKind;
  /** The catalog ID of a title, or the franchise key of a franchise. */
  subjectId: string;
  /** The title, or the most popular series of a franchise, for the artwork and the name. */
  catalogId: string;
  /** The members of a franchise. Empty for a title. */
  members: MarkSessionMember[];
  releaseState: ReleaseState | null;
  /** The release year, or the year of the first released series of a franchise. */
  year: number | null;
}

/** Returns the items of a new session in their final order. The device freezes them. */
export interface MarkSession {
  schemaVersion: 1;
  items: MarkSessionItem[];
  /** True when no eligible item is left after these items, also after one wrap of the queue. */
  exhausted: boolean;
}
