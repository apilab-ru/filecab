import type { ReactNode } from 'react';

/** Wraps one mobile item and shows its Edit and Delete actions after a swipe to the left. */
export interface SwipeActionsProps {
  edit?: () => void;
  remove?: () => void;
  /** Permits the swipe. Without `remove`, the item does not move. */
  enabled: boolean;
  className?: string;
  children: ReactNode;
}
