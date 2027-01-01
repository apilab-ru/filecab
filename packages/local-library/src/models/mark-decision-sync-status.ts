import type { ApiErrorCode, SyncErrorCode } from '@filecab/contracts';

/** Tells the state of the private decision sync of this surface. */
export enum MarkDecisionSyncPhase {
  Syncing = 'syncing',
  /** The pending writes are sent and the server state is read. */
  Idle = 'idle',
  /** The last run failed. The pending writes stay until the next run. */
  Failed = 'failed',
}

/** Describes the private decision sync. Pending writes stay in the `markDecisions` collection. */
export interface MarkDecisionSyncStatus {
  phase: MarkDecisionSyncPhase;
  error?: ApiErrorCode | SyncErrorCode;
}
