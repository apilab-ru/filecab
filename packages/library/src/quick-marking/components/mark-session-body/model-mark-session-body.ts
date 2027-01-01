import type { CatalogRecord } from '@filecab/contracts';
import type { useMarkActions } from '../../mark-page/use-mark-actions';
import type { MarkView } from '../../models/mark-page-model';
import type { MarkSessionEngine } from '../../session';
import type { MarkCardsAnchor } from '../mark-cards-feed/model-mark-cards-feed';

/** Names what takes the place of the Grid batch. */
export enum MarkGridStage {
  Batches = 'batches',
  Review = 'review',
}

/** Supplies what the session screen shows under the progress bar. */
export interface MarkSessionBodyProps {
  engine: MarkSessionEngine;
  titles: Record<string, CatalogRecord>;
  actions: ReturnType<typeof useMarkActions>;
  view: MarkView;
  /** True after the last item: the summary replaces Grid and Cards. */
  summary: boolean;
  stage: MarkGridStage;
  /** The key of an item of the shown Grid batch. */
  anchorKey: string | null;
  cardsAnchor: MarkCardsAnchor | null;
  onAnchor: (key: string) => void;
  onRate: (key: string) => void;
  onOpenTitle: (key: string) => void;
  onOpenGroup: (key: string) => void;
  onUndo: (skipKey: string) => void;
  /** Leaves the last Grid batch. */
  onEnd: () => void;
  /** Returns from the Grid review to the unanswered items. */
  onReview: () => void;
  onFinish: () => void;
  onNextSession: () => void;
  onRateAdded: (entryIds: string[]) => void;
}
