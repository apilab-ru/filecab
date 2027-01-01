import type { ReactNode } from 'react';

/** One item of a menu. */
export interface MenuItem {
  /** Unique in the menu. */
  id: string;
  label: string;
  className?: string;
  disabled?: boolean;
  /**
   * True or false for a choice, which shows its check state. Null for a command in a menu with
   * choices. Omitted in a menu with commands only.
   */
  checked?: boolean | null;
  onSelect: () => void;
}

/** Configures a button that opens a menu. */
export interface MenuProps {
  /** The accessible name of the button. */
  'aria-label': string;
  /** The accessible name of the menu. */
  label: string;
  items: MenuItem[];
  /** The content of the button, for example an icon. */
  children: ReactNode;
  triggerClassName?: string;
  popupClassName?: string;
  /** Aligns the popup with the specified edge of the trigger. */
  align?: 'start' | 'end';
  /** Also opens the menu when a mouse pointer enters the trigger. */
  openOnHover?: boolean;
  disabled?: boolean;
  /** Opens the menu above the button when there is room. */
  side?: 'top' | 'bottom';
  /** Closes the menu when the page scrolls. */
  closeOnScroll?: boolean;
}
