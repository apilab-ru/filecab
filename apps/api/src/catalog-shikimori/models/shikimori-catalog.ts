import type { ReleaseState } from '@filecab/contracts';

/** One count of `statusesStats`: the users with one list status. */
export interface ShikimoriStatusCount {
  status?: string | null;
  count?: number | null;
}

/** One `related` link. The linked record is null for a manga or a missing anime. */
export interface ShikimoriRelation {
  relationKind?: string | null;
  anime?: { id?: string | null } | null;
}

/**
 * One anime of the public GraphQL API. Each field can be missing or null. A missing value keeps
 * the stored value.
 */
export interface ShikimoriGraphqlAnime {
  id: string;
  kind?: string | null;
  status?: string | null;
  rating?: string | null;
  isCensored?: boolean | null;
  airedOn?: { year?: number | null; date?: string | null } | null;
  franchise?: string | null;
  statusesStats?: ShikimoriStatusCount[] | null;
  related?: ShikimoriRelation[] | null;
}

/** Reads anime records from the public GraphQL API. */
export interface ShikimoriCatalogClient {
  /**
   * Returns the found records of the given Shikimori anime IDs, at most 50. It asks `isRunning`
   * after the wait for a request slot. When the answer is false, it sends no request and returns
   * null.
   */
  animes(ids: string[], isRunning: () => Promise<boolean>): Promise<ShikimoriGraphqlAnime[] | null>;
}

/**
 * The catalog fields from one anime record. An undefined field keeps the stored value. The
 * prequels are Shikimori IDs; the job finds their catalog IDs.
 */
export interface ShikimoriCatalogFields {
  shikimoriViewers?: number;
  franchise?: string;
  releaseState?: ReleaseState;
  isAdult?: boolean;
  shikimoriKind?: string;
  /** The first release date, `YYYY-MM-DD`. The job writes it only when the item has none. */
  releaseDate?: string;
  /** The first release year, also without a date. The job writes it only when the item has none. */
  year?: number;
  prequelShikimoriIds?: string[];
}
