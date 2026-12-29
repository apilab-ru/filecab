import type { MarkAccess } from '../../models/mark-page-model';

/** Tells why the device cannot mark and what the owner can do. */
export interface MarkAccessNoticeProps {
  access: MarkAccess;
  onRetry?: () => void;
  onSwitch?: () => void;
}
