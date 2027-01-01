import type { Snapshot } from '@filecab/contracts';

/** One title or franchise of a private list. */
export interface MarkPrivateListItem {
  /** The item key, `title:<catalogId>` or `franchise:<franchise key>`. */
  key: string;
  snapshot: Snapshot;
  /** The release year, or the first series year of a franchise. */
  year: number | null;
}

/** Configures one tile with Details and Restore. */
export interface MarkPrivateTileProps {
  item: MarkPrivateListItem;
  onDetails: (key: string) => void;
  onRestore: (key: string) => void;
}
