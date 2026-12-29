import type { MarkSessionRequest } from '@filecab/contracts';
import type { MarkFilters } from '../mark-filter-bar/model-mark-filter-bar';

/** Edits a draft of the marking filters of one category. */
export interface MarkFilterSheetProps {
  filters: MarkSessionRequest;
  onClose: () => void;
  onApply: (filters: MarkFilters) => void;
}
