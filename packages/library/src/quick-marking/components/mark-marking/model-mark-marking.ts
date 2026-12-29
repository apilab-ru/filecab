import type { Category } from '@filecab/contracts';
import type { MarkDeviceData } from '../../models/mark-page-model';

/** The category and the device data of the marking views. */
export interface MarkMarkingProps {
  category: Category;
  data: MarkDeviceData;
  onRateAdded: (entryIds: string[]) => void;
}
