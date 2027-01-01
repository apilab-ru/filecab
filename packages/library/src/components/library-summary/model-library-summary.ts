import type { LibrarySort, SortDirection } from '@filecab/contracts';
import type { LibraryViewFilters } from '../../models/library-filters';

/** Describes the matches, the active filters and the sort, above the mobile results. */
export interface LibrarySummaryProps {
  total: number;
  filters: LibraryViewFilters;
  sort: LibrarySort;
  order: SortDirection;
  onOpenFilters: () => void;
}
