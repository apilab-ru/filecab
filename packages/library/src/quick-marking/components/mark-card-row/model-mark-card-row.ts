import type { MarkCardActions, MarkCardData } from '../mark-card/model-mark-card';

/** Configures one row of the Cards feed. */
export interface MarkCardRowProps {
  card: MarkCardData;
  actions: MarkCardActions;
  /** Briefly reveals the swipe actions of this row for the first-use hint. */
  nudge: boolean;
  /** Called once a swipe of this row reveals or commits. */
  onSwiped?: () => void;
}

/** Names the current choice of an item in its menu. */
export enum MarkCardChoice {
  Seen = 'seen',
  WantToWatch = 'want-to-watch',
  Watching = 'watching',
  Dropped = 'dropped',
  NotSeen = 'not-seen',
  Unsure = 'unsure',
}
