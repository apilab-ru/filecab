import type { CatalogRecord } from '@filecab/contracts';
import type { useMarkActions } from '../../mark-page/use-mark-actions';
import type { MarkSessionEngine } from '../../session';
import type { MarkCardsAnchor } from '../mark-cards-feed/model-mark-cards-feed';

/** Connects the Cards feed to the session. */
export interface MarkCardsSlotProps {
  engine: MarkSessionEngine;
  titles: Record<string, CatalogRecord>;
  actions: ReturnType<typeof useMarkActions>;
  /** A new object for each resume and each revisit after Undo. */
  anchor: MarkCardsAnchor | null;
  /** The length of `skippableKeys` over all session items. */
  skippableCount: number;
  onRate: (key: string) => void;
  onOpenTitle: (key: string) => void;
  onOpenGroup: (key: string) => void;
  onFinish: () => void;
}
