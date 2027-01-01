import type { MarkSessionRequest } from '@filecab/contracts';
import type { MarkDeviceData } from '../../models/mark-page-model';

/** The queue request and the device data of the marking views. */
export interface MarkMarkingProps {
  request: MarkSessionRequest;
  data: MarkDeviceData;
  onRateAdded: (entryIds: string[]) => void;
}
