import {
  reconcileReset as reconcileLibraryReset,
  startLibraryReplication as startReplication,
  switchAccount as switchLibraryAccount,
  type AccountSwitch,
  type LocalDatabase,
  type SyncBinding,
  type SyncStatus,
} from '@filecab/local-library';
import { API_ORIGIN } from '../auth/connection';
import { syncRequest } from './sync-transport';

/** Starts replication of the device library through the worker bridge. */
export function startLibraryReplication(
  database: LocalDatabase,
  binding: SyncBinding,
  status: (value: SyncStatus) => void,
  request = syncRequest,
) {
  return startReplication(database, binding, status, request, API_ORIGIN);
}

/** Installs the signed-in account in the device library through the worker bridge. */
export function switchAccount(
  database: LocalDatabase,
  ownerId: string,
  signal?: AbortSignal,
  request = syncRequest,
  mode: AccountSwitch = 'replace',
) {
  return switchLibraryAccount(database, ownerId, signal, request, mode);
}

/** Replaces a stale device replica with a fresh server snapshot through the worker bridge. */
export function reconcileReset(database: LocalDatabase, ownerId: string, request = syncRequest) {
  return reconcileLibraryReset(database, ownerId, request);
}
