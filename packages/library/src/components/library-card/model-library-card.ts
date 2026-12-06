import type { Category, Entry } from '@filecab/contracts';

/** Supplies saved state or catalog metadata to the shared title card. */
export interface LibraryCardProps {
  entry?: Entry;
  snapshot?: Entry['snapshot'];
  primaryAction?: CardAction;
  showProviderRating?: boolean;
  alert?: string;
  edit?: () => void;
  remove?: () => void;
  onGenre?: (genre: string) => void;
  /** Shows the category after the year, where results of a category list are not grouped by it. */
  category?: Category;
  /** The root element. A swipe wrapper supplies the list item, so the card is a `div` there. */
  element?: 'li' | 'div';
  /** Confirms a released progress drag in the progress tooltip, for touch screens. */
  progressHint?: boolean;
  /** Shows status, progress and rating as text without controls, for a public library. */
  readOnly?: boolean;
}

/** Defines the main action on a catalog result. */
export interface CardAction {
  label: string;
  appearance?: 'link';
  disabled?: boolean;
  onClick: () => void;
}
