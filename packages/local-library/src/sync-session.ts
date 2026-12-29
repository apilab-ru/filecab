import {
  SyncOperation,
  SyncErrorCode,
  ConflictReason,
  type OwnerSnapshot,
  type Entry,
} from '@filecab/contracts';
import {
  LOCAL_DATABASE_NAME,
  readCollection,
  type LocalDatabase,
  type LocalEntry,
} from './database';
import { retainIntent } from './sync-recovery';
import { masterRow } from './replication';
import { SyncError } from './sync-error';
import type { SyncRequest } from './models/sync-request';
import type { AccountSwitch } from './models/account-switch';
import type { BindingAccount } from './models/binding-account';
import { SYNC_RUN_LOCK } from './models/sync-run-lock';
import { recoverLocalMerges } from './merge-recovery';
import { clearMarkingData } from './marking-data';
export { SYNC_RUN_LOCK } from './models/sync-run-lock';
export type { AccountSwitch } from './models/account-switch';

/**
 * Copies the active device entries as new entries of another account. The copies get new IDs,
 * because an entry ID belongs to one account on the server. Replication uploads them.
 */
function mergedRows(rows: LocalEntry[], revision: number): LocalEntry[] {
  const now = Date.now();

  return rows
    .filter((row) => !row.entry.deleted)
    .map((row) => {
      const entryId = crypto.randomUUID();

      return {
        entryId,
        entry: { ...row.entry, entryId, serverVersion: null, deleted: false },
        localRevision: revision,
        localUpdatedAt: now,
        undoBefore: null,
        undoUntil: null,
      };
    });
}

/**
 * Downloads and installs the signed-in account after current replication stops. With `merge`,
 * the active device entries stay as new entries of the account.
 */
export async function switchAccount(
  database: LocalDatabase,
  ownerId: string,
  signal: AbortSignal | undefined,
  request: SyncRequest,
  mode: AccountSwitch = 'replace',
): Promise<void> {
  await navigator.locks.request(SYNC_RUN_LOCK, { signal }, () =>
    navigator.locks.request(`${database.name}:write`, async () => {
      signal?.throwIfAborted();
      await recoverLocalMerges(database);
      const [binding] = await readCollection(database.binding);

      if (!binding || binding.ownerId === ownerId) return;

      const remote = await request<OwnerSnapshot>(ownerId, SyncOperation.Snapshot);
      signal?.throwIfAborted();
      const generation = binding.generation + 1;
      const current = await readCollection(database.entries);
      const seedRevision = current.reduce(
        (revision, row) => Math.max(revision, row.localRevision + 1),
        Date.now(),
      );

      if (!Number.isSafeInteger(generation) || !Number.isSafeInteger(seedRevision + 1))
        throw new SyncError(SyncErrorCode.StorageUnavailable);

      const rows = remote.entries.map((entry) => {
        const { _deleted: _ignored, ...row } = masterRow(entry);

        return { ...row, localRevision: seedRevision };
      });

      if (mode === 'merge') rows.push(...mergedRows(current, seedRevision + 1));

      signal?.throwIfAborted();
      await database.merges.insert({
        id: crypto.randomUUID(),
        rows,
        switchTo: { ownerId, generation, revision: remote.revision, seedRevision },
      });
      await recoverLocalMerges(database);
    }),
  );
}

/**
 * Stores the email of the account in its binding, while the caller holds the device write lock. A
 * binding of another account stays. An unknown email does not replace a stored one.
 */
async function storeBindingEmail(database: LocalDatabase, account: BindingAccount): Promise<void> {
  const binding = await database.binding.findOne('device').exec();

  if (!binding || binding.ownerId !== account.ownerId) return;

  if (!account.email || binding.email === account.email) return;

  await binding.incrementalPatch({ email: account.email });
}

/** Updates the stored email when the account of the binding signs in again. */
export async function updateBindingEmail(
  database: LocalDatabase,
  account: BindingAccount,
): Promise<void> {
  await navigator.locks.request(`${LOCAL_DATABASE_NAME}:write`, () =>
    storeBindingEmail(database, account),
  );
}

/**
 * Links an unlinked device library to the signed-in account. Replication then uploads the device
 * entries and downloads the account entries. Server versions win conflicts, and rejected device
 * edits stay for review. For a library of the same account, only the stored email changes.
 */
export async function linkDevice(database: LocalDatabase, account: BindingAccount): Promise<void> {
  await navigator.locks.request(`${LOCAL_DATABASE_NAME}:write`, async () => {
    const binding = await database.binding.findOne('device').exec();

    if (binding) {
      await storeBindingEmail(database, account);

      return;
    }

    await database.binding.insert({
      key: 'device',
      ownerId: account.ownerId,
      email: account.email ?? null,
      generation: 1,
      phase: 'linked',
      initialCheckpoint: null,
    });
  });
}

/**
 * Installs the account library in an unbound website library at the first sign-in. One write keeps
 * the guest entries, installs the account entries and stores the binding, so the first pull starts
 * at the snapshot revision. Replication then uploads the guest entries.
 */
