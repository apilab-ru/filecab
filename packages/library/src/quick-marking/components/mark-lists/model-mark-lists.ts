import type { Category, MarkDecisionKind } from '@filecab/contracts';
import type { MarkDeviceData } from '../../models/mark-page-model';

/** Changes within this time load the list once. */
export const MARK_LISTS_RELOAD_DEBOUNCE_MS = 100;

/** The private list of one category. */
export interface MarkListsProps {
  kind: MarkDecisionKind;
  category: Category;
  data: MarkDeviceData;
  onBack: () => void;
}
