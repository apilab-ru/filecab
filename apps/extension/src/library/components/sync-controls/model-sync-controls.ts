import { ApiErrorCode, SyncErrorCode } from '@filecab/contracts';
import {
  SYNC_MESSAGES,
  type LocalLibraryRepository,
  type LocalSnapshot,
  type SyncStatus,
} from '@filecab/local-library';
import { SyncDisplayStatus } from '@filecab/library';

export interface SyncControlsProps {
  repository: LocalLibraryRepository;
  snapshot: LocalSnapshot;
}

/** Adds the failures of the worker bridge to the shared synchronization messages. */
export const EXTENSION_SYNC_MESSAGES: Partial<Record<ApiErrorCode | SyncErrorCode, string>> = {
  ...SYNC_MESSAGES,
  [SyncErrorCode.WorkerUnavailable]:
    'The extension worker did not reply. Reload the extension and reopen this page.',
  [ApiErrorCode.Forbidden]:
    'The API denied synchronization. Check this extension origin in EXTENSION_ORIGINS and restart the API.',
};

/** Maps each replication phase to the status of the popup account menu. */
export const PHASE_DISPLAY_STATUSES: Record<SyncStatus['phase'], SyncDisplayStatus> = {
  idle: SyncDisplayStatus.Idle,
  syncing: SyncDisplayStatus.Syncing,
  'reset-required': SyncDisplayStatus.Paused,
  failed: SyncDisplayStatus.Error,
};
