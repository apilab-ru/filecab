import type { LibrarySort, SortDirection } from '@filecab/contracts';
import type { LibraryViewFilters } from '../../models/library-filters';
import type { OfferedLibraryFilters } from '../../models/library-browser-features';

/** Edits a draft of the library filters and sort, and applies it on Show. */
export interface LibraryFilterPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: LibraryViewFilters;
  sort: LibrarySort;
  order: SortDirection;
  /** The genre keys of the entries of the category. */
  genres: string[];
  /** The number of matches of the draft, for the Show button. Null while it is not known. */
  count: number | null;
  /** Reports each change of the draft filters, so that the owner can count their matches. */
  onDraftChange: (filters: LibraryViewFilters) => void;
  onApply: (filters: LibraryViewFilters, sort: LibrarySort, order: SortDirection) => void;
  /** The progress and franchise sections that the panel shows. */
  offered: OfferedLibraryFilters;
}

/** The panel shows this many genre chips before "+ N more". */
export const SHOWN_GENRES = 6;

/** The scores of the rating range selects. */
export const RATING_SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
