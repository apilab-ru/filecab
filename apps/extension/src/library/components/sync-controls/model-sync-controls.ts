import { ApiErrorCode, SyncErrorCode } from '@filecab/contracts';
import {
  SYNC_MESSAGES,
  type LocalLibraryRepository,
  type LocalSnapshot,
} from '@filecab/local-library';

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
