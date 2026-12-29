/** The number of unrated Watched entries of all categories and the action of the menu. */
export interface LibraryMenuProps {
  unrated: number;
  onRateWatched: () => void;
  /** Opens a private list. Only the marking screen offers the lists. */
  onOpenList?: (list: 'skipped' | 'unsure') => void;
}
