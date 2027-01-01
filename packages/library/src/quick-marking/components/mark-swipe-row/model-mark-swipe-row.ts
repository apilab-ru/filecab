import type { IconName } from '@filecab/ui';
import type { ReactNode } from 'react';

/** Names the color of a swipe action. */
export enum MarkSwipeTone {
  Seen = 'seen',
  Rate = 'rate',
  Plan = 'plan',
  NotSeen = 'not-seen',
  Group = 'group',
}

/** One action behind the card. */
export interface MarkSwipeAction {
  /** The visible label. */
  label: string;
  /** The accessible name, with the title and the year. */
  name: string;
  icon: IconName;
  tone: MarkSwipeTone;
  onSelect: () => void;
}

/** The actions of one side. A full swipe commits the primary action. */
export interface MarkSwipeSide {
  primary: MarkSwipeAction;
  /** Shown next to the primary action after a short swipe. Hidden beyond the commit threshold. */
  secondary: MarkSwipeAction | null;
}

/** Configures the swipe wrapper of one Cards row. */
export interface MarkSwipeRowProps {
  /** The item key. The feed finds the row by it. */
  itemKey: string;
  /** False disables the swipe, for example on a resolved or pending row. The menu stays. */
  enabled: boolean;
  /** A right swipe reveals these actions at the left edge. */
  right: MarkSwipeSide;
  /** A left swipe reveals these actions at the right edge. */
  left: MarkSwipeSide;
  /** Briefly reveals the right actions once, for the first-use hint. Reduced motion skips it. */
  nudge: boolean;
  /** Called once a swipe reveals or commits, for example to hide the hint. */
  onSwiped?: () => void;
  children: ReactNode;
}
