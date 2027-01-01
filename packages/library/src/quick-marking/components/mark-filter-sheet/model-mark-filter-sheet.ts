import type { Category } from '@filecab/contracts';
import type { MarkFilters } from '../../models/mark-filters';

/** Edits a draft of the marking filters of one category. */
export interface MarkFilterSheetProps {
  category: Category;
  filters: MarkFilters;
  onClose: () => void;
  onApply: (filters: MarkFilters) => void;
}
