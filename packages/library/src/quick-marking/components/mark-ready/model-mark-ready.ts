import type { Category } from '@filecab/contracts';
import type { MarkDeviceData } from '../../models/mark-page-model';

/** Supplies the category and the device data of a device that can mark. */
export interface MarkReadyProps {
  category: Category;
  data: MarkDeviceData;
}
