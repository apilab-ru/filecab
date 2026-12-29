import type { MarkSessionRequest } from '@filecab/contracts';

/** The filters that the bar and the sheet edit. */
export type MarkFilters = Pick<MarkSessionRequest, 'period' | 'genre' | 'country'>;

/** The current filters of the category and the change of them. */
export interface MarkFilterBarProps {
  filters: MarkSessionRequest;
  onChange: (filters: MarkFilters) => void;
}
