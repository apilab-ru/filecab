import type { CatalogRecord } from '@filecab/contracts';
import type { useMarkActions } from '../../mark-page/use-mark-actions';
import type { MarkSessionEngine } from '../../session';

/** Connects one Grid batch to the session. */
export interface MarkGridSlotProps {
  engine: MarkSessionEngine;
  titles: Record<string, CatalogRecord>;
  actions: ReturnType<typeof useMarkActions>;
  /** The key of an item of the shown batch. */
  anchorKey: string | null;
  onAnchor: (key: string) => void;
  onOpenTitle: (key: string) => void;
  onOpenGroup: (key: string) => void;
  onUndo: () => void;
  /** Leaves the last batch: the review of unanswered items or the summary. */
  onEnd: () => void;
}
