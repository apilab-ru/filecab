import type { MessageKey } from '../../models/message-key';
import { SyncDisplayStatus } from '../../models/sync-display-status';

/** The replication facts that the account menu shows. */
export interface SyncStatusRowProps {
  status: SyncDisplayStatus;
  lastSuccess: number | null;
  locale: string;
  now: number;
}

/** The label of each status without a successful replication to report. */
export const SYNC_STATUS_LABELS = {
  [SyncDisplayStatus.Idle]: 'syncStatusSyncing',
  [SyncDisplayStatus.Syncing]: 'syncStatusSyncing',
  [SyncDisplayStatus.Paused]: 'syncStatusPaused',
  [SyncDisplayStatus.Error]: 'syncStatusError',
} as const satisfies Record<SyncDisplayStatus, MessageKey>;
