import type { Genre } from '@filecab/contracts';
import type { LibraryFilters } from '../../models/library-filters';
import type { LibrarySort } from '../../models/library-sort';
import type { SortDirection } from '../../models/sort-direction';

/** Describes the matches, the active filters and the sort, above the mobile results. */
export interface LibrarySummaryProps {
  total: number;
  filters: LibraryFilters;
  genres: Genre[];
  sort: LibrarySort;
  order: SortDirection;
  onOpenFilters: () => void;
}
