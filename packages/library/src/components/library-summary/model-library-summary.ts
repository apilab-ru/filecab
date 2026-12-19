import type { LibraryFilters, LibrarySort, SortDirection } from '@filecab/contracts';

/** Describes the matches, the active filters and the sort, above the mobile results. */
export interface LibrarySummaryProps {
  total: number;
  filters: LibraryFilters;
  sort: LibrarySort;
  order: SortDirection;
  onOpenFilters: () => void;
}
