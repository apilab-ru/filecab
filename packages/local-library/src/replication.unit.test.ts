import {
  Category,
  ConflictReason,
  SyncOperation,
  compactEntry,
  emptySnapshot,
  type Entry,
  type ReplicationPull,
  type ReplicationPullResponse,
  type ReplicationPush,
  type ReplicationPushResponse,
  type ServerEntry,
} from '@filecab/contracts';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLocalDatabase, type LocalDatabase } from './database';
import type { SyncBinding } from './models/sync-models';
import { startLibraryReplication } from './replication';

const ownerId = '6f1b9c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b';

const entryId = '10000000-0000-4000-8000-000000000001';

const binding: SyncBinding = {
  key: 'device',
  ownerId,
  email: null,
  generation: 1,
  phase: 'linked',
  initialCheckpoint: null,
};

let sequence = 0;

let cleanups: Array<() => Promise<void>> = [];

/**
 * Keeps entries as the server push route does: a write needs the stored version as its assumed
 * version, and a write of the stored state is a no-op.
 */
class FakeLibraryServer {
  readonly entries = new Map<string, ServerEntry>();
  readonly pushed: Entry[] = [];
  /** Holds the pulls of the replication stream, not the check before each push. */
  pullGate: Promise<void> | null = null;
  /** Holds each push request before the server applies it. */
  pushGate: Promise<void> | null = null;
  pushRequests = 0;
  /** Fails the next push before the server applies it, or after it, as a lost answer. */
  failNextPush: 'before' | 'after' | null = null;
  private revision = 0;

  readonly request = async <T>(
    _owner: string,
    operation: SyncOperation.Snapshot | SyncOperation.Pull | SyncOperation.Push,
    body?: unknown,
  ): Promise<T> => {
    if (operation === SyncOperation.Push) {
      this.pushRequests += 1;
      await this.pushGate;
      const failure = this.failNextPush;
      this.failNextPush = null;

      if (failure === 'before') throw new Error('Network failure');

      const response = this.push(body as ReplicationPush);

      if (failure === 'after') throw new Error('Lost answer');

      return response as T;
    }

    return this.pull(body as ReplicationPull) as T;
  };

  private async pull(request: ReplicationPull): Promise<ReplicationPullResponse> {
    if (request.limit > 1) await this.pullGate;

    const after = Number(request.checkpoint?.cursor ?? 0);
    const documents = [...this.entries.values()]
      .filter((entry) => Number(entry.serverVersion) > after)
      .sort((a, b) => Number(a.serverVersion) - Number(b.serverVersion))
      .slice(0, request.limit);

    return {
      schemaVersion: 1,
      documents,
      checkpoint: { cursor: documents.at(-1)?.serverVersion ?? String(after), entryId: null },
      hasMore: false,
    };
  }

  private push(request: ReplicationPush): ReplicationPushResponse {
    const conflicts: ReplicationPushResponse['conflicts'] = [];

    for (const { assumedMaster, proposed } of request.rows) {
      this.pushed.push(proposed as Entry);
      const current = this.entries.get(proposed.entryId);

      if (current?.deleted === proposed.deleted && current.userTitle === proposed.userTitle)
        continue;

      if ((current?.serverVersion ?? null) !== (assumedMaster?.serverVersion ?? null)) {
        conflicts.push({
          entryId: proposed.entryId,
          reason: ConflictReason.Version,
          serverDocument: current ? compactEntry(current) : null,
        });
        continue;
      }

      this.revision += 1;
      this.entries.set(proposed.entryId, {
        ...proposed,
        snapshot: proposed.snapshot ?? emptySnapshot(),
        serverVersion: String(this.revision),
      });
    }

    return { schemaVersion: 1, conflicts };
  }
}

/** Builds a local manual entry without a server version. */
function localEntry(deleted = false): Entry {
  return {
    schemaVersion: 1,
    entryId,
    catalogId: null,
    category: Category.Films,
    userTitle: 'Title',
    status: null,
    rating: 0,
    progress: 0,
    comment: '',
    sources: [],
    snapshot: emptySnapshot(),
    createdAt: '2026-12-29T10:00:00.000Z',
    updatedAt: '2026-12-29T10:00:00.000Z',
    serverVersion: null,
    deleted,
  };
}

