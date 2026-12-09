import type { LibraryLayout } from '../../models/library-layout';

/** Loads the next entries when the end of the list becomes visible. */
export interface LoadMoreProps {
  layout: LibraryLayout;
  onLoad: () => void;
}

/** The number of skeleton cards or rows at the end of the list. */
export const LOAD_MORE_PLACEHOLDERS = 2;
