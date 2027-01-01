/** One item of the overflow menu of a Cards row. */
export interface MarkCardMenuItem {
  /** Unique in the menu. */
  id: string;
  label: string;
  /** True or false for a decision, which shows its check state. Null for a command. */
  checked: boolean | null;
  onSelect: () => void;
}

/** Configures the always-visible overflow menu of a Cards row. */
export interface MarkCardMenuProps {
  /** The title and the year, for the accessible name of the button. */
  name: string;
  items: MarkCardMenuItem[];
}
