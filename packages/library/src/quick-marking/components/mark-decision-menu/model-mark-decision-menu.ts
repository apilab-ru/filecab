/** Configures the menu of the decisions that are not Seen. */
export interface MarkDecisionMenuProps {
  /** The accessible name of the button that opens the menu. */
  label: string;
  /** Opens the list above the button, for a button at the bottom of a panel. */
  opensUp?: boolean;
  disabled?: boolean;
  className?: string;
  onWantToWatch: () => void;
  onNotSeen: () => void;
  onDontRemember: () => void;
}
