import {
  CatalogProvider,
  Category,
  type CatalogImportOutcome,
  type CatalogRecord,
  type ProviderReference,
} from '@filecab/contracts';

/** The provider key, the reference source and the genre namespace of TMDB. */
export const TMDB_PROVIDER: string = CatalogProvider.Tmdb;

/** Discover returns at most this many pages. A year with more pages needs one query a month. */
export const TMDB_MAX_DISCOVER_PAGES = 500;

/** The keyword `anime` of TMDB. */
export const TMDB_ANIME_KEYWORD = 210024;

/** Names the two TMDB record kinds. The kind starts each TMDB reference ID. */
export enum TmdbKind {
  Movie = 'movie',
  Tv = 'tv',
}

/** The TMDB kind of each category that TMDB supplies. */
export const TMDB_KINDS: Readonly<Partial<Record<Category, TmdbKind>>> = {
  [Category.Films]: TmdbKind.Movie,
  [Category.Tv]: TmdbKind.Tv,
};

/** Tells why the adapter does not accept a TMDB record. */
export enum TmdbRejectionReason {
  /** Anime comes only from Smotret Anime. */
  Anime = 'skipped-anime',
  Adult = 'skipped-adult',
}

/** Selects one discover page. A month from 1 to 12 limits the query to that month. */
export interface TmdbDiscoverQuery {
  kind: TmdbKind;
  year: number;
  month?: number;
  page: number;
}

/** A title of a discover page. */
export interface TmdbDiscoverRow {
  /** The reference ID, for example `movie/603`. */
  id: string;
  popularity: number;
  year: number;
  /** The `vote_count`, when the row has one. */
  tmdbVotes?: number | null;
  /** The release or first air date, `YYYY-MM-DD`, when the row has a valid one. */
  releaseDate?: string | null;
}

/** Selects one discover page of titles with a number of votes, most votes first. */
export interface TmdbVotesQuery {
  kind: TmdbKind;
  /** The first day, `YYYY-MM-DD`. Absent: no lower limit. */
  from?: string;
  /** The last day, `YYYY-MM-DD`. */
  to: string;
  minVotes: number;
  originalLanguage?: string;
  page: number;
}

/** A discover page, most popular titles first. */
export interface TmdbDiscoverPage {
  page: number;
  /** TMDB can report more pages than `TMDB_MAX_DISCOVER_PAGES`. It does not return them. */
  totalPages: number;
  rows: TmdbDiscoverRow[];
}

/** Selects one page of changed records. Dates are `YYYY-MM-DD`, at most 14 days apart. */
export interface TmdbChangesQuery {
  kind: TmdbKind;
  startDate: string;
  endDate: string;
  page: number;
}

/** A page of changed records. */
export interface TmdbChangesPage {
  page: number;
  totalPages: number;
  /** Reference IDs, for example `movie/603`. */
  ids: string[];
}

/** A detail read that stored the record. */
export interface TmdbStoredTitle {
  outcome:
    | CatalogImportOutcome.Created
    | CatalogImportOutcome.MatchedKinopoisk
    | CatalogImportOutcome.Refreshed;
  record: CatalogRecord;
  popularity: number | null;
  fetchedAt: Date;
  /** Linked library entries that got the changed snapshot. */
  entries: number;
  /** References of the record that another catalog item owns. The record did not get them. */
  foreignReferences: ProviderReference[];
}

/** A detail read that changed nothing: anime, an identity conflict or a missing record. */
export interface TmdbSkippedTitle {
  outcome:
    | CatalogImportOutcome.SkippedAnime
    | CatalogImportOutcome.Conflicts
    | CatalogImportOutcome.UpstreamMissing;
}

export type TmdbTitleResult = TmdbStoredTitle | TmdbSkippedTitle;
