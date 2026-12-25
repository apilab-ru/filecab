import type { ProviderReference, Snapshot } from '@filecab/contracts';

/** Describes the stored item of a merge beyond its snapshot. */
export interface CatalogMergeContext {
  /** The last successful TMDB detail read, or null for a new item and an item without a read. */
  fetchedAt: Date | null;
  /** References that another item owns. The item does not get them. See `primarySource`. */
  foreignReferences: ProviderReference[];
}

/** Adjusts how one provider record joins its catalog item. */
export interface CatalogObserveOptions {
  /**
   * The reference source that selects the item when the references of the record belong to
   * several items. The references of the other items are left out. Absent, or without a stored
   * reference of this source, such a record is a conflict.
   */
  primarySource?: string;
  /**
   * Replaces the default snapshot merge. `stored` is null for a new item. `catalogId` builds the
   * stored poster path of the item. It runs again when a transaction repeats. An error that it
   * throws rejects the record and changes nothing.
   */
  merge?: (
    stored: Snapshot | null,
    incoming: Snapshot,
    catalogId: string,
    context: CatalogMergeContext,
  ) => Snapshot;
  /** Adds the other names of the record after the stored ones. Absent replaces them. */
  keepNames?: boolean;
  /** TMDB popularity. Absent keeps the stored value. */
  popularity?: number | null;
  /** Time of a successful TMDB detail read. It also clears `upstreamMissing`. */
  fetchedAt?: Date;
}
