/** Shows the counts of the current batch and its button. */
export interface MarkBatchBarProps {
  answered: number;
  total: number;
  /** The unanswered items that the button skips. */
  skipCount: number;
  /** The last batch of the session shows Finish. */
  last: boolean;
  disabled?: boolean;
  onNext: () => void;
}