/** Opens a linked database in memory. */
async function openDatabase(): Promise<LocalDatabase> {
  sequence += 1;
  const database = await createLocalDatabase(`replication-${sequence}`, getRxStorageMemory());
  cleanups.push(() => database.close().then(() => undefined));
  await database.binding.insert(binding);

  return database;
}

/** Writes an entry locally as the next revision, the way a library edit does. */
async function writeLocal(database: LocalDatabase, entry: Entry, revision: number): Promise<void> {
  await database.entries.upsert({
    entryId: entry.entryId,
    entry,
    localRevision: revision,
    localUpdatedAt: revision,
    undoBefore: null,
    undoUntil: null,
  });
}

/** Starts replication against the fake server and stops it after the test. */
function replicate(database: LocalDatabase, server: FakeLibraryServer) {
  const state = startLibraryReplication(
    database,
    binding,
    () => {},
    server.request,
    'https://filecab.test',
  );
  cleanups.unshift(() => state.cancel().then(() => undefined));

  return state;
}

afterEach(async () => {
  for (const cleanup of cleanups) await cleanup();

  cleanups = [];
});

describe('library replication of deletions', () => {
  it('sends a deletion that follows a sent create before the pull brings its version', async () => {
    const database = await openDatabase();
    const server = new FakeLibraryServer();
    let release = () => {};
    server.pullGate = new Promise((resolve) => (release = resolve));
    replicate(database, server);
    await writeLocal(database, localEntry(), 1);
    await vi.waitFor(() => expect(server.entries.get(entryId)?.deleted).toBe(false));

    await writeLocal(database, localEntry(true), 2);

    await vi.waitFor(() => expect(server.entries.get(entryId)?.deleted).toBe(true));
    release();
    await vi.waitFor(async () =>
      expect((await database.entries.findOne(entryId).exec())?.entry.deleted).toBe(true),
    );
    expect(await database.issues.find().exec()).toEqual([]);
  });

  it('sends a deletion that the user makes while the create push is in flight', async () => {
    const database = await openDatabase();
    const server = new FakeLibraryServer();
    let release = () => {};
    server.pushGate = new Promise((resolve) => (release = resolve));
    replicate(database, server);
    await writeLocal(database, localEntry(), 1);
    await vi.waitFor(() => expect(server.pushRequests).toBe(1));

    await writeLocal(database, localEntry(true), 2);
    server.pushGate = null;
    release();

    await vi.waitFor(() => expect(server.entries.get(entryId)?.deleted).toBe(true));
    expect(await database.issues.find().exec()).toEqual([]);
  });

  it('sends nothing for an entry that was created and deleted before any push', async () => {
    const database = await openDatabase();
    const server = new FakeLibraryServer();
    await writeLocal(database, localEntry(), 1);
    await writeLocal(database, localEntry(true), 2);
    const state = replicate(database, server);

    await state.awaitInSync();

    expect(server.pushed).toEqual([]);
    expect(server.entries.size).toBe(0);
  });

  it.each([
    ['the create reached the server but lost its answer', 'after' as const, false],
    ['the create never reached the server', 'before' as const, true],
  ])('sends the deletion of a sent create when %s', async (_case, failure, unknown) => {
    const database = await openDatabase();
    const server = new FakeLibraryServer();
    server.pullGate = new Promise(() => {});
    server.failNextPush = failure;
    const first = replicate(database, server);
    await writeLocal(database, localEntry(), 1);
    await vi.waitFor(() => expect(server.pushRequests).toBe(1));
    await first.cancel();

    expect(server.entries.has(entryId)).toBe(!unknown);

    await writeLocal(database, localEntry(true), 2);
    replicate(database, server);

    await vi.waitFor(() => expect(server.entries.get(entryId)?.deleted).toBe(true));
    expect(await database.issues.find().exec()).toEqual([]);
  });
});
