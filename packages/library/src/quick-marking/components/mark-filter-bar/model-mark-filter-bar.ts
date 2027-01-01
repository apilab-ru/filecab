import type { Category } from '@filecab/contracts';
import type { MarkFilters } from '../../models/mark-filters';

/** The current filters of the category and the change of them. */
export interface MarkFilterBarProps {
  category: Category;
  filters: MarkFilters;
  onChange: (filters: MarkFilters) => void;
}