export async function installAccount(
  database: LocalDatabase,
  account: BindingAccount,
  request: SyncRequest,
  signal?: AbortSignal,
): Promise<void> {
  const { ownerId } = account;
  await navigator.locks.request(SYNC_RUN_LOCK, { signal }, async () => {
    signal?.throwIfAborted();
    const remote = await request<OwnerSnapshot>(ownerId, SyncOperation.Snapshot);
    signal?.throwIfAborted();
    await navigator.locks.request(`${database.name}:write`, async () => {
      await recoverLocalMerges(database);
      const [binding] = await readCollection(database.binding);

      if (binding) return;

      const current = await readCollection(database.entries);
      const seedRevision = current.reduce(
        (revision, row) => Math.max(revision, row.localRevision + 1),
        Date.now(),
      );

      if (!Number.isSafeInteger(seedRevision + 1))
        throw new SyncError(SyncErrorCode.StorageUnavailable);

      const incoming = new Set(remote.entries.map((entry) => entry.entryId));
      // A guest entry has no server version. Any other entry is left from an interrupted install.
      const stale = current
        .filter((row) => row.entry.serverVersion !== null && !incoming.has(row.entryId))
        .map((row) => row.entryId);
      const rows = remote.entries.map((entry) => {
        const { _deleted: _ignored, ...row } = masterRow(entry);

        return { ...row, localRevision: seedRevision };
      });

      if (stale.length) await database.entries.bulkRemove(stale);

      const written = await database.entries.bulkUpsert(rows);

      if (written.error.length) throw new SyncError(SyncErrorCode.StorageUnavailable);

      // The binding goes last, so an interrupted install starts again as a guest library.
      await database.binding.insert({
        key: 'device',
        ownerId,
        email: account.email ?? null,
        generation: 1,
        phase: 'linked',
        initialCheckpoint: { cursor: remote.revision, entryId: null },
        seedRevision,
      });
    });
  });
}

/** Preserves all local intent before replacing a stale replica with a fresh server snapshot. */
export async function reconcileReset(
  database: LocalDatabase,
  ownerId: string,
  request: SyncRequest,
): Promise<void> {
  await navigator.locks.request(`${LOCAL_DATABASE_NAME}:write`, async () => {
    await recoverLocalMerges(database);
    const binding = await database.binding.findOne('device').exec();

    if (!binding || binding.ownerId !== ownerId || binding.phase === 'linked')
      throw new SyncError(SyncErrorCode.AccountChanged);

    await binding.incrementalPatch({ phase: 'resetting' });
  });
  // All surfaces cancel replication when they observe this phase. The lease waits
  // for their in-flight network work before any reset writes are permitted.
  await navigator.locks.request(SYNC_RUN_LOCK, () =>
    navigator.locks.request(`${LOCAL_DATABASE_NAME}:write`, async () => {
      const current = await database.binding.findOne('device').exec();

      if (!current || current.ownerId !== ownerId || current.phase !== 'resetting')
        throw new SyncError(SyncErrorCode.AccountChanged);

      const remote = await request<OwnerSnapshot>(ownerId, SyncOperation.Snapshot);
      const rows = await readCollection(database.entries);
      for (const row of rows) {
        const master = remote.entries.find((entry) => entry.entryId === row.entryId) ?? null;
        await retainIntent(
          database,
          ownerId,
          row.entry,
          { entryId: row.entryId, reason: ConflictReason.Version, serverDocument: master },
          'reset',
        );
      }
      const byId = new Map(remote.entries.map((entry) => [entry.entryId, entry]));
      for (const row of rows) {
        const entry: Entry = byId.get(row.entryId) ?? {
          ...row.entry,
          deleted: true,
          serverVersion: null,
        };
        const { _deleted: _ignored, ...replacement } = masterRow(entry, row);
        await database.entries.incrementalUpsert({
          ...replacement,
          undoBefore: null,
          undoUntil: null,
        });
        byId.delete(row.entryId);
      }
      for (const entry of byId.values()) {
        const { _deleted: _ignored, ...replacement } = masterRow(entry);
        await database.entries.incrementalUpsert(replacement);
      }
      const generation = current.generation + 1;

      if (!Number.isSafeInteger(generation)) throw new SyncError(SyncErrorCode.StorageUnavailable);

      await current.incrementalPatch({
        generation,
        phase: 'linked',
        initialCheckpoint: { cursor: remote.revision, entryId: null },
      });
    }),
  );
}

/**
 * Deletes the device library of a deleted account after replication stops: quick marking data,
 * merge journals, entries, recovery issues and the binding. A library bound to another account
 * stays.
 */
export async function clearDeviceLibrary(database: LocalDatabase, ownerId: string): Promise<void> {
  await navigator.locks.request(SYNC_RUN_LOCK, () =>
    navigator.locks.request(`${database.name}:write`, async () => {
      const [binding] = await readCollection(database.binding);

      if (binding && binding.ownerId !== ownerId) return;

      // The binding goes last, so an interrupted run keeps the library linked to the account.
      await clearMarkingData(database);
      await database.merges.find().remove();
      await database.entries.find().remove();
      await database.issues.find().remove();
      await database.sentEntries.find().remove();
      await database.binding.find().remove();
      const left = await Promise.all([
        readCollection(database.merges),
        readCollection(database.entries),
        readCollection(database.issues),
        readCollection(database.binding),
      ]);

      if (left.some((rows) => rows.length)) throw new SyncError(SyncErrorCode.StorageUnavailable);
    }),
  );
}
