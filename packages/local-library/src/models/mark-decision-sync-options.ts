import type { MarkDecisionRejected } from '@filecab/contracts';
import type { MarkDecisionSyncStatus } from './mark-decision-sync-status';

/** Optional callbacks and timing of the private decision sync. */
export interface MarkDecisionSyncOptions {
  /** Gets each status change. */
  onStatus?: (status: MarkDecisionSyncStatus) => void;
  /** Gets the writes that the server rejected. The local write is gone; the server value stays. */
  onRejected?: (rejected: MarkDecisionRejected[]) => void;
  /** The wait after a local change before a run. */
  debounceMs?: number;
  /** The wait after a failed run before the next run. */
  retryMs?: number;
}
