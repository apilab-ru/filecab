/** Configures the review at the end of the Cards feed. */
export interface MarkFeedEndProps {
  /** Resolved items, each once, from `sessionProgress`. */
  answered: number;
  total: number;
  /** The length of `skippableKeys` over all session items. Don't remember never counts. */
  skippableCount: number;
  /** The unanswered items with a failed write. A bulk skip does not include them. */
  failedCount: number;
  /** The count of the last bulk skip, or null. */
  skippedCount: number | null;
  /** Jumps to the first unanswered row. */
  onReview: () => void;
  /** The explicit bulk skip of the remaining items. */
  onSkipRemaining: () => void;
  /** Opens the next session. Offered once all items are resolved or failed. */
  onFinish: () => void;
}
