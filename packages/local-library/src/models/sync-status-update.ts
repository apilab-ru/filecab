import type { SyncStatus } from './sync-status';

/** Shares the current replication status only with surfaces for the same binding. */
export interface SyncStatusUpdate {
  ownerId: string;
  generation: number;
  status: SyncStatus;
  lastSuccess: number | null;
}
