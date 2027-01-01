import type { SyncStatus } from '@filecab/local-library';

/** Takes each library sync phase of this tab. */
type SyncPhaseListener = (phase: SyncStatus['phase']) => void;

const listeners = new Set<SyncPhaseListener>();

// Until the library sync reports, other syncs wait as for a running sync.
let lastPhase: SyncStatus['phase'] = 'syncing';

/** Tells the subscribers the new phase of the library sync of this tab. */
export function publishSyncPhase(phase: SyncStatus['phase']): void {
  lastPhase = phase;

  for (const listener of listeners) listener(phase);
}

/** Calls the listener with the last phase now and with each next phase. Returns the unsubscribe. */
export function subscribeSyncPhase(listener: SyncPhaseListener): () => void {
  listeners.add(listener);
  listener(lastPhase);

  return () => listeners.delete(listener);
}
