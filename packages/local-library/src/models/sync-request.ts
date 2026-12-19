import type { SyncOperation } from '@filecab/contracts';

/**
 * Sends one replication request of the bound owner to the API. Each platform supplies its own
 * transport: the extension uses the worker bridge, the website uses its session cookies.
 */
export type SyncRequest = <T>(
  ownerId: string,
  operation: SyncOperation.Snapshot | SyncOperation.Pull | SyncOperation.Push,
  body?: unknown,
) => Promise<T>;
