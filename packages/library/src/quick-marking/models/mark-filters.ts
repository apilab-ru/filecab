import { MarkDecisionKind, type MarkSessionRequest } from '@filecab/contracts';

/** The queue filters and the optional private list in the Mark watched filter panel. */
export interface MarkFilters extends Pick<MarkSessionRequest, 'period' | 'genre' | 'country'> {
  list: MarkDecisionKind | null;
}

/** Maps each private list to the label in the filter panel and bar. */
export const MARK_FILTER_LIST_LABELS = {
  [MarkDecisionKind.Skipped]: 'quickMarkingListsSkipped',
  [MarkDecisionKind.Unsure]: 'quickMarkingListsUnsure',
} as const;
