import type { Category } from '@filecab/contracts';
import type { MarkAccess, MarkDeviceData } from '../models/mark-page-model';

/** Supplies the category of the route and the device data of the signed-in owner. */
export interface MarkPageProps {
  category: Category;
  access: MarkAccess;
  /** Present when the access is Ready. */
  data: MarkDeviceData | null;
  /** Reads the account or the library again after a failure. */
  onRetry?: () => void;
  /** Deletes the library of another account, so that this account can mark. */
  onSwitch?: () => void;
}
