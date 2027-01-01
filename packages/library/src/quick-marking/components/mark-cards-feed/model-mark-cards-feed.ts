import type { MarkSessionItem } from '@filecab/contracts';
import type { MarkCardActions, MarkCardData } from '../mark-card/model-mark-card';
import type { MarkFeedEndProps } from '../mark-feed-end/model-mark-feed-end';

/** Asks the feed to scroll to a row, for example the first unanswered item or an Undo revisit. */
export interface MarkCardsAnchor {
  key: string;
  /** Moves the focus to the row. A new object repeats the request. */
  focus: boolean;
}

/** Configures the Cards feed of the mobile layout. */
export interface MarkCardsFeedProps extends MarkCardActions, Omit<MarkFeedEndProps, 'onReview'> {
  /** The frozen session items in their order. */
  items: MarkSessionItem[];
  /** Builds the card of an item. The feed calls it only for the items that it needs. */
  cardOf: (item: MarkSessionItem) => MarkCardData;
  /** Shows the first-use hint. */
  hint: boolean;
  /** Close on the hint, or the first swipe. */
  onDismissHint: () => void;
  anchor: MarkCardsAnchor | null;
}
