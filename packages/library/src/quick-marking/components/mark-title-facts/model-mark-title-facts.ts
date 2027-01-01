import type { Snapshot } from '@filecab/contracts';

/** Supplies the snapshot whose facts the panel shows. */
export interface MarkTitleFactsProps {
  snapshot: Snapshot;
  /** Leaves out the episode count where the panel shows it elsewhere. */
  hideEpisodes?: boolean;
}
