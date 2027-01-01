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
  focusFirst: boolean;
  onAnchor: (key: string) => void;
  onOpenTitle: (key: string) => void;
  onOpenGroup: (key: string) => void;
  /** Reverts the bulk skip that starts with this item. */
  onUndo: (skipKey: string) => void;
  /** Leaves the last batch: the review of unanswered items or the next session. */
  onEnd: () => void;
}
