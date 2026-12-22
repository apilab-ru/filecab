/** Loads the next entries when the end of the list becomes visible. */
export interface LoadMoreProps {
  onLoad: () => void;
}

/** The number of skeleton cards at the end of the list. */
export const LOAD_MORE_PLACEHOLDERS = 2;
