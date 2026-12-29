import type { Snapshot } from '@filecab/contracts';

/** Selects the poster to show. The title is the fallback without artwork. */
export interface MarkArtworkProps {
  snapshot: Snapshot | undefined;
  title: string;
}
