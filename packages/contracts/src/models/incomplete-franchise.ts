import type { Category } from './category';

/**
 * One handled franchise of the owner with at least one released member missing: an anime
 * franchise or a TMDB film collection.
 */
export interface IncompleteFranchise {
  category: Category;
  /** The franchise key, for example `shikimori:naruto` or `tmdb-collection:1241`. */
  franchise: string;
  /** The catalog IDs of the released members. */
  memberIds: string[];
  /** The owner's active library entries of the franchise. */
  entryIds: string[];
}

/** Returns the incomplete franchises. `GET /api/v1/library/incomplete-franchises`. */
export interface IncompleteFranchiseList {
  schemaVersion: 1;
  franchises: IncompleteFranchise[];
}
