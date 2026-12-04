import type { Genre } from '@filecab/contracts';
import type { LibraryFilters } from '../../models/library-filters';
import type { LibrarySort } from '../../models/library-sort';
import type { SortDirection } from '../../models/sort-direction';

/** Edits a draft of the library filters and sort, and applies it on Show. */
export interface LibraryFilterPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: LibraryFilters;
  sort: LibrarySort;
  order: SortDirection;
  /** The genres of the entries of the category. */
  genres: Genre[];
  /** Counts the matches of a draft, for the Show button. */
  countFor: (filters: LibraryFilters) => number;
  onApply: (filters: LibraryFilters, sort: LibrarySort, order: SortDirection) => void;
}

/** The panel shows this many genre chips before "+ N more". */
export const SHOWN_GENRES = 6;

/** The scores of the rating range selects. */
export const RATING_SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
