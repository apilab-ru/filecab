import { SyncErrorCode } from '@filecab/contracts';
import { LOCAL_DATABASE_NAME, type LocalDatabase } from './database';
import { startLibraryReplication } from './replication';
import { SYNC_RUN_LOCK } from './models/sync-run-lock';
import type { SyncBinding } from './models/sync-models';
import type { SyncRequest } from './models/sync-request';
import type { SyncStatus } from './models/sync-status';
import type { SyncStatusUpdate } from './models/sync-status-update';

const REFRESH_CHANNEL = `${LOCAL_DATABASE_NAME}:sync-refresh`;

const RESYNC_INTERVAL_MS = 30000;

/** Asks the surface that runs replication to synchronize again. */
export function requestSyncRefresh(): void {
  const channel = new BroadcastChannel(REFRESH_CHANNEL);
  channel.postMessage('refresh');
  channel.close();
}

/**
 * Runs replication of a linked binding until the returned stop function is called. One surface
 * wins the run lock and replicates. The other surfaces show its status. The runner synchronizes
 * again on reconnect, on a periodic timer and on a refresh request. `update` gets the last
 * success time only when it is known.
 */
export function runLibrarySync(
  database: LocalDatabase,
  binding: SyncBinding,
  request: SyncRequest,
  apiOrigin: string,
  update: (status: SyncStatus, lastSuccess?: number | null) => void,
): () => void {
  const controller = new AbortController();
  const channel = new BroadcastChannel(REFRESH_CHANNEL);
  let release: () => void = () => {};
  let resync: (() => void) | undefined;
  let latest: SyncStatusUpdate | undefined;

  channel.onmessage = ({ data }: MessageEvent<'refresh' | 'status' | SyncStatusUpdate>) => {
    if (data === 'refresh') {
      resync?.();

      return;
    }

    if (data === 'status') {
      if (latest) channel.postMessage(latest);

      return;
    }

    if (data?.ownerId === binding.ownerId && data.generation === binding.generation)
      update(data.status, data.lastSuccess);
  };
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  update({ phase: 'syncing' });
  channel.postMessage('status');
  void navigator.locks
    .request(SYNC_RUN_LOCK, { signal: controller.signal }, async () => {
      if (controller.signal.aborted) return;

      const state = startLibraryReplication(
        database,
        binding,
        (status) => {
          if (controller.signal.aborted) return;

          latest = {
            ownerId: binding.ownerId,
            generation: binding.generation,
            status,
            lastSuccess: status.phase === 'idle' ? Date.now() : (latest?.lastSuccess ?? null),
          };
          update(latest.status, latest.lastSuccess);
          channel.postMessage(latest);
        },
        request,
        apiOrigin,
      );
      resync = () => state.reSync();
      window.addEventListener('online', resync);
      const timer = setInterval(resync, RESYNC_INTERVAL_MS);
      await held;
      clearInterval(timer);
      window.removeEventListener('online', resync);
      await state.cancel();
    })
    .catch(() => {
      if (!controller.signal.aborted)
        update({ phase: 'failed', error: SyncErrorCode.RequestFailed });
    });

  return () => {
    controller.abort();
    channel.close();
    release();
  };
}
