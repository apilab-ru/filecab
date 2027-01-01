import type { Status } from '@filecab/contracts';

/** The library statuses that the menu sets directly. */
export type MarkMenuStatus = Status.Process | Status.Drop;

/** Configures the menu of the decisions that are not Seen. */
export interface MarkDecisionMenuProps {
  /** The accessible name of the button that opens the menu. */
  label: string;
  /** Opens the list above the button, for a button at the bottom of a panel. */
  opensUp?: boolean;
  disabled?: boolean;
  className?: string;
  onWantToWatch: () => void;
  /** Sets Watching or Dropped. Without it, for example for a franchise, the menu has neither. */
  onStatus?: (status: MarkMenuStatus) => void;
  onNotSeen: () => void;
  onDontRemember: () => void;
}
