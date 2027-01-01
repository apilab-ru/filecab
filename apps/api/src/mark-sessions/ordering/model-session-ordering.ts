/** One eligible item of a session before the adaptive order. The filters and exclusions are done. */
export interface SessionCandidate {
  /** `title:<catalogId>` or `franchise:<franchise key>`. Unique in the candidate list. */
  key: string;
  /** The catalog ID of the title, or of the most popular series of a franchise. */
  catalogId: string;
  /**
   * The place of the item in the base order from the owner's queue position, 1 first. The items
   * before the wrap of the queue come first, so this is not the stored queue rank.
   */
  baseRank: number;
  /** The release year, or the year of the first released series of a franchise. */
  year: number | null;
  /** The release decade, for example 1990, or null without a year. */
  decade: number | null;
  /** The franchise key of the title or of the franchise, or null. */
  franchise: string | null;
  /** True when a predecessor of this item is in the owner's watched set. */
  isSequelOfWatched: boolean;
}

/** The Seen and Not seen outcomes of the owner in one release decade. */
export interface DecadeObservation {
  /** The release decade, for example 1990. */
  decade: number;
  /** The number of titles of the decade with a Watched or Watching entry. */
  seen: number;
  /** The number of titles of the decade with a Not seen (skipped) decision. */
  notSeen: number;
}

/** The owner's outcomes that the adaptive order uses. The server reads them at session creation. */
export interface SessionOrderContext {
  /** The catalog IDs with a Watched or Watching entry of the owner. */
  watchedCatalogIds: ReadonlySet<string>;
  /** The catalog IDs with a library entry or a private decision of the owner. */
  decidedCatalogIds: ReadonlySet<string>;
  /** The Seen and Not seen counts by release decade. Unknown, deferred and Planned do not count. */
  decadeObservations: DecadeObservation[];
}
