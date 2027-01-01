/** Configures the optional rate picker that opens after Seen. */
export interface MarkRateAfterSeenProps {
  /** The localized title of the marked item. */
  title: string;
  /** The current score. 0 is no rating. */
  rating: number;
  /** True for an airing title, which the mark made Watching. */
  watching?: boolean;
  onClose: () => void;
  /** Saves the score; 0 clears it. The picker closes at once, so the next mark never waits. */
  onRate: (rating: number) => void;
}
