import { Category, type MarkSubjectKind, type ReleaseState } from '@filecab/contracts';

/** The most tiles of each base queue. Other titles stay searchable in the catalog. */
export const MARK_QUEUE_CATEGORY_CAPS: Record<Category, number> = {
  [Category.Films]: 10_000,
  [Category.Tv]: 3_000,
  [Category.Anime]: 1_500,
};

/** The category factor uses the titles with at least this TMDB vote count. */
export const MARK_QUEUE_FACTOR_MIN_TMDB_VOTES = 100;

/** The category factor without a title that has both vote counts. */
export const MARK_QUEUE_DEFAULT_FACTOR = 1;

/** The Shikimori kinds of music videos and promo clips. The queue leaves them out. */
export const MARK_QUEUE_EXCLUDED_KINDS: ReadonlySet<string> = new Set(['music', 'pv', 'cm']);

/** The Shikimori kind of a series. The most popular series gives the artwork of a franchise. */
export const MARK_QUEUE_SERIES_KIND = 'tv';

/** The franchise key prefix of the anime franchises that form one tile. */
export const MARK_QUEUE_ANIME_FRANCHISE_PREFIX = 'shikimori:';

/** The franchise key prefix of a TMDB film collection. Its films stay separate tiles. */
export const MARK_QUEUE_FILM_COLLECTION_PREFIX = 'tmdb-collection:';

/** One catalog item that the queue build reads. */
export interface QueueCandidate {
  id: string;
  year: number | null;
  genreKeys: string[];
  productionCountries: string[];
  releaseState: ReleaseState | null;
  /** The first release date, `YYYY-MM-DD`, or null. */
  releaseDate: string | null;
  /** The database tells that the title is out: not announced and not in the future. */
  released: boolean;
  isAdult: boolean;
  /** The Shikimori kind, or null. */
  kind: string | null;
  tmdbVotes: number | null;
  kinopoiskVotes: number | null;
  shikimoriViewers: number | null;
  franchise: string | null;
  prequelIds: string[];
}

/** One tile of a base queue, without the build ID. */
export interface QueueTile {
  category: Category;
  /** 1 first. */
  rank: number;
  subjectKind: MarkSubjectKind;
  subjectId: string;
  catalogId: string;
  memberIds: string[];
  year: number | null;
  genreKeys: string[];
  productionCountries: string[];
  releaseState: ReleaseState | null;
  viewers: number;
  predecessorIds: string[];
}
